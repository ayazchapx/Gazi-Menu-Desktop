import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import '../config/app_theme.dart';
import '../services/app_state.dart';
import '../widgets/saha_ui.dart';

class KonumSecSonuc {
  const KonumSecSonuc({required this.enlem, required this.boylam, this.etiket = ''});
  final double enlem;
  final double boylam;
  final String etiket;
}

class KonumSecScreen extends StatefulWidget {
  const KonumSecScreen({super.key, this.baslangic, this.sorgu = ''});
  final KonumSecSonuc? baslangic;
  final String sorgu;

  @override
  State<KonumSecScreen> createState() => _KonumSecScreenState();
}

class _KonumSecScreenState extends State<KonumSecScreen> {
  final _q = TextEditingController();
  final _map = MapController();
  LatLng _pin = const LatLng(39.9334, 32.8597);
  bool _hasPin = false;
  List<Map<String, dynamic>> _sonuc = [];
  String? _hata;
  bool _ariyor = false;

  @override
  void initState() {
    super.initState();
    _q.text = widget.sorgu;
    final b = widget.baslangic;
    if (b != null) {
      _pin = LatLng(b.enlem, b.boylam);
      _hasPin = true;
    }
  }

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  Future<void> _ara() async {
    final q = _q.text.trim();
    if (q.length < 3) {
      sahaSnack(context, 'En az 3 karakter yazın');
      return;
    }
    setState(() {
      _ariyor = true;
      _hata = null;
    });
    try {
      final s = context.read<AppState>();
      final list = await s.api.geocode(s.token, q);
      if (!mounted) return;
      setState(() {
        _sonuc = list;
        _ariyor = false;
        if (list.isEmpty) _hata = 'Sonuç yok. Haritaya dokunun.';
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _ariyor = false;
          _hata = e.toString();
        });
      }
    }
  }

  void _koy(double lat, double lng) {
    setState(() {
      _pin = LatLng(lat, lng);
      _hasPin = true;
    });
    _map.move(_pin, 17);
  }

  Future<void> _gps() async {
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        if (mounted) sahaSnack(context, 'Konum izni yok — haritadan seçin');
        return;
      }
      final pos = await Geolocator.getCurrentPosition();
      _koy(pos.latitude, pos.longitude);
    } catch (e) {
      if (mounted) sahaSnack(context, e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Konum seç'),
        actions: [
          TextButton(
            onPressed: _hasPin
                ? () => Navigator.pop(
                      context,
                      KonumSecSonuc(enlem: _pin.latitude, boylam: _pin.longitude, etiket: _q.text.trim()),
                    )
                : null,
            child: const Text('Kaydet'),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _q,
                    decoration: const InputDecoration(hintText: 'İşletme, cadde, mahalle…', prefixIcon: Icon(Icons.search)),
                    onSubmitted: (_) => _ara(),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton(onPressed: _ariyor ? null : _ara, child: const Text('Ara')),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 6, 12, 4),
            child: Text(
              'Listeden doğru adresi seçin veya haritaya dokunup pini kaydırın. GPS bazen yanlış kapı gösterir.',
              style: TextStyle(color: AppTheme.muted, fontSize: 12, fontWeight: FontWeight.w600),
            ),
          ),
          if (_hata != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Text(_hata!, style: const TextStyle(color: Color(0xFFBE123C), fontWeight: FontWeight.w700, fontSize: 12)),
            ),
          if (_sonuc.isNotEmpty)
            SizedBox(
              height: 120,
              child: ListView.builder(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                itemCount: _sonuc.length,
                itemBuilder: (_, i) {
                  final r = _sonuc[i];
                  return ListTile(
                    dense: true,
                    tileColor: Colors.white,
                    title: Text('${r['etiket'] ?? r['label'] ?? ''}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppTheme.ink)),
                    onTap: () => _koy((r['lat'] as num).toDouble(), (r['lng'] as num).toDouble()),
                  );
                },
              ),
            ),
          Expanded(
            child: FlutterMap(
              mapController: _map,
              options: MapOptions(
                initialCenter: _pin,
                initialZoom: _hasPin ? 16 : 6,
                onTap: (_, latlng) => _koy(latlng.latitude, latlng.longitude),
              ),
              children: [
                TileLayer(
                  urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                  userAgentPackageName: 'com.gazimenu.saha.gazimenu_saha',
                ),
                if (_hasPin)
                  MarkerLayer(
                    markers: [
                      Marker(
                        point: _pin,
                        width: 40,
                        height: 40,
                        child: const Icon(Icons.location_on, color: Color(0xFFDC2626), size: 40),
                      ),
                    ],
                  ),
              ],
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
              child: Row(
                children: [
                  OutlinedButton.icon(onPressed: _gps, icon: const Icon(Icons.my_location), label: const Text('GPS')),
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton(
                      onPressed: _hasPin
                          ? () => Navigator.pop(
                                context,
                                KonumSecSonuc(enlem: _pin.latitude, boylam: _pin.longitude, etiket: _q.text.trim()),
                              )
                          : null,
                      child: Text(_hasPin ? 'Bu konumu kullan' : 'Önce pin koyun'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
