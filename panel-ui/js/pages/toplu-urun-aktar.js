/**
 * Toplu ürün aktar — native #/toplu-urun-aktar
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
  var state = { destroyed: false, tick: null, fileData: '', fileName: '' };

  function paint(el, d, ozet) {
    d = d || {};
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    var ozetHtml = '';
    if (ozet) {
      ozetHtml =
        '<div class="p-4 rounded-2xl ' +
        (ozet.failed ? 'bg-amber-50 text-amber-800 border-amber-100' : 'bg-emerald-50 text-emerald-700 border-emerald-100') +
        ' border font-bold text-sm">Eklenen ' +
        (ozet.added || 0) +
        ' · Güncellenen ' +
        (ozet.updated || 0) +
        ' · Atlanan ' +
        (ozet.skipped || 0) +
        (ozet.errors && ozet.errors[0] ? ' · ' + esc(ozet.errors[0]) : '') +
        '</div>';
    }
    el.innerHTML =
      '<div class="gm-pro-urunler">' +
      L().chrome('TOPLU ÜRÜN AKTAR', '#/urunler') +
      '<div class="gm-pro-page-body p-4 sm:p-8 space-y-6">' +
      ozetHtml +
      '<div><h1 class="text-2xl font-black text-slate-800">Toplu Ürün Aktar</h1><p class="text-slate-500 text-sm mt-1">RestoMenu .xlsx dosyasını içe aktarın.</p></div>' +
      '<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">' +
      '<div class="bg-white p-5 rounded-[32px] border"><p class="text-[10px] font-black text-slate-400 uppercase">Toplam ürün</p><p class="text-2xl font-black">' +
      (d.urun_sayisi || 0) +
      '</p></div><div class="bg-white p-5 rounded-[32px] border"><p class="text-[10px] font-black text-slate-400 uppercase">Kategori</p><p class="text-2xl font-black">' +
      (d.kategori_sayisi || 0) +
      '</p></div><div class="bg-white p-5 rounded-[32px] border"><p class="text-[10px] font-black text-slate-400 uppercase">Kaynak</p><p class="text-lg font-black">RestoMenu</p></div>' +
      '<div class="p-5 rounded-[32px] text-white" style="background:linear-gradient(135deg,#7c3aed,#4f46e5)"><p class="text-[10px] font-black uppercase opacity-70">Görseller</p><p class="text-sm font-bold">URL’ler otomatik indirilir</p></div></div>' +
      '<div class="bg-white rounded-[32px] border p-6 lg:p-8 space-y-6 max-w-3xl">' +
      '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' +
      '<label class="block text-[10px] font-black text-slate-400 uppercase">Kaynak<select id="tua-kaynak" class="mt-2 w-full px-4 py-3.5 rounded-2xl border bg-slate-50 font-bold"><option value="restomenu">RestoMenu</option></select></label>' +
      '<label class="block text-[10px] font-black text-slate-400 uppercase">Çakışan ürünler<select id="tua-cakisma" class="mt-2 w-full px-4 py-3.5 rounded-2xl border bg-slate-50 font-bold"><option value="atla">Mevcut ürünü atla</option><option value="guncelle">Mevcut ürünü güncelle</option></select></label></div>' +
      '<label class="block cursor-pointer"><span class="block text-[10px] font-black text-slate-400 uppercase mb-2">XLSX dosyası</span>' +
      '<div id="tua-preview" class="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center text-slate-400"><i class="fa-solid fa-file-excel text-3xl text-violet-300 mb-2"></i><p class="text-[10px] font-black uppercase">Dosya seç</p><p id="tua-ad" class="text-xs font-bold mt-1">Yalnızca .xlsx</p></div>' +
      '<input type="file" id="tua-dosya" accept=".xlsx" class="hidden"></label>' +
      '<div class="rounded-2xl bg-slate-50 border p-5"><p class="text-[10px] font-black text-slate-400 uppercase mb-2">Beklenen kolonlar</p><p class="text-sm font-bold font-mono">Category, Ürün Adı, Fiyatı, qrDesc, active, Stok, image</p></div>' +
      '<button type="button" id="tua-baslat" class="w-full py-4 rounded-2xl text-white font-black" style="background:linear-gradient(135deg,#7c3aed,#4f46e5)"><i class="fa-solid fa-play"></i> Aktarımı başlat</button></div></div></div>';
    L().tickTime();
    if (state.tick) window.clearInterval(state.tick);
    state.tick = window.setInterval(L().tickTime, 1000);
    var inp = el.querySelector('#tua-dosya');
    var prev = el.querySelector('#tua-preview');
    prev.addEventListener('click', function () {
      inp.click();
    });
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      state.fileName = f.name;
      el.querySelector('#tua-ad').textContent = f.name;
      L()
        .fileToDataUrl(f)
        .then(function (url) {
          state.fileData = url;
        });
    });
    el.querySelector('#tua-baslat').addEventListener('click', function () {
      if (!state.fileData) {
        L().toast('Dosya seçin', 'info');
        return;
      }
      L().toast('Aktarılıyor…', 'info');
      L()
        .posPost(
          '/islem/toplu-urun-aktar-islem.php',
          {
            islem: 'aktar',
            kaynak: el.querySelector('#tua-kaynak').value,
            cakisma_modu: el.querySelector('#tua-cakisma').value,
            dosya_base64: state.fileData,
          },
          120000
        )
        .then(function (r) {
          if (r && r.ok) {
            L().toast(r.mesaj || 'Tamamlandı', 'success');
            load(el, r.ozet);
          } else L().toast((r && r.mesaj) || 'Aktarım başarısız', 'error');
        });
    });
  }

  function load(el, ozet) {
    state.destroyed = false;
    state.fileData = '';
    L()
      .posPost('/islem/toplu-urun-aktar-islem.php', { islem: 'ozet' })
      .then(function (d) {
        if (state.destroyed) return;
        paint(el, d, ozet);
      });
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.topluUrunAktar = {
    name: 'toplu-urun-aktar',
    path: '/toplu-urun-aktar',
    mount: function (el) {
      load(el);
    },
    unmount: function () {
      state.destroyed = true;
      if (state.tick) window.clearInterval(state.tick);
      document.body.classList.remove('gm-route-fullscreen', 'gm-pro-urunler-body', 'gm-pro-light-shell');
    },
  };
})(window, document);
