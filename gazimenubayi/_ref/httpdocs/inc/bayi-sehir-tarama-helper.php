<?php
declare(strict_types=1);

/**
 * Şehir seç → cafe / restoran / benzeri noktaları arka planda adaya ekler.
 * Kaynak: OpenStreetMap (Overpass) + Google Places (Serper.dev).
 * PageSpeed / Python yok.
 */

$__gmDot = __DIR__ . '/gm-dotenv.php';
if (is_file($__gmDot)) {
    require_once $__gmDot;
}
unset($__gmDot);

if (!function_exists('gmTurkiyeIlleri')) {
    /** @return list<string> */
    function gmTurkiyeIlleri(): array
    {
        return [
            'Adana', 'Adıyaman', 'Afyonkarahisar', 'Ağrı', 'Amasya', 'Ankara', 'Antalya', 'Artvin',
            'Aydın', 'Balıkesir', 'Bilecik', 'Bingöl', 'Bitlis', 'Bolu', 'Burdur', 'Bursa',
            'Çanakkale', 'Çankırı', 'Çorum', 'Denizli', 'Diyarbakır', 'Edirne', 'Elazığ', 'Erzincan',
            'Erzurum', 'Eskişehir', 'Gaziantep', 'Giresun', 'Gümüşhane', 'Hakkari', 'Hatay', 'Isparta',
            'Mersin', 'İstanbul', 'İzmir', 'Kars', 'Kastamonu', 'Kayseri', 'Kırklareli', 'Kırşehir',
            'Kocaeli', 'Konya', 'Kütahya', 'Malatya', 'Manisa', 'Kahramanmaraş', 'Mardin', 'Muğla',
            'Muş', 'Nevşehir', 'Niğde', 'Ordu', 'Rize', 'Sakarya', 'Samsun', 'Siirt',
            'Sinop', 'Sivas', 'Tekirdağ', 'Tokat', 'Trabzon', 'Tunceli', 'Şanlıurfa', 'Uşak',
            'Van', 'Yozgat', 'Zonguldak', 'Aksaray', 'Bayburt', 'Karaman', 'Kırıkkale', 'Batman',
            'Şırnak', 'Bartın', 'Ardahan', 'Iğdır', 'Yalova', 'Karabük', 'Kilis', 'Osmaniye', 'Düzce',
        ];
    }
}

if (!function_exists('gmBayiSehirTaramaSorgular')) {
    /**
     * OSM etiket + isim desenleri.
     * Not: amenity/shop etiketi olan yerlerin adında "cafe/restaurant" geçmesi gerekmez.
     * İsim sorguları, etiketi eksik ama adında yemek/kahve geçen POI’leri yakalar.
     *
     * @return list<array{etiket:string,ql:string}>
     */
    function gmBayiSehirTaramaSorgular(): array
    {
        // Overpass case-insensitive: "…",i
        $isimKahve = 'cafe|café|kafe|kahve|coffee|espresso|starbucks|nero|gloria|coffe';
        $isimYemek = 'restaurant|restoran|lokanta|a[sş]evi|sofra|ocakba[sş][iı]|meyhane|bistro|brasserie|buffet|büfe';
        $isimTr = 'kebap|kebab|d[oö]ner|pide|lahmacun|[cç]i[gğ]k[oö]fte|k[oö]fte|mant[iı]|[cç]orba|pide|lahmacun|ci[gğ]er|kokore[cç]|midye|balık|balik|steak|grill|pizza|burger|waffle|pastane|tatlı|tatli|baklava|börek|borek|simit|tost|çiğ|cig';

        return [
            // --- Etiket bazlı (adında cafe/restaurant geçmese de gelir) ---
            ['etiket' => 'Restoran', 'ql' => 'nwr["amenity"="restaurant"]'],
            ['etiket' => 'Kafe', 'ql' => 'nwr["amenity"="cafe"]'],
            ['etiket' => 'Fast food', 'ql' => 'nwr["amenity"="fast_food"]'],
            ['etiket' => 'Bar / pub', 'ql' => 'nwr["amenity"~"^(bar|pub|biergarten)$"]'],
            ['etiket' => 'Yemek alanı', 'ql' => 'nwr["amenity"~"^(food_court|ice_cream|canteen)$"]'],
            ['etiket' => 'Fırın / kahve dükkanı', 'ql' => 'nwr["shop"~"^(bakery|pastry|coffee|tea|confectionery|chocolate|ice_cream)$"]'],
            ['etiket' => 'Cuisine etiketi', 'ql' => 'nwr["cuisine"]'],
            ['etiket' => 'Otel / pansiyon', 'ql' => 'nwr["tourism"~"^(hotel|guest_house|motel|hostel|chalet)$"]'],
            // --- İsim desenleri: etiketsiz ama adından yemek/kahve belli olanlar ---
            ['etiket' => 'İsim: kahve/cafe', 'ql' => 'nwr["name"~"(' . $isimKahve . ')",i]'],
            ['etiket' => 'İsim: restoran/lokanta', 'ql' => 'nwr["name"~"(' . $isimYemek . ')",i]'],
            ['etiket' => 'İsim: kebap/pide/pizza…', 'ql' => 'nwr["name"~"(' . $isimTr . ')",i]'],
            // Alternatif isim alanları (name:tr, brand, operator)
            ['etiket' => 'Marka / name:tr', 'ql' => 'nwr["name:tr"~"(' . $isimKahve . '|' . $isimYemek . ')",i]'],
            ['etiket' => 'Brand', 'ql' => 'nwr["brand"~"(' . $isimKahve . '|pizza|burger|kebap|döner|doner)",i]'],
        ];
    }
}

