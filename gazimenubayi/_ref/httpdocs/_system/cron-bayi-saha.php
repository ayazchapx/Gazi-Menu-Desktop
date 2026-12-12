<?php
declare(strict_types=1);

/**
 * Saha randevu (24s / 2s / 30dk) + yenileme SMS/push.
 * HTTP: .../cron-bayi-saha.php?key=GM_CRON_SECRET
 * Ayrıca dakikalık personel cron içinden çağrılır.
 */
require_once __DIR__ . '/inc/gm-cron-guard.php';
gmCronEnsureRunnable();

require_once __DIR__ . '/../bayi/baglan.php';
require_once __DIR__ . '/../panel/app/Core/Autoloader.php';
require_once __DIR__ . '/../inc/bayi-bildirim-helper.php';
require_once __DIR__ . '/../inc/bayi-saha-helper.php';
require_once __DIR__ . '/../inc/bayi-sehir-tarama-helper.php';

$stats = ['ok' => true, 'randevu' => 0, 'yenileme_sms' => 0, 'yenileme_push' => 0, 'sehir_tarama' => 0];
try {
    $stats = array_merge($stats, gmBayiSahaCronCalistir($db, $bayidb));
} catch (Throwable $e) {
    $stats['ok'] = false;
    $stats['error'] = $e->getMessage();
}
try {
    $stats['sehir_tarama'] = gmBayiSehirTaramaAdimCalistir($bayidb, 2);
} catch (Throwable $e) {
    $stats['sehir_tarama_error'] = $e->getMessage();
}

echo json_encode($stats, JSON_UNESCAPED_UNICODE) . "\n";
