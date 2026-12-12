/**
 * İstek Parçalar — native Pro SPA (veri API JSON, render yerel)
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-istek-body';
  var state = {
    destroyed: false,
    rootEl: null,
    timer: null,
    tickTimer: null,
    liveDebounce: null,
    onLiveUpdated: null,
    fp: '',
    sistemAktif: true,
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

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function bugunMetin() {
    var aylar = [
      '',
      'Ocak',
      'Şubat',
      'Mart',
      'Nisan',
      'Mayıs',
      'Haziran',
      'Temmuz',
      'Ağustos',
      'Eylül',
      'Ekim',
      'Kasım',
      'Aralık',
    ];
    var gunler = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    var n = new Date();
    return n.getDate() + ' ' + aylar[n.getMonth() + 1] + ' ' + n.getFullYear() + ', ' + gunler[n.getDay()];
  }

  function tickClock() {
    var el = document.getElementById('live-clock');
    if (!el) return;
    var n = new Date();
    el.textContent = pad2(n.getHours()) + ':' + pad2(n.getMinutes()) + ':' + pad2(n.getSeconds());
  }

  function tickHeader() {
    var el = document.getElementById('gmProIstekTime');
    if (!el) return;
    var n = new Date();
    el.textContent = pad2(n.getHours()) + ':' + pad2(n.getMinutes());
  }

  function goDash(e) {
    if (e) e.preventDefault();
    if (window.GmRouter) window.GmRouter.navigate('/dashboard', false);
    else window.location.hash = '/dashboard';
  }

  function chrome() {
    return (
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<button type="button" class="gm-pro-ay-back" data-gm-istek-back title="Geri"><i class="fas fa-chevron-left"></i></button>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'İSTEK PARÇALAR' }) : '') + '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProIstekTime">--:--</div></div></header>'
    );
  }

  function shellHtml() {
    return (
      '<div class="gm-pro-istek">' +
      chrome() +
      '<main class="main-content">' +
      '<div class="w-full">' +
      '<div class="gm-pro-istek-toolbar flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 mb-8 bg-white p-6 md:p-8 rounded-[24px] border border-slate-100 shadow-sm relative overflow-hidden">' +
      '<div class="relative z-10 flex gap-5 items-center">' +
      '<div class="w-16 h-16 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-200">' +
      '<i class="fa-solid fa-headphones-simple text-3xl"></i></div>' +
      '<div><h1 class="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">DJ &amp; <span class="text-indigo-600">İstek Parça</span></h1>' +
      '<p class="text-slate-500 font-medium mt-1 flex items-center gap-2">' +
      '<i class="fa-regular fa-calendar text-indigo-400"></i> ' +
      esc(bugunMetin()) +
      ' <span class="text-slate-300">|</span> ' +
      '<i class="fa-regular fa-clock text-indigo-400"></i> <span id="live-clock" class="font-bold text-slate-700">--:--:--</span></p></div></div>' +
      '<div class="relative z-10 flex flex-col sm:flex-row items-center gap-4 w-full lg:w-auto">' +
      '<div class="flex gap-4">' +
      '<div class="bg-amber-50 border border-amber-100 px-4 py-2 rounded-xl text-center">' +
      '<div class="text-[10px] font-bold text-amber-500 uppercase tracking-wider mb-1">Bekleyen</div>' +
      '<div id="istek-bekleyen-count" class="text-xl font-black text-amber-700">0</div></div>' +
      '<div class="bg-emerald-50 border border-emerald-100 px-4 py-2 rounded-xl text-center">' +
      '<div class="text-[10px] font-bold text-emerald-500 uppercase tracking-wider mb-1">Tamamlanan</div>' +
      '<div id="istek-tamamlanan-count" class="text-xl font-black text-emerald-700">0</div></div></div>' +
      '<div class="flex items-center gap-4 bg-slate-50 px-5 py-3 rounded-xl border border-slate-200 w-full sm:w-auto justify-between">' +
      '<div><div class="text-sm font-bold text-slate-800">Sistem Durumu</div>' +
      '<div class="text-[10px] font-medium text-slate-500" id="istek-sistem-lbl"><span class="text-emerald-500">Kabul Ediliyor</span></div></div>' +
      '<div class="relative inline-block w-12 align-middle select-none mt-1">' +
      '<input type="checkbox" id="sistemToggle" class="toggle-checkbox absolute block w-6 h-6 rounded-full bg-white border-4 appearance-none cursor-pointer z-10" checked/>' +
      '<label for="sistemToggle" class="toggle-label block overflow-hidden h-6 rounded-full bg-slate-300 cursor-pointer"></label>' +
      '</div></div></div></div>' +
      '<div class="flex gap-8 border-b border-slate-200 mb-8 px-2">' +
      '<button type="button" class="tab-btn active pb-4 text-slate-500 font-semibold text-sm hover:text-indigo-600 flex items-center gap-2" data-target="#aktif-tab">' +
      '<i class="fa-solid fa-compact-disc"></i> Sırada &amp; Çalanlar <span class="bg-indigo-100 text-indigo-700 text-[10px] px-2 py-0.5 rounded-full" id="istek-aktif-tab-badge">0</span></button>' +
      '<button type="button" class="tab-btn pb-4 text-slate-500 font-semibold text-sm hover:text-indigo-600 flex items-center gap-2" data-target="#gecmis-tab">' +
      '<i class="fa-solid fa-clock-rotate-left"></i> Geçmiş İstekler <span class="bg-slate-100 text-slate-600 text-[10px] px-2 py-0.5 rounded-full" id="istek-gecmis-tab-badge">0</span></button></div>' +
      '<div id="aktif-tab" class="tab-content active">' +
      '<div id="istek-aktif-grid" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">' +
      '<div class="col-span-full py-16 text-center text-slate-400 font-bold">Yükleniyor…</div></div></div>' +
      '<div id="gecmis-tab" class="tab-content">' +
      '<div id="istek-gecmis-grid" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6"></div></div>' +
      '</div></main></div>'
    );
  }

  function setCounts(b, t) {
    var map = {
      'istek-bekleyen-count': b,
      'istek-tamamlanan-count': t,
      'istek-aktif-tab-badge': b,
      'istek-gecmis-tab-badge': t,
    };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = String(map[id]);
    });
  }

  function emptyAktif() {
    return (
      '<div class="col-span-full py-24 text-center bg-white rounded-[32px] border-2 border-dashed border-slate-100">' +
      '<i class="fa-solid fa-music text-slate-200 text-5xl mb-4"></i>' +
      '<h3 class="text-lg font-black text-slate-400 uppercase">Bekleyen istek yok</h3>' +
      '<p class="text-sm text-slate-400 mt-2">Müşteri talepleri burada görünür</p></div>'
    );
  }

  function emptyGecmis() {
    return (
      '<div class="col-span-full py-24 text-center bg-white rounded-[32px] border-2 border-dashed border-slate-100">' +
      '<i class="fa-solid fa-clock-rotate-left text-slate-200 text-5xl mb-4"></i>' +
      '<h3 class="text-lg font-black text-slate-400 uppercase">Geçmiş boş</h3></div>'
    );
  }

  function renderAktifCard(row) {
    var playing = String(row.durum) === 'caliniyor';
    var badge = playing
      ? 'bg-indigo-100 text-indigo-700 border border-indigo-200'
      : 'bg-amber-100 text-amber-700 border border-amber-200';
    var badgeTxt = playing ? 'ŞU AN ÇALIYOR' : 'SIRADA BEKLİYOR';
    var badgeIcon = playing ? 'fa-volume-high' : 'fa-hourglass-half';
    var cardExtra = playing ? 'bg-indigo-50 border-indigo-200' : '';
    var iconBg = playing ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-400';
    var kisi = String(row.ad_soyad || '').trim() || 'Misafir Müşteri';
    var masa = String(row.masa_adi || '').trim() || 'Belirsiz';
    var notlar = String(row.notlar || '').trim();
    var actions = playing
      ? '<button type="button" class="col-span-2 py-3 rounded-xl bg-emerald-500 text-white text-xs font-bold" data-istek-act="tamamlandi" data-istek-id="' +
        esc(row.id) +
        '"><i class="fa-solid fa-check-double mr-1"></i> Şarkı Bitti (Tamamlandı)</button>'
      : '<button type="button" class="py-3 rounded-xl bg-indigo-600 text-white text-xs font-bold" data-istek-act="caliniyor" data-istek-id="' +
        esc(row.id) +
        '"><i class="fa-solid fa-play mr-1"></i> Çalmaya Başla</button>' +
        '<button type="button" class="py-3 rounded-xl bg-white border border-rose-200 text-rose-500 text-xs font-bold" data-istek-act="reddedildi" data-istek-id="' +
        esc(row.id) +
        '"><i class="fa-solid fa-ban mr-1"></i> Reddet</button>';

    return (
      '<div class="music-card ' +
      cardExtra +
      '">' +
      '<div class="flex-1">' +
      '<div class="flex justify-between items-center mb-5">' +
      '<span class="px-3 py-1.5 rounded-lg text-[10px] font-black tracking-widest ' +
      badge +
      '"><i class="fa-solid ' +
      badgeIcon +
      (playing ? ' animate-pulse' : '') +
      ' mr-1"></i> ' +
      badgeTxt +
      '</span>' +
      '<span class="text-xs font-bold text-slate-400 flex items-center gap-1"><i class="fa-regular fa-clock"></i> ' +
      esc(row.saat || '') +
      '</span></div>' +
      '<div class="flex gap-4 items-center mb-6">' +
      '<div class="w-16 h-16 rounded-2xl ' +
      iconBg +
      ' flex items-center justify-center shrink-0 shadow-sm"><i class="fa-solid fa-music text-2xl' +
      (playing ? ' fa-beat-fade' : '') +
      '"></i></div>' +
      '<div class="overflow-hidden min-w-0"><h3 class="font-black text-slate-800 text-lg truncate" title="' +
      esc(row.sarki_adi) +
      '">' +
      esc(row.sarki_adi) +
      '</h3><p class="text-slate-500 font-semibold truncate"><i class="fa-solid fa-microphone text-xs mr-1 opacity-50"></i> ' +
      esc(row.sanatci) +
      '</p></div></div>' +
      '<div class="bg-white rounded-xl p-3 mb-4 flex items-center justify-between border border-slate-100 shadow-sm">' +
      '<div class="flex items-center gap-3 min-w-0"><div class="w-10 h-10 rounded-full bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-400 shrink-0"><i class="fa-solid fa-user"></i></div>' +
      '<div class="min-w-0"><div class="text-[10px] text-slate-400 font-bold uppercase tracking-wider">İsteği Yapan</div>' +
      '<div class="font-bold text-slate-700 text-sm truncate">' +
      esc(kisi) +
      '</div></div></div>' +
      '<div class="text-right border-l border-slate-100 pl-3 shrink-0"><div class="text-[10px] text-indigo-400 font-bold uppercase tracking-wider">Konum</div>' +
      '<div class="font-black text-indigo-600 text-sm">' +
      esc(masa) +
      '</div></div></div>' +
      (notlar
        ? '<div class="text-xs text-slate-600 font-medium bg-slate-50 p-3 rounded-xl border border-slate-100 mb-4 flex gap-2"><i class="fa-solid fa-quote-left text-slate-300 mt-0.5"></i><span>' +
          esc(notlar) +
          '</span></div>'
        : '') +
      '</div>' +
      '<div class="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-100">' +
      actions +
      '</div></div>'
    );
  }

  function renderGecmisCard(row) {
    var done = String(row.durum) === 'tamamlandi';
    var badge = done
      ? 'bg-emerald-50 text-emerald-600 border border-emerald-100'
      : 'bg-rose-50 text-rose-600 border border-rose-100';
    var badgeTxt = done ? 'Tamamlandı' : 'Reddedildi';
    var icon = done ? 'fa-check' : 'fa-xmark';
    var kisi = String(row.ad_soyad || '').trim() || 'Misafir';
    var masa = String(row.masa_adi || '').trim() || 'Belirsiz';
    return (
      '<div class="music-card bg-slate-50/50 opacity-90">' +
      '<div class="flex-1">' +
      '<div class="flex justify-between items-center mb-4">' +
      '<span class="px-2 py-1 rounded text-[10px] font-bold uppercase ' +
      badge +
      '"><i class="fa-solid ' +
      icon +
      ' mr-1"></i> ' +
      badgeTxt +
      '</span>' +
      '<span class="text-xs font-medium text-slate-400">' +
      esc(row.tarih_kisa || row.saat || '') +
      '</span></div>' +
      '<div class="mb-4"><h3 class="font-bold text-slate-700 text-md truncate">' +
      esc(row.sarki_adi) +
      '</h3><p class="text-slate-500 text-xs truncate">' +
      esc(row.sanatci) +
      '</p></div>' +
      '<div class="text-xs font-medium text-slate-500 flex items-center gap-2 mb-2"><i class="fa-solid fa-user w-4"></i> ' +
      esc(kisi) +
      '</div>' +
      '<div class="text-xs font-medium text-slate-500 flex items-center gap-2"><i class="fa-solid fa-chair w-4"></i> ' +
      esc(masa) +
      '</div></div>' +
      '<div class="mt-4 pt-3 border-t border-slate-200">' +
      '<button type="button" class="w-full py-2 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-bold" data-istek-act="beklemede" data-istek-id="' +
      esc(row.id) +
      '"><i class="fa-solid fa-rotate-left mr-1"></i> Geri Al (Sıraya Ekle)</button>' +
      '</div></div>'
    );
  }

  function applyListe(data, force) {
    if (!data || state.destroyed) return;
    var fp = String(data.fp || '');
    if (!force && fp && fp === state.fp) return;
    state.fp = fp;

    var aktif = Array.isArray(data.aktif) ? data.aktif : [];
    var gecmis = Array.isArray(data.gecmis) ? data.gecmis : [];
    var a = document.getElementById('istek-aktif-grid');
    var g = document.getElementById('istek-gecmis-grid');

    if (a) {
      a.innerHTML = aktif.length ? aktif.map(renderAktifCard).join('') : emptyAktif();
    }
    if (g) {
      g.innerHTML = gecmis.length ? gecmis.map(renderGecmisCard).join('') : emptyGecmis();
    }

    var bekleyen = aktif.length || Number(data.bekleyen || 0);
    var tamam = gecmis.length || Number(data.tamamlanan || 0);
    setCounts(bekleyen, tamam);

    if (typeof data.sistem_aktif !== 'undefined') {
      state.sistemAktif = !!Number(data.sistem_aktif);
      var tg = document.getElementById('sistemToggle');
      if (tg) tg.checked = state.sistemAktif;
      var lbl = document.getElementById('istek-sistem-lbl');
      if (lbl) {
        lbl.innerHTML = state.sistemAktif
          ? '<span class="text-emerald-500">Kabul Ediliyor</span>'
          : '<span class="text-rose-500">Kapalı</span>';
      }
    }
  }

  function yenile(force) {
    var client = api();
    if (!client || typeof client.postForm !== 'function') {
      return Promise.reject(new Error('API yok'));
    }
    return client
      .postForm('/istek_parcalar', { islem: 'liste_json' })
      .then(function (data) {
        applyListe(data, !!force);
      })
      .catch(function () {
        var a = document.getElementById('istek-aktif-grid');
        if (a && !state.fp) {
          a.innerHTML =
            '<div class="col-span-full py-16 text-center text-amber-600 font-bold">Liste alınamadı — bağlantıyı kontrol edin</div>';
        }
      });
  }

  function durumDegistir(id, durum) {
    var client = api();
    if (!client) return;
    client
      .postForm('/istek_parcalar', {
        islem: 'durum_degistir',
        istek_id: String(id),
        yeni_durum: String(durum),
      })
      .then(function () {
        yenile(true);
      })
      .catch(function () {
        yenile(true);
      });
  }

  function bind(el) {
    var back = el.querySelector('[data-gm-istek-back]');
    if (back) back.addEventListener('click', goDash);

    el.addEventListener('click', function (e) {
      var tab = e.target.closest('.tab-btn');
      if (tab && el.contains(tab)) {
        el.querySelectorAll('.tab-btn').forEach(function (b) {
          b.classList.toggle('active', b === tab);
        });
        el.querySelectorAll('.tab-content').forEach(function (c) {
          c.classList.remove('active');
        });
        var target = tab.getAttribute('data-target');
        var panel = target ? el.querySelector(target) : null;
        if (panel) panel.classList.add('active');
        return;
      }
      var actBtn = e.target.closest('[data-istek-act]');
      if (actBtn && el.contains(actBtn)) {
        e.preventDefault();
        durumDegistir(actBtn.getAttribute('data-istek-id'), actBtn.getAttribute('data-istek-act'));
      }
    });

    var tg = document.getElementById('sistemToggle');
    if (tg) {
      tg.addEventListener('change', function () {
        var durum = tg.checked ? 1 : 0;
        var client = api();
        if (!client) {
          tg.checked = !tg.checked;
          return;
        }
        client
          .postForm('/istek_parcalar', { islem: 'sistem_durum_guncelle', durum: String(durum) })
          .then(function (res) {
            if (res && res.success === false) {
              tg.checked = !tg.checked;
              return;
            }
            yenile(true);
          })
          .catch(function () {
            tg.checked = !tg.checked;
          });
      });
    }
  }

  function mount(el) {
    if (!el) throw new Error('istek-parcalar: app el yok');
    state.destroyed = false;
    state.rootEl = el;
    state.fp = '';
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.innerHTML = shellHtml();
    bind(el);
    tickClock();
    tickHeader();
    if (state.tickTimer) window.clearInterval(state.tickTimer);
    state.tickTimer = window.setInterval(function () {
      if (document.hidden) return;
      tickClock();
      tickHeader();
    }, 1000);
    yenile(true);

    // İstek parça ayrı API — panel WS'e güvenilmez
    if (state.onLiveUpdated) {
      window.removeEventListener('gm-live-updated', state.onLiveUpdated);
    }
    state.onLiveUpdated = function () {
      if (state.destroyed || document.hidden) return;
      if (state.liveDebounce) return;
      state.liveDebounce = window.setTimeout(function () {
        state.liveDebounce = null;
        if (!state.destroyed) yenile(false);
      }, 80);
    };
    window.addEventListener('gm-live-updated', state.onLiveUpdated);

    if (state.timer) window.clearInterval(state.timer);
    state.timer = window.setInterval(function () {
      if (state.destroyed || document.hidden) return;
      yenile(false);
    }, 4000);
  }

  function unmount() {
    state.destroyed = true;
    document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    if (state.timer) window.clearInterval(state.timer);
    if (state.tickTimer) window.clearInterval(state.tickTimer);
    if (state.liveDebounce) window.clearTimeout(state.liveDebounce);
    if (state.onLiveUpdated) {
      window.removeEventListener('gm-live-updated', state.onLiveUpdated);
      state.onLiveUpdated = null;
    }
    state.timer = null;
    state.tickTimer = null;
    state.liveDebounce = null;
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.istekParcalar = {
    name: 'istek-parcalar',
    path: '/istek-parcalar',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