if (!function_exists('gmBayiSerperApiKey')) {
    function gmBayiSerperApiKey(): string
    {
        if (function_exists('gm_env_string')) {
            return trim(gm_env_string('GM_SERPER_API_KEY', ''));
        }

        return trim((string) (getenv('GM_SERPER_API_KEY') ?: ($_ENV['GM_SERPER_API_KEY'] ?? '')));
    }
}

if (!function_exists('gmBayiSehirTaramaSerperSektorler')) {
    /**
     * Google Places (Serper) arama kelimeleri — yeme-içme / konaklama odaklı.
     *
     * @return list<string>
     */
    function gmBayiSehirTaramaSerperSektorler(): array
    {
        if (gmBayiSerperApiKey() === '') {
            return [];
        }

        return [
            'kafe',
            'cafe',
            'kahve',
            'coffee',
            'restoran',
            'restaurant',
            'lokanta',
            'kebap',
            'pide',
            'pizza',
            'burger',
            'döner',
            'fast food',
            'pastane',
            'çay bahçesi',
            'meyhane',
            'balık restoran',
            'ocakbaşı',
            'brunch',
            'otel',
        ];
    }
}

if (!function_exists('gmBayiSehirTaramaToplamAdim')) {
    function gmBayiSehirTaramaToplamAdim(): int
    {
        return count(gmBayiSehirTaramaSorgular()) + count(gmBayiSehirTaramaSerperSektorler());
    }
}

if (!function_exists('gmBayiSerperPlaces')) {
    /**
     * @return array{ok:bool,noktalar:list<array<string,mixed>>,hata:string}
     */
    function gmBayiSerperPlaces(string $query): array
    {
        $key = gmBayiSerperApiKey();
        if ($key === '') {
            return ['ok' => false, 'noktalar' => [], 'hata' => 'Serper API anahtarı yok.'];
        }
        $payload = json_encode(
            ['q' => $query, 'gl' => 'tr', 'hl' => 'tr'],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
        );
        if ($payload === false) {
            return ['ok' => false, 'noktalar' => [], 'hata' => 'JSON oluşturulamadı.'];
        }
        $res = gmBayiHttpJson('https://google.serper.dev/places', $payload, [
            'Content-Type: application/json',
            'X-API-KEY: ' . $key,
        ], 40);
        if (empty($res['ok']) || !is_array($res['json'])) {
            $hata = trim((string) ($res['hata'] ?? ''));
            if ($hata === '') {
                $hata = 'HTTP ' . (int) ($res['status'] ?? 0);
            }

            return ['ok' => false, 'noktalar' => [], 'hata' => 'Serper: ' . $hata];
        }
        $places = is_array($res['json']['places'] ?? null) ? $res['json']['places'] : [];
        $out = [];
        foreach ($places as $p) {
            if (!is_array($p)) {
                continue;
            }
            $ad = trim((string) ($p['title'] ?? ''));
            if ($ad === '') {
                continue;
            }
            $tel = trim((string) ($p['phoneNumber'] ?? ''));
            if ($tel === '' || strcasecmp($tel, 'Telefon Yok') === 0) {
                $tel = '';
            }
            $adres = trim((string) ($p['address'] ?? ''));
            $lat = $p['latitude'] ?? null;
            $lng = $p['longitude'] ?? null;
            $cid = trim((string) ($p['cid'] ?? ''));
            $place = $cid !== ''
                ? ('serper:' . $cid)
                : ('serper:' . substr(sha1(mb_strtolower($ad . '|' . $adres, 'UTF-8')), 0, 24));
            $kat = trim((string) ($p['category'] ?? 'serper'));
            $out[] = [
                'isletme_adi' => mb_substr($ad, 0, 190),
                'telefon' => $tel !== '' ? mb_substr($tel, 0, 32) : null,
                'adres' => $adres !== '' ? $adres : null,
                'ilce' => null,
                'enlem' => is_numeric($lat) ? (float) $lat : null,
                'boylam' => is_numeric($lng) ? (float) $lng : null,
                'place_id' => $place,
                'maps_url' => ($lat && $lng)
                    ? ('https://www.google.com/maps/search/?api=1&query=' . rawurlencode($lat . ',' . $lng))
                    : ($cid !== '' ? ('https://www.google.com/maps?cid=' . rawurlencode($cid)) : null),
                'kategori' => $kat !== '' ? mb_substr($kat, 0, 80) : 'serper',
            ];
        }

        return ['ok' => true, 'noktalar' => $out, 'hata' => ''];
    }
}

