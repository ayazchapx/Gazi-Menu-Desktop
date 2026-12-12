<?php
declare(strict_types=1);

/**
 * BiFatura özel entegrasyon (GaziMenu tarafı webhook sağlayıcı).
 * Swagger: https://app.swaggerhub.com/apis-docs/birfatura/orders/1.0.0
 *
 * BiFatura bizim endpoint'lerimizi çağırır; fatura kesildikten sonra invoiceLinkUpdate ile PDF URL gönderir.
 */

if (!function_exists('gmBifaturaEnsureSchema')) {
    function gmBifaturaEnsureSchema(PDO $db): void
    {
        static $ready = false;
        if ($ready) {
            return;
        }
        $ready = true;

        $migration = dirname(__DIR__) . '/panel/docs/migrations/bifatura_platform_v2.sql';
        if (is_file($migration)) {
            try {
                $sql = (string) file_get_contents($migration);
                foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) {
                    if ($stmt !== '') {
                        $db->exec($stmt);
                    }
                }
            } catch (Throwable $e) {
                error_log('bifatura_platform_v2 migration: ' . $e->getMessage());
            }
        }

        $tables = ['bifatura_api', 'isletme_faturalar'];
        foreach ($tables as $table) {
            $q = $db->prepare('SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?');
            $q->execute([$table]);
            if ((int) $q->fetchColumn() <= 0) {
                $legacy = dirname(__DIR__) . '/panel/docs/migrations/bifatura_tables.sql';
                if (is_file($legacy)) {
                    $legacySql = (string) file_get_contents($legacy);
                    foreach (array_filter(array_map('trim', explode(';', $legacySql))) as $stmt) {
                        if ($stmt !== '') {
                            try {
                                $db->exec($stmt);
                            } catch (Throwable $e) {
                            }
                        }
                    }
                }
            }
        }

        gmBifaturaEnsureColumn($db, 'odemeler', 'bifatura_durum', "VARCHAR(32) NOT NULL DEFAULT 'bekliyor' COMMENT 'bekliyor|faturalandi|iptal|haric|manuel'");
        gmBifaturaTeklifOtomatikKuyrukTemizle($db);
        gmBifaturaEnsureColumn($db, 'isletmeler', 'bifatura_fatura_kes', "TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1=BiFatura fatura kes, 0=haric'");
        gmBifaturaEnsureColumn($db, 'isletme_faturalar', 'pdf_dosya_yolu', 'VARCHAR(500) NULL');
        gmBifaturaEnsureColumn($db, 'isletme_faturalar', 'mail_gonderildi_at', 'DATETIME NULL');
        gmBifaturaEnsureColumn($db, 'isletme_faturalar', 'odeme_id', 'INT NULL');
        gmBifaturaEnsureColumn($db, 'isletme_faturalar', 'siparis_no', 'VARCHAR(100) NULL');
        gmBifaturaEnsureColumn($db, 'bifatura_platform_ayarlari', 'api_public_base', "VARCHAR(255) NOT NULL DEFAULT 'https://gazimenu.com.tr/api'");
    }
}

if (!function_exists('gmBifaturaEnsureColumn')) {
    function gmBifaturaEnsureColumn(PDO $db, string $table, string $column, string $definition): void
    {
        $st = $db->prepare(
            'SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?'
        );
        $st->execute([$table, $column]);
        if ((int) $st->fetchColumn() > 0) {
            return;
        }
        try {
            $db->exec("ALTER TABLE `{$table}` ADD COLUMN `{$column}` {$definition}");
        } catch (Throwable $e) {
        }
    }
}

if (!function_exists('gmBifaturaPlatformAyarGetir')) {
    /** @return array<string, mixed> */
    function gmBifaturaPlatformAyarGetir(PDO $db): array
    {
        gmBifaturaEnsureSchema($db);
        $st = $db->query('SELECT * FROM bifatura_platform_ayarlari WHERE id = 1 LIMIT 1');
        $row = $st ? $st->fetch(PDO::FETCH_ASSOC) : false;
        if (!$row) {
            $token = bin2hex(random_bytes(16));
            $db->prepare('INSERT INTO bifatura_platform_ayarlari (id, api_token, aktif) VALUES (1, ?, 0)')->execute([$token]);
            $st = $db->query('SELECT * FROM bifatura_platform_ayarlari WHERE id = 1 LIMIT 1');
            $row = $st ? $st->fetch(PDO::FETCH_ASSOC) : [];
        }

        return is_array($row) ? $row : [];
    }
}

if (!function_exists('gmBifaturaApiBaseUrl')) {
    function gmBifaturaApiBaseUrl(): string
    {
        $ayar = null;
        try {
            if (function_exists('gm_pdo_get')) {
                $db = gm_pdo_get('main');
                if ($db instanceof PDO && function_exists('gmBifaturaPlatformAyarGetir')) {
                    $ayar = gmBifaturaPlatformAyarGetir($db);
                }
            }
        } catch (Throwable $e) {
        }

        $stored = trim((string) ($ayar['api_public_base'] ?? ''));
        if ($stored !== '') {
            return rtrim($stored, '/');
        }

        $host = trim((string) ($_SERVER['HTTP_HOST'] ?? 'gazimenu.com.tr'));
        $host = preg_replace('/:\d+$/', '', $host) ?: 'gazimenu.com.tr';
        $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https')
            || preg_match('/(?:^|\.)gazimenu\.com\.tr$/i', $host);

        return ($https ? 'https' : 'http') . '://' . $host . '/api';
    }
}

if (!function_exists('gmBifaturaEntegrasyonBilgileri')) {
    /** Admin panelinde BiFatura'ya girilecek bilgiler */
    function gmBifaturaEntegrasyonBilgileri(PDO $db): array
    {
        $ayar = gmBifaturaPlatformAyarGetir($db);
        $base = gmBifaturaApiBaseUrl();

        $oc = [];
        if (is_file(__DIR__ . '/bifatura-opencart-api.php')) {
            require_once __DIR__ . '/bifatura-opencart-api.php';
            $oc = gmBifaturaOcEntegrasyonBilgileri($db);
        }

        return [
            'magaza_web_adresi' => rtrim((string) ($ayar['magaza_website'] ?? 'https://gazimenu.com.tr'), '/'),
            'api_token' => (string) ($ayar['api_token'] ?? ''),
            'endpoint_order_status' => $base . '/orderStatus/',
            'endpoint_payment_methods' => $base . '/paymentMethods/',
            'endpoint_orders' => $base . '/orders/',
            'endpoint_invoice_link' => $base . '/invoiceLinkUpdate/',
            'endpoint_cargo_update' => $base . '/orderCargoUpdate/',
            'opencart_orders_details' => (string) ($oc['endpoint_orders_details'] ?? ''),
            'opencart_orders_invoice' => (string) ($oc['endpoint_orders_invoice'] ?? ''),
            'opencart_secret_header' => (string) ($oc['header_name'] ?? 'x-oc-restadmin-id'),
            'siparis_durumu_onaylandi_id' => 1,
            'odeme_kredi_karti_id' => 1,
            'odeme_havale_id' => 2,
        ];
    }
}

if (!function_exists('gmBifaturaTokenDogrula')) {
    function gmBifaturaTokenDogrula(PDO $db, string $token): bool
    {
        $ayar = gmBifaturaPlatformAyarGetir($db);
        if ((int) ($ayar['aktif'] ?? 0) !== 1) {
            return false;
        }
        $beklenen = trim((string) ($ayar['api_token'] ?? ''));

        return $beklenen !== '' && hash_equals($beklenen, trim($token));
    }
}

if (!function_exists('gmBifaturaRequestToken')) {
    function gmBifaturaRequestToken(): string
    {
        $h = trim((string) ($_SERVER['HTTP_TOKEN'] ?? ''));
        if ($h !== '') {
            return $h;
        }
        if (function_exists('getallheaders')) {
            foreach (getallheaders() as $key => $val) {
                if (strtolower((string) $key) === 'token') {
                    return trim((string) $val);
                }
            }
        }

        return '';
    }
}

if (!function_exists('gmBifaturaJsonBody')) {
    /** @return array<string, mixed> */
    function gmBifaturaJsonBody(): array
    {
        static $cached = null;
        if (is_array($cached)) {
            return $cached;
        }

        $raw = file_get_contents('php://input');
        $json = [];
        if (is_string($raw) && trim($raw) !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded) && $decoded !== []) {
                $cached = $decoded;

                return $cached;
            }
            $json = is_array($decoded) ? $decoded : [];
        }

        if (!empty($_POST) && is_array($_POST)) {
            $cached = $_POST;

            return $cached;
        }

        if (is_string($raw) && $raw !== '' && str_contains($raw, '=') && !str_starts_with(ltrim($raw), '{') && !str_starts_with(ltrim($raw), '[')) {
            $parsed = [];
            parse_str($raw, $parsed);
            if (is_array($parsed) && $parsed !== []) {
                $cached = $parsed;

                return $cached;
            }
        }

        $cached = $json;

        return $cached;
    }
}

