<?php
declare(strict_types=1);

if (!function_exists('gmKonumDogrulamaEnsureColumn')) {
    function gmKonumDogrulamaEnsureColumn(PDO $db): void
    {
        static $ready = false;
        if ($ready) {
            return;
        }
        $ready = true;
        if ($db->query("SHOW COLUMNS FROM isletmeler LIKE 'konum_dogrulama_aktif'")->fetch(PDO::FETCH_ASSOC)) {
            return;
        }
        try {
            $db->exec(
                "ALTER TABLE isletmeler ADD COLUMN konum_dogrulama_aktif TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1=QR menüde GPS ile alan doğrulama, 0=kapalı'"
            );
        } catch (Throwable $e) {
            // Kolon başka istekte eklenmiş olabilir
        }
    }
}

if (!function_exists('gmKonumDogrulamaAktifMi')) {
    /** Haritada koordinat tanımlı olsa bile işletme GPS zorunluluğunu kapatabilir. */
    function gmKonumDogrulamaAktifMi(?array $isletme): bool
    {
        if (!$isletme) {
            return false;
        }
        if ((float) ($isletme['enlem'] ?? 0) === 0.0) {
            return false;
        }
        if (!array_key_exists('konum_dogrulama_aktif', $isletme)) {
            return true;
        }

        return (int) ($isletme['konum_dogrulama_aktif'] ?? 1) === 1;
    }
}

if (!function_exists('gmKonumDogrulamaAktifMiById')) {
    function gmKonumDogrulamaAktifMiById(PDO $db, int $isletmeId): bool
    {
        if ($isletmeId <= 0) {
            return false;
        }
        gmKonumDogrulamaEnsureColumn($db);
        $st = $db->prepare('SELECT enlem, konum_dogrulama_aktif FROM isletmeler WHERE id = ? LIMIT 1');
        $st->execute([$isletmeId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);

        return gmKonumDogrulamaAktifMi($row ?: null);
    }
}