if (!function_exists('gmBayiSehirTaramaSchemaEnsure')) {
    function gmBayiSehirTaramaSchemaEnsure(PDO $bayidb): void
    {
        static $done = false;
        if ($done) {
            return;
        }
        $done = true;
        if (function_exists('gmBayiSahaSchemaEnsure')) {
            gmBayiSahaSchemaEnsure($bayidb);
        }
        $bayidb->exec(
            "CREATE TABLE IF NOT EXISTS bayi_sehir_taramalar (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                bayi_id INT UNSIGNED NOT NULL,
                sehir VARCHAR(80) NOT NULL,
                durum VARCHAR(20) NOT NULL DEFAULT 'kuyruk',
                adim SMALLINT NOT NULL DEFAULT 0,
                area_id BIGINT DEFAULT NULL,
                bulunan INT UNSIGNED NOT NULL DEFAULT 0,
                eklenen INT UNSIGNED NOT NULL DEFAULT 0,
                retry_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
                mesaj VARCHAR(255) DEFAULT NULL,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL,
                PRIMARY KEY (id),
                KEY idx_bayi_durum (bayi_id, durum)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );
        try {
            $bayidb->query('SELECT retry_count FROM bayi_sehir_taramalar LIMIT 1');
        } catch (Throwable $e) {
            try {
                $bayidb->exec(
                    'ALTER TABLE bayi_sehir_taramalar
                     ADD COLUMN retry_count SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER eklenen'
                );
            } catch (Throwable $e2) {
                // ignore
            }
        }
    }
}

if (!function_exists('gmBayiSehirNorm')) {
    function gmBayiSehirNorm(string $sehir): string
    {
        $sehir = trim($sehir);
        foreach (gmTurkiyeIlleri() as $il) {
            if (mb_strtolower($il, 'UTF-8') === mb_strtolower($sehir, 'UTF-8')) {
                return $il;
            }
        }

        return '';
    }
}

if (!function_exists('gmBayiHttpJson')) {
    /**
     * @param array<string,string> $headers
     * @return array{ok:bool,status:int,json:?array,raw:string,hata:string}
     */
    function gmBayiHttpJson(
        string $url,
        ?string $body = null,
        array $headers = [],
        int $timeout = 75,
        int $connectTimeout = 12
    ): array {
        $hdr = array_merge([
            'User-Agent: GaziMenu-Saha/1.0 (https://gazimenu.com.tr; saha@gazimenu.com.tr)',
            'Accept: application/json',
        ], $headers);
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_CONNECTTIMEOUT => max(3, $connectTimeout),
                CURLOPT_TIMEOUT => max($connectTimeout + 1, $timeout),
                CURLOPT_HTTPHEADER => $hdr,
                CURLOPT_FOLLOWLOCATION => true,
            ]);
            if ($body !== null) {
                curl_setopt($ch, CURLOPT_POST, true);
                curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
            }
            $raw = (string) curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $err = (string) curl_error($ch);
            curl_close($ch);
            $json = json_decode($raw, true);

            return [
                'ok' => $status >= 200 && $status < 300 && is_array($json),
                'status' => $status,
                'json' => is_array($json) ? $json : null,
                'raw' => $raw,
                'hata' => $err,
            ];
        }
        $opts = [
            'http' => [
                'method' => $body !== null ? 'POST' : 'GET',
                'header' => implode("\r\n", $hdr),
                'timeout' => $timeout,
                'content' => $body ?? '',
                'ignore_errors' => true,
            ],
        ];
        $raw = (string) @file_get_contents($url, false, stream_context_create($opts));
        $json = json_decode($raw, true);

        return [
            'ok' => is_array($json),
            'status' => 0,
            'json' => is_array($json) ? $json : null,
            'raw' => $raw,
            'hata' => $raw === '' ? 'boş yanıt' : '',
        ];
    }
}

