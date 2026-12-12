/**
 * Slider yönetimi — native #/slider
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
    rows: [],
    ozet: {},
    form: null,
    pendingFile: null,
    previewUrl: '',
  };

  function post(fields) {
    return L().posPost('/islem/slider-islem.php', fields || {}, 25000);
  }

  function img(s) {
    var api = window.GmLocalApi;
    var u = String((s && s.gorsel_url) || '').trim();
    if (u && api && api.mediaUrl) return api.mediaUrl(u) || u;
    return u;
  }

  function formHtml(s) {
    s = s || {};
    var src = state.previewUrl || img(s);
    return (
      '<div class="gm-pro-urunler">' +
      L().chrome(s.id ? 'SLIDER DÜZENLE' : 'YENİ SLIDER', '#/slider') +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto max-w-xl">' +
      '<button type="button" data-back class="mb-4 text-sm font-bold text-slate-500"><i class="fa-solid fa-arrow-left mr-2"></i>Liste</button>' +
      '<form id="gm-sl-form" class="bg-white rounded-[32px] border p-6 space-y-4">' +
      '<input type="hidden" name="id" value="' +
      esc(String(s.id || 0)) +
      '"><input type="hidden" name="eski_gorsel" value="' +
      esc(s.gorsel || '') +
      '">' +
      '<label class="cursor-pointer block"><div id="gm-sl-prev" class="aspect-[16/9] rounded-2xl bg-slate-100 overflow-hidden flex items-center justify-center text-slate-400">' +
      (src ? '<img src="' + esc(src) + '" class="w-full h-full object-cover" alt="">' : '<i class="fa-solid fa-image text-3xl"></i>') +
      '</div><input id="gm-sl-file" type="file" accept="image/*" class="hidden"></label>' +
      '<label class="block text-xs font-black uppercase text-slate-400">Başlık<input name="baslik" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(s.baslik || '') +
      '"></label>' +
      '<label class="block text-xs font-black uppercase text-slate-400">Link<input name="link" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(s.link || '') +
      '"></label>' +
      '<label class="block text-xs font-black uppercase text-slate-400">Sıra<input name="sira" type="number" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(s.sira || 0)) +
      '"></label>' +
      '<label class="flex items-center gap-2 font-bold text-sm"><input type="checkbox" name="durum" value="1"' +
      (Number(s.durum) !== 0 ? ' checked' : '') +
      '> Aktif (menüde göster)</label>' +
      '<button type="submit" class="w-full bg-sky-600 text-white py-4 rounded-2xl font-black uppercase">Kaydet</button></form></div></div>'
    );
  }

  function listHtml() {
    var o = state.ozet || {};
    var cards = state.rows.length
      ? '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' +
        state.rows
          .map(function (s) {
            var aktif = Number(s.durum) === 1;
            var src = img(s);
            return (
              '<article class="rounded-2xl border overflow-hidden bg-white">' +
              '<div class="relative aspect-[16/10] bg-slate-100">' +
              (src ? '<img src="' + esc(src) + '" class="w-full h-full object-cover" alt="">' : '') +
              '<span class="absolute top-2 right-2 text-[10px] font-black px-2.5 py-1 rounded-lg ' +
              (aktif ? 'bg-emerald-50 text-emerald-600' : 'bg-white text-slate-500') +
              '">' +
              (aktif ? 'Aktif' : 'Pasif') +
              '</span></div>' +
              '<div class="p-4"><p class="font-extrabold text-slate-800 text-sm truncate">' +
              esc(s.baslik || 'Slider') +
              '</p><p class="text-[10px] text-slate-400 font-bold truncate">' +
              esc(s.link || 'Link yok') +
              '</p>' +
              '<div class="flex justify-end gap-1.5 mt-3 pt-3 border-t">' +
              '<button type="button" data-edit="' +
              esc(String(s.id)) +
              '" class="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-500"><i class="fa-solid fa-pen text-xs"></i></button>' +
              '<button type="button" data-durum="' +
              esc(String(s.id)) +
              '" class="w-9 h-9 rounded-xl bg-slate-100 text-slate-500"><i class="fa-solid fa-power-off text-xs"></i></button>' +
              '<button type="button" data-sil="' +
              esc(String(s.id)) +
              '" class="w-9 h-9 rounded-xl bg-rose-50 text-rose-500"><i class="fa-solid fa-trash-can text-xs"></i></button></div></div></article>'
            );
          })
          .join('') +
        '</div>'
      : '<div class="p-14 text-center bg-white rounded-[32px] border"><p class="font-black text-lg">Henüz slider yok</p>' +
        '<button type="button" data-yeni class="mt-6 inline-flex items-center gap-2 bg-sky-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm">Slider ekle</button></div>';
    return (
      '<div class="gm-pro-urunler">' +
      L().chrome('SLIDER', '#/dashboard') +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto">' +
      '<div class="flex justify-between gap-4 mb-6"><div><h1 class="text-2xl font-black text-slate-800">Slider yönetimi</h1><p class="text-sm text-slate-500">Menü ana sayfa görselleri.</p></div>' +
      '<button type="button" data-yeni class="bg-sky-600 text-white px-5 py-3.5 rounded-2xl font-black text-sm"><i class="fa-solid fa-plus mr-1"></i> Yeni</button></div>' +
      '<div class="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6">' +
      '<div class="bg-white rounded-[32px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Aktif</p><p class="text-xl font-black">' +
      (o.aktif || 0) +
      '</p></div><div class="bg-white rounded-[32px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Toplam</p><p class="text-xl font-black">' +
      (o.toplam || 0) +
      '</p></div><div class="bg-white rounded-[32px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Pasif</p><p class="text-xl font-black">' +
      (o.pasif || 0) +
      '</p></div><div class="bg-sky-600 rounded-[32px] p-5 text-white"><p class="text-xs font-black uppercase opacity-70">Menüde</p><p class="text-xl font-black">' +
      (o.aktif || 0) +
      ' görsel</p></div></div>' +
      cards +
      '</div></div>'
    );
  }

  function paint() {
    if (!state.rootEl || state.destroyed) return;
    state.rootEl.innerHTML = state.form ? formHtml(state.form) : listHtml();
    if (!state.form) return;
    var file = state.rootEl.querySelector('#gm-sl-file');
    if (file) {
      file.addEventListener('change', function () {
        var f = file.files && file.files[0];
        if (!f) return;
        state.pendingFile = f;
        L()
          .fileToDataUrl(f)
          .then(function (url) {
            state.previewUrl = url;
            var box = document.getElementById('gm-sl-prev');
            if (box) box.innerHTML = '<img src="' + esc(url) + '" class="w-full h-full object-cover" alt="">';
          });
      });
    }
    var form = state.rootEl.querySelector('#gm-sl-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(form);
        var fields = {
          islem: 'kaydet',
          id: fd.get('id') || '0',
          baslik: fd.get('baslik') || '',
          link: fd.get('link') || '',
          sira: fd.get('sira') || '0',
          durum: form.querySelector('[name="durum"]').checked ? '1' : '0',
          eski_gorsel: fd.get('eski_gorsel') || '',
        };
        var go = function () {
          post(fields).then(function (d) {
            if (!d || d.ok === false) {
              toast((d && d.mesaj) || 'Kaydedilemedi', 'error');
              return;
            }
            toast('Kaydedildi', 'success');
            state.form = null;
            state.pendingFile = null;
            state.previewUrl = '';
            load();
          });
        };
        if (state.pendingFile) {
          L()
            .fileToDataUrl(state.pendingFile)
            .then(function (url) {
              fields.gorsel_base64 = url;
              var n = String(state.pendingFile.name || '');
              fields.gorsel_ext = n.slice(n.lastIndexOf('.') + 1).toLowerCase() || 'jpg';
              go();
            });
          return;
        }
        go();
      });
    }
  }

  function load() {
    post({ islem: 'liste' }).then(function (d) {
      if (state.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'Slider alınamadı', 'error');
        return;
      }
      state.rows = d.sliderlar || [];
      state.ozet = d.ozet || {};
      paint();
    });
  }

  function onRootClick(e) {
    if (e.target.closest('[data-yeni]')) {
      state.form = { id: 0, durum: 1, sira: (state.rows.length || 0) + 1 };
      state.pendingFile = null;
      state.previewUrl = '';
      paint();
      return;
    }
    if (e.target.closest('[data-back]')) {
      state.form = null;
      paint();
      return;
    }
    var edit = e.target.closest('[data-edit]');
    if (edit) {
      var id = Number(edit.getAttribute('data-edit'));
      state.form = state.rows.filter(function (r) {
        return Number(r.id) === id;
      })[0] || { id: id };
      state.pendingFile = null;
      state.previewUrl = '';
      paint();
      return;
    }
    var dur = e.target.closest('[data-durum]');
    if (dur) {
      post({ islem: 'durum', id: dur.getAttribute('data-durum') }).then(load);
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil) {
      if (!window.confirm('Slider silinsin mi?')) return;
      post({ islem: 'sil', id: sil.getAttribute('data-sil') }).then(load);
    }
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    state.form = null;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.addEventListener('click', onRootClick);
    el.innerHTML =
      '<div class="gm-pro-urunler">' +
      L().chrome('SLIDER', '#/dashboard') +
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
  window.GmPages.slider = {
    name: 'slider',
    path: '/slider',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
