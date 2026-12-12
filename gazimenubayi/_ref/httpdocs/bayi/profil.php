<?php
$bayi_page = 'profil';
$bayi_title = 'Profil';
require_once __DIR__ . '/inc/layout-start.php';
require_once dirname(__DIR__) . '/inc/bayi-komisyon-helper.php';
require_once dirname(__DIR__) . '/inc/iki-asamali-dogrulama-helper.php';

$blokeOzet = gmBayiBlokeOzet($bayidb, $bayi_id);

if (!function_exists('prfFmtTl')) {
    function prfFmtTl(float $n): string
    {
        return number_format($n, 2, ',', '.');
    }
}

if (!function_exists('prfInitials')) {
    function prfInitials(string $name): string
    {
        $name = trim($name);
        if ($name === '') {
            return 'B';
        }

        return mb_strtoupper(mb_substr($name, 0, 1, 'UTF-8'), 'UTF-8');
    }
}

if (!function_exists('prfOnayBadge')) {
    function prfOnayBadge(string $onay): string
    {
        return match ($onay) {
            'onaylandi' => 'bg-emerald-50 text-emerald-700 border-emerald-100',
            'reddedildi' => 'bg-rose-50 text-rose-700 border-rose-100',
            'belge_incelemede' => 'bg-sky-50 text-sky-700 border-sky-100',
            default => 'bg-amber-50 text-amber-700 border-amber-100',
        };
    }
}

if (!function_exists('prfHesapBadge')) {
    function prfHesapBadge(string $durum): string
    {
        return $durum === 'aktif'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
            : 'bg-slate-100 text-slate-600 border-slate-200';
    }
}

$bugunTarih = date('d.m.Y');
$flashStatus = (string) ($_GET['status'] ?? '');
require_once __DIR__ . '/inc/csrf.php';

$onayEtiket = gmBayiOnayDurumEtiket($onay);
$hesapEtiket = gmBayiHesapDurumEtiket($hesapDurum);
$sirketTipi = (string) ($bayi['sirket_tipi'] ?? 'sirketsiz');
$sirketEtiket = gmBayiSirketTipEtiket($sirketTipi);
$komisyonOrani = (int) round((float) ($bayi['kazanc_orani'] ?? 0));
$davetKodu = (string) ($bayi['davet_kodu'] ?? '');
$cekilebilir = (float) ($bayi['bakiye'] ?? 0);
$bloke = (float) ($bayi['bloke_bakiye'] ?? 0);
$toplamKazanc = (float) ($bayi['toplam_kazanc'] ?? 0);

$kayitTarihi = !empty($bayi['kayit_tarihi']) ? date('d.m.Y', strtotime((string) $bayi['kayit_tarihi'])) : '—';
$onayTarihi = !empty($bayi['onay_tarihi']) ? date('d.m.Y', strtotime((string) $bayi['onay_tarihi'])) : '—';

$ikiAsamaliMod = gmIkiAsamaliModOku($bayi);
$ikiAsamaliAktif = gmIkiAsamaliKullaniciIcinAktifMi($bayi);
$ikiAsamaliEtiket = match ($ikiAsamaliMod) {
    GM_IKI_ASAMALI_EPOSTA => 'E-posta kodu',
    GM_IKI_ASAMALI_TOTP => 'Authenticator',
    default => 'Kapalı',
};

$emailDolu = trim((string) ($bayi['email'] ?? '')) !== '';
$telefonDolu = trim((string) ($bayi['telefon'] ?? '')) !== '';

$yukDurum = ['yuklenen' => 0, 'zorunlu' => 0];
try {
    $yukDurum = gmBayiBelgeYuklemeDurumu($bayidb, $bayi_id);
} catch (Throwable $e) {
    $yukDurum = ['yuklenen' => 0, 'zorunlu' => 0];
}

require_once __DIR__ . '/inc/profil-view.php';
require_once __DIR__ . '/inc/layout-end.php';
