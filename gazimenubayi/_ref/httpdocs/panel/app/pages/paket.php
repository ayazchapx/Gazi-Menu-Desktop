<?php
ob_start();
if (function_exists('gmSessionStart')) {
    gmSessionStart();
} elseif (session_status() === PHP_SESSION_NONE) {
    session_start();
}
include __DIR__ . '/../baglan.php';
require_once __DIR__ . '/../includes/fatura-bilgi-helpers.php';
require_once __DIR__ . '/../includes/paket-helper.php';
require_once __DIR__ . '/../includes/paket-odeme-eligibility.php';
require_once __DIR__ . '/../includes/paket-kampanya-helper.php';

require_once dirname(__DIR__, 3) . '/inc/bifatura-helper.php';

if (!function_exists('gmEnsureBillingTables')) {
    function gmEnsureBillingTables(PDO $db): void
    {
        gmBifaturaEnsureSchema($db);
    }
}

// Güvenlik Kontrolü
if (!isset($_SESSION['isletme_id'])) {
    header("Location: giris");
    exit;
}

$isletme_id = $_SESSION['isletme_id'];
gmEnsureBillingTables($db);
$fatura_ayarlar_url = gmFaturaAyarlarPanelUrl();

// --- İŞLEMLER (POST/GET) ---

// --- VERİ ÇEKME ---

