/**
 * Pazarlama — kuponlar, joker, etkinlikler, günün menüleri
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
      return Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    } catch (e) {
      return String(n || '0');
    }
  }
  function inp(name, label, val, extra) {
    extra = extra || {};
    return (
      '<label class="block text-xs font-black uppercase text-slate-400">' +
      esc(label) +
      '<input name="' +
      esc(name) +
      '" type="' +
      esc(extra.type || 'text') +
      '" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(val == null ? '' : val)) +
      '"' +
      (extra.req ? ' required' : '') +
      (extra.step ? ' step="' + extra.step + '"' : '') +
      '></label>'
    );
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
  function loading(title) {
    return shell(title, '#/dashboard', '<p class="font-bold text-slate-500">Yükleniyor…</p>');
  }
  function bindPage(state, BODY, mountFn, unmountExtra) {
    return {
      mount: function (el) {
        state.destroyed = false;
        state.rootEl = el;
        document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
        el.innerHTML = loading(state.title || '');
        el.addEventListener('click', state.onClick);
        if (L().tickTime) {
          L().tickTime();
          state.tick = window.setInterval(L().tickTime, 1000);
        }
        mountFn();
      },
      unmount: function () {
        state.destroyed = true;
        if (state.rootEl) state.rootEl.removeEventListener('click', state.onClick);
        state.rootEl = null;
        if (state.tick) window.clearInterval(state.tick);
        document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
        if (unmountExtra) unmountExtra();
      },
    };
  }

  var BODY = 'gm-pro-urunler-body';

  /* ——— KUPONLAR ——— */
  var ku = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'KUPONLAR',
    rows: [],
    ozet: {},
    form: null,
  };
  function kuPost(f) {
    return L().posPost('/islem/kupon_islem.php', f || {}, 20000);
  }
  function kuFormHtml(k) {
    k = k || {};
    return shell(
      k.id ? 'KUPON DÜZENLE' : 'YENİ KUPON',
      '#/kuponlar',
      '<button type="button" data-back class="mb-4 text-sm font-bold text-slate-500"><i class="fa-solid fa-arrow-left mr-2"></i>Liste</button>' +
        '<form id="gm-ku-form" class="bg-white rounded-[32px] border p-6 space-y-4 max-w-xl">' +
        '<input type="hidden" name="id" value="' +
        esc(String(k.id || 0)) +
        '">' +
        inp('kupon_kodu', 'Kupon kodu', k.kupon_kodu || '', { req: true }) +
        '<label class="block text-xs font-black uppercase text-slate-400">İndirim tipi<select name="indirim_tipi" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        '<option value="tutar"' +
        ((k.indirim_tipi || 'tutar') === 'tutar' ? ' selected' : '') +
        '>Tutar (₺)</option>' +
        '<option value="yuzde"' +
        (k.indirim_tipi === 'yuzde' ? ' selected' : '') +
        '>Yüzde (%)</option></select></label>' +
        inp('indirim_miktari', 'İndirim miktarı', k.indirim_miktari || '', { type: 'number', step: '0.01', req: true }) +
        inp('minimum_sepet_tutari', 'Minimum sepet', k.minimum_sepet_tutari || 0, { type: 'number', step: '0.01' }) +
        inp('kullanim_limiti', 'Kullanım limiti', k.kullanim_limiti || 0, { type: 'number' }) +
        inp('bitis_tarihi', 'Bitiş tarihi', k.bitis_tarihi || '', { type: 'date', req: true }) +
        (!k.id
          ? '<div class="p-4 rounded-2xl bg-indigo-50 border border-indigo-100 space-y-3">' +
            '<label class="flex items-center justify-between gap-3 font-bold text-sm text-indigo-900"><span>Platformlara yayınla</span>' +
            '<input type="checkbox" name="platform_yayinla" value="1"></label>' +
            '<div class="flex flex-wrap gap-2 text-xs font-bold text-indigo-800">' +
            '<label class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border"><input type="checkbox" name="platform_hedef" value="yemeksepeti"> Yemeksepeti</label>' +
            '<label class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border"><input type="checkbox" name="platform_hedef" value="getir"> Getir</label>' +
            '<label class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border"><input type="checkbox" name="platform_hedef" value="trendyol"> Trendyol</label></div>' +
            '<p class="text-[10px] text-indigo-600">QR kuponu buradan; platform indirimleri için <a href="#/ayarlar?sekme=platform-kampanyalar" class="underline font-bold">kampanya merkezi</a>.</p></div>'
          : '') +
        '<button type="submit" class="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase">Kaydet</button></form>'
    );
  }
  function kuListHtml() {
    var o = ku.ozet || {};
    var cards = ku.rows.length
      ? '<div class="space-y-3">' +
        ku.rows
          .map(function (k) {
            var dolu = k.zaman_durumu === 'suresi_doldu';
            var miktar = k.indirim_tipi === 'yuzde' ? '%' + fmtTl(k.indirim_miktari) : '₺' + fmtTl(k.indirim_miktari);
            return (
              '<article class="bg-white rounded-[28px] border p-5 flex flex-col sm:flex-row sm:items-center gap-3">' +
              '<div class="flex-1 min-w-0"><p class="font-black text-slate-800 tracking-widest">' +
              esc(k.kupon_kodu) +
              '</p><p class="text-xs text-slate-500 mt-1">' +
              miktar +
              ' · min ₺' +
              fmtTl(k.minimum_sepet_tutari) +
              ' · ' +
              esc(k.bitis_tarihi || '') +
              '</p></div>' +
              '<span class="text-[10px] font-black px-2.5 py-1 rounded-lg ' +
              (dolu ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600') +
              '">' +
              (dolu ? 'Süresi doldu' : 'Aktif') +
              '</span>' +
              '<p class="text-xs font-bold text-slate-400">' +
              (k.kullanilan_adet || 0) +
              '/' +
              (k.kullanim_limiti || 0) +
              '</p>' +
              '<div class="flex gap-1.5"><button type="button" data-edit="' +
              esc(String(k.id)) +
              '" class="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-500"><i class="fa-solid fa-pen text-xs"></i></button>' +
              '<button type="button" data-sil="' +
              esc(String(k.id)) +
              '" class="w-9 h-9 rounded-xl bg-rose-50 text-rose-500"><i class="fa-solid fa-trash-can text-xs"></i></button></div></article>'
            );
          })
          .join('') +
        '</div>'
      : '<div class="p-14 text-center bg-white rounded-[32px] border"><p class="font-black text-lg">Henüz kupon yok</p></div>';
    return shell(
      'KUPONLAR',
      '#/dashboard',
      '<div class="flex justify-between gap-4 mb-6"><div><h1 class="text-2xl font-black text-slate-800">Kuponlar</h1><p class="text-sm text-slate-500">Menü ve POS indirim kodları.</p></div>' +
        '<button type="button" data-yeni class="bg-indigo-600 text-white px-5 py-3.5 rounded-2xl font-black text-sm"><i class="fa-solid fa-plus mr-1"></i> Yeni</button></div>' +
        '<div class="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6">' +
        '<div class="bg-white rounded-[32px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Aktif</p><p class="text-xl font-black">' +
        (o.aktif || 0) +
        '</p></div><div class="bg-white rounded-[32px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Toplam</p><p class="text-xl font-black">' +
        (o.toplam || ku.rows.length) +
        '</p></div><div class="bg-white rounded-[32px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Süresi dolan</p><p class="text-xl font-black">' +
        (o.suresi_dolan || 0) +
        '</p></div><div class="bg-white rounded-[32px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Kullanım</p><p class="text-xl font-black">' +
        (o.oran || 0) +
        '%</p></div></div>' +
        cards
    );
  }
  function kuPaint() {
    if (!ku.rootEl) return;
    ku.rootEl.innerHTML = ku.form ? kuFormHtml(ku.form) : kuListHtml();
    var form = ku.rootEl.querySelector('#gm-ku-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(form);
        kuPost({
          islem: 'kaydet',
          id: fd.get('id') || '0',
          kupon_kodu: fd.get('kupon_kodu') || '',
          indirim_tipi: fd.get('indirim_tipi') || 'tutar',
          indirim_miktari: fd.get('indirim_miktari') || '0',
          minimum_sepet_tutari: fd.get('minimum_sepet_tutari') || '0',
          kullanim_limiti: fd.get('kullanim_limiti') || '0',
          bitis_tarihi: fd.get('bitis_tarihi') || '',
          platform_yayinla: form.querySelector('[name="platform_yayinla"]') && form.querySelector('[name="platform_yayinla"]').checked ? '1' : '',
          platform_hedef: (function () {
            var h = [];
            form.querySelectorAll('[name="platform_hedef"]:checked').forEach(function (c) {
              h.push(c.value);
            });
            return h;
          })(),
        }).then(function (d) {
          if (!d || d.ok === false) {
            toast((d && d.mesaj) || 'Kaydedilemedi', 'error');
            return;
          }
          toast('Kaydedildi', 'success');
          ku.form = null;
          kuLoad();
        });
      });
    }
  }
  function kuLoad() {
    kuPost({ islem: 'liste' }).then(function (d) {
      if (ku.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'Kuponlar alınamadı', 'error');
        return;
      }
      ku.rows = d.kuponlar || [];
      ku.ozet = d.ozet || {};
      kuPaint();
    });
  }
  ku.onClick = function (e) {
    if (e.target.closest('[data-yeni]')) {
      ku.form = { id: 0, indirim_tipi: 'tutar' };
      kuPaint();
      return;
    }
    if (e.target.closest('[data-back]')) {
      ku.form = null;
      kuPaint();
      return;
    }
    var ed = e.target.closest('[data-edit]');
    if (ed) {
      var id = Number(ed.getAttribute('data-edit'));
      ku.form = ku.rows.find(function (x) {
        return Number(x.id) === id;
      }) || { id: id };
      kuPaint();
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil && window.confirm('Kupon silinsin mi?')) {
      kuPost({ islem: 'sil', id: sil.getAttribute('data-sil') }).then(function () {
        toast('Silindi', 'success');
        kuLoad();
      });
    }
  };
  var kuLife = bindPage(ku, BODY, kuLoad);

  /* ——— JOKER ——— */
  var jo = { destroyed: false, rootEl: null, tick: null, title: 'JOKER', data: null };
  function joPost(f) {
    return L().posPost('/islem/joker-islem.php', f || {}, 20000);
  }
  function joPaint() {
    if (!jo.rootEl) return;
    var d = jo.data || { ayar: {}, kademeler: [] };
    var a = d.ayar || {};
    var rows = d.kademeler || [];
    jo.rootEl.innerHTML = shell(
      'JOKER',
      '#/dashboard',
      '<h1 class="text-2xl font-black text-slate-800 mb-1 flex items-center gap-3"><span class="w-10 h-10 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center"><i class="fa-solid fa-bolt"></i></span> Joker sistemi</h1>' +
        '<p class="text-sm text-slate-500 mb-8 ml-14">Müşterilere sürpriz indirim.</p>' +
        '<div class="grid grid-cols-1 xl:grid-cols-3 gap-6">' +
        '<form id="gm-jo-ayar" class="bg-white rounded-[32px] border p-6 space-y-4">' +
        '<h3 class="font-black uppercase">Yapılandırma</h3>' +
        '<label class="flex items-center gap-2 font-bold text-sm"><input type="checkbox" name="joker_aktif" value="1"' +
        (Number(a.joker_aktif) === 1 ? ' checked' : '') +
        '> Aktif</label>' +
        inp('joker_sure_dk', 'Süre (dk)', a.joker_sure_dk || 15, { type: 'number' }) +
        inp('joker_ihtimal_yuzde', 'İhtimal (%)', a.joker_ihtimal_yuzde || 0, { type: 'number' }) +
        '<button type="submit" class="w-full bg-amber-500 text-white py-3 rounded-2xl font-black uppercase">Kaydet</button></form>' +
        '<div class="xl:col-span-2 space-y-4">' +
        '<form id="gm-jo-kademe" class="bg-white rounded-[32px] border p-6 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">' +
        inp('min_tutar', 'Min. sepet ₺', '', { type: 'number', step: '0.01' }) +
        inp('indirim_tutar', 'İndirim ₺', '', { type: 'number', step: '0.01' }) +
        '<button type="submit" class="bg-slate-900 text-white py-3 rounded-2xl font-black text-sm">Kademe ekle</button></form>' +
        (rows.length
          ? rows
              .map(function (k) {
                return (
                  '<article class="bg-white rounded-2xl border p-4 flex items-center justify-between"><div><p class="font-black">₺' +
                  fmtTl(k.min_tutar) +
                  '+ sepet</p><p class="text-xs text-amber-600 font-bold">₺' +
                  fmtTl(k.indirim_tutar) +
                  ' indirim</p></div><button type="button" data-sil="' +
                  esc(String(k.id)) +
                  '" class="w-9 h-9 rounded-xl bg-rose-50 text-rose-500"><i class="fa-solid fa-trash-can text-xs"></i></button></article>'
                );
              })
              .join('')
          : '<p class="text-sm text-slate-400 font-bold p-6">Henüz kademe yok</p>') +
        '</div></div>'
    );
    var ay = jo.rootEl.querySelector('#gm-jo-ayar');
    if (ay) {
      ay.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(ay);
        joPost({
          islem: 'ayar_kaydet',
          joker_aktif: ay.querySelector('[name="joker_aktif"]').checked ? '1' : '0',
          joker_sure_dk: fd.get('joker_sure_dk') || '15',
          joker_ihtimal_yuzde: fd.get('joker_ihtimal_yuzde') || '0',
        }).then(function (r) {
          if (!r || r.ok === false) toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
          else {
            toast('Ayarlar kaydedildi', 'success');
            joLoad();
          }
        });
      });
    }
    var kf = jo.rootEl.querySelector('#gm-jo-kademe');
    if (kf) {
      kf.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(kf);
        joPost({
          islem: 'kademe_ekle',
          min_tutar: fd.get('min_tutar') || '0',
          indirim_tutar: fd.get('indirim_tutar') || '0',
        }).then(function (r) {
          if (!r || r.ok === false) toast((r && r.mesaj) || 'Eklenemedi', 'error');
          else {
            toast('Kademe eklendi', 'success');
            joLoad();
          }
        });
      });
    }
  }
  function joLoad() {
    joPost({ islem: 'liste' }).then(function (d) {
      if (jo.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'Joker alınamadı', 'error');
        return;
      }
      jo.data = d;
      joPaint();
    });
  }
  jo.onClick = function (e) {
    var sil = e.target.closest('[data-sil]');
    if (sil && window.confirm('Kademe silinsin mi?')) {
      joPost({ islem: 'sil', id: sil.getAttribute('data-sil') }).then(function () {
        toast('Silindi', 'success');
        joLoad();
      });
    }
  };
  var joLife = bindPage(jo, BODY, joLoad);

  /* ——— ETKİNLİKLER ——— */
  var et = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'ETKİNLİKLER',
    rows: [],
    masalar: [],
    urunler: [],
    nargileler: [],
    ozel: 0,
    form: null,
    fiyat: null,
  };
  var GUNLER = [
    { v: '1', l: 'Pzt' },
    { v: '2', l: 'Sal' },
    { v: '3', l: 'Çar' },
    { v: '4', l: 'Per' },
    { v: '5', l: 'Cum' },
    { v: '6', l: 'Cmt' },
    { v: '7', l: 'Paz' },
  ];
  function etPost(f) {
    return L().posPost('/islem/etkinlik-islem.php', f || {}, 20000);
  }
  function etFormHtml(x) {
    x = x || {};
    var tip = x.etkinlik_tipi || 'tek_seferlik';
    var sec = {};
    (x.secili_masalar || []).forEach(function (id) {
      sec[String(id)] = true;
    });
    var gunSet = {};
    String(x.tekrar_gunleri || '')
      .split(',')
      .forEach(function (g) {
        if (g) gunSet[g] = true;
      });
    return shell(
      x.id ? 'ETKİNLİK DÜZENLE' : 'YENİ ETKİNLİK',
      '#/etkinlikler',
      '<button type="button" data-back class="mb-4 text-sm font-bold text-slate-500"><i class="fa-solid fa-arrow-left mr-2"></i>Liste</button>' +
        '<form id="gm-et-form" class="bg-white rounded-[32px] border p-6 space-y-4 max-w-2xl">' +
        '<input type="hidden" name="etkinlik_id" value="' +
        esc(String(x.id || 0)) +
        '">' +
        inp('etkinlik_adi', 'Etkinlik adı', x.etkinlik_adi || '', { req: true }) +
        '<label class="block text-xs font-black uppercase text-slate-400">Tip<select name="etkinlik_tipi" id="gm-et-tip" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        '<option value="tek_seferlik"' +
        (tip === 'tek_seferlik' ? ' selected' : '') +
        '>Tek seferlik</option>' +
        '<option value="tekrarlayan"' +
        (tip !== 'tek_seferlik' ? ' selected' : '') +
        '>Tekrarlayan</option></select></label>' +
        '<div id="gm-et-tek" class="' +
        (tip === 'tek_seferlik' ? '' : 'hidden') +
        ' grid grid-cols-2 gap-3">' +
        inp('baslangic_tarihi', 'Başlangıç', (x.baslangic_tarihi || '').slice(0, 16), { type: 'datetime-local' }) +
        inp('bitis_tarihi', 'Bitiş', (x.bitis_tarihi || '').slice(0, 16), { type: 'datetime-local' }) +
        '</div><div id="gm-et-tekrr" class="' +
        (tip === 'tek_seferlik' ? 'hidden' : '') +
        '">' +
        '<p class="text-xs font-black uppercase text-slate-400 mb-2">Günler</p><div class="flex flex-wrap gap-2 mb-3">' +
        GUNLER.map(function (g) {
          return (
            '<label class="inline-flex items-center gap-1 text-xs font-bold bg-slate-50 px-2 py-1 rounded-lg border"><input type="checkbox" name="tekrar_gunleri" value="' +
            g.v +
            '"' +
            (gunSet[g.v] ? ' checked' : '') +
            '> ' +
            g.l +
            '</label>'
          );
        }).join('') +
        '</div><div class="grid grid-cols-2 gap-3">' +
        inp('saat_baslangic', 'Saat başlangıç', (x.saat_baslangic || '').slice(0, 5), { type: 'time' }) +
        inp('saat_bitis', 'Saat bitiş', (x.saat_bitis || '').slice(0, 5), { type: 'time' }) +
        '</div></div>' +
        inp('acilis_ucreti', 'Açılış ücreti', x.acilis_ucreti || 0, { type: 'number', step: '0.01' }) +
        '<label class="block text-xs font-black uppercase text-slate-400">Ücret tipi<select name="acilis_ucreti_tipi" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        '<option value="kisi_basi"' +
        ((x.acilis_ucreti_tipi || 'kisi_basi') === 'kisi_basi' ? ' selected' : '') +
        '>Kişi başı</option>' +
        '<option value="masa"' +
        (x.acilis_ucreti_tipi === 'masa' ? ' selected' : '') +
        '>Masa</option></select></label>' +
        '<p class="text-xs font-black uppercase text-slate-400">Masalar (boş = tümü)</p><div class="max-h-40 overflow-y-auto border rounded-xl p-2 space-y-1">' +
        (et.masalar || [])
          .map(function (m) {
            return (
              '<label class="flex items-center gap-2 text-sm py-1"><input type="checkbox" name="masalar" value="' +
              esc(String(m.id)) +
              '"' +
              (sec[String(m.id)] ? ' checked' : '') +
              '> ' +
              esc(m.masa_adi) +
              '</label>'
            );
          })
          .join('') +
        '</div><button type="submit" class="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase">Kaydet</button></form>'
    );
  }
  function etFiyatHtml() {
    var f = et.fiyat || { id: 0, adi: '', urunler: {}, nargileler: {} };
    var uRows = (et.urunler || [])
      .map(function (u) {
        var val = f.urunler[String(u.id)] != null ? f.urunler[String(u.id)] : '';
        return (
          '<label class="flex items-center justify-between gap-3 text-sm py-1.5 border-b border-slate-50"><span class="min-w-0 truncate">' +
          esc(u.urun_adi) +
          ' <span class="text-slate-400">₺' +
          fmtTl(u.fiyat) +
          '</span></span><input type="number" step="0.01" data-uf="' +
          esc(String(u.id)) +
          '" data-std="' +
          esc(String(u.fiyat || 0)) +
          '" class="w-28 px-3 py-2 rounded-xl border font-semibold text-right" value="' +
          esc(String(val)) +
          '" placeholder="—"></label>'
        );
      })
      .join('');
    var nRows = (et.nargileler || [])
      .map(function (n) {
        var val = f.nargileler[String(n.id)] != null ? f.nargileler[String(n.id)] : '';
        return (
          '<label class="flex items-center justify-between gap-3 text-sm py-1.5 border-b border-slate-50"><span class="min-w-0 truncate">' +
          esc(n.nargile_adi) +
          ' <span class="text-slate-400">₺' +
          fmtTl(n.fiyat) +
          '</span></span><input type="number" step="0.01" data-nf="' +
          esc(String(n.id)) +
          '" data-std="' +
          esc(String(n.fiyat || 0)) +
          '" class="w-28 px-3 py-2 rounded-xl border font-semibold text-right" value="' +
          esc(String(val)) +
          '" placeholder="—"></label>'
        );
      })
      .join('');
    return shell(
      'TARİFE FİYATLARI',
      '#/etkinlikler',
      '<button type="button" data-back class="mb-4 text-sm font-bold text-slate-500"><i class="fa-solid fa-arrow-left mr-2"></i>Liste</button>' +
        '<h1 class="text-xl font-black mb-1">' +
        esc(f.adi || 'Etkinlik') +
        '</h1><p class="text-sm text-slate-500 mb-6">Boş bırakılanlar standart fiyatta kalır.</p>' +
        '<form id="gm-et-fiyat" class="bg-white rounded-[32px] border p-6 space-y-6 max-w-2xl">' +
        '<div class="flex flex-wrap gap-2 items-end"><select id="gm-et-toplu-tip" class="px-3 py-2 rounded-xl border text-xs font-bold"><option value="tutar_ekle">₺ ekle</option><option value="tutar_cikar">₺ çıkar</option><option value="yuzde_ekle">% ekle</option><option value="yuzde_cikar">% çıkar</option></select>' +
        '<input id="gm-et-toplu-deger" type="number" step="0.01" class="w-28 px-3 py-2 rounded-xl border font-semibold" placeholder="Değer">' +
        '<button type="button" data-toplu class="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-black">Uygula</button>' +
        '<button type="button" data-temizle class="px-4 py-2 rounded-xl border text-xs font-bold">Temizle</button></div>' +
        '<div><h3 class="font-black uppercase text-xs text-slate-400 mb-2">Ürünler</h3>' +
        (uRows || '<p class="text-sm text-slate-400">Ürün yok</p>') +
        '</div><div><h3 class="font-black uppercase text-xs text-slate-400 mb-2">Nargileler</h3>' +
        (nRows || '<p class="text-sm text-slate-400">Nargile yok</p>') +
        '</div><button type="submit" class="w-full bg-amber-500 text-white py-4 rounded-2xl font-black uppercase">Fiyatları kaydet</button></form>'
    );
  }
  function etListHtml() {
    var rows = et.rows || [];
    var list = rows.length
      ? rows
          .map(function (r) {
            var on = Number(r.durum) === 1;
            return (
              '<article class="bg-white rounded-[28px] border p-5 flex flex-col sm:flex-row sm:items-center gap-3">' +
              '<div class="flex-1 min-w-0"><p class="font-black text-slate-800">' +
              esc(r.etkinlik_adi) +
              '</p><p class="text-xs text-slate-500 mt-1">' +
              esc(r.etkinlik_tipi === 'tek_seferlik' ? 'Tek seferlik' : 'Tekrarlayan') +
              (r.acilis_ucreti > 0 ? ' · ₺' + fmtTl(r.acilis_ucreti) : '') +
              '</p></div>' +
              '<button type="button" data-durum="' +
              esc(String(r.id)) +
              '" data-yap="' +
              (on ? '0' : '1') +
              '" class="px-3 py-2 rounded-xl text-xs font-bold ' +
              (on ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500') +
              '">' +
              (on ? 'Aktif' : 'Pasif') +
              '</button>' +
              '<button type="button" data-fiyat="' +
              esc(String(r.id)) +
              '" class="px-3 py-2 rounded-xl text-xs font-bold bg-amber-50 text-amber-700">Fiyat</button>' +
              '<button type="button" data-edit="' +
              esc(String(r.id)) +
              '" class="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-500"><i class="fa-solid fa-pen text-xs"></i></button>' +
              '<button type="button" data-sil="' +
              esc(String(r.id)) +
              '" class="w-9 h-9 rounded-xl bg-rose-50 text-rose-500"><i class="fa-solid fa-trash-can text-xs"></i></button></article>'
            );
          })
          .join('')
      : '<div class="p-14 text-center bg-white rounded-[32px] border"><p class="font-black text-lg">Henüz etkinlik yok</p></div>';
    return shell(
      'ETKİNLİKLER',
      '#/dashboard',
      '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6"><div><h1 class="text-2xl font-black text-slate-800">Etkinlikler</h1><p class="text-sm text-slate-500">Özel gün fiyatları.</p></div>' +
        '<div class="flex gap-2"><button type="button" data-master="' +
        (et.ozel ? '0' : '1') +
        '" class="px-4 py-3 rounded-2xl font-black text-sm ' +
        (et.ozel ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500') +
        '">' +
        (et.ozel ? 'Özel gün AÇIK' : 'Özel gün KAPALI') +
        '</button>' +
        '<button type="button" data-yeni class="bg-indigo-600 text-white px-5 py-3 rounded-2xl font-black text-sm">Yeni</button></div></div>' +
        '<div class="space-y-3">' +
        list +
        '</div>'
    );
  }
  function etPaint() {
    if (!et.rootEl) return;
    et.rootEl.innerHTML = et.fiyat ? etFiyatHtml() : et.form ? etFormHtml(et.form) : etListHtml();
    var tip = et.rootEl.querySelector('#gm-et-tip');
    if (tip) {
      tip.addEventListener('change', function () {
        var tek = et.rootEl.querySelector('#gm-et-tek');
        var rr = et.rootEl.querySelector('#gm-et-tekrr');
        var isTek = tip.value === 'tek_seferlik';
        if (tek) tek.classList.toggle('hidden', !isTek);
        if (rr) rr.classList.toggle('hidden', isTek);
      });
    }
    var form = et.rootEl.querySelector('#gm-et-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(form);
        var gunler = [];
        form.querySelectorAll('[name="tekrar_gunleri"]:checked').forEach(function (c) {
          gunler.push(c.value);
        });
        var masalar = [];
        form.querySelectorAll('[name="masalar"]:checked').forEach(function (c) {
          masalar.push(c.value);
        });
        etPost({
          islem: 'kaydet',
          etkinlik_id: fd.get('etkinlik_id') || '0',
          etkinlik_adi: fd.get('etkinlik_adi') || '',
          etkinlik_tipi: fd.get('etkinlik_tipi') || 'tek_seferlik',
          durum_val: '1',
          acilis_ucreti: fd.get('acilis_ucreti') || '0',
          acilis_ucreti_tipi: fd.get('acilis_ucreti_tipi') || 'kisi_basi',
          baslangic_tarihi: fd.get('baslangic_tarihi') || '',
          bitis_tarihi: fd.get('bitis_tarihi') || '',
          tekrar_gunleri: gunler,
          saat_baslangic: fd.get('saat_baslangic') || '',
          saat_bitis: fd.get('saat_bitis') || '',
          masalar: masalar,
        }).then(function (d) {
          if (!d || d.ok === false) {
            toast((d && d.mesaj) || 'Kaydedilemedi', 'error');
            return;
          }
          toast('Kaydedildi', 'success');
          et.form = null;
          etLoad();
        });
      });
    }
    var ff = et.rootEl.querySelector('#gm-et-fiyat');
    if (ff) {
      ff.addEventListener('submit', function (e) {
        e.preventDefault();
        var urun = {};
        var nar = {};
        et.rootEl.querySelectorAll('[data-uf]').forEach(function (inp) {
          if (String(inp.value).trim() !== '') urun[inp.getAttribute('data-uf')] = inp.value;
        });
        et.rootEl.querySelectorAll('[data-nf]').forEach(function (inp) {
          if (String(inp.value).trim() !== '') nar[inp.getAttribute('data-nf')] = inp.value;
        });
        etPost({
          islem: 'fiyat_kaydet',
          etkinlik_id: String(et.fiyat.id),
          urun_fiyat: JSON.stringify(urun),
          nargile_fiyat: JSON.stringify(nar),
        }).then(function (d) {
          if (!d || d.ok === false) {
            toast((d && d.mesaj) || 'Kaydedilemedi', 'error');
            return;
          }
          toast('Fiyatlar kaydedildi', 'success');
          et.fiyat = null;
          etLoad();
        });
      });
    }
  }
  function etLoad() {
    etPost({ islem: 'liste' }).then(function (d) {
      if (et.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'Etkinlikler alınamadı', 'error');
        return;
      }
      et.rows = d.etkinlikler || [];
      et.masalar = d.masalar || [];
      et.urunler = d.urunler || [];
      et.nargileler = d.nargileler || [];
      et.ozel = Number(d.ozel_gun_aktif) === 1 ? 1 : 0;
      etPaint();
    });
  }
  et.onClick = function (e) {
    if (e.target.closest('[data-yeni]')) {
      et.form = { id: 0, etkinlik_tipi: 'tek_seferlik', secili_masalar: [] };
      et.fiyat = null;
      etPaint();
      return;
    }
    if (e.target.closest('[data-back]')) {
      et.form = null;
      et.fiyat = null;
      etPaint();
      return;
    }
    if (e.target.closest('[data-toplu]') && et.rootEl) {
      var tipEl = document.getElementById('gm-et-toplu-tip');
      var degerEl = document.getElementById('gm-et-toplu-deger');
      var tipv = tipEl ? tipEl.value : 'tutar_ekle';
      var deger = parseFloat(degerEl && degerEl.value);
      if (!(deger > 0)) {
        toast('Geçerli bir değer girin', 'error');
        return;
      }
      et.rootEl.querySelectorAll('[data-std]').forEach(function (inp) {
        var std = parseFloat(inp.getAttribute('data-std')) || 0;
        var yeni = std;
        if (tipv === 'tutar_ekle') yeni = std + deger;
        else if (tipv === 'tutar_cikar') yeni = Math.max(0, std - deger);
        else if (tipv === 'yuzde_ekle') yeni = std + (std * deger) / 100;
        else if (tipv === 'yuzde_cikar') yeni = Math.max(0, std - (std * deger) / 100);
        inp.value = yeni.toFixed(2);
      });
      return;
    }
    if (e.target.closest('[data-temizle]') && et.rootEl) {
      et.rootEl.querySelectorAll('[data-uf], [data-nf]').forEach(function (inp) {
        inp.value = '';
      });
      return;
    }
    var fy = e.target.closest('[data-fiyat]');
    if (fy) {
      var fid = fy.getAttribute('data-fiyat');
      var row = et.rows.find(function (x) {
        return String(x.id) === String(fid);
      });
      etPost({ islem: 'fiyat_getir', etkinlik_id: fid }).then(function (d) {
        et.fiyat = {
          id: fid,
          adi: row ? row.etkinlik_adi : 'Etkinlik',
          urunler: (d && d.urunler) || {},
          nargileler: (d && d.nargileler) || {},
        };
        etPaint();
      });
      return;
    }
    var master = e.target.closest('[data-master]');
    if (master) {
      etPost({ islem: 'master', ozel_gun_aktif: master.getAttribute('data-master') }).then(function () {
        etLoad();
      });
      return;
    }
    var dur = e.target.closest('[data-durum]');
    if (dur) {
      etPost({ islem: 'durum', id: dur.getAttribute('data-durum'), yap: dur.getAttribute('data-yap') }).then(function () {
        etLoad();
      });
      return;
    }
    var ed = e.target.closest('[data-edit]');
    if (ed) {
      var id = Number(ed.getAttribute('data-edit'));
      et.form = et.rows.find(function (x) {
        return Number(x.id) === id;
      }) || { id: id };
      etPaint();
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil && window.confirm('Etkinlik silinsin mi?')) {
      etPost({ islem: 'sil', id: sil.getAttribute('data-sil') }).then(function () {
        toast('Silindi', 'success');
        etLoad();
      });
    }
  };
  var etLife = bindPage(et, BODY, etLoad);

  /* ——— GÜNÜN MENÜLERİ ——— */
  var gm = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'GÜNÜN MENÜSÜ',
    rows: [],
    urunler: [],
    ozet: {},
    form: null,
    pendingFile: null,
    previewUrl: '',
  };
  function gmPost(f) {
    return L().posPost('/islem/gunun-menu-islem.php', f || {}, 30000);
  }
  function gmImg(s) {
    var api = window.GmLocalApi;
    var u = String((s && s.gorsel_url) || '').trim();
    if (u && api && api.mediaUrl) return api.mediaUrl(u) || u;
    return u;
  }
  function gmKalemRows(kalemler) {
    var rows = kalemler && kalemler.length ? kalemler : [{ urun_id: '', adet: 1 }];
    var opts = function (selId) {
      return (
        '<option value="">Ürün seç</option>' +
        (gm.urunler || [])
          .map(function (u) {
            return (
              '<option value="' +
              esc(String(u.id)) +
              '"' +
              (String(selId) === String(u.id) ? ' selected' : '') +
              '>' +
              esc(u.urun_adi) +
              (u.fiyat != null ? ' — ₺' + fmtTl(u.fiyat) : '') +
              '</option>'
            );
          })
          .join('')
      );
    };
    return rows
      .map(function (k) {
        return (
          '<div class="flex flex-col sm:flex-row gap-2" data-kalem-row>' +
          '<select name="urun_id[]" class="flex-1 px-3 py-2.5 rounded-xl border text-sm font-bold">' +
          opts(k.urun_id) +
          '</select>' +
          '<input type="number" name="adet[]" min="1" value="' +
          esc(String(k.adet || 1)) +
          '" class="w-20 px-2 py-2.5 rounded-xl border text-sm font-bold">' +
          '<button type="button" data-kalem-sil class="w-10 h-10 rounded-xl bg-rose-50 text-rose-500">×</button></div>'
        );
      })
      .join('');
  }
  function gmFormHtml(s) {
    s = s || {};
    var src = gm.previewUrl || gmImg(s);
    return shell(
      s.id ? 'MENÜ DÜZENLE' : 'YENİ MENÜ',
      '#/gunun-menuleri',
      '<button type="button" data-back class="mb-4 text-sm font-bold text-slate-500"><i class="fa-solid fa-arrow-left mr-2"></i>Liste</button>' +
        '<form id="gm-gm-form" class="bg-white rounded-[32px] border p-6 space-y-4 max-w-xl">' +
        '<input type="hidden" name="id" value="' +
        esc(String(s.id || 0)) +
        '">' +
        '<label class="cursor-pointer block"><div id="gm-gm-prev" class="aspect-[16/9] rounded-2xl bg-slate-100 overflow-hidden flex items-center justify-center text-slate-400">' +
        (src ? '<img src="' + esc(src) + '" class="w-full h-full object-cover" alt="">' : '<i class="fa-solid fa-image text-3xl"></i>') +
        '</div><input id="gm-gm-file" type="file" accept="image/*" class="hidden"></label>' +
        inp('baslik', 'Başlık', s.baslik || '', { req: true }) +
        '<label class="block text-xs font-black uppercase text-slate-400">Açıklama<textarea name="aciklama" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" rows="2">' +
        esc(s.aciklama || '') +
        '</textarea></label>' +
        inp('sira', 'Sıra', s.sira || 0, { type: 'number' }) +
        '<div class="grid grid-cols-2 gap-3">' +
        '<label class="block text-xs font-black uppercase text-slate-400">Fiyat modu<select name="fiyat_modu" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        '<option value="toplam_urun"' +
        ((s.fiyat_modu || '') !== 'sabit_fiyat' ? ' selected' : '') +
        '>Ürün toplamı</option>' +
        '<option value="sabit_fiyat"' +
        ((s.fiyat_modu || '') === 'sabit_fiyat' ? ' selected' : '') +
        '>Sabit fiyat</option></select></label>' +
        inp('sabit_fiyat', 'Sabit fiyat (₺)', s.sabit_fiyat || 0, { type: 'number', step: '0.01' }) +
        '</div>' +
        '<label class="flex items-center gap-2 font-bold text-sm"><input type="checkbox" name="durum" value="1"' +
        (Number(s.durum) !== 0 ? ' checked' : '') +
        '> Yayında</label>' +
        '<label class="flex items-center gap-2 font-bold text-sm"><input type="checkbox" name="indirim_aktif" value="1"' +
        (Number(s.indirim_aktif) === 1 ? ' checked' : '') +
        '> İndirim uygula</label>' +
        '<div class="grid grid-cols-2 gap-3">' +
        '<label class="block text-xs font-black uppercase text-slate-400">İndirim tipi<select name="indirim_tipi" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold"><option value="yuzde"' +
        ((s.indirim_tipi || 'yuzde') === 'yuzde' ? ' selected' : '') +
        '>Yüzde</option><option value="tutar"' +
        (s.indirim_tipi === 'tutar' ? ' selected' : '') +
        '>Tutar</option></select></label>' +
        inp('indirim_miktari', 'Miktar', s.indirim_miktari || 0, { type: 'number', step: '0.01' }) +
        '</div>' +
        '<label class="block text-xs font-black uppercase text-slate-400">Menü efekti<select name="menu_efekt" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        [
          ['yok', 'Efekt yok'],
          ['badge', 'Rozet'],
          ['pulse', 'Pulse'],
          ['parlak', 'Parlak'],
        ]
          .map(function (opt) {
            return (
              '<option value="' +
              opt[0] +
              '"' +
              ((s.menu_efekt || 'yok') === opt[0] ? ' selected' : '') +
              '>' +
              opt[1] +
              '</option>'
            );
          })
          .join('') +
        '</select></label>' +
        '<p class="text-xs font-black uppercase text-slate-400">Menü kalemleri</p><div id="gm-gm-kalem" class="space-y-2">' +
        gmKalemRows(s.kalemler || []) +
        '</div><button type="button" data-kalem-ekle class="text-sm font-bold text-orange-600">+ Ürün ekle</button>' +
        '<button type="submit" class="w-full bg-sky-600 text-white py-4 rounded-2xl font-black uppercase">Kaydet</button></form>'
    );
  }
  function gmListHtml() {
    var o = gm.ozet || {};
    var cards = gm.rows.length
      ? '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' +
        gm.rows
          .map(function (s) {
            var src = gmImg(s);
            var aktif = Number(s.durum) === 1;
            return (
              '<article class="rounded-2xl border overflow-hidden bg-white"><div class="relative aspect-[16/10] bg-slate-100">' +
              (src ? '<img src="' + esc(src) + '" class="w-full h-full object-cover" alt="">' : '') +
              '<span class="absolute top-2 right-2 text-[10px] font-black px-2.5 py-1 rounded-lg ' +
              (aktif ? 'bg-emerald-50 text-emerald-600' : 'bg-white text-slate-500') +
              '">' +
              (aktif ? 'Aktif' : 'Pasif') +
              '</span></div><div class="p-4"><p class="font-extrabold text-slate-800 text-sm truncate">' +
              esc(s.baslik || 'Menü') +
              '</p><div class="flex justify-end gap-1.5 mt-3 pt-3 border-t">' +
              '<button type="button" data-edit="' +
              esc(String(s.id)) +
              '" class="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-500"><i class="fa-solid fa-pen text-xs"></i></button>' +
              '<button type="button" data-durum="' +
              esc(String(s.id)) +
              '" class="w-9 h-9 rounded-xl bg-slate-100 text-slate-500"><i class="fa-solid fa-power-off text-xs"></i></button>' +
              '<button type="button" data-sil="' +
              esc(String(s.id)) +
              '" class="w-9 h-9 rounded-xl bg-rose-50 text-rose-500"><i class="fa-solid fa-trash-can text-xs"></i></button></div></div></article>'
            );
          })
          .join('') +
        '</div>'
      : '<div class="p-14 text-center bg-white rounded-[32px] border"><p class="font-black text-lg">Henüz menü yok</p></div>';
    return shell(
      'GÜNÜN MENÜSÜ',
      '#/dashboard',
      '<div class="flex justify-between gap-4 mb-6"><div><h1 class="text-2xl font-black text-slate-800">Günün menüleri</h1><p class="text-sm text-slate-500">' +
        (o.aktif || 0) +
        ' aktif · ' +
        (o.indirimli || 0) +
        ' indirimli</p></div>' +
        '<button type="button" data-yeni class="bg-sky-600 text-white px-5 py-3.5 rounded-2xl font-black text-sm">Yeni</button></div>' +
        cards
    );
  }
  function gmPaint() {
    if (!gm.rootEl) return;
    gm.rootEl.innerHTML = gm.form ? gmFormHtml(gm.form) : gmListHtml();
    var file = gm.rootEl.querySelector('#gm-gm-file');
    if (file) {
      file.addEventListener('change', function () {
        var f = file.files && file.files[0];
        if (!f) return;
        gm.pendingFile = f;
        L()
          .fileToDataUrl(f)
          .then(function (url) {
            gm.previewUrl = url;
            var box = document.getElementById('gm-gm-prev');
            if (box) box.innerHTML = '<img src="' + esc(url) + '" class="w-full h-full object-cover" alt="">';
          });
      });
    }
    var form = gm.rootEl.querySelector('#gm-gm-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(form);
        var urunler = [];
        var adetler = [];
        form.querySelectorAll('[data-kalem-row]').forEach(function (row) {
          var sel = row.querySelector('[name="urun_id[]"]');
          var ad = row.querySelector('[name="adet[]"]');
          if (sel && sel.value) {
            urunler.push(sel.value);
            adetler.push(ad ? ad.value : '1');
          }
        });
        var fields = {
          islem: 'kaydet',
          id: fd.get('id') || '0',
          baslik: fd.get('baslik') || '',
          aciklama: fd.get('aciklama') || '',
          sira: fd.get('sira') || '0',
          durum: form.querySelector('[name="durum"]').checked ? '1' : '0',
          indirim_aktif: form.querySelector('[name="indirim_aktif"]').checked ? '1' : '0',
          indirim_tipi: fd.get('indirim_tipi') || 'yuzde',
          indirim_miktari: fd.get('indirim_miktari') || '0',
          fiyat_modu: fd.get('fiyat_modu') || 'toplam_urun',
          sabit_fiyat: fd.get('sabit_fiyat') || '0',
          menu_efekt: fd.get('menu_efekt') || 'yok',
          urun_id: urunler,
          adet: adetler,
        };
        var go = function () {
          gmPost(fields).then(function (d) {
            if (!d || d.ok === false) {
              toast((d && d.mesaj) || 'Kaydedilemedi', 'error');
              return;
            }
            toast('Kaydedildi', 'success');
            gm.form = null;
            gm.pendingFile = null;
            gm.previewUrl = '';
            gmLoad();
          });
        };
        if (gm.pendingFile) {
          L()
            .fileToDataUrl(gm.pendingFile)
            .then(function (url) {
              fields.gorsel_base64 = url;
              go();
            });
          return;
        }
        go();
      });
    }
  }
  function gmLoad() {
    gmPost({ islem: 'liste' }).then(function (d) {
      if (gm.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'Menüler alınamadı', 'error');
        return;
      }
      gm.rows = d.menuler || [];
      gm.urunler = d.urunler || [];
      gm.ozet = d.ozet || {};
      gmPaint();
    });
  }
  gm.onClick = function (e) {
    if (e.target.closest('[data-yeni]')) {
      gm.form = { id: 0, durum: 1, kalemler: [{ urun_id: '', adet: 1 }] };
      gm.pendingFile = null;
      gm.previewUrl = '';
      gmPaint();
      return;
    }
    if (e.target.closest('[data-back]')) {
      gm.form = null;
      gmPaint();
      return;
    }
    if (e.target.closest('[data-kalem-ekle]')) {
      var list = document.getElementById('gm-gm-kalem');
      if (list) {
        list.insertAdjacentHTML('beforeend', gmKalemRows([{ urun_id: '', adet: 1 }]));
      }
      return;
    }
    var ksil = e.target.closest('[data-kalem-sil]');
    if (ksil) {
      var rows = document.querySelectorAll('[data-kalem-row]');
      if (rows.length > 1) ksil.closest('[data-kalem-row]').remove();
      return;
    }
    var ed = e.target.closest('[data-edit]');
    if (ed) {
      var id = Number(ed.getAttribute('data-edit'));
      gm.form = gm.rows.find(function (x) {
        return Number(x.id) === id;
      }) || { id: id };
      gm.pendingFile = null;
      gm.previewUrl = '';
      gmPaint();
      return;
    }
    var dur = e.target.closest('[data-durum]');
    if (dur) {
      gmPost({ islem: 'durum', id: dur.getAttribute('data-durum') }).then(function () {
        gmLoad();
      });
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil && window.confirm('Menü silinsin mi?')) {
      gmPost({ islem: 'sil', id: sil.getAttribute('data-sil') }).then(function () {
        toast('Silindi', 'success');
        gmLoad();
      });
    }
  };
  var gmLife = bindPage(gm, BODY, gmLoad);

  window.GmPages = window.GmPages || {};
  window.GmPages.kuponlar = { name: 'kuponlar', path: '/kuponlar', mount: kuLife.mount, unmount: kuLife.unmount };
  window.GmPages.joker = { name: 'joker', path: '/joker', mount: joLife.mount, unmount: joLife.unmount };
  window.GmPages.jokerAyarlar = {
    name: 'joker-ayarlar',
    path: '/joker-ayarlar',
    mount: joLife.mount,
    unmount: joLife.unmount,
  };
  window.GmPages.etkinlikler = {
    name: 'etkinlikler',
    path: '/etkinlikler',
    mount: etLife.mount,
    unmount: etLife.unmount,
  };
  window.GmPages.gununMenuleri = {
    name: 'gunun-menuleri',
    path: '/gunun-menuleri',
    mount: gmLife.mount,
    unmount: gmLife.unmount,
  };
})(window, document);
