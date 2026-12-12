import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models/aday.dart';
import '../services/app_state.dart';
import '../widgets/saha_ui.dart';
import 'kurulum_screen.dart';

class KayitScreen extends StatefulWidget {
  const KayitScreen({super.key, this.adayId});
  final int? adayId;

  @override
  State<KayitScreen> createState() => _KayitScreenState();
}

class _KayitScreenState extends State<KayitScreen> {
  int _adim = 0;
  Map<String, dynamic>? _meta;
  int? _adayId;
  int? _paketId;
  final _adSoyad = TextEditingController();
  final _email = TextEditingController();
  final _tel = TextEditingController();
  final _isletme = TextEditingController();
  final _slug = TextEditingController();
  final _il = TextEditingController();
  final _ilce = TextEditingController();
  final _adres = TextEditingController();
  final _unvan = TextEditingController();
  final _tc = TextEditingController();
  final _vergiNo = TextEditingController();
  final _vergiDaire = TextEditingController();
  String _faturaTip = 'bireysel';
  bool _kvkk = false;
  bool _soz = false;
  bool _gonder = false;

  @override
  void initState() {
    super.initState();
    _adayId = widget.adayId;
    _yukle();
  }

  @override
  void dispose() {
    for (final c in [_adSoyad, _email, _tel, _isletme, _slug, _il, _ilce, _adres, _unvan, _tc, _vergiNo, _vergiDaire]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _yukle() async {
    final s = context.read<AppState>();
    final j = await s.api.call(s.token, 'kayit_meta');
    if (!mounted) return;
    final paketler = (j['paketler'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final adaylar = (j['adaylar'] as List<dynamic>? ?? []).map((e) => Aday.fromJson(e as Map<String, dynamic>)).toList();
    Aday? sec;
    if (_adayId != null) {
      for (final a in adaylar) {
        if (a.id == _adayId) sec = a;
      }
    }
    if (sec != null) _doldurAday(sec);
    setState(() {
      _meta = j;
      if (paketler.isNotEmpty) _paketId = paketler.first['id'] as int?;
    });
  }

  void _doldurAday(Aday a) {
    _adayId = a.id;
    _isletme.text = a.isletmeAdi;
    _adSoyad.text = a.yetkili;
    _tel.text = a.telefon;
    _email.text = a.email;
    _il.text = a.il;
    _ilce.text = a.ilce;
    _adres.text = a.adres;
    if (_unvan.text.isEmpty) _unvan.text = a.yetkili.isNotEmpty ? a.yetkili : a.isletmeAdi;
    _slug.text = a.isletmeAdi
        .toLowerCase()
        .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
        .replaceAll(RegExp(r'^-|-$'), '');
  }

  Future<void> _kaydet() async {
    if (_tel.text.replaceAll(RegExp(r'\D'), '').length < 10) {
      sahaSnack(context, 'İşletme telefonu SMS için gerekli');
      return;
    }
    if (!_kvkk || !_soz) {
      sahaSnack(context, 'KVKK ve sözleşme onayı gerekli');
      return;
    }
    setState(() => _gonder = true);
    try {
      final s = context.read<AppState>();
      final j = await s.api.call(s.token, 'kayit_olustur', {
        'aday_id': _adayId ?? 0,
        'saha_hizli': true,
        'ad_soyad': _adSoyad.text.trim(),
        'isletme_email': _email.text.trim(),
        'telefon': _tel.text.trim(),
        'isletme_adi': _isletme.text.trim(),
        'subdomain_slug': _slug.text.trim(),
        'paket_id': _paketId,
        'fatura_tipi': _faturaTip,
        'unvan': _unvan.text.trim().isEmpty ? _isletme.text.trim() : _unvan.text.trim(),
        'tc_no': _tc.text.trim(),
        'vergi_no': _vergiNo.text.trim(),
        'vergi_dairesi': _vergiDaire.text.trim(),
        'il': _il.text.trim(),
        'ilce': _ilce.text.trim(),
        'adres': _adres.text.trim(),
        'onay_kvkk': _kvkk,
        'onay_sozlesme': _soz,
      });
      if (!mounted) return;
      final isletmeId = j['isletme_id'] as int? ?? 0;
      final mailOk = j['mail_ok'] == true;
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Kayıt tamam'),
          content: Text(
            mailOk
                ? 'Bunu işletmeye ver, panele sen girme.\n\nŞifre sözleşmelerle birlikte işletme e-postasına gitti.'
                : '${j['mesaj'] ?? 'Kayıt oldu; e-posta gidemedi.'}',
          ),
          actions: [
            if (!mailOk && isletmeId > 0)
              TextButton(
                onPressed: () async {
                  try {
                    final r = await s.api.call(s.token, 'kayit_mail_tekrar', {'isletme_id': isletmeId});
                    if (ctx.mounted) {
                      Navigator.pop(ctx);
                      sahaSnack(context, '${r['mesaj']}');
                    }
                  } catch (e) {
                    if (ctx.mounted) sahaSnack(context, e.toString());
                  }
                },
                child: const Text('Mail tekrar'),
              ),
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Kuruluma geç')),
          ],
        ),
      );
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => KurulumScreen(odakId: isletmeId > 0 ? isletmeId : null)),
      );
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    } finally {
      if (mounted) setState(() => _gonder = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final m = _meta;
    return Scaffold(
      appBar: AppBar(title: Text(_adim == 0 ? 'Kayıt · işletme' : (_adim == 1 ? 'Kayıt · fatura' : 'Kayıt · paket'))),
      body: m == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (_adim == 0) ..._adim0(m),
                if (_adim == 1) ..._adimFatura(),
                if (_adim == 2) ..._adim1(m),
                const SizedBox(height: 16),
                Row(
                  children: [
                    if (_adim > 0) OutlinedButton(onPressed: () => setState(() => _adim--), child: const Text('Geri')),
                    const Spacer(),
                    FilledButton(
                      onPressed: _gonder
                          ? null
                          : () {
                              if (_adim == 0) {
                                setState(() => _adim++);
                              } else if (_adim == 1) {
                                if (_unvan.text.trim().isEmpty) {
                                  sahaSnack(context, 'Fatura ünvanı gerekli');
                                  return;
                                }
                                if (_il.text.trim().isEmpty || _ilce.text.trim().isEmpty || _adres.text.trim().isEmpty) {
                                  sahaSnack(context, 'Fatura ili, ilçesi ve adresi gerekli');
                                  return;
                                }
                                if (_faturaTip == 'bireysel' && _tc.text.replaceAll(RegExp(r'\D'), '').length != 11) {
                                  sahaSnack(context, 'TC 11 hane olmalı');
                                  return;
                                }
                                if (_faturaTip == 'kurumsal' && (_vergiNo.text.trim().isEmpty || _vergiDaire.text.trim().isEmpty)) {
                                  sahaSnack(context, 'Vergi no ve daire gerekli');
                                  return;
                                }
                                setState(() => _adim++);
                              } else {
                                _kaydet();
                              }
                            },
                      child: Text(_adim < 2 ? 'İleri' : (_gonder ? 'Kaydediliyor…' : 'Kaydet')),
                    ),
                  ],
                ),
              ],
            ),
    );
  }

