<?php
declare(strict_types=1);

require_once __DIR__ . '/gm-dotenv.php';

if (!function_exists('gmBayiBildirimSchemaEnsure')) {
    function gmBayiBildirimSchemaEnsure(PDO $bayidb): void
    {
        static $done = false;
        if ($done) {
            return;
        }
        $done = true;
        $bayidb->exec(
            "CREATE TABLE IF NOT EXISTS bayi_bildirimler (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                bayi_id INT UNSIGNED NOT NULL,
                tip VARCHAR(40) NOT NULL,
                baslik VARCHAR(190) NOT NULL,
                icerik TEXT,
                hedef VARCHAR(80) DEFAULT NULL,
                hedef_id INT UNSIGNED DEFAULT NULL,
                okundu TINYINT(1) NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL,
                PRIMARY KEY (id),
                KEY idx_bayi_okundu (bayi_id, okundu, id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );
        $bayidb->exec(
            "CREATE TABLE IF NOT EXISTS bayi_cihaz_token (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                bayi_id INT UNSIGNED NOT NULL,
                token VARCHAR(255) NOT NULL,
                platform VARCHAR(16) DEFAULT 'android',
                updated_at DATETIME NOT NULL,
                PRIMARY KEY (id),
                UNIQUE KEY uq_token (token),
                KEY idx_bayi (bayi_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );
        $bayidb->exec(
            "CREATE TABLE IF NOT EXISTS bayi_hatirlatma_log (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                anahtar VARCHAR(80) NOT NULL,
                created_at DATETIME NOT NULL,
                PRIMARY KEY (id),
                UNIQUE KEY uq_anahtar (anahtar)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );
        $bayidb->exec(
            "CREATE TABLE IF NOT EXISTS bayi_kurulum_isaret (
                bayi_id INT UNSIGNED NOT NULL,
                isletme_id INT UNSIGNED NOT NULL,
                pos_teslim TINYINT(1) NOT NULL DEFAULT 0,
                updated_at DATETIME NOT NULL,
                PRIMARY KEY (bayi_id, isletme_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );
    }
}

if (!function_exists('gmBayiIsletmeSifreUret')) {
    function gmBayiIsletmeSifreUret(int $len = 10): string
    {
        $chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        $out = '';
        $max = strlen($chars) - 1;
        for ($i = 0; $i < $len; $i++) {
            $out .= $chars[random_int(0, $max)];
        }

        return $out;
    }
}

if (!function_exists('gmBayiBildirimEkle')) {
    function gmBayiBildirimEkle(
        PDO $bayidb,
        int $bayiId,
        string $tip,
        string $baslik,
        string $icerik,
        string $hedef = '',
        int $hedefId = 0
    ): int {
        if ($bayiId <= 0) {
            return 0;
        }
        gmBayiBildirimSchemaEnsure($bayidb);
        $st = $bayidb->prepare(
            'INSERT INTO bayi_bildirimler (bayi_id, tip, baslik, icerik, hedef, hedef_id, okundu, created_at)
             VALUES (?,?,?,?,?,?,0,NOW())'
        );
        $st->execute([
            $bayiId,
            mb_substr($tip, 0, 40),
            mb_substr($baslik, 0, 190),
            $icerik,
            $hedef !== '' ? mb_substr($hedef, 0, 80) : null,
            $hedefId > 0 ? $hedefId : null,
        ]);
        $id = (int) $bayidb->lastInsertId();
        gmBayiFcmGonder($bayidb, $bayiId, $baslik, $icerik);

        return $id;
    }
}

if (!function_exists('gmBayiHatirlatmaAlindiMi')) {
    function gmBayiHatirlatmaAlindiMi(PDO $bayidb, string $anahtar): bool
    {
        gmBayiBildirimSchemaEnsure($bayidb);
        try {
            $bayidb->prepare('INSERT INTO bayi_hatirlatma_log (anahtar, created_at) VALUES (?, NOW())')
                ->execute([mb_substr($anahtar, 0, 80)]);

            return false;
        } catch (Throwable $e) {
            return true;
        }
    }
}

if (!function_exists('gmBayiFcmGonder')) {
    function gmBayiFcmGonder(PDO $bayidb, int $bayiId, string $baslik, string $icerik): void
    {
        $key = trim((string) (getenv('FCM_SERVER_KEY') ?: getenv('FIREBASE_SERVER_KEY') ?: ''));
        if ($key === '') {
            return;
        }
        gmBayiBildirimSchemaEnsure($bayidb);
        $st = $bayidb->prepare('SELECT token FROM bayi_cihaz_token WHERE bayi_id = ?');
        $st->execute([$bayiId]);
        $tokens = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $t = trim((string) ($row['token'] ?? ''));
            if ($t !== '') {
                $tokens[] = $t;
            }
        }
        if ($tokens === []) {
            return;
        }
        $payload = json_encode([
            'registration_ids' => array_values(array_unique($tokens)),
            'priority' => 'high',
            'notification' => [
                'title' => $baslik,
                'body' => mb_substr(strip_tags($icerik), 0, 180),
                'sound' => 'default',
            ],
            'data' => [
                'title' => $baslik,
                'body' => mb_substr(strip_tags($icerik), 0, 180),
            ],
        ], JSON_UNESCAPED_UNICODE);
        $ch = curl_init('https://fcm.googleapis.com/fcm/send');
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => [
                'Authorization: key=' . $key,
                'Content-Type: application/json',
            ],
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 8,
        ]);
        curl_exec($ch);
        curl_close($ch);
    }
}

