import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../widgets/saha_ui.dart';

class ParaCekScreen extends StatefulWidget {
  const ParaCekScreen({super.key});

  @override
  State<ParaCekScreen> createState() => _ParaCekScreenState();
}

class _ParaCekScreenState extends State<ParaCekScreen> {
  Map<String, dynamic>? _d;
  final _banka = TextEditingController();
  final _iban = TextEditingController();
  bool _gonder = false;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  @override
  void dispose() {
    _banka.dispose();
    _iban.dispose();
    super.dispose();
  }

  Future<void> _yukle() async {
    final s = context.read<AppState>();
    final j = await s.api.call(s.token, 'para_cek_meta');
    if (mounted) setState(() => _d = j);
  }

  Future<void> _cek() async {
    setState(() => _gonder = true);
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'para_cek', {
        'banka_adi': _banka.text.trim(),
        'iban': _iban.text.trim(),
      });
      if (mounted) {
        sahaSnack(context, j['mesaj'] as String? ?? 'Talep alındı');
        _yukle();
      }
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    } finally {
      if (mounted) setState(() => _gonder = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    final bekleyen = d?['bekleyen'] as Map<String, dynamic>?;
    return Scaffold(
      appBar: AppBar(title: const Text('Para çekme')),
      body: d == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                SahaKpi('Çekilebilir bakiye', sahaTl(d['bakiye'])),
                const SizedBox(height: 12),
                if (bekleyen != null)
                  SahaCard(
                    child: Text(
                      'Bekleyen talep: ${sahaTl(bekleyen['tutar'])}\n${bekleyen['banka_adi']} · ${bekleyen['iban']}',
                    ),
                  )
                else ...[
                  const Text('Tüm bakiye çekilir. Bekleyen talep varken yenisi açılamaz.', style: TextStyle(color: Color(0xFF64748B))),
                  const SizedBox(height: 12),
                  TextField(controller: _banka, decoration: const InputDecoration(labelText: 'Banka adı')),
                  const SizedBox(height: 10),
                  TextField(controller: _iban, decoration: const InputDecoration(labelText: 'IBAN')),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _gonder || ((d['bakiye'] as num?)?.toDouble() ?? 0) <= 0 ? null : _cek,
                    child: Text(_gonder ? 'Gönderiliyor…' : 'Çekim talebi oluştur'),
                  ),
                ],
              ],
            ),
    );
  }
}
