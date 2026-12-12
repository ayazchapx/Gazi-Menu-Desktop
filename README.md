# GaziMenu — Masaüstü Uygulaması

Mağaza PC için **GaziMenu** masaüstü uygulaması: **Electron** pencereleri (POS, müşteri ekranı / boarding), termal yazdırma ajanı, panel kurulum sihirbazı ve **LAN hub** (internetsiz Wi‑Fi / mutfak yazıcı).

**Python gerekmez.** Harici **Chrome kiosk kullanılmaz** — ekranlar Electron içinde açılır.

Offline / LAN detayları: [OFFLINE-LAN.md](OFFLINE-LAN.md)

Paylaşma sebebim 7 aylık maaşımı ve mesai ücretlerimi alamamış olmamdır. Zaten hukuki olarak bir sorunla karşılaşmayacağım çünkü geri zekalılarla hiç bir sözleşmem yok. Sadece mobil uygulamayı paylaşamıyorum, onun da forkunu yapıp hukuki sorun yaşamadan yakın zamanda paylaşacağım.

Kurulum yapmak isteyen ancak sorun yaşayan kişiler için ücretsiz destek veriyorum. 

Projenin belirli kısmını ben yaptım. Zaten fark ederseniz bir sürü güvenlik zaafiyeti ve amatörlükle dolu bir proje. Profesyonel ve güvenlik zaafiyetleri kapatılmış, hata-bug olmayan sorunsuz sürümünü çok düşük bir ücrete satıyorum. iletişime geçebilirsiniz : ayazchapx@gmail.com

## Klasörler

| Ne | Nerede |
|----|--------|
| Kurulu program (EXE, hub) | `C:\Program Files\GaziMenu\` |
| Yapılandırma, token, offline cache, LAN | `%APPDATA%\GaziMenu\data\` |

`C:\GaziMenu` kullanılmaz (eski kök; uygulama bunu veri klasörü olarak kabul etmez). Destek veya yedek için **AppData** altına bakın, Program Files veya `C:\GaziMenu` altına değil.

Tam yol örneği: `C:\Users\<kullanıcı>\AppData\Roaming\GaziMenu\data\`

## Müşteri kurulumu

1. **`GaziMenu-Setup-*.exe`** dosyasını indirin ve kurun (masaüstü kısayolu oluşur).
2. **GaziMenu** uygulamasını açın.
3. Panel kullanıcı adı ve şifresini girin → **Kurulumu başlat**.
4. Kurulum otomatik olarak:
   - Panel ortam dosyasını (`api_url` + `token`) indirir
   - Yapılandırmayı `%APPDATA%\GaziMenu\data\` altına yazar (`config.yaml`)
   - Electron POS / ikinci ekran pencerelerini ayarlar
   - Yazdırma ajanını arka planda başlatır
   - Windows oturum açılışında otomatik başlatmayı ayarlar

Uygulama sistem tepsisinde çalışır; sağ tık menüsünden ekranlar ve ajan yönetilebilir.

## Geliştirici

```bat
npm install
npm start
```

Windows kurulum paketi (EXE):

```bat
npm install
npm run dist
```

Çıktı: `release/GaziMenu-Setup-2026.8.30a.exe` (NSIS kurulum)

Portable için: `npm run dist:portable`

## Güvenlik / kaynak koruması

- Uygulama kodu **ASAR** arşivinde paketlenir; kaynak `.js` dosyaları kurulum dizininde düz metin olarak dağıtılmaz.
- Esbuild ile **minify** edilmiş tek bundle kullanılır.
- Yapılandırma ve token: `%APPDATA%\GaziMenu\data\` (Program Files altında değil).
- Üretimde DevTools ve F12 kapalıdır.

> Not: Determined kullanıcılar her masaüstü uygulamasında olduğu gibi bellek/dump ile analiz yapabilir; tam “crack-proof” değildir, ancak dosyaya çift tıklayıp kaynak okuma engellenir.

## Marka

- Uygulama adı her yerde **GaziMenu**
- İkon: `assets/favicon.png` (kendi logonuzu bu dosyayla değiştirin)
- HTTP User-Agent: `GaziMenu-PrintAgent/...`

## Eski Python sürümü

Python print-agent dosyaları `_legacy/python/` altında arşivlendi. Yeni kurulumlar yalnızca GaziMenu EXE kullanmalıdır.

## Ortam değişkenleri (isteğe bağlı)

| Ortam | Açıklama |
|--------|-----------|
| `GM_PANEL_BASE_URL` | Panel adresi override |
| `GM_INSTALL_ROOT` | Kurulu EXE kökü (varsayılan `C:\Program Files\GaziMenu`) |
| `GM_APPDATA_ROOT` | Veri kökü (varsayılan `%APPDATA%\GaziMenu`) |
| `GM_GAZI_ROOT` | Kurulu kök alias (`GM_INSTALL_ROOT` ile aynı; `C:\GaziMenu` yasak) |
| `GM_MUTFAK_AJAN_URL` / `GM_MUTFAK_AJAN_TOKEN` | Config override |

Tam liste için `config.sample.yaml` ve eski `_legacy/python/README` dokümantasyonuna bakın.
