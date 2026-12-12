<?php
declare(strict_types=1);

ob_start();
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}
require_once __DIR__ . '/baglan.php';
require_once __DIR__ . '/inc/csrf.php';
require_once dirname(__DIR__) . '/inc/bayi-onay-helper.php';
require_once dirname(__DIR__) . '/inc/kayit-helper.php';
require_once dirname(__DIR__) . '/inc/bayi-market-helper.php';
require_once dirname(__DIR__) . '/inc/bayi-saha-helper.php';

if (!isset($_SESSION['bayi_id'])) {
    header('Location: login');
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Location: isletme-ekle');
    exit;
}

$bayi_id = (int) $_SESSION['bayi_id'];
$bayi_st = $bayidb->prepare('SELECT * FROM bayiler WHERE id = ?');
$bayi_st->execute([$bayi_id]);
$bayi = $bayi_st->fetch(PDO::FETCH_ASSOC);

if (!$bayi || !gmBayiTamErisimMi((string) ($bayi['onay_durumu'] ?? ''), (string) ($bayi['durum'] ?? ''))) {
    header('Location: belgeler');
    exit;
}

if (!gmBayiCsrfValidate($_POST['csrf_token'] ?? null)) {
    $_SESSION['bayi_isletme_flash'] = ['ok' => false, 'mesaj' => 'Güvenlik doğrulaması başarısız. Tekrar deneyin.'];
    header('Location: isletme-ekle');
    exit;
}

$post = $_POST;
$post['referans_kodu'] = (string) ($bayi['davet_kodu'] ?? '');
$post['onay_kvkk'] = !empty($post['onay_kvkk']) ? '1' : '';
$post['onay_sozlesme'] = !empty($post['onay_sozlesme']) ? '1' : '';
if (empty($post['kullanici_adi'])) {
    $post['kullanici_adi'] = $post['subdomain_slug'] ?? '';
}

$flashPost = static function (array $src): array {
    unset($src['sifre'], $src['sifre_tekrar'], $src['csrf_token']);
    return $src;
};

$adayId = (int) ($post['aday_id'] ?? 0);
$aday = null;
if ($adayId > 0) {
    $aday = gmBayiAdayGetir($bayidb, $bayi_id, $adayId);
    if ($aday === null) {
        $adayId = 0;
    }
}

$sepetRaw = trim((string) ($post['sepet_json'] ?? '[]'));
$sepetVar = false;
$sepetDogru = null;
if ($sepetRaw !== '' && $sepetRaw !== '[]') {
    try {
        $sepetDogru = gmBayiMarketSepetDogula($db, $sepetRaw);
        $sepetVar = ($sepetDogru['sepet'] ?? []) !== [];
    } catch (Throwable $e) {
        $_SESSION['bayi_isletme_flash'] = [
            'ok' => false,
            'mesaj' => 'Market sepeti geçersiz: ' . $e->getMessage(),
            'post' => $flashPost($post),
        ];
        header('Location: isletme-ekle');
        exit;
    }
}

$sonuc = gmKayitIslemiCalistir($db, $bayidb, $post, [
    'oturum_ac' => false,
    'zorla_bayi_id' => $bayi_id,
    'deneme_gun' => 10,
]);

if ($sonuc['ok'] ?? false) {
    $isletmeId = (int) ($sonuc['isletme_id'] ?? 0);
    $adayId = (int) ($post['aday_id'] ?? 0);
    if ($adayId > 0 && $isletmeId > 0) {
        $aday = gmBayiAdayGetir($bayidb, $bayi_id, $adayId);
        if ($aday) {
            gmBayiAdayIsletmeyeBagla($bayidb, $bayi_id, $adayId, $isletmeId);
        }
    }
    $flash = [
        'ok' => true,
        'mesaj' => 'İşletme kaydı oluşturuldu. Şifre ve sözleşmeler işletme e-postasına gitti. Panele siz girmeyin.',
        'isletme_id' => $isletmeId,
        'isletme_adi' => (string) ($sonuc['isletme_adi'] ?? ''),
        'kullanici_adi' => (string) ($sonuc['kullanici_adi'] ?? ''),
        'subdomain' => (string) ($sonuc['subdomain'] ?? ''),
        'deneme_bitis' => (string) ($sonuc['deneme_bitis'] ?? ''),
    ];

    if ($sepetVar && $isletmeId > 0 && is_array($sepetDogru)) {
        $alici = trim((string) ($post['unvan'] ?? $sonuc['isletme_adi'] ?? ''));
        if ($alici === '') {
            $alici = (string) ($sonuc['isletme_adi'] ?? 'İşletme');
        }
        $_SESSION['bayi_kayit_market_checkout'] = [
            'isletme_id' => $isletmeId,
            'isletme_adi' => (string) ($sonuc['isletme_adi'] ?? ''),
            'sepet' => $sepetDogru['sepet'],
            'ara_toplam' => (float) $sepetDogru['ara_toplam'],
            'kargo_ucreti' => (float) $sepetDogru['kargo_ucreti'],
            'odenecek_tutar' => (float) $sepetDogru['odenecek_tutar'],
            'kargo' => [
                'kargo_alici' => $alici,
                'kargo_telefon' => preg_replace('/\D+/', '', (string) ($post['telefon'] ?? '')) ?? '',
                'kargo_email' => trim((string) ($post['isletme_email'] ?? '')),
                'kargo_il' => trim((string) ($post['il'] ?? '')),
                'kargo_ilce' => trim((string) ($post['ilce'] ?? '')),
                'kargo_adres' => trim((string) ($post['adres'] ?? '')),
                'siparis_notu' => 'İşletme kaydı ile birlikte donanım satışı',
            ],
            'kayit_flash' => $flash,
            'created_at' => time(),
        ];
        header('Location: isletme-ekle-odeme');
        exit;
    }

    $_SESSION['bayi_isletme_flash'] = $flash;
    header('Location: isletme-ekle?durum=ok');
    exit;
}

$_SESSION['bayi_isletme_flash'] = [
    'ok' => false,
    'mesaj' => (string) ($sonuc['mesaj'] ?? 'Kayıt başarısız.'),
    'post' => $flashPost($post),
];
header('Location: isletme-ekle');
exit;