  List<Widget> _adim0(Map<String, dynamic> m) {
    final adaylar = (m['adaylar'] as List<dynamic>? ?? []).map((e) => Aday.fromJson(e as Map<String, dynamic>)).toList();
    return [
      const Text(
        'Telefon SMS yenilemesi için kullanılır. Fatura bilgisi sonraki adımda alınır; işletme unutmasın diye sahada doldurun.',
        style: TextStyle(fontWeight: FontWeight.w700, color: Color(0xFF4338CA)),
      ),
      const SizedBox(height: 12),
      DropdownButtonFormField<int?>(
        initialValue: adaylar.any((a) => a.id == _adayId) ? _adayId : null,
        decoration: const InputDecoration(labelText: 'Sahadaki aday'),
        items: [
          const DropdownMenuItem(value: null, child: Text('Adaysız kayıt')),
          ...adaylar.map((a) => DropdownMenuItem(value: a.id, child: Text(a.isletmeAdi))),
        ],
        onChanged: (v) {
          setState(() => _adayId = v);
          if (v != null) {
            for (final a in adaylar) {
              if (a.id == v) {
                _doldurAday(a);
                break;
              }
            }
          }
        },
      ),
      const SizedBox(height: 10),
      TextField(controller: _isletme, decoration: const InputDecoration(labelText: 'İşletme adı')),
      const SizedBox(height: 10),
      TextField(controller: _slug, decoration: const InputDecoration(labelText: 'Menü adresi')),
      const SizedBox(height: 10),
      TextField(controller: _adSoyad, decoration: const InputDecoration(labelText: 'Yetkili')),
      const SizedBox(height: 10),
      TextField(controller: _email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'E-posta')),
      const SizedBox(height: 10),
      TextField(controller: _tel, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Telefon (SMS)')),
    ];
  }

