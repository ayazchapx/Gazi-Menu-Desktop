<?php
/** @var string $formHata */
?>
<style>
    .saha-panel { background:#fff; border:1px solid #e2e8f0; border-radius:1.25rem; box-shadow:0 1px 2px rgba(15,23,42,.04); }
    .saha-input, .saha-textarea { width:100%; border:1px solid #e2e8f0; border-radius:.9rem; padding:.75rem .9rem; font-size:13px; font-weight:600; }
    .saha-input:focus, .saha-textarea:focus { outline:none; border-color:#818cf8; box-shadow:0 0 0 4px rgba(79,70,229,.1); }
</style>
<div class="max-w-2xl space-y-5">
    <div>
        <a href="adaylar" class="text-[11px] font-black text-indigo-600 uppercase">← Adaylar</a>
        <h1 class="text-2xl font-black text-slate-900 mt-1">Yeni aday</h1>
        <p class="text-sm text-slate-500 mt-1">Haritada olmayan bir işletmeyle karşılaştıysanız buradan ekleyin.</p>
    </div>
    <?php if ($formHata !== ''): ?>
        <div class="saha-panel px-4 py-3 text-sm font-bold text-rose-700 bg-rose-50"><?= htmlspecialchars($formHata, ENT_QUOTES, 'UTF-8') ?></div>
    <?php endif; ?>
    <form method="post" action="aday-islem" class="saha-panel p-5 space-y-4">
        <?= gmBayiCsrfField() ?>
        <input type="hidden" name="islem" value="kaydet">
        <div>
            <label class="text-[11px] font-extrabold text-slate-600">İşletme adı *</label>
            <input class="saha-input mt-1" name="isletme_adi" required placeholder="Restoran / kafe adı">
        </div>
        <div class="grid sm:grid-cols-2 gap-3">
            <div>
                <label class="text-[11px] font-extrabold text-slate-600">Yetkili</label>
                <input class="saha-input mt-1" name="yetkili">
            </div>
            <div>
                <label class="text-[11px] font-extrabold text-slate-600">Telefon</label>
                <input class="saha-input mt-1" name="telefon" placeholder="05XX XXX XX XX">
            </div>
            <div>
                <label class="text-[11px] font-extrabold text-slate-600">E-posta</label>
                <input class="saha-input mt-1" type="email" name="email">
            </div>
            <div>
                <label class="text-[11px] font-extrabold text-slate-600">İl</label>
                <input class="saha-input mt-1" name="il">
            </div>
            <div>
                <label class="text-[11px] font-extrabold text-slate-600">İlçe</label>
                <input class="saha-input mt-1" name="ilce">
            </div>
        </div>
        <div>
            <label class="text-[11px] font-extrabold text-slate-600">Adres</label>
            <textarea class="saha-textarea mt-1" name="adres" id="konumAdres" rows="2"></textarea>
        </div>
        <div>
            <label class="text-[11px] font-extrabold text-slate-600">Haritada işaretle</label>
            <p class="text-[11px] font-bold text-slate-500 mt-1 mb-2">Arayın, listeden seçin veya haritaya tıklayın. GPS yanlış yer gösterebilir.</p>
            <div class="flex gap-2">
                <input class="saha-input" id="konumAraQ" placeholder="İşletme adı veya cadde…">
                <button type="button" id="konumAraBtn" class="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black shrink-0">Ara</button>
            </div>
            <div id="konumAraSonuc" class="mt-2 space-y-1 max-h-36 overflow-auto"></div>
            <div id="konumHarita" class="mt-2 rounded-xl overflow-hidden border border-slate-200" style="height:240px"></div>
            <div class="grid grid-cols-2 gap-2 mt-2">
                <input class="saha-input font-mono" name="enlem" id="konumLat" placeholder="Enlem">
                <input class="saha-input font-mono" name="boylam" id="konumLng" placeholder="Boylam">
            </div>
        </div>
        <div>
            <label class="text-[11px] font-extrabold text-slate-600">Not</label>
            <textarea class="saha-textarea mt-1" name="notlar" rows="2"></textarea>
        </div>
        <button class="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-black" type="submit">Kaydet</button>
    </form>
</div>
<link rel="stylesheet" href="/panel/assets/vendor/leaflet/leaflet.css">
<script src="/panel/assets/vendor/leaflet/leaflet.js"></script>
<script src="/bayi/js/gm-harita-sec.js"></script>
<script>
document.addEventListener('DOMContentLoaded', function () {
    window.GmHaritaSec.init({
        mapId: 'konumHarita',
        latId: 'konumLat',
        lngId: 'konumLng',
        qId: 'konumAraQ',
        btnId: 'konumAraBtn',
        listId: 'konumAraSonuc',
        searchUrl: 'konum-geocode',
        lat: 39.9334,
        lng: 32.8597,
        hasPin: false
    });
});
</script>
