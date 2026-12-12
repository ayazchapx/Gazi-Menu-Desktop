/**
 * Duyurular — native (islem/duyuru-islem.php JSON)
 */
(function (window, document) {
  'use strict';

  function L() {
    return window.GmProLight || {};
  }
  function esc(s) {
    return L().esc ? L().esc(s) : String(s == null ? '' : s);
  }
  function toast(msg, icon) {
    if (L().toast) L().toast(msg, icon);
  }

  var BODY = 'gm-pro-urunler-body';
  var state = { destroyed: false, rootEl: null, tick: null, rows: [], stats: {} };

  function post(fields) {
    return L().posPost('/islem/duyuru-islem.php', fields || {}, 20000);
  }

  function paint() {
    var rows = state.rows || [];
    var st = state.stats || {};
    var html = rows.length
      ? rows
          .map(function (d) {
            var ok = Number(d.okundu) === 1 || d.okundu === true;
            return (
              '<article class="bg-white rounded-[28px] border p-6 flex flex-col sm:flex-row gap-4">' +
              '<div class="w-12 h-12 rounded-2xl ' +
              (ok ? 'bg-slate-100 text-slate-400' : 'bg-indigo-50 text-indigo-600') +
              ' flex items-center justify-center shrink-0"><i class="fa-solid fa-bullhorn"></i></div>' +
              '<div class="min-w-0 flex-1"><h3 class="font-black text-slate-800">' +
              esc(d.baslik || d.title || 'Duyuru') +
              '</h3><div class="text-sm text-slate-600 mt-2 leading-relaxed">' +
              (d.icerik || d.metin || d.body || '') +
              '</div>' +
              '<p class="text-[11px] font-bold text-slate-400 mt-3">' +
              esc(d.tarih_fmt || d.tarih || d.olusturma || '') +
              '</p></div>' +
              '<button type="button" data-ok="' +
              esc(String(d.id)) +
              '" data-durum="' +
              (ok ? '0' : '1') +
              '" class="self-start px-4 py-2 rounded-xl text-xs font-black uppercase ' +
              (ok ? 'bg-slate-100 text-slate-500' : 'bg-indigo-600 text-white') +
              '">' +
              (ok ? 'Okunmadı yap' : 'Okundu') +
              '</button></article>'
            );
          })
          .join('')
      : '<div class="bg-white rounded-[32px] p-16 text-center border border-dashed text-slate-400 font-bold">Duyuru yok</div>';
    state.rootEl.innerHTML =
      '<div class="gm-pro-urunler">' +
      L().chrome('DUYURULAR', '#/dashboard') +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto">' +
      '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">' +
      '<div><h1 class="text-3xl font-black text-slate-900">Duyurular</h1>' +
      '<p class="text-[11px] font-bold text-slate-400 uppercase mt-1">' +
      (st.okunmamis_sayisi || 0) +
      ' okunmamış · ' +
      (st.toplam || rows.length) +
      ' toplam</p></div>' +
      '<button type="button" data-tum class="px-5 py-3 rounded-2xl bg-indigo-600 text-white text-xs font-black uppercase">Tümünü okundu</button></div>' +
      '<div class="space-y-4">' +
      html +
      '</div></div></div>';
  }

  function load() {
    post({ islem: 'liste' })
      .then(function (data) {
        if (state.destroyed) return;
        if (!data || data.durum === 'hata') {
          toast((data && data.mesaj) || 'Duyurular alınamadı', 'error');
          return;
        }
        state.rows = data.duyurular || data.items || [];
        state.stats = {
          okunmamis_sayisi: data.okunmamis_sayisi,
          toplam: data.toplam,
        };
        paint();
      })
      .catch(function () {
        toast('Duyurular alınamadı', 'error');
      });
  }

  function onRootClick(e) {
    if (e.target.closest('[data-tum]')) {
      post({ islem: 'tumunu_okundu' }).then(function () {
        load();
      });
      return;
    }
    var btn = e.target.closest('[data-ok]');
    if (!btn) return;
    var islem = btn.getAttribute('data-durum') === '1' ? 'okundu_isaretle' : 'okunmadi_isaretle';
    post({ islem: islem, duyuru_id: btn.getAttribute('data-ok') }).then(function () {
      load();
    });
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.addEventListener('click', onRootClick);
    el.innerHTML =
      '<div class="gm-pro-urunler">' +
      L().chrome('DUYURULAR', '#/dashboard') +
      '<div class="gm-pro-page-body p-8 font-bold text-slate-500">Yükleniyor…</div></div>';
    if (L().tickTime) {
      L().tickTime();
      state.tick = window.setInterval(L().tickTime, 1000);
    }
    load();
  }

  function unmount() {
    state.destroyed = true;
    if (state.rootEl) state.rootEl.removeEventListener('click', onRootClick);
    state.rootEl = null;
    if (state.tick) window.clearInterval(state.tick);
    document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.duyurular = {
    name: 'duyurular',
    path: '/duyurular',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
