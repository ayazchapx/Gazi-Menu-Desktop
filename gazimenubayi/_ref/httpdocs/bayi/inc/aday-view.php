<?php
/** @var array $aday */
/** @var array $ziyaret */
/** @var array $fotolar */
/** @var array $belgeler */
/** @var bool $kayitIzin */
/** @var array $belgeTipleri */
/** @var array|null $flash */
$aid = (int) $aday['id'];
$durumSimdiki = gmBayiAdayDurumNorm((string) ($aday['durum'] ?? 'yeni'));
$randevuVal = gmBayiAdayRandevuInputValue($aday['randevu_tarihi'] ?? '');
?>
<style>
    .saha-panel { background:#fff; border:1px solid #e2e8f0; border-radius:1.25rem; box-shadow:0 1px 2px rgba(15,23,42,.04); }
    .saha-badge { display:inline-flex; align-items:center; gap:.3rem; padding:.2rem .55rem; border-radius:.5rem; font-size:10px; font-weight:800; text-transform:uppercase; letter-spacing:.04em; border:1px solid transparent; }
    .saha-input, .saha-select, .saha-textarea { width:100%; border:1px solid #e2e8f0; border-radius:.9rem; padding:.75rem .9rem; font-size:13px; font-weight:600; }
    .saha-check { display:flex; align-items:center; gap:.6rem; font-size:13px; font-weight:700; }
    .saha-dot { width:1.1rem; height:1.1rem; border-radius:999px; display:flex; align-items:center; justify-content:center; font-size:10px; }
    .saha-drop {
        display:flex; flex-direction:column; gap:.55rem; padding:1rem;
        border:1.5px dashed #c7d2fe; border-radius:1rem; background:#f8fafc;
    }
    .saha-drop input[type=file] { font-size:13px; font-weight:700; }
</style>

<div class="space-y-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
            <a href="adaylar" class="text-[11px] font-black text-indigo-600 uppercase">← Adaylar</a>
            <h1 class="text-2xl font-black text-slate-900 mt-1"><?= htmlspecialchars((string) $aday['isletme_adi'], ENT_QUOTES, 'UTF-8') ?></h1>
            <span class="saha-badge border mt-2 <?= gmBayiAdayDurumBadgeClass((string) $aday['durum']) ?>"><?= htmlspecialchars(gmBayiAdayDurumEtiket((string) $aday['durum']), ENT_QUOTES, 'UTF-8') ?></span>
            <?php if ($randevuVal !== ''): ?>
                <span class="saha-badge border mt-2 bg-cyan-50 text-cyan-800 border-cyan-100">
                    Randevu <?= htmlspecialchars(date('d.m.Y H:i', strtotime(str_replace('T', ' ', $randevuVal))), ENT_QUOTES, 'UTF-8') ?>
                </span>
            <?php endif; ?>
        </div>
        <div class="flex flex-wrap gap-2">
            <?php $mapsDetay = gmBayiMapsUrl($aday); if ($mapsDetay !== ''): ?>
                <a href="<?= htmlspecialchars($mapsDetay, ENT_QUOTES, 'UTF-8') ?>" target="_blank" rel="noopener" class="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black">Haritada aç</a>
            <?php endif; ?>
            <?php $waDetay = gmBayiWhatsappLink((string) ($aday['telefon'] ?? '')); if ($waDetay !== ''): ?>
                <a href="<?= htmlspecialchars($waDetay, ENT_QUOTES, 'UTF-8') ?>" target="_blank" rel="noopener" class="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-black">WhatsApp</a>
            <?php endif; ?>
            <a href="teklif?aday=<?= $aid ?>" class="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-black">Teklif hesabı</a>
            <?php if (gmBayiAdayKaydaUygunMu($durumSimdiki)): ?>
                <a href="isletme-ekle?aday=<?= $aid ?>" class="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-black">İşletme kaydı</a>
            <?php endif; ?>
        </div>
    </div>

    <?php if (is_array($flash)): ?>
        <div class="saha-panel px-4 py-3 text-sm font-bold <?= !empty($flash['ok']) ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50' ?>">
            <?= htmlspecialchars((string) ($flash['mesaj'] ?? ''), ENT_QUOTES, 'UTF-8') ?>
        </div>
    <?php endif; ?>

    <div class="grid lg:grid-cols-2 gap-5">
        <form method="post" action="aday-islem" class="saha-panel p-5 space-y-3">
            <?= gmBayiCsrfField() ?>
            <input type="hidden" name="islem" value="kaydet">
            <input type="hidden" name="aday_id" value="<?= $aid ?>">
            <h2 class="text-sm font-black uppercase tracking-widest">Bilgiler</h2>
            <input class="saha-input" name="isletme_adi" required value="<?= htmlspecialchars((string) $aday['isletme_adi'], ENT_QUOTES, 'UTF-8') ?>">
            <input class="saha-input" name="yetkili" placeholder="Yetkili" value="<?= htmlspecialchars((string) ($aday['yetkili'] ?? ''), ENT_QUOTES, 'UTF-8') ?>">
            <input class="saha-input" name="telefon" placeholder="Telefon" value="<?= htmlspecialchars((string) ($aday['telefon'] ?? ''), ENT_QUOTES, 'UTF-8') ?>">
            <input class="saha-input" name="email" type="email" placeholder="E-posta" value="<?= htmlspecialchars((string) ($aday['email'] ?? ''), ENT_QUOTES, 'UTF-8') ?>">
            <div class="grid grid-cols-2 gap-2">
                <input class="saha-input" name="il" placeholder="İl" value="<?= htmlspecialchars((string) ($aday['il'] ?? ''), ENT_QUOTES, 'UTF-8') ?>">
                <input class="saha-input" name="ilce" placeholder="İlçe" value="<?= htmlspecialchars((string) ($aday['ilce'] ?? ''), ENT_QUOTES, 'UTF-8') ?>">
            </div>
            <textarea class="saha-textarea" name="notlar" rows="3" placeholder="Not"><?= htmlspecialchars((string) ($aday['notlar'] ?? ''), ENT_QUOTES, 'UTF-8') ?></textarea>
            <button class="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black" type="submit">Kaydet</button>
        </form>

        <div class="space-y-5">
            <form method="post" action="aday-islem" class="saha-panel p-5 space-y-3" id="konumForm">
                <?= gmBayiCsrfField() ?>
                <input type="hidden" name="islem" value="konum">
                <input type="hidden" name="aday_id" value="<?= $aid ?>">
                <h2 class="text-sm font-black uppercase tracking-widest">Konum doğrula</h2>
                <p class="text-[11px] font-bold text-slate-500">Adres arayın, listeden doğru yeri seçin veya haritaya tıklayıp pini sürükleyin. İlk sonuç her zaman doğru olmayabilir.</p>
                <textarea class="saha-textarea" name="adres" id="konumAdres" rows="2" required placeholder="Tam açık adres"><?= htmlspecialchars((string) ($aday['adres'] ?? ''), ENT_QUOTES, 'UTF-8') ?></textarea>
                <div class="flex gap-2">
                    <input class="saha-input" id="konumAraQ" placeholder="İşletme adı, cadde, mahalle…" value="<?= htmlspecialchars(trim((string) ($aday['isletme_adi'] ?? '') . ' ' . (string) ($aday['ilce'] ?? '') . ' ' . (string) ($aday['il'] ?? '')), ENT_QUOTES, 'UTF-8') ?>">
                    <button type="button" id="konumAraBtn" class="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black shrink-0">Ara</button>
                </div>
                <div id="konumAraSonuc" class="space-y-1 max-h-40 overflow-auto"></div>
                <div id="konumHarita" class="rounded-xl overflow-hidden border border-slate-200" style="height:260px"></div>
                <div class="grid grid-cols-2 gap-2">
                    <input class="saha-input font-mono" name="enlem" id="konumLat" placeholder="Enlem" value="<?= htmlspecialchars((string) ($aday['enlem'] ?? ''), ENT_QUOTES, 'UTF-8') ?>" required>
                    <input class="saha-input font-mono" name="boylam" id="konumLng" placeholder="Boylam" value="<?= htmlspecialchars((string) ($aday['boylam'] ?? ''), ENT_QUOTES, 'UTF-8') ?>" required>
                </div>
                <div class="flex flex-wrap gap-2">
                    <button type="button" id="konumAl" class="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-black">Telefon konumunu al</button>
                    <button class="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-black" type="submit">Adresi doğrula</button>
                </div>
                <p class="text-[11px] text-slate-400 font-bold" id="konumMsg"></p>
            </form>

            <form method="post" action="aday-islem" class="saha-panel p-5 space-y-3" id="durumForm">
                <?= gmBayiCsrfField() ?>
                <input type="hidden" name="islem" value="durum">
                <input type="hidden" name="aday_id" value="<?= $aid ?>">
                <h2 class="text-sm font-black uppercase tracking-widest">Pipeline</h2>
                <select class="saha-select" name="durum" id="adayDurum">
                    <?php foreach (gmBayiAdayDurumHizli() as $d): ?>
                        <option value="<?= htmlspecialchars($d, ENT_QUOTES, 'UTF-8') ?>" <?= $durumSimdiki === $d ? 'selected' : '' ?>><?= htmlspecialchars(gmBayiAdayDurumEtiket($d), ENT_QUOTES, 'UTF-8') ?></option>
                    <?php endforeach; ?>
                </select>
                <div id="randevuAlan" style="<?= $durumSimdiki === 'randevu' ? '' : 'display:none' ?>">
                    <label class="text-[11px] font-extrabold text-slate-600" for="randevuTarihi">Randevu tarih / saat</label>
                    <input class="saha-input mt-1" id="randevuTarihi" type="datetime-local" name="randevu_tarihi" value="<?= htmlspecialchars($randevuVal, ENT_QUOTES, 'UTF-8') ?>">
                </div>
                <input class="saha-input" name="kayip_nedeni" placeholder="İlgilenmedi / kayıp nedeni (gerekirse)" value="<?= htmlspecialchars((string) ($aday['kayip_nedeni'] ?? ''), ENT_QUOTES, 'UTF-8') ?>">
                <button class="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-black" type="submit">Durumu güncelle</button>
            </form>
        </div>
    </div>
</div>
<script src="/panel/assets/vendor/leaflet/leaflet.js"></script>
<link rel="stylesheet" href="/panel/assets/vendor/leaflet/leaflet.css">
<script src="/bayi/js/gm-harita-sec.js"></script>
<script>
(function () {
    var msg = document.getElementById('konumMsg');
    function setMsg(t) { if (msg) msg.textContent = t || ''; }
    var lat0 = parseFloat(document.getElementById('konumLat').value);
    var lng0 = parseFloat(document.getElementById('konumLng').value);
    var harita = window.GmHaritaSec.init({
        mapId: 'konumHarita',
        latId: 'konumLat',
        lngId: 'konumLng',
        qId: 'konumAraQ',
        btnId: 'konumAraBtn',
        listId: 'konumAraSonuc',
        searchUrl: 'konum-geocode',
        lat: isFinite(lat0) ? lat0 : 39.9334,
        lng: isFinite(lng0) ? lng0 : 32.8597,
        hasPin: isFinite(lat0) && isFinite(lng0)
    });
    var btn = document.getElementById('konumAl');
    if (btn) {
        btn.addEventListener('click', function () {
            if (!navigator.geolocation || !window.isSecureContext) {
                setMsg('Bu tarayıcıda konum alınamıyor. Adres arayın veya haritaya tıklayın.');
                return;
            }
            setMsg('Konum alınıyor…');
            navigator.geolocation.getCurrentPosition(function (pos) {
                if (harita) harita.setPin(pos.coords.latitude, pos.coords.longitude, 17);
                setMsg('Telefon konumu alındı. Pin yanlışsa sürükleyin veya listeden seçin.');
            }, function (err) {
                var t = 'Konum alınamadı.';
                if (err && err.code === 1) t = 'Konum iznini tarayıcıda açın.';
                if (err && err.code === 3) t = 'Konum zaman aşımına uğradı.';
                setMsg(t);
            }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 });
        });
    }
    var sel = document.getElementById('adayDurum');
    var alan = document.getElementById('randevuAlan');
    var inp = document.getElementById('randevuTarihi');
    function syncRandevu(pick) {
        var on = sel && sel.value === 'randevu';
        if (!alan || !inp) return;
        alan.style.display = on ? '' : 'none';
        inp.required = !!on;
        if (on && pick && typeof inp.showPicker === 'function') {
            try { inp.showPicker(); } catch (e) {}
        }
    }
    if (sel) {
        sel.addEventListener('change', function () { syncRandevu(true); });
        syncRandevu(false);
    }
})();
</script>
