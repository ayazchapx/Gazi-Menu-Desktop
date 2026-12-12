import 'dart:convert';

import 'package:http/http.dart' as http;

import '../config/app_config.dart';
import '../models/aday.dart';
import '../models/session.dart';

class SahaApiException implements Exception {
  SahaApiException(
    this.message, {
    this.status = 0,
    this.needs2fa = false,
    this.challenge = '',
    this.method = '',
  });
  final String message;
  final int status;
  final bool needs2fa;
  final String challenge;
  final String method;
  @override
  String toString() => message;
}

class TeklifMeta {
  TeklifMeta({
    required this.paketler,
    required this.donanim,
    required this.yillikEsik,
    required this.yillikOran,
    this.adaylar = const [],
    this.isletmeler = const [],
  });
  final List<Map<String, dynamic>> paketler;
  final List<Map<String, dynamic>> donanim;
  final List<Map<String, dynamic>> adaylar;
  final List<Map<String, dynamic>> isletmeler;
  final int yillikEsik;
  final double yillikOran;
}

class SahaApi {
  SahaApi({http.Client? client}) : _client = client ?? http.Client();
  final http.Client _client;

  Future<Map<String, dynamic>> _post(
    Map<String, dynamic> body, {
    String? token,
    bool allow2fa = false,
  }) async {
    final headers = <String, String>{
      'Content-Type': 'application/json; charset=utf-8',
      'Accept': 'application/json',
    };
    if (token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
      headers['X-GM-Auth-Token'] = token;
      body['token'] = token;
    }
    final res = await _client
        .post(
          Uri.parse(AppConfig.apiUrl),
          headers: headers,
          body: jsonEncode(body),
        )
        .timeout(AppConfig.apiTimeout);
    Map<String, dynamic> json;
    try {
      json = jsonDecode(res.body) as Map<String, dynamic>;
    } catch (_) {
      throw SahaApiException('Sunucu yanıtı okunamadı', status: res.statusCode);
    }
    if (allow2fa && json['needs_2fa'] == true) {
      throw SahaApiException(
        json['mesaj'] as String? ?? 'İki aşamalı doğrulama',
        status: res.statusCode,
        needs2fa: true,
        challenge: json['challenge'] as String? ?? '',
        method: json['method'] as String? ?? '',
      );
    }
    if (json['ok'] != true) {
      throw SahaApiException(
        json['mesaj'] as String? ?? 'İşlem başarısız',
        status: res.statusCode,
        needs2fa: json['needs_2fa'] == true,
        challenge: json['challenge'] as String? ?? '',
        method: json['method'] as String? ?? '',
      );
    }
    return json;
  }

  Future<Map<String, dynamic>> call(String token, String islem, [Map<String, dynamic>? extra]) {
    return _post({'islem': islem, ...?extra}, token: token);
  }

  Future<SahaSession> login(String kadi, String sifre) async {
    final json = await _post({
      'islem': 'login',
      'kullanici_adi': kadi.trim(),
      'sifre': sifre,
    }, allow2fa: true);
    return _sessionFrom(json, kadi);
  }

  Future<Map<String, dynamic>> sifreUnuttum(String girdi) {
    return _post({
      'islem': 'sifre_unuttum',
      'kullanici_adi': girdi.trim(),
      'kurtarma_bilgisi': girdi.trim(),
    });
  }

  Future<String> sifreKod(String challenge, String kod) async {
    final json = await _post({
      'islem': 'sifre_kod',
      'challenge': challenge,
      'kod': kod.trim(),
    });
    return json['reset_token'] as String? ?? '';
  }

  Future<String> sifreYeni(String resetToken, String sifre) async {
    final json = await _post({
      'islem': 'sifre_yeni',
      'reset_token': resetToken,
      'sifre': sifre,
    });
    return json['mesaj'] as String? ?? 'Şifre güncellendi';
  }

  Future<SahaSession> login2fa(String challenge, String kod) async {
    final json = await _post({
      'islem': 'login_2fa',
      'challenge': challenge,
      'kod': kod.trim(),
    });
    return _sessionFrom(json, '');
  }

  Future<String> login2faYeniden(String challenge) async {
    final json = await _post({
      'islem': 'login_2fa_yeniden',
      'challenge': challenge,
    });
    return json['challenge'] as String? ?? challenge;
  }

  SahaSession _sessionFrom(Map<String, dynamic> json, String kadi) {
    final b = json['bayi'] as Map<String, dynamic>? ?? {};
    return SahaSession(
      token: json['token'] as String? ?? '',
      bayiId: b['id'] as int? ?? 0,
      adSoyad: b['ad_soyad'] as String? ?? '',
      kullaniciAdi: b['kullanici_adi'] as String? ?? kadi,
      unvan: b['unvan'] as String? ?? '',
      davetKodu: b['davet_kodu'] as String? ?? '',
    );
  }

  Future<Map<String, dynamic>> ozet(String token) async {
    final json = await _post({'islem': 'ozet'}, token: token);
    return json['ozet'] as Map<String, dynamic>? ?? {};
  }

