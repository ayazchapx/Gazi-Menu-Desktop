import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../services/saha_api.dart';

class TeklifScreen extends StatefulWidget {
  const TeklifScreen({super.key});

  @override
  State<TeklifScreen> createState() => _TeklifScreenState();
}

class _TeklifScreenState extends State<TeklifScreen> {
  TeklifMeta? _meta;
  int? _paketId;
  int _ay = 12;
  final Map<int, int> _hw = {};
  String _hedefTip = 'aday';
  int? _adayId;
  int? _isletmeId;
  String? _hata;
  bool _gonder = false;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  Future<void> _yukle() async {
    try {
      final state = context.read<AppState>();
      final m = await state.api.teklifMeta(state.token);
      if (!mounted) return;
      setState(() {
        _meta = m;
        _paketId = null;
        if (m.adaylar.isNotEmpty) {
          _adayId = m.adaylar.first['id'] as int?;
        }
        if (m.isletmeler.isNotEmpty) {
          _isletmeId = m.isletmeler.first['id'] as int?;
        }
      });
    } catch (e) {
      if (mounted) setState(() => _hata = e.toString());
    }
  }

  double get _paketTutar {
    final m = _meta;
    if (m == null || _paketId == null) return 0;
    final p = m.paketler.where((e) => e['id'] == _paketId).cast<Map<String, dynamic>>().toList();
    final aylik = p.isEmpty ? 0.0 : ((p.first['aylik'] as num?)?.toDouble() ?? 0);
    var t = aylik * _ay;
    if (_ay >= m.yillikEsik && m.yillikOran > 0) t *= (1 - m.yillikOran);
    return t;
  }

  double get _hwTutar {
    final m = _meta;
    if (m == null) return 0;
    var t = 0.0;
    for (final u in m.donanim) {
      final id = u['id'] as int? ?? 0;
      final adet = _hw[id] ?? 0;
      if (adet <= 0) continue;
      t += ((u['fiyat'] as num?)?.toDouble() ?? 0) * adet;
    }
    return t;
  }

  String _fmt(double n) => '${n.toStringAsFixed(0)} ₺';

