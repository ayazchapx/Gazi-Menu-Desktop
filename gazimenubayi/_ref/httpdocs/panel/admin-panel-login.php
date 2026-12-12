<?php
declare(strict_types=1);

require_once __DIR__ . '/baglan.php';
require_once __DIR__ . '/app/Core/Autoloader.php';
require_once __DIR__ . '/app/includes/signed-access-token.php';
require_once __DIR__ . '/app/includes/otologin-session.php';

$authToken = gmSignedAccessExtractTokenFromRequest('auth_token');
$tokenPayload = gmSignedAccessVerifyToken($authToken, 'admin_panel_login');

if ($tokenPayload === false) {
    http_response_code(403);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>Giriş hatası</title></head><body style="font-family:sans-serif;padding:40px;text-align:center;">';
    echo '<p>Yetkilendirme tokeni bulunamadi veya gecersiz.</p>';
    echo '<p><a href="giris">Manuel giris</a></p></body></html>';
    exit;
}

$isletmeId = (int) ($tokenPayload['isletme_id'] ?? 0);
$userName = trim((string) ($tokenPayload['user'] ?? ''));
$adminId = (int) ($tokenPayload['admin_id'] ?? 0);
$bayiId = (int) ($tokenPayload['bayi_id'] ?? 0);
$isDemo = !empty($tokenPayload['demo']);

if ($bayiId > 0 && !$isDemo) {
    http_response_code(403);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>Erişim yok</title></head><body style="font-family:sans-serif;padding:40px;text-align:center;">';
    echo '<p>Bayi ve saha hesabı müşteri işletme paneline giremez.</p>';
    echo '<p><a href="/bayi/">Bayi paneline dön</a></p></body></html>';
    exit;
}

$loginResult = gmPanelEstablishAdminNormalSession($db, $isletmeId, $userName);

if (!$loginResult['ok']) {
    http_response_code(403);
    header('Content-Type: text/html; charset=utf-8');
    $err = htmlspecialchars($loginResult['error'], ENT_QUOTES, 'UTF-8');
    echo '<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>Giriş hatası</title></head><body style="font-family:sans-serif;padding:40px;text-align:center;">';
    echo '<p>' . $err . '</p>';
    echo '<p><a href="giris">Manuel giris</a></p></body></html>';
    exit;
}

if (function_exists('gmObsLog')) {
    gmObsLog('info', 'auth_admin_panel_login', [
        'surface' => 'panel',
        'admin_id' => $adminId,
        'isletme_id' => $loginResult['isletme_id'],
        'kullanici_id' => $loginResult['kullanici_id'],
    ]);
}

header('Location: index', true, 302);
exit;
