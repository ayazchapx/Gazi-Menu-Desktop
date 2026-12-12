import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../widgets/saha_ui.dart';

class GuvenlikScreen extends StatefulWidget {
  const GuvenlikScreen({super.key});

  @override
  State<GuvenlikScreen> createState() => _GuvenlikScreenState();
}

class _GuvenlikScreenState extends State<GuvenlikScreen> {
  Map<String, dynamic>? _d;
  String? _secret;
  String? _otpauth;
  String? _setup;
  final _kod = TextEditingController();

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  @override
  void dispose() {
    _kod.dispose();
    super.dispose();
  }

  Future<void> _yukle() async {
    final s = context.read<AppState>();
    final j = await s.api.call(s.token, 'guvenlik_get');
    if (mounted) setState(() => _d = j);
  }

  Future<void> _ayarla(String mod) async {
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'guvenlik_ayarla', {'mod': mod});
      if (j['mod'] == 'totp_kurulum') {
        setState(() {
          _secret = j['secret'] as String?;
          _otpauth = j['otpauth'] as String?;
          _setup = j['setup_token'] as String?;
        });
      } else {
        sahaSnack(context, j['mesaj'] as String? ?? 'Güncellendi');
        _yukle();
      }
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  Future<void> _totpOnay() async {
    try {
      final s = context.read<AppState>();
      await s.api.call(s.token, 'totp_onayla', {'setup_token': _setup, 'kod': _kod.text.trim()});
      setState(() {
        _secret = null;
        _setup = null;
      });
      sahaSnack(context, 'Authenticator açıldı');
      _yukle();
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    return Scaffold(
      appBar: AppBar(title: const Text('Güvenlik')),
      body: d == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Text('Şu an: ${d['mod']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                const SizedBox(height: 12),
                FilledButton.tonal(onPressed: () => _ayarla('kapali'), child: const Text('Kapat')),
                const SizedBox(height: 8),
                FilledButton.tonal(onPressed: () => _ayarla('eposta'), child: const Text('E-posta kodu')),
                const SizedBox(height: 8),
                FilledButton(onPressed: () => _ayarla('totp'), child: const Text('Authenticator (TOTP)')),
                if (_secret != null) ...[
                  const SizedBox(height: 16),
                  SahaCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Uygulamaya bu anahtarı ekleyin'),
                        SelectableText(_secret!, style: const TextStyle(fontWeight: FontWeight.w900)),
                        TextButton(
                          onPressed: () {
                            Clipboard.setData(ClipboardData(text: _otpauth ?? _secret!));
                            sahaSnack(context, 'Kopyalandı');
                          },
                          child: const Text('otpauth kopyala'),
                        ),
                        TextField(controller: _kod, decoration: const InputDecoration(labelText: '6 haneli kod'), keyboardType: TextInputType.number),
                        const SizedBox(height: 8),
                        FilledButton(onPressed: _totpOnay, child: const Text('Onayla')),
                      ],
                    ),
                  ),
                ],
              ],
            ),
    );
  }
}
