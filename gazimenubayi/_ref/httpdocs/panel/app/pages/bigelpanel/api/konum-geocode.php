<?php
declare(strict_types=1);

require_once __DIR__ . '/../bootstrap.php';

header('Content-Type: application/json; charset=UTF-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'method_not_allowed'], JSON_UNESCAPED_UNICODE);
    exit;
}

$tamAdres = trim((string)($_POST['tam_adres'] ?? ''));
$il = trim((string)($_POST['il'] ?? ''));
$ilce = trim((string)($_POST['ilce'] ?? ''));

if ($tamAdres === '' && ($il === '' || $ilce === '')) {
    echo json_encode(['ok' => false, 'error' => 'adres_zorunlu', 'message' => 'Tam adres veya il/ilçe girin.'], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    $bigelDb = gmBigelDb();
    gmEnsureBigelBolgeMesafeColumns($bigelDb);

    $query = $tamAdres !== ''
        ? trim($tamAdres . ', ' . $ilce . ', ' . $il . ', Turkey', ' ,')
        : gmBolgeGeocodeSorgu($il, $ilce);

    $anahtar = sha1(mb_strtolower($query, 'UTF-8'));
    $cacheQ = $bigelDb->prepare('SELECT enlem, boylam FROM geo_adres_koordinat_onbellek WHERE adres_anahtar = ? LIMIT 1');
    $cacheQ->execute([$anahtar]);
    $cached = $cacheQ->fetch(PDO::FETCH_ASSOC);
    if ($cached) {
        echo json_encode([
            'ok' => true,
            'lat' => (float)($cached['enlem'] ?? 0),
            'lng' => (float)($cached['boylam'] ?? 0),
            'kaynak' => 'onbellek',
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    static $lastNominatimAt = 0.0;
    $now = microtime(true);
    $wait = 1.15 - ($now - $lastNominatimAt);
    if ($wait > 0) {
        usleep((int) round($wait * 1000000));
    }

    $url = 'https://nominatim.openstreetmap.org/search?q=' . rawurlencode($query) . '&format=json&limit=1&countrycodes=tr';
    $ctx = stream_context_create([
        'http' => [
            'method' => 'GET',
            'timeout' => 12,
            'header' => "Accept: application/json\r\nUser-Agent: GaziMenu-BigelPanel/1.0\r\n",
        ],
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
        ],
    ]);
    $raw = @file_get_contents($url, false, $ctx);
    $lastNominatimAt = microtime(true);
    if ($raw === false || $raw === '') {
        throw new RuntimeException('geocode_baglanti');
    }
    $json = json_decode($raw, true);
    if (!is_array($json) || $json === [] || !isset($json[0]['lat'], $json[0]['lon'])) {
        echo json_encode(['ok' => false, 'error' => 'bulunamadi', 'message' => 'Adres için konum bulunamadı. Haritadan elle işaretleyin.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $lat = (float)$json[0]['lat'];
    $lng = (float)$json[0]['lon'];
    if (abs($lat) < 0.00001 && abs($lng) < 0.00001) {
        echo json_encode(['ok' => false, 'error' => 'bulunamadi', 'message' => 'Geçersiz koordinat döndü.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    try {
        $ins = $bigelDb->prepare('INSERT INTO geo_adres_koordinat_onbellek (adres_anahtar, enlem, boylam, kaynak) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE enlem = VALUES(enlem), boylam = VALUES(boylam)');
        $ins->execute([$anahtar, $lat, $lng, 'nominatim']);
    } catch (Throwable $e) {
        // yoksay
    }

    echo json_encode([
        'ok' => true,
        'lat' => $lat,
        'lng' => $lng,
        'kaynak' => 'nominatim',
        'display_name' => (string)($json[0]['display_name'] ?? ''),
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'sunucu_hata', 'message' => 'Konum servisi yanıt vermedi.'], JSON_UNESCAPED_UNICODE);
}