if (!function_exists('gmBifaturaBodyField')) {
    function gmBifaturaBodyField(array $body, array $keys): string
    {
        foreach ($keys as $key) {
            if (!array_key_exists($key, $body)) {
                continue;
            }
            $val = $body[$key];
            if ($val === null || $val === '') {
                continue;
            }
            if (is_int($val) || is_float($val)) {
                return (string) $val;
            }

            return trim((string) $val);
        }

        return '';
    }
}

if (!function_exists('gmBifaturaFaturaUrlGecerliMi')) {
    function gmBifaturaFaturaUrlGecerliMi(string $url): bool
    {
        $url = trim($url);
        if ($url === '') {
            return false;
        }
        if (filter_var($url, FILTER_VALIDATE_URL)) {
            return !gmBifaturaFaturaUrlTestMi($url);
        }

        return (bool) preg_match('#^https?://[^\s<>"\']+#i', $url) && !gmBifaturaFaturaUrlTestMi($url);
    }
}

if (!function_exists('gmBifaturaFaturaPdfHref')) {
    /** Admin/panel için görüntülenebilir PDF linki — her zaman bizim viewer (BirFatura login sayfasına düşmesin). */
    function gmBifaturaFaturaPdfHref(array $faturaRow, bool $admin = true): ?string
    {
        $id = (int) ($faturaRow['id'] ?? 0);
        if ($id <= 0) {
            return null;
        }

        $rel = trim((string) ($faturaRow['pdf_dosya_yolu'] ?? ''));
        $url = trim((string) ($faturaRow['pdf_url'] ?? ''));
        $durum = strtolower((string) ($faturaRow['durum'] ?? ''));
        $hazir = $rel !== ''
            || ($url !== '' && gmBifaturaFaturaUrlGecerliMi($url))
            || $durum === 'faturalandi';
        if (!$hazir) {
            return null;
        }

        return $admin ? ('fatura-pdf?id=' . $id) : ('fatura-pdf.php?id=' . $id);
    }
}

if (!function_exists('gmBifaturaFaturaUrlTestMi')) {
    function gmBifaturaFaturaUrlTestMi(string $url): bool
    {
        $url = strtolower($url);

        return str_contains($url, 'guid=test.pdf')
            || str_contains($url, 'guid=test')
            || str_contains($url, 'example.com');
    }
}

if (!function_exists('gmBifaturaInvoiceLinkJsonCoz')) {
    /** Swagger invoiceLinkUpdateRequestSchema — yapıştırılmış JSON veya dizi */
    function gmBifaturaInvoiceLinkJsonCoz(string $raw): array
    {
        $raw = trim($raw);
        if ($raw === '' || $raw[0] !== '{') {
            return [];
        }
        $json = json_decode($raw, true);

        return is_array($json) ? $json : [];
    }
}

if (!function_exists('gmBifaturaOrderIdCoz')) {
    function gmBifaturaOrderIdCoz(mixed $raw, string $onEk = 'GM-'): int
    {
        if (is_int($raw)) {
            return $raw > 0 ? $raw : 0;
        }
        if (is_float($raw)) {
            return (int) $raw > 0 ? (int) $raw : 0;
        }

        $text = trim((string) $raw);
        if ($text === '') {
            return 0;
        }
        if (ctype_digit($text)) {
            return (int) $text;
        }

        $onEk = trim($onEk);
        if ($onEk !== '' && stripos($text, $onEk) === 0) {
            $id = substr($text, strlen($onEk));

            return ctype_digit($id) ? (int) $id : 0;
        }

        if (preg_match('/(\d+)$/', $text, $m)) {
            return (int) $m[1];
        }

        return 0;
    }
}

if (!function_exists('gmBifaturaInvoiceLinkBodyParse')) {
    /** @return array{orderId:int,faturaUrl:string,faturaNo:string,faturaTarihi:?string} */
    function gmBifaturaInvoiceLinkBodyParse(PDO $db, array $body): array
    {
        $ayar = gmBifaturaPlatformAyarGetir($db);
        $onEk = (string) ($ayar['siparis_kodu_on_ek'] ?? 'GM-');

        $flat = gmBifaturaInvoiceLinkBodyDuzlestir($body);

        $orderRaw = gmBifaturaBodyField($flat, [
            'orderId', 'OrderId', 'orderID', 'OrderID', 'siparisId', 'SiparisId',
            'orderCode', 'OrderCode', 'siparisNo', 'SiparisNo', 'externalOrderId', 'ExternalOrderId',
        ]);

        $faturaTarihi = gmBifaturaBodyField($flat, ['faturaTarihi', 'FaturaTarihi', 'invoiceDate', 'InvoiceDate']);
        if ($faturaTarihi === '') {
            $faturaTarihi = null;
        }

        $faturaUrl = gmBifaturaBodyField($flat, [
            'faturaUrl', 'FaturaUrl', 'invoiceUrl', 'InvoiceUrl', 'pdfUrl', 'PdfUrl',
            'pdfLink', 'PdfLink', 'invoicePdfUrl', 'InvoicePdfUrl', 'faturaLink', 'FaturaLink',
            'dosyaUrl', 'DosyaUrl', 'fileUrl', 'FileUrl', 'link', 'Link',
        ]);
        if ($faturaUrl === '' || !gmBifaturaFaturaUrlGecerliMi($faturaUrl)) {
            $faturaUrl = gmBifaturaPdfUrlAgactaBul($body);
        }

        return [
            'orderId' => gmBifaturaOrderIdCoz($orderRaw, $onEk),
            'faturaUrl' => $faturaUrl,
            'faturaNo' => gmBifaturaBodyField($flat, ['faturaNo', 'FaturaNo', 'invoiceNo', 'InvoiceNo', 'belgeNo', 'BelgeNo']),
            'faturaTarihi' => $faturaTarihi,
        ];
    }
}

if (!function_exists('gmBifaturaInvoiceLinkBodyDuzlestir')) {
    /** @param array<string, mixed> $body */
    function gmBifaturaInvoiceLinkBodyDuzlestir(array $body, int $depth = 0): array
    {
        $out = $body;
        if ($depth > 4) {
            return $out;
        }
        foreach (['data', 'Data', 'invoice', 'Invoice', 'result', 'Result', 'payload', 'Payload', 'request', 'Request'] as $key) {
            if (isset($body[$key]) && is_array($body[$key])) {
                $out = array_merge($out, gmBifaturaInvoiceLinkBodyDuzlestir($body[$key], $depth + 1));
            }
        }
        if (isset($body[0]) && is_array($body[0]) && !isset($body['Orders']) && !isset($body['orders'])) {
            $out = array_merge($out, gmBifaturaInvoiceLinkBodyDuzlestir($body[0], $depth + 1));
        }

        return $out;
    }
}

