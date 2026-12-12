class AppConfig {
  AppConfig._();

  static const String appName = 'GaziMenu Saha';
  static const String apiUrl = 'https://gazimenu.com.tr/bayi/api/saha';
  static const String uploadUrl = 'https://gazimenu.com.tr/bayi/api/saha-yukle';
  static const String dosyaUrl = 'https://gazimenu.com.tr/bayi/api/saha-dosya';
  static const Duration apiTimeout = Duration(seconds: 30);

  static String dosya(int id, String token) =>
      '$dosyaUrl?kaynak=isletme&id=$id&token=${Uri.encodeQueryComponent(token)}';
}
