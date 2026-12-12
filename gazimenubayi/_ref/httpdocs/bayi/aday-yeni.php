<?php
declare(strict_types=1);

require_once __DIR__ . '/inc/csrf.php';

$bayi_page = 'adaylar';
$bayi_title = 'Yeni aday';
require_once __DIR__ . '/inc/layout-start.php';

$flash = $_SESSION['bayi_saha_flash'] ?? null;
unset($_SESSION['bayi_saha_flash']);
$formHata = (is_array($flash) && empty($flash['ok'])) ? (string) ($flash['mesaj'] ?? '') : '';
?>
<style>
    .ny-card { background:#fff; border:1px solid #c7d2fe; border-radius:1.25rem; padding:1.25rem 1.35rem; box-shadow:0 8px 24px rgba(79,70,229,.06); }
    .ny-label { display:block; font-size:11px; font-weight:800; color:#334155; margin:0 0 .4rem; }
    .ny-input, .ny-area {
        display:block; width:100%; box-sizing:border-box;
        border:1px solid #cbd5e1; border-radius:.85rem; padding:.85rem 1rem;
        font-size:14px; font-weight:600; color:#0f172a; background:#fff;
    }
    .ny-input:focus, .ny-area:focus { outline:none; border-color:#6366f1; box-shadow:0 0 0 4px rgba(99,102,241,.15); }
</style>
<div style="max-width:42rem;padding-bottom:4rem;">
    <a href="adaylar" class="text-[11px] font-black text-indigo-600 uppercase">← Adaylar</a>
    <h1 class="text-2xl font-black text-slate-900 mt-1">Yeni aday</h1>
    <p class="text-sm text-slate-500 mt-1 mb-5">Haritada olmayan bir işletmeyle karşılaştıysanız buradan ekleyin.</p>

    <?php if ($formHata !== ''): ?>
        <div class="mb-4 rounded-xl bg-rose-50 border border-rose-100 px-4 py-3 text-sm font-bold text-rose-700"><?= htmlspecialchars($formHata, ENT_QUOTES, 'UTF-8') ?></div>
    <?php endif; ?>

    <form method="post" action="aday-islem" class="ny-card" autocomplete="off" style="display:block;position:relative;z-index:2;background:#fff;">
        <?= gmBayiCsrfField() ?>
        <input type="hidden" name="islem" value="kaydet">

        <label class="ny-label" for="ny_ad">İşletme adı *</label>
        <input class="ny-input" id="ny_ad" name="isletme_adi" required placeholder="Restoran / kafe adı">

        <div class="grid sm:grid-cols-2 gap-3 mt-4">
            <div>
                <label class="ny-label" for="ny_yetkili">Yetkili</label>
                <input class="ny-input" id="ny_yetkili" name="yetkili" placeholder="Ad soyad">
            </div>
            <div>
                <label class="ny-label" for="ny_tel">Telefon</label>
                <input class="ny-input" id="ny_tel" name="telefon" placeholder="05XX XXX XX XX">
            </div>
            <div>
                <label class="ny-label" for="ny_mail">E-posta</label>
                <input class="ny-input" id="ny_mail" type="email" name="email">
            </div>
            <div>
                <label class="ny-label" for="ny_il">İl</label>
                <input class="ny-input" id="ny_il" name="il">
            </div>
            <div>
                <label class="ny-label" for="ny_ilce">İlçe</label>
                <input class="ny-input" id="ny_ilce" name="ilce">
            </div>
        </div>

        <div class="mt-4">
            <label class="ny-label" for="ny_adres">Adres</label>
            <textarea class="ny-area" id="ny_adres" name="adres" rows="2"></textarea>
        </div>
        <div class="mt-4">
            <label class="ny-label" for="ny_not">Not</label>
            <textarea class="ny-area" id="ny_not" name="notlar" rows="2"></textarea>
        </div>

        <button type="submit" class="mt-5 inline-flex px-5 py-3 rounded-xl bg-indigo-600 text-white text-sm font-black">Kaydet</button>
    </form>
</div>
<?php
require_once __DIR__ . '/inc/layout-end.php';
