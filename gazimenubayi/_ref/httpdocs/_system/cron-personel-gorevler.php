<?php
declare(strict_types=1);

/**
 * Personel görev hatırlatıcıları
 *
 * CLI:  php .../httpdocs/_system/cron-personel-gorevler.php
 * HTTP: https://alanadiniz.com/_system/cron-personel-gorevler.php?key=GM_CRON_SECRET
 */

use App\Services\PersonelGorev\PersonelGorevDispatchService;

require_once __DIR__ . '/inc/gm-cron-guard.php';
gmCronEnsureRunnable();

require_once __DIR__ . '/../panel/app/Core/Autoloader.php';
require_once __DIR__ . '/../panel/app/baglan.php';
require_once __DIR__ . '/../panel/app/includes/personel-gorev-schema.php';
require_once __DIR__ . '/../panel/app/includes/observability.php';
require_once __DIR__ . '/../panel/app/includes/modul-yonetim.php';
require_once __DIR__ . '/../panel/app/includes/platform-aggregator.php';

gmPersonelGorevEnsureSchema($db);

if (function_exists('gmCronLog')) {
    gmCronLog('personel_gorev_start');
}

$stats = ['processed' => 0, 'sent' => 0, 'errors' => 0, 'skipped_module' => 0];

try {
    $dispatch = new PersonelGorevDispatchService($db);

    $q = $db->query(
        "SELECT g.*, i.bildirim_kanali, i.telegram_bot_token_enc, i.sms_bakiye_adet, i.id AS iid
         FROM personel_gorevler g
         INNER JOIN isletmeler i ON i.id = g.isletme_id
         WHERE g.aktif = 1 AND g.sonraki_calisma_at IS NOT NULL AND g.sonraki_calisma_at <= NOW()
         ORDER BY g.sonraki_calisma_at ASC
         LIMIT 80"
    );
    $rows = $q->fetchAll(PDO::FETCH_ASSOC);

    foreach ($rows as $gorev) {
        $iid = (int) ($gorev['iid'] ?? $gorev['isletme_id'] ?? 0);
        if ($iid > 0 && !gmIsModuleEnabled($db, $iid, 'personel_gorev')) {
            $stats['skipped_module']++;
            continue;
        }
        $inner = ['processed' => 0, 'sent' => 0, 'errors' => 0];
        $dispatch->dispatchGorev($gorev, $inner);
        $stats['processed']++;
        $stats['sent'] += $inner['sent'];
        $stats['errors'] += $inner['errors'];
    }

    if (function_exists('gmCronLog')) {
        gmCronLog('personel_gorev_done', $stats);
    }

    $sahaStats = [];
    try {
        if (!isset($bayidb) || !($bayidb instanceof PDO)) {
            require_once __DIR__ . '/../bayi/baglan.php';
        }
        require_once __DIR__ . '/../inc/bayi-bildirim-helper.php';
        $sahaStats = gmBayiSahaCronCalistir($db, $bayidb);
    } catch (Throwable $e) {
        $sahaStats = ['error' => $e->getMessage()];
        error_log('cron bayi saha: ' . $e->getMessage());
    }
    $stats['saha'] = $sahaStats;

    echo json_encode($stats, JSON_UNESCAPED_UNICODE) . "\n";
} catch (Throwable $e) {
    if (function_exists('gmObsLog')) {
        gmObsLog('error', 'personel_gorev_cron_failed', [
            'message' => $e->getMessage(),
            'file' => $e->getFile(),
            'line' => $e->getLine(),
        ]);
    }
    if (function_exists('gmCronLog')) {
        gmCronLog('personel_gorev_error', ['message' => $e->getMessage()]);
    }

    if (PHP_SAPI !== 'cli') {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode([
        'ok' => false,
        'error' => $e->getMessage(),
        'processed' => $stats['processed'],
        'sent' => $stats['sent'],
        'errors' => $stats['errors'],
    ], JSON_UNESCAPED_UNICODE) . "\n";
    exit(1);
}
