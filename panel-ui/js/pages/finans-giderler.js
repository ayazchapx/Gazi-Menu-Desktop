/**
 * Gider faturaları — native #/finans-giderler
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
  var PERIODS = [
    { id: 'gunluk', label: 'Bu iş günü' },
    { id: 'haftalik', label: 'Haftalık' },
    { id: 'aylik', label: 'Aylık' },
    { id: 'yillik', label: 'Yıllık' },
  ];
  var state = {
    destroyed: false,
    rootEl: null,
    tick: null,
    period: 'aylik',
    start: '',
    end: '',
    data: null,
    pendingFile: null,
  };

  function post(fields) {
    return L().posPost('/islem/finans-gider-islem.php', fields || {}, 30000);
  }

  function paint() {
    var d = state.data || { faturalar: [], donem_toplam: 0, ay_toplam: 0 };
    var rows = d.faturalar || [];
    var chips = PERIODS.map(function (p) {
      return (
        '<button type="button" data-period="' +
        p.id +
        '" class="px-3 py-1.5 rounded-xl text-xs font-bold border ' +
        (state.period === p.id ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-white text-slate-500') +
        '">' +
        p.label +
        '</button>'
      );
    }).join('');
    var list = rows.length
      ? rows
          .map(function (f) {
            var url = '';
            if (window.GmLocalApi && f.dosya_url) url = GmLocalApi.mediaUrl(f.dosya_url) || f.dosya_url;
            return (
              '<article class="bg-white rounded-3xl border p-5 flex flex-col sm:flex-row sm:items-center gap-4">' +
              '<div class="flex-1 min-w-0"><p class="font-black text-slate-800">' +
              esc(f.baslik || 'Gider') +
              '</p><p class="text-xs text-slate-500 mt-1">' +
              esc(f.fatura_tarihi || '') +
              (f.aciklama ? ' · ' + esc(f.aciklama) : '') +
              '</p></div>' +
              '<div class="font-black text-rose-600 text-lg">₺' +
              fmtTl(f.tutar) +
              '</div>' +
              '<div class="flex gap-2">' +
              (url
                ? '<a href="' +
                  esc(url) +
                  '" target="_blank" rel="noopener" class="px-3 py-2 rounded-xl bg-slate-100 text-xs font-bold">Dosya</a>'
                : '') +
              '<button type="button" data-sil="' +
              esc(String(f.id)) +
              '" class="px-3 py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold">Sil</button></div></article>'
            );
          })
          .join('')
      : '<div class="bg-white rounded-3xl p-12 text-center text-slate-400 font-bold border border-dashed">Bu dönemde fatura yok</div>';
    var today = new Date().toISOString().slice(0, 10);
    state.rootEl.innerHTML =
      '<div class="gm-pro-raporlar">' +
      L().chrome('GİDER RAPORLARI', '#/raporlar') +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto">' +
      '<h1 class="text-3xl font-black text-slate-900 mb-1">Gider <span class="text-rose-600">faturaları</span></h1>' +
      '<p class="text-slate-500 text-sm mb-6">Net kâr hesabından düşülür.</p>' +
      '<div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">' +
      '<div class="bg-white border rounded-3xl p-5"><p class="text-[10px] font-black uppercase text-slate-400">Dönem gider</p><p class="text-2xl font-black text-rose-600 mt-1">₺' +
      fmtTl(d.donem_toplam) +
      '</p></div><div class="bg-white border rounded-3xl p-5"><p class="text-[10px] font-black uppercase text-slate-400">Bu ay</p><p class="text-2xl font-black text-rose-600 mt-1">₺' +
      fmtTl(d.ay_toplam) +
      '</p></div><div class="bg-slate-900 rounded-3xl p-5 text-white"><p class="text-[10px] font-black uppercase text-slate-400">Kayıt</p><p class="text-2xl font-black mt-1">' +
      rows.length +
      '</p></div></div>' +
      '<div class="grid grid-cols-1 xl:grid-cols-3 gap-8">' +
      '<div class="bg-white rounded-[32px] border p-6 space-y-4">' +
      '<h2 class="font-black text-sm uppercase"><i class="fa-solid fa-file-invoice text-rose-500 mr-2"></i> Yeni fatura</h2>' +
      '<label class="block text-xs font-bold text-slate-500">Başlık<input id="fg-baslik" class="mt-1 w-full px-3 py-2.5 rounded-xl border" placeholder="Hammadde, malzeme"></label>' +
      '<label class="block text-xs font-bold text-slate-500">Tutar (₺)<input id="fg-tutar" type="number" step="0.01" class="mt-1 w-full px-3 py-2.5 rounded-xl border font-bold"></label>' +
      '<label class="block text-xs font-bold text-slate-500">Tarih<input id="fg-tarih" type="date" value="' +
      today +
      '" class="mt-1 w-full px-3 py-2.5 rounded-xl border"></label>' +
      '<label class="block text-xs font-bold text-slate-500">Dosya (JPG/PNG/PDF)<input id="fg-dosya" type="file" accept=".pdf,image/jpeg,image/png,image/webp" class="mt-1 w-full text-sm"></label>' +
      '<label class="block text-xs font-bold text-slate-500">Not<textarea id="fg-not" rows="2" class="mt-1 w-full px-3 py-2.5 rounded-xl border"></textarea></label>' +
      '<button type="button" id="fg-kaydet" class="w-full bg-rose-600 text-white py-4 rounded-2xl font-black uppercase text-sm">Kaydet</button></div>' +
      '<div class="xl:col-span-2 space-y-4"><div class="bg-white border rounded-3xl p-4"><div class="flex flex-wrap gap-2 mb-3">' +
      chips +
      '</div><div class="grid grid-cols-2 md:grid-cols-4 gap-2"><input id="fg-start" type="date" value="' +
      esc(state.start || d.period_start || '') +
      '" class="px-3 py-2 rounded-xl border text-sm"><input id="fg-end" type="date" value="' +
      esc(state.end || d.period_end || '') +
      '" class="px-3 py-2 rounded-xl border text-sm"><button type="button" id="fg-ozel" class="col-span-2 bg-indigo-600 text-white rounded-xl text-xs font-bold">Tarih aralığı</button></div></div>' +
      list +
      '</div></div></div></div>';
  }

  function load() {
    var fields = { islem: 'liste', period: state.period };
    if (state.period === 'ozel') {
      fields.start_date = state.start;
      fields.end_date = state.end;
    }
    post(fields)
      .then(function (data) {
        if (state.destroyed) return;
        if (!data || data.ok === false) {
          toast((data && data.mesaj) || 'Giderler alınamadı', 'error');
          return;
        }
        state.data = data;
        paint();
      })
      .catch(function () {
        toast('Giderler alınamadı', 'error');
      });
  }

  function onRootClick(e) {
    var per = e.target.closest('[data-period]');
    if (per) {
      state.period = per.getAttribute('data-period');
      load();
      return;
    }
    if (e.target.closest('#fg-ozel')) {
      state.period = 'ozel';
      state.start = (document.getElementById('fg-start') || {}).value || '';
      state.end = (document.getElementById('fg-end') || {}).value || '';
      load();
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil) {
      if (!window.confirm('Fatura silinsin mi?')) return;
      post({ islem: 'sil', sil_id: sil.getAttribute('data-sil') }).then(function (d) {
        if (d && d.ok === false) toast(d.mesaj || 'Silinemedi', 'error');
        else load();
      });
      return;
    }
    if (!e.target.closest('#fg-kaydet')) return;
    var fileEl = document.getElementById('fg-dosya');
    var file = fileEl && fileEl.files && fileEl.files[0];
    if (!file) {
      toast('Dosya zorunlu', 'error');
      return;
    }
    var fields = {
      islem: 'kaydet',
      baslik: (document.getElementById('fg-baslik') || {}).value || '',
      tutar: (document.getElementById('fg-tutar') || {}).value || '',
      fatura_tarihi: (document.getElementById('fg-tarih') || {}).value || '',
      aciklama: (document.getElementById('fg-not') || {}).value || '',
    };
    L()
      .fileToDataUrl(file)
      .then(function (url) {
        fields.dosya_base64 = url;
        return post(fields);
      })
      .then(function (d) {
        if (d && d.ok === false) {
          toast(d.mesaj || 'Kaydedilemedi', 'error');
          return;
        }
        toast('Fatura kaydedildi', 'success');
        load();
      })
      .catch(function () {
        toast('Kaydedilemedi', 'error');
      });
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.addEventListener('click', onRootClick);
    el.innerHTML =
      '<div class="gm-pro-raporlar">' +
      L().chrome('GİDER RAPORLARI', '#/raporlar') +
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
  window.GmPages.finansGiderler = {
    name: 'finans-giderler',
    path: '/finans-giderler',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
