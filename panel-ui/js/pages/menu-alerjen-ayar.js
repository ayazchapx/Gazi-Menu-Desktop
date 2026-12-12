/**
 * Menü alerjen ayarları — native POS (web menu-alerjen-ayar birebir)
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-urunler-body';
  var state = {
    destroyed: false,
    rootEl: null,
    ayar: { menu_alerjen_urun_rozet: 1, menu_alerjen_footer_aktif: 1 },
    ozet: { toplam_urun: 0, alerjenli_urun: 0, eksik_urun: 0 },
    tanimlar: [],
    tickTimer: null,
  };

  function api() {
    return window.GmLocalApi;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg, icon) {
    if (window.GmNotify) {
      window.GmNotify.toast(msg, icon || 'info');
      return;
    }
    if (window.Swal) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: icon === 'red' || icon === 'error' ? 'error' : icon || 'info',
        title: msg,
        showConfirmButton: false,
        timer: 2400,
      });
    }
  }

  function userName() {
    var el = document.getElementById('kd-user-name');
    if (!el) return 'Personel';
    return (
      (el.childNodes[0] && el.childNodes[0].textContent) ||
      el.textContent.replace(/Değiştir/g, '').trim() ||
      'Personel'
    );
  }

  function tickTime() {
    var el = document.getElementById('gmProAlTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function isFail(data) {
    return !data || data.ok === false || data.durum === 'hata';
  }

  function urun(fields) {
    return api().postForm('/islem/urun-islem.php', fields || {}, { timeoutMs: 20000 });
  }

  function chrome() {
    return (
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/urunler" class="gm-pro-ay-back" title="Ürünlere dön"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'ALERJEN AYARLARI' }) : '') +
      '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProAlTime">--:--</div>' +
      '</div></header>'
    );
  }

  function pageHtml(data) {
    var ayar = (data && data.ayar) || state.ayar;
    var ozet = (data && data.ozet) || state.ozet;
    var tanimlar = (data && data.tanimlar) || state.tanimlar || [];
    var rozetAktif = Number(ayar.menu_alerjen_urun_rozet) === 1;
    var footerAktif = Number(ayar.menu_alerjen_footer_aktif) === 1;
    var eksik = Number(ozet.eksik_urun) || 0;
    var liste = tanimlar
      .map(function (t) {
        return (
          '<li class="flex items-center gap-3 p-3 rounded-2xl border border-slate-100 bg-slate-50/50 hover:border-amber-200 hover:bg-amber-50/30 transition-colors">' +
          '<span class="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">' +
          '<i class="fa-solid ' +
          esc(t.ikon || 'fa-triangle-exclamation') +
          ' text-sm"></i></span>' +
          '<span class="text-sm font-bold text-slate-700 leading-snug">' +
          esc(t.ad || t.kisa || '') +
          '</span></li>'
        );
      })
      .join('');
    return (
      '<div class="gm-pro-urunler gm-pro-alerjen" id="gm-al-root">' +
      chrome() +
      '<main class="main-content gm-al-page">' +
      '<header class="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">' +
      '<div class="min-w-0"><h1 class="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">' +
      '<span class="w-10 h-10 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center text-lg">' +
      '<i class="fa-solid fa-triangle-exclamation"></i></span> MENÜ ALERJEN</h1>' +
      '<p class="text-slate-500 text-sm font-medium mt-1 sm:ml-14 max-w-3xl">' +
      'QR menüde yasal alerjen bilgilendirmesini yönetin. Ürünlerde işaretlediğiniz alerjenler müşteriye buradaki ayarlara göre gösterilir.' +
      '</p></div>' +
      '<a href="#/urunler" class="shrink-0 inline-flex items-center justify-center gap-2 bg-white border border-slate-200 text-slate-700 px-5 py-3.5 rounded-2xl font-black text-sm uppercase tracking-wide hover:border-amber-300 hover:text-amber-800 transition-colors shadow-sm">' +
      '<i class="fa-solid fa-utensils"></i> Ürünlere git</a></header>' +
      '<div id="gm-al-mesaj"></div>' +
      '<div class="space-y-6 lg:space-y-8 min-w-0">' +
      '<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 lg:gap-6">' +
      '<div class="bg-white rounded-[32px] border border-slate-100 p-5 sm:p-6 shadow-sm flex items-center gap-4 min-w-0">' +
      '<div class="w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center text-xl shrink-0"><i class="fa-solid fa-box"></i></div>' +
      '<div class="min-w-0"><p class="text-xs font-black text-slate-400 uppercase tracking-widest">Toplam ürün</p>' +
      '<p class="text-xl font-black text-slate-800">' +
      esc(String(ozet.toplam_urun || 0)) +
      '</p></div></div>' +
      '<div class="bg-white rounded-[32px] border border-slate-100 p-5 sm:p-6 shadow-sm flex items-center gap-4 min-w-0">' +
      '<div class="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center text-xl shrink-0"><i class="fa-solid fa-tags"></i></div>' +
      '<div class="min-w-0"><p class="text-xs font-black text-slate-400 uppercase tracking-widest">Alerjen işaretli</p>' +
      '<p class="text-xl font-black text-slate-800">' +
      esc(String(ozet.alerjenli_urun || 0)) +
      '</p></div></div>' +
      '<div class="bg-white rounded-[32px] border border-slate-100 p-5 sm:p-6 shadow-sm flex items-center gap-4 min-w-0">' +
      '<div class="w-14 h-14 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center text-xl shrink-0"><i class="fa-solid fa-circle-exclamation"></i></div>' +
      '<div class="min-w-0"><p class="text-xs font-black text-slate-400 uppercase tracking-widest">İşaret bekleyen</p>' +
      '<p class="text-xl font-black text-slate-800">' +
      esc(String(eksik)) +
      '</p>' +
      (eksik > 0
        ? '<p class="text-[10px] font-bold text-rose-500 mt-0.5">Ürün düzenlemeden ekleyin</p>'
        : '') +
      '</div></div>' +
      '<div class="bg-amber-600 rounded-[32px] p-5 sm:p-6 shadow-xl shadow-amber-200 flex items-center gap-4 text-white min-w-0 sm:col-span-2 xl:col-span-1">' +
      '<div class="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center text-xl shrink-0"><i class="fa-solid fa-shield-heart"></i></div>' +
      '<div class="min-w-0 flex-1"><p class="text-xs font-black text-white/70 uppercase tracking-widest">Menü görünümü</p>' +
      '<p class="text-sm font-black truncate">' +
      (rozetAktif ? 'Rozet açık' : 'Rozet kapalı') +
      ' · ' +
      (footerAktif ? 'Alt bilgi açık' : 'Alt bilgi kapalı') +
      '</p></div></div></div>' +
      '<div class="grid grid-cols-1 xl:grid-cols-3 gap-6 lg:gap-8 items-start min-w-0">' +
      '<div class="xl:col-span-1 space-y-6">' +
      '<div class="bg-white rounded-[32px] p-6 sm:p-8 border border-slate-100 shadow-sm relative overflow-hidden">' +
      '<div class="absolute -top-10 -right-10 w-32 h-32 bg-amber-50 rounded-full blur-3xl opacity-60"></div>' +
      '<form id="gm-al-form" class="relative">' +
      '<h3 class="font-black text-slate-800 uppercase tracking-tight mb-6 text-lg">Menü ayarları</h3>' +
      '<div class="space-y-4 mb-8">' +
      '<label class="flex items-center justify-between gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100 cursor-pointer">' +
      '<div class="min-w-0"><span class="block font-bold text-slate-700 text-sm">Ürün kartında rozetler</span>' +
      '<span class="text-xs text-slate-400 font-medium">Açıklamanın altında kısa alerjen etiketleri</span></div>' +
      '<input type="checkbox" name="menu_alerjen_urun_rozet" value="1" class="sr-only peer" id="gm-al-rozet"' +
      (rozetAktif ? ' checked' : '') +
      '><span class="ma-toggle-track shrink-0"></span></label>' +
      '<label class="flex items-center justify-between gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100 cursor-pointer">' +
      '<div class="min-w-0"><span class="block font-bold text-slate-700 text-sm">Menü altı bilgi kutusu</span>' +
      '<span class="text-xs text-slate-400 font-medium">14 alerjen listesi ve genel uyarı</span></div>' +
      '<input type="checkbox" name="menu_alerjen_footer_aktif" value="1" class="sr-only peer" id="gm-al-footer"' +
      (footerAktif ? ' checked' : '') +
      '><span class="ma-toggle-track shrink-0"></span></label></div>' +
      '<button type="submit" class="w-full alerjen-gradient text-white py-4 rounded-2xl font-black uppercase tracking-widest hover:shadow-lg hover:shadow-amber-100 hover:scale-[1.02] transition-all active:scale-95">Ayarları Kaydet</button>' +
      '</form></div>' +
      '<div class="bg-amber-50 border border-amber-100 rounded-[32px] p-6">' +
      '<div class="flex gap-4"><div class="w-10 h-10 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center shrink-0"><i class="fa-solid fa-lightbulb"></i></div>' +
      '<div class="min-w-0 flex-1"><h4 class="font-bold text-amber-900 text-sm mb-1">Nasıl çalışır?</h4>' +
      '<p class="text-xs text-amber-900/80 leading-relaxed font-medium">Türkiye’de işletme menülerinde 14 ana alerjenin tüketiciye bildirilmesi zorunludur. Panelden ürünlere alerjen atayın; QR menüde rozet ve detay metni otomatik oluşur. Çapraz bulaş ve ek malzemeler için misafirinize işletmenizden bilgi almasını önerin.</p>' +
      '<a href="#/urunler" class="inline-flex items-center gap-2 mt-4 text-xs font-black uppercase text-amber-800 hover:text-amber-950">Ürün listesine git <i class="fa-solid fa-arrow-right text-[10px]"></i></a>' +
      '</div></div></div></div>' +
      '<div class="xl:col-span-2 space-y-6 min-w-0">' +
      '<div class="bg-white rounded-[32px] p-6 sm:p-8 border border-slate-100 shadow-sm min-w-0">' +
      '<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">' +
      '<h3 class="font-black text-slate-800 uppercase tracking-tight text-lg">14 zorunlu alerjen</h3>' +
      '<span class="bg-amber-50 text-amber-800 text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wide border border-amber-100">Ürün eklerken işaretleyin</span></div>' +
      '<p class="text-sm text-slate-600 leading-relaxed mb-6">Her ürün için <strong>Ürün ekle / düzenle</strong> ekranındaki alerjen kutularını işaretleyin. Müşteri menüsünde kartta rozet, ürüne tıklayınca detayda yazılı bilgi görünür.</p>' +
      '<ul class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
      (liste || '<li class="text-sm text-slate-500">Liste yükleniyor…</li>') +
      '</ul></div></div></div></div></main></div>'
    );
  }

  function bindForm() {
    var form = document.getElementById('gm-al-form');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var rozet = document.getElementById('gm-al-rozet');
      var footer = document.getElementById('gm-al-footer');
      urun({
        islem: 'alerjen_ayar_kaydet',
        menu_alerjen_urun_rozet: rozet && rozet.checked ? 1 : 0,
        menu_alerjen_footer_aktif: footer && footer.checked ? 1 : 0,
      })
        .then(function (data) {
          if (state.destroyed) return;
          if (isFail(data)) {
            toast((data && data.mesaj) || 'Kaydedilemedi', 'error');
            return;
          }
          toast(data.mesaj || 'Menü alerjen ayarları kaydedildi.', 'success');
          load();
        })
        .catch(function () {
          toast('Kaydedilemedi', 'error');
        });
    });
  }

  function load() {
    return urun({ islem: 'alerjen_ayar' })
      .then(function (data) {
        if (state.destroyed || !state.rootEl) return;
        if (isFail(data)) {
          state.rootEl.querySelector('.main-content').innerHTML =
            '<p class="p-8 font-semibold text-slate-600">Ayarlar alınamadı. ' +
            esc((data && data.mesaj) || '') +
            '</p>';
          return;
        }
        state.ayar = data.ayar || state.ayar;
        state.ozet = data.ozet || state.ozet;
        state.tanimlar = data.tanimlar || [];
        state.rootEl.innerHTML = pageHtml(data);
        bindForm();
        tickTime();
      })
      .catch(function () {
        if (state.destroyed || !state.rootEl) return;
        var body = state.rootEl.querySelector('.main-content');
        if (body) {
          body.innerHTML =
            '<p class="p-8 font-semibold text-slate-600">Bağlantı hatası. urun-islem.php güncel mi?</p>';
        }
      });
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell', 'gm-pro-alerjen-body');
    el.innerHTML =
      '<div class="gm-pro-urunler gm-pro-alerjen">' +
      chrome() +
      '<main class="main-content"><p class="p-8 font-semibold text-slate-600">Yükleniyor…</p></main></div>';
    load();
    if (state.tickTimer) window.clearInterval(state.tickTimer);
    state.tickTimer = window.setInterval(tickTime, 1000);
    tickTime();
  }

  function unmount() {
    state.destroyed = true;
    state.rootEl = null;
    if (state.tickTimer) {
      window.clearInterval(state.tickTimer);
      state.tickTimer = null;
    }
    document.body.classList.remove(
      'gm-route-fullscreen',
      BODY,
      'gm-pro-light-shell',
      'gm-pro-alerjen-body'
    );
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.menuAlerjenAyar = {
    name: 'menu-alerjen-ayar',
    path: '/menu-alerjen-ayar',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
