/**
 * Paket / Online sipariş — Pro paket-siparis local SPA
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-paket-body';
  var ROOT_ID = 'gm-pk-root';

  var state = {
    destroyed: false,
    loading: false,
    loadSeq: 0,
    isletmeId: 0,
    liste: 'gelen',
    bas: '',
    bit: '',
    durum: 'hepsi',
    kanal: 'hepsi',
    secim: 0,
    gelenSayi: 0,
    gidenSayi: 0,
    gelenToplam: 0,
    listeIds: [],
    orders: {},
    platformStatus: [],
    platformAyar: {},
    bigelMeta: { kurye_mod: 'sistem', kuryeler: [] },
    restoranKuryeler: [],
    kuryeGunOzet: [],
    trendyolBagli: false,
    yemeksepetiBagli: false,
    platformAyarBagli: false,
    kullaniciAdi: '',
    kullaniciRol: '',
    lastPaketCount: null,
    listeFp: '',
    pollTimer: null,
    tickTimer: null,
    prepTimer: null,
    liveDebounce: null,
    onLiveUpdated: null,
    rootEl: null,
    manuel: {
      open: false,
      loadingCat: false,
      submitting: false,
      slug: 'default',
      urunler: [],
      kategoriler: [],
      varyasyonIds: [],
      varyasyonGruplari: {},
      kat: 'all',
      q: '',
      cart: {},
      adSoyad: '',
      telefon: '',
      mahalle: '',
      adres: '',
      not: '',
    },
  };

  function api() {
    return window.GmLocalApi;
  }

  function postJson(path, obj) {
    return api().fetchJson(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(obj),
    });
  }

  function esc(s) {
    if (typeof window.GmEsc === 'function') return window.GmEsc(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function money(n) {
    var x = Number(n);
    return '₺' + (isNaN(x) ? '0,00' : x.toFixed(2).replace('.', ','));
  }

  function moneyTl(n, withPlus) {
    var x = Number(n);
    if (isNaN(x)) x = 0;
    var s = x.toFixed(2).replace('.', ',') + ' TL';
    return withPlus && x > 0.0001 ? '+' + s : s;
  }

  function parseOptNodes(d) {
    if (d && Array.isArray(d.opsiyon_nodes) && d.opsiyon_nodes.length) {
      return d.opsiyon_nodes;
    }
    var raw = d && d.opsiyonlar != null ? String(d.opsiyonlar).trim() : '';
    if (!raw) return [];
    if (raw.charAt(0) === '{' || raw.charAt(0) === '[') {
      try {
        var decoded = JSON.parse(raw);
        if (decoded && Array.isArray(decoded.nodes)) return decoded.nodes;
        if (Array.isArray(decoded)) return decoded;
      } catch (e) {}
    }
    return [{ label: raw, children: [] }];
  }

  function renderOptNodes(nodes, depth) {
    depth = depth || 0;
    if (!nodes || !nodes.length) return '';
    var html =
      '<div class="paket-opt-list' + (depth > 0 ? ' paket-opt-list--nested' : '') + '">';
    nodes.forEach(function (n) {
      if (!n || typeof n !== 'object') return;
      var label = String(n.label || '').trim();
      if (!label) return;
      var removed = !!n.removed;
      var cls = 'paket-opt-row' + (removed ? ' paket-opt-row--removed' : '');
      html += '<div class="' + cls + '">';
      html += '<div class="paket-opt-label">' + esc(label) + '</div>';
      if (!removed && n.qty != null && Number(n.qty) > 0) {
        var q = Number(n.qty);
        var qs = Math.abs(q - Math.round(q)) < 0.001 ? String(Math.round(q)) : String(q);
        html += '<div class="paket-opt-qty">' + esc(qs) + '</div>';
      } else {
        html += '<div class="paket-opt-qty"></div>';
      }
      if (!removed && Object.prototype.hasOwnProperty.call(n, 'price')) {
        html += '<div class="paket-opt-price">' + esc(moneyTl(n.price, true)) + '</div>';
      } else {
        html += '<div class="paket-opt-price"></div>';
      }
      html += '</div>';
      if (Array.isArray(n.children) && n.children.length) {
        html += renderOptNodes(n.children, depth + 1);
      }
    });
    html += '</div>';
    return html;
  }

  function renderDetayItems(detaylar) {
    var items = '';
    (detaylar || []).forEach(function (d) {
      var iptal = (d.durum || '') === 'iptal';
      var opts = renderOptNodes(parseOptNodes(d));
      items +=
        '<div class="paket-item-block' +
        (iptal ? ' paket-item-block--iptal' : '') +
        '"><div class="paket-item-line' +
        (iptal ? ' paket-item-line--iptal' : '') +
        '"><div class="name"><span class="qty">' +
        (d.adet || 1) +
        '×</span>' +
        esc(d.urun_adi || 'Ürün') +
        (iptal ? ' <span class="pk-line-badge-iptal">İptal</span>' : '') +
        '</div><div class="price">' +
        moneyTl(d.toplam_fiyat, false) +
        '</div></div>' +
        opts +
        '</div>';
    });
    if (!items) {
      items =
        '<div class="paket-item-line"><span style="color:var(--slate-400);font-size:12px">Ürün kalemi bulunamadı.</span></div>';
    }
    return items;
  }

  function todayYmd() {
    var d = new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }

  function daysAgoYmd(n) {
    var d = new Date();
    d.setDate(d.getDate() - n);
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }

  function userName() {
    if (state.kullaniciAdi) return state.kullaniciAdi;
    var el = document.getElementById('kd-user-name');
    if (!el) return 'Personel';
    return (
      (el.childNodes[0] && el.childNodes[0].textContent) ||
      el.textContent.replace(/Değiştir/g, '').trim() ||
      'Personel'
    );
  }

  function swal() {
    return window.Swal;
  }

  function toastOk(title) {
    if (window.GmNotify) {
      window.GmNotify.success(title || 'Güncellendi');
      return;
    }
    var S = swal();
    if (!S) return;
    S.fire({
      toast: true,
      position: 'top-end',
      title: title || 'Güncellendi',
      icon: 'success',
      timer: 2200,
      showConfirmButton: false,
      backdrop: false,
      heightAuto: false,
    });
  }

  function toastErr(title, msg) {
    if (window.GmNotify) {
      window.GmNotify.error((title || 'Hata') + (msg ? ': ' + msg : ''));
      return;
    }
    var S = swal();
    if (!S) return;
    S.fire({
      toast: true,
      position: 'top-end',
      title: title || 'Hata',
      text: msg || 'İşlem başarısız.',
      icon: 'error',
      timer: 2800,
      showConfirmButton: false,
      backdrop: false,
      heightAuto: false,
    });
  }

  function tickTime() {
    var el = document.getElementById('gmProAyTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function orderById(id) {
    var o = state.orders[String(id)] || state.orders[id];
    return o || null;
  }

  function filtreAktif() {
    return state.kanal !== 'hepsi' || state.durum !== 'hepsi';
  }

  /* —— Prep timer —— */
  function deadlineMs(deadline) {
    if (!deadline) return 0;
    var ms = new Date(String(deadline).trim().replace(' ', 'T')).getTime();
    return isNaN(ms) ? 0 : ms;
  }

  function prepClass(remainingMs, totalMs) {
    if (remainingMs <= 0) return 'is-danger';
    var ratio = remainingMs / (totalMs > 0 ? totalMs : 1);
    if (ratio > 0.5) return 'is-ok';
    if (ratio > 0.2) return 'is-warn';
    return 'is-danger';
  }

  function prepText(remainingMs) {
    if (remainingMs <= 0) return 'Süre doldu';
    var sec = Math.ceil(remainingMs / 1000);
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }

  function prepTimerHtml(deadline, minutes, detail) {
    var endMs = deadlineMs(deadline);
    if (!endMs) return '';
    var totalMs = Math.max(60000, (parseInt(minutes, 10) || 30) * 60000);
    var rem = endMs - Date.now();
    var cls = prepClass(rem, totalMs) + (detail ? ' pk-prep-timer--detail' : '');
    return (
      '<div class="pk-prep-timer ' +
      cls +
      '"><i class="fa-solid fa-clock"></i><span>' +
      esc(prepText(rem)) +
      '</span></div>'
    );
  }

  function prepTick() {
    if (state.destroyed || !state.rootEl) return;
    var slots = state.rootEl.querySelectorAll('.pk-prep-timer-slot');
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      var detail = slot.classList.contains('pk-prep-timer-slot--detail');
      slot.innerHTML = prepTimerHtml(
        slot.getAttribute('data-deadline') || '',
        slot.getAttribute('data-minutes') || '30',
        detail
      );
    }
  }

  function prepMeta(o) {
    if (!o || o.kaynak !== 'trendyol') return null;
    if (o.durum !== 'hazirlaniyor' && o.durum !== 'yolda') return null;
    var deadline = String(o.preparation_deadline_at || '').trim();
    if (!deadline) return null;
    return { deadline: deadline, minutes: parseInt(o.preparation_minutes, 10) || 30 };
  }

  /* —— Shell —— */
  function restBarHtml(list) {
    if (!list || !list.length) return '';
    var html = '<div class="pk-header__center"><div class="pk-rest-status" id="pkRestStatusBar">';
    list.forEach(function (plat) {
      var pKey = String(plat.platform || '');
      var pLabel = String(plat.label || pKey);
      var controllable = !!plat.controllable;
      var open = plat.open;
      var stateClass =
        open === true ? 'is-open' : open === false ? 'is-closed' : 'is-unknown';
      var stateText = open === true ? 'Açık' : open === false ? 'Kapalı' : '—';
      if (!controllable && plat.message) stateText = String(plat.message);
      html +=
        '<button type="button" class="pk-rest-toggle ' +
        stateClass +
        '" data-action="rest-toggle" data-platform="' +
        esc(pKey) +
        '" data-open="' +
        (open === true ? '1' : '0') +
        '" data-controllable="' +
        (controllable ? '1' : '0') +
        '"' +
        (controllable ? '' : ' disabled') +
        '><span class="pk-rest-toggle__dot"></span><span class="pk-rest-toggle__label">' +
        esc(pLabel) +
        ' · ' +
        esc(stateText) +
        '</span></button>';
    });
    return html + '</div></div>';
  }

  function settingsHasActive(ay) {
    ay = ay || state.platformAyar || {};
    var plats = ay.platforms || {};
    var keys = Object.keys(plats);
    if (keys.length) {
      for (var i = 0; i < keys.length; i++) {
        var p = plats[keys[i]] || {};
        if (parseInt(p.oto_onay, 10) || parseInt(p.oto_fis, 10)) return true;
      }
    }
    return !!parseInt(ay.oto_onay, 10) || !!parseInt(ay.oto_fis, 10);
  }

  function settingsPlatformBlocksHtml(ay) {
    ay = ay || {};
    var plats = ay.platforms || {};
    var order = ['trendyol', 'yemeksepeti'];
    var html = '';
    var any = false;
    order.forEach(function (key) {
      var p = plats[key];
      if (!p || !p.bagli) return;
      any = true;
      var label = p.label || (key === 'yemeksepeti' ? 'Yemeksepeti' : 'Trendyol');
      var ok = !!p.kullanilabilir;
      html +=
        '<div class="pk-settings-platform" data-platform="' +
        esc(key) +
        '">' +
        '<div class="pk-settings-platform__head"><strong>' +
        esc(label) +
        '</strong></div>' +
        '<div class="pk-settings-alert ' +
        (ok ? 'is-ok' : 'is-warn') +
        '">' +
        esc(p.mesaj || (ok ? 'Hazır' : 'Bağlantı hazır değil')) +
        '</div>' +
        '<label class="pk-settings-toggle' +
        (ok ? '' : ' is-disabled') +
        '"><div>' +
        '<div class="pk-settings-toggle__label">Siparişleri otomatik onayla</div>' +
        '<div class="pk-settings-toggle__hint">Yeni ' +
        esc(label) +
        ' siparişi gelince hazırlanıyor olur.</div></div>' +
        '<div class="pk-settings-switch"><input type="checkbox" class="pk-set-oto-onay" data-platform="' +
        esc(key) +
        '"' +
        (parseInt(p.oto_onay, 10) ? ' checked' : '') +
        (ok ? '' : ' disabled') +
        '><span></span></div></label>' +
        '<label class="pk-settings-toggle' +
        (ok ? '' : ' is-disabled') +
        '"><div>' +
        '<div class="pk-settings-toggle__label">Otomatik fiş bas</div>' +
        '<div class="pk-settings-toggle__hint">Yeni siparişte paket fişini yazdırma kuyruğuna ekler.</div></div>' +
        '<div class="pk-settings-switch"><input type="checkbox" class="pk-set-oto-fis" data-platform="' +
        esc(key) +
        '"' +
        (parseInt(p.oto_fis, 10) ? ' checked' : '') +
        (ok ? '' : ' disabled') +
        '><span></span></div></label></div>';
    });
    if (!any) {
      html =
        '<div class="pk-settings-alert is-warn">Trendyol veya Yemeksepeti bağlantısı aktif değil. Entegrasyonlar sayfasından bağlayın.</div>';
    }
    return html;
  }

  function settingsModalHtml() {
    var ay = state.platformAyar || {};
    var hasActive = settingsHasActive(ay);
    return (
      '<button type="button" class="pk-header__settings' +
      (hasActive ? ' has-active' : '') +
      '" id="pkSettingsBtn" data-action="settings-open" title="Paket servis ayarları" style="' +
      (state.platformAyarBagli ? '' : 'display:none') +
      '"><i class="fa-solid fa-gear"></i></button>' +
      '<div class="pk-settings-modal" id="pkSettingsModal" aria-hidden="true">' +
      '<div class="pk-settings-modal__backdrop" data-action="settings-close"></div>' +
      '<div class="pk-settings-modal__panel" role="dialog">' +
      '<div class="pk-settings-modal__head"><h3 class="pk-settings-modal__title">Paket servis ayarları</h3>' +
      '<p class="pk-settings-modal__sub">Trendyol ve Yemeksepeti otomasyon</p></div>' +
      '<div class="pk-settings-modal__body" id="pkSettingsBody">' +
      settingsPlatformBlocksHtml(ay) +
      '</div>' +
      '<div class="pk-settings-modal__foot">' +
      '<button type="button" class="pk-settings-btn pk-settings-btn--ghost" data-action="settings-close">Kapat</button>' +
      '<button type="button" class="pk-settings-btn pk-settings-btn--primary" data-action="settings-save">Kaydet</button>' +
      '</div></div></div>'
    );
  }

  function shellHtml() {
    var bas = state.bas || todayYmd();
    var bit = state.bit || todayYmd();
    var filtOpen = filtreAktif();
    return (
      '<div class="gm-pro-paket pk-app" id="' +
      ROOT_ID +
      '">' +
      '<header class="pk-header">' +
      '<div class="pk-header__left">' +
      '<a href="#/dashboard" class="pk-header__back" title="Geri"><i class="fa-solid fa-chevron-left"></i></a>' +
      '<div class="pk-header__title">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'PAKET SERVİS' }) : '') + '</div>' +
      '<button type="button" class="pk-manuel-btn" data-action="manuel-open" title="Manuel paket sipariş">' +
      '<i class="fa-solid fa-plus"></i><span>Manuel sipariş</span></button>' +
      '</div>' +
      '<div id="pkRestBarWrap">' +
      restBarHtml(state.platformStatus) +
      '</div>' +
      '<div class="pk-header__right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      settingsModalHtml() +
      '<div class="pk-header__user">' +
      '<div class="pk-header__avatar"><i class="fa-solid fa-user"></i></div>' +
      '<div><div class="pk-header__uname">' +
      esc(userName()) +
      '</div><div class="pk-header__urole">' +
      esc(state.kullaniciRol || 'PERSONEL') +
      '</div></div></div>' +
      '<div class="gm-pro-ay-time" id="gmProAyTime" style="margin-left:8px;font-weight:700;font-variant-numeric:tabular-nums">--:--</div>' +
      '</div></header>' +
      '<div class="pk-workspace">' +
      '<aside class="pk-list">' +
      '<div class="pk-list__toolbar"><div class="pk-seg">' +
      '<button type="button" class="pk-seg__tab' +
      (state.liste === 'gelen' ? ' is-active' : '') +
      '" data-action="tab" data-liste="gelen">Gelen <span class="pk-seg__count" id="pkGelenCount">' +
      state.gelenSayi +
      '</span></button>' +
      '<button type="button" class="pk-seg__tab' +
      (state.liste === 'giden' ? ' is-active' : '') +
      '" data-action="tab" data-liste="giden">Giden <span class="pk-seg__count" id="pkGidenCount">' +
      state.gidenSayi +
      '</span></button>' +
      '</div></div>' +
      '<div class="pk-filter-bar">' +
      '<button type="button" class="pk-filter-toggle' +
      (filtOpen ? ' has-active is-open' : '') +
      '" id="pkFilterToggle" data-action="toggle-filters">' +
      '<i class="fa-solid fa-sliders"></i> Filtreler<span class="pk-filter-toggle__dot"></span></button>' +
      '</div>' +
      '<div class="pk-filters' +
      (filtOpen ? ' is-open' : '') +
      '" id="pkFilters">' +
      '<div class="pk-filters__grid">' +
      '<input type="date" id="pkBas" value="' +
      esc(bas) +
      '" title="Başlangıç">' +
      '<input type="date" id="pkBit" value="' +
      esc(bit) +
      '" title="Bitiş">' +
      '<select id="pkKanal" class="span-2">' +
      opt('hepsi', 'Tüm kanallar', state.kanal) +
      opt('trendyol', 'Trendyol Yemek', state.kanal) +
      opt('yemeksepeti', 'Yemeksepeti', state.kanal) +
      opt('getir', 'Getir Yemek', state.kanal) +
      opt('telefon', 'Telefon', state.kanal) +
      opt('bigel', 'Gazi Paket', state.kanal) +
      '</select>' +
      '<select id="pkDurum">' +
      opt('hepsi', 'Tüm durumlar', state.durum) +
      opt('onay_bekliyor', 'Onay bekliyor', state.durum) +
      opt('hazirlaniyor', 'Hazırlanıyor', state.durum) +
      opt('yolda', 'Yolda', state.durum) +
      opt('teslim_edildi', 'Teslim edildi', state.durum) +
      opt('iptal', 'İptal', state.durum) +
      '</select>' +
      '<button type="button" class="pk-filters__submit" data-action="apply-filters"><i class="fa-solid fa-check"></i> Uygula</button>' +
      '</div></div>' +
      '<div class="pk-list__scroll" id="paket-order-list"></div>' +
      '<div class="pk-list__footer" id="pkListFooter"></div>' +
      '</aside>' +
      '<section class="pk-detail" id="paket-detail-panel">' +
      '<div id="paket-detail-content" class="pk-detail__inner"></div>' +
      '</section></div>' +
      '<div id="pkManuelOverlay" class="pk-manuel" hidden></div>' +
      '</div>'
    );
  }

  function opt(val, label, cur) {
    return (
      '<option value="' +
      esc(val) +
      '"' +
      (cur === val ? ' selected' : '') +
      '>' +
      esc(label) +
      '</option>'
    );
  }

  /* —— List / detail render —— */
  function cardHtml(o) {
    if (!o) return '';
    var pm = o.platform || {};
    var iptalMi = o.is_bigel
      ? o.bigel_durum === 'iptal_edildi'
      : o.durum === 'iptal';
    var kaynak = o.kaynak || '';
    var avatarInner =
      kaynak === 'bigel' || (pm.short && o.is_platform)
        ? '<span>' + esc(pm.short || '') + '</span>'
        : kaynak === 'telefon' || !pm.short
          ? '<i class="fa-solid ' + esc(pm.icon || 'fa-phone') + '"></i>'
          : '<span>' + esc(pm.short) + '</span>';
    var prep = prepMeta(o);
    var prepSlot = prep
      ? '<div class="pk-prep-timer-slot" data-order-id="' +
        o.id +
        '" data-deadline="' +
        esc(prep.deadline) +
        '" data-minutes="' +
        prep.minutes +
        '"></div>'
      : '';
    return (
      '<div class="pk-card paket-order-card' +
      (state.secim === o.id ? ' is-selected' : '') +
      (iptalMi ? ' is-cancelled' : '') +
      '" data-order-id="' +
      o.id +
      '" data-action="select">' +
      '<div class="pk-card__accent"></div><div class="pk-card__body">' +
      '<div class="pk-avatar platform-avatar ' +
      esc(pm.css || '') +
      '">' +
      avatarInner +
      '</div>' +
      '<div class="pk-card__info"><div class="pk-card__top">' +
      '<span class="pk-card__time">' +
      esc(o.liste_zaman || '') +
      '</span>' +
      '<span class="pk-card__id">· ' +
      esc(o.liste_gosterim_id || o.id) +
      '</span></div>' +
      '<div class="pk-card__name">' +
      esc(o.ad_soyad || '') +
      '</div>' +
      '<div class="pk-card__meta">' +
      esc(pm.label || '') +
      ' · ' +
      esc(String(o.odeme_yontemi || '').replace(/_/g, ' ')) +
      '</div>' +
      prepSlot +
      '</div>' +
      '<div class="pk-card__end">' +
      '<div class="pk-badge status-pill ' +
      esc(o.durum_css || '') +
      '">' +
      esc(o.durum_label || o.durum || '') +
      '</div>' +
      '<div class="pk-card__price">' +
      money(o.tutar_toplam) +
      '</div></div></div></div>'
    );
  }

  function renderList() {
    var list = document.getElementById('paket-order-list');
    var footer = document.getElementById('pkListFooter');
    var gEl = document.getElementById('pkGelenCount');
    var dEl = document.getElementById('pkGidenCount');
    if (gEl) gEl.textContent = String(state.gelenSayi);
    if (dEl) dEl.textContent = String(state.gidenSayi);
    if (!list) return;
    if (!state.listeIds.length) {
      list.innerHTML =
        '<div class="pk-empty" style="min-height:180px"><i class="fa-solid fa-inbox pk-empty__icon"></i>' +
        '<p class="pk-empty__title">Sipariş yok</p>' +
        '<p class="pk-empty__sub">Bu listede görüntülenecek sipariş bulunmuyor.</p></div>';
    } else {
      var html = '';
      state.listeIds.forEach(function (id) {
        html += cardHtml(orderById(id));
      });
      list.innerHTML = html;
    }
    if (footer) {
      if (state.liste === 'gelen') {
        footer.innerHTML =
          '<span class="pk-list__total-label">Gelen toplam</span>' +
          '<span class="pk-list__total-value">' +
          money(state.gelenToplam) +
          '</span>';
      } else {
        footer.innerHTML =
          '<span class="pk-list__total-label">' +
          state.listeIds.length +
          ' sipariş</span>';
      }
    }
    prepTick();
  }

  function bigelAsama(bd, key) {
    var order = ['onay_bekliyor', 'hazirlaniyor', 'yolda', 'teslim_edildi'];
    var norm = bd === 'kuryeye_teslim_edildi' ? 'yolda' : bd;
    var cur = order.indexOf(norm);
    var idx = order.indexOf(key);
    if (idx < 0) return '';
    if (bd === key) return 'is-active';
    if (cur > idx) return 'is-done';
    return '';
  }

  function renderDetailBigel(o) {
    var pm = o.platform || {};
    var bd = o.bigel_durum || o.durum || 'onay_bekliyor';
    var extId = String(o.platform_order_id || '').trim();
    var displayId = extId || 'GP-' + Math.abs(o.id);
    var meta = state.bigelMeta || {};
    var kuryeMod = meta.kurye_mod || 'sistem';
    var kuryeler = Array.isArray(meta.kuryeler) ? meta.kuryeler : [];

    var items = renderDetayItems(o.detaylar);

    var steps = [
      { key: 'onay_bekliyor', label: 'Onay', icon: 'fa-clock' },
      { key: 'hazirlaniyor', label: 'Hazırlanan', icon: 'fa-fire-burner' },
      { key: 'yolda', label: 'Yolda', icon: 'fa-motorcycle' },
      { key: 'teslim_edildi', label: 'Teslim', icon: 'fa-check' },
    ];
    var stepsHtml = '';
    if (bd !== 'iptal_edildi') {
      steps.forEach(function (st) {
        var cls = bigelAsama(bd, st.key);
        var canTeslim =
          st.key === 'teslim_edildi' && (bd === 'yolda' || bd === 'kuryeye_teslim_edildi');
        if (canTeslim) {
          stepsHtml +=
            '<button type="button" class="paket-bigel-step paket-bigel-step-click ' +
            cls +
            '" data-action="bigel-teslim" data-id="' +
            o.id +
            '"><i class="fa-solid ' +
            st.icon +
            '"></i><span>' +
            st.label +
            '</span></button>';
        } else {
          stepsHtml +=
            '<div class="paket-bigel-step ' +
            cls +
            '"><i class="fa-solid ' +
            st.icon +
            '"></i><span>' +
            st.label +
            '</span></div>';
        }
      });
    }

    var custHtml = '';
    if (bd === 'onay_bekliyor') {
      custHtml =
        '<div class="paket-bigel-lock"><i class="fa-solid fa-lock"></i><span>Müşteri adı, telefon ve adres bilgileri siparişi onayladıktan sonra görünür.</span></div>';
    } else {
      var adres = [o.mahalle, o.tam_adres].filter(Boolean).join(' ');
      var sipSay = parseInt(o.musteri_toplam_siparis, 10) || 0;
      var rozet =
        sipSay >= 5
          ? '<div class="paket-bigel-badge paket-bigel-badge-vip"><i class="fa-solid fa-crown"></i> VIP Müşteri (' +
            (sipSay + 1) +
            '. Sipariş)</div>'
          : sipSay > 0
            ? '<div class="paket-bigel-badge paket-bigel-badge-return"><i class="fa-solid fa-heart"></i> ' +
              (sipSay + 1) +
              '. Siparişi</div>'
            : '<div class="paket-bigel-badge paket-bigel-badge-new"><i class="fa-solid fa-star"></i> Yeni Müşteri</div>';
      custHtml =
        '<div style="font-weight:600;font-size:13px;color:var(--navy)"><i class="fa-solid fa-user" style="color:var(--accent);margin-right:6px"></i>' +
        esc(o.ad_soyad) +
        '</div>' +
        '<div style="font-size:12px;color:var(--slate-500);margin-top:6px"><i class="fa-solid fa-phone" style="color:var(--slate-400);margin-right:6px"></i>' +
        esc(o.telefon || '-') +
        '</div>' +
        (adres
          ? '<div style="font-size:12px;color:var(--slate-500);margin-top:4px"><i class="fa-solid fa-location-dot" style="color:var(--slate-400);margin-right:6px"></i>' +
            esc(adres) +
            '</div>'
          : '') +
        rozet;
    }

    var notu = String(o.musteri_notu || '').trim();
    var notHtml = notu
      ? '<div class="paket-note-box"><strong>Sipariş Notu</strong><p>' + esc(notu) + '</p></div>'
      : '';

    var actionsHtml = '';
    if (bd === 'onay_bekliyor') {
      actionsHtml =
        '<button type="button" class="paket-bigel-btn paket-bigel-btn-onay" data-action="bigel-durum" data-id="' +
        o.id +
        '" data-durum="hazirlaniyor"><i class="fa-solid fa-check"></i> Onayla</button>' +
        '<button type="button" class="paket-bigel-btn paket-bigel-btn-red" data-action="bigel-durum" data-id="' +
        o.id +
        '" data-durum="iptal_edildi"><i class="fa-solid fa-xmark"></i> Reddet</button>';
    } else if (bd === 'hazirlaniyor') {
      if (kuryeMod === 'sistem') {
        actionsHtml +=
          '<div class="paket-bigel-kurye-hint"><i class="fa-solid fa-motorcycle"></i> Sistem kurye (otomatik) — müsait olana atanır</div>';
      } else if (kuryeler.length > 0) {
        actionsHtml += '<select id="paketBigelKuryeSelect" class="paket-bigel-kurye-select">';
        actionsHtml +=
          '<option value="">' +
          (kuryeMod === 'karma' ? 'Kurye seçin (boş = sistem kurye)' : 'Restoran kuryesi seçin') +
          '</option>';
        kuryeler.forEach(function (k) {
          if ((k.aktif_paket_sayisi || 0) > 0 && parseInt(o.kurye_id, 10) !== parseInt(k.id, 10)) {
            return;
          }
          var sel = parseInt(o.kurye_id, 10) === parseInt(k.id, 10) ? ' selected' : '';
          actionsHtml +=
            '<option value="' +
            k.id +
            '"' +
            sel +
            '>Kurye #' +
            k.kullanici_id +
            ' (' +
            esc(k.arac_tipi || 'motosiklet') +
            ')</option>';
        });
        actionsHtml += '</select>';
      }
      actionsHtml +=
        '<button type="button" class="paket-bigel-btn paket-bigel-btn-kurye" data-action="bigel-yolda" data-id="' +
        o.id +
        '"><i class="fa-solid fa-motorcycle"></i> Yolda</button>' +
        '<button type="button" class="paket-bigel-btn paket-bigel-btn-ghost" data-action="bigel-durum" data-id="' +
        o.id +
        '" data-durum="iptal_edildi">İptal et</button>';
    } else if (bd === 'yolda' || bd === 'kuryeye_teslim_edildi') {
      actionsHtml =
        '<button type="button" class="paket-bigel-btn paket-bigel-btn-teslim" data-action="bigel-teslim" data-id="' +
        o.id +
        '"><i class="fa-solid fa-check-double"></i> Teslim edildi</button>' +
        '<button type="button" class="paket-bigel-btn paket-bigel-btn-ghost" data-action="bigel-durum" data-id="' +
        o.id +
        '" data-durum="iptal_edildi">İptal / İade</button>';
    } else if (bd === 'teslim_edildi' || bd === 'iptal_edildi') {
      actionsHtml =
        '<div class="paket-bigel-kurye-hint paket-bigel-kurye-hint-info"><i class="fa-solid fa-circle-check"></i> ' +
        esc(o.durum_label || bd) +
        '</div>';
    }

    return (
      '<div class="pk-detail__head"><div class="pk-detail__head-row">' +
      '<div class="pk-avatar platform-avatar ' +
      esc(pm.css || '') +
      '"><span>' +
      esc(pm.short || '') +
      '</span></div>' +
      '<div class="pk-detail__head-main">' +
      '<div class="pk-detail__order-id">#' +
      esc(displayId) +
      ' · Gazi Paket</div>' +
      '<h2 class="pk-detail__title">' +
      esc(o.durum_label || bd) +
      '</h2>' +
      '<div class="pk-detail__sub">' +
      esc(String(o.odeme_yontemi || '').replace(/_/g, ' ')) +
      '</div></div></div></div>' +
      '<div class="paket-bigel-steps">' +
      stepsHtml +
      '</div>' +
      '<div class="pk-detail__section"><div class="paket-bigel-customer">' +
      custHtml +
      '</div>' +
      '<div class="pk-section-label">Sipariş kalemleri</div><div class="pk-items-card">' +
      items +
      '</div>' +
      notHtml +
      '</div>' +
      '<div class="paket-bigel-actions">' +
      actionsHtml +
      '</div>'
    );
  }

  function renderDetailNormal(o) {
    var pm = o.platform || {};
    var displayId =
      String(o.detay_gosterim_id || '').trim() ||
      String(o.platform_order_id || '').trim() ||
      'P-' + o.id;
    var adres = [o.mahalle, o.tam_adres].filter(Boolean).join(' ');
    var isPlatform = !!o.is_platform;
    var durumOrder = {
      onay_bekliyor: 0,
      hazirlaniyor: 1,
      yolda: 2,
      teslim_edildi: 3,
      iptal: -1,
    };
    var cur = durumOrder[o.durum] || 0;
    var steps = [
      { key: 'hazirlaniyor', label: 'Hazırlanıyor', icon: 'fa-fire-burner' },
      { key: 'yolda', label: 'Yola Çıktı', icon: 'fa-motorcycle' },
      { key: 'teslim_edildi', label: 'Teslim Edildi', icon: 'fa-check' },
    ];
    var stepsHtml = '';
    steps.forEach(function (st) {
      var cls = '';
      var idx = durumOrder[st.key] || 0;
      if (isPlatform) {
        if (o.durum === st.key) cls = 'is-active';
        else if (cur > idx) cls = 'is-done';
      } else {
        if (o.durum === st.key || (o.durum === 'onay_bekliyor' && st.key === 'hazirlaniyor')) {
          cls = 'is-active';
        } else if (cur > idx) cls = 'is-done';
      }
      if (!isPlatform && o.durum !== 'iptal' && o.durum !== 'teslim_edildi') {
        stepsHtml +=
          '<button type="button" class="paket-status-step ' +
          cls +
          '" data-action="status-step" data-id="' +
          o.id +
          '" data-durum="' +
          st.key +
          '"><i class="fa-solid ' +
          st.icon +
          '"></i><span>' +
          st.label +
          '</span></button>';
      } else {
        stepsHtml +=
          '<button type="button" class="paket-status-step ' +
          cls +
          '" disabled><i class="fa-solid ' +
          st.icon +
          '"></i><span>' +
          st.label +
          '</span></button>';
      }
    });

    var items = renderDetayItems(o.detaylar);

    var notu = String(o.musteri_notu || '').trim();
    var cancelMsg = String(o.platform_cancel_message || '').trim();
    var notHtml = notu
      ? '<div class="paket-note-box"><strong>Sipariş Notu</strong><p>' + esc(notu) + '</p></div>'
      : '';
    if (cancelMsg) {
      notHtml +=
        '<div class="paket-note-box paket-note-box--cancel"><strong>Platform İptal Bildirimi</strong><p>' +
        esc(cancelMsg) +
        '</p></div>';
    }

    var closed = o.durum === 'teslim_edildi' || o.durum === 'iptal';
    var actions = '';
    var kuryeler = state.restoranKuryeler || [];
    if (!closed && !isPlatform && kuryeler.length) {
      actions +=
        '<div class="paket-bigel-kurye-hint" style="width:100%;margin-bottom:8px"><i class="fa-solid fa-motorcycle"></i> Restoran kuryesi</div>';
      actions += '<select id="paketRestoranKuryeSelect" class="paket-bigel-kurye-select" style="width:100%;margin-bottom:8px">';
      actions += '<option value="0">Kurye seçin…</option>';
      kuryeler.forEach(function (k) {
        var sel = parseInt(o.kurye_id, 10) === parseInt(k.id, 10) ? ' selected' : '';
        var busy =
          (k.aktif_paket_sayisi || 0) > 0 && parseInt(o.kurye_id, 10) !== parseInt(k.id, 10)
            ? ' (' + k.aktif_paket_sayisi + ' aktif)'
            : '';
        actions +=
          '<option value="' +
          esc(k.id) +
          '"' +
          sel +
          '>' +
          esc(k.ad_soyad || k.kullanici_adi || 'Kurye #' + k.id) +
          esc(busy) +
          '</option>';
      });
      actions += '</select>';
      actions +=
        '<button type="button" class="pk-btn pk-btn--ghost" data-action="kurye-ata" data-id="' +
        o.id +
        '" style="margin-bottom:8px"><i class="fa-solid fa-user-check"></i> Kuryeye ata</button>';
      if (o.durum === 'hazirlaniyor' || o.durum === 'hazir' || o.durum === 'onay_bekliyor') {
        actions +=
          '<button type="button" class="pk-btn pk-btn--primary" data-action="kurye-yolda" data-id="' +
          o.id +
          '" style="margin-bottom:8px"><i class="fa-solid fa-road"></i> Kuryeye ver / Yolda</button>';
      }
      var konumHtml = '';
      kuryeler.forEach(function (k) {
        if (parseInt(o.kurye_id, 10) === parseInt(k.id, 10) && k.konum) {
          konumHtml =
            '<div class="paket-bigel-kurye-hint paket-bigel-kurye-hint-info" style="width:100%;margin-bottom:8px">' +
            '<i class="fa-solid fa-location-dot"></i> Son konum: ' +
            Number(k.konum.lat).toFixed(5) +
            ', ' +
            Number(k.konum.lng).toFixed(5) +
            (k.konum.guncelleme ? ' · ' + esc(k.konum.guncelleme) : '') +
            '</div>';
        }
      });
      actions += konumHtml;
    }
    if (!closed) {
      actions +=
        '<button type="button" class="pk-btn pk-btn--danger" data-action="iptal" data-id="' +
        o.id +
        '"><i class="fa-solid fa-ban"></i> İptal</button>';
    }
    actions += '<div class="pk-actions-group">';
    actions +=
      '<button type="button" class="pk-btn pk-btn--print" data-action="print" data-id="' +
      o.id +
      '"><i class="fa-solid fa-print"></i> Fiş</button>';
    if (!closed) {
      if (isPlatform && o.platform_next) {
        var nx = o.platform_next;
        var btnLabel = nx.needs_preparation_time ? 'Onayla' : nx.label;
        actions +=
          '<button type="button" class="pk-btn pk-btn--primary" data-action="platform-next" data-id="' +
          o.id +
          '"><i class="fa-solid ' +
          esc(nx.icon || 'fa-check') +
          '"></i> ' +
          esc(btnLabel) +
          '</button>';
      } else if (!isPlatform) {
        actions +=
          '<button type="button" class="pk-btn pk-btn--primary" data-action="tamamla" data-id="' +
          o.id +
          '"><i class="fa-solid fa-check"></i> Tamamla · ' +
          money(o.tutar_toplam) +
          '</button>';
      }
    } else {
      actions +=
        '<span class="pk-btn pk-btn--primary" style="opacity:0.7;cursor:default"><i class="fa-solid fa-check"></i> ' +
        money(o.tutar_toplam) +
        '</span>';
    }
    actions += '</div>';

    var prep = prepMeta(o);
    var prepSlot = prep
      ? '<div class="pk-prep-timer-slot pk-prep-timer-slot--detail" data-order-id="' +
        o.id +
        '" data-deadline="' +
        esc(prep.deadline) +
        '" data-minutes="' +
        prep.minutes +
        '"></div>'
      : '';

    return (
      '<div class="pk-detail__head"><div class="pk-detail__head-row">' +
      '<div class="pk-avatar platform-avatar ' +
      esc(pm.css || '') +
      '"><span>' +
      esc(pm.short || '') +
      '</span></div>' +
      '<div class="pk-detail__head-main">' +
      '<div class="pk-detail__order-id">' +
      esc(o.detay_zaman || o.siparis_tarihi || '—') +
      ' · ' +
      esc(displayId) +
      '</div>' +
      '<h2 class="pk-detail__title">' +
      esc(o.ad_soyad) +
      '</h2>' +
      '<div class="pk-detail__sub">' +
      esc(pm.label || '') +
      ' · ' +
      esc(String(o.odeme_yontemi || '').replace(/_/g, ' ')) +
      '</div>' +
      prepSlot +
      '</div></div>' +
      (adres || o.telefon
        ? '<div class="pk-detail__meta-grid">' +
          (o.telefon
            ? '<div class="pk-detail__meta-item"><i class="fa-solid fa-phone"></i>' +
              esc(o.telefon) +
              '</div>'
            : '') +
          (adres
            ? '<div class="pk-detail__meta-item"><i class="fa-solid fa-location-dot"></i>' +
              esc(adres) +
              '</div>'
            : '') +
          '</div>'
        : '') +
      '</div>' +
      '<div class="pk-stepper paket-status-bar">' +
      stepsHtml +
      '</div>' +
      '<div class="pk-detail__section paket-detail-body">' +
      '<div class="pk-section-label">Sipariş kalemleri</div><div class="pk-items-card">' +
      items +
      '</div>' +
      notHtml +
      '</div>' +
      '<div class="pk-detail__foot paket-detail-actions">' +
      actions +
      '</div>'
    );
  }

  function renderDetail() {
    var box = document.getElementById('paket-detail-content');
    if (!box) return;
    if (!state.secim) {
      box.innerHTML =
        '<div class="pk-empty"><i class="fa-solid fa-receipt pk-empty__icon"></i>' +
        '<p class="pk-empty__title">Sipariş seçin</p>' +
        '<p class="pk-empty__sub">Soldaki listeden bir sipariş seçerek detayları görüntüleyin.</p></div>';
      return;
    }
    var o = orderById(state.secim);
    if (!o) {
      box.innerHTML =
        '<div class="pk-empty"><i class="fa-solid fa-receipt pk-empty__icon"></i>' +
        '<p class="pk-empty__title">Sipariş bulunamadı</p></div>';
      return;
    }
    box.innerHTML = o.is_bigel ? renderDetailBigel(o) : renderDetailNormal(o);
    prepTick();
  }

  function updateRestBar() {
    var wrap = document.getElementById('pkRestBarWrap');
    if (wrap) wrap.innerHTML = restBarHtml(state.platformStatus);
  }

  function applySettingsUi(ayar) {
    ayar = ayar || state.platformAyar || {};
    state.platformAyar = ayar;
    state.trendyolBagli = !!(ayar.trendyol_bagli || (ayar.platforms && ayar.platforms.trendyol && ayar.platforms.trendyol.bagli));
    state.yemeksepetiBagli = !!(ayar.platforms && ayar.platforms.yemeksepeti && ayar.platforms.yemeksepeti.bagli);
    state.platformAyarBagli = state.trendyolBagli || state.yemeksepetiBagli;
    var body = document.getElementById('pkSettingsBody');
    if (body) body.innerHTML = settingsPlatformBlocksHtml(ayar);
    var btn = document.getElementById('pkSettingsBtn');
    if (btn) {
      btn.style.display = state.platformAyarBagli ? '' : 'none';
      btn.classList.toggle('has-active', settingsHasActive(ayar));
    }
  }

  function settingsModal(open) {
    var modal = document.getElementById('pkSettingsModal');
    if (!modal) return;
    if (open) {
      applySettingsUi(state.platformAyar);
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
    } else {
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
    }
  }

  /* —— Data —— */
  function loadKuryeMeta() {
    if (!api() || typeof api().postForm !== 'function') return Promise.resolve();
    return api()
      .postForm('/islem/kurye-islem.php', { islem: 'liste' })
      .then(function (res) {
        if (res && res.durum === 'tamam' && Array.isArray(res.kuryeler)) {
          state.restoranKuryeler = res.kuryeler;
        }
      })
      .catch(function () {
        /* ignore */
      });
  }

  function applyPayload(data) {
    if (!data || !data.ok) return;
    state.isletmeId = Number(data.isletme_id) || state.isletmeId;
    state.liste = data.liste === 'giden' ? 'giden' : 'gelen';
    state.bas = data.bas || state.bas;
    state.bit = data.bit || state.bit;
    state.durum = data.durum || 'hepsi';
    state.kanal = data.kanal || 'hepsi';
    state.gelenSayi = Number(data.gelen_sayi) || 0;
    state.gidenSayi = Number(data.giden_sayi) || 0;
    state.gelenToplam = Number(data.gelen_toplam) || 0;
    state.listeIds = Array.isArray(data.liste_ids) ? data.liste_ids : [];
    state.orders = data.orders || {};
    state.platformStatus = Array.isArray(data.platform_status) ? data.platform_status : [];
    state.platformAyar = data.platform_ayar || {};
    state.bigelMeta = data.bigel_meta || { kurye_mod: 'sistem', kuryeler: [] };
    state.trendyolBagli = !!data.trendyol_bagli;
    state.yemeksepetiBagli = !!data.yemeksepeti_bagli;
    state.platformAyarBagli = !!(data.platform_ayar_bagli || data.trendyol_bagli || data.yemeksepeti_bagli);
    if (data.kullanici_adi) state.kullaniciAdi = data.kullanici_adi;
    if (data.kullanici_rol) state.kullaniciRol = data.kullanici_rol;
    var sec = Number(data.secim) || 0;
    if (sec && state.listeIds.indexOf(sec) >= 0) state.secim = sec;
    else if (state.secim && state.listeIds.indexOf(state.secim) >= 0) {
      /* keep */
    } else state.secim = state.listeIds.length ? state.listeIds[0] : 0;
  }

  function paketListeFp(data) {
    try {
      var ids = (data && data.liste_ids) || [];
      var orders = (data && data.orders) || {};
      var parts = [String(data && data.liste), String(ids.length), String(data && data.gelen_sayi), String(data && data.giden_sayi)];
      for (var i = 0; i < ids.length; i++) {
        var id = ids[i];
        var o = orders[id] || orders[String(id)] || {};
        parts.push(
          String(id) +
            ':' +
            String(o.durum || o.status || '') +
            ':' +
            String(o.toplam != null ? o.toplam : o.tutar != null ? o.tutar : '') +
            ':' +
            String(o.hazirlik_dk != null ? o.hazirlik_dk : o.prep_min != null ? o.prep_min : '')
        );
      }
      return parts.join('|');
    } catch (e) {
      return '';
    }
  }

  function paketUiBusy() {
    try {
      if (document.querySelector('.swal2-container')) return true;
      var modal = document.getElementById('pkSettingsModal');
      if (modal && modal.classList.contains('is-open')) return true;
    } catch (e) {
      /* ignore */
    }
    return false;
  }

  function load() {
    if (state.destroyed) return Promise.resolve();
    var seq = ++state.loadSeq;
    state.loading = true;
    var q =
      '?liste=' +
      encodeURIComponent(state.liste) +
      '&bas=' +
      encodeURIComponent(state.bas || todayYmd()) +
      '&bit=' +
      encodeURIComponent(state.bit || todayYmd()) +
      '&durum=' +
      encodeURIComponent(state.durum || 'hepsi') +
      '&kanal=' +
      encodeURIComponent(state.kanal || 'hepsi') +
      '&secim=' +
      encodeURIComponent(state.secim || 0);
    return api()
      .fetchJson('/islem/paket-siparis-json.php' + q)
      .then(function (data) {
        if (seq !== state.loadSeq || state.destroyed) return;
        state.loading = false;
        if (!data || !data.ok) {
          toastErr('Hata', (data && data.mesaj) || 'Liste yüklenemedi');
          return;
        }
        var fp = paketListeFp(data);
        var same = !!(fp && fp === state.listeFp);
        var keepSel = state.secim;
        applyPayload(data);
        loadKuryeMeta().then(function () {
          if (seq !== state.loadSeq || state.destroyed) return;
          if (!same) renderDetail();
        });
        syncFilterInputs();
        updateRestBar();
        var uname = document.querySelector('#' + ROOT_ID + ' .pk-header__uname');
        var urole = document.querySelector('#' + ROOT_ID + ' .pk-header__urole');
        if (uname) uname.textContent = userName();
        if (urole) urole.textContent = state.kullaniciRol || 'PERSONEL';
        // Aynı veri veya modal açıkken full wipe yok
        if (!same && !paketUiBusy()) {
          state.listeFp = fp;
          if (keepSel && state.listeIds.indexOf(keepSel) >= 0) state.secim = keepSel;
          renderList();
          renderDetail();
        } else if (!same) {
          state.listeFp = fp;
        }
        applySettingsUi(state.platformAyar);
        syncTabs();
      })
      .catch(function () {
        if (seq !== state.loadSeq || state.destroyed) return;
        state.loading = false;
        toastErr('Hata', 'Sunucuya ulaşılamadı.');
      });
  }

  function syncTabs() {
    if (!state.rootEl) return;
    var tabs = state.rootEl.querySelectorAll('.pk-seg__tab');
    for (var i = 0; i < tabs.length; i++) {
      var t = tabs[i];
      t.classList.toggle('is-active', t.getAttribute('data-liste') === state.liste);
    }
    var btn = document.getElementById('pkFilterToggle');
    var panel = document.getElementById('pkFilters');
    var aktif = filtreAktif();
    if (btn) {
      btn.classList.toggle('has-active', aktif);
    }
    if (panel && aktif) panel.classList.add('is-open');
  }

  function syncFilterInputs() {
    var bas = document.getElementById('pkBas');
    var bit = document.getElementById('pkBit');
    var kanal = document.getElementById('pkKanal');
    var durum = document.getElementById('pkDurum');
    if (bas) bas.value = state.bas || todayYmd();
    if (bit) bit.value = state.bit || todayYmd();
    if (kanal) kanal.value = state.kanal || 'hepsi';
    if (durum) durum.value = state.durum || 'hepsi';
  }

  function readFiltersFromDom() {
    var bas = document.getElementById('pkBas');
    var bit = document.getElementById('pkBit');
    var kanal = document.getElementById('pkKanal');
    var durum = document.getElementById('pkDurum');
    if (bas && bas.value) state.bas = bas.value;
    if (bit && bit.value) state.bit = bit.value;
    if (kanal) state.kanal = kanal.value || 'hepsi';
    if (durum) state.durum = durum.value || 'hepsi';
  }

  /* —— Manuel paket sipariş composer —— */
  function manuelResetCart() {
    state.manuel.cart = {};
    state.manuel.kat = 'all';
    state.manuel.q = '';
    state.manuel.adSoyad = '';
    state.manuel.telefon = '';
    state.manuel.mahalle = '';
    state.manuel.adres = '';
    state.manuel.not = '';
  }

  function manuelCartKey(urunId, secimler) {
    var parts = [String(urunId)];
    (secimler || []).forEach(function (s) {
      parts.push(String(s.grup_id || '') + ':' + String(s.secenek_id || s.id || ''));
    });
    return parts.join('|');
  }

  function manuelCartTotal() {
    var t = 0;
    Object.keys(state.manuel.cart).forEach(function (k) {
      var it = state.manuel.cart[k];
      t += Number(it.fiyat || 0) * Number(it.adet || 0);
    });
    return t;
  }

  function manuelCartCount() {
    var n = 0;
    Object.keys(state.manuel.cart).forEach(function (k) {
      n += Number(state.manuel.cart[k].adet || 0) || 0;
    });
    return n;
  }

  function manuelReadForm() {
    var m = state.manuel;
    var ad = document.getElementById('pkManAd');
    var tel = document.getElementById('pkManTel');
    var mah = document.getElementById('pkManMah');
    var adr = document.getElementById('pkManAdr');
    var not = document.getElementById('pkManNot');
    if (ad) m.adSoyad = ad.value.trim();
    if (tel) m.telefon = tel.value.trim();
    if (mah) m.mahalle = mah.value.trim();
    if (adr) m.adres = adr.value.trim();
    if (not) m.not = not.value.trim();
  }

  function manuelOverlayHtml() {
    var m = state.manuel;
    return (
      '<div class="pk-manuel__panel">' +
      '<div class="pk-manuel__head">' +
      '<div><strong>Manuel paket sipariş</strong><span>Ürün seç · müşteri bilgisi · nakit/kart · yazdır</span></div>' +
      '<button type="button" class="pk-manuel__close" data-action="manuel-close" title="Kapat"><i class="fa-solid fa-xmark"></i></button>' +
      '</div>' +
      '<div class="pk-manuel__body">' +
      '<div class="pk-manuel__catalog">' +
      '<div class="pk-manuel__search"><i class="fa-solid fa-search"></i>' +
      '<input type="search" id="pkManQ" placeholder="Ürün ara…" value="' +
      esc(m.q) +
      '"></div>' +
      '<div class="pk-manuel__cats" id="pkManCats"></div>' +
      '<div class="pk-manuel__grid" id="pkManGrid"></div>' +
      '</div>' +
      '<aside class="pk-manuel__side">' +
      '<div class="pk-manuel__cust">' +
      '<label>Ad soyad<input type="text" id="pkManAd" value="' +
      esc(m.adSoyad) +
      '" placeholder="Müşteri adı"></label>' +
      '<label>Telefon<input type="tel" id="pkManTel" value="' +
      esc(m.telefon) +
      '" placeholder="05xx…"></label>' +
      '<label>Mahalle<input type="text" id="pkManMah" value="' +
      esc(m.mahalle) +
      '" placeholder="Mahalle"></label>' +
      '<label class="span-2">Adres<textarea id="pkManAdr" rows="2" placeholder="Sokak, bina, daire…">' +
      esc(m.adres) +
      '</textarea></label>' +
      '<label class="span-2">Sipariş notu<input type="text" id="pkManNot" value="' +
      esc(m.not) +
      '" placeholder="Kapı kodu, zil…"></label>' +
      '</div>' +
      '<div class="pk-manuel__cart" id="pkManCart"></div>' +
      '<div class="pk-manuel__pay">' +
      '<div class="pk-manuel__total"><span>Toplam</span><strong id="pkManTotal">' +
      money(manuelCartTotal()) +
      '</strong></div>' +
      '<p class="pk-manuel__payhint">Kart seçilince ÖKC’ye gitmez; ciroya kart olarak yansır.</p>' +
      '<div class="pk-manuel__paybtns">' +
      '<button type="button" class="pk-manuel__paybtn is-nakit" data-action="manuel-pay" data-odeme="nakit"' +
      (m.submitting ? ' disabled' : '') +
      '><i class="fa-solid fa-money-bill-wave"></i> Nakit</button>' +
      '<button type="button" class="pk-manuel__paybtn is-kart" data-action="manuel-pay" data-odeme="kredi_karti"' +
      (m.submitting ? ' disabled' : '') +
      '><i class="fa-solid fa-credit-card"></i> Kart</button>' +
      '</div></div></aside></div></div>'
    );
  }

  function manuelRenderCats() {
    var el = document.getElementById('pkManCats');
    if (!el) return;
    var html =
      '<button type="button" class="pk-manuel__cat' +
      (state.manuel.kat === 'all' ? ' is-active' : '') +
      '" data-action="manuel-kat" data-kat="all">Tümü</button>';
    (state.manuel.kategoriler || []).forEach(function (k) {
      var id = String(k.id || k.kategori_id || '');
      var ad = k.kategori_adi || k.ad || '';
      if (!id) return;
      html +=
        '<button type="button" class="pk-manuel__cat' +
        (state.manuel.kat === id ? ' is-active' : '') +
        '" data-action="manuel-kat" data-kat="' +
        esc(id) +
        '">' +
        esc(ad) +
        '</button>';
    });
    el.innerHTML = html;
  }

  function manuelProductImg(u) {
    var g = u.gorsel || u.resim || u.urun_gorsel || '';
    if (!g) return '';
    if (/^https?:\/\//i.test(g) || g.charAt(0) === '/') return g;
    return '/img/urunler/' + encodeURIComponent(state.manuel.slug || 'default') + '/' + encodeURIComponent(g);
  }

  function manuelRenderGrid() {
    var el = document.getElementById('pkManGrid');
    if (!el) return;
    if (state.manuel.loadingCat) {
      el.innerHTML = '<div class="pk-manuel__empty">Ürünler yükleniyor…</div>';
      return;
    }
    var q = String(state.manuel.q || '')
      .toLowerCase()
      .trim();
    var kat = String(state.manuel.kat || 'all');
    var items = (state.manuel.urunler || []).filter(function (u) {
      if (kat !== 'all' && String(u.kategori_id || '') !== kat) return false;
      if (!q) return true;
      return String(u.urun_adi || '')
        .toLowerCase()
        .indexOf(q) >= 0;
    });
    if (!items.length) {
      el.innerHTML = '<div class="pk-manuel__empty">Ürün bulunamadı</div>';
      return;
    }
    var html = '';
    var varySet = {};
    (state.manuel.varyasyonIds || []).forEach(function (id) {
      varySet[String(id)] = true;
    });
    items.forEach(function (u) {
      var id = Number(u.id || 0);
      var fiyat = Number(u.fiyat || 0);
      var img = manuelProductImg(u);
      var hasVar = !!varySet[String(id)] || !!(state.manuel.varyasyonGruplari && state.manuel.varyasyonGruplari[String(id)]);
      html +=
        '<button type="button" class="pk-manuel__prod" data-action="manuel-add" data-urun-id="' +
        id +
        '" data-fiyat="' +
        fiyat +
        '" data-ad="' +
        esc(u.urun_adi || '') +
        '" data-vary="' +
        (hasVar ? '1' : '0') +
        '">' +
        (img
          ? '<img src="' + esc(img) + '" alt="" loading="lazy">'
          : '<div class="pk-manuel__prodph"><i class="fa-solid fa-utensils"></i></div>') +
        '<div class="pk-manuel__prodmeta"><strong>' +
        esc(u.urun_adi || '') +
        '</strong><span>' +
        money(fiyat) +
        '</span></div></button>';
    });
    el.innerHTML = html;
  }

  function manuelRenderCart() {
    var el = document.getElementById('pkManCart');
    var tot = document.getElementById('pkManTotal');
    if (tot) tot.textContent = money(manuelCartTotal());
    if (!el) return;
    var keys = Object.keys(state.manuel.cart);
    if (!keys.length) {
      el.innerHTML = '<div class="pk-manuel__empty">Sepet boş — soldan ürün ekleyin</div>';
      return;
    }
    var html = '';
    keys.forEach(function (k) {
      var it = state.manuel.cart[k];
      html +=
        '<div class="pk-manuel__line">' +
        '<div><strong>' +
        esc(it.ad) +
        '</strong>' +
        (it.varyasyon_ozet
          ? '<div class="pk-manuel__lineopt">' + esc(it.varyasyon_ozet) + '</div>'
          : '') +
        '<div class="pk-manuel__lineprice">' +
        money(it.fiyat) +
        '</div></div>' +
        '<div class="pk-manuel__qty">' +
        '<button type="button" data-action="manuel-qty" data-key="' +
        esc(k) +
        '" data-delta="-1">−</button>' +
        '<span>' +
        it.adet +
        '</span>' +
        '<button type="button" data-action="manuel-qty" data-key="' +
        esc(k) +
        '" data-delta="1">+</button></div></div>';
    });
    el.innerHTML = html;
  }

  function manuelPaint() {
    var root = document.getElementById('pkManuelOverlay');
    if (!root) return;
    if (!state.manuel.open) {
      root.hidden = true;
      root.innerHTML = '';
      return;
    }
    root.hidden = false;
    root.innerHTML = manuelOverlayHtml();
    manuelRenderCats();
    manuelRenderGrid();
    manuelRenderCart();
    var q = document.getElementById('pkManQ');
    if (q) {
      q.addEventListener('input', function () {
        state.manuel.q = q.value;
        manuelRenderGrid();
      });
    }
  }

  function manuelOpen() {
    state.manuel.open = true;
    manuelResetCart();
    state.manuel.loadingCat = true;
    manuelPaint();
    api()
      .fetchBootstrap({ force: false })
      .then(function (boot) {
        if (state.destroyed || !state.manuel.open) return;
        state.manuel.slug = boot.isletme_subdomain_slug || 'default';
        state.manuel.urunler = Array.isArray(boot.urunler) ? boot.urunler : [];
        state.manuel.kategoriler = Array.isArray(boot.urun_kategorileri) ? boot.urun_kategorileri : [];
        state.manuel.varyasyonIds = Array.isArray(boot.urun_varyasyon_urun_ids)
          ? boot.urun_varyasyon_urun_ids.map(Number)
          : [];
        state.manuel.varyasyonGruplari = boot.urun_varyasyon_gruplari || {};
        state.manuel.loadingCat = false;
        manuelPaint();
      })
      .catch(function () {
        state.manuel.loadingCat = false;
        toastErr('Katalog', 'Ürünler yüklenemedi.');
        manuelPaint();
      });
  }

  function manuelClose() {
    state.manuel.open = false;
    state.manuel.submitting = false;
    manuelPaint();
  }

  function manuelAddLine(urunId, ad, fiyat, secimler, ozet) {
    var key = manuelCartKey(urunId, secimler);
    if (state.manuel.cart[key]) {
      state.manuel.cart[key].adet += 1;
    } else {
      state.manuel.cart[key] = {
        urun_id: urunId,
        ad: ad,
        fiyat: Number(fiyat) || 0,
        adet: 1,
        varyasyon_secimleri: secimler || [],
        varyasyon_ozet: ozet || '',
      };
    }
    manuelRenderCart();
  }

  function manuelOpenVaryasyon(urunId, ad, basePrice) {
    var gruplar = (state.manuel.varyasyonGruplari && state.manuel.varyasyonGruplari[String(urunId)]) || [];
    if (!gruplar.length) {
      manuelAddLine(urunId, ad, basePrice, [], '');
      return;
    }
    var S = swal();
    if (!S) {
      manuelAddLine(urunId, ad, basePrice, [], '');
      return;
    }
    var html = '<div style="text-align:left;max-height:50vh;overflow:auto">';
    gruplar.forEach(function (grup) {
      var zorunlu = String(grup.zorunlu) === '1';
      var coklu = grup.secim_tipi === 'coklu';
      html +=
        '<div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px;margin-bottom:10px"><div style="font-weight:800;margin-bottom:6px">' +
        esc(grup.baslik || '') +
        (zorunlu ? ' <span style="color:#ef4444;font-size:11px">Zorunlu</span>' : '') +
        '</div>';
      (grup.secenekler || []).forEach(function (sec) {
        var type = coklu ? 'checkbox' : 'radio';
        var name = coklu ? 'mv_' + grup.id + '_' + sec.id : 'mv_' + grup.id;
        html +=
          '<label style="display:flex;gap:8px;padding:6px 0;cursor:pointer"><input type="' +
          type +
          '" name="' +
          esc(name) +
          '" data-grup-id="' +
          esc(grup.id) +
          '" data-secenek-id="' +
          esc(sec.id) +
          '"><span style="flex:1">' +
          esc(sec.ad || '') +
          '</span></label>';
      });
      html += '</div>';
    });
    html += '</div>';
    S.fire({
      title: esc(ad),
      html: html,
      showCancelButton: true,
      confirmButtonText: 'Sepete ekle',
      cancelButtonText: 'Vazgeç',
      preConfirm: function () {
        var secimler = [];
        var root = S.getHtmlContainer();
        if (!root) return false;
        gruplar.forEach(function (grup) {
          var zorunlu = String(grup.zorunlu) === '1';
          var picked = root.querySelectorAll(
            'input[data-grup-id="' + grup.id + '"]:checked'
          );
          if (zorunlu && !picked.length) {
            S.showValidationMessage('"' + (grup.baslik || '') + '" seçimi zorunlu.');
            return;
          }
          picked.forEach(function (inp) {
            secimler.push({
              grup_id: parseInt(inp.getAttribute('data-grup-id'), 10) || 0,
              secenek_id: parseInt(inp.getAttribute('data-secenek-id'), 10) || 0,
            });
          });
        });
        return secimler;
      },
    }).then(function (r) {
      if (!r.isConfirmed || !Array.isArray(r.value)) return;
      var ozetParts = [];
      r.value.forEach(function (s) {
        gruplar.forEach(function (g) {
          if (Number(g.id) !== Number(s.grup_id)) return;
          (g.secenekler || []).forEach(function (sec) {
            if (Number(sec.id) === Number(s.secenek_id)) ozetParts.push(sec.ad || '');
          });
        });
      });
      var ekstra = 0;
      r.value.forEach(function (s) {
        gruplar.forEach(function (g) {
          if (Number(g.id) !== Number(s.grup_id)) return;
          (g.secenekler || []).forEach(function (sec) {
            if (Number(sec.id) === Number(s.secenek_id)) ekstra += Number(sec.ek_fiyat || 0) || 0;
          });
        });
      });
      manuelAddLine(urunId, ad, Number(basePrice) + ekstra, r.value, ozetParts.filter(Boolean).join(', '));
    });
  }

  function manuelSubmit(odeme) {
    if (state.manuel.submitting) return;
    manuelReadForm();
    var keys = Object.keys(state.manuel.cart);
    if (!keys.length) {
      toastErr('Sepet', 'En az bir ürün ekleyin.');
      return;
    }
    if (!state.manuel.telefon || state.manuel.telefon.replace(/\D/g, '').length < 10) {
      toastErr('Telefon', 'Geçerli telefon girin.');
      return;
    }
    if (!state.manuel.adres && !state.manuel.mahalle) {
      toastErr('Adres', 'Adres veya mahalle girin.');
      return;
    }
    var kalemler = keys.map(function (k) {
      var it = state.manuel.cart[k];
      return {
        urun_id: it.urun_id,
        adet: it.adet,
        varyasyon_secimleri: it.varyasyon_secimleri || [],
        varyasyon_ozet: it.varyasyon_ozet || '',
      };
    });
    state.manuel.submitting = true;
    manuelPaint();
    postJson('/islem/paket-siparis-manuel.php', {
      islem: 'manuel_olustur',
      ad_soyad: state.manuel.adSoyad || 'Paket Müşteri',
      telefon: state.manuel.telefon,
      mahalle: state.manuel.mahalle,
      tam_adres: state.manuel.adres || state.manuel.mahalle,
      musteri_notu: state.manuel.not,
      odeme_yontemi: odeme === 'kredi_karti' ? 'kredi_karti' : 'nakit',
      kalemler: kalemler,
    })
      .then(function (data) {
        state.manuel.submitting = false;
        if (!data || !data.ok) {
          toastErr('Hata', (data && data.mesaj) || 'Sipariş kaydedilemedi.');
          manuelPaint();
          return;
        }
        var sid = Number(data.siparis_id || 0);
        toastOk(
          data.yazdirildi_kuyruk
            ? 'Sipariş oluşturuldu · yazdırma kuyruğunda'
            : 'Sipariş oluşturuldu'
        );
        if (sid > 0 && !data.yazdirildi_kuyruk) {
          fisYazdir(sid);
        }
        manuelClose();
        state.liste = 'gelen';
        state.secim = sid || 0;
        load();
      })
      .catch(function () {
        state.manuel.submitting = false;
        toastErr('Bağlantı', 'Sunucuya ulaşılamadı.');
        manuelPaint();
      });
  }

  /* —— Mutations —— */
  function durumGuncelle(id, yeniDurum, kuryeId, preparationMinutes) {
    var o = orderById(id) || {};
    var payload = {
      isletme_id: state.isletmeId,
      siparis_id: id,
      durum: yeniDurum,
    };
    if (typeof preparationMinutes === 'number' && preparationMinutes > 0) {
      payload.preparation_minutes = preparationMinutes;
    }
    if (o.is_bigel) {
      payload.bigel_durum = yeniDurum;
      payload.kurye_id = parseInt(kuryeId, 10) || 0;
    }
    return postJson('/api/siparis_durum_guncelle.php', payload)
      .then(function (data) {
        if (data && data.status === 'success') {
          var pp = data.platform_push || {};
          if (pp.ok === false && pp.message) {
            var S = swal();
            if (S) {
              return S.fire({
                title: 'Kaydedildi',
                text: 'Sipariş güncellendi ancak platform API: ' + pp.message,
                icon: 'warning',
                confirmButtonText: 'Tamam',
              }).then(function () {
                return load();
              });
            }
          }
          toastOk('Güncellendi');
          return load();
        }
        toastErr('Hata', (data && data.message) || 'İşlem başarısız.');
      })
      .catch(function () {
        toastErr('Hata', 'Sunucu hatası.');
      });
  }

  function fisYazdir(id) {
    api()
      .postForm('/islem/oto-yazdir-kontrol.php', { islem: 'kuyruga_ekle', id: id })
      .then(function (data) {
        if (data && (data.durum === 'ok' || data.ok)) {
          toastOk('Yazdırma kuyruğuna eklendi');
        } else {
          toastErr('Yazdırılamadı', (data && (data.mesaj || data.message)) || 'İşlem başarısız.');
        }
      })
      .catch(function () {
        toastErr('Bağlantı hatası', 'Sunucuya ulaşılamadı.');
      });
  }

  function restDurumSet(platform, open) {
    api()
      .postForm('/islem/platform-islem.php', {
        islem: 'platform_restaurant_status_set',
        platform: platform,
        open: open ? 1 : 0,
      })
      .then(function (res) {
        if (typeof res === 'string') {
          try {
            res = JSON.parse(res);
          } catch (e) {
            res = {};
          }
        }
        if (res && res.ok) {
          var bar = document.getElementById('pkRestStatusBar');
          if (bar) {
            var btn = bar.querySelector('.pk-rest-toggle[data-platform="' + platform + '"]');
            if (btn) {
              btn.setAttribute('data-open', res.open ? '1' : '0');
              btn.classList.remove('is-open', 'is-closed', 'is-unknown');
              btn.classList.add(res.open ? 'is-open' : 'is-closed');
              var labelEl = btn.querySelector('.pk-rest-toggle__label');
              if (labelEl) {
                var name = (labelEl.textContent || '').split('·')[0].trim() || platform;
                labelEl.textContent = name + ' · ' + (res.open ? 'Açık' : 'Kapalı');
              }
            }
          }
          toastOk(res.open ? 'Restoran açıldı' : 'Restoran kapatıldı');
          if (platform === 'trendyol') refreshPlatformAyar();
        } else {
          toastErr('Hata', (res && res.message) || 'Durum güncellenemedi.');
        }
      })
      .catch(function () {
        toastErr('Hata', 'Sunucu hatası.');
      });
  }

  function refreshPlatformAyar() {
    api()
      .postForm('/islem/platform-islem.php', { islem: 'paket_platform_ayar_get' })
      .then(function (res) {
        if (typeof res === 'string') {
          try {
            res = JSON.parse(res);
          } catch (e) {
            return;
          }
        }
        if (res && res.ok && res.ayar) applySettingsUi(res.ayar);
      })
      .catch(function () {});
  }

  function savePlatformAyar() {
    var platforms = {};
    var body = document.getElementById('pkSettingsBody');
    if (body) {
      var blocks = body.querySelectorAll('.pk-settings-platform');
      for (var i = 0; i < blocks.length; i++) {
        var key = blocks[i].getAttribute('data-platform') || '';
        if (!key) continue;
        var onay = blocks[i].querySelector('.pk-set-oto-onay');
        var fis = blocks[i].querySelector('.pk-set-oto-fis');
        platforms[key] = {
          oto_onay: onay && onay.checked ? 1 : 0,
          oto_fis: fis && fis.checked ? 1 : 0,
        };
      }
    }
    api()
      .postForm('/islem/platform-islem.php', {
        islem: 'paket_platform_ayar_kaydet',
        platforms: JSON.stringify(platforms),
      })
      .then(function (res) {
        if (typeof res === 'string') {
          try {
            res = JSON.parse(res);
          } catch (e) {
            res = {};
          }
        }
        if (!res || !res.ok) {
          toastErr('Kaydedilemedi', (res && res.message) || 'Ayar kaydedilemedi.');
          return;
        }
        applySettingsUi(res.ayar || {});
        settingsModal(false);
        toastOk('Ayarlar kaydedildi');
        var plats = (res.ayar && res.ayar.platforms) || {};
        var needReload = false;
        Object.keys(plats).forEach(function (k) {
          if (parseInt((plats[k] || {}).oto_onay, 10) === 1) needReload = true;
        });
        if (needReload) load();
      })
      .catch(function () {
        toastErr('Hata', 'Sunucuya ulaşılamadı.');
      });
  }

  function platformNext(id) {
    var o = orderById(id) || {};
    var next = o.platform_next;
    var S = swal();
    if (!next || !next.durum || !S) return;
    if (next.needs_preparation_time) {
      var inputOptions = {};
      [15, 20, 25, 30, 35, 40, 45].forEach(function (m) {
        inputOptions[m] = m + ' dk';
      });
      S.fire({
        title: 'Hazırlık süresi',
        text: "Trendyol'a bildirilecek tahmini hazırlık süresini seçin.",
        input: 'select',
        inputOptions: inputOptions,
        inputValue: '30',
        showCancelButton: true,
        confirmButtonColor: '#059669',
        confirmButtonText: 'Onayla',
        cancelButtonText: 'Vazgeç',
      }).then(function (r) {
        if (r.isConfirmed) durumGuncelle(id, next.durum, 0, parseInt(r.value, 10) || 30);
      });
      return;
    }
    S.fire({
      title: next.label + '?',
      text:
        next.confirm ||
        ((o.platform && o.platform.label ? o.platform.label : 'Platform') +
          ' üzerinde ' +
          String(next.label || '').toLowerCase() +
          ' olarak bildirilecek.'),
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#1e40af',
      confirmButtonText: next.label,
    }).then(function (r) {
      if (r.isConfirmed) durumGuncelle(id, next.durum);
    });
  }

  function pollBildirim() {
    if (state.destroyed) return;
    api()
      .postForm('/islem/siparis-cek.php', { islem: 'bildirim_sayilari' })
      .then(function (res) {
        if (state.destroyed) return;
        if (typeof res === 'string') {
          try {
            res = JSON.parse(res);
          } catch (e) {
            return;
          }
        }
        var pSayisi = parseInt(res && res.paket, 10) || 0;
        var onceki = state.lastPaketCount;
        state.lastPaketCount = pSayisi;
        if (onceki !== null && pSayisi > onceki) {
          try {
            if (typeof window.gmSiparisSesiCal === 'function') window.gmSiparisSesiCal();
          } catch (eSes) {}
          if (state.liste === 'gelen' && !document.hidden) {
            load();
          }
        }
      })
      .catch(function () {});
  }

  /* —— Events —— */
  function onClick(e) {
    var t = e.target;
    if (!t || !state.rootEl || !state.rootEl.contains(t)) return;
    var el = t.closest('[data-action]');
    if (!el || !state.rootEl.contains(el)) return;
    var action = el.getAttribute('data-action');
    var id = parseInt(el.getAttribute('data-id') || el.getAttribute('data-order-id') || '0', 10);
    var S = swal();

    if (action === 'manuel-open') {
      manuelOpen();
      return;
    }
    if (action === 'manuel-close') {
      manuelClose();
      return;
    }
    if (action === 'manuel-kat') {
      state.manuel.kat = el.getAttribute('data-kat') || 'all';
      manuelRenderCats();
      manuelRenderGrid();
      return;
    }
    if (action === 'manuel-add') {
      var uid = parseInt(el.getAttribute('data-urun-id'), 10) || 0;
      var uad = el.getAttribute('data-ad') || '';
      var ufiyat = parseFloat(el.getAttribute('data-fiyat') || '0') || 0;
      if (!uid) return;
      if (el.getAttribute('data-vary') === '1') {
        manuelOpenVaryasyon(uid, uad, ufiyat);
      } else {
        manuelAddLine(uid, uad, ufiyat, [], '');
      }
      return;
    }
    if (action === 'manuel-qty') {
      var qk = el.getAttribute('data-key') || '';
      var delta = parseInt(el.getAttribute('data-delta'), 10) || 0;
      if (!qk || !state.manuel.cart[qk]) return;
      state.manuel.cart[qk].adet = Math.max(0, (state.manuel.cart[qk].adet || 0) + delta);
      if (state.manuel.cart[qk].adet <= 0) delete state.manuel.cart[qk];
      manuelRenderCart();
      return;
    }
    if (action === 'manuel-pay') {
      manuelSubmit(el.getAttribute('data-odeme') || 'nakit');
      return;
    }

    if (action === 'select') {
      state.secim = id;
      renderList();
      renderDetail();
      return;
    }
    if (action === 'tab') {
      var liste = el.getAttribute('data-liste') === 'giden' ? 'giden' : 'gelen';
      if (liste === state.liste) return;
      state.liste = liste;
      if (liste === 'giden' && !state.bas) state.bas = daysAgoYmd(6);
      state.secim = 0;
      load();
      return;
    }
    if (action === 'toggle-filters') {
      var panel = document.getElementById('pkFilters');
      var btn = document.getElementById('pkFilterToggle');
      if (panel) panel.classList.toggle('is-open');
      if (btn) btn.classList.toggle('is-open');
      return;
    }
    if (action === 'apply-filters') {
      readFiltersFromDom();
      state.secim = 0;
      load();
      return;
    }
    if (action === 'status-step') {
      var o = orderById(id);
      if (o && o.is_platform) return;
      durumGuncelle(id, el.getAttribute('data-durum'));
      return;
    }
    if (action === 'kurye-ata' || action === 'kurye-yolda') {
      var selK = document.getElementById('paketRestoranKuryeSelect');
      var kid = selK ? parseInt(selK.value, 10) || 0 : 0;
      if (!kid) {
        toastErr('Kurye seçin', 'Atama için restoran kuryesi seçmelisiniz.');
        return;
      }
      if (action === 'kurye-yolda') {
        durumGuncelle(id, 'yolda', kid);
        return;
      }
      api()
        .postForm('/islem/kurye-islem.php', { islem: 'ata', siparis_id: id, kurye_id: kid })
        .then(function (res) {
          if (res && res.durum === 'tamam') {
            var ord = orderById(id);
            if (ord) ord.kurye_id = kid;
            toastOk('Kurye atandı');
            renderDetail();
            loadKuryeMeta();
          } else {
            toastErr('Hata', (res && res.mesaj) || 'Atanamadı');
          }
        })
        .catch(function () {
          toastErr('Hata', 'Bağlantı hatası');
        });
      return;
    }
    if (action === 'tamamla') {
      if (!S) return;
      S.fire({
        title: 'Sipariş tamamlansın mı?',
        text: '#' + id + ' teslim edildi olarak işaretlenecek.',
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor: '#10b981',
        confirmButtonText: 'Evet, Tamamla',
      }).then(function (r) {
        if (r.isConfirmed) durumGuncelle(id, 'teslim_edildi');
      });
      return;
    }
    if (action === 'iptal') {
      if (!S) return;
      S.fire({
        title: 'Sipariş iptal edilsin mi?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        confirmButtonText: 'İptal Et',
      }).then(function (r) {
        if (r.isConfirmed) durumGuncelle(id, 'iptal');
      });
      return;
    }
    if (action === 'print') {
      fisYazdir(id);
      return;
    }
    if (action === 'platform-next') {
      platformNext(id);
      return;
    }
    if (action === 'bigel-durum') {
      var hedef = el.getAttribute('data-durum');
      if (hedef === 'iptal_edildi') {
        if (!S) return;
        S.fire({
          title: 'Sipariş iptal edilsin mi?',
          icon: 'warning',
          showCancelButton: true,
          confirmButtonColor: '#ef4444',
          confirmButtonText: 'İptal Et',
        }).then(function (r) {
          if (r.isConfirmed) durumGuncelle(id, hedef);
        });
      } else {
        durumGuncelle(id, hedef);
      }
      return;
    }
    if (action === 'bigel-yolda') {
      var sel = document.getElementById('paketBigelKuryeSelect');
      var kuryeId = sel ? parseInt(sel.value, 10) || 0 : 0;
      durumGuncelle(id, 'yolda', kuryeId);
      return;
    }
    if (action === 'bigel-teslim') {
      if (!S) return;
      S.fire({
        title: 'Teslim edildi olarak işaretlensin mi?',
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor: '#10b981',
        confirmButtonText: 'Evet, Teslim Edildi',
      }).then(function (r) {
        if (r.isConfirmed) durumGuncelle(id, 'teslim_edildi');
      });
      return;
    }
    if (action === 'rest-toggle') {
      if (el.getAttribute('data-controllable') !== '1') return;
      var platform = el.getAttribute('data-platform') || '';
      var acik = el.getAttribute('data-open') === '1';
      if (!platform) return;
      if (acik) {
        if (!S) return;
        S.fire({
          title: 'Restoranı kapat?',
          text: 'Platform üzerinde sipariş almayı durdurursunuz.',
          icon: 'warning',
          showCancelButton: true,
          confirmButtonText: 'Kapat',
          cancelButtonText: 'Vazgeç',
          confirmButtonColor: '#dc2626',
        }).then(function (r) {
          if (r.isConfirmed) restDurumSet(platform, false);
        });
      } else {
        restDurumSet(platform, true);
      }
      return;
    }
    if (action === 'settings-open') {
      settingsModal(true);
      refreshPlatformAyar();
      return;
    }
    if (action === 'settings-close') {
      settingsModal(false);
      return;
    }
    if (action === 'settings-save') {
      savePlatformAyar();
    }
  }

  function ensureDates() {
    if (!state.bas) state.bas = todayYmd();
    if (!state.bit) state.bit = todayYmd();
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.paketSiparis = {
    name: 'paket-siparis',
    path: '/paket-siparis',
    mount: function (el) {
      state.destroyed = false;
      state.loading = false;
      state.liste = 'gelen';
      state.bas = todayYmd();
      state.bit = todayYmd();
      state.durum = 'hepsi';
      state.kanal = 'hepsi';
      state.secim = 0;
      state.lastPaketCount = null;
      state.listeFp = '';
      state.orders = {};
      state.listeIds = [];
      document.body.classList.add(BODY, 'gm-route-fullscreen');
      ensureDates();
      el.innerHTML = shellHtml();
      state.rootEl = document.getElementById(ROOT_ID) || el;
      state.rootEl.addEventListener('click', onClick);
      tickTime();
      state.tickTimer = window.setInterval(tickTime, 15000);
      state.prepTimer = window.setInterval(prepTick, 1000);
      load();
      pollBildirim();

      // WS açıkken anlık; kopunca 12sn yedek poll
      if (state.onLiveUpdated) {
        window.removeEventListener('gm-live-updated', state.onLiveUpdated);
      }
      state.onLiveUpdated = function () {
        if (state.destroyed || document.hidden) return;
        if (state.liveDebounce) return;
        state.liveDebounce = window.setTimeout(function () {
          state.liveDebounce = null;
          if (state.destroyed) return;
          pollBildirim();
          if (state.liste === 'gelen') load();
        }, 80);
      };
      window.addEventListener('gm-live-updated', state.onLiveUpdated);

      if (state.pollTimer) {
        clearInterval(state.pollTimer);
        state.pollTimer = null;
      }
      state.pollTimer = window.setInterval(function () {
        if (state.destroyed || document.hidden) return;
        try {
          if (api() && typeof api().isPanelLivePipelineRunning === 'function' && api().isPanelLivePipelineRunning()) {
            return;
          }
        } catch (eWs) {
          /* ignore */
        }
        pollBildirim();
      }, 12000);
    },
    unmount: function () {
      state.destroyed = true;
      if (state.rootEl) {
        try {
          state.rootEl.removeEventListener('click', onClick);
        } catch (e) {}
      }
      state.rootEl = null;
      document.body.classList.remove(BODY, 'gm-route-fullscreen');
      if (state.pollTimer) {
        clearInterval(state.pollTimer);
        state.pollTimer = null;
      }
      if (state.tickTimer) {
        clearInterval(state.tickTimer);
        state.tickTimer = null;
      }
      if (state.prepTimer) {
        clearInterval(state.prepTimer);
        state.prepTimer = null;
      }
      if (state.liveDebounce) {
        clearTimeout(state.liveDebounce);
        state.liveDebounce = null;
      }
      if (state.onLiveUpdated) {
        window.removeEventListener('gm-live-updated', state.onLiveUpdated);
        state.onLiveUpdated = null;
      }
    },
  };
})(window, document);

/* opt-detail-render 20260731c */
