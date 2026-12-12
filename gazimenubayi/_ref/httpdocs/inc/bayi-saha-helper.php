<?php
declare(strict_types=1);

require_once __DIR__ . '/gm-dotenv.php';
require_once __DIR__ . '/bayi-komisyon-helper.php';

const GM_BAYI_SAHA_MIN_FOTO = 3;
const GM_BAYI_SAHA_MAX_DOSYA_BYTE = 8388608;
/** Kapıdayım GPS ile kayıtlı pin arasındaki kabul mesafesi (metre). */
const GM_BAYI_SAHA_KONUM_TOLERANS_M = 200;
/** Bundan kaba doğruluk IP / ağ konumu sayılır, kabul edilmez. */
const GM_BAYI_SAHA_GPS_MAX_DOGRULUK_M = 80;

if (!function_exists('gmBayiSahaSchemaEnsure')) {
    function gmBayiSahaSchemaEnsure(PDO $bayidb): void
    {
        static $done = false;
        if ($done) {
            return;
        }
        $done = true;

        $bayidb->exec(
            "CREATE TABLE IF NOT EXISTS bayi_adaylar (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                bayi_id INT UNSIGNED NOT NULL,
                isletme_id INT UNSIGNED DEFAULT NULL,
                durum VARCHAR(24) NOT NULL DEFAULT 'yeni',
                isletme_adi VARCHAR(190) NOT NULL,
                yetkili VARCHAR(190) DEFAULT NULL,
                telefon VARCHAR(32) DEFAULT NULL,
                email VARCHAR(190) DEFAULT NULL,
                notlar TEXT,
                adres TEXT,
                il VARCHAR(80) DEFAULT NULL,
                ilce VARCHAR(80) DEFAULT NULL,
                enlem DECIMAL(10,7) DEFAULT NULL,
                boylam DECIMAL(10,7) DEFAULT NULL,
                konum_dogrulandi TINYINT(1) NOT NULL DEFAULT 0,
                konum_dogrulama_tarihi DATETIME DEFAULT NULL,
                ziyaret_tamam TINYINT(1) NOT NULL DEFAULT 0,
                ziyaret_tamam_tarihi DATETIME DEFAULT NULL,
                kayip_nedeni VARCHAR(255) DEFAULT NULL,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL,
                PRIMARY KEY (id),
                KEY idx_bayi_durum (bayi_id, durum),
                KEY idx_isletme (isletme_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );

        $bayidb->exec(
            "CREATE TABLE IF NOT EXISTS bayi_aday_dosyalar (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                aday_id INT UNSIGNED NOT NULL,
                bayi_id INT UNSIGNED NOT NULL,
                tur VARCHAR(16) NOT NULL,
                belge_tipi VARCHAR(40) DEFAULT NULL,
                dosya_adi VARCHAR(255) NOT NULL,
                mime VARCHAR(80) NOT NULL,
                rel_path VARCHAR(512) NOT NULL,
                boyut INT UNSIGNED NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL,
                PRIMARY KEY (id),
                KEY idx_aday (aday_id),
                KEY idx_bayi (bayi_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );

        $bayidb->exec(
            "CREATE TABLE IF NOT EXISTS bayi_isletme_dosyalar (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                isletme_id INT UNSIGNED NOT NULL,
                bayi_id INT UNSIGNED NOT NULL,
                tur VARCHAR(16) NOT NULL,
                belge_tipi VARCHAR(40) DEFAULT NULL,
                dosya_adi VARCHAR(255) NOT NULL,
                mime VARCHAR(80) NOT NULL,
                rel_path VARCHAR(512) NOT NULL,
                boyut INT UNSIGNED NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL,
                PRIMARY KEY (id),
                KEY idx_isletme (isletme_id),
                KEY idx_bayi (bayi_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );

        $bayidb->exec(
            "CREATE TABLE IF NOT EXISTS saha_harita_noktalar (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                place_id VARCHAR(191) DEFAULT NULL,
                isletme_adi VARCHAR(190) NOT NULL,
                telefon VARCHAR(32) DEFAULT NULL,
                adres TEXT,
                il VARCHAR(80) DEFAULT NULL,
                ilce VARCHAR(80) DEFAULT NULL,
                enlem DECIMAL(10,7) DEFAULT NULL,
                boylam DECIMAL(10,7) DEFAULT NULL,
                maps_url VARCHAR(512) DEFAULT NULL,
                kategori VARCHAR(120) DEFAULT NULL,
                kaynak VARCHAR(64) DEFAULT NULL,
                created_at DATETIME NOT NULL,
                PRIMARY KEY (id),
                UNIQUE KEY uq_place (place_id),
                KEY idx_il_ilce (il, ilce)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );

        gmBayiSahaEnsureColumn($bayidb, 'bayi_adaylar', 'harita_id', 'harita_id INT UNSIGNED DEFAULT NULL');
        gmBayiSahaEnsureColumn($bayidb, 'bayi_adaylar', 'place_id', 'place_id VARCHAR(191) DEFAULT NULL');
        gmBayiSahaEnsureColumn($bayidb, 'bayi_adaylar', 'maps_url', 'maps_url VARCHAR(512) DEFAULT NULL');
        gmBayiSahaEnsureColumn($bayidb, 'bayi_adaylar', 'randevu_tarihi', 'randevu_tarihi DATETIME DEFAULT NULL');
    }
}

if (!function_exists('gmBayiSahaEnsureColumn')) {
    function gmBayiSahaEnsureColumn(PDO $db, string $table, string $column, string $addSql): void
    {
        if (!preg_match('/^[a-z0-9_]+$/i', $table) || !preg_match('/^[a-z0-9_]+$/i', $column)) {
            return;
        }
        if (gmBayiKomisyonTabloKolonVarMi($db, $table, $column)) {
            return;
        }
        $db->exec('ALTER TABLE `' . $table . '` ADD COLUMN ' . $addSql);
    }
}

if (!function_exists('gmBayiAdayDurumlari')) {
    /** @return list<string> */
    function gmBayiAdayDurumlari(): array
    {
        return ['yeni', 'randevu', 'ziyaret_edildi', 'ilgilendi', 'ilgilenmedi', 'teklif', 'kayit', 'ziyaret', 'ziyaret_tamam', 'kayip'];
    }
}

if (!function_exists('gmBayiAdayDurumEtiket')) {
    function gmBayiAdayDurumEtiket(string $durum): string
    {
        return match ($durum) {
            'yeni' => 'Yeni',
            'randevu' => 'Randevu',
            'ziyaret' => 'Ziyaret planı',
            'ziyaret_edildi', 'ziyaret_tamam' => 'Ziyaret edildi',
            'ilgilendi' => 'İlgilendi',
            'ilgilenmedi' => 'İlgilenmedi',
            'teklif' => 'Teklif',
            'kayit' => 'Kayıt oldu',
            'kayip' => 'Kayıp',
            default => $durum,
        };
    }
}

if (!function_exists('gmBayiAdayDurumBadgeClass')) {
    function gmBayiAdayDurumBadgeClass(string $durum): string
    {
        return match ($durum) {
            'yeni' => 'bg-slate-100 text-slate-700 border-slate-200',
            'randevu' => 'bg-cyan-50 text-cyan-700 border-cyan-100',
            'ziyaret' => 'bg-sky-50 text-sky-700 border-sky-100',
            'ziyaret_edildi', 'ziyaret_tamam' => 'bg-indigo-50 text-indigo-700 border-indigo-100',
            'ilgilendi' => 'bg-amber-50 text-amber-700 border-amber-100',
            'ilgilenmedi', 'kayip' => 'bg-rose-50 text-rose-700 border-rose-100',
            'teklif' => 'bg-violet-50 text-violet-700 border-violet-100',
            'kayit' => 'bg-emerald-50 text-emerald-700 border-emerald-100',
            default => 'bg-slate-100 text-slate-600 border-slate-200',
        };
    }
}

if (!function_exists('gmBayiAdayDurumNorm')) {
    function gmBayiAdayDurumNorm(string $durum): string
    {
        return match ($durum) {
            'ziyaret_tamam', 'ziyaret' => 'ziyaret_edildi',
            'kayip' => 'ilgilenmedi',
            default => $durum !== '' ? $durum : 'yeni',
        };
    }
}

if (!function_exists('gmBayiAdayDurumHizli')) {
    /** Saha listesinde gösterilen satış durumları */
    /** @return list<string> */
    function gmBayiAdayDurumHizli(): array
    {
        return ['yeni', 'randevu', 'ziyaret_edildi', 'ilgilendi', 'ilgilenmedi', 'teklif', 'kayit'];
    }
}

if (!function_exists('gmBayiAdayKaydaUygunDurumlar')) {
    /** Kayıt formunda listelenen durumlar (yeni / ilgilenmedi / kayıt oldu hariç) */
    /** @return list<string> */
    function gmBayiAdayKaydaUygunDurumlar(): array
    {
        return ['randevu', 'ziyaret_edildi', 'ilgilendi', 'teklif'];
    }
}

if (!function_exists('gmBayiAdayKaydaUygunMu')) {
    function gmBayiAdayKaydaUygunMu(string $durum): bool
    {
        $n = function_exists('gmBayiAdayDurumNorm') ? gmBayiAdayDurumNorm($durum) : $durum;

        return in_array($n, gmBayiAdayKaydaUygunDurumlar(), true);
    }
}

if (!function_exists('gmBayiAdayRandevuInputValue')) {
    function gmBayiAdayRandevuInputValue(mixed $dt): string
    {
        $v = trim((string) $dt);
        if ($v === '' || str_starts_with($v, '0000-00-00')) {
            return '';
        }
        $ts = strtotime($v);

        return $ts ? date('Y-m-d\TH:i', $ts) : '';
    }
}

if (!function_exists('gmBayiAdayRandevuPostAl')) {
    /** datetime-local veya Y-m-d H:i → 'Y-m-d H:i:s' veya null */
    function gmBayiAdayRandevuPostAl(mixed $raw): ?string
    {
        $v = trim(str_replace('T', ' ', (string) $raw));
        if ($v === '') {
            return null;
        }
        $ts = strtotime($v);
        if ($ts === false) {
            return null;
        }

        return date('Y-m-d H:i:s', $ts);
    }
}

if (!function_exists('gmBayiSahaBelgeTipleri')) {
    /** @return array<string,string> */
    function gmBayiSahaBelgeTipleri(): array
    {
        return [
            'vergi_levhasi' => 'Vergi levhası',
            'isyeri_ruhsati' => 'İşyeri açma / ruhsat',
            'imza_sirkuleri' => 'İmza sirküleri',
            'kimlik' => 'Yetkili kimliği',
            'diger' => 'Diğer belge',
        ];
    }
}

if (!function_exists('gmBayiSahaDepoKok')) {
    function gmBayiSahaDepoKok(): string
    {
        return dirname(__DIR__, 2) . '/private/bayi-saha';
    }
}

if (!function_exists('gmBayiAdayGetir')) {
    /** @return array<string,mixed>|null */
    function gmBayiAdayGetir(PDO $bayidb, int $bayiId, int $adayId): ?array
    {
        if ($bayiId <= 0 || $adayId <= 0) {
            return null;
        }
        $st = $bayidb->prepare('SELECT * FROM bayi_adaylar WHERE id = ? AND bayi_id = ? LIMIT 1');
        $st->execute([$adayId, $bayiId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);

        return $row ?: null;
    }
}

if (!function_exists('gmBayiAdayDosyalar')) {
    /**
     * @return list<array<string,mixed>>
     */
    function gmBayiAdayDosyalar(PDO $bayidb, int $bayiId, int $adayId, ?string $tur = null): array
    {
        if ($tur === null || $tur === '') {
            $st = $bayidb->prepare(
                'SELECT * FROM bayi_aday_dosyalar WHERE aday_id = ? AND bayi_id = ? ORDER BY id ASC'
            );
            $st->execute([$adayId, $bayiId]);
        } else {
            $st = $bayidb->prepare(
                'SELECT * FROM bayi_aday_dosyalar WHERE aday_id = ? AND bayi_id = ? AND tur = ? ORDER BY id ASC'
            );
            $st->execute([$adayId, $bayiId, $tur]);
        }

        return $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
    }
}

if (!function_exists('gmBayiAdayZiyaretOzet')) {
    /**
     * @return array{
     *   foto:int,belge:int,konum:bool,tamam:bool,
     *   eksik:list<string>
     * }
     */
    function gmBayiAdayZiyaretOzet(PDO $bayidb, array $aday): array
    {
        $bayiId = (int) ($aday['bayi_id'] ?? 0);
        $adayId = (int) ($aday['id'] ?? 0);
        $foto = 0;
        $belge = 0;
        if ($adayId > 0 && $bayiId > 0) {
            $st = $bayidb->prepare(
                'SELECT tur, COUNT(*) AS adet FROM bayi_aday_dosyalar
                 WHERE aday_id = ? AND bayi_id = ? GROUP BY tur'
            );
            $st->execute([$adayId, $bayiId]);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
                if (($row['tur'] ?? '') === 'foto') {
                    $foto = (int) $row['adet'];
                } elseif (($row['tur'] ?? '') === 'belge') {
                    $belge = (int) $row['adet'];
                }
            }
        }
        $konum = (int) ($aday['konum_dogrulandi'] ?? 0) === 1
            && trim((string) ($aday['adres'] ?? '')) !== '';
        $eksik = [];
        if ($foto < GM_BAYI_SAHA_MIN_FOTO) {
            $eksik[] = 'En az ' . GM_BAYI_SAHA_MIN_FOTO . ' fotoğraf';
        }
        if (!$konum) {
            $eksik[] = 'Tam adres ve sahada konum doğrulama (Saha uygulaması)';
        }

        return [
            'foto' => $foto,
            'belge' => $belge,
            'konum' => $konum,
            'tamam' => $eksik === [],
            'eksik' => $eksik,
        ];
    }
}

if (!function_exists('gmBayiSahaHaversineMetre')) {
    function gmBayiSahaHaversineMetre(float $lat1, float $lng1, float $lat2, float $lng2): float
    {
        $r = 6371000.0;
        $p1 = deg2rad($lat1);
        $p2 = deg2rad($lat2);
        $dp = deg2rad($lat2 - $lat1);
        $dl = deg2rad($lng2 - $lng1);
        $a = sin($dp / 2) ** 2 + cos($p1) * cos($p2) * sin($dl / 2) ** 2;

        return $r * 2 * atan2(sqrt($a), sqrt(max(0.0, 1 - $a)));
    }
}

if (!function_exists('gmBayiSahaKonumTurkiyeMi')) {
    function gmBayiSahaKonumTurkiyeMi(float $lat, float $lng): bool
    {
        return $lat >= 35.5 && $lat <= 42.4 && $lng >= 25.5 && $lng <= 45.2;
    }
}

if (!function_exists('gmBayiSahaKonumDogrulaIstek')) {
    /**
     * GPS (mobil) veya harita pini için kabul / red.
     *
     * @return array{ok:bool, mesaj:string, dogrulandi:bool}
     */
    function gmBayiSahaKonumDogrulaIstek(
        array $aday,
        float $lat,
        float $lng,
        ?float $dogrulukM,
        string $kaynak
    ): array {
        $kaynak = $kaynak === 'harita' ? 'harita' : 'gps';
        if (!gmBayiSahaKonumTurkiyeMi($lat, $lng)) {
            return ['ok' => false, 'mesaj' => 'Konum Türkiye sınırları dışında görünüyor.', 'dogrulandi' => false];
        }

        if ($kaynak === 'gps') {
            if ($dogrulukM !== null && $dogrulukM > GM_BAYI_SAHA_GPS_MAX_DOGRULUK_M) {
                return [
                    'ok' => false,
                    'mesaj' => 'Konum çok kaba (' . (int) round($dogrulukM) . ' m). IP / ağ konumu kabul edilmez. Saha uygulamasında GPS açıkken dışarıda tekrar deneyin.',
                    'dogrulandi' => false,
                ];
            }
            $eskiLat = isset($aday['enlem']) && is_numeric($aday['enlem']) ? (float) $aday['enlem'] : null;
            $eskiLng = isset($aday['boylam']) && is_numeric($aday['boylam']) ? (float) $aday['boylam'] : null;
            if ($eskiLat !== null && $eskiLng !== null && ($eskiLat != 0.0 || $eskiLng != 0.0)) {
                $mesafe = gmBayiSahaHaversineMetre($eskiLat, $eskiLng, $lat, $lng);
                $pay = GM_BAYI_SAHA_KONUM_TOLERANS_M + ($dogrulukM !== null ? (int) ceil($dogrulukM) : 0);
                if ($mesafe > $pay) {
                    return [
                        'ok' => false,
                        'mesaj' => 'GPS, kayıtlı adresten ' . (int) round($mesafe) . ' m uzakta. Tolerans ' . $pay . ' m. İşletmenin önünde Kapıdayım deyin veya harita pinini düzeltin.',
                        'dogrulandi' => false,
                    ];
                }
            }

            return ['ok' => true, 'mesaj' => 'Konum GPS ile doğrulandı.', 'dogrulandi' => true];
        }

        return [
            'ok' => true,
            'mesaj' => 'Harita pini kaydedildi. Sahada doğrulamak için Saha uygulamasında Kapıdayım (GPS) kullanın; tarayıcı IP konumu kabul edilmez.',
            'dogrulandi' => true,
        ];
    }
}

if (!function_exists('gmBayiAdayZiyaretSenkron')) {
    /** @return array<string,mixed> güncel aday */
    function gmBayiAdayZiyaretSenkron(PDO $bayidb, array $aday): array
    {
        $ozet = gmBayiAdayZiyaretOzet($bayidb, $aday);
        $id = (int) ($aday['id'] ?? 0);
        $bayiId = (int) ($aday['bayi_id'] ?? 0);
        $durum = (string) ($aday['durum'] ?? 'yeni');
        $ziyaretTamam = $ozet['tamam'] ? 1 : 0;
        $yeniDurum = $durum;
        if ($ziyaretTamam === 1 && in_array($durum, ['yeni', 'ziyaret'], true)) {
            $yeniDurum = 'ziyaret_edildi';
        }

        $st = $bayidb->prepare(
            'UPDATE bayi_adaylar
             SET ziyaret_tamam = ?,
                 ziyaret_tamam_tarihi = CASE WHEN ? = 1 THEN COALESCE(ziyaret_tamam_tarihi, NOW()) ELSE ziyaret_tamam_tarihi END,
                 durum = ?,
                 updated_at = NOW()
             WHERE id = ? AND bayi_id = ?'
        );
        $st->execute([$ziyaretTamam, $ziyaretTamam, $yeniDurum, $id, $bayiId]);

        $aday['ziyaret_tamam'] = $ziyaretTamam;
        $aday['durum'] = $yeniDurum;

        return $aday;
    }
}

if (!function_exists('gmBayiAdayKayitIzinliMi')) {
    function gmBayiAdayKayitIzinliMi(PDO $bayidb, array $aday): bool
    {
        if ((string) ($aday['durum'] ?? '') === 'kayip') {
            return false;
        }
        $ozet = gmBayiAdayZiyaretOzet($bayidb, $aday);

        return $ozet['tamam'];
    }
}

if (!function_exists('gmBayiAdayIsletmeyeBagla')) {
    function gmBayiAdayIsletmeyeBagla(PDO $bayidb, int $bayiId, int $adayId, int $isletmeId): void
    {
        if ($bayiId <= 0 || $adayId <= 0 || $isletmeId <= 0) {
            return;
        }
        $st = $bayidb->prepare(
            "UPDATE bayi_adaylar
             SET isletme_id = ?, durum = 'kayit', updated_at = NOW()
             WHERE id = ? AND bayi_id = ?"
        );
        $st->execute([$isletmeId, $adayId, $bayiId]);
    }
}

if (!function_exists('gmBayiSahaDosyaKaydet')) {
    /**
     * @param array<string,mixed> $file tek $_FILES öğesi
     * @return array{ok:bool, mesaj:string, id?:int}
     */
    function gmBayiSahaDosyaKaydet(
        PDO $bayidb,
        int $bayiId,
        int $adayId,
        array $file,
        string $tur,
        ?string $belgeTipi = null
    ): array {
        $tur = $tur === 'belge' ? 'belge' : 'foto';
        $err = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($err !== UPLOAD_ERR_OK) {
            return ['ok' => false, 'mesaj' => 'Dosya yüklenemedi.'];
        }
        $tmp = (string) ($file['tmp_name'] ?? '');
        $name = (string) ($file['name'] ?? 'dosya');
        $size = (int) ($file['size'] ?? 0);
        if ($tmp === '' || !is_uploaded_file($tmp) || $size <= 0) {
            return ['ok' => false, 'mesaj' => 'Geçersiz yükleme.'];
        }
        if ($size > GM_BAYI_SAHA_MAX_DOSYA_BYTE) {
            return ['ok' => false, 'mesaj' => 'Dosya 8 MB sınırını aşıyor.'];
        }

        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = (string) $finfo->file($tmp);
        $fotoMime = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
        $belgeMime = array_merge($fotoMime, [
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ]);
        $allowed = $tur === 'foto' ? $fotoMime : $belgeMime;
        if (!in_array($mime, $allowed, true)) {
            return ['ok' => false, 'mesaj' => 'Bu dosya türüne izin yok.'];
        }

        $extMap = [
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            'image/gif' => 'gif',
            'image/heic' => 'heic',
            'image/heif' => 'heif',
            'application/pdf' => 'pdf',
            'application/msword' => 'doc',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
        ];
        $ext = $extMap[$mime] ?? 'bin';
        $rel = $bayiId . '/' . $adayId . '/' . $tur . '-' . bin2hex(random_bytes(8)) . '.' . $ext;
        $kok = gmBayiSahaDepoKok();
        $abs = $kok . '/' . $rel;
        $dir = dirname($abs);
        if (!is_dir($dir) && !mkdir($dir, 0750, true) && !is_dir($dir)) {
            return ['ok' => false, 'mesaj' => 'Depolama klasörü oluşturulamadı.'];
        }
        if (!move_uploaded_file($tmp, $abs)) {
            return ['ok' => false, 'mesaj' => 'Dosya kaydedilemedi.'];
        }

        $st = $bayidb->prepare(
            'INSERT INTO bayi_aday_dosyalar
             (aday_id, bayi_id, tur, belge_tipi, dosya_adi, mime, rel_path, boyut, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())'
        );
        $st->execute([
            $adayId,
            $bayiId,
            $tur,
            $belgeTipi,
            mb_substr($name, 0, 240),
            $mime,
            $rel,
            $size,
        ]);

        return ['ok' => true, 'mesaj' => 'Yüklendi.', 'id' => (int) $bayidb->lastInsertId()];
    }
}

if (!function_exists('gmBayiSahaDosyaSil')) {
    function gmBayiSahaDosyaSil(PDO $bayidb, int $bayiId, int $dosyaId): bool
    {
        $st = $bayidb->prepare('SELECT * FROM bayi_aday_dosyalar WHERE id = ? AND bayi_id = ? LIMIT 1');
        $st->execute([$dosyaId, $bayiId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return false;
        }
        $abs = gmBayiSahaDepoKok() . '/' . ltrim((string) $row['rel_path'], '/');
        if (is_file($abs)) {
            @unlink($abs);
        }
        $del = $bayidb->prepare('DELETE FROM bayi_aday_dosyalar WHERE id = ? AND bayi_id = ?');
        $del->execute([$dosyaId, $bayiId]);

        return true;
    }
}

if (!function_exists('gmBayiIsletmeDosyalar')) {
    /**
     * @return list<array<string,mixed>>
     */
    function gmBayiIsletmeDosyalar(PDO $bayidb, int $bayiId, int $isletmeId, ?string $tur = null): array
    {
        if ($bayiId <= 0 || $isletmeId <= 0) {
            return [];
        }
        try {
            if ($tur === null || $tur === '') {
                $st = $bayidb->prepare(
                    'SELECT * FROM bayi_isletme_dosyalar WHERE isletme_id = ? AND bayi_id = ? ORDER BY id ASC'
                );
                $st->execute([$isletmeId, $bayiId]);
            } else {
                $st = $bayidb->prepare(
                    'SELECT * FROM bayi_isletme_dosyalar WHERE isletme_id = ? AND bayi_id = ? AND tur = ? ORDER BY id ASC'
                );
                $st->execute([$isletmeId, $bayiId, $tur]);
            }

            return $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        } catch (Throwable $e) {
            return [];
        }
    }
}

if (!function_exists('gmBayiIsletmeDosyalarHepsi')) {
    /**
     * Admin: işletmeye bağlı tüm bayi yüklemeleri (bayi filtresi yok).
     *
     * @return list<array<string,mixed>>
     */
    function gmBayiIsletmeDosyalarHepsi(PDO $bayidb, int $isletmeId, ?string $tur = null): array
    {
        if ($isletmeId <= 0) {
            return [];
        }
        try {
            if ($tur === null || $tur === '') {
                $st = $bayidb->prepare(
                    'SELECT * FROM bayi_isletme_dosyalar WHERE isletme_id = ? ORDER BY tur ASC, id DESC'
                );
                $st->execute([$isletmeId]);
            } else {
                $st = $bayidb->prepare(
                    'SELECT * FROM bayi_isletme_dosyalar WHERE isletme_id = ? AND tur = ? ORDER BY id DESC'
                );
                $st->execute([$isletmeId, $tur]);
            }

            return $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        } catch (Throwable $e) {
            return [];
        }
    }
}

if (!function_exists('gmBayiIsletmeDosyaKaydet')) {
    /**
     * @param array<string,mixed> $file
     * @return array{ok:bool, mesaj:string, id?:int}
     */
    function gmBayiIsletmeDosyaKaydet(
        PDO $bayidb,
        int $bayiId,
        int $isletmeId,
        array $file,
        string $tur,
        ?string $belgeTipi = null
    ): array {
        $tur = $tur === 'belge' ? 'belge' : 'foto';
        $err = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($err !== UPLOAD_ERR_OK) {
            return ['ok' => false, 'mesaj' => 'Dosya yüklenemedi.'];
        }
        $tmp = (string) ($file['tmp_name'] ?? '');
        $name = (string) ($file['name'] ?? 'dosya');
        $size = (int) ($file['size'] ?? 0);
        if ($tmp === '' || !is_uploaded_file($tmp) || $size <= 0) {
            return ['ok' => false, 'mesaj' => 'Geçersiz yükleme.'];
        }
        if ($size > GM_BAYI_SAHA_MAX_DOSYA_BYTE) {
            return ['ok' => false, 'mesaj' => 'Dosya 8 MB sınırını aşıyor.'];
        }

        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = (string) $finfo->file($tmp);
        $fotoMime = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
        $belgeMime = array_merge($fotoMime, [
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ]);
        $allowed = $tur === 'foto' ? $fotoMime : $belgeMime;
        if (!in_array($mime, $allowed, true)) {
            return ['ok' => false, 'mesaj' => 'Bu dosya türüne izin yok.'];
        }

        $extMap = [
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            'image/gif' => 'gif',
            'image/heic' => 'heic',
            'image/heif' => 'heif',
            'application/pdf' => 'pdf',
            'application/msword' => 'doc',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
        ];
        $ext = $extMap[$mime] ?? 'bin';
        $rel = $bayiId . '/isletme-' . $isletmeId . '/' . $tur . '-' . bin2hex(random_bytes(8)) . '.' . $ext;
        $kok = gmBayiSahaDepoKok();
        $abs = $kok . '/' . $rel;
        $dir = dirname($abs);
        if (!is_dir($dir) && !mkdir($dir, 0750, true) && !is_dir($dir)) {
            return ['ok' => false, 'mesaj' => 'Depolama klasörü oluşturulamadı.'];
        }
        if (!move_uploaded_file($tmp, $abs)) {
            return ['ok' => false, 'mesaj' => 'Dosya kaydedilemedi.'];
        }

        $st = $bayidb->prepare(
            'INSERT INTO bayi_isletme_dosyalar
             (isletme_id, bayi_id, tur, belge_tipi, dosya_adi, mime, rel_path, boyut, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())'
        );
        $st->execute([
            $isletmeId,
            $bayiId,
            $tur,
            $belgeTipi,
            mb_substr($name, 0, 240),
            $mime,
            $rel,
            $size,
        ]);

        return ['ok' => true, 'mesaj' => 'Yüklendi.', 'id' => (int) $bayidb->lastInsertId()];
    }
}

if (!function_exists('gmBayiIsletmeDosyaSil')) {
    function gmBayiIsletmeDosyaSil(PDO $bayidb, int $bayiId, int $dosyaId): bool
    {
        $st = $bayidb->prepare('SELECT * FROM bayi_isletme_dosyalar WHERE id = ? AND bayi_id = ? LIMIT 1');
        $st->execute([$dosyaId, $bayiId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return false;
        }
        $abs = gmBayiSahaDepoKok() . '/' . ltrim((string) $row['rel_path'], '/');
        if (is_file($abs)) {
            @unlink($abs);
        }
        $del = $bayidb->prepare('DELETE FROM bayi_isletme_dosyalar WHERE id = ? AND bayi_id = ?');
        $del->execute([$dosyaId, $bayiId]);

        return true;
    }
}

if (!function_exists('gmBayiDemoMenuUrl')) {
    function gmBayiDemoMenuUrl(): string
    {
        $env = trim(gm_env_string('GM_BAYI_DEMO_MENU_URL', ''));
        if ($env !== '') {
            return $env;
        }

        return 'https://demo.gazimenu.com.tr';
    }
}

if (!function_exists('gmBayiDemoIsletmeId')) {
    function gmBayiDemoIsletmeId(): int
    {
        $id = (int) gm_env_string('GM_BAYI_DEMO_ISLETME_ID', '15');

        return $id > 0 ? $id : 15;
    }
}

if (!function_exists('gmBayiDemoUrl')) {
    function gmBayiDemoUrl(): string
    {
        return gmBayiDemoMenuUrl();
    }
}

if (!function_exists('gmBayiIsletmeAdminKullaniciAdi')) {
    function gmBayiIsletmeAdminKullaniciAdi(PDO $db, int $isletmeId): string
    {
        try {
            $st = $db->prepare(
                "SELECT kullanici_adi FROM kullanicilar
                 WHERE isletme_id = ? AND durum = 1 AND rol IN ('admin', 'sahip')
                 ORDER BY FIELD(rol, 'sahip', 'admin'), id ASC
                 LIMIT 1"
            );
            $st->execute([$isletmeId]);
            $ad = trim((string) $st->fetchColumn());
            if ($ad !== '') {
                return $ad;
            }
        } catch (Throwable $e) {
            // kolon yoksa isletmeler.kullanici_adi
        }
        $st2 = $db->prepare('SELECT kullanici_adi FROM isletmeler WHERE id = ? LIMIT 1');
        $st2->execute([$isletmeId]);

        return trim((string) $st2->fetchColumn());
    }
}

if (!function_exists('gmBayiMenuUrl')) {
    function gmBayiMenuUrl(string $slug): string
    {
        $slug = strtolower(trim($slug));
        $slug = preg_replace('#^https?://#i', '', $slug) ?? $slug;
        $slug = preg_replace('#/.*$#', '', $slug) ?? $slug;
        if (preg_match('/^([a-z0-9-]+)/', $slug, $m) === 1) {
            $slug = $m[1];
        } else {
            $slug = '';
        }
        if ($slug === '' || $slug === 'www') {
            return '';
        }

        return 'https://' . $slug . '.gazimenu.com.tr';
    }
}

if (!function_exists('gmBayiCopyButtonHtml')) {
    function gmBayiCopyButtonHtml(string $text, string $label, string $msg, string $class = '', string $icon = ''): string
    {
        $enc = rawurlencode($text);
        $iconHtml = $icon !== ''
            ? '<i data-lucide="' . htmlspecialchars($icon, ENT_QUOTES, 'UTF-8') . '" class="w-3.5 h-3.5"></i> '
            : '';

        return '<button type="button" class="' . htmlspecialchars($class, ENT_QUOTES, 'UTF-8')
            . '" data-bayi-copy-enc="' . htmlspecialchars($enc, ENT_QUOTES, 'UTF-8')
            . '" data-bayi-copy-msg="' . htmlspecialchars($msg, ENT_QUOTES, 'UTF-8') . '">'
            . $iconHtml
            . htmlspecialchars($label, ENT_QUOTES, 'UTF-8') . '</button>';
    }
}

if (!function_exists('gmBayiWhatsappLink')) {
    function gmBayiWhatsappLink(?string $phone, string $text = ''): string
    {
        $digits = preg_replace('/\D+/', '', (string) $phone) ?? '';
        if ($digits === '') {
            return '';
        }
        if (str_starts_with($digits, '0')) {
            $digits = '90' . substr($digits, 1);
        } elseif (strlen($digits) === 10) {
            $digits = '90' . $digits;
        }
        $url = 'https://wa.me/' . $digits;
        if ($text !== '') {
            $url .= '?text=' . rawurlencode($text);
        }

        return $url;
    }
}

if (!function_exists('gmBayiMapsUrl')) {
    function gmBayiMapsUrl(array $row): string
    {
        $lat = $row['enlem'] ?? null;
        $lng = $row['boylam'] ?? null;
        // Koordinat varsa her zaman Google Maps (OSM linki olsa bile)
        if ($lat !== null && $lng !== null && $lat !== '' && $lng !== '' && is_numeric($lat) && is_numeric($lng)) {
            return 'https://www.google.com/maps/search/?api=1&query=' . rawurlencode((string) $lat . ',' . (string) $lng);
        }
        $direct = trim((string) ($row['maps_url'] ?? ''));
        if ($direct !== '' && preg_match('#^https?://#i', $direct)) {
            // Eski OSM linklerinden koordinat çek
            if (stripos($direct, 'openstreetmap.org') !== false) {
                if (preg_match('/mlat=([-+0-9.]+).*mlon=([-+0-9.]+)/i', $direct, $m)
                    || preg_match('#map=\d+/([-+0-9.]+)/([-+0-9.]+)#', $direct, $m)) {
                    return 'https://www.google.com/maps/search/?api=1&query=' . rawurlencode($m[1] . ',' . $m[2]);
                }
            }
            if (stripos($direct, 'google.com/maps') !== false || stripos($direct, 'maps.google.') !== false) {
                return $direct;
            }
        }
        $q = trim((string) ($row['isletme_adi'] ?? '') . ' ' . (string) ($row['adres'] ?? '') . ' ' . (string) ($row['il'] ?? '') . ' ' . (string) ($row['ilce'] ?? ''));
        if ($q === '') {
            return $direct !== '' && preg_match('#^https?://#i', $direct) ? $direct : '';
        }

        return 'https://www.google.com/maps/search/?api=1&query=' . rawurlencode($q);
    }
}

if (!function_exists('gmBayiAdayApiSatir')) {
    /**
     * @param array<string,mixed> $row
     * @return array<string,mixed>
     */
    function gmBayiAdayApiSatir(array $row): array
    {
        $durum = gmBayiAdayDurumNorm((string) ($row['durum'] ?? 'yeni'));
        $tel = (string) ($row['telefon'] ?? '');
        $enlem = $row['enlem'] ?? null;
        $boylam = $row['boylam'] ?? null;
        $randevu = trim((string) ($row['randevu_tarihi'] ?? ''));
        if ($randevu === '' || str_starts_with($randevu, '0000-00-00')) {
            $randevu = '';
        }

        return [
            'id' => (int) ($row['id'] ?? 0),
            'isletme_adi' => (string) ($row['isletme_adi'] ?? ''),
            'yetkili' => (string) ($row['yetkili'] ?? ''),
            'telefon' => $tel,
            'email' => (string) ($row['email'] ?? ''),
            'notlar' => (string) ($row['notlar'] ?? ''),
            'adres' => (string) ($row['adres'] ?? ''),
            'il' => (string) ($row['il'] ?? ''),
            'ilce' => (string) ($row['ilce'] ?? ''),
            'enlem' => ($enlem !== null && $enlem !== '' && is_numeric($enlem)) ? (float) $enlem : null,
            'boylam' => ($boylam !== null && $boylam !== '' && is_numeric($boylam)) ? (float) $boylam : null,
            'durum' => $durum,
            'durum_etiket' => gmBayiAdayDurumEtiket($durum),
            'randevu_tarihi' => $randevu,
            'kayip_nedeni' => (string) ($row['kayip_nedeni'] ?? ''),
            'konum_dogrulandi' => (int) ($row['konum_dogrulandi'] ?? 0) === 1,
            'maps' => gmBayiMapsUrl($row),
            'whatsapp' => function_exists('gmBayiWhatsappLink') ? gmBayiWhatsappLink($tel) : '',
            'kayit_uygun' => function_exists('gmBayiAdayKaydaUygunMu') ? gmBayiAdayKaydaUygunMu($durum) : false,
            'updated_at' => (string) ($row['updated_at'] ?? ''),
        ];
    }
}

if (!function_exists('gmBayiSahaRotaSirala')) {
    /**
     * En yakın komşu ile saha sırası (şehir ucundan ucuna zikzakı azaltır).
     *
     * @param list<array<string,mixed>> $adaylar
     * @return list<array<string,mixed>>
     */
    function gmBayiSahaRotaSirala(array $adaylar, ?float $startLat, ?float $startLng): array
    {
        $with = [];
        $without = [];
        foreach ($adaylar as $a) {
            if (isset($a['enlem'], $a['boylam']) && $a['enlem'] !== null && $a['boylam'] !== null && $a['enlem'] !== '' && $a['boylam'] !== '') {
                $with[] = $a;
            } else {
                $without[] = $a;
            }
        }
        if ($with === []) {
            return $adaylar;
        }
        $lat = $startLat;
        $lng = $startLng;
        if ($lat === null || $lng === null) {
            $lat = (float) $with[0]['enlem'];
            $lng = (float) $with[0]['boylam'];
        }
        $ordered = [];
        $remain = $with;
        while ($remain !== []) {
            $bestI = 0;
            $bestD = PHP_FLOAT_MAX;
            foreach ($remain as $i => $row) {
                $dlat = (float) $row['enlem'] - $lat;
                $dlng = (float) $row['boylam'] - $lng;
                $d = $dlat * $dlat + $dlng * $dlng;
                if ($d < $bestD) {
                    $bestD = $d;
                    $bestI = $i;
                }
            }
            $pick = $remain[$bestI];
            $ordered[] = $pick;
            $lat = (float) $pick['enlem'];
            $lng = (float) $pick['boylam'];
            array_splice($remain, $bestI, 1);
        }

        return array_merge($ordered, $without);
    }
}

if (!function_exists('gmBayiSahaMetinNorm')) {
    function gmBayiSahaMetinNorm(string $s): string
    {
        $s = trim(mb_strtolower($s, 'UTF-8'));
        $s = strtr($s, ['ı' => 'i', 'İ' => 'i', 'ş' => 's', 'Ş' => 's', 'ğ' => 'g', 'Ğ' => 'g', 'ü' => 'u', 'Ü' => 'u', 'ö' => 'o', 'Ö' => 'o', 'ç' => 'c', 'Ç' => 'c']);

        return $s;
    }
}

if (!function_exists('gmBayiSahaHavuzSatirAl')) {
    /**
     * @param array<string,mixed> $row
     * @return array{isletme_adi:string,telefon:?string,adres:?string,il:?string,ilce:?string,enlem:?float,boylam:?float,maps_url:?string,place_id:?string,kategori:?string}|null
     */
    function gmBayiSahaHavuzSatirAl(array $row): ?array
    {
        $map = [];
        foreach ($row as $k => $v) {
            $map[gmBayiSahaMetinNorm((string) $k)] = $v;
        }
        $pick = static function (array $keys) use ($map) {
            foreach ($keys as $k) {
                if (isset($map[$k]) && trim((string) $map[$k]) !== '') {
                    return trim((string) $map[$k]);
                }
            }

            return null;
        };
        $ad = $pick(['isletme_adi', 'name', 'title', 'title_name', 'business_name', 'firma', 'unvan', 'display_name']);
        if ($ad === null) {
            return null;
        }
        $latRaw = $pick(['enlem', 'lat', 'latitude', 'geo_lat']);
        $lngRaw = $pick(['boylam', 'lng', 'lon', 'longitude', 'geo_lng', 'long']);
        $lat = $latRaw !== null && is_numeric($latRaw) ? (float) $latRaw : null;
        $lng = $lngRaw !== null && is_numeric($lngRaw) ? (float) $lngRaw : null;
        $place = $pick(['place_id', 'placeid', 'google_id', 'cid', 'data_id']);
        $url = $pick(['maps_url', 'url', 'link', 'google_maps_url', 'maps_link']);

        return [
            'isletme_adi' => mb_substr($ad, 0, 190),
            'telefon' => $pick(['telefon', 'phone', 'phone_number', 'formatted_phone', 'internationalphone']),
            'adres' => $pick(['adres', 'address', 'formatted_address', 'vicinity', 'full_address']),
            'il' => $pick(['il', 'city', 'sehir', 'town', 'admin_area']),
            'ilce' => $pick(['ilce', 'district', 'ilce_adi', 'area', 'sublocality']),
            'enlem' => $lat,
            'boylam' => $lng,
            'maps_url' => $url,
            'place_id' => $place,
            'kategori' => $pick(['kategori', 'category', 'type', 'types']),
        ];
    }
}

if (!function_exists('gmBayiSahaHavuzUpsert')) {
    /** @param array<string,mixed> $satir */
    function gmBayiSahaHavuzUpsert(PDO $bayidb, array $satir, string $kaynak = 'import'): bool
    {
        $parsed = isset($satir['isletme_adi']) ? $satir : gmBayiSahaHavuzSatirAl($satir);
        if ($parsed === null) {
            return false;
        }
        $place = $parsed['place_id'] !== null && $parsed['place_id'] !== '' ? $parsed['place_id'] : null;
        if ($place !== null) {
            $chk = $bayidb->prepare('SELECT id FROM saha_harita_noktalar WHERE place_id = ? LIMIT 1');
            $chk->execute([$place]);
            if ($chk->fetchColumn()) {
                $st = $bayidb->prepare(
                    'UPDATE saha_harita_noktalar SET isletme_adi=?, telefon=?, adres=?, il=?, ilce=?, enlem=?, boylam=?, maps_url=?, kategori=? WHERE place_id=?'
                );
                $st->execute([
                    $parsed['isletme_adi'], $parsed['telefon'], $parsed['adres'], $parsed['il'], $parsed['ilce'],
                    $parsed['enlem'], $parsed['boylam'], $parsed['maps_url'], $parsed['kategori'], $place,
                ]);

                return true;
            }
        }
        $st = $bayidb->prepare(
            'INSERT INTO saha_harita_noktalar
             (place_id, isletme_adi, telefon, adres, il, ilce, enlem, boylam, maps_url, kategori, kaynak, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())'
        );
        $st->execute([
            $place, $parsed['isletme_adi'], $parsed['telefon'], $parsed['adres'], $parsed['il'], $parsed['ilce'],
            $parsed['enlem'], $parsed['boylam'], $parsed['maps_url'], $parsed['kategori'], $kaynak,
        ]);

        return true;
    }
}

if (!function_exists('gmBayiSahaSqliteIceAktar')) {
    /** @return array{ok:bool,mesaj:string,adet:int} */
    function gmBayiSahaSqliteIceAktar(PDO $bayidb, string $dbPath): array
    {
        if (!is_file($dbPath)) {
            return ['ok' => false, 'mesaj' => 'SQLite dosyası bulunamadı.', 'adet' => 0];
        }
        try {
            $sqlite = new PDO('sqlite:' . $dbPath, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        } catch (Throwable $e) {
            return ['ok' => false, 'mesaj' => 'SQLite açılamadı.', 'adet' => 0];
        }
        $tables = $sqlite->query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")->fetchAll(PDO::FETCH_COLUMN) ?: [];
        if ($tables === []) {
            return ['ok' => false, 'mesaj' => 'Tablosuz veritabanı.', 'adet' => 0];
        }
        $prefer = ['businesses', 'places', 'leads', 'firms', 'companies', 'maps', 'isletmeler', 'records'];
        usort($tables, static function ($a, $b) use ($prefer) {
            $ia = array_search(strtolower((string) $a), $prefer, true);
            $ib = array_search(strtolower((string) $b), $prefer, true);
            $ia = $ia === false ? 99 : $ia;
            $ib = $ib === false ? 99 : $ib;

            return $ia <=> $ib;
        });
        $adet = 0;
        foreach ($tables as $table) {
            if (!preg_match('/^[a-zA-Z0-9_]+$/', (string) $table)) {
                continue;
            }
            $rows = $sqlite->query('SELECT * FROM `' . str_replace('`', '', (string) $table) . '`')->fetchAll(PDO::FETCH_ASSOC) ?: [];
            foreach ($rows as $row) {
                if (gmBayiSahaHavuzUpsert($bayidb, $row, 'sqlite:' . $table)) {
                    $adet++;
                }
            }
        }

        return ['ok' => $adet > 0, 'mesaj' => $adet > 0 ? ($adet . ' nokta içe aktarıldı.') : 'Eşleşen işletme satırı yok.', 'adet' => $adet];
    }
}

if (!function_exists('gmBayiSahaBolgesiniAdayaAl')) {
    function gmBayiSahaBolgesiniAdayaAl(PDO $bayidb, int $bayiId, string $il, string $ilce = ''): int
    {
        $il = trim($il);
        if ($bayiId <= 0 || $il === '') {
            return 0;
        }
        $sql = 'SELECT * FROM saha_harita_noktalar WHERE il = ?';
        $params = [$il];
        if ($ilce !== '') {
            $sql .= ' AND ilce = ?';
            $params[] = $ilce;
        }
        $st = $bayidb->prepare($sql);
        $st->execute($params);
        $rows = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        if ($rows === [] && $ilce !== '') {
            $st = $bayidb->query('SELECT * FROM saha_harita_noktalar');
            $all = $st ? ($st->fetchAll(PDO::FETCH_ASSOC) ?: []) : [];
            $nil = gmBayiSahaMetinNorm($il);
            $nilce = gmBayiSahaMetinNorm($ilce);
            foreach ($all as $row) {
                if (gmBayiSahaMetinNorm((string) ($row['il'] ?? '')) === $nil
                    && ($nilce === '' || gmBayiSahaMetinNorm((string) ($row['ilce'] ?? '')) === $nilce)) {
                    $rows[] = $row;
                }
            }
        }
        $eklenen = 0;
        $ins = $bayidb->prepare(
            'INSERT INTO bayi_adaylar
             (bayi_id, durum, isletme_adi, telefon, adres, il, ilce, enlem, boylam, harita_id, place_id, maps_url, created_at, updated_at)
             VALUES (?, \'yeni\', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())'
        );
        foreach ($rows as $row) {
            $hid = (int) ($row['id'] ?? 0);
            $place = (string) ($row['place_id'] ?? '');
            if ($place !== '') {
                $ex = $bayidb->prepare('SELECT id FROM bayi_adaylar WHERE bayi_id = ? AND place_id = ? LIMIT 1');
                $ex->execute([$bayiId, $place]);
                if ($ex->fetchColumn()) {
                    continue;
                }
            } elseif ($hid > 0) {
                $ex = $bayidb->prepare('SELECT id FROM bayi_adaylar WHERE bayi_id = ? AND harita_id = ? LIMIT 1');
                $ex->execute([$bayiId, $hid]);
                if ($ex->fetchColumn()) {
                    continue;
                }
            }
            $ins->execute([
                $bayiId,
                (string) ($row['isletme_adi'] ?? ''),
                $row['telefon'] ?? null,
                $row['adres'] ?? null,
                $row['il'] ?? null,
                $row['ilce'] ?? null,
                $row['enlem'] ?? null,
                $row['boylam'] ?? null,
                $hid > 0 ? $hid : null,
                $place !== '' ? $place : null,
                $row['maps_url'] ?? null,
            ]);
            $eklenen++;
        }

        return $eklenen;
    }
}

if (!function_exists('gmBayiKurulumChecklist')) {
    /**
     * Bayi saha kurulumu: foto, menü adresi, POS teslim. Logo/ürün/masa işletme paneli işidir.
     *
     * @return array{maddeler:list<array{key:string,label:string,ok:bool}>,tamam:int,toplam:int,oran:int}
     */
    function gmBayiKurulumChecklist(PDO $db, array $isletme, ?PDO $bayidb = null, int $bayiId = 0): array
    {
        $map = gmBayiKurulumToplu($db, [$isletme], $bayidb, $bayiId);
        $id = (int) ($isletme['id'] ?? 0);

        return $map[$id] ?? ['maddeler' => [], 'tamam' => 0, 'toplam' => 3, 'oran' => 0];
    }
}

if (!function_exists('gmBayiKurulumToplu')) {
    /**
     * @param list<array<string,mixed>> $isletmeler
     * @return array<int,array{maddeler:list<array{key:string,label:string,ok:bool}>,tamam:int,toplam:int,oran:int}>
     */
    function gmBayiKurulumToplu(PDO $db, array $isletmeler, ?PDO $bayidb = null, int $bayiId = 0): array
    {
        $ids = [];
        foreach ($isletmeler as $i) {
            $id = (int) ($i['id'] ?? 0);
            if ($id > 0) {
                $ids[] = $id;
            }
        }
        $fotoMap = [];
        $posMap = [];
        if ($bayidb instanceof PDO && $ids !== []) {
            if (function_exists('gmBayiBildirimSchemaEnsure')) {
                gmBayiBildirimSchemaEnsure($bayidb);
            }
            $ph = implode(',', array_fill(0, count($ids), '?'));
            try {
                if ($bayiId > 0) {
                    $st = $bayidb->prepare(
                        "SELECT isletme_id, COUNT(*) AS adet FROM bayi_isletme_dosyalar
                         WHERE bayi_id = ? AND tur = 'foto' AND isletme_id IN ($ph) GROUP BY isletme_id"
                    );
                    $st->execute(array_merge([$bayiId], $ids));
                } else {
                    $st = $bayidb->prepare(
                        "SELECT isletme_id, COUNT(*) AS adet FROM bayi_isletme_dosyalar
                         WHERE tur = 'foto' AND isletme_id IN ($ph) GROUP BY isletme_id"
                    );
                    $st->execute($ids);
                }
                foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
                    $fotoMap[(int) $row['isletme_id']] = (int) $row['adet'];
                }
            } catch (Throwable $e) {
                $fotoMap = [];
            }
            try {
                if ($bayiId > 0) {
                    $st = $bayidb->prepare(
                        "SELECT isletme_id, pos_teslim, updated_at FROM bayi_kurulum_isaret
                         WHERE bayi_id = ? AND isletme_id IN ($ph)"
                    );
                    $st->execute(array_merge([$bayiId], $ids));
                } else {
                    $st = $bayidb->prepare(
                        "SELECT isletme_id, MAX(pos_teslim) AS pos_teslim, MAX(updated_at) AS updated_at
                         FROM bayi_kurulum_isaret WHERE isletme_id IN ($ph) GROUP BY isletme_id"
                    );
                    $st->execute($ids);
                }
                foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
                    $posMap[(int) $row['isletme_id']] = [
                        'ok' => (int) ($row['pos_teslim'] ?? 0) === 1,
                        'at' => (string) ($row['updated_at'] ?? ''),
                    ];
                }
            } catch (Throwable $e) {
                $posMap = [];
            }
        }

        $out = [];
        foreach ($isletmeler as $i) {
            $id = (int) ($i['id'] ?? 0);
            $slug = trim((string) ($i['subdomain_slug'] ?? ''));
            $pos = $posMap[$id] ?? [];
            $maddeler = [
                ['key' => 'foto', 'label' => 'Foto çekildi', 'ok' => ($fotoMap[$id] ?? 0) > 0],
                ['key' => 'menu', 'label' => 'Menü açılıyor', 'ok' => $slug !== ''],
                [
                    'key' => 'pos',
                    'label' => 'POS kutusu teslim',
                    'ok' => !empty($pos['ok']),
                    'at' => (string) ($pos['at'] ?? ''),
                ],
            ];
            $tamam = 0;
            foreach ($maddeler as $m) {
                if ($m['ok']) {
                    $tamam++;
                }
            }
            $toplam = count($maddeler);
            $out[$id] = [
                'maddeler' => $maddeler,
                'tamam' => $tamam,
                'toplam' => $toplam,
                'oran' => $toplam > 0 ? (int) round($tamam / $toplam * 100) : 0,
            ];
        }

        return $out;
    }
}
