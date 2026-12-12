<?php
declare(strict_types=1);

/**
 * BiFatura özel entegrasyon webhook API.
 * POST + header: token
 */

require_once dirname(__DIR__, 2) . '/inc/gm-error-reporting.php';
gm_configure_php_error_reporting();

require_once dirname(__DIR__, 2) . '/inc/gm-pdo-bootstrap.php';
require_once dirname(__DIR__, 2) . '/inc/bifatura-helper.php';
require_once dirname(__DIR__, 2) . '/inc/bifatura-opencart-api.php';

if (!defined('DIR_ROOT')) {
    define('DIR_ROOT', realpath(dirname(__DIR__, 2)));
}

global $db;
if (!$db instanceof PDO) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Database unavailable']);
    exit;
}

gmBifaturaEnsureSchema($db);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    gmBifaturaApiYanit(['error' => 'Method not allowed'], 405);
}

$token = gmBifaturaRequestToken();
if (!gmBifaturaTokenDogrula($db, $token)) {
    gmBifaturaWebhookLog($db, 'auth_fail', 403, file_get_contents('php://input') ?: '', '{"error":"Forbidden"}');
    gmBifaturaApiYanit(['error' => 'Forbidden'], 403);
}

$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$uri = strtolower(rtrim($uri, '/'));
$endpointParam = strtolower(trim((string) ($_GET['endpoint'] ?? '')));
if ($endpointParam !== '') {
    $uri = '/api/' . $endpointParam;
}
$endpoint = 'unknown';

if (str_ends_with($uri, '/orderstatus') || str_contains($uri, '/orderstatus/')) {
    $endpoint = 'orderStatus';
    $payload = gmBifaturaSiparisDurumlari();
    gmBifaturaWebhookLog($db, $endpoint, 200, '', json_encode($payload, JSON_UNESCAPED_UNICODE));
    gmBifaturaApiYanit($payload);
}

if (str_ends_with($uri, '/paymentmethods') || str_contains($uri, '/paymentmethods/')) {
    $endpoint = 'paymentMethods';
    $payload = gmBifaturaOdemeYontemleri();
    gmBifaturaWebhookLog($db, $endpoint, 200, '', json_encode($payload, JSON_UNESCAPED_UNICODE));
    gmBifaturaApiYanit($payload);
}

if (str_ends_with($uri, '/orders') || str_contains($uri, '/orders/')) {
    $endpoint = 'orders';
    $body = gmBifaturaJsonBody();
    $orderStatusId = (int) ($body['orderStatusId'] ?? 1);
    $start = (string) ($body['startDateTime'] ?? date('d.m.Y 00:00:00', strtotime('-30 days')));
    $end = (string) ($body['endDateTime'] ?? date('d.m.Y 23:59:59'));
    $payload = gmBifaturaSiparisleriGetir($db, $orderStatusId, $start, $end);
    gmBifaturaWebhookLog($db, $endpoint, 200, json_encode($body, JSON_UNESCAPED_UNICODE), json_encode(['count' => count($payload['Orders'] ?? [])], JSON_UNESCAPED_UNICODE));
    gmBifaturaApiYanit($payload);
}

if (str_ends_with($uri, '/invoicelinkupdate') || str_contains($uri, '/invoicelinkupdate/')) {
    $endpoint = 'invoiceLinkUpdate';
    $body = gmBifaturaJsonBody();
    $sonuc = gmBifaturaInvoiceLinkWebhookIsle($db, $body);
    gmBifaturaWebhookLog(
        $db,
        $endpoint,
        $sonuc['http'],
        json_encode($body, JSON_UNESCAPED_UNICODE),
        json_encode($sonuc['log'], JSON_UNESCAPED_UNICODE)
    );
    gmBifaturaApiYanit($sonuc['body'], $sonuc['http']);
}

if (str_ends_with($uri, '/ordercargoupdate') || str_contains($uri, '/ordercargoupdate/')) {
    $endpoint = 'orderCargoUpdate';
    $body = gmBifaturaJsonBody();
    $sonuc = gmBifaturaOrderCargoUpdateIsle($db, $body);
    gmBifaturaWebhookLog(
        $db,
        $endpoint,
        $sonuc['http'],
        json_encode($body, JSON_UNESCAPED_UNICODE),
        json_encode($sonuc['log'], JSON_UNESCAPED_UNICODE)
    );
    gmBifaturaApiYanit($sonuc['body'], $sonuc['http']);
}

gmBifaturaWebhookLog($db, $endpoint, 404, file_get_contents('php://input') ?: '', '{"error":"Not found"}');
gmBifaturaApiYanit(['error' => 'Not found'], 404);
