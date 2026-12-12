<?php
declare(strict_types=1);

/**
 * Adres → koordinat (Nominatim). Program Ayarlar > Konum araması.
 */
ob_start();
if (function_exists('gmSessionStart')) {
    gmSessionStart();
} elseif (session_status() === PHP_SESSION_NONE) {
    session_start();
}

include __DIR__ . '/../../baglan.php';

header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');

if (!isset($_SESSION['isletme_id'])) {
    http_response_code(401);
    echo json_encode(['ok' => false, 'mesaj' => 'Oturum gerekli.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$q = trim((string) ($_POST['q'] ?? $_GET['q'] ?? ''));
if (mb_strlen($q, 'UTF-8') < 3) {
    echo json_encode(['ok' => false, 'mesaj' => 'En az 3 karakter yazın.'], JSON_UNESCAPED_UNICODE);
    exit;
}
if (mb_strlen($q, 'UTF-8') > 200) {
    $q = mb_substr($q, 0, 200, 'UTF-8');
}

// Türkiye bağlamı ekle (yoksa)
$qLower = mb_strtolower($q, 'UTF-8');
if (strpos($qLower, 'türkiye') === false && strpos($qLower, 'turkey') === false) {
    $qSearch = $q . ', Türkiye';
} else {
    $qSearch = $q;
}

$url =
    'https://nominatim.openstreetmap.org/search?q=' .
    rawurlencode($qSearch) .
    '&format=json&addressdetails=0&limit=6&countrycodes=tr&accept-language=tr';

$ctx = stream_context_create([
    'http' => [
        'method' => 'GET',
        'timeout' => 12,
        'header' =>
            "Accept: application/json\r\n" .
            "User-Agent: GaziMenu-Panel/1.0 (ayarlar-konum; https://gazimenu.com.tr)\r\n",
    ],
    'ssl' => [
        'verify_peer' => true,
        'verify_peer_name' => true,
    ],
]);

$raw = @file_get_contents($url, false, $ctx);
if ($raw === false || $raw === '') {
    http_response_code(502);
    echo json_encode(['ok' => false, 'mesaj' => 'Adres servisine ulaşılamadı. Biraz sonra tekrar deneyin.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$json = json_decode($raw, true);
if (!is_array($json)) {
    echo json_encode(['ok' => false, 'mesaj' => 'Geçersiz servis yanıtı.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$results = [];
foreach ($json as $row) {
    if (!is_array($row)) {
        continue;
    }
    $lat = isset($row['lat']) ? (float) $row['lat'] : 0.0;
    $lng = isset($row['lon']) ? (float) $row['lon'] : 0.0;
    if (!is_finite($lat) || !is_finite($lng)) {
        continue;
    }
    if (abs($lat) < 0.00001 && abs($lng) < 0.00001) {
        continue;
    }
    $label = trim((string) ($row['display_name'] ?? ''));
    if ($label === '') {
        $label = $lat . ', ' . $lng;
    }
    $results[] = [
        'lat' => round($lat, 7),
        'lng' => round($lng, 7),
        'label' => $label,
    ];
    if (count($results) >= 6) {
        break;
    }
}

if ($results === []) {
    echo json_encode(['ok' => false, 'mesaj' => 'Adres bulunamadı. Farklı yazmayı veya haritadan işaretlemeyi deneyin.'], JSON_UNESCAPED_UNICODE);
    exit;
}

echo json_encode(['ok' => true, 'results' => $results], JSON_UNESCAPED_UNICODE);
