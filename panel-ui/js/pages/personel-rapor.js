/**
 * Personel raporu — native (islem/personel-rapor-canli.php JSON)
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
  function fmtTl(n) {
    try {
      return Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch (e) {
      return String(n || '0');
    }
  }

  var BODY = 'gm-pro-raporlar-body';
  var FILTRE = [
    { id: 'bugun', label: 'Bu iş günü' },
    { id: 'dun', label: 'Önceki iş günü' },
    { id: 'bu_hafta', label: 'Bu hafta' },
    { id: 'bu_ay', label: 'Bu ay' },
  ];
  var state = { destroyed: false, rootEl: null, tick: null, filtre: 'bu_ay', data: null };

  function rowsOf(d) {
    if (!d) return [];
    return d.personeller || d.veriler || d.rows || d.liste || [];
  }

  function paint() {
    var d = state.data || {};
    var rows = rowsOf(d);
    var chips = FILTRE.map(function (f) {
      return (
        '<button type="button" data-filtre="' +
        f.id +
        '" class="px-3 py-1.5 text-xs font-bold rounded-lg ' +
        (state.filtre === f.id ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-50') +
        '">' +
        f.label +
        '</button>'
      );
    }).join('');
    var body = rows.length
      ? rows
          .map(function (r) {
            var ad = r.ad_soyad || r.ad || r.isim || 'Personel';
            var ciro = Number(r.toplam_ciro || r.ciro || 0);
            var islem = Number(r.islem_sayisi || r.islem || 0);
            var urun = Number(r.toplam_urun || r.urun || 0);
            var mutfak = Number(r.mutfak_ciro || 0);
            var nar = Number(r.nargile_ciro || 0);
            var ort = islem > 0 ? ciro / islem : 0;
            var tot = mutfak + nar || ciro || 1;
            var mPct = (mutfak / tot) * 100;
            var nPct = (nar / tot) * 100;
            return (
              '<tr class="border-t border-slate-50">' +
              '<td class="py-4 px-6"><div class="font-bold text-slate-700 text-sm">' +
              esc(ad) +
              '</div><div class="text-[10px] text-slate-400">' +
              urun +
              ' ürün</div></td>' +
              '<td class="py-4 px-6 text-center"><span class="bg-slate-100 px-2 py-1 rounded text-xs font-bold">' +
              islem +
              '</span></td>' +
              '<td class="py-4 px-6 text-right text-xs font-bold">₺' +
              fmtTl(ort) +
              '</td>' +
              '<td class="py-4 px-6"><div class="w-full h-1.5 bg-slate-100 rounded-full flex overflow-hidden"><div class="bg-slate-400 h-full" style="width:' +
              mPct +
              '%"></div><div class="bg-indigo-500 h-full" style="width:' +
              nPct +
              '%"></div></div>' +
              '<div class="flex justify-between text-[9px] text-slate-400 mt-1"><span>₺' +
              fmtTl(mutfak) +
              '</span><span>₺' +
              fmtTl(nar) +
              '</span></div></td>' +
              '<td class="py-4 px-6 text-right font-black text-indigo-600">₺' +
              fmtTl(ciro) +
              '</td></tr>'
            );
          })
          .join('')
      : '<tr><td colspan="5" class="py-10 text-center text-slate-400 text-sm">Bu tarih aralığında satış yok.</td></tr>';
    var ozet = d.ozet || d;
    state.rootEl.innerHTML =
      '<div class="gm-pro-raporlar">' +
      L().chrome('PERSONEL RAPORU', '#/raporlar') +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto">' +
      '<div class="flex flex-col lg:flex-row justify-between gap-4 mb-6">' +
      '<div><h1 class="text-2xl font-black text-slate-800">Personel <span class="text-indigo-600">performansı</span></h1>' +
      '<p class="text-sm text-slate-500">Satış ekibinin verimlilik analizi.</p></div>' +
      '<div class="bg-white p-1 rounded-xl border flex flex-wrap gap-1">' +
      chips +
      '</div></div>' +
      '<div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">' +
      '<div class="bg-white border rounded-3xl p-5"><p class="text-[10px] font-black uppercase text-slate-400">Dönem ciro</p><p class="text-2xl font-black">₺' +
      fmtTl(ozet.toplam_ciro || ozet.toplam_donem_cirosu || 0) +
      '</p></div>' +
      '<div class="bg-white border rounded-3xl p-5"><p class="text-[10px] font-black uppercase text-slate-400">Personel</p><p class="text-2xl font-black">' +
      rows.length +
      '</p></div>' +
      '<div class="bg-white border rounded-3xl p-5"><p class="text-[10px] font-black uppercase text-slate-400">En iyi</p><p class="text-lg font-black truncate">' +
      esc((ozet.en_iyi && (ozet.en_iyi.ad || ozet.en_iyi.ad_soyad)) || (rows[0] && rows[0].ad_soyad) || '—') +
      '</p></div></div>' +
      '<div class="bg-white rounded-[32px] border overflow-hidden"><table class="w-full text-left"><thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-400"><tr>' +
      '<th class="py-4 px-6">Personel</th><th class="py-4 px-6 text-center">İşlem</th><th class="py-4 px-6 text-right">Ort. sepet</th>' +
      '<th class="py-4 px-6 text-center">Mutfak / nargile</th><th class="py-4 px-6 text-right">Ciro</th></tr></thead><tbody>' +
      body +
      '</tbody></table></div></div></div>';
  }

  function load() {
    var api = window.GmLocalApi;
    if (!api || !api.fetchJson) {
      toast('API yok', 'error');
      return;
    }
    api
      .fetchJson(
        '/islem/personel-rapor-canli.php?filtre=' + encodeURIComponent(state.filtre),
        { timeoutMs: 25000 }
      )
      .then(function (data) {
        if (state.destroyed) return;
        if (!data || data.durum === 'hata') {
          toast((data && data.mesaj) || 'Rapor alınamadı', 'error');
          return;
        }
        state.data = data;
        paint();
      })
      .catch(function () {
        toast('Rapor alınamadı', 'error');
      });
  }

  function onRootClick(e) {
    var f = e.target.closest('[data-filtre]');
    if (!f) return;
    state.filtre = f.getAttribute('data-filtre');
    load();
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.addEventListener('click', onRootClick);
    el.innerHTML =
      '<div class="gm-pro-raporlar">' +
      L().chrome('PERSONEL RAPORU', '#/raporlar') +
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
  window.GmPages.personelRapor = {
    name: 'personel-rapor',
    path: '/personel-rapor',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
