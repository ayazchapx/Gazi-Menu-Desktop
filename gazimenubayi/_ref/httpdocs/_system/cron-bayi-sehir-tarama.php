<?php
declare(strict_types=1);

/**
 * Şehir tarama kuyruğu: OSM'den cafe/restoran çekip adaya ekler.
 * Plesk: her 1–2 dk. HTTP: .../cron-bayi-sehir-tarama.php?key=GM_CRON_SECRET
 */
require_once __DIR__ . '/inc/gm-cron-guard.php';
gmCronEnsureRunnable();

require_once __DIR__ . '/../bayi/baglan.php';
require_once __DIR__ . '/../inc/bayi-saha-helper.php';
require_once __DIR__ . '/../inc/bayi-sehir-tarama-helper.php';
require_once __DIR__ . '/../inc/bayi-bildirim-helper.php';

$stats = ['ok' => true, 'adim' => 0];
try {
    $stats['adim'] = gmBayiSehirTaramaAdimCalistir($bayidb, 2);
} catch (Throwable $e) {
    $stats['ok'] = false;
    $stats['error'] = $e->getMessage();
}

echo json_encode($stats, JSON_UNESCAPED_UNICODE) . "\n";