if (!function_exists('gmBayiSahaGunuOzet')) {
    /**
     * @return array{randevular:list<array<string,mixed>>,rota:list<array<string,mixed>>,yakinda:list<array<string,mixed>>}
     */
    function gmBayiSahaGunuOzet(PDO $db, PDO $bayidb, int $bayiId): array
    {
        require_once __DIR__ . '/bayi-saha-helper.php';
        $bugun = date('Y-m-d');
        $randevular = [];
        try {
            $st = $bayidb->prepare(
                "SELECT * FROM bayi_adaylar
                 WHERE bayi_id = ? AND durum = 'randevu' AND randevu_tarihi IS NOT NULL
                   AND randevu_tarihi >= ? AND randevu_tarihi < DATE_ADD(?, INTERVAL 1 DAY)
                 ORDER BY randevu_tarihi ASC"
            );
            $st->execute([$bayiId, $bugun . ' 00:00:00', $bugun]);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $randevular[] = gmBayiAdayApiSatir($row);
            }
        } catch (Throwable $e) {
            $randevular = [];
        }
        $rota = $randevular;
        usort($rota, static function (array $a, array $b): int {
            $ta = strtotime((string) ($a['randevu_tarihi'] ?? '')) ?: 0;
            $tb = strtotime((string) ($b['randevu_tarihi'] ?? '')) ?: 0;
            if ($ta !== $tb) {
                return $ta <=> $tb;
            }

            return strcmp((string) ($a['isletme_adi'] ?? ''), (string) ($b['isletme_adi'] ?? ''));
        });
        $yakinda = [];
        $now = time();
        try {
            $st = $db->prepare(
                "SELECT id, isletme_adi, whatsapp, paket_bitis_tarihi, subdomain_slug, hub_sehir, hub_ilce
                 FROM isletmeler
                 WHERE referans_bayi_id = ? AND durum = 'aktif'
                   AND paket_bitis_tarihi > NOW() AND paket_bitis_tarihi <= DATE_ADD(NOW(), INTERVAL 14 DAY)
                 ORDER BY paket_bitis_tarihi ASC"
            );
            $st->execute([$bayiId]);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $bitisTs = strtotime((string) ($row['paket_bitis_tarihi'] ?? '')) ?: 0;
                $gun = $bitisTs > $now ? (int) ceil(($bitisTs - $now) / 86400) : 0;
                $wa = function_exists('gmBayiWhatsappLink')
                    ? gmBayiWhatsappLink(
                        (string) ($row['whatsapp'] ?? ''),
                        'Merhaba, GaziMenu üyeliğiniz yakında bitiyor. Yenileme için kısaca görüşelim.'
                    )
                    : '';
                $yakinda[] = [
                    'id' => (int) ($row['id'] ?? 0),
                    'isletme_adi' => (string) ($row['isletme_adi'] ?? ''),
                    'paket_bitis' => (string) ($row['paket_bitis_tarihi'] ?? ''),
                    'gun_kaldi' => $gun,
                    'whatsapp' => (string) ($row['whatsapp'] ?? ''),
                    'wa_url' => $wa,
                    'il' => (string) ($row['hub_sehir'] ?? ''),
                    'ilce' => (string) ($row['hub_ilce'] ?? ''),
                    'menu_url' => function_exists('gmBayiMenuUrl') ? gmBayiMenuUrl((string) ($row['subdomain_slug'] ?? '')) : '',
                ];
            }
        } catch (Throwable $e) {
            $yakinda = [];
        }

        return ['randevular' => $randevular, 'rota' => $rota, 'yakinda' => $yakinda];
    }
}

