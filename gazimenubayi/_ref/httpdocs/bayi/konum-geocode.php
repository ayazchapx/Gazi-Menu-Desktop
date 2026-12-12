<?php
declare(strict_types=1);

ob_start();
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}
require_once __DIR__ . '/baglan.php';
require_once dirname(__DIR__) . '/inc/konum-nominatim-helper.php';
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');

if (!isset($_SESSION['bayi_id'])) {
    http_response_code(401);
    echo json_encode(['ok' => false, 'mesaj' => 'Oturum gerekli.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$q = trim((string) ($_GET['q'] ?? $_POST['q'] ?? ''));
if (mb_strlen($q, 'UTF-8') < 3) {
    echo json_encode(['ok' => false, 'mesaj' => 'Daha açık bir adres yazın.'], JSON_UNESCAPED_UNICODE);
    exit;
}
$sonuclar = gmNominatimAra($q, 8, 'GaziMenu-Bayi/1.0 (https://gazimenu.com.tr)');
ob_end_clean();
if ($sonuclar === []) {
    echo json_encode(['ok' => false, 'mesaj' => 'Bu adres haritada bulunamadı. Haritaya tıklayarak pini kendiniz koyun.'], JSON_UNESCAPED_UNICODE);
    exit;
}
echo json_encode([
    'ok' => true,
    'lat' => $sonuclar[0]['lat'],
    'lng' => $sonuclar[0]['lng'],
    'etiket' => $sonuclar[0]['etiket'],
    'sonuclar' => $sonuclar,
    'results' => $sonuclar,
], JSON_UNESCAPED_UNICODE);
exit;
