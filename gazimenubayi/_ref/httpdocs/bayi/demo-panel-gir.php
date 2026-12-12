<?php
declare(strict_types=1);

ob_start();
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}
require_once __DIR__ . '/baglan.php';
require_once __DIR__ . '/inc/csrf.php';
require_once dirname(__DIR__) . '/inc/bayi-onay-helper.php';
require_once dirname(__DIR__) . '/inc/bayi-saha-helper.php';
require_once dirname(__DIR__) . '/panel/app/includes/signed-access-token.php';

if (!isset($_SESSION['bayi_id'])) {
    header('Location: login');
    exit;
}

$bayi_id = (int) $_SESSION['bayi_id'];
$bayi_st = $bayidb->prepare('SELECT * FROM bayiler WHERE id = ?');
$bayi_st->execute([$bayi_id]);
$bayi = $bayi_st->fetch(PDO::FETCH_ASSOC);
if (!$bayi || !gmBayiTamErisimMi((string) ($bayi['onay_durumu'] ?? ''), (string) ($bayi['durum'] ?? ''))) {
    header('Location: belgeler');
    exit;
}

$csrf = (string) ($_POST['csrf_token'] ?? $_GET['csrf'] ?? '');
if (!gmBayiCsrfValidate($csrf !== '' ? $csrf : null)) {
    header('Location: saha-kiti');
    exit;
}

$demoId = gmBayiDemoIsletmeId();
$chk = $db->prepare("SELECT id, kullanici_adi FROM isletmeler WHERE id = ? AND durum = 'aktif' LIMIT 1");
$chk->execute([$demoId]);
$row = $chk->fetch(PDO::FETCH_ASSOC);
if (!$row) {
    $_SESSION['bayi_saha_flash'] = ['ok' => false, 'mesaj' => 'Demo işletme bulunamadı.'];
    header('Location: saha-kiti');
    exit;
}

$user = gmBayiIsletmeAdminKullaniciAdi($db, $demoId);
if ($user === '') {
    $user = trim((string) ($row['kullanici_adi'] ?? 'demo'));
}

try {
    $token = gmSignedAccessIssueToken([
        'scope' => 'admin_panel_login',
        'isletme_id' => $demoId,
        'user' => $user,
        'admin_id' => 0,
        'bayi_id' => $bayi_id,
        'demo' => 1,
    ], 180);
} catch (Throwable $e) {
    $_SESSION['bayi_saha_flash'] = ['ok' => false, 'mesaj' => 'Demo panel anahtarı üretilemedi.'];
    header('Location: saha-kiti');
    exit;
}

header('Location: /panel/admin-panel-login.php?auth_token=' . rawurlencode($token), true, 302);
exit;
