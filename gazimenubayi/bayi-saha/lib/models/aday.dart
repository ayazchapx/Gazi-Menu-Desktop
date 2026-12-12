class Aday {
  const Aday({
    required this.id,
    required this.isletmeAdi,
    this.yetkili = '',
    this.telefon = '',
    this.email = '',
    this.notlar = '',
    this.adres = '',
    this.il = '',
    this.ilce = '',
    this.enlem,
    this.boylam,
    this.durum = 'yeni',
    this.durumEtiket = 'Yeni',
    this.randevuTarihi = '',
    this.kayipNedeni = '',
    this.konumDogrulandi = false,
    this.maps = '',
    this.whatsapp = '',
    this.kayitUygun = false,
    this.updatedAt = '',
  });

  final int id;
  final String isletmeAdi;
  final String yetkili;
  final String telefon;
  final String email;
  final String notlar;
  final String adres;
  final String il;
  final String ilce;
  final double? enlem;
  final double? boylam;
  final String durum;
  final String durumEtiket;
  final String randevuTarihi;
  final String kayipNedeni;
  final bool konumDogrulandi;
  final String maps;
  final String whatsapp;
  final bool kayitUygun;
  final String updatedAt;

  String get konumEtiket {
    final p = [ilce, il].where((s) => s.trim().isNotEmpty).join(' / ');
    return p;
  }

  factory Aday.fromJson(Map<String, dynamic> j) {
    double? numOrNull(dynamic v) {
      if (v is num) return v.toDouble();
      if (v is String && v.isNotEmpty) return double.tryParse(v);
      return null;
    }

    return Aday(
      id: j['id'] as int? ?? 0,
      isletmeAdi: j['isletme_adi'] as String? ?? '',
      yetkili: j['yetkili'] as String? ?? '',
      telefon: j['telefon'] as String? ?? '',
      email: j['email'] as String? ?? '',
      notlar: j['notlar'] as String? ?? '',
      adres: j['adres'] as String? ?? '',
      il: j['il'] as String? ?? '',
      ilce: j['ilce'] as String? ?? '',
      enlem: numOrNull(j['enlem']),
      boylam: numOrNull(j['boylam']),
      durum: j['durum'] as String? ?? 'yeni',
      durumEtiket: j['durum_etiket'] as String? ?? '',
      randevuTarihi: j['randevu_tarihi'] as String? ?? '',
      kayipNedeni: j['kayip_nedeni'] as String? ?? '',
      konumDogrulandi: j['konum_dogrulandi'] == true,
      maps: j['maps'] as String? ?? '',
      whatsapp: j['whatsapp'] as String? ?? '',
      kayitUygun: j['kayit_uygun'] == true,
      updatedAt: j['updated_at'] as String? ?? '',
    );
  }
}

class DurumSecenek {
  const DurumSecenek(this.id, this.etiket);
  final String id;
  final String etiket;
}
