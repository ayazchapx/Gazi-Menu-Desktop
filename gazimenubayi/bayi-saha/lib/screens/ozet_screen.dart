import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/app_theme.dart';
import '../models/aday.dart';
import '../services/app_state.dart';
import '../widgets/saha_ui.dart';
import 'aday_detay_screen.dart';
import 'aday_yeni_screen.dart';
import 'bildirimler_screen.dart';
import 'isletmeler_screen.dart';
import 'kayit_screen.dart';
import 'saha_kiti_screen.dart';
import 'teklif_screen.dart';

class OzetScreen extends StatefulWidget {
  const OzetScreen({super.key});

  @override
  State<OzetScreen> createState() => _OzetScreenState();
}

class _OzetScreenState extends State<OzetScreen> {
  Map<String, dynamic>? _ozet;
  String? _hata;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  Future<void> _yukle() async {
    final state = context.read<AppState>();
    try {
      final o = await state.api.ozet(state.token);
      if (mounted) {
        setState(() {
          _ozet = o;
          _hata = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _hata = e.toString());
    }
  }

  Future<void> _ac(String url) async {
    if (url.isEmpty) return;
    await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
  }

  Future<void> _kapidayim(Aday a) async {
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        if (!mounted) return;
        sahaSnack(context, 'Konum izni yok');
        return;
      }
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.best, timeLimit: Duration(seconds: 25)),
      );
      if (pos.accuracy > 80) {
        if (!mounted) return;
        sahaSnack(context, 'GPS doğruluğu ${pos.accuracy.round()} m — çok kaba. Dışarıda tekrar deneyin.');
        return;
      }
      if (!mounted) return;
      final s = context.read<AppState>();
      await s.api.adayKonum(
        s.token,
        a.id,
        adres: a.adres,
        enlem: pos.latitude,
        boylam: pos.longitude,
        dogruluk: pos.accuracy,
        kaynak: 'gps',
      );
      if (!mounted) return;
      sahaSnack(context, 'Konum kaydedildi · ${a.isletmeAdi}');
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => AdayDetayScreen(id: a.id)));
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  int _n(Map<String, dynamic> sayac, String k) => (sayac[k] as num?)?.toInt() ?? 0;

  @override
  Widget build(BuildContext context) {
    final session = context.watch<AppState>().session;
    final o = _ozet;
    final kayitLink = o?['kayit_link'] as String? ?? '';
    final sahaGunu = (o?['saha_gunu'] is Map) ? Map<String, dynamic>.from(o!['saha_gunu'] as Map) : <String, dynamic>{};
    final randevular = (sahaGunu['randevular'] as List<dynamic>? ?? [])
        .map((e) => Aday.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
    final yakinda = (sahaGunu['yakinda'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final bildirimN = (o?['bildirim_okunmamis'] as num?)?.toInt() ?? 0;
    final sayac = (o?['sayac'] is Map) ? Map<String, dynamic>.from(o!['sayac'] as Map) : <String, dynamic>{};
    final isletmeler = (o?['isletmeler'] is Map) ? Map<String, dynamic>.from(o!['isletmeler'] as Map) : <String, dynamic>{};
    final sonraki = randevular.isNotEmpty ? randevular.first : null;
    final ad = (o?['ad_soyad'] as String?)?.trim().isNotEmpty == true
        ? o!['ad_soyad'] as String
        : (session?.adSoyad ?? '');
    final ilkAd = ad.split(' ').first;

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Bugün', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900, letterSpacing: -0.3)),
            Text(sahaGunBaslik(), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.muted)),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Bildirimler',
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const BildirimlerScreen())),
            icon: Badge(
              isLabelVisible: bildirimN > 0,
              label: Text('$bildirimN'),
              child: const Icon(Icons.notifications_outlined),
            ),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AdayYeniScreen())),
        icon: const Icon(Icons.add),
        label: const Text('Yeni aday'),
      ),
      body: RefreshIndicator(
        onRefresh: _yukle,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 96),
          children: [
            if (_hata != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: SahaCard(
                  color: const Color(0xFFFFF1F2),
                  child: Text(_hata!, style: const TextStyle(color: Color(0xFFBE123C), fontWeight: FontWeight.w700)),
                ),
              ),
            if (o == null && _hata == null)
              const Padding(
                padding: EdgeInsets.only(top: 80),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (o != null) ...[
              _HeroGun(
                selam: '${sahaSelam()}${ilkAd.isNotEmpty ? ', $ilkAd' : ''}',
                randevu: randevular.length,
                yenileme: yakinda.length,
                sonrakiAd: sonraki?.isletmeAdi,
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: SahaKpi(
                      'Aday',
                      '${o['aday_toplam'] ?? 0}',
                      icon: Icons.people_outline,
                      tint: AppTheme.indigo,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: SahaKpi(
                      'Aktif işletme',
                      '${isletmeler['aktif'] ?? 0}',
                      icon: Icons.storefront_outlined,
                      tint: AppTheme.mint,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: SahaKpi(
                      'Yenileme',
                      '${isletmeler['yakinda'] ?? yakinda.length}',
                      icon: Icons.timelapse,
                      tint: AppTheme.amber,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              const SahaSection('Sıradaki durak'),
              if (sonraki != null)
                _DurakKart(
                  a: sonraki,
                  sira: 1,
                  toplam: randevular.length,
                  onKart: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => AdayDetayScreen(id: sonraki.id))),
                  onYol: sonraki.maps.isEmpty ? null : () => _ac(sonraki.maps),
                  onWa: sonraki.whatsapp.isEmpty ? null : () => _ac(sonraki.whatsapp),
                  onAra: sonraki.telefon.isEmpty ? null : () => _ac('tel:${sonraki.telefon}'),
                  onKapi: () => _kapidayim(sonraki),
                )
              else
                SahaCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(Icons.route_outlined, color: AppTheme.indigo, size: 28),
                      const SizedBox(height: 10),
                      const Text('Bugün randevu yok', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                      const SizedBox(height: 4),
                      const Text(
                        'Aday ekleyin, randevu koyun veya rotadan durak açın. Gün dolunca burası sıradaki kapı olur.',
                        style: TextStyle(color: AppTheme.muted, fontWeight: FontWeight.w600, height: 1.35),
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        children: [
                          FilledButton(
                            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AdayYeniScreen())),
                            child: const Text('Aday ekle'),
                          ),
                          OutlinedButton(
                            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SahaKitiScreen())),
                            child: const Text('Demo aç'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              if (randevular.length > 1) ...[
                const SahaSection('Sonraki duraklar'),
                ...randevular.skip(1).take(4).toList().asMap().entries.map((e) {
                  final a = e.value;
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: SahaCard(
                      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => AdayDetayScreen(id: a.id))),
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      child: Row(
                        children: [
                          _SaatRozet(sahaSaat(a.randevuTarihi)),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(a.isletmeAdi, style: const TextStyle(fontWeight: FontWeight.w800)),
                                Text(
                                  [a.konumEtiket, a.yetkili].where((s) => s.isNotEmpty).join(' · '),
                                  style: const TextStyle(color: AppTheme.muted, fontSize: 12, fontWeight: FontWeight.w600),
                                ),
                              ],
                            ),
                          ),
                          if (a.maps.isNotEmpty)
                            IconButton(onPressed: () => _ac(a.maps), icon: const Icon(Icons.near_me_outlined)),
                        ],
                      ),
                    ),
                  );
                }),
              ],
              const SahaSection('Borudaki iş'),
              SahaCard(
                padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
                child: Row(
                  children: [
                    _Boru('Randevu', _n(sayac, 'randevu'), AppTheme.indigo),
                    _Boru('Ziyaret', _n(sayac, 'ziyaret_edildi'), const Color(0xFF0EA5E9)),
                    _Boru('İlgilendi', _n(sayac, 'ilgilendi'), AppTheme.mint),
                    _Boru('Teklif', _n(sayac, 'teklif'), AppTheme.amber),
                  ],
                ),
              ),
              if (yakinda.isNotEmpty) ...[
                SahaSection(
                  'Yenileme (3 gün)',
                  action: TextButton(
                    onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const IsletmelerScreen())),
                    child: const Text('Tümü'),
                  ),
                ),
                ...yakinda.take(3).map(
                      (y) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: SahaCard(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                          child: Row(
                            children: [
                              Container(
                                width: 44,
                                height: 44,
                                alignment: Alignment.center,
                                decoration: BoxDecoration(
                                  color: const Color(0xFFFFFBEB),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  '${y['gun_kaldi']}',
                                  style: const TextStyle(fontWeight: FontWeight.w900, color: AppTheme.amber),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('${y['isletme_adi']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                                    Text('${y['gun_kaldi']} gün kaldı', style: const TextStyle(color: AppTheme.muted, fontSize: 12)),
                                  ],
                                ),
                              ),
                              if ((y['wa_url'] as String? ?? '').isNotEmpty)
                                IconButton(
                                  tooltip: 'WhatsApp',
                                  onPressed: () => _ac(y['wa_url'] as String),
                                  icon: const Icon(Icons.chat_outlined),
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
              ],
              const SahaSection('Hızlı iş'),
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 10,
                crossAxisSpacing: 10,
                childAspectRatio: 1.35,
                children: [
                  _HizliKart(
                    'Demo / saha kiti',
                    'Menü ve hazır metin',
                    Icons.qr_code_2,
                    const Color(0xFFEEF2FF),
                    AppTheme.indigo,
                    () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SahaKitiScreen())),
                  ),
                  _HizliKart(
                    'Teklif',
                    'Paketi hesapla',
                    Icons.calculate_outlined,
                    const Color(0xFFECFDF5),
                    AppTheme.mint,
                    () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const TeklifScreen())),
                  ),
                  _HizliKart(
                    'İşletme kaydı',
                    '2 ekran, kapıda',
                    Icons.person_add_alt_1,
                    const Color(0xFFFFF7ED),
                    AppTheme.amber,
                    () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const KayitScreen())),
                  ),
                  _HizliKart(
                    'İşletmeler',
                    'Portföy ve yenileme',
                    Icons.store_outlined,
                    const Color(0xFFF0F9FF),
                    const Color(0xFF0284C7),
                    () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const IsletmelerScreen())),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              SahaCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Davet kodu', style: TextStyle(fontWeight: FontWeight.w900)),
                    const SizedBox(height: 4),
                    Text(
                      'Komisyon %${o['komisyon_orani'] ?? '-'} · kodu işletmeye değil, sizin kaydınıza gelir.',
                      style: const TextStyle(color: AppTheme.muted, fontSize: 12, fontWeight: FontWeight.w600),
                    ),
                    if ((o['davet_kodu'] as String? ?? '').isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              o['davet_kodu'] as String,
                              style: const TextStyle(fontWeight: FontWeight.w900, letterSpacing: 1.2, fontSize: 16),
                            ),
                          ),
                          IconButton(
                            onPressed: () {
                              Clipboard.setData(ClipboardData(text: kayitLink.isNotEmpty ? kayitLink : o['davet_kodu'] as String));
                              sahaSnack(context, 'Kopyalandı');
                            },
                            icon: const Icon(Icons.copy),
                          ),
                          if (kayitLink.isNotEmpty)
                            IconButton(onPressed: () => Share.share('GaziMenu kayıt: $kayitLink'), icon: const Icon(Icons.share)),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _HeroGun extends StatelessWidget {
  const _HeroGun({required this.selam, required this.randevu, required this.yenileme, this.sonrakiAd});
  final String selam;
  final int randevu;
  final int yenileme;
  final String? sonrakiAd;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 16),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF4338CA), Color(0xFF4F46E5), Color(0xFF6366F1)],
        ),
        boxShadow: const [BoxShadow(color: Color(0x334F46E5), blurRadius: 24, offset: Offset(0, 12))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(selam, style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w900, letterSpacing: -0.4)),
          const SizedBox(height: 6),
          Text(
            randevu > 0
                ? (sonrakiAd == null ? 'Bugün $randevu randevu.' : 'Bugün $randevu randevu · ilk durak $sonrakiAd')
                : (yenileme > 0 ? 'Randevu yok, $yenileme yenileme bekliyor.' : 'Rota boş. Kapıdan aday toplayın.'),
            style: const TextStyle(color: Color(0xFFC7D2FE), fontWeight: FontWeight.w600, height: 1.35),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              _HeroChip('$randevu randevu'),
              const SizedBox(width: 8),
              _HeroChip('$yenileme yenileme'),
            ],
          ),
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
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(999)),
      child: Text(t, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 12)),
    );
  }
}

