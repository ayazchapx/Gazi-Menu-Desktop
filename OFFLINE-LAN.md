# GaziMenu — Offline ve LAN

Sürüm: **2026.8.30a**. Ekranlar **Electron** (Chrome kiosk yok).

## İki klasör

**Kurulum (program)**  
`C:\Program Files\GaziMenu\` — EXE, Wire Hub, salt okunur kurulum dosyaları.

**Veri (yazılabilir)**  
`%APPDATA%\GaziMenu\data\` — örneğin `C:\Users\<kullanıcı>\AppData\Roaming\GaziMenu\data\`

- `config.yaml` — panel URL / token
- `offline\bootstrap.json` — masalar / ürünler (internetsiz yedek)
- `lan\` — LAN hub durumu
- `lan\staff-cache.json` — personel hash listesi (LAN yedek giriş; kasa internetteyken paneldan iner)
- `display-config.json` — ikinci ekran
- `app-settings.json` — LAN token, cihaz rolü

**`C:\GaziMenu` kullanılmaz.** Eski `Program Files\GaziMenu\data` varsa açılışta bir kez AppData’ya kopyalanır.

Destek: log ve yedek için AppData’ya bakın. Program Files yazılamıyorsa Setup’ı **Yönetici olarak** yeniden kurun.

## Offline + yerel yazdırma

Kurulum açılışta internet varken bootstrap → `%APPDATA%\GaziMenu\data\offline\bootstrap.json`.  
Personel listesi (LAN giriş) → `lan\staff-cache.json`.  
Yazdır (kasa PC): `127.0.0.1:8787` → anında termal (bulut kuyruk yok).

Bulut `mobil_garson.php` düşünce telefon **aynı Wi‑Fi** + kasa PIN ile `/v1/login` yapar. Kasa bir kez internete bağlanmış olmalı (personel cache) veya giriş kasa kurulum kullanıcısı olmalı.

## Setup.exe

```bat
npm install
npm run dist
```

Setup.exe’yi yönetici olarak çalıştırın.