if (!function_exists('gmBayiSehirAreaIdBul')) {
    function gmBayiSehirAreaIdBul(string $sehir): int
    {
        $q = rawurlencode($sehir . ', Türkiye');
        $url = 'https://nominatim.openstreetmap.org/search?q=' . $q
            . '&format=json&limit=5&countrycodes=tr&featuretype=state';
        $res = gmBayiHttpJson($url, null, [], 25);
        $liste = is_array($res['json'] ?? null) ? $res['json'] : [];
        foreach ($liste as $row) {
            if (!is_array($row)) {
                continue;
            }
            $cls = (string) ($row['class'] ?? '');
            $typ = (string) ($row['type'] ?? '');
            $osmType = strtolower((string) ($row['osm_type'] ?? ''));
            $osmId = (int) ($row['osm_id'] ?? 0);
            if ($osmId <= 0 || $osmType !== 'relation') {
                continue;
            }
            if ($cls === 'boundary' || $typ === 'administrative' || $typ === 'state') {
                return 3600000000 + $osmId;
            }
        }
        foreach ($liste as $row) {
            if (!is_array($row)) {
                continue;
            }
            $osmType = strtolower((string) ($row['osm_type'] ?? ''));
            $osmId = (int) ($row['osm_id'] ?? 0);
            if ($osmId > 0 && $osmType === 'relation') {
                return 3600000000 + $osmId;
            }
        }

        return 0;
    }
}

if (!function_exists('gmBayiOverpassSorgula')) {
    /**
     * @return array{ok:bool,noktalar:list<array<string,mixed>>,hata:string}
     */
    function gmBayiOverpassSorgula(int $areaId, string $ql): array
    {
        // Büyük illerde (Kayseri vb.) sorgu uzun sürebilir; connect timeout’u yüksek tut.
        $q = '[out:json][timeout:45];' . "\n"
            . 'area(' . $areaId . ')->.a;' . "\n"
            . '(' . $ql . '(area.a););' . "\n"
            . 'out center tags;';
        $endpoints = [
            'https://lz4.overpass-api.de/api/interpreter',
            'https://z.overpass-api.de/api/interpreter',
            'https://overpass.kumi.systems/api/interpreter',
            'https://overpass-api.de/api/interpreter',
            'https://overpass.openstreetmap.ru/cgi/interpreter',
        ];
        $offset = (int) (microtime(true) * 1000) % count($endpoints);
        if ($offset > 0) {
            $endpoints = array_merge(array_slice($endpoints, $offset), array_slice($endpoints, 0, $offset));
        }

        $son = ['ok' => false, 'json' => null, 'hata' => '', 'status' => 0];
        $sonHata = '';
        foreach ($endpoints as $ep) {
            $son = gmBayiHttpJson(
                $ep,
                'data=' . rawurlencode($q),
                ['Content-Type: application/x-www-form-urlencoded'],
                55,
                25
            );
            if (!empty($son['ok'])) {
                break;
            }
            $sonHata = trim((string) ($son['hata'] ?? ''));
            if ($sonHata === '') {
                $sonHata = 'HTTP ' . (int) ($son['status'] ?? 0);
            }
            // Connect timeout’ta GET deneme — zaman kaybı; sonraki mirror’a geç
            if (stripos($sonHata, 'timed out') !== false || stripos($sonHata, 'timeout') !== false) {
                usleep(250000);
                continue;
            }
            $getUrl = $ep . (str_contains($ep, '?') ? '&' : '?') . 'data=' . rawurlencode($q);
            $son = gmBayiHttpJson($getUrl, null, [], 55, 25);
            if (!empty($son['ok'])) {
                break;
            }
            $sonHata = trim((string) ($son['hata'] ?? ''));
            if ($sonHata === '') {
                $sonHata = 'HTTP ' . (int) ($son['status'] ?? 0);
            }
            usleep(250000);
        }
        if (empty($son['ok'])) {
            return [
                'ok' => false,
                'noktalar' => [],
                'hata' => 'Overpass yanıt vermedi (' . ($sonHata !== '' ? $sonHata : 'bilinmeyen') . ').',
            ];
        }
        $els = is_array($son['json']['elements'] ?? null) ? $son['json']['elements'] : [];
        $out = [];
        foreach ($els as $el) {
            if (!is_array($el)) {
                continue;
            }
            $tags = is_array($el['tags'] ?? null) ? $el['tags'] : [];
            $ad = trim((string) ($tags['name:tr'] ?? $tags['name'] ?? $tags['brand'] ?? $tags['operator'] ?? $tags['name:en'] ?? ''));
            if ($ad === '') {
                continue;
            }
            $lat = $el['lat'] ?? ($el['center']['lat'] ?? null);
            $lng = $el['lon'] ?? ($el['center']['lon'] ?? null);
            $tel = trim((string) ($tags['phone'] ?? $tags['contact:phone'] ?? $tags['mobile'] ?? ''));
            $parcalar = array_filter([
                trim((string) ($tags['addr:street'] ?? '')),
                trim((string) ($tags['addr:housenumber'] ?? '')),
                trim((string) ($tags['addr:suburb'] ?? $tags['addr:district'] ?? '')),
                trim((string) ($tags['addr:city'] ?? '')),
            ]);
            $adres = trim((string) ($tags['addr:full'] ?? ''));
            if ($adres === '' && $parcalar !== []) {
                $adres = implode(' ', $parcalar);
            }
            $osmType = (string) ($el['type'] ?? 'node');
            $osmId = (int) ($el['id'] ?? 0);
            $place = $osmId > 0 ? ('osm:' . $osmType . '/' . $osmId) : '';
            $kat = (string) ($tags['amenity'] ?? $tags['shop'] ?? $tags['tourism'] ?? '');
            if ($kat === '' && trim((string) ($tags['cuisine'] ?? '')) !== '') {
                $kat = 'cuisine:' . mb_substr(trim((string) $tags['cuisine']), 0, 40);
            }
            if ($kat === '' && trim((string) ($tags['brand'] ?? '')) !== '') {
                $kat = 'brand';
            }
            if ($kat === '') {
                $kat = 'poi';
            }
            $out[] = [
                'isletme_adi' => mb_substr($ad, 0, 190),
                'telefon' => $tel !== '' ? mb_substr($tel, 0, 32) : null,
                'adres' => $adres !== '' ? $adres : null,
                'ilce' => trim((string) ($tags['addr:district'] ?? $tags['addr:suburb'] ?? $tags['addr:county'] ?? '')) ?: null,
                'enlem' => is_numeric($lat) ? (float) $lat : null,
                'boylam' => is_numeric($lng) ? (float) $lng : null,
                'place_id' => $place !== '' ? $place : null,
                'maps_url' => ($lat && $lng)
                    ? ('https://www.google.com/maps/search/?api=1&query=' . rawurlencode((string) $lat . ',' . (string) $lng))
                    : null,
                'kategori' => $kat !== '' ? $kat : null,
            ];
        }

        return ['ok' => true, 'noktalar' => $out, 'hata' => ''];
    }
}

