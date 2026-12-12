<?php
declare(strict_types=1);

session_start();
if (isset($_SESSION['bayi_id'])) {
    header('Location: index');
    exit;
}

require_once __DIR__ . '/inc/csrf.php';
require_once dirname(__DIR__) . '/inc/referans-kod-helper.php';
require_once __DIR__ . '/../panel/app/includes/genel-ayarlar-helper.php';

$durum = (string) ($_GET['durum'] ?? '');

$onDoldurDavet = '';
if (!empty($_GET['ref'])) {
    $onDoldurDavet = gmReferansKodNormalize((string) $_GET['ref']);
}

$durumMesajlari = [
    'eksik' => 'Zorunlu alanları doldurun.',
    'onay' => 'KVKK ve Bayi Sözleşmesi onayı zorunludur.',
    'email' => 'Geçerli bir e-posta adresi girin.',
    'kadi' => 'Bu kullanıcı adı zaten kullanılıyor.',
    'email_dolu' => 'Bu e-posta adresi kayıtlı.',
    'kod' => 'Davet kodu kullanılamıyor. Farklı bir kod deneyin.',
    'csrf' => 'Güvenlik doğrulaması başarısız. Sayfayı yenileyip tekrar deneyin.',
    'hata' => 'Kayıt sırasında bir hata oluştu. Lütfen tekrar deneyin.',
];

$auth_meta_title = 'Bayi Başvurusu';
$auth_mode = 'kayit';
$auth_alt_href = 'login';
$auth_alt_prefix = 'Zaten hesabınız var mı?';
$auth_alt_label = 'Giriş yapın';