if (!function_exists('gmBifaturaPdfUrlAgactaBul')) {
    function gmBifaturaPdfUrlAgactaBul(mixed $node, int $depth = 0): string
    {
        if ($depth > 6) {
            return '';
        }
        if (is_string($node)) {
            $url = trim(html_entity_decode($node, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            if (
                gmBifaturaFaturaUrlGecerliMi($url)
                && (stripos($url, 'pdf') !== false || stripos($url, 'dosyagetir') !== false || stripos($url, 'birfatura') !== false)
            ) {
                return $url;
            }

            return '';
        }
        if (!is_array($node)) {
            return '';
        }
        foreach ($node as $val) {
            $found = gmBifaturaPdfUrlAgactaBul($val, $depth + 1);
            if ($found !== '') {
                return $found;
            }
        }

        return '';
    }
}

if (!function_exists('gmBifaturaFaturaUygunSql')) {
    /** Aktif ve fatura kesilebilir işletmeler için SQL parçası */
    function gmBifaturaFaturaUygunSql(string $alias = 'i'): string
    {
        $a = preg_replace('/[^a-z_]/', '', strtolower($alias)) ?: 'i';

        return "COALESCE({$a}.bifatura_fatura_kes, 1) = 1 AND {$a}.durum = 'aktif'";
    }
}

if (!function_exists('gmBifaturaIsletmeFaturaKesilir')) {
    function gmBifaturaIsletmeFaturaKesilir(PDO $db, int $isletmeId): bool
    {
        if ($isletmeId <= 0) {
            return false;
        }
        gmBifaturaEnsureSchema($db);
        $st = $db->prepare('SELECT COALESCE(bifatura_fatura_kes, 1) AS fatura_kes, durum FROM isletmeler WHERE id = ? LIMIT 1');
        $st->execute([$isletmeId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return false;
        }
        if ((string) ($row['durum'] ?? '') !== 'aktif') {
            return false;
        }

        return (int) ($row['fatura_kes'] ?? 0) === 1;
    }
}

if (!function_exists('gmBifaturaIsletmeHaricYap')) {
    /** İşletmeyi BiFatura kuyruğundan çıkar; bekleyen kayıtları temizle */
    function gmBifaturaIsletmeHaricYap(PDO $db, int $isletmeId): void
    {
        if ($isletmeId <= 0) {
            return;
        }
        gmBifaturaEnsureSchema($db);

        $db->prepare(
            "UPDATE odemeler
             SET bifatura_durum = 'haric'
             WHERE isletme_id = ?
               AND paket_id > 0
               AND COALESCE(bifatura_durum, 'bekliyor') = 'bekliyor'"
        )->execute([$isletmeId]);

        $db->prepare(
            "DELETE FROM isletme_faturalar
             WHERE isletme_id = ?
               AND source = 'birfatura'
               AND durum = 'bekliyor'"
        )->execute([$isletmeId]);
    }
}

if (!function_exists('gmBifaturaPasifIsletmeKuyrukTemizle')) {
    /** Askıda/iptal işletmelerin bekleyen fatura kuyruğunu temizle */
    function gmBifaturaPasifIsletmeKuyrukTemizle(PDO $db): int
    {
        gmBifaturaEnsureSchema($db);
        $ids = $db->query("SELECT id FROM isletmeler WHERE durum IN ('askida', 'iptal')")->fetchAll(PDO::FETCH_COLUMN) ?: [];
        $n = 0;
        foreach ($ids as $isletmeId) {
            $id = (int) $isletmeId;
            if ($id <= 0) {
                continue;
            }
            gmBifaturaIsletmeHaricYap($db, $id);
            $n++;
        }

        return $n;
    }
}

if (!function_exists('gmBifaturaKuyrukTamamla')) {
    /** Bekleyen ödemelerde eksik fatura kuyruk kayıtlarını oluştur */
    function gmBifaturaKuyrukTamamla(PDO $db): array
    {
        gmBifaturaEnsureSchema($db);
        $ayar = gmBifaturaPlatformAyarGetir($db);
        if ((int) ($ayar['aktif'] ?? 0) !== 1) {
            return ['ok' => false, 'eklenen' => 0, 'mesaj' => 'Entegrasyon pasif.'];
        }

        $rows = $db->query(
            "SELECT o.id
             FROM odemeler o
             JOIN isletmeler i ON i.id = o.isletme_id
             WHERE o.paket_id > 0
               AND COALESCE(o.bifatura_durum, 'bekliyor') = 'bekliyor'
               AND " . gmBifaturaFaturaUygunSql('i') . "
               AND " . gmBifaturaOtomatikKuyrukHaricSql('o') . "
               AND NOT EXISTS (
                    SELECT 1 FROM isletme_faturalar f
                    WHERE f.odeme_id = o.id AND f.source = 'birfatura'
               )"
        )->fetchAll(PDO::FETCH_COLUMN) ?: [];

        $eklenen = 0;
        foreach ($rows as $odemeId) {
            $id = (int) $odemeId;
            if ($id <= 0) {
                continue;
            }
            gmBifaturaOdemeSonrasiKayit($db, $id);
            $eklenen++;
        }

        return [
            'ok' => true,
            'eklenen' => $eklenen,
            'mesaj' => $eklenen > 0
                ? sprintf('%d eksik kuyruk kaydı oluşturuldu.', $eklenen)
                : 'Eksik kuyruk kaydı yok.',
        ];
    }
}

if (!function_exists('gmBifaturaApiYanit')) {
    /** @param array<string,mixed>|object $data */
    function gmBifaturaApiYanit(array|object $data, int $httpCode = 200): never
    {
        http_response_code($httpCode);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
}

if (!function_exists('gmBifaturaWebhookLog')) {
    function gmBifaturaWebhookLog(PDO $db, string $endpoint, int $httpCode, ?string $requestBody, ?string $responseBody): void
    {
        try {
            $db->prepare(
                'INSERT INTO bifatura_webhook_log (endpoint, http_code, request_body, response_body, ip_adresi) VALUES (?, ?, ?, ?, ?)'
            )->execute([
                $endpoint,
                $httpCode,
                $requestBody,
                $responseBody,
                (string) ($_SERVER['REMOTE_ADDR'] ?? ''),
            ]);
        } catch (Throwable $e) {
        }
    }
}

if (!function_exists('gmBifaturaMoney')) {
    function gmBifaturaMoney(float $amount): string
    {
        return number_format($amount, 2, '.', '');
    }
}

if (!function_exists('gmBifaturaKdvHesapla')) {
    function gmBifaturaKdvHesapla(string $action, float $amount, int $rate = 20): float
    {
        if ($rate <= 0) {
            $rate = 20;
        }
        if ($action === 'add') {
            return round($amount * (1 + $rate / 100), 4);
        }
        if ($action === 'remove') {
            return round($amount / (1 + $rate / 100), 4);
        }

        return round($amount, 4);
    }
}

if (!function_exists('gmBifaturaSiparisDurumlari')) {
    function gmBifaturaSiparisDurumlari(): array
    {
        return [
            'OrderStatus' => [
                ['Id' => 1, 'Value' => 'Onaylandı'],
                ['Id' => 2, 'Value' => 'Faturalandı'],
                ['Id' => 3, 'Value' => 'İptal Edildi'],
            ],
        ];
    }
}

if (!function_exists('gmBifaturaOdemeYontemleri')) {
    function gmBifaturaOdemeYontemleri(): array
    {
        return [
            'PaymentMethods' => [
                ['Id' => 1, 'Value' => 'Kredi Kartı (Param POS)'],
                ['Id' => 2, 'Value' => 'Havale / EFT / Nakit'],
            ],
        ];
    }
}

if (!function_exists('gmBifaturaOdemeYontemiId')) {
    function gmBifaturaOdemeYontemiId(?string $posSaglayici): int
    {
        $p = strtolower(trim((string) $posSaglayici));
        if ($p === 'param' || $p === 'kredi_karti' || $p === 'kart') {
            return 1;
        }

        return 2;
    }
}

if (!function_exists('gmBifaturaOdemeYontemiAd')) {
    function gmBifaturaOdemeYontemiAd(int $id): string
    {
        foreach (gmBifaturaOdemeYontemleri()['PaymentMethods'] as $m) {
            if ((int) ($m['Id'] ?? 0) === $id) {
                return (string) ($m['Value'] ?? 'Ödeme');
            }
        }

        return 'Kredi Kartı (Param POS)';
    }
}

if (!function_exists('gmBifaturaTarihParse')) {
    function gmBifaturaTarihParse(string $bfDate): ?DateTimeImmutable
    {
        $bfDate = trim($bfDate);
        if ($bfDate === '') {
            return null;
        }
        $dt = DateTimeImmutable::createFromFormat('d.m.Y H:i:s', $bfDate);
        if ($dt instanceof DateTimeImmutable) {
            return $dt;
        }
        $dt = DateTimeImmutable::createFromFormat('d.m.Y H:i:s', $bfDate);
        try {
            return new DateTimeImmutable($bfDate);
        } catch (Throwable $e) {
            return null;
        }
    }
}

if (!function_exists('gmBifaturaTarihFormat')) {
    function gmBifaturaTarihFormat(?string $mysqlDate): string
    {
        if ($mysqlDate === null || trim($mysqlDate) === '') {
            return date('d.m.Y H:i:s');
        }
        $ts = strtotime($mysqlDate);

        return $ts ? date('d.m.Y H:i:s', $ts) : date('d.m.Y H:i:s');
    }
}

if (!function_exists('gmBifaturaOdemeFaturaTarihiSql')) {
    /** Fatura tarihi her zaman ödeme tarihi olmalı (Y-m-d H:i:s). */
    function gmBifaturaOdemeFaturaTarihiSql(array $odeme): ?string
    {
        if (empty($odeme['odeme_tarihi'])) {
            return null;
        }
        $odemeDt = gmBifaturaTarihParse((string) $odeme['odeme_tarihi']);

        return $odemeDt ? $odemeDt->format('Y-m-d H:i:s') : (string) $odeme['odeme_tarihi'];
    }
}

if (!function_exists('gmBifaturaOdemeFaturaTarihiBf')) {
    /** BiFatura API formatında ödeme tarihi. */
    function gmBifaturaOdemeFaturaTarihiBf(array $odeme): string
    {
        return gmBifaturaTarihFormat(gmBifaturaOdemeFaturaTarihiSql($odeme));
    }
}

if (!function_exists('gmBifaturaTelefonTemizle')) {
    function gmBifaturaTelefonTemizle(?string $tel): string
    {
        $tel = preg_replace('/\D+/', '', (string) $tel);
        if (str_starts_with($tel, '90') && strlen($tel) > 10) {
            $tel = substr($tel, 2);
        }
        if (strlen($tel) === 10) {
            return '0' . $tel;
        }

        return $tel;
    }
}

if (!function_exists('gmBifaturaSiparisOlustur')) {
    /** @return array<string, mixed>|null */
    function gmBifaturaSiparisOlustur(PDO $db, array $odeme, array $ayar): ?array
    {
        require_once dirname(__DIR__) . '/panel/app/includes/fatura-bilgi-helpers.php';

        $isletmeId = (int) ($odeme['isletme_id'] ?? 0);
        $odemeId = (int) ($odeme['id'] ?? 0);
        if ($isletmeId <= 0 || $odemeId <= 0) {
            return null;
        }

        $isletmeSt = $db->prepare('SELECT id, isletme_adi, isletme_email, whatsapp FROM isletmeler WHERE id = ? LIMIT 1');
        $isletmeSt->execute([$isletmeId]);
        $isletme = $isletmeSt->fetch(PDO::FETCH_ASSOC);
        if (!$isletme) {
            return null;
        }

        $paketId = (int) ($odeme['paket_id'] ?? 0);
        $paketAdi = 'GaziMenu Abonelik Paketi';
        if ($paketId > 0) {
            $pSt = $db->prepare('SELECT paket_adi FROM paketler WHERE id = ? LIMIT 1');
            $pSt->execute([$paketId]);
            $paketAdi = trim((string) ($pSt->fetchColumn() ?: $paketAdi));
        }

        $fatura = gmFaturaResolvedForIsletme($db, $isletmeId) ?? [];
        $kdv = max(1, (int) ($ayar['kdv_orani'] ?? 20));
        $tutarKdvDahil = round((float) ($odeme['tutar'] ?? 0), 4);
        if ($tutarKdvDahil <= 0) {
            return null;
        }
        $tutarKdvHaric = gmBifaturaKdvHesapla('remove', $tutarKdvDahil, $kdv);
        $satilanAy = max(1, (int) ($odeme['satilan_ay'] ?? 1));
        $onEk = (string) ($ayar['siparis_kodu_on_ek'] ?? 'GM-');
        $urunKod = (string) ($ayar['urun_kodu_on_ek'] ?? 'GM-PKT-') . $paketId;
        $orderCode = $onEk . $odemeId;
        $pos = (string) ($odeme['pos_saglayici'] ?? 'param');
        $payId = gmBifaturaOdemeYontemiId($pos);

        $unvan = trim((string) ($fatura['unvan'] ?? $isletme['isletme_adi'] ?? ''));
        $vd = trim((string) ($fatura['vergi_dairesi'] ?? ''));
        $vno = preg_replace('/\D+/', '', (string) ($fatura['vergi_no'] ?? ''));
        $tc = preg_replace('/\D+/', '', (string) ($fatura['tc'] ?? ''));
        $adres = trim((string) ($fatura['adres'] ?? ''));
        $il = trim((string) ($fatura['il'] ?? ''));
        $ilce = trim((string) ($fatura['ilce'] ?? ''));
        $tel = gmBifaturaTelefonTemizle($fatura['telefon'] ?? $isletme['whatsapp'] ?? '');
        $email = trim((string) ($isletme['isletme_email'] ?? ''));
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $email = 'fatura+' . $isletmeId . '@gazimenu.com.tr';
        }

        $urunAdi = $paketAdi . ' (' . $satilanAy . ' ay)';
        $orderDate = gmBifaturaOdemeFaturaTarihiBf($odeme);

        $order = [
            'OrderId' => $odemeId,
            'OrderCode' => $orderCode,
            'OrderDate' => $orderDate,
            'InvoiceDate' => $orderDate,
            'CustomerId' => $isletmeId,
            'BillingName' => $unvan !== '' ? $unvan : (string) $isletme['isletme_adi'],
            'BillingAddress' => $adres !== '' ? $adres : '-',
            'BillingTown' => $ilce !== '' ? $ilce : '-',
            'BillingCity' => $il !== '' ? $il : '-',
            'BillingMobilePhone' => $tel !== '' ? $tel : '05000000000',
            'ShippingName' => $unvan !== '' ? $unvan : (string) $isletme['isletme_adi'],
            'ShippingAddress' => $adres !== '' ? $adres : '-',
            'ShippingTown' => $ilce !== '' ? $ilce : '-',
            'ShippingCity' => $il !== '' ? $il : '-',
            'ShippingCountry' => 'Türkiye',
            'Email' => $email,
            'SalesChannelWebSite' => (string) ($ayar['magaza_website'] ?? 'gazimenu.com.tr'),
            'PaymentTypeId' => $payId,
            'PaymentType' => gmBifaturaOdemeYontemiAd($payId),
            'Currency' => 'TRY',
            'CurrencyRate' => 1,
            'TotalPaidTaxExcluding' => gmBifaturaMoney($tutarKdvHaric),
            'TotalPaidTaxIncluding' => gmBifaturaMoney($tutarKdvDahil),
            'ProductsTotalTaxExcluding' => gmBifaturaMoney($tutarKdvHaric),
            'ProductsTotalTaxIncluding' => gmBifaturaMoney($tutarKdvDahil),
            'OrderDetails' => [
                [
                    'ProductId' => $paketId > 0 ? $paketId : $odemeId,
                    'ProductCode' => $urunKod,
                    'ProductName' => $urunAdi,
                    'ProductQuantityType' => 'Adet',
                    'ProductQuantity' => 1,
                    'VatRate' => $kdv,
                    'ProductUnitPriceTaxExcluding' => gmBifaturaMoney($tutarKdvHaric),
                    'ProductUnitPriceTaxIncluding' => gmBifaturaMoney($tutarKdvDahil),
                ],
            ],
        ];

        if ($vno !== '' && strlen($vno) >= 10) {
            $order['TaxOffice'] = $vd !== '' ? $vd : '-';
            $order['TaxNo'] = $vno;
        } elseif ($tc !== '' && strlen($tc) === 11) {
            $order['SSNTCNo'] = $tc;
        } else {
            $order['SSNTCNo'] = '11111111111';
        }

        $fatSt = $db->prepare(
            'SELECT belge_no, fatura_tarihi, pdf_url FROM isletme_faturalar WHERE odeme_id = ? AND durum = ? LIMIT 1'
        );
        $fatSt->execute([$odemeId, 'faturalandi']);
        $fatRow = $fatSt->fetch(PDO::FETCH_ASSOC) ?: [];
        if (!empty($fatRow['belge_no'])) {
            $order['EInvoiceId'] = (string) $fatRow['belge_no'];
        }
        if (!empty($fatRow['pdf_url']) && gmBifaturaFaturaUrlGecerliMi((string) $fatRow['pdf_url'])) {
            $order['InvoiceExplanation'] = (string) $fatRow['pdf_url'];
        }

        return $order;
    }
}

if (!function_exists('gmBifaturaSiparisleriGetir')) {
    function gmBifaturaSiparisleriGetir(PDO $db, int $orderStatusId, string $startDateTime, string $endDateTime): array
    {
        $ayar = gmBifaturaPlatformAyarGetir($db);
        $start = gmBifaturaTarihParse($startDateTime);
        $end = gmBifaturaTarihParse($endDateTime);
        if (!$start || !$end) {
            return ['Orders' => []];
        }

        $durumMap = [
            1 => ['bekliyor'],
            2 => ['faturalandi'],
            3 => ['iptal'],
        ];
        $durumlar = $durumMap[$orderStatusId] ?? ['bekliyor'];

        $in = implode(',', array_fill(0, count($durumlar), '?'));
        $sql = "SELECT o.* FROM odemeler o
            JOIN isletmeler i ON i.id = o.isletme_id
            WHERE o.paket_id IS NOT NULL AND o.paket_id > 0
              AND " . gmBifaturaFaturaUygunSql('i') . "
              AND " . gmBifaturaOtomatikKuyrukHaricSql('o') . "
              AND COALESCE(o.bifatura_durum, 'bekliyor') IN ({$in})
              AND o.odeme_tarihi >= ?
              AND o.odeme_tarihi <= ?
            ORDER BY o.id ASC
            LIMIT 500";
        $params = array_merge($durumlar, [
            $start->format('Y-m-d H:i:s'),
            $end->format('Y-m-d H:i:s'),
        ]);
        $st = $db->prepare($sql);
        $st->execute($params);
        $rows = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $orders = [];
        foreach ($rows as $row) {
            $order = gmBifaturaSiparisOlustur($db, $row, $ayar);
            if ($order !== null) {
                $orders[] = $order;
            }
        }

        return ['Orders' => $orders];
    }
}

if (!function_exists('gmBifaturaHttpdocsRoot')) {
    /** Fatura PDF kökü her zaman httpdocs (cron/webhook DIR_ROOT fark etmez). */
    function gmBifaturaHttpdocsRoot(): string
    {
        return dirname(__DIR__);
    }
}

if (!function_exists('gmBifaturaPdfTamYol')) {
    function gmBifaturaPdfTamYol(string $rel): string
    {
        $rel = ltrim(str_replace('\\', '/', $rel), '/');
        $httpdocs = rtrim(gmBifaturaHttpdocsRoot(), '/') . '/' . $rel;
        if (is_file($httpdocs)) {
            return $httpdocs;
        }
        $ust = dirname(gmBifaturaHttpdocsRoot()) . '/' . $rel;
        if (is_file($ust)) {
            return $ust;
        }

        return $httpdocs;
    }
}

if (!function_exists('gmBifaturaPdfIndirToken')) {
    function gmBifaturaPdfIndirToken(int $faturaId, int $isletmeId): string
    {
        $secret = getenv('GM_FATURA_PDF_SECRET') ?: 'gazimenu-fatura-pdf-v1';

        return hash_hmac('sha256', $faturaId . ':' . $isletmeId, $secret);
    }
}

if (!function_exists('gmBifaturaPdfIndirUrl')) {
    function gmBifaturaPdfIndirUrl(int $faturaId, int $isletmeId): string
    {
        $t = gmBifaturaPdfIndirToken($faturaId, $isletmeId);

        return 'https://gazimenu.com.tr/fatura-indir?id=' . $faturaId . '&i=' . $isletmeId . '&t=' . rawurlencode($t);
    }
}

if (!function_exists('gmBifaturaStorageDir')) {
    function gmBifaturaStorageDir(int $isletmeId): string
    {
        $dir = rtrim(gmBifaturaHttpdocsRoot(), '/') . '/storage/paket-faturalar/' . $isletmeId;

        if (!is_dir($dir)) {
            mkdir($dir, 0755, true);
        }

        return $dir;
    }
}

if (!function_exists('gmBifaturaPdfCurl')) {
    function gmBifaturaPdfCurl(string $url): ?string
    {
        $headers = [
            'Accept: application/pdf,application/octet-stream,text/html,*/*;q=0.8',
        ];
        if (stripos($url, 'birfatura.com') !== false) {
            $headers[] = 'Referer: https://uygulama.birfatura.com/';
        }

        $binary = false;
        $code = 0;
        for ($deneme = 0; $deneme < 2; $deneme++) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_FOLLOWLOCATION => true,
                CURLOPT_MAXREDIRS => 6,
                CURLOPT_TIMEOUT => 120,
                CURLOPT_CONNECTTIMEOUT => 20,
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_ENCODING => '',
                CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; GaziMenu-BiFatura/1.0)',
                CURLOPT_HTTPHEADER => $headers,
            ]);
            $binary = curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            if ($binary !== false && $code >= 200 && $code < 300 && $binary !== '') {
                return (string) $binary;
            }
            usleep(300000);
        }

        return null;
    }
}