if (!function_exists('gmBayiSehirTaramaNoktaIsle')) {
    /** @param list<array<string,mixed>> $noktalar */
    function gmBayiSehirTaramaNoktaIsle(
        PDO $bayidb,
        int $bayiId,
        string $sehir,
        array $noktalar,
        string $kaynak = 'overpass'
    ): array {
        $bulunan = count($noktalar);
        $eklenen = 0;
        foreach ($noktalar as $n) {
            $n['il'] = $sehir;
            if (function_exists('gmBayiSahaHavuzUpsert')) {
                gmBayiSahaHavuzUpsert($bayidb, $n, $kaynak);
            }
        }
        if (function_exists('gmBayiSahaBolgesiniAdayaAl')) {
            $eklenen = gmBayiSahaBolgesiniAdayaAl($bayidb, $bayiId, $sehir, '');
        }

        return ['bulunan' => $bulunan, 'eklenen' => $eklenen];
    }
}

if (!function_exists('gmBayiSehirTaramaSatir')) {
    /** @return array<string,mixed>|null */
    function gmBayiSehirTaramaSatir(PDO $bayidb, int $bayiId, int $id = 0): ?array
    {
        gmBayiSehirTaramaSchemaEnsure($bayidb);
        if ($id > 0) {
            $st = $bayidb->prepare('SELECT * FROM bayi_sehir_taramalar WHERE id = ? AND bayi_id = ? LIMIT 1');
            $st->execute([$id, $bayiId]);
        } else {
            $st = $bayidb->prepare(
                'SELECT * FROM bayi_sehir_taramalar WHERE bayi_id = ? ORDER BY id DESC LIMIT 1'
            );
            $st->execute([$bayiId]);
        }
        $row = $st->fetch(PDO::FETCH_ASSOC);

        return is_array($row) ? $row : null;
    }
}

if (!function_exists('gmBayiSehirTaramaApiSatir')) {
    /** @param array<string,mixed> $row */
    function gmBayiSehirTaramaApiSatir(array $row): array
    {
        $toplamAdim = gmBayiSehirTaramaToplamAdim();
        $adim = (int) ($row['adim'] ?? 0);

        return [
            'id' => (int) ($row['id'] ?? 0),
            'sehir' => (string) ($row['sehir'] ?? ''),
            'durum' => (string) ($row['durum'] ?? ''),
            'adim' => $adim,
            'toplam_adim' => $toplamAdim,
            'bulunan' => (int) ($row['bulunan'] ?? 0),
            'eklenen' => (int) ($row['eklenen'] ?? 0),
            'mesaj' => (string) ($row['mesaj'] ?? ''),
            'calisiyor' => in_array((string) ($row['durum'] ?? ''), ['kuyruk', 'calisiyor'], true),
            'serper' => gmBayiSerperApiKey() !== '',
        ];
    }
}

