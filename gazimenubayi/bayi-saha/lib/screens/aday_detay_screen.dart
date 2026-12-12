import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/app_theme.dart';
import '../models/aday.dart';
import '../services/app_state.dart';
import '../services/saha_api.dart';
import '../widgets/saha_ui.dart';
import 'aday_yeni_screen.dart';
import 'html_webview_screen.dart';
import 'kayit_screen.dart';
import 'konum_sec_screen.dart';
import 'saha_kiti_screen.dart';

class AdayDetayScreen extends StatefulWidget {
  const AdayDetayScreen({super.key, required this.id});
  final int id;

  @override
  State<AdayDetayScreen> createState() => _AdayDetayScreenState();
}

class _AdayDetayScreenState extends State<AdayDetayScreen> {
  Aday? _aday;
  String? _hata;
  bool _yukleniyor = true;
  final _adres = TextEditingController();
  final _not = TextEditingController();

  static const _sahaDurum = [
    DurumSecenek('randevu', 'Randevu'),
    DurumSecenek('ziyaret_edildi', 'Ziyaret'),
    DurumSecenek('ilgilendi', 'İlgilendi'),
    DurumSecenek('teklif', 'Teklif'),
    DurumSecenek('kayit', 'Kayıt oldu'),
    DurumSecenek('ilgilenmedi', 'İlgilenmedi'),
  ];

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  @override
  void dispose() {
    _adres.dispose();
    _not.dispose();
    super.dispose();
  }

  Future<void> _yukle() async {
    try {
      final state = context.read<AppState>();
      final a = await state.api.adayGet(state.token, widget.id);
      if (!mounted) return;
      _adres.text = a.adres;
      _not.text = a.notlar;
      setState(() {
        _aday = a;
        _yukleniyor = false;
      });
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

  DateTime _chipZaman(String kod) {
    final now = DateTime.now();
    if (kod == 'bugun14') return DateTime(now.year, now.month, now.day, 14);
    if (kod == 'yarin10') return DateTime(now.year, now.month, now.day, 10).add(const Duration(days: 1));
    if (kod == 'yarin14') return DateTime(now.year, now.month, now.day, 14).add(const Duration(days: 1));
    return now.add(const Duration(hours: 2));
  }

  Future<void> _durum(String sec, {String? randevuChip}) async {
    final a = _aday;
    if (a == null) return;
    String? randevu;
    String? kayip;
    if (sec == 'randevu') {
      if (randevuChip != null) {
        randevu = _chipZaman(randevuChip).toIso8601String();
      } else {
        final dt = await showDatePicker(
          context: context,
          firstDate: DateTime.now(),
          lastDate: DateTime.now().add(const Duration(days: 120)),
          initialDate: DateTime.now(),
        );
        if (dt == null || !mounted) return;
        final tm = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 14, minute: 0));
        if (tm == null) return;
        randevu = DateTime(dt.year, dt.month, dt.day, tm.hour, tm.minute).toIso8601String();
      }
    }
    if (sec == 'ilgilenmedi') {
      kayip = 'diger';
    }
    try {
      final state = context.read<AppState>();
      final g = await state.api.adayDurum(state.token, a.id, durum: sec, randevu: randevu, kayipNedeni: kayip);
      if (mounted) setState(() => _aday = g);
    } on SahaApiException catch (e) {
      if (mounted) sahaSnack(context, e.message);
    }
  }

