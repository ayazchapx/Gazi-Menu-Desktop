import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../services/app_state.dart';
import '../widgets/saha_ui.dart';
import 'kurulum_screen.dart';
import 'market_screen.dart';

class IsletmelerScreen extends StatefulWidget {
  const IsletmelerScreen({super.key});

  @override
  State<IsletmelerScreen> createState() => _IsletmelerScreenState();
}

class _IsletmelerScreenState extends State<IsletmelerScreen> {
  Map<String, dynamic>? _d;
          String _tab = 'all';
  String _q = '';
  String? _hata;

  static const _tabs = [
    ('all', 'Tümü'),
    ('aktif', 'Aktif'),
    ('yakinda', 'Yakında'),
    ('suresi_doldu', 'Doldu'),
    ('odeme_yapan', 'Ödeme var'),
    ('odeme_yok', 'Ödeme yok'),
    ('askida', 'Askıda'),
    ('iptal', 'İptal'),
  ];

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  Future<void> _yukle() async {
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'isletmeler', {'tab': _tab, 'q': _q});
      if (mounted) setState(() => _d = j);
    } catch (e) {
      if (mounted) setState(() => _hata = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    final liste = (d?['isletmeler'] as List<dynamic>? ?? []).cast<dynamic>();
    final sayac = d?['sayac'] as Map<String, dynamic>? ?? {};
    return Scaffold(
      appBar: AppBar(title: const Text('İşletmeler')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: TextField(
              decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Ara'),
              onSubmitted: (v) {
                _q = v;
                _yukle();
              },
            ),
          ),
          SizedBox(
            height: 48,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              children: [
                for (final t in _tabs)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: Text('${t.$2} ${sayac[t.$1] ?? ''}'),
                      selected: _tab == t.$1,
                      onSelected: (_) {
                        setState(() => _tab = t.$1);
                        _yukle();
                      },
                    ),
                  ),
              ],
            ),
          ),
          Expanded(
            child: d == null
                ? Center(child: _hata != null ? Text(_hata!) : const CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _yukle,
                    child: ListView.separated(
                      padding: const EdgeInsets.all(16),
                      itemCount: liste.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (_, i) {
                        final m = Map<String, dynamic>.from(liste[i] as Map);
                        return SahaCard(
                          onTap: () => _detay(m),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('${m['isletme_adi']}', style: const TextStyle(fontWeight: FontWeight.w900)),
                              Text(
                                '${m['paket_adi'] ?? ''} · ${m['durum']}${m['paket_bitis'] != null && '${m['paket_bitis']}'.isNotEmpty ? ' · bitiş ${m['paket_bitis']}' : ''}',
                                style: const TextStyle(color: Color(0xFF64748B)),
                              ),
                              if ((m['il'] as String? ?? '').isNotEmpty) Text('${m['ilce'] ?? ''} / ${m['il']}'),
                              if ((m['komisyon'] as num?) != null)
                                Text('Komisyon ${sahaTl(m['komisyon'])}', style: const TextStyle(fontWeight: FontWeight.w700)),
                              if (m['yakinda'] == true || m['suresi_doldu'] == true) ...[
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 8,
                                  children: [
                                    if ((m['maps_url'] as String? ?? '').isNotEmpty)
                                      FilledButton.tonal(
                                        onPressed: () => launchUrl(Uri.parse(m['maps_url'] as String), mode: LaunchMode.externalApplication),
                                        child: const Text('Ziyaret et'),
                                      ),
                                    if ((m['wa_url'] as String? ?? '').isNotEmpty)
                                      OutlinedButton(
                                        onPressed: () => launchUrl(Uri.parse(m['wa_url'] as String), mode: LaunchMode.externalApplication),
                                        child: const Text('WhatsApp'),
                                      ),
                                  ],
                                ),
                              ],
                            ],
                          ),
                        );
                      },
                    ),
                  ),
          ),
        ],
      ),
    );
  }

  Future<void> _detay(Map<String, dynamic> m) async {
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
            ListTile(title: Text('${m['isletme_adi']}', style: const TextStyle(fontWeight: FontWeight.w900))),
            if ((m['email'] as String? ?? '').isNotEmpty)
              ListTile(leading: const Icon(Icons.email_outlined), title: Text('${m['email']}')),
            if ((m['adres'] as String? ?? '').isNotEmpty)
              ListTile(leading: const Icon(Icons.place_outlined), title: Text('${m['adres']}')),
            if ((m['menu_url'] as String? ?? '').isNotEmpty)
              ListTile(
                leading: const Icon(Icons.restaurant_menu),
                title: const Text('Menü'),
                onTap: () => launchUrl(Uri.parse(m['menu_url'] as String), mode: LaunchMode.externalApplication),
              ),
            ListTile(
              leading: const Icon(Icons.map_outlined),
              title: const Text('Ziyaret et'),
              onTap: () {
                final maps = m['maps_url'] as String? ?? '';
                if (maps.isNotEmpty) {
                  launchUrl(Uri.parse(maps), mode: LaunchMode.externalApplication);
                }
              },
            ),
            if ((m['wa_url'] as String? ?? '').isNotEmpty)
              ListTile(
                leading: const Icon(Icons.chat),
                title: const Text('WhatsApp'),
                onTap: () => launchUrl(Uri.parse(m['wa_url'] as String), mode: LaunchMode.externalApplication),
              ),
            ListTile(
              leading: const Icon(Icons.checklist),
              title: const Text('Kurulum'),
              onTap: () {
                Navigator.pop(ctx);
                Navigator.of(context).push(MaterialPageRoute(builder: (_) => KurulumScreen(odakId: m['id'] as int?)));
              },
            ),
            ListTile(
              leading: const Icon(Icons.storefront),
              title: const Text('Market'),
              onTap: () {
                Navigator.pop(ctx);
                Navigator.of(context).push(MaterialPageRoute(builder: (_) => MarketScreen(isletmeId: m['id'] as int?)));
              },
            ),
            ],
          ),
        ),
      ),
    );
  }
}
