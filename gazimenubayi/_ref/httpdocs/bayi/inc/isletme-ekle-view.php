<?php
/** @var array $bayi */
/** @var array $paketler */
/** @var array $paketOzellikleri */
/** @var int $varsayilanPaketId */
/** @var string $davetKodu */
/** @var string $formHata */
/** @var bool $formOk */
/** @var array|null $olusan */
/** @var array $old */
/** @var array $marketVitrin */
/** @var array $marketUrunlerJs */

$v = static function (string $key, string $default = '') use ($old): string {
    return htmlspecialchars((string) ($old[$key] ?? $default), ENT_QUOTES, 'UTF-8');
};
$selPaket = (int) ($old['paket_id'] ?? 0);
$faturaTipi = (($old['fatura_tipi'] ?? 'bireysel') === 'kurumsal') ? 'kurumsal' : 'bireysel';
$baseDomain = 'gazimenu.com.tr';

$adimlar = [
    1 => ['Hesap', 'user', 'Yetkili ve giriş bilgileri'],
    2 => ['İşletme', 'store', 'Menü linki ve iletişim'],
    3 => ['Paket', 'layers', 'Abonelik seçimi'],
    4 => ['Fatura', 'file-text', 'Vergi / adres bilgileri'],
    5 => ['Market', 'shopping-bag', 'Donanım (opsiyonel)'],
    6 => ['Onay', 'shield-check', 'Kontrol ve ödeme'],
];

$paketJs = [];
foreach ($paketler as $p) {
    $pid = (int) ($p['id'] ?? 0);
    $fiyat = (float) ($p['fiyat'] ?? 0);
    $paketJs[$pid] = [
        'id' => $pid,
        'ad' => (string) ($p['paket_adi'] ?? ''),
        'fiyat' => $fiyat,
        'tier' => function_exists('gmPaketTierSlug') ? gmPaketTierSlug($p) : '',
    ];
}

