<?php
declare(strict_types=1);

$bayi_page = 'saha-gunu';
$bayi_title = 'Saha günü';
require_once __DIR__ . '/inc/layout-start.php';
require_once dirname(__DIR__) . '/inc/bayi-bildirim-helper.php';

$gunu = gmBayiSahaGunuOzet($db, $bayidb, $bayi_id);
$randevular = $gunu['randevular'] ?? [];
$rota = $gunu['rota'] ?? [];
$yakinda = $gunu['yakinda'] ?? [];
$mapsStops = [];
foreach ($rota as $r) {
    $q = trim((string) ($r['adres'] ?? ''));
    if ($q === '') {
        $q = trim((string) ($r['ilce'] ?? '') . ' ' . (string) ($r['il'] ?? ''));
    }
    if ($q !== '') {
        $mapsStops[] = $q;
    }
}
$rotaMaps = $mapsStops !== []
    ? 'https://www.google.com/maps/dir/' . implode('/', array_map('rawurlencode', $mapsStops))
    : '';
?>
<section class="mb-6">
    <p class="text-[11px] font-black uppercase tracking-[0.18em] text-indigo-600">Saha</p>
    <h1 class="text-2xl font-black text-slate-900 mt-1">Bugünkü rota</h1>
    <p class="text-sm font-semibold text-slate-500 mt-1">Randevular ve yakında biten üyelikler. Aday listesi bu işi tek başına yönetmez.</p>
    <?php if ($rotaMaps !== ''): ?>
    <a href="<?= htmlspecialchars($rotaMaps, ENT_QUOTES, 'UTF-8') ?>" target="_blank" rel="noopener"
       class="inline-flex items-center gap-2 mt-4 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-black">
        Haritada aç
    </a>
    <?php endif; ?>
</section>

<div class="grid lg:grid-cols-2 gap-5">
    <div class="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 class="text-sm font-black text-slate-900">Bugünkü randevular (<?= count($randevular) ?>)</h2>
        <?php if ($randevular === []): ?>
        <p class="text-sm font-semibold text-slate-500 mt-3">Bugün randevu yok.</p>
        <?php else: ?>
        <ul class="mt-4 space-y-3">
            <?php foreach ($randevular as $r): ?>
            <li class="rounded-xl border border-slate-100 p-3">
                <p class="font-black text-slate-900"><?= htmlspecialchars((string) ($r['isletme_adi'] ?? ''), ENT_QUOTES, 'UTF-8') ?></p>
                <p class="text-xs font-bold text-slate-500 mt-1">
                    <?= htmlspecialchars((string) ($r['randevu_tarihi'] ?? ''), ENT_QUOTES, 'UTF-8') ?>
                    · <?= htmlspecialchars(trim((string) ($r['ilce'] ?? '') . ' / ' . (string) ($r['il'] ?? ''), ' /'), ENT_QUOTES, 'UTF-8') ?>
                </p>
                <div class="flex flex-wrap gap-2 mt-2">
                    <a class="text-xs font-black text-indigo-600" href="adaylar?odak=<?= (int) ($r['id'] ?? 0) ?>">Aday</a>
                    <?php if (!empty($r['whatsapp'])): ?>
                    <a class="text-xs font-black text-emerald-600" href="<?= htmlspecialchars((string) $r['whatsapp'], ENT_QUOTES, 'UTF-8') ?>" target="_blank" rel="noopener">WhatsApp</a>
                    <?php endif; ?>
                </div>
            </li>
            <?php endforeach; ?>
        </ul>
        <?php endif; ?>
    </div>
    <div class="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 class="text-sm font-black text-slate-900">Yenileme · ziyaret / WhatsApp</h2>
        <?php if ($yakinda === []): ?>
        <p class="text-sm font-semibold text-slate-500 mt-3">14 gün içinde biten üyelik yok.</p>
        <?php else: ?>
        <ul class="mt-4 space-y-3">
            <?php foreach ($yakinda as $y): ?>
            <li class="rounded-xl border border-amber-100 bg-amber-50/40 p-3">
                <p class="font-black text-slate-900"><?= htmlspecialchars((string) ($y['isletme_adi'] ?? ''), ENT_QUOTES, 'UTF-8') ?></p>
                <p class="text-xs font-bold text-amber-800 mt-1"><?= (int) ($y['gun_kaldi'] ?? 0) ?> gün · <?= htmlspecialchars((string) ($y['paket_bitis'] ?? ''), ENT_QUOTES, 'UTF-8') ?></p>
                <div class="flex flex-wrap gap-2 mt-2">
                    <a class="text-xs font-black text-indigo-600" href="isletmeler?tab=yakinda&q=<?= rawurlencode((string) ($y['isletme_adi'] ?? '')) ?>">Ziyaret et</a>
                    <?php if (!empty($y['wa_url'])): ?>
                    <a class="text-xs font-black text-emerald-600" href="<?= htmlspecialchars((string) $y['wa_url'], ENT_QUOTES, 'UTF-8') ?>" target="_blank" rel="noopener">WhatsApp</a>
                    <?php endif; ?>
                </div>
            </li>
            <?php endforeach; ?>
        </ul>
        <?php endif; ?>
    </div>
</div>
<?php require_once __DIR__ . '/inc/layout-end.php'; ?>