// İşletme Detayları
$sorgu = $db->prepare("SELECT i.*, p.paket_adi, p.fiyat FROM isletmeler i 
                        LEFT JOIN paketler p ON i.paket_id = p.id 
                        WHERE i.id = ?");
$sorgu->execute([$isletme_id]);
$isletme = $sorgu->fetch(PDO::FETCH_ASSOC);
$ozelPaketFiyatHarita = gmIsletmePaketOzelFiyatHaritasi($db, (int) $isletme_id);
if (is_array($isletme) && (int) ($isletme['paket_id'] ?? 0) > 0) {
    $aktifPid = (int) $isletme['paket_id'];
    if (isset($ozelPaketFiyatHarita[$aktifPid])) {
        $isletme['fiyat_liste'] = (float) ($isletme['fiyat'] ?? 0);
        $isletme['fiyat_ozel'] = $ozelPaketFiyatHarita[$aktifPid];
        $isletme['ozel_fiyat_aktif'] = 1;
    }
}

// Fatura Bilgileri (seçilen şahıs/kurumsal profile göre)
$fatura = gmFaturaResolvedForIsletme($db, $isletme_id) ?? [];
$fatura_tam = gmFaturaBilgisiTamMi($db, $isletme_id);

// Kalan Gün Hesaplama
$bitis = new DateTime($isletme['paket_bitis_tarihi']);
$bugun = new DateTime();
$fark = $bugun->diff($bitis);
$kalan_gun = ($fark->invert == 1) ? -1 * (int)$fark->format("%a") : (int)$fark->format("%a");

// Paketler (Aylık/Yıllık Abonelikler)
$paketler_sor = $db->prepare("SELECT * FROM paketler ORDER BY fiyat ASC");
$paketler_sor->execute();
$paketler = gmPaketSiralaListe($paketler_sor->fetchAll(PDO::FETCH_ASSOC));
$paketler = gmPaketListeIsletmeFiyatUygula($db, (int) $isletme_id, $paketler);

$paket_upsell = gmPanelPaketUpsellOner($db, $isletme, $paketler);
$paket_onerilen_id = gmPanelPaketOnerilenPaketId($paketler);

$odemeGecmisiSor = $db->prepare("SELECT o.id, o.tutar, o.odeme_tarihi, o.islem_no, p.paket_adi
    FROM odemeler o
    LEFT JOIN paketler p ON p.id = o.paket_id
    WHERE o.isletme_id = ? AND o.paket_id IS NOT NULL
    ORDER BY o.id DESC
    LIMIT 20");
$odemeGecmisiSor->execute([$isletme_id]);
$odemeGecmisi = $odemeGecmisiSor->fetchAll(PDO::FETCH_ASSOC);

$faturalarSor = $db->prepare("SELECT id, belge_no, fatura_tarihi, tutar, para_birimi, durum, pdf_url, pdf_dosya_yolu, mail_gonderildi_at, source
    FROM isletme_faturalar
    WHERE isletme_id = ?
    ORDER BY COALESCE(fatura_tarihi, created_at) DESC
    LIMIT 30");
$faturalarSor->execute([$isletme_id]);
$faturalar = $faturalarSor->fetchAll(PDO::FETCH_ASSOC);

require_once dirname(__DIR__, 3) . '/inc/sanal-pos-gateway.php';
$aktifPos = gmSanalPosAktifSaglayici($db);
$paynkolayInline = ($aktifPos === 'paynkolay');
$gmParamCfg = gmSanalPosResolveConfig($db);
$gmParamReady = gmSanalPosHazir($db);
$gmSanalPosEtiket = gmSanalPosEtiket($db);

gmPaketKampanyaEnsureSchema($db);
$paketKampanyaBanner = gmPaketKampanyaBugunBanner($db);
$paketKampanyalariJson = gmPaketKampanyalariPanelJson($db);

$bifaturaPlatform = gmBifaturaPlatformAyarGetir($db);
$bifaturaAktif = (int) ($bifaturaPlatform['aktif'] ?? 0) === 1;

if (!function_exists('gmKioskOtologinTemaKodu')) {
    require_once __DIR__ . '/../includes/kiosk-sayfa-ayar.php';
}
$gmProAbonelikUi = gmKioskOtologinTemaKodu($db, (int) $isletme_id) === 'pro';
$aktif_kullanici_adi = (string) ($_SESSION['ad_soyad'] ?? 'Personel');
$gm_pro_ay_subtitle = 'ABONELİK & FATURA';
$gm_pro_ay_back_href = 'kiosk-dashboard';
$gmProSwalAccent = !empty($gmProAbonelikUi) ? '#1976d2' : '#4f46e5';

?>
<!DOCTYPE html>
<html lang="tr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?= gmPageTitleHtml('Paket & Ürün Yönetimi') ?></title>
    <link rel="stylesheet" href="/panel/assets/vendor/tailwind/tailwind-panel.css?v=1">
    <link rel="stylesheet" href="/panel/assets/vendor/fontawesome/css/all.min.css">
    <script src="/panel/assets/vendor/jquery/jquery-3.6.0.min.js"></script>
    <script src="/panel/assets/vendor/sweetalert2/sweetalert2.all.min.js"></script>
    <?php if (!empty($gmProAbonelikUi)): ?>
    <?php include __DIR__ . '/partials/kiosk-pro-abonelik-styles.php'; ?>
    <?php endif; ?>
    <style>
        @import url('/panel/assets/vendor/fonts/plus-jakarta-sans.css');
        body { font-family: 'Plus Jakarta Sans', sans-serif; background-color: #F8FAFC; overflow-x: hidden; }
        .glass-card { background: rgba(255, 255, 255, 0.95); backdrop-filter: blur(10px); }
        .modal-card { border: 1px solid #E2E8F0; box-shadow: 0 30px 70px rgba(15, 23, 42, 0.22); }
        .form-label { display: block; font-size: 11px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: #64748B; margin-bottom: 6px; }
        .form-input { width: 100%; border: 1px solid #CBD5E1; border-radius: 14px; padding: 11px 13px; font-size: 14px; color: #0F172A; background: #fff; transition: all .2s ease; }
        .form-input::placeholder { color: #94A3B8; }
        .form-input:focus { outline: none; border-color: #6366F1; box-shadow: 0 0 0 4px rgba(99,102,241,.14); }
        .modal-divider { border-top: 1px solid #F1F5F9; }
        .animate-fade-in-up { animation: fadeInUp .24s ease-out; }
        @keyframes fadeInUp {
            from { opacity: 0; transform: translateY(14px) scale(.98); }
            to { opacity: 1; transform: translateY(0) scale(1); }
        }
    </style>
    <?php include __DIR__ . '/partials/paket-secenekleri-styles.php'; ?>
</head>
<body class="text-slate-800 relative<?php echo !empty($gmProAbonelikUi) ? ' gm-pro-abonelik-body gm-pro-light-shell' : ''; ?>">

    <?php include 'navbar.php'; ?>

<?php if (!empty($gmProAbonelikUi)): ?>
<div class="gm-pro-abonelik">
    <?php include __DIR__ . '/partials/kiosk-pro-ayarlar-header.php'; ?>
<?php endif; ?>

    <main class="main-content paket-sayfa-main min-h-screen pb-6 lg:pb-0">
        <header class="paket-sayfa-baslik flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div class="min-w-0">
                <h1 class="text-xl sm:text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">
                    <span class="w-9 h-9 sm:w-10 sm:h-10 bg-indigo-600 text-white rounded-xl flex items-center justify-center text-base sm:text-lg shadow-md shadow-indigo-200 shrink-0">
                        <i class="fa-solid fa-cube"></i>
                    </span>
                    <span class="min-w-0">Abonelik &amp; <span class="text-indigo-600">Fatura</span></span>
                </h1>
                <p class="paket-sayfa-baslik-alt text-slate-500 text-sm font-medium">İşletmenizin paket detaylarını, faturalarını ve ödeme geçmişini yönetin.</p>
            </div>
        </header>

        <div class="paket-sayfa-wrap space-y-6 sm:space-y-8 lg:space-y-10 pb-6 lg:pb-10">

            <?php if (!$fatura_tam): ?>
            <div class="p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center gap-3 bg-amber-50 text-amber-900 border border-amber-200">
                <div class="flex items-start gap-3 flex-1">
                    <i class="fa-solid fa-file-invoice text-xl shrink-0 mt-0.5 text-amber-600"></i>
                    <div>
                        <p class="font-bold text-sm">Fatura bilgilerinizi giriniz</p>
                        <p class="text-xs font-medium text-amber-800/90 mt-0.5">Paket yenileme ve ödeme işlemleri için fatura bilgilerinizi tamamlamanız gerekir.</p>
                    </div>
                </div>
                <a href="<?= htmlspecialchars($fatura_ayarlar_url, ENT_QUOTES, 'UTF-8') ?>" class="shrink-0 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold transition-colors">
                    Fatura Bilgilerini Gir
                </a>
            </div>
            <?php endif; ?>

            <?php if (($_GET['hata'] ?? '') === 'fatura_zorunlu'): ?>
            <div class="p-4 rounded-2xl flex items-center gap-3 bg-rose-50 text-rose-700 border border-rose-100">
                <i class="fa-solid fa-circle-exclamation text-xl"></i>
                <span class="font-bold text-sm">Fatura bilgilerinizi giriniz. Ödeme başlatılamadı.</span>
            </div>
            <?php endif; ?>

            <?php if ($kalan_gun <= 0): ?>
            <div class="p-4 rounded-2xl flex items-start gap-3 bg-amber-50 text-amber-900 border border-amber-100">
                <i class="fa-solid fa-clock text-xl shrink-0 mt-0.5"></i>
                <div class="text-sm font-medium leading-relaxed">
                    <p class="font-bold mb-1">Paket süreniz doldu</p>
                    <p>Yenileme ödemesi yapılmazsa aboneliğiniz paket bitişinden <strong>3 gün sonra otomatik iptal</strong> edilir. İade yapılmaz. Detay: <a href="/iptal-iade" target="_blank" rel="noopener" class="text-indigo-600 font-bold underline">İptal &amp; İade Politikası</a></p>
                </div>
            </div>
            <?php endif; ?>

            <!-- Özet: tam genişlik iki sütun -->
            <div class="paket-ozet-grid">
                <!-- Mevcut Paket Kartı -->
                <div class="bg-white rounded-2xl p-6 lg:p-8 border border-slate-200 flex flex-col justify-between relative overflow-hidden">
                    <!-- Arka plan motifi -->
                    <div class="absolute -right-6 -top-6 bg-slate-50 w-32 h-32 rounded-full z-0 opacity-50"></div>
                    <div class="relative z-10">
                        <div class="flex items-center justify-between mb-6">
                            <div class="flex items-center gap-3">
                                <div class="w-10 h-10 rounded-lg flex items-center justify-center bg-indigo-50 text-indigo-600">
                                    <i class="fa-solid fa-cube text-lg"></i>
                                </div>
                                <div>
                                    <p class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Mevcut Paketiniz</p>
                                    <h3 class="font-bold text-slate-800 text-base leading-tight"><?php echo htmlspecialchars($isletme['paket_adi'] ?? 'Paket Yok'); ?></h3>
                                </div>
                            </div>
                            <span class="px-3 py-1.5 rounded-lg text-xs font-bold <?php echo ($kalan_gun > 0) ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' : 'bg-red-50 text-red-600 border border-red-100'; ?>">
                                <?php echo ($kalan_gun > 0) ? 'AKTİF' : 'SÜRE BİTTİ'; ?>
                            </span>
                        </div>
                        <div class="grid grid-cols-2 gap-4 mt-6">
                            <div class="bg-slate-50 rounded-xl p-4 border border-slate-100">
                                <p class="text-[10px] font-black uppercase text-slate-400 mb-1">Bitiş Tarihi</p>
                                <p class="text-sm font-bold text-slate-700"><?php echo date("d.m.Y", strtotime($isletme['paket_bitis_tarihi'])); ?></p>
                            </div>
                            <div class="bg-slate-50 rounded-xl p-4 border border-slate-100">
                                <p class="text-[10px] font-black uppercase text-slate-400 mb-1">Kalan Süre</p>
                                <p class="text-sm font-bold <?php echo ($kalan_gun < 5) ? 'text-rose-600' : 'text-emerald-600'; ?>"><?php echo max(0, $kalan_gun); ?> Gün</p>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Fatura Bilgileri Kartı -->
                <div class="bg-white rounded-2xl p-6 lg:p-8 border border-slate-200 flex flex-col justify-between relative group hover:border-indigo-200 transition-colors">
                    <div class="relative z-10">
                        <div class="flex items-center justify-between mb-6">
                            <div class="flex items-center gap-3">
                                <div class="w-10 h-10 rounded-lg flex items-center justify-center bg-blue-50 text-blue-500">
                                    <i class="fa-solid fa-file-invoice text-lg"></i>
                                </div>
                                <h3 class="font-bold text-slate-800 text-base">Fatura Bilgileri</h3>
                            </div>
                            <a href="<?= htmlspecialchars($fatura_ayarlar_url, ENT_QUOTES, 'UTF-8') ?>" class="w-8 h-8 rounded-lg bg-slate-50 text-slate-400 border border-slate-200 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 transition-colors flex items-center justify-center" title="Fatura ayarlarında düzenle">
                                <i class="fa-solid fa-pen text-xs"></i>
                            </a>
                        </div>
                        <?php if($fatura): ?>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                                <div>
                                    <p class="text-[10px] font-black uppercase text-slate-400 mb-0.5">Ünvan / Ad Soyad</p>
                                    <p class="font-bold text-slate-700 truncate"><?php echo htmlspecialchars($fatura['unvan'], ENT_QUOTES, 'UTF-8'); ?></p>
                                </div>
                                <div>
                                    <p class="text-[10px] font-black uppercase text-slate-400 mb-0.5">Vergi / T.C. No</p>
                                    <p class="font-bold text-slate-700 truncate"><?php echo htmlspecialchars($fatura['vergi_no'] ?? '-', ENT_QUOTES, 'UTF-8'); ?></p>
                                </div>
                                <div>
                                    <p class="text-[10px] font-black uppercase text-slate-400 mb-0.5">Vergi Dairesi</p>
                                    <p class="font-bold text-slate-700 truncate"><?php
                                        $vdGoster = trim((string) ($fatura['vergi_dairesi'] ?? ''));
                                        if ($vdGoster === '' || $vdGoster === '-') { $vdGoster = '—'; }
                                        echo htmlspecialchars($vdGoster, ENT_QUOTES, 'UTF-8');
                                    ?></p>
                                </div>
                                <div>
                                    <p class="text-[10px] font-black uppercase text-slate-400 mb-0.5">İl / İlçe</p>
                                    <p class="font-bold text-slate-700 truncate"><?php echo htmlspecialchars(($fatura['ilce'] ?? '') . ' / ' . ($fatura['il'] ?? ''), ENT_QUOTES, 'UTF-8'); ?></p>
                                </div>
                            </div>
                        <?php else: ?>
                            <div class="text-center py-6 bg-slate-50 rounded-xl border border-slate-100 border-dashed">
                                <p class="text-sm text-slate-500 mb-3">Fatura bilginiz eksik. Ödeme yapabilmek için tamamlayın.</p>
                                <a href="<?= htmlspecialchars($fatura_ayarlar_url, ENT_QUOTES, 'UTF-8') ?>" class="inline-flex items-center gap-2 text-indigo-600 text-xs font-bold hover:text-indigo-700 transition-colors">
                                    <i class="fa-solid fa-plus"></i> Bilgileri Ekle
                                </a>
                            </div>
                        <?php endif; ?>
                    </div>
                    <?php if (!$fatura_tam): ?>
                    <a href="<?= htmlspecialchars($fatura_ayarlar_url, ENT_QUOTES, 'UTF-8') ?>" class="mt-5 w-full py-2.5 rounded-lg text-sm font-bold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors inline-flex items-center justify-center">
                        <i class="fa-solid fa-triangle-exclamation mr-1.5"></i> Lütfen bilgileri tamamlayın
                    </a>
                    <?php endif; ?>
                </div>
            </div>

            <?php include __DIR__ . '/partials/paket-secenekleri-bolum.php'; ?>

            <?php
            if (is_array($paket_upsell)) {
                include __DIR__ . '/partials/paket-upsell-banner.php';
            }
            ?>

            <?php include __DIR__ . '/partials/paket-kampanya-banner.php'; ?>

            <div class="paket-alt-grid">
                <!-- Paket Alım Geçmişi -->
                <div class="bg-white rounded-2xl p-6 lg:p-8 border border-slate-200 shadow-sm flex flex-col">
                    <div class="flex items-center justify-between mb-6">
                        <div class="flex items-center gap-3">
                            <div class="w-10 h-10 rounded-lg flex items-center justify-center bg-slate-50 text-slate-500">
                                <i class="fa-solid fa-clock-rotate-left text-lg"></i>
                            </div>
                            <h3 class="font-bold text-slate-800 text-base">Paket Alım Geçmişi</h3>
                        </div>
                    </div>
                    <?php if (empty($odemeGecmisi)): ?>
                        <div class="text-center py-8 bg-slate-50 rounded-xl border border-slate-100 border-dashed flex-1 flex flex-col items-center justify-center">
                            <i class="fa-solid fa-receipt text-2xl text-slate-300 mb-2"></i>
                            <p class="text-sm text-slate-500 font-medium">Henüz paket ödemesi bulunmuyor.</p>
                        </div>
                    <?php else: ?>
                        <div class="space-y-3 flex-1 overflow-y-auto max-h-[300px] pr-2" style="scrollbar-width: thin; scrollbar-color: #cbd5e1 transparent;">
                            <?php foreach ($odemeGecmisi as $o): ?>
                                <div class="bg-slate-50 border border-slate-100 rounded-xl p-4 flex items-center justify-between hover:border-slate-200 transition-colors">
                                    <div>
                                        <p class="text-sm font-bold text-slate-700 mb-0.5"><?php echo htmlspecialchars($o['paket_adi'] ?? 'Paket Ödemesi'); ?></p>
                                        <div class="flex items-center gap-2 text-[11px] font-medium text-slate-500">
                                            <span><i class="fa-regular fa-calendar mr-1"></i> <?php echo !empty($o['odeme_tarihi']) ? date('d.m.Y H:i', strtotime($o['odeme_tarihi'])) : '-'; ?></span>
                                            <span class="text-slate-300">•</span>
                                            <span>İşlem: <?php echo htmlspecialchars($o['islem_no'] ?? '-'); ?></span>
                                        </div>
                                    </div>
                                    <div class="text-sm font-black text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-lg">
                                        ₺<?php echo number_format((float)$o['tutar'], 2, ',', '.'); ?>
                                    </div>
                                </div>
                            <?php endforeach; ?>
                        </div>
                    <?php endif; ?>
                </div>

                <!-- Faturalar -->
                <div class="bg-white rounded-2xl p-6 lg:p-8 border border-slate-200 shadow-sm flex flex-col">
                    <div class="flex items-center justify-between mb-6">
                        <div class="flex items-center gap-3">
                            <div class="w-10 h-10 rounded-lg flex items-center justify-center bg-slate-50 text-slate-500">
                                <i class="fa-solid fa-file-invoice-dollar text-lg"></i>
                            </div>
                            <h3 class="font-bold text-slate-800 text-base">E-Faturalar</h3>
                        </div>
                        <?php if ($bifaturaAktif): ?>
                            <span class="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100">BiFatura aktif</span>
                        <?php endif; ?>
                    </div>
                    <?php if (empty($faturalar)): ?>
                        <div class="text-center py-8 bg-slate-50 rounded-xl border border-slate-100 border-dashed flex-1 flex flex-col items-center justify-center">
                            <i class="fa-solid fa-file-excel text-2xl text-slate-300 mb-2"></i>
                            <p class="text-sm text-slate-500 font-medium">Henüz fatura kaydı bulunmuyor.</p>
                            <?php if ($bifaturaAktif): ?>
                                <p class="text-xs text-slate-400 mt-1">Ödeme sonrası e-faturanız otomatik kesilir ve burada görünür.</p>
                            <?php endif; ?>
                        </div>
                    <?php else: ?>
                        <div class="space-y-3 flex-1 overflow-y-auto max-h-[300px] pr-2" style="scrollbar-width: thin; scrollbar-color: #cbd5e1 transparent;">
                            <?php foreach ($faturalar as $f): ?>
                                <div class="bg-slate-50 border border-slate-100 rounded-xl p-4 flex items-center justify-between gap-3 hover:border-slate-200 transition-colors">
                                    <div>
                                        <div class="text-sm font-bold text-slate-700 mb-0.5 flex items-center gap-2">
                                            <?php echo htmlspecialchars($f['belge_no'] ?: ('FAT-' . $f['id'])); ?>
                                            <?php
                                            $durum = strtolower((string) ($f['durum'] ?? ''));
                                            if (str_starts_with($durum, 'iptal') || str_starts_with($durum, 'fail')): ?>
                                                <span class="px-2 py-0.5 bg-rose-100 text-rose-700 rounded text-[9px] uppercase tracking-wider">İptal</span>
                                            <?php elseif ($durum === 'bekliyor'): ?>
                                                <span class="px-2 py-0.5 bg-amber-100 text-amber-700 rounded text-[9px] uppercase tracking-wider">Kesiliyor</span>
                                            <?php else: ?>
                                                <span class="px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded text-[9px] uppercase tracking-wider">Kesildi</span>
                                            <?php endif; ?>
                                        </div>
                                        <div class="text-[11px] font-medium text-slate-500 flex items-center gap-2 flex-wrap">
                                            <span><i class="fa-regular fa-calendar"></i> <?php echo !empty($f['fatura_tarihi']) ? date('d.m.Y', strtotime($f['fatura_tarihi'])) : '-'; ?></span>
                                            <?php if (!empty($f['mail_gonderildi_at'])): ?>
                                                <span class="text-emerald-600"><i class="fa-solid fa-envelope-circle-check"></i> E-posta gönderildi</span>
                                            <?php endif; ?>
                                        </div>
                                    </div>
                                    <div class="text-right flex flex-col items-end gap-1.5">
                                        <div class="text-sm font-black text-slate-800 bg-white px-2 py-1 rounded border border-slate-200">
                                            <?php echo number_format((float)$f['tutar'], 2, ',', '.'); ?> <?php echo htmlspecialchars($f['para_birimi'] ?? 'TRY'); ?>
                                        </div>
                                        <?php
                                        $pdfHref = gmBifaturaFaturaPdfHref($f, true);
                                        if ($pdfHref !== '' && $pdfHref !== null): ?>
                                            <a href="<?php echo htmlspecialchars($pdfHref); ?>" class="text-[10px] text-indigo-600 font-bold hover:text-indigo-800 transition-colors inline-flex items-center gap-1 bg-indigo-50 px-2 py-1 rounded">
                                                <i class="fa-solid fa-file-pdf"></i> PDF
                                            </a>
                                        <?php elseif ($durum === 'bekliyor'): ?>
                                            <span class="text-[10px] text-amber-700 font-medium">Kesilince PDF burada</span>
                                        <?php endif; ?>
                                    </div>
                                </div>
                            <?php endforeach; ?>
                        </div>
                    <?php endif; ?>
                </div>
            </div>

        </div>
    </main>

<?php if (!empty($gmProAbonelikUi)): ?>
</div>
<?php endif; ?>

<script>
        document.addEventListener('DOMContentLoaded', function () {
            var gmProSwalAccent = <?php echo json_encode($gmProSwalAccent); ?>;
            <?php if (($_GET['hata'] ?? '') === 'fatura_zorunlu' || ($_GET['fatura'] ?? '') === 'eksik'): ?>
            if (typeof Swal !== 'undefined') {
                Swal.fire({
                    icon: 'warning',
                    title: 'Fatura bilgilerinizi giriniz',
                    text: 'Paket yenilemek için önce fatura bilgilerinizi tamamlamanız gerekir.',
                    confirmButtonText: 'Fatura Ayarlarına Git',
                    confirmButtonColor: '#d97706'
                }).then(function (r) {
                    if (r.isConfirmed) {
                        window.location.href = <?= json_encode($fatura_ayarlar_url, JSON_UNESCAPED_UNICODE) ?>;
                    }
                });
            }
            <?php elseif (($_GET['hata'] ?? '') === 'teklif_paketi'): ?>
            if (typeof Swal !== 'undefined') {
                Swal.fire({
                    icon: 'info',
                    title: 'Business paket — teklif alın',
                    text: 'Bu paket online satın alınamaz. Lütfen "Teklif Alın" butonu ile bizimle iletişime geçin.',
                    confirmButtonText: 'Tamam',
                    confirmButtonColor: '#334155'
                });
            }
            <?php elseif (($_GET['hata'] ?? '') === 'yenileme'): ?>
            if (typeof Swal !== 'undefined') {
                Swal.fire({
                    icon: 'info',
                    title: 'Yenileme henüz açık değil',
                    text: <?php echo json_encode((string) ($_GET['mesaj'] ?? 'Aktif paketinizi yalnızca bitişe 7 gün kala veya süre dolduğunda yenileyebilirsiniz.'), JSON_UNESCAPED_UNICODE); ?>,
                    confirmButtonText: 'Tamam',
                    confirmButtonColor: gmProSwalAccent
                });
            }
            <?php endif; ?>
        });
    </script>
    <?php
    include __DIR__ . '/partials/paket-ay-fiyat-script.php';
    include __DIR__ . '/partials/paket-ozellik-global-toggle-script.php';
    if (is_array($paket_upsell)) {
        include __DIR__ . '/partials/paket-sure-uzat-upsell-script.php';
    }
    include __DIR__ . '/partials/paket-paynkolay-inline-script.php';
    ?>
</body>
</html>

