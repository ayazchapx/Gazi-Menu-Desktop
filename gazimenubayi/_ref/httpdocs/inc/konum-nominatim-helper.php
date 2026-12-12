<?php
declare(strict_types=1);

if (!function_exists('gmNominatimAra')) {
    /**
     * @return list<array{lat:float,lng:float,etiket:string}>
     */
    function gmNominatimAra(string $q, int $limit = 8, string $ua = 'GaziMenu/1.0 (https://gazimenu.com.tr)'): array
    {
        $q = trim($q);
        if (mb_strlen($q, 'UTF-8') < 3) {
            return [];
        }
        if (mb_strlen($q, 'UTF-8') > 220) {
            $q = mb_substr($q, 0, 220, 'UTF-8');
        }
        $qLower = mb_strtolower($q, 'UTF-8');
        if (!str_contains($qLower, 'türkiye') && !str_contains($qLower, 'turkey')) {
            $q .= ', Türkiye';
        }
        $limit = max(1, min(10, $limit));
        $url = 'https://nominatim.openstreetmap.org/search?q=' . rawurlencode($q)
            . '&format=json&addressdetails=0&limit=' . $limit . '&countrycodes=tr&accept-language=tr';
        $ctx = stream_context_create([
            'http' => [
                'method' => 'GET',
                'timeout' => 12,
                'header' => "Accept: application/json\r\nUser-Agent: " . $ua . "\r\n",
            ],
            'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
        ]);
        $raw = @file_get_contents($url, false, $ctx);
        $json = is_string($raw) ? json_decode($raw, true) : null;
        if (!is_array($json)) {
            return [];
        }
        $out = [];
        foreach ($json as $row) {
            if (!is_array($row)) {
                continue;
            }
            $lat = (float) ($row['lat'] ?? 0);
            $lng = (float) ($row['lon'] ?? 0);
            if (abs($lat) < 0.00001 && abs($lng) < 0.00001) {
                continue;
            }
            $etiket = trim((string) ($row['display_name'] ?? ''));
            $out[] = [
                'lat' => round($lat, 7),
                'lng' => round($lng, 7),
                'etiket' => $etiket !== '' ? $etiket : ($lat . ', ' . $lng),
            ];
        }
        return $out;
    }
}
