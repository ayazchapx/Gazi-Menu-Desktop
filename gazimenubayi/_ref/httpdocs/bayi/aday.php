<?php
declare(strict_types=1);

$bayi_page = 'adaylar';
$bayi_title = 'Aday detayı';
require_once __DIR__ . '/inc/layout-start.php';
require_once __DIR__ . '/inc/csrf.php';
require_once dirname(__DIR__) . '/inc/bayi-saha-helper.php';

$adayId = (int) ($_GET['id'] ?? 0);
$aday = gmBayiAdayGetir($bayidb, $bayi_id, $adayId);
if ($aday === null) {
    $_SESSION['bayi_saha_flash'] = ['ok' => false, 'mesaj' => 'Aday bulunamadı.'];
    header('Location: adaylar');
    exit;
}

$aday = gmBayiAdayZiyaretSenkron($bayidb, $aday);
$aday = gmBayiAdayGetir($bayidb, $bayi_id, $adayId) ?? $aday;
$ziyaret = gmBayiAdayZiyaretOzet($bayidb, $aday);
$fotolar = gmBayiAdayDosyalar($bayidb, $bayi_id, $adayId, 'foto');
$belgeler = gmBayiAdayDosyalar($bayidb, $bayi_id, $adayId, 'belge');
$kayitIzin = gmBayiAdayKayitIzinliMi($bayidb, $aday);
$belgeTipleri = gmBayiSahaBelgeTipleri();

$flash = $_SESSION['bayi_saha_flash'] ?? null;
unset($_SESSION['bayi_saha_flash']);

require_once __DIR__ . '/inc/aday-view.php';
require_once __DIR__ . '/inc/layout-end.php';
