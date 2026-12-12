<?php
$tamErisim = isset($tamErisim) ? $tamErisim : true;
$bayiKisaAd = trim((string) ($bayi['ad_soyad'] ?? $bayi['firma_unvan'] ?? $bayi['bayi_adi'] ?? ''));
if ($bayiKisaAd === '') {
    $bayiKisaAd = 'Bayi';
}

$nav = static function (string $page, string $href, string $icon, string $label) use ($bayi_page): string {
    $active = $bayi_page === $page;
    $cls = $active ? 'bxn-link is-on' : 'bxn-link';

    return '<a href="' . htmlspecialchars($href, ENT_QUOTES, 'UTF-8') . '" class="' . $cls . '"'
        . ($active ? ' aria-current="page"' : '') . '>
        <i data-lucide="' . htmlspecialchars($icon, ENT_QUOTES, 'UTF-8') . '"></i>
        <span>' . htmlspecialchars($label, ENT_QUOTES, 'UTF-8') . '</span>
    </a>';
};
?>
<style>
    #bayi-sidebar {
        background: #fff;
        color: #111111;
        border-right: 1px solid #e5e7eb;
    }
    .bayi-sidebar__inner {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
    }
    .bxn-brand {
        flex-shrink: 0;
        padding: 18px 16px 14px;
        border-bottom: 1px solid #e5e7eb;
    }
    .bxn-brand a {
        display: flex;
        align-items: baseline;
        gap: 2px;
        text-decoration: none;
        color: #111111;
        letter-spacing: 0.02em;
    }
    .bxn-brand__name {
        font-size: 15px;
        font-weight: 800;
        line-height: 1;
    }
    .bxn-brand__mark {
        font-size: 15px;
        font-weight: 800;
        color: #0b3a82;
        line-height: 1;
    }
    .bxn-brand__role {
        margin-top: 8px;
        font-size: 11px;
        font-weight: 600;
        color: #2563eb;
    }
    .bayi-sidebar__nav {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        overscroll-behavior: contain;
        padding: 12px 10px 18px;
        -ms-overflow-style: none;
        scrollbar-width: none;
    }
    .bayi-sidebar__nav::-webkit-scrollbar { display: none; width: 0; height: 0; }
    .bxn-group { margin-bottom: 18px; }
    .bxn-group__title {
        padding: 4px 10px 8px;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: #64748b;
    }
    .bxn-link {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        margin-bottom: 2px;
        border-radius: 6px;
        color: #111111;
        font-size: 13px;
        font-weight: 600;
        line-height: 1.2;
        text-decoration: none;
        border-left: 2px solid transparent;
        transition: background .12s ease, color .12s ease;
    }
    .bxn-link i {
        width: 16px;
        height: 16px;
        flex-shrink: 0;
        opacity: .72;
        color: #0b3a82;
    }
    .bxn-link:hover {
        background: #f1f5ff;
        color: #0b3a82;
    }
    .bxn-link.is-on {
        background: #e8eefc;
        color: #0b3a82;
        border-left-color: #0b3a82;
    }
    .bxn-link.is-on i { opacity: 1; color: #0b3a82; }
    .bxn-cta {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        margin: 4px 6px 14px;
        padding: 9px 12px;
        border-radius: 6px;
        background: #0b3a82;
        color: #fff;
        font-size: 12px;
        font-weight: 800;
        text-decoration: none;
    }
    .bxn-cta:hover { background: #2563eb; color: #fff; }
    .bxn-cta i { width: 15px; height: 15px; }
    .bayi-sidebar__footer {
        padding: 10px;
        border-top: 1px solid #e5e7eb;
        flex-shrink: 0;
    }
    .bxn-user {
        padding: 4px 6px 10px;
        font-size: 11px;
        font-weight: 600;
        color: #64748b;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .bayi-sidebar__logout {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        width: 100%;
        padding: 9px 12px;
        border-radius: 6px;
        border: 1px solid #e5e7eb;
        background: #fff;
        color: #111111;
        font-size: 12px;
        font-weight: 700;
        text-decoration: none;
    }
    .bayi-sidebar__logout:hover {
        border-color: #fecdd3;
        color: #be123c;
        background: #fff1f2;
    }
    .bayi-sidebar__logout i { width: 15px; height: 15px; }
</style>
<aside id="bayi-sidebar" aria-label="Bayi menüsü">
    <div class="bayi-sidebar__inner">
        <div class="bxn-brand">
            <a href="<?= $tamErisim ? 'index' : 'belgeler' ?>">
                <span class="bxn-brand__name">GAZİ</span><span class="bxn-brand__mark">MENU</span>
            </a>
            <p class="bxn-brand__role">Satış paneli</p>
        </div>

        <nav class="bayi-sidebar__nav">
            <?php if ($tamErisim): ?>
            <a href="aday-yeni" class="bxn-cta">
                <i data-lucide="plus"></i> Yeni aday
            </a>
            <section class="bxn-group">
                <p class="bxn-group__title">Saha</p>
                <?= $nav('index', 'index', 'layout-dashboard', 'Özet') ?>
                <?= $nav('saha-gunu', 'saha-gunu', 'map', 'Saha günü') ?>
                <?= $nav('adaylar', 'adaylar', 'kanban', 'Adaylar') ?>
                <?= $nav('saha-kiti', 'saha-kiti', 'briefcase', 'Saha kiti') ?>
                <?= $nav('teklif', 'teklif', 'calculator', 'Teklif hesabı') ?>
                <?= $nav('bildirimler', 'bildirimler', 'bell', 'Bildirimler') ?>
            </section>
            <section class="bxn-group">
                <p class="bxn-group__title">İşletmeler</p>
                <?= $nav('isletmeler', 'isletmeler', 'building-2', 'İşletmeler') ?>
                <?= $nav('kurulum', 'kurulum', 'list-checks', 'Kurulum takibi') ?>
                <?= $nav('isletme-ekle', 'isletme-ekle', 'clipboard-plus', 'Kayıt') ?>
            </section>
            <section class="bxn-group">
                <p class="bxn-group__title">Satış</p>
                <?= $nav('market', 'market', 'package', 'Market') ?>
            </section>
            <section class="bxn-group">
                <p class="bxn-group__title">Hakediş</p>
                <?= $nav('kazanclar', 'kazanclar', 'banknote', 'Kazançlar') ?>
                <?= $nav('gelecek-hakedisler', 'gelecek-hakedisler', 'calendar', 'Gelecek taksit') ?>
                <?= $nav('odeme-talebi', 'odeme-talebi', 'wallet', 'Para çekme') ?>
            </section>
            <section class="bxn-group">
                <p class="bxn-group__title">Hesap</p>
                <?= $nav('profil', 'profil', 'user', 'Profil') ?>
            </section>
            <?php endif; ?>
            <section class="bxn-group">
                <p class="bxn-group__title">Onay</p>
                <?= $nav('guvenlik', 'guvenlik', 'lock', 'Güvenlik') ?>
                <?= $nav('belgeler', 'belgeler', 'folder', 'Belgeler') ?>
            </section>
        </nav>

        <div class="bayi-sidebar__footer">
            <p class="bxn-user"><?= htmlspecialchars($bayiKisaAd, ENT_QUOTES, 'UTF-8') ?></p>
            <a href="logout" class="bayi-sidebar__logout">
                <i data-lucide="log-out"></i> Çıkış
            </a>
        </div>
    </div>
</aside>
