<?php
declare(strict_types=1);

require_once __DIR__ . '/inc/security-bootstrap.php';
include '../bayi/baglan.php';
require_once dirname(__DIR__) . '/inc/bifatura-helper.php';

if (!isset($_SESSION['admin_id'])) {
    http_response_code(403);
    exit('Yetkisiz.');
}

include 'inc/functions.php';
yetki_kontrol(['finans']);

$faturaId = (int) ($_GET['id'] ?? 0);
if ($faturaId <= 0) {
    http_response_code(400);
    exit('Geçersiz fatura.');
}

gmBifaturaEnsureSchema($db);

$st = $db->prepare(
    'SELECT id, isletme_id, belge_no, pdf_dosya_yolu, pdf_url, durum
     FROM isletme_faturalar
     WHERE id = ?
     LIMIT 1'
);
$st->execute([$faturaId]);
$row = $st->fetch(PDO::FETCH_ASSOC);

if (!$row) {
    http_response_code(404);
    exit('Fatura bulunamadı.');
}

$full = gmBifaturaFaturaPdfHazirla($db, $row);
if ($full === null) {
    http_response_code(404);
    exit('PDF henüz hazır değil. BiFatura panelinden gerçek faturaUrl ile içe aktarın.');
}

gmBifaturaPdfDosyaSun($full, (string) ($row['belge_no'] ?? 'fatura'));