  Future<void> _olustur({required bool sms}) async {
    if (_paketId == null && _hwTutar <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Paket veya en az bir cihaz seçin.')),
      );
      return;
    }
    if (_hedefTip == 'aday' && _adayId == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Aday seçin.')));
      return;
    }
    if (_hedefTip == 'isletme' && _isletmeId == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('İşletme seçin.')));
      return;
    }
    setState(() => _gonder = true);
    try {
      final hw = <Map<String, dynamic>>[];
      _hw.forEach((id, adet) {
        if (adet > 0) hw.add({'id': id, 'adet': adet});
      });
      final s = context.read<AppState>();
      final j = await s.api.teklifGonder(
        s.token,
        hedefTip: _hedefTip,
        adayId: _hedefTip == 'aday' ? _adayId : null,
        isletmeId: _hedefTip == 'isletme' ? _isletmeId : null,
        paketId: _paketId,
        ay: _ay,
        hw: hw,
        sms: sms,
      );
      if (!mounted) return;
      final url = j['url'] as String? ?? '';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(j['mesaj'] as String? ?? 'Gönderildi'), duration: const Duration(seconds: 5)),
      );
      if (url.isNotEmpty && !sms) {
        await Clipboard.setData(ClipboardData(text: url));
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Link panoya kopyalandı. 24 saat geçerli.')),
          );
        }
      } else if (url.isNotEmpty) {
        await showDialog<void>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Teklif'),
            content: Text('${j['mesaj'] ?? ''}\n\n$url'),
            actions: [
              TextButton(
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: url));
                  if (ctx.mounted) Navigator.pop(ctx);
                },
                child: const Text('Linki kopyala'),
              ),
              TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Tamam')),
            ],
          ),
        );
      }
    } on SahaApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _gonder = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final m = _meta;
    return Scaffold(
      appBar: AppBar(title: const Text('Teklif')),
      body: m == null
          ? Center(child: _hata != null ? Text(_hata!) : const CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                const Text('Hedef', style: TextStyle(fontWeight: FontWeight.w900)),
                const SizedBox(height: 8),
                SegmentedButton<String>(
                  segments: const [
                    ButtonSegment(value: 'aday', label: Text('Aday')),
                    ButtonSegment(value: 'isletme', label: Text('İşletme')),
                  ],
                  selected: {_hedefTip},
                  onSelectionChanged: (s) => setState(() => _hedefTip = s.first),
                ),
                const SizedBox(height: 12),
                if (_hedefTip == 'aday')
                  DropdownButtonFormField<int>(
                    value: m.adaylar.any((e) => e['id'] == _adayId) ? _adayId : null,
                    decoration: const InputDecoration(labelText: 'Aday işletme'),
                    items: m.adaylar
                        .map(
                          (a) => DropdownMenuItem(
                            value: a['id'] as int,
                            child: Text('${a['isletme_adi']}'),
                          ),
                        )
                        .toList(),
                    onChanged: (v) => setState(() => _adayId = v),
                  )
                else
                  DropdownButtonFormField<int>(
                    value: m.isletmeler.any((e) => e['id'] == _isletmeId) ? _isletmeId : null,
                    decoration: const InputDecoration(labelText: 'Mevcut işletme'),
                    items: m.isletmeler
                        .map(
                          (a) => DropdownMenuItem(
                            value: a['id'] as int,
                            child: Text('${a['isletme_adi']}'),
                          ),
                        )
                        .toList(),
                    onChanged: (v) => setState(() => _isletmeId = v),
                  ),
                const SizedBox(height: 16),
                const Text('Paket (isteğe bağlı)', style: TextStyle(fontWeight: FontWeight.w900)),
                const SizedBox(height: 8),
                ListTile(
                  selected: _paketId == null,
                  tileColor: Colors.white,
                  selectedTileColor: const Color(0xFFEEF2FF),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                    side: BorderSide(color: _paketId == null ? const Color(0xFF4F46E5) : const Color(0xFFE2E8F0)),
                  ),
                  title: const Text('Paket yok — sadece cihaz / ekstra', style: TextStyle(fontWeight: FontWeight.w800)),
                  onTap: () => setState(() => _paketId = null),
                ),
                const SizedBox(height: 8),
                ...m.paketler.map((p) {
                  final id = p['id'] as int? ?? 0;
                  final on = id == _paketId;
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      selected: on,
                      tileColor: Colors.white,
                      selectedTileColor: const Color(0xFFEEF2FF),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(color: on ? const Color(0xFF4F46E5) : const Color(0xFFE2E8F0)),
                      ),
                      title: Text('${p['ad']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                      subtitle: Text('${_fmt((p['aylik'] as num?)?.toDouble() ?? 0)} / ay'),
                      onTap: () => setState(() => _paketId = id),
                    ),
                  );
                }),
                if (_paketId != null) ...[
                  const SizedBox(height: 8),
                  const Text('Süre', style: TextStyle(fontWeight: FontWeight.w900)),
                  Wrap(
                    spacing: 8,
                    children: [1, 3, 6, 12, 24]
                        .map(
                          (ay) => ChoiceChip(
                            selected: _ay == ay,
                            label: Text('$ay ay'),
                            onSelected: (_) => setState(() => _ay = ay),
                          ),
                        )
                        .toList(),
                  ),
                ],
                const SizedBox(height: 16),
                const Text('Donanım', style: TextStyle(fontWeight: FontWeight.w900)),
                ...m.donanim.map((u) {
                  final id = u['id'] as int? ?? 0;
                  final adet = _hw[id] ?? 0;
                  return ListTile(
                    title: Text('${u['ad']}'),
                    subtitle: Text(_fmt((u['fiyat'] as num?)?.toDouble() ?? 0)),
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          onPressed: () => setState(() {
                            if (adet <= 1) {
                              _hw.remove(id);
                            } else {
                              _hw[id] = adet - 1;
                            }
                          }),
                          icon: const Icon(Icons.remove_circle_outline),
                        ),
                        Text('$adet', style: const TextStyle(fontWeight: FontWeight.w900)),
                        IconButton(
                          onPressed: () => setState(() => _hw[id] = adet + 1),
                          icon: const Icon(Icons.add_circle_outline),
                        ),
                      ],
                    ),
                  );
                }),
                const Divider(),
                ListTile(
                  title: const Text('Paket'),
                  trailing: Text(_fmt(_paketTutar), style: const TextStyle(fontWeight: FontWeight.w800)),
                ),
                ListTile(
                  title: const Text('Donanım'),
                  trailing: Text(_fmt(_hwTutar), style: const TextStyle(fontWeight: FontWeight.w800)),
                ),
                ListTile(
                  title: const Text('Toplam', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 18)),
                  trailing: Text(
                    _fmt(_paketTutar + _hwTutar),
                    style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 18, color: Color(0xFF4F46E5)),
                  ),
                ),
                Text(
                  'Teklif 24 saat geçerlidir. Müşteriye SMS ile ödeme sayfası gider.',
                  style: TextStyle(color: Colors.blueGrey.shade600, fontSize: 13),
                ),
                const SizedBox(height: 12),
                OutlinedButton(
                  onPressed: _gonder ? null : () => _olustur(sms: false),
                  child: const Text('Teklif linki kopyala'),
                ),
                const SizedBox(height: 8),
                FilledButton(
                  onPressed: _gonder ? null : () => _olustur(sms: true),
                  child: Text(_gonder ? 'Gönderiliyor…' : 'Teklif gönder'),
                ),
              ],
            ),
    );
  }
}
