/**
 * Garson Çağrıları — Pro tema (kart grid, Masaya Gittim, canlı yenileme, menü toggle)
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-garson-body';
  var state = {
    destroyed: false,
    rootEl: null,
    timer: null,
    tickTimer: null,
    liveGen: 0,
    listeFp: '',
    garsonIstekAktif: true,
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

  function garsonSaat(tarihStr) {
    var d = new Date(tarihStr);
    if (Number.isNaN(d.getTime())) return '--:--';
    var h = d.getHours();
    var mi = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi;
  }

  function setConnLabel() {
    var wrap = document.getElementById('garson-conn-label');
    var txt = document.getElementById('garson-conn-text');
    if (!wrap || !txt) return;
    var offline = netDown();
    state.offline = offline;
    if (!offline) {
      txt.textContent = 'CANLI';
      wrap.className =
        'bg-indigo-600 text-white px-5 py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center gap-2 justify-center';
    } else {
      txt.textContent = 'ÖNBELLEK';
      wrap.className =
        'bg-amber-600 text-white px-5 py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center gap-2 justify-center';
    }
  }

  function updateToggleUi(aktif) {
    state.garsonIstekAktif = !!aktif;
    var toggle = document.getElementById('garsonIstekToggle');
    var metin = document.getElementById('garson-istek-durum-metin');
    var warn = document.getElementById('garson-istek-kapali-uyari');
    if (toggle) toggle.checked = !!aktif;
    if (metin) {
      metin.innerHTML = aktif
        ? '<span class="text-indigo-500">Açık — masadan çağrı alınır</span>'
        : '<span class="text-rose-500">Kapalı — self servis</span>';
    }
    if (warn) warn.classList.toggle('hidden', !!aktif);
  }

  function emptyHtml(offline) {
    if (offline) {
      return (
        '<div class="col-span-full py-32 text-center bg-white rounded-[50px] border-2 border-dashed border-amber-100">' +
        '<i class="fa-solid fa-wifi text-amber-200 text-6xl mb-6"></i>' +
        '<h3 class="text-xl font-black text-slate-600 uppercase">Önbellekte bekleyen çağrı yok</h3>' +
        '<p class="text-slate-400 text-sm mt-2">Çevrimiçiyken bu sayfayı açarak güncelleyin.</p></div>'
      );
    }
    return (
      '<div class="col-span-full py-32 text-center bg-white rounded-[50px] border-2 border-dashed border-slate-100">' +
      '<i class="fa-solid fa-face-smile text-slate-200 text-6xl mb-6"></i>' +
      '<h3 class="text-xl font-black text-slate-300 uppercase">Şu an bekleyen çağrı yok</h3></div>'
    );
  }

  function renderGrid(rows, opts) {
    opts = opts || {};
    var offline = !!opts.offline;
    var grid = document.getElementById('garson-talep-grid');
    if (!grid || state.destroyed) return;
    rows = Array.isArray(rows) ? rows : [];
    if (!rows.length) {
      grid.innerHTML = emptyHtml(offline);
      return;
    }
    var html = '';
    rows.forEach(function (t) {
      var masaAd = esc(t.masa_adi || '');
      var notu = t.talep_notu ? esc(t.talep_notu) : '';
      var notBlock = t.talep_notu
        ? '<p class="text-[10px] text-indigo-500 font-bold uppercase tracking-tighter mb-1">Müşteri Notu:</p>' +
          '<p class="text-slate-700 text-sm font-semibold leading-snug">"' +
          notu +
          '"</p>'
        : '<p class="text-slate-300 text-xs">Sadece garson çağrıldı.</p>';
      var offlineNote = offline
        ? '<p class="text-[9px] font-bold text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-2 py-1.5 mb-2">Çevrimdışı — kapatmak için internet gerekir.</p>'
        : '';
      var cacheBadge = offline
        ? '<div class="absolute top-2 left-2 z-20 text-[8px] font-black uppercase text-amber-800 bg-amber-100 px-2 py-0.5 rounded-lg border border-amber-200">Önbellek</div>'
        : '';
      var tid = parseInt(t.id, 10) || 0;
      var mid = parseInt(t.masa_id, 10) || 0;
      html +=
        '<div class="call-card bg-white p-6 rounded-[40px] border border-slate-100 shadow-sm text-center relative overflow-hidden group">' +
        cacheBadge +
        '<div class="absolute -right-2 -top-2 text-slate-50 opacity-10 text-7xl font-black group-hover:opacity-20 transition-opacity">#' +
        masaAd +
        '</div>' +
        '<div class="w-16 h-16 bg-orange-50 text-orange-500 rounded-[25px] flex items-center justify-center mx-auto mb-4 text-2xl shadow-inner">' +
        '<i class="fa-solid fa-bell-concierge"></i></div>' +
        '<h2 class="text-xl font-black text-slate-800 uppercase mb-1">' +
        masaAd +
        '</h2>' +
        '<p class="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-4">Talep Saati: ' +
        garsonSaat(t.tarih) +
        '</p>' +
        '<hr class="mb-4 border-slate-50">' +
        '<div class="mb-6 min-h-[50px] flex flex-col justify-center px-2">' +
        offlineNote +
        notBlock +
        '</div>' +
        '<div class="flex flex-col gap-2">' +
        '<button type="button" class="gm-garson-kapat w-full bg-slate-900 text-white py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-emerald-600 transition shadow-lg active:scale-95" data-id="' +
        tid +
        '"><i class="fa-solid fa-check mr-2"></i> Masaya Gittim</button>' +
        (mid > 0
          ? '<a class="w-full text-center text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-indigo-600 py-2" href="#/masa/' +
            mid +
            '">Adisyona git</a>'
          : '') +
        '</div></div>';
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
          snap && Array.isArray(snap.bekleyen_garson_talepleri)
            ? snap.bekleyen_garson_talepleri
            : [];
        if (snap && snap.garson_istek_aktif != null) {
          updateToggleUi(!!Number(snap.garson_istek_aktif));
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
      .postForm('/islem/siparis-cek.php', { islem: 'garson_liste' })
      .then(function (data) {
        if (state.destroyed) return;
        setConnLabel();
        var fp = String((data && data.fp) || '');
        if (!force && fp === state.listeFp) return;
        state.listeFp = fp;
        var rows = data && Array.isArray(data.rows) ? data.rows : [];
        if (data && data.garson_istek_aktif != null) {
          updateToggleUi(!!Number(data.garson_istek_aktif));
        }
        renderGrid(rows, { offline: false });
      })
      .catch(function () {
        if (state.destroyed) return;
        refreshFromOffline();
      });
  }

  function talepKapat(id) {
    id = parseInt(id, 10) || 0;
    if (id <= 0) return;
    if (netDown()) {
      if (window.GmNotify) window.GmNotify.info('Çevrimdışı — talebi kapatmak için internet gerekir.');
      else alert('Çevrimdışı — talebi kapatmak için internet gerekir.');
      return;
    }
    api()
      .postForm('/islem/talep-kapat.php', { id: id, tip: 'garson' })
      .then(function (res) {
        if (state.destroyed) return;
        if (!isPlainOk(res)) {
          if (window.GmNotify) window.GmNotify.error('Talep kapatılamadı');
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
      updateToggleUi(state.garsonIstekAktif);
      if (window.GmNotify) window.GmNotify.info('Çevrimdışı — ayar değiştirilemez.');
      return;
    }
    api()
      .postForm('/islem/siparis-cek.php', {
        islem: 'garson_istek_durum_guncelle',
        durum: durum ? 1 : 0,
      })
      .then(function (res) {
        if (state.destroyed) return;
        if (res && (res.success === true || res.ok === true)) {
          updateToggleUi(parseInt(res.aktif, 10) === 1);
          return;
        }
        updateToggleUi(state.garsonIstekAktif);
        if (window.GmNotify) window.GmNotify.error('Ayar kaydedilemedi.');
      })
      .catch(function () {
        updateToggleUi(state.garsonIstekAktif);
        if (window.GmNotify) window.GmNotify.error('Ayar kaydedilemedi.');
      });
  }

  function shellHtml() {
    return (
      '<div class="gm-pro-garson" id="gm-garson-root">' +
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'GARSON ÇAĞRILARI' }) : '') + '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProAyTime">--:--</div>' +
      '</div></header>' +
      '<main class="main-content">' +
      '<div class="gm-pro-gr-toolbar flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 mb-10 bg-white p-6 md:p-8 rounded-[24px] border border-slate-100 shadow-sm">' +
      '<div>' +
      '<h1 class="text-3xl font-black text-slate-900 uppercase tracking-tight">Garson Çağrıları</h1>' +
      '<p class="text-slate-500 font-medium mt-1">Müşteri talepleri ve masa bildirimleri.</p>' +
      '<p id="garson-istek-kapali-uyari" class="hidden text-xs font-bold text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 mt-3 inline-block">' +
      'Menüden garson çağrısı kapalı — self servis modunda müşteriler garson çağıramaz.</p>' +
      '</div>' +
      '<div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 w-full lg:w-auto">' +
      '<div class="flex items-center gap-4 bg-slate-50 px-5 py-3 rounded-xl border border-slate-200 justify-between">' +
      '<div>' +
      '<div class="text-sm font-bold text-slate-800">Menü Garson Çağrısı</div>' +
      '<div class="text-[10px] font-medium text-slate-500" id="garson-istek-durum-metin">' +
      '<span class="text-indigo-500">Açık — masadan çağrı alınır</span></div></div>' +
      '<div class="relative inline-block w-12 align-middle select-none shrink-0 h-6">' +
      '<input type="checkbox" id="garsonIstekToggle" class="toggle-checkbox absolute block w-6 h-6 rounded-full bg-white border-4 appearance-none cursor-pointer transition-transform duration-200 ease-in-out z-10" checked />' +
      '<label for="garsonIstekToggle" class="toggle-label block overflow-hidden h-6 rounded-full bg-slate-300 cursor-pointer transition-colors duration-200 ease-in-out"></label>' +
      '</div></div>' +
      '<div id="garson-conn-label" class="bg-indigo-600 text-white px-5 py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center gap-2 justify-center">' +
      '<span class="flex h-2 w-2 relative">' +
      '<span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>' +
      '<span class="relative inline-flex rounded-full h-2 w-2 bg-white"></span></span>' +
      '<span id="garson-conn-text">CANLI</span></div></div></div>' +
      '<div id="garson-talep-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">' +
      '<div class="col-span-full py-24 text-center"><i class="fa-solid fa-spinner fa-spin text-2xl text-slate-300"></i></div>' +
      '</div></main></div>'
    );
  }

  function bindEvents(el) {
    el.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('.gm-garson-kapat') : null;
      if (!btn) return;
      ev.preventDefault();
      talepKapat(btn.getAttribute('data-id'));
    });
    var toggle = document.getElementById('garsonIstekToggle');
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
        if (boot && boot.garson_istek_aktif != null) {
          updateToggleUi(!!Number(boot.garson_istek_aktif));
        }
        if (netDown()) {
          renderGrid(boot.bekleyen_garson_talepleri || [], { offline: true });
        } else {
          renderGrid(boot.bekleyen_garson_talepleri || [], { offline: false });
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
      // WS açıkken periyodik poll yok — event yeter; kapalıyken yedek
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
  window.GmPages.garson = {
    name: 'garson',
    path: '/garson',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
