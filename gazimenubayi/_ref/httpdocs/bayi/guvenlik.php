<?php
declare(strict_types=1);

$bayi_page = 'guvenlik';
$bayi_title = 'Güvenlik & 2FA';
require_once __DIR__ . '/inc/layout-start.php';
require_once __DIR__ . '/inc/csrf.php';
require_once dirname(__DIR__) . '/inc/iki-asamali-dogrulama-helper.php';

$keys = gmIkiAsamaliBayiSessionKeys();
$mevcutMod = gmIkiAsamaliModOku($bayi);
$totpKurulum = (string) ($_SESSION[$keys['totp_setup']] ?? '');
$durum = (string) ($_GET['durum'] ?? '');

$email = trim((string) ($bayi['email'] ?? ''));
$emailGecerli = $email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL);
$telefonDolu = trim((string) ($bayi['telefon'] ?? '')) !== '';

$siteTitle = 'GaziMenu';
try {
    $ayar = gmGenelAyarlarGetir($db);
    $siteTitle = trim((string) ($ayar['site_title'] ?? 'GaziMenu'));
} catch (Throwable $e) {
    // ignore
}

if (!function_exists('gvnModEtiket')) {
    function gvnModEtiket(string $mod): string
    {
        return match ($mod) {
            GM_IKI_ASAMALI_EPOSTA => 'E-posta kodu',
            GM_IKI_ASAMALI_TOTP => 'Authenticator',
            default => 'Kapalı',
        };
    }
}

if (!function_exists('gvnModIcon')) {
    function gvnModIcon(string $mod): string
    {
        return match ($mod) {
            GM_IKI_ASAMALI_EPOSTA => 'mail',
            GM_IKI_ASAMALI_TOTP => 'smartphone',
            default => 'lock',
        };
    }
}

$modEtiket = gvnModEtiket($mevcutMod);
$ikiAsamaliAktif = gmIkiAsamaliKullaniciIcinAktifMi($bayi);
$bugunTarih = date('d.m.Y');
$kodSureDk = (int) round(GM_IKI_ASAMALI_KOD_SURE / 60);

$guvenlikPuani = 0;
if ($emailGecerli) {
    $guvenlikPuani += 35;
}
if ($telefonDolu) {
    $guvenlikPuani += 15;
}
if ($ikiAsamaliAktif) {
    $guvenlikPuani += 50;
}

$qrUrl = '';
if ($totpKurulum !== '') {
    $label = (string) ($bayi['kullanici_adi'] ?? 'bayi');
    $totpUri = gmTotpOtpauthUri($totpKurulum, $label, $siteTitle . ' Bayi');
    $qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=' . rawurlencode($totpUri);
}

$totpKurulumModu = $totpKurulum !== '';

require_once __DIR__ . '/inc/guvenlik-view.php';
require_once __DIR__ . '/inc/layout-end.php';
