<?php
declare(strict_types=1);

$bayi_page = 'isletmeler';
$bayi_title = 'İşletmelerim';
require_once __DIR__ . '/inc/layout-start.php';
require_once __DIR__ . '/inc/csrf.php';

if (!function_exists('bxFmtTl')) {
    function bxFmtTl(float $n): string
    {
        return number_format($n, 2, ',', '.');
    }
}

if (!function_exists('bxIsletmeDurumBadge')) {
    function bxIsletmeDurumBadge(string $durum): string
    {
        return match ($durum) {
            'aktif' => 'bg-emerald-50 text-emerald-700 border-emerald-100',
            'askida' => 'bg-amber-50 text-amber-700 border-amber-100',
            'iptal' => 'bg-rose-50 text-rose-700 border-rose-100',
            default => 'bg-slate-100 text-slate-600 border-slate-200',
        };
    }
}

if (!function_exists('bxIsletmeDurumEtiket')) {
    function bxIsletmeDurumEtiket(string $durum): string
    {
        return match ($durum) {
            'aktif' => 'Aktif',
            'askida' => 'Askıda',
            'iptal' => 'İptal',
            default => ucfirst($durum),
        };
    }
}

if (!function_exists('bxMenuUrl')) {
    function bxMenuUrl(string $slug): string
    {
        require_once dirname(__DIR__) . '/inc/bayi-saha-helper.php';

        return gmBayiMenuUrl($slug);
    }
}

if (!function_exists('bxIsletmeInitials')) {
    function bxIsletmeInitials(string $name): string
    {
        $name = trim($name);
        if ($name === '') {
            return 'İŞ';
        }

        return mb_strtoupper(mb_substr($name, 0, 2, 'UTF-8'), 'UTF-8');
    }
}

if (!function_exists('bxPaketDurumBadge')) {
    /**
     * @return array{label:string,class:string,tone:string,gun_kaldi:?int}
     */
    function bxPaketDurumBadge(?int $bitisTs, int $now): array
    {
        if ($bitisTs === null || $bitisTs <= 0) {
            return [
                'label' => 'Paket yok',
                'class' => 'bg-slate-100 text-slate-500 border-slate-200',
                'tone' => 'muted',
                'gun_kaldi' => null,
            ];
        }
        if ($bitisTs <= $now) {
            $gecen = (int) ceil(($now - $bitisTs) / 86400);

            return [
                'label' => 'Süresi doldu' . ($gecen > 0 ? ' · ' . $gecen . 'g' : ''),
                'class' => 'bg-rose-50 text-rose-700 border-rose-100',
                'tone' => 'danger',
                'gun_kaldi' => -$gecen,
            ];
        }
        $gun = (int) ceil(($bitisTs - $now) / 86400);
        if ($gun <= 14) {
            return [
                'label' => $gun . ' gün kaldı',
                'class' => 'bg-amber-50 text-amber-700 border-amber-100',
                'tone' => 'warn',
                'gun_kaldi' => $gun,
            ];
        }
        if ($gun <= 45) {
            return [
                'label' => $gun . ' gün kaldı',
                'class' => 'bg-sky-50 text-sky-700 border-sky-100',
                'tone' => 'info',
                'gun_kaldi' => $gun,
            ];
        }

        return [
            'label' => 'Üyelik devam',
            'class' => 'bg-emerald-50 text-emerald-700 border-emerald-100',
            'tone' => 'ok',
            'gun_kaldi' => $gun,
        ];
    }
}

if (!function_exists('bxLogoUrl')) {
    function bxLogoUrl(?string $logo, ?string $slug = null): string
    {
        $logo = trim((string) $logo);
        if ($logo === '') {
            return '';
        }
        if (preg_match('#^https?://#i', $logo) || str_starts_with($logo, '/')) {
            return $logo;
        }
        $slug = trim((string) $slug);
        if ($slug !== '' && preg_match('/^[a-z0-9-]+$/i', $slug)) {
            return '/img/logolar/' . rawurlencode($slug) . '/' . rawurlencode($logo);
        }

        return '/img/logolar/' . rawurlencode($logo);
    }
}

if (!function_exists('bxWhatsappLink')) {
    function bxWhatsappLink(?string $phone): string
    {
        $digits = preg_replace('/\D+/', '', (string) $phone) ?? '';
        if ($digits === '') {
            return '';
        }
        if (str_starts_with($digits, '0')) {
            $digits = '90' . substr($digits, 1);
        } elseif (strlen($digits) === 10) {
            $digits = '90' . $digits;
        }

        return 'https://wa.me/' . $digits;
    }
}

