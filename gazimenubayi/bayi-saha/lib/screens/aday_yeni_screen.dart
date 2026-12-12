import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:provider/provider.dart';

import '../models/aday.dart';
import '../services/app_state.dart';
import '../services/saha_api.dart';
import 'aday_detay_screen.dart';
import 'konum_sec_screen.dart';

class AdayYeniScreen extends StatefulWidget {
  const AdayYeniScreen({super.key, this.aday});
  final Aday? aday;

  @override
  State<AdayYeniScreen> createState() => _AdayYeniScreenState();
}

class _AdayYeniScreenState extends State<AdayYeniScreen> {
  late final TextEditingController _ad;
  late final TextEditingController _yetkili;
  late final TextEditingController _tel;
  late final TextEditingController _email;
  late final TextEditingController _il;
  late final TextEditingController _ilce;
  late final TextEditingController _adres;
  late final TextEditingController _notlar;
  bool _kaydediyor = false;
  double? _enlem;
  double? _boylam;

  @override
  void initState() {
    super.initState();
    final a = widget.aday;
    _ad = TextEditingController(text: a?.isletmeAdi ?? '');
    _yetkili = TextEditingController(text: a?.yetkili ?? '');
    _tel = TextEditingController(text: a?.telefon ?? '');
    _email = TextEditingController(text: a?.email ?? '');
    _il = TextEditingController(text: a?.il ?? '');
    _ilce = TextEditingController(text: a?.ilce ?? '');
    _adres = TextEditingController(text: a?.adres ?? '');
    _notlar = TextEditingController(text: a?.notlar ?? '');
    _enlem = a?.enlem;
    _boylam = a?.boylam;
  }

  @override
  void dispose() {
    _ad.dispose();
    _yetkili.dispose();
    _tel.dispose();
    _email.dispose();
    _il.dispose();
    _ilce.dispose();
    _adres.dispose();
    _notlar.dispose();
    super.dispose();
  }

  Future<void> _kaydet() async {
    setState(() => _kaydediyor = true);
    try {
      final state = context.read<AppState>();
      var a = await state.api.adayKaydet(state.token, {
        if (widget.aday != null) 'id': widget.aday!.id,
        'isletme_adi': _ad.text.trim(),
        'yetkili': _yetkili.text.trim(),
        'telefon': _tel.text.trim(),
        'email': _email.text.trim(),
        'il': _il.text.trim(),
        'ilce': _ilce.text.trim(),
        'adres': _adres.text.trim(),
        'notlar': _notlar.text.trim(),
        if (_enlem != null) 'enlem': _enlem,
        if (_boylam != null) 'boylam': _boylam,
      });
      if (_enlem != null && _boylam != null) {
        a = await state.api.adayKonum(
          state.token,
          a.id,
          adres: _adres.text.trim(),
          enlem: _enlem!,
          boylam: _boylam!,
          kaynak: 'harita',
        );
      }
      if (!mounted) return;
      if (widget.aday != null) {
        Navigator.of(context).pop(a);
      } else {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => AdayDetayScreen(id: a.id)),
        );
      }
    } on SahaApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _kaydediyor = false);
    }
  }

  Future<void> _buradayim() async {
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Konum izni yok')));
        return;
      }
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.best, timeLimit: Duration(seconds: 25)),
      );
      if (pos.accuracy > 80) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('GPS doğruluğu ${pos.accuracy.round()} m — çok kaba. Dışarıda tekrar deneyin.')),
          );
        }
        return;
      }
      if (_adres.text.trim().isEmpty) {
        _adres.text = '${pos.latitude.toStringAsFixed(5)}, ${pos.longitude.toStringAsFixed(5)}';
      }
      if (!mounted) return;
      setState(() => _kaydediyor = true);
      final state = context.read<AppState>();
      var a = await state.api.adayKaydet(state.token, {
        if (widget.aday != null) 'id': widget.aday!.id,
        'isletme_adi': _ad.text.trim().isEmpty ? 'Konumdaki işletme' : _ad.text.trim(),
        'yetkili': _yetkili.text.trim(),
        'telefon': _tel.text.trim(),
        'email': _email.text.trim(),
        'il': _il.text.trim(),
        'ilce': _ilce.text.trim(),
        'adres': _adres.text.trim(),
        'notlar': _notlar.text.trim(),
      });
      a = await state.api.adayKonum(
        state.token,
        a.id,
        adres: _adres.text.trim(),
        enlem: pos.latitude,
        boylam: pos.longitude,
        dogruluk: pos.accuracy,
        kaynak: 'gps',
      );
      if (!mounted) return;
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => AdayDetayScreen(id: a.id)));
    } on SahaApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _kaydediyor = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final duzenle = widget.aday != null;
    return Scaffold(
      appBar: AppBar(title: Text(duzenle ? 'Adayı düzenle' : 'Yeni aday')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(controller: _ad, decoration: const InputDecoration(labelText: 'İşletme adı')),
          const SizedBox(height: 10),
          TextField(controller: _yetkili, decoration: const InputDecoration(labelText: 'Yetkili')),
          const SizedBox(height: 10),
          TextField(controller: _tel, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Telefon')),
          const SizedBox(height: 10),
          TextField(controller: _email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'E-posta')),
          const SizedBox(height: 10),
          TextField(controller: _il, decoration: const InputDecoration(labelText: 'İl')),
          const SizedBox(height: 10),
          TextField(controller: _ilce, decoration: const InputDecoration(labelText: 'İlçe')),
          const SizedBox(height: 10),
          TextField(controller: _adres, maxLines: 3, decoration: const InputDecoration(labelText: 'Adres')),
          const SizedBox(height: 10),
          TextField(controller: _notlar, maxLines: 3, decoration: const InputDecoration(labelText: 'Notlar')),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: _buradayim,
            icon: const Icon(Icons.my_location),
            label: const Text('Buradayım (GPS)'),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: () async {
              final sec = await Navigator.of(context).push<KonumSecSonuc>(
                MaterialPageRoute(
                  builder: (_) => KonumSecScreen(
                    sorgu: [_ad.text, _ilce.text, _il.text, _adres.text].where((s) => s.trim().isNotEmpty).join(' '),
                    baslangic: _enlem != null && _boylam != null ? KonumSecSonuc(enlem: _enlem!, boylam: _boylam!) : null,
                  ),
                ),
              );
              if (sec == null || !mounted) return;
              setState(() {
                _enlem = sec.enlem;
                _boylam = sec.boylam;
                if (_adres.text.trim().isEmpty && sec.etiket.isNotEmpty) _adres.text = sec.etiket;
              });
            },
            icon: const Icon(Icons.map_outlined),
            label: Text(_enlem == null ? 'Haritadan konum seç' : 'Konum seçildi · düzelt'),
          ),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: _kaydediyor ? null : _kaydet,
            child: Text(_kaydediyor ? 'Kaydediliyor…' : 'Kaydet'),
          ),
        ],
      ),
    );
  }
}
