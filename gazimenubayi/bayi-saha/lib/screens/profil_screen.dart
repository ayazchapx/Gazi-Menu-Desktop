import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../widgets/saha_ui.dart';

class ProfilScreen extends StatefulWidget {
  const ProfilScreen({super.key});

  @override
  State<ProfilScreen> createState() => _ProfilScreenState();
}

class _ProfilScreenState extends State<ProfilScreen> {
  final _ad = TextEditingController();
  final _email = TextEditingController();
  final _tel = TextEditingController();
  final _mevcut = TextEditingController();
  final _yeni = TextEditingController();
  bool _hazir = false;
  bool _gonder = false;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  @override
  void dispose() {
    _ad.dispose();
    _email.dispose();
    _tel.dispose();
    _mevcut.dispose();
    _yeni.dispose();
    super.dispose();
  }

  Future<void> _yukle() async {
    final s = context.read<AppState>();
    final j = await s.api.call(s.token, 'profil_get');
    final p = j['profil'] as Map<String, dynamic>? ?? {};
    _ad.text = '${p['ad_soyad'] ?? ''}';
    _email.text = '${p['email'] ?? ''}';
    _tel.text = '${p['telefon'] ?? ''}';
    if (mounted) setState(() => _hazir = true);
  }

  Future<void> _kaydet() async {
    setState(() => _gonder = true);
    try {
      final s = context.read<AppState>();
      await s.api.call(s.token, 'profil_guncelle', {
        'ad_soyad': _ad.text.trim(),
        'email': _email.text.trim(),
        'telefon': _tel.text.trim(),
        if (_yeni.text.isNotEmpty) 'sifre': _yeni.text,
        if (_yeni.text.isNotEmpty) 'mevcut_sifre': _mevcut.text,
      });
      if (mounted) sahaSnack(context, 'Profil güncellendi');
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    } finally {
      if (mounted) setState(() => _gonder = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Profil')),
      body: !_hazir
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                TextField(controller: _ad, decoration: const InputDecoration(labelText: 'Ad soyad')),
                const SizedBox(height: 10),
                TextField(controller: _email, decoration: const InputDecoration(labelText: 'E-posta')),
                const SizedBox(height: 10),
                TextField(controller: _tel, decoration: const InputDecoration(labelText: 'Telefon')),
                const SizedBox(height: 16),
                const Text('Şifre değiştir (isteğe bağlı)', style: TextStyle(fontWeight: FontWeight.w900)),
                const SizedBox(height: 8),
                TextField(controller: _mevcut, obscureText: true, decoration: const InputDecoration(labelText: 'Mevcut şifre')),
                const SizedBox(height: 10),
                TextField(controller: _yeni, obscureText: true, decoration: const InputDecoration(labelText: 'Yeni şifre')),
                const SizedBox(height: 20),
                FilledButton(onPressed: _gonder ? null : _kaydet, child: Text(_gonder ? 'Kaydediliyor…' : 'Kaydet')),
              ],
            ),
    );
  }
}
