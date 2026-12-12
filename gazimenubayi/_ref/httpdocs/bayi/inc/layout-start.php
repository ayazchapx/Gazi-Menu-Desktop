<?php
declare(strict_types=1);

if (!isset($bayi_page)) {
    $bayi_page = '';
}
if (!isset($bayi_title)) {
    $bayi_title = 'Panel';
}

ob_start();
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}
require_once __DIR__ . '/../baglan.php';
require_once dirname(__DIR__, 2) . '/inc/bayi-onay-helper.php';
require_once dirname(__DIR__, 2) . '/inc/bayi-komisyon-helper.php';
require_once dirname(__DIR__, 2) . '/inc/bayi-saha-helper.php';

if (!isset($_SESSION['bayi_id'])) {
    header('Location: login');
    exit;
}

$bayi_id = (int) $_SESSION['bayi_id'];
$bayi_st = $bayidb->prepare('SELECT * FROM bayiler WHERE id = ?');
$bayi_st->execute([$bayi_id]);
$bayi = $bayi_st->fetch(PDO::FETCH_ASSOC);
if (!$bayi) {
    session_destroy();
    header('Location: login');
    exit;
}

$onay = (string) ($bayi['onay_durumu'] ?? 'beklemede');
$hesapDurum = (string) ($bayi['durum'] ?? 'pasif');

if (!gmBayiGirisIzinliMi($onay)) {
    session_destroy();
    header('Location: login');
    exit;
}

if ($onay === 'onaylandi' && $hesapDurum === 'pasif') {
    session_destroy();
    header('Location: login?durum=devre_disı');
    exit;
}

$tamErisim = gmBayiTamErisimMi($onay, $hesapDurum);
if (!$tamErisim && !in_array($bayi_page, ['belgeler', 'guvenlik'], true)) {
    header('Location: belgeler');
    exit;
}

require_once dirname(__DIR__, 2) . '/panel/app/includes/genel-ayarlar-helper.php';

$kayitLink = 'https://gazimenu.com.tr/kayit?ref=' . rawurlencode((string) ($bayi['davet_kodu'] ?? ''));

