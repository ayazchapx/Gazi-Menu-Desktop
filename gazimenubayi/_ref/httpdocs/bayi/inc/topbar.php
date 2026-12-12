<?php
/** @var string $bayi_title */
/** @var string $bayi_page */
/** @var array $bayi */
/** @var bool $tamErisim */
/** @var string $onay */
/** @var string $hesapDurum */
/** @var string $kayitLink */

$bayiBugun = date('d.m.Y');
$bayiBasHarf = mb_strtoupper(mb_substr((string) ($bayi['ad_soyad'] ?? 'B'), 0, 1, 'UTF-8'), 'UTF-8');
$bayiKomisyonEtiket = gmBayiKomisyonEtiket($bayi);
$bayiCekilebilir = (float) ($bayi['bakiye'] ?? 0);
$bayiBloke = (float) ($bayi['bloke_bakiye'] ?? 0);
$bayiToplamKazanc = (float) ($bayi['toplam_kazanc'] ?? 0);
$bayiDavetKodu = (string) ($bayi['davet_kodu'] ?? '');

$bayiOnayEtiket = function_exists('gmBayiOnayDurumEtiket')
    ? gmBayiOnayDurumEtiket($onay)
    : ucfirst($onay);

$bayiHesapEtiket = function_exists('gmBayiHesapDurumEtiket')
    ? gmBayiHesapDurumEtiket($hesapDurum)
    : ucfirst($hesapDurum);

$bayiOnayBadgeClass = match ($onay) {
    'onaylandi' => 'bg-emerald-50 text-emerald-700 border-emerald-100',
    'reddedildi' => 'bg-rose-50 text-rose-700 border-rose-100',
    'belge_incelemede' => 'bg-sky-50 text-sky-700 border-sky-100',
    default => 'bg-amber-50 text-amber-700 border-amber-100',
};

$bayiHesapBadgeClass = $hesapDurum === 'aktif'
    ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
    : 'bg-slate-100 text-slate-600 border-slate-200';

$bekleyenTalep = 0;
$isletmeSayisi = 0;
$aktifIsletme = 0;

if ($tamErisim && isset($bayidb) && $bayidb instanceof PDO) {
    try {
        $talepSt = $bayidb->prepare("SELECT COUNT(*) FROM odeme_talepleri WHERE bayi_id = ? AND durum = 'beklemede'");
        $talepSt->execute([(int) ($bayi_id ?? 0)]);
        $bekleyenTalep = (int) $talepSt->fetchColumn();
    } catch (Throwable $e) {
        $bekleyenTalep = 0;
    }
}

if ($tamErisim && isset($db) && $db instanceof PDO) {
    try {
        $istSt = $db->prepare('SELECT COUNT(*) AS toplam, SUM(CASE WHEN durum = ? AND paket_bitis_tarihi > NOW() THEN 1 ELSE 0 END) AS aktif FROM isletmeler WHERE referans_bayi_id = ?');
        $istSt->execute(['aktif', (int) ($bayi_id ?? 0)]);
        $istRow = $istSt->fetch(PDO::FETCH_ASSOC) ?: [];
        $isletmeSayisi = (int) ($istRow['toplam'] ?? 0);
        $aktifIsletme = (int) ($istRow['aktif'] ?? 0);
    } catch (Throwable $e) {
        $isletmeSayisi = 0;
        $aktifIsletme = 0;
    }
}

$bayiUyarilar = [];
if ($bekleyenTalep > 0) {
    $bayiUyarilar[] = [
        'href' => 'odeme-talebi',
        'icon' => 'clock',
        'tone' => 'amber',
        'title' => 'Bekleyen çekim talebi',
        'desc' => $bekleyenTalep . ' talep admin onayı bekliyor',
    ];
}
if (in_array($onay, ['belge_bekleniyor', 'belge_eksik'], true)) {
    $bayiUyarilar[] = [
        'href' => 'belgeler',
        'icon' => 'file-warning',
        'tone' => 'rose',
        'title' => 'Belge yüklemeniz gerekiyor',
        'desc' => 'Tam erişim için zorunlu evrakları tamamlayın',
    ];
} elseif ($onay === 'belge_incelemede') {
    $bayiUyarilar[] = [
        'href' => 'belgeler',
        'icon' => 'file-search',
        'tone' => 'sky',
        'title' => 'Belgeler inceleniyor',
        'desc' => 'Onay sonrası tüm panel açılacak',
    ];
}
$uyariSayisi = count($bayiUyarilar);
$bildirimOkunmamis = 0;
if ($tamErisim && isset($bayidb) && $bayidb instanceof PDO) {
    try {
        require_once dirname(__DIR__, 2) . '/inc/bayi-bildirim-helper.php';
        $bildirimOkunmamis = gmBayiBildirimOkunmamis($bayidb, (int) ($bayi_id ?? 0));
    } catch (Throwable $e) {
        $bildirimOkunmamis = 0;
    }
}
$zilSayisi = $uyariSayisi + $bildirimOkunmamis;

