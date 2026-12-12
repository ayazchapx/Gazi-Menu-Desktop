/**
 * Raporlar — Pro Finansal Analiz (rapor_sorgu.php + Chart.js)
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-raporlar-body';
  var PERIODS = [
    { id: 'gunluk', label: 'Bu iş günü' },
    { id: 'dun', label: 'Önceki iş günü' },
    { id: 'haftalik', label: 'Bu Hafta' },
    { id: 'aylik', label: 'Bu Ay' },
    { id: 'yillik', label: 'Bu Yıl' },
    { id: 'ozel', label: 'Tarih aralığı' },
  ];

  var state = {
    destroyed: false,
    period: 'gunluk',
    startDate: '',
    endDate: '',
    salesChart: null,
    popChart: null,
    tickTimer: null,
  };

  function api() {
    return window.GmLocalApi;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function userName() {
    var el = document.getElementById('kd-user-name');
    if (!el) return 'Personel';
    return (
      (el.childNodes[0] && el.childNodes[0].textContent) ||
      el.textContent.replace(/Değiştir/g, '').trim() ||
      'Personel'
    );
  }

  function tickTime() {
    var el = document.getElementById('gmProAyTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function pdfUrl() {
    var base = api().panelUrl('/yazdir/finans-rapor-pdf.php');
    var q =
      '?period=' +
      encodeURIComponent(state.period) +
      '&start_date=' +
      encodeURIComponent(state.startDate || '') +
      '&end_date=' +
      encodeURIComponent(state.endDate || '');
    return base + q;
  }

  function shellHtml() {
    var chips = PERIODS.map(function (p) {
      return (
        '<button type="button" class="filter-chip px-4 py-2 rounded-xl text-xs font-bold' +
        (state.period === p.id ? ' active' : '') +
        '" data-period="' +
        esc(p.id) +
        '">' +
        esc(p.label) +
        '</button>'
      );
    }).join('');

    return (
      '<div class="gm-pro-raporlar" id="gm-rp-root">' +
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'RAPORLAR' }) : '') + '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>PERSONEL</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProAyTime">--:--</div>' +
      '</div></header>' +
      '<main class="main-content print-wrap" id="gm-rp-main">' +
      '<div class="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">' +
      '<div><h1 class="text-3xl font-black text-slate-900 tracking-tight">Finansal <span class="text-indigo-600">Analiz</span></h1>' +
      '<p class="text-slate-500 font-medium text-sm flex items-center gap-2 mt-1">' +
      '<span class="relative flex h-2 w-2"><span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>' +
      '<span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span></span>Gazi Menü Rapor Sistemi.</p></div>' +
      '<div class="flex flex-wrap gap-2 print-hide">' +
      '<a href="#/akilli-analiz" class="bg-white border px-4 py-3 rounded-2xl font-bold text-sm text-slate-700">Akıllı analiz</a>' +
      '<a href="#/menu-ziyaretci-analiz" class="bg-white border px-4 py-3 rounded-2xl font-bold text-sm text-slate-700">Menü analizi</a>' +
      '<a href="#/personel-rapor" class="bg-white border px-4 py-3 rounded-2xl font-bold text-sm text-slate-700">Personel</a>' +
      '<a href="#/personel-mesai" class="bg-white border px-4 py-3 rounded-2xl font-bold text-sm text-slate-700">Giriş / çıkış</a>' +
      '<a id="gm-rp-pdf" href="' +
      esc(pdfUrl()) +
      '" target="_blank" rel="noopener" class="bg-indigo-600 text-white px-6 py-3 rounded-2xl font-bold text-sm hover:bg-indigo-700 flex items-center gap-2 shadow-sm">' +
      '<i class="fa-solid fa-file-pdf"></i> Kapsamlı PDF Rapor</a></div></div>' +
      '<div class="no-print bg-white border border-slate-200 rounded-3xl p-4 md:p-5 mb-8 shadow-sm">' +
      '<div class="flex flex-wrap items-center gap-2 mb-4" id="gm-rp-chips">' +
      chips +
      '</div>' +
      '<div id="gm-rp-ozel" class="' +
      (state.period === 'ozel' ? '' : 'hidden') +
      ' grid grid-cols-1 md:grid-cols-4 gap-3 border-t border-slate-100 pt-4">' +
      '<div><label class="text-xs font-bold text-slate-500 mb-1 block">Başlangıç</label>' +
      '<input type="date" id="gm-rp-start" class="input-pro w-full" value="' +
      esc(state.startDate) +
      '"></div>' +
      '<div><label class="text-xs font-bold text-slate-500 mb-1 block">Bitiş</label>' +
      '<input type="date" id="gm-rp-end" class="input-pro w-full" value="' +
      esc(state.endDate) +
      '"></div>' +
      '<div class="md:col-span-2 flex items-end gap-2">' +
      '<button type="button" id="gm-rp-ozel-uygula" class="bg-indigo-600 text-white px-5 py-3 rounded-xl text-sm font-bold hover:bg-indigo-700">Uygula</button>' +
      '<button type="button" id="gm-rp-bugun" class="bg-slate-100 text-slate-700 px-5 py-3 rounded-xl text-sm font-bold hover:bg-slate-200">Bugüne dön</button>' +
      '</div></div></div>' +
      '<div id="gm-rp-body" class="text-slate-500 font-semibold py-10 text-center">Yükleniyor…</div>' +
      '</main></div>'
    );
  }

  function statsHtml() {
    return (
      '<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-10">' +
      '<div class="stat-card print-card p-6 rounded-[32px] shadow-sm border-l-4 border-l-emerald-500">' +
      '<p class="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1"><span id="stat_period_label">Bugün</span> Net Ciro (Salon + Paket)</p>' +
      '<h3 id="stat_today" class="text-2xl font-black text-slate-800">₺—</h3>' +
      '<p id="stat_ciro_split" class="text-[11px] text-slate-500 font-semibold mt-1"></p>' +
      '<span class="text-emerald-500 text-[10px] font-bold mt-2 inline-block bg-emerald-50 px-2 py-1 rounded-lg">Paket: iptal hariç · Salon: ödenen satırlar</span></div>' +
      '<div class="stat-card print-card p-6 rounded-[32px] shadow-sm border-l-4 border-l-orange-500">' +
      '<p class="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1"><span id="stat_trendyol_period_label">Bugün</span> Trendyol Yemek Ciro</p>' +
      '<h3 id="stat_trendyol" class="text-2xl font-black text-orange-600">₺—</h3>' +
      '<p id="stat_trendyol_hint" class="text-[11px] text-slate-500 font-semibold mt-1"></p>' +
      '<span id="stat_trendyol_ay" class="text-orange-600 text-[10px] font-bold mt-2 inline-block bg-orange-100 px-2 py-1 rounded-lg"></span></div>' +
      '<div class="stat-card print-card p-6 rounded-[32px] shadow-sm">' +
      '<p class="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1">Bu Ay Net (Salon + Paket)</p>' +
      '<h3 id="stat_month" class="text-2xl font-black text-indigo-600">₺—</h3>' +
      '<span class="text-indigo-500 text-[10px] font-bold mt-2 inline-block bg-indigo-50 px-2 py-1 rounded-lg">Takvim ayı toplamı</span></div>' +
      '<div class="stat-card print-card p-6 rounded-[32px] shadow-sm">' +
      '<p class="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1">Seçili Dönem Hacim</p>' +
      '<h3 id="stat_count" class="text-2xl font-black text-slate-800">—</h3>' +
      '<span class="text-slate-500 text-[10px] font-bold mt-2 inline-block bg-slate-50 px-2 py-1 rounded-lg">Salon ürün kalemi · Paket sipariş adedi</span></div>' +
      '<div class="stat-card print-card p-6 rounded-[32px] shadow-sm border-l-4 border-l-slate-700">' +
      '<p class="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1">Kalem / Sipariş Başına Ort.</p>' +
      '<h3 id="stat_avg" class="text-2xl font-black text-slate-800">₺—</h3>' +
      '<span class="text-slate-500 text-[10px] font-bold mt-2 inline-block bg-slate-100 px-2 py-1 rounded-lg">Net ciro ÷ (salon kalemi + paket siparişi)</span></div>' +
      '<div class="stat-card print-card p-6 rounded-[32px] shadow-sm border-l-4 border-l-rose-500">' +
      '<p class="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1"><span id="stat_gider_period_label">Bugün</span> Gider Faturaları</p>' +
      '<h3 id="stat_gider" class="text-2xl font-black text-rose-600">₺—</h3>' +
      '<a href="#/finans-giderler" class="text-rose-500 text-[10px] font-bold mt-2 inline-block bg-rose-50 px-2 py-1 rounded-lg">Faturaları yönet →</a>' +
      '<span id="stat_gider_ay" class="text-rose-500 text-[10px] font-bold mt-2 inline-block bg-rose-50 px-2 py-1 rounded-lg"></span></div>' +
      '<div class="stat-card print-card p-6 rounded-[32px] shadow-sm border-l-4 border-l-violet-600">' +
      '<p class="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1"><span id="stat_net_period_label">Bugün</span> Net Kâr</p>' +
      '<h3 id="stat_net_kar" class="text-2xl font-black text-violet-700">₺—</h3>' +
      '<span id="stat_net_ay" class="text-violet-600 text-[10px] font-bold mt-2 inline-block bg-violet-100 px-2 py-1 rounded-lg"></span></div>' +
      '<div class="stat-card print-card p-6 rounded-[32px] shadow-sm border-l-4 border-l-amber-500">' +
      '<p class="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1">Toplam Veresiye Alacağı</p>' +
      '<h3 id="stat_veresiye_acik" class="text-2xl font-black text-amber-700">₺—</h3>' +
      '<span id="stat_veresiye_cari_hint" class="text-amber-700 text-[10px] font-bold mt-2 inline-block bg-amber-100 px-2 py-1 rounded-lg"></span></div>' +
      '<div class="stat-card print-card p-6 rounded-[32px] shadow-sm border-l-4 border-l-orange-500">' +
      '<p class="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1"><span id="stat_veresiye_borc_label">Bugün</span> Veresiye Borcu</p>' +
      '<h3 id="stat_veresiye_borc" class="text-2xl font-black text-orange-600">₺—</h3>' +
      '<span id="stat_veresiye_borc_ay" class="text-orange-600 text-[10px] font-bold mt-2 inline-block bg-orange-50 px-2 py-1 rounded-lg"></span></div>' +
      '<div class="stat-card print-card p-6 rounded-[32px] shadow-sm border-l-4 border-l-teal-500">' +
      '<p class="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1"><span id="stat_veresiye_odeme_label">Bugün</span> Veresiye Tahsilat</p>' +
      '<h3 id="stat_veresiye_odeme" class="text-2xl font-black text-teal-600">₺—</h3>' +
      '<span id="stat_veresiye_odeme_ay" class="text-teal-600 text-[10px] font-bold mt-2 inline-block bg-teal-50 px-2 py-1 rounded-lg"></span></div>' +
      '</div>' +
      '<div class="bg-white print-card p-8 rounded-[40px] border border-slate-100 shadow-sm mb-10" id="veresiye_cari_panel">' +
      '<div class="flex flex-wrap items-center justify-between gap-4 mb-6">' +
      '<h4 class="font-black text-slate-800 uppercase text-sm flex items-center gap-2">' +
      '<i class="fa-solid fa-hand-holding-dollar text-amber-500"></i> Cari Hesap Alacakları</h4>' +
      '<a href="#/cariler" class="text-xs font-bold text-violet-600 hover:text-violet-800 bg-violet-50 px-4 py-2 rounded-xl">Cariler →</a></div>' +
      '<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-[10px] uppercase tracking-widest text-slate-400 border-b border-slate-100">' +
      '<th class="pb-3 font-black">Cari</th><th class="pb-3 font-black">Telefon</th>' +
      '<th class="pb-3 font-black text-right">Açık bakiye</th><th class="pb-3 font-black text-right"></th>' +
      '</tr></thead><tbody id="veresiye_cari_tbody">' +
      '<tr><td colspan="4" class="py-6 text-center text-slate-400 font-semibold">Yükleniyor…</td></tr>' +
      '</tbody></table></div>' +
      '<p class="text-[10px] text-slate-400 font-semibold mt-4">Veresiye satışları salon/paket cirosuna dahil değildir.</p></div>' +
      '<div class="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-10">' +
      '<div class="bg-white print-card p-8 rounded-[40px] border border-slate-100 shadow-sm">' +
      '<h4 class="font-black text-slate-800 uppercase text-sm mb-6 flex items-center gap-2">' +
      '<i class="fa-solid fa-chart-line text-indigo-500"></i> Seçili Dönem Net Satış Trendi</h4>' +
      '<div class="h-[300px]"><canvas id="salesTrendChart"></canvas></div></div>' +
      '<div class="bg-white print-card p-8 rounded-[40px] border border-slate-100 shadow-sm">' +
      '<h4 class="font-black text-slate-800 uppercase text-sm mb-6 flex items-center gap-2">' +
      '<i class="fa-solid fa-pie-chart text-orange-500"></i> En Çok Tercih Edilenler</h4>' +
      '<p class="text-[10px] text-slate-400 font-bold -mt-4 mb-4">Masa / salon satırları</p>' +
      '<div class="h-[300px]"><canvas id="popularProductsChart"></canvas></div></div></div>'
    );
  }

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text == null ? '' : String(text);
  }

  function applyData(data) {
    if (!data || data.hata) return;
    setText('stat_today', '₺' + (data.today || '—'));
    setText('stat_month', '₺' + (data.month || '—'));
    setText('stat_count', data.count || '—');
    setText('stat_avg', '₺' + (data.avg || '—'));
    setText('stat_ciro_split', data.ciro_split || '');
    setText('stat_trendyol', '₺' + (data.trendyol || '—'));
    setText('stat_trendyol_ay', data.trendyol_ay ? 'Bu ay: ₺' + data.trendyol_ay : '');
    setText(
      'stat_trendyol_hint',
      data.trendyol_adet != null ? data.trendyol_adet + ' sipariş · paket cirosunun parçası' : ''
    );
    setText('stat_gider', '₺' + (data.gider || '—'));
    setText('stat_gider_ay', data.gider_ay ? 'Bu ay: ₺' + data.gider_ay : '');
    setText('stat_net_kar', '₺' + (data.net_kar || '—'));
    setText('stat_net_ay', data.net_kar_ay ? 'Ciro − gider · Bu ay net: ₺' + data.net_kar_ay : '');
    var netEl = document.getElementById('stat_net_kar');
    if (netEl) {
      var raw = parseFloat(String(data.net_kar || '0').replace(/\./g, '').replace(',', '.'));
      netEl.classList.remove('text-violet-700', 'text-red-600');
      netEl.classList.add(raw >= 0 ? 'text-violet-700' : 'text-red-600');
    }
    if (data.period_label) {
      [
        'stat_period_label',
        'stat_trendyol_period_label',
        'stat_gider_period_label',
        'stat_net_period_label',
        'stat_veresiye_borc_label',
        'stat_veresiye_odeme_label',
      ].forEach(function (id) {
        setText(id, data.period_label);
      });
    }
    setText('stat_veresiye_acik', '₺' + (data.veresiye_acik || '—'));
    setText(
      'stat_veresiye_cari_hint',
      typeof data.veresiye_cari_sayisi !== 'undefined'
        ? data.veresiye_cari_sayisi + ' cari hesapta açık bakiye'
        : ''
    );
    setText('stat_veresiye_borc', '₺' + (data.veresiye_borc || '—'));
    setText('stat_veresiye_borc_ay', data.veresiye_borc_ay ? 'Bu ay: ₺' + data.veresiye_borc_ay : '');
    setText('stat_veresiye_odeme', '₺' + (data.veresiye_odeme || '—'));
    setText(
      'stat_veresiye_odeme_ay',
      data.veresiye_odeme_ay ? 'Bu ay: ₺' + data.veresiye_odeme_ay : ''
    );

    var tbody = document.getElementById('veresiye_cari_tbody');
    if (tbody && Array.isArray(data.veresiye_cariler)) {
      if (!data.veresiye_cariler.length) {
        tbody.innerHTML =
          '<tr><td colspan="4" class="py-6 text-center text-slate-400 font-semibold">Açık bakiyeli cari hesap yok.</td></tr>';
      } else {
        tbody.innerHTML = data.veresiye_cariler
          .map(function (c) {
            return (
              '<tr class="border-b border-slate-50">' +
              '<td class="py-3 font-bold text-slate-800">' +
              esc(c.unvan) +
              '</td><td class="py-3 text-slate-500">' +
              esc(c.telefon || '—') +
              '</td><td class="py-3 text-right font-black text-amber-700">₺' +
              esc(c.bakiye) +
              '</td><td class="py-3 text-right"></td></tr>'
            );
          })
          .join('');
      }
    }

    updateCharts(data.trend_labels || [], data.trend_values || [], data.popular_labels || [], data.popular_values || []);
  }

  function ensureCharts() {
    if (typeof window.Chart !== 'function') return false;
    if (state.salesChart && state.popChart) return true;
    var trendEl = document.getElementById('salesTrendChart');
    var popEl = document.getElementById('popularProductsChart');
    if (!trendEl || !popEl) return false;
    var chartTick = '#64748b';
    var chartGrid = 'rgba(15, 23, 42, 0.06)';
    var chartAccent = '#1976d2';
    state.salesChart = new window.Chart(trendEl.getContext('2d'), {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          {
            label: 'Net ciro (₺)',
            data: [],
            borderColor: chartAccent,
            backgroundColor: 'rgba(25, 118, 210, 0.08)',
            fill: true,
            tension: 0.4,
            borderWidth: 3,
            pointRadius: 4,
            pointBackgroundColor: '#fff',
            pointBorderColor: chartAccent,
            pointBorderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: chartTick, font: { size: 11, weight: '600' } }, grid: { color: chartGrid } },
          y: { ticks: { color: chartTick, font: { size: 11, weight: '600' } }, grid: { color: chartGrid } },
        },
      },
    });
    state.popChart = new window.Chart(popEl.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels: [],
        datasets: [
          {
            data: [],
            backgroundColor: ['#1976d2', '#fb923c', '#10b981', '#8b5cf6', '#f43f5e'],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { color: '#475569', font: { weight: '600', size: 11 } } },
        },
      },
    });
    return true;
  }

  function updateCharts(trendLabels, trendValues, popLabels, popValues) {
    if (!ensureCharts()) return;
    state.salesChart.data.labels = trendLabels;
    state.salesChart.data.datasets[0].data = trendValues;
    state.salesChart.update();
    state.popChart.data.labels = popLabels;
    state.popChart.data.datasets[0].data = popValues;
    state.popChart.update();
  }

  function syncChips() {
    var host = document.getElementById('gm-rp-chips');
    if (!host) return;
    host.querySelectorAll('[data-period]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-period') === state.period);
    });
    var ozel = document.getElementById('gm-rp-ozel');
    if (ozel) ozel.classList.toggle('hidden', state.period !== 'ozel');
    var pdf = document.getElementById('gm-rp-pdf');
    if (pdf) pdf.setAttribute('href', pdfUrl());
  }

  function load() {
    var q =
      '/islem/rapor_sorgu.php?period=' +
      encodeURIComponent(state.period) +
      '&start_date=' +
      encodeURIComponent(state.startDate || '') +
      '&end_date=' +
      encodeURIComponent(state.endDate || '');
    return api()
      .fetchJson(q)
      .then(function (data) {
        if (state.destroyed) return;
        if (!data || data.hata) {
          var body = document.getElementById('gm-rp-body');
          if (body && !document.getElementById('stat_today')) {
            body.innerHTML =
              '<p class="text-rose-600 font-bold py-10 text-center">' +
              esc((data && data.hata) || 'Rapor alınamadı') +
              '</p>';
          }
          return;
        }
        var body = document.getElementById('gm-rp-body');
        if (body && !document.getElementById('stat_today')) {
          body.innerHTML = statsHtml();
        }
        applyData(data);
      })
      .catch(function () {
        if (state.destroyed) return;
        var body = document.getElementById('gm-rp-body');
        if (body && !document.getElementById('stat_today')) {
          body.innerHTML =
            '<p class="text-rose-600 font-bold py-10 text-center">Bağlantı hatası</p>';
        }
      });
  }

  function bind(el) {
    var chips = el.querySelector('#gm-rp-chips');
    if (chips) {
      chips.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-period]');
        if (!btn) return;
        state.period = btn.getAttribute('data-period') || 'gunluk';
        if (state.period !== 'ozel') {
          state.startDate = '';
          state.endDate = '';
        }
        syncChips();
        if (state.period === 'ozel') return;
        load();
      });
    }
    var uygula = el.querySelector('#gm-rp-ozel-uygula');
    if (uygula) {
      uygula.addEventListener('click', function () {
        state.period = 'ozel';
        state.startDate = (el.querySelector('#gm-rp-start') || {}).value || '';
        state.endDate = (el.querySelector('#gm-rp-end') || {}).value || '';
        if (!state.startDate || !state.endDate) return;
        syncChips();
        load();
      });
    }
    var bugun = el.querySelector('#gm-rp-bugun');
    if (bugun) {
      bugun.addEventListener('click', function () {
        state.period = 'gunluk';
        state.startDate = '';
        state.endDate = '';
        syncChips();
        load();
      });
    }
  }

  function destroyCharts() {
    try {
      if (state.salesChart) state.salesChart.destroy();
    } catch (e) {}
    try {
      if (state.popChart) state.popChart.destroy();
    } catch (e2) {}
    state.salesChart = null;
    state.popChart = null;
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.raporlar = {
    name: 'raporlar',
    path: '/raporlar',
    mount: function (el) {
      state.destroyed = false;
      state.period = 'gunluk';
      state.startDate = '';
      state.endDate = '';
      destroyCharts();
      document.body.classList.add(BODY, 'gm-route-fullscreen');
      el.innerHTML = shellHtml();
      tickTime();
      state.tickTimer = window.setInterval(tickTime, 15000);
      bind(el);
      load();
    },
    unmount: function () {
      state.destroyed = true;
      document.body.classList.remove(BODY, 'gm-route-fullscreen');
      if (state.tickTimer) {
        clearInterval(state.tickTimer);
        state.tickTimer = null;
      }
      destroyCharts();
    },
  };
})(window, document);
