/**
 * Nargileler — native POS (web nargileler / ekle / düzenle)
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
  var LULELER = ['Klasik Toprak', 'Phunnel', 'Meyveli', 'Cam'];
  var SURELER = [10, 15, 20];
  var state = {
    destroyed: false,
    rootEl: null,
    rows: [],
    slug: 'default',
    tick: null,
    form: null,
    pendingFile: null,
    previewUrl: '',
    tags: [],
  };

  function post(fields) {
    return L().posPost('/islem/nargile-islem.php', fields || {}, 25000);
  }

  function isFail(data) {
    return !data || data.ok === false || data.durum === 'hata';
  }

  function imgUrl(n) {
    var api = window.GmLocalApi;
    var direct = String((n && (n.gorsel_url || n.resim_url)) || '').trim();
    if (direct && api && api.mediaUrl) return api.mediaUrl(direct) || direct;
    var g = String((n && n.gorsel) || '').trim();
    if (!g || !api || !api.mediaUrl) return '';
    return api.mediaUrl('/img/urunler/' + encodeURIComponent(state.slug || 'default') + '/' + encodeURIComponent(g));
  }

  function fmtTl(n) {
    try {
      return Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch (e) {
      return String(n || '0');
    }
  }

  function splitCsv(s) {
    return String(s || '')
      .split(',')
      .map(function (x) {
        return x.trim();
      })
      .filter(Boolean);
  }

  function badges(list, cls) {
    if (!list.length) return '<span class="text-[11px] text-slate-400 font-bold">—</span>';
    return list
      .map(function (x) {
        return '<span class="' + cls + '">' + esc(x) + '</span>';
      })
      .join('');
  }

  function cardHtml(n) {
    var src = imgUrl(n);
    var img = src
      ? '<img src="' + esc(src) + '" alt="" class="w-full h-full object-cover">'
      : '<div class="w-full h-full bg-slate-100 flex items-center justify-center text-slate-300"><i class="fa-solid fa-wind text-5xl"></i></div>';
    var stok = Number(n.stokta_mi) === 1;
    return (
      '<article class="gm-nar-card bg-white rounded-[32px] border border-slate-100 overflow-hidden">' +
      '<div class="relative h-52">' +
      img +
      '<div class="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-slate-900/70 to-transparent"></div>' +
      '<div class="absolute top-4 right-4 bg-white/95 px-4 py-2 rounded-2xl shadow font-black text-indigo-600">' +
      fmtTl(n.fiyat) +
      ' ₺</div>' +
      '<div class="absolute bottom-4 left-4 text-white text-[11px] font-black uppercase tracking-wider"><i class="fa-solid fa-fire-burner text-amber-400 mr-1"></i>' +
      esc(String(n.hazirlanma_suresi || 15)) +
      ' dk hazırlık</div></div>' +
      '<div class="p-6">' +
      '<div class="flex justify-between gap-3 mb-4">' +
      '<div class="min-w-0"><p class="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">' +
      esc(n.kategori_adi || 'Nargileler') +
      '</p><h3 class="text-xl font-black text-slate-800 truncate">' +
      esc(n.nargile_adi) +
      '</h3></div>' +
      '<div class="flex gap-2 shrink-0">' +
      '<button type="button" data-edit="' +
      esc(String(n.id)) +
      '" class="w-11 h-11 bg-indigo-50 text-indigo-600 rounded-2xl"><i class="fa-solid fa-pencil"></i></button>' +
      '<button type="button" data-sil="' +
      esc(String(n.id)) +
      '" class="w-11 h-11 bg-rose-50 text-rose-600 rounded-2xl"><i class="fa-solid fa-trash-can"></i></button></div></div>' +
      '<p class="text-[10px] font-black text-slate-400 uppercase mb-2">Lüleler</p>' +
      '<div class="flex flex-wrap gap-2 mb-4">' +
      badges(splitCsv(n.lule_tipi), 'gm-nar-lule') +
      '</div>' +
      '<p class="text-[10px] font-black text-slate-400 uppercase mb-2">Aromalar</p>' +
      '<div class="flex flex-wrap gap-2">' +
      badges(splitCsv(n.aromalar), 'gm-nar-aroma') +
      '</div></div>' +
      '<div class="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">' +
      '<button type="button" data-stok="' +
      esc(String(n.id)) +
      '" class="flex items-center gap-2 text-xs font-black uppercase">' +
      '<span class="w-3 h-3 rounded-full ' +
      (stok ? 'bg-emerald-500' : 'bg-rose-500') +
      '"></span>' +
      (stok ? 'Satışa açık' : 'Tükendi') +
      '</button>' +
      '<a href="#/nargile-siparisler" class="text-[11px] font-black uppercase text-indigo-600">Siparişler</a>' +
      '</div></article>'
    );
  }

  function formHtml(n) {
    n = n || {};
    var src = state.previewUrl || imgUrl(n);
    var imgBox = src
      ? '<img src="' + esc(src) + '" class="w-full h-full object-cover" alt="">'
      : '<i class="fa-solid fa-camera-retro text-4xl mb-3 text-slate-300"></i><span class="text-[11px] font-black uppercase tracking-widest">Nargile görseli</span>';
    var luleOpts = LULELER.map(function (l) {
      return (
        '<option value="' +
        esc(l) +
        '"' +
        (String(n.lule_tipi || 'Klasik Toprak') === l ? ' selected' : '') +
        '>' +
        esc(l) +
        '</option>'
      );
    }).join('');
    var sure = Number(n.hazirlanma_suresi) || 15;
    var sureHtml = SURELER.map(function (s) {
      return (
        '<label class="cursor-pointer"><input type="radio" name="hazirlanma_suresi" value="' +
        s +
        '" class="peer hidden"' +
        (sure === s ? ' checked' : '') +
        '><div class="text-center p-3 border border-slate-100 rounded-2xl text-sm font-bold peer-checked:bg-indigo-600 peer-checked:text-white">' +
        s +
        ' dk</div></label>'
      );
    }).join('');
    var tags = state.tags
      .map(function (t, i) {
        return (
          '<span class="gm-nar-tag">' +
          esc(t) +
          '<button type="button" data-tag-del="' +
          i +
          '">&times;</button></span>'
        );
      })
      .join('');
    return (
      '<div class="gm-pro-urunler gm-pro-nargile">' +
      L().chrome(n.id ? 'NARGİLE DÜZENLE' : 'YENİ NARGİLE', '#/nargileler') +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto">' +
      '<div class="flex items-center gap-3 mb-6">' +
      '<button type="button" data-back-list class="w-12 h-12 bg-white border rounded-2xl text-slate-500"><i class="fa-solid fa-arrow-left"></i></button>' +
      '<div><h1 class="text-2xl font-black text-slate-800">' +
      (n.id ? 'Nargile düzenle' : 'Yeni nargile tanımla') +
      '</h1><p class="text-sm text-slate-500">Kategori otomatik: Nargileler</p></div></div>' +
      '<form id="gm-nar-form" class="grid grid-cols-1 lg:grid-cols-3 gap-8">' +
      '<input type="hidden" name="nargile_id" value="' +
      esc(String(n.id || 0)) +
      '">' +
      '<input type="hidden" name="eski_gorsel" value="' +
      esc(n.gorsel || '') +
      '">' +
      '<div><label class="cursor-pointer block bg-white rounded-[32px] border p-6"><div id="gm-nar-preview" class="w-full aspect-[4/5] bg-slate-50 border-2 border-dashed rounded-[2rem] flex flex-col items-center justify-center text-slate-400 overflow-hidden">' +
      imgBox +
      '</div><input type="file" id="gm-nar-file" accept="image/*" class="hidden"></label></div>' +
      '<div class="lg:col-span-2 space-y-6">' +
      '<div class="bg-white rounded-[32px] border p-8 space-y-6">' +
      '<label class="block text-xs font-black text-slate-400 uppercase">Nargile / takım adı<input name="nargile_adi" required class="mt-2 w-full px-4 py-3.5 rounded-2xl border bg-slate-50 font-semibold" value="' +
      esc(n.nargile_adi || '') +
      '" placeholder="Örn: Boss Gold"></label>' +
      '<div class="grid grid-cols-1 md:grid-cols-2 gap-6">' +
      '<label class="block text-xs font-black text-slate-400 uppercase">Satış fiyatı (₺)<input name="fiyat" type="number" step="0.01" required class="mt-2 w-full px-4 py-3.5 rounded-2xl border font-semibold" value="' +
      esc(String(n.fiyat || '')) +
      '"></label>' +
      '<label class="block text-xs font-black text-slate-400 uppercase">Lüle tipi<select name="lule_tipi" class="mt-2 w-full px-4 py-3.5 rounded-2xl border font-semibold">' +
      luleOpts +
      '</select></label></div>' +
      '<div><p class="text-xs font-black text-slate-400 uppercase mb-2">Hazırlanma süresi</p><div class="grid grid-cols-3 gap-3">' +
      sureHtml +
      '</div></div></div>' +
      '<div class="bg-white rounded-[32px] border p-8"><p class="text-xs font-black text-slate-400 uppercase mb-3">Aroma ve karışım</p>' +
      '<div id="gm-nar-tags" class="flex flex-wrap gap-2 p-4 bg-slate-50 rounded-[22px] border min-h-[80px]">' +
      tags +
      '<input id="gm-nar-tag-in" class="bg-transparent outline-none text-sm font-semibold flex-1 min-w-[140px]" placeholder="Aroma yazıp Enter"></div>' +
      '<p class="text-[10px] text-amber-600 font-bold mt-3">Örn: Yaban Mersini, Nane, Love 66</p></div>' +
      '<button type="submit" class="w-full bg-slate-900 text-white py-5 rounded-[2rem] font-black text-lg">Kaydet</button>' +
      '</div></form></div></div>'
    );
  }

  function listHtml() {
    var cards = state.rows.length
      ? '<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">' +
        state.rows.map(cardHtml).join('') +
        '</div>'
      : '<div class="bg-white rounded-[48px] p-16 text-center border-2 border-dashed">' +
        '<div class="w-24 h-24 bg-indigo-50 text-indigo-500 rounded-full flex items-center justify-center mx-auto mb-6 text-5xl"><i class="fa-solid fa-wind"></i></div>' +
        '<h2 class="text-2xl font-black text-slate-800">Menüde nargile yok</h2>' +
        '<p class="text-slate-500 mt-2 mb-8">İlk nargile takımını ekleyin.</p>' +
        '<button type="button" data-yeni class="bg-indigo-600 text-white px-8 py-4 rounded-[24px] font-black">Şimdi başla</button></div>';
    return (
      '<div class="gm-pro-urunler gm-pro-nargile">' +
      L().chrome('NARGİLELER', '#/dashboard') +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto">' +
      '<div class="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">' +
      '<div><h1 class="text-3xl font-black text-slate-900">Nargile takımları</h1>' +
      '<p class="text-slate-500 font-medium mt-1">Sipariş verilebilir nargile ve aroma havuzu.</p></div>' +
      '<div class="flex gap-3"><a href="#/nargile-siparisler" class="px-5 py-4 rounded-[24px] bg-white border font-bold text-sm">Sipariş paneli</a>' +
      '<button type="button" data-yeni class="inline-flex items-center gap-2 bg-indigo-600 text-white px-6 py-4 rounded-[24px] font-bold"><i class="fa-solid fa-plus"></i> Yeni nargile</button></div></div>' +
      cards +
      '</div></div>'
    );
  }

  function paint() {
    if (!state.rootEl || state.destroyed) return;
    state.rootEl.innerHTML = state.form ? formHtml(state.form) : listHtml();
    bindForm();
  }

  function bindForm() {
    if (!state.form) return;
    var file = state.rootEl.querySelector('#gm-nar-file');
    if (file) {
      file.addEventListener('change', function () {
        var f = file.files && file.files[0];
        if (!f) return;
        state.pendingFile = f;
        if (L().fileToDataUrl) {
          L()
            .fileToDataUrl(f)
            .then(function (url) {
              state.previewUrl = url;
              var box = document.getElementById('gm-nar-preview');
              if (box) box.innerHTML = '<img src="' + esc(url) + '" class="w-full h-full object-cover" alt="">';
            });
        }
      });
    }
    var tagIn = state.rootEl.querySelector('#gm-nar-tag-in');
    if (tagIn) {
      tagIn.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var v = String(tagIn.value || '').trim();
        if (!v) return;
        state.tags.push(v);
        tagIn.value = '';
        paint();
      });
    }
    var form = state.rootEl.querySelector('#gm-nar-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        saveForm(form);
      });
    }
  }

  function extOf(file) {
    var n = String((file && file.name) || '');
    var i = n.lastIndexOf('.');
    var e = i >= 0 ? n.slice(i + 1).toLowerCase() : 'jpg';
    return e === 'jpeg' ? 'jpg' : e;
  }

  function saveForm(form) {
    var fd = new FormData(form);
    var fields = {
      islem: 'kaydet',
      nargile_id: fd.get('nargile_id') || '0',
      nargile_adi: fd.get('nargile_adi') || '',
      fiyat: fd.get('fiyat') || '0',
      lule_tipi: fd.get('lule_tipi') || '',
      hazirlanma_suresi: fd.get('hazirlanma_suresi') || '15',
      aromalar: state.tags.join(','),
      eski_gorsel: fd.get('eski_gorsel') || '',
    };
    var go = function () {
      post(fields)
        .then(function (data) {
          if (isFail(data)) {
            toast((data && data.mesaj) || 'Kaydedilemedi', 'error');
            return;
          }
          toast('Kaydedildi', 'success');
          state.form = null;
          state.pendingFile = null;
          state.previewUrl = '';
          loadListe();
        })
        .catch(function () {
          toast('Kaydedilemedi', 'error');
        });
    };
    if (state.pendingFile && L().fileToDataUrl) {
      L()
        .fileToDataUrl(state.pendingFile)
        .then(function (url) {
          fields.gorsel_base64 = url;
          fields.gorsel_ext = extOf(state.pendingFile);
          go();
        })
        .catch(function () {
          toast('Görsel okunamadı', 'error');
        });
      return;
    }
    go();
  }

  function loadListe() {
    post({ islem: 'liste' })
      .then(function (data) {
        if (state.destroyed) return;
        if (isFail(data)) {
          toast((data && data.mesaj) || 'Liste alınamadı', 'error');
          return;
        }
        state.rows = data.nargileler || [];
        state.slug = data.slug || state.slug;
        paint();
      })
      .catch(function () {
        toast('Liste alınamadı', 'error');
      });
  }

  function openForm(row) {
    state.form = row || { id: 0, lule_tipi: 'Klasik Toprak', hazirlanma_suresi: 15 };
    state.tags = splitCsv(state.form.aromalar);
    state.pendingFile = null;
    state.previewUrl = '';
    paint();
  }

  function confirmSil(id) {
    var run = function () {
      post({ islem: 'sil', id: id })
        .then(function (data) {
          if (isFail(data)) {
            toast((data && data.mesaj) || 'Silinemedi', 'error');
            return;
          }
          toast('Silindi', 'success');
          loadListe();
        })
        .catch(function () {
          toast('Silinemedi', 'error');
        });
    };
    if (window.Swal) {
      Swal.fire({
        title: 'Nargile silinsin mi?',
        text: 'Bu işlem geri alınamaz.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Evet, sil',
        cancelButtonText: 'Vazgeç',
      }).then(function (r) {
        if (r.isConfirmed) run();
      });
      return;
    }
    if (window.confirm('Nargile silinsin mi?')) run();
  }

  function onRootClick(e) {
    if (e.target.closest('[data-yeni]')) {
      openForm({ id: 0, lule_tipi: 'Klasik Toprak', hazirlanma_suresi: 15 });
      return;
    }
    if (e.target.closest('[data-back-list]')) {
      state.form = null;
      paint();
      return;
    }
    var tagDel = e.target.closest('[data-tag-del]');
    if (tagDel) {
      state.tags.splice(Number(tagDel.getAttribute('data-tag-del')) || 0, 1);
      paint();
      return;
    }
    var edit = e.target.closest('[data-edit]');
    if (edit) {
      var id = Number(edit.getAttribute('data-edit')) || 0;
      post({ islem: 'detay', id: id }).then(function (data) {
        if (isFail(data) || !data.nargile) {
          toast('Kayıt alınamadı', 'error');
          return;
        }
        openForm(data.nargile);
      });
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil) {
      confirmSil(Number(sil.getAttribute('data-sil')) || 0);
      return;
    }
    var stok = e.target.closest('[data-stok]');
    if (stok) {
      post({ islem: 'stokta', id: stok.getAttribute('data-stok') }).then(function () {
        loadListe();
      });
    }
  }

  function mount(el, params, query) {
    state.destroyed = false;
    state.rootEl = el;
    state.form = null;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.addEventListener('click', onRootClick);
    el.innerHTML =
      '<div class="gm-pro-urunler">' +
      L().chrome('NARGİLELER', '#/dashboard') +
      '<div class="gm-pro-page-body p-8 font-bold text-slate-500">Yükleniyor…</div></div>';
    if (state.tick) window.clearInterval(state.tick);
    if (L().tickTime) {
      L().tickTime();
      state.tick = window.setInterval(L().tickTime, 1000);
    }
    query = query || {};
    post({ islem: 'liste' }).then(function (data) {
      if (state.destroyed) return;
      state.rows = (data && data.nargileler) || [];
      state.slug = (data && data.slug) || 'default';
      if (query.yeni === '1' || query.yeni === 'true') {
        openForm({ id: 0, lule_tipi: 'Klasik Toprak', hazirlanma_suresi: 15 });
        return;
      }
      var id = Number(query.id || (params && params.id) || 0);
      if (id > 0) {
        post({ islem: 'detay', id: id }).then(function (d) {
          if (d && d.nargile) openForm(d.nargile);
          else paint();
        });
        return;
      }
      paint();
    });
  }

  function unmount() {
    state.destroyed = true;
    if (state.rootEl) state.rootEl.removeEventListener('click', onRootClick);
    state.rootEl = null;
    if (state.tick) window.clearInterval(state.tick);
    document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.nargileler = {
    name: 'nargileler',
    path: '/nargileler',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
