<?php
declare(strict_types=1);

$bayi_page = 'saha-kiti';
$bayi_title = 'Saha kiti';
require_once __DIR__ . '/inc/layout-start.php';
require_once __DIR__ . '/inc/csrf.php';
require_once dirname(__DIR__) . '/panel/app/includes/paket-helper.php';
require_once dirname(__DIR__) . '/inc/bayi-saha-helper.php';

$paket_sor = $db->query('SELECT * FROM paketler');
$paketler = array_values(array_filter(
    gmPaketSiralaListe($paket_sor->fetchAll(PDO::FETCH_ASSOC) ?: []),
    static fn (array $p): bool => !gmPaketIletisimTeklifMi($p)
));

$demoMenuUrl = gmBayiDemoMenuUrl();
$kayitLink = 'https://gazimenu.com.tr/kayit?ref=' . rawurlencode((string) ($bayi['davet_kodu'] ?? ''));

$sablonlar = [
    [
        'baslik' => 'Kapı önü',
        'metin' => "Merhaba, GaziMenu saha ekibindenim. QR menü + adisyon + POS’u 10 dakikada gösterebilirim.",
    ],
    [
        'baslik' => 'Demo menü',
        'metin' => "Menüyü buradan deneyin: " . $demoMenuUrl,
    ],
    [
        'baslik' => 'Teklif',
        'metin' => "Paketi birlikte seçelim. Kayıt linkiniz: " . $kayitLink,
    ],
    [
        'baslik' => 'Kurulum',
        'metin' => "Hesabınız açıldı. Logo, ürün ve masaları işletme panelinden tamamlayın. Giriş: https://gazimenu.com.tr/panel/giris — saha ekibi panele girmez.",
    ],
];

require_once __DIR__ . '/inc/saha-kiti-view.php';
require_once __DIR__ . '/inc/layout-end.php';
