<?php
declare(strict_types=1);

$bayi_page = 'market';
$bayi_title = 'Ekstra Market';
require_once __DIR__ . '/inc/layout-start.php';
require_once dirname(__DIR__) . '/inc/bayi-market-helper.php';
require_once __DIR__ . '/inc/csrf.php';

gmBayiMarketSchemaEnsure($db);

$vitrin = gmMarketVitrinPaket($db);

$gmBayiIlkDolu = static function (string ...$vals): string {
    foreach ($vals as $v) {
        $v = trim($v);
        if ($v !== '') {
            return $v;
        }
    }
    return '';
};

$isletmeler = [];
try {
    $isletme_sor = $db->prepare(
        "SELECT i.id, i.isletme_adi, i.isletme_email, i.durum, i.whatsapp, i.adres, i.hub_sehir, i.hub_ilce, i.hub_gosterim_adres,
                f.telefon AS fatura_telefon, f.il AS fatura_il, f.ilce AS fatura_ilce, f.adres AS fatura_adres,
                f.kurumsal_il, f.kurumsal_ilce, f.kurumsal_adres, f.sahis_il, f.sahis_ilce, f.sahis_adres,
                k.admin_telefon, k.admin_email
         FROM isletmeler i
         LEFT JOIN isletme_fatura_bilgileri f ON f.isletme_id = i.id
         LEFT JOIN (
             SELECT isletme_id,
                    MIN(NULLIF(TRIM(telefon), '')) AS admin_telefon,
                    MIN(NULLIF(TRIM(email), '')) AS admin_email
             FROM kullanicilar
             WHERE rol IN ('admin', 'sahip')
             GROUP BY isletme_id
         ) k ON k.isletme_id = i.id
         WHERE i.referans_bayi_id = ? AND i.durum != 'iptal'
         ORDER BY i.isletme_adi ASC"
    );
    $isletme_sor->execute([$bayi_id]);
    $isletmeler = $isletme_sor->fetchAll(PDO::FETCH_ASSOC) ?: [];
} catch (Throwable $e) {
    $isletme_sor = $db->prepare(
        "SELECT i.id, i.isletme_adi, i.isletme_email, i.durum, i.whatsapp, i.adres, i.hub_sehir, i.hub_ilce
         FROM isletmeler i
         WHERE i.referans_bayi_id = ? AND i.durum != 'iptal'
         ORDER BY i.isletme_adi ASC"
    );
    $isletme_sor->execute([$bayi_id]);
    $isletmeler = $isletme_sor->fetchAll(PDO::FETCH_ASSOC) ?: [];
}
foreach ($isletmeler as &$row) {
    $row['kargo_telefon'] = $gmBayiIlkDolu(
        (string) ($row['whatsapp'] ?? ''),
        (string) ($row['admin_telefon'] ?? ''),
        (string) ($row['fatura_telefon'] ?? '')
    );
    $row['kargo_il'] = $gmBayiIlkDolu(
        (string) ($row['hub_sehir'] ?? ''),
        (string) ($row['fatura_il'] ?? ''),
        (string) ($row['kurumsal_il'] ?? ''),
        (string) ($row['sahis_il'] ?? '')
    );
    $row['kargo_ilce'] = $gmBayiIlkDolu(
        (string) ($row['hub_ilce'] ?? ''),
        (string) ($row['fatura_ilce'] ?? ''),
        (string) ($row['kurumsal_ilce'] ?? ''),
        (string) ($row['sahis_ilce'] ?? '')
    );
    $row['kargo_adres'] = $gmBayiIlkDolu(
        (string) ($row['adres'] ?? ''),
        (string) ($row['hub_gosterim_adres'] ?? ''),
        (string) ($row['fatura_adres'] ?? ''),
        (string) ($row['kurumsal_adres'] ?? ''),
        (string) ($row['sahis_adres'] ?? '')
    );
    if (trim((string) ($row['isletme_email'] ?? '')) === '') {
        $row['isletme_email'] = trim((string) ($row['admin_email'] ?? ''));
    }
}
unset($row);

$seciliIsletmeId = (int) ($_GET['isletme'] ?? 0);
$seciliIsletme = null;
foreach ($isletmeler as $row) {
    if ((int) $row['id'] === $seciliIsletmeId) {
        $seciliIsletme = $row;
        break;
    }
}
if ($seciliIsletme === null && $isletmeler !== []) {
    $seciliIsletme = $isletmeler[0];
    $seciliIsletmeId = (int) $seciliIsletme['id'];
}

$siparisler = [];
$siparisDetay = [];
try {
    $sipSt = $db->prepare(
        "SELECT * FROM isletme_fiziki_siparisler
         WHERE bayi_id = ? AND kaynak = 'bayi'
         ORDER BY id DESC LIMIT 40"
    );
    $sipSt->execute([$bayi_id]);
    $siparisler = $sipSt->fetchAll(PDO::FETCH_ASSOC) ?: [];
    if ($siparisler !== []) {
        $ids = array_map(static fn ($r) => (int) $r['id'], $siparisler);
        $in = implode(',', array_fill(0, count($ids), '?'));
        $detaySor = $db->prepare(
            "SELECT siparis_id, urun_adi, adet, birim_fiyat, toplam_fiyat
             FROM isletme_fiziki_siparis_detay WHERE siparis_id IN ($in) ORDER BY id ASC"
        );
        $detaySor->execute($ids);
        foreach ($detaySor->fetchAll(PDO::FETCH_ASSOC) as $d) {
            $sid = (int) $d['siparis_id'];
            $siparisDetay[$sid][] = $d;
        }
    }
} catch (Throwable $e) {
    $siparisler = [];
}

$marketUrunlerJs = [];
foreach ($vitrin['tum_urunler'] as $urunRow) {
    $uid = (int) $urunRow['id'];
    $eski = $urunRow['eski_fiyat'] ?? null;
    $marketUrunlerJs[$uid] = [
        'id' => $uid,
        'ad' => (string) ($urunRow['ad'] ?? ''),
        'fiyat' => round((float) ($urunRow['fiyat'] ?? 0), 2),
        'eski_fiyat' => ($eski !== null && $eski !== '') ? round((float) $eski, 2) : null,
        'resim' => gmMarketImageUrl($urunRow['resim'] ?? ''),
        'ozellik' => (string) ($urunRow['ozellik'] ?? ''),
        'kisa_aciklama' => (string) ($urunRow['kisa_aciklama'] ?? ''),
        'kategori_id' => (int) ($urunRow['kategori_id'] ?? 0),
        'kategori_baslik' => (string) ($urunRow['kategori_baslik'] ?? ''),
        'etiket' => (string) ($urunRow['etiket'] ?? ''),
    ];
}

$flashOk = '';
$flashHata = '';
if (!empty($_SESSION['bayi_market_flash'])) {
    $f = $_SESSION['bayi_market_flash'];
    unset($_SESSION['bayi_market_flash']);
    if (($f['ok'] ?? false) === true) {
        $flashOk = (string) ($f['mesaj'] ?? 'Sipariş alındı.');
    } else {
        $flashHata = (string) ($f['mesaj'] ?? 'İşlem başarısız.');
    }
}

require_once __DIR__ . '/inc/market-view.php';
require_once __DIR__ . '/inc/layout-end.php';
