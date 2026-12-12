<?php
declare(strict_types=1);

$bayi_page = 'bildirimler';
$bayi_title = 'Bildirimler';
require_once __DIR__ . '/inc/layout-start.php';
require_once dirname(__DIR__) . '/inc/bayi-bildirim-helper.php';
require_once __DIR__ . '/inc/csrf.php';

if ($_SERVER['REQUEST_METHOD'] === 'POST' && gmBayiCsrfValidate($_POST['csrf_token'] ?? null)) {
    $hedef = (int) ($_POST['id'] ?? 0);
    gmBayiBildirimOkundu($bayidb, $bayi_id, $hedef);
    header('Location: bildirimler');
    exit;
}

$liste = gmBayiBildirimListe($bayidb, $bayi_id, 100);
$okunmamis = gmBayiBildirimOkunmamis($bayidb, $bayi_id);
?>
<section class="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div>
        <p class="text-[11px] font-black uppercase tracking-[0.18em] text-indigo-600">Saha</p>
        <h1 class="text-2xl font-black text-slate-900 mt-1">Bildirimler</h1>
        <p class="text-sm font-semibold text-slate-500 mt-1"><?= $okunmamis ?> okunmamış · randevu ve yenileme hatırlatmaları</p>
    </div>
    <?php if ($okunmamis > 0): ?>
    <form method="post">
        <?= gmBayiCsrfField() ?>
        <input type="hidden" name="id" value="0">
        <button class="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-black">Tümünü okundu işaretle</button>
    </form>
    <?php endif; ?>
</section>

<div class="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
    <?php if ($liste === []): ?>
    <p class="p-6 text-sm font-semibold text-slate-500">Henüz bildirim yok.</p>
    <?php endif; ?>
    <?php foreach ($liste as $b): ?>
    <?php
        $href = 'saha-gunu';
        if (($b['hedef'] ?? '') === 'aday' && (int) ($b['hedef_id'] ?? 0) > 0) {
            $href = 'adaylar?odak=' . (int) $b['hedef_id'];
        } elseif (($b['hedef'] ?? '') === 'isletme') {
            $href = 'isletmeler?tab=yakinda';
        }
    ?>
    <article class="p-4 sm:p-5 flex gap-3 <?= empty($b['okundu']) ? 'bg-indigo-50/40' : '' ?>">
        <div class="min-w-0 flex-1">
            <p class="text-[10px] font-black uppercase tracking-widest text-slate-400"><?= htmlspecialchars((string) ($b['tip'] ?? ''), ENT_QUOTES, 'UTF-8') ?> · <?= htmlspecialchars((string) ($b['created_at'] ?? ''), ENT_QUOTES, 'UTF-8') ?></p>
            <a href="<?= htmlspecialchars($href, ENT_QUOTES, 'UTF-8') ?>" class="block font-black text-slate-900 mt-1"><?= htmlspecialchars((string) ($b['baslik'] ?? ''), ENT_QUOTES, 'UTF-8') ?></a>
            <p class="text-sm font-semibold text-slate-600 mt-1"><?= htmlspecialchars((string) ($b['icerik'] ?? ''), ENT_QUOTES, 'UTF-8') ?></p>
        </div>
        <?php if (empty($b['okundu'])): ?>
        <form method="post" class="shrink-0">
            <?= gmBayiCsrfField() ?>
            <input type="hidden" name="id" value="<?= (int) ($b['id'] ?? 0) ?>">
            <button class="text-[11px] font-black text-indigo-600">Okundu</button>
        </form>
        <?php endif; ?>
    </article>
    <?php endforeach; ?>
</div>
<?php require_once __DIR__ . '/inc/layout-end.php'; ?>
