import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../services/app_state.dart';
import '../widgets/saha_ui.dart';
import 'html_webview_screen.dart';

class SahaKitiScreen extends StatefulWidget {
  const SahaKitiScreen({super.key});

  @override
  State<SahaKitiScreen> createState() => _SahaKitiScreenState();
}

class _SahaKitiScreenState extends State<SahaKitiScreen> {
  Map<String, dynamic>? _d;
  String? _hata;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  Future<void> _yukle() async {
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'saha_kiti');
      if (mounted) setState(() => _d = j);
    } catch (e) {
      if (mounted) setState(() => _hata = e.toString());
    }
  }

  Future<void> _kopya(String t) async {
    await Clipboard.setData(ClipboardData(text: t));
    if (mounted) sahaSnack(context, 'Kopyalandı');
  }

  Future<void> _demo() async {
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'demo_panel_token');
      final url = j['url'] as String? ?? '';
      if (!mounted || url.isEmpty) return;
      await Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => HtmlWebViewScreen(title: 'Demo panel', url: url, demoUyari: true)),
      );
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    return Scaffold(
      appBar: AppBar(title: const Text('Saha kiti')),
      body: d == null
          ? Center(child: _hata != null ? Text(_hata!) : const CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                SahaCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Davet kodu', style: TextStyle(fontWeight: FontWeight.w900)),
                      Text('${d['davet_kodu'] ?? ''}'),
                      const SizedBox(height: 8),
                      FilledButton.tonal(
                        onPressed: () => _kopya('${d['kayit_link'] ?? ''}'),
                        child: const Text('Kayıt linkini kopyala'),
                      ),
                      const SizedBox(height: 8),
                      OutlinedButton(
                        onPressed: () {
                          final link = '${d['kayit_link'] ?? ''}';
                          if (link.isEmpty) return;
                          Share.share('GaziMenu kayıt: $link');
                        },
                        child: const Text('WhatsApp / paylaş'),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                FilledButton(onPressed: () => launchUrl(Uri.parse('${d['demo_menu_url']}'), mode: LaunchMode.externalApplication), child: const Text('Demo menüyü aç')),
                const SizedBox(height: 8),
                FilledButton.tonal(onPressed: _demo, child: const Text('Demo panele gir')),
                const SizedBox(height: 16),
                const Text('Hazır metinler', style: TextStyle(fontWeight: FontWeight.w900)),
                const SizedBox(height: 8),
                ...(d['sablonlar'] as List<dynamic>? ?? []).map((e) {
                  final m = Map<String, dynamic>.from(e as Map);
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: SahaCard(
                      onTap: () => _kopya('${m['metin']}'),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${m['baslik']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                          const SizedBox(height: 4),
                          Text('${m['metin']}', style: const TextStyle(color: Color(0xFF64748B))),
                        ],
                      ),
                    ),
                  );
                }),
              ],
            ),
    );
  }
}
