import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models/aday.dart';
import '../services/app_state.dart';
import 'aday_detay_screen.dart';
import 'aday_yeni_screen.dart';

class AdaylarScreen extends StatefulWidget {
  const AdaylarScreen({super.key});

  @override
  State<AdaylarScreen> createState() => _AdaylarScreenState();
}

class _AdaylarScreenState extends State<AdaylarScreen> {
  final _q = TextEditingController();
  String _tab = 'all';
  List<Aday> _liste = [];
  Map<String, int> _sayac = {};
  List<DurumSecenek> _durumlar = [];
  int _toplam = 0;
  bool _yukleniyor = true;
  String? _hata;

  List<String> _iller = [];
  Map<String, dynamic>? _taramaIs;
  bool _taramaPoll = false;

  @override
  void initState() {
    super.initState();
    _yukle();
    _taramaDurumYukle();
  }

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  Future<void> _yukle({String sort = 'yeni', double? lat, double? lng}) async {
    setState(() {
      _yukleniyor = true;
      _hata = null;
    });
    try {
      final state = context.read<AppState>();
      final r = await state.api.adaylar(
        state.token,
        tab: _tab,
        q: _q.text,
        sort: sort,
        lat: lat,
        lng: lng,
      );
      if (!mounted) return;
      setState(() {
        _liste = r.adaylar;
        _sayac = r.sayac;
        _durumlar = r.durumlar;
        _toplam = r.toplam;
      });
    } catch (e) {
      if (mounted) setState(() => _hata = e.toString());
    } finally {
      if (mounted) setState(() => _yukleniyor = false);
    }
  }

