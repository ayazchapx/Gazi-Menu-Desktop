import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../services/saha_api.dart';

class SifreUnuttumScreen extends StatefulWidget {
  const SifreUnuttumScreen({super.key});

  @override
  State<SifreUnuttumScreen> createState() => _SifreUnuttumScreenState();
}

class _SifreUnuttumScreenState extends State<SifreUnuttumScreen> {
  final _girdi = TextEditingController();
  final _kod = TextEditingController();
  final _sifre1 = TextEditingController();
  final _sifre2 = TextEditingController();
  int _adim = 1;
  bool _yukleniyor = false;
  String? _hata;
  String? _bilgi;
  String? _challenge;
  String? _resetToken;

  @override
  void dispose() {
    _girdi.dispose();
    _kod.dispose();
    _sifre1.dispose();
    _sifre2.dispose();
    super.dispose();
  }

  Future<void> _gonder() async {
    setState(() {
      _yukleniyor = true;
      _hata = null;
      _bilgi = null;
    });
    try {
      final j = await context.read<AppState>().api.sifreUnuttum(_girdi.text);
      final gonderildi = j['gonderildi'] == true;
      final challenge = j['challenge'] as String? ?? '';
      if (gonderildi && challenge.isNotEmpty) {
        setState(() {
          _challenge = challenge;
          _adim = 2;
          _bilgi = 'Kod ${(j['maskeli_eposta'] as String? ?? 'e-postanıza')} adresine gönderildi.';
        });
      } else {
        setState(() => _bilgi = j['mesaj'] as String? ?? 'Bilgiler eşleşirse e-posta gönderilir.');
      }
    } on SahaApiException catch (e) {
      setState(() => _hata = e.message);
    } catch (_) {
      setState(() => _hata = 'Bağlantı kurulamadı');
    } finally {
      if (mounted) setState(() => _yukleniyor = false);
    }
  }

  Future<void> _kodOnay() async {
    final challenge = _challenge;
    if (challenge == null) return;
    setState(() {
      _yukleniyor = true;
      _hata = null;
    });
    try {
      final token = await context.read<AppState>().api.sifreKod(challenge, _kod.text);
      setState(() {
        _resetToken = token;
        _adim = 3;
        _bilgi = 'Yeni şifrenizi belirleyin.';
      });
    } on SahaApiException catch (e) {
      setState(() => _hata = e.message);
    } finally {
      if (mounted) setState(() => _yukleniyor = false);
    }
  }

  Future<void> _kaydet() async {
    final reset = _resetToken;
    if (reset == null) return;
    if (_sifre1.text != _sifre2.text) {
      setState(() => _hata = 'Şifreler eşleşmiyor');
      return;
    }
    setState(() {
      _yukleniyor = true;
      _hata = null;
    });
    try {
      final mesaj = await context.read<AppState>().api.sifreYeni(reset, _sifre1.text);
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Şifre güncellendi'),
          content: Text(mesaj),
          actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Tamam'))],
        ),
      );
      if (mounted) Navigator.pop(context);
    } on SahaApiException catch (e) {
      setState(() => _hata = e.message);
    } finally {
      if (mounted) setState(() => _yukleniyor = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Şifremi unuttum')),
      body: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text(
            _adim == 1
                ? 'Kullanıcı adı veya e-posta girin. Eşleşirse kayıtlı adrese kod gider.'
                : (_adim == 2 ? 'E-postadaki 6 haneli kodu girin.' : 'En az 6 karakterli yeni şifre belirleyin.'),
            style: const TextStyle(color: Color(0xFF64748B), fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 20),
          if (_adim == 1)
            TextField(
              controller: _girdi,
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => _gonder(),
              decoration: const InputDecoration(labelText: 'Kullanıcı adı veya e-posta'),
            ),
          if (_adim == 2)
            TextField(
              controller: _kod,
              keyboardType: TextInputType.number,
              maxLength: 6,
              onSubmitted: (_) => _kodOnay(),
              decoration: const InputDecoration(labelText: 'Doğrulama kodu'),
            ),
          if (_adim == 3) ...[
            TextField(
              controller: _sifre1,
              obscureText: true,
              decoration: const InputDecoration(labelText: 'Yeni şifre'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _sifre2,
              obscureText: true,
              onSubmitted: (_) => _kaydet(),
              decoration: const InputDecoration(labelText: 'Yeni şifre (tekrar)'),
            ),
          ],
          if (_bilgi != null) ...[
            const SizedBox(height: 12),
            Text(_bilgi!, style: const TextStyle(fontWeight: FontWeight.w700)),
          ],
          if (_hata != null) ...[
            const SizedBox(height: 12),
            Text(_hata!, style: const TextStyle(color: Color(0xFFBE123C), fontWeight: FontWeight.w700)),
          ],
          const SizedBox(height: 20),
          FilledButton(
            onPressed: _yukleniyor
                ? null
                : () {
                    if (_adim == 1) {
                      _gonder();
                    } else if (_adim == 2) {
                      _kodOnay();
                    } else {
                      _kaydet();
                    }
                  },
            child: Text(
              _yukleniyor
                  ? 'Gönderiliyor…'
                  : (_adim == 1 ? 'Kod gönder' : (_adim == 2 ? 'Doğrula' : 'Şifreyi kaydet')),
            ),
          ),
        ],
      ),
    );
  }
}
