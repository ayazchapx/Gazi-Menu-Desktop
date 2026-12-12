import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../services/saha_api.dart';
import 'html_webview_screen.dart';
import 'sifre_unuttum_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _kadi = TextEditingController();
  final _sifre = TextEditingController();
  final _kod = TextEditingController();
  bool _yukleniyor = false;
  String? _hata;
  String? _challenge;
  String _method = '';

  @override
  void dispose() {
    _kadi.dispose();
    _sifre.dispose();
    _kod.dispose();
    super.dispose();
  }

  Future<void> _giris() async {
    setState(() {
      _yukleniyor = true;
      _hata = null;
    });
    try {
      final state = context.read<AppState>();
      if (_challenge != null) {
        final session = await state.api.login2fa(_challenge!, _kod.text);
        await state.setSession(session);
        return;
      }
      final session = await state.api.login(_kadi.text, _sifre.text);
      await state.setSession(session);
    } on SahaApiException catch (e) {
      if (e.needs2fa && e.challenge.isNotEmpty) {
        setState(() {
          _challenge = e.challenge;
          _method = e.method;
          _hata = e.message;
        });
      } else {
        setState(() => _hata = e.message);
      }
    } catch (_) {
      setState(() => _hata = 'Bağlantı kurulamadı');
    } finally {
      if (mounted) setState(() => _yukleniyor = false);
    }
  }

  Future<void> _yeniden() async {
    if (_challenge == null) return;
    try {
      final c = await context.read<AppState>().api.login2faYeniden(_challenge!);
      setState(() {
        _challenge = c;
        _hata = 'Yeni kod gönderildi.';
      });
    } on SahaApiException catch (e) {
      setState(() => _hata = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final iki = _challenge != null;
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(24, 36, 24, 24),
          children: [
            Container(
              padding: const EdgeInsets.fromLTRB(16, 18, 16, 16),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(22),
                gradient: const LinearGradient(
                  colors: [Color(0xFF312E81), Color(0xFF4F46E5)],
                ),
              ),
              child: const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('SAHA', style: TextStyle(color: Color(0xFFC7D2FE), fontWeight: FontWeight.w900, letterSpacing: 3, fontSize: 12)),
                  SizedBox(height: 6),
                  Text('GaziMenu', style: TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w900, letterSpacing: -0.4)),
                  SizedBox(height: 4),
                  Text('Kapıdaki satış uygulaması', style: TextStyle(color: Color(0xFFC7D2FE), fontWeight: FontWeight.w600)),
                ],
              ),
            ),
            const SizedBox(height: 28),
            Text(
              iki ? 'Doğrulama' : 'Giriş',
              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900),
            ),
            const SizedBox(height: 8),
            Text(
              iki
                  ? (_method == 'eposta'
                      ? 'E-postanıza gelen 6 haneli kodu girin.'
                      : 'Authenticator uygulamasındaki kodu girin.')
                  : 'Web’deki tüm saha işlemleri burada native. Bayi hesabınla gir.',
              style: const TextStyle(color: Color(0xFF64748B), fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 32),
            if (!iki) ...[
              TextField(
                controller: _kadi,
                textInputAction: TextInputAction.next,
                autocorrect: false,
                decoration: const InputDecoration(labelText: 'Kullanıcı adı'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _sifre,
                obscureText: true,
                onSubmitted: (_) => _giris(),
                decoration: const InputDecoration(labelText: 'Şifre'),
              ),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const SifreUnuttumScreen()),
                  ),
                  child: const Text('Şifremi unuttum'),
                ),
              ),
            ] else ...[
              TextField(
                controller: _kod,
                keyboardType: TextInputType.number,
                maxLength: 6,
                onSubmitted: (_) => _giris(),
                decoration: const InputDecoration(labelText: 'Doğrulama kodu'),
              ),
              if (_method == 'eposta')
                TextButton(onPressed: _yeniden, child: const Text('Kodu yeniden gönder')),
              TextButton(
                onPressed: () => setState(() {
                  _challenge = null;
                  _kod.clear();
                }),
                child: const Text('Farklı hesap'),
              ),
            ],
            if (_hata != null) ...[
              const SizedBox(height: 12),
              Text(_hata!, style: const TextStyle(color: Color(0xFFBE123C), fontWeight: FontWeight.w700)),
            ],
            const SizedBox(height: 20),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: _yukleniyor ? null : _giris,
                child: Text(_yukleniyor ? 'Giriş…' : (iki ? 'Doğrula' : 'Giriş yap')),
              ),
            ),
            if (!iki)
              TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => const HtmlWebViewScreen(
                      title: 'Bayi başvurusu',
                      url: 'https://gazimenu.com.tr/bayi/kayit',
                    ),
                  ),
                ),
                child: const Text('Bayi değil misiniz? Başvuru yapın'),
              ),
          ],
        ),
      ),
    );
  }
}
