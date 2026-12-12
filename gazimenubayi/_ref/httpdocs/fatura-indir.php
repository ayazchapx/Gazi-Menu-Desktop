<?php
declare(strict_types=1);

/**
 * E-postadaki imzalı PDF linki — panel girişi gerektirmez.
 */

require_once __DIR__ . '/inc/gm-error-reporting.php';
if (function_exists('gm_configure_php_error_reporting')) {
    gm_configure_php_error_reporting();
}

require_once __DIR__ . '/inc/gm-pdo-bootstrap.php';
require_once __DIR__ . '/inc/bifatura-helper.php';

global $db;
if (!$db instanceof PDO) {
    http_response_code(500);
    exit('Sistem hatası.');
}

$id = (int) ($_GET['id'] ?? 0);
$isletmeId = (int) ($_GET['i'] ?? 0);
$token = (string) ($_GET['t'] ?? '');

if ($id <= 0 || $isletmeId <= 0 || $token === '' || !hash_equals(gmBifaturaPdfIndirToken($id, $isletmeId), $token)) {
    http_response_code(403);
    exit('Geçersiz veya süresi dolmuş fatura bağlantısı.');
}

gmBifaturaEnsureSchema($db);

$st = $db->prepare(
    'SELECT id, isletme_id, belge_no, pdf_dosya_yolu, pdf_url, durum
     FROM isletme_faturalar
     WHERE id = ? AND isletme_id = ?
     LIMIT 1'
);
$st->execute([$id, $isletmeId]);
$row = $st->fetch(PDO::FETCH_ASSOC);

if (!$row) {
    http_response_code(404);
    exit('Fatura bulunamadı.');
}

$full = gmBifaturaFaturaPdfHazirla($db, $row);
if ($full === null) {
    http_response_code(404);
    exit('PDF henüz hazır değil. Fatura kesildikten kısa süre sonra tekrar deneyin.');
}

gmBifaturaPdfDosyaSun($full, (string) ($row['belge_no'] ?? 'fatura'));
