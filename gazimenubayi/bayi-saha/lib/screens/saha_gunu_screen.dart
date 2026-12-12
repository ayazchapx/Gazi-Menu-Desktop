import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/app_theme.dart';
import '../models/aday.dart';
import '../services/app_state.dart';
import '../widgets/saha_ui.dart';
import 'aday_detay_screen.dart';

class SahaGunuScreen extends StatefulWidget {
  const SahaGunuScreen({super.key});

  @override
  State<SahaGunuScreen> createState() => _SahaGunuScreenState();
}

class _SahaGunuScreenState extends State<SahaGunuScreen> {
  Map<String, dynamic>? _d;
  String? _hata;
  bool _yukleniyor = true;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  Future<void> _yukle() async {
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'saha_gunu');
      if (mounted) {
        setState(() {
          _d = j;
          _hata = null;
          _yukleniyor = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _hata = e.toString();
          _yukleniyor = false;
        });
      }
    }
  }

  Future<void> _ac(String url) async {
    if (url.isEmpty) return;
    await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
  }

  Future<void> _tamamla(Aday a) async {
    try {
      final s = context.read<AppState>();
      await s.api.adayDurum(s.token, a.id, durum: 'ziyaret_edildi');
      await _yukle();
      if (!mounted) return;
      final kalan = (_d?['randevular'] as List<dynamic>? ?? []);
      if (kalan.isNotEmpty) {
        final n = Aday.fromJson(Map<String, dynamic>.from(kalan.first as Map));
        sahaSnack(context, 'Sıradaki: ${n.isletmeAdi}');
      }
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  Future<void> _gecKaldim(Aday a) async {
    final metin = Uri.encodeComponent('Merhaba, biraz gecikeceğim. ${a.isletmeAdi} randevusu.');
    if (a.whatsapp.isNotEmpty) {
      final base = a.whatsapp.contains('?') ? a.whatsapp.split('?').first : a.whatsapp;
      await _ac('$base?text=$metin');
      return;
    }
    if (a.telefon.isNotEmpty) {
      await _ac('tel:${a.telefon}');
    }
  }

  Future<void> _yenilemeHarita(Map<String, dynamic> y) async {
    final maps = y['maps_url'] as String? ?? '';
    if (maps.isNotEmpty) {
      await _ac(maps);
      return;
    }
    final adres = '${y['ilce'] ?? ''} ${y['il'] ?? ''}'.trim();
    if (adres.isNotEmpty) {
      await _ac('https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(adres)}');
      return;
    }
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.best, timeLimit: Duration(seconds: 20)),
      );
      await _ac('https://www.google.com/maps/search/?api=1&query=${pos.latitude},${pos.longitude}');
    } catch (_) {
      if (mounted) sahaSnack(context, 'Adres yok; konum alınamadı.');
    }
  }

  String _rotaMaps(List<Map<String, dynamic>> rota) {
    final qs = rota
        .map((r) {
          final a = '${r['adres'] ?? ''} ${r['ilce'] ?? ''} ${r['il'] ?? ''}'.trim();
          return a;
        })
        .where((s) => s.isNotEmpty)
        .map(Uri.encodeComponent)
        .toList();
    if (qs.length >= 2) {
      return 'https://www.google.com/maps/dir/${qs.join('/')}';
    }
    if (qs.length == 1) {
      return 'https://www.google.com/maps/search/?api=1&query=${qs.first}';
    }
    return '';
  }

  @override
  Widget build(BuildContext context) {
    final randevular = (_d?['randevular'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final rota = (_d?['rota'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final yakinda = (_d?['yakinda'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final rotaUrl = _rotaMaps(rota.isNotEmpty ? rota : randevular);

    return Scaffold(
      appBar: AppBar(title: const Text('Saha günü')),
      body: RefreshIndicator(
        onRefresh: _yukle,
        child: _yukleniyor && _d == null
            ? ListView(children: const [SizedBox(height: 140), Center(child: CircularProgressIndicator())])
            : ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                children: [
                  if (_hata != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Text(_hata!, style: const TextStyle(color: Colors.red, fontWeight: FontWeight.w700)),
                    ),
                  _RotaHero(
                    randevu: randevular.length,
                    durak: rota.isNotEmpty ? rota.length : randevular.length,
                    yenileme: yakinda.length,
                    onHarita: rotaUrl.isEmpty ? null : () => _ac(rotaUrl),
                  ),
                  const SizedBox(height: 18),
                  SahaSection('Randevular', action: Text('${randevular.length}', style: const TextStyle(fontWeight: FontWeight.w900, color: AppTheme.indigo))),
                  if (randevular.isEmpty)
                    const _BosKart('Bugün randevu yok.', 'Aday detayından randevu saati koyunca burada durak olur.')
                  else
                    ...randevular.asMap().entries.map((e) {
                      final a = Aday.fromJson(e.value);
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: _DurakKart(
                          sira: e.key + 1,
                          aday: a,
                          onAday: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => AdayDetayScreen(id: a.id))),
                          onZiyaret: a.maps.isEmpty ? null : () => _ac(a.maps),
                          onWa: a.whatsapp.isEmpty ? null : () => _ac(a.whatsapp),
                          onGec: () => _gecKaldim(a),
                          onTamam: () => _tamamla(a),
                        ),
                      );
                    }),
                  const SizedBox(height: 10),
                  SahaSection('Yenileme', action: Text('${yakinda.length}', style: const TextStyle(fontWeight: FontWeight.w900, color: AppTheme.amber))),
                  if (yakinda.isEmpty)
                    const _BosKart('14 gün içinde biten üyelik yok.', 'Yaklaşan paket bitişleri burada çıkar.')
                  else
                    ...yakinda.map((y) {
                      final wa = (y['wa_url'] as String? ?? y['whatsapp'] as String? ?? '').toString();
                      final tel = (y['tel_url'] as String? ?? '').toString();
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: _YenilemeKart(
                          y: y,
                          onZiyaret: () => _yenilemeHarita(y),
                          onWa: wa.isEmpty ? null : () => _ac(wa),
                          onAra: tel.isEmpty ? null : () => _ac(tel),
                        ),
                      );
                    }),
                ],
              ),
      ),
    );
  }
}

