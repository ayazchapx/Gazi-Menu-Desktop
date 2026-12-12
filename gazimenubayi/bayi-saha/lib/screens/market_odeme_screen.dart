import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import '../widgets/saha_ui.dart';
import 'html_webview_screen.dart';

class MarketOdemeScreen extends StatefulWidget {
  const MarketOdemeScreen({
    super.key,
    required this.isletmeId,
    required this.sepet,
    this.kargoOn = const {},
  });
  final int isletmeId;
  final List<Map<String, dynamic>> sepet;
  final Map<String, String> kargoOn;

  @override
  State<MarketOdemeScreen> createState() => _MarketOdemeScreenState();
}

class _MarketOdemeScreenState extends State<MarketOdemeScreen> {
  late final TextEditingController _alici;
  late final TextEditingController _tel;
  late final TextEditingController _email;
  late final TextEditingController _il;
  late final TextEditingController _ilce;
  late final TextEditingController _adres;
  final _kartAd = TextEditingController();
  final _kartNo = TextEditingController();
  final _ay = TextEditingController();
  final _yil = TextEditingController();
  final _cvv = TextEditingController();
  bool _gonder = false;
  bool _kartGerekli = true;
  Map<String, dynamic>? _ozet;

  @override
  void initState() {
    super.initState();
    _alici = TextEditingController(text: widget.kargoOn['kargo_alici'] ?? '');
    _tel = TextEditingController(text: widget.kargoOn['kargo_telefon'] ?? '');
    _email = TextEditingController(text: widget.kargoOn['kargo_email'] ?? '');
    _il = TextEditingController(text: widget.kargoOn['kargo_il'] ?? '');
    _ilce = TextEditingController(text: widget.kargoOn['kargo_ilce'] ?? '');
    _adres = TextEditingController(text: widget.kargoOn['kargo_adres'] ?? '');
    _dogrula();
  }

  @override
  void dispose() {
    for (final c in [_alici, _tel, _email, _il, _ilce, _adres, _kartAd, _kartNo, _ay, _yil, _cvv]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _dogrula() async {
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'market_sepet', {'sepet': widget.sepet});
      if (mounted) {
        setState(() {
          _ozet = j;
          if (j['kart_gerekli'] is bool) _kartGerekli = j['kart_gerekli'] as bool;
        });
      }
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  Future<void> _ode() async {
    setState(() => _gonder = true);
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'market_odeme_baslat', {
        'isletme_id': widget.isletmeId,
        'sepet': widget.sepet,
        'kargo_alici': _alici.text.trim(),
        'kargo_telefon': _tel.text.trim(),
        'kargo_email': _email.text.trim(),
        'kargo_il': _il.text.trim(),
        'kargo_ilce': _ilce.text.trim(),
        'kargo_adres': _adres.text.trim(),
        'card_owner': _kartAd.text.trim(),
        'card_no': _kartNo.text.trim(),
        'card_month': _ay.text.trim(),
        'card_year': _yil.text.trim(),
        'card_cvv': _cvv.text.trim(),
      });
      if (!mounted) return;
      final html = j['html_3d'] as String? ?? '';
      final ok = await Navigator.of(context).push<bool>(
        MaterialPageRoute(builder: (_) => HtmlWebViewScreen(title: '3D Secure', html: html)),
      );
      if (mounted) Navigator.pop(context, ok == true);
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    } finally {
      if (mounted) setState(() => _gonder = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(_kartGerekli ? 'Kart ile öde' : 'Güvenli ödeme')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_ozet != null)
            SahaCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Ara toplam ${sahaTl(_ozet!['ara_toplam'])}'),
                  Text('Kargo ${sahaTl(_ozet!['kargo_ucreti'])}'),
                  Text('Ödenecek ${sahaTl(_ozet!['odenecek_tutar'])}', style: const TextStyle(fontWeight: FontWeight.w900)),
                ],
              ),
            ),
          const SizedBox(height: 12),
          TextField(controller: _alici, decoration: const InputDecoration(labelText: 'Alıcı')),
          const SizedBox(height: 8),
          TextField(controller: _tel, decoration: const InputDecoration(labelText: 'Telefon')),
          const SizedBox(height: 8),
          TextField(controller: _email, decoration: const InputDecoration(labelText: 'E-posta')),
          const SizedBox(height: 8),
          TextField(controller: _il, decoration: const InputDecoration(labelText: 'İl')),
          const SizedBox(height: 8),
          TextField(controller: _ilce, decoration: const InputDecoration(labelText: 'İlçe')),
          const SizedBox(height: 8),
          TextField(controller: _adres, maxLines: 2, decoration: const InputDecoration(labelText: 'Adres')),
          const SizedBox(height: 16),
          if (_kartGerekli) ...[
            const Text('Kart', style: TextStyle(fontWeight: FontWeight.w900)),
            const SizedBox(height: 8),
            TextField(controller: _kartAd, decoration: const InputDecoration(labelText: 'Kart sahibi')),
            const SizedBox(height: 8),
            TextField(controller: _kartNo, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Kart no')),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(child: TextField(controller: _ay, decoration: const InputDecoration(labelText: 'Ay'))),
                const SizedBox(width: 8),
                Expanded(child: TextField(controller: _yil, decoration: const InputDecoration(labelText: 'Yıl'))),
                const SizedBox(width: 8),
                Expanded(child: TextField(controller: _cvv, decoration: const InputDecoration(labelText: 'CVV'), obscureText: true)),
              ],
            ),
          ] else
            const Text(
              'Kart bilgileri bankanın ödeme ekranında (Paynkolay) açılır.',
              style: TextStyle(color: Color(0xFF64748B)),
            ),
          const SizedBox(height: 16),
          FilledButton(onPressed: _gonder ? null : _ode, child: Text(_gonder ? 'İşleniyor…' : 'Ödemeye geç')),
        ],
      ),
    );
  }
}
