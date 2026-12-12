<?php
ob_start();
if (function_exists('gmSessionStart')) {
    gmSessionStart();
} elseif (session_status() === PHP_SESSION_NONE) {
    session_start();
}
include __DIR__ . '/../baglan.php';

require_once __DIR__ . '/includes/permission-guard.php';
require_once __DIR__ . '/../includes/fatura-bilgi-helpers.php';
require_once __DIR__ . '/../includes/turkiye-adres-helper.php';
require_once __DIR__ . '/../includes/masa-silme-ayar.php';
require_once __DIR__ . '/../includes/qr-siparis-ayar.php';
require_once __DIR__ . '/../includes/konum-dogrulama-ayar.php';
require_once __DIR__ . '/../includes/masa-hesap-menu-ayar.php';
require_once __DIR__ . '/../includes/hizli-siparis-ayar.php';
require_once __DIR__ . '/../includes/masa-oturma-kontur.php';
require_once __DIR__ . '/../includes/odeme-yontemleri-helper.php';
// Oturum kontrolü
if (!isset($_SESSION['isletme_id'])) {
    if (!function_exists('gmPanelGirisUrlWithNext')) {
        require_once __DIR__ . '/../includes/login-next.php';
    }
    header('Location: ' . gmPanelGirisUrlWithNext((string) ($_SERVER['REQUEST_URI'] ?? '/panel/ayarlar')));
    exit;
}

$isletme_id = $_SESSION['isletme_id'];

// İşletme Bilgilerini Çek
$isletme_sor = $db->prepare("SELECT * FROM isletmeler WHERE id = ?");
$isletme_sor->execute([$isletme_id]);
$isletme = $isletme_sor->fetch(PDO::FETCH_ASSOC);

require_once __DIR__ . '/../includes/paket-odeme-eligibility.php';
$ayar_paket_kilitli = is_array($isletme) && gmPanelPaketKilitliMi($isletme);
if ($ayar_paket_kilitli && (string) ($_GET['sekme'] ?? 'genel') !== 'fatura') {
    header('Location: ayarlar?sekme=fatura');
    exit;
}

gmMasaSilmePinEnsureColumn($db);
gmMasaEkstraPinEnsureColumn($db);
gmQrSiparisEnsureColumn($db);
gmKonumDogrulamaEnsureColumn($db);
gmMasaHesapMenuEnsureColumn($db);
gmMasaOturmaKonturEnsureColumn($db);
gmHizliSiparisOnayModuEnsureColumn($db);
$masa_oturma_kontur = gmMasaOturmaKonturGetir($db, (int) $isletme_id);
require_once __DIR__ . '/../includes/masa-kalem-not-helper.php';
$masa_kalem_not_ayar = gmMasaKalemNotGetir($db, (int) $isletme_id);
$masa_kalem_not_etiket_metni = implode("\n", $masa_kalem_not_ayar['etiketler'] ?? []);
$masa_silme_pin_aktif = gmMasaSilmePinAktifMi($db, (int) $isletme_id);
$masa_ekstra_pin_aktif = gmMasaEkstraPinAktifMi($db, (int) $isletme_id);
$qr_siparis_aktif = gmQrSiparisAktifMi($isletme);
$konum_dogrulama_aktif = gmKonumDogrulamaAktifMi($isletme);
$masa_hesap_menu_aktif = gmMasaHesapMenuAktifMi($isletme);
$hizli_siparis_onay_modu = gmHizliSiparisOnayModuGetir($db, (int) $isletme_id);

$odeme_yontemleri_liste = gmOdemeYontemleriListele($db, (int) $isletme_id, false);
$odeme_yontem_aktif_sayisi = 0;
foreach ($odeme_yontemleri_liste as $__oy) {
    if ((int) ($__oy['aktif'] ?? 0) === 1) {
        $odeme_yontem_aktif_sayisi++;
    }
}

$telefon_ham = preg_replace('/[^0-9]/', '', $isletme['whatsapp'] ?? '');
$numara_uyarisi = empty($telefon_ham);
$whatsapp_kayitli = !$numara_uyarisi;
$qr_aktif_sayisi = ($qr_siparis_aktif ? 1 : 0) + ($masa_hesap_menu_aktif ? 1 : 0) + ($konum_dogrulama_aktif ? 1 : 0);
$acilis_goster = !empty($isletme['acilis_saati']) ? substr((string) $isletme['acilis_saati'], 0, 5) : '—';
$kapanis_goster = !empty($isletme['kapanis_saati']) ? substr((string) $isletme['kapanis_saati'], 0, 5) : '—';

// Fatura ve Logo Bilgileri
gmEnsureInvoiceProfileColumns($db);
$fatura_sor = $db->prepare('SELECT * FROM isletme_fatura_bilgileri WHERE isletme_id = ?');
$fatura_sor->execute([$isletme_id]);
$fatura = $fatura_sor->fetch(PDO::FETCH_ASSOC);
$inv_tip = ($fatura && (($fatura['fatura_aktif_tip'] ?? 'kurumsal') === 'sahis')) ? 'sahis' : 'kurumsal';

$klasor_adi = (string) ($isletme['subdomain_slug'] ?? '');
$logo_web_yolu = "/img/logolar/" . $klasor_adi . "/" . $isletme['logo'];
$logo_fiziksel_yolu = DIR_ROOT . $logo_web_yolu;
$menu_site_url = $klasor_adi !== '' ? 'https://' . $klasor_adi . '.gazimenu.com.tr' : '';
$menu_site_label = $klasor_adi !== '' ? $klasor_adi . '.gazimenu.com.tr' : 'Henüz atanmadı';
$logo_var = !empty($isletme['logo']) && file_exists($logo_fiziksel_yolu);

require_once __DIR__ . '/../includes/modul-yonetim.php';
require_once __DIR__ . '/../includes/platform-panel-loader.php';
require_once __DIR__ . '/../includes/panel-arayuz-ayar.php';
require_once __DIR__ . '/../includes/panel-dil-helper.php';
gmPanelDilEnsureColumn($db);
$panel_dil_kodu = gmPanelDilGetir($db, (int) $isletme_id);
$panel_diller = gmPanelDesteklenenDiller();
$module_states = gmGetIsletmeModuleStates($db, (int) $isletme_id);
$platform_modul_aktif = !empty($module_states['platform_entegrasyon']);
$kisisellestir_modul_aktif = !empty($module_states['panel_kisisellestirme']);
$panel_dil_modul_aktif = !empty($module_states['panel_dil']);
$is_bigel_mode = !empty($isletme['bigel']) || (($_GET['mode'] ?? '') === 'bigel');

$self_servis_ayar_erisim = canAccessPage('self-servis-ayar.php') && !empty($module_states['self_servis']);

$ayar_sekme_raw = (string) ($_GET['sekme'] ?? 'genel');
$ayar_sekme_izinli = ['genel', 'konum', 'guvenlik', 'fatura'];
if ($platform_modul_aktif && canAccessPage('platform-entegrasyon.php')) {
    $ayar_sekme_izinli[] = 'platform';
}
if ($platform_modul_aktif && canAccessPage('platform-kampanyalar.php')) {
    $ayar_sekme_izinli[] = 'platform-kampanyalar';
}
if ($kisisellestir_modul_aktif && canDoAction('ayar.manage')) {
    $ayar_sekme_izinli[] = 'kisisellestir';
}
if ((int) ($_SESSION['kullanici_id'] ?? 0) > 0) {
    $ayar_sekme_izinli[] = '2fa';
}
if (canAccessPage('hub-ayarlar.php')) {
    $ayar_sekme_izinli[] = 'hub';
}
if ($self_servis_ayar_erisim) {
    $ayar_sekme_izinli[] = 'self-servis';
}
$ayar_sekme = in_array($ayar_sekme_raw, $ayar_sekme_izinli, true) ? $ayar_sekme_raw : 'genel';
$ayar_form_sekme = !in_array($ayar_sekme, ['platform', 'platform-kampanyalar', 'kisisellestir', '2fa', 'hub', 'self-servis'], true);

if ($ayar_sekme === 'platform') {
    gmPlatformPanelBootstrap($db, (int) $isletme_id, 'entegrasyon');
} elseif ($ayar_sekme === 'platform-kampanyalar') {
    gmPlatformPanelBootstrap($db, (int) $isletme_id, 'kampanyalar');
}

$ayar_sekmeler = [
    'genel' => ['label' => gmPanelLang('settings.tab.general', 'Genel'), 'icon' => 'fa-store', 'hint' => gmPanelLang('settings.hint.general', 'Kimlik, iletişim ve QR')],
    'konum' => ['label' => gmPanelLang('settings.tab.location', 'Konum'), 'icon' => 'fa-location-dot', 'hint' => gmPanelLang('settings.hint.location', 'Harita ve GPS toleransı')],
    'guvenlik' => ['label' => gmPanelLang('settings.tab.security', 'Güvenlik & API'), 'icon' => 'fa-shield-halved', 'hint' => gmPanelLang('settings.hint.security', 'PIN, ödeme ve entegrasyon')],
    'fatura' => ['label' => gmPanelLang('settings.tab.invoice', 'Fatura'), 'icon' => 'fa-file-invoice', 'hint' => gmPanelLang('settings.hint.invoice', 'Kurumsal veya şahıs profili')],
];
if ((int) ($_SESSION['kullanici_id'] ?? 0) > 0) {
    $ayar_sekmeler['2fa'] = ['label' => gmPanelLang('settings.tab.2fa', '2FA'), 'icon' => 'fa-user-shield', 'hint' => gmPanelLang('settings.hint.2fa', 'İki aşamalı doğrulama')];
}
if (canAccessPage('hub-ayarlar.php')) {
    $ayar_sekmeler['hub'] = ['label' => gmPanelLang('settings.tab.hub', 'Hub Listeleme'), 'icon' => 'fa-compass', 'hint' => gmPanelLang('settings.hint.hub', 'Hub harita ve profil')];
}
if ($platform_modul_aktif && canAccessPage('platform-entegrasyon.php')) {
    $ayar_sekmeler['platform'] = ['label' => gmPanelLang('settings.tab.platform', 'Platform Entegrasyon'), 'icon' => 'fa-plug', 'hint' => gmPanelLang('settings.hint.platform', 'Yemeksepeti, Getir, Trendyol')];
}
if ($platform_modul_aktif && canAccessPage('platform-kampanyalar.php')) {
    $ayar_sekmeler['platform-kampanyalar'] = ['label' => gmPanelLang('settings.tab.platform_campaigns', 'Platform Kampanyaları'), 'icon' => 'fa-tags', 'hint' => gmPanelLang('settings.hint.platform_campaigns', 'Kupon eşleştirme ve senkron')];
}
if ($kisisellestir_modul_aktif && canDoAction('ayar.manage')) {
    $ayar_sekmeler['kisisellestir'] = ['label' => gmPanelLang('settings.tab.personalize', 'Kişiselleştir'), 'icon' => 'fa-palette', 'hint' => gmPanelLang('settings.hint.personalize', 'Panel arayüz rengi')];
}
if ($self_servis_ayar_erisim) {
    $ayar_sekmeler['self-servis'] = [
        'label' => gmPanelLang('settings.tab.self_service', 'Self Servis'),
        'icon' => 'fa-mug-saucer',
        'hint' => gmPanelLang('settings.hint.self_service', 'Kasa masası, müşteri adı ve sıra numarası'),
    ];
}

if (!empty($ayar_paket_kilitli)) {
    $ayar_sekmeler = [
        'fatura' => [
            'label' => gmPanelLang('settings.tab.invoice', 'Fatura'),
            'icon' => 'fa-file-invoice',
            'hint' => gmPanelLang('settings.hint.invoice', 'Paket yenilemek için fatura bilgilerinizi tamamlayın'),
        ],
    ];
    $ayar_sekme = 'fatura';
    $ayar_form_sekme = true;
}

$ayar_sekme_baslik = $ayar_sekmeler[$ayar_sekme]['label'] ?? gmPanelLang('settings.title', 'İşletme Ayarları');
$ayar_sekme_aciklama = $ayar_sekmeler[$ayar_sekme]['hint'] ?? gmPanelLang('settings.subtitle', 'Kimlik, menü, güvenlik ve fatura tercihleriniz tek yerde.');

if (!function_exists('gmKioskOtologinTemaKodu')) {
    require_once __DIR__ . '/../includes/kiosk-sayfa-ayar.php';
}
$gmProAyarlarUi = gmKioskOtologinTemaKodu($db, (int) $isletme_id) === 'pro';
$aktif_kullanici_adi = (string) ($_SESSION['ad_soyad'] ?? 'Personel');
$gm_pro_ay_subtitle = 'DASHBOARD AYARLARI';
$gm_pro_ay_back_href = 'kiosk-dashboard';

$proAyarIcons = [
    'genel' => 'fas fa-cog',
    'konum' => 'fas fa-map-marker-alt',
    'guvenlik' => 'fas fa-shield-alt',
    'fatura' => 'fas fa-file-invoice',
    '2fa' => 'fas fa-user-shield',
    'hub' => 'fas fa-compass',
    'platform' => 'fas fa-wifi',
    'platform-kampanyalar' => 'fas fa-tags',
    'kisisellestir' => 'fas fa-palette',
    'self-servis' => 'fas fa-mug-hot',
];

$kolon_var = false;
$kolon_isim_sira = false;
$secili = 0;
$isim_aktif = false;
$sira_aktif = false;
$masa_liste = [];
if ($ayar_sekme === 'self-servis' && $self_servis_ayar_erisim) {
    $kolon_var = (bool) $db->query("SHOW COLUMNS FROM isletmeler LIKE 'self_servis_masa_id'")->fetch(PDO::FETCH_ASSOC);
    $kolon_isim_sira = (bool) $db->query("SHOW COLUMNS FROM isletmeler LIKE 'self_servis_isim_aktif'")->fetch(PDO::FETCH_ASSOC);
    if ($kolon_var) {
        $selCols = 'self_servis_masa_id';
        if ($kolon_isim_sira) {
            $selCols .= ', self_servis_isim_aktif, self_servis_sira_aktif';
        }
        $s = $db->prepare("SELECT $selCols FROM isletmeler WHERE id = ?");
        $s->execute([(int) $isletme_id]);
        $row = $s->fetch(PDO::FETCH_ASSOC);
        if ($row) {
            $v = $row['self_servis_masa_id'] ?? null;
            $secili = $v !== null && $v !== '' ? (int) $v : 0;
            if ($kolon_isim_sira) {
                $isim_aktif = (int) ($row['self_servis_isim_aktif'] ?? 0) === 1;
                $sira_aktif = (int) ($row['self_servis_sira_aktif'] ?? 0) === 1;
            }
        }
    }
    $masalar = $db->prepare('SELECT id, masa_adi FROM masalar WHERE isletme_id = ? AND durum = 1 ORDER BY sira ASC, masa_adi ASC');
    $masalar->execute([(int) $isletme_id]);
    $masa_liste = $masalar->fetchAll(PDO::FETCH_ASSOC) ?: [];
}
$panel_i18n_cevir = $panel_dil_modul_aktif
    && isset($_GET['panel_i18n_cevir'])
    && (string) $_GET['panel_i18n_cevir'] === '1'
    && $panel_dil_kodu !== 'tr';
