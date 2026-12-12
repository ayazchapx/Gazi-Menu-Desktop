import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../widgets/saha_ui.dart';
import 'market_odeme_screen.dart';

class MarketScreen extends StatefulWidget {
  const MarketScreen({super.key, this.isletmeId});
  final int? isletmeId;

  @override
  State<MarketScreen> createState() => _MarketScreenState();
}

class _MarketScreenState extends State<MarketScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  Map<String, dynamic>? _kat;
  List<Map<String, dynamic>> _siparis = [];
  final Map<int, int> _sepet = {};
  int? _isletmeId;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _isletmeId = widget.isletmeId;
    _yukle();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _yukle() async {
    final s = context.read<AppState>();
    final kat = await s.api.call(s.token, 'market_katalog');
    final sip = await s.api.call(s.token, 'market_siparisler');
    if (!mounted) return;
    setState(() {
      _kat = kat;
      _siparis = (sip['siparisler'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      _isletmeId ??= ((kat['isletmeler'] as List<dynamic>? ?? []).cast<dynamic>().isNotEmpty)
          ? (kat['isletmeler'] as List)[0]['id'] as int?
          : null;
    });
  }

  List<Map<String, dynamic>> get _sepetJson {
    final out = <Map<String, dynamic>>[];
    _sepet.forEach((id, adet) {
      if (adet > 0) out.add({'id': id, 'adet': adet, 'type': 'hardware'});
    });
    return out;
  }

  @override
  Widget build(BuildContext context) {
    final urunler = (_kat?['urunler'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final isletmeler = (_kat?['isletmeler'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    return Scaffold(
      appBar: AppBar(
        title: const Text('Market'),
        bottom: TabBar(controller: _tabs, tabs: const [Tab(text: 'Katalog'), Tab(text: 'Siparişler')]),
      ),
      body: TabBarView(
        controller: _tabs,
        children: [
          ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (isletmeler.isNotEmpty)
                DropdownButtonFormField<int>(
                  value: isletmeler.any((i) => i['id'] == _isletmeId) ? _isletmeId : null,
                  decoration: const InputDecoration(labelText: 'İşletme'),
                  items: isletmeler
                      .map((i) => DropdownMenuItem(value: i['id'] as int, child: Text('${i['isletme_adi']}')))
                      .toList(),
                  onChanged: (v) => setState(() => _isletmeId = v),
                ),
              const SizedBox(height: 12),
              ...urunler.map((u) {
                final id = u['id'] as int? ?? 0;
                final adet = _sepet[id] ?? 0;
                return ListTile(
                  title: Text('${u['ad']}'),
                  subtitle: Text(
                    [
                      if ((u['kategori'] as String? ?? '').isNotEmpty) '${u['kategori']}',
                      sahaTl(u['fiyat']),
                    ].join(' · '),
                  ),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      IconButton(onPressed: () => setState(() { if (adet <= 1) { _sepet.remove(id); } else { _sepet[id] = adet - 1; } }), icon: const Icon(Icons.remove)),
                      Text('$adet', style: const TextStyle(fontWeight: FontWeight.w900)),
                      IconButton(onPressed: () => setState(() => _sepet[id] = adet + 1), icon: const Icon(Icons.add)),
                    ],
                  ),
                );
              }),
              const SizedBox(height: 12),
              if (_kat != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                    'Kargo ${sahaTl(_kat!['kargo_ucret'])} · eşik ${sahaTl(_kat!['kargo_esik'])}',
                    style: const TextStyle(color: Color(0xFF64748B)),
                  ),
                ),
              FilledButton(
                onPressed: _sepetJson.isEmpty || _isletmeId == null
                    ? null
                    : () async {
                        await Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => MarketOdemeScreen(isletmeId: _isletmeId!, sepet: _sepetJson),
                          ),
                        );
                        _yukle();
                      },
                child: const Text('Sepeti onayla · öde'),
              ),
            ],
          ),
          RefreshIndicator(
            onRefresh: _yukle,
            child: ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: _siparis.length,
              itemBuilder: (_, i) {
                final s = _siparis[i];
                return ListTile(
                  tileColor: Colors.white,
                  title: Text('${s['siparis_no']}'),
                  subtitle: Text('${s['isletme_adi']} · ${s['tarih']}'),
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(sahaTl(s['tutar']), style: const TextStyle(fontWeight: FontWeight.w900)),
                      if (s['durum'] != null) Text('${s['durum']}', style: const TextStyle(fontSize: 12, color: Color(0xFF64748B))),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