class _RotaHero extends StatelessWidget {
  const _RotaHero({
    required this.randevu,
    required this.durak,
    required this.yenileme,
    this.onHarita,
  });

  final int randevu;
  final int durak;
  final int yenileme;
  final VoidCallback? onHarita;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 16),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(24),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF0F172A), Color(0xFF1E1B4B), Color(0xFF0E7490)],
        ),
        boxShadow: const [BoxShadow(color: Color(0x330F172A), blurRadius: 24, offset: Offset(0, 10))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(sahaGunBaslik().toUpperCase(), style: const TextStyle(color: Color(0xFFA5F3FC), fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 1.2)),
          const SizedBox(height: 6),
          const Text('Bugünkü rota', style: TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w900, letterSpacing: -0.4)),
          const SizedBox(height: 6),
          const Text(
            'Randevular sırayla. Yenilemeleri ziyaret veya WhatsApp ile kapatın.',
            style: TextStyle(color: Color(0xFFCBD5E1), fontWeight: FontWeight.w600, height: 1.35),
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _HeroChip('$randevu randevu'),
              _HeroChip('$durak durak'),
              _HeroChip('$yenileme yenileme'),
            ],
          ),
          if (onHarita != null) ...[
            const SizedBox(height: 14),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: onHarita,
                style: FilledButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: AppTheme.ink,
                ),
                icon: const Icon(Icons.map_outlined),
                label: const Text('Rotayı haritada aç'),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _HeroChip extends StatelessWidget {
  const _HeroChip(this.t);
  final String t;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(10)),
      child: Text(t, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800)),
    );
  }
}

class _DurakKart extends StatelessWidget {
  const _DurakKart({
    required this.sira,
    required this.aday,
    required this.onAday,
    required this.onGec,
    required this.onTamam,
    this.onZiyaret,
    this.onWa,
  });

  final int sira;
  final Aday aday;
  final VoidCallback onAday;
  final VoidCallback onGec;
  final VoidCallback onTamam;
  final VoidCallback? onZiyaret;
  final VoidCallback? onWa;