$onayBanner = '';
if ($onay === 'belge_bekleniyor' || $onay === 'belge_eksik') {
    $onayBanner = 'Ön onayınız tamamlandı. Lütfen zorunlu belgelerinizi yükleyin.';
} elseif ($onay === 'belge_incelemede') {
    $onayBanner = 'Belgeleriniz inceleniyor. Onay sonrası panelin tamamı açılacaktır.';
} elseif ($onay === 'reddedildi') {
    $onayBanner = 'Başvurunuz reddedildi: ' . ($bayi['red_nedeni'] ?? '');
}
?>
<!DOCTYPE html>
<html lang="tr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?= htmlspecialchars(gmPageTitleBayi($bayi_title), ENT_QUOTES, 'UTF-8') ?></title>
    <script src="/assets/vendor/tailwind/tailwindcss.min.js"></script>
    <script src="/assets/vendor/lucide/lucide.min.js"></script>
    <link href="/assets/vendor/fonts/plus-jakarta-sans.css" rel="stylesheet">
    <style>
        :root {
            --bayi-sidebar-width: 16rem;
            --bayi-topbar-height: 64px;
        }
        @media (min-width: 1024px) {
            :root { --bayi-topbar-height: 72px; }
        }
        body { font-family: 'Plus Jakarta Sans', sans-serif; overflow-x: hidden; overflow-y: auto; }
        .bayi-shell { display: flex; min-height: 100dvh; }
        .bayi-main {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            min-height: 100dvh;
            overflow: visible;
        }
        .bayi-content {
            flex: 1 0 auto;
            padding: 1.25rem 1.25rem 3rem;
            overflow: visible;
            height: auto;
        }
        @media (min-width: 1024px) {
            .bayi-content { padding: 2rem 2.5rem 4rem; }
        }
        #bayiSidebarOverlay {
            display: none;
            position: fixed;
            inset: 0;
            background: rgba(15, 23, 42, 0.45);
            backdrop-filter: blur(2px);
            z-index: 45;
            opacity: 0;
            transition: opacity 0.25s ease;
        }
        #bayiSidebarOverlay.active { opacity: 1; }
        #bayi-sidebar {
            position: fixed;
            inset: 0 auto 0 0;
            z-index: 50;
            width: var(--bayi-sidebar-width);
            transform: translateX(calc(-100% - 12px));
            transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            overflow: hidden;
        }
        #bayi-sidebar.is-open { transform: translateX(0); }
        @media (min-width: 1024px) {
            #bayi-sidebar {
                position: sticky;
                top: 0;
                height: 100dvh;
                transform: none;
                z-index: 20;
                flex-shrink: 0;
            }
            .bayi-main {
                position: relative;
                z-index: 30;
            }
        }
        .bayi-topbar {
            position: sticky;
            top: 0;
            z-index: 40;
            flex-shrink: 0;
            background: rgba(255, 255, 255, 0.92);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
            border-bottom: 1px solid rgba(226, 232, 240, 0.95);
            box-shadow: 0 1px 0 rgba(255,255,255,0.8) inset, 0 8px 24px rgba(15, 23, 42, 0.04);
        }
        .bayi-topbar__accent {
            height: 3px;
            background: linear-gradient(90deg, #4f46e5 0%, #7c3aed 45%, #06b6d4 100%);
            flex-shrink: 0;
        }
        .bayi-topbar__bar {
            display: flex;
            align-items: center;
            justify-content: flex-start;
            gap: 12px;
            width: 100%;
            min-height: var(--bayi-topbar-height);
            padding: 8px 12px;
            box-sizing: border-box;
        }
        @media (min-width: 640px) { .bayi-topbar__bar { padding: 8px 16px; } }
        @media (min-width: 1024px) {
            .bayi-topbar__bar {
                display: grid;
                grid-template-columns: minmax(220px, 280px) minmax(0, 1fr) auto;
                gap: 16px;
                padding: 10px 24px;
            }
        }
        .bayi-topbar__start,
        .bayi-topbar__actions,
        .bayi-topbar__center {
            display: flex;
            align-items: center;
            gap: 8px;
            min-width: 0;
        }
        .bayi-topbar__start { flex: 1 1 auto; }
        @media (min-width: 1024px) { .bayi-topbar__start { flex: none; } }
        .bayi-topbar__center {
            justify-content: center;
            flex-wrap: wrap;
            gap: 10px;
        }
        .bayi-topbar__actions { flex: 0 0 auto; margin-left: auto; }
        @media (min-width: 1024px) { .bayi-topbar__actions { margin-left: 0; } }
        .bayi-topbar__icon-btn {
            position: relative;
            width: 40px;
            height: 40px;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            background: #fff;
            color: #64748b;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
        }
        .bayi-topbar__icon-btn:hover { border-color: #c7d2fe; color: #4f46e5; background: #eef2ff; }
        .bayi-topbar__icon-btn--alert:hover { border-color: #fecdd3; color: #e11d48; background: #fff1f2; }
        .bayi-topbar__notify-badge {
            position: absolute;
            top: -4px;
            right: -4px;
            min-width: 18px;
            height: 18px;
            padding: 0 4px;
            border-radius: 999px;
            background: #f43f5e;
            border: 2px solid #fff;
            color: #fff;
            font-size: 9px;
            font-weight: 900;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .bayi-topbar__meta-badge {
            display: inline-flex;
            align-items: center;
            padding: 0.2rem 0.45rem;
            border-radius: 0.45rem;
            border: 1px solid transparent;
            font-size: 9px;
            font-weight: 900;
            letter-spacing: 0.04em;
            text-transform: uppercase;
        }
        .bayi-topbar__stats {
            display: flex;
            align-items: stretch;
            gap: 8px;
            flex-wrap: wrap;
            justify-content: center;
        }
        .bayi-topbar__stat {
            display: flex;
            flex-direction: column;
            justify-content: center;
            min-width: 108px;
            padding: 8px 12px;
            border-radius: 14px;
            border: 1px solid #e2e8f0;
            background: #fff;
            text-decoration: none;
            transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .bayi-topbar__stat:hover { box-shadow: 0 0 0 4px rgba(79, 70, 229, 0.06); }
        .bayi-topbar__stat--emerald { border-color: #bbf7d0; background: linear-gradient(180deg, #ecfdf5, #f0fdf4); }
        .bayi-topbar__stat--orange { border-color: #fed7aa; background: linear-gradient(180deg, #fff7ed, #fffbeb); }
        .bayi-topbar__stat--indigo { border-color: #c7d2fe; background: linear-gradient(180deg, #eef2ff, #f5f3ff); }
        .bayi-topbar__stat-label {
            font-size: 9px;
            font-weight: 900;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #64748b;
        }
        .bayi-topbar__stat-value {
            margin-top: 2px;
            font-size: 14px;
            font-weight: 900;
            color: #0f172a;
            line-height: 1.1;
        }
        .bayi-topbar__referral {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 8px 10px 8px 12px;
            border-radius: 14px;
            border: 1px solid #e0e7ff;
            background: linear-gradient(180deg, #ffffff, #f8fafc);
            min-width: 0;
        }
        .bayi-topbar__referral-label {
            font-size: 9px;
            font-weight: 900;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #6366f1;
        }
        .bayi-topbar__referral-code {
            font-size: 14px;
            font-weight: 900;
            letter-spacing: 0.12em;
            color: #0f172a;
            line-height: 1.1;
        }
        .bayi-topbar__referral-actions { display: flex; gap: 6px; flex-shrink: 0; }
        .bayi-topbar__mini-btn {
            width: 32px;
            height: 32px;
            border: 1px solid #e2e8f0;
            border-radius: 10px;
            background: #fff;
            color: #64748b;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .bayi-topbar__mini-btn:hover { border-color: #c7d2fe; color: #4f46e5; background: #eef2ff; }
        .bayi-topbar__info-chip {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            padding: 10px 14px;
            border-radius: 14px;
            border: 1px solid #fde68a;
            background: #fffbeb;
            color: #92400e;
            font-size: 12px;
            font-weight: 700;
        }
        .bayi-topbar__info-link {
            margin-left: 4px;
            font-size: 11px;
            font-weight: 900;
            color: #b45309;
            text-transform: uppercase;
            letter-spacing: 0.04em;
        }
        .bayi-topbar__mobile-strip {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 8px;
            padding: 0 12px 10px;
            border-top: 1px solid rgba(241, 245, 249, 0.95);
            background: rgba(248, 250, 252, 0.75);
        }
        .bayi-topbar__mobile-stat {
            display: block;
            padding: 8px 10px;
            border-radius: 12px;
            border: 1px solid #e2e8f0;
            background: #fff;
            text-decoration: none;
            min-width: 0;
        }
        .bayi-topbar__mobile-stat-label {
            display: block;
            font-size: 9px;
            font-weight: 900;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: #94a3b8;
        }
        .bayi-topbar__mobile-stat-value {
            display: block;
            margin-top: 2px;
            font-size: 12px;
            font-weight: 900;
            line-height: 1.1;
        }
        .bayi-topbar__mobile-quick {
            display: flex;
            gap: 8px;
            overflow-x: auto;
            padding: 0 12px 12px;
            border-top: 1px solid rgba(241, 245, 249, 0.95);
            background: #fff;
            -webkit-overflow-scrolling: touch;
            scrollbar-width: none;
        }
        .bayi-topbar__mobile-quick::-webkit-scrollbar { display: none; }
        .bayi-topbar__mobile-quick-link {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 8px 12px;
            border-radius: 999px;
            border: 1px solid #e2e8f0;
            background: #f8fafc;
            color: #475569;
            font-size: 11px;
            font-weight: 800;
            white-space: nowrap;
            flex-shrink: 0;
        }
        .bayi-topbar__mobile-quick-link.is-active,
        .bayi-topbar__mobile-quick-link:hover {
            border-color: #c7d2fe;
            background: #eef2ff;
            color: #4338ca;
        }
        .bayi-topbar__brand {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
            text-decoration: none;
        }
        .bayi-topbar__brand-icon {
            width: 38px;
            height: 38px;
            border-radius: 12px;
            background: linear-gradient(135deg, #4f46e5, #7c3aed);
            color: #fff;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 8px 20px rgba(79, 70, 229, 0.22);
        }
        .bayi-topbar__brand-title {
            display: block;
            font-size: 13px;
            font-weight: 900;
            color: #0f172a;
            line-height: 1.1;
            white-space: nowrap;
        }
        .bayi-topbar__brand-title span { color: #4f46e5; }
        .bayi-topbar__brand-sub {
            display: block;
            margin-top: 2px;
            font-size: 10px;
            font-weight: 700;
            color: #64748b;
        }
        .bayi-topbar__context { max-width: 320px; }
        .bayi-topbar__page-title {
            font-size: 15px;
            font-weight: 900;
            color: #0f172a;
            line-height: 1.2;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .bayi-topbar__page-meta {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px;
            margin-top: 4px;
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            color: #94a3b8;
        }
        .bayi-topbar__balance {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            padding: 8px 14px;
            border-radius: 14px;
            border: 1px solid #d1fae5;
            background: linear-gradient(180deg, #ecfdf5 0%, #f0fdf4 100%);
            text-decoration: none;
            transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .bayi-topbar__balance:hover { border-color: #6ee7b7; box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.08); }
        .bayi-topbar__balance-label {
            font-size: 10px;
            font-weight: 900;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #059669;
        }
        .bayi-topbar__balance-value {
            font-size: 14px;
            font-weight: 900;
            color: #047857;
        }
        .bayi-topbar__balance-sub {
            font-size: 10px;
            font-weight: 800;
            color: #d97706;
        }
        .bayi-topbar__wallet-card {
            padding: 10px 12px;
            margin-bottom: 4px;
            border-radius: 12px;
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            font-size: 11px;
            font-weight: 700;
            color: #64748b;
        }
        .bayi-topbar__profile {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            padding: 4px 6px 4px 12px;
            border-radius: 14px;
            border: 1px solid transparent;
            background: transparent;
            transition: background 0.15s ease, border-color 0.15s ease;
        }
        .bayi-topbar__profile:hover { background: #f8fafc; border-color: #e2e8f0; }
        .bayi-topbar__profile-text { text-align: right; max-width: 150px; }
        .bayi-topbar__profile-name {
            display: block;
            font-size: 12px;
            font-weight: 900;
            color: #0f172a;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .bayi-topbar__profile-role {
            display: block;
            margin-top: 3px;
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            color: #94a3b8;
        }
        .bayi-topbar__avatar,
        .bayi-topbar__avatar-btn {
            width: 40px;
            height: 40px;
            border-radius: 12px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            color: #fff;
            font-size: 14px;
            font-weight: 900;
            background: linear-gradient(135deg, #4f46e5, #7c3aed);
            box-shadow: 0 8px 18px rgba(79, 70, 229, 0.2);
            flex-shrink: 0;
        }
        .bayi-topbar__avatar-btn { border: none; padding: 0; }
        .bayi-topbar__avatar--lg { width: 44px; height: 44px; font-size: 16px; }
        .bayi-topbar__profile-card {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 10px 8px 12px;
            margin-bottom: 4px;
            border-bottom: 1px solid #f1f5f9;
        }
        .bayi-dropdown-panel {
            position: absolute;
            top: calc(100% + 10px);
            right: 0;
            min-width: 280px;
            background: #fff;
            border: 1px solid #e2e8f0;
            border-radius: 16px;
            box-shadow: 0 20px 40px rgba(15, 23, 42, 0.12);
            padding: 8px;
            opacity: 0;
            visibility: hidden;
            transform: translateY(-6px);
            transition: opacity 0.2s ease, transform 0.2s ease, visibility 0.2s ease;
            z-index: 1200;
        }
        .bayi-dropdown-panel.open { opacity: 1; visibility: visible; transform: translateY(0); }
        .bayi-dropdown-panel--wide { min-width: 320px; }
        .bayi-dropdown-head {
            padding: 4px 8px 10px;
            font-size: 10px;
            font-weight: 900;
            letter-spacing: 0.12em;
            text-transform: uppercase;
            color: #94a3b8;
        }
        .bayi-dropdown-head-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 4px 8px 10px;
        }
        .bayi-dropdown-pill {
            font-size: 10px;
            font-weight: 900;
            padding: 4px 8px;
            border-radius: 999px;
            background: #fff1f2;
            color: #e11d48;
        }
        .bayi-dropdown-icon {
            width: 36px;
            height: 36px;
            border-radius: 12px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .bayi-dropdown-icon--amber { background: #fffbeb; color: #d97706; }
        .bayi-dropdown-icon--rose { background: #fff1f2; color: #e11d48; }
        .bayi-dropdown-icon--sky { background: #eff6ff; color: #0284c7; }
        .bayi-dropdown-item--stack { align-items: flex-start; }
        .bayi-quick-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 6px;
            padding: 0 4px 4px;
        }
        .bayi-quick-grid__item {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 10px;
            border-radius: 12px;
            border: 1px solid #f1f5f9;
            background: #f8fafc;
            font-size: 12px;
            font-weight: 800;
            color: #475569;
        }
        .bayi-quick-grid__item:hover {
            border-color: #c7d2fe;
            background: #eef2ff;
            color: #4338ca;
        }
        .bayi-dropdown-item {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 10px 12px;
            border-radius: 12px;
            font-size: 13px;
            font-weight: 700;
            color: #475569;
            transition: background 0.15s ease, color 0.15s ease;
        }
        .bayi-dropdown-item:hover { background: #f8fafc; color: #4f46e5; }
        .bayi-dropdown-divider { height: 1px; background: #f1f5f9; margin: 6px 0; }
        .bayi-copy-toast {
            position: fixed;
            left: 50%;
            bottom: 1.5rem;
            transform: translateX(-50%) translateY(12px);
            opacity: 0;
            pointer-events: none;
            z-index: 120;
            padding: 0.65rem 1rem;
            border-radius: 999px;
            background: #0f172a;
            color: #fff;
            font-size: 12px;
            font-weight: 800;
            transition: opacity 0.2s ease, transform 0.2s ease;
        }
        .bayi-copy-toast.is-visible { opacity: 1; transform: translateX(-50%) translateY(0); }
        body.bayi-sidebar-open { overflow: hidden; }
    </style>
</head>
<body class="bg-slate-50 text-slate-900 antialiased">

<div id="bayiSidebarOverlay" onclick="bayiToggleSidebar(false)" aria-hidden="true"></div>

<div class="bayi-shell">
<?php include __DIR__ . '/sidebar.php'; ?>
<div class="bayi-main">
<?php include __DIR__ . '/topbar.php'; ?>
<div class="bayi-content">
        <?php if ($onayBanner !== ''): ?>
        <div class="mb-6 p-4 rounded-2xl border text-sm font-bold <?= $onay === 'reddedildi' ? 'bg-rose-50 border-rose-100 text-rose-700' : 'bg-amber-50 border-amber-100 text-amber-800' ?>">
            <?= htmlspecialchars($onayBanner, ENT_QUOTES, 'UTF-8') ?>
        </div>
        <?php endif; ?>
