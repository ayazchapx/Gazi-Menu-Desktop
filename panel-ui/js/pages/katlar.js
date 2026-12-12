/**
 * Katlar — native POS (web panel görünümü)
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-katlar-body';
  var state = {
    destroyed: false,
    rootEl: null,
    mode: 'list',
    q: '',
    rows: [],
    ozet: null,
    editing: null,
    tickTimer: null,
    searchTimer: null,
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
    var el = document.getElementById('gmProKtTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function isFail(data) {
    return !data || data.ok === false || data.durum === 'hata';
  }

  function kat(fields) {
    return api().postForm('/islem/kat-islem.php', fields || {}, { timeoutMs: 20000 });
  }

  function refreshBoot() {
    try {
      if (api() && typeof api().invalidateBootstrap === 'function') api().invalidateBootstrap();
      if (api() && typeof api().fetchBootstrap === 'function') {
        api().fetchBootstrap({ force: true }).catch(function () {});
      }
    } catch (e) {}
  }

  function chrome() {
    return (
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'KATLAR' }) : '') +
      '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProKtTime">--:--</div>' +
      '</div></header>'
    );
  }

  function listShell() {
    var o = state.ozet || {};
    return (
      '<div class="gm-pro-kategoriler">' +
      chrome() +
      '<main class="main-content">' +
      '<div class="w-full">' +
      '<div class="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 mb-8 bg-white p-6 md:p-8 rounded-[24px] border border-slate-100 shadow-sm">' +
      '<div class="flex gap-5 items-center">' +
      '<div class="w-16 h-16 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-200">' +
      '<i class="fa-solid fa-building text-3xl"></i></div>' +
      '<div><h1 class="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">Kat <span class="text-indigo-600">Yönetimi</span></h1>' +
      '<p class="text-slate-500 font-medium mt-1">Salon ve katlar — masa kurulumu</p></div></div>' +
      '<button type="button" id="gm-kt-yeni" class="w-full lg:w-auto bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3.5 rounded-2xl font-bold shadow-lg shadow-indigo-200 flex items-center justify-center gap-2">' +
      '<i class="fa-solid fa-plus"></i> Yeni Kat</button></div>' +
      '<div class="grid grid-cols-2 gap-3 mb-6 max-w-md">' +
      '<div class="bg-white border border-slate-100 rounded-2xl px-4 py-3"><div class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Kat</div><div class="text-xl font-black text-slate-900" id="gm-kt-stat-adet">' +
      esc(o.adet != null ? o.adet : '0') +
      '</div></div>' +
      '<div class="bg-white border border-slate-100 rounded-2xl px-4 py-3"><div class="text-[10px] font-bold text-indigo-500 uppercase tracking-wider">Masa</div><div class="text-xl font-black text-slate-900" id="gm-kt-stat-masa">' +
      esc(o.masa_toplam != null ? o.masa_toplam : '0') +
      '</div></div></div>' +
      '<div class="bg-white border border-slate-100 rounded-[24px] p-4 md:p-5 mb-6 shadow-sm">' +
      '<div class="relative">' +
      '<i class="fa-solid fa-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"></i>' +
      '<input type="search" id="gm-kt-q" class="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-11 pr-4 py-3 font-semibold text-slate-800 outline-none" placeholder="Kat ara…" value="' +
      esc(state.q) +
      '"></div></div>' +
      '<div id="gm-kt-list" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"></div>' +
      '</div></main></div>'
    );
  }

  function formShell(k) {
    k = k || { id: 0, kat_adi: '', sira: 0, masa_adet: 0 };
    var ad = k.kat_adi || '';
    return (
      '<div class="gm-pro-kategoriler">' +
      chrome() +
      '<main class="main-content">' +
      '<form id="gm-kt-form" class="w-full max-w-3xl">' +
      '<input type="hidden" name="id" value="' +
      esc(String(k.id || 0)) +
      '">' +
      '<div class="flex items-center gap-4 mb-8">' +
      '<button type="button" id="gm-kt-back" class="w-11 h-11 rounded-2xl bg-white border border-slate-200 text-slate-600">' +
      '<i class="fa-solid fa-arrow-left"></i></button>' +
      '<div><h1 class="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">' +
      (k.id ? 'Kat <span class="text-indigo-600">Düzenle</span>' : 'Yeni <span class="text-indigo-600">Kat</span>') +
      '</h1><p class="text-slate-500 font-medium mt-1">POS masa tahtasındaki salon / kat adı</p></div></div>' +
      '<section class="bg-white rounded-[24px] border border-slate-100 shadow-sm p-6 md:p-8 space-y-5">' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Kat adı</span>' +
      '<input type="text" name="kat_adi" required autocomplete="off" value="' +
      esc(ad) +
      '" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800 outline-none focus:border-indigo-400"></label>' +
      '<div class="grid grid-cols-1 md:grid-cols-2 gap-4">' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Sıra</span>' +
      '<input type="number" name="sira" min="0" step="1" value="' +
      esc(String(k.sira != null ? k.sira : 0)) +
      '" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800"></label>' +
      (k.id
        ? '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Masa sayısı</span>' +
          '<input type="text" readonly value="' +
          esc(String(k.masa_adet != null ? k.masa_adet : 0)) +
          '" class="w-full bg-slate-100 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-500"></label>'
        : '') +
      '</div>' +
      '<p class="text-sm font-semibold text-slate-400">Masası olan kat silinemez. Önce masaları başka kata taşıyın veya silin.</p>' +
      '<div class="flex flex-wrap gap-3 pt-2">' +
      '<button type="submit" class="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3.5 rounded-2xl font-bold shadow-lg shadow-indigo-200"><i class="fa-solid fa-check"></i> Kaydet</button>' +
      (k.id
        ? '<button type="button" id="gm-kt-sil" class="px-5 py-3 rounded-2xl bg-rose-50 text-rose-600 font-bold border border-rose-100">Sil</button>'
        : '') +
      '</div></section></form></main></div>'
    );
  }

  function renderStats() {
    var o = state.ozet || {};
    var adet = document.getElementById('gm-kt-stat-adet');
    var masa = document.getElementById('gm-kt-stat-masa');
    if (adet) adet.textContent = String(o.adet != null ? o.adet : 0);
    if (masa) masa.textContent = String(o.masa_toplam != null ? o.masa_toplam : 0);
  }

  function renderRows() {
    var el = document.getElementById('gm-kt-list');
    if (!el) return;
    if (!state.rows.length) {
      el.innerHTML =
        '<div class="col-span-full py-24 text-center bg-white rounded-[32px] border-2 border-dashed border-slate-100">' +
        '<i class="fas fa-layer-group text-slate-200 text-5xl mb-4"></i>' +
        '<h3 class="text-lg font-black text-slate-400 uppercase">Kat bulunamadı</h3></div>';
      return;
    }
    var html = '';
    state.rows.forEach(function (k) {
      html +=
        '<div class="bg-white border border-slate-200 rounded-[18px] p-4 flex items-center gap-4 shadow-sm hover:border-indigo-200 hover:shadow-md transition">' +
        '<div class="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-xl flex-shrink-0">' +
        '<i class="fas fa-building"></i></div>' +
        '<div class="min-w-0 flex-1">' +
        '<div class="font-extrabold text-slate-900 truncate">' +
        esc(k.kat_adi || '—') +
        '</div>' +
        '<div class="text-xs font-semibold text-slate-400 mt-1">Sıra ' +
        esc(k.sira != null ? k.sira : 0) +
        ' · ' +
        esc(k.masa_adet != null ? k.masa_adet : 0) +
        ' masa</div></div>' +
        '<button type="button" class="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-600" data-edit="' +
        esc(String(k.id)) +
        '" title="Düzenle"><i class="fas fa-pen"></i></button></div>';
    });
    el.innerHTML = html;
  }

  function paintList() {
    if (!state.rootEl) return;
    state.mode = 'list';
    state.rootEl.innerHTML = listShell();
    renderStats();
    renderRows();
    syncFilterBindings();
    tickTime();
  }

  function paintForm(k) {
    if (!state.rootEl) return;
    state.mode = 'form';
    state.editing = k;
    state.rootEl.innerHTML = formShell(k);
    bindForm();
    tickTime();
  }

  function loadListe() {
    return kat({ islem: 'liste', q: state.q || '' })
      .then(function (data) {
        if (state.destroyed) return;
        if (isFail(data)) {
          toast((data && data.mesaj) || 'Liste alınamadı', 'error');
          return;
        }
        state.rows = Array.isArray(data.katlar) ? data.katlar : [];
        state.ozet = data.ozet || null;
        renderStats();
        renderRows();
      })
      .catch(function () {
        if (state.destroyed) return;
        toast('Bağlantı hatası — kat-islem.php kurulu mu?', 'error');
        var el = document.getElementById('gm-kt-list');
        if (el) {
          el.innerHTML =
            '<div class="col-span-full py-16 text-center text-slate-500 font-semibold">Liste yüklenemedi. Panele <code>kat-islem.php</code> kopyalayın.</div>';
        }
      });
  }

  function syncFilterBindings() {
    var root = state.rootEl;
    if (!root || state.mode !== 'list') return;
    var q = root.querySelector('#gm-kt-q');
    if (q && !q.__gmKtBound) {
      q.__gmKtBound = true;
      q.addEventListener('input', function () {
        state.q = String(q.value || '').trim();
        if (state.searchTimer) window.clearTimeout(state.searchTimer);
        state.searchTimer = window.setTimeout(loadListe, 280);
      });
    }
  }

  function onRootClick(e) {
    if (state.mode !== 'list') return;
    if (e.target.closest('#gm-kt-yeni')) {
      paintForm({ id: 0, kat_adi: '', sira: 0, masa_adet: 0 });
      return;
    }
    var edit = e.target.closest('[data-edit]');
    if (!edit) return;
    var id = Number(edit.getAttribute('data-edit')) || 0;
    kat({ islem: 'detay', id: id })
      .then(function (data) {
        if (state.destroyed) return;
        if (isFail(data) || !data.kat) {
          toast((data && data.mesaj) || 'Kat alınamadı', 'error');
          return;
        }
        paintForm(data.kat);
      })
      .catch(function () {
        toast('Kat alınamadı', 'error');
      });
  }

  function bindForm() {
    var root = state.rootEl;
    if (!root) return;
    var back = root.querySelector('#gm-kt-back');
    if (back) {
      back.addEventListener('click', function () {
        paintList();
        loadListe();
      });
    }
    var sil = root.querySelector('#gm-kt-sil');
    if (sil && state.editing && state.editing.id) {
      sil.addEventListener('click', function () {
        if (window.confirm && !window.confirm('Bu kat silinsin mi? Masası olan katlar silinemez.')) return;
        kat({ islem: 'sil', id: state.editing.id })
          .then(function (data) {
            if (isFail(data)) {
              toast((data && data.mesaj) || 'Silinemedi', 'error');
              return;
            }
            toast('Silindi', 'success');
            refreshBoot();
            paintList();
            loadListe();
          })
          .catch(function () {
            toast('Silinemedi', 'error');
          });
      });
    }
    var form = root.querySelector('#gm-kt-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        kat({
          islem: 'kaydet',
          id: form.querySelector('[name="id"]').value || 0,
          kat_adi: form.querySelector('[name="kat_adi"]').value || '',
          sira: form.querySelector('[name="sira"]').value || 0,
        })
          .then(function (data) {
            if (isFail(data)) {
              toast((data && data.mesaj) || 'Kaydedilemedi', 'error');
              return;
            }
            toast('Kaydedildi', 'success');
            refreshBoot();
            paintList();
            loadListe();
          })
          .catch(function () {
            toast('Kaydedilemedi', 'error');
          });
      });
    }
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    state.mode = 'list';
    state.editing = null;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.addEventListener('click', onRootClick);
    paintList();
    loadListe();
    if (state.tickTimer) window.clearInterval(state.tickTimer);
    state.tickTimer = window.setInterval(tickTime, 1000);
  }

  function unmount() {
    state.destroyed = true;
    if (state.rootEl) {
      state.rootEl.removeEventListener('click', onRootClick);
    }
    state.rootEl = null;
    if (state.tickTimer) {
      window.clearInterval(state.tickTimer);
      state.tickTimer = null;
    }
    if (state.searchTimer) {
      window.clearTimeout(state.searchTimer);
      state.searchTimer = null;
    }
    document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.katlar = {
    name: 'katlar',
    path: '/katlar',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