if (!function_exists('gmBayiSahaCronCalistir')) {
    /**
     * @return array{randevu:int,yenileme_sms:int,yenileme_push:int}
     */
    function gmBayiSahaCronCalistir(PDO $db, PDO $bayidb): array
    {
        gmBayiBildirimSchemaEnsure($bayidb);
        $out = ['randevu' => 0, 'yenileme_sms' => 0, 'yenileme_push' => 0];
        $now = time();
        $slots = [
            '24h' => [23 * 3600 + 50 * 60, 24 * 3600 + 10 * 60, 'Yarın randevu'],
            '2h' => [1 * 3600 + 50 * 60, 2 * 3600 + 10 * 60, '2 saat sonra randevu'],
            '30m' => [27 * 60, 33 * 60, 'Yarım saat sonra randevu'],
        ];
        try {
            $st = $bayidb->query(
                "SELECT id, bayi_id, isletme_adi, randevu_tarihi, adres, il, ilce
                 FROM bayi_adaylar
                 WHERE durum = 'randevu' AND randevu_tarihi IS NOT NULL
                   AND randevu_tarihi > NOW() AND randevu_tarihi < DATE_ADD(NOW(), INTERVAL 2 DAY)"
            );
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $ts = strtotime((string) ($row['randevu_tarihi'] ?? '')) ?: 0;
                if ($ts <= $now) {
                    continue;
                }
                $kalan = $ts - $now;
                $saat = date('H:i', $ts);
                $ad = (string) ($row['isletme_adi'] ?? 'Aday');
                $bayiId = (int) ($row['bayi_id'] ?? 0);
                $adayId = (int) ($row['id'] ?? 0);
                foreach ($slots as $kod => $meta) {
                    [$min, $max, $baslik] = $meta;
                    if ($kalan < $min || $kalan > $max) {
                        continue;
                    }
                    $key = 'rand-' . $adayId . '-' . $kod . '-' . date('YmdHi', $ts);
                    if (gmBayiHatirlatmaAlindiMi($bayidb, $key)) {
                        continue;
                    }
                    $yer = trim((string) ($row['ilce'] ?? '') . ' ' . (string) ($row['il'] ?? ''));
                    gmBayiBildirimEkle(
                        $bayidb,
                        $bayiId,
                        'randevu',
                        $baslik,
                        $ad . ' — ' . $saat . ($yer !== '' ? ' · ' . $yer : ''),
                        'aday',
                        $adayId
                    );
                    $out['randevu']++;
                }
            }
        } catch (Throwable $e) {
            error_log('bayi saha cron randevu: ' . $e->getMessage());
        }

        try {
            $q = $db->query(
                "SELECT id, isletme_adi, referans_bayi_id, whatsapp, paket_bitis_tarihi
                 FROM isletmeler
                 WHERE durum = 'aktif' AND referans_bayi_id > 0
                   AND paket_bitis_tarihi > NOW()
                   AND paket_bitis_tarihi <= DATE_ADD(NOW(), INTERVAL 3 DAY)"
            );
            $smsClient = null;
            if (class_exists('App\\Services\\PersonelGorev\\NetgsmSmsClient')) {
                $smsClient = new \App\Services\PersonelGorev\NetgsmSmsClient();
            }
            foreach ($q->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $iid = (int) ($row['id'] ?? 0);
                $bayiId = (int) ($row['referans_bayi_id'] ?? 0);
                $ad = (string) ($row['isletme_adi'] ?? 'İşletme');
                $bitis = date('d.m.Y', strtotime((string) $row['paket_bitis_tarihi']));
                $gunKey = date('Y-m-d');
                $smsKey = 'yenileme-sms-' . $iid . '-' . $gunKey;
                if ($smsClient && $smsClient->isConfigured() && !gmBayiHatirlatmaVarMi($bayidb, $smsKey)) {
                    $tel = trim((string) ($row['whatsapp'] ?? ''));
                    $msg = 'GaziMenu: ' . $ad . ' uyeliginiz ' . $bitis . ' tarihinde bitiyor. Kesinti olmamasi icin yenileyin. gazimenu.com.tr';
                    $gonder = $smsClient->send($tel, $msg);
                    if (!empty($gonder['ok'])) {
                        gmBayiHatirlatmaAlindiMi($bayidb, $smsKey);
                        $out['yenileme_sms']++;
                    }
                }
                $pushKey = 'yenileme-bayi-' . $iid . '-' . $gunKey;
                if ($bayiId > 0 && !gmBayiHatirlatmaAlindiMi($bayidb, $pushKey)) {
                    gmBayiBildirimEkle(
                        $bayidb,
                        $bayiId,
                        'yenileme',
                        $ad . ' süresi bitiyor',
                        'Üyelik ' . $bitis . ' tarihinde doluyor. Ziyaret edin veya WhatsApp ile hatırlatın.',
                        'isletme',
                        $iid
                    );
                    $out['yenileme_push']++;
                }
            }
        } catch (Throwable $e) {
            error_log('bayi saha cron yenileme: ' . $e->getMessage());
        }

        return $out;
    }
}