class _DurakKart extends StatelessWidget {
  const _DurakKart({
    required this.a,
    required this.sira,
    required this.toplam,
    required this.onKart,
    required this.onKapi,
    this.onYol,
    this.onWa,
    this.onAra,
  });
  final Aday a;
  final int sira;
  final int toplam;
  final VoidCallback onKart;
  final VoidCallback onKapi;
  final VoidCallback? onYol;
  final VoidCallback? onWa;
  final VoidCallback? onAra;

  @override
  Widget build(BuildContext context) {
    return SahaCard(
      onTap: onKart,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _SaatRozet(sahaSaat(a.randevuTarihi)),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(a.isletmeAdi, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17, letterSpacing: -0.2)),
                    Text(
                      [if (a.konumEtiket.isNotEmpty) a.konumEtiket, if (a.yetkili.isNotEmpty) a.yetkili].join(' · '),
                      style: const TextStyle(color: AppTheme.muted, fontWeight: FontWeight.w600, fontSize: 13),
                    ),
                  ],
                ),
              ),
              Text('$sira/$toplam', style: const TextStyle(color: AppTheme.muted, fontWeight: FontWeight.w800, fontSize: 12)),
            ],
          ),
          if (a.adres.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(a.adres, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: AppTheme.ink, height: 1.3)),
          ],
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: FilledButton.icon(onPressed: onKapi, icon: const Icon(Icons.pin_drop_outlined, size: 18), label: const Text('Kapıdayım')),
              ),
              if (onYol != null) ...[
                const SizedBox(width: 8),
                IconButton.filledTonal(onPressed: onYol, icon: const Icon(Icons.near_me_outlined)),
              ],
              if (onAra != null) ...[
                const SizedBox(width: 4),
                IconButton.filledTonal(onPressed: onAra, icon: const Icon(Icons.call_outlined)),
              ],
              if (onWa != null) ...[
                const SizedBox(width: 4),
                IconButton.filledTonal(onPressed: onWa, icon: const Icon(Icons.chat_outlined)),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

class _SaatRozet extends StatelessWidget {
  const _SaatRozet(this.t);
  final String t;
  @override
  Widget build(BuildContext context) {
    return Container(
      width: 54,
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: BoxDecoration(color: const Color(0xFFEEF2FF), borderRadius: BorderRadius.circular(14)),
      child: Column(
        children: [
          Text(t.contains(':') ? t.split(':').first : t, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16, color: AppTheme.indigo)),
          if (t.contains(':'))
            Text(t.split(':').last, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 11, color: AppTheme.indigo)),
        ],
      ),
    );
  }
}

class _Boru extends StatelessWidget {
  const _Boru(this.k, this.n, this.c);
  final String k;
  final int n;
  final Color c;
  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Column(
          children: [
            Text('$n', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 20, color: c)),
            const SizedBox(height: 2),
            Text(k, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: AppTheme.muted)),
          ],
        ),
      ),
    );
  }
}

class _HizliKart extends StatelessWidget {
  const _HizliKart(this.t, this.s, this.icon, this.bg, this.fg, this.onTap);
  final String t;
  final String s;
  final IconData icon;
  final Color bg;
  final Color fg;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(20),
        child: Ink(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: AppTheme.line),
            color: Colors.white,
          ),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)),
                  child: Icon(icon, color: fg, size: 20),
                ),
                const Spacer(),
                Text(t, style: const TextStyle(fontWeight: FontWeight.w800, height: 1.15)),
                Text(s, style: const TextStyle(fontSize: 11, color: AppTheme.muted, fontWeight: FontWeight.w600)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