require __DIR__ . '/inc/auth-shell-start.php';
?>

                <div class="auth-mobile-hero">
                    <h2 class="auth-mobile-hero__title">Bayi başvurunuzu başlatın</h2>
                    <p class="auth-mobile-hero__lead">Başvuru → Görüşme → Belge yükleme → Panel erişimi</p>
                </div>

                <div class="auth-mobile-trust">
                    <span class="auth-trust-pill"><i data-lucide="file-check-2" class="w-3.5 h-3.5 text-indigo-500"></i> Ön onay süreci</span>
                    <span class="auth-trust-pill"><i data-lucide="mail-check" class="w-3.5 h-3.5 text-emerald-500"></i> E-posta bilgilendirme</span>
                    <span class="auth-trust-pill"><i data-lucide="badge-check" class="w-3.5 h-3.5 text-violet-500"></i> Resmi sözleşme</span>
                </div>

                <div class="auth-form-head">
                    <span class="auth-form-head__eyebrow"><i data-lucide="user-plus" class="w-3.5 h-3.5"></i> Bayi başvurusu</span>
                    <h1 class="auth-form-head__title">Bayi ağına başvurun</h1>
                    <p class="auth-form-head__lead">Formu eksiksiz doldurun. Ekibimiz sizinle görüştükten sonra belge yükleme adımına geçebilirsiniz.</p>
                </div>

                <?php if ($durum !== ''): ?>
                <div class="auth-alert auth-alert--error">
                    <i data-lucide="alert-circle" class="w-5 h-5 shrink-0"></i>
                    <span><?= htmlspecialchars($durumMesajlari[$durum] ?? 'Bir hata oluştu.', ENT_QUOTES, 'UTF-8') ?></span>
                </div>
                <?php endif; ?>

                <div class="auth-steps" aria-label="Başvuru süreci">
                    <div class="auth-step auth-step--active">
                        <div class="auth-step__num">1</div>
                        <div class="auth-step__label">Başvuru</div>
                    </div>
                    <div class="auth-step">
                        <div class="auth-step__num">2</div>
                        <div class="auth-step__label">Görüşme</div>
                    </div>
                    <div class="auth-step">
                        <div class="auth-step__num">3</div>
                        <div class="auth-step__label">Belge</div>
                    </div>
                    <div class="auth-step">
                        <div class="auth-step__num">4</div>
                        <div class="auth-step__label">Panel</div>
                    </div>
                </div>

                <div class="auth-card">
                    <div class="auth-card__accent" aria-hidden="true"></div>
                    <div class="auth-card__body">
                        <form action="kayit-islem.php" method="POST" id="bayiKayitForm">
                            <?= gmBayiCsrfField() ?>
                            <input type="hidden" name="bayi_kayit" value="1">

                            <div class="auth-info-box">
                                <span class="text-indigo-600 mt-0.5"><i data-lucide="route" class="w-4 h-4"></i></span>
                                <div>
                                    <p class="auth-info-box__title">Başvuru sonrası süreç</p>
                                    <p class="auth-info-box__text">Ön onay verildiğinde panele giriş yapıp şirket tipinize göre gerekli belgeleri yükleyebilirsiniz.</p>
                                </div>
                            </div>

                            <div class="auth-section" style="padding-top:0;margin-top:0;border-top:none;">
                                <div class="auth-section__head">
                                    <span class="auth-section__step">1</span>
                                    <span>
                                        <span class="auth-section__title block">Şirket bilgileri</span>
                                        <span class="auth-section__desc">Şirket tipinizi seçin</span>
                                    </span>
                                </div>
                                <div class="auth-field">
                                    <label for="sirket_tipi" class="auth-label">Şirket tipi</label>
                                    <select name="sirket_tipi" id="sirket_tipi" required class="auth-select">
                                        <option value="">Seçin</option>
                                        <option value="ltd_as">LTD / AŞ</option>
                                        <option value="sahis">Şahıs şirketi</option>
                                        <option value="sirketsiz">Şirketsiz</option>
                                    </select>
                                    <p class="auth-help">Belge listesi, ön onay sonrası panelde gösterilecektir.</p>
                                </div>
                            </div>

                            <div class="auth-section">
                                <div class="auth-section__head">
                                    <span class="auth-section__step">2</span>
                                    <span>
                                        <span class="auth-section__title block">Kişisel bilgiler</span>
                                        <span class="auth-section__desc">Yetkili kişi ve iletişim bilgileri</span>
                                    </span>
                                </div>
                                <div class="auth-grid-2">
                                    <div class="auth-field">
                                        <label for="ad_soyad" class="auth-label">Ad soyad</label>
                                        <div class="auth-input-wrap">
                                            <span class="auth-input-icon"><i data-lucide="user" class="w-4 h-4"></i></span>
                                            <input type="text" name="ad_soyad" id="ad_soyad" required class="auth-input" placeholder="Ad Soyad">
                                        </div>
                                    </div>
                                    <div class="auth-field">
                                        <label for="kullanici_adi" class="auth-label">Kullanıcı adı</label>
                                        <div class="auth-input-wrap">
                                            <span class="auth-input-icon"><i data-lucide="at-sign" class="w-4 h-4"></i></span>
                                            <input type="text" name="kullanici_adi" id="kullanici_adi" required pattern="[a-zA-Z0-9_]+" class="auth-input" placeholder="bayi_kullanici">
                                        </div>
                                        <p class="auth-help">Sadece harf, rakam ve alt çizgi kullanın.</p>
                                    </div>
                                    <div class="auth-field">
                                        <label for="email" class="auth-label">E-posta</label>
                                        <div class="auth-input-wrap">
                                            <span class="auth-input-icon"><i data-lucide="mail" class="w-4 h-4"></i></span>
                                            <input type="email" name="email" id="email" required class="auth-input" placeholder="ornek@mail.com">
                                        </div>
                                    </div>
                                    <div class="auth-field">
                                        <label for="telefon" class="auth-label">Telefon</label>
                                        <div class="auth-input-wrap">
                                            <span class="auth-input-icon"><i data-lucide="phone" class="w-4 h-4"></i></span>
                                            <input type="text" name="telefon" id="telefon" required class="auth-input" placeholder="05xx xxx xx xx">
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div class="auth-section">
                                <div class="auth-section__head">
                                    <span class="auth-section__step">3</span>
                                    <span>
                                        <span class="auth-section__title block">Hesap güvenliği</span>
                                        <span class="auth-section__desc">Şifre ve davet kodu</span>
                                    </span>
                                </div>
                                <div class="auth-grid-2">
                                    <div class="auth-field">
                                        <label for="sifre" class="auth-label">Şifre</label>
                                        <div class="auth-input-wrap">
                                            <span class="auth-input-icon"><i data-lucide="lock" class="w-4 h-4"></i></span>
                                            <input type="password" name="sifre" id="sifre" required minlength="6" class="auth-input" placeholder="En az 6 karakter" style="padding-right: 48px;">
                                            <button type="button" class="auth-input-toggle" id="toggleKayitPass" aria-label="Şifreyi göster">
                                                <i data-lucide="eye" class="w-4 h-4"></i>
                                            </button>
                                        </div>
                                    </div>
                                    <div class="auth-field">
                                        <label for="davet_kodu" class="auth-label">Davet kodunuz <span class="normal-case tracking-normal text-slate-400">(opsiyonel)</span></label>
                                        <div class="auth-input-wrap">
                                            <span class="auth-input-icon"><i data-lucide="ticket" class="w-4 h-4"></i></span>
                                            <input type="text" name="davet_kodu" id="davet_kodu"
                                                value="<?= htmlspecialchars($onDoldurDavet, ENT_QUOTES, 'UTF-8') ?>"
                                                placeholder="Boş bırakılırsa otomatik"
                                                class="auth-input uppercase tracking-widest">
                                        </div>
                                        <p class="auth-help">Referans kodunuz varsa girin; yoksa sizin için otomatik oluşturulur.</p>
                                    </div>
                                </div>
                            </div>

                            <div class="auth-section">
                                <div class="auth-section__head">
                                    <span class="auth-section__step">4</span>
                                    <span>
                                        <span class="auth-section__title block">Yasal onaylar</span>
                                        <span class="auth-section__desc">Metinleri okuyup onaylayın</span>
                                    </span>
                                </div>
                                <div class="space-y-3">
                                    <div class="auth-consent" id="kvkk_trigger" role="button" tabindex="0">
                                        <input type="checkbox" name="onay_kvkk" id="chk_kvkk" value="1" class="hidden">
                                        <span class="auth-consent__box" id="ui_chk_kvkk"><i data-lucide="check" class="w-3.5 h-3.5 hidden"></i></span>
                                        <p class="auth-consent__text">
                                            <strong>KVKK Aydınlatma Metni</strong>'ni okudum, kişisel verilerimin işlenmesini kabul ediyorum.
                                        </p>
                                    </div>
                                    <div class="auth-consent" id="sozlesme_trigger" role="button" tabindex="0">
                                        <input type="checkbox" name="onay_sozlesme" id="chk_sozlesme" value="1" class="hidden">
                                        <span class="auth-consent__box" id="ui_chk_sozlesme"><i data-lucide="check" class="w-3.5 h-3.5 hidden"></i></span>
                                        <p class="auth-consent__text">
                                            <strong>Bağımsız Bayi ve Satış Temsilciliği Sözleşmesi</strong>'ni okudum ve onaylıyorum.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <button type="submit" id="btnKayit" disabled class="auth-btn mt-5">
                                <span>Başvuruyu gönder</span>
                                <i data-lucide="send" class="w-4 h-4"></i>
                            </button>
                        </form>
                    </div>
                </div>

                <dialog id="modalKVKK" class="auth-modal">
                    <div class="auth-modal__head">
                        <h3 class="auth-modal__title">KVKK Aydınlatma Metni</h3>
                        <button type="button" class="auth-modal__close" onclick="document.getElementById('modalKVKK').close()" aria-label="Kapat">
                            <i data-lucide="x" class="w-4 h-4"></i>
                        </button>
                    </div>
                    <div id="kvkkBody" class="auth-modal__body">
                        <?php include dirname(__DIR__) . '/belge/kvkk.php'; ?>
                    </div>
                    <div class="auth-modal__foot">
                        <p class="auth-modal__hint" id="kvkkUyarisi">Lütfen metni sonuna kadar okuyun.</p>
                        <button type="button" id="btnKvkkOnay" disabled class="auth-modal__btn">Okudum, kabul ediyorum</button>
                    </div>
                </dialog>

                <dialog id="modalSozlesme" class="auth-modal">
                    <div class="auth-modal__head auth-modal__head--indigo">
                        <h3 class="auth-modal__title">Bayi Sözleşmesi</h3>
                        <button type="button" class="auth-modal__close" onclick="document.getElementById('modalSozlesme').close()" aria-label="Kapat">
                            <i data-lucide="x" class="w-4 h-4"></i>
                        </button>
                    </div>
                    <div id="sozlesmeBody" class="auth-modal__body">
                        <?php include dirname(__DIR__) . '/belge/bayi-sozlesme.php'; ?>
                    </div>
                    <div class="auth-modal__foot">
                        <p class="auth-modal__hint" id="sozlesmeUyarisi">Lütfen metni sonuna kadar okuyun.</p>
                        <button type="button" id="btnSozlesmeOnay" disabled class="auth-modal__btn">Okudum, onaylıyorum</button>
                    </div>
                </dialog>