$filterTab = (string) ($_GET['tab'] ?? 'all');
$filterQ = trim((string) ($_GET['q'] ?? ''));
$sortBy = (string) ($_GET['sort'] ?? 'kayit');
$allowedTabs = ['all', 'aktif', 'odeme_yapan', 'odeme_yok', 'yakinda', 'suresi_doldu', 'askida', 'iptal'];
$allowedSort = ['kayit', 'ad', 'bitis', 'komisyon', 'odeme'];
if (!in_array($filterTab, $allowedTabs, true)) {
    $filterTab = 'all';
}
if (!in_array($sortBy, $allowedSort, true)) {
    $sortBy = 'kayit';
}

$bugunTarih = date('d.m.Y');
$now = time();
$davetKodu = (string) ($bayi['davet_kodu'] ?? '');

$isletme_sor = $db->prepare(
    'SELECT i.id, i.isletme_adi, i.durum, i.paket_bitis_tarihi, i.kayit_tarihi, i.subdomain_slug,
            i.isletme_email, i.whatsapp, i.adres, i.hub_sehir, i.hub_ilce, i.logo, i.kullanici_adi, i.paket_id,
            p.paket_adi, p.fiyat AS paket_fiyat,
            (SELECT MAX(o.odeme_tarihi) FROM odemeler o WHERE o.isletme_id = i.id AND o.paket_id > 0) AS son_odeme,
            (SELECT COUNT(*) FROM odemeler o2 WHERE o2.isletme_id = i.id AND o2.paket_id > 0) AS odeme_sayisi,
            (SELECT COALESCE(SUM(o3.tutar), 0) FROM odemeler o3 WHERE o3.isletme_id = i.id AND o3.paket_id > 0) AS toplam_odeme
     FROM isletmeler i
     LEFT JOIN paketler p ON p.id = i.paket_id
     WHERE i.referans_bayi_id = ?
     ORDER BY i.kayit_tarihi DESC'
);
$isletme_sor->execute([$bayi_id]);
$isletmelerHam = $isletme_sor->fetchAll(PDO::FETCH_ASSOC);

$komisyonMap = [];
try {
    $komSt = $bayidb->prepare(
        "SELECT isletme_id,
                COALESCE(SUM(bayi_kazanci), 0) AS toplam_komisyon,
                COALESCE(SUM(CASE WHEN bloke_durumu != 'iptal' THEN bayi_kazanci ELSE 0 END), 0) AS aktif_komisyon,
                COUNT(*) AS hareket_sayisi,
                MAX(tarih) AS son_komisyon
         FROM bayi_hareketleri
         WHERE bayi_id = ?
         GROUP BY isletme_id"
    );
    $komSt->execute([$bayi_id]);
    foreach ($komSt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $komisyonMap[(int) ($row['isletme_id'] ?? 0)] = $row;
    }
} catch (Throwable $e) {
    $komisyonMap = [];
}

$marketMap = [];
$toplamMarketTutar = 0.0;
$toplamMarketSiparis = 0;
try {
    require_once dirname(__DIR__) . '/inc/bayi-market-helper.php';
    if (function_exists('gmBayiMarketSchemaEnsure')) {
        gmBayiMarketSchemaEnsure($db);
    }
    $mSt = $db->prepare(
        "SELECT isletme_id,
                COUNT(*) AS siparis_sayisi,
                COALESCE(SUM(tutar), 0) AS tutar_toplam,
                MAX(tarih) AS son_siparis
         FROM isletme_fiziki_siparisler
         WHERE bayi_id = ? AND kaynak = 'bayi'
         GROUP BY isletme_id"
    );
    $mSt->execute([$bayi_id]);
    foreach ($mSt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $mid = (int) ($row['isletme_id'] ?? 0);
        $marketMap[$mid] = $row;
        $toplamMarketTutar += (float) ($row['tutar_toplam'] ?? 0);
        $toplamMarketSiparis += (int) ($row['siparis_sayisi'] ?? 0);
    }
} catch (Throwable $e) {
    $marketMap = [];
}

$isletmeler = [];
$aktifSay = 0;
$askidaSay = 0;
$iptalSay = 0;
$yakindaBitenSay = 0;
$odemeYapanSay = 0;
$odemeYokSay = 0;
$suresiDolduSay = 0;
$toplamKomisyon = 0.0;
$toplamOdemeCiro = 0.0;
$dikkatListesi = [];

