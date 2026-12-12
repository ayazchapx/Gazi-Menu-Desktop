<?php
include '../bayi/baglan.php';
require_once __DIR__ . '/../panel/app/includes/observability.php';

// Bu script aboneliği bitmek üzere olan işletmeleri tarar ve otomatik duyuru oluşturur.

function gm_ensure_duyurular_table(PDO $db): void
{
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;
    $sql = <<<SQL
CREATE TABLE IF NOT EXISTS `duyurular` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `isletme_id` int(11) NOT NULL DEFAULT 0,
  `baslik` varchar(255) NOT NULL,
  `icerik` text DEFAULT NULL,
  `tip` varchar(50) DEFAULT 'duyuru',
  `tarih` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `durum` tinyint(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  KEY `isletme_id` (`isletme_id`),
  KEY `durum` (`durum`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
SQL;
    try {
        $db->exec($sql);
    } catch (PDOException $e) {
        // Tekrar denemede veya yetki hatasında cron tamamen düşmesin
    }
}

function abonelik_hatirlatici_calistir() {
    global $db;

    if (function_exists('gmCronLog')) {
        gmCronLog('abonelik_hatirlatici_start');
    }

    gm_ensure_duyurular_table($db);
    
    // 1. Aboneliği 5 gün içinde bitecek aktif işletmeleri bul
    $sorgu = $db->query("SELECT id, isletme_adi, paket_bitis_tarihi 
                        FROM isletmeler 
                        WHERE durum = 'aktif' 
                        AND paket_bitis_tarihi BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 5 DAY)");
    $isletmeler = $sorgu->fetchAll(PDO::FETCH_ASSOC);
    
    $eklenen = 0;
    
    foreach ($isletmeler as $isl) {
        $id = $isl['id'];
        $bitis = date('d.m.Y', strtotime($isl['paket_bitis_tarihi']));
        $baslik = "⚠️ Abonelik Yenileme Hatırlatması";
        $icerik = "Sayın " . $isl['isletme_adi'] . ", aboneliğinizin süresi " . $bitis . " tarihinde dolacaktır. Hizmet kesintisi yaşamamak için lütfen ödemenizi gerçekleştirin.";
        
        // Daha önce bu işletme için aynı başlıkta bir duyuru eklenmiş mi kontrol et (mükerrer kayıt engelleme)
        $kontrol = $db->prepare("SELECT COUNT(*) FROM duyurular WHERE isletme_id = ? AND baslik = ? AND durum = 1");
        $kontrol->execute([$id, $baslik]);
        
        if ($kontrol->fetchColumn() == 0) {
            // Duyuru ekle
            $ekle = $db->prepare("INSERT INTO duyurular (isletme_id, baslik, icerik, tip, durum) VALUES (?, ?, ?, ?, ?)");
            $ekle->execute([$id, $baslik, $icerik, 'uyari', 1]);
            $eklenen++;
        }
    }
    
    if (function_exists('gmCronLog')) {
        gmCronLog('abonelik_hatirlatici_finish', ['eklenen' => $eklenen]);
    }
    return $eklenen;
}

// Eğer doğrudan çalıştırılırsa (Cron veya Manuel)
if (basename($_SERVER['PHP_SELF']) == 'cron-hatirlatici.php') {
    try {
        $sayi = abonelik_hatirlatici_calistir();
        echo "$sayi yeni hatırlatıcı duyurusu oluşturuldu.";
    } catch (Throwable $e) {
        if (function_exists('gmCronLog')) {
            gmCronLog('abonelik_hatirlatici_failed', ['error' => $e->getMessage()]);
        }
        throw $e;
    }
}
?>
