import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../widgets/saha_ui.dart';
import 'aday_detay_screen.dart';
import 'isletmeler_screen.dart';
import 'saha_gunu_screen.dart';

class BildirimlerScreen extends StatefulWidget {
  const BildirimlerScreen({super.key});

  @override
  State<BildirimlerScreen> createState() => _BildirimlerScreenState();
}

class _BildirimlerScreenState extends State<BildirimlerScreen> {
  List<Map<String, dynamic>> _liste = [];
  String? _hata;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  Future<void> _yukle() async {
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'bildirimler');
      if (!mounted) return;
      setState(() {
        _liste = (j['bildirimler'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      });
    } catch (e) {
      if (mounted) setState(() => _hata = e.toString());
    }
  }

  Future<void> _okundu(int id) async {
    final s = context.read<AppState>();
    await s.api.call(s.token, 'bildirim_okundu', {'id': id});
    await _yukle();
  }

  void _git(Map<String, dynamic> b) {
    final hedef = b['hedef'] as String? ?? '';
    final hid = b['hedef_id'] as int? ?? 0;
    if (hedef == 'aday' && hid > 0) {
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => AdayDetayScreen(id: hid)));
      return;
    }
    if (hedef == 'isletme') {
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => const IsletmelerScreen()));
      return;
    }
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SahaGunuScreen()));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Bildirimler'),
        actions: [
          TextButton(
            onPressed: () => _okundu(0),
            child: const Text('Tümü okundu'),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _yukle,
        child: _liste.isEmpty
            ? ListView(children: [if (_hata != null) Padding(padding: const EdgeInsets.all(16), child: Text(_hata!)), const Padding(padding: EdgeInsets.all(24), child: Text('Henüz bildirim yok.'))])
            : ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: _liste.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (_, i) {
                  final b = _liste[i];
                  final ok = b['okundu'] == true;
                  return SahaCard(
                    onTap: () {
                      if (!ok) _okundu(b['id'] as int? ?? 0);
                      _git(b);
                    },
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${b['tip']} · ${b['created_at']}',
                          style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: ok ? const Color(0xFF94A3B8) : const Color(0xFF4F46E5)),
                        ),
                        const SizedBox(height: 4),
                        Text('${b['baslik']}', style: TextStyle(fontWeight: FontWeight.w900, color: ok ? const Color(0xFF64748B) : const Color(0xFF0F172A))),
                        Text('${b['icerik']}'),
                      ],
                    ),
                  );
                },
              ),
      ),
    );
  }
}
