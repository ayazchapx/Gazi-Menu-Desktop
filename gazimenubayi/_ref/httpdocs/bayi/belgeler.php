<?php
$bayi_page = 'belgeler';
$bayi_title = 'Belgelerim';
require_once __DIR__ . '/inc/layout-start.php';
require_once dirname(__DIR__) . '/inc/referans-kod-helper.php';
require_once __DIR__ . '/inc/csrf.php';

if (!function_exists('blgOnayBadge')) {
    function blgOnayBadge(string $onay): string
    {
        return match ($onay) {
            'onaylandi' => 'bg-emerald-50 text-emerald-700 border-emerald-100',
            'reddedildi' => 'bg-rose-50 text-rose-700 border-rose-100',
            'belge_incelemede' => 'bg-sky-50 text-sky-700 border-sky-100',
            default => 'bg-amber-50 text-amber-700 border-amber-100',
        };
    }
}

if (!function_exists('blgBelgeDurumBadge')) {
    function blgBelgeDurumBadge(string $durum): string
    {
        return match ($durum) {
            'onaylandi' => 'bg-emerald-50 text-emerald-700 border-emerald-100',
            'reddedildi' => 'bg-rose-50 text-rose-700 border-rose-100',
            'beklemede' => 'bg-amber-50 text-amber-700 border-amber-100',
            default => 'bg-slate-100 text-slate-500 border-slate-200',
        };
    }
}

if (!function_exists('blgBelgeDurumEtiket')) {
    function blgBelgeDurumEtiket(string $durum, bool $yuklendi): string
    {
        if (!$yuklendi) {
            return 'Yüklenmedi';
        }

        return gmBayiBelgeDurumEtiket($durum !== '' ? $durum : 'beklemede');
    }
}

if (!function_exists('blgBelgeIcon')) {
    function blgBelgeIcon(string $tip): string
    {
        return match ($tip) {
            'kimlik' => 'id-card',
            'iban_teyit' => 'landmark',
            'vergi_levhasi', 'ticaret_sicil', 'faaliyet_belgesi', 'oda_kayit' => 'file-text',
            'imza_sirkusu', 'imza_beyannamesi' => 'pen-line',
            'ikametgah', 'nufus_kayit' => 'home',
            'adli_sicil' => 'shield-check',
            default => 'file-up',
        };
    }
}

if (!function_exists('blgFmtBoyut')) {
    function blgFmtBoyut(int $bytes): string
    {
        if ($bytes <= 0) {
            return '—';
        }
        if ($bytes >= 1048576) {
            return number_format($bytes / 1048576, 1, ',', '.') . ' MB';
        }

        return number_format($bytes / 1024, 0, ',', '.') . ' KB';
    }
}

$sirketTipi = (string) ($bayi['sirket_tipi'] ?? 'sirketsiz');
$sirketEtiket = gmBayiSirketTipEtiket($sirketTipi);
$tips = gmBayiBelgeTipleri($sirketTipi);

$belgelerSt = $bayidb->prepare('SELECT * FROM bayi_belgeler WHERE bayi_id = ?');
$belgelerSt->execute([$bayi_id]);
$belgelerHam = $belgelerSt->fetchAll(PDO::FETCH_ASSOC);
$byTip = [];
foreach ($belgelerHam as $b) {
    $byTip[(string) $b['belge_tipi']] = $b;
}

$yukleyebilirGenel = gmBayiBelgeYukleyebilirMi($onay);
$yukDurum = gmBayiBelgeYuklemeDurumu($bayidb, $bayi_id);
$onayDurum = gmBayiBelgeOnayDurumu($bayidb, $bayi_id);

$bugunTarih = date('d.m.Y');
$flashDurum = (string) ($_GET['durum'] ?? '');
$flashMesaj = '';

if ($flashDurum === 'ok') {
    $flashMesaj = 'Belge başarıyla yüklendi. İnceleme sürecine alındı.';
} elseif ($flashDurum !== '') {
    $mesajlar = [
        'csrf' => 'Güvenlik doğrulaması başarısız. Sayfayı yenileyip tekrar deneyin.',
        'izin' => 'Bu aşamada belge yükleyemezsiniz.',
        'tip' => 'Geçersiz belge türü.',
        'dosya' => 'Lütfen bir dosya seçin.',
        'hata' => 'Yükleme sırasında hata oluştu.',
    ];
    $flashMesaj = $mesajlar[$flashDurum] ?? 'Bir hata oluştu.';
    if ($flashDurum === 'hata' && !empty($_GET['mesaj'])) {
        $flashMesaj = (string) $_GET['mesaj'];
    }
}

$onayEtiket = gmBayiOnayDurumEtiket($onay);
$ilerlemeYuzde = (int) ($yukDurum['zorunlu'] ?? 0) > 0
    ? (int) round(((int) ($yukDurum['yuklenen'] ?? 0) / (int) $yukDurum['zorunlu']) * 100)
    : 0;

$filterTab = (string) ($_GET['tab'] ?? 'all');
$allowedTabs = ['all', 'eksik', 'beklemede', 'onaylandi', 'reddedildi'];
if (!in_array($filterTab, $allowedTabs, true)) {
    $filterTab = 'all';
}

$eksikSay = count($yukDurum['eksik'] ?? []);
$bekleyenSay = (int) ($onayDurum['bekleyen'] ?? 0);
$onayliSay = (int) ($onayDurum['onayli'] ?? 0);
$reddedilenSay = (int) ($onayDurum['reddedilen'] ?? 0);

$filterTabs = [
    'all' => ['label' => 'Tümü', 'count' => count($tips)],
    'eksik' => ['label' => 'Eksik', 'count' => $eksikSay],
    'beklemede' => ['label' => 'İnceleniyor', 'count' => $bekleyenSay],
    'onaylandi' => ['label' => 'Onaylı', 'count' => $onayliSay],
    'reddedildi' => ['label' => 'Reddedildi', 'count' => $reddedilenSay],
];

$belgeKartlari = [];
foreach ($tips as $tip) {
    $row = $byTip[$tip] ?? null;
    $yuklendi = $row !== null;
    $belgeDurum = $yuklendi ? (string) ($row['onay_durumu'] ?? 'beklemede') : '';
    $kartDurum = $yuklendi ? $belgeDurum : 'eksik';
    $yuklenebilir = $yukleyebilirGenel && (!$yuklendi || $belgeDurum === 'reddedildi');

    if ($filterTab !== 'all') {
        $match = match ($filterTab) {
            'eksik' => !$yuklendi,
            'beklemede' => $belgeDurum === 'beklemede',
            'onaylandi' => $belgeDurum === 'onaylandi',
            'reddedildi' => $belgeDurum === 'reddedildi',
            default => true,
        };
        if (!$match) {
            continue;
        }
    }

    $belgeKartlari[] = [
        'tip' => $tip,
        'label' => gmBayiBelgeTipEtiket($tip),
        'icon' => blgBelgeIcon($tip),
        'row' => $row,
        'yuklendi' => $yuklendi,
        'durum' => $belgeDurum,
        'kart_durum' => $kartDurum,
        'yuklenebilir' => $yuklenebilir,
    ];
}

require_once __DIR__ . '/inc/belgeler-view.php';
require_once __DIR__ . '/inc/layout-end.php';
