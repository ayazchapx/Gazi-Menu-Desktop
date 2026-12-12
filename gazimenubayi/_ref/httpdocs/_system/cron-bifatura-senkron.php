<?php
/**
 * BiFatura aylık fatura senkronu ve eksik PDF bakımı.
 * CLI: php _system/cron-bifatura-senkron.php
 */
declare(strict_types=1);

require_once dirname(__DIR__) . '/inc/gm-pdo-factory.php';
require_once dirname(__DIR__) . '/inc/bifatura-helper.php';

$db = gm_pdo_get('main');
$sonuc = gmBifaturaSenkronCalistir($db);

if (PHP_SAPI === 'cli') {
    echo ($sonuc['mesaj'] ?? 'Tamamlandı.') . PHP_EOL;
    if (!empty($sonuc['bekleyen_siparis'])) {
        echo 'UYARI: ' . (int) $sonuc['bekleyen_siparis'] . ' sipariş BiFatura fatura kesimi bekliyor.' . PHP_EOL;
    }
}
