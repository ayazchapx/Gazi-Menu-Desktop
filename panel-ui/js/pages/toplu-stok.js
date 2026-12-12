/**
 * Toplu stok — native #/toplu-stok ve #/stok
 */
(function (window, document) {
  'use strict';
  function L() {
    return window.GmProLight || {};
  }
  function esc(s) {
    return L().esc(s);
  }
  var BODY = 'gm-pro-urunler-body';
  var state = { destroyed: false, tick: null, data: null };

  function paint(el, d, msg) {
    var kat = d.kategoriler || [];
    var urunler = d.urunler || [];
    var o = d.ozet || {};
    var katOpts = kat
      .map(function (k) {
        return '<option value="' + esc(String(k.id)) + '">' + esc(k.kategori_adi) + '</option>';
      })
      .join('');
    var rows = urunler
      .map(function (u) {
        var sinirsiz = Number(u.sinirsiz_stok) === 1;
        return (
          '<label class="flex items-center gap-3 p-3 rounded-2xl border border-slate-100 bg-slate-50/60 ' +
          (sinirsiz ? 'opacity-60' : '') +
          '"><div class="min-w-0 flex-1"><p class="font-bold text-slate-800 truncate">' +
          esc(u.urun_adi) +
          '</p><p class="text-[11px] text-slate-500">' +
          esc(u.kategori_adi || 'Kategorisiz') +
          ' · stok ' +
          esc(String(u.stok || 0)) +
          (sinirsiz ? ' · sınırsız' : '') +
          '</p></div>' +
          (sinirsiz
            ? '<span class="text-[10px] font-black uppercase text-slate-400">—</span>'
            : '<input type="number" min="1" step="1" class="ts-urun-miktar w-24 px-3 py-2 rounded-xl border text-sm font-bold" data-id="' +
              esc(String(u.id)) +
              '" placeholder="+">') +
          '</label>'
        );
      })
      .join('');
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.innerHTML =
      '<div class="gm-pro-urunler gm-pro-toplu-stok">' +
      L().chrome('TOPLU STOK', '#/urunler') +
      '<div class="gm-pro-page-body p-4 sm:p-8 space-y-6">' +
      (msg ? '<div class="p-4 rounded-2xl bg-emerald-50 text-emerald-700 border font-bold text-sm">' + esc(msg) + '</div>' : '') +
      '<div><h1 class="text-2xl font-black text-slate-800 flex items-center gap-3"><span class="w-10 h-10 bg-emerald-100 text-emerald-600 rounded-xl flex items-center justify-center"><i class="fa-solid fa-boxes-stacked"></i></span> TOPLU STOK</h1><p class="text-slate-500 text-sm mt-1 sm:ml-14">Tüm ürünlere veya kategoriye toplu ekleme/eksiltme yapın.</p></div>' +
      '<div class="grid grid-cols-2 xl:grid-cols-4 gap-4">' +
      '<div class="bg-white p-5 rounded-[32px] border"><p class="text-[10px] font-black text-slate-400 uppercase">Toplam ürün</p><p class="text-2xl font-black">' +
      (o.urun || 0) +
      '</p></div><div class="bg-white p-5 rounded-[32px] border"><p class="text-[10px] font-black text-slate-400 uppercase">Stokta</p><p class="text-2xl font-black text-emerald-700">' +
      (o.stokta || 0) +
      '</p></div><div class="bg-white p-5 rounded-[32px] border"><p class="text-[10px] font-black text-slate-400 uppercase">Tükendi</p><p class="text-2xl font-black text-rose-700">' +
      (o.tukendi || 0) +
      '</p></div><div class="bg-white p-5 rounded-[32px] border ts-gradient text-white" style="background:linear-gradient(135deg,#059669,#0d9488)"><p class="text-[10px] font-black uppercase opacity-70">Sınırsız</p><p class="text-2xl font-black">' +
      (o.sinirsiz || 0) +
      '</p></div></div>' +
      '<div class="grid grid-cols-1 xl:grid-cols-3 gap-6"><div class="xl:col-span-2 space-y-6">' +
      '<div class="bg-white rounded-[32px] border p-6 space-y-4"><h3 class="font-black text-sm uppercase">Toplu stok işlemi</h3>' +
      '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' +
      '<label class="block text-[10px] font-black text-slate-400 uppercase">Kapsam<select id="ts-kapsam" class="mt-2 w-full px-4 py-3.5 rounded-2xl border bg-slate-50 font-bold"><option value="tum">Tüm ürünler</option><option value="kategori">Sadece kategori</option></select></label>' +
      '<label class="block text-[10px] font-black text-slate-400 uppercase">Kategori<select id="ts-kategori-id" class="mt-2 w-full px-4 py-3.5 rounded-2xl border bg-slate-50 font-bold" disabled><option value="">Kategori seçin</option>' +
      katOpts +
      '</select></label>' +
      '<label class="block text-[10px] font-black text-slate-400 uppercase">Yön<select id="ts-yon" class="mt-2 w-full px-4 py-3.5 rounded-2xl border bg-slate-50 font-bold"><option value="ekle">Stok ekle (+)</option><option value="eksilt">Stok eksilt (−)</option></select></label>' +
      '<label class="block text-[10px] font-black text-slate-400 uppercase">Miktar<input id="ts-miktar" type="number" min="1" class="mt-2 w-full px-4 py-3.5 rounded-2xl border bg-slate-50 font-bold" placeholder="Örn: 100"></label></div>' +
      '<button type="button" id="ts-toplu-uygula" class="px-6 py-3.5 rounded-2xl text-white font-black text-sm" style="background:linear-gradient(135deg,#059669,#0d9488)"><i class="fa-solid fa-bolt"></i> Toplu uygula</button></div>' +
      '<div class="bg-white rounded-[32px] border p-6"><h3 class="font-black text-sm uppercase mb-4">Ürün bazlı hızlı stok</h3>' +
      '<select id="ts-urun-yon" class="mb-4 w-full sm:max-w-xs px-4 py-3 rounded-2xl border bg-slate-50 font-bold"><option value="ekle">Yazılanları ekle (+)</option><option value="eksilt">Yazılanları eksilt (−)</option></select>' +
      '<div class="space-y-2 max-h-[50vh] overflow-y-auto">' +
      (rows || '<p class="text-slate-500 p-8 text-center">Ürün yok</p>') +
      '</div>' +
      '<button type="button" id="ts-urun-uygula" class="mt-4 px-6 py-3.5 rounded-2xl bg-slate-900 text-white font-black text-sm">Seçilenleri uygula</button></div></div>' +
      '<div class="bg-amber-50 border border-amber-100 rounded-[32px] p-6"><h3 class="font-black text-amber-900 text-sm mb-2">Not</h3><p class="text-sm text-amber-900/80">Sınırsız stoklu ürünler toplu işlemden etkilenmez.</p><a href="#/toplu-urun-aktar" class="inline-flex mt-4 text-xs font-black uppercase text-amber-800">Toplu aktar →</a></div>' +
      '</div></div></div>';
    L().tickTime();
    if (state.tick) window.clearInterval(state.tick);
    state.tick = window.setInterval(L().tickTime, 1000);
    var kaps = el.querySelector('#ts-kapsam');
    var katEl = el.querySelector('#ts-kategori-id');
    if (kaps && katEl) {
      kaps.addEventListener('change', function () {
        katEl.disabled = kaps.value !== 'kategori';
      });
    }
    el.querySelector('#ts-toplu-uygula').addEventListener('click', function () {
      L()
        .posPost('/islem/toplu-stok-islem.php', {
          islem: 'toplu_islem',
          kapsam: kaps.value,
          kategori_id: katEl.value || 0,
          yon: el.querySelector('#ts-yon').value,
          stok_miktar: el.querySelector('#ts-miktar').value,
        })
        .then(function (r) {
          if (r && r.ok) {
            L().toast(r.mesaj || 'Güncellendi', 'success');
            load(el, r.mesaj);
          } else L().toast((r && r.mesaj) || 'Hata', 'error');
        });
    });
    el.querySelector('#ts-urun-uygula').addEventListener('click', function () {
      var map = {};
      el.querySelectorAll('.ts-urun-miktar').forEach(function (inp) {
        if (inp.value) map[inp.getAttribute('data-id')] = Number(inp.value) || 0;
      });
      L()
        .posPost('/islem/toplu-stok-islem.php', {
          islem: 'urun_bazli_islem',
          yon: el.querySelector('#ts-urun-yon').value,
          stoklar_json: JSON.stringify(map),
        })
        .then(function (r) {
          if (r && r.ok) {
            L().toast(r.mesaj || 'Güncellendi', 'success');
            load(el, r.mesaj);
          } else L().toast((r && r.mesaj) || 'Hata', 'error');
        });
    });
  }

  function load(el, msg) {
    state.destroyed = false;
    L()
      .posPost('/islem/toplu-stok-islem.php', { islem: 'liste' })
      .then(function (d) {
        if (state.destroyed) return;
        if (!d || d.durum !== 'tamam') {
          paint(el, { urunler: [], kategoriler: [], ozet: {} }, (d && d.mesaj) || 'Yüklenemedi');
          return;
        }
        paint(el, d, msg || '');
      });
  }

  function unmount() {
    state.destroyed = true;
    if (state.tick) window.clearInterval(state.tick);
    document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.topluStok = {
    name: 'toplu-stok',
    path: '/toplu-stok',
    mount: function (el) {
      load(el);
    },
    unmount: unmount,
  };
})(window, document);