$bayiQuickLinks = [];
if ($tamErisim) {
    $bayiQuickLinks = [
        ['href' => 'index', 'icon' => 'layout-dashboard', 'label' => 'Özet'],
        ['href' => 'saha-gunu', 'icon' => 'map', 'label' => 'Saha günü'],
        ['href' => 'isletmeler', 'icon' => 'store', 'label' => 'İşletmelerim'],
        ['href' => 'bildirimler', 'icon' => 'bell', 'label' => 'Bildirimler'],
        ['href' => 'kazanclar', 'icon' => 'banknote', 'label' => 'Kazançlar'],
        ['href' => 'profil', 'icon' => 'user-cog', 'label' => 'Profil'],
    ];
}

$bayiFmtTl = static fn (float $n): string => number_format($n, 2, ',', '.');
?>
<header class="bayi-topbar" id="bayiTopbar">
    <div class="bayi-topbar__accent" aria-hidden="true"></div>

    <div class="bayi-topbar__bar">
        <div class="bayi-topbar__start">
            <button type="button" class="bayi-topbar__icon-btn lg:hidden" onclick="bayiToggleSidebar()" aria-label="Menüyü aç">
                <i data-lucide="menu" class="w-5 h-5"></i>
            </button>

            <a href="<?= $tamErisim ? 'index' : 'belgeler' ?>" class="bayi-topbar__brand lg:hidden" aria-label="Ana sayfa">
                <span class="bayi-topbar__brand-icon"><i data-lucide="crown" class="w-4 h-4"></i></span>
                <span class="min-w-0">
                    <span class="bayi-topbar__brand-title">GAZİ<span>MENU</span></span>
                    <span class="bayi-topbar__brand-sub truncate"><?= htmlspecialchars($bayi_title, ENT_QUOTES, 'UTF-8') ?></span>
                </span>
            </a>

            <div class="bayi-topbar__context hidden lg:block min-w-0">
                <p class="bayi-topbar__page-title"><?= htmlspecialchars($bayi_title, ENT_QUOTES, 'UTF-8') ?></p>
                <p class="bayi-topbar__page-meta">
                    <span><?= htmlspecialchars($bayiBugun, ENT_QUOTES, 'UTF-8') ?></span>
                    <span aria-hidden="true">·</span>
                    <span class="bayi-topbar__meta-badge <?= htmlspecialchars($bayiOnayBadgeClass, ENT_QUOTES, 'UTF-8') ?>"><?= htmlspecialchars($bayiOnayEtiket, ENT_QUOTES, 'UTF-8') ?></span>
                    <span class="bayi-topbar__meta-badge <?= htmlspecialchars($bayiHesapBadgeClass, ENT_QUOTES, 'UTF-8') ?>"><?= htmlspecialchars($bayiHesapEtiket, ENT_QUOTES, 'UTF-8') ?></span>
                    <span aria-hidden="true">·</span>
                    <span><?= htmlspecialchars($bayiKomisyonEtiket, ENT_QUOTES, 'UTF-8') ?> komisyon</span>
                </p>
            </div>
        </div>

        <?php if ($tamErisim): ?>
        <div class="bayi-topbar__center hidden lg:flex">
            <div class="bayi-topbar__stats">
                <a href="odeme-talebi" class="bayi-topbar__stat bayi-topbar__stat--emerald">
                    <span class="bayi-topbar__stat-label">Çekilebilir</span>
                    <span class="bayi-topbar__stat-value tabular-nums"><?= $bayiFmtTl($bayiCekilebilir) ?> ₺</span>
                </a>
                <a href="kazanclar" class="bayi-topbar__stat bayi-topbar__stat--orange">
                    <span class="bayi-topbar__stat-label">Bloke</span>
                    <span class="bayi-topbar__stat-value tabular-nums"><?= $bayiFmtTl($bayiBloke) ?> ₺</span>
                </a>
                <a href="isletmeler" class="bayi-topbar__stat bayi-topbar__stat--indigo">
                    <span class="bayi-topbar__stat-label">Aktif işletme</span>
                    <span class="bayi-topbar__stat-value tabular-nums"><?= $aktifIsletme ?><span class="text-slate-400 font-bold">/<?= $isletmeSayisi ?></span></span>
                </a>
            </div>

            <?php if ($bayiDavetKodu !== ''): ?>
            <div class="bayi-topbar__referral">
                <div class="min-w-0">
                    <p class="bayi-topbar__referral-label">Davet kodu</p>
                    <p class="bayi-topbar__referral-code" id="bxTopbarDavetKod"><?= htmlspecialchars($bayiDavetKodu, ENT_QUOTES, 'UTF-8') ?></p>
                </div>
                <div class="bayi-topbar__referral-actions">
                    <button type="button" class="bayi-topbar__mini-btn" data-bayi-copy-from="bxTopbarDavetKod" data-bayi-copy-msg="Davet kodu kopyalandı" title="Kodu kopyala">
                        <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                    </button>
                    <button type="button" class="bayi-topbar__mini-btn" data-bayi-copy-enc="<?= htmlspecialchars(rawurlencode($kayitLink), ENT_QUOTES, 'UTF-8') ?>" data-bayi-copy-msg="Kayıt linki kopyalandı" title="Linki kopyala">
                        <i data-lucide="link" class="w-3.5 h-3.5"></i>
                    </button>
                </div>
            </div>
            <?php endif; ?>
        </div>
        <?php else: ?>
        <div class="bayi-topbar__center hidden lg:flex">
            <div class="bayi-topbar__info-chip">
                <i data-lucide="info" class="w-4 h-4 text-amber-600"></i>
                <span>Tam panel erişimi için belge sürecini tamamlayın</span>
                <a href="belgeler" class="bayi-topbar__info-link">Belgeler →</a>
            </div>
        </div>
        <?php endif; ?>

        <div class="bayi-topbar__actions">
            <?php if ($tamErisim && $bayiQuickLinks !== []): ?>
            <div class="relative hidden md:block" data-bayi-dropdown>
                <button type="button" class="bayi-topbar__icon-btn" data-bayi-dropdown-trigger aria-label="Hızlı işlemler" aria-expanded="false">
                    <i data-lucide="layout-grid" class="w-4 h-4"></i>
                </button>
                <div class="bayi-dropdown-panel bayi-dropdown-panel--wide" data-bayi-dropdown-panel>
                    <p class="bayi-dropdown-head">Hızlı işlemler</p>
                    <div class="bayi-quick-grid">
                        <?php foreach ($bayiQuickLinks as $link): ?>
                        <a href="<?= htmlspecialchars($link['href'], ENT_QUOTES, 'UTF-8') ?>" class="bayi-quick-grid__item">
                            <i data-lucide="<?= htmlspecialchars($link['icon'], ENT_QUOTES, 'UTF-8') ?>" class="w-4 h-4"></i>
                            <span><?= htmlspecialchars($link['label'], ENT_QUOTES, 'UTF-8') ?></span>
                        </a>
                        <?php endforeach; ?>
                    </div>
                </div>
            </div>
            <?php endif; ?>

            <a href="bildirimler" class="bayi-topbar__icon-btn<?= $zilSayisi > 0 ? ' bayi-topbar__icon-btn--alert' : '' ?>" aria-label="Bildirimler">
                <i data-lucide="bell" class="w-4 h-4"></i>
                <?php if ($zilSayisi > 0): ?>
                <span class="bayi-topbar__notify-badge"><?= $zilSayisi > 9 ? '9+' : $zilSayisi ?></span>
                <?php endif; ?>
            </a>

            <?php if ($uyariSayisi > 0): ?>
            <div class="relative" data-bayi-dropdown>
                <button type="button" class="bayi-topbar__icon-btn bayi-topbar__icon-btn--alert" data-bayi-dropdown-trigger aria-label="Bildirimler" aria-expanded="false">
                    <i data-lucide="bell" class="w-4 h-4"></i>
                    <span class="bayi-topbar__notify-badge"><?= $uyariSayisi > 9 ? '9+' : $uyariSayisi ?></span>
                </button>
                <div class="bayi-dropdown-panel" data-bayi-dropdown-panel>
                    <div class="bayi-dropdown-head-row">
                        <p class="bayi-dropdown-head">Bildirimler</p>
                        <span class="bayi-dropdown-pill"><?= $uyariSayisi ?> uyarı</span>
                    </div>
                    <?php foreach ($bayiUyarilar as $uyari): ?>
                    <a href="<?= htmlspecialchars($uyari['href'], ENT_QUOTES, 'UTF-8') ?>" class="bayi-dropdown-item bayi-dropdown-item--stack">
                        <span class="bayi-dropdown-icon bayi-dropdown-icon--<?= htmlspecialchars($uyari['tone'], ENT_QUOTES, 'UTF-8') ?>">
                            <i data-lucide="<?= htmlspecialchars($uyari['icon'], ENT_QUOTES, 'UTF-8') ?>" class="w-4 h-4"></i>
                        </span>
                        <span class="min-w-0">
                            <span class="block font-black text-slate-800"><?= htmlspecialchars($uyari['title'], ENT_QUOTES, 'UTF-8') ?></span>
                            <span class="block text-[11px] font-bold text-slate-400 mt-0.5"><?= htmlspecialchars($uyari['desc'], ENT_QUOTES, 'UTF-8') ?></span>
                        </span>
                    </a>
                    <?php endforeach; ?>
                </div>
            </div>
            <?php endif; ?>

            <?php if ($tamErisim && $bayiDavetKodu !== ''): ?>
            <button type="button" class="bayi-topbar__icon-btn sm:hidden" data-bayi-copy-enc="<?= htmlspecialchars(rawurlencode($bayiDavetKodu), ENT_QUOTES, 'UTF-8') ?>" data-bayi-copy-msg="Davet kodu kopyalandı" aria-label="Davet kodunu kopyala">
                <i data-lucide="copy" class="w-4 h-4"></i>
            </button>
            <?php endif; ?>

            <?php if ($tamErisim): ?>
            <a href="odeme-talebi" class="bayi-topbar__icon-btn md:hidden" aria-label="Para çek">
                <i data-lucide="wallet" class="w-4 h-4"></i>
            </a>
            <?php endif; ?>

            <div class="relative" data-bayi-dropdown>
                <button type="button" class="bayi-topbar__profile hidden sm:inline-flex" data-bayi-dropdown-trigger aria-label="Profil menüsü" aria-expanded="false">
                    <span class="bayi-topbar__profile-text">
                        <span class="bayi-topbar__profile-name"><?= htmlspecialchars((string) ($bayi['ad_soyad'] ?? ''), ENT_QUOTES, 'UTF-8') ?></span>
                        <span class="bayi-topbar__profile-role">Bayi · <?= htmlspecialchars($bayiKomisyonEtiket, ENT_QUOTES, 'UTF-8') ?></span>
                    </span>
                    <span class="bayi-topbar__avatar"><?= htmlspecialchars($bayiBasHarf, ENT_QUOTES, 'UTF-8') ?></span>
                    <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-slate-300"></i>
                </button>
                <button type="button" class="bayi-topbar__avatar-btn sm:hidden" data-bayi-dropdown-trigger aria-label="Profil menüsü" aria-expanded="false">
                    <?= htmlspecialchars($bayiBasHarf, ENT_QUOTES, 'UTF-8') ?>
                </button>
                <div class="bayi-dropdown-panel" data-bayi-dropdown-panel>
                    <div class="bayi-topbar__profile-card">
                        <span class="bayi-topbar__avatar bayi-topbar__avatar--lg"><?= htmlspecialchars($bayiBasHarf, ENT_QUOTES, 'UTF-8') ?></span>
                        <div class="min-w-0">
                            <p class="text-sm font-black text-slate-900 truncate"><?= htmlspecialchars((string) ($bayi['ad_soyad'] ?? ''), ENT_QUOTES, 'UTF-8') ?></p>
                            <div class="flex flex-wrap gap-1 mt-1.5">
                                <span class="bayi-topbar__meta-badge <?= htmlspecialchars($bayiOnayBadgeClass, ENT_QUOTES, 'UTF-8') ?>"><?= htmlspecialchars($bayiOnayEtiket, ENT_QUOTES, 'UTF-8') ?></span>
                                <span class="bayi-topbar__meta-badge <?= htmlspecialchars($bayiHesapBadgeClass, ENT_QUOTES, 'UTF-8') ?>"><?= htmlspecialchars($bayiHesapEtiket, ENT_QUOTES, 'UTF-8') ?></span>
                            </div>
                        </div>
                    </div>

                    <?php if ($tamErisim): ?>
                    <div class="bayi-topbar__wallet-card">
                        <div class="flex justify-between gap-2"><span>Çekilebilir</span><span class="text-emerald-600 tabular-nums"><?= $bayiFmtTl($bayiCekilebilir) ?> ₺</span></div>
                        <div class="flex justify-between gap-2 mt-1"><span>Bloke</span><span class="text-orange-600 tabular-nums"><?= $bayiFmtTl($bayiBloke) ?> ₺</span></div>
                        <div class="flex justify-between gap-2 mt-1"><span>Toplam kazanç</span><span class="text-slate-800 tabular-nums"><?= $bayiFmtTl($bayiToplamKazanc) ?> ₺</span></div>
                        <div class="flex justify-between gap-2 mt-1"><span>Aktif işletme</span><span class="text-indigo-600 tabular-nums"><?= $aktifIsletme ?> / <?= $isletmeSayisi ?></span></div>
                    </div>
                    <a href="index" class="bayi-dropdown-item"><i data-lucide="layout-dashboard" class="w-4 h-4"></i> Dashboard</a>
                    <a href="isletmeler" class="bayi-dropdown-item"><i data-lucide="store" class="w-4 h-4"></i> İşletmelerim</a>
                    <a href="kazanclar" class="bayi-dropdown-item"><i data-lucide="banknote" class="w-4 h-4"></i> Kazançlar</a>
                    <a href="odeme-talebi" class="bayi-dropdown-item"><i data-lucide="wallet" class="w-4 h-4"></i> Para çekme</a>
                    <a href="profil" class="bayi-dropdown-item"><i data-lucide="user-cog" class="w-4 h-4"></i> Profil</a>
                    <?php endif; ?>
                    <a href="belgeler" class="bayi-dropdown-item"><i data-lucide="file-lock" class="w-4 h-4"></i> Belgeler</a>
                    <a href="guvenlik" class="bayi-dropdown-item"><i data-lucide="shield" class="w-4 h-4"></i> Güvenlik</a>
                    <div class="bayi-dropdown-divider"></div>
                    <a href="logout" class="bayi-dropdown-item text-rose-600 hover:text-rose-700"><i data-lucide="log-out" class="w-4 h-4"></i> Çıkış yap</a>
                </div>
            </div>
        </div>
    </div>

    <?php if ($tamErisim): ?>
    <div class="bayi-topbar__mobile-strip lg:hidden">
        <a href="odeme-talebi" class="bayi-topbar__mobile-stat">
            <span class="bayi-topbar__mobile-stat-label">Çekilebilir</span>
            <span class="bayi-topbar__mobile-stat-value tabular-nums text-emerald-600"><?= $bayiFmtTl($bayiCekilebilir) ?> ₺</span>
        </a>
        <a href="kazanclar" class="bayi-topbar__mobile-stat">
            <span class="bayi-topbar__mobile-stat-label">Bloke</span>
            <span class="bayi-topbar__mobile-stat-value tabular-nums text-orange-600"><?= $bayiFmtTl($bayiBloke) ?> ₺</span>
        </a>
        <a href="isletmeler" class="bayi-topbar__mobile-stat">
            <span class="bayi-topbar__mobile-stat-label">Aktif / Toplam</span>
            <span class="bayi-topbar__mobile-stat-value tabular-nums text-indigo-600"><?= $aktifIsletme ?>/<?= $isletmeSayisi ?></span>
        </a>
    </div>

    <div class="bayi-topbar__mobile-quick lg:hidden">
        <?php foreach (array_slice($bayiQuickLinks, 0, 5) as $link): ?>
        <a href="<?= htmlspecialchars($link['href'], ENT_QUOTES, 'UTF-8') ?>" class="bayi-topbar__mobile-quick-link<?= $bayi_page === $link['href'] ? ' is-active' : '' ?>">
            <i data-lucide="<?= htmlspecialchars($link['icon'], ENT_QUOTES, 'UTF-8') ?>" class="w-3.5 h-3.5"></i>
            <?= htmlspecialchars($link['label'], ENT_QUOTES, 'UTF-8') ?>
        </a>
        <?php endforeach; ?>
    </div>
    <?php endif; ?>
</header>

<div id="bayiCopyToast" class="bayi-copy-toast" role="status" aria-live="polite"></div>