if (!function_exists('gmBayiSehirTaramaBaslat')) {
    /**
     * @return array{ok:bool,mesaj:string,is?:array}
     */
    function gmBayiSehirTaramaBaslat(PDO $bayidb, int $bayiId, string $sehirHam): array
    {
        gmBayiSehirTaramaSchemaEnsure($bayidb);
        $sehir = gmBayiSehirNorm($sehirHam);
        if ($bayiId <= 0 || $sehir === '') {
            return ['ok' => false, 'mesaj' => 'Geçerli bir il seçin.'];
        }
        $aktif = $bayidb->prepare(
            "SELECT * FROM bayi_sehir_taramalar
             WHERE bayi_id = ? AND durum IN ('kuyruk','calisiyor')
             ORDER BY id DESC LIMIT 1"
        );
        $aktif->execute([$bayiId]);
        $var = $aktif->fetch(PDO::FETCH_ASSOC);
        if (is_array($var)) {
            return [
                'ok' => true,
                'mesaj' => (string) ($var['sehir'] ?? $sehir) . ' taraması zaten sürüyor. Aday listesi arka planda doluyor.',
                'is' => gmBayiSehirTaramaApiSatir($var),
            ];
        }
        $bayidb->prepare(
            "INSERT INTO bayi_sehir_taramalar (bayi_id, sehir, durum, adim, bulunan, eklenen, mesaj, created_at, updated_at)
             VALUES (?, ?, 'kuyruk', 0, 0, 0, 'Sıraya alındı', NOW(), NOW())"
        )->execute([$bayiId, $sehir]);
        $id = (int) $bayidb->lastInsertId();
        $row = gmBayiSehirTaramaSatir($bayidb, $bayiId, $id);
        $GLOBALS['gm_sehir_tarama_hemen'] = true;

        return [
            'ok' => true,
            'mesaj' => $sehir . ' taraması başladı'
                . (gmBayiSerperApiKey() !== '' ? ' (harita + Google Places)' : '')
                . '. Sayfada beklemeyin; adaylar arka planda dolacak.',
            'is' => $row ? gmBayiSehirTaramaApiSatir($row) : null,
        ];
    }
}

