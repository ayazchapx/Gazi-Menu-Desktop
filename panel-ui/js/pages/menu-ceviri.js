/**
 * Menü çevirileri — native #/menu-ceviri-duzenle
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
  var state = { destroyed: false, tick: null };

  function mount(el, params, query) {
    state.destroyed = false;
    var id = Number((query && query.id) || (params && params.id) || 0);
    var tip = String((query && query.tip) || 'urun');
    var geri = String((query && query.geri) || 'urunler');
    var back = geri === 'urun-duzenle' ? '#/urunler' : '#/' + geri.replace(/^\//, '');
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.innerHTML =
      '<div class="gm-pro-urunler">' +
      L().chrome('ÇEVİRİLER', back) +
      '<div class="gm-pro-page-body p-8 font-semibold text-slate-500">Yükleniyor…</div></div>';
    L()
      .posPost('/islem/menu-ceviri-islem.php', { islem: 'get', varlik_tipi: tip, varlik_id: id, id: id, tip: tip })
      .then(function (d) {
        if (state.destroyed) return;
        if (!d || !d.ok) {
          el.querySelector('.gm-pro-page-body').innerHTML =
            '<p class="p-8 text-rose-600 font-bold">' + esc((d && d.mesaj) || 'Yüklenemedi') + '</p>';
          return;
        }
        var alanlar = d.alanlar || {};
        var diller = d.diller || [];
        var kaynakHtml = Object.keys(alanlar)
          .map(function (alan) {
            return (
              '<div><p class="text-[10px] font-black text-amber-800/70 uppercase mb-1">' +
              esc(alanlar[alan]) +
              '</p><p class="text-slate-800 font-medium text-sm whitespace-pre-wrap">' +
              esc(d.kaynak[alan] || '—') +
              '</p></div>'
            );
          })
          .join('');
        var dilHtml = diller
          .map(function (dil) {
            var kod = dil.dil_kodu;
            var mevcut = (d.ceviriler && d.ceviriler[kod]) || {};
            var fields = Object.keys(alanlar)
              .map(function (alan) {
                var name = 'ceviri_' + kod + '_' + alan;
                if (alan === 'aciklama' || alan === 'aromalar') {
                  return (
                    '<label class="block text-[11px] font-black text-slate-400 uppercase mb-2">' +
                    esc(alanlar[alan]) +
                    '<textarea name="' +
                    esc(name) +
                    '" rows="3" class="mt-2 w-full px-5 py-4 rounded-2xl bg-slate-50 border font-medium">' +
                    esc(mevcut[alan] || '') +
                    '</textarea></label>'
                  );
                }
                return (
                  '<label class="block text-[11px] font-black text-slate-400 uppercase mb-2">' +
                  esc(alanlar[alan]) +
                  '<input name="' +
                  esc(name) +
                  '" value="' +
                  esc(mevcut[alan] || '') +
                  '" class="mt-2 w-full px-5 py-4 rounded-2xl bg-slate-50 border font-bold"></label>'
                );
              })
              .join('');
            return (
              '<div class="bg-white rounded-[32px] border p-6 sm:p-8 shadow-sm mb-5"><div class="flex items-center gap-3 mb-6 pb-4 border-b"><span class="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black text-xs">' +
              esc(String(kod).slice(0, 2).toUpperCase()) +
              '</span><div><h3 class="font-black">' +
              esc(dil.dil_etiket) +
              '</h3><p class="text-[10px] text-slate-400 font-mono">' +
              esc(kod) +
              '</p></div></div><div class="space-y-4">' +
              fields +
              '</div></div>'
            );
          })
          .join('');
        el.querySelector('.gm-pro-page-body').innerHTML =
          '<div class="p-4 sm:p-8 space-y-6"><div><a href="' +
          esc(back) +
          '" class="inline-flex items-center gap-2 text-sm font-bold text-indigo-600 mb-3"><i class="fa-solid fa-arrow-left"></i> Geri dön</a>' +
          '<h1 class="text-2xl font-black flex items-center gap-3"><span class="w-10 h-10 bg-indigo-100 text-indigo-600 rounded-xl flex items-center justify-center"><i class="fa-solid fa-globe"></i></span> ÇEVİRİLER</h1>' +
          '<p class="text-slate-500 text-sm mt-1"><span class="text-[10px] font-black uppercase text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md mr-1">' +
          esc(tip) +
          '</span>' +
          esc(d.baslik) +
          ' · %' +
          (d.tamamlanma || 0) +
          '</p></div>' +
          '<form id="gm-ceviri-form" class="grid grid-cols-1 xl:grid-cols-3 gap-6">' +
          '<div class="bg-amber-50 border border-amber-100 rounded-[32px] p-6"><h3 class="font-black text-amber-900 uppercase text-sm mb-4">Kaynak (Türkçe)</h3><div class="space-y-4">' +
          kaynakHtml +
          '</div></div><div class="xl:col-span-2">' +
          dilHtml +
          '<button type="submit" class="w-full py-4 rounded-2xl bg-indigo-600 text-white font-black">Çevirileri kaydet</button></div></form></div>';
        el.querySelector('#gm-ceviri-form').addEventListener('submit', function (e) {
          e.preventDefault();
          var fields = { islem: 'kaydet', varlik_tipi: tip, varlik_id: id, id: id, tip: tip };
          el.querySelectorAll('#gm-ceviri-form [name]').forEach(function (inp) {
            fields[inp.name] = inp.value;
          });
          L()
            .posPost('/islem/menu-ceviri-islem.php', fields)
            .then(function (r) {
              if (r && r.ok) L().toast(r.mesaj || 'Kaydedildi', 'success');
              else L().toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
            });
        });
      });
    L().tickTime();
    if (state.tick) window.clearInterval(state.tick);
    state.tick = window.setInterval(L().tickTime, 1000);
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.menuCeviri = {
    name: 'menu-ceviri-duzenle',
    path: '/menu-ceviri-duzenle',
    mount: mount,
    unmount: function () {
      state.destroyed = true;
      if (state.tick) window.clearInterval(state.tick);
      document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    },
  };
})(window, document);
