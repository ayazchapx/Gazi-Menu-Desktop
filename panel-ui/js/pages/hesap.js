/**
 * Hesap Talepleri — Pro tema (ödeme kartları, Ödeme Alındı / iptal, canlı yenileme, menü toggle)
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-hesap-body';
  var state = {
    destroyed: false,
    rootEl: null,
    timer: null,
    tickTimer: null,
    liveGen: 0,
    listeFp: '',
    hesapIstekAktif: true,
    offline: false,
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
    var el = document.getElementById('gmProAyTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function netDown() {
    if (typeof window.gmPanelNetDown === 'function') {
      try {
        return !!window.gmPanelNetDown();
      } catch (e) {}
    }
    return !navigator.onLine;
  }

  function isPlainOk(res) {
    if (res == null) return false;
    if (typeof res === 'string') {
      var t = String(res).trim();
      return t === 'ok' || /(^|\n)ok\s*$/i.test(t);
    }
    if (typeof res === 'object') {
      if (res.ok === true || res.success === true || res.durum === 'tamam' || res.durum === 'ok') {
        return true;
      }
      if (res.raw != null) {
        var r = String(res.raw).trim();
        if (r === 'ok' || /(^|\n)ok\s*$/i.test(r)) return true;
      }
    }
    return false;
  }

  function hesapSaat(tarihStr) {
    var d = new Date(tarihStr);
    if (Number.isNaN(d.getTime())) return '--:--';
    var h = d.getHours();
    var mi = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi;
  }

  function formatTl(n) {
    var x = Number(n);
    var v = (isNaN(x) ? 0 : x).toFixed(2).split('.');
    v[0] = v[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return v.join(',');
  }

  function setConnLabel() {
    var wrap = document.getElementById('hesap-conn-label');
    var txt = document.getElementById('hesap-conn-text');
    if (!wrap || !txt) return;
    var offline = netDown();
    state.offline = offline;
    if (!offline) {
      txt.textContent = 'Kasa Canlı';
      wrap.className =
        'flex items-center gap-2 bg-emerald-50 px-4 py-2 rounded-2xl border border-emerald-100 justify-center';
      txt.className = 'text-emerald-700 text-xs font-black uppercase tracking-widest';
    } else {
      txt.textContent = 'Önbellek';
      wrap.className =
        'flex items-center gap-2 bg-amber-50 px-4 py-2 rounded-2xl border border-amber-200 justify-center';
      txt.className = 'text-amber-800 text-xs font-black uppercase tracking-widest';
    }
  }

  function updateToggleUi(aktif) {
    state.hesapIstekAktif = !!aktif;
    var toggle = document.getElementById('hesapIstekToggle');
    var metin = document.getElementById('hesap-istek-durum-metin');
    var warn = document.getElementById('hesap-istek-kapali-uyari');
    if (toggle) toggle.checked = !!aktif;
    if (metin) {
      metin.innerHTML = aktif
        ? '<span class="text-emerald-500">Açık — masadan istek alınır</span>'
        : '<span class="text-rose-500">Kapalı — sadece kasa</span>';
    }
    if (warn) warn.classList.toggle('hidden', !!aktif);
  }

  function emptyHtml(offline) {
    if (offline) {
      return (
        '<div class="col-span-full py-24 text-center bg-white rounded-[50px] border-2 border-dashed border-amber-100">' +
        '<div class="w-20 h-20 bg-amber-50 text-amber-200 rounded-full flex items-center justify-center mx-auto mb-6 text-3xl">' +
        '<i class="fa-solid fa-wifi"></i></div>' +
        '<h3 class="text-xl font-black text-slate-600 uppercase tracking-widest">Önbellekte hesap talebi yok</h3>' +
        '<p class="text-slate-400 font-medium text-sm mt-1">Çevrimiçiyken bu sayfayı açarak güncelleyin.</p></div>'
      );
    }
    return (
      '<div class="col-span-full py-24 text-center bg-white rounded-[50px] border-2 border-dashed border-slate-100">' +
      '<div class="w-20 h-20 bg-slate-50 text-slate-200 rounded-full flex items-center justify-center mx-auto mb-6 text-3xl">' +
      '<i class="fa-solid fa-cash-register"></i></div>' +
      '<h3 class="text-xl font-black text-slate-300 uppercase tracking-widest">Hesap bekleyen yok</h3>' +
      '<p class="text-slate-400 font-medium text-sm">Tüm masalar ödemesini yapmış görünüyor.</p></div>'
    );
  }

  function renderGrid(rows, opts) {
    opts = opts || {};
    var offline = !!opts.offline;
    var grid = document.getElementById('hesap-talep-grid');
    if (!grid || state.destroyed) return;
    rows = Array.isArray(rows) ? rows : [];
    if (!rows.length) {
      grid.innerHTML = emptyHtml(offline);
      return;
    }
    var html = '';
    rows.forEach(function (h) {
      var isCard = String(h.odeme_yontemi || '') === 'kredi_karti';
      var bgColor = isCard ? 'bg-indigo-50' : 'bg-amber-50';
      var textColor = isCard ? 'text-indigo-600' : 'text-amber-600';
      var icon = isCard ? 'fa-credit-card' : 'fa-money-bill-1';
      var yontem = isCard ? 'KREDİ KARTI' : 'NAKİT ÖDEME';
      var masaAd = esc(h.masa_adi || '');
      var tutar = parseFloat(h.tutar || 0);
      var tutarRow =
        tutar > 0
          ? '<div class="flex justify-between items-center bg-emerald-50 px-4 py-3 rounded-2xl">' +
            '<span class="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Tutar</span>' +
            '<span class="text-lg font-black text-emerald-700 tracking-tight">₺' +
            formatTl(tutar) +
            '</span></div>'
          : '';
      var offlineNote = offline
        ? '<p class="text-[9px] font-bold text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-2 py-1.5 mb-2 text-center">Çevrimdışı — işlem için internet gerekir.</p>'
        : '';
      var cacheBadge = offline
        ? '<div class="absolute top-2 left-2 z-20 text-[8px] font-black uppercase text-amber-800 bg-amber-100 px-2 py-0.5 rounded-lg border border-amber-200">Önbellek</div>'
        : '';
      var hid = parseInt(h.id, 10) || 0;
      var mid = parseInt(h.masa_id, 10) || 0;
      html +=
        '<div class="payment-card bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm relative overflow-hidden group">' +
        cacheBadge +
        '<div class="flex justify-between items-start mb-6">' +
        '<div class="w-16 h-16 ' +
        bgColor +
        ' ' +
        textColor +
        ' rounded-[25px] flex items-center justify-center text-3xl shadow-inner">' +
        '<i class="fa-solid ' +
        icon +
        '"></i></div>' +
        '<div class="text-right">' +
        '<span class="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Masa</span>' +
        '<span class="text-3xl font-black text-slate-800">#' +
        masaAd +
        '</span></div></div>' +
        '<div class="space-y-4 mb-8">' +
        offlineNote +
        '<div class="flex justify-between items-center bg-slate-50 px-4 py-3 rounded-2xl">' +
        '<span class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Yöntem</span>' +
        '<span class="text-xs font-black text-slate-700 uppercase">' +
        yontem +
        '</span></div>' +
        tutarRow +
        '</div>' +
        '<div class="flex gap-2">' +
        '<button type="button" class="gm-hesap-odendi flex-1 bg-slate-900 text-white py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-emerald-600 transition shadow-lg" data-id="' +
        hid +
        '" data-durum="odendi">Ödeme Alındı</button>' +
        '<button type="button" class="gm-hesap-iptal w-12 bg-red-50 text-red-500 rounded-2xl hover:bg-red-500 hover:text-white transition" data-id="' +
        hid +
        '" data-durum="iptal"><i class="fa-solid fa-xmark"></i></button></div>' +
        (mid > 0
          ? '<a class="block text-center text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-indigo-600 mt-3" href="#/masa/' +
            mid +
            '">Adisyona git</a>'
          : '') +
        '<p class="text-center text-[9px] text-slate-300 font-bold uppercase mt-4 tracking-widest">Talep Saati: ' +
        hesapSaat(h.tarih) +
        '</p></div>';
    });
    grid.innerHTML = html;
  }

  function refreshFromOffline() {
    if (state.destroyed) return;
    setConnLabel();
    api()
      .fetchBootstrap()
      .then(function (snap) {
        if (state.destroyed) return;
        var rows =
          snap && Array.isArray(snap.bekleyen_hesap_talepleri) ? snap.bekleyen_hesap_talepleri : [];
        if (snap && snap.hesap_istek_aktif != null) {
          updateToggleUi(!!Number(snap.hesap_istek_aktif));
        }
        renderGrid(rows, { offline: true });
      })
      .catch(function () {
        if (!state.destroyed) renderGrid([], { offline: true });
      });
  }

  function refreshListe(force) {
    if (state.destroyed) return;
    setConnLabel();
    if (netDown()) {
      refreshFromOffline();
      return;
    }
    api()
      .postForm('/islem/siparis-cek.php', { islem: 'hesap_liste' })
      .then(function (data) {
        if (state.destroyed) return;
        setConnLabel();
        var fp = String((data && data.fp) || '');
        if (!force && fp === state.listeFp) return;
        state.listeFp = fp;
        var rows = data && Array.isArray(data.rows) ? data.rows : [];
        if (data && data.hesap_istek_aktif != null) {
          updateToggleUi(!!Number(data.hesap_istek_aktif));
        }
        renderGrid(rows, { offline: false });
      })
      .catch(function () {
        if (state.destroyed) return;
        refreshFromOffline();
      });
  }

  function hesapKapat(id, durum) {
    id = parseInt(id, 10) || 0;
    if (id <= 0) return;
    durum = String(durum || 'odendi');
    if (netDown()) {
      if (window.GmNotify) window.GmNotify.info('Çevrimdışı — talebi güncellemek için internet gerekir.');
      else alert('Çevrimdışı — talebi güncellemek için internet gerekir.');
      return;
    }
    api()
      .postForm('/islem/talep-kapat.php', { id: id, tip: 'hesap', durum: durum })
      .then(function (res) {
        if (state.destroyed) return;
        if (!isPlainOk(res)) {
          if (window.GmNotify) window.GmNotify.error('Talep güncellenemedi');
          return;
        }
        refreshListe(true);
        try {
          if (typeof api().fetchBootstrap === 'function') {
            api().fetchBootstrap({ force: true });
          }
        } catch (e) {}
      })
      .catch(function () {
        if (window.GmNotify) window.GmNotify.error('Bağlantı hatası');
      });
  }

  function saveToggle(durum) {
    if (netDown()) {
      updateToggleUi(state.hesapIstekAktif);
      if (window.GmNotify) window.GmNotify.info('Çevrimdışı — ayar değiştirilemez.');
      return;
    }
    api()
      .postForm('/islem/siparis-cek.php', {
        islem: 'hesap_istek_durum_guncelle',
        durum: durum ? 1 : 0,
      })
      .then(function (res) {
        if (state.destroyed) return;
        if (res && (res.success === true || res.ok === true)) {
          updateToggleUi(parseInt(res.aktif, 10) === 1);
          return;
        }
        updateToggleUi(state.hesapIstekAktif);
        if (window.GmNotify) window.GmNotify.error('Ayar kaydedilemedi.');
      })
      .catch(function () {
        updateToggleUi(state.hesapIstekAktif);
        if (window.GmNotify) window.GmNotify.error('Ayar kaydedilemedi.');
      });
  }

  function shellHtml() {
    return (
      '<div class="gm-pro-hesap" id="gm-hesap-root">' +
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'HESAP TALEPLERİ' }) : '') + '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProAyTime">--:--</div>' +
      '</div></header>' +
      '<main class="main-content">' +
      '<div class="gm-pro-hesap-toolbar flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 mb-10 bg-white p-6 md:p-8 rounded-[24px] border border-slate-100 shadow-sm">' +
      '<div>' +
      '<h1 class="text-3xl font-black text-slate-900 tracking-tight">Hesap <span class="text-indigo-600">Talepleri</span></h1>' +
      '<p class="text-slate-500 font-medium mt-1">Ödeme bekleyen masaların listesi.</p>' +
      '<p id="hesap-istek-kapali-uyari" class="hidden text-xs font-bold text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 mt-3 inline-block">' +
      'Menüden hesap isteği kapalı — müşteriler sadece kasada ödeme yapabilir.</p>' +
      '</div>' +
      '<div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 w-full lg:w-auto">' +
      '<div class="flex items-center gap-4 bg-slate-50 px-5 py-3 rounded-xl border border-slate-200 justify-between">' +
      '<div>' +
      '<div class="text-sm font-bold text-slate-800">Menü Hesap İsteği</div>' +
      '<div class="text-[10px] font-medium text-slate-500" id="hesap-istek-durum-metin">' +
      '<span class="text-emerald-500">Açık — masadan istek alınır</span></div></div>' +
      '<div class="relative inline-block w-12 align-middle select-none shrink-0 h-6">' +
      '<input type="checkbox" id="hesapIstekToggle" class="toggle-checkbox absolute block w-6 h-6 rounded-full bg-white border-4 appearance-none cursor-pointer transition-transform duration-200 ease-in-out z-10" checked />' +
      '<label for="hesapIstekToggle" class="toggle-label block overflow-hidden h-6 rounded-full bg-slate-300 cursor-pointer transition-colors duration-200 ease-in-out"></label>' +
      '</div></div>' +
      '<div id="hesap-conn-label" class="flex items-center gap-2 bg-emerald-50 px-4 py-2 rounded-2xl border border-emerald-100 justify-center">' +
      '<span class="flex h-3 w-3 relative">' +
      '<span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>' +
      '<span class="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span></span>' +
      '<span id="hesap-conn-text" class="text-emerald-700 text-xs font-black uppercase tracking-widest">Kasa Canlı</span></div></div></div>' +
      '<div id="hesap-talep-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">' +
      '<div class="col-span-full py-24 text-center"><i class="fa-solid fa-spinner fa-spin text-2xl text-slate-300"></i></div>' +
      '</div></main></div>'
    );
  }

  function bindEvents(el) {
    el.addEventListener('click', function (ev) {
      var btn =
        ev.target && ev.target.closest
          ? ev.target.closest('.gm-hesap-odendi, .gm-hesap-iptal')
          : null;
      if (!btn) return;
      ev.preventDefault();
      hesapKapat(btn.getAttribute('data-id'), btn.getAttribute('data-durum'));
    });
    var toggle = document.getElementById('hesapIstekToggle');
    if (toggle) {
      toggle.addEventListener('change', function () {
        saveToggle(!!toggle.checked);
      });
    }
  }

  function startLive() {
    state.liveGen += 1;
    var gen = state.liveGen;
    if (state._onLiveUpdated) {
      window.removeEventListener('gm-live-updated', state._onLiveUpdated);
      state._onLiveUpdated = null;
    }
    state._onLiveUpdated = function (ev) {
      if (state.destroyed || gen !== state.liveGen) return;
      var r = ev && ev.detail;
      if (r && r.changed) refreshListe(false);
    };
    window.addEventListener('gm-live-updated', state._onLiveUpdated);
    try {
      if (typeof api().startBackgroundLiveSync === 'function') {
        api().startBackgroundLiveSync();
      }
    } catch (eBg) {
      /* ignore */
    }
  }

  function onOnline() {
    if (state.destroyed) return;
    setConnLabel();
    refreshListe(true);
  }

  function onOffline() {
    if (state.destroyed) return;
    setConnLabel();
    refreshFromOffline();
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    state.listeFp = '';
    document.body.classList.add('gm-route-fullscreen', BODY);
    el.innerHTML = shellHtml();
    tickTime();
    if (state.tickTimer) clearInterval(state.tickTimer);
    state.tickTimer = window.setInterval(tickTime, 1000);
    bindEvents(el);
    setConnLabel();

    api()
      .fetchBootstrap()
      .then(function (boot) {
        if (state.destroyed) return;
        if (boot && boot.csrf) api().setCsrf(boot.csrf);
        if (boot && boot.hesap_istek_aktif != null) {
          updateToggleUi(!!Number(boot.hesap_istek_aktif));
        }
        if (netDown()) {
          renderGrid(boot.bekleyen_hesap_talepleri || [], { offline: true });
        } else {
          renderGrid(boot.bekleyen_hesap_talepleri || [], { offline: false });
          refreshListe(true);
        }
      })
      .catch(function () {
        if (state.destroyed) return;
        if (netDown()) refreshFromOffline();
        else refreshListe(true);
      });

    if (state.timer) clearInterval(state.timer);
    state.timer = window.setInterval(function () {
      if (state.destroyed) return;
      try {
        if (api().isPanelLivePipelineRunning && api().isPanelLivePipelineRunning()) return;
      } catch (eWs) {
        /* ignore */
      }
      refreshListe(false);
    }, 45000);

    startLive();
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
  }

  function unmount() {
    state.destroyed = true;
    state.liveGen += 1;
    document.body.classList.remove('gm-route-fullscreen', BODY);
    if (state._onLiveUpdated) {
      window.removeEventListener('gm-live-updated', state._onLiveUpdated);
      state._onLiveUpdated = null;
    }
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
    if (state.tickTimer) {
      clearInterval(state.tickTimer);
      state.tickTimer = null;
    }
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    if (state.rootEl) state.rootEl.innerHTML = '';
    state.rootEl = null;
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.hesap = {
    name: 'hesap',
    path: '/hesap',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
