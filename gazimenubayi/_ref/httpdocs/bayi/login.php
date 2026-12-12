<?php
declare(strict_types=1);

ob_start();
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

require_once __DIR__ . '/baglan.php';
require_once dirname(__DIR__) . '/inc/bayi-auth-helper.php';
require_once __DIR__ . '/inc/csrf.php';
require_once __DIR__ . '/../panel/app/includes/genel-ayarlar-helper.php';
require_once __DIR__ . '/../panel/app/includes/login-rate-limit.php';

if (isset($_SESSION['bayi_id'])) {
    header('Location: index');
    exit;
}

gmBayiRememberAutoLogin($bayidb);

$hatirla = gmBayiRememberFormPrefill();
$hatirlanan_user = $hatirla['kadi'];
$hatirla_isaretli = $hatirla['hatirla'];

if (isset($_POST['bayi_giris'])) {
    if (!gmBayiCsrfValidate($_POST['csrf_token'] ?? null)) {
        header('Location: login?durum=csrf');
        exit;
    }

    $kadi = trim((string) ($_POST['kullanici_adi'] ?? ''));
    $sifre = (string) ($_POST['sifre'] ?? '');
    $remember = isset($_POST['beni_hatirla']);
    $rlKey = 'bayi:' . mb_strtolower($kadi);

    if ($kadi === '' || $sifre === '') {
        header('Location: login?durum=bos');
        exit;
    }

    if (gmLoginRateLimitIsBlocked($rlKey)) {
        header('Location: login?durum=rate');
        exit;
    }

    $sonuc = gmBayiLoginAttempt($bayidb, $kadi, $sifre, $remember);
    if (!$sonuc['ok']) {
        gmLoginRateLimitRegisterFailure($rlKey);
        $durum = (string) ($sonuc['durum'] ?? 'hata');
        if ($durum === '2fa_mail') {
            header('Location: login?durum=2fa_mail&mesaj=' . rawurlencode((string) ($sonuc['message'] ?? '')));
        } else {
            header('Location: login?durum=' . rawurlencode($durum));
        }
        exit;
    }
    gmLoginRateLimitRegisterSuccess($rlKey);
    if (!empty($sonuc['needs_2fa'])) {
        header('Location: iki-asamali-dogrula');
        exit;
    }

    gmBayiGirisSonrasiYonlendir($sonuc['bayi']);
}