$panel_dil_secili = null;
foreach ($panel_diller as $pd) {
    if ((string) $pd['kod'] === $panel_dil_kodu) {
        $panel_dil_secili = $pd;
        break;
    }
}
if ($panel_dil_secili === null && $panel_diller !== []) {
    $panel_dil_secili = $panel_diller[0];
}
$panel_dil_populer = ['tr', 'en', 'de', 'fr', 'es', 'ar', 'ru'];
?>
<!DOCTYPE html>
<html lang="<?= htmlspecialchars(gmPanelAktifDilKod(), ENT_QUOTES, 'UTF-8') ?>"<?= !empty($GLOBALS['gm_panel_i18n_rtl']) ? ' dir="rtl"' : '' ?>>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title><?= gmPageTitleHtml(gmPanelLang('settings.title', 'İşletme Ayarları')) ?></title>
    <link rel="stylesheet" href="/panel/assets/vendor/tailwind/tailwind-panel.css?v=1">
    <link rel="stylesheet" href="/panel/assets/vendor/fontawesome/css/all.min.css">
    <link rel="stylesheet" href="/panel/assets/vendor/leaflet/leaflet.css" />
    <script src="/panel/assets/vendor/leaflet/leaflet.js"></script>
    <script src="/panel/assets/vendor/sweetalert2/sweetalert2.all.min.js"></script>
    <script src="/panel/js/gm-konum.js?v=3"></script>
    
    <style>
        @import url('/panel/assets/vendor/fonts/plus-jakarta-sans.css');
        body { font-family: 'Plus Jakarta Sans', sans-serif; background-color: #f8fafc; }
        .ay-panel {
            background: #fff;
            border: 1px solid #e2e8f0;
            border-radius: 1.25rem;
            box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
            min-width: 0;
        }
        .ay-section-head {
            padding: 1rem 1.25rem;
            border-bottom: 1px solid #f1f5f9;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.75rem;
        }
        .ay-section-body { padding: 1rem 1.25rem 1.25rem; }
        .ay-form-input, .ay-form-textarea {
            width: 100%;
            padding: 0.65rem 0.875rem;
            border-radius: 0.85rem;
            border: 1px solid #e2e8f0;
            outline: none;
            transition: border-color 0.15s, box-shadow 0.15s;
            font-weight: 600;
            background: #fff;
            font-size: 0.875rem;
            color: #0f172a;
        }
        .ay-form-input:focus, .ay-form-textarea:focus {
            border-color: #6366f1;
            box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.12);
        }
        .ay-label {
            display: block;
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: #94a3b8;
            margin-bottom: 0.35rem;
        }
        .ay-toggle-row {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 0.75rem;
            padding: 0.875rem 0;
            border-bottom: 1px solid #f8fafc;
        }
        .ay-toggle-row:last-child { border-bottom: none; padding-bottom: 0; }
        .ay-toggle-row:first-child { padding-top: 0; }
        .ay-toggle-row__title { font-size: 0.8125rem; font-weight: 800; color: #0f172a; line-height: 1.3; }
        .ay-toggle-row__hint { font-size: 10px; font-weight: 600; color: #64748b; margin-top: 0.25rem; line-height: 1.45; }
        .ay-switch {
            width: 2.75rem;
            height: 1.5rem;
            border-radius: 9999px;
            border: 1px solid #cbd5e1;
            background: #e2e8f0;
            appearance: none;
            flex-shrink: 0;
            cursor: pointer;
            position: relative;
            transition: background 0.2s, border-color 0.2s;
        }
        .ay-switch::after {
            content: '';
            position: absolute;
            top: 2px;
            left: 2px;
            width: 1.125rem;
            height: 1.125rem;
            border-radius: 9999px;
            background: #fff;
            box-shadow: 0 1px 3px rgba(15, 23, 42, 0.2);
            transition: transform 0.2s;
        }
        .ay-switch:checked {
            background: #4f46e5;
            border-color: #4f46e5;
        }
        .ay-switch:checked::after { transform: translateX(1.25rem); }
        .ay-hero-glow {
            position: absolute;
            border-radius: 9999px;
            filter: blur(60px);
            opacity: 0.35;
            pointer-events: none;
        }
        .ay-map-frame {
            height: clamp(200px, 42vw, 360px);
            min-height: 200px;
            width: 100%;
            overflow: hidden;
            position: relative;
            background: #e8eef5;
            border-radius: 0;
            isolation: isolate;
        }
        .ay-map-frame #map { height: 100% !important; width: 100%; margin: 0; z-index: 0; }
        .leaflet-container { background: transparent; font-family: inherit; }
        input.konum-coord-input { -moz-appearance: textfield; appearance: textfield; }
        input.konum-coord-input::-webkit-outer-spin-button,
        input.konum-coord-input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
        .ay-pin-input {
            letter-spacing: 0.5em;
            text-align: center;
            font-family: ui-monospace, monospace;
            font-size: 1.125rem;
            font-weight: 800;
        }
        .ay-kimlik {
            flex: 1;
            display: flex;
            flex-direction: column;
            gap: 0.875rem;
            min-height: 0;
        }
        .ay-kimlik-preview {
            display: flex;
            align-items: center;
            gap: 0.875rem;
            padding: 1rem 1.125rem;
            border-radius: 1rem;
            background: linear-gradient(135deg, #eef2ff 0%, #f8fafc 50%, #f1f5f9 100%);
            border: 1px solid #e2e8f0;
        }
        .ay-kimlik-preview__logo {
            width: 3.5rem;
            height: 3.5rem;
            border-radius: 0.875rem;
            overflow: hidden;
            flex-shrink: 0;
            background: #fff;
            border: 2px solid #fff;
            box-shadow: 0 4px 14px rgba(79, 70, 229, 0.18);
            display: flex;
            align-items: center;
            justify-content: center;
            color: #94a3b8;
        }
        .ay-kimlik-preview__logo img { width: 100%; height: 100%; object-fit: cover; }
        .ay-kimlik-preview__eyebrow {
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #6366f1;
            margin-bottom: 0.15rem;
        }
        .ay-kimlik-preview__name {
            font-size: 1.0625rem;
            font-weight: 800;
            color: #0f172a;
            line-height: 1.25;
            word-break: break-word;
        }
        .ay-kimlik-upload-btn {
            display: inline-flex;
            align-items: center;
            gap: 0.35rem;
            margin-top: 0.5rem;
            font-size: 11px;
            font-weight: 800;
            color: #4f46e5;
            cursor: pointer;
        }
        .ay-kimlik-upload-btn:hover { color: #4338ca; }
        .ay-kimlik-field .ay-form-input {
            font-size: 0.9375rem;
            font-weight: 700;
            padding-top: 0.75rem;
            padding-bottom: 0.75rem;
        }
        .ay-kimlik-hint {
            font-size: 10px;
            font-weight: 600;
            color: #94a3b8;
            margin-top: 0.35rem;
            line-height: 1.4;
        }
        .ay-kimlik-menu {
            margin-top: auto;
            padding-top: 0.25rem;
        }
        .ay-kimlik-menu-row {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            margin-top: 0.35rem;
        }
        .ay-kimlik-menu-url {
            flex: 1;
            min-width: 0;
            font-size: 11px;
            font-weight: 700;
            color: #475569;
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 0.75rem;
            padding: 0.55rem 0.75rem;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .ay-kimlik-copy {
            flex-shrink: 0;
            width: 2.25rem;
            height: 2.25rem;
            border-radius: 0.75rem;
            border: 1px solid #e2e8f0;
            background: #fff;
            color: #64748b;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: background 0.15s, color 0.15s, border-color 0.15s;
        }
        .ay-kimlik-copy:hover { background: #eef2ff; border-color: #c7d2fe; color: #4f46e5; }
        .ay-kimlik-copy.is-done { background: #ecfdf5; border-color: #a7f3d0; color: #059669; }
        .ay-iletisim, .ay-qr {
            flex: 1;
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
            min-height: 0;
        }
        .ay-status-strip {
            display: flex;
            align-items: flex-start;
            gap: 0.5rem;
            padding: 0.625rem 0.75rem;
            border-radius: 0.75rem;
            font-size: 10px;
            font-weight: 700;
            line-height: 1.45;
        }
        .ay-status-strip--ok { background: #ecfdf5; border: 1px solid #a7f3d0; color: #047857; }
        .ay-status-strip--warn { background: #fffbeb; border: 1px solid #fde68a; color: #b45309; }
        .ay-status-strip i { margin-top: 1px; flex-shrink: 0; }
        .ay-iletisim-channels {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 0.625rem;
        }
        .ay-channel {
            padding: 0.625rem 0.75rem;
            border-radius: 0.875rem;
            border: 1px solid #e2e8f0;
            background: #f8fafc;
        }
        .ay-channel--ig { background: linear-gradient(160deg, #fdf4ff 0%, #faf5ff 100%); border-color: #f3e8ff; }
        .ay-channel--wa { background: linear-gradient(160deg, #ecfdf5 0%, #f0fdf4 100%); border-color: #bbf7d0; }
        .ay-channel__head {
            display: flex;
            align-items: center;
            gap: 0.4rem;
            margin-bottom: 0.4rem;
        }
        .ay-channel__icon {
            width: 1.5rem;
            height: 1.5rem;
            border-radius: 0.5rem;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.7rem;
            color: #fff;
        }
        .ay-channel--ig .ay-channel__icon { background: linear-gradient(45deg, #f09433, #e6683c, #dc2743, #cc2366, #bc1888); }
        .ay-channel--wa .ay-channel__icon { background: #25d366; }
        .ay-channel__title { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
        .ay-channel .ay-form-input { padding: 0.5rem 0.65rem; font-size: 0.8125rem; }
        .ay-iletisim-hours {
            margin-top: auto;
            padding: 0.875rem 1rem;
            border-radius: 0.875rem;
            background: linear-gradient(135deg, #f0f9ff 0%, #f8fafc 100%);
            border: 1px solid #e0f2fe;
        }
        .ay-iletisim-hours__head {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            margin-bottom: 0.625rem;
        }
        .ay-iletisim-hours__icon {
            width: 1.75rem;
            height: 1.75rem;
            border-radius: 0.5rem;
            background: #fff;
            border: 1px solid #e0f2fe;
            color: #0284c7;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.75rem;
        }
        .ay-iletisim-hours__times {
            display: flex;
            align-items: center;
            gap: 0.5rem;
        }
        .ay-iletisim-hours__times .ay-form-input { text-align: center; font-weight: 700; font-size: 0.8125rem; }
        .ay-qr-summary {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            padding: 0.625rem 0.875rem;
            border-radius: 0.75rem;
            background: linear-gradient(135deg, #ecfdf5 0%, #f0fdf4 55%, #f8fafc 100%);
            border: 1px solid #bbf7d0;
        }
        .ay-qr-summary__label { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #047857; }
        .ay-qr-summary__badge {
            font-size: 10px;
            font-weight: 800;
            padding: 0.2rem 0.5rem;
            border-radius: 9999px;
            background: #fff;
            border: 1px solid #86efac;
            color: #15803d;
        }
        .ay-qr-list { display: flex; flex-direction: column; gap: 0.5rem; flex: 1; }
        .ay-qr-item {
            display: flex;
            align-items: center;
            gap: 0.625rem;
            padding: 0.7rem 0.8rem;
            border-radius: 0.875rem;
            border: 1px solid #e2e8f0;
            background: #fff;
            cursor: pointer;
            transition: border-color 0.15s, box-shadow 0.15s;
        }
        .ay-qr-item:hover { border-color: #cbd5e1; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04); }
        .ay-qr-item:has(.ay-switch:checked) {
            border-color: #a7f3d0;
            background: linear-gradient(135deg, #f0fdf4 0%, #fff 100%);
        }
        .ay-qr-item__icon {
            width: 2rem;
            height: 2rem;
            border-radius: 0.625rem;
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.8rem;
        }
        .ay-qr-item__icon--order { background: #eef2ff; color: #4f46e5; }
        .ay-qr-item__icon--hesap { background: #f0fdfa; color: #0d9488; }
        .ay-qr-item__icon--konum { background: #fff1f2; color: #e11d48; }
        .ay-qr-item__text { flex: 1; min-width: 0; }
        .ay-qr-item__title { font-size: 0.8125rem; font-weight: 800; color: #0f172a; line-height: 1.25; }
        .ay-qr-item__hint { font-size: 10px; font-weight: 600; color: #64748b; margin-top: 0.15rem; line-height: 1.35; }
        .ay-qr-item .ay-switch { margin: 0; }
        .ay-save-bar {
            position: fixed;
            left: 0;
            right: 0;
            bottom: 4.5rem;
            z-index: 40;
            padding: 0.75rem 1rem;
            background: rgba(255, 255, 255, 0.92);
            backdrop-filter: blur(12px);
            border-top: 1px solid #e2e8f0;
        }
        @media (min-width: 768px) {
            .ay-save-bar { display: none; }
        }
        .ay-page { width: 100%; max-width: none; margin-left: 0; margin-right: 0; box-sizing: border-box; }
        .ay-shell {
            width: 100%;
            max-width: 100%;
            margin-inline: auto;
            box-sizing: border-box;
            min-width: 0;
        }
        .ay-rows { display: flex; flex-direction: column; gap: 1rem; width: 100%; }
        @media (min-width: 768px) { .ay-rows { gap: 1.25rem; } }
        .ay-row {
            display: grid;
            grid-template-columns: minmax(0, 1fr);
            gap: 1rem;
            align-items: stretch;
            width: 100%;
        }
        .ay-col, .ay-panel, .ay-stack { min-width: 0; }
        .ay-col { display: flex; flex-direction: column; width: 100%; }
        .ay-panel {
            width: 100%;
            display: flex;
            flex-direction: column;
            flex: 1;
        }
        .ay-section-body { flex: 1; display: flex; flex-direction: column; min-height: 0; }
        @media (min-width: 768px) {
            .ay-row--top { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
            .ay-row--guvenlik { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
            .ay-row--guvenlik > .ay-panel--api { grid-column: 1 / -1; }
        }
        @media (min-width: 1024px) {
            .ay-row--top { grid-template-columns: repeat(3, minmax(0, 1fr)); }
            .ay-row--split { grid-template-columns: minmax(0, 22rem) minmax(0, 1fr); gap: 1.5rem; }
        }
        @media (min-width: 768px) {
            .ay-row--split {
                grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
                gap: 1.25rem;
            }
            .ay-row--split > .ay-stack {
                display: flex;
                flex-direction: column;
                gap: 1rem;
                min-height: 100%;
            }
            .ay-row--split > .ay-stack > .ay-panel,
            .ay-row--split > .ay-col > .ay-panel { flex: 1; }
            .ay-row--split .ay-section-body--guvenlik { gap: 1rem; }
            .ay-row--split .ay-guvenlik-toggles {
                flex: 1;
                display: flex;
                flex-direction: column;
                justify-content: space-evenly;
                gap: 0.25rem;
            }
            .ay-row--split .ay-guvenlik-toggles .ay-toggle-row {
                flex: 1;
                display: flex;
                align-items: center;
                padding-top: 0.5rem;
                padding-bottom: 0.5rem;
            }
            .ay-row--split .ay-section-body--api p:last-of-type { margin-top: auto; }
            .ay-row--split .ay-section-body--fatura .ay-inv-fields { flex: 1; }
            .ay-row--split .ay-fatura-footer { margin-top: auto; padding-top: 1rem; }
        }
        .ay-stack { display: flex; flex-direction: column; gap: 1rem; min-width: 0; width: 100%; }
        .ay-row--full { grid-template-columns: minmax(0, 1fr); }
        .ay-col--full { width: 100%; max-width: none; }
        .ay-row--top > .ay-col > .ay-panel {
            flex: 1;
            min-height: 100%;
        }
        .ay-section-body--kimlik,
        .ay-section-body--iletisim,
        .ay-section-body--qr {
            flex: 1;
            display: flex;
            flex-direction: column;
            min-height: 0;
        }
        .ay-row--guvenlik > .ay-panel {
            min-width: 0;
            height: 100%;
            display: flex;
            flex-direction: column;
        }
        .ay-row--guvenlik .ay-section-body {
            display: flex;
            flex-direction: column;
            flex: 1;
        }
        .ay-inv-fields {
            display: grid;
            grid-template-columns: 1fr;
            gap: 0.75rem;
        }
        .ay-inv-fields.hidden,
        .ay-inv-fields[hidden] {
            display: none !important;
        }
        @media (min-width: 768px) {
            .ay-inv-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 1rem; }
            .ay-inv-full { grid-column: 1 / -1; }
        }
        .ay-inv-pick {
            display: grid;
            grid-template-columns: 1fr;
            gap: 0.75rem;
            align-items: stretch;
        }
        @media (min-width: 640px) {
            .ay-inv-pick { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        .ay-inv-pick > label {
            height: 100%;
            min-height: 5.25rem;
            box-sizing: border-box;
        }
        @media (min-width: 1024px) {
            .main-content { padding: 1.5rem 2rem 2.5rem; }
        }
        @media (max-width: 1023px) {
            .main-content { padding: 1rem 0.875rem 6.5rem; }
        }
        .guvenlik-gradient { background: linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%); }
        .hub-gradient { background: linear-gradient(135deg, #059669 0%, #10b981 100%); }
        .hub-input, .hub-textarea {
            width: 100%; padding: 12px 16px; border-radius: 16px;
            border: 1px solid #E2E8F0; outline: none; font-size: 0.9rem;
            background: #fff; transition: border-color .15s, box-shadow .15s;
        }
        .hub-input:focus, .hub-textarea:focus {
            border-color: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,.12);
        }
        .hub-file-zone {
            border: 2px dashed #cbd5e1; border-radius: 20px;
            padding: 1.25rem; text-align: center; cursor: pointer;
            transition: border-color .15s, background .15s;
        }
        .hub-file-zone:hover { border-color: #10b981; background: #ecfdf5; }
        .ay-tabs {
            display: flex;
            gap: 0.5rem;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
            padding-bottom: 2px;
            scrollbar-width: none;
            width: 100%;
            flex-wrap: nowrap;
        }
        @media (min-width: 900px) {
            .ay-tabs { flex-wrap: wrap; overflow-x: visible; }
        }
        .ay-tabs::-webkit-scrollbar { display: none; }
        .ay-tab {
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            flex-shrink: 0;
            padding: 0.625rem 1rem;
            border-radius: 9999px;
            border: 1px solid #e2e8f0;
            background: #fff;
            color: #64748b;
            font-size: 0.6875rem;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            text-decoration: none;
            transition: all 0.2s ease;
        }
        .ay-tab:hover:not(.active) {
            border-color: #c7d2fe;
            color: #4f46e5;
            background: #f8fafc;
        }
        .ay-tab.active {
            background: #4f46e5;
            border-color: #4f46e5;
            color: #fff;
            box-shadow: 0 4px 14px rgba(79, 70, 229, 0.28);
        }
        .ay-tab i { width: 1rem; text-align: center; }
        .ay-platform-wrap {
            background: #fff;
            border: 1px solid #e2e8f0;
            border-radius: 1.25rem;
            box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
            min-width: 0;
            width: 100%;
            overflow: hidden;
            padding: 1.25rem;
            box-sizing: border-box;
        }
        @media (min-width: 768px) {
            .ay-platform-wrap { padding: 1.5rem 1.75rem; }
        }
        .ay-hero-card { overflow: hidden; }
        .ay-tab span { white-space: nowrap; }
        @media (max-width: 479px) {
            .ay-tab { padding: 0.5rem 0.75rem; font-size: 0.625rem; }
            .ay-tab span:not(:first-child) { max-width: 5.5rem; overflow: hidden; text-overflow: ellipsis; }
        }
        .pl-lang-panel { overflow: hidden; }
        .pl-lang-current {
            display: flex;
            align-items: center;
            gap: 1rem;
            padding: 1rem 1.25rem;
            border-radius: 1rem;
            background: linear-gradient(135deg, #eef2ff 0%, #f5f3ff 55%, #faf5ff 100%);
            border: 1px solid #e0e7ff;
            margin-bottom: 1.25rem;
        }
        .pl-lang-current__flag {
            width: 3.25rem;
            height: 3.25rem;
            border-radius: 1rem;
            background: #fff;
            border: 1px solid #e2e8f0;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 1.75rem;
            flex-shrink: 0;
            box-shadow: 0 4px 14px rgba(99, 102, 241, 0.12);
        }
        .pl-lang-current__kicker {
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #6366f1;
            margin-bottom: 0.15rem;
        }
        .pl-lang-current__name {
            font-size: 1.125rem;
            font-weight: 800;
            color: #0f172a;
            line-height: 1.2;
        }
        .pl-lang-current__sub {
            font-size: 0.75rem;
            font-weight: 600;
            color: #64748b;
            margin-top: 0.2rem;
        }
        .pl-lang-back-tr {
            margin-left: auto;
            flex-shrink: 0;
            display: inline-flex;
            align-items: center;
            gap: 0.45rem;
            padding: 0.55rem 0.85rem;
            border-radius: 0.75rem;
            border: 1px solid #fca5a5;
            background: #fff;
            color: #b91c1c;
            font-size: 0.75rem;
            font-weight: 800;
            cursor: pointer;
            transition: background .15s, border-color .15s;
        }
        .pl-lang-back-tr:hover { background: #fef2f2; border-color: #f87171; }
        .pl-lang-back-tr:disabled { opacity: .6; cursor: wait; }
        .pl-lang-back-tr__flag { font-size: 1.1rem; line-height: 1; }
        .pl-lang-search-wrap { position: relative; margin-bottom: 1rem; }
        .pl-lang-search-wrap i {
            position: absolute;
            left: 0.875rem;
            top: 50%;
            transform: translateY(-50%);
            color: #94a3b8;
            pointer-events: none;
        }
        .pl-lang-search {
            width: 100%;
            padding: 0.75rem 0.875rem 0.75rem 2.5rem;
            border-radius: 0.875rem;
            border: 1px solid #e2e8f0;
            font-weight: 600;
            font-size: 0.875rem;
            background: #fff;
            outline: none;
            transition: border-color .15s, box-shadow .15s;
        }
        .pl-lang-search:focus {
            border-color: #6366f1;
            box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.12);
        }
        .pl-lang-section-label {
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #94a3b8;
            margin: 0 0 0.5rem;
        }
        .pl-lang-popular {
            display: flex;
            flex-wrap: wrap;
            gap: 0.5rem;
            margin-bottom: 1.25rem;
        }
        .pl-lang-chip {
            display: inline-flex;
            align-items: center;
            gap: 0.4rem;
            padding: 0.45rem 0.75rem;
            border-radius: 9999px;
            border: 1px solid #e2e8f0;
            background: #fff;
            font-size: 0.75rem;
            font-weight: 700;
            color: #334155;
            cursor: pointer;
            transition: all .15s;
        }
        .pl-lang-chip:hover { border-color: #c7d2fe; background: #eef2ff; }
        .pl-lang-chip.is-active {
            border-color: #6366f1;
            background: #4f46e5;
            color: #fff;
            box-shadow: 0 4px 12px rgba(79, 70, 229, 0.28);
        }
        .pl-lang-grid {
            display: grid;
            grid-template-columns: repeat(1, minmax(0, 1fr));
            gap: 0.5rem;
            max-height: 18rem;
            overflow: auto;
            padding: 0.25rem;
            margin: 0 -0.25rem 1rem;
        }
        @media (min-width: 640px) {
            .pl-lang-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (min-width: 1024px) {
            .pl-lang-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); max-height: 20rem; }
        }
        .pl-lang-card {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            padding: 0.65rem 0.75rem;
            border-radius: 0.875rem;
            border: 1.5px solid transparent;
            background: #f8fafc;
            cursor: pointer;
            text-align: left;
            width: 100%;
            transition: all .15s;
        }
        .pl-lang-card:hover { background: #eef2ff; border-color: #c7d2fe; }
        .pl-lang-card.is-selected {
            background: #eef2ff;
            border-color: #6366f1;
            box-shadow: 0 0 0 1px rgba(99, 102, 241, 0.15);
        }
        .pl-lang-card__flag { font-size: 1.35rem; line-height: 1; flex-shrink: 0; }
        .pl-lang-card__body { min-width: 0; flex: 1; }
        .pl-lang-card__native {
            font-size: 0.8125rem;
            font-weight: 800;
            color: #0f172a;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .pl-lang-card__en {
            font-size: 0.6875rem;
            font-weight: 600;
            color: #64748b;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .pl-lang-card__check {
            width: 1.25rem;
            height: 1.25rem;
            border-radius: 9999px;
            border: 2px solid #cbd5e1;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            font-size: 0.625rem;
            color: transparent;
            transition: all .15s;
        }
        .pl-lang-card.is-selected .pl-lang-card__check {
            border-color: #6366f1;
            background: #6366f1;
            color: #fff;
        }
        .pl-lang-card.is-hidden { display: none; }
        .pl-lang-aside {
            border-radius: 1rem;
            border: 1px solid #e0e7ff;
            background: linear-gradient(180deg, #faf5ff 0%, #f8fafc 100%);
            padding: 1rem 1.125rem;
        }
        .pl-lang-aside ul { list-style: none; padding: 0; margin: 0; }
        .pl-lang-aside li {
            display: flex;
            gap: 0.5rem;
            align-items: flex-start;
            font-size: 0.75rem;
            font-weight: 600;
            color: #475569;
            line-height: 1.45;
            padding: 0.35rem 0;
        }
        .pl-lang-aside li i { color: #6366f1; margin-top: 0.15rem; flex-shrink: 0; }
        .pl-lang-empty {
            grid-column: 1 / -1;
            text-align: center;
            padding: 2rem 1rem;
            color: #94a3b8;
            font-size: 0.8125rem;
            font-weight: 700;
            display: none;
        }
        .pl-lang-empty:not(.is-hidden) { display: block; }
    </style>
    <?php if (!empty($gmProAyarlarUi)): ?>
    <link href="/assets/vendor/fonts/poppins.css" rel="stylesheet">
    <?php include __DIR__ . '/partials/kiosk-pro-ayarlar-styles.php'; ?>
    <?php endif; ?>
</head>
<body<?php echo !empty($gmProAyarlarUi) ? ' class="gm-pro-ayarlar-body"' : ''; ?>>

    <?php include 'navbar.php'; ?>

<?php if (!empty($gmProAyarlarUi)): ?>
    <div class="gm-pro-ayarlar">
        <?php include __DIR__ . '/partials/kiosk-pro-ayarlar-header.php'; ?>
        <div class="gm-pro-ay-main">
            <aside class="gm-pro-ay-sidebar">
                <div class="gm-pro-ay-menu" role="tablist">
                    <?php foreach ($ayar_sekmeler as $sekme_key => $sekme_meta): ?>
                    <a href="ayarlar?sekme=<?= htmlspecialchars(urlencode($sekme_key), ENT_QUOTES, 'UTF-8') ?>"
                       class="gm-pro-ay-item<?= $ayar_sekme === $sekme_key ? ' is-active' : '' ?>"
                       role="tab"
                       aria-selected="<?= $ayar_sekme === $sekme_key ? 'true' : 'false' ?>">
                        <i class="<?= htmlspecialchars($proAyarIcons[$sekme_key] ?? ('fas ' . ($sekme_meta['icon'] ?? 'fa-cog')), ENT_QUOTES, 'UTF-8') ?>"></i>
                        <?= htmlspecialchars($sekme_meta['label'], ENT_QUOTES, 'UTF-8') ?>
                    </a>
                    <?php endforeach; ?>
                    <?php if (canAccessPage('yazicilar-mutfak.php')): ?>
                    <a href="yazicilar-mutfak" class="gm-pro-ay-item">
                        <i class="fas fa-print"></i> Mutfak Yazıcı
                    </a>
                    <?php endif; ?>
                    <?php if (canAccessPage('kiosk-sayfa-ayar.php')): ?>
                    <a href="kiosk-sayfa-ayar" class="gm-pro-ay-item">
                        <i class="fas fa-tablet-alt"></i> Kiosk
                    </a>
                    <?php endif; ?>
                </div>
                <a href="javascript:void(0)" class="gm-pro-ay-portal" onclick="typeof gmKioskNormalModAc==='function'&&gmKioskNormalModAc()">
                    Web Portal'a Git! <i class="fas fa-external-link-alt"></i>
                </a>
            </aside>
            <section class="gm-pro-ay-content">
                <div class="gm-pro-ay-headrow">
                    <div class="min-w-0">
                        <div class="gm-pro-ay-section-title" style="margin:0 0 6px"><?= htmlspecialchars(mb_strtoupper((string) $ayar_sekme_baslik, 'UTF-8'), ENT_QUOTES, 'UTF-8') ?></div>
                        <p class="gm-pro-ay-head-desc"><?= htmlspecialchars((string) $ayar_sekme_aciklama, ENT_QUOTES, 'UTF-8') ?></p>
                    </div>
                </div>
<?php else: ?>

    <main class="main-content">
<?php endif; ?>
    <div class="ay-shell">

        <div class="ay-page ay-hero-card relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 mb-5 shadow-sm">
            <div class="ay-hero-glow w-40 h-40 bg-indigo-400 -top-10 -right-10"></div>
            <div class="ay-hero-glow w-32 h-32 bg-violet-300 bottom-0 left-1/3"></div>
            <div class="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div class="min-w-0">
                    <p class="text-[10px] font-extrabold uppercase tracking-widest text-indigo-600 mb-1" data-gm-i18n="settings.title"><?= htmlspecialchars(gmPanelLang('settings.title', 'İşletme Ayarları'), ENT_QUOTES, 'UTF-8') ?></p>
                    <h1 class="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate"><?php echo htmlspecialchars($ayar_sekme_baslik, ENT_QUOTES, 'UTF-8'); ?></h1>
                    <p class="text-slate-500 text-sm font-medium mt-1"><?php echo htmlspecialchars($ayar_sekme_aciklama, ENT_QUOTES, 'UTF-8'); ?></p>
                </div>
                <?php if ($ayar_form_sekme): ?>
                <button type="submit" form="ayarlarForm" name="ayarlar_kaydet" class="hidden md:inline-flex shrink-0 bg-slate-900 hover:bg-slate-800 text-white px-5 py-2.5 rounded-xl font-bold transition items-center gap-2 text-sm shadow-md">
                    <i class="fa-solid fa-check"></i> <span data-gm-i18n="settings.save"><?= htmlspecialchars(gmPanelLang('settings.save', 'Kaydet'), ENT_QUOTES, 'UTF-8') ?></span>
                </button>
                <?php endif; ?>
            </div>
        </div>

        <?php if (!empty($ayar_paket_kilitli)): ?>
        <div class="ay-page mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex flex-col sm:flex-row sm:items-center gap-3">
            <div class="flex items-start gap-3 flex-1">
                <i class="fa-solid fa-lock text-amber-600 mt-0.5"></i>
                <div>
                    <p class="font-bold">Paket süreniz doldu</p>
                    <p class="text-xs text-amber-800/90 mt-0.5">Şu an yalnızca fatura bilgilerinizi düzenleyebilirsiniz. Kaydettikten sonra paket yenileme sayfasından ödeme yapabilirsiniz.</p>
                </div>
            </div>
            <a href="paket" class="shrink-0 inline-flex items-center justify-center px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors">Pakete dön</a>
        </div>
        <?php endif; ?>

        <?php if (empty($ayar_paket_kilitli)): ?>
        <nav class="ay-page mb-5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm" aria-label="Ayar sekmeleri">
            <div class="ay-tabs">
                <?php foreach ($ayar_sekmeler as $sekme_key => $sekme_meta): ?>
                <a href="ayarlar?sekme=<?= rawurlencode($sekme_key) ?>"
                   class="ay-tab <?= $ayar_sekme === $sekme_key ? 'active' : '' ?>">
                    <i class="fa-solid <?= htmlspecialchars($sekme_meta['icon'], ENT_QUOTES, 'UTF-8') ?>"></i>
                    <span><?= htmlspecialchars($sekme_meta['label'], ENT_QUOTES, 'UTF-8') ?></span>
                </a>
                <?php endforeach; ?>
                <?php if (canAccessPage('yazicilar-mutfak.php')): ?>
                <a href="yazicilar-mutfak" class="ay-tab">
                    <i class="fa-solid fa-print"></i>
                    <span>Mutfak Yazıcı</span>
                </a>
                <?php endif; ?>
                <?php if (canAccessPage('kiosk-sayfa-ayar.php')): ?>
                <a href="kiosk-sayfa-ayar" class="ay-tab">
                    <i class="fa-solid fa-tablet-screen-button"></i>
                    <span>Kiosk</span>
                </a>
                <?php endif; ?>
            </div>
        </nav>
        <?php endif; ?>

        <?php if ($ayar_form_sekme): ?>
        <form id="ayarlarForm" action="/panel/islem/ayarlar-islem.php" method="POST" enctype="multipart/form-data">
            <input type="hidden" name="ayarlar_kaydet" value="1">
            <input type="hidden" name="ayar_form_kaynak" value="panel">
            <input type="hidden" name="ayar_sekme" value="<?php echo htmlspecialchars($ayar_sekme, ENT_QUOTES, 'UTF-8'); ?>">

            <?php if(isset($_GET['durum'])): ?>
                <?php if($_GET['durum'] == 'ok'): ?>
                    <div class="ay-page mb-4 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 px-4 py-3 text-sm font-bold flex items-center gap-2">
                        <i class="fa-solid fa-check-circle text-emerald-600"></i> <?= gmPanelT('settings.saved', 'Ayarlar kaydedildi.') ?>
                    </div>
                <?php elseif($_GET['durum'] == 'api_key_ok'): ?>
                    <div class="ay-page mb-4 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 px-4 py-3 text-sm font-bold flex items-center gap-2">
                        <i class="fa-solid fa-check-circle text-emerald-600"></i> <?= gmPanelT('settings.api_key_saved', 'API anahtarı oluşturuldu.') ?>
                    </div>
                <?php elseif($_GET['durum'] == 'api_key_hata'): ?>
                    <div class="ay-page mb-4 rounded-xl border border-red-200 bg-red-50 text-red-800 px-4 py-3 text-sm font-bold flex items-center gap-2">
                        <i class="fa-solid fa-circle-exclamation"></i> API anahtarı oluşturulamadı.
                    </div>
                <?php elseif($_GET['durum'] == 'no'): ?>
                    <div class="ay-page mb-4 rounded-xl border border-red-200 bg-red-50 text-red-800 px-4 py-3 text-sm font-bold flex items-center gap-2">
                        <i class="fa-solid fa-circle-exclamation"></i> Kayıt sırasında hata oluştu.
                    </div>
                <?php endif; ?>
            <?php endif; ?>

            <?php if($numara_uyarisi): ?>
                <div class="ay-page mb-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 px-4 py-3 text-sm font-bold flex items-start gap-3">
                    <i class="fa-solid fa-triangle-exclamation mt-0.5 text-amber-600"></i>
                    <span>WhatsApp numaranız eksik. İletişim bölümünden ekleyin.</span>
                </div>
            <?php endif; ?>

            <div class="ay-page ay-rows pb-4">

                <?php if ($ayar_sekme === 'genel'): ?>
                <div class="ay-row ay-row--top">
                <div class="ay-col">
                <section class="ay-panel">
                    <div class="ay-section-head">
                        <div class="flex items-center gap-2 min-w-0">
                            <span class="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-store text-sm"></i></span>
                            <div>
                                <h2 class="text-sm font-extrabold text-slate-900">Kimlik</h2>
                                <p class="text-[10px] font-semibold text-slate-500">Logo ve görünen ad</p>
                            </div>
                        </div>
                    </div>
                    <div class="ay-section-body ay-section-body--kimlik">
                        <div class="ay-kimlik">
                            <div class="ay-kimlik-preview">
                                <div id="kimlik-preview-logo" class="ay-kimlik-preview__logo">
                                    <?php if ($logo_var): ?>
                                        <img src="<?php echo htmlspecialchars($logo_web_yolu, ENT_QUOTES, 'UTF-8'); ?>" alt="">
                                    <?php else: ?>
                                        <i class="fa-solid fa-store text-lg"></i>
                                    <?php endif; ?>
                                </div>
                                <div class="min-w-0 flex-1">
                                    <p class="ay-kimlik-preview__eyebrow">Menü önizleme</p>
                                    <p id="kimlik-name-preview" class="ay-kimlik-preview__name"><?php echo htmlspecialchars($isletme['isletme_adi'] ?? '', ENT_QUOTES, 'UTF-8'); ?></p>
                                    <label class="ay-kimlik-upload-btn">
                                        <i class="fa-solid fa-arrow-up-from-bracket text-[10px]"></i>
                                        Logo yükle veya değiştir
                                        <input type="file" name="logo" class="hidden" accept="image/jpeg,image/png,image/webp,image/*" onchange="previewLogo(this)">
                                    </label>
                                </div>
                            </div>

                            <div class="ay-kimlik-field">
                                <label class="ay-label" for="isletme_adi">İşletme adı</label>
                                <input type="text" id="isletme_adi" name="isletme_adi" value="<?php echo htmlspecialchars($isletme['isletme_adi'] ?? '', ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input" placeholder="Örn: Gazi Cafe" autocomplete="organization" oninput="updateKimlikPreview()">
                                <p class="ay-kimlik-hint">QR menü başlığı, bildirimler ve müşteri ekranlarında görünür.</p>
                            </div>

                            <div class="ay-kimlik-menu">
                                <label class="ay-label">Menü adresi</label>
                                <div class="ay-kimlik-menu-row">
                                    <span class="ay-kimlik-menu-url" id="kimlik-menu-url" title="<?php echo htmlspecialchars($menu_site_url ?: $menu_site_label, ENT_QUOTES, 'UTF-8'); ?>"><?php echo htmlspecialchars($menu_site_label, ENT_QUOTES, 'UTF-8'); ?></span>
                                    <?php if ($menu_site_url !== ''): ?>
                                    <button type="button" class="ay-kimlik-copy" id="kimlik-copy-btn" onclick="copyKimlikMenuUrl()" title="Adresi kopyala" aria-label="Menü adresini kopyala">
                                        <i class="fa-regular fa-copy text-xs" id="kimlik-copy-icon"></i>
                                    </button>
                                    <a href="<?php echo htmlspecialchars($menu_site_url, ENT_QUOTES, 'UTF-8'); ?>" target="_blank" rel="noopener" class="ay-kimlik-copy" title="Menüyü aç" aria-label="Menüyü yeni sekmede aç">
                                        <i class="fa-solid fa-arrow-up-right-from-square text-xs"></i>
                                    </a>
                                    <?php endif; ?>
                                </div>
                                <p class="ay-kimlik-hint">Müşterileriniz bu adresten dijital menüye ulaşır.</p>
                            </div>
                        </div>
                    </div>
                </section>
                </div>

                <div class="ay-col">
                <section class="ay-panel">
                    <div class="ay-section-head">
                        <div class="flex items-center gap-2">
                            <span class="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0"><i class="fa-regular fa-address-book text-sm"></i></span>
                            <div>
                                <h2 class="text-sm font-extrabold text-slate-900">İletişim</h2>
                                <p class="text-[10px] font-semibold text-slate-500">Sosyal, e-posta ve saatler</p>
                            </div>
                        </div>
                    </div>
                    <div class="ay-section-body ay-section-body--iletisim">
                        <div class="ay-iletisim">
                            <?php if ($whatsapp_kayitli): ?>
                            <div class="ay-status-strip ay-status-strip--ok">
                                <i class="fa-brands fa-whatsapp"></i>
                                <span>WhatsApp kayıtlı — müşteri bildirimleri bu numaraya gidebilir.</span>
                            </div>
                            <?php else: ?>
                            <div class="ay-status-strip ay-status-strip--warn">
                                <i class="fa-solid fa-triangle-exclamation"></i>
                                <span>WhatsApp numarası eksik. Garson çağrısı ve bildirimler için ekleyin.</span>
                            </div>
                            <?php endif; ?>

                            <div class="ay-iletisim-channels">
                                <div class="ay-channel ay-channel--ig">
                                    <div class="ay-channel__head">
                                        <span class="ay-channel__icon"><i class="fa-brands fa-instagram"></i></span>
                                        <span class="ay-channel__title">Instagram</span>
                                    </div>
                                    <input type="text" id="instagram" name="instagram" value="<?php echo htmlspecialchars($isletme['instagram'] ?? '', ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input w-full" placeholder="@kullaniciadi" autocomplete="off">
                                </div>
                                <div class="ay-channel ay-channel--wa">
                                    <div class="ay-channel__head">
                                        <span class="ay-channel__icon"><i class="fa-brands fa-whatsapp"></i></span>
                                        <span class="ay-channel__title">WhatsApp</span>
                                    </div>
                                    <input type="tel" id="whatsapp" name="whatsapp" value="<?php echo htmlspecialchars($isletme['whatsapp'] ?? '', ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input w-full" placeholder="5xx xxx xx xx" inputmode="tel" autocomplete="tel">
                                </div>
                            </div>

                            <div>
                                <label class="ay-label" for="isletme_email">E-posta</label>
                                <input type="email" id="isletme_email" name="isletme_email" value="<?php echo htmlspecialchars($isletme['isletme_email'] ?? '', ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input" placeholder="ornek@isletme.com" autocomplete="email">
                                <p class="ay-kimlik-hint">Fatura ve sistem bildirimleri için kullanılır.</p>
                            </div>

                            <div class="ay-iletisim-hours">
                                <div class="ay-iletisim-hours__head">
                                    <span class="ay-iletisim-hours__icon"><i class="fa-regular fa-clock"></i></span>
                                    <div>
                                        <p class="ay-label mb-0">Çalışma saatleri</p>
                                        <p id="iletisim-hours-summary" class="text-[10px] font-bold text-sky-700 mt-0.5"><?php echo htmlspecialchars($acilis_goster . ' – ' . $kapanis_goster, ENT_QUOTES, 'UTF-8'); ?></p>
                                    </div>
                                </div>
                                <div class="ay-iletisim-hours__times">
                                    <input type="time" name="acilis_saati" value="<?php echo htmlspecialchars($isletme['acilis_saati'] ?? '', ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input flex-1" onchange="updateIletisimHoursSummary()" oninput="updateIletisimHoursSummary()">
                                    <span class="text-slate-400 font-extrabold text-xs">–</span>
                                    <input type="time" name="kapanis_saati" value="<?php echo htmlspecialchars($isletme['kapanis_saati'] ?? '', ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input flex-1" onchange="updateIletisimHoursSummary()" oninput="updateIletisimHoursSummary()">
                                </div>
                                <p class="ay-kimlik-hint mt-2 mb-0">Menüde «açık / kapalı» bilgisi bu saatlere göre gösterilir.</p>
                            </div>
                        </div>
                    </div>
                </section>
                </div>

                <div class="ay-col ay-col--qr">
                <section class="ay-panel">
                    <div class="ay-section-head">
                        <div class="flex items-center gap-2">
                            <span class="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-qrcode text-sm"></i></span>
                            <div>
                                <h2 class="text-sm font-extrabold text-slate-900">QR menü</h2>
                                <p class="text-[10px] font-semibold text-slate-500">Müşteri deneyimi</p>
                            </div>
                        </div>
                    </div>
                    <div class="ay-section-body ay-section-body--qr">
                        <div class="ay-qr">
                            <div class="ay-qr-summary">
                                <span class="ay-qr-summary__label">Müşteri özellikleri</span>
                                <span class="ay-qr-summary__badge" id="qr-aktif-badge"><?php echo (int) $qr_aktif_sayisi; ?> / 3 aktif</span>
                            </div>
                            <div class="ay-qr-list">
                                <label class="ay-qr-item">
                                    <span class="ay-qr-item__icon ay-qr-item__icon--order"><i class="fa-solid fa-bag-shopping"></i></span>
                                    <span class="ay-qr-item__text">
                                        <span class="ay-qr-item__title">Sipariş alınsın</span>
                                        <span class="ay-qr-item__hint">Menüden sepet ve sipariş verme</span>
                                    </span>
                                    <input type="checkbox" name="qr_siparis_aktif" value="1" class="ay-switch ay-qr-switch" <?php echo $qr_siparis_aktif ? 'checked' : ''; ?>>
                                </label>
                                <label class="ay-qr-item">
                                    <span class="ay-qr-item__icon ay-qr-item__icon--hesap"><i class="fa-solid fa-receipt"></i></span>
                                    <span class="ay-qr-item__text">
                                        <span class="ay-qr-item__title">Masa hesabım</span>
                                        <span class="ay-qr-item__hint">Açık adisyon ve tutar görüntüleme</span>
                                    </span>
                                    <input type="checkbox" name="masa_hesap_menu_aktif" value="1" class="ay-switch ay-qr-switch" <?php echo $masa_hesap_menu_aktif ? 'checked' : ''; ?>>
                                </label>
                                <label class="ay-qr-item">
                                    <span class="ay-qr-item__icon ay-qr-item__icon--konum"><i class="fa-solid fa-location-crosshairs"></i></span>
                                    <span class="ay-qr-item__text">
                                        <span class="ay-qr-item__title">Konum doğrulaması</span>
                                        <span class="ay-qr-item__hint">Sipariş ve garson çağrısında GPS</span>
                                    </span>
                                    <input type="checkbox" name="konum_dogrulama_aktif" value="1" class="ay-switch ay-qr-switch" <?php echo $konum_dogrulama_aktif ? 'checked' : ''; ?>>
                                </label>
                            </div>
                            <p class="ay-kimlik-hint mt-auto mb-0">Açık olan özellikler müşteri QR menüsünde hemen yansır.</p>
                        </div>
                    </div>
                </section>
                </div>
                </div>

                <?php if ($panel_dil_modul_aktif): ?>
                <div class="ay-row">
                <section class="ay-panel pl-lang-panel">
                    <div class="ay-section-head">
                        <div class="flex items-center gap-2 min-w-0">
                            <span class="w-8 h-8 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-language text-sm"></i></span>
                            <div class="min-w-0">
                                <h2 class="text-sm font-extrabold text-slate-900"><?= gmPanelT('settings.panel_language', 'Panel dili') ?></h2>
                                <p class="text-[10px] font-semibold text-slate-500"><?= gmPanelT('settings.panel_language_hint', 'Yönetim panelinin görüntüleme dili') ?></p>
                            </div>
                        </div>
                    </div>
                    <div class="ay-section-body">
                        <p class="text-xs text-slate-600 font-medium mb-4 leading-relaxed"><?= gmPanelT('settings.panel_language_desc', 'Sol menü, ayarlar sekmeleri ve ortak arayüz metinleri seçtiğiniz dilde gösterilir.') ?></p>

                        <div class="pl-lang-current" id="plLangCurrent">
                            <div class="pl-lang-current__flag" id="plLangCurrentFlag"><?= htmlspecialchars((string) ($panel_dil_secili['emoji'] ?? '🌐'), ENT_QUOTES, 'UTF-8') ?></div>
                            <div class="min-w-0">
                                <p class="pl-lang-current__kicker"><?= gmPanelT('settings.panel_language_current', 'Aktif panel dili') ?></p>
                                <p class="pl-lang-current__name" id="plLangCurrentName"><?= htmlspecialchars((string) ($panel_dil_secili['yerel'] ?? 'Türkçe'), ENT_QUOTES, 'UTF-8') ?></p>
                                <p class="pl-lang-current__sub" id="plLangCurrentSub"><?= htmlspecialchars((string) ($panel_dil_secili['etiket'] ?? 'Turkish'), ENT_QUOTES, 'UTF-8') ?><?php if (($panel_dil_secili['yon'] ?? '') === 'rtl'): ?> · RTL<?php endif; ?></p>
                            </div>
                            <?php if ($panel_dil_kodu !== 'tr'): ?>
                            <button type="button" id="plLangBackTr" class="pl-lang-back-tr" data-gm-i18n-skip="1" title="<?= htmlspecialchars(gmPanelLang('settings.panel_language_back_tr', 'Türkçe\'ye dön'), ENT_QUOTES, 'UTF-8') ?>">
                                <span class="pl-lang-back-tr__flag">🇹🇷</span>
                                <span><?= gmPanelT('settings.panel_language_back_tr', 'Türkçe\'ye dön') ?></span>
                            </button>
                            <?php endif; ?>
                        </div>

                        <input type="hidden" name="panel_dil_kodu" id="panel_dil_kodu" value="<?= htmlspecialchars($panel_dil_kodu, ENT_QUOTES, 'UTF-8') ?>">

                        <div class="grid grid-cols-1 xl:grid-cols-[1fr_17rem] gap-5 items-start">
                            <div class="min-w-0">
                                <div class="pl-lang-search-wrap">
                                    <i class="fa-solid fa-magnifying-glass"></i>
                                    <input type="search" id="panelDilArama" class="pl-lang-search" data-gm-i18n-placeholder="settings.panel_language_search_placeholder" placeholder="<?= htmlspecialchars(gmPanelLang('settings.panel_language_search_placeholder', 'Dil ara… (Türkçe, English, Deutsch)'), ENT_QUOTES, 'UTF-8') ?>" autocomplete="off">
                                </div>

                                <p class="pl-lang-section-label"><?= gmPanelT('settings.panel_language_popular', 'Sık kullanılan') ?></p>
                                <div class="pl-lang-popular" id="plLangPopular">
                                    <?php foreach ($panel_dil_populer as $popKod):
                                        $popDil = null;
                                        foreach ($panel_diller as $pd) {
                                            if ((string) $pd['kod'] === $popKod) { $popDil = $pd; break; }
                                        }
                                        if ($popDil === null) continue;
                                    ?>
                                    <button type="button" class="pl-lang-chip<?= $panel_dil_kodu === $popKod ? ' is-active' : '' ?>" data-lang="<?= htmlspecialchars($popKod, ENT_QUOTES, 'UTF-8') ?>" data-emoji="<?= htmlspecialchars((string) $popDil['emoji'], ENT_QUOTES, 'UTF-8') ?>" data-yerel="<?= htmlspecialchars((string) $popDil['yerel'], ENT_QUOTES, 'UTF-8') ?>" data-etiket="<?= htmlspecialchars((string) $popDil['etiket'], ENT_QUOTES, 'UTF-8') ?>" data-rtl="<?= ($popDil['yon'] ?? '') === 'rtl' ? '1' : '0' ?>">
                                        <span><?= htmlspecialchars((string) $popDil['emoji'], ENT_QUOTES, 'UTF-8') ?></span>
                                        <span><?= htmlspecialchars((string) $popDil['yerel'], ENT_QUOTES, 'UTF-8') ?></span>
                                    </button>
                                    <?php endforeach; ?>
                                </div>

                                <p class="pl-lang-section-label"><?= gmPanelT('settings.panel_language_all', 'Tüm diller') ?> · <?= count($panel_diller) ?></p>
                                <div class="pl-lang-grid" id="panelDilGrid" role="listbox" aria-label="<?= htmlspecialchars(gmPanelLang('common.language', 'Dil'), ENT_QUOTES, 'UTF-8') ?>">
                                    <?php foreach ($panel_diller as $pd):
                                        $pdKod = (string) $pd['kod'];
                                        $isSel = $panel_dil_kodu === $pdKod;
                                    ?>
                                    <button type="button" class="pl-lang-card<?= $isSel ? ' is-selected' : '' ?>" role="option" aria-selected="<?= $isSel ? 'true' : 'false' ?>"
                                        data-lang="<?= htmlspecialchars($pdKod, ENT_QUOTES, 'UTF-8') ?>"
                                        data-search="<?= htmlspecialchars(strtolower($pdKod . ' ' . $pd['etiket'] . ' ' . $pd['yerel']), ENT_QUOTES, 'UTF-8') ?>"
                                        data-emoji="<?= htmlspecialchars((string) $pd['emoji'], ENT_QUOTES, 'UTF-8') ?>"
                                        data-yerel="<?= htmlspecialchars((string) $pd['yerel'], ENT_QUOTES, 'UTF-8') ?>"
                                        data-etiket="<?= htmlspecialchars((string) $pd['etiket'], ENT_QUOTES, 'UTF-8') ?>"
                                        data-rtl="<?= ($pd['yon'] ?? '') === 'rtl' ? '1' : '0' ?>">
                                        <span class="pl-lang-card__flag"><?= htmlspecialchars((string) $pd['emoji'], ENT_QUOTES, 'UTF-8') ?></span>
                                        <span class="pl-lang-card__body">
                                            <span class="pl-lang-card__native"><?= htmlspecialchars((string) $pd['yerel'], ENT_QUOTES, 'UTF-8') ?></span>
                                            <span class="pl-lang-card__en"><?= htmlspecialchars((string) $pd['etiket'], ENT_QUOTES, 'UTF-8') ?><?php if (($pd['yon'] ?? '') === 'rtl'): ?> · RTL<?php endif; ?></span>
                                        </span>
                                        <span class="pl-lang-card__check"><i class="fa-solid fa-check"></i></span>
                                    </button>
                                    <?php endforeach; ?>
                                    <div class="pl-lang-empty is-hidden" id="plLangEmpty"><?= gmPanelT('common.no_results', 'Sonuç bulunamadı') ?></div>
                                </div>
                            </div>

                            <aside class="pl-lang-aside">
                                <p class="text-xs font-extrabold text-violet-900 mb-3 flex items-center gap-2"><i class="fa-solid fa-circle-info text-violet-600"></i> <?= gmPanelT('settings.panel_language', 'Panel dili') ?></p>
                                <ul>
                                    <li><i class="fa-solid fa-bolt"></i><span><?= gmPanelT('settings.panel_language_ready_tr_en', 'Türkçe ve İngilizce anında hazır.') ?></span></li>
                                    <li><i class="fa-solid fa-wand-magic-sparkles"></i><span><?= gmPanelT('settings.panel_language_auto', 'Diğer diller ilk seçimde otomatik çevrilir.') ?></span></li>
                                    <li><i class="fa-solid fa-arrows-rotate"></i><span><?= gmPanelT('settings.panel_language_apply_hint', 'Kaydettikten sonra tüm panel bu dilde açılır.') ?></span></li>
                                </ul>
                            </aside>
                        </div>
                    </div>
                </section>
                </div>
                <?php endif; ?>

                <section class="ay-panel">
                    <div class="ay-section-head">
                        <div class="flex items-center gap-2">
                            <span class="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-border-all text-sm"></i></span>
                            <div>
                                <h2 class="text-sm font-extrabold text-slate-900">Masa oturma konturu</h2>
                                <p class="text-[10px] font-semibold text-slate-500">Dolu masada süreye göre dış çerçeve rengi</p>
                            </div>
                        </div>
                        <label class="flex items-center gap-2 shrink-0 cursor-pointer">
                            <span class="text-[10px] font-bold text-slate-500 uppercase">Aktif</span>
                            <input type="checkbox" name="masa_oturma_kontur_aktif" value="1" class="ay-switch" <?php echo !empty($masa_oturma_kontur['aktif']) ? 'checked' : ''; ?>>
                        </label>
                    </div>
                    <div class="ay-section-body">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
                            <div class="space-y-3">
                                <div>
                                    <label class="ay-label" for="masa_oturma_kontur_gorunum">Görünüm stili</label>
                                    <select id="masa_oturma_kontur_gorunum" name="masa_oturma_kontur_gorunum" class="ay-form-input text-sm">
                                        <?php foreach (gmMasaOturmaKonturGorunumSecenekleri() as $gKey => $gLabel): ?>
                                        <option value="<?= htmlspecialchars($gKey, ENT_QUOTES, 'UTF-8') ?>"<?= (($masa_oturma_kontur['gorunum'] ?? 'pro') === $gKey) ? ' selected' : '' ?>>
                                            <?= htmlspecialchars($gLabel, ENT_QUOTES, 'UTF-8') ?>
                                        </option>
                                        <?php endforeach; ?>
                                    </select>
                                    <p class="text-[10px] text-slate-400 mt-1 leading-snug" id="oturmaKonturGorunumHint">Şerit, rozet veya glow ile vurgulama.</p>
                                </div>
                                <label class="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-indigo-200 transition">
                                    <input type="checkbox" name="masa_oturma_kontur_tam_kart" value="1" class="mt-0.5 ay-switch shrink-0" id="masa_oturma_kontur_tam_kart" <?php echo !empty($masa_oturma_kontur['tam_kart']) ? 'checked' : ''; ?>>
                                    <span>
                                        <span class="block text-xs font-bold text-slate-800">Tam kart rengi</span>
                                        <span class="block text-[10px] text-slate-500 mt-0.5 leading-snug">Açıkken dolu masa, kat rengi gibi tüm kartı boyar. Kapalıyken standart kontur (şerit / rozet / glow) kullanılır.</span>
                                    </span>
                                </label>
                            </div>
                            <div class="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                                <p class="text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-2">Stil önizleme</p>
                                <div class="relative h-16 rounded-xl bg-white border border-slate-200 overflow-hidden shadow-sm" id="oturmaKonturPreview">
                                    <div class="absolute inset-0 flex items-center justify-center text-[11px] font-bold text-slate-400">Önizleme</div>
                                </div>
                            </div>
                        </div>
                        <p class="text-[11px] text-slate-500 leading-relaxed mb-4">
                            Dolu masada oturma süresine göre renk değişir. Her satır: <strong>bu dakikadan itibaren</strong> uygulanacak renk.
                            Hemen görünmesi için <strong>0 dakika</strong> kuralı kullanın.
                        </p>
                        <div id="oturmaKonturRows" class="space-y-2">
                            <?php foreach ($masa_oturma_kontur['kurallar'] as $kural): ?>
                            <div class="oturma-kontur-row grid grid-cols-[1fr_5rem_7rem_auto] sm:grid-cols-[minmax(0,1fr)_6rem_8rem_auto] gap-2 items-center p-2.5 rounded-xl border border-slate-100 bg-slate-50/70">
                                <div>
                                    <label class="ay-label mb-1">Etiket (isteğe bağlı)</label>
                                    <input type="text" name="oturma_kontur_etiket[]" maxlength="40"
                                           value="<?php echo htmlspecialchars((string) ($kural['etiket'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>"
                                           class="ay-form-input text-sm" placeholder="Örn. 1 saat">
                                </div>
                                <div>
                                    <label class="ay-label mb-1">Dakika</label>
                                    <input type="number" name="oturma_kontur_dakika[]" min="0" max="1440" step="1"
                                           value="<?php echo (int) ($kural['dakika'] ?? 0); ?>"
                                           class="ay-form-input text-sm text-center font-bold" required>
                                </div>
                                <div>
                                    <label class="ay-label mb-1">Renk</label>
                                    <input type="color" name="oturma_kontur_renk[]"
                                           value="<?php echo htmlspecialchars((string) ($kural['renk'] ?? '#ef4444'), ENT_QUOTES, 'UTF-8'); ?>"
                                           class="w-full h-10 rounded-lg border border-slate-200 cursor-pointer bg-white p-1">
                                </div>
                                <button type="button" class="oturma-kontur-sil mt-5 w-9 h-9 rounded-lg border border-rose-200 text-rose-500 hover:bg-rose-50 transition" title="Satırı sil">
                                    <i class="fa-solid fa-trash-can text-xs"></i>
                                </button>
                            </div>
                            <?php endforeach; ?>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 mt-3">
                            <button type="button" id="oturmaKonturEkle" class="px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:border-indigo-200 hover:text-indigo-700 transition">
                                <i class="fa-solid fa-plus mr-1"></i> Kural ekle
                            </button>
                            <button type="button" id="oturmaKonturVarsayilan" class="px-3 py-2 rounded-lg bg-red-50 border border-red-100 text-red-700 text-xs font-bold hover:bg-red-100 transition">
                                Varsayılanı yükle
                            </button>
                        </div>
                    </div>
                </section>
                <?php endif; ?>

                <?php if ($ayar_sekme === 'guvenlik'): ?>
                <div class="ay-row ay-row--guvenlik">
                <section class="ay-panel">
                    <div class="ay-section-head">
                        <div class="flex items-center gap-2">
                            <span class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-shield-halved text-sm"></i></span>
                            <div>
                                <h2 class="text-sm font-extrabold text-slate-900">Güvenlik</h2>
                                <p class="text-[10px] font-semibold text-slate-500">PIN ve onaylar</p>
                            </div>
                        </div>
                    </div>
                    <div class="ay-section-body ay-section-body--guvenlik">
                        <div>
                            <label class="ay-label" for="iptal_pin">İptal PIN (6 hane)</label>
                            <input type="text" id="iptal_pin" name="iptal_pin" inputmode="numeric" pattern="[0-9]*" maxlength="6"
                                   value="<?php echo htmlspecialchars($isletme['iptal_pin'] ?? '', ENT_QUOTES, 'UTF-8'); ?>"
                                   class="ay-form-input ay-pin-input max-w-[12rem] mx-auto sm:mx-0" placeholder="••••••">
                        </div>
                        <div class="ay-guvenlik-toggles">
                        <div class="ay-toggle-row">
                            <div>
                                <p class="ay-toggle-row__title">Ürün silmede PIN</p>
                                <p class="ay-toggle-row__hint">Kapalıyken yalnızca onay sorulur.</p>
                            </div>
                            <input type="checkbox" name="masa_silme_pin_aktif" value="1" class="ay-switch" <?php echo $masa_silme_pin_aktif ? 'checked' : ''; ?>>
                        </div>
                        <div class="ay-toggle-row">
                            <div>
                                <p class="ay-toggle-row__title">Servis / indirimde PIN</p>
                                <p class="ay-toggle-row__hint">Kapalıyken yalnızca onay sorulur.</p>
                            </div>
                            <input type="checkbox" name="masa_ekstra_pin_aktif" value="1" class="ay-switch" <?php echo $masa_ekstra_pin_aktif ? 'checked' : ''; ?>>
                        </div>
                        <div class="mt-4 pt-4 border-t border-slate-100">
                            <p class="ay-toggle-row__title mb-1">Hızlı sipariş akışı</p>
                            <p class="ay-toggle-row__hint mb-3">Ürün gönderildiğinde doğrudan adisyona mı gitsin, yoksa önce Siparişler sayfasında onay mı beklesin?</p>
                            <div class="space-y-2">
                                <label class="flex items-start gap-3 p-3 rounded-xl border <?php echo $hizli_siparis_onay_modu === 'direkt' ? 'border-indigo-200 bg-indigo-50/60' : 'border-slate-200 bg-white'; ?> cursor-pointer">
                                    <input type="radio" name="hizli_siparis_onay_modu" value="direkt" class="mt-1" <?php echo $hizli_siparis_onay_modu === 'direkt' ? 'checked' : ''; ?>>
                                    <span>
                                        <span class="block text-sm font-bold text-slate-800">Doğrudan adisyona (varsayılan)</span>
                                        <span class="block text-[11px] font-medium text-slate-500 mt-0.5">Gönderince mutfağa ve masanın adisyonuna hemen düşer.</span>
                                    </span>
                                </label>
                                <label class="flex items-start gap-3 p-3 rounded-xl border <?php echo $hizli_siparis_onay_modu === 'onay_kuyrugu' ? 'border-indigo-200 bg-indigo-50/60' : 'border-slate-200 bg-white'; ?> cursor-pointer">
                                    <input type="radio" name="hizli_siparis_onay_modu" value="onay_kuyrugu" class="mt-1" <?php echo $hizli_siparis_onay_modu === 'onay_kuyrugu' ? 'checked' : ''; ?>>
                                    <span>
                                        <span class="block text-sm font-bold text-slate-800">Önce Siparişler sayfasında onay</span>
                                        <span class="block text-[11px] font-medium text-slate-500 mt-0.5">QR siparişleri gibi onay merkezine düşer; onaylanınca adisyona gider.</span>
                                    </span>
                                </label>
                            </div>
                        </div>
                        <div class="mt-4 pt-4 border-t border-slate-100">
                            <p class="ay-toggle-row__title mb-1">Masa adisyon kalem notları</p>
                            <p class="ay-toggle-row__hint mb-3">Masa detayda «Not» butonunda görünecek hazır etiketler. Her satıra bir etiket yazın.</p>
                            <label class="ay-label" for="masa_kalem_not_etiketleri">Hazır etiketler</label>
                            <textarea id="masa_kalem_not_etiketleri" name="masa_kalem_not_etiketleri" rows="5"
                                      class="ay-form-input text-sm resize-y min-h-[6rem]"
                                      placeholder="Az pişmiş&#10;Sos yok&#10;Paket"><?php echo htmlspecialchars($masa_kalem_not_etiket_metni, ENT_QUOTES, 'UTF-8'); ?></textarea>
                            <div class="ay-toggle-row mt-3">
                                <div>
                                    <p class="ay-toggle-row__title">Hızlı rakam tuşları (0–9)</p>
                                    <p class="ay-toggle-row__hint">Masa detay not penceresinde rakam seçimi gösterilir.</p>
                                </div>
                                <input type="checkbox" name="masa_kalem_not_rakamlar_aktif" value="1" class="ay-switch" <?php echo !empty($masa_kalem_not_ayar['rakamlar_aktif']) ? 'checked' : ''; ?>>
                            </div>
                        </div>
                        </div>
                    </div>
                </section>

                <section class="ay-panel">
                    <div class="ay-section-head">
                        <div class="flex items-center gap-2 min-w-0">
                            <span class="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-wallet text-sm"></i></span>
                            <div class="min-w-0">
                                <h2 class="text-sm font-extrabold text-slate-900">Ödeme Yöntemleri</h2>
                                <p class="text-[10px] font-semibold text-slate-500">Nakit, kart ve özel yöntemler</p>
                            </div>
                        </div>
                        <a href="odeme-yontemleri" class="text-[10px] font-extrabold uppercase tracking-wide text-orange-600 hover:text-orange-700 shrink-0">Yönet</a>
                    </div>
                    <div class="ay-section-body">
                        <p class="text-sm font-semibold text-slate-700"><?php echo (int) $odeme_yontem_aktif_sayisi; ?> aktif yöntem</p>
                        <p class="text-[10px] font-medium text-slate-500 mt-1 leading-relaxed">Nakit ve kredi kartı sabit yöntemlerdir; açıp kapatabilir, indirim veya yemek kartı gibi özel yöntemler ekleyebilirsiniz.</p>
                        <a href="odeme-yontemleri" class="inline-flex items-center gap-2 mt-3 text-xs font-bold text-orange-600 hover:text-orange-700">
                            <i class="fa-solid fa-arrow-right"></i> Ödeme yöntemlerini düzenle
                        </a>
                    </div>
                </section>

                <section class="ay-panel ay-panel--api">
                    <div class="ay-section-head">
                        <div class="flex items-center gap-2">
                            <span class="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-plug text-sm"></i></span>
                            <div>
                                <h2 class="text-sm font-extrabold text-slate-900">Entegrasyon</h2>
                                <p class="text-[10px] font-semibold text-slate-500">API anahtarı</p>
                            </div>
                        </div>
                    </div>
                    <div class="ay-section-body ay-section-body--api">
                        <?php if (!empty($isletme['api_secret_key'])): ?>
                            <label class="ay-label" for="api_key_input">API anahtarı</label>
                            <div class="relative">
                                <input type="password" id="api_key_input" readonly value="<?php echo htmlspecialchars((string)($isletme['api_secret_key'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input bg-slate-50 font-mono text-[11px] pr-10">
                                <button type="button" onclick="toggleApiKey()" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600 transition" aria-label="Göster">
                                    <i class="fa-solid fa-eye" id="api_key_icon"></i>
                                </button>
                            </div>
                            <p class="text-[10px] text-slate-500 mt-2 leading-relaxed">Otologin ve harici entegrasyonlarda kullanılır. <span class="text-indigo-600 font-bold">Gizli tutun.</span></p>
                        <?php else: ?>
                            <p class="text-sm font-semibold text-slate-600">Henüz API anahtarı yok.</p>
                            <p class="text-[10px] text-slate-500 mt-1">Sayfanın altındaki butonla oluşturabilirsiniz.</p>
                        <?php endif; ?>
                    </div>
                </section>
                </div>
                <?php endif; ?>

                <?php if ($ayar_sekme === 'fatura'): ?>
                <div class="ay-row ay-row--full">
                <div class="ay-col ay-col--full">
                <section class="ay-panel">
                    <div class="ay-section-head">
                        <div class="flex items-center gap-2 min-w-0">
                            <span class="w-8 h-8 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-file-invoice text-sm"></i></span>
                            <div class="min-w-0">
                                <h2 class="text-sm font-extrabold text-slate-900">Fatura</h2>
                                <p class="text-[10px] font-semibold text-slate-500">Kurumsal veya şahıs profili</p>
                            </div>
                        </div>
                    </div>
                    <div class="ay-section-body ay-section-body--fatura">
                        <p class="text-[10px] text-slate-500 font-medium mb-3 leading-relaxed">Üstteki sekme hem düzenlenen profili hem ödeme / e-faturada kullanılacak tipi belirler.</p>

                        <div class="flex rounded-xl border border-slate-200 p-0.5 bg-slate-100/90 mb-4 md:max-w-md" role="tablist">
                            <button type="button" id="inv-tab-kurumsal" onclick="invoiceUiTab('kurumsal')" class="inv-tab-el flex-1 py-2.5 rounded-[10px] text-[11px] font-black uppercase tracking-wide transition-colors text-slate-500">Kurumsal</button>
                            <button type="button" id="inv-tab-sahis" onclick="invoiceUiTab('sahis')" class="inv-tab-el flex-1 py-2.5 rounded-[10px] text-[11px] font-black uppercase tracking-wide transition-colors text-slate-500">Şahıs</button>
                        </div>

                        <div id="inv-panel-kurumsal" class="ay-inv-fields">
                            <div class="ay-inv-full">
                                <label class="ay-label">Resmi ünvan / unvan</label>
                                <input type="text" name="kurumsal_unvan" value="<?php echo htmlspecialchars((string)($fatura['kurumsal_unvan'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input placeholder-slate-300" placeholder="Örn: Örnek İşletme Ltd. Şti.">
                            </div>
                            <div>
                                <label class="ay-label">Vergi dairesi</label>
                                <input type="text" name="kurumsal_vd" value="<?php echo htmlspecialchars((string)($fatura['kurumsal_vergi_dairesi'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input" placeholder="">
                            </div>
                            <div>
                                <label class="ay-label">Vergi no</label>
                                <input type="text" name="kurumsal_vno" value="<?php echo htmlspecialchars((string)($fatura['kurumsal_vergi_no'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input" placeholder="">
                            </div>
                            <div class="ay-inv-full">
                                <label class="ay-label">Ek adres tarifi</label>
                                <textarea name="kurumsal_adres" rows="2" class="ay-form-textarea resize-none" placeholder="Site, blok, kat vb. (isteğe bağlı)"><?php echo htmlspecialchars((string)($fatura['kurumsal_adres'] ?? ''), ENT_QUOTES, 'UTF-8'); ?></textarea>
                            </div>
                            <?php
                            $adres_prefix = 'kurumsal';
                            include __DIR__ . '/partials/fatura-adres-secici.php';
                            ?>
                        </div>

                        <div id="inv-panel-sahis" class="ay-inv-fields hidden">
                            <div class="ay-inv-full">
                                <label class="ay-label">Ad soyad</label>
                                <input type="text" name="sahis_ad_soyad" value="<?php echo htmlspecialchars((string)($fatura['sahis_ad_soyad'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input" placeholder="Faturalandırılacak ad soyad">
                            </div>
                            <div>
                                <label class="ay-label">T.C. kimlik no</label>
                                <input type="text" name="sahis_tc" inputmode="numeric" maxlength="11" pattern="[0-9]{0,11}" value="<?php echo htmlspecialchars((string)($fatura['sahis_tc'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>" class="ay-form-input" placeholder="">
                            </div>
                            <div class="ay-inv-full">
                                <label class="ay-label">Ek adres tarifi</label>
                                <textarea name="sahis_adres" rows="2" class="ay-form-textarea resize-none" placeholder="Site, blok, kat vb. (isteğe bağlı)"><?php echo htmlspecialchars((string)($fatura['sahis_adres'] ?? ''), ENT_QUOTES, 'UTF-8'); ?></textarea>
                            </div>
                            <?php
                            $adres_prefix = 'sahis';
                            include __DIR__ . '/partials/fatura-adres-secici.php';
                            ?>
                        </div>

                        <input type="hidden" name="fatura_aktif_tip" id="fatura_aktif_tip" value="<?php echo $inv_tip === 'sahis' ? 'sahis' : 'kurumsal'; ?>">
                    </div>
                </section>
                </div>
                </div>
                <?php endif; ?>

                <?php if ($ayar_sekme === 'konum'): ?>
                <div class="ay-row ay-row--full">
                <section class="ay-panel overflow-hidden p-0">
                    <div class="ay-section-head bg-white">
                        <div class="flex items-center gap-2 min-w-0">
                            <span class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-location-dot text-sm"></i></span>
                            <div class="min-w-0">
                                <h2 class="text-sm font-extrabold text-slate-900">Konum</h2>
                                <p class="text-[10px] font-semibold text-slate-500">Harita ve tolerans</p>
                            </div>
                        </div>
                        <button type="button" onclick="findMe()" class="shrink-0 text-[10px] bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-lg font-bold hover:bg-indigo-100 transition">
                            <i class="fa-solid fa-crosshairs mr-1"></i> Beni bul
                        </button>
                    </div>
                    <div class="px-4 pt-3 pb-2 border-b border-slate-100 bg-white">
                        <label class="ay-label" for="konumAraQ">Adres ara</label>
                        <div class="flex gap-2">
                            <input type="search" id="konumAraQ" class="ay-form-input text-sm" placeholder="İşletme adı, cadde, mahalle…" autocomplete="off">
                            <button type="button" id="konumAraBtn" class="shrink-0 text-[11px] bg-slate-900 text-white px-3 py-2 rounded-lg font-bold">Ara</button>
                        </div>
                        <p class="text-[10px] font-semibold text-slate-500 mt-1.5">Listeden doğru sonucu seçin veya haritaya tıklayıp pini sürükleyin. Otomatik ilk sonuç yanlış çıkabilir; menüdeki yol tarifi ve QR konum doğrulaması bu noktayı kullanır.</p>
                        <div id="konumAraSonuc" class="mt-2 space-y-1 max-h-40 overflow-auto"></div>
                    </div>
                    <div class="ay-map-frame">
                        <div id="map"></div>
                    </div>
                    <div class="ay-section-body border-t border-slate-100">
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label class="ay-label" for="enlem">Enlem</label>
                                <?php $gmEnlem = (float) ($isletme['enlem'] ?? 0); $gmBoylam = (float) ($isletme['boylam'] ?? 0); $gmKonumVar = (abs($gmEnlem) > 0.0001 && abs($gmBoylam) > 0.0001); ?><input type="text" id="enlem" name="enlem" value="<?php echo $gmKonumVar ? htmlspecialchars((string) $isletme['enlem'], ENT_QUOTES, 'UTF-8') : ''; ?>" placeholder="Haritadan seçin" class="konum-coord-input ay-form-input text-xs font-mono bg-slate-50" readonly>
                            </div>
                            <div>
                                <label class="ay-label" for="boylam">Boylam</label>
                                <input type="text" id="boylam" name="boylam" value="<?php echo !empty($gmKonumVar) ? htmlspecialchars((string) $isletme['boylam'], ENT_QUOTES, 'UTF-8') : ''; ?>" placeholder="Haritadan seçin" class="konum-coord-input ay-form-input text-xs font-mono bg-slate-50" readonly>
                            </div>
                            <div>
                                <label class="ay-label" for="ayarlar-tolerans-metre">Tolerans (m)</label>
                                <input type="number" id="ayarlar-tolerans-metre" name="tolerans_metre" value="<?php echo htmlspecialchars((string)($isletme['tolerans_metre'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>" class="konum-coord-input ay-form-input text-xs" placeholder="100">
                            </div>
                        </div>
                    </div>
                </section>
                </div>
                <?php endif; ?>

            </div>

            <div class="ay-save-bar md:hidden">
                <button type="submit" name="ayarlar_kaydet" class="w-full bg-slate-900 text-white py-3.5 rounded-xl font-bold text-sm shadow-lg active:scale-[0.98] transition-transform">
                    Kaydet
                </button>
            </div>
            <?php if (!empty($gmProAyarlarUi)): ?>
            <div class="gm-pro-ay-savebar">
                <button type="submit" name="ayarlar_kaydet" class="gm-pro-ay-save">
                    <?= htmlspecialchars(gmPanelLang('settings.save', 'Kaydet'), ENT_QUOTES, 'UTF-8') ?>
                </button>
            </div>
            <?php endif; ?>
        </form>
        <?php else: ?>
            <div class="ay-platform-wrap">
            <?php if ($ayar_sekme === 'platform'): ?>
                <?php require __DIR__ . '/partials/platform/entegrasyon-panel.php'; ?>
            <?php elseif ($ayar_sekme === 'platform-kampanyalar'): ?>
                <?php require __DIR__ . '/partials/platform/kampanyalar-panel.php'; ?>
            <?php elseif ($ayar_sekme === 'kisisellestir'): ?>
                <?php require __DIR__ . '/partials/ayarlar-kisisellestir.php'; ?>
            <?php elseif ($ayar_sekme === '2fa'): ?>
                <?php require __DIR__ . '/partials/ayarlar-2fa-panel.php'; ?>
            <?php elseif ($ayar_sekme === 'hub'): ?>
                <?php require __DIR__ . '/partials/ayarlar-hub-panel.php'; ?>
            <?php elseif ($ayar_sekme === 'self-servis'): ?>
                <?php require __DIR__ . '/partials/ayarlar-self-servis-panel.php'; ?>
            <?php endif; ?>
            </div>
        <?php endif; ?>

        <?php if ($ayar_form_sekme && empty($isletme['api_secret_key'])): ?>
        <form action="/panel/islem/ayarlar-islem.php" method="POST" class="ay-page mb-6" style="max-width:28rem;">
            <input type="hidden" name="ayar_form_kaynak" value="panel">
            <button type="submit" name="api_key_olustur" value="1" class="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3 rounded-xl text-sm font-bold transition shadow-md">
                <i class="fa-solid fa-key mr-2"></i> API anahtarı oluştur
            </button>
        </form>
        <?php endif; ?>

        <script>
                function invoiceUiTab(which) {
                    var pk = document.getElementById('inv-panel-kurumsal');
                    var ps = document.getElementById('inv-panel-sahis');
                    var tipEl = document.getElementById('fatura_aktif_tip');
                    if (tipEl) tipEl.value = which === 'sahis' ? 'sahis' : 'kurumsal';
                    if (pk && ps) {
                        pk.classList.toggle('hidden', which !== 'kurumsal');
                        ps.classList.toggle('hidden', which !== 'sahis');
                    }
                    function panelFormState(panel, active) {
                        if (!panel) return;
                        panel.querySelectorAll('select.gm-adres-il, select.gm-adres-ilce, select.gm-adres-mahalle').forEach(function (el) {
                            if (!active) {
                                el.disabled = true;
                                return;
                            }
                            if (el.classList.contains('gm-adres-il')) {
                                el.disabled = false;
                            }
                        });
                    }
                    panelFormState(pk, which === 'kurumsal');
                    panelFormState(ps, which === 'sahis');
                    var bk = document.getElementById('inv-tab-kurumsal');
                    var bs = document.getElementById('inv-tab-sahis');
                    function styleTab(btn, on) {
                        if (!btn) return;
                        btn.classList.toggle('bg-white', on);
                        btn.classList.toggle('shadow-sm', on);
                        btn.classList.toggle('text-slate-900', on);
                        btn.classList.toggle('text-slate-500', !on);
                    }
                    styleTab(bk, which === 'kurumsal');
                    styleTab(bs, which === 'sahis');
                }
                function updateIletisimHoursSummary() {
                    var ac = document.querySelector('input[name="acilis_saati"]');
                    var ka = document.querySelector('input[name="kapanis_saati"]');
                    var el = document.getElementById('iletisim-hours-summary');
                    if (!el) return;
                    var a = ac && ac.value ? ac.value.substring(0, 5) : '—';
                    var k = ka && ka.value ? ka.value.substring(0, 5) : '—';
                    el.textContent = a + ' – ' + k;
                }

                function updateQrAktifBadge() {
                    var n = document.querySelectorAll('.ay-qr-switch:checked').length;
                    var badge = document.getElementById('qr-aktif-badge');
                    if (badge) badge.textContent = n + ' / 3 aktif';
                }

                document.addEventListener('DOMContentLoaded', function() {
                    invoiceUiTab('<?php echo $inv_tip; ?>');
                    document.querySelectorAll('.ay-qr-switch').forEach(function(el) {
                        el.addEventListener('change', updateQrAktifBadge);
                    });
                    updateIletisimHoursSummary();
                    <?php if ($ayar_sekme === 'konum'): ?>
                    initAyarlarMap();
                    <?php endif; ?>
                });

                var kimlikMenuUrl = <?php echo json_encode($menu_site_url, JSON_UNESCAPED_UNICODE); ?>;

                function updateKimlikPreview() {
                    var input = document.getElementById('isletme_adi');
                    var preview = document.getElementById('kimlik-name-preview');
                    if (input && preview) {
                        var val = (input.value || '').trim();
                        preview.textContent = val !== '' ? val : 'İşletme adı';
                    }
                }

                function previewLogo(input) {
                    if (!input.files || !input.files[0]) return;
                    var reader = new FileReader();
                    reader.onload = function(e) {
                        var box = document.getElementById('kimlik-preview-logo');
                        if (box) {
                            box.innerHTML = '<img src="' + e.target.result + '" alt="">';
                        }
                    };
                    reader.readAsDataURL(input.files[0]);
                }

                function copyKimlikMenuUrl() {
                    if (!kimlikMenuUrl) return;
                    var btn = document.getElementById('kimlik-copy-btn');
                    var icon = document.getElementById('kimlik-copy-icon');
                    function doneOk() {
                        if (btn) btn.classList.add('is-done');
                        if (icon) {
                            icon.classList.remove('fa-copy');
                            icon.classList.add('fa-check');
                        }
                        setTimeout(function () {
                            if (btn) btn.classList.remove('is-done');
                            if (icon) {
                                icon.classList.add('fa-copy');
                                icon.classList.remove('fa-check');
                            }
                        }, 2000);
                    }
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(kimlikMenuUrl).then(doneOk).catch(function () {
                            window.prompt('Menü adresi:', kimlikMenuUrl);
                        });
                    } else {
                        window.prompt('Menü adresi:', kimlikMenuUrl);
                    }
                }

                var map, marker;
                function updateCoords(lat, lng) {
                    document.getElementById('enlem').value = lat;
                    document.getElementById('boylam').value = lng;
                }
                function setAyarlarPin(lat, lng, zoom) {
                    lat = Number(lat);
                    lng = Number(lng);
                    if (!map || !isFinite(lat) || !isFinite(lng)) return;
                    if (!marker) {
                        marker = L.marker([lat, lng], { draggable: true }).addTo(map);
                        marker.on('dragend', function () {
                            updateCoords(marker.getLatLng().lat.toFixed(8), marker.getLatLng().lng.toFixed(8));
                        });
                    } else {
                        marker.setLatLng([lat, lng]);
                    }
                    map.setView([lat, lng], zoom || Math.max(map.getZoom(), 16));
                    updateCoords(lat.toFixed(8), lng.toFixed(8));
                    setTimeout(function () { map.invalidateSize(); }, 200);
                }
                function initAyarlarMap() {
                    var konumKayitli = <?php echo !empty($gmKonumVar) ? 'true' : 'false'; ?>;
                    var initialLat = <?php echo !empty($gmKonumVar) ? json_encode($gmEnlem) : '39.9334'; ?>;
                    var initialLng = <?php echo !empty($gmKonumVar) ? json_encode($gmBoylam) : '32.8597'; ?>;
                    if (map) return;
                    map = L.map('map').setView([initialLat, initialLng], konumKayitli ? 16 : 6);
                    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                        attribution: '&copy; OpenStreetMap'
                    }).addTo(map);
                    if (konumKayitli) {
                        setAyarlarPin(initialLat, initialLng, 16);
                    }
                    map.on('click', function (e) {
                        setAyarlarPin(e.latlng.lat, e.latlng.lng, map.getZoom());
                    });
                    var araBtn = document.getElementById('konumAraBtn');
                    var araQ = document.getElementById('konumAraQ');
                    var araList = document.getElementById('konumAraSonuc');
                    function araKonum() {
                        var q = (araQ && araQ.value ? araQ.value : '').trim();
                        if (q.length < 3) {
                            if (araList) araList.innerHTML = '<p class="text-[11px] font-bold text-rose-600">En az 3 karakter yazın.</p>';
                            return;
                        }
                        if (araList) araList.innerHTML = '<p class="text-[11px] font-bold text-slate-500">Aranıyor…</p>';
                        fetch('/panel/app/pages/islem/konum-geocode.php?q=' + encodeURIComponent(q), { credentials: 'same-origin' })
                            .then(function (r) { return r.json(); })
                            .then(function (res) {
                                var rows = (res && res.results) || [];
                                if (!res || !res.ok || !rows.length) {
                                    if (araList) araList.innerHTML = '<p class="text-[11px] font-bold text-rose-600">' + ((res && res.mesaj) ? res.mesaj : 'Adres bulunamadı. Haritaya tıklayın.') + '</p>';
                                    return;
                                }
                                araList.innerHTML = rows.map(function (row, i) {
                                    var et = (row.label || '').replace(/</g, '');
                                    return '<button type="button" data-i="' + i + '" class="w-full text-left px-3 py-2 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 text-[12px] font-semibold text-slate-800">' + et + '</button>';
                                }).join('');
                                araList.querySelectorAll('button[data-i]').forEach(function (btn) {
                                    btn.addEventListener('click', function () {
                                        var row = rows[parseInt(btn.getAttribute('data-i'), 10)];
                                        setAyarlarPin(row.lat, row.lng, 17);
                                    });
                                });
                            })
                            .catch(function () {
                                if (araList) araList.innerHTML = '<p class="text-[11px] font-bold text-rose-600">Adres servisine ulaşılamadı.</p>';
                            });
                    }
                    if (araBtn) araBtn.addEventListener('click', araKonum);
                    if (araQ) araQ.addEventListener('keydown', function (e) {
                        if (e.key === 'Enter') { e.preventDefault(); araKonum(); }
                    });
                    setTimeout(function () { map.invalidateSize(); }, 300);
                }
                window.addEventListener('resize', function () {
                    if (map) map.invalidateSize();
                });

                async function findMe() {
                    if (typeof GmKonum === 'undefined') {
                        return Swal.fire('Hata', 'Konum modülü yüklenemedi. Sayfayı yenileyin (Ctrl+F5).', 'error');
                    }
                    Swal.fire({
                        title: 'Konum alınıyor',
                        html: 'GPS sinyali bekleniyor, lütfen birkaç saniye bekleyin.',
                        allowOutsideClick: false,
                        showConfirmButton: false,
                        didOpen: function () { Swal.showLoading(); }
                    });
                    try {
                        var pos = await GmKonum.al({ maxAttempts: 3, hedefAccuracy: 50 });
                        setAyarlarPin(pos.lat, pos.lng, 17);
                        var accTxt = pos.accuracy != null ? ' (±' + Math.round(pos.accuracy) + ' m)' : '';
                        Swal.fire({
                            icon: 'success',
                            title: 'Konum bulundu',
                            text: 'Harita güncellendi' + accTxt + '. Yanlışsa pini sürükleyin veya adres arayın.',
                            timer: 2800,
                            showConfirmButton: false
                        });
                    } catch (e) {
                        Swal.fire({
                            icon: 'error',
                            title: 'Konum alınamadı',
                            html: GmKonum.hataMesaji(e) + '<br><br><span class="text-xs text-slate-500">İpucu: Adres arayın, haritaya tıklayın veya pini sürükleyin; ardından <b>Kaydet</b>.</span>'
                        });
                    }
                }

                function toggleApiKey() {
                    var input = document.getElementById('api_key_input');
                    var icon = document.getElementById('api_key_icon');
                    if (input.type === 'password') {
                        input.type = 'text';
                        icon.classList.remove('fa-eye');
                        icon.classList.add('fa-eye-slash');
                    } else {
                        input.type = 'password';
                        icon.classList.remove('fa-eye-slash');
                        icon.classList.add('fa-eye');
                    }
                }

                (function () {
                    var rowsEl = document.getElementById('oturmaKonturRows');
                    if (!rowsEl) return;

                    var defaults = <?php echo json_encode(gmMasaOturmaKonturVarsayilan()['kurallar'], JSON_UNESCAPED_UNICODE); ?>;

                    function bindRow(row) {
                        var btn = row.querySelector('.oturma-kontur-sil');
                        if (btn) {
                            btn.addEventListener('click', function () {
                                if (rowsEl.querySelectorAll('.oturma-kontur-row').length <= 1) {
                                    Swal.fire({ icon: 'warning', title: 'En az bir kural gerekli', timer: 1800, showConfirmButton: false });
                                    return;
                                }
                                row.remove();
                            });
                        }
                    }

                    function createRow(kural) {
                        kural = kural || { dakika: 0, renk: '#ef4444', etiket: '' };
                        var wrap = document.createElement('div');
                        wrap.className = 'oturma-kontur-row grid grid-cols-[1fr_5rem_7rem_auto] sm:grid-cols-[minmax(0,1fr)_6rem_8rem_auto] gap-2 items-center p-2.5 rounded-xl border border-slate-100 bg-slate-50/70';
                        wrap.innerHTML =
                            '<div><label class="ay-label mb-1">Etiket (isteğe bağlı)</label>' +
                            '<input type="text" name="oturma_kontur_etiket[]" maxlength="40" class="ay-form-input text-sm" placeholder="Örn. 1 saat" value="' + (kural.etiket || '').replace(/"/g, '&quot;') + '"></div>' +
                            '<div><label class="ay-label mb-1">Dakika</label>' +
                            '<input type="number" name="oturma_kontur_dakika[]" min="0" max="1440" step="1" class="ay-form-input text-sm text-center font-bold" required value="' + (parseInt(kural.dakika, 10) || 0) + '"></div>' +
                            '<div><label class="ay-label mb-1">Renk</label>' +
                            '<input type="color" name="oturma_kontur_renk[]" class="w-full h-10 rounded-lg border border-slate-200 cursor-pointer bg-white p-1" value="' + (kural.renk || '#ef4444') + '"></div>' +
                            '<button type="button" class="oturma-kontur-sil mt-5 w-9 h-9 rounded-lg border border-rose-200 text-rose-500 hover:bg-rose-50 transition" title="Satırı sil">' +
                            '<i class="fa-solid fa-trash-can text-xs"></i></button>';
                        bindRow(wrap);
                        return wrap;
                    }

                    rowsEl.querySelectorAll('.oturma-kontur-row').forEach(bindRow);

                    document.getElementById('oturmaKonturEkle')?.addEventListener('click', function () {
                        rowsEl.appendChild(createRow({ dakika: 0, renk: '#ef4444', etiket: '' }));
                    });

                    document.getElementById('oturmaKonturVarsayilan')?.addEventListener('click', function () {
                        rowsEl.innerHTML = '';
                        defaults.forEach(function (k) {
                            rowsEl.appendChild(createRow(k));
                        });
                        syncOturmaPreview();
                    });

                    function hexToRgbStr(hex) {
                        var c = hex.replace('#', '');
                        if (c.length === 3) c = c.split('').map(function(x){return x+x}).join('');
                        return parseInt(c.slice(0,2),16) + ',' + parseInt(c.slice(2,4),16) + ',' + parseInt(c.slice(4,6),16);
                    }
                    function syncOturmaPreview() {
                        var preview = document.getElementById('oturmaKonturPreview');
                        var sel = document.getElementById('masa_oturma_kontur_gorunum');
                        var tamKartEl = document.getElementById('masa_oturma_kontur_tam_kart');
                        var hintEl = document.getElementById('oturmaKonturGorunumHint');
                        if (!preview || !sel) return;
                        var mod = sel.value || 'pro';
                        var tamKart = !!(tamKartEl && tamKartEl.checked);
                        var renk = '#ef4444';
                        var firstColor = rowsEl.querySelector('input[type="color"]');
                        if (firstColor && firstColor.value) renk = firstColor.value;
                        var rgb = hexToRgbStr(renk);
                        preview.innerHTML = '';
                        preview.style.background = tamKart ? ('rgba(' + rgb + ',0.12)') : '#fff';
                        preview.style.borderColor = tamKart ? ('rgba(' + rgb + ',0.34)') : '';
                        preview.style.borderLeft = (!tamKart && (mod === 'pro' || mod === 'serit')) ? ('4px solid ' + renk) : (tamKart ? ('1px solid rgba(' + rgb + ',0.34)') : '');
                        preview.style.boxShadow = (!tamKart && (mod === 'pro' || mod === 'halka'))
                            ? ('0 0 0 1px rgba(' + rgb + ',0.18), 0 8px 20px -8px rgba(' + rgb + ',0.22)')
                            : 'none';
                        if (mod === 'pro' || mod === 'rozet' || tamKart) {
                            var badge = document.createElement('div');
                            badge.style.cssText = 'position:absolute;top:8px;right:10px;display:flex;align-items:center;gap:4px;padding:4px 7px;border-radius:8px;font-size:10px;font-weight:800;color:' + renk + ';background:rgba(' + rgb + ',0.12);';
                            badge.innerHTML = '<span style="width:6px;height:6px;border-radius:999px;background:' + renk + ';"></span>12 dk';
                            preview.appendChild(badge);
                        }
                        var label = document.createElement('div');
                        label.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:' + (tamKart ? renk : '#94a3b8') + ';';
                        label.textContent = tamKart ? 'Tam kart rengi' : 'Kontur önizleme';
                        preview.appendChild(label);
                        if (hintEl) {
                            hintEl.textContent = tamKart
                                ? 'Tam kart açık: süre rozeti korunur; şerit/glow devre dışı.'
                                : 'Şerit, rozet veya glow ile vurgulama.';
                        }
                        if (sel) {
                            sel.disabled = tamKart;
                            sel.closest('div')?.classList.toggle('opacity-50', tamKart);
                        }
                    }

                    document.getElementById('masa_oturma_kontur_gorunum')?.addEventListener('change', syncOturmaPreview);
                    document.getElementById('masa_oturma_kontur_tam_kart')?.addEventListener('change', syncOturmaPreview);
                    rowsEl.addEventListener('input', function (ev) {
                        if (ev.target && ev.target.type === 'color') syncOturmaPreview();
                    });
                    syncOturmaPreview();
                })();
            </script>
    </div><!-- .ay-shell -->
<?php if (!empty($gmProAyarlarUi)): ?>
            </section>
        </div>
    </div>
<?php else: ?>
    </main>
<?php endif; ?>
    <?php if ($ayar_sekme === 'fatura'): ?>
    <script src="/panel/js/gm-fatura-adres.js?v=4"></script>
    <?php endif; ?>
    <?php if ($ayar_sekme === 'hub'): ?>
    <?php include __DIR__ . '/partials/panel-toast-confirm.php'; ?>
    <?php endif; ?>
    <?php if ($panel_dil_modul_aktif): ?>
    <div id="gmPanelI18nOverlay" style="display:none;position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,.55);backdrop-filter:blur(8px);align-items:center;justify-content:center;padding:1.5rem;">
        <div style="width:min(100%,22rem);background:#fff;border-radius:1.25rem;padding:1.75rem;text-align:center;box-shadow:0 25px 60px rgba(15,23,42,.25);">
            <div style="width:3rem;height:3rem;margin:0 auto 1rem;border-radius:999px;border:4px solid #e0e7ff;border-top-color:#6366f1;animation:gmPanelI18nSpin .85s linear infinite;"></div>
            <p id="gmPanelI18nOverlayTitle" style="font-weight:800;color:#1e293b;margin:0 0 .5rem;" data-gm-i18n="i18n.preparing"><?= htmlspecialchars(gmPanelLang('i18n.preparing', 'Panel çevirileri hazırlanıyor…'), ENT_QUOTES, 'UTF-8') ?></p>
            <p id="gmPanelI18nOverlaySub" style="font-size:.8125rem;color:#64748b;margin:0;" data-gm-i18n="i18n.preparing_sub"><?= htmlspecialchars(gmPanelLang('i18n.preparing_sub', 'Seçtiğiniz dil için arayüz metinleri oluşturuluyor.'), ENT_QUOTES, 'UTF-8') ?></p>
            <p id="gmPanelI18nOverlayPct" style="font-size:.75rem;font-weight:800;color:#6366f1;margin-top:.75rem;">0%</p>
            <button type="button" id="gmPanelI18nOverlaySkip" data-gm-i18n-skip="1" style="display:none;margin-top:1rem;padding:.55rem 1rem;border-radius:.65rem;border:1px solid #cbd5e1;background:#f8fafc;color:#334155;font-size:.75rem;font-weight:800;cursor:pointer;">Atla ve devam et</button>
        </div>
    </div>
    <style>@keyframes gmPanelI18nSpin{to{transform:rotate(360deg)}}</style>
    <script>
    (function(){
        var hidden = document.getElementById('panel_dil_kodu');
        var arama = document.getElementById('panelDilArama');
        var grid = document.getElementById('panelDilGrid');
        var popular = document.getElementById('plLangPopular');
        var emptyEl = document.getElementById('plLangEmpty');
        var curFlag = document.getElementById('plLangCurrentFlag');
        var curName = document.getElementById('plLangCurrentName');
        var curSub = document.getElementById('plLangCurrentSub');
        var backTrBtn = document.getElementById('plLangBackTr');
        var dilSaveUrl = '/panel/islem/panel-dil-islem.php';
        var dilSaving = false;

        function currentReturnUrl() {
            var url = new URL(window.location.href);
            url.searchParams.delete('panel_i18n_cevir');
            url.searchParams.delete('durum');
            return url.pathname + url.search;
        }

        function dismissOverlay() {
            var overlay = document.getElementById('gmPanelI18nOverlay');
            if (overlay) overlay.style.display = 'none';
            document.body.style.overflow = '';
        }

        async function savePanelDil(kod) {
            if (dilSaving || !kod) return;
            dilSaving = true;
            if (backTrBtn) backTrBtn.disabled = true;
            var fd = new FormData();
            fd.append('panel_dil_kodu', kod);
            fd.append('return', currentReturnUrl());
            try {
                var resp = await fetch(dilSaveUrl, { method: 'POST', body: fd, credentials: 'same-origin' });
                var data = null;
                try { data = await resp.json(); } catch (e) {
                    data = { ok: false, message: 'Sunucu hatası (' + resp.status + ')' };
                }
                if (data && data.ok && data.redirect) {
                    window.location.href = data.redirect;
                    return;
                }
                alert((data && data.message) ? data.message : 'Dil kaydedilemedi.');
            } catch (e) {
                alert('Bağlantı hatası.');
            } finally {
                dilSaving = false;
                if (backTrBtn) backTrBtn.disabled = false;
            }
        }

        function selectLang(btn, autoSave) {
            if (!btn || !hidden) return;
            var kod = btn.getAttribute('data-lang') || 'tr';
            hidden.value = kod;
            if (curFlag) curFlag.textContent = btn.getAttribute('data-emoji') || '🌐';
            if (curName) curName.textContent = btn.getAttribute('data-yerel') || kod;
            if (curSub) {
                var et = btn.getAttribute('data-etiket') || '';
                curSub.textContent = et + (btn.getAttribute('data-rtl') === '1' ? ' · RTL' : '');
            }
            if (grid) {
                grid.querySelectorAll('.pl-lang-card').forEach(function(c){
                    var on = c.getAttribute('data-lang') === kod;
                    c.classList.toggle('is-selected', on);
                    c.setAttribute('aria-selected', on ? 'true' : 'false');
                });
            }
            if (popular) {
                popular.querySelectorAll('.pl-lang-chip').forEach(function(c){
                    c.classList.toggle('is-active', c.getAttribute('data-lang') === kod);
                });
            }
            if (autoSave !== false) {
                savePanelDil(kod);
            }
        }

        function bindLangButtons(root) {
            if (!root) return;
            root.querySelectorAll('[data-lang]').forEach(function(btn){
                btn.addEventListener('click', function(){ selectLang(btn, true); });
            });
        }
        bindLangButtons(grid);
        bindLangButtons(popular);

        if (backTrBtn) {
            backTrBtn.addEventListener('click', function(){ savePanelDil('tr'); });
        }

        if (arama && grid) {
            arama.addEventListener('input', function(){
                var q = arama.value.toLowerCase().trim();
                var visible = 0;
                grid.querySelectorAll('.pl-lang-card').forEach(function(card){
                    var hay = card.getAttribute('data-search') || '';
                    var show = q === '' || hay.indexOf(q) !== -1;
                    card.classList.toggle('is-hidden', !show);
                    if (show) visible++;
                });
                if (emptyEl) emptyEl.classList.toggle('is-hidden', visible > 0);
            });
        }

        var overlay = document.getElementById('gmPanelI18nOverlay');
        var pctEl = document.getElementById('gmPanelI18nOverlayPct');
        var subEl = document.getElementById('gmPanelI18nOverlaySub');
        var skipBtn = document.getElementById('gmPanelI18nOverlaySkip');
        var batchUrl = '/panel/islem/panel-i18n-cevir-batch.php';
        var lang = <?= json_encode($panel_dil_kodu, JSON_UNESCAPED_UNICODE) ?>;
        var shouldRun = <?= $panel_i18n_cevir ? 'true' : 'false' ?>;

        if (skipBtn) {
            skipBtn.addEventListener('click', function(){
                var url = new URL(window.location.href);
                url.searchParams.delete('panel_i18n_cevir');
                window.location.href = url.toString();
            });
        }

        function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }

        async function runPanelI18nBatch(){
            if (!overlay || !lang || lang === 'tr') return;
            overlay.style.display = 'flex';
            document.body.style.overflow = 'hidden';
            if (skipBtn) skipBtn.style.display = 'none';
            var offset = 0;
            var limit = 12;
            try {
                while (true) {
                    var fd = new FormData();
                    fd.append('lang', lang);
                    fd.append('offset', String(offset));
                    fd.append('limit', String(limit));
                    var resp = await fetch(batchUrl, { method: 'POST', body: fd, credentials: 'same-origin' });
                    var data = null;
                    try { data = await resp.json(); } catch (e) {
                        data = { ok: false, message: 'Sunucu hatası (' + resp.status + ')' };
                    }
                    if (!data || !data.ok) {
                        if (subEl) subEl.textContent = (data && data.message) ? data.message : 'Hata oluştu.';
                        if (skipBtn) skipBtn.style.display = 'inline-block';
                        return;
                    }
                    var toplam = parseInt(data.toplam, 10) || 0;
                    offset = parseInt(data.offset, 10) || offset;
                    if (pctEl && toplam > 0) pctEl.textContent = Math.min(100, Math.round((offset / toplam) * 100)) + '% (' + offset + '/' + toplam + ')';
                    if (subEl) subEl.textContent = data.message || '';
                    if (data.bitti) {
                        var url = new URL(window.location.href);
                        url.searchParams.delete('panel_i18n_cevir');
                        window.location.href = url.toString();
                        return;
                    }
                    await sleep(400);
                }
            } catch (e) {
                if (subEl) subEl.textContent = 'Bağlantı hatası.';
                if (skipBtn) skipBtn.style.display = 'inline-block';
            }
        }

        if (shouldRun) runPanelI18nBatch();
    })();
    </script>
    <?php endif; ?>
</body>
</html>