  List<Widget> _adimFatura() {
    return [
      const Text('Fatura', style: TextStyle(fontWeight: FontWeight.w900)),
      const SizedBox(height: 8),
      SegmentedButton<String>(
        segments: const [
          ButtonSegment(value: 'bireysel', label: Text('Bireysel')),
          ButtonSegment(value: 'kurumsal', label: Text('Kurumsal')),
        ],
        selected: {_faturaTip},
        onSelectionChanged: (s) => setState(() => _faturaTip = s.first),
      ),
      const SizedBox(height: 10),
      TextField(controller: _unvan, decoration: InputDecoration(labelText: _faturaTip == 'kurumsal' ? 'Firma ünvanı' : 'Fatura ad soyad')),
      const SizedBox(height: 10),
      if (_faturaTip == 'bireysel')
        TextField(controller: _tc, keyboardType: TextInputType.number, maxLength: 11, decoration: const InputDecoration(labelText: 'TC Kimlik No')),
      if (_faturaTip == 'kurumsal') ...[
        TextField(controller: _vergiNo, decoration: const InputDecoration(labelText: 'Vergi no')),
        const SizedBox(height: 10),
        TextField(controller: _vergiDaire, decoration: const InputDecoration(labelText: 'Vergi dairesi')),
      ],
      const SizedBox(height: 10),
      TextField(controller: _il, decoration: const InputDecoration(labelText: 'İl')),
      const SizedBox(height: 10),
      TextField(controller: _ilce, decoration: const InputDecoration(labelText: 'İlçe')),
      const SizedBox(height: 10),
      TextField(controller: _adres, maxLines: 2, decoration: const InputDecoration(labelText: 'Fatura adresi')),
    ];
  }

  List<Widget> _adim1(Map<String, dynamic> m) {
    final paketler = (m['paketler'] as List<dynamic>? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    return [
      const Text('Paket', style: TextStyle(fontWeight: FontWeight.w900)),
      ...paketler.map((p) {
        final id = p['id'] as int? ?? 0;
        return RadioListTile<int>(
          value: id,
          groupValue: _paketId,
          title: Text('${p['ad']}'),
          subtitle: Text('${sahaTl(p['aylik'])} / ay'),
          onChanged: (v) => setState(() => _paketId = v),
        );
      }),
      CheckboxListTile(value: _kvkk, onChanged: (v) => setState(() => _kvkk = v ?? false), title: const Text('KVKK metnini okudum')),
      TextButton(onPressed: () => launchUrl(Uri.parse('https://gazimenu.com.tr/belge/kvkk.php'), mode: LaunchMode.externalApplication), child: const Text('KVKK’yı aç')),
      CheckboxListTile(value: _soz, onChanged: (v) => setState(() => _soz = v ?? false), title: const Text('Mesafeli satış sözleşmesini onaylıyorum')),
      TextButton(onPressed: () => launchUrl(Uri.parse('https://gazimenu.com.tr/belge/sozlesme.php'), mode: LaunchMode.externalApplication), child: const Text('Sözleşmeyi aç')),
      const SizedBox(height: 8),
      const Text('Bunu işletmeye ver, panele sen girme.', style: TextStyle(fontWeight: FontWeight.w800)),
    ];
  }
}
