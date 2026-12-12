/**
 * Geçmiş adisyonlar — native POS (Pro shell)
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-gecmis-body';
  var PERIODS = [
    { id: 'gunluk', label: 'Bu iş günü' },
    { id: 'dun', label: 'Önceki iş günü' },
    { id: 'haftalik', label: 'Bu Hafta' },
    { id: 'aylik', label: 'Bu Ay' },
    { id: 'ozel', label: 'Tarih aralığı' },
  ];

  var state = {
    destroyed: false,
    period: 'gunluk',
    startDate: '',
    endDate: '',
    q: '',
    rows: [],
    ozet: null,
    periodLabel: '',
    total: 0,
    openId: 0,
    detayCache: {},
    tickTimer: null,
    searchTimer: null,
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

  function toast(msg, icon) {
    if (window.GmNotify) {
      window.GmNotify.toast(msg, icon || 'info');
      return;
    }
    if (window.Swal) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: icon === 'red' || icon === 'error' ? 'error' : icon || 'info',
        title: msg,
        showConfirmButton: false,
        timer: 2400,
      });
    }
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

  function todayIso() {
    var d = new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }

  function tickTime() {
    var el = document.getElementById('gmProGaTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function shellHtml() {
    var chips = PERIODS.map(function (p) {
      return (
        '<button type="button" class="gm-ga-chip' +
        (state.period === p.id ? ' is-active' : '') +
        '" data-period="' +
        esc(p.id) +
        '">' +
        esc(p.label) +
        '</button>'
      );
    }).join('');

    return (
      '<div class="gm-pro-gecmis" id="gm-ga-root">' +
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/masalar" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'GEÇMİŞ ADİSYONLAR' }) : '') +
      '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>PERSONEL</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProGaTime">--:--</div>' +
      '</div></header>' +
      '<main class="gm-ga-main" id="gm-ga-main">' +
      '<div class="gm-ga-toolbar">' +
      '<div class="gm-ga-toolbar-top">' +
      '<div><h1 class="gm-ga-title">Geçmiş <span>Adisyonlar</span></h1>' +
      '<p class="gm-ga-sub" id="gm-ga-sub">Kapanmış adisyonlar</p></div>' +
      '<div class="gm-ga-search-wrap">' +
      '<i class="fa-solid fa-magnifying-glass"></i>' +
      '<input type="search" id="gm-ga-q" class="gm-ga-search" placeholder="Masa, no, ödeme…" value="' +
      esc(state.q) +
      '" autocomplete="off"></div></div>' +
      '<div class="gm-ga-chips" id="gm-ga-chips">' +
      chips +
      '</div>' +
      '<div id="gm-ga-ozel" class="gm-ga-ozel' +
      (state.period === 'ozel' ? '' : ' is-hidden') +
      '">' +
      '<div><label>Başlangıç</label><input type="date" id="gm-ga-start" value="' +
      esc(state.startDate) +
      '"></div>' +
      '<div><label>Bitiş</label><input type="date" id="gm-ga-end" value="' +
      esc(state.endDate) +
      '"></div>' +
      '<button type="button" class="gm-ga-btn" id="gm-ga-ozel-go">Uygula</button>' +
      '</div>' +
      '<div class="gm-ga-stats" id="gm-ga-stats"></div>' +
      '</div>' +
      '<div class="gm-ga-list" id="gm-ga-list"><div class="gm-ga-empty">Yükleniyor…</div></div>' +
      '</main></div>'
    );
  }

  function renderStats() {
    var el = document.getElementById('gm-ga-stats');
    var sub = document.getElementById('gm-ga-sub');
    if (!el) return;
    var o = state.ozet || {};
    if (sub) {
      sub.textContent = (state.periodLabel || 'Dönem') + ' · ' + (state.total || 0) + ' kayıt';
    }
    el.innerHTML =
      '<div class="gm-ga-stat"><span>Adisyon</span><strong>' +
      esc(o.adet != null ? o.adet : state.total) +
      '</strong></div>' +
      '<div class="gm-ga-stat"><span>Net ciro</span><strong>₺' +
      esc(o.net_fmt || '0,00') +
      '</strong></div>' +
      '<div class="gm-ga-stat"><span>Brüt</span><strong>₺' +
      esc(o.brut_fmt || '0,00') +
      '</strong></div>' +
      '<div class="gm-ga-stat"><span>İndirim</span><strong>₺' +
      esc(o.indirim_fmt || '0,00') +
      '</strong></div>';
  }

  function kalemHtml(kalemler) {
    if (!kalemler || !kalemler.length) {
      return '<div class="gm-ga-detay-empty">Kalem bulunamadı (eski kayıt silinmiş olabilir).</div>';
    }
    var rows = kalemler
      .map(function (k) {
        var iade = k.iade_mi;
        return (
          '<tr class="' +
          (iade ? 'is-iade' : '') +
          '"><td><div class="gm-ga-kalem-ad">' +
          esc(k.ad) +
          '</div>' +
          (k.varyasyon
            ? '<div class="gm-ga-kalem-meta">' + esc(k.varyasyon) + '</div>'
            : '') +
          (k.not
            ? '<div class="gm-ga-kalem-meta gm-ga-kalem-not"><i class="fa-solid fa-note-sticky"></i> ' +
              esc(k.not) +
              '</div>'
            : '') +
          '</td><td class="c">' +
          esc(String(k.adet)) +
          '</td><td class="r">' +
          (iade && parseFloat(k.tutar) < 0 ? '-' : '') +
          '₺' +
          esc(k.tutar_fmt || '0,00') +
          '</td></tr>'
        );
      })
      .join('');
    return (
      '<table class="gm-ga-tablo"><thead><tr><th>Ürün</th><th class="c">Adet</th><th class="r">Tutar</th></tr></thead><tbody>' +
      rows +
      '</tbody></table>'
    );
  }

  function renderList() {
    var el = document.getElementById('gm-ga-list');
    if (!el) return;
    if (!state.rows.length) {
      el.innerHTML =
        '<div class="gm-ga-empty"><i class="fa-regular fa-folder-open"></i><p>Bu dönemde kapanmış adisyon yok.</p></div>';
      return;
    }
    el.innerHTML = state.rows
      .map(function (ad) {
        var open = state.openId === ad.id;
        var detay = state.detayCache[ad.id];
        return (
          '<article class="gm-ga-card' +
          (open ? ' is-open' : '') +
          '" data-id="' +
          esc(String(ad.id)) +
          '">' +
          '<button type="button" class="gm-ga-card-head" data-toggle="' +
          esc(String(ad.id)) +
          '">' +
          '<div class="gm-ga-card-main">' +
          '<div class="gm-ga-card-id">#' +
          esc(String(ad.id)) +
          '</div>' +
          '<div class="gm-ga-card-masa">' +
          esc(ad.masa_adi || 'Masa') +
          '</div>' +
          '<div class="gm-ga-card-meta">' +
          esc(ad.kapanis_fmt || ad.acilis_fmt || '') +
          (ad.sure_dakika > 0 ? ' · ' + esc(String(ad.sure_dakika)) + ' dk' : '') +
          '</div></div>' +
          '<div class="gm-ga-card-right">' +
          '<span class="gm-ga-badge">' +
          esc(ad.odeme_etiket || '—') +
          '</span>' +
          '<strong class="gm-ga-net">₺' +
          esc(ad.net_fmt || '0,00') +
          '</strong>' +
          '<i class="fa-solid fa-chevron-down gm-ga-chevron"></i>' +
          '</div></button>' +
          '<div class="gm-ga-card-body"' +
          (open ? '' : ' hidden') +
          ' id="gm-ga-body-' +
          esc(String(ad.id)) +
          '">' +
          (open
            ? detay
              ? kalemHtml(detay.kalemler) +
                '<div class="gm-ga-totals">' +
                '<div><span>Ara toplam</span><strong>₺' +
                esc(ad.toplam_fmt) +
                '</strong></div>' +
                (parseFloat(ad.toplam_indirim) > 0
                  ? '<div class="is-ind"><span>İndirim</span><strong>-₺' +
                    esc(ad.indirim_fmt) +
                    '</strong></div>'
                  : '') +
                '<div class="is-net"><span>Net</span><strong>₺' +
                esc(ad.net_fmt) +
                '</strong></div></div>'
              : '<div class="gm-ga-detay-empty">Yükleniyor…</div>'
            : '') +
          '</div></article>'
        );
      })
      .join('');
  }

  function syncChips() {
    var host = document.getElementById('gm-ga-chips');
    if (!host) return;
    host.querySelectorAll('[data-period]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-period') === state.period);
    });
    var ozel = document.getElementById('gm-ga-ozel');
    if (ozel) ozel.classList.toggle('is-hidden', state.period !== 'ozel');
  }

  function loadListe() {
    var a = api();
    if (!a || typeof a.postForm !== 'function') {
      toast('API yok', 'error');
      return Promise.resolve();
    }
    var list = document.getElementById('gm-ga-list');
    if (list && !state.rows.length) {
      list.innerHTML = '<div class="gm-ga-empty">Yükleniyor…</div>';
    }
    return a
      .postForm(
        '/islem/gecmis-adisyon-islem.php',
        {
          islem: 'liste',
          period: state.period,
          start_date: state.startDate || '',
          end_date: state.endDate || '',
          q: state.q || '',
          limit: 100,
        },
        { timeoutMs: 20000 }
      )
      .then(function (data) {
        if (state.destroyed) return;
        if (!data || data.ok === false || data.durum === 'hata') {
          toast((data && data.mesaj) || 'Liste alınamadı', 'error');
          state.rows = [];
          state.ozet = null;
          renderStats();
          renderList();
          return;
        }
        state.rows = Array.isArray(data.adisyonlar) ? data.adisyonlar : [];
        state.ozet = data.ozet || null;
        state.periodLabel = data.period_label || '';
        state.total = Number(data.total || state.rows.length) || 0;
        renderStats();
        renderList();
      })
      .catch(function () {
        if (state.destroyed) return;
        toast('Bağlantı hatası', 'error');
        var el = document.getElementById('gm-ga-list');
        if (el) {
          el.innerHTML =
            '<div class="gm-ga-empty"><p>Liste yüklenemedi. Panelde <code>gecmis-adisyon-islem.php</code> kurulu mu?</p></div>';
        }
      });
  }

  function loadDetay(id) {
    id = Number(id) || 0;
    if (!id) return;
    if (state.detayCache[id]) {
      renderList();
      return;
    }
    var a = api();
    if (!a) return;
    a.postForm('/islem/gecmis-adisyon-islem.php', { islem: 'detay', id: id }, { timeoutMs: 15000 })
      .then(function (data) {
        if (state.destroyed) return;
        if (!data || data.ok === false) {
          toast((data && data.mesaj) || 'Detay alınamadı', 'error');
          return;
        }
        state.detayCache[id] = {
          adisyon: data.adisyon || null,
          kalemler: Array.isArray(data.kalemler) ? data.kalemler : [],
        };
        if (state.openId === id) renderList();
      })
      .catch(function () {
        toast('Detay alınamadı', 'error');
      });
  }

  function toggleCard(id) {
    id = Number(id) || 0;
    if (state.openId === id) {
      state.openId = 0;
      renderList();
      return;
    }
    state.openId = id;
    renderList();
    loadDetay(id);
  }

  function bind(el) {
    el.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-period]');
      if (chip) {
        state.period = chip.getAttribute('data-period') || 'gunluk';
        if (state.period === 'ozel') {
          if (!state.startDate) state.startDate = todayIso();
          if (!state.endDate) state.endDate = todayIso();
          var s = document.getElementById('gm-ga-start');
          var en = document.getElementById('gm-ga-end');
          if (s) s.value = state.startDate;
          if (en) en.value = state.endDate;
          syncChips();
          return;
        }
        syncChips();
        loadListe();
        return;
      }
      if (e.target.closest('#gm-ga-ozel-go')) {
        var s2 = document.getElementById('gm-ga-start');
        var e2 = document.getElementById('gm-ga-end');
        state.startDate = (s2 && s2.value) || '';
        state.endDate = (e2 && e2.value) || '';
        state.period = 'ozel';
        loadListe();
        return;
      }
      var tog = e.target.closest('[data-toggle]');
      if (tog) {
        toggleCard(tog.getAttribute('data-toggle'));
      }
    });

    var q = el.querySelector('#gm-ga-q');
    if (q) {
      q.addEventListener('input', function () {
        state.q = String(q.value || '').trim();
        if (state.searchTimer) window.clearTimeout(state.searchTimer);
        state.searchTimer = window.setTimeout(function () {
          loadListe();
        }, 320);
      });
    }
  }

  function mount(el) {
    state.destroyed = false;
    state.openId = 0;
    state.detayCache = {};
    if (!state.startDate) state.startDate = todayIso();
    if (!state.endDate) state.endDate = todayIso();
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.innerHTML = shellHtml();
    bind(el);
    tickTime();
    if (state.tickTimer) window.clearInterval(state.tickTimer);
    state.tickTimer = window.setInterval(tickTime, 1000);
    syncChips();
    loadListe();
  }

  function unmount() {
    state.destroyed = true;
    if (state.tickTimer) {
      window.clearInterval(state.tickTimer);
      state.tickTimer = null;
    }
    if (state.searchTimer) {
      window.clearTimeout(state.searchTimer);
      state.searchTimer = null;
    }
    document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.gecmisAdisyonlar = {
    name: 'gecmis-adisyonlar',
    path: '/gecmis-adisyonlar',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
