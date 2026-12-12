/**
 * Native — menü temaları, modül mağazası, market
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
  function shell(title, back, body) {
    return (
      '<div class="gm-pro-urunler">' +
      L().chrome(title, back) +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto">' +
      body +
      '</div></div>'
    );
  }
  var BODY = 'gm-pro-urunler-body';
  function bindPage(state, loadFn) {
    return {
      mount: function (el, params, query) {
        state.destroyed = false;
        state.rootEl = el;
        state.query = query || {};
        document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
        el.innerHTML = shell(state.title || '', state.back || '#/dashboard', '<p class="font-bold text-slate-500">Yükleniyor…</p>');
        el.addEventListener('click', state.onClick);
        el.addEventListener('change', state.onChange || noop);
        el.addEventListener('submit', state.onSubmit || noop);
        if (L().tickTime) {
          L().tickTime();
          state.tick = window.setInterval(L().tickTime, 1000);
        }
        loadFn();
      },
      unmount: function () {
        state.destroyed = true;
        if (state.rootEl) {
          state.rootEl.removeEventListener('click', state.onClick);
          state.rootEl.removeEventListener('change', state.onChange || noop);
          state.rootEl.removeEventListener('submit', state.onSubmit || noop);
        }
        state.rootEl = null;
        if (state.tick) window.clearInterval(state.tick);
        document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
      },
    };
  }
  function noop() {}
  function paint(state, html) {
    if (!state.rootEl || state.destroyed) return;
    var body = state.rootEl.querySelector('.gm-pro-page-body');
    if (body) body.innerHTML = html;
    else state.rootEl.innerHTML = shell(state.title, state.back || '#/dashboard', html);
  }
  function fdFields(form) {
    var out = {};
    if (!form) return out;
    form.querySelectorAll('[name]').forEach(function (el) {
      if (!el.name) return;
      out[el.name] = el.value;
    });
    return out;
  }
  function ok(r) {
    return r && (r.durum === 'tamam' || r.ok || r.status === 'success');
  }
  function failMsg(d, fallback) {
    return (d && (d.mesaj || d.message)) || fallback || 'İşlem başarısız.';
  }
  function openUrl(url) {
    if (!url) return;
    if (window.gaziMenu && typeof window.gaziMenu.openExternal === 'function') {
      window.gaziMenu.openExternal(url);
      return;
    }
    window.open(url, '_blank');
  }
  function nativeHref(phpHref) {
    var slug = String(phpHref || '')
      .replace(/\.php$/i, '')
      .replace(/^\/+/, '');
    if (!slug) return '';
    if (L().webNativePath) {
      var p = L().webNativePath(slug);
      if (p) return '#' + p;
    }
    return '#/' + slug;
  }
  function inject3d(html) {
    if (L().inject3d) return L().inject3d(html);
    if (!html) return false;
    var holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;overflow:auto';
    holder.innerHTML = html;
    document.body.appendChild(holder);
    var forms = holder.getElementsByTagName('form');
    if (forms.length) forms[0].submit();
    return true;
  }
  function tl(n, d) {
    var x = Number(n) || 0;
    var digits = d == null ? 2 : d;
    try {
      return x.toLocaleString('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    } catch (e) {
      return String(x.toFixed(digits));
    }
  }
  function cardForm(id) {
    return (
      '<form id="' +
      id +
      '" class="space-y-3">' +
      '<input name="card_owner" placeholder="Kart üzerindeki isim" required class="w-full px-3 py-2 border rounded-xl text-sm">' +
      '<input name="card_no" placeholder="Kart numarası" required inputmode="numeric" class="w-full px-3 py-2 border rounded-xl text-sm">' +
      '<div class="grid grid-cols-3 gap-2">' +
      '<input name="card_month" placeholder="AA" maxlength="2" required class="px-3 py-2 border rounded-xl text-sm">' +
      '<input name="card_year" placeholder="YY" maxlength="4" required class="px-3 py-2 border rounded-xl text-sm">' +
      '<input name="card_cvv" placeholder="CVV" maxlength="4" required class="px-3 py-2 border rounded-xl text-sm">' +
      '</div>' +
      '<button type="submit" class="w-full py-3 bg-emerald-600 text-white rounded-xl font-bold text-sm">Ödemeye devam</button></form>'
    );
  }

  /* ——— MENÜ TEMALARI ——— */
  var mt = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'MENÜ TEMALARI',
    data: null,
    pay: null,
  };
  function mtPost(f) {
    return L().posPost('/islem/menu-tema-islem.php', f || {});
  }
  function mtPay(f) {
    return L().posPost('/islem/menu-tema-pos-islem.php', f || {}, 45000);
  }
  function mtBadge(t) {
    var e = t.erisim || {};
    if (t.ozel) return '<span class="px-2 py-1 rounded-lg bg-amber-100 text-amber-900 text-[10px] font-black uppercase">Özel tema</span>';
    if (t.yakinda) return '<span class="px-2 py-1 rounded-lg bg-amber-100 text-amber-800 text-[10px] font-black uppercase">Yakında</span>';
    if (t.tip === 'ucretsiz') return '<span class="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-black uppercase">Ücretsiz</span>';
    if (e.paket_dahil) return '<span class="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[10px] font-black uppercase">Pakete dahil</span>';
    if (e.satin_alindi) return '<span class="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[10px] font-black uppercase">Satın alındı</span>';
    if (t.tip === 'ucretli') return '<span class="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 text-[10px] font-black uppercase">' + tl(e.fiyat, 0) + ' TL</span>';
    if (t.tip === 'paket') return '<span class="px-2 py-1 rounded-lg bg-violet-50 text-violet-700 text-[10px] font-black uppercase">Paket gerekli</span>';
    return '';
  }
  function mtAction(t) {
    var e = t.erisim || {};
    if (e.erisim) {
      if (t.aktif) return '<span class="w-full py-2.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-black text-center uppercase block">Şu an aktif</span>';
      return '<button type="button" data-mt-aktif="' + esc(t.kod) + '" class="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-black uppercase">Bu temayı kullan</button>';
    }
    if (e.yakinda || t.yakinda) {
      return '<span class="w-full py-2.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-black text-center uppercase block">Yakında kullanıma açılacak</span>';
    }
    if (e.satin_alinabilir) {
      return (
        '<button type="button" data-mt-al="' +
        esc(t.kod) +
        '" data-fiyat="' +
        esc(String(e.fiyat || '')) +
        '" data-etiket="' +
        esc(t.etiket) +
        '" class="w-full py-2.5 rounded-xl bg-amber-500 text-white text-xs font-black uppercase">Satın al — ' +
        tl(e.fiyat, 0) +
        ' TL</button>'
      );
    }
    return '<a href="#/moduller" class="w-full py-2.5 rounded-xl bg-violet-600 text-white text-xs font-black uppercase text-center block">Paketi yükselt</a>';
  }
  function mtPaint() {
    var d = mt.data || {};
    var aktifEtiket = d.aktif_kod || '—';
    (d.temalar || []).forEach(function (t) {
      if (t.aktif) aktifEtiket = t.etiket;
    });
    var html =
      '<div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">' +
      '<div class="bg-white rounded-[28px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Aktif tema</p><p class="text-xl font-black text-emerald-700 mt-1">' +
      esc(aktifEtiket) +
      '</p></div>' +
      '<div class="bg-white rounded-[28px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Paketiniz</p><p class="text-xl font-black mt-1">' +
      esc(d.paket_adi || '—') +
      '</p></div>' +
      '<div class="bg-violet-600 rounded-[28px] p-5 text-white"><p class="text-xs font-black text-white/70 uppercase">Menü adresi</p>' +
      (d.menu_url
        ? '<button type="button" data-mt-menu class="text-sm font-bold underline mt-1 truncate block w-full text-left">' +
          esc(d.menu_url) +
          '</button>'
        : '<p class="text-sm font-bold text-white/80 mt-1">Tanımlı değil</p>') +
      '</div></div>' +
      '<h2 class="text-lg font-black text-slate-800 uppercase mb-4">Tema seçenekleri</h2>' +
      '<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">';
    (d.temalar || []).forEach(function (t) {
      html +=
        '<article class="bg-white rounded-[28px] border overflow-hidden flex flex-col ' +
        (t.aktif ? 'ring-2 ring-emerald-500 border-emerald-200' : 'border-slate-100') +
        '">' +
        '<div class="relative h-44 bg-slate-900">' +
        (t.kapak
          ? '<img src="' + esc(t.kapak) + '" alt="" class="w-full h-full object-cover object-top">'
          : '') +
        '<div class="absolute inset-0 bg-gradient-to-t from-slate-900/70 to-transparent"></div>' +
        '<div class="absolute left-4 right-4 bottom-3 flex justify-between items-end gap-2"><span class="text-white text-sm font-black uppercase">' +
        esc(t.etiket) +
        '</span>' +
        (t.aktif ? '<span class="px-2 py-1 rounded-lg bg-emerald-500 text-white text-[10px] font-black uppercase">Aktif</span>' : '') +
        '</div></div>' +
        '<div class="p-5 flex-1 flex flex-col"><p class="text-xs text-slate-500 flex-1">' +
        esc(t.aciklama) +
        '</p><div class="mt-3">' +
        mtBadge(t) +
        '</div><div class="mt-4 flex flex-col gap-2">' +
        (t.onizle_url
          ? '<button type="button" data-mt-onizle="' +
            esc(t.onizle_url) +
            '" class="w-full py-2.5 rounded-xl border border-slate-200 text-xs font-bold">Tam ekran önizle</button>'
          : '') +
        mtAction(t) +
        '</div></div></article>';
    });
    html += '</div>';
    if (mt.pay) {
      html +=
        '<div class="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/50">' +
        '<div class="bg-white rounded-3xl max-w-md w-full p-6 max-h-[90vh] overflow-y-auto">' +
        '<div class="flex justify-between items-center mb-4"><h2 class="font-black">Tema satın al</h2>' +
        '<button type="button" data-mt-kapat class="w-8 h-8 rounded-full bg-slate-100">×</button></div>' +
        '<p class="text-sm text-slate-500 mb-4">' +
        esc(mt.pay.etiket) +
        ' — ' +
        esc(mt.pay.fiyat) +
        ' TL (tek seferlik)</p>' +
        (d.iban_odeme
          ? '<p class="text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-xl p-3 font-bold">IBAN ödemesi web panelden tamamlanır.</p>'
          : cardForm('mtOdemeForm')) +
        '</div></div>';
    }
    paint(mt, html);
  }
  function mtLoad() {
    mtPost({ islem: 'liste' })
      .then(function (d) {
        if (!ok(d)) {
          paint(mt, '<p class="font-bold text-rose-600">' + esc(failMsg(d, 'Yüklenemedi')) + '</p>');
          return;
        }
        mt.data = d;
        mtPaint();
      })
      .catch(function () {
        paint(mt, '<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }
  mt.onClick = function (e) {
    if (e.target.closest('[data-mt-kapat]')) {
      mt.pay = null;
      mtPaint();
      return;
    }
    if (e.target.closest('[data-mt-menu]')) {
      openUrl((mt.data && mt.data.menu_url) || '');
      return;
    }
    var oniz = e.target.closest('[data-mt-onizle]');
    if (oniz) {
      openUrl(oniz.getAttribute('data-mt-onizle'));
      return;
    }
    var aktif = e.target.closest('[data-mt-aktif]');
    if (aktif) {
      mtPost({ islem: 'tema_aktif', tema_kod: aktif.getAttribute('data-mt-aktif') }).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Tema güncellendi.' : 'Güncellenemedi'), ok(d) ? 'success' : 'error');
        if (ok(d)) mtLoad();
      });
      return;
    }
    var al = e.target.closest('[data-mt-al]');
    if (al) {
      mt.pay = {
        kod: al.getAttribute('data-mt-al'),
        fiyat: al.getAttribute('data-fiyat'),
        etiket: al.getAttribute('data-etiket'),
      };
      mtPaint();
    }
  };
  mt.onChange = noop;
  mt.onSubmit = function (e) {
    e.preventDefault();
    var form = e.target.closest('#mtOdemeForm');
    if (!form || !mt.pay) return;
    var f = fdFields(form);
    mtPay({
      islem: 'menu_tema_odeme_baslat',
      tema_kod: mt.pay.kod,
      card_owner: f.card_owner || '',
      card_no: f.card_no || '',
      card_month: f.card_month || '',
      card_year: f.card_year || '',
      card_cvv: f.card_cvv || '',
    }).then(function (res) {
      if (res && res.status === 'success' && res.html_3d) {
        inject3d(res.html_3d);
        return;
      }
      toast(failMsg(res, 'Ödeme başlatılamadı'), 'error');
    });
  };
  var mtLife = bindPage(mt, mtLoad);

  /* ——— MODÜL MAĞAZASI ——— */
  var mm = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'MODÜL MAĞAZASI',
    back: '#/moduller',
    data: null,
  };
  function mmPost(f) {
    return L().posPost('/islem/modul-magaza-islem.php', f || {});
  }
  function mmPaint() {
    var d = mm.data || {};
    var html =
      '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">' +
      '<div><p class="text-[10px] font-extrabold uppercase tracking-widest text-violet-600 mb-1">Entegrasyonlar</p>' +
      '<h1 class="text-xl font-extrabold text-slate-900">Modül Mağazası</h1>' +
      '<p class="text-slate-500 text-sm mt-2 max-w-2xl">Ek entegrasyonları buradan etkinleştirin.</p></div>' +
      '<div class="rounded-2xl bg-violet-50 border border-violet-100 px-4 py-3 text-center">' +
      '<p class="text-[10px] font-black uppercase text-violet-600">Aktif modül</p>' +
      '<p class="text-2xl font-black text-violet-700">' +
      (d.aktif_sayisi || 0) +
      ' <span class="text-sm text-violet-400">/ ' +
      (d.toplam || 0) +
      '</span></p></div></div>' +
      '<div class="grid grid-cols-1 md:grid-cols-2 gap-5">';
    (d.items || []).forEach(function (it) {
      html +=
        '<article class="bg-white rounded-3xl border overflow-hidden flex flex-col ' +
        (it.aktif ? 'border-indigo-200' : 'border-slate-200') +
        '"><div class="p-6 flex-1">' +
        '<div class="flex justify-between mb-4"><div class="w-14 h-14 rounded-2xl ' +
        (it.key === 'okc' ? 'bg-emerald-50 text-emerald-600' : 'bg-violet-50 text-violet-600') +
        ' flex items-center justify-center text-2xl"><i class="fa-solid ' +
        esc(it.icon || 'fa-puzzle-piece') +
        '"></i></div>' +
        '<span class="text-[10px] font-black uppercase px-2.5 py-1 rounded-lg ' +
        (it.aktif ? 'text-emerald-700 bg-emerald-50' : 'text-slate-500 bg-slate-100') +
        '">' +
        (it.aktif ? 'Aktif' : 'Kapalı') +
        '</span></div>' +
        '<h2 class="text-lg font-black mb-2">' +
        esc(it.label) +
        '</h2><p class="text-sm text-slate-600">' +
        esc(it.desc) +
        '</p></div><div class="px-6 py-4 bg-slate-50 border-t flex flex-wrap gap-2">';
      if (it.aktif) {
        if (it.href) {
          html +=
            '<a href="' +
            esc(nativeHref(it.href)) +
            '" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-black">Yönet</a>';
        }
        html +=
          '<button type="button" data-mm-pasif="' +
          esc(it.key) +
          '" class="px-4 py-2.5 rounded-xl border bg-white text-slate-600 text-sm font-bold">Kapat</button>';
      } else {
        html +=
          '<button type="button" data-mm-aktif="' +
          esc(it.key) +
          '" class="w-full px-4 py-3 rounded-xl bg-slate-900 text-white text-sm font-black">Etkinleştir</button>';
      }
      html += '</div></article>';
    });
    html +=
      '</div><div class="mt-8 p-5 rounded-2xl bg-indigo-50 border border-indigo-100 text-sm text-indigo-900">' +
      '<p class="font-black mb-1">Nasıl çalışır?</p>' +
      '<ul class="list-disc list-inside space-y-1 text-xs sm:text-sm text-indigo-800/90">' +
      '<li>Etkinleştir dediğinizde modül kullanılabilir hale gelir.</li>' +
      '<li>Menü Temaları ve ÖKC abonelik işlemleri kendi sayfalarından devam eder.</li></ul></div>';
    paint(mm, html);
  }
  function mmLoad() {
    mmPost({ islem: 'liste' })
      .then(function (d) {
        if (!ok(d)) {
          paint(mm, '<p class="font-bold text-rose-600">' + esc(failMsg(d, 'Yüklenemedi')) + '</p>');
          return;
        }
        mm.data = d;
        mmPaint();
      })
      .catch(function () {
        paint(mm, '<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }
  mm.onClick = function (e) {
    var pasif = e.target.closest('[data-mm-pasif]');
    if (pasif) {
      if (!window.confirm('Modül kapatılsın mı?')) return;
      mmPost({ islem: 'pasif', modul: pasif.getAttribute('data-mm-pasif') }).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Kapatıldı.' : 'Hata'), ok(d) ? 'success' : 'error');
        if (ok(d)) mmLoad();
      });
      return;
    }
    var aktif = e.target.closest('[data-mm-aktif]');
    if (aktif) {
      mmPost({ islem: 'aktif', modul: aktif.getAttribute('data-mm-aktif') }).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Etkinleştirildi.' : 'Hata'), ok(d) ? 'success' : 'error');
        if (ok(d)) mmLoad();
      });
    }
  };
  mm.onChange = noop;
  mm.onSubmit = function (e) {
    e.preventDefault();
  };
  var mmLife = bindPage(mm, mmLoad);

  /* ——— MARKET ——— */
  var mk = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'MARKET',
    data: null,
    kat: '',
    q: '',
    sepet: [],
    sepetAcik: false,
    checkout: false,
    detay: null,
  };
  function mkPost(f, t) {
    return L().posPost('/islem/market-pos-islem.php', f || {}, t || 25000);
  }
  function mkUrunler() {
    var list = (mk.data && mk.data.urunler) || [];
    var kat = mk.kat;
    var q = String(mk.q || '').toLowerCase();
    return list.filter(function (u) {
      if (kat !== '' && String(u.kategori_id) !== String(kat)) return false;
      if (!q) return true;
      var hay = ((u.ad || '') + ' ' + (u.kisa_aciklama || '') + ' ' + (u.ozellik || '') + ' ' + (u.kategori_baslik || '')).toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function mkSepetToplam() {
    var t = 0;
    var n = 0;
    mk.sepet.forEach(function (u) {
      t += (Number(u.fiyat) || 0) * (Number(u.adet) || 0);
      n += Number(u.adet) || 0;
    });
    return { tutar: t, adet: n };
  }
  function mkEkle(id) {
    var u = ((mk.data && mk.data.urunler) || []).find(function (x) {
      return String(x.id) === String(id);
    });
    if (!u) return;
    var row = mk.sepet.find(function (x) {
      return String(x.id) === String(id);
    });
    if (row) row.adet += 1;
    else mk.sepet.push({ id: u.id, isim: u.ad, fiyat: Number(u.fiyat) || 0, adet: 1, type: 'hardware' });
    mk.sepetAcik = true;
    mkPaint();
  }
  function mkPaint() {
    var d = mk.data || {};
    var urunler = mkUrunler();
    var tot = mkSepetToplam();
    var html =
      '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">' +
      '<div><h1 class="text-2xl font-black">Market</h1><p class="text-sm text-slate-500">Donanım ve aksesuar — ' +
      ((d.urunler || []).length) +
      ' ürün</p></div>' +
      '<input id="mkArama" value="' +
      esc(mk.q) +
      '" placeholder="Ürün veya kategori ara…" class="w-full sm:w-72 px-4 py-3 rounded-2xl border text-sm font-semibold"></div>';
    if (!d.fatura_tam) {
      html += '<p class="text-xs text-rose-600 font-semibold mb-3">Fatura bilgisi eksik — paket sayfasından tamamlayın.</p>';
    }
    html += '<div class="flex gap-2 overflow-x-auto pb-3 mb-4">';
    (d.kategoriler || []).forEach(function (k) {
      html +=
        '<button type="button" data-mk-kat="' +
        esc(k.id) +
        '" class="shrink-0 px-4 py-2 rounded-xl text-xs font-black ' +
        (String(mk.kat) === String(k.id) ? 'bg-orange-500 text-white' : 'bg-white border text-slate-600') +
        '">' +
        esc(k.baslik) +
        ' (' +
        (k.adet || 0) +
        ')</button>';
    });
    html += '</div><div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">';
    if (!urunler.length) {
      html += '<p class="col-span-full text-sm text-slate-500 font-bold">Ürün bulunamadı.</p>';
    }
    urunler.forEach(function (u) {
      html +=
        '<article class="bg-white rounded-2xl border overflow-hidden">' +
        '<button type="button" data-mk-detay="' +
        u.id +
        '" class="block w-full text-left">' +
        '<div class="h-36 bg-slate-50 flex items-center justify-center">' +
        (u.resim
          ? '<img src="' + esc(u.resim) + '" alt="" class="max-h-full max-w-full object-contain">'
          : '<i class="fa-solid fa-image text-slate-300 text-2xl"></i>') +
        '</div>' +
        '<div class="p-3"><p class="font-black text-sm text-slate-800 line-clamp-2">' +
        esc(u.ad) +
        '</p><p class="text-orange-600 font-black mt-1">₺' +
        tl(u.fiyat) +
        '</p>' +
        (u.eski_fiyat && Number(u.eski_fiyat) > Number(u.fiyat)
          ? '<p class="text-xs text-slate-400 line-through">₺' + tl(u.eski_fiyat) + '</p>'
          : '') +
        '</div></button>' +
        '<button type="button" data-mk-ekle="' +
        u.id +
        '" class="w-full py-2 bg-orange-50 text-orange-700 text-xs font-black">Sepete ekle</button></article>';
    });
    html +=
      '</div><h3 class="text-lg font-bold mt-8 mb-3">Sipariş geçmişi</h3>' +
      ((d.siparisler || []).length
        ? (d.siparisler || [])
            .map(function (s) {
              return (
                '<div class="bg-white rounded-2xl border p-4 mb-3"><div class="flex justify-between gap-2"><div><p class="text-xs text-slate-400 font-bold uppercase">Sipariş No</p><p class="text-sm font-black break-all">' +
                esc(s.siparis_no || '') +
                '</p></div><p class="font-black">₺' +
                tl(s.tutar) +
                '</p><span class="text-xs font-bold px-3 py-1 rounded-full bg-slate-100">' +
                esc(s.durum || '') +
                '</span></div>' +
                ((s.kalemler || [])
                  .map(function (k) {
                    return (
                      '<p class="text-xs text-slate-600 mt-1">' +
                      (k.adet || 0) +
                      ' x ' +
                      esc(k.urun_adi) +
                      ' — ₺' +
                      tl(k.toplam_fiyat) +
                      '</p>'
                    );
                  })
                  .join('') || '') +
                '</div>'
              );
            })
            .join('')
        : '<p class="text-sm text-slate-500">Henüz market siparişi bulunmuyor.</p>');
    if (tot.adet) {
      html +=
        '<button type="button" data-mk-sepet class="fixed bottom-6 right-6 z-40 w-16 h-16 rounded-full bg-orange-500 text-white shadow-xl"><i class="fa-solid fa-basket-shopping text-xl"></i>' +
        '<span class="absolute -top-1 -right-1 bg-red-600 text-[11px] font-bold w-6 h-6 rounded-full flex items-center justify-center">' +
        tot.adet +
        '</span></button>';
    }
    if (mk.sepetAcik || mk.checkout) {
      html += '<div class="fixed inset-0 z-50 bg-slate-900/40" data-mk-kapat></div>';
      html +=
        '<div class="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white shadow-2xl flex flex-col overflow-y-auto">' +
        '<div class="px-5 py-4 border-b flex justify-between items-center"><h2 class="font-black">' +
        (mk.checkout ? 'Kargo ve ödeme' : 'Alışveriş sepeti') +
        '</h2><button type="button" data-mk-kapat class="w-8 h-8 rounded-full bg-slate-100">×</button></div><div class="p-5 flex-1">';
      if (!mk.checkout) {
        if (!mk.sepet.length) html += '<p class="text-sm text-slate-400">Sepetiniz şu an boş.</p>';
        mk.sepet.forEach(function (u) {
          html +=
            '<div class="flex justify-between items-center gap-3 mb-3"><div class="min-w-0"><p class="font-bold text-sm">' +
            esc(u.isim) +
            '</p><p class="text-xs text-slate-500">₺' +
            tl(u.fiyat) +
            '</p></div><div class="flex items-center gap-2"><button type="button" data-mk-azalt="' +
            u.id +
            '" class="w-8 h-8 rounded-lg border">−</button><span class="font-black w-6 text-center">' +
            u.adet +
            '</span><button type="button" data-mk-arttir="' +
            u.id +
            '" class="w-8 h-8 rounded-lg border">+</button></div></div>';
        });
        html +=
          '</div><div class="p-5 border-t"><p class="flex justify-between font-black mb-3"><span>Genel toplam</span><span>₺' +
          tl(tot.tutar) +
          '</span></p>' +
          (mk.sepet.length
            ? '<button type="button" data-mk-checkout class="w-full py-4 rounded-xl bg-orange-500 text-white font-black">Kargo ve ödemeye geç</button>'
            : '') +
          '</div></div>';
      } else {
        var fat = d.fatura || {};
        html +=
          (d.iban_odeme
            ? '<p class="text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-xl p-3 font-bold mb-4">IBAN ödemesi web panelden tamamlanır.</p>'
            : '') +
          '<form id="mkCheckoutForm" class="space-y-3">' +
          '<input name="kargo_alici" required placeholder="Alıcı adı" value="' +
          esc(fat.unvan || '') +
          '" class="w-full px-3 py-2 border rounded-xl text-sm">' +
          '<input name="kargo_telefon" required placeholder="Telefon" value="' +
          esc(fat.telefon || '') +
          '" class="w-full px-3 py-2 border rounded-xl text-sm">' +
          '<input name="kargo_email" type="email" required placeholder="E-posta" class="w-full px-3 py-2 border rounded-xl text-sm">' +
          '<div class="grid grid-cols-2 gap-2"><input name="kargo_il" required placeholder="İl" value="' +
          esc(fat.il || '') +
          '" class="px-3 py-2 border rounded-xl text-sm"><input name="kargo_ilce" required placeholder="İlçe" value="' +
          esc(fat.ilce || '') +
          '" class="px-3 py-2 border rounded-xl text-sm"></div>' +
          '<textarea name="kargo_adres" required placeholder="Adres" class="w-full px-3 py-2 border rounded-xl text-sm" rows="2">' +
          esc(fat.adres || '') +
          '</textarea>' +
          '<textarea name="siparis_notu" placeholder="Sipariş notu (opsiyonel)" class="w-full px-3 py-2 border rounded-xl text-sm" rows="2"></textarea>' +
          (d.iban_odeme
            ? ''
            : '<hr class="my-2"><input name="card_owner" required placeholder="Kart üzerindeki isim" class="w-full px-3 py-2 border rounded-xl text-sm">' +
              '<input name="card_no" required placeholder="Kart numarası" class="w-full px-3 py-2 border rounded-xl text-sm">' +
              '<div class="grid grid-cols-3 gap-2"><input name="card_month" required maxlength="2" placeholder="AA" class="px-3 py-2 border rounded-xl text-sm"><input name="card_year" required maxlength="4" placeholder="YY" class="px-3 py-2 border rounded-xl text-sm"><input name="card_cvv" required maxlength="4" placeholder="CVV" class="px-3 py-2 border rounded-xl text-sm"></div>') +
          '<p class="font-black text-right">₺' +
          tl(tot.tutar) +
          '</p>' +
          (d.iban_odeme ? '' : '<button type="submit" class="w-full py-3 bg-orange-500 text-white rounded-xl font-black">Ödemeyi başlat</button>') +
          '</form></div></div>';
      }
    }
    if (mk.detay) {
      var u = mk.detay;
      html +=
        '<div class="fixed inset-0 z-[60] flex items-center justify-center p-4"><div class="absolute inset-0 bg-slate-900/50" data-mk-detay-kapat></div>' +
        '<div class="relative bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto z-10">' +
        '<button type="button" data-mk-detay-kapat class="absolute top-3 right-3 w-9 h-9 rounded-full bg-white border">×</button>' +
        (u.resim ? '<img src="' + esc(u.resim) + '" alt="" class="w-full max-h-60 object-contain bg-slate-50 p-4">' : '') +
        '<div class="p-5"><p class="text-[11px] font-bold uppercase text-orange-600">' +
        esc(u.kategori_baslik || 'Ürün') +
        '</p><h2 class="text-xl font-black">' +
        esc(u.ad) +
        '</h2>' +
        (u.ozellik || u.kisa_aciklama
          ? '<pre class="mt-3 text-xs text-slate-600 whitespace-pre-wrap bg-slate-50 p-3 rounded-xl">' +
            esc(u.ozellik || u.kisa_aciklama) +
            '</pre>'
          : '') +
        '<p class="text-2xl font-black mt-3">₺' +
        tl(u.fiyat) +
        '</p>' +
        '<button type="button" data-mk-ekle="' +
        u.id +
        '" class="mt-4 w-full py-3 rounded-xl bg-orange-500 text-white font-black">Sepete ekle</button></div></div></div>';
    }
    paint(mk, html);
    var arama = mk.rootEl && mk.rootEl.querySelector('#mkArama');
    if (arama) {
      arama.addEventListener('input', function () {
        mk.q = arama.value || '';
        mkPaint();
        var again = mk.rootEl.querySelector('#mkArama');
        if (again) {
          again.focus();
          var v = again.value;
          again.setSelectionRange(v.length, v.length);
        }
      });
    }
  }
  function mkLoad() {
    mkPost({ islem: 'liste' })
      .then(function (d) {
        if (!ok(d) && d && d.status === 'error') {
          paint(mk, '<p class="font-bold text-rose-600">' + esc(failMsg(d, 'Yüklenemedi')) + '</p>');
          return;
        }
        mk.data = d;
        mkPaint();
      })
      .catch(function () {
        paint(mk, '<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }
  mk.onClick = function (e) {
    var kat = e.target.closest('[data-mk-kat]');
    if (kat) {
      mk.kat = kat.getAttribute('data-mk-kat') || '';
      mkPaint();
      return;
    }
    var detay = e.target.closest('[data-mk-detay]');
    if (detay) {
      mk.detay = ((mk.data && mk.data.urunler) || []).find(function (u) {
        return String(u.id) === detay.getAttribute('data-mk-detay');
      });
      mkPaint();
      return;
    }
    if (e.target.closest('[data-mk-detay-kapat]')) {
      mk.detay = null;
      mkPaint();
      return;
    }
    var ekle = e.target.closest('[data-mk-ekle]');
    if (ekle) {
      mk.detay = null;
      mkEkle(ekle.getAttribute('data-mk-ekle'));
      return;
    }
    if (e.target.closest('[data-mk-sepet]')) {
      mk.sepetAcik = true;
      mk.checkout = false;
      mkPaint();
      return;
    }
    if (e.target.closest('[data-mk-kapat]')) {
      mk.sepetAcik = false;
      mk.checkout = false;
      mkPaint();
      return;
    }
    var art = e.target.closest('[data-mk-arttir]');
    if (art) {
      mkEkle(art.getAttribute('data-mk-arttir'));
      return;
    }
    var az = e.target.closest('[data-mk-azalt]');
    if (az) {
      var id = az.getAttribute('data-mk-azalt');
      mk.sepet.forEach(function (u) {
        if (String(u.id) === String(id)) u.adet -= 1;
      });
      mk.sepet = mk.sepet.filter(function (u) {
        return u.adet > 0;
      });
      mkPaint();
      return;
    }
    if (e.target.closest('[data-mk-checkout]')) {
      mk.checkout = true;
      mkPaint();
    }
  };
  mk.onChange = noop;
  mk.onSubmit = function (e) {
    e.preventDefault();
    var form = e.target.closest('#mkCheckoutForm');
    if (!form) return;
    var f = fdFields(form);
    mkPost(
      {
        islem: 'market_odeme_baslat',
        sepet_data: JSON.stringify(mk.sepet),
        kargo_alici: f.kargo_alici || '',
        kargo_telefon: f.kargo_telefon || '',
        kargo_email: f.kargo_email || '',
        kargo_il: f.kargo_il || '',
        kargo_ilce: f.kargo_ilce || '',
        kargo_adres: f.kargo_adres || '',
        siparis_notu: f.siparis_notu || '',
        card_owner: f.card_owner || '',
        card_no: f.card_no || '',
        card_month: f.card_month || '',
        card_year: f.card_year || '',
        card_cvv: f.card_cvv || '',
      },
      45000
    ).then(function (res) {
      if (res && res.status === 'success' && res.html_3d) {
        inject3d(res.html_3d);
        return;
      }
      toast(failMsg(res, 'Ödeme başlatılamadı'), 'error');
    });
  };
  var mkLife = bindPage(mk, mkLoad);

  window.GmPages = window.GmPages || {};
  window.GmPages.menuTemalar = { name: 'menu-temalar', path: '/menu-temalar', mount: mtLife.mount, unmount: mtLife.unmount };
  window.GmPages.modulMagazasi = {
    name: 'modul-magazasi',
    path: '/modul-magazasi',
    mount: mmLife.mount,
    unmount: mmLife.unmount,
  };
  window.GmPages.market = { name: 'market', path: '/market', mount: mkLife.mount, unmount: mkLife.unmount };
})(window, document);