  Future<void> _notEkle(String chip) async {
    final a = _aday;
    if (a == null) return;
    final base = _not.text.trim();
    final next = base.isEmpty ? chip : '$base · $chip';
    _not.text = next;
    try {
      final s = context.read<AppState>();
      final g = await s.api.adayKaydet(s.token, {
        'id': a.id,
        'isletme_adi': a.isletmeAdi,
        'yetkili': a.yetkili,
        'telefon': a.telefon,
        'email': a.email,
        'il': a.il,
        'ilce': a.ilce,
        'adres': _adres.text.trim(),
        'notlar': next,
      });
      if (mounted) setState(() => _aday = g);
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  Future<void> _kapidayim() async {
    final a = _aday;
    if (a == null) return;
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        if (mounted) sahaSnack(context, 'Konum izni yok');
        return;
      }
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.best,
          distanceFilter: 0,
          timeLimit: Duration(seconds: 25),
        ),
      );
      if (pos.accuracy > 80) {
        if (mounted) {
          sahaSnack(context, 'GPS doğruluğu ${pos.accuracy.round()} m — çok kaba (IP/ağ). Dışarıda tekrar deneyin.');
        }
        return;
      }
      final state = context.read<AppState>();
      final g = await state.api.adayKonum(
        state.token,
        a.id,
        adres: _adres.text.trim().isEmpty ? a.adres : _adres.text.trim(),
        enlem: pos.latitude,
        boylam: pos.longitude,
        dogruluk: pos.accuracy,
        kaynak: 'gps',
      );
      if (mounted) {
        setState(() => _aday = g);
        sahaSnack(context, 'Kapıdayım — GPS doğrulandı (±${pos.accuracy.round()} m)');
      }
    } on SahaApiException catch (e) {
      if (mounted) sahaSnack(context, e.message);
    }
  }

  Future<void> _haritadanSec() async {
    final a = _aday;
    if (a == null) return;
    final sec = await Navigator.of(context).push<KonumSecSonuc>(
      MaterialPageRoute(
        builder: (_) => KonumSecScreen(
          sorgu: [a.isletmeAdi, a.ilce, a.il, _adres.text].where((s) => s.trim().isNotEmpty).join(' '),
          baslangic: a.enlem != null && a.boylam != null ? KonumSecSonuc(enlem: a.enlem!, boylam: a.boylam!) : null,
        ),
      ),
    );
    if (sec == null || !mounted) return;
    try {
      final state = context.read<AppState>();
      final g = await state.api.adayKonum(
        state.token,
        a.id,
        adres: _adres.text.trim().isEmpty ? a.adres : _adres.text.trim(),
        enlem: sec.enlem,
        boylam: sec.boylam,
        kaynak: 'harita',
      );
      if (mounted) {
        setState(() => _aday = g);
        sahaSnack(context, 'Konum kaydedildi — pin sizin seçiminiz');
      }
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  Future<void> _demo() async {
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'demo_panel_token');
      final url = j['url'] as String? ?? '';
      if (!mounted || url.isEmpty) return;
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => HtmlWebViewScreen(title: 'Demo panel', url: url, demoUyari: true),
        ),
      );
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final a = _aday;
    return Scaffold(
      appBar: AppBar(
        title: Text(a?.isletmeAdi ?? 'Aday'),
        actions: [
          if (a != null)
            IconButton(
              icon: const Icon(Icons.edit),
              onPressed: () async {
                final g = await Navigator.of(context).push<Aday>(
                  MaterialPageRoute(builder: (_) => AdayYeniScreen(aday: a)),
                );
                if (g != null && mounted) setState(() => _aday = g);
              },
            ),
        ],
      ),
      bottomNavigationBar: a == null
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: FilledButton(
                        onPressed: a.telefon.isEmpty ? null : () => _ac('tel:${a.telefon}'),
                        child: const Text('Ara'),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: FilledButton.tonal(
                        onPressed: a.whatsapp.isEmpty ? null : () => _ac(a.whatsapp),
                        child: const Text('WhatsApp'),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: a.maps.isEmpty ? _kapidayim : () => _ac(a.maps),
                        child: const Text('Yol'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
      body: _yukleniyor
          ? const Center(child: CircularProgressIndicator())
          : a == null
              ? Center(child: Text(_hata ?? 'Bulunamadı'))
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Wrap(
                      spacing: 8,
                      children: [
                        Chip(
                          backgroundColor: Colors.white,
                          side: const BorderSide(color: AppTheme.line),
                          label: Text(a.durumEtiket, style: const TextStyle(color: AppTheme.ink, fontWeight: FontWeight.w800)),
                        ),
                        if (a.konumDogrulandi)
                          const Chip(
                            backgroundColor: Color(0xFFECFDF5),
                            side: BorderSide(color: Color(0xFFA7F3D0)),
                            label: Text('Konum OK', style: TextStyle(color: Color(0xFF047857), fontWeight: FontWeight.w800)),
                          ),
                      ],
                    ),
                    if (a.yetkili.isNotEmpty) Text(a.yetkili, style: const TextStyle(fontWeight: FontWeight.w700)),
                    if (a.randevuTarihi.isNotEmpty) Text('Randevu ${a.randevuTarihi}'),
                    const SizedBox(height: 12),
                    const Text('Durum', style: TextStyle(fontWeight: FontWeight.w900, color: AppTheme.ink)),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: _sahaDurum
                          .map(
                            (d) => ChoiceChip(
                              selected: a.durum == d.id,
                              selectedColor: const Color(0xFFEEF2FF),
                              backgroundColor: Colors.white,
                              checkmarkColor: AppTheme.indigo,
                              side: const BorderSide(color: AppTheme.line),
                              label: Text(
                                d.etiket,
                                style: TextStyle(
                                  color: a.durum == d.id ? AppTheme.indigo : AppTheme.ink,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              onSelected: (_) => _durum(d.id),
                            ),
                          )
                          .toList(),
                    ),
                    const SizedBox(height: 8),
                    const Text('Hızlı randevu', style: TextStyle(fontWeight: FontWeight.w800, color: AppTheme.ink)),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        _notChip('Bugün 14:00', () => _durum('randevu', randevuChip: 'bugun14')),
                        _notChip('Yarın 10:00', () => _durum('randevu', randevuChip: 'yarin10')),
                        _notChip('Yarın 14:00', () => _durum('randevu', randevuChip: 'yarin14')),
                        _notChip('Başka saat', () => _durum('randevu')),
                      ],
                    ),
                    const SizedBox(height: 16),
                    FilledButton(onPressed: _kapidayim, child: const Text('Kapıdayım (GPS · 200 m)')),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _haritadanSec,
                      icon: const Icon(Icons.map_outlined),
                      label: const Text('Haritadan konum seç'),
                    ),
                    const SizedBox(height: 16),
                    const Text('Ziyaret notu', style: TextStyle(fontWeight: FontWeight.w900, color: AppTheme.ink)),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        _notChip('Fiyat yüksek', () => _notEkle('fiyat yüksek')),
                        _notChip('Rakip var', () => _notEkle('rakip var')),
                        _notChip('Zaman yok', () => _notEkle('zaman yok')),
                      ],
                    ),
                    TextField(controller: _not, maxLines: 2, decoration: const InputDecoration(hintText: 'Not')),
                    TextButton(onPressed: () => _notEkle(_not.text.trim()), child: const Text('Notu kaydet')),
                    const SizedBox(height: 12),
                    const Text('Kapıda demo', style: TextStyle(fontWeight: FontWeight.w900)),
                    Wrap(
                      spacing: 8,
                      children: [
                        FilledButton.tonal(
                          onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SahaKitiScreen())),
                          child: const Text('Saha kiti'),
                        ),
                        OutlinedButton(onPressed: _demo, child: const Text('Demo panel')),
                        TextButton(
                          onPressed: () async {
                            final s = context.read<AppState>();
                            final j = await s.api.call(s.token, 'saha_kiti');
                            final url = j['demo_menu_url'] as String? ?? '';
                            if (url.isNotEmpty) {
                              await Clipboard.setData(ClipboardData(text: url));
                              if (mounted) sahaSnack(context, 'Demo menü kopyalandı');
                            }
                          },
                          child: const Text('Menü linki kopyala'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    if (a.kayitUygun)
                      FilledButton(
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute(builder: (_) => KayitScreen(adayId: a.id)),
                        ),
                        child: const Text('İşletme kaydı'),
                      ),
                    const SizedBox(height: 20),
                    const Text('Konum', style: TextStyle(fontWeight: FontWeight.w900, color: AppTheme.ink)),
                    TextField(controller: _adres, maxLines: 2, decoration: const InputDecoration(hintText: 'Açık adres')),
                    const SizedBox(height: 8),
                    OutlinedButton(onPressed: _haritadanSec, child: const Text('Haritada düzelt')),
                    const SizedBox(height: 80),
                  ],
                ),
    );
  }

  Widget _notChip(String label, VoidCallback onTap) {
    return ActionChip(
      backgroundColor: Colors.white,
      side: const BorderSide(color: AppTheme.line),
      label: Text(label, style: const TextStyle(color: AppTheme.ink, fontWeight: FontWeight.w800)),
      onPressed: onTap,
    );
  }
}