$belgeBase = '/belge';
?>
<style>
    .ike-panel { background:#fff; border:1px solid #e2e8f0; border-radius:1.25rem; box-shadow:0 1px 2px rgba(15,23,42,.04); }
    .ike-section-kicker { font-size:10px; font-weight:900; letter-spacing:.1em; text-transform:uppercase; color:#6366f1; }
    .ike-section-title { font-size:1.05rem; font-weight:900; color:#0f172a; letter-spacing:-.02em; }
    .ike-section-desc { font-size:12px; font-weight:600; color:#64748b; margin-top:.25rem; }
    .ike-label { display:flex; align-items:center; justify-content:space-between; gap:.5rem; font-size:11px; font-weight:800; color:#334155; margin-bottom:.4rem; }
    .ike-req { color:#e11d48; font-weight:900; }
    .ike-input, .ike-select, .ike-textarea {
        width:100%; border:1px solid #e2e8f0; border-radius:.9rem; padding:.8rem .95rem;
        font-size:13px; font-weight:600; color:#0f172a; background:#fff; transition:border-color .15s, box-shadow .15s;
    }
    .ike-input:focus, .ike-select:focus, .ike-textarea:focus {
        outline:none; border-color:#818cf8; box-shadow:0 0 0 4px rgba(79,70,229,.1);
    }
    .ike-input.is-invalid, .ike-select.is-invalid, .ike-textarea.is-invalid {
        border-color:#fb7185; box-shadow:0 0 0 4px rgba(244,63,94,.08);
    }
    .ike-hint { font-size:10px; font-weight:700; color:#94a3b8; margin-top:.35rem; line-height:1.4; }
    .ike-field-error { font-size:10px; font-weight:800; color:#e11d48; margin-top:.35rem; display:none; }
    .ike-field-error.is-on { display:block; }
    .ike-suffix {
        display:flex; align-items:stretch; border:1px solid #e2e8f0; border-radius:.9rem; overflow:hidden; background:#fff;
    }
    .ike-suffix:focus-within { border-color:#818cf8; box-shadow:0 0 0 4px rgba(79,70,229,.1); }
    .ike-suffix .ike-input { border:0; border-radius:0; box-shadow:none; }
    .ike-suffix__tail {
        display:flex; align-items:center; padding:0 .85rem; background:#f8fafc; border-left:1px solid #e2e8f0;
        font-size:11px; font-weight:800; color:#64748b; white-space:nowrap;
    }
    .ike-stepper {
        display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:.5rem;
    }
    @media (max-width: 900px) {
        .ike-stepper { grid-template-columns:repeat(6,minmax(68px,1fr)); overflow-x:auto; }
    }
    .ike-mkt-card {
        border:1px solid #e2e8f0; border-radius:1rem; overflow:hidden; background:#fff;
        display:flex; flex-direction:column; transition:border-color .15s;
    }
    .ike-mkt-card:hover { border-color:#c7d2fe; }
    .ike-mkt-img {
        aspect-ratio:1/1; background:#f8fafc; display:flex; align-items:center; justify-content:center; overflow:hidden;
    }
    .ike-mkt-img img { width:100%; height:100%; object-fit:cover; }
    .ike-step {
        display:flex; flex-direction:column; gap:.35rem; padding:.7rem .65rem; border-radius:1rem;
        border:1px solid #e2e8f0; background:#fff; text-align:left; cursor:pointer; transition:.15s;
        min-width:0;
    }
    .ike-step:hover { border-color:#c7d2fe; }
    .ike-step.is-active { border-color:#4f46e5; background:linear-gradient(180deg,#eef2ff,#fff); box-shadow:0 0 0 3px rgba(79,70,229,.12); }
    .ike-step.is-done { border-color:#a7f3d0; background:#ecfdf5; }
    .ike-step__top { display:flex; align-items:center; gap:.45rem; }
    .ike-step__num {
        width:1.5rem; height:1.5rem; border-radius:999px; display:inline-flex; align-items:center; justify-content:center;
        font-size:10px; font-weight:900; background:#f1f5f9; color:#64748b; flex-shrink:0;
    }
    .ike-step.is-active .ike-step__num { background:#4f46e5; color:#fff; }
    .ike-step.is-done .ike-step__num { background:#10b981; color:#fff; }
    .ike-step__label { font-size:11px; font-weight:900; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .ike-step__desc { font-size:9px; font-weight:700; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .ike-panel-step { display:none; }
    .ike-panel-step.is-active { display:block; }
    .ike-paket {
        border:1px solid #e2e8f0; border-radius:1.15rem; padding:1.1rem; cursor:pointer; transition:.15s; height:100%;
        background:#fff; display:flex; flex-direction:column; gap:.85rem;
    }
    .ike-paket:hover { border-color:#c7d2fe; }
    .ike-paket--on { border-color:#4f46e5; background:#eef2ff; box-shadow:0 0 0 3px rgba(79,70,229,.12); }
    .ike-feat {
        display:flex; align-items:flex-start; gap:.5rem; font-size:11px; font-weight:700; color:#475569; line-height:1.35;
    }
    .ike-feat i { color:#4f46e5; margin-top:.1rem; flex-shrink:0; }
    .ike-type {
        flex:1; display:flex; align-items:center; gap:.65rem; padding:.9rem 1rem; border-radius:1rem;
        border:1px solid #e2e8f0; cursor:pointer; transition:.15s; background:#fff;
    }
    .ike-type.is-on { border-color:#4f46e5; background:#eef2ff; }
    .ike-type__dot {
        width:1.1rem; height:1.1rem; border-radius:999px; border:2px solid #cbd5e1; flex-shrink:0;
    }
    .ike-type.is-on .ike-type__dot { border-color:#4f46e5; background:#4f46e5; box-shadow:inset 0 0 0 3px #fff; }
    .ike-summary { position:sticky; top:5.5rem; }
    .ike-summary-row { display:flex; justify-content:space-between; gap:1rem; font-size:12px; font-weight:700; color:#64748b; }
    .ike-summary-row strong { color:#0f172a; text-align:right; word-break:break-word; }
    .ike-progress {
        height:6px; border-radius:999px; background:#e2e8f0; overflow:hidden;
    }
    .ike-progress > span { display:block; height:100%; background:linear-gradient(90deg,#4f46e5,#06b6d4); border-radius:999px; transition:width .25s ease; }
    .ike-checkline {
        display:flex; align-items:flex-start; gap:.75rem; padding:1rem; border-radius:1rem; border:1px solid #e2e8f0; background:#f8fafc;
        cursor:pointer; transition:.15s;
    }
    .ike-checkline:has(input:checked) { border-color:#a7f3d0; background:#ecfdf5; }
    .ike-nav {
        display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.75rem;
        padding-top:1rem; border-top:1px solid #f1f5f9; margin-top:1.25rem;
    }
</style>

<div class="space-y-6 lg:space-y-8">
    <section class="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-indigo-950 via-slate-900 to-violet-950 text-white p-6 sm:p-8">
        <div class="absolute -top-16 -right-10 w-72 h-72 rounded-full bg-indigo-500/30 blur-3xl pointer-events-none"></div>
        <div class="absolute bottom-0 left-1/4 w-56 h-56 rounded-full bg-cyan-500/20 blur-3xl pointer-events-none"></div>
        <div class="relative z-10 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
            <div class="min-w-0">
                <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 text-[10px] font-black uppercase tracking-widest text-indigo-200 mb-3">
                    <i data-lucide="clipboard-pen" class="w-3 h-3"></i> Saha kayıt sihirbazı
                </div>
                <h1 class="text-2xl sm:text-3xl font-black tracking-tight">Yeni işletme kaydı</h1>
                <p class="text-sm text-slate-300 mt-2 max-w-2xl">
                    Adayı seçin, bilgileri kontrol edin, paketi birlikte işaretleyin.
                    Kayıt size bağlanır, 10 gün deneme başlar.
                </p>
                <div class="flex flex-wrap gap-2 mt-4">
                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 text-[10px] font-black">
                        <i data-lucide="badge-check" class="w-3 h-3 text-emerald-300"></i> Davet: <?= htmlspecialchars($davetKodu, ENT_QUOTES, 'UTF-8') ?>
                    </span>
                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 text-[10px] font-black">
                        <i data-lucide="clipboard-pen" class="w-3 h-3 text-cyan-300"></i> Aday bağlamak opsiyonel
                    </span>
                </div>
            </div>
            <a href="isletmeler" class="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/10 border border-white/15 text-xs font-black hover:bg-white/15 shrink-0">
                <i data-lucide="arrow-left" class="w-4 h-4"></i> İşletmelerim
            </a>
        </div>
    </section>

    <?php if ($formOk && is_array($olusan)): ?>
        <div class="ike-panel p-6 sm:p-8 border-emerald-200 bg-gradient-to-br from-emerald-50 to-white">
            <div class="flex items-start gap-4">
                <span class="w-14 h-14 rounded-2xl bg-emerald-500 text-white inline-flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/30">
                    <i data-lucide="party-popper" class="w-7 h-7"></i>
                </span>
                <div class="min-w-0 flex-1">
                    <p class="text-[10px] font-black uppercase tracking-widest text-emerald-700">Kayıt tamam</p>
                    <h2 class="text-xl font-black text-slate-900 mt-1">
                        <?= !empty($olusan['market_odendi']) ? 'Kayıt ve donanım ödemesi tamam' : 'İşletme hesabı oluşturuldu' ?>
                    </h2>
                    <p class="text-sm font-semibold text-slate-600 mt-1">
                        <strong><?= htmlspecialchars((string) ($olusan['isletme_adi'] ?? ''), ENT_QUOTES, 'UTF-8') ?></strong>
                        referans ağınıza eklendi.
                        <?php if (!empty($olusan['market_odendi'])): ?>
                            Market siparişi alındı<?= !empty($olusan['siparis_no']) ? ' (#' . htmlspecialchars((string) $olusan['siparis_no'], ENT_QUOTES, 'UTF-8') . ')' : '' ?>.
                        <?php endif; ?>
                        Giriş şifresi işletmenin e-postasına gitti. Bunu panele siz girmeyin; şifreyi işletmeye elle vermeyin.
                    </p>

                    <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-3 mt-5">
                        <div class="rounded-xl bg-white border border-emerald-100 p-4">
                            <p class="text-[10px] font-black uppercase tracking-widest text-slate-400">İşletme</p>
                            <p class="text-sm font-black text-slate-900 mt-1"><?= htmlspecialchars((string) ($olusan['isletme_adi'] ?? ''), ENT_QUOTES, 'UTF-8') ?></p>
                        </div>
                        <div class="rounded-xl bg-white border border-emerald-100 p-4">
                            <p class="text-[10px] font-black uppercase tracking-widest text-slate-400">Kullanıcı adı</p>
                            <div class="flex items-center justify-between gap-2 mt-1">
                                <p class="text-sm font-black text-slate-900 break-all" id="okUser"><?= htmlspecialchars((string) ($olusan['kullanici_adi'] ?? ''), ENT_QUOTES, 'UTF-8') ?></p>
                                <button type="button" class="text-indigo-600" onclick="bayiCopyText(document.getElementById('okUser').textContent, 'Kullanıcı adı kopyalandı')"><i data-lucide="copy" class="w-4 h-4"></i></button>
                            </div>
                        </div>
                        <div class="rounded-xl bg-white border border-emerald-100 p-4 sm:col-span-2">
                            <p class="text-[10px] font-black uppercase tracking-widest text-slate-400">Giriş şifresi</p>
                            <p class="text-sm font-bold text-slate-700 mt-1">Bunu işletmeye ver, panele sen girme. Şifre sözleşmelerle birlikte işletme e-postasına gitti; burada gösterilmez.</p>
                        </div>
                        <div class="rounded-xl bg-white border border-emerald-100 p-4">
                            <p class="text-[10px] font-black uppercase tracking-widest text-slate-400">Panel girişi</p>
                            <p class="text-sm font-bold text-indigo-700 mt-1 break-all">https://<?= htmlspecialchars($baseDomain, ENT_QUOTES, 'UTF-8') ?>/panel</p>
                        </div>
                        <div class="rounded-xl bg-white border border-emerald-100 p-4">
                            <p class="text-[10px] font-black uppercase tracking-widest text-slate-400">QR menü</p>
                            <p class="text-sm font-bold text-indigo-700 mt-1 break-all">https://<?= htmlspecialchars((string) ($olusan['subdomain'] ?? ''), ENT_QUOTES, 'UTF-8') ?>.<?= htmlspecialchars($baseDomain, ENT_QUOTES, 'UTF-8') ?></p>
                        </div>
                        <div class="rounded-xl bg-white border border-emerald-100 p-4">
                            <p class="text-[10px] font-black uppercase tracking-widest text-slate-400">Deneme bitiş</p>
                            <p class="text-sm font-black text-slate-900 mt-1">
                                <?= !empty($olusan['deneme_bitis']) ? htmlspecialchars(date('d.m.Y H:i', strtotime((string) $olusan['deneme_bitis'])), ENT_QUOTES, 'UTF-8') : '—' ?>
                            </p>
                        </div>
                    </div>

                    <div class="rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 mt-4 text-[12px] font-bold text-indigo-800">
                        Logo, menü ve masalar işletmenin paneline aittir. Saha işi: foto, menü linkinin açılması, POS kutusu teslim.
                    </div>

                    <div class="flex flex-wrap gap-2 mt-5">
                        <a href="isletmeler" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black">İşletmelerim</a>
                        <a href="market?isletme=<?= (int) ($olusan['isletme_id'] ?? 0) ?>" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-black">
                            <i data-lucide="shopping-bag" class="w-3.5 h-3.5"></i> Market ürünü sat
                        </a>
                        <a href="isletme-ekle" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-black">Yeni kayıt</a>
                    </div>
                </div>
            </div>
        </div>
    <?php else: ?>

        <?php if ($formHata !== ''): ?>
            <div class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700 flex items-start gap-2">
                <i data-lucide="alert-circle" class="w-4 h-4 mt-0.5 shrink-0"></i>
                <span><?= htmlspecialchars($formHata, ENT_QUOTES, 'UTF-8') ?></span>
            </div>
        <?php endif; ?>

        <div class="ike-panel p-4 sm:p-5">
            <div class="flex items-center justify-between gap-3 mb-3">
                <p class="text-[11px] font-black uppercase tracking-widest text-slate-400">İlerleme</p>
                <p class="text-[11px] font-black text-indigo-600" id="ikeStepLabel">Adım 1 / 5</p>
            </div>
            <div class="ike-progress mb-4"><span id="ikeProgressFill" style="width:20%"></span></div>
            <div class="ike-stepper" id="ikeStepper" role="tablist">
                <?php foreach ($adimlar as $no => $meta): ?>
                    <button type="button" class="ike-step <?= $no === 1 ? 'is-active' : '' ?>" data-goto="<?= $no ?>" role="tab">
                        <span class="ike-step__top">
                            <span class="ike-step__num"><?= $no ?></span>
                            <i data-lucide="<?= htmlspecialchars($meta[1], ENT_QUOTES, 'UTF-8') ?>" class="w-3.5 h-3.5 text-slate-400"></i>
                        </span>
                        <span class="ike-step__label"><?= htmlspecialchars($meta[0], ENT_QUOTES, 'UTF-8') ?></span>
                        <span class="ike-step__desc"><?= htmlspecialchars($meta[2], ENT_QUOTES, 'UTF-8') ?></span>
                    </button>
                <?php endforeach; ?>
            </div>
        </div>

        <form method="post" action="isletme-ekle-islem" class="grid xl:grid-cols-[1fr_320px] gap-6 items-start" id="ikeForm" autocomplete="off" novalidate>
            <?= gmBayiCsrfField() ?>
            <input type="hidden" name="kullanici_adi" id="kullanici_adi" value="<?= $v('subdomain_slug') ?>">

            <div class="space-y-6 min-w-0">

                <!-- ADIM 1 -->
                <section class="ike-panel ike-panel-step is-active p-5 sm:p-6" data-step="1">
                    <p class="ike-section-kicker">Adım 01</p>
                    <h2 class="ike-section-title mt-1">Yetkili &amp; hesap bilgileri</h2>
                    <p class="ike-section-desc">Sahada konuştuğunuz kişiyi seçin; bilgiler otomatik dolar. Yoksa elle girin.</p>

                    <?php if ($hazirAdaylar !== []): ?>
                    <div class="mt-5 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4">
                        <label class="ike-label" for="aday_id"><span>Sahadaki aday</span></label>
                        <select class="ike-select" id="aday_id" name="aday_id">
                            <option value="0">Adaysız — bilgileri elle girin</option>
                            <?php foreach ($hazirAdaylar as $ha):
                                $hid = (int) ($ha['id'] ?? 0);
                                $konum = trim(implode(' / ', array_filter([
                                    trim((string) ($ha['ilce'] ?? '')),
                                    trim((string) ($ha['il'] ?? '')),
                                ])));
                                $etiket = trim((string) ($ha['isletme_adi'] ?? 'Aday'));
                                if ($konum !== '') {
                                    $etiket .= ' — ' . $konum;
                                }
                                ?>
                                <option value="<?= $hid ?>" <?= $hid === (int) $adayId ? 'selected' : '' ?>><?= htmlspecialchars($etiket, ENT_QUOTES, 'UTF-8') ?></option>
                            <?php endforeach; ?>
                        </select>
                        <p class="ike-hint mt-2" id="ikeAdayHint">Yalnızca randevu, ziyaret, ilgilendi veya teklif aşamasındaki adaylar listelenir. Seçince bilgiler dolar.</p>
                    </div>
                    <?php else: ?>
                    <input type="hidden" name="aday_id" value="0">
                    <p class="ike-hint mt-3">Randevu, ziyaret, ilgilendi veya teklif aşamasında aday yoksa bilgileri elle girin. Yeni, ilgilenmedi ve kayıt oldu durumundakiler burada çıkmaz.</p>
                    <?php endif; ?>

                    <div class="grid sm:grid-cols-2 gap-4 mt-5">
                        <div class="sm:col-span-2">
                            <label class="ike-label" for="ad_soyad"><span>Yetkili ad soyad <span class="ike-req">*</span></span></label>
                            <input class="ike-input" id="ad_soyad" name="ad_soyad" required value="<?= $v('ad_soyad') ?>" placeholder="Örn: Ahmet Yılmaz" autocomplete="name">
                            <p class="ike-hint">Panelde görünecek yetkili adı</p>
                            <p class="ike-field-error" data-err-for="ad_soyad">Yetkili adı zorunlu</p>
                        </div>
                        <div>
                            <label class="ike-label" for="isletme_email"><span>E-posta <span class="ike-req">*</span></span></label>
                            <input class="ike-input" type="email" id="isletme_email" name="isletme_email" required value="<?= $v('isletme_email') ?>" placeholder="ornek@mail.com" autocomplete="email">
                            <p class="ike-hint">Onay ve sözleşme PDF’leri bu adrese gider</p>
                            <p class="ike-field-error" data-err-for="isletme_email">Geçerli e-posta girin</p>
                        </div>
                        <div>
                            <label class="ike-label" for="telefon"><span>Cep telefonu <span class="ike-req">*</span></span></label>
                            <input class="ike-input" type="tel" id="telefon" name="telefon" required value="<?= $v('telefon') ?>" placeholder="05XX XXX XX XX" inputmode="tel" autocomplete="tel">
                            <p class="ike-hint">10–11 hane, başında 0 olabilir</p>
                            <p class="ike-field-error" data-err-for="telefon">Geçerli telefon girin</p>
                        </div>
                        <div class="sm:col-span-2 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3">
                            <p class="text-[11px] font-black uppercase tracking-widest text-indigo-600">Panel şifresi</p>
                            <p class="text-sm font-bold text-slate-700 mt-1">Şifreyi siz girmeyin ve görmeyin. Rastgele üretilir; sözleşmelerle birlikte işletme e-postasına gider. Bunu işletmeye ver, panele sen girme.</p>
                        </div>
                    </div>

                    <div class="ike-nav">
                        <span class="text-[11px] font-bold text-slate-400">Zorunlu alanları doldurun</span>
                        <button type="button" class="ike-next inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700">
                            Devam · İşletme <i data-lucide="arrow-right" class="w-4 h-4"></i>
                        </button>
                    </div>
                </section>

                <!-- ADIM 2 -->
                <section class="ike-panel ike-panel-step p-5 sm:p-6" data-step="2">
                    <p class="ike-section-kicker">Adım 02</p>
                    <h2 class="ike-section-title mt-1">İşletme &amp; menü linki</h2>
                    <p class="ike-section-desc">QR menü adresi aynı zamanda panel kullanıcı adıdır.</p>

                    <div class="grid sm:grid-cols-2 gap-4 mt-5">
                        <div class="sm:col-span-2">
                            <label class="ike-label" for="isletme_adi"><span>İşletme adı <span class="ike-req">*</span></span></label>
                            <input class="ike-input" id="isletme_adi" name="isletme_adi" required value="<?= $v('isletme_adi') ?>" placeholder="Örn: Gurme Restoran / Café Nome">
                            <p class="ike-hint">Müşteri menüsünde ve panoda görünecek isim</p>
                            <p class="ike-field-error" data-err-for="isletme_adi">İşletme adı zorunlu</p>
                        </div>
                        <div class="sm:col-span-2">
                            <label class="ike-label" for="subdomain_slug">
                                <span>Menü linki / kullanıcı adı <span class="ike-req">*</span></span>
                                <button type="button" id="ikeSlugFromName" class="text-[10px] font-black text-indigo-600 uppercase tracking-wide">İsimden üret</button>
                            </label>
                            <div class="ike-suffix">
                                <input class="ike-input" id="subdomain_slug" name="subdomain_slug" required pattern="[a-z0-9\-]+" value="<?= $v('subdomain_slug') ?>" placeholder="gurme-restoran" autocomplete="off">
                                <span class="ike-suffix__tail">.<?= htmlspecialchars($baseDomain, ENT_QUOTES, 'UTF-8') ?></span>
                            </div>
                            <p class="ike-hint" id="ikeMenuPreview">Menü: https://….<?= htmlspecialchars($baseDomain, ENT_QUOTES, 'UTF-8') ?></p>
                            <p class="ike-field-error" data-err-for="subdomain_slug">Geçerli bir menü linki girin (a-z, 0-9, tire)</p>
                        </div>
                        <div class="sm:col-span-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3">
                            <p class="text-[11px] font-black text-indigo-800">Ne olur?</p>
                            <ul class="mt-2 space-y-1.5 text-[11px] font-semibold text-indigo-900/80">
                                <li class="flex gap-2"><i data-lucide="check" class="w-3.5 h-3.5 text-indigo-600 mt-0.5"></i> QR menü: <span id="ikePreviewMenu" class="font-black">—</span></li>
                                <li class="flex gap-2"><i data-lucide="check" class="w-3.5 h-3.5 text-indigo-600 mt-0.5"></i> Panel kullanıcı adı menü linkiyle aynı olur</li>
                                <li class="flex gap-2"><i data-lucide="check" class="w-3.5 h-3.5 text-indigo-600 mt-0.5"></i> Referansınız: <strong><?= htmlspecialchars($davetKodu, ENT_QUOTES, 'UTF-8') ?></strong> otomatik bağlanır</li>
                            </ul>
                        </div>
                    </div>

                    <div class="ike-nav">
                        <button type="button" class="ike-prev inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-black hover:bg-slate-50">
                            <i data-lucide="arrow-left" class="w-4 h-4"></i> Geri
                        </button>
                        <button type="button" class="ike-next inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700">
                            Devam · Paket <i data-lucide="arrow-right" class="w-4 h-4"></i>
                        </button>
                    </div>
                </section>

                <!-- ADIM 3 -->
                <section class="ike-panel ike-panel-step p-5 sm:p-6" data-step="3">
                    <p class="ike-section-kicker">Adım 03</p>
                    <h2 class="ike-section-title mt-1">Paket seçimi</h2>
                    <p class="ike-section-desc">Otomatik seçilmez. Müşteriyle konuştuğunuz paketi işaretleyin. Kayıtta 10 gün deneme açılır; ücret sonra alınır.</p>

                    <div class="grid lg:grid-cols-2 gap-4 mt-5">
                        <?php foreach ($paketler as $p):
                            $pid = (int) ($p['id'] ?? 0);
                            $on = $pid === $selPaket;
                            $tier = function_exists('gmPaketTierSlug') ? gmPaketTierSlug($p) : '';
                            $fiyat = (float) ($p['fiyat'] ?? 0);
                            $ozellikler = $paketOzellikleri[$pid] ?? [];
                            $badge = $tier === 'profesyonel' ? 'Önerilen' : '';
                            ?>
                            <label class="ike-paket <?= $on ? 'ike-paket--on' : '' ?>" data-paket-card>
                                <input type="radio" name="paket_id" value="<?= $pid ?>" class="sr-only" <?= $on ? 'checked' : '' ?> required data-paket-radio>
                                <div class="flex items-start justify-between gap-3">
                                    <div class="min-w-0">
                                        <div class="flex flex-wrap items-center gap-2">
                                            <p class="text-sm font-black text-slate-900"><?= htmlspecialchars((string) ($p['paket_adi'] ?? ''), ENT_QUOTES, 'UTF-8') ?></p>
                                            <?php if ($badge !== ''): ?>
                                                <span class="inline-flex px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[9px] font-black uppercase"><?= $badge ?></span>
                                            <?php endif; ?>
                                        </div>
                                        <p class="text-[11px] font-bold text-slate-500 mt-1">
                                            <?= number_format($fiyat, 0, ',', '.') ?> ₺ / ay · KDV dahil
                                        </p>
                                    </div>
                                    <span class="w-5 h-5 rounded-full border-2 <?= $on ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300' ?> shrink-0 mt-0.5" data-paket-dot></span>
                                </div>
                                <?php if ($ozellikler !== []): ?>
                                    <div class="space-y-1.5 pt-1 border-t border-slate-100/80">
                                        <?php foreach (array_slice($ozellikler, 0, 8) as $oz): ?>
                                            <div class="ike-feat">
                                                <i data-lucide="check" class="w-3.5 h-3.5"></i>
                                                <span><?= htmlspecialchars((string) ($oz['baslik'] ?? ''), ENT_QUOTES, 'UTF-8') ?></span>
                                            </div>
                                        <?php endforeach; ?>
                                        <?php if (count($ozellikler) > 8): ?>
                                            <p class="text-[10px] font-bold text-slate-400 pl-5">+<?= count($ozellikler) - 8 ?> özellik daha</p>
                                        <?php endif; ?>
                                    </div>
                                <?php endif; ?>
                            </label>
                        <?php endforeach; ?>
                    </div>
                    <p class="ike-hint mt-4">Taahhüt yok. Müşteri deneme sonrası dilediği paketi ödeyebilir / yükseltebilir.</p>
                    <p class="ike-field-error" data-err-for="paket_id">Bir paket seçin</p>

                    <div class="ike-nav">
                        <button type="button" class="ike-prev inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-black hover:bg-slate-50">
                            <i data-lucide="arrow-left" class="w-4 h-4"></i> Geri
                        </button>
                        <button type="button" class="ike-next inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700">
                            Devam · Fatura <i data-lucide="arrow-right" class="w-4 h-4"></i>
                        </button>
                    </div>
                </section>

                <!-- ADIM 4 -->
                <section class="ike-panel ike-panel-step p-5 sm:p-6" data-step="4">
                    <p class="ike-section-kicker">Adım 04</p>
                    <h2 class="ike-section-title mt-1">Fatura &amp; adres bilgileri</h2>
                    <p class="ike-section-desc">E-fatura / resmi belgeler için kullanılır. Müşteriden net bilgi alın.</p>

                    <div class="flex flex-col sm:flex-row gap-2 mt-5">
                        <label class="ike-type <?= $faturaTipi === 'bireysel' ? 'is-on' : '' ?>" data-fatura-card>
                            <input type="radio" name="fatura_tipi" value="bireysel" class="sr-only" <?= $faturaTipi === 'bireysel' ? 'checked' : '' ?> data-fatura-tip>
                            <span class="ike-type__dot"></span>
                            <span>
                                <span class="block text-xs font-black text-slate-900">Bireysel / Şahıs</span>
                                <span class="block text-[10px] font-bold text-slate-500 mt-0.5">TC Kimlik No ile fatura</span>
                            </span>
                        </label>
                        <label class="ike-type <?= $faturaTipi === 'kurumsal' ? 'is-on' : '' ?>" data-fatura-card>
                            <input type="radio" name="fatura_tipi" value="kurumsal" class="sr-only" <?= $faturaTipi === 'kurumsal' ? 'checked' : '' ?> data-fatura-tip>
                            <span class="ike-type__dot"></span>
                            <span>
                                <span class="block text-xs font-black text-slate-900">Kurumsal</span>
                                <span class="block text-[10px] font-bold text-slate-500 mt-0.5">Vergi no + vergi dairesi</span>
                            </span>
                        </label>
                    </div>

                    <div class="grid sm:grid-cols-2 gap-4 mt-5">
                        <div class="sm:col-span-2">
                            <label class="ike-label" for="unvan"><span id="lbl_unvan"><?= $faturaTipi === 'kurumsal' ? 'Firma ünvanı' : 'Fatura ad soyad' ?> <span class="ike-req">*</span></span></label>
                            <input class="ike-input" id="unvan" name="unvan" required value="<?= $v('unvan') ?>" placeholder="Faturada görünecek ünvan">
                            <p class="ike-field-error" data-err-for="unvan">Ünvan zorunlu</p>
                        </div>

                        <div id="faturaBireysel" class="<?= $faturaTipi === 'bireysel' ? '' : 'hidden' ?> sm:col-span-2">
                            <label class="ike-label" for="tc_no"><span>TC Kimlik No <span class="ike-req">*</span></span></label>
                            <input class="ike-input" id="tc_no" name="tc_no" maxlength="11" inputmode="numeric" value="<?= $v('tc_no') ?>" placeholder="11 haneli TC">
                            <p class="ike-field-error" data-err-for="tc_no">TC 11 haneli olmalı</p>
                        </div>

                        <div id="faturaKurumsal" class="<?= $faturaTipi === 'kurumsal' ? 'contents' : 'hidden' ?>">
                            <div>
                                <label class="ike-label" for="vergi_no"><span>Vergi no <span class="ike-req">*</span></span></label>
                                <input class="ike-input" id="vergi_no" name="vergi_no" value="<?= $v('vergi_no') ?>" placeholder="10 veya 11 hane">
                                <p class="ike-field-error" data-err-for="vergi_no">Vergi no zorunlu</p>
                            </div>
                            <div>
                                <label class="ike-label" for="vergi_dairesi"><span>Vergi dairesi <span class="ike-req">*</span></span></label>
                                <input class="ike-input" id="vergi_dairesi" name="vergi_dairesi" value="<?= $v('vergi_dairesi') ?>" placeholder="Örn: Kadıköy">
                                <p class="ike-field-error" data-err-for="vergi_dairesi">Vergi dairesi zorunlu</p>
                            </div>
                        </div>

                        <div>
                            <label class="ike-label" for="il_select"><span>İl <span class="ike-req">*</span></span></label>
                            <select class="ike-select" id="il_select" name="il" required>
                                <option value=""><?= $v('il') !== '' ? '' : 'İl seçiniz' ?></option>
                                <?php if ($v('il') !== ''): ?>
                                    <option value="<?= $v('il') ?>" selected><?= $v('il') ?></option>
                                <?php endif; ?>
                            </select>
                            <p class="ike-hint" id="ikeIlLoading">İller yükleniyor…</p>
                            <p class="ike-field-error" data-err-for="il">İl seçin</p>
                        </div>
                        <div>
                            <label class="ike-label" for="ilce_select"><span>İlçe <span class="ike-req">*</span></span></label>
                            <select class="ike-select" id="ilce_select" name="ilce" required <?= $v('il') === '' ? 'disabled' : '' ?>>
                                <option value=""><?= $v('ilce') !== '' ? '' : 'Önce il seçiniz' ?></option>
                                <?php if ($v('ilce') !== ''): ?>
                                    <option value="<?= $v('ilce') ?>" selected><?= $v('ilce') ?></option>
                                <?php endif; ?>
                            </select>
                            <p class="ike-field-error" data-err-for="ilce">İlçe seçin</p>
                        </div>
                        <div class="sm:col-span-2">
                            <label class="ike-label" for="adres"><span>Açık adres <span class="ike-req">*</span></span></label>
                            <textarea class="ike-textarea" id="adres" name="adres" rows="3" required placeholder="Mahalle, sokak, bina no, daire…"><?= $v('adres') ?></textarea>
                            <p class="ike-field-error" data-err-for="adres">Adres zorunlu</p>
                        </div>
                    </div>

                    <div class="ike-nav">
                        <button type="button" class="ike-prev inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-black hover:bg-slate-50">
                            <i data-lucide="arrow-left" class="w-4 h-4"></i> Geri
                        </button>
                        <button type="button" class="ike-next inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700">
                            Devam · Market <i data-lucide="arrow-right" class="w-4 h-4"></i>
                        </button>
                    </div>
                </section>

                <!-- ADIM 5 · MARKET -->
                <section class="ike-panel ike-panel-step p-5 sm:p-6" data-step="5">
                    <p class="ike-section-kicker">Adım 05</p>
                    <h2 class="ike-section-title mt-1">Ekstra market ürünleri</h2>
                    <p class="ike-section-desc">
                        İsteğe bağlı. Donanım ekleyin; kayıt bitince <strong>sanal POS (kredi kartı)</strong> ile ödersiniz.
                        Boş bırakırsanız yalnızca işletme hesabı açılır.
                    </p>

                    <input type="hidden" name="sepet_json" id="sepet_json" value="<?= $v('sepet_json', '[]') ?>">

                    <div class="rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 mt-4 flex flex-wrap items-center justify-between gap-2">
                        <div class="text-[11px] font-bold text-indigo-900">
                            <span id="ikeSepetAdet">0 ürün</span>
                            · Toplam <span id="ikeSepetTutar" class="font-black">0,00 ₺</span>
                            <span class="text-indigo-600/80" id="ikeSepetKargo"></span>
                        </div>
                        <button type="button" id="ikeSepetTemizle" class="text-[10px] font-black uppercase text-indigo-600">Sepeti temizle</button>
                    </div>

                    <?php
                    $bolumler = $marketVitrin['bolumler'] ?? [];
                    $kategorisiz = $marketVitrin['kategorisiz'] ?? [];
                    if ($kategorisiz !== []) {
                        $bolumler[] = ['kategori' => ['baslik' => 'Diğer'], 'urunler' => $kategorisiz];
                    }
                    if ($bolumler === []): ?>
                        <p class="text-sm font-bold text-slate-500 mt-5">Katalogda aktif ürün yok. Bu adımı atlayabilirsiniz.</p>
                    <?php else: ?>
                        <div class="space-y-5 mt-5">
                            <?php foreach ($bolumler as $bolum):
                                $urunler = $bolum['urunler'] ?? [];
                                if ($urunler === []) {
                                    continue;
                                }
                                $katAd = (string) ($bolum['kategori']['baslik'] ?? 'Ürünler');
                                ?>
                                <div>
                                    <p class="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2"><?= htmlspecialchars($katAd, ENT_QUOTES, 'UTF-8') ?></p>
                                    <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                        <?php foreach ($urunler as $u):
                                            $uid = (int) ($u['id'] ?? 0);
                                            $img = gmMarketImageUrl($u['resim'] ?? '');
                                            $fiyat = (float) ($u['fiyat'] ?? 0);
                                            ?>
                                            <article class="ike-mkt-card">
                                                <div class="ike-mkt-img">
                                                    <?php if ($img !== ''): ?>
                                                        <img src="<?= htmlspecialchars($img, ENT_QUOTES, 'UTF-8') ?>" alt="" loading="lazy">
                                                    <?php else: ?>
                                                        <i data-lucide="package" class="w-8 h-8 text-slate-300"></i>
                                                    <?php endif; ?>
                                                </div>
                                                <div class="p-3 flex flex-col gap-2 flex-1">
                                                    <p class="text-[12px] font-black text-slate-900 leading-snug line-clamp-2"><?= htmlspecialchars((string) ($u['ad'] ?? ''), ENT_QUOTES, 'UTF-8') ?></p>
                                                    <div class="mt-auto flex items-center justify-between gap-2">
                                                        <p class="text-sm font-black text-indigo-700 tabular-nums"><?= number_format($fiyat, 0, ',', '.') ?> ₺</p>
                                                        <div class="inline-flex items-center gap-1">
                                                            <button type="button" class="ike-mkt-dec w-7 h-7 rounded-lg border border-slate-200 text-slate-500 font-black" data-id="<?= $uid ?>">−</button>
                                                            <span class="ike-mkt-qty w-6 text-center text-[11px] font-black tabular-nums" data-qty-for="<?= $uid ?>">0</span>
                                                            <button type="button" class="ike-mkt-add w-7 h-7 rounded-lg bg-slate-900 text-white font-black" data-id="<?= $uid ?>">+</button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </article>
                                        <?php endforeach; ?>
                                    </div>
                                </div>
                            <?php endforeach; ?>
                        </div>
                    <?php endif; ?>

                    <div class="ike-nav">
                        <button type="button" class="ike-prev inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-black hover:bg-slate-50">
                            <i data-lucide="arrow-left" class="w-4 h-4"></i> Geri
                        </button>
                        <button type="button" class="ike-next inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700">
                            Devam · Onay <i data-lucide="arrow-right" class="w-4 h-4"></i>
                        </button>
                    </div>
                </section>

                <!-- ADIM 6 · ONAY -->
                <section class="ike-panel ike-panel-step p-5 sm:p-6" data-step="6">
                    <p class="ike-section-kicker">Adım 06</p>
                    <h2 class="ike-section-title mt-1">Kontrol &amp; onay</h2>
                    <p class="ike-section-desc">Bilgileri kontrol edin. Sepette ürün varsa kayıt sonrası sanal POS ödeme ekranı açılır.</p>

                    <div class="rounded-2xl border border-slate-200 bg-slate-50 p-4 mt-5 space-y-3" id="ikeReviewBox">
                        <div class="ike-summary-row"><span>Yetkili</span><strong data-rev="ad_soyad">—</strong></div>
                        <div class="ike-summary-row"><span>E-posta</span><strong data-rev="isletme_email">—</strong></div>
                        <div class="ike-summary-row"><span>Telefon</span><strong data-rev="telefon">—</strong></div>
                        <div class="ike-summary-row"><span>İşletme</span><strong data-rev="isletme_adi">—</strong></div>
                        <div class="ike-summary-row"><span>Menü linki</span><strong data-rev="subdomain_slug">—</strong></div>
                        <div class="ike-summary-row"><span>Paket</span><strong data-rev="paket"><?= $selPaket > 0 ? '—' : 'Seçilmedi' ?></strong></div>
                        <div class="ike-summary-row"><span>Fatura tipi</span><strong data-rev="fatura_tipi">—</strong></div>
                        <div class="ike-summary-row"><span>Ünvan</span><strong data-rev="unvan">—</strong></div>
                        <div class="ike-summary-row"><span>Adres</span><strong data-rev="adres_full">—</strong></div>
                        <div class="ike-summary-row"><span>Market sepeti</span><strong data-rev="market" class="text-indigo-700">Ürün yok</strong></div>
                    </div>

                    <div class="space-y-3 mt-5">
                        <label class="ike-checkline">
                            <input type="checkbox" name="onay_kvkk" value="1" class="mt-1 rounded border-slate-300 text-indigo-600" required <?= !empty($old['onay_kvkk']) ? 'checked' : '' ?>>
                            <span class="text-xs font-bold text-slate-600 leading-relaxed">
                                Müşteri adına
                                <a href="<?= htmlspecialchars($belgeBase, ENT_QUOTES, 'UTF-8') ?>/kvkk.php" target="_blank" rel="noopener" class="text-indigo-600 underline underline-offset-2">KVKK Aydınlatma Metni</a>
                                bilgilendirmesini yaptım / onayını aldım.
                            </span>
                        </label>
                        <label class="ike-checkline">
                            <input type="checkbox" name="onay_sozlesme" value="1" class="mt-1 rounded border-slate-300 text-indigo-600" required <?= !empty($old['onay_sozlesme']) ? 'checked' : '' ?>>
                            <span class="text-xs font-bold text-slate-600 leading-relaxed">
                                <a href="<?= htmlspecialchars($belgeBase, ENT_QUOTES, 'UTF-8') ?>/sozlesme.php" target="_blank" rel="noopener" class="text-indigo-600 underline underline-offset-2">Mesafeli Satış Sözleşmesi</a>
                                bilgilendirmesini yaptım / onayını aldım.
                            </span>
                        </label>
                        <p class="ike-field-error" data-err-for="onay">Her iki onay da zorunludur</p>
                    </div>

                    <div class="rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 mt-4 text-[11px] font-bold text-amber-900 leading-relaxed" id="ikeSubmitHint">
                        Kayıt sonrası müşteriye kullanıcı adı ve şifreyi iletin. Deneme 10 gündür.
                    </div>

                    <div class="ike-nav">
                        <button type="button" class="ike-prev inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-black hover:bg-slate-50">
                            <i data-lucide="arrow-left" class="w-4 h-4"></i> Geri
                        </button>
                        <button type="submit" id="ikeSubmit" class="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-indigo-600 text-white text-sm font-black hover:bg-indigo-700 shadow-lg shadow-indigo-600/20">
                            <i data-lucide="store" class="w-4 h-4"></i> <span id="ikeSubmitLabel">İşletmeyi kaydet</span>
                        </button>
                    </div>
                </section>
            </div>

            <!-- SAĞ ÖZET -->
            <aside class="ike-summary ike-panel p-5 space-y-4 hidden xl:block">
                <div>
                    <p class="text-[10px] font-black uppercase tracking-widest text-slate-400">Canlı özet</p>
                    <h3 class="text-sm font-black text-slate-900 mt-1">Kayıt kartı</h3>
                </div>
                <div class="space-y-2.5">
                    <div class="ike-summary-row"><span>Yetkili</span><strong id="sumAd">—</strong></div>
                    <div class="ike-summary-row"><span>İşletme</span><strong id="sumIsletme">—</strong></div>
                    <div class="ike-summary-row"><span>Menü</span><strong id="sumMenu" class="text-indigo-700">—</strong></div>
                    <div class="ike-summary-row"><span>Paket</span><strong id="sumPaket">Seçilmedi</strong></div>
                    <div class="ike-summary-row"><span>Market sepeti</span><strong id="sumMarket" class="text-indigo-700">—</strong></div>
                    <div class="ike-summary-row"><span>İl / İlçe</span><strong id="sumSehir">—</strong></div>
                </div>
                <div class="rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white p-4">
                    <p class="text-[10px] font-black uppercase tracking-widest text-indigo-100">Bayi notu</p>
                    <p class="text-xs font-semibold mt-2 leading-relaxed text-indigo-50">
                        Donanım eklerseniz kayıt bitince <strong class="text-white">sanal POS</strong> ile ödersiniz.
                    </p>
                </div>
            </aside>
        </form>
    <?php endif; ?>
</div>

<script>
window.IKE = {
    baseDomain: <?= json_encode($baseDomain, JSON_UNESCAPED_UNICODE) ?>,
    paketler: <?= json_encode($paketJs, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>,
    urunler: <?= json_encode($marketUrunlerJs ?? [], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>,
    adaylar: <?= json_encode($adaylarJs ?? [], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>,
    oldIl: <?= json_encode((string) ($old['il'] ?? ''), JSON_UNESCAPED_UNICODE) ?>,
    oldIlce: <?= json_encode((string) ($old['ilce'] ?? ''), JSON_UNESCAPED_UNICODE) ?>
};

(function () {
    var form = document.getElementById('ikeForm');
    if (!form) return;

    var step = 1;
    var total = 6;
    var slugTouched = !!(document.getElementById('subdomain_slug') && document.getElementById('subdomain_slug').value);
    var iller = [];
    var sepet = {};
    var urunler = window.IKE.urunler || {};

    try {
        var oldSepet = JSON.parse(document.getElementById('sepet_json') ? document.getElementById('sepet_json').value : '[]');
        if (Array.isArray(oldSepet)) {
            oldSepet.forEach(function (r) {
                if (r && r.id && r.adet > 0) sepet[String(r.id)] = parseInt(r.adet, 10);
            });
        }
    } catch (e) {}

    function $(sel, root) { return (root || document).querySelector(sel); }
    function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

    function fmt(n) {
        return (Math.round(n * 100) / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function slugify(v) {
        return String(v || '')
            .toLowerCase()
            .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u')
            .replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
            .replace(/[^a-z0-9-]+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '');
    }

    function sepetRows() {
        var rows = [];
        var ara = 0;
        var adetToplam = 0;
        Object.keys(sepet).forEach(function (id) {
            var adet = sepet[id];
            var u = urunler[id];
            if (!u || adet <= 0) return;
            ara += u.fiyat * adet;
            adetToplam += adet;
            rows.push({ id: parseInt(id, 10), adet: adet, type: 'hardware' });
        });
        var kargo = ara > 0 && ara < 500 ? 50 : 0;
        return { rows: rows, ara: ara, kargo: kargo, toplam: ara + kargo, adet: adetToplam };
    }

    function renderSepet() {
        var info = sepetRows();
        var jsonEl = document.getElementById('sepet_json');
        if (jsonEl) jsonEl.value = JSON.stringify(info.rows);
        $all('[data-qty-for]').forEach(function (el) {
            var id = el.getAttribute('data-qty-for');
            el.textContent = String(sepet[id] || 0);
        });
        var adetEl = document.getElementById('ikeSepetAdet');
        var tutarEl = document.getElementById('ikeSepetTutar');
        var kargoEl = document.getElementById('ikeSepetKargo');
        if (adetEl) adetEl.textContent = info.adet + ' ürün';
        if (tutarEl) tutarEl.textContent = fmt(info.toplam) + ' ₺';
        if (kargoEl) kargoEl.textContent = info.kargo > 0 ? (' (kargo +' + fmt(info.kargo) + ' ₺)') : (info.ara > 0 ? ' · kargo ücretsiz' : '');
        var sumM = document.getElementById('sumMarket');
        if (sumM) sumM.textContent = info.adet > 0 ? (info.adet + ' ürün · ' + fmt(info.toplam) + ' ₺') : 'Ürün yok';
        var hint = document.getElementById('ikeSubmitHint');
        var label = document.getElementById('ikeSubmitLabel');
        if (info.adet > 0) {
            if (hint) hint.textContent = 'Kayıt oluşturulacak, ardından sanal POS ile ' + fmt(info.toplam) + ' ₺ donanım ödemesi alınacak.';
            if (label) label.textContent = 'Kaydet ve karta geç';
        } else {
            if (hint) hint.textContent = 'Kayıt sonrası müşteriye kullanıcı adı ve şifreyi iletin. Deneme 10 gündür.';
            if (label) label.textContent = 'İşletmeyi kaydet';
        }
        updateSummary();
    }

    function setStep(n) {
        step = Math.max(1, Math.min(total, n));
        $all('.ike-panel-step').forEach(function (p) {
            p.classList.toggle('is-active', parseInt(p.getAttribute('data-step'), 10) === step);
        });
        $all('.ike-step').forEach(function (btn) {
            var g = parseInt(btn.getAttribute('data-goto'), 10);
            btn.classList.toggle('is-active', g === step);
            btn.classList.toggle('is-done', g < step);
        });
        var fill = $('#ikeProgressFill');
        var label = $('#ikeStepLabel');
        if (fill) fill.style.width = ((step / total) * 100) + '%';
        if (label) label.textContent = 'Adım ' + step + ' / ' + total;
        if (step === 6) refreshReview();
        updateSummary();
        if (window.lucide && lucide.createIcons) lucide.createIcons();
        window.scrollTo({ top: form.offsetTop - 80, behavior: 'smooth' });
    }

    function showErr(name, on) {
        var el = document.querySelector('[data-err-for="' + name + '"]');
        if (el) el.classList.toggle('is-on', !!on);
        var field = form.elements[name];
        if (field && field.classList) field.classList.toggle('is-invalid', !!on);
        if (name === 'il' || name === 'ilce') {
            var sel = document.getElementById(name === 'il' ? 'il_select' : 'ilce_select');
            if (sel) sel.classList.toggle('is-invalid', !!on);
        }
    }

    function validateStep(n) {
        var ok = true;
        function need(name, cond) {
            showErr(name, !cond);
            if (!cond) ok = false;
        }
        if (n === 1) {
            need('ad_soyad', ($('#ad_soyad').value || '').trim().length >= 2);
            var email = ($('#isletme_email').value || '').trim();
            need('isletme_email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
            var tel = ($('#telefon').value || '').replace(/\D+/g, '');
            need('telefon', tel.length >= 10 && tel.length <= 11);
        }
        if (n === 2) {
            need('isletme_adi', ($('#isletme_adi').value || '').trim().length >= 2);
            var slug = ($('#subdomain_slug').value || '').trim();
            need('subdomain_slug', /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 2);
        }
        if (n === 3) {
            need('paket_id', !!form.querySelector('input[name="paket_id"]:checked'));
        }
        if (n === 4) {
            need('unvan', ($('#unvan').value || '').trim().length >= 2);
            var tip = (form.querySelector('input[name="fatura_tipi"]:checked') || {}).value || 'bireysel';
            if (tip === 'bireysel') {
                need('tc_no', (($('#tc_no').value || '').replace(/\D+/g, '')).length === 11);
            } else {
                need('vergi_no', ($('#vergi_no').value || '').trim().length >= 5);
                need('vergi_dairesi', ($('#vergi_dairesi').value || '').trim().length >= 2);
            }
            need('il', !!($('#il_select').value || '').trim());
            need('ilce', !!($('#ilce_select').value || '').trim());
            need('adres', ($('#adres').value || '').trim().length >= 5);
        }
        if (n === 5) {
            // Market opsiyonel
        }
        if (n === 6) {
            var kvkk = form.querySelector('input[name="onay_kvkk"]');
            var soz = form.querySelector('input[name="onay_sozlesme"]');
            need('onay', kvkk && kvkk.checked && soz && soz.checked);
        }
        return ok;
    }

    function selectedPaket() {
        var r = form.querySelector('input[name="paket_id"]:checked');
        if (!r) return null;
        return (window.IKE.paketler || {})[r.value] || null;
    }

    function updateSummary() {
        var slug = ($('#subdomain_slug').value || '').trim();
        var menu = slug ? ('https://' + slug + '.' + window.IKE.baseDomain) : '—';
        var pkt = selectedPaket();
        var set = function (id, val) { var el = document.getElementById(id); if (el) el.textContent = val || '—'; };
        set('sumAd', ($('#ad_soyad').value || '').trim());
        set('sumIsletme', ($('#isletme_adi').value || '').trim());
        set('sumMenu', menu);
        set('sumPaket', pkt ? (pkt.ad + ' · ' + Math.round(pkt.fiyat).toLocaleString('tr-TR') + ' ₺') : 'Seçilmedi');
        var il = ($('#il_select').value || '').trim();
        var ilce = ($('#ilce_select').value || '').trim();
        set('sumSehir', (il && ilce) ? (il + ' / ' + ilce) : (il || '—'));
        var preview = document.getElementById('ikePreviewMenu');
        var hint = document.getElementById('ikeMenuPreview');
        if (preview) preview.textContent = menu;
        if (hint) hint.textContent = 'Menü: ' + menu;
        var kAdi = document.getElementById('kullanici_adi');
        if (kAdi) kAdi.value = slug;
        var info = sepetRows();
        set('sumMarket', info.adet > 0 ? (info.adet + ' ürün · ' + fmt(info.toplam) + ' ₺') : 'Ürün yok');
    }

    function refreshReview() {
        var info = sepetRows();
        var map = {
            ad_soyad: ($('#ad_soyad').value || '').trim(),
            isletme_email: ($('#isletme_email').value || '').trim(),
            telefon: ($('#telefon').value || '').trim(),
            isletme_adi: ($('#isletme_adi').value || '').trim(),
            subdomain_slug: ($('#subdomain_slug').value || '').trim() + '.' + window.IKE.baseDomain,
            paket: (function () { var p = selectedPaket(); return p ? p.ad : 'Seçilmedi'; })(),
            fatura_tipi: ((form.querySelector('input[name="fatura_tipi"]:checked') || {}).value === 'kurumsal') ? 'Kurumsal' : 'Bireysel',
            unvan: ($('#unvan').value || '').trim(),
            adres_full: [($('#il_select').value || ''), ($('#ilce_select').value || ''), ($('#adres').value || '')].filter(Boolean).join(' · '),
            market: info.adet > 0 ? (info.adet + ' ürün · ' + fmt(info.toplam) + ' ₺ (sanal POS)') : 'Ürün yok'
        };
        Object.keys(map).forEach(function (k) {
            $all('[data-rev="' + k + '"]').forEach(function (el) { el.textContent = map[k] || '—'; });
        });
    }

    function syncPaketCards() {
        $all('[data-paket-card]').forEach(function (card) {
            var on = !!(card.querySelector('input[name="paket_id"]:checked'));
            card.classList.toggle('ike-paket--on', on);
            var dot = card.querySelector('[data-paket-dot]');
            if (dot) {
                dot.className = 'w-5 h-5 rounded-full border-2 shrink-0 mt-0.5 ' + (on ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300');
            }
        });
        updateSummary();
    }

    function syncFatura() {
        var tip = (form.querySelector('input[name="fatura_tipi"]:checked') || {}).value || 'bireysel';
        $all('[data-fatura-card]').forEach(function (c) {
            c.classList.toggle('is-on', !!(c.querySelector('input:checked')));
        });
        var bireysel = document.getElementById('faturaBireysel');
        var kurumsal = document.getElementById('faturaKurumsal');
        if (bireysel) bireysel.classList.toggle('hidden', tip !== 'bireysel');
        if (kurumsal) {
            if (tip === 'kurumsal') {
                kurumsal.classList.remove('hidden');
                kurumsal.classList.add('contents');
            } else {
                kurumsal.classList.add('hidden');
                kurumsal.classList.remove('contents');
            }
        }
        var lbl = document.getElementById('lbl_unvan');
        if (lbl) lbl.innerHTML = (tip === 'kurumsal' ? 'Firma ünvanı' : 'Fatura ad soyad') + ' <span class="ike-req">*</span>';
    }

    function loadIlceler(ilId, preferIlce) {
        var sel = document.getElementById('ilce_select');
        if (!sel) return;
        sel.innerHTML = '';
        sel.appendChild(new Option('İlçe arayın veya seçin…', ''));
        if (!ilId) {
            sel.disabled = true;
            return;
        }
        sel.disabled = true;
        fetch('/api/turkiye-adres.php?action=districts&province_id=' + encodeURIComponent(ilId))
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (!res || !res.ok || !res.items) throw new Error('ilce');
                res.items.sort(function (a, b) { return a.name.localeCompare(b.name, 'tr-TR'); });
                res.items.forEach(function (ilce) {
                    sel.appendChild(new Option(ilce.name, ilce.name));
                });
                sel.disabled = false;
                if (preferIlce) {
                    var prefer = String(preferIlce);
                    var hit = '';
                    Array.prototype.forEach.call(sel.options, function (o) {
                        if (!hit && o.value && o.value.toLocaleLowerCase('tr-TR') === prefer.toLocaleLowerCase('tr-TR')) {
                            hit = o.value;
                        }
                    });
                    if (hit) sel.value = hit;
                    else sel.appendChild(new Option(preferIlce, preferIlce, true, true));
                }
                updateSummary();
            })
            .catch(function () {
                sel.disabled = false;
                var loading = document.getElementById('ikeIlLoading');
                if (loading) loading.textContent = 'İlçe listesi alınamadı — elle yazabilirsiniz.';
            });
    }

    function loadIller() {
        var sel = document.getElementById('il_select');
        var loading = document.getElementById('ikeIlLoading');
        fetch('/api/turkiye-adres.php?action=provinces')
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (!res || !res.ok || !res.items) throw new Error('il');
                iller = res.items.sort(function (a, b) { return a.name.localeCompare(b.name, 'tr-TR'); });
                var keepRaw = window.IKE.oldIl || sel.value || '';
                sel.innerHTML = '';
                sel.appendChild(new Option('İl arayın veya seçin…', ''));
                iller.forEach(function (il) {
                    sel.appendChild(new Option(il.name, il.name));
                });
                var keep = matchIlName(keepRaw) || keepRaw;
                if (keep) {
                    sel.value = keep;
                    if (sel.value !== keep) sel.appendChild(new Option(keep, keep, true, true));
                    var found = iller.find(function (p) { return p.name === keep; });
                    loadIlceler(found ? found.id : 0, window.IKE.oldIlce || '');
                }
                if (loading) loading.textContent = 'Türkiye adres veritabanından seçim yapın.';
            })
            .catch(function () {
                if (loading) loading.textContent = 'İller yüklenemedi — mevcut değeri kullanabilirsiniz.';
            });
    }

    $all('.ike-next').forEach(function (btn) {
        btn.addEventListener('click', function () {
            if (!validateStep(step)) return;
            setStep(step + 1);
        });
    });
    $all('.ike-prev').forEach(function (btn) {
        btn.addEventListener('click', function () { setStep(step - 1); });
    });
    $all('.ike-step').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var g = parseInt(btn.getAttribute('data-goto'), 10);
            if (g < step) { setStep(g); return; }
            for (var i = step; i < g; i++) {
                if (!validateStep(i)) { setStep(i); return; }
            }
            setStep(g);
        });
    });

    $all('[data-paket-radio]').forEach(function (r) {
        r.addEventListener('change', syncPaketCards);
    });
    $all('[data-fatura-tip]').forEach(function (r) {
        r.addEventListener('change', syncFatura);
    });

    function matchIlName(name) {
        var n = String(name || '').trim();
        if (!n) return '';
        var found = iller.find(function (p) {
            return String(p.name || '').toLocaleLowerCase('tr-TR') === n.toLocaleLowerCase('tr-TR');
        });
        return found ? found.name : n;
    }

    function setAdayHint(ad) {
        var hint = document.getElementById('ikeAdayHint');
        if (!hint) return;
        if (ad) {
            hint.textContent = ad + ' bilgilerinden dolduruldu. Eksik kalanı tamamlayın, yanlışsa düzeltin.';
            hint.classList.add('text-indigo-700');
        } else {
            hint.textContent = 'Yalnızca randevu, ziyaret, ilgilendi veya teklif aşamasındaki adaylar listelenir. Seçince bilgiler dolar.';
            hint.classList.remove('text-indigo-700');
        }
    }

    function applyAday(id, opts) {
        opts = opts || {};
        var data = (window.IKE.adaylar || {})[String(id)];
        if (!data) {
            setAdayHint('');
            return;
        }
        var setVal = function (fid, val) {
            var el = document.getElementById(fid);
            if (!el) return;
            if (val) el.value = val;
        };
        setVal('ad_soyad', data.yetkili);
        setVal('telefon', String(data.telefon || '').replace(/\D+/g, '').slice(0, 11));
        setVal('isletme_email', data.email);
        setVal('isletme_adi', data.isletme_adi);
        setVal('adres', data.adres);
        var unvan = document.getElementById('unvan');
        if (unvan && (opts.force || !(unvan.value || '').trim())) {
            unvan.value = data.yetkili || data.isletme_adi || '';
        }
        if (slugEl && data.isletme_adi && (opts.force || !slugTouched || !(slugEl.value || '').trim())) {
            slugEl.value = slugify(data.isletme_adi);
            slugTouched = !!(slugEl.value);
        }
        window.IKE.oldIl = data.il || '';
        window.IKE.oldIlce = data.ilce || '';
        var ilSel = document.getElementById('il_select');
        if (ilSel && iller.length) {
            var ilAd = matchIlName(data.il);
            if (ilAd) {
                ilSel.value = ilAd;
                if (ilSel.value !== ilAd) ilSel.appendChild(new Option(ilAd, ilAd, true, true));
                var found = iller.find(function (p) { return p.name === ilAd; });
                loadIlceler(found ? found.id : 0, data.ilce || '');
            }
        }
        setAdayHint(data.isletme_adi || 'Aday');
        updateSummary();
    }

    var isletmeAdi = document.getElementById('isletme_adi');
    var slugEl = document.getElementById('subdomain_slug');
    if (isletmeAdi) {
        isletmeAdi.addEventListener('input', function () {
            if (!slugTouched && slugEl) {
                slugEl.value = slugify(isletmeAdi.value);
                updateSummary();
            }
        });
    }
    if (slugEl) {
        slugEl.addEventListener('input', function () {
            slugTouched = true;
            this.value = slugify(this.value);
            updateSummary();
        });
    }
    var slugBtn = document.getElementById('ikeSlugFromName');
    if (slugBtn) {
        slugBtn.addEventListener('click', function () {
            if (!slugEl || !isletmeAdi) return;
            slugEl.value = slugify(isletmeAdi.value);
            slugTouched = true;
            updateSummary();
        });
    }

    var adaySel = document.getElementById('aday_id');
    if (adaySel) {
        adaySel.addEventListener('change', function () {
            var id = parseInt(this.value, 10) || 0;
            if (id > 0) applyAday(id, { force: true });
            else setAdayHint('');
        });
        if ((parseInt(adaySel.value, 10) || 0) > 0) {
            var pre = (window.IKE.adaylar || {})[String(adaySel.value)] || {};
            setAdayHint(pre.isletme_adi || 'Aday');
        }
    }
    if (isletmeAdi && slugEl && (isletmeAdi.value || '').trim() && !(slugEl.value || '').trim()) {
        slugEl.value = slugify(isletmeAdi.value);
        slugTouched = true;
    }

    var tel = document.getElementById('telefon');
    if (tel) {
        tel.addEventListener('input', function () {
            var d = this.value.replace(/\D+/g, '').slice(0, 11);
            this.value = d;
        });
    }
    var tc = document.getElementById('tc_no');
    if (tc) {
        tc.addEventListener('input', function () {
            this.value = this.value.replace(/\D+/g, '').slice(0, 11);
        });
    }

    var ilSel = document.getElementById('il_select');
    if (ilSel) {
        ilSel.addEventListener('change', function () {
            var name = this.value;
            var found = iller.find(function (p) { return p.name === name; });
            loadIlceler(found ? found.id : 0, '');
            updateSummary();
        });
    }
    var ilceSel = document.getElementById('ilce_select');
    if (ilceSel) ilceSel.addEventListener('change', updateSummary);

    ['ad_soyad', 'isletme_email', 'unvan', 'adres'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.addEventListener('input', updateSummary);
    });

    // unvan autofill from ad_soyad once
    var ad = document.getElementById('ad_soyad');
    var unvan = document.getElementById('unvan');
    if (ad && unvan && !unvan.value) {
        ad.addEventListener('blur', function () {
            if (!unvan.value.trim()) unvan.value = ad.value.trim();
            updateSummary();
        });
    }

    form.addEventListener('submit', function (e) {
        renderSepet();
        for (var i = 1; i <= total; i++) {
            if (!validateStep(i)) {
                e.preventDefault();
                setStep(i);
                return;
            }
        }
        var btn = document.getElementById('ikeSubmit');
        if (btn) {
            btn.disabled = true;
            var info = sepetRows();
            btn.innerHTML = '<span class="inline-flex items-center gap-2">' + (info.adet > 0 ? 'Kaydediliyor, ödeme…' : 'Kaydediliyor…') + '</span>';
        }
    });

    $all('.ike-mkt-add').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var id = String(btn.getAttribute('data-id') || '');
            if (!urunler[id]) return;
            sepet[id] = Math.min(99, (sepet[id] || 0) + 1);
            renderSepet();
        });
    });
    $all('.ike-mkt-dec').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var id = String(btn.getAttribute('data-id') || '');
            sepet[id] = Math.max(0, (sepet[id] || 0) - 1);
            if (sepet[id] === 0) delete sepet[id];
            renderSepet();
        });
    });
    var temizle = document.getElementById('ikeSepetTemizle');
    if (temizle) {
        temizle.addEventListener('click', function () {
            sepet = {};
            renderSepet();
        });
    }

    syncPaketCards();
    syncFatura();
    loadIller();
    renderSepet();
    updateSummary();
    setStep(1);
})();
</script>
