/**
 * Ürün detay galeri + kırpma + Ai Foto — web urun-duzenle birebir
 */
(function (window, document) {
  'use strict';

  function L() {
    return window.GmProLight || {};
  }
  function esc(s) {
    return L().esc ? L().esc(s) : String(s == null ? '' : s);
  }
  function posPost(path, fields, ms) {
    return L().posPost ? L().posPost(path, fields, ms) : Promise.reject(new Error('api_yok'));
  }

  function cropModalHtml() {
    return (
      '<div id="urunGorselCropModal" class="fixed inset-0 z-[10050] hidden" aria-hidden="true">' +
      '<div class="absolute inset-0 bg-slate-900/60" style="backdrop-filter:blur(4px)"></div>' +
      '<div class="flex items-center justify-center min-h-screen px-4 py-8">' +
      '<div class="relative bg-white rounded-[24px] shadow-2xl w-full max-w-2xl border border-slate-100 overflow-hidden">' +
      '<div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">' +
      '<div><h4 class="font-black text-slate-800">Görseli Kırp</h4>' +
      '<p class="text-xs text-slate-500 mt-0.5">Yakınlaştır, küçült ve istediğiniz alanı seçin</p></div>' +
      '<button type="button" id="urunGorselCropCloseBtn" class="w-8 h-8 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="p-4 bg-slate-900"><img id="urunGorselCropImage" src="" alt="Kırpılacak görsel" class="max-w-full block mx-auto" style="max-height:55vh"></div>' +
      '<div class="px-5 py-3 border-t border-slate-100 flex flex-wrap items-center gap-2">' +
      '<button type="button" id="urunGorselCropZoomIn" class="px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold" title="Yakınlaştır"><i class="fa-solid fa-magnifying-glass-plus"></i></button>' +
      '<button type="button" id="urunGorselCropZoomOut" class="px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold"><i class="fa-solid fa-magnifying-glass-minus"></i></button>' +
      '<button type="button" id="urunGorselCropRotateL" class="px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold"><i class="fa-solid fa-rotate-left"></i></button>' +
      '<button type="button" id="urunGorselCropRotateR" class="px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold"><i class="fa-solid fa-rotate-right"></i></button>' +
      '<button type="button" id="urunGorselCropReset" class="px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">Sıfırla</button>' +
      '<div class="flex-1"></div>' +
      '<button type="button" id="urunGorselCropCancelBtn" class="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 text-sm font-bold">Vazgeç</button>' +
      '<button type="button" id="urunGorselCropConfirmBtn" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold"><i class="fa-solid fa-crop-simple mr-1"></i> Kırp ve Yükle</button>' +
      '</div></div></div></div>'
    );
  }

  function aiModalHtml() {
    return (
      '<div id="pro-gorsel-modal" aria-hidden="true">' +
      '<div class="pro-gorsel-modal-card">' +
      '<div class="flex items-center justify-between mb-3">' +
      '<h3 class="text-lg font-black text-slate-900">Profesyonel görsel önizleme</h3>' +
      '<button type="button" id="pro-gorsel-modal-kapat" class="w-9 h-9 rounded-lg bg-slate-100 font-black text-slate-600">×</button></div>' +
      '<div class="pro-gorsel-modal-grid">' +
      '<div><p class="text-xs font-bold text-slate-500 uppercase mb-2">Mevcut</p><img id="pro-modal-kaynak" class="pro-gorsel-modal-img" alt=""></div>' +
      '<div><p class="text-xs font-bold text-violet-600 uppercase mb-2">AI önerisi</p><img id="pro-modal-oneri" class="pro-gorsel-modal-img" alt=""></div></div>' +
      '<div class="flex flex-wrap gap-2 mt-4">' +
      '<button type="button" id="pro-gorsel-onayla" class="px-5 py-3 rounded-xl bg-emerald-600 text-white text-sm font-black">Onayla ve uygula</button>' +
      '<button type="button" id="pro-gorsel-reddet" class="px-5 py-3 rounded-xl bg-white border border-red-200 text-red-700 text-sm font-black">Reddet</button>' +
      '</div></div></div>'
    );
  }

  function markup(urunId, opts) {
    opts = opts || {};
    var ai =
      opts.aiFoto
        ? '<div class="pro-gorsel-kutu" id="pro-gorsel-wrap" data-urun-id="' +
          esc(String(urunId)) +
          '">' +
          '<div class="pro-gorsel-ekstra"><label for="pro-gorsel-ekstra-detay">Ekstra talimatlar <span style="font-weight:600;color:#a78bfa">(isteğe bağlı)</span></label>' +
          '<textarea id="pro-gorsel-ekstra-detay" maxlength="500" rows="2" placeholder="Örn: arka plan koyu ahşap olsun, sıcak ışık, buzlu bardak ekle…"></textarea>' +
          '<span>Arka plan, ışık veya stil isteklerinizi yazabilirsiniz.</span></div>' +
          '<div class="pro-gorsel-referans"><label class="pro-gorsel-referans-toggle"><input type="checkbox" id="pro-gorsel-referans-aktif"> Başka ürün görselinden stil al</label>' +
          '<div id="pro-gorsel-referans-wrap" class="pro-gorsel-referans-wrap is-hidden">' +
          '<div id="pro-gorsel-referans-grid" class="pro-gorsel-referans-grid"></div>' +
          '<p id="pro-gorsel-referans-bos" class="pro-gorsel-referans-not hidden">Görselli başka ürün bulunamadı.</p>' +
          '<p class="pro-gorsel-referans-not">Seçtiğiniz ürünün görsel tarzı uygulanır; bu ürünün kendisi aynı kalır.</p></div></div>' +
          '<button type="button" id="pro-gorsel-baslat"><i class="fa-solid fa-wand-magic-sparkles"></i> Ai Foto ile Profesyonelleştir</button>' +
          '<p class="pro-gorsel-durum" id="pro-gorsel-durum" aria-live="polite"></p>' +
          '<p class="text-[.6rem] text-violet-700 font-bold text-center mt-1" id="pro-gorsel-kota"></p>' +
          '<p class="text-[.6rem] text-amber-700 text-center mt-1 leading-relaxed hidden" id="pro-gorsel-google-uyari"></p>' +
          '<p class="text-[.6rem] text-violet-600/80 text-center mt-1 leading-relaxed">Ai Foto arka planda çalışır; siteyi yormaz. Onayınızdan sonra uygulanır. <a href="#/urun-gorsel-pro" class="underline font-bold">Ai Foto sayfası</a></p></div>'
        : '';
    return (
      '<div id="image-preview" class="gorsel-preview-main is-empty" aria-live="polite">' +
      '<div class="gorsel-preview-empty"><i class="fa-solid fa-images"></i><span>Ana görsel yok</span></div></div>' +
      '<p class="gorsel-preview-hint">Büyük önizleme, galeride <strong>Ana</strong> olarak işaretlediğiniz görseldir.</p>' +
      '<div id="urun-galeri" class="mt-5 text-left" data-urun-id="' +
      esc(String(urunId)) +
      '"><div class="galeri-baslik"><span>Galeri</span><em id="galeri-sayac"></em></div>' +
      '<div id="galeri-list"></div>' +
      '<div id="galeri-dropzone" class="galeri-dropzone" role="button" tabindex="0" aria-label="Galeriye görsel ekle">' +
      '<i class="fa-solid fa-crop-simple"></i><strong>Görsel ekle / kırp</strong>' +
      '<span>Sürükle-bırak, tıkla veya Ctrl+V ile yapıştır</span></div>' +
      '<input type="file" id="galeri-upload" accept="image/*" multiple class="hidden">' +
      '<p id="galeri-upload-status" class="galeri-upload-status" aria-live="polite"></p></div>' +
      ai +
      cropModalHtml() +
      aiModalHtml()
    );
  }

  function init(urunId, opts) {
    opts = opts || {};
    urunId = Number(urunId) || 0;
    if (urunId <= 0) return;
    var wrap = document.getElementById('urun-galeri');
    if (!wrap) return;
    var list = document.getElementById('galeri-list');
    var dropzone = document.getElementById('galeri-dropzone');
    var fileInput = document.getElementById('galeri-upload');
    var statusEl = document.getElementById('galeri-upload-status');
    var sayacEl = document.getElementById('galeri-sayac');
    var preview = document.getElementById('image-preview');
    var eskiGorselInput = document.querySelector('input[name="eski_gorsel"]');
    var imgBase = opts.imgBase || '/img/urunler/default/';

    function galeriDurum(mesaj) {
      if (statusEl) statusEl.textContent = mesaj || '';
    }
    function galeriImgUrl(dosya) {
      if (!dosya) return '';
      var path = String(dosya);
      if (!/^https?:\/\//i.test(path) && path.charAt(0) !== '/') {
        path = imgBase + path.split('/').map(encodeURIComponent).join('/');
      }
      var api = window.GmLocalApi;
      if (api && typeof api.mediaUrl === 'function') return api.mediaUrl(path) || path;
      return path;
    }
    function syncAnaOnizleme(items) {
      var ana = (items || []).find(function (g) {
        return g.ana_gorsel;
      }) || (items || [])[0];
      var dosya = ana ? String(ana.dosya || '') : '';
      if (eskiGorselInput) eskiGorselInput.value = dosya;
      if (!preview) return;
      if (dosya) {
        preview.classList.remove('is-empty');
        preview.innerHTML =
          '<span class="gorsel-preview-badge">Ana görsel</span><img src="' +
          galeriImgUrl(dosya) +
          '" class="gorsel-preview-img" alt="">';
      } else {
        preview.classList.add('is-empty');
        preview.innerHTML =
          '<div class="gorsel-preview-empty"><i class="fa-solid fa-images"></i><span>Ana görsel yok</span></div>';
      }
    }
    function render(items) {
      var arr = items || [];
      if (sayacEl) sayacEl.textContent = arr.length ? arr.length + ' görsel' : '';
      list.innerHTML = '';
      arr.forEach(function (g) {
        var card = document.createElement('div');
        card.className = 'galeri-kart' + (g.ana_gorsel ? ' is-ana' : '');
        card.innerHTML =
          '<img src="' +
          galeriImgUrl(g.dosya) +
          '" alt="">' +
          (g.ana_gorsel ? '<span class="galeri-kart-ana">ANA</span>' : '') +
          '<div class="galeri-kart-actions">' +
          '<button type="button" data-ana="' +
          g.id +
          '">Ana yap</button>' +
          '<button type="button" data-sil="' +
          g.id +
          '">Sil</button></div>';
        list.appendChild(card);
      });
      syncAnaOnizleme(arr);
    }
    function yukle() {
      return posPost('/islem/urun-gorsel-islem.php', { islem: 'liste', urun_id: urunId }).then(function (d) {
        if (d && d.durum === 'tamam') {
          var items = d.gorseller || [];
          if (items.length === 0 && eskiGorselInput && eskiGorselInput.value) {
            syncAnaOnizleme([{ dosya: eskiGorselInput.value, ana_gorsel: 1 }]);
          } else {
            render(items);
          }
        }
        return d;
      });
    }
    window.gmUrunGaleriYenile = yukle;

    list.addEventListener('click', function (e) {
      var anaBtn = e.target.closest('[data-ana]');
      var silBtn = e.target.closest('[data-sil]');
      if (anaBtn) {
        galeriDurum('Ana görsel güncelleniyor…');
        posPost('/islem/urun-gorsel-islem.php', {
          islem: 'ana',
          urun_id: urunId,
          gorsel_id: anaBtn.getAttribute('data-ana'),
        }).then(function () {
          galeriDurum('');
          return yukle();
        });
      } else if (silBtn) {
        galeriDurum('Görsel siliniyor…');
        posPost('/islem/urun-gorsel-islem.php', {
          islem: 'sil',
          urun_id: urunId,
          gorsel_id: silBtn.getAttribute('data-sil'),
        }).then(function () {
          galeriDurum('');
          return yukle();
        });
      }
    });

    var cropModal = document.getElementById('urunGorselCropModal');
    var cropImg = document.getElementById('urunGorselCropImage');
    var gorselCropper = null;
    var cropResolve = null;
    var cropReject = null;

    function gorselCropperKapat() {
      if (gorselCropper) {
        try {
          gorselCropper.destroy();
        } catch (e) {}
        gorselCropper = null;
      }
      if (cropModal) {
        cropModal.classList.add('hidden');
        cropModal.setAttribute('aria-hidden', 'true');
      }
    }
    function gorselCropperIptal() {
      var rej = cropReject;
      cropResolve = null;
      cropReject = null;
      gorselCropperKapat();
      if (rej) rej(new Error('iptal'));
    }
    function canvasToBlob(canvas, type, quality) {
      return new Promise(function (resolve) {
        canvas.toBlob(function (b) {
          resolve(b);
        }, type, quality);
      });
    }
    function gorselDosyaKirp(file) {
      if (!window.Cropper || !cropModal || !cropImg) return Promise.resolve(file);
      return new Promise(function (resolve, reject) {
        cropResolve = resolve;
        cropReject = reject;
        var url = URL.createObjectURL(file);
        cropImg.onload = function () {
          URL.revokeObjectURL(url);
          cropModal.classList.remove('hidden');
          cropModal.setAttribute('aria-hidden', 'false');
          gorselCropper = new window.Cropper(cropImg, {
            aspectRatio: 1,
            viewMode: 1,
            autoCropArea: 1,
            background: false,
          });
        };
        cropImg.src = url;
      });
    }
    async function gorselCropperOnayla() {
      if (!gorselCropper || !cropResolve) return;
      var canvas = gorselCropper.getCroppedCanvas({
        width: 1200,
        height: 1200,
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high',
      });
      if (!canvas) return;
      var blob = await canvasToBlob(canvas, 'image/jpeg', 0.88);
      if (!blob) return;
      var file = new File([blob], 'urun-' + Date.now() + '.jpg', { type: 'image/jpeg' });
      var resolve = cropResolve;
      cropResolve = null;
      cropReject = null;
      gorselCropperKapat();
      resolve(file);
    }
    var closeBtn = document.getElementById('urunGorselCropCloseBtn');
    var cancelBtn = document.getElementById('urunGorselCropCancelBtn');
    var confirmBtn = document.getElementById('urunGorselCropConfirmBtn');
    if (closeBtn) closeBtn.addEventListener('click', gorselCropperIptal);
    if (cancelBtn) cancelBtn.addEventListener('click', gorselCropperIptal);
    if (confirmBtn) confirmBtn.addEventListener('click', gorselCropperOnayla);
    var zi = document.getElementById('urunGorselCropZoomIn');
    var zo = document.getElementById('urunGorselCropZoomOut');
    var rl = document.getElementById('urunGorselCropRotateL');
    var rr = document.getElementById('urunGorselCropRotateR');
    var rst = document.getElementById('urunGorselCropReset');
    if (zi) zi.addEventListener('click', function () { if (gorselCropper) gorselCropper.zoom(0.1); });
    if (zo) zo.addEventListener('click', function () { if (gorselCropper) gorselCropper.zoom(-0.1); });
    if (rl) rl.addEventListener('click', function () { if (gorselCropper) gorselCropper.rotate(-90); });
    if (rr) rr.addEventListener('click', function () { if (gorselCropper) gorselCropper.rotate(90); });
    if (rst) rst.addEventListener('click', function () { if (gorselCropper) gorselCropper.reset(); });

    async function tekDosyaYukle(file) {
      var uploadFile = file;
      try {
        uploadFile = await gorselDosyaKirp(file);
      } catch (err) {
        return false;
      }
      var dataUrl = await L().fileToDataUrl(uploadFile);
      var ext = (uploadFile.name.split('.').pop() || 'jpg').toLowerCase();
      var d = await posPost('/islem/urun-gorsel-islem.php', {
        islem: 'ekle',
        urun_id: urunId,
        gorsel_base64: dataUrl,
        gorsel_ext: ext,
      });
      if (!d || d.durum !== 'tamam') {
        galeriDurum((d && d.mesaj) || 'Yükleme başarısız');
        return false;
      }
      return true;
    }
    async function dosyalariYukle(fileList) {
      var files = Array.prototype.slice.call(fileList || []).filter(function (f) {
        return f && f.type && f.type.indexOf('image') === 0;
      });
      if (!files.length) return;
      if (dropzone) dropzone.classList.add('is-busy');
      galeriDurum('Yükleniyor… 0 / ' + files.length);
      var done = 0;
      var basarili = 0;
      for (var i = 0; i < files.length; i++) {
        try {
          if (await tekDosyaYukle(files[i])) basarili += 1;
        } catch (err) {
          galeriDurum('Yükleme sırasında hata oluştu');
        }
        done += 1;
        galeriDurum(done < files.length ? 'Yükleniyor… ' + done + ' / ' + files.length : '');
      }
      if (dropzone) dropzone.classList.remove('is-busy');
      await yukle();
      if (!statusEl || !statusEl.textContent) {
        if (basarili === 0) galeriDurum('Görsel yüklenemedi');
        else galeriDurum(basarili > 1 ? basarili + ' görsel eklendi' : 'Görsel eklendi');
      }
      setTimeout(function () {
        galeriDurum('');
      }, 2500);
    }
    if (dropzone && fileInput) {
      dropzone.addEventListener('click', function () {
        fileInput.click();
      });
      dropzone.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          fileInput.click();
        }
      });
      dropzone.addEventListener('dragover', function (e) {
        e.preventDefault();
        dropzone.classList.add('is-drag');
      });
      dropzone.addEventListener('dragleave', function () {
        dropzone.classList.remove('is-drag');
      });
      dropzone.addEventListener('drop', function (e) {
        e.preventDefault();
        dropzone.classList.remove('is-drag');
        if (e.dataTransfer && e.dataTransfer.files.length) dosyalariYukle(e.dataTransfer.files);
      });
      fileInput.addEventListener('change', function () {
        dosyalariYukle(this.files);
        this.value = '';
      });
    }
    document.addEventListener('paste', function onGaleriPaste(e) {
      if (!wrap.isConnected) {
        document.removeEventListener('paste', onGaleriPaste);
        return;
      }
      if (!document.getElementById('gm-ur-edit-overlay')) return;
      var items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      var files = [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.indexOf('image') === 0) {
          var blob = items[i].getAsFile();
          if (blob) files.push(blob);
        }
      }
      if (files.length) dosyalariYukle(files);
    });

    if (opts.aiFoto) initAi(urunId, imgBase);
    yukle();
  }

  function initAi(urunId, imgBase) {
    var wrap = document.getElementById('pro-gorsel-wrap');
    var btn = document.getElementById('pro-gorsel-baslat');
    var durum = document.getElementById('pro-gorsel-durum');
    var modal = document.getElementById('pro-gorsel-modal');
    var kotaEl = document.getElementById('pro-gorsel-kota');
    var googleUyariEl = document.getElementById('pro-gorsel-google-uyari');
    if (!wrap || !btn) return;
    function proDurum(t) {
      if (durum) durum.textContent = t || '';
    }
    function kotaGuncelle(k) {
      k = k || {};
      if (kotaEl) {
        kotaEl.textContent = 'Gazi Menü kotası: ' + (k.gunluk_kullanim || 0) + '/' + (k.gunluk_limit || 0);
      }
      var ai = k.ai || k.google || {};
      if (googleUyariEl) {
        if (ai.erisim === 'kapali' && ai.mesaj) {
          googleUyariEl.textContent = ai.mesaj;
          googleUyariEl.classList.remove('hidden');
        } else {
          googleUyariEl.textContent = '';
          googleUyariEl.classList.add('hidden');
        }
      }
      btn.disabled = !!k.engelli;
      if (k.engel_mesaj) proDurum(k.engel_mesaj);
    }
    posPost('/islem/urun-gorsel-pro-islem.php', { islem: 'kota' }).then(function (d) {
      if (d && d.durum === 'tamam') kotaGuncelle(d.kota);
    });
    var referansAktifEl = document.getElementById('pro-gorsel-referans-aktif');
    var referansWrapEl = document.getElementById('pro-gorsel-referans-wrap');
    var referansGridEl = document.getElementById('pro-gorsel-referans-grid');
    var referansBosEl = document.getElementById('pro-gorsel-referans-bos');
    var seciliReferans = 0;
    if (referansAktifEl && referansWrapEl) {
      referansAktifEl.addEventListener('change', function () {
        referansWrapEl.classList.toggle('is-hidden', !referansAktifEl.checked);
        if (referansAktifEl.checked && referansGridEl && !referansGridEl.childElementCount) {
          posPost('/islem/urun-gorsel-pro-islem.php', {
            islem: 'referans_urunler',
            haric_ids: String(urunId),
          }).then(function (d) {
            var urunler = (d && d.urunler) || [];
            if (!urunler.length) {
              if (referansBosEl) referansBosEl.classList.remove('hidden');
              return;
            }
            referansGridEl.innerHTML = urunler
              .map(function (u) {
                return (
                  '<button type="button" class="pro-gorsel-ref-item" data-ref-id="' +
                  esc(String(u.id)) +
                  '"><img src="' +
                  esc(u.gorsel_url || imgBase + (u.gorsel || '')) +
                  '" alt=""><span>' +
                  esc(u.urun_adi || '') +
                  '</span></button>'
                );
              })
              .join('');
          });
        }
      });
    }
    if (referansGridEl) {
      referansGridEl.addEventListener('click', function (e) {
        var item = e.target.closest('.pro-gorsel-ref-item');
        if (!item) return;
        referansGridEl.querySelectorAll('.pro-gorsel-ref-item').forEach(function (el) {
          el.classList.remove('is-selected');
        });
        item.classList.add('is-selected');
        seciliReferans = Number(item.getAttribute('data-ref-id')) || 0;
      });
    }
    function modalAc(kaynakUrl, onerilenUrl, talepId) {
      if (!modal) return;
      document.getElementById('pro-modal-kaynak').src = kaynakUrl;
      document.getElementById('pro-modal-oneri').src = onerilenUrl;
      modal.dataset.talepId = String(talepId || '');
      modal.classList.add('is-open');
    }
    function modalKapat() {
      if (modal) modal.classList.remove('is-open');
    }
    var kapat = document.getElementById('pro-gorsel-modal-kapat');
    if (kapat) kapat.addEventListener('click', modalKapat);
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) modalKapat();
      });
    }
    var onay = document.getElementById('pro-gorsel-onayla');
    var red = document.getElementById('pro-gorsel-reddet');
    if (onay) {
      onay.addEventListener('click', function () {
        var talepId = modal && modal.dataset.talepId;
        if (!talepId) return;
        proDurum('Onaylanıyor…');
        posPost('/islem/urun-gorsel-pro-islem.php', { islem: 'onayla', talep_id: talepId }).then(function (d) {
          proDurum((d && d.mesaj) || '');
          if (d && d.durum === 'tamam') {
            modalKapat();
            if (typeof window.gmUrunGaleriYenile === 'function') window.gmUrunGaleriYenile();
          }
        });
      });
    }
    if (red) {
      red.addEventListener('click', function () {
        var talepId = modal && modal.dataset.talepId;
        if (!talepId) return;
        proDurum('Reddediliyor…');
        posPost('/islem/urun-gorsel-pro-islem.php', { islem: 'reddet', talep_id: talepId }).then(function (d) {
          proDurum((d && d.mesaj) || '');
          if (d && d.durum === 'tamam') modalKapat();
        });
      });
    }
    btn.addEventListener('click', function () {
      var ekstra = ((document.getElementById('pro-gorsel-ekstra-detay') || {}).value || '').trim();
      var fields = { islem: 'olustur', urun_id: urunId, ekstra_detay: ekstra };
      if (referansAktifEl && referansAktifEl.checked && seciliReferans) {
        fields.referans_urun_id = seciliReferans;
      }
      proDurum('AI görsel hazırlanıyor…');
      btn.disabled = true;
      posPost('/islem/urun-gorsel-pro-islem.php', fields, 60000)
        .then(function (d) {
          btn.disabled = false;
          proDurum((d && d.mesaj) || '');
          if (d && d.durum === 'tamam' && d.kaynak_url && d.onerilen_url) {
            modalAc(d.kaynak_url, d.onerilen_url, d.talep_id);
          } else if (d && d.durum === 'tamam') {
            proDurum((d.mesaj || 'Kuyruğa alındı') + ' — Ai Foto sayfasından takip edin.');
          }
        })
        .catch(function () {
          btn.disabled = false;
          proDurum('Ai Foto API yok veya yetkisiz');
        });
    });
  }

  window.GmUrunGaleri = { markup: markup, init: init };
})(window, document);