if (!function_exists('gmBayiHatirlatmaVarMi')) {
    function gmBayiHatirlatmaVarMi(PDO $bayidb, string $anahtar): bool
    {
        gmBayiBildirimSchemaEnsure($bayidb);
        $st = $bayidb->prepare('SELECT id FROM bayi_hatirlatma_log WHERE anahtar = ? LIMIT 1');
        $st->execute([mb_substr($anahtar, 0, 80)]);

        return (bool) $st->fetchColumn();
    }
}

if (!function_exists('gmBayiBildirimListe')) {
    /**
     * @return list<array<string,mixed>>
     */
    function gmBayiBildirimListe(PDO $bayidb, int $bayiId, int $limit = 80): array
    {
        gmBayiBildirimSchemaEnsure($bayidb);
        $lim = max(1, min(200, $limit));
        $st = $bayidb->prepare(
            "SELECT id, tip, baslik, icerik, hedef, hedef_id, okundu, created_at
             FROM bayi_bildirimler WHERE bayi_id = ? ORDER BY id DESC LIMIT $lim"
        );
        $st->execute([$bayiId]);
        $out = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $out[] = [
                'id' => (int) ($row['id'] ?? 0),
                'tip' => (string) ($row['tip'] ?? ''),
                'baslik' => (string) ($row['baslik'] ?? ''),
                'icerik' => (string) ($row['icerik'] ?? ''),
                'hedef' => (string) ($row['hedef'] ?? ''),
                'hedef_id' => (int) ($row['hedef_id'] ?? 0),
                'okundu' => (int) ($row['okundu'] ?? 0) === 1,
                'created_at' => (string) ($row['created_at'] ?? ''),
            ];
        }

        return $out;
    }
}

if (!function_exists('gmBayiBildirimOkunmamis')) {
    function gmBayiBildirimOkunmamis(PDO $bayidb, int $bayiId): int
    {
        gmBayiBildirimSchemaEnsure($bayidb);
        $st = $bayidb->prepare('SELECT COUNT(*) FROM bayi_bildirimler WHERE bayi_id = ? AND okundu = 0');
        $st->execute([$bayiId]);

        return (int) $st->fetchColumn();
    }
}

if (!function_exists('gmBayiBildirimOkundu')) {
    function gmBayiBildirimOkundu(PDO $bayidb, int $bayiId, int $id = 0): void
    {
        gmBayiBildirimSchemaEnsure($bayidb);
        if ($id > 0) {
            $st = $bayidb->prepare('UPDATE bayi_bildirimler SET okundu = 1 WHERE bayi_id = ? AND id = ?');
            $st->execute([$bayiId, $id]);

            return;
        }
        $st = $bayidb->prepare('UPDATE bayi_bildirimler SET okundu = 1 WHERE bayi_id = ? AND okundu = 0');
        $st->execute([$bayiId]);
    }
}

if (!function_exists('gmBayiCihazTokenKaydet')) {
    function gmBayiCihazTokenKaydet(PDO $bayidb, int $bayiId, string $token, string $platform = 'android'): void
    {
        $token = trim($token);
        if ($bayiId <= 0 || $token === '') {
            return;
        }
        gmBayiBildirimSchemaEnsure($bayidb);
        $st = $bayidb->prepare(
            'INSERT INTO bayi_cihaz_token (bayi_id, token, platform, updated_at)
             VALUES (?,?,?,NOW())
             ON DUPLICATE KEY UPDATE bayi_id = VALUES(bayi_id), platform = VALUES(platform), updated_at = NOW()'
        );
        $st->execute([$bayiId, mb_substr($token, 0, 255), mb_substr($platform, 0, 16)]);
    }
}

if (!function_exists('gmBayiKurulumPosIsaret')) {
    function gmBayiKurulumPosIsaret(PDO $bayidb, int $bayiId, int $isletmeId, bool $teslim): void
    {
        if ($bayiId <= 0 || $isletmeId <= 0) {
            return;
        }
        gmBayiBildirimSchemaEnsure($bayidb);
        $st = $bayidb->prepare(
            'INSERT INTO bayi_kurulum_isaret (bayi_id, isletme_id, pos_teslim, updated_at)
             VALUES (?,?,?,NOW())
             ON DUPLICATE KEY UPDATE pos_teslim = VALUES(pos_teslim), updated_at = NOW()'
        );
        $st->execute([$bayiId, $isletmeId, $teslim ? 1 : 0]);
    }
}