if (!function_exists('gmBayiSehirTaramaAdimCalistir')) {
    function gmBayiSehirTaramaAdimCalistir(PDO $bayidb, int $maxIs = 2): int
    {
        gmBayiSehirTaramaSchemaEnsure($bayidb);
        if (function_exists('gmBayiSahaSchemaEnsure')) {
            gmBayiSahaSchemaEnsure($bayidb);
        }
        @set_time_limit(120);
        $st = $bayidb->query(
            "SELECT * FROM bayi_sehir_taramalar
             WHERE durum IN ('kuyruk','calisiyor')
             ORDER BY id ASC LIMIT 4"
        );
        $isler = $st ? ($st->fetchAll(PDO::FETCH_ASSOC) ?: []) : [];
        $yapilan = 0;
        $osmSorgular = gmBayiSehirTaramaSorgular();
        $serperSektor = gmBayiSehirTaramaSerperSektorler();
        $osmCount = count($osmSorgular);
        $toplamAdim = $osmCount + count($serperSektor);

        $bitirIs = static function (
            PDO $bayidb,
            int $id,
            int $bayiId,
            string $sehir,
            int $eklenen,
            string $mesaj
        ): void {
            $bayidb->prepare("UPDATE bayi_sehir_taramalar SET durum='bitti', mesaj=?, updated_at=NOW() WHERE id=?")
                ->execute([$mesaj, $id]);
            if (function_exists('gmBayiBildirimEkle')) {
                gmBayiBildirimEkle(
                    $bayidb,
                    $bayiId,
                    'sehir_tarama',
                    $sehir . ' taraması bitti',
                    $eklenen . ' aday listede.',
                    'adaylar',
                    0
                );
            }
        };

        foreach ($isler as $is) {
            if ($yapilan >= $maxIs) {
                break;
            }
            $id = (int) ($is['id'] ?? 0);
            $bayiId = (int) ($is['bayi_id'] ?? 0);
            $sehir = (string) ($is['sehir'] ?? '');
            $adim = (int) ($is['adim'] ?? 0);
            $areaId = (int) ($is['area_id'] ?? 0);
            $oncekiEklenen = (int) ($is['eklenen'] ?? 0);
            $retry = (int) ($is['retry_count'] ?? 0);
            try {
                $bayidb->prepare("UPDATE bayi_sehir_taramalar SET durum='calisiyor', updated_at=NOW() WHERE id=?")
                    ->execute([$id]);

                // Alan bul (OSM için). Serper varsa Nominatim başarısız olsa da devam.
                if ($areaId === 0) {
                    $areaId = gmBayiSehirAreaIdBul($sehir);
                    if ($areaId <= 0) {
                        if ($serperSektor !== []) {
                            $bayidb->prepare(
                                'UPDATE bayi_sehir_taramalar
                                 SET area_id=-1, adim=?, mesaj=?, updated_at=NOW() WHERE id=?'
                            )->execute([
                                $osmCount,
                                'OSM alan yok; Google Places taramasına geçildi.',
                                $id,
                            ]);
                        } else {
                            $bayidb->prepare(
                                "UPDATE bayi_sehir_taramalar SET durum='hata', mesaj=?, updated_at=NOW() WHERE id=?"
                            )->execute(['Şehir haritada bulunamadı.', $id]);
                        }
                        $yapilan++;
                        continue;
                    }
                    $bayidb->prepare(
                        'UPDATE bayi_sehir_taramalar SET area_id=?, mesaj=?, updated_at=NOW() WHERE id=?'
                    )->execute([$areaId, 'Harita alanı bulundu, işletmeler çekiliyor…', $id]);
                    $yapilan++;
                    continue;
                }

                if ($adim >= $toplamAdim) {
                    $bitirIs($bayidb, $id, $bayiId, $sehir, $oncekiEklenen, 'Tarama bitti.');
                    $yapilan++;
                    continue;
                }

                // --- OSM adımları ---
                if ($adim < $osmCount) {
                    if ($areaId < 0) {
                        // OSM atlandı
                        $bayidb->prepare(
                            'UPDATE bayi_sehir_taramalar SET adim=?, retry_count=0, mesaj=?, updated_at=NOW() WHERE id=?'
                        )->execute([$osmCount, 'OSM atlandı, Google taraması…', $id]);
                        $yapilan++;
                        continue;
                    }
                    $sorgu = $osmSorgular[$adim];
                    $ov = gmBayiOverpassSorgula($areaId, (string) $sorgu['ql']);
                    if (empty($ov['ok'])) {
                        $retry++;
                        if ($retry >= 4) {
                            $yeniAdim = $adim + 1;
                            $bitti = $yeniAdim >= $toplamAdim;
                            if ($bitti) {
                                $bitirIs(
                                    $bayidb,
                                    $id,
                                    $bayiId,
                                    $sehir,
                                    $oncekiEklenen,
                                    $sorgu['etiket'] . ' atlandı; tarama bitti.'
                                );
                            } else {
                                $bayidb->prepare(
                                    'UPDATE bayi_sehir_taramalar
                                     SET adim=?, retry_count=0, durum=?, mesaj=?, updated_at=NOW() WHERE id=?'
                                )->execute([
                                    $yeniAdim,
                                    'calisiyor',
                                    $sorgu['etiket'] . ' atlandı (harita servisi yanıt vermedi).',
                                    $id,
                                ]);
                            }
                        } else {
                            $bayidb->prepare(
                                'UPDATE bayi_sehir_taramalar SET retry_count=?, mesaj=?, updated_at=NOW() WHERE id=?'
                            )->execute([
                                $retry,
                                mb_substr('Bekleniyor (' . $retry . '/4): ' . (string) ($ov['hata'] ?? ''), 0, 240),
                                $id,
                            ]);
                        }
                        $yapilan++;
                        continue;
                    }
                    $istat = gmBayiSehirTaramaNoktaIsle(
                        $bayidb,
                        $bayiId,
                        $sehir,
                        $ov['noktalar'],
                        'overpass'
                    );
                    $yeniAdim = $adim + 1;
                    $toplamEklenen = $oncekiEklenen + (int) $istat['eklenen'];
                    $bitti = $yeniAdim >= $toplamAdim;
                    $mesaj = $sorgu['etiket'] . ': ' . (int) $istat['bulunan'] . ' nokta, +'
                        . (int) $istat['eklenen'] . ' aday.';
                    if ($bitti) {
                        $bayidb->prepare(
                            'UPDATE bayi_sehir_taramalar
                             SET adim=?, bulunan=bulunan+?, eklenen=?, retry_count=0, updated_at=NOW() WHERE id=?'
                        )->execute([$yeniAdim, (int) $istat['bulunan'], $toplamEklenen, $id]);
                        $bitirIs($bayidb, $id, $bayiId, $sehir, $toplamEklenen, $mesaj);
                    } else {
                        $bayidb->prepare(
                            'UPDATE bayi_sehir_taramalar
                             SET adim=?, bulunan=bulunan+?, eklenen=?, retry_count=0, durum=?, mesaj=?, updated_at=NOW()
                             WHERE id=?'
                        )->execute([
                            $yeniAdim,
                            (int) $istat['bulunan'],
                            $toplamEklenen,
                            'calisiyor',
                            $mesaj,
                            $id,
                        ]);
                    }
                    $yapilan++;
                    continue;
                }

                // --- Serper (Google Places) adımları ---
                $si = $adim - $osmCount;
                $sektor = (string) ($serperSektor[$si] ?? '');
                if ($sektor === '') {
                    $bitirIs($bayidb, $id, $bayiId, $sehir, $oncekiEklenen, 'Tarama bitti.');
                    $yapilan++;
                    continue;
                }
                $q = $sehir . ' ' . $sektor;
                $sv = gmBayiSerperPlaces($q);
                if (empty($sv['ok'])) {
                    $retry++;
                    if ($retry >= 4) {
                        $yeniAdim = $adim + 1;
                        $bitti = $yeniAdim >= $toplamAdim;
                        if ($bitti) {
                            $bitirIs(
                                $bayidb,
                                $id,
                                $bayiId,
                                $sehir,
                                $oncekiEklenen,
                                'Google:' . $sektor . ' atlandı; tarama bitti.'
                            );
                        } else {
                            $bayidb->prepare(
                                'UPDATE bayi_sehir_taramalar
                                 SET adim=?, retry_count=0, durum=?, mesaj=?, updated_at=NOW() WHERE id=?'
                            )->execute([
                                $yeniAdim,
                                'calisiyor',
                                'Google:' . $sektor . ' atlandı.',
                                $id,
                            ]);
                        }
                    } else {
                        $bayidb->prepare(
                            'UPDATE bayi_sehir_taramalar SET retry_count=?, mesaj=?, updated_at=NOW() WHERE id=?'
                        )->execute([
                            $retry,
                            mb_substr('Google bekleniyor (' . $retry . '/4): ' . (string) ($sv['hata'] ?? ''), 0, 240),
                            $id,
                        ]);
                    }
                    $yapilan++;
                    continue;
                }
                $istat = gmBayiSehirTaramaNoktaIsle(
                    $bayidb,
                    $bayiId,
                    $sehir,
                    $sv['noktalar'],
                    'serper'
                );
                $yeniAdim = $adim + 1;
                $toplamEklenen = $oncekiEklenen + (int) $istat['eklenen'];
                $mesaj = 'Google:' . $sektor . ' → ' . (int) $istat['bulunan'] . ' nokta, +'
                    . (int) $istat['eklenen'] . ' aday.';
                $bitti = $yeniAdim >= $toplamAdim;
                if ($bitti) {
                    $bayidb->prepare(
                        'UPDATE bayi_sehir_taramalar
                         SET adim=?, bulunan=bulunan+?, eklenen=?, retry_count=0, updated_at=NOW() WHERE id=?'
                    )->execute([$yeniAdim, (int) $istat['bulunan'], $toplamEklenen, $id]);
                    $bitirIs($bayidb, $id, $bayiId, $sehir, $toplamEklenen, $mesaj);
                } else {
                    $bayidb->prepare(
                        'UPDATE bayi_sehir_taramalar
                         SET adim=?, bulunan=bulunan+?, eklenen=?, retry_count=0, durum=?, mesaj=?, updated_at=NOW()
                         WHERE id=?'
                    )->execute([
                        $yeniAdim,
                        (int) $istat['bulunan'],
                        $toplamEklenen,
                        'calisiyor',
                        $mesaj,
                        $id,
                    ]);
                }
                $yapilan++;
            } catch (Throwable $e) {
                error_log('sehir tarama: ' . $e->getMessage());
                $bayidb->prepare(
                    "UPDATE bayi_sehir_taramalar SET mesaj=?, updated_at=NOW() WHERE id=?"
                )->execute([
                    mb_substr('Geçici hata: ' . $e->getMessage(), 0, 240),
                    $id,
                ]);
                $yapilan++;
            }
        }

        return $yapilan;
    }
}

if (!function_exists('gmBayiSehirTaramaYanitSonrasi')) {
    /** HTTP yanıtı gönderildikten sonra 1 adım çalıştır (cron’a kalmadan hızlandırır). */
    function gmBayiSehirTaramaYanitSonrasi(PDO $bayidb): void
    {
        if (empty($GLOBALS['gm_sehir_tarama_hemen'])) {
            return;
        }
        $GLOBALS['gm_sehir_tarama_hemen'] = false;
        if (function_exists('fastcgi_finish_request')) {
            @fastcgi_finish_request();
        } else {
            if (function_exists('ob_get_level')) {
                while (ob_get_level() > 0) {
                    @ob_end_flush();
                }
            }
            @flush();
        }
        ignore_user_abort(true);
        @set_time_limit(120);
        try {
            gmBayiSehirTaramaAdimCalistir($bayidb, 1);
        } catch (Throwable $e) {
            error_log('sehir tarama hemen: ' . $e->getMessage());
        }
    }
}