  Future<({List<Aday> adaylar, int toplam, Map<String, int> sayac, List<DurumSecenek> durumlar})>
      adaylar(
    String token, {
    String tab = 'all',
    String q = '',
    String sort = 'yeni',
    double? lat,
    double? lng,
  }) async {
    final json = await _post({
      'islem': 'adaylar',
      'tab': tab,
      'q': q,
      'sort': sort,
      if (lat != null) 'lat': lat,
      if (lng != null) 'lng': lng,
    }, token: token);
    final list = (json['adaylar'] as List<dynamic>? ?? [])
        .map((e) => Aday.fromJson(e as Map<String, dynamic>))
        .toList();
    final sayacRaw = json['sayac'] as Map<String, dynamic>? ?? {};
    final sayac = <String, int>{};
    sayacRaw.forEach((k, v) => sayac[k] = (v as num?)?.toInt() ?? 0);
    final durumlar = (json['durumlar'] as List<dynamic>? ?? []).map((e) {
      final m = e as Map<String, dynamic>;
      return DurumSecenek(m['id'] as String? ?? '', m['etiket'] as String? ?? '');
    }).toList();
    return (
      adaylar: list,
      toplam: json['toplam'] as int? ?? list.length,
      sayac: sayac,
      durumlar: durumlar,
    );
  }

  Future<Aday> adayGet(String token, int id) async {
    final json = await _post({'islem': 'aday_get', 'id': id}, token: token);
    return Aday.fromJson(json['aday'] as Map<String, dynamic>);
  }

  Future<Aday> adayKaydet(String token, Map<String, dynamic> fields) async {
    final json = await _post({'islem': 'aday_kaydet', ...fields}, token: token);
    return Aday.fromJson(json['aday'] as Map<String, dynamic>);
  }

  Future<Aday> adayDurum(
    String token,
    int id, {
    required String durum,
    String? randevu,
    String? kayipNedeni,
  }) async {
    final json = await _post({
      'islem': 'aday_durum',
      'id': id,
      'durum': durum,
      if (randevu != null && randevu.isNotEmpty) 'randevu_tarihi': randevu,
      if (kayipNedeni != null) 'kayip_nedeni': kayipNedeni,
    }, token: token);
    return Aday.fromJson(json['aday'] as Map<String, dynamic>);
  }

  Future<Aday> adayKonum(
    String token,
    int id, {
    required String adres,
    required double enlem,
    required double boylam,
    double? dogruluk,
    String kaynak = 'gps',
  }) async {
    final json = await _post({
      'islem': 'aday_konum',
      'id': id,
      'adres': adres,
      'enlem': enlem,
      'boylam': boylam,
      'kaynak': kaynak,
      if (dogruluk != null) 'dogruluk': dogruluk,
    }, token: token);
    return Aday.fromJson(json['aday'] as Map<String, dynamic>);
  }

  Future<List<Map<String, dynamic>>> geocode(String token, String q) async {
    final json = await _post({'islem': 'geocode', 'q': q}, token: token);
    final raw = json['sonuclar'] as List<dynamic>? ?? json['results'] as List<dynamic>? ?? [];
    if (raw.isEmpty && json['lat'] != null) {
      return [
        {
          'lat': (json['lat'] as num).toDouble(),
          'lng': (json['lng'] as num).toDouble(),
          'etiket': json['etiket'] as String? ?? '',
        },
      ];
    }
    return raw.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  Future<TeklifMeta> teklifMeta(String token) async {
    final json = await _post({'islem': 'teklif_meta'}, token: token);
    return TeklifMeta(
      paketler: (json['paketler'] as List<dynamic>? ?? [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList(),
      donanim: (json['donanim'] as List<dynamic>? ?? [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList(),
      adaylar: (json['adaylar'] as List<dynamic>? ?? [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList(),
      isletmeler: (json['isletmeler'] as List<dynamic>? ?? [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList(),
      yillikEsik: json['yillik_esik'] as int? ?? 12,
      yillikOran: (json['yillik_oran'] as num?)?.toDouble() ?? 0.05,
    );
  }

  Future<Map<String, dynamic>> teklifGonder(
    String token, {
    required String hedefTip,
    int? adayId,
    int? isletmeId,
    int? paketId,
    required int ay,
    required List<Map<String, dynamic>> hw,
    bool sms = true,
  }) {
    return _post({
      'islem': 'teklif_gonder',
      'hedef_tip': hedefTip,
      if (adayId != null) 'aday_id': adayId,
      if (isletmeId != null) 'isletme_id': isletmeId,
      if (paketId != null) 'paket_id': paketId,
      'ay': ay,
      'hw': hw,
      'sms': sms ? 1 : 0,
    }, token: token);
  }

  Future<Map<String, dynamic>> yukle({
    required String token,
    required String islem,
    required String path,
    String field = 'dosya',
    Map<String, String> fields = const {},
  }) async {
    final req = http.MultipartRequest('POST', Uri.parse(AppConfig.uploadUrl));
    req.headers['Authorization'] = 'Bearer $token';
    req.headers['X-GM-Auth-Token'] = token;
    req.fields['token'] = token;
    req.fields['islem'] = islem;
    req.fields.addAll(fields);
    req.files.add(await http.MultipartFile.fromPath(field, path));
    final streamed = await req.send().timeout(const Duration(seconds: 60));
    final res = await http.Response.fromStream(streamed);
    Map<String, dynamic> json;
    try {
      json = jsonDecode(res.body) as Map<String, dynamic>;
    } catch (_) {
      throw SahaApiException('Yükleme yanıtı okunamadı', status: res.statusCode);
    }
    if (json['ok'] != true) {
      throw SahaApiException(json['mesaj'] as String? ?? 'Yükleme başarısız', status: res.statusCode);
    }
    return json;
  }

  void dispose() => _client.close();
}
