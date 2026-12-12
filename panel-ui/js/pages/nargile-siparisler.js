/**
 * Nargile sipariş / köz takip paneli — native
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
  var state = {
    destroyed: false,
    rootEl: null,
    tick: null,
    poll: null,
    liveDebounce: null,
    onLiveUpdated: null,
    sonKoz: 0,
    listeFp: '',
  };

  function post(fields) {
    return L().posPost('/islem/nargile-islem.php', fields || {}, 20000);
  }

  function karisimHtml(s) {
    var parts = String(s || '')
      .split(',')
      .map(function (x) {
        return x.trim();
      })
      .filter(Boolean);
    if (!parts.length) return '';
    return parts
      .map(function (a) {
        return '<span class="bg-slate-50 text-slate-500 px-2 py-1 rounded-md text-[10px] font-bold border">#' + esc(a) + '</span>';
      })
      .join('');
  }

  function paint(res) {
    res = res || { kozler: [], siparisler: [] };
    var kozler = res.kozler || [];
    var siparisler = res.siparisler || [];
    var fp = '';
    try {
      fp =
        kozler
          .map(function (k) {
            return 'k' + String(k.id) + ':' + String(k.gecen_sure || '');
          })
          .join(',') +
        '|' +
        siparisler
          .map(function (s) {
            return 's' + String(s.id) + ':' + String(s.durum || s.saat || '');
          })
          .join(',');
    } catch (eFp) {
      fp = String(Date.now());
    }
    if (fp && fp === state.listeFp && state.rootEl && state.rootEl.querySelector('.gm-pro-nargile')) {
      return;
    }
    state.listeFp = fp;
    var kozHtml = kozler.length
      ? kozler
          .map(function (k) {
            return (
              '<div class="gm-nar-koz bg-white p-5 rounded-[32px] border flex items-center justify-between">' +
              '<div class="flex items-center gap-4"><div class="w-14 h-14 bg-red-600 text-white rounded-2xl flex items-center justify-center text-xl font-black">' +
              esc(k.masa_adi) +
              '</div><div><div class="font-bold text-slate-800">' +
              esc(k.urun_adi) +
              '</div><div class="text-[11px] text-red-500 font-bold uppercase">' +
              esc(k.gecen_sure) +
              ' önce</div></div></div>' +
              '<button type="button" data-act="koz_tamamla" data-id="' +
              esc(String(k.id)) +
              '" class="bg-slate-900 text-white px-5 py-3 rounded-xl text-xs font-bold">Götürdüm</button></div>'
            );
          })
          .join('')
      : '<div class="text-center p-10 bg-white rounded-[32px] text-slate-400 border border-dashed">Köz talebi yok</div>';
    var sipHtml = siparisler.length
      ? siparisler
          .map(function (s) {
            return (
              '<div class="bg-white p-6 rounded-[32px] border flex flex-col justify-between">' +
              '<div><div class="flex justify-between mb-4"><span class="bg-indigo-100 text-indigo-700 px-3 py-1 rounded-lg font-black text-xs">' +
              esc(s.masa_adi) +
              '</span><span class="text-[10px] font-bold text-slate-400">' +
              esc(s.saat || '') +
              '</span></div>' +
              '<div class="text-lg font-extrabold text-slate-800 mb-2">' +
              esc(s.urun_adi) +
              '</div><div class="flex flex-wrap gap-1 mb-6">' +
              karisimHtml(s.karisim) +
              '</div></div>' +
              '<div class="flex gap-2">' +
              '<button type="button" data-act="siparis_hazirla" data-id="' +
              esc(String(s.id)) +
              '" class="flex-1 bg-amber-500 text-white py-3 rounded-xl text-[10px] font-black uppercase">Hazırla</button>' +
              '<button type="button" data-act="siparis_teslim" data-id="' +
              esc(String(s.id)) +
              '" class="flex-1 bg-emerald-500 text-white py-3 rounded-xl text-[10px] font-black uppercase">Teslim et</button></div></div>'
            );
          })
          .join('')
      : '<div class="col-span-2 text-center p-10 bg-white rounded-[32px] text-slate-400 border border-dashed">Bekleyen sipariş yok</div>';
    if (kozler.length > state.sonKoz) {
      try {
        var a = document.getElementById('gm-nar-ping');
        if (a && a.play) a.play();
      } catch (e) {}
    }
    state.sonKoz = kozler.length;
    state.rootEl.innerHTML =
      '<div class="gm-pro-urunler gm-pro-nargile">' +
      L().chrome('NARGİLE SİPARİŞLER', '#/nargileler') +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto">' +
      '<div class="flex flex-col md:flex-row justify-between gap-6 mb-8">' +
      '<div><h1 class="text-3xl font-black text-slate-900">Nargile takip</h1><p class="text-slate-500 text-sm">Yeni siparişler ve köz talepleri.</p></div>' +
      '<div class="flex gap-3"><div class="bg-white p-4 rounded-2xl border min-w-[120px] text-center"><div class="text-[10px] font-black text-slate-400 uppercase">Bekleyen köz</div><div class="text-2xl font-black text-red-600">' +
      kozler.length +
      '</div></div><div class="bg-white p-4 rounded-2xl border min-w-[120px] text-center"><div class="text-[10px] font-black text-slate-400 uppercase">Aktif sipariş</div><div class="text-2xl font-black text-indigo-600">' +
      siparisler.length +
      '</div></div></div></div>' +
      '<div class="grid grid-cols-1 xl:grid-cols-2 gap-10">' +
      '<div><div class="flex items-center gap-2 px-2 text-red-600 font-black uppercase text-xs tracking-widest mb-3"><i class="fa-solid fa-fire-burner"></i> Köz bekleyenler</div><div class="space-y-4">' +
      kozHtml +
      '</div></div>' +
      '<div><div class="flex items-center gap-2 px-2 text-indigo-600 font-black uppercase text-xs tracking-widest mb-3"><i class="fa-solid fa-wind"></i> Yeni nargileler</div><div class="grid grid-cols-1 md:grid-cols-2 gap-4">' +
      sipHtml +
      '</div></div></div></div>' +
      '<audio id="gm-nar-ping" src="' +
      esc((window.GmLocalApi && window.GmLocalApi.panelUrl('/assets/sounds/notif.mp3')) || '') +
      '" preload="auto"></audio></div>';
  }

  function yenile() {
    post({ islem: 'canli_takip' })
      .then(function (data) {
        if (state.destroyed) return;
        paint(data || { kozler: [], siparisler: [] });
      })
      .catch(function () {});
  }

  function onRootClick(e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    post({ islem: btn.getAttribute('data-act'), id: btn.getAttribute('data-id') })
      .then(function (data) {
        var ok = data && (data.ok === true || data.durum === 'tamam' || data.raw === 'ok' || String(data.raw || '').trim() === 'ok');
        if (!ok && data && data.ok === false) {
          toast('İşlem başarısız', 'error');
          return;
        }
        yenile();
      })
      .catch(function () {
        toast('İşlem başarısız', 'error');
      });
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    state.sonKoz = 0;
    state.listeFp = '';
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.addEventListener('click', onRootClick);
    el.innerHTML =
      '<div class="gm-pro-urunler">' +
      L().chrome('NARGİLE SİPARİŞLER', '#/nargileler') +
      '<div class="gm-pro-page-body p-8 font-bold text-slate-500">Yükleniyor…</div></div>';
    if (L().tickTime) {
      L().tickTime();
      state.tick = window.setInterval(L().tickTime, 1000);
    }
    yenile();

    // Nargile köz paneli ayrı API — panel WS'e güvenilmez
    if (state.onLiveUpdated) {
      window.removeEventListener('gm-live-updated', state.onLiveUpdated);
    }
    state.onLiveUpdated = function () {
      if (state.destroyed || document.hidden) return;
      if (state.liveDebounce) return;
      state.liveDebounce = window.setTimeout(function () {
        state.liveDebounce = null;
        if (!state.destroyed) yenile();
      }, 80);
    };
    window.addEventListener('gm-live-updated', state.onLiveUpdated);

    if (state.poll) window.clearInterval(state.poll);
    state.poll = window.setInterval(function () {
      if (state.destroyed || document.hidden) return;
      yenile();
    }, 4000);
  }

  function unmount() {
    state.destroyed = true;
    if (state.rootEl) state.rootEl.removeEventListener('click', onRootClick);
    state.rootEl = null;
    if (state.tick) window.clearInterval(state.tick);
    if (state.poll) window.clearInterval(state.poll);
    if (state.liveDebounce) window.clearTimeout(state.liveDebounce);
    if (state.onLiveUpdated) {
      window.removeEventListener('gm-live-updated', state.onLiveUpdated);
      state.onLiveUpdated = null;
    }
    state.liveDebounce = null;
    document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.nargileSiparisler = {
    name: 'nargile-siparisler',
    path: '/nargile-siparisler',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