foreach ($isletmelerHam as $row) {
    $id = (int) ($row['id'] ?? 0);
    $durum = (string) ($row['durum'] ?? '');
    $bitisTs = !empty($row['paket_bitis_tarihi']) ? (int) strtotime((string) $row['paket_bitis_tarihi']) : null;
    $sonOdeme = !empty($row['son_odeme']) ? (string) $row['son_odeme'] : '';
    $odemeSayisi = (int) ($row['odeme_sayisi'] ?? 0);
    $toplamOdeme = (float) ($row['toplam_odeme'] ?? 0);
    $kom = $komisyonMap[$id] ?? [];
    $aktifKomisyon = (float) ($kom['aktif_komisyon'] ?? 0);
    $toplamKomisyon += $aktifKomisyon;
    $toplamOdemeCiro += $toplamOdeme;

    $isAktifUyelik = $durum === 'aktif' && $bitisTs !== null && $bitisTs > $now;
    $isYakinda = $isAktifUyelik && $bitisTs <= $now + 14 * 86400;
    $isSuresiDoldu = $bitisTs !== null && $bitisTs > 0 && $bitisTs <= $now;
    $hasOdeme = $odemeSayisi > 0 || $sonOdeme !== '';
    $paketDurum = bxPaketDurumBadge($bitisTs, $now);

    if ($isAktifUyelik) {
        $aktifSay++;
    }
    if ($durum === 'askida') {
        $askidaSay++;
    }
    if ($durum === 'iptal') {
        $iptalSay++;
    }
    if ($isYakinda) {
        $yakindaBitenSay++;
    }
    if ($hasOdeme) {
        $odemeYapanSay++;
    } else {
        $odemeYokSay++;
    }
    if ($isSuresiDoldu) {
        $suresiDolduSay++;
    }

    $sehir = trim((string) ($row['hub_sehir'] ?? ''));
    $ilce = trim((string) ($row['hub_ilce'] ?? ''));
    $whatsapp = trim((string) ($row['whatsapp'] ?? ''));
    $mkt = $marketMap[$id] ?? [];

    $row['bitis_ts'] = $bitisTs;
    $row['has_odeme'] = $hasOdeme;
    $row['is_aktif_uyelik'] = $isAktifUyelik;
    $row['is_yakinda'] = $isYakinda;
    $row['is_suresi_doldu'] = $isSuresiDoldu;
    $row['aktif_komisyon'] = $aktifKomisyon;
    $row['toplam_komisyon'] = (float) ($kom['toplam_komisyon'] ?? 0);
    $row['hareket_sayisi'] = (int) ($kom['hareket_sayisi'] ?? 0);
    $row['son_komisyon'] = !empty($kom['son_komisyon']) ? (string) $kom['son_komisyon'] : '';
    $row['menu_url'] = bxMenuUrl((string) ($row['subdomain_slug'] ?? ''));
    $row['paket_durum'] = $paketDurum;
    $row['logo_url'] = bxLogoUrl($row['logo'] ?? null, $row['subdomain_slug'] ?? null);
    $row['whatsapp_link'] = bxWhatsappLink($whatsapp);
    $row['sehir_label'] = ($sehir !== '' && $ilce !== '') ? ($sehir . ' / ' . $ilce) : ($sehir !== '' ? $sehir : ($ilce !== '' ? $ilce : ''));
    $row['market_siparis'] = (int) ($mkt['siparis_sayisi'] ?? 0);
    $row['market_tutar'] = (float) ($mkt['tutar_toplam'] ?? 0);
    $row['market_son'] = !empty($mkt['son_siparis']) ? (string) $mkt['son_siparis'] : '';
    $row['toplam_odeme'] = $toplamOdeme;
    $row['kalan_gun'] = $paketDurum['gun_kaldi'];

    // Progress: assume ~365 day cycle for visual bar when active
    $progress = 0;
    if ($bitisTs !== null && $bitisTs > $now) {
        $gun = max(0, (int) ($paketDurum['gun_kaldi'] ?? 0));
        $progress = (int) min(100, max(5, round(($gun / 365) * 100)));
    } elseif ($isSuresiDoldu) {
        $progress = 0;
    }
    $row['paket_progress'] = $progress;

    if ($isYakinda || $isSuresiDoldu || (!$hasOdeme && $durum === 'aktif')) {
        $neden = $isSuresiDoldu ? 'Süresi doldu' : ($isYakinda ? 'Yakında bitiyor' : 'Ödeme yok');
        $dikkatListesi[] = [
            'id' => $id,
            'ad' => (string) ($row['isletme_adi'] ?? ''),
            'neden' => $neden,
            'tone' => $isSuresiDoldu ? 'danger' : ($isYakinda ? 'warn' : 'muted'),
            'bitis' => !empty($row['paket_bitis_tarihi']) ? (string) $row['paket_bitis_tarihi'] : '',
        ];
    }

    $searchHaystack = mb_strtolower(
        (string) ($row['isletme_adi'] ?? '') . ' '
        . (string) ($row['subdomain_slug'] ?? '') . ' '
        . (string) ($row['isletme_email'] ?? '') . ' '
        . (string) ($row['kullanici_adi'] ?? '') . ' '
        . $sehir . ' ' . $ilce . ' '
        . (string) ($row['paket_adi'] ?? '') . ' '
        . $whatsapp,
        'UTF-8'
    );
    if ($filterQ !== '' && !str_contains($searchHaystack, mb_strtolower($filterQ, 'UTF-8'))) {
        continue;
    }

    $tabMatch = match ($filterTab) {
        'aktif' => $isAktifUyelik,
        'odeme_yapan' => $hasOdeme,
        'odeme_yok' => !$hasOdeme,
        'yakinda' => $isYakinda,
        'suresi_doldu' => $isSuresiDoldu,
        'askida' => $durum === 'askida',
        'iptal' => $durum === 'iptal',
        default => true,
    };
    if (!$tabMatch) {
        continue;
    }

    $isletmeler[] = $row;
}

