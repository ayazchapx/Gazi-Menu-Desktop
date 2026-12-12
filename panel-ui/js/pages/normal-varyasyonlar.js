/**
 * Normal varyasyon şablonları — native #/normal-varyasyonlar
 */
(function (window, document) {
  'use strict';
  function L() {
    return window.GmProLight || {};
  }
  function esc(s) {
    return L().esc(s);
  }
  function api(islem, extra) {
    return L().posPost('/islem/normal-varyasyon-islem.php', Object.assign({ islem: islem }, extra || {}));
  }
  var BODY = 'gm-pro-urunler-body';
  var state = { destroyed: false, tick: null };

  function grupKart(g) {
    var sec = (g.secenekler || [])
      .map(function (s) {
        return (
          '<div class="flex items-center justify-between gap-2 py-2 border-t border-slate-50" data-secenek-row="' +
          s.id +
          '"><span class="font-bold text-sm">' +
          esc(s.ad) +
          '</span><span class="text-xs text-slate-500">+' +
          esc(String(s.ek_fiyat || 0)) +
          ' ₺</span>' +
          '<button type="button" class="text-rose-500 text-xs font-black" data-secenek-sil="' +
          s.id +
          '" data-grup="' +
          g.id +
          '">Sil</button></div>'
        );
      })
      .join('');
    return (
      '<div class="uv-grup border rounded-2xl bg-white overflow-hidden mb-3" data-grup-id="' +
      g.id +
      '"><div class="p-4 flex items-center justify-between gap-2">' +
      '<div><p class="font-black text-slate-800">' +
      esc(g.baslik) +
      '</p><p class="text-[11px] text-slate-500">' +
      esc(g.secim_tipi) +
      (g.zorunlu ? ' · zorunlu' : '') +
      ' · ' +
      ((g.secenekler || []).length) +
      ' seçenek</p></div>' +
      '<div class="flex gap-2"><button type="button" class="uv-btn-xs px-3 py-2 rounded-xl border text-xs font-black" data-secenek-ekle="' +
      g.id +
      '">Seçenek</button>' +
      '<button type="button" class="uv-btn-xs px-3 py-2 rounded-xl border text-xs font-black text-rose-600" data-grup-sil="' +
      g.id +
      '">Sil</button></div></div><div class="px-4 pb-3">' +
      (sec || '<p class="text-xs text-slate-400">Seçenek yok</p>') +
      '</div></div>'
    );
  }

  function mount(el) {
    state.destroyed = false;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.innerHTML =
      '<div class="gm-pro-urunler">' +
      L().chrome('VARYASYON ŞABLONLARI', '#/urunler') +
      '<div class="gm-pro-page-body p-4 sm:p-8 space-y-4">' +
      '<div class="flex flex-wrap justify-between gap-3"><div><h1 class="text-2xl font-black">Hazır Seçenek Listesi</h1><p class="text-sm text-slate-500">Şablonları ürünlere kopyalayabilirsiniz.</p></div>' +
      '<button type="button" id="nv-grup-ekle" class="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-black">Yeni grup</button></div>' +
      '<div id="nv-liste" class="text-slate-500 font-semibold">Yükleniyor…</div></div></div>';
    L().tickTime();
    if (state.tick) window.clearInterval(state.tick);
    state.tick = window.setInterval(L().tickTime, 1000);

    function yukle() {
      api('listele').then(function (d) {
        if (state.destroyed) return;
        var box = el.querySelector('#nv-liste');
        var gruplar = (d && d.gruplar) || [];
        if (!gruplar.length) {
          box.innerHTML = '<div class="p-10 text-center border-2 border-dashed rounded-3xl">Henüz şablon yok</div>';
          return;
        }
        box.innerHTML = gruplar.map(grupKart).join('');
      });
    }
    yukle();
    el.querySelector('#nv-grup-ekle').addEventListener('click', function () {
      var baslik = window.prompt('Grup başlığı');
      if (!baslik) return;
      api('grup_kaydet', { baslik: baslik, secim_tipi: 'tekli', zorunlu: 0, sira: 0, durum: 1 }).then(function (d) {
        L().toast((d && d.mesaj) || 'Kaydedildi', d && d.durum === 'tamam' ? 'success' : 'error');
        yukle();
      });
    });
    el.addEventListener('click', function (e) {
      var silG = e.target.closest('[data-grup-sil]');
      var ekle = e.target.closest('[data-secenek-ekle]');
      var silS = e.target.closest('[data-secenek-sil]');
      if (silG) {
        if (!window.confirm('Grup silinsin mi?')) return;
        api('grup_sil', { grup_id: silG.getAttribute('data-grup-sil') }).then(yukle);
      }
      if (ekle) {
        var ad = window.prompt('Seçenek adı');
        if (!ad) return;
        api('secenek_kaydet', { grup_id: ekle.getAttribute('data-secenek-ekle'), ad: ad, ek_fiyat: 0, olcum_tipi: 'secenek', durum: 1 }).then(yukle);
      }
      if (silS) {
        api('secenek_sil', { secenek_id: silS.getAttribute('data-secenek-sil'), grup_id: silS.getAttribute('data-grup') }).then(yukle);
      }
    });
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.normalVaryasyonlar = {
    name: 'normal-varyasyonlar',
    path: '/normal-varyasyonlar',
    mount: mount,
    unmount: function () {
      state.destroyed = true;
      if (state.tick) window.clearInterval(state.tick);
      document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    },
  };
})(window, document);
