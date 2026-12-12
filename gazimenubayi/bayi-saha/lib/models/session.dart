class SahaSession {
  const SahaSession({
    required this.token,
    required this.bayiId,
    required this.adSoyad,
    required this.kullaniciAdi,
    this.unvan = '',
    this.davetKodu = '',
  });

  final String token;
  final int bayiId;
  final String adSoyad;
  final String kullaniciAdi;
  final String unvan;
  final String davetKodu;

  Map<String, dynamic> toJson() => {
        'token': token,
        'bayi_id': bayiId,
        'ad_soyad': adSoyad,
        'kullanici_adi': kullaniciAdi,
        'unvan': unvan,
        'davet_kodu': davetKodu,
      };

  factory SahaSession.fromJson(Map<String, dynamic> j) {
    return SahaSession(
      token: j['token'] as String? ?? '',
      bayiId: j['bayi_id'] as int? ?? 0,
      adSoyad: j['ad_soyad'] as String? ?? '',
      kullaniciAdi: j['kullanici_adi'] as String? ?? '',
      unvan: j['unvan'] as String? ?? '',
      davetKodu: j['davet_kodu'] as String? ?? '',
    );
  }
}
