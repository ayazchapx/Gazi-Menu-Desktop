<?php
declare(strict_types=1);

ob_start();
if (function_exists('gmSessionStart')) {
    gmSessionStart();
} elseif (session_status() === PHP_SESSION_NONE) {
    session_start();
}

include __DIR__ . '/../baglan.php';

if (!isset($_SESSION['isletme_id'])) {
    header('Location: giris');
    exit;
}

require_once dirname(__DIR__, 3) . '/inc/bifatura-helper.php';

$isletme_id = (int) $_SESSION['isletme_id'];
$fatura_id = (int) ($_GET['id'] ?? 0);

if ($fatura_id <= 0) {
    http_response_code(400);
    exit('Geçersiz fatura.');
}

gmBifaturaEnsureSchema($db);

$st = $db->prepare(
    'SELECT id, isletme_id, belge_no, pdf_dosya_yolu, pdf_url, durum
     FROM isletme_faturalar
     WHERE id = ? AND isletme_id = ?
     LIMIT 1'
);
$st->execute([$fatura_id, $isletme_id]);
$row = $st->fetch(PDO::FETCH_ASSOC);

if (!$row) {
    http_response_code(404);
    exit('Fatura bulunamadı.');
}

$full = gmBifaturaFaturaPdfHazirla($db, $row);
if ($full === null) {
    http_response_code(404);
    exit('PDF henüz hazır değil. Fatura BirFatura’da kesildikten sonra buradan açılır.');
}

gmBifaturaPdfDosyaSun($full, (string) ($row['belge_no'] ?? 'fatura'));
