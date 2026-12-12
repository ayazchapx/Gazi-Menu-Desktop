import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../widgets/saha_ui.dart';

class GelecekScreen extends StatefulWidget {
  const GelecekScreen({super.key});

  @override
  State<GelecekScreen> createState() => _GelecekScreenState();
}

class _GelecekScreenState extends State<GelecekScreen> {
  Map<String, dynamic>? _d;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  Future<void> _yukle() async {
    final s = context.read<AppState>();
    final j = await s.api.call(s.token, 'gelecek');
    if (mounted) setState(() => _d = j);
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    final ozet = d?['ozet'] as Map<String, dynamic>? ?? {};
    final liste = (d?['liste'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    return Scaffold(
      appBar: AppBar(title: const Text('Gelecek taksit')),
      body: d == null
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _yukle,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Row(
                    children: [
                      Expanded(child: SahaKpi('Bekleyen', sahaTl(ozet['bekleyen_toplam']))),
                      const SizedBox(width: 10),
                      Expanded(child: SahaKpi('Bu ay', sahaTl(ozet['bu_ay']))),
                    ],
                  ),
                  const SizedBox(height: 16),
                  ...liste.map(
                    (r) => ListTile(
                      title: Text('${r['isletme_adi']}'),
                      subtitle: Text('${r['tarih']}'),
                      trailing: Text(sahaTl(r['tutar']), style: const TextStyle(fontWeight: FontWeight.w800)),
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}