usort($isletmeler, static function (array $a, array $b) use ($sortBy): int {
    return match ($sortBy) {
        'ad' => strcmp(
            mb_strtolower((string) ($a['isletme_adi'] ?? ''), 'UTF-8'),
            mb_strtolower((string) ($b['isletme_adi'] ?? ''), 'UTF-8')
        ),
        'bitis' => (($a['bitis_ts'] ?? 0) ?: PHP_INT_MAX) <=> (($b['bitis_ts'] ?? 0) ?: PHP_INT_MAX),
        'komisyon' => ((float) ($b['aktif_komisyon'] ?? 0)) <=> ((float) ($a['aktif_komisyon'] ?? 0)),
        'odeme' => ((float) ($b['toplam_odeme'] ?? 0)) <=> ((float) ($a['toplam_odeme'] ?? 0)),
        default => strtotime((string) ($b['kayit_tarihi'] ?? '')) <=> strtotime((string) ($a['kayit_tarihi'] ?? '')),
    };
});

$isletmeToplam = count($isletmelerHam);
$filtrelenenSay = count($isletmeler);
$dikkatListesi = array_slice($dikkatListesi, 0, 8);

$filterTabs = [
    'all' => ['label' => 'Tümü', 'count' => $isletmeToplam, 'icon' => 'layout-grid'],
    'aktif' => ['label' => 'Aktif üyelik', 'count' => $aktifSay, 'icon' => 'badge-check'],
    'odeme_yapan' => ['label' => 'Ödeme yapan', 'count' => $odemeYapanSay, 'icon' => 'credit-card'],
    'odeme_yok' => ['label' => 'Ödeme yok', 'count' => $odemeYokSay, 'icon' => 'circle-dashed'],
    'yakinda' => ['label' => 'Yakında biten', 'count' => $yakindaBitenSay, 'icon' => 'alarm-clock'],
    'suresi_doldu' => ['label' => 'Süresi doldu', 'count' => $suresiDolduSay, 'icon' => 'timer-off'],
    'askida' => ['label' => 'Askıda', 'count' => $askidaSay, 'icon' => 'pause-circle'],
    'iptal' => ['label' => 'İptal', 'count' => $iptalSay, 'icon' => 'x-circle'],
];

$sortOptions = [
    'kayit' => 'Kayıt tarihi',
    'ad' => 'Ada göre',
    'bitis' => 'Paket bitişi',
    'komisyon' => 'Komisyon',
    'odeme' => 'Ödeme tutarı',
];

$queryBase = static function (array $overrides = []) use ($filterTab, $filterQ, $sortBy): string {
    $params = array_merge([
        'tab' => $filterTab,
        'q' => $filterQ,
        'sort' => $sortBy,
    ], $overrides);
    $parts = [];
    if (($params['tab'] ?? 'all') !== 'all') {
        $parts[] = 'tab=' . rawurlencode((string) $params['tab']);
    }
    if (($params['q'] ?? '') !== '') {
        $parts[] = 'q=' . rawurlencode((string) $params['q']);
    }
    if (($params['sort'] ?? 'kayit') !== 'kayit') {
        $parts[] = 'sort=' . rawurlencode((string) $params['sort']);
    }

    return $parts === [] ? 'isletmeler' : ('isletmeler?' . implode('&', $parts));
};

require_once __DIR__ . '/inc/isletmeler-view.php';
require_once __DIR__ . '/inc/layout-end.php';
