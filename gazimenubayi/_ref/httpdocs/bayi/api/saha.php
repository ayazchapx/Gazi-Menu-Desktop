<?php
declare(strict_types=1);

/**
 * GaziMenu Saha mobil API — bayi / pazarlamacı uygulaması.
 * Garson (panel/api/mobil_garson) ile karışmaz.
 *
 * POST JSON { "islem": "login"|"login_2fa"|... }
 * Login hariç: Authorization: Bearer {token}
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Authorization, Content-Type');
header('Access-Control-Allow-Methods: POST, OPTIONS');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'mesaj' => 'Yalnızca POST'], JSON_UNESCAPED_UNICODE);
    exit;
}

require_once dirname(__DIR__) . '/baglan.php';
require_once dirname(__DIR__, 2) . '/inc/bayi-auth-helper.php';
require_once dirname(__DIR__, 2) . '/inc/bayi-onay-helper.php';
require_once dirname(__DIR__, 2) . '/inc/bayi-saha-helper.php';
require_once dirname(__DIR__, 2) . '/inc/bayi-sehir-tarama-helper.php';
require_once dirname(__DIR__, 2) . '/inc/bayi-saha-api-rest.php';
require_once dirname(__DIR__, 2) . '/inc/iki-asamali-dogrulama-helper.php';
require_once dirname(__DIR__, 2) . '/panel/app/includes/signed-access-token.php';
require_once dirname(__DIR__, 2) . '/panel/app/includes/login-rate-limit.php';

$jsonOut = static function (array $payload, int $code = 200): void {
    http_response_code($code);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
};

$raw = (string) file_get_contents('php://input');
if (strlen($raw) > 1024 * 1024) {
    $jsonOut(['ok' => false, 'mesaj' => 'İstek çok büyük'], 413);
}
$body = $raw !== '' ? json_decode($raw, true) : [];
if (!is_array($body)) {
    $jsonOut(['ok' => false, 'mesaj' => 'JSON gerekli'], 400);
}

$islem = trim((string) ($body['islem'] ?? ''));

$bearerAl = static function () use ($body): string {
    $h = (string) ($_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
    if (preg_match('/^Bearer\s+(.+)$/i', $h, $m)) {
        return trim($m[1]);
    }
    $alt = trim((string) ($_SERVER['HTTP_X_GM_AUTH_TOKEN'] ?? ''));
    if ($alt !== '') {
        return $alt;
    }

    return trim((string) ($body['token'] ?? ''));
};

$bayiYukle = static function (int $id) use ($bayidb): ?array {
    if ($id <= 0) {
        return null;
    }
    $st = $bayidb->prepare('SELECT * FROM bayiler WHERE id = ? LIMIT 1');
    $st->execute([$id]);
    $row = $st->fetch(PDO::FETCH_ASSOC);

    return $row ?: null;
};

$sahaOturumVer = static function (array $bayi) use ($jsonOut): void {
    try {
        $token = gmSignedAccessIssueToken([
            'scope' => 'bayi_saha',
            'bayi_id' => (int) $bayi['id'],
            'kullanici_adi' => (string) ($bayi['kullanici_adi'] ?? ''),
            'ad_soyad' => (string) ($bayi['ad_soyad'] ?? ''),
        ], 60 * 60 * 24 * 30);
    } catch (Throwable $e) {
        $jsonOut(['ok' => false, 'mesaj' => 'Token oluşturulamadı'], 503);
    }
    $jsonOut([
        'ok' => true,
        'token' => $token,
        'bayi' => [
            'id' => (int) $bayi['id'],
            'ad_soyad' => (string) ($bayi['ad_soyad'] ?? ''),
            'unvan' => (string) ($bayi['unvan'] ?? ''),
            'kullanici_adi' => (string) ($bayi['kullanici_adi'] ?? ''),
            'davet_kodu' => (string) ($bayi['davet_kodu'] ?? ''),
            'telefon' => (string) ($bayi['telefon'] ?? ''),
            'email' => (string) ($bayi['email'] ?? ''),
        ],
    ]);
};

$oturumZorunlu = static function () use ($bearerAl, $bayiYukle, $jsonOut): array {
    $token = $bearerAl();
    if ($token === '') {
        $jsonOut(['ok' => false, 'mesaj' => 'Oturum gerekli'], 401);
    }
    $claims = gmSignedAccessVerifyToken($token, 'bayi_saha');
    if ($claims === false) {
        $jsonOut(['ok' => false, 'mesaj' => 'Oturum geçersiz veya süresi doldu'], 401);
    }
    $bayi = $bayiYukle((int) ($claims['bayi_id'] ?? 0));
    if (!$bayi) {
        $jsonOut(['ok' => false, 'mesaj' => 'Bayi bulunamadı'], 401);
    }
    $onay = (string) ($bayi['onay_durumu'] ?? '');
    $hesap = (string) ($bayi['durum'] ?? 'pasif');
    if (!gmBayiGirisIzinliMi($onay) || ($onay === 'onaylandi' && $hesap === 'pasif')) {
        $jsonOut(['ok' => false, 'mesaj' => 'Hesap kapalı'], 403);
    }
    if (!gmBayiTamErisimMi($onay, $hesap)) {
        $jsonOut(['ok' => false, 'mesaj' => 'Saha için tam onay gerekir'], 403);
    }

    return $bayi;
};

if ($islem === 'login') {
    $kadi = trim((string) ($body['kullanici_adi'] ?? $body['kadi'] ?? ''));
    $sifre = (string) ($body['sifre'] ?? '');
    if ($kadi === '' || $sifre === '') {
        $jsonOut(['ok' => false, 'mesaj' => 'Kullanıcı adı ve şifre gerekli'], 400);
    }
    $rlKey = 'bayi-saha:' . mb_strtolower($kadi, 'UTF-8');
    if (gmLoginRateLimitIsBlocked($rlKey)) {
        $jsonOut(['ok' => false, 'mesaj' => 'Çok fazla deneme. Biraz bekleyin.'], 429);
    }
    $st = $bayidb->prepare('SELECT * FROM bayiler WHERE kullanici_adi = ? LIMIT 1');
    $st->execute([$kadi]);
    $bayi = $st->fetch(PDO::FETCH_ASSOC);
    if (!$bayi || !password_verify($sifre, (string) ($bayi['sifre'] ?? ''))) {
        gmLoginRateLimitRegisterFailure($rlKey);
        $jsonOut(['ok' => false, 'mesaj' => 'Kullanıcı adı veya şifre hatalı'], 401);
    }
    $onay = (string) ($bayi['onay_durumu'] ?? 'beklemede');
    $hesap = (string) ($bayi['durum'] ?? 'pasif');
    if ($onay === 'beklemede') {
        $jsonOut(['ok' => false, 'mesaj' => 'Başvurunuz inceleniyor'], 403);
    }
    if ($onay === 'reddedildi') {
        $jsonOut(['ok' => false, 'mesaj' => 'Başvuru reddedildi'], 403);
    }
    if ($hesap === 'pasif' && $onay === 'onaylandi') {
        $jsonOut(['ok' => false, 'mesaj' => 'Hesap devre dışı'], 403);
    }
    if (!gmBayiGirisIzinliMi($onay)) {
        $jsonOut(['ok' => false, 'mesaj' => 'Giriş izni yok'], 403);
    }
    if (!gmBayiTamErisimMi($onay, $hesap)) {
        $jsonOut(['ok' => false, 'mesaj' => 'Saha uygulaması tam onaylı hesap ister. Belgeleri web panelden tamamlayın.'], 403);
    }
    gmLoginRateLimitRegisterSuccess($rlKey);
    if (gmIkiAsamaliKullaniciIcinAktifMi($bayi)) {
        $mod = gmIkiAsamaliModOku($bayi);
        $claims = [
            'scope' => 'bayi_saha_2fa',
            'bayi_id' => (int) $bayi['id'],
            'method' => $mod,
        ];
        if ($mod === GM_IKI_ASAMALI_EPOSTA) {
            $email = trim((string) ($bayi['email'] ?? ''));
            if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $jsonOut(['ok' => false, 'mesaj' => '2FA e-postası tanımlı değil. Web panelden güncelleyin.'], 403);
            }
            require_once dirname(__DIR__, 2) . '/panel/app/includes/mail-helper.php';
            $uretim = gmIkiAsamaliEpostaKodUret();
            $gonderim = gmIkiAsamaliKoduGonder($db, $email, (string) ($bayi['ad_soyad'] ?? 'Bayi'), $uretim['kod'], 10, true);
            if (empty($gonderim['ok'])) {
                $jsonOut(['ok' => false, 'mesaj' => (string) ($gonderim['message'] ?? 'Kod gönderilemedi')], 503);
            }
            $claims['kod_hash'] = $uretim['hash'];
        }
        try {
            $challenge = gmSignedAccessIssueToken($claims, 600);
        } catch (Throwable $e) {
            $jsonOut(['ok' => false, 'mesaj' => 'Doğrulama anahtarı üretilemedi'], 503);
        }
        $jsonOut([
            'ok' => false,
            'needs_2fa' => true,
            'challenge' => $challenge,
            'method' => $mod,
            'mesaj' => $mod === GM_IKI_ASAMALI_EPOSTA
                ? 'E-postanıza 6 haneli kod gönderildi.'
                : 'Authenticator uygulamasındaki kodu girin.',
        ], 403);
    }
    $sahaOturumVer($bayi);
}

if ($islem === 'login_2fa' || $islem === 'login_2fa_yeniden') {
    $challenge = trim((string) ($body['challenge'] ?? ''));
    $claims = $challenge !== '' ? gmSignedAccessVerifyToken($challenge, 'bayi_saha_2fa') : false;
    if ($claims === false) {
        $jsonOut(['ok' => false, 'mesaj' => 'Doğrulama süresi doldu, tekrar giriş yapın'], 401);
    }
    $bayi = $bayiYukle((int) ($claims['bayi_id'] ?? 0));
    if (!$bayi) {
        $jsonOut(['ok' => false, 'mesaj' => 'Bayi bulunamadı'], 401);
    }
    $onay = (string) ($bayi['onay_durumu'] ?? '');
    $hesap = (string) ($bayi['durum'] ?? 'pasif');
    if (!gmBayiTamErisimMi($onay, $hesap)) {
        $jsonOut(['ok' => false, 'mesaj' => 'Hesap saha için uygun değil'], 403);
    }
    $mod = gmIkiAsamaliModOku($bayi);
    if ($islem === 'login_2fa_yeniden') {
        if ($mod !== GM_IKI_ASAMALI_EPOSTA) {
            $jsonOut(['ok' => false, 'mesaj' => 'Bu yöntemde yeniden gönderim yok'], 400);
        }
        $email = trim((string) ($bayi['email'] ?? ''));
        require_once dirname(__DIR__, 2) . '/panel/app/includes/mail-helper.php';
        $uretim = gmIkiAsamaliEpostaKodUret();
        $gonderim = gmIkiAsamaliKoduGonder($db, $email, (string) ($bayi['ad_soyad'] ?? 'Bayi'), $uretim['kod'], 10, true);
        if (empty($gonderim['ok'])) {
            $jsonOut(['ok' => false, 'mesaj' => (string) ($gonderim['message'] ?? 'Kod gönderilemedi')], 503);
        }
        try {
            $yeni = gmSignedAccessIssueToken([
                'scope' => 'bayi_saha_2fa',
                'bayi_id' => (int) $bayi['id'],
                'method' => $mod,
                'kod_hash' => $uretim['hash'],
            ], 600);
        } catch (Throwable $e) {
            $jsonOut(['ok' => false, 'mesaj' => 'Anahtar üretilemedi'], 503);
        }
        $jsonOut(['ok' => true, 'challenge' => $yeni, 'mesaj' => 'Yeni kod gönderildi.']);
    }
    $kod = trim((string) ($body['kod'] ?? ''));
    $gecerli = false;
    if ($mod === GM_IKI_ASAMALI_TOTP) {
        $gecerli = gmIkiAsamaliBayiKodDogrula($kod, $bayi);
    } elseif ($mod === GM_IKI_ASAMALI_EPOSTA) {
        $hash = (string) ($claims['kod_hash'] ?? '');
        $gecerli = $hash !== '' && gmIkiAsamaliKodDogrula($kod, $hash);
    }
    if (!$gecerli) {
        $jsonOut(['ok' => false, 'mesaj' => 'Doğrulama kodu hatalı'], 401);
    }
    $sahaOturumVer($bayi);
}

if ($islem === 'sifre_unuttum') {
    require_once dirname(__DIR__, 2) . '/panel/app/includes/mail-helper.php';
    $girdi = trim((string) ($body['kullanici_adi'] ?? $body['email'] ?? $body['kurtarma_bilgisi'] ?? ''));
    $rlKey = 'bayi-saha-reset:' . mb_strtolower($girdi, 'UTF-8');
    $generic = 'Bilgiler eşleşirse kayıtlı e-postanıza kod gönderilir.';
    if ($girdi === '') {
        $jsonOut(['ok' => false, 'mesaj' => 'Kullanıcı adı veya e-posta girin'], 400);
    }
    if (gmLoginRateLimitIsBlocked($rlKey)) {
        $jsonOut(['ok' => false, 'mesaj' => 'Çok fazla deneme. Biraz bekleyin.'], 429);
    }
    gmLoginRateLimitRegisterFailure($rlKey);
    $st = $bayidb->prepare('SELECT id, kullanici_adi, ad_soyad, email FROM bayiler WHERE kullanici_adi = ? OR email = ? LIMIT 1');
    $st->execute([$girdi, $girdi]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    $hedef = is_array($row) ? trim((string) ($row['email'] ?? '')) : '';
    if (is_array($row) && $hedef !== '' && filter_var($hedef, FILTER_VALIDATE_EMAIL)) {
        $kod = (string) random_int(100000, 999999);
        $gonderim = gmSifreSifirlamaKoduGonder($db, $hedef, (string) ($row['ad_soyad'] ?? ''), $kod, 10);
        if (!empty($gonderim['ok'])) {
            try {
                $challenge = gmSignedAccessIssueToken([
                    'scope' => 'bayi_saha_reset',
                    'bayi_id' => (int) $row['id'],
                    'kod_hash' => password_hash($kod, PASSWORD_DEFAULT),
                ], 600);
            } catch (Throwable $e) {
                $jsonOut(['ok' => true, 'mesaj' => $generic, 'gonderildi' => false]);
            }
            $mask = function_exists('gmEpostaMaskele') ? gmEpostaMaskele($hedef) : $hedef;
            $jsonOut([
                'ok' => true,
                'mesaj' => $generic,
                'gonderildi' => true,
                'challenge' => $challenge,
                'maskeli_eposta' => $mask,
            ]);
        }
    }
    $jsonOut(['ok' => true, 'mesaj' => $generic, 'gonderildi' => false]);
}

if ($islem === 'sifre_kod') {
    $challenge = trim((string) ($body['challenge'] ?? ''));
    $kod = trim((string) ($body['kod'] ?? ''));
    $claims = $challenge !== '' ? gmSignedAccessVerifyToken($challenge, 'bayi_saha_reset') : false;
    if ($claims === false) {
        $jsonOut(['ok' => false, 'mesaj' => 'Kodun süresi doldu. Yeniden isteyin.'], 400);
    }
    $rlKod = 'bayi-saha-reset-kod:' . (int) ($claims['bayi_id'] ?? 0);
    if (gmLoginRateLimitIsBlocked($rlKod)) {
        $jsonOut(['ok' => false, 'mesaj' => 'Çok fazla hatalı kod'], 429);
    }
    $hash = (string) ($claims['kod_hash'] ?? '');
    if ($kod === '' || $hash === '' || !password_verify($kod, $hash)) {
        gmLoginRateLimitRegisterFailure($rlKod);
        $jsonOut(['ok' => false, 'mesaj' => 'Doğrulama kodu hatalı'], 401);
    }
    gmLoginRateLimitRegisterSuccess($rlKod);
    try {
        $reset = gmSignedAccessIssueToken([
            'scope' => 'bayi_saha_reset_ok',
            'bayi_id' => (int) ($claims['bayi_id'] ?? 0),
        ], 600);
    } catch (Throwable $e) {
        $jsonOut(['ok' => false, 'mesaj' => 'İşlem tamamlanamadı'], 503);
    }
    $jsonOut(['ok' => true, 'reset_token' => $reset]);
}

if ($islem === 'sifre_yeni') {
    $reset = trim((string) ($body['reset_token'] ?? ''));
    $sifre = (string) ($body['sifre'] ?? '');
    $claims = $reset !== '' ? gmSignedAccessVerifyToken($reset, 'bayi_saha_reset_ok') : false;
    if ($claims === false) {
        $jsonOut(['ok' => false, 'mesaj' => 'Oturum geçersiz. Baştan deneyin.'], 400);
    }
    $bayiResetId = (int) ($claims['bayi_id'] ?? 0);
    if ($bayiResetId <= 0) {
        $jsonOut(['ok' => false, 'mesaj' => 'Hesap bulunamadı'], 400);
    }
    if (strlen($sifre) < 6) {
        $jsonOut(['ok' => false, 'mesaj' => 'Şifre en az 6 karakter olmalıdır'], 400);
    }
    $hash = password_hash($sifre, PASSWORD_BCRYPT);
    $ok = $bayidb->prepare('UPDATE bayiler SET sifre = ? WHERE id = ?')->execute([$hash, $bayiResetId]);
    if (!$ok) {
        $jsonOut(['ok' => false, 'mesaj' => 'Şifre kaydedilemedi'], 500);
    }
    if (function_exists('gmBayiRememberDeleteByBayi')) {
        gmBayiRememberDeleteByBayi($bayidb, $bayiResetId);
    }
    $jsonOut(['ok' => true, 'mesaj' => 'Şifreniz güncellendi. Yeni şifrenizle giriş yapabilirsiniz.']);
}

$bayi = $oturumZorunlu();
$bayiId = (int) $bayi['id'];
gmBayiSahaSchemaEnsure($bayidb);

if ($islem === 'ozet') {
    require_once dirname(__DIR__, 2) . '/inc/bayi-komisyon-helper.php';
    $st = $bayidb->prepare('SELECT durum FROM bayi_adaylar WHERE bayi_id = ?');
    $st->execute([$bayiId]);
    $sayac = [];
    foreach (gmBayiAdayDurumHizli() as $d) {
        $sayac[$d] = 0;
    }
    $toplam = 0;
    $randevuYakin = 0;
    $bugun = date('Y-m-d');
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $n = gmBayiAdayDurumNorm((string) ($row['durum'] ?? 'yeni'));
        $toplam++;
        if (isset($sayac[$n])) {
            $sayac[$n]++;
        }
    }
    try {
        $rs = $bayidb->prepare(
            "SELECT COUNT(*) FROM bayi_adaylar
             WHERE bayi_id = ? AND durum = 'randevu' AND randevu_tarihi IS NOT NULL
               AND randevu_tarihi >= ? AND randevu_tarihi < DATE_ADD(?, INTERVAL 1 DAY)"
        );
        $rs->execute([$bayiId, $bugun . ' 00:00:00', $bugun]);
        $randevuYakin = (int) $rs->fetchColumn();
    } catch (Throwable $e) {
        $randevuYakin = 0;
    }
    $bloke = function_exists('gmBayiBlokeOzet') ? gmBayiBlokeOzet($bayidb, $bayiId) : [];
    $isletmeSay = ['aktif' => 0, 'askida' => 0, 'iptal' => 0, 'yakinda' => 0, 'toplam' => 0];
    try {
        $isSt = $db->prepare('SELECT durum, paket_bitis_tarihi FROM isletmeler WHERE referans_bayi_id = ?');
        $isSt->execute([$bayiId]);
        $now = time();
        foreach ($isSt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $isletmeSay['toplam']++;
            $durum = (string) ($row['durum'] ?? '');
            $bitis = !empty($row['paket_bitis_tarihi']) ? (int) strtotime((string) $row['paket_bitis_tarihi']) : 0;
            if ($durum === 'aktif' && $bitis > $now) {
                $isletmeSay['aktif']++;
                if ($bitis <= $now + 14 * 86400) {
                    $isletmeSay['yakinda']++;
                }
            } elseif ($durum === 'askida') {
                $isletmeSay['askida']++;
            } elseif ($durum === 'iptal') {
                $isletmeSay['iptal']++;
            }
        }
    } catch (Throwable $e) {
        $isletmeSay = ['aktif' => 0, 'askida' => 0, 'iptal' => 0, 'yakinda' => 0, 'toplam' => 0];
    }
    $hareketler = [];
    try {
        $hSt = $bayidb->prepare(
            'SELECT tarih, isletme_adi, bayi_kazanci, bloke_durumu FROM bayi_hareketleri WHERE bayi_id = ? ORDER BY tarih DESC LIMIT 8'
        );
        $hSt->execute([$bayiId]);
        foreach ($hSt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $h) {
            $hareketler[] = [
                'tarih' => (string) ($h['tarih'] ?? ''),
                'isletme_adi' => (string) ($h['isletme_adi'] ?? ''),
                'tutar' => round((float) ($h['bayi_kazanci'] ?? 0), 2),
                'bloke' => (string) ($h['bloke_durumu'] ?? ''),
            ];
        }
    } catch (Throwable $e) {
        $hareketler = [];
    }
    $gelecekOnizleme = [];
    if (function_exists('gmBayiGelecekHakedisListe')) {
        foreach (gmBayiGelecekHakedisListe($bayidb, $bayiId, 4) as $row) {
            $gelecekOnizleme[] = [
                'isletme_adi' => (string) ($row['isletme_adi'] ?? ''),
                'tutar' => round((float) ($row['aylik_komisyon'] ?? 0), 2),
                'tarih' => (string) ($row['planlanan_tarih'] ?? ''),
            ];
        }
    }
    $davet = (string) ($bayi['davet_kodu'] ?? '');
    require_once dirname(__DIR__, 2) . '/inc/bayi-bildirim-helper.php';
    $sahaGunu = gmBayiSahaGunuOzet($db, $bayidb, $bayiId);
    $jsonOut([
        'ok' => true,
        'ozet' => [
            'aday_toplam' => $toplam,
            'sayac' => $sayac,
            'bugun_randevu' => $randevuYakin,
            'cekilebilir' => (float) ($bloke['cekilebilir_bakiye'] ?? 0),
            'bloke' => (float) ($bloke['bloke_bakiye'] ?? 0),
            'davet_kodu' => $davet,
            'kayit_link' => 'https://gazimenu.com.tr/kayit?ref=' . rawurlencode($davet),
            'ad_soyad' => (string) ($bayi['ad_soyad'] ?? ''),
            'komisyon_orani' => (int) round((float) ($bayi['kazanc_orani'] ?? 0)),
            'isletmeler' => $isletmeSay,
            'hareketler' => $hareketler,
            'gelecek' => $gelecekOnizleme,
            'bildirim_okunmamis' => gmBayiBildirimOkunmamis($bayidb, $bayiId),
            'saha_gunu' => $sahaGunu,
        ],
    ]);
}

if ($islem === 'adaylar') {
    $tab = (string) ($body['tab'] ?? 'all');
    $q = mb_strtolower(trim((string) ($body['q'] ?? '')), 'UTF-8');
    $il = trim((string) ($body['il'] ?? ''));
    $ilce = trim((string) ($body['ilce'] ?? ''));
    $sort = (string) ($body['sort'] ?? 'yeni');
    $lat = isset($body['lat']) && is_numeric($body['lat']) ? (float) $body['lat'] : null;
    $lng = isset($body['lng']) && is_numeric($body['lng']) ? (float) $body['lng'] : null;
    $st = $bayidb->prepare('SELECT * FROM bayi_adaylar WHERE bayi_id = ? ORDER BY id DESC');
    $st->execute([$bayiId]);
    $ham = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
    $sayac = [];
    foreach (gmBayiAdayDurumHizli() as $d) {
        $sayac[$d] = 0;
    }
    $liste = [];
    foreach ($ham as $row) {
        $norm = gmBayiAdayDurumNorm((string) ($row['durum'] ?? 'yeni'));
        if (isset($sayac[$norm])) {
            $sayac[$norm]++;
        }
        if ($tab !== 'all' && $norm !== $tab) {
            continue;
        }
        if ($il !== '' && strcasecmp(trim((string) ($row['il'] ?? '')), $il) !== 0) {
            continue;
        }
        if ($ilce !== '' && strcasecmp(trim((string) ($row['ilce'] ?? '')), $ilce) !== 0) {
            continue;
        }
        if ($q !== '') {
            $hay = mb_strtolower(
                (string) ($row['isletme_adi'] ?? '') . ' ' . (string) ($row['yetkili'] ?? '') . ' '
                . (string) ($row['telefon'] ?? '') . ' ' . (string) ($row['il'] ?? '') . ' '
                . (string) ($row['ilce'] ?? ''),
                'UTF-8'
            );
            if (!str_contains($hay, $q)) {
                continue;
            }
        }
        $liste[] = $row;
    }
    if ($sort === 'ad') {
        usort($liste, static fn ($a, $b) => strcasecmp((string) $a['isletme_adi'], (string) $b['isletme_adi']));
    } elseif ($sort === 'rota') {
        $liste = gmBayiSahaRotaSirala($liste, $lat, $lng);
    }
    $jsonOut([
        'ok' => true,
        'toplam' => count($ham),
        'sayac' => $sayac,
        'adaylar' => array_map('gmBayiAdayApiSatir', $liste),
        'durumlar' => array_map(
            static fn (string $d): array => ['id' => $d, 'etiket' => gmBayiAdayDurumEtiket($d)],
            gmBayiAdayDurumHizli()
        ),
    ]);
}

if ($islem === 'aday_get') {
    $id = (int) ($body['id'] ?? $body['aday_id'] ?? 0);
    $aday = gmBayiAdayGetir($bayidb, $bayiId, $id);
    if (!$aday) {
        $jsonOut(['ok' => false, 'mesaj' => 'Aday bulunamadı'], 404);
    }
    $jsonOut(['ok' => true, 'aday' => gmBayiAdayApiSatir($aday)]);
}

if ($islem === 'aday_kaydet') {
    $adayId = (int) ($body['id'] ?? $body['aday_id'] ?? 0);
    $isletmeAdi = trim((string) ($body['isletme_adi'] ?? ''));
    if ($isletmeAdi === '') {
        $jsonOut(['ok' => false, 'mesaj' => 'İşletme adı zorunlu'], 400);
    }
    $fields = [
        mb_substr($isletmeAdi, 0, 190),
        mb_substr(trim((string) ($body['yetkili'] ?? '')), 0, 190),
        mb_substr(trim((string) ($body['telefon'] ?? '')), 0, 32),
        mb_substr(trim((string) ($body['email'] ?? '')), 0, 190),
        trim((string) ($body['notlar'] ?? '')),
        trim((string) ($body['adres'] ?? '')),
        mb_substr(trim((string) ($body['il'] ?? '')), 0, 80),
        mb_substr(trim((string) ($body['ilce'] ?? '')), 0, 80),
    ];
    if ($adayId > 0) {
        $aday = gmBayiAdayGetir($bayidb, $bayiId, $adayId);
        if (!$aday) {
            $jsonOut(['ok' => false, 'mesaj' => 'Aday bulunamadı'], 404);
        }
        $latUp = isset($body['enlem']) && is_numeric($body['enlem']) ? (float) $body['enlem'] : null;
        $lngUp = isset($body['boylam']) && is_numeric($body['boylam']) ? (float) $body['boylam'] : null;
        if ($latUp !== null && $lngUp !== null) {
            $st = $bayidb->prepare(
                'UPDATE bayi_adaylar SET
                    isletme_adi = ?, yetkili = ?, telefon = ?, email = ?, notlar = ?,
                    adres = ?, il = ?, ilce = ?, enlem = ?, boylam = ?, konum_dogrulandi = 1,
                    konum_dogrulama_tarihi = NOW(), updated_at = NOW()
                 WHERE id = ? AND bayi_id = ?'
            );
            $st->execute([...$fields, $latUp, $lngUp, $adayId, $bayiId]);
        } else {
            $st = $bayidb->prepare(
                'UPDATE bayi_adaylar SET
                    isletme_adi = ?, yetkili = ?, telefon = ?, email = ?, notlar = ?,
                    adres = ?, il = ?, ilce = ?, updated_at = NOW()
                 WHERE id = ? AND bayi_id = ?'
            );
            $st->execute([...$fields, $adayId, $bayiId]);
        }
        $guncel = gmBayiAdayGetir($bayidb, $bayiId, $adayId);
        $jsonOut(['ok' => true, 'mesaj' => 'Aday güncellendi', 'aday' => gmBayiAdayApiSatir($guncel ?: $aday)]);
    }
    $latNew = isset($body['enlem']) && is_numeric($body['enlem']) ? (float) $body['enlem'] : null;
    $lngNew = isset($body['boylam']) && is_numeric($body['boylam']) ? (float) $body['boylam'] : null;
    if ($latNew !== null && $lngNew !== null) {
        $st = $bayidb->prepare(
            'INSERT INTO bayi_adaylar
             (bayi_id, durum, isletme_adi, yetkili, telefon, email, notlar, adres, il, ilce, enlem, boylam, konum_dogrulandi, konum_dogrulama_tarihi, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW(), NOW())'
        );
        $st->execute([$bayiId, 'yeni', ...$fields, $latNew, $lngNew]);
    } else {
        $st = $bayidb->prepare(
            'INSERT INTO bayi_adaylar
             (bayi_id, durum, isletme_adi, yetkili, telefon, email, notlar, adres, il, ilce, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())'
        );
        $st->execute([$bayiId, 'yeni', ...$fields]);
    }
    $yeniId = (int) $bayidb->lastInsertId();
    $yeni = gmBayiAdayGetir($bayidb, $bayiId, $yeniId);
    $jsonOut(['ok' => true, 'mesaj' => 'Aday eklendi', 'aday' => gmBayiAdayApiSatir($yeni ?: ['id' => $yeniId, 'isletme_adi' => $isletmeAdi, 'durum' => 'yeni'])]);
}

if ($islem === 'aday_durum') {
    $adayId = (int) ($body['id'] ?? $body['aday_id'] ?? 0);
    $aday = gmBayiAdayGetir($bayidb, $bayiId, $adayId);
    if (!$aday) {
        $jsonOut(['ok' => false, 'mesaj' => 'Aday bulunamadı'], 404);
    }
    $durum = trim((string) ($body['durum'] ?? ''));
    if (!in_array($durum, gmBayiAdayDurumlari(), true)) {
        $jsonOut(['ok' => false, 'mesaj' => 'Geçersiz durum'], 400);
    }
    $randevuAt = function_exists('gmBayiAdayRandevuPostAl')
        ? gmBayiAdayRandevuPostAl($body['randevu_tarihi'] ?? '')
        : null;
    if ($durum === 'randevu' && $randevuAt === null) {
        $jsonOut(['ok' => false, 'mesaj' => 'Randevu için tarih ve saat girin'], 400);
    }
    $kayip = in_array($durum, ['kayip', 'ilgilenmedi'], true)
        ? trim((string) ($body['kayip_nedeni'] ?? ''))
        : (string) ($aday['kayip_nedeni'] ?? '');
    $st = $bayidb->prepare(
        'UPDATE bayi_adaylar SET durum = ?, kayip_nedeni = ?, randevu_tarihi = ?, updated_at = NOW()
         WHERE id = ? AND bayi_id = ?'
    );
    $st->execute([
        $durum,
        $kayip !== '' ? $kayip : null,
        $durum === 'randevu' ? $randevuAt : ($randevuAt ?: null),
        $adayId,
        $bayiId,
    ]);
    $guncel = gmBayiAdayGetir($bayidb, $bayiId, $adayId);
    $jsonOut(['ok' => true, 'mesaj' => 'Durum güncellendi', 'aday' => gmBayiAdayApiSatir($guncel ?: $aday)]);
}

if ($islem === 'aday_konum') {
    $adayId = (int) ($body['id'] ?? $body['aday_id'] ?? 0);
    $aday = gmBayiAdayGetir($bayidb, $bayiId, $adayId);
    if (!$aday) {
        $jsonOut(['ok' => false, 'mesaj' => 'Aday bulunamadı'], 404);
    }
    $adres = trim((string) ($body['adres'] ?? ''));
    $lat = isset($body['enlem']) && is_numeric($body['enlem']) ? (float) $body['enlem'] : null;
    $lng = isset($body['boylam']) && is_numeric($body['boylam']) ? (float) $body['boylam'] : null;
    $dogruluk = isset($body['dogruluk']) && is_numeric($body['dogruluk']) ? (float) $body['dogruluk'] : null;
    if ($dogruluk === null && isset($body['accuracy']) && is_numeric($body['accuracy'])) {
        $dogruluk = (float) $body['accuracy'];
    }
    $kaynak = trim((string) ($body['kaynak'] ?? $body['konum_kaynak'] ?? 'gps'));
    if ($adres === '' || $lat === null || $lng === null) {
        $jsonOut(['ok' => false, 'mesaj' => 'Adres ve konum gerekli'], 400);
    }
    $kontrol = gmBayiSahaKonumDogrulaIstek($aday, $lat, $lng, $dogruluk, $kaynak);
    if (!$kontrol['ok']) {
        $jsonOut(['ok' => false, 'mesaj' => $kontrol['mesaj']], 400);
    }
    $dogrulandi = !empty($kontrol['dogrulandi']) ? 1 : 0;
    $st = $bayidb->prepare(
        'UPDATE bayi_adaylar SET
            adres = ?, enlem = ?, boylam = ?, konum_dogrulandi = ?, konum_dogrulama_tarihi = NOW(), updated_at = NOW()
         WHERE id = ? AND bayi_id = ?'
    );
    $st->execute([$adres, $lat, $lng, $dogrulandi, $adayId, $bayiId]);
    $guncel = gmBayiAdayGetir($bayidb, $bayiId, $adayId);
    if ($guncel) {
        gmBayiAdayZiyaretSenkron($bayidb, $guncel);
    }
    $jsonOut(['ok' => true, 'mesaj' => $kontrol['mesaj'], 'aday' => gmBayiAdayApiSatir($guncel ?: $aday)]);
}

if ($islem === 'geocode') {
    require_once dirname(__DIR__, 2) . '/inc/konum-nominatim-helper.php';
    $q = trim((string) ($body['q'] ?? $body['adres'] ?? ''));
    if (mb_strlen($q, 'UTF-8') < 3) {
        $jsonOut(['ok' => false, 'mesaj' => 'Daha açık bir adres yazın'], 400);
    }
    $sonuclar = gmNominatimAra($q, 8, 'GaziMenu-Saha/1.0 (https://gazimenu.com.tr)');
    if ($sonuclar === []) {
        $jsonOut(['ok' => false, 'mesaj' => 'Bu adres haritada bulunamadı. Listeden seçin veya pini elle koyun.']);
    }
    $jsonOut([
        'ok' => true,
        'lat' => $sonuclar[0]['lat'],
        'lng' => $sonuclar[0]['lng'],
        'etiket' => $sonuclar[0]['etiket'],
        'sonuclar' => $sonuclar,
    ]);
}

if ($islem === 'teklif_meta') {
    require_once dirname(__DIR__, 2) . '/panel/app/includes/paket-helper.php';
    require_once dirname(__DIR__, 2) . '/inc/market-helpers.php';
    $paket_sor = $db->query('SELECT * FROM paketler');
    $paketler = array_values(array_filter(
        gmPaketSiralaListe($paket_sor->fetchAll(PDO::FETCH_ASSOC) ?: []),
        static fn (array $p): bool => !gmPaketIletisimTeklifMi($p)
    ));
    $paketJs = [];
    foreach ($paketler as $p) {
        $aylik = function_exists('gmPaketAylikFiyat') ? gmPaketAylikFiyat($p, 1) : (float) ($p['fiyat'] ?? 0);
        $paketJs[] = [
            'id' => (int) ($p['id'] ?? 0),
            'ad' => (string) ($p['paket_adi'] ?? ''),
            'aylik' => round((float) $aylik, 2),
        ];
    }
    $marketVitrin = gmMarketVitrinPaket($db);
    $urunler = [];
    foreach ($marketVitrin['tum_urunler'] ?? [] as $u) {
        $uid = (int) ($u['id'] ?? 0);
        if ($uid <= 0) {
            continue;
        }
        $urunler[] = [
            'id' => $uid,
            'ad' => (string) ($u['ad'] ?? ''),
            'fiyat' => round((float) ($u['fiyat'] ?? 0), 2),
            'kategori' => (string) ($u['kategori_baslik'] ?? ''),
            'resim' => function_exists('gmMarketImageUrl') ? gmMarketImageUrl($u['resim'] ?? '') : '',
        ];
    }
    require_once dirname(__DIR__, 2) . '/inc/bayi-saha-helper.php';
    require_once dirname(__DIR__, 2) . '/inc/sanal-pos-gateway.php';
    gmBayiSahaSchemaEnsure($bayidb);
    $adaySt = $bayidb->prepare(
        "SELECT * FROM bayi_adaylar WHERE bayi_id = ? AND durum NOT IN ('kayip') ORDER BY updated_at DESC LIMIT 200"
    );
    $adaySt->execute([(int) $bayi['id']]);
    $adaylar = [];
    foreach ($adaySt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
        $adaylar[] = [
            'id' => (int) ($row['id'] ?? 0),
            'isletme_adi' => (string) ($row['isletme_adi'] ?? ''),
            'telefon' => (string) ($row['telefon'] ?? ''),
            'email' => (string) ($row['email'] ?? ''),
        ];
    }
    $isSt = $db->prepare(
        "SELECT id, isletme_adi, isletme_email, whatsapp FROM isletmeler
         WHERE referans_bayi_id = ? AND durum != 'iptal' ORDER BY isletme_adi ASC LIMIT 300"
    );
    $isSt->execute([(int) $bayi['id']]);
    $isletmeler = [];
    foreach ($isSt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
        $isletmeler[] = [
            'id' => (int) ($row['id'] ?? 0),
            'isletme_adi' => (string) ($row['isletme_adi'] ?? ''),
            'telefon' => (string) ($row['whatsapp'] ?? ''),
            'email' => (string) ($row['isletme_email'] ?? ''),
        ];
    }
    $pos = function_exists('gmSanalPosAktifSaglayici') ? (string) gmSanalPosAktifSaglayici($db) : '';
    $jsonOut([
        'ok' => true,
        'yillik_esik' => function_exists('gmPaketYillikIndirimEsigiAy') ? gmPaketYillikIndirimEsigiAy() : 12,
        'yillik_oran' => function_exists('gmPaketYillikIndirimOrani') ? gmPaketYillikIndirimOrani() : 0.05,
        'teklif_saat' => 24,
        'paketler' => $paketJs,
        'donanim' => $urunler,
        'adaylar' => $adaylar,
        'isletmeler' => $isletmeler,
        'odeme_provider' => $pos,
        'kart_gerekli' => $pos !== 'paynkolay',
    ]);
}

if ($islem === 'teklif_gonder') {
    require_once dirname(__DIR__, 2) . '/inc/bayi-teklif-helper.php';
    $son = gmBayiTeklifOlusturVeSms($db, $bayidb, $bayi, $body);
    $jsonOut($son, !empty($son['ok']) ? 200 : 400);
}

if (gmBayiSahaApiRestHandle($islem, $body, $bayi, $db, $bayidb, $jsonOut)) {
    $jsonOut(['ok' => false, 'mesaj' => 'İşlem tamamlanamadı'], 500);
}

$jsonOut(['ok' => false, 'mesaj' => 'Bilinmeyen işlem'], 400);
