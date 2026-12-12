<?php
declare(strict_types=1);

ob_start();
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

require_once __DIR__ . '/baglan.php';
require_once dirname(__DIR__) . '/panel/app/includes/mail-helper.php';
require_once dirname(__DIR__) . '/panel/app/includes/genel-ayarlar-helper.php';
require_once dirname(__DIR__) . '/inc/bayi-auth-helper.php';
require_once __DIR__ . '/inc/csrf.php';
require_once __DIR__ . '/../panel/app/includes/login-rate-limit.php';

const BAYI_SIFIRLAMA_KOD_SURE = 600;

if (isset($_SESSION['bayi_id'])) {
    header('Location: index');
    exit;
}

$redirect = static function (string $adim): void {
    header('Location: sifremi-unuttum?adim=' . rawurlencode($adim));
    exit;
};

$adim = (string) ($_GET['adim'] ?? '1');
$hata = '';
$basari = '';

if ($adim === '2' && !isset($_SESSION['bayi_sifirlama_kod_hash']) && !isset($_SESSION['bayi_sifirlama_kod'])) {
    $redirect('1');
}
if ($adim === '3' && empty($_SESSION['bayi_sifirlama_onaylandi'])) {
    $redirect('1');
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['kurtarma_baslat'])) {
    if (!gmBayiCsrfValidate($_POST['csrf_token'] ?? null)) {
        $hata = 'Güvenlik doğrulaması başarısız. Tekrar deneyin.';
    } else {
    $girdi = trim((string) ($_POST['kurtarma_bilgisi'] ?? ''));
    $rlKey = 'bayi-reset:' . mb_strtolower($girdi);
    $generic = 'Bilgiler eşleşirse kayıtlı e-postanıza kod gönderilir.';
    if ($girdi === '') {
        $hata = 'Kullanıcı adı veya e-posta girin.';
    } elseif (gmLoginRateLimitIsBlocked($rlKey)) {
        $hata = 'Çok fazla deneme. Lütfen bir süre sonra tekrar deneyin.';
    } else {
        gmLoginRateLimitRegisterFailure($rlKey);
        $st = $bayidb->prepare('SELECT id, kullanici_adi, ad_soyad, email FROM bayiler WHERE kullanici_adi = ? OR email = ? LIMIT 1');
        $st->execute([$girdi, $girdi]);
        $bayi = $st->fetch(PDO::FETCH_ASSOC);

        if ($bayi) {
            $hedef = trim((string) ($bayi['email'] ?? ''));
            if ($hedef !== '' && filter_var($hedef, FILTER_VALIDATE_EMAIL)) {
                $kod = (string) random_int(100000, 999999);
                $gonderim = gmSifreSifirlamaKoduGonder($db, $hedef, (string) $bayi['ad_soyad'], $kod, (int) (BAYI_SIFIRLAMA_KOD_SURE / 60));
                if ($gonderim['ok']) {
                    $_SESSION['bayi_sifirlama_kod_hash'] = password_hash($kod, PASSWORD_DEFAULT);
                    $_SESSION['bayi_sifirlama_bayi_id'] = (int) $bayi['id'];
                    $_SESSION['bayi_sifirlama_kadi'] = (string) $bayi['kullanici_adi'];
                    $_SESSION['bayi_sifirlama_zaman'] = time() + BAYI_SIFIRLAMA_KOD_SURE;
                    $_SESSION['bayi_maskeli_eposta'] = gmEpostaMaskele($hedef);
                    unset($_SESSION['bayi_sifirlama_onaylandi'], $_SESSION['bayi_sifirlama_kod']);
                    $redirect('2');
                } else {
                    error_log('bayi sifre reset mail: ' . (string) ($gonderim['message'] ?? ''));
                }
            }
        }
        $basari = $generic;
    }
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['kod_dogrula'])) {
    if (!gmBayiCsrfValidate($_POST['csrf_token'] ?? null)) {
        $hata = 'Güvenlik doğrulaması başarısız. Tekrar deneyin.';
        $adim = '2';
    } else {
    $girilen = trim((string) ($_POST['kod'] ?? ''));
    $rlKod = 'bayi-reset-kod:' . (string) ($_SESSION['bayi_sifirlama_bayi_id'] ?? '0');
    if (!isset($_SESSION['bayi_sifirlama_kod_hash']) && !isset($_SESSION['bayi_sifirlama_kod'])) {
        $redirect('1');
    }
    if (gmLoginRateLimitIsBlocked($rlKod)) {
        $hata = 'Çok fazla hatalı kod. Lütfen sonra tekrar deneyin.';
        $adim = '2';
    } elseif (time() > (int) ($_SESSION['bayi_sifirlama_zaman'] ?? 0)) {
        $hata = 'Kodun süresi doldu. Lütfen yeniden kod isteyin.';
        unset($_SESSION['bayi_sifirlama_kod'], $_SESSION['bayi_sifirlama_kod_hash'], $_SESSION['bayi_sifirlama_zaman']);
        $adim = '1';
    } else {
        $hash = (string) ($_SESSION['bayi_sifirlama_kod_hash'] ?? '');
        $legacy = (string) ($_SESSION['bayi_sifirlama_kod'] ?? '');
        $okKod = ($hash !== '' && password_verify($girilen, $hash))
            || ($legacy !== '' && hash_equals($legacy, $girilen));
        if ($okKod) {
            $_SESSION['bayi_sifirlama_onaylandi'] = true;
            unset($_SESSION['bayi_sifirlama_kod'], $_SESSION['bayi_sifirlama_kod_hash'], $_SESSION['bayi_sifirlama_zaman']);
            gmLoginRateLimitRegisterSuccess($rlKod);
            $redirect('3');
        } else {
            gmLoginRateLimitRegisterFailure($rlKod);
            $hata = 'Girdiğiniz kod hatalı.';
            $adim = '2';
        }
    }
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['sifre_kaydet'])) {
    if (!gmBayiCsrfValidate($_POST['csrf_token'] ?? null)) {
        $hata = 'Güvenlik doğrulaması başarısız. Tekrar deneyin.';
        $adim = '3';
    } elseif (empty($_SESSION['bayi_sifirlama_onaylandi'])) {
        $redirect('1');
    }
    $bayiId = (int) ($_SESSION['bayi_sifirlama_bayi_id'] ?? 0);
    $sifre1 = (string) ($_POST['sifre1'] ?? '');
    $sifre2 = (string) ($_POST['sifre2'] ?? '');

    if ($bayiId <= 0) {
        session_unset();
        $hata = 'Oturum geçersiz. Baştan deneyin.';
        $adim = '1';
    } elseif (strlen($sifre1) < 6) {
        $hata = 'Şifre en az 6 karakter olmalıdır.';
        $adim = '3';
    } elseif ($sifre1 !== $sifre2) {
        $hata = 'Şifreler eşleşmiyor.';
        $adim = '3';
    } else {
        $hash = password_hash($sifre1, PASSWORD_BCRYPT);
        $ok = $bayidb->prepare('UPDATE bayiler SET sifre = ? WHERE id = ?')->execute([$hash, $bayiId]);
        if ($ok) {
            gmBayiRememberDeleteByBayi($bayidb, $bayiId);
            gmBayiRememberClearCookie();
            require_once dirname(__DIR__) . '/inc/giris-form-hatirla-helper.php';
            gmGirisFormHatirlaTemizle(gmBayiFormRememberCookieName());
            session_unset();
            $basari = 'Şifreniz güncellendi. Yeni şifrenizle giriş yapabilirsiniz.';
            $adim = '4';
        } else {
            $hata = 'Şifre kaydedilemedi. Tekrar deneyin.';
            $adim = '3';
        }
    }
}
?>
<!DOCTYPE html>
<html lang="tr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?= htmlspecialchars(gmPageTitleBayi('Şifre Kurtarma'), ENT_QUOTES, 'UTF-8') ?></title>
    <script src="/assets/vendor/tailwind/tailwindcss.min.js"></script>
    <link href="/assets/vendor/fonts/inter.css" rel="stylesheet">
    <link rel="stylesheet" href="/assets/vendor/fontawesome/css/all.min.css">
    <style>
        body { font-family: 'Inter', sans-serif; }
        .input-corporate { background: #f8fafc; border: 1px solid #e2e8f0; transition: all 0.3s ease; }
        .input-corporate:focus { background: #fff; border-color: #2563eb; box-shadow: 0 0 0 4px rgba(37,99,235,.1); outline: none; }
        .btn-gradient { background-size: 200% auto; background-image: linear-gradient(to right, #1e3a8a, #2563eb, #1e3a8a); }
        .login-form button[type="submit"] { padding: 0.75rem 1rem !important; font-size: 0.875rem !important; }
    </style>
</head>
<body class="min-h-screen flex bg-white text-slate-800">
    <div class="hidden lg:flex lg:w-1/2 bg-slate-900 items-center justify-center p-12 text-white">
        <div class="max-w-md">
            <i class="fa-solid fa-shield-halved text-4xl mb-6 text-indigo-400"></i>
            <h1 class="text-3xl font-bold mb-4">Güvenli şifre sıfırlama</h1>
            <p class="text-slate-300 text-sm leading-relaxed">Kayıtlı e-posta adresinize gönderilen kod ile bayi paneli şifrenizi güvenle yenileyebilirsiniz.</p>
        </div>
    </div>
    <div class="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div class="w-full max-w-md">
            <a href="login" class="text-sm font-semibold text-slate-400 hover:text-blue-600 mb-2 inline-flex items-center gap-1"><i class="fa-solid fa-arrow-left text-xs"></i> Girişe dön</a>
            <h2 class="text-2xl font-extrabold text-slate-900 mt-4">Şifre kurtarma</h2>
            <p class="text-sm text-slate-500 mt-2 mb-6">
                <?php
                echo match ($adim) {
                    '2' => 'E-postanıza gelen 6 haneli kodu girin.',
                    '3' => 'Yeni şifrenizi belirleyin.',
                    '4' => 'İşlem tamamlandı.',
                    default => 'Kullanıcı adı veya e-posta ile hesabınızı bulun.',
                };
                ?>
            </p>

            <?php if ($hata !== ''): ?>
            <div class="mb-4 p-4 rounded-xl bg-rose-50 border border-rose-100 text-rose-700 text-sm font-semibold"><?= htmlspecialchars($hata, ENT_QUOTES, 'UTF-8') ?></div>
            <?php endif; ?>
            <?php if ($basari !== ''): ?>
            <div class="mb-4 p-4 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 text-sm font-semibold"><?= htmlspecialchars($basari, ENT_QUOTES, 'UTF-8') ?></div>
            <?php endif; ?>

            <?php if ($adim === '1'): ?>
            <form method="POST" class="space-y-4 login-form">
                <?= gmBayiCsrfField() ?>
                <input type="text" name="kurtarma_bilgisi" required placeholder="Kullanıcı adı veya e-posta" class="input-corporate w-full rounded-xl py-3.5 px-4 text-sm">
                <button type="submit" name="kurtarma_baslat" class="btn-gradient w-full text-white font-bold rounded-xl">Kod gönder</button>
            </form>
            <?php elseif ($adim === '2'): ?>
            <form method="POST" class="space-y-4 login-form">
                <?= gmBayiCsrfField() ?>
                <p class="text-sm text-center text-slate-600 bg-blue-50 p-3 rounded-xl">Kod: <strong><?= htmlspecialchars((string) ($_SESSION['bayi_maskeli_eposta'] ?? ''), ENT_QUOTES, 'UTF-8') ?></strong></p>
                <input type="text" name="kod" required maxlength="6" placeholder="000000" class="input-corporate w-full rounded-xl py-3.5 text-center text-2xl font-black tracking-widest text-blue-600">
                <button type="submit" name="kod_dogrula" class="btn-gradient w-full text-white font-bold rounded-xl">Kodu onayla</button>
            </form>
            <?php elseif ($adim === '3'): ?>
            <?php if (!empty($_SESSION['bayi_sifirlama_kadi'])): ?>
            <p class="text-xs text-slate-500 mb-3 text-center">Hesap: <strong><?= htmlspecialchars((string) $_SESSION['bayi_sifirlama_kadi'], ENT_QUOTES, 'UTF-8') ?></strong></p>
            <?php endif; ?>
            <form method="POST" class="space-y-4 login-form">
                <?= gmBayiCsrfField() ?>
                <input type="password" name="sifre1" required minlength="6" placeholder="Yeni şifre" class="input-corporate w-full rounded-xl py-3.5 px-4 text-sm">
                <input type="password" name="sifre2" required minlength="6" placeholder="Şifre tekrar" class="input-corporate w-full rounded-xl py-3.5 px-4 text-sm">
                <button type="submit" name="sifre_kaydet" class="btn-gradient w-full text-white font-bold rounded-xl">Şifreyi güncelle</button>
            </form>
            <?php elseif ($adim === '4'): ?>
            <a href="login" class="btn-gradient block w-full text-center text-white font-bold py-3 rounded-xl">Giriş yap</a>
            <?php endif; ?>
        </div>
    </div>
</body>
</html>