$durum = (string) ($_GET['durum'] ?? '');
?>
<!DOCTYPE html>
<html lang="tr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title><?= htmlspecialchars(gmPageTitleBayi('Bayi Girişi'), ENT_QUOTES, 'UTF-8') ?></title>
    <script src="/assets/vendor/tailwind/tailwindcss.min.js"></script>
    <link href="/assets/vendor/fonts/inter.css" rel="stylesheet">
    <script src="/assets/vendor/sweetalert2/sweetalert2.all.min.js"></script>
    <link rel="stylesheet" href="/assets/vendor/fontawesome/css/all.min.css">
    <style>
        body { font-family: 'Inter', sans-serif; background-color: #ffffff; overflow-x: hidden; }
        @keyframes fadeUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes imageReveal { from { opacity: 0; transform: scale(1.05); } to { opacity: 1; transform: scale(1); } }
        .animate-fade-up { opacity: 0; animation: fadeUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        .animate-image { animation: imageReveal 1.5s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        .delay-100 { animation-delay: 100ms; }
        .delay-200 { animation-delay: 200ms; }
        .delay-300 { animation-delay: 300ms; }
        .delay-400 { animation-delay: 400ms; }
        .input-corporate { background: #f8fafc; border: 1px solid #e2e8f0; transition: all 0.3s ease; }
        .input-corporate:focus { background: #ffffff; border-color: #2563eb; box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.1); outline: none; }
        input:-webkit-autofill, input:-webkit-autofill:hover, input:-webkit-autofill:focus, input:-webkit-autofill:active {
            -webkit-box-shadow: 0 0 0 30px #f8fafc inset !important; -webkit-text-fill-color: #0f172a !important;
        }
        input:focus:-webkit-autofill { -webkit-box-shadow: 0 0 0 30px #ffffff inset !important; }
        .btn-gradient { background-size: 200% auto; transition: 0.5s; background-image: linear-gradient(to right, #1e3a8a 0%, #2563eb 51%, #1e3a8a 100%); }
        .btn-gradient:hover { background-position: right center; }
        .login-form { margin-bottom: 0; }
        .login-form button[type="submit"] {
            box-sizing: border-box; padding: 0.75rem 1rem !important; font-size: 0.875rem !important;
            line-height: 1.25rem !important; font-weight: 700 !important; min-height: unset !important; height: auto !important; border: none !important;
        }
        .login-register-hint { margin-top: 1rem; }
    </style>
</head>
<body class="min-h-screen flex text-slate-800">

    <div class="hidden lg:flex lg:w-1/2 relative bg-slate-900 overflow-hidden items-center justify-center">
        <div class="absolute inset-0 z-0 opacity-40 animate-image" style="background-image: url('https://images.unsplash.com/photo-1556745750-6826c38d585a?auto=format&fit=crop&w=1920&q=80'); background-size: cover; background-position: center;"></div>
        <div class="absolute inset-0 z-10 bg-gradient-to-t from-slate-900 via-slate-900/80 to-transparent"></div>
        <div class="absolute inset-0 z-10 bg-indigo-900/30 mix-blend-multiply"></div>
        <div class="relative z-20 w-full max-w-lg px-12 animate-fade-up">
            <div class="inline-flex items-center justify-center w-16 h-16 rounded-xl bg-white/10 backdrop-blur-md border border-white/20 mb-8 text-white">
                <i class="fa-solid fa-handshake text-3xl"></i>
            </div>
            <h1 class="text-4xl font-bold text-white mb-6 leading-tight">Bayi Ağına Katılın, Kazanın</h1>
            <p class="text-lg text-slate-300 mb-8 font-light leading-relaxed">
                GaziMenu bayi paneli ile davet kodunuzu paylaşın, getirdiğiniz işletmelerden komisyon kazanın.
            </p>
        </div>
    </div>

    <div class="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12 lg:p-24 relative bg-white">
        <div class="absolute top-0 right-0 w-64 h-64 bg-indigo-50 rounded-full blur-3xl -z-10 lg:hidden opacity-50"></div>
        <div class="w-full max-w-md animate-fade-up delay-100">
            <div class="mb-10 lg:mb-12">
                <a href="/" class="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-400 hover:text-blue-600 transition mb-2">
                    <i class="fa-solid fa-arrow-left text-xs"></i> Ana Sayfaya Dön
                </a>
                <h2 class="text-3xl font-extrabold text-slate-900 tracking-tight">
                    GAZİ<span class="text-blue-600">MENU</span> <span class="text-slate-400 font-light">| Bayi</span>
                </h2>
                <p class="mt-3 text-slate-500 font-medium">Bayi paneline erişmek için giriş yapın.</p>
            </div>

            <form action="" method="POST" class="space-y-6 login-form">
                <?= gmBayiCsrfField() ?>
                <div class="animate-fade-up delay-200">
                    <label for="kullanici_adi" class="block text-sm font-semibold text-slate-700 mb-2">Kullanıcı Adı</label>
                    <div class="relative group">
                        <div class="absolute inset-y-0 left-0 flex items-center pl-4 pointer-events-none">
                            <i class="fa-solid fa-user text-slate-400 group-focus-within:text-blue-600"></i>
                        </div>
                        <input id="kullanici_adi" name="kullanici_adi" type="text" required
                            value="<?= htmlspecialchars($hatirlanan_user, ENT_QUOTES, 'UTF-8') ?>"
                            placeholder="bayi_kullanici_adi"
                            class="input-corporate block w-full rounded-xl py-3.5 pl-11 pr-4 text-slate-900 text-sm font-medium placeholder:text-slate-400">
                    </div>
                </div>

                <div class="animate-fade-up delay-300">
                    <label for="sifre" class="block text-sm font-semibold text-slate-700 mb-2">Şifre</label>
                    <div class="relative group">
                        <div class="absolute inset-y-0 left-0 flex items-center pl-4 pointer-events-none">
                            <i class="fa-solid fa-lock text-slate-400 group-focus-within:text-blue-600"></i>
                        </div>
                        <input id="sifre" name="sifre" type="password" required placeholder="••••••••"
                            autocomplete="current-password"
                            class="input-corporate block w-full rounded-xl py-3.5 pl-11 pr-4 text-slate-900 text-sm font-medium placeholder:text-slate-400">
                    </div>
                    <a href="sifremi-unuttum" class="inline-block mt-2 text-sm font-semibold text-blue-600 hover:text-blue-700">Şifremi Unuttum?</a>
                </div>

                <div class="flex items-center animate-fade-up delay-400">
                    <input id="beni_hatirla" name="beni_hatirla" type="checkbox" <?= $hatirla_isaretli ? 'checked' : '' ?>
                        class="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer">
                    <label for="beni_hatirla" class="ml-2.5 text-sm font-medium text-slate-600 select-none cursor-pointer">Oturumumu açık tut</label>
                </div>

                <div class="animate-fade-up delay-400 pt-2">
                    <button type="submit" name="bayi_giris"
                        class="btn-gradient w-full text-white font-bold py-3 rounded-xl text-sm shadow-md shadow-blue-500/20 flex justify-center items-center gap-2 group">
                        <span>Bayi Paneline Giriş Yap</span>
                        <i class="fa-solid fa-arrow-right-to-bracket text-sm transition-transform group-hover:translate-x-1"></i>
                    </button>
                </div>
            </form>

            <p class="login-register-hint text-center text-sm text-slate-500">
                Bayi değil misiniz?
                <a href="kayit" class="font-semibold text-blue-600 hover:text-blue-700">Başvuru yapın</a>
            </p>

            <div class="mt-6 pt-6 border-t border-slate-100 text-center animate-fade-up delay-400">
                <p class="text-xs font-medium text-slate-400">
                    <?php require_once dirname(__DIR__) . '/inc/gm-copyright.php'; echo gmCopyrightHtml(); ?>
                </p>
            </div>
        </div>
    </div>

    <?php if ($durum !== ''): ?>
    <script>
    document.addEventListener('DOMContentLoaded', function() {
        const durum = <?= json_encode($durum, JSON_THROW_ON_ERROR) ?>;
        const swalClass = { popup: 'rounded-2xl', confirmButton: 'rounded-xl px-6 py-2.5 font-semibold text-sm', title: 'text-slate-800 font-bold text-xl' };
        if (durum === 'hata') {
            Swal.fire({ icon: 'error', title: 'Giriş Başarısız', html: '<p class="text-slate-500 text-sm">Kullanıcı adı veya şifre hatalı.</p>', confirmButtonColor: '#2563eb', customClass: swalClass });
        } else if (durum === 'bos') {
            Swal.fire({ toast: true, position: 'top-end', icon: 'warning', title: 'Zorunlu alanları doldurun.', showConfirmButton: false, timer: 4000 });
        } else if (durum === 'beklemede') {
            Swal.fire({ icon: 'info', title: 'Başvuru İnceleniyor', html: '<p class="text-slate-500 text-sm">Ön onay sonrası giriş yapabilirsiniz.</p>', confirmButtonColor: '#2563eb', customClass: swalClass });
        } else if (durum === 'reddedildi') {
            Swal.fire({ icon: 'error', title: 'Başvuru Reddedildi', confirmButtonColor: '#2563eb', customClass: swalClass });
        } else if (durum === 'rate') {
            Swal.fire({ icon: 'warning', title: 'Çok fazla deneme', html: '<p class="text-slate-500 text-sm">Lütfen 15 dakika sonra tekrar deneyin.</p>', confirmButtonColor: '#2563eb', customClass: swalClass });
        } else if (durum === 'devre_disı') {
            Swal.fire({ icon: 'info', title: 'Hesap devre dışı', html: '<p class="text-slate-500 text-sm">Hesabınız geçici olarak kapatılmış. Destek ile iletişime geçin.</p>', confirmButtonColor: '#2563eb', customClass: swalClass });
        } else if (durum === 'csrf') {
            Swal.fire({ toast: true, position: 'top-end', icon: 'warning', title: 'Oturum doğrulaması başarısız. Tekrar deneyin.', showConfirmButton: false, timer: 4000 });
        }
    });
    </script>
    <?php endif; ?>
</body>
</html>
