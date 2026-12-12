import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../widgets/saha_ui.dart';

class KazanclarScreen extends StatefulWidget {
  const KazanclarScreen({super.key});

  @override
  State<KazanclarScreen> createState() => _KazanclarScreenState();
}

class _KazanclarScreenState extends State<KazanclarScreen> {
  Map<String, dynamic>? _d;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  Future<void> _yukle() async {
    final s = context.read<AppState>();
    final j = await s.api.call(s.token, 'kazanclar');
    if (mounted) setState(() => _d = j);
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    final hareket = (d?['hareketler'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    return Scaffold(
      appBar: AppBar(title: const Text('Kazançlar')),
      body: d == null
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _yukle,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Row(
                    children: [
                      Expanded(child: SahaKpi('Çekilebilir', sahaTl(d['cekilebilir']))),
                      const SizedBox(width: 10),
                      Expanded(child: SahaKpi('Bloke', sahaTl(d['bloke']))),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text('Komisyon oranı %${d['oran']}', style: const TextStyle(color: Color(0xFF64748B))),
                  const SizedBox(height: 16),
                  ...hareket.map(
                    (h) => ListTile(
                      title: Text('${h['isletme_adi'] ?? h['aciklama'] ?? ''}'),
                      subtitle: Text('${h['tarih']} · ${h['bloke']}'),
                      trailing: Text(sahaTl(h['tutar']), style: const TextStyle(fontWeight: FontWeight.w800)),
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}
