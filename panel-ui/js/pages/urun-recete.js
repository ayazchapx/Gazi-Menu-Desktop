/**
 * Ürün reçetesi — native (#/urun-recete, #/urun-recete-goruntule)
 */
(function (window, document) {
  'use strict';

  function L() {
    return window.GmProLight || {};
  }
  function esc(s) {
    return L().esc ? L().esc(s) : String(s == null ? '' : s);
  }
  function posPost(p, f) {
    return L().posPost(p, f);
  }
  function toast(m, i) {
    L().toast(m, i);
  }

  function canUrunler() {
    try {
      return !!(window.GmAccess && typeof window.GmAccess.can === 'function' && window.GmAccess.can('urunler'));
    } catch (e) {
      return true;
    }
  }

  function receteBackHref() {
    return canUrunler() ? '#/urunler' : '#/dashboard';
  }

  var BODY = 'gm-pro-urunler-body';
  var state = { destroyed: false, rootEl: null, tick: null, mode: 'view', birimler: {} };

  function para(n) {
    var x = Number(n) || 0;
    try {
      return x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺';
    } catch (e) {
      return x.toFixed(2) + ' ₺';
    }
  }

  function shell(el, inner) {
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.innerHTML =
      '<div class="gm-pro-urunler gm-pro-recete">' +
      L().chrome(state.mode === 'edit' ? 'REÇETE' : 'REÇETELER', receteBackHref()) +
      '<div class="gm-pro-page-body gm-pro-recete-inner p-4 sm:p-6 lg:p-8">' +
      inner +
      '</div></div>';
    L().tickTime();
    if (state.tick) window.clearInterval(state.tick);
    state.tick = window.setInterval(L().tickTime, 1000);
  }

  function listeHtml(data) {
    var rows = data.urunler || [];
    var receteli = rows.filter(function (u) {
      return u.has_recete;
    }).length;
    var eksik = rows.length - receteli;
    var yuzde = rows.length ? Math.round((receteli / rows.length) * 100) : 0;
    var kat = {};
    rows.forEach(function (u) {
      kat[String(u.kategori_id || 0)] = u.kategori_adi || 'Kategorisiz';
    });
    var route = state.mode === 'edit' ? '#/urun-recete?id=' : '#/urun-recete-goruntule?id=';
    var cards = rows
      .map(function (u) {
        return (
          '<a href="' +
          route +
          esc(String(u.id)) +
          '" class="recete-urun-item recete-card block hover:border-indigo-200" data-ad="' +
          esc((u.urun_adi || '').toLowerCase()) +
          '" data-kat="' +
          esc(String(u.kategori_id || 0)) +
          '" data-var="' +
          (u.has_recete ? '1' : '0') +
          '"><div class="recete-card-body"><p class="text-[10px] font-black uppercase text-slate-400">' +
          esc(u.kategori_adi || 'Kategorisiz') +
          '</p><h3 class="recete-card-title font-extrabold text-slate-800 mt-1">' +
          esc(u.urun_adi) +
          '</h3></div><div class="flex items-center justify-between mt-auto"><span class="text-[10px] font-black px-2 py-1 rounded-lg ' +
          (u.has_recete ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800') +
          '">' +
          (u.has_recete ? u.kalem_sayisi + ' kalem' : 'Eksik') +
          '</span>' +
          (state.mode === 'edit' && u.has_recete
            ? '<span class="text-xs font-bold text-slate-500">' + para(u.recete_toplam) + '</span>'
            : '') +
          '</div></a>'
        );
      })
      .join('');
    var katBtns = Object.keys(kat)
      .map(function (k) {
        return (
          '<button type="button" class="recete-kat-btn rounded-xl text-sm font-semibold text-slate-600 hover:bg-indigo-50 px-3 py-2 text-left" data-kat="' +
          esc(k) +
          '">' +
          esc(kat[k]) +
          '</button>'
        );
      })
      .join('');
    return (
      '<div class="recete-shell w-full space-y-5">' +
      '<div class="recete-hero p-5 md:p-7"><div class="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-5">' +
      '<div class="flex items-start gap-4"><div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-white flex items-center justify-center text-2xl shadow-lg"><i class="fa-solid fa-book-open"></i></div>' +
      '<div><h1 class="text-2xl md:text-3xl font-black text-slate-900">' +
      (state.mode === 'edit' ? 'Ürün reçeteleri' : 'Reçeteler') +
      '</h1><p class="text-sm text-slate-600 font-medium mt-1">' +
      (state.mode === 'edit'
        ? 'Malzeme kalemleri, birim maliyet ve alış fiyatı aktarımını buradan yönetin.'
        : 'Ürün reçetelerini miktar ve birim olarak görüntüleyin.') +
      '</p></div></div>' +
      '<div class="flex flex-wrap gap-2">' +
      (canUrunler()
        ? '<a href="#/urunler" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-bold">Ürünler</a>'
        : '') +
      (state.mode === 'edit'
        ? '<span class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold">Düzenleme modu</span>'
        : data.duzenle_izin
          ? '<a href="#/urun-recete" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold">Düzenle</a>'
          : '') +
      '</div></div>' +
      '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6">' +
      '<div class="recete-stat p-4"><p class="text-[10px] font-black uppercase text-slate-400">Toplam ürün</p><p class="text-2xl font-black">' +
      rows.length +
      '</p></div><div class="recete-stat p-4"><p class="text-[10px] font-black uppercase text-slate-400">Reçeteli</p><p class="text-2xl font-black text-emerald-700">' +
      receteli +
      '</p></div><div class="recete-stat p-4"><p class="text-[10px] font-black uppercase text-slate-400">Eksik</p><p class="text-2xl font-black text-amber-700">' +
      eksik +
      '</p></div><div class="recete-stat p-4"><p class="text-[10px] font-black uppercase text-slate-400">Tamamlanma</p><p class="text-2xl font-black text-violet-700">' +
      yuzde +
      '%</p></div></div></div>' +
      '<div class="recete-layout grid grid-cols-1 lg:grid-cols-[minmax(260px,300px)_1fr] gap-5">' +
      '<aside class="recete-aside"><div class="recete-toolbar p-4 space-y-4"><div class="relative"><i class="fa-solid fa-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"></i>' +
      '<input type="search" id="recete-ara" class="recete-search" placeholder="Ürün ara..."></div>' +
      '<div class="flex flex-wrap gap-2" id="recete-durum-filtre">' +
      '<button type="button" class="recete-chip active" data-durum="all">Tümü</button>' +
      '<button type="button" class="recete-chip" data-durum="1">Reçeteli</button>' +
      '<button type="button" class="recete-chip" data-durum="0">Eksik</button></div></div>' +
      '<div class="recete-panel recete-panel--kat p-4"><p class="text-[10px] font-black uppercase text-slate-400 mb-3">Kategoriler</p>' +
      '<div class="recete-kat-scroll flex flex-col gap-1.5" id="recete-kat-filtre">' +
      '<button type="button" class="recete-kat-btn active rounded-xl text-sm font-bold px-3 py-2 text-left" data-kat="all">Tüm kategoriler</button>' +
      katBtns +
      '</div></div></aside>' +
      '<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 recete-urun-grid" id="recete-urun-grid">' +
      (cards || '<p class="text-slate-500 font-semibold p-8">Ürün yok</p>') +
      '</div></div></div>'
    );
  }

  function bindListe(el) {
    var q = '';
    var kat = 'all';
    var durum = 'all';
    function apply() {
      el.querySelectorAll('.recete-urun-item').forEach(function (card) {
        var ok =
          (!q || (card.getAttribute('data-ad') || '').indexOf(q) >= 0) &&
          (kat === 'all' || card.getAttribute('data-kat') === kat) &&
          (durum === 'all' || card.getAttribute('data-var') === durum);
        card.classList.toggle('hidden', !ok);
      });
    }
    var ara = el.querySelector('#recete-ara');
    if (ara)
      ara.addEventListener('input', function () {
        q = String(ara.value || '').toLowerCase().trim();
        apply();
      });
    el.querySelectorAll('#recete-durum-filtre .recete-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        el.querySelectorAll('#recete-durum-filtre .recete-chip').forEach(function (b) {
          b.classList.remove('active');
        });
        btn.classList.add('active');
        durum = btn.getAttribute('data-durum') || 'all';
        apply();
      });
    });
    el.querySelectorAll('#recete-kat-filtre .recete-kat-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        el.querySelectorAll('#recete-kat-filtre .recete-kat-btn').forEach(function (b) {
          b.classList.remove('active');
        });
        btn.classList.add('active');
        kat = btn.getAttribute('data-kat') || 'all';
        apply();
      });
    });
  }

  function fillBirim(sel, raw) {
    var B = state.birimler || {};
    sel.innerHTML = '';
    Object.keys(B).forEach(function (key) {
      var o = document.createElement('option');
      o.value = key;
      o.textContent = B[key];
      sel.appendChild(o);
    });
    sel.value = raw && B[raw] ? raw : 'adet';
  }

  function satirHtml() {
    var tr = document.createElement('tr');
    tr.className = 'border-t border-slate-100 align-middle';
    tr.innerHTML =
      '<td class="px-2 py-1"><input type="text" class="inp kalem-adi w-full px-3 py-2 rounded-xl border border-slate-200" placeholder="Örn: Köfte"></td>' +
      '<td class="px-2 py-1"><input type="number" step="0.0001" min="0" class="inp miktar w-full px-3 py-2 rounded-xl border" value="1"></td>' +
      '<td class="px-2 py-1 birim-cell"></td>' +
      '<td class="px-2 py-1"><input type="number" step="0.0001" min="0" class="inp birim-maliyet w-full px-3 py-2 rounded-xl border" value="0"></td>' +
      '<td class="px-2 py-1 text-right font-bold text-slate-700 satir-top">0,00 ₺</td>' +
      '<td class="px-1 py-1 text-center"><button type="button" class="text-rose-500 p-2 btn-sil"><i class="fa-solid fa-trash"></i></button></td>';
    var sel = document.createElement('select');
    sel.className = 'inp birim w-full px-3 py-2 rounded-xl border';
    fillBirim(sel, 'adet');
    tr.querySelector('.birim-cell').appendChild(sel);
    return tr;
  }

  function detayHtml(d, readonly) {
    var kalemler = d.kalemler || [];
    var rows = '';
    if (readonly) {
      rows = kalemler
        .map(function (k, i) {
          return (
            '<tr class="text-slate-800"><td class="px-4 py-3 text-slate-400 font-bold text-xs">' +
            (i + 1) +
            '</td><td class="px-4 py-3 font-bold">' +
            esc(k.kalem_adi) +
            '</td><td class="px-4 py-3 text-right">' +
            esc(String(k.miktar)) +
            '</td><td class="px-4 py-3">' +
            esc(k.birim || 'adet') +
            '</td></tr>'
          );
        })
        .join('');
      if (!rows) {
        rows =
          '<tr><td colspan="4" class="p-8 text-center text-slate-500">Reçete henüz tanımlanmamış' +
          (d.duzenle_izin
            ? ' — <a href="#/urun-recete?id=' + d.urun_id + '" class="text-indigo-600 font-bold">oluştur</a>'
            : '') +
          '</td></tr>';
      }
    }
    return (
      '<div class="recete-shell w-full space-y-5"><div class="recete-hero p-5 md:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">' +
      '<div class="flex items-start gap-3"><a href="' +
      (readonly ? '#/urun-recete-goruntule' : '#/urun-recete') +
      '" class="w-11 h-11 bg-white border border-slate-200 rounded-xl flex items-center justify-center text-slate-500"><i class="fa-solid fa-chevron-left"></i></a>' +
      '<div><p class="text-[10px] font-black uppercase tracking-widest ' +
      (readonly ? 'text-amber-600' : 'text-indigo-600') +
      ' mb-1">' +
      (readonly ? 'Reçete görüntüle' : 'Reçete düzenle') +
      '</p><h1 class="text-xl md:text-2xl font-black text-slate-900">' +
      esc(d.urun_adi) +
      '</h1></div></div>' +
      '<div class="flex flex-wrap gap-2">' +
      (canUrunler()
        ? '<a href="#/urunler" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border text-sm font-bold">Ürün</a>'
        : '') +
      (readonly && d.duzenle_izin
        ? '<a href="#/urun-recete?id=' + d.urun_id + '" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold">Düzenle</a>'
        : !readonly
          ? '<a href="#/urun-recete-goruntule?id=' +
            d.urun_id +
            '" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border text-sm font-bold">Görüntüle</a>'
          : '') +
      '</div></div>' +
      (readonly
        ? '<div class="recete-panel bg-white rounded-[28px] border border-slate-100 overflow-hidden"><table class="min-w-full text-sm"><thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500"><tr><th class="text-left px-4 py-3">#</th><th class="text-left px-4 py-3">Kalem</th><th class="text-right px-4 py-3">Miktar</th><th class="text-left px-4 py-3">Birim</th></tr></thead><tbody>' +
          rows +
          '</tbody></table></div>'
        : '<div class="grid grid-cols-1 lg:grid-cols-3 gap-5"><div class="lg:col-span-2 recete-panel bg-white rounded-[28px] border p-5 space-y-4">' +
          '<div class="flex justify-between"><div><h2 class="text-sm font-black">Malzeme kalemleri</h2></div>' +
          '<button type="button" id="btn-satir-ekle" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"><i class="fa-solid fa-plus"></i> Satır ekle</button></div>' +
          '<div class="overflow-x-auto rounded-xl border"><table class="min-w-full text-sm" id="recete-tablo"><thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500"><tr><th class="text-left px-3 py-2.5">Kalem</th><th class="text-left px-3 py-2.5 w-24">Miktar</th><th class="text-left px-3 py-2.5 w-40">Birim</th><th class="text-left px-3 py-2.5 w-28">Birim ₺</th><th class="text-right px-3 py-2.5 w-28">Satır</th><th class="w-10"></th></tr></thead><tbody id="recete-govde"></tbody></table></div>' +
          '<div class="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between pt-2 border-t">' +
          '<label class="inline-flex items-start gap-2.5 text-sm font-semibold"><input type="checkbox" id="chk-alis-guncelle" ' +
          (d.alis_kolonu ? '' : 'disabled') +
          '> Kaydederken alış fiyatını toplamla güncelle</label>' +
          '<div class="flex gap-2"><button type="button" id="btn-kaydet" class="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold">Kaydet</button>' +
          (d.alis_kolonu
            ? '<button type="button" id="btn-alisa-aktar" class="px-4 py-2.5 rounded-xl bg-white border text-sm font-bold">Sadece alış fiyatına yaz</button>'
            : '') +
          '</div></div></div>' +
          '<div class="recete-panel bg-white rounded-[28px] border p-5"><h3 class="text-[10px] font-black text-slate-500 uppercase mb-2">Reçete toplamı (1 adet)</h3><p id="ozet-toplam" class="text-3xl font-black text-indigo-600">—</p>' +
          '<p class="text-sm text-slate-500 mt-3">Satış: ' +
          para(d.fiyat) +
          (d.alis_kolonu ? ' · Alış: ' + para(d.alis_fiyati) : '') +
          '</p></div></div>') +
      '</div>'
    );
  }

  function bindDetay(el, d) {
    var tbody = el.querySelector('#recete-govde');
    var elToplam = el.querySelector('#ozet-toplam');
    if (!tbody) return;
    function satirToplam(tr) {
      var m = parseFloat(tr.querySelector('.miktar').value) || 0;
      var bm = parseFloat(tr.querySelector('.birim-maliyet').value) || 0;
      return Math.round(m * bm * 100) / 100;
    }
    function guncelle() {
      var t = 0;
      tbody.querySelectorAll('tr').forEach(function (tr) {
        var st = satirToplam(tr);
        t += st;
        var cell = tr.querySelector('.satir-top');
        if (cell) cell.textContent = para(st);
      });
      if (elToplam) elToplam.textContent = para(Math.round(t * 100) / 100);
    }
    function bindRow(tr) {
      tr.querySelectorAll('input,select').forEach(function (inp) {
        inp.addEventListener('input', guncelle);
        inp.addEventListener('change', guncelle);
      });
      tr.querySelector('.btn-sil').addEventListener('click', function () {
        tr.remove();
        guncelle();
      });
    }
    (d.kalemler || []).forEach(function (k) {
      var tr = satirHtml();
      tr.querySelector('.kalem-adi').value = k.kalem_adi || '';
      tr.querySelector('.miktar').value = k.miktar != null ? k.miktar : 1;
      fillBirim(tr.querySelector('select.birim'), k.birim || 'adet');
      tr.querySelector('.birim-maliyet').value = k.birim_maliyet != null ? k.birim_maliyet : 0;
      tbody.appendChild(tr);
      bindRow(tr);
    });
    if (!tbody.children.length) {
      var tr0 = satirHtml();
      tbody.appendChild(tr0);
      bindRow(tr0);
    }
    guncelle();
    el.querySelector('#btn-satir-ekle').addEventListener('click', function () {
      var tr = satirHtml();
      tbody.appendChild(tr);
      bindRow(tr);
      guncelle();
    });
    function kalemleriTopla() {
      var out = [];
      tbody.querySelectorAll('tr').forEach(function (tr) {
        var kalem_adi = (tr.querySelector('.kalem-adi').value || '').trim();
        if (!kalem_adi) return;
        out.push({
          kalem_adi: kalem_adi,
          miktar: parseFloat(tr.querySelector('.miktar').value) || 1,
          birim: (tr.querySelector('select.birim') || {}).value || 'adet',
          birim_maliyet: parseFloat(tr.querySelector('.birim-maliyet').value) || 0,
        });
      });
      return out;
    }
    el.querySelector('#btn-kaydet').addEventListener('click', function () {
      posPost('/islem/urun-recete-islem.php', {
        islem: 'tum_kaydet',
        urun_id: d.urun_id,
        kalemler_json: JSON.stringify(kalemleriTopla()),
        alis_fiyatini_guncelle: el.querySelector('#chk-alis-guncelle').checked ? 1 : 0,
      }).then(function (j) {
        if (j && j.durum === 'tamam') toast(j.mesaj || 'Kaydedildi', 'success');
        else toast((j && j.mesaj) || 'Kaydedilemedi', 'error');
        if (j && j.toplam_maliyet != null && elToplam) elToplam.textContent = para(j.toplam_maliyet);
      });
    });
    var aktar = el.querySelector('#btn-alisa-aktar');
    if (aktar) {
      aktar.addEventListener('click', function () {
        posPost('/islem/urun-recete-islem.php', { islem: 'alis_fiyatina_aktar', urun_id: d.urun_id }).then(function (j) {
          if (j && j.durum === 'tamam') toast(j.mesaj || 'Alış fiyatı güncellendi', 'success');
          else toast((j && j.mesaj) || 'Aktarılamadı', 'error');
        });
      });
    }
  }

  function load(el, query, mode) {
    state.destroyed = false;
    state.rootEl = el;
    state.mode = mode;
    var id = Number((query && query.id) || 0);
    shell(el, '<p class="p-8 font-semibold text-slate-500">Yükleniyor…</p>');
    if (!id) {
      posPost('/islem/urun-recete-islem.php', {
        islem: 'urun_listesi',
        maliyet: mode === 'edit' ? 1 : 0,
      }).then(function (d) {
        if (state.destroyed) return;
        if (!d || d.durum !== 'tamam') {
          shell(el, '<p class="p-8 text-rose-600 font-bold">' + esc((d && d.mesaj) || 'Yüklenemedi') + '</p>');
          return;
        }
        state.birimler = d.birimler || {};
        shell(el, listeHtml(d));
        bindListe(el);
      });
      return;
    }
    posPost('/islem/urun-recete-islem.php', { islem: 'listele', urun_id: id }).then(function (d) {
      if (state.destroyed) return;
      if (!d || d.durum !== 'tamam') {
        shell(el, '<p class="p-8 text-rose-600 font-bold">' + esc((d && d.mesaj) || 'Yüklenemedi') + '</p>');
        return;
      }
      state.birimler = d.birimler || {};
      shell(el, detayHtml(d, mode !== 'edit'));
      if (mode === 'edit') bindDetay(el, d);
    });
  }

  function unmount() {
    state.destroyed = true;
    if (state.tick) window.clearInterval(state.tick);
    document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.urunRecete = {
    name: 'urun-recete',
    path: '/urun-recete',
    mount: function (el, p, q) {
      load(el, q || p, 'edit');
    },
    unmount: unmount,
  };
  window.GmPages.urunReceteGoruntule = {
    name: 'urun-recete-goruntule',
    path: '/urun-recete-goruntule',
    mount: function (el, p, q) {
      load(el, q || p, 'view');
    },
    unmount: unmount,
  };
})(window, document);
