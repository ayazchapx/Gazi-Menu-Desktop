/**
 * Analiz, QR, geri bildirim, asistan, modüller, wiki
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
  function fmtN(n) {
    try {
      return Number(n || 0).toLocaleString('tr-TR');
    } catch (e) {
      return String(n || 0);
    }
  }
  function fmtTl(n) {
    try {
      return Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch (e) {
      return String(n || '0');
    }
  }
  function shell(title, back, body) {
    return (
      '<div class="gm-pro-raporlar">' +
      L().chrome(title, back) +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto">' +
      body +
      '</div></div>'
    );
  }
  var BODY = 'gm-pro-raporlar-body';
  function life(state, loadFn, extraUnmount) {
    return {
      mount: function (el) {
        state.destroyed = false;
        state.rootEl = el;
        document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
        el.innerHTML = shell(state.title, '#/dashboard', '<p class="font-bold text-slate-500">Yükleniyor…</p>');
        el.addEventListener('click', state.onClick);
        if (L().tickTime) {
          L().tickTime();
          state.tick = window.setInterval(L().tickTime, 1000);
        }
        loadFn();
      },
      unmount: function () {
        state.destroyed = true;
        if (state.rootEl) state.rootEl.removeEventListener('click', state.onClick);
        state.rootEl = null;
        if (state.tick) window.clearInterval(state.tick);
        if (state.charts) {
          state.charts.forEach(function (c) {
            try {
              c.destroy();
            } catch (e) {}
          });
          state.charts = [];
        }
        document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
        if (extraUnmount) extraUnmount();
      },
    };
  }
  function chartOf(id, cfg) {
    var el = document.getElementById(id);
    if (!el || !window.Chart) return null;
    return new window.Chart(el, cfg);
  }

  /* akıllı analiz */
  var aa = { destroyed: false, rootEl: null, tick: null, title: 'AKILLI ANALİZ', data: null, charts: [] };
  function aaPost(f) {
    return L().posPost('/islem/akilli-analiz-islem.php', f || {}, 25000);
  }
  function aaPaint() {
    if (!aa.rootEl) return;
    var d = aa.data || {};
    var top = d.top_urunler || [];
    aa.rootEl.innerHTML = shell(
      'AKILLI ANALİZ',
      '#/raporlar',
      '<h1 class="text-3xl font-extrabold text-slate-900 mb-2"><i class="fa-solid fa-wand-magic-sparkles text-indigo-500 mr-2"></i>Akıllı analiz</h1>' +
        '<p class="text-slate-500 text-sm mb-6">Son 1 yıl · ' +
        esc(d.bugun || '') +
        '</p>' +
        '<div class="bg-white rounded-[28px] border-l-4 border-l-indigo-500 p-6 mb-8 grid grid-cols-1 lg:grid-cols-3 gap-6">' +
        '<div><p class="text-xs font-black uppercase text-slate-400">Şu anki yoğunluk</p><p class="text-4xl font-black text-indigo-600">' +
        (d.suanki_yogunluk_yuzde || 0) +
        '%</p><p class="text-sm text-slate-600 mt-3">' +
        esc(d.durum_mesaji || '') +
        '</p></div>' +
        '<div><p class="text-xs font-black uppercase text-slate-400">Zirve saat</p><p class="text-2xl font-black">' +
        esc(d.en_yogun_saat || '-') +
        '</p><p class="text-xs text-slate-400 mt-2">Beklenen sipariş ~' +
        (d.beklenen_toplam || 0) +
        '</p></div>' +
        '<div class="h-[180px]"><canvas id="gm-aa-saat"></canvas></div></div>' +
        '<div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">' +
        '<section class="bg-white rounded-[28px] border p-6"><h2 class="font-black mb-4">Kategori</h2><div class="h-[220px]"><canvas id="gm-aa-kat"></canvas></div></section>' +
        '<section class="bg-white rounded-[28px] border p-6"><h2 class="font-black mb-4">Trend ürünler</h2>' +
        (top.length
          ? '<table class="w-full text-sm"><tbody>' +
            top
              .map(function (u) {
                return (
                  '<tr class="border-t"><td class="py-3 font-bold">' +
                  esc(u.urun_adi) +
                  '</td><td class="py-3 text-right">' +
                  fmtN(u.toplam_adet) +
                  '</td><td class="py-3 text-right font-black">₺' +
                  fmtTl(u.ciro) +
                  '</td><td class="py-3 text-right text-xs text-slate-400">' +
                  (u.pik_saat != null ? String(u.pik_saat).padStart(2, '0') + ':00' : '-') +
                  '</td></tr>'
                );
              })
              .join('') +
            '</tbody></table>'
          : '<p class="text-slate-400 text-sm">Veri yok</p>') +
        '</section></div>'
    );
    aa.charts = [];
    var saat = (d.saatlik || {});
    var c1 = chartOf('gm-aa-saat', {
      type: 'bar',
      data: {
        labels: saat.labels || [],
        datasets: [{ data: saat.data || [], backgroundColor: saat.colors || '#c7d2fe', borderRadius: 6 }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { max: 100 } } },
    });
    if (c1) aa.charts.push(c1);
    var kat = d.kategoriler || {};
    var c2 = chartOf('gm-aa-kat', {
      type: 'doughnut',
      data: {
        labels: kat.labels || [],
        datasets: [{ data: kat.data || [], backgroundColor: ['#6366f1', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4'] }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } },
    });
    if (c2) aa.charts.push(c2);
  }
  function aaLoad() {
    aaPost({ islem: 'liste' }).then(function (d) {
      if (aa.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'Analiz alınamadı', 'error');
        return;
      }
      aa.data = d;
      aaPaint();
    });
  }
  aa.onClick = function () {};
  var aaLife = life(aa, aaLoad);

  /* ziyaretçi */
  var za = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'MENÜ ANALİZİ',
    period: 'aylik',
    start: '',
    end: '',
    data: null,
    charts: [],
  };
  var PERIODS = [
    { id: 'gunluk', l: 'Günlük' },
    { id: 'haftalik', l: 'Haftalık' },
    { id: 'aylik', l: 'Aylık' },
    { id: 'yillik', l: 'Yıllık' },
    { id: 'ozel', l: 'Tarih aralığı' },
  ];
  function zaPost(f) {
    return L().posPost('/islem/menu-ziyaretci-analiz-islem.php', f || {}, 25000);
  }
  function zaPaint() {
    if (!za.rootEl) return;
    var d = za.data || {};
    var o = d.ozet || {};
    var chips = PERIODS.map(function (p) {
      return (
        '<button type="button" data-period="' +
        p.id +
        '" class="px-4 py-2 rounded-xl text-xs font-bold border ' +
        (za.period === p.id ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-white text-slate-500') +
        '">' +
        p.l +
        '</button>'
      );
    }).join('');
    var ranges = o.peak_hour_ranges || [];
    var dow = o.day_of_week || [];
    za.rootEl.innerHTML = shell(
      'MENÜ ANALİZİ',
      '#/raporlar',
      '<h1 class="text-3xl font-black text-slate-900 mb-1">Menü <span class="text-indigo-600">ziyaretçi analizi</span></h1>' +
        '<p class="text-sm text-slate-500 mb-6">' +
        esc(o.period_label || d.period_label || '') +
        '</p>' +
        '<div class="bg-white border rounded-3xl p-4 mb-6"><div class="flex flex-wrap gap-2 mb-3">' +
        chips +
        '</div>' +
        (za.period === 'ozel'
          ? '<div class="grid grid-cols-1 md:grid-cols-3 gap-3"><input type="date" id="gm-za-start" class="px-3 py-2 rounded-xl border" value="' +
            esc(za.start || d.start_date || '') +
            '"><input type="date" id="gm-za-end" class="px-3 py-2 rounded-xl border" value="' +
            esc(za.end || d.end_date || '') +
            '"><button type="button" data-uygula class="bg-indigo-600 text-white rounded-xl font-bold text-sm">Uygula</button></div>'
          : '') +
        '</div>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">' +
        [
          ['Benzersiz ziyaretçi', o.unique_visitors, 'text-cyan-600'],
          ['Sayfa görüntüleme', o.page_views, 'text-slate-800'],
          ['Ürün detayı', o.product_views, 'text-indigo-600'],
          ['Sepete ekleme', o.add_to_cart, 'text-emerald-600'],
        ]
          .map(function (c) {
            return (
              '<div class="bg-white rounded-[28px] border p-6"><p class="text-[10px] font-black uppercase text-slate-400">' +
              c[0] +
              '</p><p class="text-2xl font-black ' +
              c[2] +
              '">' +
              fmtN(c[1]) +
              '</p></div>'
            );
          })
          .join('') +
        '</div>' +
        '<div class="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">' +
        '<section class="bg-white rounded-[28px] border p-6 lg:col-span-2"><h2 class="font-black mb-4">Ziyaretçi trendi</h2><div class="h-[220px]"><canvas id="gm-za-trend"></canvas></div></section>' +
        '<section class="bg-white rounded-[28px] border p-6"><h2 class="font-black mb-3">Zirve saat</h2><p class="text-sm font-black text-indigo-800 mb-4">' +
        esc(o.peak_hour_label || '-') +
        '</p>' +
        ranges
          .map(function (r, i) {
            return (
              '<div class="flex justify-between p-2.5 rounded-xl mb-2 ' +
              (i === 0 ? 'bg-rose-50' : 'bg-slate-50') +
              '"><span class="text-xs font-bold">' +
              esc(r.label || '') +
              '</span><span class="text-xs font-black">' +
              fmtN(r.ziyaretci) +
              '</span></div>'
            );
          })
          .join('') +
        '</section></div>' +
        (dow.length
          ? '<section class="bg-white rounded-[28px] border p-6 mb-8"><h2 class="font-black mb-4">Haftanın günü</h2><div class="grid grid-cols-2 sm:grid-cols-7 gap-3">' +
            dow
              .map(function (x) {
                return (
                  '<div class="text-center p-4 rounded-2xl bg-slate-50"><p class="text-[10px] font-black uppercase text-slate-400">' +
                  esc(x.gun || '') +
                  '</p><p class="text-xl font-black text-violet-600">' +
                  fmtN(x.ziyaretci) +
                  '</p></div>'
                );
              })
              .join('') +
            '</div></section>'
          : '')
    );
    za.charts = [];
    var ch = d.chart || {};
    var c = chartOf('gm-za-trend', {
      type: 'line',
      data: {
        labels: ch.labels || [],
        datasets: [
          { label: 'Ziyaretçi', data: ch.ziyaretci || [], borderColor: '#6366f1', tension: 0.3, fill: false },
          { label: 'Sayfa', data: ch.sayfa || [], borderColor: '#22d3ee', tension: 0.3, fill: false },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false },
    });
    if (c) za.charts.push(c);
  }
  function zaLoad() {
    zaPost({ islem: 'liste', period: za.period, start_date: za.start, end_date: za.end }).then(function (d) {
      if (za.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'Analiz alınamadı', 'error');
        return;
      }
      za.data = d;
      zaPaint();
    });
  }
  za.onClick = function (e) {
    var p = e.target.closest('[data-period]');
    if (p) {
      za.period = p.getAttribute('data-period');
      zaLoad();
      return;
    }
    if (e.target.closest('[data-uygula]')) {
      var s = document.getElementById('gm-za-start');
      var en = document.getElementById('gm-za-end');
      za.start = s ? s.value : '';
      za.end = en ? en.value : '';
      zaLoad();
    }
  };
  var zaLife = life(za, zaLoad);

  /* QR */
  var qr = { destroyed: false, rootEl: null, tick: null, title: 'QR YAZDIR', data: null };
  function qrPost(f) {
    return L().posPost('/islem/qr-yazdir-islem.php', f || {}, 20000);
  }
  function qrPaint() {
    if (!qr.rootEl) return;
    var d = qr.data || {};
    var bolumler = d.bolumler || [];
    var cards = bolumler
      .map(function (b) {
        var masalar = b.masalar || [];
        return (
          '<section class="mb-8"><h2 class="text-sm font-black uppercase text-indigo-500 mb-4">' +
          esc(b.kat_adi || 'Masalar') +
          ' · ' +
          masalar.length +
          '</h2><div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">' +
          masalar
            .map(function (m) {
              return (
                '<article class="bg-white rounded-[32px] border p-6 text-center qr-print-card">' +
                '<p class="text-[10px] font-black text-slate-300 uppercase tracking-widest">' +
                esc(d.isletme_adi || '') +
                '</p>' +
                '<p class="font-black text-slate-800 mt-2">' +
                esc(m.masa_adi) +
                '</p>' +
                '<canvas data-qr="' +
                esc(m.qr_url || '') +
                '" class="mx-auto my-4"></canvas>' +
                '<p class="text-[10px] text-slate-400 break-all">' +
                esc(d.site_url || '') +
                '</p></article>'
              );
            })
            .join('') +
          '</div></section>'
        );
      })
      .join('');
    qr.rootEl.innerHTML = shell(
      'QR YAZDIR',
      '#/dashboard',
      '<div class="flex justify-between gap-4 mb-6 print:hidden"><div><h1 class="text-2xl font-black text-slate-800">QR yazdır</h1><p class="text-sm text-slate-500">' +
        esc(d.site_url || '') +
        '</p></div>' +
        '<button type="button" data-print class="bg-slate-900 text-white px-5 py-3 rounded-2xl font-black text-sm">Yazdır</button></div>' +
        (cards || '<p class="font-bold text-slate-400">Masa yok. Önce kat/masa tanımlayın.</p>')
    );
    qr.rootEl.querySelectorAll('canvas[data-qr]').forEach(function (cv) {
      var val = cv.getAttribute('data-qr') || '';
      if (!val || !window.QRious) return;
      try {
        new window.QRious({ element: cv, value: val, size: 180 });
      } catch (e) {}
    });
  }
  function qrLoad() {
    qrPost({ islem: 'liste' }).then(function (d) {
      if (qr.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'QR listesi alınamadı', 'error');
        return;
      }
      qr.data = d;
      qrPaint();
    });
  }
  qr.onClick = function (e) {
    if (e.target.closest('[data-print]')) window.print();
  };
  var qrLife = life(qr, qrLoad);

  /* geri bildirim */
  var gb = { destroyed: false, rootEl: null, tick: null, title: 'GERİ BİLDİRİM', tip: '', data: null };
  var TIPS = [
    { id: '', l: 'Tümü' },
    { id: 'garson', l: 'Garson' },
    { id: 'isletme', l: 'İşletme' },
    { id: 'oneri', l: 'Öneri' },
    { id: 'istek', l: 'İstek' },
    { id: 'sikayet', l: 'Şikayet' },
  ];
  function gbPost(f) {
    return L().posPost('/islem/menu-geri-bildirim-islem.php', f || {}, 20000);
  }
  function gbPaint() {
    if (!gb.rootEl) return;
    var d = gb.data || {};
    var rows = d.liste || [];
    gb.rootEl.innerHTML = shell(
      'GERİ BİLDİRİM',
      '#/dashboard',
      '<div class="flex flex-col sm:flex-row justify-between gap-4 mb-6"><div><h1 class="text-2xl font-black">Menü geri bildirim</h1><p class="text-sm text-slate-500">' +
        (d.okunmamis || 0) +
        ' okunmamış · ' +
        (d.toplam || 0) +
        ' toplam</p></div>' +
        '<div class="flex gap-2">' +
        (d.owner_can_edit
          ? '<button type="button" data-modul="' +
            (d.modul_aktif ? '0' : '1') +
            '" class="px-4 py-2 rounded-xl border text-xs font-bold">' +
            (d.modul_aktif ? 'Modül açık' : 'Modül kapalı') +
            '</button>'
          : '') +
        '<button type="button" data-tum class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black">Tümünü oku</button></div></div>' +
        '<div class="flex flex-wrap gap-2 mb-6">' +
        TIPS.map(function (t) {
          return (
            '<button type="button" data-tip="' +
            t.id +
            '" class="px-3 py-1.5 rounded-xl text-xs font-bold border ' +
            (gb.tip === t.id ? 'bg-indigo-50 text-indigo-700' : 'bg-white text-slate-500') +
            '">' +
            t.l +
            (d.tip_say && t.id && d.tip_say[t.id] ? ' (' + d.tip_say[t.id] + ')' : '') +
            '</button>'
          );
        }).join('') +
        '</div>' +
        (rows.length
          ? rows
              .map(function (r) {
                var ok = Number(r.okundu) === 1;
                return (
                  '<article class="bg-white rounded-[28px] border p-5 mb-3 ' +
                  (ok ? 'opacity-70' : '') +
                  '"><div class="flex justify-between gap-3"><div><p class="text-[10px] font-black uppercase text-indigo-500">' +
                  esc(r.tip || '') +
                  '</p><p class="font-bold text-slate-800 mt-1">' +
                  esc(r.mesaj || r.icerik || '') +
                  '</p><p class="text-xs text-slate-400 mt-2">' +
                  esc(r.masa_adi || '') +
                  (r.garson_adi ? ' · ' + esc(r.garson_adi) : '') +
                  ' · ' +
                  esc(r.tarih || '') +
                  '</p></div>' +
                  (ok
                    ? ''
                    : '<button type="button" data-ok="' +
                      esc(String(r.id)) +
                      '" class="self-start px-3 py-2 rounded-xl bg-indigo-50 text-indigo-600 text-xs font-black">Okundu</button>') +
                  '</div></article>'
                );
              })
              .join('')
          : '<div class="p-12 text-center bg-white rounded-[32px] border text-slate-400 font-bold">Kayıt yok</div>')
    );
  }
  function gbLoad() {
    gbPost({ islem: 'liste', tip: gb.tip }).then(function (d) {
      if (gb.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'Alınamadı', 'error');
        return;
      }
      gb.data = d;
      gbPaint();
    });
  }
  gb.onClick = function (e) {
    var t = e.target.closest('[data-tip]');
    if (t) {
      gb.tip = t.getAttribute('data-tip') || '';
      gbLoad();
      return;
    }
    if (e.target.closest('[data-tum]')) {
      gbPost({ islem: 'tumunu_oku' }).then(function () {
        gbLoad();
      });
      return;
    }
    var ok = e.target.closest('[data-ok]');
    if (ok) {
      gbPost({ islem: 'okundu', id: ok.getAttribute('data-ok') }).then(function () {
        gbLoad();
      });
      return;
    }
    var mod = e.target.closest('[data-modul]');
    if (mod) {
      gbPost({ islem: 'modul_kaydet', menu_geri_bildirim_aktif: mod.getAttribute('data-modul') }).then(function () {
        gbLoad();
      });
    }
  };
  var gbLife = life(gb, gbLoad);

  /* asistan */
  var as = { destroyed: false, rootEl: null, tick: null, title: 'MENÜ ASİSTANI', data: null };
  var CHIP_AKS = [
    { v: 'yiyecek', l: 'Yiyecek' },
    { v: 'icecek', l: 'İçecek' },
    { v: 'bestseller', l: 'Çok satan' },
    { v: 'oncelik', l: 'Öncelik' },
    { v: 'mod_iccek', l: 'Moda göre içecek' },
    { v: 'malzeme', l: 'Malzeme ara' },
    { v: 'ozel_kategori', l: 'Özel kategori' },
    { v: 'urun_listesi', l: 'Sabit liste' },
  ];
  function asPost(f) {
    return L().posPost('/islem/menu-asistan-islem.php', f || {}, 20000);
  }
  function asUrunOpts(selId) {
    return (
      '<option value="">Ürün seç</option>' +
      ((as.data && as.data.urunler) || [])
        .map(function (u) {
          return (
            '<option value="' +
            esc(String(u.id)) +
            '"' +
            (String(selId) === String(u.id) ? ' selected' : '') +
            '>' +
            esc(u.urun_adi) +
            '</option>'
          );
        })
        .join('')
    );
  }
  function asUrunChecks(name, selected, filterKat) {
    var sel = {};
    (selected || []).forEach(function (id) {
      sel[String(id)] = true;
    });
    return (
      '<div class="max-h-36 overflow-y-auto border rounded-xl p-2 flex flex-wrap gap-1.5">' +
      ((as.data && as.data.urunler) || [])
        .filter(function (u) {
          return !filterKat || String(u.kategori_id) === String(filterKat);
        })
        .map(function (u) {
          return (
            '<label class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold ' +
            (sel[String(u.id)] ? 'bg-indigo-50 border-indigo-300 text-indigo-800' : 'bg-white border-slate-200') +
            '"><input type="checkbox" ' +
            name +
            ' value="' +
            esc(String(u.id)) +
            '"' +
            (sel[String(u.id)] ? ' checked' : '') +
            '> ' +
            esc(u.urun_adi) +
            '</label>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  function asModsHtml() {
    var mods = (as.data && as.data.mods && as.data.mods.length) ? as.data.mods : [{ etiket: '', aciklama: '', bot_mesaj: '', urun_ids: [] }];
    return (
      '<div class="bg-white rounded-[32px] border p-6"><div class="flex justify-between mb-3"><h3 class="font-black">Moda göre içecek</h3><button type="button" data-add-mod class="text-xs font-black text-indigo-600">+ Ekle</button></div>' +
      mods
        .map(function (m, i) {
          return (
            '<div class="p-3 rounded-xl bg-slate-50 border mb-3" data-mod-row>' +
            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">' +
            '<input data-mod-etiket class="px-3 py-2 rounded-lg border text-sm font-bold" placeholder="Mod adı" value="' +
            esc(m.etiket || '') +
            '"><input data-mod-aciklama class="px-3 py-2 rounded-lg border text-sm" placeholder="Açıklama" value="' +
            esc(m.aciklama || '') +
            '"><input data-mod-bot class="px-3 py-2 rounded-lg border text-sm" placeholder="Bot mesajı" value="' +
            esc(m.bot_mesaj || '') +
            '"></div>' +
            asUrunChecks('data-mod-urun', m.urun_ids || []) +
            '<button type="button" data-del-mod class="mt-2 text-xs font-bold text-rose-500">Kaldır</button></div>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  function asVitrinHtml() {
    var kats = (as.data && as.data.kategoriler) || [];
    var gost = (as.data && as.data.kat_gosterim) || {};
    var vitrin = (as.data && as.data.kat_vitrin) || {};
    return (
      '<div class="bg-white rounded-[32px] border p-6"><h3 class="font-black mb-1">Kategori tipleri ve vitrin</h3><p class="text-xs text-slate-500 mb-4">Gösterim: tüm kategori veya yalnız seçtiğiniz vitrin ürünleri.</p>' +
      kats
        .map(function (k) {
          var g = gost[k.id] || gost[String(k.id)] || 'tumu';
          return (
            '<div class="p-3 rounded-xl border bg-slate-50/80 mb-3" data-vitrin-kat="' +
            esc(String(k.id)) +
            '"><div class="flex justify-between gap-2 items-center mb-2"><span class="text-sm font-bold">' +
            esc(k.kategori_adi) +
            '</span></div>' +
            '<select data-kat-gosterim class="w-full mb-2 px-3 py-2 rounded-xl border text-xs font-bold">' +
            '<option value="tumu"' +
            (g !== 'vitrin' ? ' selected' : '') +
            '>Tüm ürünleri göster</option>' +
            '<option value="vitrin"' +
            (g === 'vitrin' ? ' selected' : '') +
            '>Sadece vitrin ürünleri</option></select>' +
            '<div class="' +
            (g === 'vitrin' ? '' : 'hidden') +
            '" data-vitrin-wrap>' +
            asUrunChecks('data-vitrin-urun', vitrin[k.id] || vitrin[String(k.id)] || [], k.id) +
            '</div></div>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  function asMalzemeHtml() {
    var recete = (as.data && as.data.recete_malzemeler) || [];
    var secili = {};
    ((as.data && as.data.malzemeler) || []).forEach(function (ad) {
      secili[String(ad).toLowerCase()] = true;
    });
    if (!recete.length) {
      return (
        '<div class="bg-white rounded-[32px] border p-6"><h3 class="font-black mb-2">Malzeme ara</h3>' +
        '<p class="text-sm text-slate-500">Henüz reçetede malzeme yok. <a href="#/urun-recete" class="font-bold text-indigo-600 underline">Ürün reçetelerine</a> kalem ekleyin.</p></div>'
      );
    }
    return (
      '<div class="bg-white rounded-[32px] border p-6"><h3 class="font-black mb-1">Malzeme ara</h3><p class="text-xs text-slate-500 mb-3">Yalnız reçetelerinizdeki malzemelerden seçin.</p>' +
      '<div class="flex flex-wrap gap-1.5">' +
      recete
        .map(function (ad) {
          var on = !!secili[String(ad).toLowerCase()];
          return (
            '<label class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold ' +
            (on ? 'bg-indigo-50 border-indigo-300 text-indigo-900' : 'bg-white border-slate-200') +
            '"><input type="checkbox" data-malzeme value="' +
            esc(ad) +
            '"' +
            (on ? ' checked' : '') +
            '> ' +
            esc(ad) +
            '</label>'
          );
        })
        .join('') +
      '</div></div>'
    );
  }
  function asPaint() {
    if (!as.rootEl) return;
    var d = as.data || {};
    var a = d.ayar || {};
    var kats = d.kategoriler || [];
    var oncelik = d.oncelik && d.oncelik.length ? d.oncelik : [{ urun_id: '', etiket: 'Şefin önerisi' }];
    var sabit = d.sabit && d.sabit.length ? d.sabit : [''];
    var chips = d.chips && d.chips.length ? d.chips : [{ etiket: '', emoji: '', aksiyon: 'yiyecek', aktif: 1 }];
    as.rootEl.innerHTML = shell(
      'MENÜ ASİSTANI',
      '#/dashboard',
      '<h1 class="text-2xl font-black mb-6">Menü asistanı</h1>' +
        '<form id="gm-as-form" class="space-y-6 max-w-2xl">' +
        '<div class="bg-white rounded-[32px] border p-6 space-y-4">' +
        '<label class="flex items-center gap-2 font-bold"><input type="checkbox" name="aktif" value="1"' +
        (Number(a.aktif) === 1 ? ' checked' : '') +
        '> Aktif</label>' +
        '<label class="block text-xs font-black uppercase text-slate-400">Karşılama mesajı<textarea name="mesaj_karsilama" rows="2" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        esc(a.mesaj_karsilama || '') +
        '</textarea></label>' +
        '<div class="grid grid-cols-2 gap-3"><label class="block text-xs font-black uppercase text-slate-400">Çok satan gün<select name="bestseller_gun" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        [7, 14, 30, 90]
          .map(function (n) {
            return (
              '<option value="' +
              n +
              '"' +
              (Number(a.bestseller_gun) === n ? ' selected' : '') +
              '>Son ' +
              n +
              ' gün</option>'
            );
          })
          .join('') +
        '</select></label>' +
        '<label class="block text-xs font-black uppercase text-slate-400">Kaynak<select name="bestseller_kaynak" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        '<option value="otomatik"' +
        ((a.bestseller_kaynak || 'otomatik') === 'otomatik' ? ' selected' : '') +
        '>Otomatik</option>' +
        '<option value="manuel"' +
        (a.bestseller_kaynak === 'manuel' ? ' selected' : '') +
        '>Manuel</option></select></label></div>' +
        '<p class="text-xs font-black uppercase text-slate-400">Kategori tipi</p>' +
        kats
          .map(function (k) {
            return (
              '<label class="flex items-center justify-between gap-3 text-sm py-1"><span>' +
              esc(k.kategori_adi) +
              '</span><select data-kat="' +
              esc(String(k.id)) +
              '" class="px-3 py-2 rounded-xl border text-xs font-bold">' +
              ['yiyecek', 'icecek', 'diger']
                .map(function (t) {
                  return '<option value="' + t + '"' + ((k.tip || 'diger') === t ? ' selected' : '') + '>' + t + '</option>';
                })
                .join('') +
              '</select></label>'
            );
          })
          .join('') +
        '</div>' +
        '<div class="bg-white rounded-[32px] border p-6"><div class="flex justify-between mb-3"><h3 class="font-black">Şefin önerisi</h3><button type="button" data-add-oncelik class="text-xs font-black text-indigo-600">+ Ekle</button></div>' +
        oncelik
          .map(function (row, i) {
            return (
              '<div class="flex gap-2 mb-2" data-oncelik-row><select data-oncelik-urun class="flex-1 px-3 py-2 rounded-xl border text-sm">' +
              asUrunOpts(row.urun_id) +
              '</select><input data-oncelik-etiket class="w-36 px-3 py-2 rounded-xl border text-sm" value="' +
              esc(row.etiket || 'Şefin önerisi') +
              '"><button type="button" data-del-oncelik class="w-9 rounded-xl bg-rose-50 text-rose-500">×</button></div>'
            );
          })
          .join('') +
        '</div>' +
        '<div class="bg-white rounded-[32px] border p-6"><div class="flex justify-between mb-3"><h3 class="font-black">Sabit ürünler</h3><button type="button" data-add-sabit class="text-xs font-black text-indigo-600">+ Ekle</button></div>' +
        sabit
          .map(function (id) {
            return (
              '<div class="flex gap-2 mb-2" data-sabit-row><select data-sabit-urun class="flex-1 px-3 py-2 rounded-xl border text-sm">' +
              asUrunOpts(id) +
              '</select><button type="button" data-del-sabit class="w-9 rounded-xl bg-rose-50 text-rose-500">×</button></div>'
            );
          })
          .join('') +
        '</div>' +
        '<div class="bg-white rounded-[32px] border p-6"><div class="flex justify-between mb-3"><h3 class="font-black">Hızlı chip’ler</h3><button type="button" data-add-chip class="text-xs font-black text-indigo-600">+ Ekle</button></div>' +
        chips
          .map(function (c) {
            return (
              '<div class="grid grid-cols-12 gap-2 mb-2 items-center" data-chip-row>' +
              '<input data-chip-etiket class="col-span-4 px-3 py-2 rounded-xl border text-sm" placeholder="Etiket" value="' +
              esc(c.etiket || '') +
              '"><input data-chip-emoji class="col-span-2 px-3 py-2 rounded-xl border text-sm" placeholder="Emoji" value="' +
              esc(c.emoji || '') +
              '"><select data-chip-aksiyon class="col-span-3 px-3 py-2 rounded-xl border text-xs">' +
              CHIP_AKS.map(function (x) {
                return (
                  '<option value="' +
                  x.v +
                  '"' +
                  ((c.aksiyon || 'yiyecek') === x.v ? ' selected' : '') +
                  '>' +
                  x.l +
                  '</option>'
                );
              }).join('') +
              '</select><label class="col-span-2 text-xs font-bold flex items-center gap-1"><input type="checkbox" data-chip-aktif' +
              (Number(c.aktif) !== 0 ? ' checked' : '') +
              '> Aktif</label><button type="button" data-del-chip class="col-span-1 w-9 h-9 rounded-xl bg-rose-50 text-rose-500">×</button></div>'
            );
          })
          .join('') +
        '</div>' +
        asModsHtml() +
        asVitrinHtml() +
        asMalzemeHtml() +
        '<button type="submit" class="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase">Kaydet</button></form>'
    );
    var form = as.rootEl.querySelector('#gm-as-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(form);
        var kat = {};
        form.querySelectorAll('[data-kat]').forEach(function (sel) {
          kat[sel.getAttribute('data-kat')] = sel.value;
        });
        var oncelikOut = [];
        form.querySelectorAll('[data-oncelik-row]').forEach(function (row) {
          var uid = row.querySelector('[data-oncelik-urun]');
          var et = row.querySelector('[data-oncelik-etiket]');
          if (uid && uid.value) oncelikOut.push({ urun_id: uid.value, etiket: (et && et.value) || 'Şefin önerisi' });
        });
        var sabitOut = [];
        form.querySelectorAll('[data-sabit-urun]').forEach(function (sel) {
          if (sel.value) sabitOut.push(sel.value);
        });
        var chipsOut = [];
        form.querySelectorAll('[data-chip-row]').forEach(function (row) {
          var etiket = row.querySelector('[data-chip-etiket]');
          if (!etiket || !etiket.value.trim()) return;
          var aks = row.querySelector('[data-chip-aksiyon]');
          var emo = row.querySelector('[data-chip-emoji]');
          var akt = row.querySelector('[data-chip-aktif]');
          chipsOut.push({
            etiket: etiket.value.trim(),
            emoji: emo ? emo.value : '',
            aksiyon: aks ? aks.value : 'yiyecek',
            aktif: akt && akt.checked ? 1 : 0,
          });
        });
        var modsOut = [];
        form.querySelectorAll('[data-mod-row]').forEach(function (row) {
          var et = row.querySelector('[data-mod-etiket]');
          if (!et || !et.value.trim()) return;
          var ac = row.querySelector('[data-mod-aciklama]');
          var bot = row.querySelector('[data-mod-bot]');
          var uids = [];
          row.querySelectorAll('[data-mod-urun]:checked').forEach(function (c) {
            uids.push(c.value);
          });
          modsOut.push({
            etiket: et.value.trim(),
            aciklama: ac ? ac.value : '',
            bot_mesaj: bot ? bot.value : '',
            urun_ids: uids,
          });
        });
        var malzemeOut = [];
        form.querySelectorAll('[data-malzeme]:checked').forEach(function (c) {
          malzemeOut.push(c.value);
        });
        var katGost = {};
        var katVit = {};
        form.querySelectorAll('[data-vitrin-kat]').forEach(function (box) {
          var kid = box.getAttribute('data-vitrin-kat');
          var gsel = box.querySelector('[data-kat-gosterim]');
          katGost[kid] = gsel ? gsel.value : 'tumu';
          var uids = [];
          box.querySelectorAll('[data-vitrin-urun]:checked').forEach(function (c) {
            uids.push(c.value);
          });
          katVit[kid] = uids;
        });
        asPost({
          islem: 'kaydet',
          aktif: form.querySelector('[name="aktif"]').checked ? '1' : '0',
          mesaj_karsilama: fd.get('mesaj_karsilama') || '',
          bestseller_gun: fd.get('bestseller_gun') || '30',
          bestseller_kaynak: fd.get('bestseller_kaynak') || 'otomatik',
          kat_tip: JSON.stringify(kat),
          oncelik: JSON.stringify(oncelikOut),
          sabit: JSON.stringify(sabitOut),
          chips: JSON.stringify(chipsOut),
          mods: JSON.stringify(modsOut),
          malzemeler: JSON.stringify(malzemeOut),
          kat_gosterim: JSON.stringify(katGost),
          kat_vitrin: JSON.stringify(katVit),
        }).then(function (r) {
          if (!r || r.ok === false) toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
          else {
            toast('Kaydedildi', 'success');
            asLoad();
          }
        });
      });
      form.querySelectorAll('[data-kat-gosterim]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var wrap = sel.closest('[data-vitrin-kat]');
          var box = wrap && wrap.querySelector('[data-vitrin-wrap]');
          if (box) box.classList.toggle('hidden', sel.value !== 'vitrin');
        });
      });
    }
  }
  function asLoad() {
    asPost({ islem: 'liste' }).then(function (d) {
      if (as.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'Alınamadı', 'error');
        return;
      }
      as.data = d;
      asPaint();
    });
  }
  as.onClick = function (e) {
    if (!as.data) return;
    if (as.rootEl) {
      var oncelikSnap = [];
      as.rootEl.querySelectorAll('[data-oncelik-row]').forEach(function (row) {
        var uid = row.querySelector('[data-oncelik-urun]');
        var et = row.querySelector('[data-oncelik-etiket]');
        oncelikSnap.push({ urun_id: uid ? uid.value : '', etiket: et ? et.value : 'Şefin önerisi' });
      });
      var sabitSnap = [];
      as.rootEl.querySelectorAll('[data-sabit-urun]').forEach(function (sel) {
        sabitSnap.push(sel.value);
      });
      var chipSnap = [];
      as.rootEl.querySelectorAll('[data-chip-row]').forEach(function (row) {
        var etiket = row.querySelector('[data-chip-etiket]');
        var aks = row.querySelector('[data-chip-aksiyon]');
        var emo = row.querySelector('[data-chip-emoji]');
        var akt = row.querySelector('[data-chip-aktif]');
        chipSnap.push({
          etiket: etiket ? etiket.value : '',
          emoji: emo ? emo.value : '',
          aksiyon: aks ? aks.value : 'yiyecek',
          aktif: akt && akt.checked ? 1 : 0,
        });
      });
      as.data.oncelik = oncelikSnap;
      as.data.sabit = sabitSnap;
      as.data.chips = chipSnap;
      var modsSnap = [];
      as.rootEl.querySelectorAll('[data-mod-row]').forEach(function (row) {
        var et = row.querySelector('[data-mod-etiket]');
        var ac = row.querySelector('[data-mod-aciklama]');
        var bot = row.querySelector('[data-mod-bot]');
        var uids = [];
        row.querySelectorAll('[data-mod-urun]:checked').forEach(function (c) {
          uids.push(c.value);
        });
        modsSnap.push({
          etiket: et ? et.value : '',
          aciklama: ac ? ac.value : '',
          bot_mesaj: bot ? bot.value : '',
          urun_ids: uids,
        });
      });
      as.data.mods = modsSnap;
      var malz = [];
      as.rootEl.querySelectorAll('[data-malzeme]:checked').forEach(function (c) {
        malz.push(c.value);
      });
      as.data.malzemeler = malz;
      var gost = {};
      var vit = {};
      as.rootEl.querySelectorAll('[data-vitrin-kat]').forEach(function (box) {
        var kid = box.getAttribute('data-vitrin-kat');
        var gsel = box.querySelector('[data-kat-gosterim]');
        gost[kid] = gsel ? gsel.value : 'tumu';
        var uids = [];
        box.querySelectorAll('[data-vitrin-urun]:checked').forEach(function (c) {
          uids.push(c.value);
        });
        vit[kid] = uids;
      });
      as.data.kat_gosterim = gost;
      as.data.kat_vitrin = vit;
    }
    if (e.target.closest('[data-add-oncelik]')) {
      as.data.oncelik = (as.data.oncelik || []).concat([{ urun_id: '', etiket: 'Şefin önerisi' }]);
      asPaint();
      return;
    }
    if (e.target.closest('[data-add-sabit]')) {
      as.data.sabit = (as.data.sabit || []).concat(['']);
      asPaint();
      return;
    }
    if (e.target.closest('[data-add-chip]')) {
      as.data.chips = (as.data.chips || []).concat([{ etiket: '', emoji: '', aksiyon: 'yiyecek', aktif: 1 }]);
      asPaint();
      return;
    }
    if (e.target.closest('[data-add-mod]')) {
      as.data.mods = (as.data.mods || []).concat([{ etiket: '', aciklama: '', bot_mesaj: '', urun_ids: [] }]);
      asPaint();
      return;
    }
    var dOn = e.target.closest('[data-del-oncelik]');
    if (dOn) {
      var rows = as.rootEl.querySelectorAll('[data-oncelik-row]');
      var idx = Array.prototype.indexOf.call(rows, dOn.closest('[data-oncelik-row]'));
      as.data.oncelik = (as.data.oncelik || []).filter(function (_, i) {
        return i !== idx;
      });
      asPaint();
      return;
    }
    var dSa = e.target.closest('[data-del-sabit]');
    if (dSa) {
      var srows = as.rootEl.querySelectorAll('[data-sabit-row]');
      var si = Array.prototype.indexOf.call(srows, dSa.closest('[data-sabit-row]'));
      as.data.sabit = (as.data.sabit || []).filter(function (_, i) {
        return i !== si;
      });
      asPaint();
      return;
    }
    var dCh = e.target.closest('[data-del-chip]');
    if (dCh) {
      var crows = as.rootEl.querySelectorAll('[data-chip-row]');
      var ci = Array.prototype.indexOf.call(crows, dCh.closest('[data-chip-row]'));
      as.data.chips = (as.data.chips || []).filter(function (_, i) {
        return i !== ci;
      });
      asPaint();
      return;
    }
    var dMo = e.target.closest('[data-del-mod]');
    if (dMo) {
      var mrows = as.rootEl.querySelectorAll('[data-mod-row]');
      var mi = Array.prototype.indexOf.call(mrows, dMo.closest('[data-mod-row]'));
      as.data.mods = (as.data.mods || []).filter(function (_, i) {
        return i !== mi;
      });
      asPaint();
    }
  };
  var asLife = life(as, asLoad);

  /* modüller */
  var mo = { destroyed: false, rootEl: null, tick: null, title: 'MODÜLLER', data: null };
  function moPost(f) {
    return L().posPost('/islem/modul-islem.php', f || {}, 20000);
  }
  function moPaint() {
    if (!mo.rootEl) return;
    var d = mo.data || {};
    var defs = d.definitions || {};
    var groups = d.groups || {};
    var owner = d.owner || {};
    var byGroup = {};
    Object.keys(defs).forEach(function (key) {
      var meta = defs[key] || {};
      var control = meta.control || 'owner';
      var grantedAdmin =
        d.admin &&
        (d.admin[key] === 1 || d.admin[key] === '1' || d.admin[key] === true);
      var ownerToggle = !!meta.owner_toggle && control === 'admin' && grantedAdmin;
      if (!ownerToggle && (control !== 'owner' || meta.store)) return;
      var g = meta.group || 'sistem';
      if (!byGroup[g]) byGroup[g] = [];
      byGroup[g].push({ key: key, meta: meta, ownerToggle: ownerToggle });
    });
    var sections = Object.keys(groups)
      .map(function (gk) {
        var items = byGroup[gk] || [];
        if (!items.length) return '';
        return (
          '<section class="bg-white rounded-[28px] border p-6 mb-5"><h2 class="text-sm font-black uppercase mb-4">' +
          esc(groups[gk]) +
          '</h2><div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">' +
          items
            .map(function (it) {
              var raw = owner[it.key];
              var on = it.ownerToggle
                ? raw == null || raw === ''
                  ? true
                  : !emptyOwner(raw)
                : !emptyOwner(raw);
              return (
                '<label class="flex items-center justify-between gap-3 p-4 rounded-2xl border cursor-pointer">' +
                '<span class="min-w-0"><span class="font-bold text-sm block">' +
                esc(it.meta.label || it.key) +
                '</span><span class="text-[11px] text-slate-400">' +
                esc(it.key) +
                '</span></span>' +
                '<input type="checkbox" data-mod="' +
                esc(it.key) +
                '"' +
                (on ? ' checked' : '') +
                '></label>'
              );
            })
            .join('') +
          '</div></section>'
        );
      })
      .join('');
    mo.rootEl.innerHTML = shell(
      'MODÜLLER',
      '#/dashboard',
      '<div class="flex justify-between gap-4 mb-6"><div><h1 class="text-2xl font-black">Modül yönetimi</h1><p class="text-sm text-slate-500">' +
        (d.paket ? 'Paket: ' + esc(d.paket) : 'İşletme özellikleri') +
        '</p></div>' +
        '<div class="flex flex-wrap gap-2">' +
        '<a href="#/modul-magazasi" class="px-5 py-3 rounded-2xl bg-violet-50 text-violet-700 font-black text-sm">Modül mağazası</a>' +
        '<button type="button" data-kaydet class="bg-slate-900 text-white px-5 py-3 rounded-2xl font-black text-sm">Kaydet</button></div></div>' +
        sections
    );
  }
  function emptyOwner(v) {
    return !v || v === '0' || v === 0 || v === false;
  }
  function moLoad() {
    moPost({ islem: 'liste' }).then(function (d) {
      if (mo.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'Modüller alınamadı', 'error');
        return;
      }
      mo.data = d;
      moPaint();
    });
  }
  mo.onClick = function (e) {
    if (!e.target.closest('[data-kaydet]') || !mo.rootEl) return;
    var posted = {};
    mo.rootEl.querySelectorAll('[data-mod]').forEach(function (cb) {
      posted[cb.getAttribute('data-mod')] = cb.checked ? 1 : 0;
    });
    moPost({ islem: 'kaydet', modules: JSON.stringify(posted) }).then(function (d) {
      if (!d || d.ok === false) toast((d && d.mesaj) || 'Kaydedilemedi', 'error');
      else {
        toast('Kaydedildi', 'success');
        moLoad();
      }
    });
  };
  var moLife = life(mo, moLoad);

  /* wiki */
  var wi = { destroyed: false, rootEl: null, tick: null, title: 'WİKİ' };
  function wiPaint() {
    if (!wi.rootEl) return;
    wi.rootEl.innerHTML = shell(
      'WİKİ',
      '#/dashboard',
      '<div class="wiki-standalone wiki-native">' +
        '<div class="wiki-read-progress" id="wiki-read-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
        '<span class="wiki-read-progress-bar" id="wiki-read-progress-bar"></span></div>' +
        '<div class="wiki-toc-stick-bar" id="wiki-toc-stick-bar" aria-hidden="true">' +
        '<span class="wiki-toc-stick-label">Konu</span>' +
        '<p class="wiki-toc-stick-title" id="wiki-toc-stick-title">—</p>' +
        '<button type="button" class="wiki-toc-stick-btn" id="wiki-toc-stick-open">Konular</button></div>' +
        '<div class="wiki-page">' +
        '<div class="wiki-layout">' +
        '<section class="wiki-hero">' +
        '<p class="wiki-hero-label">Gazi Menü Panel</p>' +
        '<h1>Size nasıl yardımcı olalım?</h1>' +
        '<p class="wiki-hero-desc">Hiç panel kullanmamış biri için yazıldı: menü yolu, adım adım düğmeler, kelime sözlüğü, sık hatalar ve soru-cevap.</p>' +
        '<div class="wiki-search-wrap"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>' +
        '<input type="search" id="wiki-search" placeholder="Örn: masa, sipariş, kupon, rapor..." autocomplete="off"></div>' +
        '<ul class="wiki-hero-pills" aria-label="Rehber özellikleri">' +
        '<li><i class="fa-solid fa-list-ol" aria-hidden="true"></i> Adım adım</li>' +
        '<li><i class="fa-solid fa-book" aria-hidden="true"></i> Kelime sözlüğü</li>' +
        '<li><i class="fa-solid fa-comments" aria-hidden="true"></i> Sık sorulan sorular</li>' +
        '<li><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Sık hatalar</li></ul>' +
        '<div class="wiki-cats" id="wiki-cats"></div></section>' +
        '<div class="wiki-body"><aside class="wiki-sidebar">' +
        '<details class="wiki-toc-mobile-wrap"><summary>İçindekiler</summary><nav class="wiki-toc-nav" id="wiki-toc-mobile-nav"></nav></details>' +
        '<div class="wiki-toc-desktop"><div class="wiki-toc-head"><span>Konular</span><span class="wiki-toc-pct" id="wiki-toc-pct">0%</span></div>' +
        '<p class="wiki-toc-now" id="wiki-toc-now">Aşağı kaydırın</p>' +
        '<nav class="wiki-toc-nav" id="wiki-toc-desktop-nav"></nav></div></aside>' +
        '<main class="wiki-main"><p id="wiki-search-empty">Aradığınız kelimeyle eşleşen konu bulunamadı. Başka bir kelime deneyin.</p>' +
        '<div id="wiki-content"></div>' +
        '<footer class="wiki-footer">Hâlâ takıldınız mı? <a href="#/destek">Destek talebi açın</a></footer>' +
        '</main></div></div></div>' +
        '<nav class="wiki-scroll-dock" id="wiki-scroll-dock" aria-label="Okuma kontrolleri">' +
        '<div class="wiki-scroll-dock-info"><span class="wiki-scroll-dock-label">Okuduğunuz konu</span>' +
        '<strong class="wiki-scroll-dock-title" id="wiki-scroll-dock-title">—</strong>' +
        '<span class="wiki-scroll-dock-pct" id="wiki-scroll-dock-pct">0%</span></div>' +
        '<div class="wiki-scroll-dock-actions">' +
        '<button type="button" class="wiki-scroll-btn" id="wiki-scroll-prev" title="Önceki konu"><i class="fa-solid fa-chevron-up" aria-hidden="true"></i></button>' +
        '<button type="button" class="wiki-scroll-btn wiki-scroll-btn--top" id="wiki-scroll-top" title="Sayfa başına"><i class="fa-solid fa-arrow-up" aria-hidden="true"></i><span>Yukarı</span></button>' +
        '<button type="button" class="wiki-scroll-btn" id="wiki-scroll-next" title="Sonraki konu"><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button>' +
        '<button type="button" class="wiki-scroll-btn wiki-scroll-btn--toc" id="wiki-scroll-toc" title="İçindekiler"><i class="fa-solid fa-list" aria-hidden="true"></i></button>' +
        '</div></nav>' +
        '<div class="wiki-toc-sheet" id="wiki-toc-sheet" hidden>' +
        '<div class="wiki-toc-sheet-backdrop" id="wiki-toc-sheet-backdrop"></div>' +
        '<div class="wiki-toc-sheet-panel" role="dialog"><header class="wiki-toc-sheet-head"><h2>İçindekiler</h2>' +
        '<button type="button" class="wiki-toc-sheet-close" id="wiki-toc-sheet-close" aria-label="Kapat"><i class="fa-solid fa-xmark"></i></button></header>' +
        '<nav class="wiki-toc-nav" id="wiki-toc-sheet-nav"></nav></div></div></div>'
    );
    var body = wi.rootEl.querySelector('.gm-pro-page-body');
    if (window.GmWikiApp && typeof window.GmWikiApp.mount === 'function') {
      window.GmWikiApp.mount(wi.rootEl, { scrollRoot: body });
    }
  }
  wi.onClick = function () {};
  var wiLife = life(wi, wiPaint, function () {
    if (window.GmWikiApp && typeof window.GmWikiApp.destroy === 'function') window.GmWikiApp.destroy();
  });

  window.GmPages = window.GmPages || {};
  window.GmPages.akilliAnaliz = { name: 'akilli-analiz', path: '/akilli-analiz', mount: aaLife.mount, unmount: aaLife.unmount };
  window.GmPages.menuZiyaretciAnaliz = {
    name: 'menu-ziyaretci-analiz',
    path: '/menu-ziyaretci-analiz',
    mount: zaLife.mount,
    unmount: zaLife.unmount,
  };
  window.GmPages.qrYazdir = { name: 'qr-yazdir', path: '/qr-yazdir', mount: qrLife.mount, unmount: qrLife.unmount };
  window.GmPages.menuGeriBildirimler = {
    name: 'menu-geri-bildirimler',
    path: '/menu-geri-bildirimler',
    mount: gbLife.mount,
    unmount: gbLife.unmount,
  };
  window.GmPages.menuAsistan = { name: 'menu-asistan', path: '/menu-asistan', mount: asLife.mount, unmount: asLife.unmount };
  window.GmPages.moduller = { name: 'moduller', path: '/moduller', mount: moLife.mount, unmount: moLife.unmount };
  window.GmPages.wiki = { name: 'wiki', path: '/wiki', mount: wiLife.mount, unmount: wiLife.unmount };
})(window, document);
