<?php
declare(strict_types=1);

$bayi_page = 'isletme-ekle';
$bayi_title = 'İşletme Kaydı';
require_once __DIR__ . '/inc/layout-start.php';
require_once dirname(__DIR__) . '/panel/app/includes/paket-helper.php';
require_once dirname(__DIR__) . '/inc/market-helpers.php';
require_once dirname(__DIR__) . '/inc/bayi-saha-helper.php';
require_once __DIR__ . '/inc/csrf.php';

$paket_sor = $db->query('SELECT * FROM paketler');
$paketler = array_values(array_filter(
    gmPaketSiralaListe($paket_sor->fetchAll(PDO::FETCH_ASSOC) ?: []),
    static fn (array $p): bool => !gmPaketIletisimTeklifMi($p)
));
$varsayilanPaketId = 0;

$paketOzellikleri = [];
foreach ($paketler as $p) {
    $pid = (int) ($p['id'] ?? 0);
    $paketOzellikleri[$pid] = gmPaketOzellikleriGetir($db, $pid, true, $p);
}

$marketVitrin = gmMarketVitrinPaket($db);
$marketUrunlerJs = [];
foreach ($marketVitrin['tum_urunler'] as $urunRow) {
    $uid = (int) ($urunRow['id'] ?? 0);
    $eski = $urunRow['eski_fiyat'] ?? null;
    $marketUrunlerJs[$uid] = [
        'id' => $uid,
        'ad' => (string) ($urunRow['ad'] ?? ''),
        'fiyat' => round((float) ($urunRow['fiyat'] ?? 0), 2),
        'eski_fiyat' => ($eski !== null && $eski !== '') ? round((float) $eski, 2) : null,
        'resim' => gmMarketImageUrl($urunRow['resim'] ?? ''),
        'etiket' => (string) ($urunRow['etiket'] ?? ''),
        'kategori_baslik' => (string) ($urunRow['kategori_baslik'] ?? ''),
    ];
}

$davetKodu = (string) ($bayi['davet_kodu'] ?? '');

$formHata = '';
$formOk = false;
$olusan = null;
$old = $_SESSION['bayi_isletme_form'] ?? [];
unset($_SESSION['bayi_isletme_form']);
unset($old['sifre'], $old['sifre_tekrar']);

$hizliKayit = gmBayiHizliKayitMi($bayi);
$adayId = (int) ($_GET['aday'] ?? ($old['aday_id'] ?? 0));
$adayKayitIzin = false;
$aday = null;
$gmBayiKayitSlug = static function (string $ad): string {
    $map = ['ı' => 'i', 'İ' => 'i', 'ş' => 's', 'Ş' => 's', 'ğ' => 'g', 'Ğ' => 'g', 'ü' => 'u', 'Ü' => 'u', 'ö' => 'o', 'Ö' => 'o', 'ç' => 'c', 'Ç' => 'c'];
    $s = strtr(mb_strtolower($ad, 'UTF-8'), $map);
    $s = preg_replace('/[^a-z0-9]+/', '-', $s) ?? '';
    $s = trim($s, '-');

    return $s;
};
if ($adayId > 0) {
    $aday = gmBayiAdayGetir($bayidb, $bayi_id, $adayId);
    if ($aday) {
        $adayKayitIzin = gmBayiAdayKayitIzinliMi($bayidb, $aday);
        if (!gmBayiAdayKaydaUygunMu((string) ($aday['durum'] ?? ''))) {
            $aday = null;
            $adayId = 0;
        } elseif ($old === []) {
            $yetkili = trim((string) ($aday['yetkili'] ?? ''));
            $isletmeAd = trim((string) ($aday['isletme_adi'] ?? ''));
            $old = [
                'aday_id' => $adayId,
                'isletme_adi' => $isletmeAd,
                'ad_soyad' => $yetkili,
                'telefon' => (string) ($aday['telefon'] ?? ''),
                'isletme_email' => (string) ($aday['email'] ?? ''),
                'adres' => (string) ($aday['adres'] ?? ''),
                'il' => (string) ($aday['il'] ?? ''),
                'ilce' => (string) ($aday['ilce'] ?? ''),
                'unvan' => $yetkili !== '' ? $yetkili : $isletmeAd,
                'subdomain_slug' => $gmBayiKayitSlug($isletmeAd),
            ];
        }
    } else {
        $adayId = 0;
    }
}

$hazirAdaylar = [];
$stHazir = $bayidb->prepare(
    "SELECT id, isletme_adi, yetkili, telefon, email, adres, il, ilce
     FROM bayi_adaylar
     WHERE bayi_id = ? AND (isletme_id IS NULL OR isletme_id = 0)
       AND durum IN ('randevu', 'ziyaret_edildi', 'ziyaret', 'ziyaret_tamam', 'ilgilendi', 'teklif')
     ORDER BY updated_at DESC LIMIT 40"
);
try {
    $stHazir->execute([$bayi_id]);
    $hazirAdaylar = $stHazir->fetchAll(PDO::FETCH_ASSOC) ?: [];
} catch (Throwable $e) {
    $hazirAdaylar = [];
}
if ($aday !== null) {
    $var = false;
    foreach ($hazirAdaylar as $ha) {
        if ((int) ($ha['id'] ?? 0) === (int) $aday['id']) {
            $var = true;
            break;
        }
    }
    if (!$var) {
        array_unshift($hazirAdaylar, $aday);
    }
}

$adaylarJs = [];
foreach ($hazirAdaylar as $ha) {
    $aid = (int) ($ha['id'] ?? 0);
    if ($aid <= 0) {
        continue;
    }
    $adaylarJs[(string) $aid] = [
        'id' => $aid,
        'isletme_adi' => (string) ($ha['isletme_adi'] ?? ''),
        'yetkili' => (string) ($ha['yetkili'] ?? ''),
        'telefon' => (string) ($ha['telefon'] ?? ''),
        'email' => (string) ($ha['email'] ?? ''),
        'adres' => (string) ($ha['adres'] ?? ''),
        'il' => (string) ($ha['il'] ?? ''),
        'ilce' => (string) ($ha['ilce'] ?? ''),
    ];
}

$kayitFormAcik = true;

if (!empty($_SESSION['bayi_isletme_flash'])) {
    $flash = $_SESSION['bayi_isletme_flash'];
    unset($_SESSION['bayi_isletme_flash']);
    if (($flash['ok'] ?? false) === true) {
        $formOk = true;
        $olusan = $flash;
        $kayitFormAcik = true;
    } else {
        $formHata = (string) ($flash['mesaj'] ?? 'Kayıt başarısız.');
        $old = $flash['post'] ?? $old;
        unset($old['sifre'], $old['sifre_tekrar']);
    }
}
$adayId = (int) ($old['aday_id'] ?? $adayId);

require_once __DIR__ . '/inc/isletme-ekle-view.php';
require_once __DIR__ . '/inc/layout-end.php';