  @override
  Widget build(BuildContext context) {
    return SahaCard(
      onTap: onAday,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 36,
                height: 36,
                alignment: Alignment.center,
                decoration: const BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(colors: [AppTheme.indigo, Color(0xFF0891B2)]),
                ),
                child: Text('$sira', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 13)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(aday.isletmeAdi, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16, letterSpacing: -0.2)),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        if (aday.randevuTarihi.isNotEmpty)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(color: const Color(0xFFEEF2FF), borderRadius: BorderRadius.circular(8)),
                            child: Text(sahaSaat(aday.randevuTarihi), style: const TextStyle(color: AppTheme.indigo, fontWeight: FontWeight.w800, fontSize: 12)),
                          ),
                        if (aday.konumEtiket.isNotEmpty)
                          Text(aday.konumEtiket, style: const TextStyle(color: AppTheme.muted, fontWeight: FontWeight.w700, fontSize: 12)),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _Aksiyon(etiket: 'Aday', dolu: true, onTap: onAday),
              if (onZiyaret != null) _Aksiyon(etiket: 'Yol', onTap: onZiyaret!),
              if (onWa != null) _Aksiyon(etiket: 'WhatsApp', yesil: true, onTap: onWa!),
              _Aksiyon(etiket: 'Geç kaldım', onTap: onGec),
              _Aksiyon(etiket: 'Durak tamam', dolu: true, onTap: onTamam),
            ],
          ),
        ],
      ),
    );
  }
}

class _YenilemeKart extends StatelessWidget {
  const _YenilemeKart({required this.y, required this.onZiyaret, this.onWa, this.onAra});

  final Map<String, dynamic> y;
  final VoidCallback onZiyaret;
  final VoidCallback? onWa;
  final VoidCallback? onAra;

  @override
  Widget build(BuildContext context) {
    final gun = (y['gun_kaldi'] as num?)?.toInt() ?? 0;
    return SahaCard(
      color: const Color(0xFFFFFBEB),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 36,
                height: 36,
                alignment: Alignment.center,
                decoration: const BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(colors: [Color(0xFFD97706), Color(0xFFF59E0B)]),
                ),
                child: Text('$gun', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 12)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${y['isletme_adi'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                    const SizedBox(height: 4),
                    Text(
                      '$gun gün · ${y['paket_bitis'] ?? ''}',
                      style: const TextStyle(color: Color(0xFFB45309), fontWeight: FontWeight.w800, fontSize: 12),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _Aksiyon(etiket: 'Ziyaret', dolu: true, onTap: onZiyaret),
              if (onAra != null) _Aksiyon(etiket: 'Ara', onTap: onAra!),
              if (onWa != null) _Aksiyon(etiket: 'WhatsApp', yesil: true, onTap: onWa!),
            ],
          ),
        ],
      ),
    );
  }
}

class _Aksiyon extends StatelessWidget {
  const _Aksiyon({required this.etiket, required this.onTap, this.dolu = false, this.yesil = false});
  final String etiket;
  final VoidCallback onTap;
  final bool dolu;
  final bool yesil;

  @override
  Widget build(BuildContext context) {
    final bg = dolu ? AppTheme.ink : (yesil ? const Color(0xFFECFDF5) : Colors.white);
    final fg = dolu ? Colors.white : (yesil ? const Color(0xFF047857) : AppTheme.ink);
    final border = yesil ? const Color(0xFFA7F3D0) : AppTheme.line;
    return Material(
      color: bg,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: dolu ? AppTheme.ink : border),
          ),
          child: Text(etiket, style: TextStyle(color: fg, fontWeight: FontWeight.w800, fontSize: 12)),
        ),
      ),
    );
  }
}

class _BosKart extends StatelessWidget {
  const _BosKart(this.baslik, this.aciklama);
  final String baslik;
  final String aciklama;

  @override
  Widget build(BuildContext context) {
    return SahaCard(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Column(
          children: [
            Text(baslik, style: const TextStyle(fontWeight: FontWeight.w900, color: AppTheme.muted)),
            const SizedBox(height: 4),
            Text(aciklama, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w600, color: AppTheme.muted, fontSize: 12)),
          ],
        ),
      ),
    );
  }
}
