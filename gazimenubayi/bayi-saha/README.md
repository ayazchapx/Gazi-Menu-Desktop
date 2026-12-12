# GaziMenu Saha

Bayi / pazarlamacı native uygulaması. **Garson uygulaması (`mobil/`) ile aynı proje değil.**

Web bayi panelindeki tüm akışlar burada native ekran: özet, aday, saha kiti, teklif (PDF), işletmeler, kurulum (foto/belge), kayıt, market (kart 3D Secure uygulama içi WebView), kazanç, gelecek taksit, para çekme, profil, güvenlik (2FA), belgeler.

API: `https://gazimenu.com.tr/bayi/api/saha`  
Yükleme: `https://gazimenu.com.tr/bayi/api/saha-yukle`  
Dosya: `https://gazimenu.com.tr/bayi/api/saha-dosya`

Kart 3D Secure ve demo panel girişi banka / panel sayfası olduğu için uygulama içi WebView. Siteyi WebView’e sarmıyoruz.

## İlk kurulum (kendi bilgisayarında)

Bu sunucuda Flutter SDK yok. Android/iOS klasörlerini üretmek için:

```bash
cd bayi-saha
flutter create . --project-name gazimenu_saha --org com.gazimenu.saha
flutter pub get
```

Android `AndroidManifest.xml` (application etiketinden önce):

```xml
<uses-permission android:name="android.permission.INTERNET"/>
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"/>
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/>
<uses-permission android:name="android.permission.CAMERA"/>
```

iOS `Info.plist`:

```xml
<key>NSLocationWhenInUseUsageDescription</key>
<string>Aday konumunu doğrulamak ve sahayı sıralamak için konum kullanılır.</string>
<key>NSCameraUsageDescription</key>
<string>Kurulum fotoğrafı çekmek için kamera kullanılır.</string>
<key>NSPhotoLibraryUsageDescription</key>
<string>Kurulum ve belge yüklemek için galeri kullanılır.</string>
```

```bash
flutter run
```

Giriş: bayi panel kullanıcı adı / şifre. 2FA açıksa e-posta veya authenticator kodu uygulamada sorulur.

## Kapsam

- Giriş + 2FA + şifremi unuttum + bayi başvurusu
- Özet (işletme KPI, hareket, gelecek taksit, davet paylaş)
- Adaylar (ekle / düzenle / durum / kayıp nedeni / konum / harita / kayıt)
- Saha kiti, demo menü, demo panele gir
- Teklif hesabı, WhatsApp, PDF paylaş
- İşletmeler (sekmeler, komisyon, işletme paneli WebView)
- Kurulum takibi, foto/belge
- İşletme kaydı (4 adım)
- Market katalog, sepet, siparişler, kart 3DS
- Kazançlar, gelecek taksit, para çekme
- Profil, güvenlik, belgeler
