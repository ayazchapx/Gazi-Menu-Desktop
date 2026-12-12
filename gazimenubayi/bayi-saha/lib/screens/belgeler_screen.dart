import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../widgets/saha_ui.dart';

class BelgelerScreen extends StatefulWidget {
  const BelgelerScreen({super.key});

  @override
  State<BelgelerScreen> createState() => _BelgelerScreenState();
}

class _BelgelerScreenState extends State<BelgelerScreen> {
  Map<String, dynamic>? _d;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  Future<void> _yukle() async {
    final s = context.read<AppState>();
    final j = await s.api.call(s.token, 'belgeler');
    if (mounted) setState(() => _d = j);
  }

  Future<void> _yukleBelge(String tip) async {
    final r = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png']);
    final path = r?.files.single.path;
    if (path == null) return;
    try {
      final s = context.read<AppState>();
      await s.api.yukle(token: s.token, islem: 'bayi_belge', path: path, fields: {'belge_tipi': tip});
      await _yukle();
      if (mounted) sahaSnack(context, 'Yüklendi');
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    final liste = (d?['belgeler'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final yukleyebilir = d?['yukleyebilir'] == true;
    return Scaffold(
      appBar: AppBar(title: const Text('Belgeler')),
      body: d == null
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _yukle,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Text('${d['sirket_etiket']} · ${d['onay_durumu']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 12),
                  ...liste.map(
                    (b) => ListTile(
                      title: Text('${b['etiket']}'),
                      subtitle: Text('${b['durum_etiket']}${b['red_nedeni'] != '' && b['red_nedeni'] != null ? ' · ${b['red_nedeni']}' : ''}'),
                      trailing: yukleyebilir
                          ? IconButton(icon: const Icon(Icons.upload), onPressed: () => _yukleBelge('${b['tip']}'))
                          : (b['yuklendi'] == true ? const Icon(Icons.check) : null),
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}