<script>
(function() {
    const chkKvkk = document.getElementById('chk_kvkk');
    const chkSoz = document.getElementById('chk_sozlesme');
    const btnKayit = document.getElementById('btnKayit');
    const form = document.getElementById('bayiKayitForm');
    const passInput = document.getElementById('sifre');
    const toggleBtn = document.getElementById('toggleKayitPass');

    function guncelleBtn() {
        btnKayit.disabled = !(chkKvkk.checked && chkSoz.checked);
    }

    function isaretle(chk, uiId, triggerId) {
        chk.checked = true;
        const ui = document.getElementById(uiId);
        const trigger = document.getElementById(triggerId);
        if (ui) {
            ui.querySelectorAll('i, svg').forEach(function(el) {
                el.classList.remove('hidden');
            });
        }
        if (trigger) trigger.classList.add('is-checked');
        guncelleBtn();
    }

    function modalScrollSetup(bodyId, btnId, uyariId) {
        const body = document.getElementById(bodyId);
        const btn = document.getElementById(btnId);
        const uyari = document.getElementById(uyariId);
        if (!body || !btn) return function() {};

        function check() {
            const kalan = body.scrollHeight - body.clientHeight - body.scrollTop;
            const kaydirmaYok = body.scrollHeight <= body.clientHeight + 8;
            if (kaydirmaYok || kalan <= 48) {
                btn.disabled = false;
                btn.classList.add('is-ready');
                if (uyari) uyari.textContent = 'Teşekkürler, şimdi onaylayabilirsiniz.';
            }
        }

        body.addEventListener('scroll', check, { passive: true });
        return check;
    }

    const checkKvkkScroll = modalScrollSetup('kvkkBody', 'btnKvkkOnay', 'kvkkUyarisi');
    const checkSozScroll = modalScrollSetup('sozlesmeBody', 'btnSozlesmeOnay', 'sozlesmeUyarisi');

    function openConsentModal(dialog, checkFn) {
        if (!dialog || typeof dialog.showModal !== 'function') return;
        dialog.showModal();
        requestAnimationFrame(function() {
            checkFn();
            setTimeout(checkFn, 120);
        });
    }

    function bindTrigger(triggerId, dialogId, checkFn) {
        const trigger = document.getElementById(triggerId);
        const dialog = document.getElementById(dialogId);
        if (!trigger || !dialog) return;
        function open(e) {
            e.preventDefault();
            openConsentModal(dialog, checkFn);
        }
        trigger.addEventListener('click', open);
        trigger.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openConsentModal(dialog, checkFn);
            }
        });
    }

    bindTrigger('kvkk_trigger', 'modalKVKK', checkKvkkScroll);
    bindTrigger('sozlesme_trigger', 'modalSozlesme', checkSozScroll);

    document.getElementById('btnKvkkOnay').addEventListener('click', function() {
        document.getElementById('modalKVKK').close();
        isaretle(chkKvkk, 'ui_chk_kvkk', 'kvkk_trigger');
    });
    document.getElementById('btnSozlesmeOnay').addEventListener('click', function() {
        document.getElementById('modalSozlesme').close();
        isaretle(chkSoz, 'ui_chk_sozlesme', 'sozlesme_trigger');
    });

    form.addEventListener('submit', function(e) {
        if (!chkKvkk.checked || !chkSoz.checked) {
            e.preventDefault();
            alert('Devam etmek için KVKK ve Bayi Sözleşmesini onaylamalısınız.');
        }
    });

    if (toggleBtn && passInput) {
        toggleBtn.addEventListener('click', function() {
            const show = passInput.type === 'password';
            passInput.type = show ? 'text' : 'password';
            toggleBtn.innerHTML = show
                ? '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" x2="23" y1="1" y2="23"/></svg>'
                : '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
        });
    }

    guncelleBtn();
})();
</script>

<?php require __DIR__ . '/inc/auth-shell-end.php'; ?>