  Future<void> _taramaDurumYukle() async {
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'sehir_tarama_durum', {});
      if (!mounted) return;
      final iller = j['iller'];
      setState(() {
        if (iller is List) {
          _iller = iller.map((e) => '$e').toList();
        }
        final isMap = j['is'];
        _taramaIs = isMap is Map ? Map<String, dynamic>.from(isMap) : null;
      });
      final calisiyor = _taramaIs?['calisiyor'] == true;
      if (calisiyor && !_taramaPoll) {
        _taramaPoll = true;
        Future<void>.delayed(const Duration(seconds: 40), () async {
          _taramaPoll = false;
          if (!mounted) return;
          await _taramaDurumYukle();
          await _yukle();
        });
      }
    } catch (_) {
      // sessiz — ekran yine de çalışır
    }
  }

  Future<void> _sehirTara() async {
    if (_iller.isEmpty) {
      await _taramaDurumYukle();
    }
    String? secilen;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setLocal) {
            return AlertDialog(
              title: const Text('Şehir tara'),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'İl seçin. Cafe, restoran ve benzeri işletmeler arka planda aday listenize eklenir — burada beklemeyin.',
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: secilen,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'İl'),
                    items: _iller
                        .map((i) => DropdownMenuItem(value: i, child: Text(i)))
                        .toList(),
                    onChanged: (v) => setLocal(() => secilen = v),
                  ),
                ],
              ),
              actions: [
                TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Vazgeç')),
                FilledButton(
                  onPressed: secilen == null || secilen!.isEmpty ? null : () => Navigator.pop(ctx, true),
                  child: const Text('Başlat'),
                ),
              ],
            );
          },
        );
      },
    );
    if (ok != true || secilen == null || !mounted) return;
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'sehir_tarama_baslat', {
        'sehir': secilen,
      });
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${j['mesaj'] ?? 'Tarama arka planda başladı.'}')),
      );
      final isMap = j['is'];
      setState(() {
        _taramaIs = isMap is Map ? Map<String, dynamic>.from(isMap) : _taramaIs;
      });
      await _taramaDurumYukle();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
      }
    }
  }

  Future<void> _konumaGore() async {
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) {
        perm = await Geolocator.requestPermission();
      }
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        await _yukle(sort: 'rota');
        return;
      }
      final pos = await Geolocator.getCurrentPosition(timeLimit: const Duration(seconds: 12));
      await _yukle(sort: 'rota', lat: pos.latitude, lng: pos.longitude);
    } catch (_) {
      await _yukle(sort: 'rota');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Adaylar ($_toplam)'),
        actions: [
          IconButton(
            tooltip: 'Şehir tara',
            onPressed: _sehirTara,
            icon: const Icon(Icons.travel_explore_outlined),
          ),
          IconButton(
            tooltip: 'Konuma göre sırala',
            onPressed: _konumaGore,
            icon: const Icon(Icons.near_me_outlined),
          ),
          IconButton(
            onPressed: () async {
              await Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AdayYeniScreen()));
              _yukle();
            },
            icon: const Icon(Icons.add),
          ),
        ],
      ),
      body: Column(
        children: [
          if (_taramaIs != null && (_taramaIs!['calisiyor'] == true || (_taramaIs!['durum']?.toString() ?? '') == 'bitti'))
            Material(
              color: const Color(0xFFEEF2FF),
              child: ListTile(
                dense: true,
                leading: Icon(
                  _taramaIs!['calisiyor'] == true ? Icons.hourglass_top : Icons.check_circle_outline,
                  color: const Color(0xFF4F46E5),
                ),
                title: Text(
                  '${_taramaIs!['sehir'] ?? ''} · ${_taramaIs!['mesaj'] ?? _taramaIs!['durum'] ?? ''}',
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                ),
                subtitle: Text(
                  'Adım ${_taramaIs!['adim'] ?? 0}/${_taramaIs!['toplam_adim'] ?? 0}'
                  ' · bulunan ${_taramaIs!['bulunan'] ?? 0}'
                  ' · eklenen ${_taramaIs!['eklenen'] ?? 0}',
                  style: const TextStyle(fontSize: 12),
                ),
              ),
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: TextField(
              controller: _q,
              decoration: const InputDecoration(
                hintText: 'İşletme, yetkili, telefon…',
                prefixIcon: Icon(Icons.search),
              ),
              onSubmitted: (_) => _yukle(),
            ),
          ),
          SizedBox(
            height: 42,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              children: [
                _chip('all', 'Tümü', _toplam),
                ..._durumlar.map((d) => _chip(d.id, d.etiket, _sayac[d.id] ?? 0)),
              ],
            ),
          ),
          if (_hata != null)
            Padding(
              padding: const EdgeInsets.all(12),
              child: Text(_hata!, style: const TextStyle(color: Colors.red)),
            ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _yukle,
              child: _yukleniyor && _liste.isEmpty
                  ? const Center(child: CircularProgressIndicator())
                  : ListView.separated(
                      padding: const EdgeInsets.all(16),
                      itemCount: _liste.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (context, i) {
                        final a = _liste[i];
                        return ListTile(
                          tileColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(18),
                            side: const BorderSide(color: Color(0xFFE2E8F0)),
                          ),
                          title: Text(a.isletmeAdi, style: const TextStyle(fontWeight: FontWeight.w900)),
                          subtitle: Text(
                            [a.durumEtiket, a.yetkili, a.konumEtiket].where((s) => s.isNotEmpty).join(' · '),
                          ),
                          trailing: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              if (a.telefon.isNotEmpty)
                                IconButton(
                                  tooltip: 'Ara',
                                  icon: const Icon(Icons.call_outlined),
                                  onPressed: () => launchUrl(Uri.parse('tel:${a.telefon}'), mode: LaunchMode.externalApplication),
                                ),
                              if (a.whatsapp.isNotEmpty)
                                IconButton(
                                  tooltip: 'WhatsApp',
                                  icon: const Icon(Icons.chat_outlined),
                                  onPressed: () => launchUrl(Uri.parse(a.whatsapp), mode: LaunchMode.externalApplication),
                                ),
                              const Icon(Icons.chevron_right),
                            ],
                          ),
                          onTap: () async {
                            await Navigator.of(context).push(
                              MaterialPageRoute(builder: (_) => AdayDetayScreen(id: a.id)),
                            );
                            _yukle();
                          },
                        );
                      },
                    ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _chip(String id, String label, int n) {
    final on = _tab == id;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
        selected: on,
        selectedColor: const Color(0xFFEEF2FF),
        backgroundColor: Colors.white,
        checkmarkColor: const Color(0xFF4F46E5),
        side: const BorderSide(color: Color(0xFFE2E8F0)),
        label: Text('$label $n', style: TextStyle(color: on ? const Color(0xFF4F46E5) : const Color(0xFF0F172A), fontWeight: FontWeight.w800)),
        onSelected: (_) {
          setState(() => _tab = id);
          _yukle();
        },
      ),
    );
  }
}