if (!function_exists('gmBifaturaPdfUrlHtmlIcine')) {
    function gmBifaturaPdfUrlHtmlIcine(string $html): string
    {
        if (stripos($html, '<html') === false && stripos($html, '<!DOCTYPE') === false && stripos($html, 'iframe') === false) {
            return '';
        }
        if (preg_match('#https?://[^\s"\'<>]+dosyagetir[^\s"\'<>]*#i', $html, $m)) {
            return html_entity_decode($m[0], ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
        if (preg_match('#(?:href|src)=["\']([^"\']+\.pdf[^"\']*)["\']#i', $html, $m)) {
            return html_entity_decode($m[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }

        return '';
    }
}

if (!function_exists('gmBifaturaPdfBaytlariGetir')) {
    function gmBifaturaPdfBaytlariGetir(string $url): ?string
    {
        $url = trim(html_entity_decode($url, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        if ($url === '' || !gmBifaturaFaturaUrlGecerliMi($url)) {
            return null;
        }

        $adaylar = [$url];
        if (stripos($url, 'http://') === 0) {
            $adaylar[] = 'https://' . substr($url, 7);
        }

        foreach ($adaylar as $u) {
            $binary = gmBifaturaPdfCurl($u);
            if ($binary === null) {
                continue;
            }
            if (strncmp($binary, '%PDF', 4) === 0) {
                return $binary;
            }
            $icUrl = gmBifaturaPdfUrlHtmlIcine($binary);
            if ($icUrl !== '' && $icUrl !== $u) {
                $again = gmBifaturaPdfCurl($icUrl);
                if (is_string($again) && strncmp($again, '%PDF', 4) === 0) {
                    return $again;
                }
            }
        }

        return null;
    }
}

if (!function_exists('gmBifaturaPdfIndirVeKaydet')) {
    function gmBifaturaPdfIndirVeKaydet(string $url, int $isletmeId, string $belgeNo): ?string
    {
        $binary = gmBifaturaPdfBaytlariGetir($url);
        if ($binary === null) {
            return null;
        }

        $safe = preg_replace('/[^a-zA-Z0-9._-]+/', '_', $belgeNo) ?: ('fatura_' . time());
        $dir = gmBifaturaStorageDir($isletmeId);
        $filename = $safe . '.pdf';
        $full = $dir . '/' . $filename;
        if (file_put_contents($full, $binary) === false) {
            return null;
        }

        return 'storage/paket-faturalar/' . $isletmeId . '/' . $filename;
    }
}

if (!function_exists('gmBifaturaFaturaPdfHazirla')) {
    /** Yerel PDF yoksa BirFatura URL'sinden indirip kaydeder. */
    function gmBifaturaFaturaPdfHazirla(PDO $db, array $row): ?string
    {
        $rel = trim((string) ($row['pdf_dosya_yolu'] ?? ''));
        if ($rel !== '') {
            $full = gmBifaturaPdfTamYol($rel);
            if (is_file($full) && filesize($full) > 80) {
                return $full;
            }
        }

        $url = trim((string) ($row['pdf_url'] ?? ''));
        $isletmeId = (int) ($row['isletme_id'] ?? 0);
        $belgeNo = trim((string) ($row['belge_no'] ?? ''));
        if ($belgeNo === '') {
            $belgeNo = 'FAT-' . (int) ($row['id'] ?? 0);
        }
        if ($url === '' || $isletmeId <= 0) {
            return null;
        }

        $pdfRel = gmBifaturaPdfIndirVeKaydet($url, $isletmeId, $belgeNo);
        if ($pdfRel === null) {
            return null;
        }

        $id = (int) ($row['id'] ?? 0);
        if ($id > 0) {
            $db->prepare('UPDATE isletme_faturalar SET pdf_dosya_yolu = ?, updated_at = NOW() WHERE id = ?')
                ->execute([$pdfRel, $id]);
        }

        $full = gmBifaturaPdfTamYol($pdfRel);

        return is_file($full) ? $full : null;
    }
}

if (!function_exists('gmBifaturaPdfDosyaSun')) {
    function gmBifaturaPdfDosyaSun(string $full, string $belgeNo): void
    {
        $name = preg_replace('/[^a-zA-Z0-9._-]+/', '_', $belgeNo) ?: 'fatura';
        header('Content-Type: application/pdf');
        header('Content-Disposition: inline; filename="' . $name . '.pdf"');
        header('Content-Length: ' . (string) filesize($full));
        header('X-Content-Type-Options: nosniff');
        readfile($full);
        exit;
    }
}

if (!function_exists('gmBifaturaFaturaMailGonder')) {
    /** @return array{ok:bool, message:string} */
    function gmBifaturaFaturaMailGonder(PDO $db, int $isletmeId, array $faturaRow, ?string $pdfRelPath): array
    {
        $ayar = gmBifaturaPlatformAyarGetir($db);
        if ((int) ($ayar['otomatik_mail'] ?? 1) !== 1) {
            return ['ok' => false, 'message' => 'Otomatik mail kapalı.'];
        }

        $st = $db->prepare('SELECT isletme_adi, isletme_email FROM isletmeler WHERE id = ? LIMIT 1');
        $st->execute([$isletmeId]);
        $isletme = $st->fetch(PDO::FETCH_ASSOC);
        if (!$isletme) {
            return ['ok' => false, 'message' => 'İşletme bulunamadı.'];
        }

        $to = trim((string) ($isletme['isletme_email'] ?? ''));
        if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
            return ['ok' => false, 'message' => 'Geçerli işletme e-postası yok.'];
        }

        require_once dirname(__DIR__) . '/panel/app/includes/mail-helper.php';

        $belgeNo = (string) ($faturaRow['belge_no'] ?? ('FAT-' . ($faturaRow['id'] ?? '')));
        $tutar = number_format((float) ($faturaRow['tutar'] ?? 0), 2, ',', '.');
        $isletmeAdi = htmlspecialchars((string) ($isletme['isletme_adi'] ?? ''), ENT_QUOTES, 'UTF-8');

        $html = '<div style="font-family:Arial,sans-serif;color:#0f172a;">'
            . '<h2 style="color:#4f46e5;">Paket ödemenize ait e-fatura</h2>'
            . '<p>Merhaba <strong>' . $isletmeAdi . '</strong>,</p>'
            . '<p>GaziMenu abonelik ödemeniz için e-faturanız kesilmiştir.</p>'
            . '<p><strong>Fatura No:</strong> ' . htmlspecialchars($belgeNo, ENT_QUOTES, 'UTF-8') . '<br>'
            . '<strong>Tutar:</strong> ' . $tutar . ' TRY</p>';

        $faturaId = (int) ($faturaRow['id'] ?? 0);
        if ($faturaId > 0) {
            $indirUrl = gmBifaturaPdfIndirUrl($faturaId, $isletmeId);
            $html .= '<p><a href="' . htmlspecialchars($indirUrl, ENT_QUOTES, 'UTF-8') . '" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold;">Faturayı PDF olarak aç</a></p>';
        }

        $html .= '<p>Faturanızı panelinizde <em>Paket &amp; Fatura</em> sayfasından da indirebilirsiniz.</p>'
            . '<p style="color:#64748b;font-size:12px;">GaziMenu</p></div>';

        $attachments = [];
        if ($pdfRelPath !== null && $pdfRelPath !== '') {
            $full = gmBifaturaPdfTamYol($pdfRelPath);
            if (is_file($full)) {
                $attachments[] = ['path' => $full, 'name' => $belgeNo . '.pdf'];
            }
        }

        return gmMailGonder($db, $to, 'GaziMenu e-Faturanız — ' . $belgeNo, $html, null, $attachments);
    }
}

if (!function_exists('gmBifaturaFaturaLinkGuncelle')) {
    /** @return array{ok:bool, mesaj:string} */
    function gmBifaturaFaturaLinkGuncelle(PDO $db, int $orderId, string $faturaUrl, string $faturaNo, ?string $faturaTarihi): array
    {
        gmBifaturaEnsureSchema($db);
        if ($orderId <= 0) {
            return ['ok' => false, 'mesaj' => 'Geçersiz sipariş id.'];
        }

        $oSt = $db->prepare('SELECT * FROM odemeler WHERE id = ? AND paket_id > 0 LIMIT 1');
        $oSt->execute([$orderId]);
        $odeme = $oSt->fetch(PDO::FETCH_ASSOC);
        if (!$odeme) {
            return ['ok' => false, 'mesaj' => 'Ödeme kaydı bulunamadı.'];
        }

        $isletmeId = (int) ($odeme['isletme_id'] ?? 0);
        if (!gmBifaturaIsletmeFaturaKesilir($db, $isletmeId)) {
            return ['ok' => true, 'mesaj' => 'İşletme fatura hariç listesinde.'];
        }

        if (!gmBifaturaFaturaUrlGecerliMi($faturaUrl)) {
            return ['ok' => false, 'mesaj' => 'Geçersiz faturaUrl.'];
        }

        $kuyrukSt = $db->prepare('SELECT id, pdf_dosya_yolu FROM isletme_faturalar WHERE odeme_id = ? LIMIT 1');
        $kuyrukSt->execute([$orderId]);
        $kuyrukRow = $kuyrukSt->fetch(PDO::FETCH_ASSOC);
        if (!$kuyrukRow) {
            gmBifaturaOdemeSonrasiKayit($db, $orderId);
        }

        $belgeNo = trim($faturaNo) !== '' ? trim($faturaNo) : ('BF-' . $orderId);
        // Fatura kesim günü değil, müşterinin ödediği tarih kaydedilir.
        $faturaTarihSql = gmBifaturaOdemeFaturaTarihiSql($odeme);

        $pdfRel = gmBifaturaPdfIndirVeKaydet($faturaUrl, $isletmeId, $belgeNo);
        if ($pdfRel === null) {
            $eski = trim((string) ($kuyrukRow['pdf_dosya_yolu'] ?? ''));
            $pdfRel = $eski !== '' ? $eski : null;
        }
        $pdfUyari = $pdfRel === null ? ' PDF indirilemedi; indirme linki kaydedildi.' : '';

        $fSt = $db->prepare('SELECT id FROM isletme_faturalar WHERE odeme_id = ? AND isletme_id = ? LIMIT 1');
        $fSt->execute([$orderId, $isletmeId]);
        $faturaId = (int) ($fSt->fetchColumn() ?: 0);

        $payload = json_encode([
            'faturaUrl' => $faturaUrl,
            'faturaNo' => $faturaNo,
            'faturaTarihi' => $faturaTarihi,
            'kayitliFaturaTarihi' => $faturaTarihSql,
        ], JSON_UNESCAPED_UNICODE);

        if ($faturaId > 0) {
            $db->prepare(
                'UPDATE isletme_faturalar SET belge_no = ?, fatura_tarihi = ?, tutar = ?, durum = ?, pdf_url = ?, pdf_dosya_yolu = ?, source = ?, raw_json = ?, updated_at = NOW() WHERE id = ?'
            )->execute([
                $belgeNo,
                $faturaTarihSql,
                (float) ($odeme['tutar'] ?? 0),
                'faturalandi',
                $faturaUrl,
                $pdfRel,
                'birfatura',
                $payload,
                $faturaId,
            ]);
        } else {
            $db->prepare(
                'INSERT INTO isletme_faturalar (isletme_id, siparis_no, odeme_id, external_order_id, belge_no, fatura_tarihi, tutar, para_birimi, durum, pdf_url, pdf_dosya_yolu, source, raw_json)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $isletmeId,
                (string) ($odeme['islem_no'] ?? ''),
                $orderId,
                (string) $orderId,
                $belgeNo,
                $faturaTarihSql,
                (float) ($odeme['tutar'] ?? 0),
                'TRY',
                'faturalandi',
                $faturaUrl,
                $pdfRel,
                'birfatura',
                $payload,
            ]);
            $faturaId = (int) $db->lastInsertId();
        }

        $db->prepare("UPDATE odemeler SET bifatura_durum = 'faturalandi' WHERE id = ?")->execute([$orderId]);

        $faturaRow = [
            'id' => $faturaId,
            'belge_no' => $belgeNo,
            'tutar' => (float) ($odeme['tutar'] ?? 0),
        ];
        $mail = gmBifaturaFaturaMailGonder($db, $isletmeId, $faturaRow, $pdfRel);
        if ($mail['ok']) {
            $db->prepare('UPDATE isletme_faturalar SET mail_gonderildi_at = NOW() WHERE id = ?')->execute([$faturaId]);
        }

        return ['ok' => true, 'mesaj' => 'Fatura kaydedildi.' . $pdfUyari . ($mail['ok'] ? ' E-posta gönderildi.' : '')];
    }
}

if (!function_exists('gmBifaturaInvoiceLinkWebhookIsle')) {
    /**
     * Swagger POST /api/invoiceLinkUpdate/
     * @return array{http:int, body:array<string,mixed>|object, log:array{ok:bool,mesaj:string}}
     */
    function gmBifaturaInvoiceLinkWebhookIsle(PDO $db, array $body): array
    {
        $parsed = gmBifaturaInvoiceLinkBodyParse($db, $body);
        $orderId = (int) ($parsed['orderId'] ?? 0);
        $faturaUrl = (string) ($parsed['faturaUrl'] ?? '');
        $faturaNo = (string) ($parsed['faturaNo'] ?? '');
        $faturaTarihi = $parsed['faturaTarihi'] ?? null;

        if ($orderId <= 0) {
            return [
                'http' => 400,
                'body' => ['error' => 'orderId zorunlu.'],
                'log' => ['ok' => false, 'mesaj' => 'Geçersiz orderId.'],
            ];
        }
        if ($faturaUrl === '' || !gmBifaturaFaturaUrlGecerliMi($faturaUrl)) {
            return [
                'http' => 400,
                'body' => ['error' => 'faturaUrl zorunlu.'],
                'log' => ['ok' => false, 'mesaj' => 'Geçersiz faturaUrl.'],
            ];
        }

        $sonuc = gmBifaturaFaturaLinkGuncelle($db, $orderId, $faturaUrl, $faturaNo, $faturaTarihi);
        if (!$sonuc['ok']) {
            return [
                'http' => 400,
                'body' => ['error' => $sonuc['mesaj']],
                'log' => $sonuc,
            ];
        }

        return [
            'http' => 200,
            'body' => (object) [],
            'log' => $sonuc,
        ];
    }
}

if (!function_exists('gmBifaturaWebhookOzet')) {
    /** @return array{bifatura_ip:?string,orders:int,invoice_link:int,auth_fail:int,son_orders:?string} */
    function gmBifaturaWebhookOzet(PDO $db): array
    {
        $bifaturaIp = null;
        $orders = 0;
        $invoiceLink = 0;
        $authFail = 0;
        $sonOrders = null;

        try {
            $rows = $db->query(
                "SELECT endpoint, ip_adresi, COUNT(*) AS c, MAX(created_at) AS son
                 FROM bifatura_webhook_log
                 GROUP BY endpoint, ip_adresi"
            )->fetchAll(PDO::FETCH_ASSOC) ?: [];

            foreach ($rows as $row) {
                $ep = (string) ($row['endpoint'] ?? '');
                $ip = (string) ($row['ip_adresi'] ?? '');
                $c = (int) ($row['c'] ?? 0);
                if ($ep === 'orders' && $c > $orders && $ip !== '' && !str_starts_with($ip, '104.')) {
                    $orders = $c;
                    $bifaturaIp = $ip;
                    $sonOrders = (string) ($row['son'] ?? '');
                }
                if ($ep === 'orders' && $c > $orders) {
                    $orders = $c;
                    if ($sonOrders === null) {
                        $sonOrders = (string) ($row['son'] ?? '');
                    }
                }
                if ($ep === 'invoiceLinkUpdate' && $ip !== '' && !str_starts_with($ip, '104.')) {
                    $invoiceLink += $c;
                }
                if ($ep === 'auth_fail') {
                    $authFail += $c;
                }
            }
        } catch (Throwable $e) {
        }

        return [
            'bifatura_ip' => $bifaturaIp,
            'orders' => $orders,
            'invoice_link' => $invoiceLink,
            'auth_fail' => $authFail,
            'son_orders' => $sonOrders,
        ];
    }
}

if (!function_exists('gmBifaturaAyAraligi')) {
    /** @return array{start:string,end:string,yil:int,ay:int} */
    function gmBifaturaAyAraligi(?int $yil = null, ?int $ay = null): array
    {
        $yil = $yil ?? (int) date('Y');
        $ay = $ay ?? (int) date('n');
        if ($ay < 1 || $ay > 12) {
            $ay = (int) date('n');
        }
        if ($yil < 2000 || $yil > 2100) {
            $yil = (int) date('Y');
        }

        $start = sprintf('%04d-%02d-01', $yil, $ay);
        $end = date('Y-m-t', strtotime($start));

        return ['start' => $start, 'end' => $end, 'yil' => $yil, 'ay' => $ay];
    }
}

if (!function_exists('gmBifaturaAylikFaturalar')) {
    /** @return array<int, array<string, mixed>> */
    function gmBifaturaAylikFaturalar(PDO $db, ?int $yil = null, ?int $ay = null, int $limit = 500): array
    {
        gmBifaturaEnsureSchema($db);
        $aralik = gmBifaturaAyAraligi($yil, $ay);
        $st = $db->prepare(
            "SELECT f.*, i.isletme_adi
             FROM isletme_faturalar f
             LEFT JOIN isletmeler i ON i.id = f.isletme_id
             WHERE f.source = 'birfatura'
               AND " . gmBifaturaFaturaUygunSql('i') . "
               AND (
                    (f.fatura_tarihi IS NOT NULL AND DATE(f.fatura_tarihi) BETWEEN ? AND ?)
                    OR (f.fatura_tarihi IS NULL AND f.durum = 'bekliyor' AND DATE(f.created_at) BETWEEN ? AND ?)
               )
             ORDER BY COALESCE(f.fatura_tarihi, f.created_at) DESC
             LIMIT {$limit}"
        );
        $st->execute([$aralik['start'], $aralik['end'], $aralik['start'], $aralik['end']]);

        return $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
    }
}

if (!function_exists('gmBifaturaAylikOzet')) {
    /** @return array{yil:int,ay:int,toplam:int,faturalandi:int,bekliyor:int,tutar:float,pdf_eksik:int} */
    function gmBifaturaAylikOzet(PDO $db, ?int $yil = null, ?int $ay = null): array
    {
        gmBifaturaEnsureSchema($db);
        $aralik = gmBifaturaAyAraligi($yil, $ay);
        $st = $db->prepare(
            "SELECT
                COUNT(*) AS toplam,
                SUM(CASE WHEN f.durum = 'faturalandi' THEN 1 ELSE 0 END) AS faturalandi,
                SUM(CASE WHEN f.durum = 'bekliyor' THEN 1 ELSE 0 END) AS bekliyor,
                COALESCE(SUM(f.tutar), 0) AS tutar,
                SUM(CASE WHEN f.durum = 'faturalandi' AND (f.pdf_dosya_yolu IS NULL OR f.pdf_dosya_yolu = '') AND f.pdf_url IS NOT NULL AND f.pdf_url != '' THEN 1 ELSE 0 END) AS pdf_eksik
             FROM isletme_faturalar f
             LEFT JOIN isletmeler i ON i.id = f.isletme_id
             WHERE f.source = 'birfatura'
               AND " . gmBifaturaFaturaUygunSql('i') . "
               AND (
                    (f.fatura_tarihi IS NOT NULL AND DATE(f.fatura_tarihi) BETWEEN ? AND ?)
                    OR (f.fatura_tarihi IS NULL AND f.durum = 'bekliyor' AND DATE(f.created_at) BETWEEN ? AND ?)
               )"
        );
        $st->execute([$aralik['start'], $aralik['end'], $aralik['start'], $aralik['end']]);
        $row = $st->fetch(PDO::FETCH_ASSOC) ?: [];

        return [
            'yil' => $aralik['yil'],
            'ay' => $aralik['ay'],
            'toplam' => (int) ($row['toplam'] ?? 0),
            'faturalandi' => (int) ($row['faturalandi'] ?? 0),
            'bekliyor' => (int) ($row['bekliyor'] ?? 0),
            'tutar' => (float) ($row['tutar'] ?? 0),
            'pdf_eksik' => (int) ($row['pdf_eksik'] ?? 0),
        ];
    }
}

if (!function_exists('gmBifaturaBekleyenSiparisler')) {
    /** @return array<int, array<string, mixed>> */
    function gmBifaturaBekleyenSiparisler(PDO $db, int $limit = 200): array
    {
        gmBifaturaEnsureSchema($db);
        $st = $db->prepare(
            "SELECT o.*, i.isletme_adi, p.paket_adi
             FROM odemeler o
             JOIN isletmeler i ON i.id = o.isletme_id
             LEFT JOIN paketler p ON p.id = o.paket_id
             WHERE o.paket_id > 0
               AND " . gmBifaturaFaturaUygunSql('i') . "
               AND " . gmBifaturaOtomatikKuyrukHaricSql('o') . "
               AND COALESCE(o.bifatura_durum, 'bekliyor') = 'bekliyor'
             ORDER BY o.odeme_tarihi DESC
             LIMIT {$limit}"
        );
        $st->execute();

        return $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
    }
}

if (!function_exists('gmBifaturaPdfEksikleriTamamla')) {
    /** @return array{ok:bool, tamamlanan:int, hatali:int, mesaj:string} */
    function gmBifaturaPdfEksikleriTamamla(PDO $db, ?int $yil = null, ?int $ay = null): array
    {
        gmBifaturaEnsureSchema($db);
        $params = [];
        $sql = "SELECT id, isletme_id, belge_no, pdf_url, pdf_dosya_yolu
             FROM isletme_faturalar
             WHERE source = 'birfatura'
               AND durum = 'faturalandi'
               AND pdf_url IS NOT NULL AND pdf_url != ''
               AND (pdf_dosya_yolu IS NULL OR pdf_dosya_yolu = '')";
        if ($yil !== null && $ay !== null) {
            $aralik = gmBifaturaAyAraligi($yil, $ay);
            $sql .= ' AND (
                    (fatura_tarihi IS NOT NULL AND DATE(fatura_tarihi) BETWEEN ? AND ?)
                    OR (fatura_tarihi IS NULL AND DATE(updated_at) BETWEEN ? AND ?)
               )';
            $params = [$aralik['start'], $aralik['end'], $aralik['start'], $aralik['end']];
        }
        $sql .= ' ORDER BY id DESC LIMIT 200';
        $st = $db->prepare($sql);
        $st->execute($params);
        $rows = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $tamamlanan = 0;
        $hatali = 0;
        foreach ($rows as $row) {
            $belgeNo = trim((string) ($row['belge_no'] ?? ''));
            if ($belgeNo === '') {
                $belgeNo = 'BF-' . (int) ($row['id'] ?? 0);
            }
            $pdfRel = gmBifaturaPdfIndirVeKaydet((string) ($row['pdf_url'] ?? ''), (int) ($row['isletme_id'] ?? 0), $belgeNo);
            if ($pdfRel === null) {
                $hatali++;
                continue;
            }
            $db->prepare('UPDATE isletme_faturalar SET pdf_dosya_yolu = ?, updated_at = NOW() WHERE id = ?')
                ->execute([$pdfRel, (int) ($row['id'] ?? 0)]);
            $tamamlanan++;
        }

        return [
            'ok' => true,
            'tamamlanan' => $tamamlanan,
            'hatali' => $hatali,
            'mesaj' => sprintf('%d PDF kaydedildi, %d hata.', $tamamlanan, $hatali),
        ];
    }
}

if (!function_exists('gmBifaturaSenkronCalistir')) {
    /** Günlük bakım: eksik PDF indir, bekleyen özet */
    function gmBifaturaSenkronCalistir(PDO $db): array
    {
        gmBifaturaEnsureSchema($db);
        $ayar = gmBifaturaPlatformAyarGetir($db);
        if ((int) ($ayar['aktif'] ?? 0) !== 1) {
            return ['ok' => false, 'mesaj' => 'BiFatura entegrasyonu pasif.'];
        }

        gmBifaturaPasifIsletmeKuyrukTemizle($db);
        $kuyruk = gmBifaturaKuyrukTamamla($db);
        $pdfEksik = gmBifaturaPdfEksikleriTamamla($db);

        $bekleyen = count(gmBifaturaBekleyenSiparisler($db, 500));
        $buAyOzet = gmBifaturaAylikOzet($db);
        $pdfToplam = (int) ($pdfEksik['tamamlanan'] ?? 0);

        $mesaj = sprintf(
            'Senkron: %d kuyruk, %d PDF indirildi, %d bekleyen sipariş.',
            (int) ($kuyruk['eklenen'] ?? 0),
            $pdfToplam,
            $bekleyen
        );
        if ($bekleyen > 0 && $pdfToplam === 0) {
            $mesaj .= ' BiFatura faturayı kestiğinde PDF otomatik gelmezse Bekleyen sekmesinden manuel içe aktarın.';
        }

        return [
            'ok' => true,
            'bekleyen_siparis' => $bekleyen,
            'bu_ay_fatura' => $buAyOzet,
            'kuyruk' => $kuyruk,
            'pdf_bu_ay' => $pdfEksik,
            'pdf_gecen_ay' => ['tamamlanan' => 0, 'hatali' => 0],
            'mesaj' => $mesaj,
        ];
    }
}

if (!function_exists('gmBifaturaOtomatikKuyrukHaricSql')) {
    /** Teklif ödemeleri admin onayı olmadan BiFatura kuyruğuna düşmesin */
    function gmBifaturaOtomatikKuyrukHaricSql(string $alias = 'o'): string
    {
        $a = preg_replace('/[^a-z_]/', '', strtolower($alias)) ?: 'o';

        return "COALESCE({$a}.odeme_tipi, '') <> 'teklif' AND COALESCE({$a}.bifatura_durum, 'bekliyor') <> 'manuel'";
    }
}

if (!function_exists('gmBifaturaOdemeTeklifMi')) {
    function gmBifaturaOdemeTeklifMi(array $odeme): bool
    {
        return (string) ($odeme['odeme_tipi'] ?? '') === 'teklif';
    }
}

if (!function_exists('gmBifaturaTeklifOtomatikKuyrukTemizle')) {
    /** Mevcut teklif ödemelerini otomatik kuyruktan çıkar */
    function gmBifaturaTeklifOtomatikKuyrukTemizle(PDO $db): void
    {
        try {
            $hasTip = (bool) $db->query("SHOW COLUMNS FROM odemeler LIKE 'odeme_tipi'")->fetch(PDO::FETCH_ASSOC);
            if (!$hasTip) {
                return;
            }
            $db->exec(
                "UPDATE odemeler o
                 SET o.bifatura_durum = 'manuel'
                 WHERE o.odeme_tipi = 'teklif'
                   AND COALESCE(o.bifatura_durum, 'bekliyor') = 'bekliyor'
                   AND NOT EXISTS (
                        SELECT 1 FROM isletme_faturalar f
                        WHERE f.odeme_id = o.id AND f.durum = 'faturalandi'
                   )"
            );
        } catch (Throwable $e) {
            error_log('gmBifaturaTeklifOtomatikKuyrukTemizle: ' . $e->getMessage());
        }
    }
}

if (!function_exists('gmBifaturaTeklifOdemeKaydi')) {
  /** @return array<string, mixed>|null */
    function gmBifaturaTeklifOdemeKaydi(PDO $db, int $teklifId): ?array
    {
        if ($teklifId <= 0) {
            return null;
        }
        if (!function_exists('gmTeklifEnsureSchema')) {
            require_once dirname(__DIR__) . '/panel/app/includes/teklif-helper.php';
        }
        gmTeklifEnsureSchema($db);
        $hasTip = (bool) $db->query("SHOW COLUMNS FROM odemeler LIKE 'odeme_tipi'")->fetch(PDO::FETCH_ASSOC);
        if ($hasTip) {
            $st = $db->prepare(
                "SELECT o.*
                 FROM odemeler o
                 INNER JOIN isletme_teklif_odemeler ito ON ito.islem_no = o.islem_no AND ito.teklif_id = ?
                 WHERE o.odeme_tipi = 'teklif'
                 ORDER BY o.id DESC
                 LIMIT 1"
            );
        } else {
            $st = $db->prepare(
                "SELECT o.*
                 FROM odemeler o
                 INNER JOIN isletme_teklif_odemeler ito ON ito.islem_no = o.islem_no AND ito.teklif_id = ?
                 ORDER BY o.id DESC
                 LIMIT 1"
            );
        }
        $st->execute([$teklifId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);

        return is_array($row) ? $row : null;
    }
}

if (!function_exists('gmBifaturaTeklifFaturaDurumu')) {
    /** @return array{durum:string, odeme_id:int, mesaj:string} */
    function gmBifaturaTeklifFaturaDurumu(PDO $db, int $teklifId): array
    {
        $odeme = gmBifaturaTeklifOdemeKaydi($db, $teklifId);
        if ($odeme === null) {
            return ['durum' => 'yok', 'odeme_id' => 0, 'mesaj' => 'Ödeme kaydı yok'];
        }
        $durum = (string) ($odeme['bifatura_durum'] ?? 'bekliyor');
        $mesajlar = [
            'bekliyor' => 'BiFatura kuyruğunda',
            'manuel' => 'Manuel gönderim bekliyor',
            'faturalandi' => 'Fatura kesildi',
            'haric' => 'Fatura hariç',
            'iptal' => 'Fatura iptal',
        ];

        return [
            'durum' => $durum,
            'odeme_id' => (int) ($odeme['id'] ?? 0),
            'mesaj' => $mesajlar[$durum] ?? $durum,
        ];
    }
}

if (!function_exists('gmBifaturaTeklifKuyrugeAl')) {
    /** @return array{ok:bool, mesaj:string} */
    function gmBifaturaTeklifKuyrugeAl(PDO $db, int $teklifId): array
    {
        gmBifaturaEnsureSchema($db);
        require_once dirname(__DIR__) . '/panel/app/includes/teklif-helper.php';

        $teklif = gmTeklifGetir($db, $teklifId);
        if ($teklif === null) {
            return ['ok' => false, 'mesaj' => 'Teklif bulunamadı.'];
        }
        if ((string) ($teklif['durum'] ?? '') !== 'odendi') {
            return ['ok' => false, 'mesaj' => 'Fatura yalnızca tamamen ödenmiş teklifler için gönderilebilir.'];
        }

        $odeme = gmBifaturaTeklifOdemeKaydi($db, $teklifId);
        if ($odeme === null) {
            return ['ok' => false, 'mesaj' => 'Teklife bağlı ödeme kaydı bulunamadı.'];
        }

        $odemeId = (int) ($odeme['id'] ?? 0);
        $bfDurum = (string) ($odeme['bifatura_durum'] ?? 'bekliyor');
        if ($bfDurum === 'faturalandi') {
            return ['ok' => true, 'mesaj' => 'Bu teklif için fatura zaten kesilmiş.'];
        }
        if ($bfDurum === 'haric') {
            return ['ok' => false, 'mesaj' => 'İşletme BiFatura fatura kesimi dışında.'];
        }
        if ((int) ($odeme['paket_id'] ?? 0) <= 0) {
            return ['ok' => false, 'mesaj' => 'BiFatura için teklife paket bağlantısı gerekir.'];
        }

        $ayar = gmBifaturaPlatformAyarGetir($db);
        if ((int) ($ayar['aktif'] ?? 0) !== 1) {
            return ['ok' => false, 'mesaj' => 'BiFatura entegrasyonu pasif.'];
        }

        gmBifaturaOdemeSonrasiKayit($db, $odemeId, true);

        return [
            'ok' => true,
            'mesaj' => 'Teklif BiFatura kuyruğuna alındı. BiFatura panelinden siparişi çekip faturayı kesebilirsiniz.',
        ];
    }
}

if (!function_exists('gmBifaturaOdemeSonrasiKayit')) {
    /** Paket ödemesi tamamlandığında BiFatura kuyruğuna al */
    function gmBifaturaOdemeSonrasiKayit(PDO $db, int $odemeId, bool $teklifManuel = false): void
    {
        gmBifaturaEnsureSchema($db);
        $ayar = gmBifaturaPlatformAyarGetir($db);
        if ((int) ($ayar['aktif'] ?? 0) !== 1) {
            return;
        }

        $st = $db->prepare('SELECT * FROM odemeler WHERE id = ? LIMIT 1');
        $st->execute([$odemeId]);
        $odeme = $st->fetch(PDO::FETCH_ASSOC);
        if (!$odeme || (int) ($odeme['paket_id'] ?? 0) <= 0) {
            return;
        }

        if (!$teklifManuel && gmBifaturaOdemeTeklifMi($odeme)) {
            $db->prepare("UPDATE odemeler SET bifatura_durum = 'manuel' WHERE id = ?")->execute([$odemeId]);

            return;
        }

        $isletmeId = (int) ($odeme['isletme_id'] ?? 0);
        if (!gmBifaturaIsletmeFaturaKesilir($db, $isletmeId)) {
            $db->prepare("UPDATE odemeler SET bifatura_durum = 'haric' WHERE id = ?")->execute([$odemeId]);

            return;
        }

        $db->prepare("UPDATE odemeler SET bifatura_durum = 'bekliyor' WHERE id = ?")->execute([$odemeId]);

        $chk = $db->prepare('SELECT id FROM isletme_faturalar WHERE odeme_id = ? LIMIT 1');
        $chk->execute([$odemeId]);
        if ($chk->fetchColumn()) {
            return;
        }

        $odemeTarihi = gmBifaturaOdemeFaturaTarihiSql($odeme);

        $db->prepare(
            'INSERT INTO isletme_faturalar (isletme_id, siparis_no, odeme_id, external_order_id, fatura_tarihi, tutar, para_birimi, durum, source)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $isletmeId,
            (string) ($odeme['islem_no'] ?? ''),
            $odemeId,
            (string) $odemeId,
            $odemeTarihi,
            (float) ($odeme['tutar'] ?? 0),
            'TRY',
            'bekliyor',
            'birfatura',
        ]);
    }
}
