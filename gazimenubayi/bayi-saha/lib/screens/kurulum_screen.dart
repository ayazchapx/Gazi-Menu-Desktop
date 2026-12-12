import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/app_config.dart';
import '../services/app_state.dart';
import '../widgets/saha_ui.dart';

class KurulumScreen extends StatefulWidget {
  const KurulumScreen({super.key, this.odakId});
  final int? odakId;

  @override
  State<KurulumScreen> createState() => _KurulumScreenState();
}

class _KurulumScreenState extends State<KurulumScreen> {
  List<Map<String, dynamic>> _liste = [];
  List<Map<String, dynamic>> _tipler = [];
  String? _hata;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  Future<void> _yukle() async {
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'kurulum');
      if (!mounted) return;
      setState(() {
        _liste = (j['isletmeler'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
        _tipler = (j['belge_tipleri'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      });
    } catch (e) {
      if (mounted) setState(() => _hata = e.toString());
    }
  }

  Future<void> _foto(int isletmeId) async {
    final x = await ImagePicker().pickImage(source: ImageSource.camera, imageQuality: 85);
    if (x == null) return;
    try {
      final s = context.read<AppState>();
      await s.api.yukle(token: s.token, islem: 'kurulum_foto', path: x.path, fields: {'isletme_id': '$isletmeId'});
      await _yukle();
      if (mounted) sahaSnack(context, 'Fotoğraf yüklendi');
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  Future<void> _belge(int isletmeId) async {
    final tip = _tipler.isEmpty ? 'diger' : _tipler.first['id'] as String? ?? 'diger';
    final sec = await showModalBottomSheet<String>(
      context: context,
      builder: (ctx) => ListView(
        children: _tipler
            .map((t) => ListTile(title: Text('${t['etiket']}'), onTap: () => Navigator.pop(ctx, t['id'] as String)))
            .toList(),
      ),
    );
    final kullan = sec ?? tip;
    final x = await ImagePicker().pickImage(source: ImageSource.gallery, imageQuality: 90);
    if (x == null) return;
    try {
      final s = context.read<AppState>();
      await s.api.yukle(
        token: s.token,
        islem: 'kurulum_belge',
        path: x.path,
        fields: {'isletme_id': '$isletmeId', 'belge_tipi': kullan},
      );
      await _yukle();
      if (mounted) sahaSnack(context, 'Belge yüklendi');
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  Future<void> _pos(int isletmeId, bool teslim) async {
    try {
      final s = context.read<AppState>();
      await s.api.call(s.token, 'kurulum_pos_isaret', {'isletme_id': isletmeId, 'teslim': teslim});
      await _yukle();
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  Future<void> _sil(int id) async {
    try {
      final s = context.read<AppState>();
      await s.api.call(s.token, 'kurulum_dosya_sil', {'dosya_id': id});
      await _yukle();
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final token = context.watch<AppState>().token;
    return Scaffold(
      appBar: AppBar(title: const Text('Kurulum takibi')),
      body: _liste.isEmpty && _hata == null
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _yukle,
              child: ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: _liste.length,
                itemBuilder: (_, i) {
                  final m = _liste[i];
                  final ck = Map<String, dynamic>.from(m['checklist'] as Map? ?? {});
                  final fotolar = (m['fotolar'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
                  final belgeler = (m['belgeler'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
                  final maddeler = (ck['maddeler'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
                  Map<String, dynamic>? posMadde;
                  for (final x in maddeler) {
                    if (x['key'] == 'pos') posMadde = x;
                  }
                  final posOk = posMadde?['ok'] == true;
                  final posAt = (posMadde?['at'] as String? ?? '').trim();
                  final odak = widget.odakId != null && widget.odakId == m['id'];
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: SahaCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (odak) const Text('Odak', style: TextStyle(color: Color(0xFF4F46E5), fontWeight: FontWeight.w800)),
                          Text('${m['isletme_adi']}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                          Text('${ck['tamam'] ?? 0}/${ck['toplam'] ?? 0} · %${ck['oran'] ?? 0}'),
                          const SizedBox(height: 4),
                          const Text('Logo / menü içeriği / masa işletme paneli işidir.', style: TextStyle(fontSize: 12, color: Color(0xFF64748B))),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: (ck['maddeler'] as List<dynamic>? ?? []).map((e) {
                              final x = Map<String, dynamic>.from(e as Map);
                              final ok = x['ok'] == true;
                              return Chip(
                                label: Text('${ok ? '✓' : '○'} ${x['label']}'),
                                backgroundColor: ok ? const Color(0xFFECFDF5) : const Color(0xFFF8FAFC),
                              );
                            }).toList(),
                          ),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 8,
                            children: [
                              if ((m['menu_url'] as String? ?? '').isNotEmpty)
                                FilledButton.tonal(
                                  onPressed: () => launchUrl(Uri.parse(m['menu_url'] as String), mode: LaunchMode.externalApplication),
                                  child: const Text('Menü'),
                                ),
                              FilledButton(onPressed: () => _foto(m['id'] as int), child: const Text('Foto çekildi')),
                              OutlinedButton(onPressed: () => _belge(m['id'] as int), child: const Text('Belge')),
                            ],
                          ),
                          SwitchListTile(
                            contentPadding: EdgeInsets.zero,
                            title: const Text('POS kutusu teslim'),
                            subtitle: Text(posOk ? (posAt.isEmpty ? 'Teslim edildi' : 'Teslim edildi · $posAt') : 'Teslim değil'),
                            value: posOk,
                            onChanged: (v) => _pos(m['id'] as int, v),
                          ),
                          if (fotolar.isNotEmpty) ...[
                            const SizedBox(height: 8),
                            SizedBox(
                              height: 72,
                              child: ListView(
                                scrollDirection: Axis.horizontal,
                                children: fotolar
                                    .map(
                                      (f) => Padding(
                                        padding: const EdgeInsets.only(right: 6),
                                        child: GestureDetector(
                                          onLongPress: () => _sil(f['id'] as int? ?? 0),
                                          child: Image.network(
                                            AppConfig.dosya(f['id'] as int? ?? 0, token),
                                            width: 72,
                                            height: 72,
                                            fit: BoxFit.cover,
                                          ),
                                        ),
                                      ),
                                    )
                                    .toList(),
                              ),
                            ),
                          ],
                          if (belgeler.isNotEmpty)
                            ...belgeler.map(
                              (b) => ListTile(
                                dense: true,
                                contentPadding: EdgeInsets.zero,
                                title: Text('${b['dosya_adi']}'),
                                trailing: IconButton(icon: const Icon(Icons.delete_outline), onPressed: () => _sil(b['id'] as int? ?? 0)),
                              ),
                            ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
    );
  }
}
