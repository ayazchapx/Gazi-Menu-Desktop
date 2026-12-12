/**
 * Ai Foto onay sayfası — native #/urun-gorsel-pro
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
  var state = { destroyed: false, tick: null, poll: null, durum: 'onay_bekliyor' };

  function badge(d) {
    var map = {
      onay_bekliyor: ['Onay bekliyor', 'bg-amber-100 text-amber-800'],
      onaylandi: ['Onaylandı', 'bg-emerald-100 text-emerald-800'],
      geri_alindi: ['Geri alındı', 'bg-emerald-100 text-emerald-800'],
      reddedildi: ['Reddedildi', 'bg-rose-100 text-rose-800'],
      hata: ['Hata', 'bg-slate-100 text-slate-600'],
      isleniyor: ['İşleniyor', 'bg-violet-100 text-violet-800'],
      kuyruk_bekliyor: ['Sırada', 'bg-amber-100 text-amber-800'],
    };
    var m = map[d] || [d, 'bg-slate-100'];
    return '<span class="inline-flex px-2.5 py-1 rounded-full text-xs font-bold ' + m[1] + '">' + m[0] + '</span>';
  }

  function kart(t) {
    var btns = '';
    if (t.durum === 'onay_bekliyor' && t.onerilen_url) {
      btns =
        '<button type="button" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold" data-onay="' +
        t.id +
        '">Onayla</button>' +
        '<button type="button" class="px-4 py-2 rounded-xl border border-red-200 text-red-700 text-sm font-bold" data-red="' +
        t.id +
        '">Reddet</button>';
    }
    if (t.geri_alinabilir) {
      btns +=
        '<button type="button" class="px-4 py-2 rounded-xl border border-indigo-200 text-indigo-700 text-sm font-bold" data-geri="' +
        t.id +
        '">Önceki resme dön</button>';
    }
    return (
      '<div class="bg-white rounded-[24px] border p-4 grid grid-cols-1 md:grid-cols-3 gap-4">' +
      '<div><p class="text-[10px] font-black uppercase text-slate-400 mb-1">Mevcut</p><img src="' +
      esc(t.kaynak_url) +
      '" class="w-full aspect-square object-contain bg-slate-50 rounded-2xl border" alt=""></div>' +
      '<div><p class="text-[10px] font-black uppercase text-violet-600 mb-1">AI önerisi</p>' +
      (t.onerilen_url
        ? '<img src="' + esc(t.onerilen_url) + '" class="w-full aspect-square object-contain bg-slate-50 rounded-2xl border" alt="">'
        : '<div class="aspect-square rounded-2xl border bg-violet-50 flex items-center justify-center text-violet-500 text-sm font-bold">İşleniyor</div>') +
      '</div>' +
      '<div class="space-y-2"><p class="font-black text-slate-800">' +
      esc(t.urun_adi) +
      '</p>' +
      badge(t.durum) +
      (t.durum_mesaj ? '<p class="text-xs text-slate-500">' + esc(t.durum_mesaj) + '</p>' : '') +
      (t.hata_mesaj ? '<p class="text-xs text-rose-600">' + esc(t.hata_mesaj) + '</p>' : '') +
      '<div class="flex flex-wrap gap-2 pt-2">' +
      btns +
      '</div></div></div>'
    );
  }

  function loadListe(el) {
    L()
      .posPost('/islem/urun-gorsel-pro-islem.php', { islem: 'liste', durum: state.durum })
      .then(function (d) {
        if (state.destroyed) return;
        var box = el.querySelector('#talep-liste');
        var bos = el.querySelector('#talep-bos');
        var items = (d && d.talepler) || [];
        if (!items.length) {
          box.innerHTML = '';
          bos.classList.remove('hidden');
        } else {
          bos.classList.add('hidden');
          box.innerHTML = items.map(kart).join('');
        }
      });
  }

  function mount(el) {
    state.destroyed = false;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.innerHTML =
      '<div class="gm-pro-urunler">' +
      L().chrome('AI FOTO', '#/urunler') +
      '<div class="gm-pro-page-body p-4 sm:p-8 space-y-4">' +
      '<div class="flex flex-wrap items-start justify-between gap-4"><div><p class="text-xs font-bold uppercase text-violet-600">Ai Foto</p><h1 class="text-3xl font-black">Ai Foto</h1><p class="text-sm text-slate-500 mt-2 max-w-2xl">Ürün fotoğraflarınızı profesyonel menü görseline dönüştürün. Onaylamadan menüde değişmez. <span id="kota-ozet" class="text-violet-600 font-semibold"></span></p></div>' +
      '<a href="#/urunler" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border text-sm font-bold">Ürünlere git</a></div>' +
      '<div class="flex flex-wrap gap-2" id="ai-durum-tabs">' +
      ['onay_bekliyor', 'islemde', 'onaylandi', 'reddedildi', 'hata', 'tumu']
        .map(function (k) {
          var labels = {
            onay_bekliyor: 'Onay bekleyen',
            islemde: 'İşlemde',
            onaylandi: 'Onaylanan',
            reddedildi: 'Reddedilen',
            hata: 'Hata',
            tumu: 'Tümü',
          };
          return (
            '<button type="button" class="px-4 py-2 rounded-xl text-xs font-black border ' +
            (k === state.durum ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600') +
            '" data-durum="' +
            k +
            '">' +
            labels[k] +
            '</button>'
          );
        })
        .join('') +
      '</div><div id="talep-liste" class="space-y-4"></div>' +
      '<div id="talep-bos" class="hidden bg-white rounded-[24px] border p-10 text-center text-slate-500">Kayıt yok</div></div></div>';
    L().tickTime();
    if (state.tick) window.clearInterval(state.tick);
    state.tick = window.setInterval(L().tickTime, 1000);
    L()
      .posPost('/islem/urun-gorsel-pro-islem.php', { islem: 'kota' })
      .then(function (d) {
        var k = d && d.kota;
        var elK = el.querySelector('#kota-ozet');
        if (elK && k) elK.textContent = 'Kota: ' + (k.gunluk_kullanim || 0) + '/' + (k.gunluk_limit || 0);
      });
    loadListe(el);
    el.querySelector('#ai-durum-tabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-durum]');
      if (!b) return;
      state.durum = b.getAttribute('data-durum');
      el.querySelectorAll('#ai-durum-tabs button').forEach(function (x) {
        x.className =
          'px-4 py-2 rounded-xl text-xs font-black border ' +
          (x === b ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600');
      });
      loadListe(el);
    });
    el.addEventListener('click', function (e) {
      var onay = e.target.closest('[data-onay]');
      var red = e.target.closest('[data-red]');
      var geri = e.target.closest('[data-geri]');
      var id = (onay || red || geri) && (onay || red || geri).getAttribute(onay ? 'data-onay' : red ? 'data-red' : 'data-geri');
      if (!id) return;
      var islem = onay ? 'onayla' : red ? 'reddet' : 'geri_al';
      L()
        .posPost('/islem/urun-gorsel-pro-islem.php', { islem: islem, talep_id: id })
        .then(function (d) {
          L().toast((d && d.mesaj) || 'Tamam', d && d.durum === 'tamam' ? 'success' : 'error');
          loadListe(el);
        });
    });
    if (state.poll) window.clearInterval(state.poll);
    state.poll = window.setInterval(function () {
      if (!state.destroyed) loadListe(el);
    }, 5000);
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.urunGorselPro = {
    name: 'urun-gorsel-pro',
    path: '/urun-gorsel-pro',
    mount: mount,
    unmount: function () {
      state.destroyed = true;
      if (state.tick) window.clearInterval(state.tick);
      if (state.poll) window.clearInterval(state.poll);
      document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    },
  };
})(window, document);
