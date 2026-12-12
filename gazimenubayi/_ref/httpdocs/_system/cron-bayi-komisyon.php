<?php
/**
 * Vadesi gelen bayi komisyon taksitlerini işler.
 * CLI:  php _system/cron-bayi-komisyon.php
 * HTTP: https://alanadiniz.com/_system/cron-bayi-komisyon.php?key=GM_CRON_SECRET
 */
declare(strict_types=1);

require_once __DIR__ . '/inc/gm-cron-guard.php';
gmCronEnsureRunnable();

require_once dirname(__DIR__) . '/inc/gm-pdo-factory.php';
require_once dirname(__DIR__) . '/inc/bayi-komisyon-helper.php';
require_once dirname(__DIR__) . '/inc/bayi-saha-helper.php';

$db = gm_pdo_get('main');
$bayidb = gm_pdo_get('bayi');
gmBayiKomisyonSchemaEnsure($bayidb);
gmBayiSahaSchemaEnsure($bayidb);

$legacy = gmBayiKomisyonLegacyKayitlariDonustur($db, $bayidb);
$sonuc = gmBayiKomisyonVadesiGelenIsle($db, $bayidb, null, 500);
$bloke = gmBayiKomisyonBlokeSerbestBirak($db, $bayidb, null, 500);

$payload = [
    'ok' => true,
    'legacy' => [
        'donusturulen' => (int) ($legacy['donusturulen'] ?? 0),
        'atlanan' => (int) ($legacy['atlanan'] ?? 0),
        'hata' => (int) ($legacy['hata'] ?? 0),
    ],
    'vade' => [
        'islenen' => (int) ($sonuc['islenen'] ?? 0),
        'iptal' => (int) ($sonuc['iptal'] ?? 0),
        'hata' => (int) ($sonuc['hata'] ?? 0),
    ],
    'bloke' => [
        'serbest' => (int) ($bloke['serbest'] ?? 0),
        'iptal' => (int) ($bloke['iptal'] ?? 0),
    ],
];

if (PHP_SAPI === 'cli') {
    echo sprintf(
        "Legacy dönüşüm: %d kayıt, %d atlandı, %d hata\n",
        $payload['legacy']['donusturulen'],
        $payload['legacy']['atlanan'],
        $payload['legacy']['hata']
    );
    echo sprintf(
        "Vade işleme: %d ödendi, %d iptal, %d hata\n",
        $payload['vade']['islenen'],
        $payload['vade']['iptal'],
        $payload['vade']['hata']
    );
    echo sprintf(
        "Bloke serbest: %d, iptal: %d\n",
        $payload['bloke']['serbest'],
        $payload['bloke']['iptal']
    );
} else {
    echo json_encode($payload, JSON_UNESCAPED_UNICODE) . "\n";
}
