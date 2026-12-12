/**
 * Ayarlar — panel Pro işletme ayarları + Electron program ayarları
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-ayarlar-body';
  var state = {
    destroyed: false,
    data: null,
    sekme: 'genel',
    invTab: 'kurumsal',
    logoBase64: '',
    program: null,
    displayInfo: null,
    services: null,
    busy: false,
    toastTimer: null,
    tickTimer: null,
    konumMap: null,
    konumMarker: null,
    hubKapakBase64: '',
    lanPairTick: null,
    lanPairEsc: null,
  };

  function canManageSettings() {
    return !(state.data && state.data.can_manage === false);
  }

  function api() {
    return window.GmLocalApi;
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

  function qrDataUrl(text, size) {
    size = size || 200;
    try {
      if (!text || typeof window.QRious !== 'function') return '';
      var c = document.createElement('canvas');
      new window.QRious({ element: c, value: String(text), size: size, level: 'M' });
      return c.toDataURL('image/png');
    } catch (e) {
      return '';
    }
  }

  function media(path) {
    return api().mediaUrl ? api().mediaUrl(path) : path;
  }

  function toast(msg, tone) {
    var el = document.getElementById('gm-ay-toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'gm-ay-toast' + (tone === 'red' ? ' is-err' : ' is-ok');
    el.style.display = 'block';
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      el.style.display = 'none';
    }, 2800);
  }

  function overlayLocalOkcCihaz(opts) {
    opts = opts || {};
    if (!window.GmHost || typeof window.GmHost.getOkcCihaz !== 'function') {
      return Promise.resolve();
    }
    var skipSync = !!opts.skipSync;
    var syncFirst =
      !skipSync && typeof window.GmHost.syncOkcFromPanel === 'function'
        ? window.GmHost.syncOkcFromPanel().catch(function () {
            return null;
          })
        : Promise.resolve();
    return syncFirst
      .then(function () {
        return window.GmHost.getOkcCihaz(skipSync ? { localOnly: true } : {});
      })
      .then(function (r) {
        if (!r || !r.ok || !r.cihaz) return;
        if (!state.data) state.data = {};
        if (!state.data.okc) state.data.okc = {};
        var o = state.data.okc;
        var c = r.cihaz;
        Object.keys(c).forEach(function (k) {
          if (k === 'client_secret' || k === 'cloud_client_secret') return;
          if (c[k] == null || c[k] === '') return;
          o[k] = c[k];
        });
        if (c.api_base_url && !o.cloud_api_base) o.cloud_api_base = c.api_base_url;
        if (c.client_secret_set) o.client_secret_set = true;
        if (c.connection_type) window.GM_OKC_CONNECTION_TYPE = String(c.connection_type);
      })
      .catch(function () {});
  }

  function parseHashSekme() {
    var h = String(location.hash || '');
    var m = h.match(/[?&]sekme=([^&]+)/);
    if (m) return decodeURIComponent(m[1]);
    m = h.match(/#\/ayarlar\/([^/?]+)/);
    if (m) return decodeURIComponent(m[1]);
    return 'genel';
  }

  function setHashSekme(sekme) {
    var base = '#/ayarlar';
    if (sekme && sekme !== 'genel') base += '?sekme=' + encodeURIComponent(sekme);
    if (location.hash !== base) {
      try {
        history.replaceState(null, '', base);
      } catch (e) {
        location.hash = base;
      }
    }
  }

  function userName() {
    return (state.data && state.data.kullanici_adi) || 'Personel';
  }

  function isletme() {
    return (state.data && state.data.isletme) || {};
  }

  function sekmeler() {
    return (state.data && state.data.sekmeler) || {};
  }

  function shellHtml() {
    return (
      '<div class="gm-pro-ayarlar" id="gm-ay-root">' +
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' + (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'AYARLAR' }) : '') + '</div>' +
      '</div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<div class="gm-pro-ay-time" id="gmProAyTime">--:--</div>' +
      '<div class="gm-pro-ay-user"><i class="fas fa-user"></i><div><span>' +
      esc(userName()) +
      '</span><small>PERSONEL</small></div></div></div></header>' +
      '<div class="gm-pro-ay-main">' +
      '<aside class="gm-pro-ay-sidebar">' +
      '<div class="gm-pro-ay-nav-label">İşletme</div>' +
      '<div class="gm-pro-ay-menu" id="gm-ay-menu"></div>' +
      '<div class="gm-pro-ay-nav-label gm-pro-ay-nav-label--tools">Araçlar</div>' +
      '<a href="#/yazicilar-mutfak" class="gm-pro-ay-item gm-pro-ay-item--link"><i class="fas fa-print"></i> Yazıcılar</a>' +
      '<a href="#/fis-sablonlari" class="gm-pro-ay-item gm-pro-ay-item--link"><i class="fas fa-magic"></i> Fiş Şablonu Tasarımcısı</a>' +
      '<a href="#/destek" class="gm-pro-ay-item gm-pro-ay-item--link"><i class="fas fa-headset"></i> Destek</a>' +
      '</aside>' +
      '<section class="gm-pro-ay-content">' +
      '<div class="gm-pro-ay-headrow">' +
      '<div class="gm-pro-ay-headrow-text">' +
      '<div class="gm-pro-ay-section-title" id="gm-ay-title">GENEL</div>' +
      '<p class="gm-pro-ay-head-desc" id="gm-ay-desc"></p></div>' +
      '<button type="button" class="gm-pro-ay-save-top" id="gm-ay-save-top"><i class="fas fa-check"></i> Kaydet</button>' +
      '</div>' +
      '<div class="ay-page ay-rows" id="gm-ay-body">' +
      '<div class="ay-panel ay-panel--loading"><div class="ay-loading-spinner"></div><p>Ayarlar yükleniyor…</p></div></div>' +
      '<div class="gm-pro-ay-savebar"><button type="button" class="gm-pro-ay-save" id="gm-ay-save"><i class="fas fa-check"></i> Değişiklikleri kaydet</button></div>' +
      '</section></div>' +
      '<div id="gm-ay-toast" class="gm-ay-toast" style="display:none"></div></div>'
    );
  }

  function tickTime() {
    var el = document.getElementById('gmProAyTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function renderMenu() {
    var menu = document.getElementById('gm-ay-menu');
    if (!menu) return;
    var keys = Object.keys(sekmeler());
    menu.innerHTML = keys
      .map(function (k) {
        var s = sekmeler()[k];
        return (
          '<button type="button" class="gm-pro-ay-item' +
          (state.sekme === k ? ' is-active' : '') +
          '" data-sekme="' +
          esc(k) +
          '"><i class="' +
          esc(s.icon || 'fas fa-cog') +
          '"></i><span class="gm-pro-ay-item-text"><span class="gm-pro-ay-item-label">' +
          esc(s.label) +
          '</span>' +
          (s.hint
            ? '<span class="gm-pro-ay-item-hint">' + esc(s.hint) + '</span>'
            : '') +
          '</span></button>'
        );
      })
      .join('');
  }

  function panel(title, icon, hint, body, extraHead) {
    return (
      '<section class="ay-panel">' +
      '<div class="ay-section-head"><div class="ay-section-head-main">' +
      '<span class="ay-section-icon"><i class="' +
      esc(icon) +
      '"></i></span>' +
      '<div class="ay-section-copy"><h2>' +
      esc(title) +
      '</h2><p>' +
      esc(hint) +
      '</p></div></div>' +
      (extraHead || '') +
      '</div><div class="ay-section-body">' +
      body +
      '</div></section>'
    );
  }

  function choiceCard(name, value, checked, title, hint, icon) {
    return (
      '<label class="ay-choice' +
      (checked ? ' is-on' : '') +
      '"><input type="radio" name="' +
      esc(name) +
      '" value="' +
      esc(value) +
      '"' +
      (checked ? ' checked' : '') +
      '>' +
      (icon ? '<span class="ay-choice-icon"><i class="' + esc(icon) + '"></i></span>' : '') +
      '<span class="ay-choice-copy"><strong>' +
      esc(title) +
      '</strong><small>' +
      esc(hint) +
      '</small></span></label>'
    );
  }

  function checkRow(name, checked, title) {
    return (
      '<label class="ay-check-row"><input type="checkbox" name="' +
      esc(name) +
      '" value="1"' +
      (checked ? ' checked' : '') +
      '><span>' +
      esc(title) +
      '</span></label>'
    );
  }

  function field(label, name, value, attrs) {
    attrs = attrs || {};
    var type = attrs.type || 'text';
    return (
      '<div class="' +
      (attrs.full ? 'ay-inv-full' : '') +
      '"><label class="ay-label" for="ay_' +
      esc(name) +
      '">' +
      esc(label) +
      '</label><input class="ay-form-input" id="ay_' +
      esc(name) +
      '" name="' +
      esc(name) +
      '" type="' +
      esc(type) +
      '" value="' +
      esc(value) +
      '"' +
      (attrs.placeholder ? ' placeholder="' + esc(attrs.placeholder) + '"' : '') +
      (attrs.maxlength ? ' maxlength="' + attrs.maxlength + '"' : '') +
      (attrs.min != null ? ' min="' + esc(attrs.min) + '"' : '') +
      (attrs.max != null ? ' max="' + esc(attrs.max) + '"' : '') +
      (attrs.step != null ? ' step="' + esc(attrs.step) + '"' : '') +
      (attrs.readonly ? ' readonly' : '') +
      (attrs.inputmode ? ' inputmode="' + esc(attrs.inputmode) + '"' : '') +
      '></div>'
    );
  }

  function toggleRow(title, hint, name, checked) {
    return (
      '<div class="ay-toggle-row"><div><p class="ay-toggle-row__title">' +
      esc(title) +
      '</p><p class="ay-toggle-row__hint">' +
      esc(hint) +
      '</p></div><input type="checkbox" class="ay-switch" name="' +
      esc(name) +
      '" value="1"' +
      (checked ? ' checked' : '') +
      '></div>'
    );
  }

  function renderGenel() {
    var i = isletme();
    var logo = i.logo_url ? media(i.logo_url) : '';
    var kontur = (state.data && state.data.oturma_kontur) || { aktif: false, kurallar: [], gorunum: 'pro', tam_kart: false };
    var gors = (state.data && state.data.oturma_kontur_gorunumler) || {};
    var gorsOpts = Object.keys(gors)
      .map(function (k) {
        return (
          '<option value="' +
          esc(k) +
          '"' +
          ((kontur.gorunum || 'pro') === k ? ' selected' : '') +
          '>' +
          esc(gors[k]) +
          '</option>'
        );
      })
      .join('');

    var kurallar = Array.isArray(kontur.kurallar) ? kontur.kurallar : [];
    var kuralHtml = kurallar
      .map(function (k, idx) {
        return (
          '<div class="oturma-kontur-row" data-idx="' +
          idx +
          '">' +
          '<input type="text" name="oturma_kontur_etiket[]" class="ay-form-input" value="' +
          esc(k.etiket || '') +
          '" placeholder="Etiket">' +
          '<input type="number" name="oturma_kontur_dakika[]" class="ay-form-input" value="' +
          esc(k.dakika != null ? k.dakika : 0) +
          '" min="0">' +
          '<input type="color" name="oturma_kontur_renk[]" class="ay-form-input" value="' +
          esc(k.renk || '#ef4444') +
          '" style="height:40px;padding:3px">' +
          '<button type="button" class="js-kontur-del ay-kontur-del">Sil</button></div>'
        );
      })
      .join('');

    var dilHtml = '';
    if (state.data && state.data.modules && state.data.modules.panel_dil) {
      var diller = state.data.panel_diller || [];
      dilHtml =
        panel(
          'Panel dili',
          'fas fa-language',
          'Yönetim paneli görüntüleme dili',
          '<select name="panel_dil_kodu" class="ay-form-input">' +
          diller
            .map(function (d) {
              return (
                '<option value="' +
                esc(d.kod) +
                '"' +
                (i.panel_dil_kodu === d.kod ? ' selected' : '') +
                '>' +
                esc((d.emoji || '') + ' ' + (d.yerel || d.etiket || d.kod)) +
                '</option>'
              );
            })
            .join('') +
          '</select>'
        );
    }

    return (
      '<div class="ay-row ay-row--top">' +
      '<div class="ay-col">' +
      panel(
        'Kimlik',
        'fas fa-store',
        'Logo ve görünen ad',
        '<div class="ay-kimlik"><div class="ay-kimlik-preview"><div class="ay-kimlik-preview__logo" id="ay-logo-preview">' +
        (logo
          ? '<img src="' + esc(logo) + '" alt="">'
          : '<i class="fa-solid fa-store text-lg"></i>') +
        '</div><div class="min-w-0 flex-1"><p class="ay-kimlik-preview__eyebrow">Menü önizleme</p>' +
        '<p class="ay-kimlik-preview__name" id="ay-name-preview">' +
        esc(i.isletme_adi) +
        '</p><label class="ay-kimlik-upload-btn"><i class="fas fa-upload text-[10px]"></i> Logo yükle' +
        '<input type="file" id="ay-logo-file" class="hidden" accept="image/jpeg,image/png,image/webp,image/*"></label></div></div>' +
        field('İşletme adı', 'isletme_adi', i.isletme_adi, { placeholder: 'Örn: Gazi Cafe' }) +
        '<div class="ay-kimlik-menu"><label class="ay-label">Menü adresi</label>' +
        '<div class="ay-kimlik-menu-row"><span class="ay-kimlik-menu-url">' +
        esc(i.menu_label) +
        '</span></div></div></div>'
      ) +
      '</div><div class="ay-col">' +
      panel(
        'İletişim',
        'far fa-address-book',
        'Sosyal, e-posta ve saatler',
        field('Instagram', 'instagram', i.instagram, { placeholder: '@kullaniciadi' }) +
        field('WhatsApp', 'whatsapp', i.whatsapp, { type: 'tel', placeholder: '5xx xxx xx xx' }) +
        field('E-posta', 'isletme_email', i.isletme_email, { type: 'email' }) +
        '<div class="ay-iletisim-hours__times">' +
        '<input type="time" name="acilis_saati" class="ay-form-input" value="' +
        esc(i.acilis_saati) +
        '"><span>–</span>' +
        '<input type="time" name="kapanis_saati" class="ay-form-input" value="' +
        esc(i.kapanis_saati) +
        '"></div>'
      ) +
      '</div><div class="ay-col ay-col--qr">' +
      panel(
        'QR menü',
        'fas fa-qrcode',
        'Müşteri deneyimi',
        '<div class="ay-qr-list">' +
        '<label class="ay-qr-item"><span class="ay-qr-item__text"><span class="ay-qr-item__title">Sipariş alınsın</span>' +
        '<span class="ay-qr-item__hint">Menüden sepet ve sipariş</span></span>' +
        '<input type="checkbox" name="qr_siparis_aktif" value="1" class="ay-switch"' +
        (i.qr_siparis_aktif ? ' checked' : '') +
        '></label>' +
        '<label class="ay-qr-item"><span class="ay-qr-item__text"><span class="ay-qr-item__title">Masa hesabım</span>' +
        '<span class="ay-qr-item__hint">Açık adisyon görüntüleme</span></span>' +
        '<input type="checkbox" name="masa_hesap_menu_aktif" value="1" class="ay-switch"' +
        (i.masa_hesap_menu_aktif ? ' checked' : '') +
        '></label>' +
        '<label class="ay-qr-item"><span class="ay-qr-item__text"><span class="ay-qr-item__title">Konum doğrulaması</span>' +
        '<span class="ay-qr-item__hint">Siparişte GPS kontrolü</span></span>' +
        '<input type="checkbox" name="konum_dogrulama_aktif" value="1" class="ay-switch"' +
        (i.konum_dogrulama_aktif ? ' checked' : '') +
        '></label></div>'
      ) +
      '</div></div>' +
      dilHtml +
      panel(
        'Zamanlı mutfak fişi',
        'fas fa-clock',
        'Rezervasyon siparişinde fiş saati seçilebilir',
        toggleRow(
          'Modül açık',
          'Sipariş gönderirken mutfak fişi saatini girebilirsiniz. Boş bırakılırsa fiş hemen çıkar.',
          'zamanli_mutfak_fis_aktif',
          !!i.zamanli_mutfak_fis_aktif
        ),
        ''
      ) +
      panel(
        'Masa oturma konturu',
        'fas fa-border-all',
        'Dolu masada süreye göre çerçeve rengi',
        toggleRow('Kontur aktif', 'Dolu masalarda süreye göre renkli çerçeve', 'masa_oturma_kontur_aktif', kontur.aktif) +
        '<div style="margin-top:12px">' +
        '<label class="ay-label">Görünüm</label><select name="masa_oturma_kontur_gorunum" class="ay-form-input">' +
        gorsOpts +
        '</select></div>' +
        '<div style="margin-top:12px">' +
        toggleRow(
          'Tam kart rengi',
          'Açıkken dolu masa kartının tamamını boyar.',
          'masa_oturma_kontur_tam_kart',
          kontur.tam_kart
        ) +
        '</div>' +
        '<div id="ay-kontur-rows" class="ay-check-list" style="margin-top:12px">' +
        kuralHtml +
        '</div>' +
        '<button type="button" id="ay-kontur-ekle" class="ay-btn-ghost" style="margin-top:12px"><i class="fas fa-plus"></i> Kural ekle</button>',
        ''
      )
    );
  }

  function destroyKonumMap() {
    if (state.konumMap) {
      try {
        state.konumMap.remove();
      } catch (e) {
        /* ignore */
      }
    }
    state.konumMap = null;
    state.konumMarker = null;
  }

  function parseCoord(v, fallback) {
    var n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
    return isFinite(n) ? n : fallback;
  }

  function setKonumInputs(lat, lng) {
    var e = document.getElementById('ay_enlem') || document.querySelector('[name="enlem"]');
    var b = document.getElementById('ay_boylam') || document.querySelector('[name="boylam"]');
    if (e) e.value = String(Number(lat).toFixed(6));
    if (b) b.value = String(Number(lng).toFixed(6));
  }

  function moveKonumMarker(lat, lng, zoom) {
    if (!state.konumMap || !state.konumMarker || !window.L) return;
    var ll = L.latLng(lat, lng);
    state.konumMarker.setLatLng(ll);
    state.konumMap.setView(ll, zoom != null ? zoom : Math.max(state.konumMap.getZoom(), 16));
  }

  /** Leaflet PNG yolu gm-ui:// altında kırılabiliyor — SVG pin kullan */
  function konumPinIcon() {
    return L.divIcon({
      className: 'ay-konum-marker',
      html:
        '<span class="ay-konum-marker-pin" aria-hidden="true">' +
        '<svg viewBox="0 0 24 36" width="28" height="42" xmlns="http://www.w3.org/2000/svg">' +
        '<path fill="var(--pro-ms-accent,#1976d2)" stroke="#fff" stroke-width="1.5" ' +
        'd="M12 1C6.5 1 2 5.5 2 11c0 7.5 10 23 10 23s10-15.5 10-23C22 5.5 17.5 1 12 1z"/>' +
        '<circle cx="12" cy="11" r="3.5" fill="#fff"/>' +
        '</svg></span>',
      iconSize: [28, 42],
      iconAnchor: [14, 40],
      popupAnchor: [0, -36],
    });
  }

  function leafletImageUrl(file) {
    try {
      return new URL('css/vendor/leaflet/images/' + file, window.location.href).href;
    } catch (e) {
      return 'css/vendor/leaflet/images/' + file;
    }
  }

  function initKonumMap() {
    destroyKonumMap();
    var el = document.getElementById('ay-konum-map');
    if (!el || !window.L) return;

    if (L.Icon && L.Icon.Default) {
      L.Icon.Default.mergeOptions({
        iconUrl: leafletImageUrl('marker-icon.png'),
        iconRetinaUrl: leafletImageUrl('marker-icon-2x.png'),
        shadowUrl: leafletImageUrl('marker-shadow.png'),
      });
    }

    var i = isletme();
    var lat = parseCoord(i.enlem, 41.0082);
    var lng = parseCoord(i.boylam, 28.9784);
    var map = L.map(el, { zoomControl: true, attributionControl: true }).setView([lat, lng], 15);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    var marker = L.marker([lat, lng], { draggable: true, icon: konumPinIcon() }).addTo(map);
    marker.on('dragend', function () {
      var p = marker.getLatLng();
      setKonumInputs(p.lat, p.lng);
    });
    map.on('click', function (ev) {
      marker.setLatLng(ev.latlng);
      setKonumInputs(ev.latlng.lat, ev.latlng.lng);
    });
    state.konumMap = map;
    state.konumMarker = marker;
    window.setTimeout(function () {
      try {
        map.invalidateSize();
      } catch (eInv) {
        /* ignore */
      }
    }, 80);
    window.setTimeout(function () {
      try {
        map.invalidateSize();
      } catch (eInv2) {
        /* ignore */
      }
    }, 320);
  }

  function geoOnce(options) {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) {
        reject({ code: 0, message: 'no_geo' });
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, reject, options);
    });
  }

  function ipApproxLocation() {
    return fetch('https://get.geojs.io/v1/ip/geo.json', { credentials: 'omit' })
      .then(function (r) {
        if (!r.ok) throw new Error('ip_fail');
        return r.json();
      })
      .then(function (j) {
        var lat = parseFloat(j && j.latitude);
        var lng = parseFloat(j && j.longitude);
        if (!isFinite(lat) || !isFinite(lng)) throw new Error('ip_bad');
        return { lat: lat, lng: lng, approx: true };
      });
  }

  function findMyLocation() {
    var btn = document.getElementById('ay-find-me');
    if (btn) {
      btn.disabled = true;
      btn.classList.add('is-busy');
    }
    toast('Konum alınıyor…');

    function done(lat, lng, approx) {
      setKonumInputs(lat, lng);
      moveKonumMarker(lat, lng, approx ? 13 : 17);
      toast(approx ? 'Yaklaşık konum bulundu (IP). Pin’i işletmenize kaydırın.' : 'Konum bulundu');
    }

    function fail(msg) {
      toast(msg || 'Konum alınamadı. Haritadan işaretleyin.', 'red');
    }

    function finish() {
      if (btn) {
        btn.disabled = false;
        btn.classList.remove('is-busy');
      }
    }

    var arm =
      window.GmHost && typeof window.GmHost.allowGeolocationOnce === 'function'
        ? window.GmHost.allowGeolocationOnce().catch(function () {
            return null;
          })
        : Promise.resolve();

    arm
      .then(function () {
        return geoOnce({ enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 }).catch(function () {
          return geoOnce({ enableHighAccuracy: true, timeout: 18000, maximumAge: 0 });
        });
      })
      .then(function (pos) {
        done(pos.coords.latitude, pos.coords.longitude, false);
      })
      .catch(function (err) {
        return ipApproxLocation()
          .then(function (p) {
            done(p.lat, p.lng, true);
          })
          .catch(function () {
            var code = err && err.code;
            fail(
              code === 1
                ? 'Konum izni verilmedi. Windows konum servisini açıp tekrar deneyin veya haritadan işaretleyin.'
                : 'Konum alınamadı. Haritaya tıklayarak veya pin sürükleyerek işaretleyin.'
            );
          });
      })
      .then(finish, finish);
  }

  function hideAdresResults() {
    var box = document.getElementById('ay-adres-results');
    if (box) {
      box.hidden = true;
      box.innerHTML = '';
    }
  }

  function showAdresResults(list) {
    var box = document.getElementById('ay-adres-results');
    if (!box) return;
    if (!list || !list.length) {
      hideAdresResults();
      return;
    }
    box.hidden = false;
    box.innerHTML = list
      .map(function (r, idx) {
        return (
          '<button type="button" class="ay-adres-result" data-idx="' +
          idx +
          '" data-lat="' +
          esc(r.lat) +
          '" data-lng="' +
          esc(r.lng) +
          '"><i class="fas fa-map-marker-alt"></i><span>' +
          esc(r.label) +
          '</span></button>'
        );
      })
      .join('');
    box.querySelectorAll('.ay-adres-result').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var lat = parseFloat(btn.getAttribute('data-lat'));
        var lng = parseFloat(btn.getAttribute('data-lng'));
        if (!isFinite(lat) || !isFinite(lng)) return;
        setKonumInputs(lat, lng);
        moveKonumMarker(lat, lng, 17);
        var inp = document.getElementById('ay-adres-ara');
        if (inp) inp.value = btn.querySelector('span') ? btn.querySelector('span').textContent : inp.value;
        hideAdresResults();
        toast('Adres seçildi — kaydetmeyi unutmayın');
      });
    });
  }

  function searchAddress() {
    var inp = document.getElementById('ay-adres-ara');
    var btn = document.getElementById('ay-adres-ara-btn');
    var q = inp ? String(inp.value || '').trim() : '';
    if (q.length < 3) {
      toast('En az 3 karakter yazın', 'red');
      return;
    }
    if (btn) {
      btn.disabled = true;
      btn.classList.add('is-busy');
    }
    hideAdresResults();
    toast('Adres aranıyor…');
    api()
      .postForm('/islem/konum-geocode.php', { q: q })
      .then(function (res) {
        if (btn) {
          btn.disabled = false;
          btn.classList.remove('is-busy');
        }
        if (!res || !res.ok || !Array.isArray(res.results) || !res.results.length) {
          toast((res && res.mesaj) || 'Adres bulunamadı', 'red');
          return;
        }
        if (res.results.length === 1) {
          var one = res.results[0];
          setKonumInputs(one.lat, one.lng);
          moveKonumMarker(one.lat, one.lng, 17);
          if (inp && one.label) inp.value = one.label;
          hideAdresResults();
          toast('Adres bulundu — kaydetmeyi unutmayın');
          return;
        }
        showAdresResults(res.results);
        toast(res.results.length + ' sonuç — birini seçin');
      })
      .catch(function () {
        if (btn) {
          btn.disabled = false;
          btn.classList.remove('is-busy');
        }
        toast('Adres aranamadı', 'red');
      });
  }

  function renderKonum() {
    var i = isletme();
    return panel(
      'Konum',
      'fas fa-location-dot',
      'Harita, adres arama ve GPS',
      '<p class="ay-hint" style="margin-top:0;margin-bottom:12px">Adres yazıp arayın, pin’i sürükleyin veya haritaya tıklayın.</p>' +
      '<div class="ay-adres-ara-wrap">' +
      '<div class="ay-adres-ara-row">' +
      '<input type="text" id="ay-adres-ara" class="ay-form-input" placeholder="Örn: Kadıköy, Caferağa Mah. Moda Cd." autocomplete="street-address" enterkeyhint="search">' +
      '<button type="button" id="ay-adres-ara-btn" class="ay-btn-primary ay-adres-ara-btn"><i class="fas fa-search"></i> Ara</button>' +
      '</div>' +
      '<div id="ay-adres-results" class="ay-adres-results" hidden></div>' +
      '</div>' +
      '<div class="ay-map-frame"><div id="ay-konum-map" class="ay-konum-map" role="application" aria-label="İşletme konumu haritası"></div></div>' +
      '<div class="ay-inv-fields" style="margin-top:14px">' +
      field('Enlem', 'enlem', i.enlem, { readonly: true }) +
      field('Boylam', 'boylam', i.boylam, { readonly: true }) +
      field('Tolerans (m)', 'tolerans_metre', i.tolerans_metre, { type: 'number', placeholder: '100' }) +
      '</div>',
      '<button type="button" id="ay-find-me" class="ay-btn-secondary ay-find-me-btn"><i class="fas fa-crosshairs"></i> Yerimi bul</button>'
    );
  }

  function renderGuvenlik() {
    var i = isletme();
    var kn = (state.data && state.data.kalem_not) || {};
    var mod = i.hizli_siparis_onay_modu || 'direkt';
    var odeme = (state.data && state.data.odeme_yontem_aktif_sayisi) || 0;
    return (
      '<div class="ay-row ay-row--guvenlik">' +
      panel(
        'Güvenlik',
        'fas fa-shield-halved',
        'PIN ve onaylar',
        field('İptal PIN (6 hane)', 'iptal_pin', canManageSettings() ? i.iptal_pin : '', {
          maxlength: 6,
          inputmode: 'numeric',
          placeholder: '••••••',
        }) +
        '<div class="ay-guvenlik-toggles">' +
        toggleRow('Ürün silmede PIN', 'Kapalıyken yalnızca onay sorulur.', 'masa_silme_pin_aktif', i.masa_silme_pin_aktif) +
        toggleRow('Servis / indirimde PIN', 'Kapalıyken yalnızca onay sorulur.', 'masa_ekstra_pin_aktif', i.masa_ekstra_pin_aktif) +
        '<div style="margin-top:16px;padding-top:16px;border-top:1px solid #f1f5f9"><p class="ay-toggle-row__title">Hızlı sipariş akışı</p>' +
        '<p class="ay-toggle-row__hint" style="margin-bottom:10px">Gönderince adisyona mı, önce onay mı?</p>' +
        '<label class="ay-option-card' +
        (mod === 'direkt' ? ' is-on' : '') +
        '"><input type="radio" name="hizli_siparis_onay_modu" value="direkt"' +
        (mod === 'direkt' ? ' checked' : '') +
        '><span><strong>Doğrudan adisyona</strong><small>Hemen mutfak ve adisyon.</small></span></label>' +
        '<label class="ay-option-card' +
        (mod === 'onay_kuyrugu' ? ' is-on' : '') +
        '"><input type="radio" name="hizli_siparis_onay_modu" value="onay_kuyrugu"' +
        (mod === 'onay_kuyrugu' ? ' checked' : '') +
        '><span><strong>Önce Siparişler’de onay</strong><small>Onaylanınca adisyona gider.</small></span></label></div>' +
        '<div style="margin-top:16px;padding-top:16px;border-top:1px solid #f1f5f9"><p class="ay-toggle-row__title" style="margin-bottom:8px">Kalem notları</p>' +
        '<label class="ay-label">Hazır etiketler (satır satır)</label>' +
        '<textarea name="masa_kalem_not_etiketleri" rows="5" class="ay-form-textarea" placeholder="Az pişmiş&#10;Sos yok">' +
        esc(kn.etiket_metni || '') +
        '</textarea>' +
        toggleRow('Hızlı rakam tuşları (0–9)', 'Not penceresinde rakam seçimi', 'masa_kalem_not_rakamlar_aktif', kn.rakamlar_aktif) +
        '</div></div>'
      ) +
      panel(
        'Ödeme yöntemleri',
        'fas fa-wallet',
        'Nakit, kart ve özel yöntemler',
        '<p class="ay-toggle-row__title">' +
        odeme +
        ' aktif yöntem</p>' +
        '<p class="ay-hint">Detaylı düzenleme için ödeme yöntemleri sayfasını kullanın.</p>'
      ) +
      panel(
        'Entegrasyon',
        'fas fa-plug',
        'API anahtarı',
        !canManageSettings()
          ? '<p class="ay-toggle-row__title">API anahtarı yalnızca yönetici tarafından görülür.</p>'
          : (i.api_secret_key
          ? '<label class="ay-label">API anahtarı</label><div style="position:relative"><input type="password" id="ay-api-key" readonly class="ay-form-input" style="font-family:ui-monospace,monospace;font-size:11px;padding-right:42px" value="' +
          esc(i.api_secret_key) +
          '"><button type="button" id="ay-api-toggle" class="ay-btn-ghost" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);padding:6px 8px"><i class="fas fa-eye"></i></button></div>'
          : (i.has_api_key
            ? '<p class="ay-toggle-row__title">API anahtarı kayıtlı (gizli).</p>'
            : '<p class="ay-toggle-row__title">Henüz API anahtarı yok.</p>')) +
        (canManageSettings()
          ? '<button type="button" id="ay-api-create" class="ay-btn-primary" style="margin-top:12px">Yeni anahtar oluştur</button>'
          : ''),
      ) +
      '</div>'
    );
  }

  function renderFatura() {
    var f = (state.data && state.data.fatura) || {};
    var tip = state.invTab || f.aktif_tip || 'kurumsal';
    return (
      panel(
        'Fatura',
        'fas fa-file-invoice',
        'Kurumsal veya şahıs profili',
        '<div class="ay-inv-tabs">' +
        '<button type="button" class="ay-inv-tab inv-tab-el' +
        (tip === 'kurumsal' ? ' is-on' : '') +
        '" data-inv="kurumsal">Kurumsal</button>' +
        '<button type="button" class="ay-inv-tab inv-tab-el' +
        (tip === 'sahis' ? ' is-on' : '') +
        '" data-inv="sahis">Şahıs</button></div>' +
        field('Cep telefonu', 'telefon', f.telefon, { type: 'tel', placeholder: '05XX XXX XX XX', inputmode: 'tel', maxlength: 16 }) +
        '<p class="ay-hint">Kayıt ve hatırlatma SMS’leri bu numaraya gider.</p>' +
        '<div id="ay-inv-kurumsal" class="ay-inv-fields"' +
        (tip === 'kurumsal' ? '' : ' style="display:none"') +
        '>' +
        field('Resmi ünvan', 'kurumsal_unvan', f.kurumsal_unvan, { full: true }) +
        field('Vergi dairesi', 'kurumsal_vd', f.kurumsal_vd) +
        field('Vergi no', 'kurumsal_vno', f.kurumsal_vno) +
        '<div class="ay-inv-full"><label class="ay-label">Adres</label><textarea name="kurumsal_adres" rows="2" class="ay-form-textarea">' +
        esc(f.kurumsal_adres) +
        '</textarea></div>' +
        field('İl', 'kurumsal_il', f.kurumsal_il) +
        field('İlçe', 'kurumsal_ilce', f.kurumsal_ilce) +
        '</div>' +
        '<div id="ay-inv-sahis" class="ay-inv-fields"' +
        (tip === 'sahis' ? '' : ' style="display:none"') +
        '>' +
        field('Ad soyad', 'sahis_ad_soyad', f.sahis_ad_soyad, { full: true }) +
        field('T.C. kimlik no', 'sahis_tc', f.sahis_tc, { maxlength: 11, inputmode: 'numeric' }) +
        '<div class="ay-inv-full"><label class="ay-label">Adres</label><textarea name="sahis_adres" rows="2" class="ay-form-textarea">' +
        esc(f.sahis_adres) +
        '</textarea></div>' +
        field('İl', 'sahis_il', f.sahis_il) +
        field('İlçe', 'sahis_ilce', f.sahis_ilce) +
        '</div>' +
        '<input type="hidden" name="fatura_aktif_tip" id="ay-fatura-aktif-tip" value="' +
        esc(tip) +
        '">' +
        '<p class="ay-hint" style="margin-top:12px">Ödeme ve e-faturada kullanılacak profil üstteki sekmedir.</p>'
      )
    );
  }

  function programDefaults() {
    return {
      panelBaseUrl: 'https://gazimenu.com.tr',
      gaziRoot: 'C:\\Program Files\\GaziMenu',
      autoStartChrome: true,
      autoStartPrintAgent: true,
      autoStartOkcAgent: true,
      lanHubEnabled: true,
      lanPort: 8787,
      secondaryDisplayMode: 'none',
      windowMode: 'fullscreen',
      kitchenPrintMode: 'local',
      deviceRole: 'kasa',
      deviceLabel: '',
      venueDevices: { kasa: 1, garson: 0 },
    };
  }

  function resolveProgramSettings() {
    var boot =
      (window.GM_DESKTOP_BOOTSTRAP && window.GM_DESKTOP_BOOTSTRAP.settings) ||
      window.GM_DESKTOP_SETTINGS ||
      {};
    return Object.assign({}, programDefaults(), boot, state.program || {});
  }

  function resolveServices() {
    if (state.services) return state.services;
    if (window.GM_DESKTOP_BOOTSTRAP && window.GM_DESKTOP_BOOTSTRAP.services) {
      return window.GM_DESKTOP_BOOTSTRAP.services;
    }
    return {
      printAgent: { running: false, label: 'Yazdırma ajanı' },
      okcAgent: { running: false, label: 'OKC ajanı' },
      lanHub: { running: false, label: 'LAN hub', url: '', ip: '', port: 0 },
    };
  }

  function canSaveProgram() {
    return !!(window.GmHost && typeof window.GmHost.saveSettings === 'function');
  }

  function serviceRow(key, svc) {
    svc = svc || {};
    var on = !!svc.running;
    var extra = '';
    if (key === 'lanHub' && svc.url) {
      extra = '<small class="ay-svc-url">' + esc(svc.url) + '</small>';
    }
    return (
      '<div class="ay-svc-row" data-svc="' +
      esc(key) +
      '">' +
      '<div class="ay-svc-info">' +
      '<span class="ay-svc-dot' +
      (on ? ' is-on' : '') +
      '"></span>' +
      '<div><strong>' +
      esc(svc.label || key) +
      '</strong>' +
      '<span>' +
      (on ? 'Çalışıyor' : 'Kapalı') +
      '</span>' +
      extra +
      '</div></div>' +
      '<button type="button" class="ay-svc-restart" data-restart="' +
      esc(key) +
      '"><i class="fas fa-rotate-right"></i> Yeniden başlat</button></div>'
    );
  }

  function renderProgram() {
    var p = resolveProgramSettings();
    var d = state.displayInfo || {};
    var mode = p.secondaryDisplayMode || 'none';
    var winMode = p.windowMode === 'windowed' ? 'windowed' : 'fullscreen';
    var kitchenMode = p.kitchenPrintMode === 'agent' ? 'agent' : 'local';
    var svc = resolveServices();
    var saveOk = canSaveProgram();

    var role = p.deviceRole === 'garson' ? 'garson' : 'kasa';
    var vd = p.venueDevices && typeof p.venueDevices === 'object' ? p.venueDevices : { kasa: 1, garson: 0 };
    var kasaCount = Number(vd.kasa) || 1;
    var garsonCount = Number(vd.garson) || 0;

    return (
      '<div class="ay-program-stack">' +
      (saveOk
        ? '<div class="ay-program-banner"><i class="fas fa-info-circle"></i> Masaüstü ayarları burada yönetilir. Tray menüsüne gerek yok.</div>'
        : '<div class="ay-program-banner ay-program-banner--warn"><i class="fas fa-triangle-exclamation"></i> Ayarlar görüntüleniyor. Kaydetmek / ajanları yeniden başlatmak için uygulamayı güncelleyin (yeni Setup).</div>') +
      panel(
        'Bu PC’nin görevi',
        'fas fa-desktop',
        'Mekânda birden fazla Electron kiosk olabilir. Telefon APK sayısı buraya yazılmaz.',
        '<div class="ay-choice-grid">' +
        choiceCard(
          'deviceRole',
          'kasa',
          role === 'kasa',
          'Kasa / admin cihaz',
          'Ana kasa. LAN hub, OKC ve müşteri ekranı bu PC’de çalışabilir.',
          'fas fa-cash-register'
        ) +
        choiceCard(
          'deviceRole',
          'garson',
          role === 'garson',
          'Garson kiosk',
          'Sipariş istasyonu. LAN hub ve OKC kapalı kalır; telefonlar kasa cihazına bağlanır.',
          'fas fa-bell-concierge'
        ) +
        '</div>' +
        '<div class="ay-field-grid ay-field-grid--tight" style="margin-top:12px">' +
        field('Cihaz adı (isteğe bağlı)', 'deviceLabel', p.deviceLabel || '', {
          placeholder: 'Örn. Garson kiosk 1',
          full: true,
        }) +
        field('Kasa / admin cihaz sayısı', 'venueKasaCount', kasaCount, { type: 'number', min: 1, max: 20 }) +
        field('Garson kiosk sayısı', 'venueGarsonCount', garsonCount, { type: 'number', min: 0, max: 50 }) +
        '</div>' +
        '<p class="ay-hint">Sadece bu bilgisayara kurulan Gazi Menü uygulaması sayılır. Garson telefon uygulaması dahil değildir.</p>'
      ) +
      panel(
        'Bağlantı',
        'fas fa-link',
        'Panel ve kurulum yolu',
        '<div class="ay-field-grid">' +
        field('Panel adresi', 'panelBaseUrl', p.panelBaseUrl || '', { type: 'url', full: true }) +
        field('Kiosk klasörü', 'gaziRoot', p.gaziRoot || 'C:\\Program Files\\GaziMenu', {
          placeholder: 'C:\\Program Files\\GaziMenu',
          full: true,
        }) +
        '</div>'
      ) +
      panel(
        'Mutfak yazdırma',
        'fas fa-print',
        'Gönder / Yazdır hangi yolu kullansın?',
        '<div class="ay-choice-grid">' +
        choiceCard(
          'kitchenPrintMode',
          'local',
          kitchenMode === 'local',
          'Hemen yerel yazdır',
          'Fiş şablonu (ESC/POS) ile bu PC’den anında basar. Offline da çalışır.',
          'fas fa-bolt'
        ) +
        choiceCard(
          'kitchenPrintMode',
          'agent',
          kitchenMode === 'agent',
          'Mutfak ajanı (kuyruk)',
          'Web paneldeki gibi kuyruğa ekler; ajan şablon/PDF ile basar.',
          'fas fa-cloud-arrow-up'
        ) +
        '</div>' +
        '<p class="ay-hint">Ajan seçerseniz yazdırma ajanının açık olması gerekir. PDF modu açıksa ajan Sumatra ile basar.</p>'
      ) +
      panel(
        'Başlangıç servisleri',
        'fas fa-power-off',
        'Uygulama açılınca çalışacak bileşenler',
        '<div class="ay-check-list">' +
        checkRow('autoStartChrome', p.autoStartChrome !== false, 'Uygulama açılınca menüyü Electron ile aç') +
        checkRow(
          'autoStartPrintAgent',
          p.autoStartPrintAgent !== false,
          'Uygulama açılınca yazdırma ajanını başlat'
        ) +
        checkRow('autoStartOkcAgent', p.autoStartOkcAgent !== false, 'Uygulama açılınca OKC ajanını başlat') +
        checkRow('lanHubEnabled', p.lanHubEnabled !== false, 'LAN hub (internetsiz Wi‑Fi / yazıcı)') +
        '</div>' +
        '<div class="ay-field-grid ay-field-grid--tight">' +
        field('LAN port (telefon aynı Wi‑Fi)', 'lanPort', p.lanPort || 8787, { type: 'number' }) +
        '</div>' +
        '<p class="ay-hint">PC internete bağlanınca yalnız IP yazılır. Telefon yazıcı IP’si seçemez; bu kasanın yazıcısı kullanılır. Windows Güvenlik Duvarı: Özel ağ (Public/otel kapalı).</p>'
      ) +
      panel(
        'LAN cihaz eşleştirme',
        'fas fa-mobile-screen-button',
        'Aynı Wi‑Fi’deki telefon/tablet kasadaki kodu okur. İptal edilen cihaz hemen düşer.',
        '<div class="ay-lan-pair-box">' +
        '<button type="button" class="ay-btn-primary" id="ay-lan-pair-start"><i class="fas fa-qrcode"></i> Cihaz bağla</button>' +
        '<p class="ay-okc-hint">90 saniye geçerli 6 haneli PIN. Eşleşme bitince veya pencere kapanınca kod silinir. 5 yanlış denemede 5 dakika kilit.</p>' +
        '<div id="ay-lan-devices" class="ay-lan-devices"><p class="ay-okc-hint">Yükleniyor…</p></div>' +
        '</div>'
      ) +
      panel(
        'Pencere görünümü',
        'fas fa-expand',
        'Programın ekranda nasıl açılacağı',
        '<div class="ay-choice-grid">' +
        choiceCard(
          'windowMode',
          'fullscreen',
          winMode === 'fullscreen',
          'Tam ekran',
          'F11 gibi gerçek tam ekran; başlık ve görev çubuğu gizlenir.',
          'fas fa-expand'
        ) +
        choiceCard(
          'windowMode',
          'windowed',
          winMode === 'windowed',
          'Pencerede',
          'Başlık çubuklu, taşınabilir pencere. F11 ile tam ekrana geçilir.',
          'fas fa-window-maximize'
        ) +
        '</div>'
      ) +
      panel(
        '2. monitör',
        'fas fa-tv',
        d.hasSecondScreen
          ? (d.screenCount || 2) + ' monitör algılandı. İkinci ekranda ne gösterilsin?'
          : 'Şu an tek monitör görünüyor. Seçiminiz kaydedilir; ikinci monitör bağlandığında uygulanır.',
        '<div class="ay-choice-grid ay-choice-grid--3">' +
        choiceCard('secondaryDisplayMode', 'none', mode === 'none', 'Kapalı', 'İkinci ekran kullanılmaz.', 'fas fa-ban') +
        choiceCard(
          'secondaryDisplayMode',
          'ekran2',
          mode === 'ekran2',
          'Müşteri ekranı',
          'Yerel adisyon görünümü (2. monitör).',
          'fas fa-tablet-screen-button'
        ) +
        choiceCard(
          'secondaryDisplayMode',
          'boarding',
          mode === 'boarding',
          'TV board (boarding)',
          'Boarding / TV panosu.',
          'fas fa-display'
        ) +
        '</div>'
      ) +
      panel(
        'Müşteri ekranı videosu',
        'fas fa-film',
        'İkinci ekranda boşta ve siparişin sol panelinde loop oynar. Video yoksa klasik hoş geldiniz görünür.',
        '<div class="ay-cd-video">' +
        '<div class="ay-cd-video-meta" id="ay-cd-video-meta">' +
        (p.customerDisplayVideoName || p.customerDisplayVideoPath
          ? '<i class="fas fa-circle-check"></i> <strong>' +
            esc(p.customerDisplayVideoName || 'Video seçili') +
            '</strong>'
          : '<i class="fas fa-circle-info"></i> Video seçilmedi — varsayılan karşılama gösterilir') +
        '</div>' +
        '<div class="ay-cd-video-actions">' +
        '<button type="button" class="ay-btn-primary" id="ay-cd-video-pick"><i class="fas fa-folder-open"></i> Video seç</button>' +
        '<button type="button" class="ay-btn-ghost" id="ay-cd-video-clear"' +
        (p.customerDisplayVideoPath || p.customerDisplayVideoName ? '' : ' disabled') +
        '><i class="fas fa-trash"></i> Kaldır</button>' +
        '</div>' +
        '<p class="ay-hint" style="margin-top:10px">Önerilen: MP4 / WebM (sessiz veya sesli; ekranda sessiz loop oynar).</p>' +
        '</div>'
      ) +
      panel(
        'Servis durumu',
        'fas fa-heartbeat',
        'Ajanlar ve LAN hub',
        '<div class="ay-svc-list" id="ay-svc-list">' +
        serviceRow('printAgent', svc.printAgent) +
        serviceRow('okcAgent', svc.okcAgent) +
        serviceRow('lanHub', svc.lanHub) +
        '</div>' +
        '<button type="button" class="ay-btn-ghost" id="ay-svc-refresh" style="margin-top:10px"><i class="fas fa-rotate"></i> Durumu yenile</button>'
      ) +
      '<div class="ay-program-footer">' +
      '<button type="button" id="ay-open-setup" class="ay-btn-ghost"><i class="fas fa-wrench"></i> Kurulumu yeniden yap</button>' +
      '</div></div>'
    );
  }

  function renderOkc() {
    var o = (state.data && state.data.okc) || {};
    var avans = !!o.avans_odeme_aktif;
    var marka = String(o.marka || '').toLowerCase();
    var markaLabel = String(o.marka || '').toUpperCase() || '—';
    var aktif = !!o.aktif;
    var isPavo = marka === 'pavo';
    var isCloud = !!o.is_unicloud || String(o.connection_type || '').toUpperCase().indexOf('CLOUD') >= 0;
    var connLabel = String(o.connection_label || (isCloud ? 'UniCloud' : 'Rest'));
    var today = new Date().toISOString().slice(0, 10);
    var paired = !!o.pavo_paired;
    var serial = String(o.serial_no || '');
    var pavoIp = String(o.pavo_ip || '');
    var port = Number(o.cihaz_port) || 4567;
    var flow = String(o.pavo_sale_flow || 'retail');
    var width = String(o.pavo_receipt_width || '58mm');
    var agentSeen = String(o.agent_son_gorulme || '');
    var agentVer = String(o.agent_versiyon || '');
    var durum = String(o.cihaz_durum || '');

    var statusHint = !aktif
      ? 'OKC aboneliği kapalı — yine de avans ayarını saklayabilirsiniz'
      : isPavo
        ? 'Aktif: PAVO · ' + connLabel
        : 'Aktif marka: ' + markaLabel;

    var html =
      panel(
        'ÖKC ödeme',
        'fas fa-cash-register',
        statusHint,
        '<div class="ay-field-grid">' +
        toggleRow(
          'Avans / kısmi ödeme',
          'Açıkken «Ödeme Al»da numpad çıkar; tüm tutarı veya istediğiniz avans tutarını gönderebilirsiniz. Kapalıyken tam hesap veya ürün seçerek ödeme devam eder.',
          'avans_odeme_aktif',
          avans
        ) +
        '</div>' +
        '<a href="#/entegrasyon-paketleri" class="ay-btn-primary" style="margin-top:12px;display:inline-flex;align-items:center;gap:8px"><i class="fas fa-plug"></i> ÖKC paket satın al / yenile</a>'
      );

    if (aktif && isPavo) {
      if (isCloud) {
        html += panel(
          'Pavo UniCloud',
          'fas fa-cloud',
          'Ödemeler internet üzerinden Pavo gateway’e gider',
          '<div class="ay-okc-stack">' +
          '<div class="ay-okc-meta-row">' +
          '<div class="ay-okc-badge is-cloud"><i class="fas fa-cloud"></i> UniCloud</div>' +
          (serial
            ? '<span class="ay-okc-meta">Seri: <strong class="mono">' + esc(serial) + '</strong></span>'
            : '<span class="ay-okc-meta ay-okc-meta--warn">Seri no tanımlı değil</span>') +
          '<span class="ay-okc-meta">' +
          (o.has_api_key
            ? '<i class="fas fa-key"></i> API Key tanımlı'
            : '<i class="fas fa-triangle-exclamation"></i> API Key eksik') +
          '</span>' +
          '</div>' +
          '<p class="ay-okc-hint">Yerel IP, eşleştirme, gün sonu ve Z raporu yalnızca Rest bağlantısında kullanılır. UniCloud ayarları Gazi Menü tarafından yönetilir.</p>' +
          '<div class="ay-okc-btn-row">' +
          '<button type="button" class="ay-btn-secondary" data-okc-islem="okc_cihaz_test"><i class="fas fa-plug"></i> Bağlantı testi</button>' +
          '</div>' +
          '<div id="ay-okc-sonuc" class="ay-okc-sonuc" hidden></div>' +
          '</div>'
        );
      } else {
        html += panel(
          'Pavo cihaz ayarları',
          'fas fa-tablet-screen-button',
          'Rest — yerel cihaz IP / port',
          '<div class="ay-okc-stack">' +
          '<div class="ay-okc-meta-row">' +
          '<div class="ay-okc-badge is-rest"><i class="fas fa-network-wired"></i> Rest</div>' +
          (serial
            ? '<span class="ay-okc-meta">Seri: <strong class="mono">' + esc(serial) + '</strong></span>'
            : '<span class="ay-okc-meta ay-okc-meta--warn">Seri no tanımlı değil</span>') +
          '<span class="ay-okc-meta">' +
          (paired ? '<i class="fas fa-link"></i> Eşleşmiş' : '<i class="fas fa-unlink"></i> Eşleşmemiş') +
          '</span>' +
          '</div>' +
          '<div class="ay-field-grid">' +
          field('Pavo IP', 'pavo_ip', pavoIp, { placeholder: '192.168.1.244' }) +
          field('Port', 'cihaz_port', String(port), { type: 'number', placeholder: '4567' }) +
          '<div><label class="ay-label" for="ay_pavo_sale_flow">Satış akışı</label>' +
          '<select class="ay-form-input" id="ay_pavo_sale_flow" name="pavo_sale_flow">' +
          '<option value="retail"' +
          (flow === 'retail' ? ' selected' : '') +
          '>InitiateSale (ürün satırları)</option>' +
          '<option value="restaurant"' +
          (flow === 'restaurant' ? ' selected' : '') +
          '>RestaurantSale (toplam)</option>' +
          '<option value="add_payment_finalize"' +
          (flow === 'add_payment_finalize' ? ' selected' : '') +
          '>AddPaymentAndFinalizeSale</option>' +
          '</select></div>' +
          '<div><label class="ay-label" for="ay_pavo_receipt_width">Fiş genişliği</label>' +
          '<select class="ay-form-input" id="ay_pavo_receipt_width" name="pavo_receipt_width">' +
          '<option value="58mm"' +
          (width === '58mm' ? ' selected' : '') +
          '>58 mm</option>' +
          '<option value="80mm"' +
          (width === '80mm' ? ' selected' : '') +
          '>80 mm</option>' +
          '</select></div>' +
          '</div>' +
          '<div class="ay-okc-meta-row">' +
          (agentSeen
            ? '<span class="ay-okc-meta">Ajan: ' +
            esc(agentVer || '—') +
            ' · son: ' +
            esc(agentSeen) +
            '</span>'
            : '<span class="ay-okc-meta">OKC ajanı henüz görülmedi</span>') +
          (durum ? '<span class="ay-okc-meta mono">' + esc(durum) + '</span>' : '') +
          '</div>' +
          '<div class="ay-okc-btn-row">' +
          '<button type="button" class="ay-btn-secondary" data-okc-islem="okc_cihaz_test"><i class="fas fa-plug"></i> Bağlantı testi</button>' +
          '<button type="button" class="ay-btn-primary" data-okc-islem="pavo_eslestir"><i class="fas fa-link"></i> Eşleştir</button>' +
          '</div>' +
          '</div>'
        );

        html += panel(
          'Pavo cihaz işlemleri',
          'fas fa-file-invoice',
          'Gün sonu, Z raporu ve cihaz yönetimi',
          '<div class="ay-okc-stack">' +
          '<div class="ay-okc-group">' +
          '<div class="ay-okc-group-title">Gün sonu al</div>' +
          '<p class="ay-okc-hint">Kart: BKM Techpos · Nakit: yalnız nakit · Toplu: tüm ödeme araçları</p>' +
          '<div class="ay-okc-btn-row">' +
          '<button type="button" class="ay-btn-secondary" data-okc-islem="pavo_gun_sonu" data-okc-mod="kart"><i class="fas fa-credit-card"></i> Kart</button>' +
          '<button type="button" class="ay-btn-secondary" data-okc-islem="pavo_gun_sonu" data-okc-mod="nakit"><i class="fas fa-money-bill-wave"></i> Nakit</button>' +
          '<button type="button" class="ay-btn-primary" data-okc-islem="pavo_gun_sonu" data-okc-mod="toplu"><i class="fas fa-layer-group"></i> Toplu</button>' +
          '</div></div>' +
          '<div class="ay-okc-group">' +
          '<div class="ay-okc-group-title">Hızlı işlemler</div>' +
          '<div class="ay-okc-btn-row">' +
          '<button type="button" class="ay-btn-secondary" data-okc-islem="pavo_z_rapor"><i class="fas fa-file-lines"></i> Z raporu al</button>' +
          '<button type="button" class="ay-btn-ghost" data-okc-islem="pavo_reboot" data-okc-confirm="Pavo cihazı yeniden başlatılsın mı?"><i class="fas fa-power-off"></i> Cihazı yeniden başlat</button>' +
          '</div></div>' +
          '<div class="ay-okc-group">' +
          '<div class="ay-okc-group-title">Rapor oluştur</div>' +
          '<div class="ay-okc-form-row">' +
          '<select id="ay-okc-rapor-tipi" class="ay-form-input">' +
          '<option value="ZReport">Z Raporu</option>' +
          '<option value="XReport">X Raporu</option>' +
          '<option value="XDiffReport">X Fark Raporu</option>' +
          '</select>' +
          '<button type="button" class="ay-btn-secondary" data-okc-islem="pavo_rapor_olustur"><i class="fas fa-plus"></i> Oluştur</button>' +
          '</div></div>' +
          '<div class="ay-okc-group">' +
          '<div class="ay-okc-group-title">Rapor yazdır</div>' +
          '<div class="ay-okc-form-row">' +
          '<input type="number" id="ay-okc-rapor-id" class="ay-form-input" placeholder="Rapor ID" min="1" step="1">' +
          '<button type="button" class="ay-btn-secondary" data-okc-islem="pavo_rapor_yazdir"><i class="fas fa-print"></i> Yazdır</button>' +
          '</div></div>' +
          '<div class="ay-okc-group">' +
          '<div class="ay-okc-group-title">Rapor listele</div>' +
          '<div class="ay-okc-form-row ay-okc-form-row--dates">' +
          '<input type="date" id="ay-okc-baslangic" class="ay-form-input" value="' +
          esc(today) +
          '">' +
          '<input type="date" id="ay-okc-bitis" class="ay-form-input" value="' +
          esc(today) +
          '">' +
          '<select id="ay-okc-liste-tipi" class="ay-form-input">' +
          '<option value="">Tüm tipler</option>' +
          '<option value="ZReport">Z</option>' +
          '<option value="XReport">X</option>' +
          '<option value="XDiffReport">X Fark</option>' +
          '</select>' +
          '<button type="button" class="ay-btn-secondary" data-okc-islem="pavo_rapor_listele"><i class="fas fa-list"></i> Listele</button>' +
          '</div>' +
          '<div id="ay-okc-rapor-liste" class="ay-okc-rapor-liste"></div>' +
          '</div>' +
          '<div id="ay-okc-sonuc" class="ay-okc-sonuc" hidden></div>' +
          '</div>'
        );
      }
    } else if (!aktif) {
      html +=
        '<p class="ay-okc-hint" style="margin:12px 4px">Pavo cihaz ayarları için OKC entegrasyonunun aktif olması gerekir.</p>';
    }

    // Beko Wire / Cloud — Pavo bloğuna dokunulmaz
    var isBeko = marka === 'beko';
    var connRaw = String(o.connection_type || '')
      .toUpperCase()
      .replace(/[- ]/g, '_');
    var bekoCloud =
      isBeko &&
      connRaw.indexOf('UNICLOUD') < 0 &&
      (connRaw.indexOf('CLOUD') >= 0 ||
        connRaw.indexOf('TOKEN_API') >= 0 ||
        connRaw.indexOf('KABLOSUZ') >= 0);
    var bekoWire = isBeko && !bekoCloud;
    if (aktif && isBeko) {
      html +=
        panel(
          'Beko bağlantı tipi',
          'fas fa-code-branch',
          'Kablolu USB veya Token Cloud (kablosuz)',
          '<div class="ay-choice-grid" style="margin-bottom:8px">' +
            choiceCard(
              'beko_baglanti',
              'WIRE',
              bekoWire,
              'Kablolu (USB)',
              'TokenX Connect (Kablolu) + IntegrationHub',
              'fas fa-usb'
            ) +
            choiceCard(
              'beko_baglanti',
              'TOKEN_CLOUD',
              bekoCloud,
              'Kablosuz (Cloud)',
              'TokenX Connect (Kablosuz) + Token API',
              'fas fa-wifi'
            ) +
            '</div>'
        );
      if (bekoWire) {
        html += panel(
          'Beko Token X Connect Wire',
          'fas fa-usb',
          'Kablolu Integration Hub — Cloud yolu ayrı kalır',
          '<div class="ay-okc-stack">' +
          '<div class="ay-okc-meta-row">' +
          '<div class="ay-okc-badge is-rest"><i class="fas fa-network-wired"></i> Wire</div>' +
          '<span class="ay-okc-meta">Hub: <strong class="mono">' +
          esc(String(o.bridge_url || 'http://127.0.0.1:18787')) +
          '</strong></span>' +
          '</div>' +
          '<p class="ay-okc-hint">1) ÖKC\'de Ana Menü → Satış Uygulamaları → <strong>TokenX Connect (Kablolu)</strong> açık olsun.<br>2) USB kablo cihazın <strong>sol Type-C</strong> girişinde olsun. Bildirimde "USB hata ayıklama" (ADB) görünmesin.<br>3) Gazi Menü Wire Hub :18787 — şirket adı TOKEN FINTECH (işletme adı değil).<br>Cloud client_id / terminal / Pavo IP Wire\'da kullanılmaz.</p>' +
          '<div class="ay-okc-btn-row">' +
          '<button type="button" class="ay-btn-secondary" data-okc-islem="okc_cihaz_test"><i class="fas fa-plug"></i> Bağlantı testi</button>' +
          '<button type="button" class="ay-btn-ghost" data-okc-islem="beko_wire_hub_restart"><i class="fas fa-rotate"></i> Wire Hub yeniden başlat</button>' +
          '</div>' +
          '<div id="ay-okc-sonuc" class="ay-okc-sonuc" hidden></div>' +
          '</div>'
        );
      } else {
        var secretPh = o.client_secret_set ? '•••••••• (değiştirmek için yazın)' : 'Token client-secret';
        html += panel(
          'Beko Token X Connect Cloud',
          'fas fa-cloud',
          'Sepet Token bulut API üzerinden cihaza gider',
          '<div class="ay-okc-stack">' +
          '<div class="ay-okc-meta-row">' +
          '<div class="ay-okc-badge is-cloud"><i class="fas fa-cloud"></i> Cloud</div>' +
          (o.terminal_id
            ? '<span class="ay-okc-meta">Terminal: <strong class="mono">' +
            esc(String(o.terminal_id)) +
            '</strong></span>'
            : '<span class="ay-okc-meta ay-okc-meta--warn">Terminal ID yok</span>') +
          '</div>' +
          '<p class="ay-okc-hint">1) ÖKC\'de <strong>TokenX Connect (Kablosuz)</strong> açık kalsın.<br>2) Direkt ödeme ekranı: sağ üstten <strong>Sepet ödemesini hemen al</strong> + burada <strong>Anlık sepet</strong>. Liste: <strong>Birden fazla sepeti listele</strong> + Şube ID.<br>3) Token client-id / secret, cihaz QR\'daki terminal-id (AV…) ve şube UUID.</p>' +
          '<div class="ay-field-grid">' +
          field('Client ID', 'beko_client_id', o.client_id || o.cloud_client_id || '', {
            placeholder: 'Token client-id',
          }) +
          field('Client Secret', 'beko_client_secret', '', {
            type: 'password',
            placeholder: secretPh,
          }) +
          field('Terminal ID', 'beko_terminal_id', o.terminal_id || '', {
            placeholder: 'AV… veya AT…',
          }) +
          field('Şube ID (liste sepeti zorunlu)', 'beko_branch_id', o.branch_id || '', {
            placeholder: 'branch-id UUID (cihaz QR)',
          }) +
          field('API kökü', 'beko_cloud_api_base', o.cloud_api_base || o.api_base_url || 'https://test-api.devtokeninc.com/dtokc/integration', {
            placeholder: 'https://test-api.devtokeninc.com/dtokc/integration',
            full: true,
          }) +
          field('Auth URL', 'beko_cloud_auth_url', o.cloud_auth_url || 'https://test-api.devtokeninc.com/app-store/external/v1/auth/token', {
            placeholder: 'https://test-api.devtokeninc.com/app-store/external/v1/auth/token',
            full: true,
          }) +
          field(
            'Webhook callback URL (opsiyonel)',
            'beko_cloud_callback_url',
            o.cloud_callback_url || o.callback_url || '',
            {
              placeholder: 'Boş = ajan geçici inbox (Token BASKET_COMPLETED)',
              full: true,
            }
          ) +
          '</div>' +
          '<div class="ay-choice-grid" style="margin-top:10px">' +
            choiceCard(
              'beko_basket_mode',
              'instant',
              String(o.basket_mode || 'instant') !== 'list',
              'Anlık sepet',
              'Direkt ödeme ekranı — cihazda "Sepet ödemesini hemen al"',
              'fas fa-bolt'
            ) +
            choiceCard(
              'beko_basket_mode',
              'list',
              String(o.basket_mode || '') === 'list',
              'Liste sepeti',
              'Listeden seçerek öde — cihazda "Birden fazla sepeti listele"',
              'fas fa-list'
            ) +
          '</div>' +
          '<div class="ay-okc-btn-row">' +
          '<button type="button" class="ay-btn-secondary" data-okc-islem="beko_cloud_diagnose"><i class="fas fa-plug"></i> Bağlantı testi</button>' +
          '<button type="button" class="ay-btn-ghost" data-okc-islem="beko_cloud_test_basket"><i class="fas fa-shopping-basket"></i> Test sepeti (1 TL)</button>' +
          '</div>' +
          '<div id="ay-okc-sonuc" class="ay-okc-sonuc" hidden></div>' +
          '</div>'
        );
      }
    }

    return html;
  }

  function collectBekoCloudForm() {
    var val = function (name) {
      var el = document.querySelector('[name="' + name + '"]');
      return el ? String(el.value || '').trim() : '';
    };
    var modeEl = document.querySelector('input[name="beko_basket_mode"]:checked');
    var out = {
      connection_type: 'TOKEN_CLOUD',
      client_id: val('beko_client_id'),
      client_secret: val('beko_client_secret'),
      terminal_id: val('beko_terminal_id'),
      branch_id: val('beko_branch_id'),
      cloud_api_base: val('beko_cloud_api_base'),
      api_base_url: val('beko_cloud_api_base'),
      cloud_auth_url: val('beko_cloud_auth_url'),
      cloud_callback_url: val('beko_cloud_callback_url'),
      basket_mode: modeEl ? String(modeEl.value || 'list') : 'list',
      api_ortam: 'TEST',
      api_mode: 'TEST',
    };
    if (!out.cloud_api_base) {
      out.cloud_api_base = 'https://test-api.devtokeninc.com/dtokc/integration';
      out.api_base_url = out.cloud_api_base;
    }
    if (!out.cloud_auth_url) {
      out.cloud_auth_url = 'https://test-api.devtokeninc.com/app-store/external/v1/auth/token';
    }
    return out;
  }

  function bekoCloudStepsHtml(steps) {
    if (!Array.isArray(steps) || !steps.length) return '';
    return (
      '<ul class="ay-okc-steps">' +
      steps
        .map(function (s) {
          var bit = s && s.ok ? 'OK' : 'X';
          var extra = '';
          if (s.url) extra += ' · ' + s.url;
          if (s.sections != null) extra += ' · ' + s.sections + ' kısım';
          if (s.basketID) extra += ' · ' + String(s.basketID).slice(0, 8);
          if (s.error) extra += ' · ' + s.error;
          return '<li>' + esc(bit + ' ' + (s.name || '') + extra) + '</li>';
        })
        .join('') +
      '</ul>'
    );
  }

  function runBekoCloudDiagnose(sendBasket) {
    if (!window.GmHost || typeof window.GmHost.testBekoCloud !== 'function') {
      okcSonucGoster(false, 'Bu test yalnızca masaüstü Gazi Menü içinde çalışır.');
      return;
    }
    var payload = collectBekoCloudForm();
    payload.sendBasket = !!sendBasket;
    okcSonucGoster(true, sendBasket ? 'Test sepeti gönderiliyor…' : 'Token Cloud bağlanıyor…');
    window.GmHost.testBekoCloud(payload)
      .then(function (r) {
        okcSonucGoster(
          !!(r && r.ok),
          (r && r.message) || (r && r.ok ? 'Cloud test tamam' : 'Cloud test başarısız'),
          bekoCloudStepsHtml(r && r.steps)
        );
      })
      .catch(function (e) {
        okcSonucGoster(false, String((e && e.message) || e || 'hata'));
      });
  }

  function okcSonucGoster(ok, mesaj, ekstraHtml) {
    var box = document.getElementById('ay-okc-sonuc');
    if (!box) return;
    box.hidden = false;
    box.className = 'ay-okc-sonuc' + (ok ? ' is-ok' : ' is-err');
    box.innerHTML =
      '<div class="ay-okc-sonuc-msg">' +
      esc(mesaj || (ok ? 'İşlem tamamlandı' : 'İşlem başarısız')) +
      '</div>' +
      (ekstraHtml || '');
  }

  function okcRaporListeGoster(reports) {
    var host = document.getElementById('ay-okc-rapor-liste');
    if (!host) return;
    var list = Array.isArray(reports) ? reports : [];
    if (!list.length) {
      host.innerHTML = '<p class="ay-okc-hint">Bu aralıkta rapor bulunamadı.</p>';
      return;
    }
    var rows = list
      .map(function (r) {
        var id = r.Id != null ? r.Id : r.ReportId != null ? r.ReportId : r.id || '—';
        var tip = r.ReportType || r.Type || r.tip || '—';
        var tarih = r.CreateDate || r.Date || r.tarih || '—';
        return (
          '<tr><td class="mono">' +
          esc(String(id)) +
          '</td><td>' +
          esc(String(tip)) +
          '</td><td>' +
          esc(String(tarih)) +
          '</td><td><button type="button" class="ay-okc-print-one" data-report-id="' +
          esc(String(id)) +
          '"><i class="fas fa-print"></i></button></td></tr>'
        );
      })
      .join('');
    host.innerHTML =
      '<div class="ay-okc-table-wrap"><table class="ay-okc-table"><thead><tr><th>ID</th><th>Tip</th><th>Tarih</th><th></th></tr></thead><tbody>' +
      rows +
      '</tbody></table></div>';
    host.querySelectorAll('.ay-okc-print-one').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var rid = btn.getAttribute('data-report-id');
        var inp = document.getElementById('ay-okc-rapor-id');
        if (inp && rid) inp.value = rid;
        okcPavoIslem('pavo_rapor_yazdir', { report_id: rid }, 'Rapor yazdırılıyor…', 90000);
      });
    });
  }

  function okcOnay(mesaj) {
    if (window.Swal) {
      return Swal.fire({
        title: mesaj || 'Devam edilsin mi?',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Evet',
        cancelButtonText: 'Vazgeç',
      }).then(function (r) {
        return !!(r && r.isConfirmed);
      });
    }
    return Promise.resolve(window.confirm(mesaj || 'Devam edilsin mi?'));
  }

  function okcPavoIslem(islem, extra, busyMsg, timeoutMs) {
    if (state.busy) return Promise.resolve(null);
    state.busy = true;
    var payload = Object.assign({ islem: islem }, extra || {});
    if (window.Swal && busyMsg) {
      Swal.fire({
        title: 'Pavo / OKC',
        text: busyMsg,
        allowOutsideClick: false,
        didOpen: function () {
          if (Swal.showLoading) Swal.showLoading();
        },
      });
    }
    return api()
      .postForm('/islem/okc-pavo-islem.php', payload, { timeoutMs: timeoutMs || 120000 })
      .then(function (res) {
        state.busy = false;
        if (window.Swal) Swal.close();
        var ok = !!(
          res &&
          (res.status === 'success' || res.ok === true || res.success === true)
        );
        var msg = String((res && (res.message || res.mesaj)) || '').trim();
        if (!msg) {
          msg = ok ? 'İşlem tamamlandı' : 'İşlem başarısız';
        } else if (!ok && /^ok\.?$/i.test(msg)) {
          // UniCloud bazen HTTP 200 + "OK" döner ama token/eşleşme yoktur
          msg =
            'Bağlantı yanıtı OK göründü ancak işlem tamamlanamadı. API Key, AppToken, seri no ve eşleştirmeyi kontrol edin.';
        } else if (ok && /^ok\.?$/i.test(msg)) {
          msg = 'Bağlantı başarılı';
        }
        okcSonucGoster(ok, msg);
        if (islem === 'pavo_rapor_listele' && res && res.reports) {
          okcRaporListeGoster(res.reports);
        }
        if (ok && (islem === 'okc_cihaz_test' || islem === 'pavo_eslestir')) {
          api()
            .fetchJson('/islem/ayarlar-json.php')
            .then(function (data) {
              if (data && data.ok) {
                state.data = data;
                renderBody();
              }
            })
            .catch(function () { });
        }
        toast(msg, ok ? undefined : 'red');
        return res;
      })
      .catch(function () {
        state.busy = false;
        if (window.Swal) Swal.close();
        toast('Bağlantı hatası', 'red');
        return null;
      });
  }

  function bindOkcPavo() {
    var root = document.getElementById('gm-ay-body');
    if (!root) return;

    root.querySelectorAll('[data-okc-islem]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var islem = btn.getAttribute('data-okc-islem') || '';
        if (!islem) return;

        var run = function () {
          var extra = {};
          var busy = 'İşlem gönderiliyor…';
          var timeout = 120000;

          if (islem === 'pavo_gun_sonu') {
            extra.mod = btn.getAttribute('data-okc-mod') || 'toplu';
            busy = 'Gün sonu alınıyor…';
            timeout = 180000;
          } else if (islem === 'pavo_z_rapor') {
            busy = 'Z raporu oluşturuluyor…';
          } else if (islem === 'pavo_reboot') {
            busy = 'Cihaz yeniden başlatılıyor…';
            timeout = 60000;
          } else if (islem === 'okc_cihaz_test') {
            busy = 'Bağlantı test ediliyor…';
            timeout = 30000;
            var baglantiEl = document.querySelector('input[name="beko_baglanti"]:checked');
            var baglanti = baglantiEl ? String(baglantiEl.value || '') : '';
            if (
              baglanti.indexOf('CLOUD') >= 0 &&
              window.GmHost &&
              typeof window.GmHost.testBekoCloud === 'function'
            ) {
              runBekoCloudDiagnose(false);
              return;
            }
          } else if (islem === 'beko_cloud_diagnose') {
            runBekoCloudDiagnose(false);
            return;
          } else if (islem === 'beko_cloud_test_basket') {
            runBekoCloudDiagnose(true);
            return;
          } else if (islem === 'beko_wire_hub_restart') {
            busy = 'Beko Wire Hub yeniden başlatılıyor…';
            if (window.GmHost && typeof window.GmHost.restartBekoWireHub === 'function') {
              window.GmHost.restartBekoWireHub()
                .then(function (r) {
                  okcSonucGoster(!!(r && r.ok), (r && r.ok) ? 'Wire Hub başlatıldı (:' + (r.port || 18787) + ')' : (r && r.error) || 'Hub başlatılamadı');
                })
                .catch(function (e) {
                  okcSonucGoster(false, String((e && e.message) || e || 'hata'));
                });
              return;
            }
            toast('Wire Hub yeniden başlatma yalnızca Gazi Menü masaüstünde', 'red');
            return;
          } else if (islem === 'pavo_eslestir') {
            busy = 'Eşleştirme gönderiliyor — Pavo ekranında onaylayın…';
            timeout = 120000;
          } else if (islem === 'pavo_rapor_olustur') {
            var tipEl = document.getElementById('ay-okc-rapor-tipi');
            extra.report_type = tipEl ? tipEl.value : 'ZReport';
            busy = 'Rapor oluşturuluyor…';
          } else if (islem === 'pavo_rapor_yazdir') {
            var ridEl = document.getElementById('ay-okc-rapor-id');
            var rid = ridEl ? parseInt(ridEl.value, 10) : 0;
            if (!rid || rid <= 0) {
              toast('Geçerli rapor ID girin', 'red');
              return;
            }
            extra.report_id = rid;
            busy = 'Rapor yazdırılıyor…';
            timeout = 90000;
          } else if (islem === 'pavo_rapor_listele') {
            var bas = document.getElementById('ay-okc-baslangic');
            var bit = document.getElementById('ay-okc-bitis');
            var lt = document.getElementById('ay-okc-liste-tipi');
            extra.start_date = bas && bas.value ? bas.value : '';
            extra.end_date = bit && bit.value ? bit.value : extra.start_date;
            if (lt && lt.value) extra.report_type = lt.value;
            busy = 'Raporlar listeleniyor…';
            timeout = 60000;
          }

          okcPavoIslem(islem, extra, busy, timeout);
        };

        var confirmMsg = btn.getAttribute('data-okc-confirm');
        if (islem === 'pavo_gun_sonu') {
          var modLbl = { kart: 'Kart', nakit: 'Nakit', toplu: 'Toplu' }[btn.getAttribute('data-okc-mod')] || 'Toplu';
          confirmMsg = modLbl + ' gün sonu alınsın mı?';
        }
        if (confirmMsg) {
          okcOnay(confirmMsg).then(function (ok) {
            if (ok) run();
          });
          return;
        }
        run();
      });
    });
  }

  function renderHub() {
    var h = (state.data && state.data.hub) || {};
    var listede = !!h.listede;
    var masaGoster = h.masa_goster !== false;
    var gosterim = h.masa_gosterim === 'yuzde' ? 'yuzde' : 'sayi';
    var kapak = state.hubKapakBase64 || h.kapak_url || '';
    var kapakSrc = kapak.indexOf('data:') === 0 ? kapak : kapak ? media(kapak) : '';
    var links = '';
    if (h.detay_url) {
      links +=
        '<a href="' +
        esc(h.detay_url) +
        '" target="_blank" rel="noopener" class="ay-btn-ghost" data-hub-ext="' +
        esc(h.detay_url) +
        '"><i class="fas fa-compass"></i> Hub sayfası</a>';
    }
    if (h.menu_url) {
      links +=
        '<a href="' +
        esc(h.menu_url) +
        '" target="_blank" rel="noopener" class="ay-btn-ghost" data-hub-ext="' +
        esc(h.menu_url) +
        '"><i class="fas fa-qrcode"></i> Menü</a>';
    }
    return (
      panel(
        'Hub listesi',
        'fas fa-compass',
        'Harita ve restoran listesinde görünürlük',
        '<div class="ay-stat-row">' +
          '<div class="ay-stat"><span class="ay-stat-k">Durum</span><strong>' +
          (listede ? 'Yayında' : 'Kapalı') +
          '</strong></div>' +
          '<div class="ay-stat"><span class="ay-stat-k">Konum</span><strong>' +
          esc(h.konum_ilce || 'Tanımlı değil') +
          '</strong></div></div>' +
          '<label class="ay-choice' +
          (listede ? ' is-on' : '') +
          '"><input type="checkbox" name="hub_listede" value="1"' +
          (listede ? ' checked' : '') +
          '> Hub’da listele</label>' +
          '<label class="ay-choice' +
          (masaGoster ? ' is-on' : '') +
          '"><input type="checkbox" name="hub_masa_goster" value="1" id="ay-hub-masa-goster"' +
          (masaGoster ? ' checked' : '') +
          '> Masa doluluk özetini göster</label>' +
          '<div id="ay-hub-masa-opts" class="ay-okc-stack"' +
          (masaGoster ? '' : ' style="display:none"') +
          '>' +
          '<label class="ay-choice' +
          (gosterim === 'sayi' ? ' is-on' : '') +
          '"><input type="radio" name="hub_masa_gosterim" value="sayi"' +
          (gosterim === 'sayi' ? ' checked' : '') +
          '> Tam sayı (30 boş · 10 dolu)</label>' +
          '<label class="ay-choice' +
          (gosterim === 'yuzde' ? ' is-on' : '') +
          '"><input type="radio" name="hub_masa_gosterim" value="yuzde"' +
          (gosterim === 'yuzde' ? ' checked' : '') +
          '> Yüzde</label></div>' +
          (links ? '<div class="ay-okc-stack" style="margin-top:12px">' + links + '</div>' : '')
      ) +
      panel(
        'Profil',
        'fas fa-pen',
        'Hub kartında görünen metinler. Adres fatura profilinden alınır.',
        '<label class="ay-field"><span>Kısa açıklama</span><textarea name="hub_aciklama" rows="3">' +
          esc(h.aciklama || '') +
          '</textarea></label>' +
          '<div class="ay-grid-2">' +
          '<label class="ay-field"><span>Mutfak tipi</span><input type="text" name="hub_mutfak_tipi" value="' +
          esc(h.mutfak_tipi || '') +
          '" placeholder="Kebap, Cafe…"></label>' +
          '<label class="ay-field"><span>Etiketler</span><input type="text" name="hub_etiketler" value="' +
          esc(h.etiketler || '') +
          '" placeholder="Teras, Otopark"></label></div>' +
          '<p class="ay-okc-hint">Adres: ' +
          esc(h.konum_adres || '—') +
          ' · <a href="#/ayarlar?sekme=fatura">Fatura sekmesinden güncelle</a></p>'
      ) +
      panel(
        'Kapak görseli',
        'fas fa-image',
        'Hub kartında kullanılan görsel',
        (kapakSrc
          ? '<div class="ay-logo-preview" id="ay-hub-kapak-preview"><img src="' + esc(kapakSrc) + '" alt=""></div>'
          : '<p class="ay-okc-hint">Kapak yok. Profil ve liste ayarları kaydedilir; kapak görseli büyük dosya olduğu için POS host üzerinden yüklenmez.</p>') +
          '<p class="ay-okc-hint">Menü reklamı gizleme (ücretli 3D) bu sekmede yok; liste ve profil kaydı çalışır.</p>'
      )
    );
  }

  function renderComing(sekme) {
    var s = sekmeler()[sekme] || { label: sekme, hint: '' };
    return panel(
      s.label,
      s.icon || 'fas fa-cog',
      s.hint || '',
      '<p class="ay-okc-hint">Bu sekme masaüstü POS’ta yok.</p>'
    );
  }

  function render2fa() {
    var t = (state.data && state.data.iki_asamali) || {};
    var mod = String(t.mod || 'kapali');
    var aktif = !!t.aktif;
    var emailOk = !!t.email_gecerli;
    var email = String(t.email || '');
    var setup = !!t.totp_kurulum;
    var secret = String(t.totp_secret || '');
    var otpauth = String(t.otpauth_uri || '');
    var qr = otpauth !== '' ? qrDataUrl(otpauth, 200) : '';
    var modLabel =
      mod === 'totp'
        ? 'Authenticator'
        : mod === 'eposta'
          ? 'E-posta kodu'
          : mod === 'mobil'
            ? 'Mobil uygulama'
            : 'Kapalı';

    var html =
      '<div class="ay-stat-row">' +
      '<div class="ay-stat"><span class="ay-stat-k">Durum</span><strong>' +
      (aktif ? 'Aktif' : 'Kapalı') +
      '</strong></div>' +
      '<div class="ay-stat"><span class="ay-stat-k">Yöntem</span><strong>' +
      esc(modLabel) +
      '</strong></div>' +
      '<div class="ay-stat"><span class="ay-stat-k">E-posta</span><strong class="mono">' +
      esc(emailOk ? email : 'Tanımlı değil') +
      '</strong></div>' +
      '</div>';

    html += panel(
      'İki aşamalı doğrulama',
      'fas fa-user-shield',
      'Girişte ek güvenlik katmanı',
      '<div class="ay-okc-stack">' +
      '<label class="ay-choice' +
      (mod === 'kapali' ? ' is-on' : '') +
      '"><input type="radio" name="iki_asamali_mod" value="kapali"' +
      (mod === 'kapali' ? ' checked' : '') +
      '> Kapalı</label>' +
      '<label class="ay-choice' +
      (mod === 'eposta' ? ' is-on' : '') +
      (emailOk ? '' : ' is-disabled') +
      '"><input type="radio" name="iki_asamali_mod" value="eposta"' +
      (mod === 'eposta' ? ' checked' : '') +
      (emailOk ? '' : ' disabled') +
      '> E-posta kodu' +
      (emailOk ? '' : ' (e-posta yok)') +
      '</label>' +
      '<label class="ay-choice' +
      (mod === 'mobil' ? ' is-on' : '') +
      '"><input type="radio" name="iki_asamali_mod" value="mobil"' +
      (mod === 'mobil' ? ' checked' : '') +
      '> Mobil uygulama ile doğrula</label>' +
      '<p class="ay-okc-hint">Web veya masaüstü girişinde telefona onay isteği gider. Gazi Menü uygulamasında oturum açık olmalı.</p>' +
      '<label class="ay-choice' +
      (mod === 'totp' ? ' is-on' : '') +
      '"><input type="radio" name="iki_asamali_mod" value="totp"' +
      (mod === 'totp' || setup ? ' checked' : '') +
      '> Authenticator (Google / Microsoft)</label>' +
      '</div>'
    );

    if (setup && secret) {
      html += panel(
        'Authenticator kurulumu',
        'fas fa-qrcode',
        'QR kodu tarayın, ardından 6 haneli kodu girin',
        '<div class="ay-okc-stack" style="align-items:center;text-align:center">' +
        (qr ? '<img src="' + esc(qr) + '" width="200" height="200" alt="QR" style="border-radius:12px;border:1px solid #e2e8f0">' : '') +
        '<p class="ay-okc-hint mono">Anahtar: ' +
        esc(secret) +
        '</p>' +
        '<div class="ay-okc-form-row" style="width:100%;max-width:280px">' +
        '<input type="text" id="ay-totp-kod" class="ay-form-input" maxlength="6" inputmode="numeric" placeholder="6 haneli kod">' +
        '<button type="button" class="ay-btn-primary" id="ay-totp-onayla">Onayla</button>' +
        '</div>' +
        '<button type="button" class="ay-btn-ghost" id="ay-totp-iptal">Kurulumu iptal et</button>' +
        '</div>'
      );
    }

    return html;
  }

  function renderKisisellestir() {
    var a = (state.data && state.data.arayuz) || null;
    if (!a) {
      return panel(
        'Kişiselleştir',
        'fas fa-palette',
        '',
        '<p class="ay-okc-hint">Kişiselleştirme modülü kapalı veya veri yüklenemedi.</p>'
      );
    }
    var primary = String(a.primary || '#1976D2');
    var light = String(a.primary_light || '#E3F2FD');
    var accent = String(a.accent || primary);
    var occupied = String(a.occupied || primary);
    var surface = String(a.surface || light);
    var radius = String(a.radius || 'normal');
    var lightAuto = a.light_auto !== false;
    var accentAuto = a.accent_auto !== false;
    var occupiedAuto = a.occupied_auto !== false;
    var surfaceAuto = a.surface_auto !== false;
    var palet = Array.isArray(a.palet) ? a.palet : [];
    var cards = palet
      .map(function (p) {
        var hex = String(p.primary || '');
        var on = hex.toUpperCase() === primary.toUpperCase();
        return (
          '<button type="button" class="ay-renk-kart' +
          (on ? ' is-on' : '') +
          '" data-renk="' +
          esc(hex) +
          '"><span class="ay-renk-swatch" style="background:' +
          esc(hex) +
          '"></span><span>' +
          esc(p.label || hex) +
          '</span></button>'
        );
      })
      .join('');

    function renkSatir(label, hint, id, hex, autoId, autoOn) {
      return (
        '<div class="ay-okc-group ay-renk-satir" data-renk-satir="' +
        esc(id) +
        '">' +
        '<div class="ay-okc-group-title">' +
        esc(label) +
        '</div>' +
        '<p class="ay-okc-hint">' +
        esc(hint) +
        '</p>' +
        '<label class="ay-toggle-row"><input type="checkbox" id="' +
        esc(autoId) +
        '"' +
        (autoOn ? ' checked' : '') +
        '> <span>Ana renkten otomatik</span></label>' +
        '<div class="ay-okc-form-row ay-renk-manual"' +
        (autoOn ? ' hidden' : '') +
        '>' +
        '<input type="color" id="' +
        esc(id) +
        '-picker" class="ay-form-input" value="' +
        esc(hex) +
        '" style="width:64px;height:44px;padding:4px">' +
        '<input type="text" id="' +
        esc(id) +
        '-hex" class="ay-form-input mono" maxlength="7" value="' +
        esc(hex) +
        '">' +
        '</div></div>'
      );
    }

    var radiusBtns = ['soft', 'normal', 'sharp']
      .map(function (r) {
        var lab = r === 'soft' ? 'Yumuşak' : r === 'sharp' ? 'Keskin' : 'Normal';
        return (
          '<button type="button" class="ay-btn-secondary ay-radius-btn' +
          (radius === r ? ' is-active' : '') +
          '" data-radius="' +
          r +
          '">' +
          lab +
          '</button>'
        );
      })
      .join('');

    return (
      panel(
        'Arayüz kişiselleştirme',
        'fas fa-palette',
        a.ozel ? 'Özel tema aktif' : 'Varsayılan tema',
        '<div class="ay-okc-stack" id="ay-kisisel-form">' +
        '<div class="ay-renk-onizleme" id="ay-renk-onizleme">' +
        '<div class="ay-renk-bar" style="background:' +
        esc(light) +
        ';color:' +
        esc(primary) +
        '"><span class="ay-renk-dot" style="background:' +
        esc(primary) +
        '">GM</span> Önizleme</div>' +
        '<div class="ay-renk-actions">' +
        '<button type="button" class="ay-btn-primary" id="ay-renk-preview-btn" style="background:' +
        esc(primary) +
        '">Birincil buton</button>' +
        '<span class="ay-renk-chip" id="ay-renk-chip-occ" style="background:' +
        esc(occupied) +
        '">Dolu masa</span>' +
        '<span class="ay-renk-chip alt" id="ay-renk-chip-surf" style="background:' +
        esc(surface) +
        ';color:' +
        esc(primary) +
        '">Masa alanı</span>' +
        '</div></div>' +
        '<input type="hidden" id="ay_panel_renk" value="' +
        esc(primary) +
        '">' +
        '<input type="hidden" id="ay_panel_radius" value="' +
        esc(radius) +
        '">' +
        '<div class="ay-okc-group"><div class="ay-okc-group-title">Ana renk</div>' +
        '<p class="ay-okc-hint">Header, butonlar ve genel vurgu</p>' +
        '<div class="ay-renk-grid">' +
        cards +
        '</div>' +
        '<div class="ay-okc-form-row">' +
        '<input type="color" id="ay-renk-picker" class="ay-form-input" value="' +
        esc(primary) +
        '" style="width:64px;height:44px;padding:4px">' +
        '<input type="text" id="ay-renk-hex" class="ay-form-input mono" maxlength="7" value="' +
        esc(primary) +
        '" placeholder="#1976D2">' +
        '</div></div>' +
        renkSatir('Açık vurgu', 'Sekme zeminleri ve yumuşak arka planlar', 'ay-renk-light', light, 'ay_light_auto', lightAuto) +
        renkSatir('Vurgu (accent)', 'İkincil ton ve gradyan orta rengi', 'ay-renk-accent', accent, 'ay_accent_auto', accentAuto) +
        renkSatir('Dolu masa', 'Masalar ekranında dolu masa kartları', 'ay-renk-occupied', occupied, 'ay_occupied_auto', occupiedAuto) +
        renkSatir('Masa alanı zemin', 'Masalar grid arka planı', 'ay-renk-surface', surface, 'ay_surface_auto', surfaceAuto) +
        '<div class="ay-okc-group"><div class="ay-okc-group-title">Köşe yuvarlaklığı</div>' +
        '<div class="ay-okc-btn-row">' +
        radiusBtns +
        '</div></div>' +
        '<div class="ay-okc-btn-row">' +
        '<button type="button" class="ay-btn-ghost" id="ay-renk-varsayilan"><i class="fas fa-rotate-left"></i> Varsayılana dön</button>' +
        '</div></div>'
      )
    );
  }

  function renderPlatform() {
    var list = state.platformList;
    if (!list) {
      return panel('Platform', 'fas fa-plug', '', '<p class="ay-okc-hint">Yükleniyor…</p>');
    }
    if (list.schema_error) {
      return panel(
        'Platform',
        'fas fa-plug',
        '',
        '<p class="ay-okc-hint ay-okc-meta--warn">' + esc(list.schema_error) + '</p>'
      );
    }
    var platforms = Array.isArray(list.platforms) ? list.platforms : [];
    var cards = platforms
      .map(function (p) {
        var id = esc(p.platform);
        return (
          '<div class="ay-platform-card" data-platform="' +
          id +
          '">' +
          '<div class="ay-platform-card-head"><strong>' +
          esc(p.label || p.platform) +
          '</strong>' +
          (p.aktif ? '<span class="ay-okc-badge is-rest">Aktif</span>' : '<span class="ay-okc-meta">Kapalı</span>') +
          '</div>' +
          '<div class="ay-field-grid">' +
          field('Outlet / Restoran ID', 'outlet_id_' + p.platform, p.outlet_id || '', { placeholder: 'Restoran ID' }) +
          field('Client ID', 'client_id_' + p.platform, p.client_id || '', { placeholder: 'Client ID' }) +
          field('Client Secret', 'client_secret_' + p.platform, '', {
            type: 'password',
            placeholder: p.client_secret_set ? '•••••••• (değiştirmek için yazın)' : 'Secret',
          }) +
          field('Webhook secret', 'webhook_secret_' + p.platform, '', {
            type: 'password',
            placeholder: p.webhook_secret_set ? '••••••••' : 'Opsiyonel',
          }) +
          '<div><label class="ay-label">Ortam</label><select class="ay-form-input" name="ortam_' +
          id +
          '"><option value="sandbox"' +
          (p.ortam !== 'live' ? ' selected' : '') +
          '>Sandbox</option><option value="live"' +
          (p.ortam === 'live' ? ' selected' : '') +
          '>Live</option></select></div>' +
          toggleRow('Aktif', 'Platform siparişlerini al', 'aktif_' + p.platform, !!p.aktif) +
          '</div>' +
          (p.webhook_url
            ? '<p class="ay-okc-hint mono" style="word-break:break-all">Webhook: ' + esc(p.webhook_url) + '</p>'
            : '') +
          (p.son_test_durum
            ? '<p class="ay-okc-hint">Son test: ' +
            esc(p.son_test_durum) +
            (p.son_test_at ? ' · ' + esc(p.son_test_at) : '') +
            '</p>'
            : '') +
          '<div class="ay-okc-btn-row">' +
          '<button type="button" class="ay-btn-primary" data-pl-kaydet="' +
          id +
          '">Kaydet</button>' +
          '<button type="button" class="ay-btn-secondary" data-pl-test="' +
          id +
          '">Test</button>' +
          '</div></div>'
        );
      })
      .join('');

    return panel(
      'Platform entegrasyon',
      'fas fa-plug',
      'Yemeksepeti, Getir, Trendyol bağlantıları',
      '<div class="ay-okc-stack">' + cards + '</div>'
    );
  }

  function renderPlatformKampanyalar() {
    var k = state.kampanyaPanel;
    if (!k) {
      return panel('Platform Kampanyaları', 'fas fa-tags', '', '<p class="ay-okc-hint">Yükleniyor…</p>');
    }
    var tabs = (k.platforms || [])
      .map(function (p) {
        var on = p === k.platform;
        return (
          '<button type="button" class="ay-btn-secondary' +
          (on ? ' is-active' : '') +
          '" data-kampanya-platform="' +
          esc(p) +
          '">' +
          esc((k.labels && k.labels[p]) || p) +
          (k.aktif_flags && k.aktif_flags[p] ? '' : ' · kapalı') +
          '</button>'
        );
      })
      .join('');

    var promos = (k.promos || [])
      .map(function (pr) {
        return (
          '<tr><td>' +
          esc(pr.title || '—') +
          '</td><td>' +
          esc(String(pr.discount_type || '')) +
          '</td><td>' +
          esc(pr.amount != null ? String(pr.amount) : '—') +
          '</td></tr>'
        );
      })
      .join('');

    var kuponlar = (k.kuponlar || [])
      .map(function (ku) {
        return (
          '<tr><td class="mono">' +
          esc(ku.kod || '') +
          '</td><td>' +
          esc(String(ku.indirim_tipi || '')) +
          ' ' +
          esc(ku.indirim_degeri != null ? String(ku.indirim_degeri) : '') +
          '</td><td>' +
          (ku.yayinlandi ? '<span class="ay-okc-badge is-rest">Yayında</span>' : '—') +
          '</td><td><button type="button" class="ay-btn-secondary" data-kupon-push="' +
          esc(String(ku.id)) +
          '">' +
          (ku.yayinlandi ? 'Yeniden yayınla' : 'Yayınla') +
          '</button></td></tr>'
        );
      })
      .join('');

    return (
      panel(
        'Platform Kampanyaları',
        'fas fa-tags',
        k.baglanti_aktif ? k.platform_label + ' aktif' : (k.platform_label || '') + ' bağlantısı kapalı',
        '<div class="ay-okc-stack">' +
        '<div class="ay-okc-btn-row">' +
        tabs +
        '</div>' +
        '<div class="ay-okc-group"><div class="ay-okc-group-title">Platform promoları</div>' +
        (promos
          ? '<div class="ay-okc-table-wrap"><table class="ay-okc-table"><thead><tr><th>Başlık</th><th>Tip</th><th>Tutar</th></tr></thead><tbody>' +
          promos +
          '</tbody></table></div>'
          : '<p class="ay-okc-hint">Bu platformda promo yok veya bağlantı kapalı.</p>') +
        '</div>' +
        '<div class="ay-okc-group"><div class="ay-okc-group-title">Gazi Menü kuponları</div>' +
        (kuponlar
          ? '<div class="ay-okc-table-wrap"><table class="ay-okc-table"><thead><tr><th>Kod</th><th>İndirim</th><th>Durum</th><th></th></tr></thead><tbody>' +
          kuponlar +
          '</tbody></table></div>'
          : '<p class="ay-okc-hint">Kupon bulunamadı.</p>') +
        '</div></div>'
      )
    );
  }

  function loadPlatformListe() {
    return api()
      .postForm('/islem/platform-islem.php', { islem: 'baglanti_liste' })
      .then(function (res) {
        if (res && res.ok) state.platformList = res;
        else state.platformList = { platforms: [], schema_error: (res && res.message) || 'Yüklenemedi' };
      })
      .catch(function () {
        state.platformList = { platforms: [], schema_error: 'Bağlantı hatası' };
      });
  }

  function loadKampanyaPanel(platform) {
    var payload = { islem: 'kampanya_panel_get' };
    if (platform) payload.platform = platform;
    return api()
      .postForm('/islem/platform-islem.php', payload)
      .then(function (res) {
        if (res && res.ok) state.kampanyaPanel = res;
        else state.kampanyaPanel = { platforms: [], promos: [], kuponlar: [] };
      })
      .catch(function () {
        state.kampanyaPanel = { platforms: [], promos: [], kuponlar: [] };
      });
  }

  function saveHub() {
    if (state.busy) return;
    var form = document.getElementById('gm-ay-form');
    var listede = form && form.querySelector('[name="hub_listede"]');
    var masa = form && form.querySelector('[name="hub_masa_goster"]');
    var gosterim = form && form.querySelector('[name="hub_masa_gosterim"]:checked');
    var payload = {
      ajax: '1',
      islem: 'kaydet',
      hub_kaydet: '1',
      hub_listede: listede && listede.checked ? '1' : '0',
      hub_masa_goster: masa && masa.checked ? '1' : '0',
      hub_masa_gosterim: gosterim ? gosterim.value : 'sayi',
      hub_aciklama: (form && form.querySelector('[name="hub_aciklama"]') || {}).value || '',
      hub_mutfak_tipi: (form && form.querySelector('[name="hub_mutfak_tipi"]') || {}).value || '',
      hub_etiketler: (form && form.querySelector('[name="hub_etiketler"]') || {}).value || '',
    };
    state.busy = true;
    setSaveBusy(true);
    api()
      .postForm('/islem/hub-ayar-islem.php', payload)
      .then(function (res) {
        state.busy = false;
        setSaveBusy(false);
        if (!res || res.ok === false) {
          toast((res && (res.mesaj || res.message)) || 'Kaydedilemedi', 'red');
          return;
        }
        toast(res.mesaj || 'Hub ayarları kaydedildi');
        load();
      })
      .catch(function () {
        state.busy = false;
        setSaveBusy(false);
        toast('Bağlantı hatası', 'red');
      });
  }

  function save2fa() {
    if (state.busy) return;
    var modEl = document.querySelector('input[name="iki_asamali_mod"]:checked');
    var mod = modEl ? modEl.value : 'kapali';
    state.busy = true;
    setSaveBusy(true);
    api()
      .postForm('/islem/ayarlar-json.php', {
        islem: '2fa_kaydet',
        ayar_sekme: '2fa',
        iki_asamali_mod: mod,
      })
      .then(function (res) {
        state.busy = false;
        setSaveBusy(false);
        if (!res || !res.ok) {
          toast((res && res.mesaj) || 'Kaydedilemedi', 'red');
          return;
        }
        if (res.data) state.data = res.data;
        toast(res.mesaj || 'Kaydedildi');
        renderBody();
      })
      .catch(function () {
        state.busy = false;
        setSaveBusy(false);
        toast('Bağlantı hatası', 'red');
      });
  }

  function saveKisisellestir() {
    if (state.busy) return;
    var payload = collectKisisellestirPayload();
    if (!payload.panel_renk) {
      toast('Geçerli bir ana renk seçin', 'red');
      return;
    }
    state.busy = true;
    setSaveBusy(true);
    api()
      .postForm('/islem/ayarlar-json.php', payload)
      .then(function (res) {
        state.busy = false;
        setSaveBusy(false);
        if (!res || !res.ok) {
          toast((res && res.mesaj) || 'Kaydedilemedi', 'red');
          return;
        }
        if (res.data) state.data = res.data;
        if (window.GmThemeArayuz) {
          window.GmThemeArayuz.apply((res.data && res.data.arayuz) || null);
        }
        toast(res.mesaj || 'Kaydedildi');
        renderBody();
      })
      .catch(function () {
        state.busy = false;
        setSaveBusy(false);
        toast('Bağlantı hatası', 'red');
      });
  }

  function collectKisisellestirPayload() {
    function val(id) {
      var el = document.getElementById(id);
      return el ? String(el.value || '').trim() : '';
    }
    function checked(id) {
      var el = document.getElementById(id);
      return !!(el && el.checked);
    }
    return {
      islem: 'kaydet',
      ayar_sekme: 'kisisellestir',
      panel_renk: val('ay_panel_renk'),
      panel_renk_light: val('ay-renk-light-hex'),
      panel_renk_accent: val('ay-renk-accent-hex'),
      panel_renk_occupied: val('ay-renk-occupied-hex'),
      panel_renk_surface: val('ay-renk-surface-hex'),
      panel_radius: val('ay_panel_radius') || 'normal',
      panel_light_auto: checked('ay_light_auto') ? '1' : '',
      panel_accent_auto: checked('ay_accent_auto') ? '1' : '',
      panel_occupied_auto: checked('ay_occupied_auto') ? '1' : '',
      panel_surface_auto: checked('ay_surface_auto') ? '1' : '',
    };
  }

  function bindKisisellestir() {
    var root = document.getElementById('gm-ay-body');
    if (!root) return;

    function normHex(v) {
      v = String(v || '').trim().toUpperCase();
      if (!v) return '';
      if (v.charAt(0) !== '#') v = '#' + v;
      return /^#[0-9A-F]{6}$/.test(v) ? v : '';
    }

    function setPair(baseId, hex) {
      var h = normHex(hex);
      if (!h) return;
      var picker = document.getElementById(baseId + '-picker');
      var text = document.getElementById(baseId + '-hex');
      if (picker) picker.value = h;
      if (text) text.value = h;
    }

    function syncManualVisibility() {
      [
        ['ay_light_auto', 'ay-renk-light'],
        ['ay_accent_auto', 'ay-renk-accent'],
        ['ay_occupied_auto', 'ay-renk-occupied'],
        ['ay_surface_auto', 'ay-renk-surface'],
      ].forEach(function (pair) {
        var autoEl = document.getElementById(pair[0]);
        var satir = root.querySelector('[data-renk-satir="' + pair[1] + '"]');
        if (!satir) return;
        var manual = satir.querySelector('.ay-renk-manual');
        if (manual) manual.hidden = !!(autoEl && autoEl.checked);
      });
    }

    function currentTheme() {
      var primary = normHex(document.getElementById('ay_panel_renk') && document.getElementById('ay_panel_renk').value);
      if (!primary) return null;
      return {
        ozel: true,
        primary: primary,
        primary_light: (document.getElementById('ay-renk-light-hex') || {}).value,
        accent: (document.getElementById('ay-renk-accent-hex') || {}).value,
        occupied: (document.getElementById('ay-renk-occupied-hex') || {}).value,
        surface: (document.getElementById('ay-renk-surface-hex') || {}).value,
        radius: (document.getElementById('ay_panel_radius') || {}).value || 'normal',
        light_auto: !!(document.getElementById('ay_light_auto') && document.getElementById('ay_light_auto').checked),
        accent_auto: !!(document.getElementById('ay_accent_auto') && document.getElementById('ay_accent_auto').checked),
        occupied_auto: !!(document.getElementById('ay_occupied_auto') && document.getElementById('ay_occupied_auto').checked),
        surface_auto: !!(document.getElementById('ay_surface_auto') && document.getElementById('ay_surface_auto').checked),
      };
    }

    function refreshPreview() {
      var t = currentTheme();
      if (!t || !window.GmThemeArayuz) return;
      var resolved = window.GmThemeArayuz.resolveTheme(t);
      if (!resolved) return;
      window.GmThemeArayuz.apply(resolved, { persist: false });
      var bar = root.querySelector('.ay-renk-bar');
      var dot = root.querySelector('.ay-renk-dot');
      var btn = document.getElementById('ay-renk-preview-btn');
      var chipOcc = document.getElementById('ay-renk-chip-occ');
      var chipSurf = document.getElementById('ay-renk-chip-surf');
      if (bar) {
        bar.style.background = resolved.primary_light;
        bar.style.color = resolved.primary;
      }
      if (dot) dot.style.background = resolved.primary;
      if (btn) btn.style.background = resolved.primary;
      if (chipOcc) chipOcc.style.background = resolved.occupied;
      if (chipSurf) {
        chipSurf.style.background = resolved.surface;
        chipSurf.style.color = resolved.primary;
      }
      if (t.light_auto) setPair('ay-renk-light', resolved.primary_light);
      if (t.accent_auto) setPair('ay-renk-accent', resolved.accent);
      if (t.occupied_auto) setPair('ay-renk-occupied', resolved.occupied);
      if (t.surface_auto) setPair('ay-renk-surface', resolved.surface);
    }

    function applyPrimary(hex) {
      hex = normHex(hex);
      if (!hex) return;
      var hidden = document.getElementById('ay_panel_renk');
      var picker = document.getElementById('ay-renk-picker');
      var text = document.getElementById('ay-renk-hex');
      if (hidden) hidden.value = hex;
      if (picker) picker.value = hex;
      if (text) text.value = hex;
      root.querySelectorAll('.ay-renk-kart').forEach(function (c) {
        c.classList.toggle('is-on', String(c.getAttribute('data-renk') || '').toUpperCase() === hex);
      });
      refreshPreview();
    }

    root.querySelectorAll('.ay-renk-kart').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyPrimary(btn.getAttribute('data-renk'));
      });
    });

    var picker = document.getElementById('ay-renk-picker');
    var hexInp = document.getElementById('ay-renk-hex');
    if (picker) picker.addEventListener('input', function () {
      applyPrimary(picker.value);
    });
    if (hexInp) {
      hexInp.addEventListener('change', function () {
        applyPrimary(hexInp.value);
      });
    }

    ['ay-renk-light', 'ay-renk-accent', 'ay-renk-occupied', 'ay-renk-surface'].forEach(function (base) {
      var p = document.getElementById(base + '-picker');
      var h = document.getElementById(base + '-hex');
      if (p) {
        p.addEventListener('input', function () {
          setPair(base, p.value);
          refreshPreview();
        });
      }
      if (h) {
        h.addEventListener('change', function () {
          setPair(base, h.value);
          refreshPreview();
        });
      }
    });

    ['ay_light_auto', 'ay_accent_auto', 'ay_occupied_auto', 'ay_surface_auto'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', function () {
        syncManualVisibility();
        refreshPreview();
      });
    });

    root.querySelectorAll('.ay-radius-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var r = btn.getAttribute('data-radius') || 'normal';
        var hid = document.getElementById('ay_panel_radius');
        if (hid) hid.value = r;
        root.querySelectorAll('.ay-radius-btn').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        refreshPreview();
      });
    });

    syncManualVisibility();

    var reset = document.getElementById('ay-renk-varsayilan');
    if (reset) {
      reset.addEventListener('click', function () {
        if (!window.confirm('Arayüz ayarları varsayılana dönsün mü?')) return;
        api()
          .postForm('/islem/ayarlar-json.php', {
            islem: 'kaydet',
            ayar_sekme: 'kisisellestir',
            arayuz_varsayilan: '1',
          })
          .then(function (res) {
            if (res && res.ok) {
              if (res.data) state.data = res.data;
              if (window.GmThemeArayuz) {
                window.GmThemeArayuz.apply((res.data && res.data.arayuz) || null);
              }
              toast(res.mesaj || 'Varsayılana dönüldü');
              renderBody();
            } else toast((res && res.mesaj) || 'Başarısız', 'red');
          });
      });
    }
  }

  function bind2fa() {
    var onay = document.getElementById('ay-totp-onayla');
    var iptal = document.getElementById('ay-totp-iptal');
    if (onay) {
      onay.addEventListener('click', function () {
        var kod = (document.getElementById('ay-totp-kod') || {}).value || '';
        api()
          .postForm('/islem/ayarlar-json.php', {
            islem: '2fa_totp_onayla',
            ayar_sekme: '2fa',
            totp_kod: String(kod).trim(),
            totp_onayla: '1',
          })
          .then(function (res) {
            if (res && res.ok) {
              if (res.data) state.data = res.data;
              toast(res.mesaj || 'Onaylandı');
              renderBody();
            } else toast((res && res.mesaj) || 'Kod hatalı', 'red');
          });
      });
    }
    if (iptal) {
      iptal.addEventListener('click', function () {
        api()
          .postForm('/islem/ayarlar-json.php', {
            islem: '2fa_totp_iptal',
            ayar_sekme: '2fa',
            totp_iptal: '1',
          })
          .then(function (res) {
            if (res && res.data) state.data = res.data;
            toast((res && res.mesaj) || 'İptal');
            renderBody();
          });
      });
    }
  }

  function bindPlatform() {
    var root = document.getElementById('gm-ay-body');
    if (!root) return;
    root.querySelectorAll('[data-pl-kaydet]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var p = btn.getAttribute('data-pl-kaydet');
        var card = root.querySelector('.ay-platform-card[data-platform="' + p + '"]');
        if (!card) return;
        var payload = {
          islem: 'baglanti_kaydet',
          platform: p,
          outlet_id: (card.querySelector('[name="outlet_id_' + p + '"]') || {}).value || '',
          client_id: (card.querySelector('[name="client_id_' + p + '"]') || {}).value || '',
          client_secret: (card.querySelector('[name="client_secret_' + p + '"]') || {}).value || '',
          webhook_secret: (card.querySelector('[name="webhook_secret_' + p + '"]') || {}).value || '',
          ortam: (card.querySelector('[name="ortam_' + p + '"]') || {}).value || 'sandbox',
          aktif: card.querySelector('[name="aktif_' + p + '"]:checked') ? '1' : '0',
        };
        api()
          .postForm('/islem/platform-islem.php', payload)
          .then(function (res) {
            toast((res && (res.message || res.mesaj)) || (res && res.ok ? 'Kaydedildi' : 'Hata'), res && res.ok ? undefined : 'red');
            if (res && res.ok) {
              loadPlatformListe().then(function () {
                renderBody();
              });
            }
          });
      });
    });
    root.querySelectorAll('[data-pl-test]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var p = btn.getAttribute('data-pl-test');
        api()
          .postForm('/islem/platform-islem.php', { islem: 'baglanti_test', platform: p })
          .then(function (res) {
            toast((res && res.message) || (res && res.test ? 'Test OK' : 'Test başarısız'), res && res.test ? undefined : 'red');
            if (res && res.ok) {
              loadPlatformListe().then(function () {
                renderBody();
              });
            }
          });
      });
    });
  }

  function bindKampanyalar() {
    var root = document.getElementById('gm-ay-body');
    if (!root) return;
    root.querySelectorAll('[data-kampanya-platform]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var p = btn.getAttribute('data-kampanya-platform');
        loadKampanyaPanel(p).then(function () {
          renderBody();
        });
      });
    });
    root.querySelectorAll('[data-kupon-push]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kid = btn.getAttribute('data-kupon-push');
        var plat = (state.kampanyaPanel && state.kampanyaPanel.platform) || '';
        api()
          .postForm('/islem/platform-islem.php', {
            islem: 'kupon_platform_push',
            kupon_id: kid,
            platforms: [plat],
          })
          .then(function (res) {
            toast((res && res.message) || (res && res.ok ? 'Yayınlandı' : 'Hata'), res && res.ok ? undefined : 'red');
            if (res && res.ok) {
              loadKampanyaPanel(plat).then(function () {
                renderBody();
              });
            }
          });
      });
    });
  }

  function renderBody() {
    var body = document.getElementById('gm-ay-body');
    var title = document.getElementById('gm-ay-title');
    var desc = document.getElementById('gm-ay-desc');
    var meta = sekmeler()[state.sekme] || { label: state.sekme, hint: '' };
    if (title) title.textContent = String(meta.label || state.sekme).toUpperCase();
    if (desc) desc.textContent = meta.hint || '';
    if (!body) return;

    var html = '';
    destroyKonumMap();
    if (state.sekme === 'genel') html = renderGenel();
    else if (state.sekme === 'konum') html = renderKonum();
    else if (state.sekme === 'guvenlik') html = renderGuvenlik();
    else if (state.sekme === 'fatura') html = renderFatura();
    else if (state.sekme === 'program') html = renderProgram();
    else if (state.sekme === 'okc') html = renderOkc();
    else if (state.sekme === '2fa') html = render2fa();
    else if (state.sekme === 'kisisellestir') html = renderKisisellestir();
    else if (state.sekme === 'platform') html = renderPlatform();
    else if (state.sekme === 'platform-kampanyalar') html = renderPlatformKampanyalar();
    else if (state.sekme === 'hub') html = renderHub();
    else html = renderComing(state.sekme);

    body.innerHTML = '<form id="gm-ay-form" onsubmit="return false">' + html + '</form>';
    bindBody();
    if (state.sekme === 'konum') {
      window.requestAnimationFrame(function () {
        initKonumMap();
      });
    }
  }

  function collectForm() {
    var form = document.getElementById('gm-ay-form');
    if (!form) return {};
    var fd = new FormData(form);
    var out = {};
    fd.forEach(function (v, k) {
      if (k.slice(-2) === '[]') {
        var base = k.slice(0, -2);
        if (!out[base]) out[base] = [];
        out[base].push(String(v));
        return;
      }
      out[k] = String(v);
    });
    // unchecked checkboxes → omit (server treats missing as 0)
    form.querySelectorAll('input[type="checkbox"][name]').forEach(function (cb) {
      if (!cb.checked) delete out[cb.name];
      else out[cb.name] = '1';
    });
    return out;
  }

  function saveBusiness() {
    if (state.busy) return;
    if (state.data && state.data.can_manage === false) {
      toast('Yetkiniz yok', 'red');
      return;
    }
    var fields = collectForm();
    fields.islem = 'kaydet';
    fields.ayar_sekme = state.sekme;
    fields.format = 'json';
    if (state.logoBase64) fields.logo_base64 = state.logoBase64;

    // array fields for oturma kontur — postForm supports arrays as k[]
    var payload = {};
    Object.keys(fields).forEach(function (k) {
      payload[k] = fields[k];
    });
    // Fix oturma arrays from FormData naming
    var form = document.getElementById('gm-ay-form');
    if (form && state.sekme === 'genel') {
      payload.oturma_kontur_dakika = [];
      payload.oturma_kontur_renk = [];
      payload.oturma_kontur_etiket = [];
      form.querySelectorAll('input[name="oturma_kontur_dakika[]"]').forEach(function (el) {
        payload.oturma_kontur_dakika.push(el.value);
      });
      form.querySelectorAll('input[name="oturma_kontur_renk[]"]').forEach(function (el) {
        payload.oturma_kontur_renk.push(el.value);
      });
      form.querySelectorAll('input[name="oturma_kontur_etiket[]"]').forEach(function (el) {
        payload.oturma_kontur_etiket.push(el.value);
      });
    }

    state.busy = true;
    setSaveBusy(true);
    api()
      .postForm('/islem/ayarlar-json.php', payload)
      .then(function (res) {
        state.busy = false;
        setSaveBusy(false);
        if (res && res.ok) {
          if (res.data) {
            state.data = ensureAyarlarSekmeler(res.data);
            writeAyarlarCache(state.data);
          }
          state.logoBase64 = '';
          toast(res.mesaj || 'Kaydedildi');
          renderMenu();
          renderBody();
        } else toast((res && res.mesaj) || 'Kayıt başarısız', 'red');
      })
      .catch(function () {
        state.busy = false;
        setSaveBusy(false);
        toast('Bağlantı hatası', 'red');
      });
  }

  function saveProgram() {
    if (!canSaveProgram()) {
      toast('Kaydetmek için yeni Gazi Menü Setup gerekir', 'red');
      return;
    }
    var fields = collectForm();
    var modeEl = document.querySelector('input[name="secondaryDisplayMode"]:checked');
    var windowModeEl = document.querySelector('input[name="windowMode"]:checked');
    var kitchenEl = document.querySelector('input[name="kitchenPrintMode"]:checked');
    state.busy = true;
    setSaveBusy(true);
    var roleEl = document.querySelector('input[name="deviceRole"]:checked');
    var role = roleEl && roleEl.value === 'garson' ? 'garson' : 'kasa';
    window.GmHost.saveSettings({
      panelBaseUrl: String(fields.panelBaseUrl || '').trim(),
      gaziRoot: String(fields.gaziRoot || '').trim(),
      autoStartChrome: !!document.querySelector('input[name="autoStartChrome"]:checked'),
      autoStartPrintAgent: !!document.querySelector('input[name="autoStartPrintAgent"]:checked'),
      autoStartOkcAgent: !!document.querySelector('input[name="autoStartOkcAgent"]:checked'),
      lanHubEnabled: !!document.querySelector('input[name="lanHubEnabled"]:checked'),
      lanPort: parseInt(fields.lanPort, 10) || 8787,
      secondaryDisplayMode: modeEl ? modeEl.value : 'none',
      windowMode: windowModeEl ? windowModeEl.value : 'fullscreen',
      kitchenPrintMode: kitchenEl && kitchenEl.value === 'agent' ? 'agent' : 'local',
      deviceRole: role,
      deviceLabel: String(fields.deviceLabel || '').trim(),
      venueDevices: {
        kasa: parseInt(fields.venueKasaCount, 10) || 1,
        garson: parseInt(fields.venueGarsonCount, 10) || 0,
      },
    })
      .then(function (next) {
        state.busy = false;
        setSaveBusy(false);
        state.program = next || state.program;
        if (window.GM_DESKTOP_BOOTSTRAP) {
          window.GM_DESKTOP_BOOTSTRAP.settings = state.program;
        }
        if (window.GmAccess && typeof window.GmAccess.syncDevice === 'function') {
          window.GmAccess.syncDevice();
        }
        if (api().persistKitchenPrintMode) {
          api().persistKitchenPrintMode(state.program.kitchenPrintMode);
        }
        toast('Program ayarları kaydedildi');
        refreshServices();
      })
      .catch(function (e) {
        state.busy = false;
        setSaveBusy(false);
        toast((e && e.message) || 'Kayıt başarısız', 'red');
      });
  }

  function saveOkc() {
    if (state.busy) return;
    state.busy = true;
    setSaveBusy(true);
    var on = !!document.querySelector('input[name="avans_odeme_aktif"]:checked');
    var payload = {
      islem: 'kaydet',
      ayar_sekme: 'okc',
      avans_odeme_aktif: on ? '1' : '0',
    };
    var ipEl = document.querySelector('input[name="pavo_ip"]');
    var portEl = document.querySelector('input[name="cihaz_port"]');
    var flowEl = document.querySelector('select[name="pavo_sale_flow"]');
    var widthEl = document.querySelector('select[name="pavo_receipt_width"]');
    if (ipEl) payload.pavo_ip = String(ipEl.value || '').trim();
    if (portEl) payload.cihaz_port = String(portEl.value || '').trim();
    if (flowEl) payload.pavo_sale_flow = String(flowEl.value || '').trim();
    if (widthEl) payload.pavo_receipt_width = String(widthEl.value || '').trim();

    var localCihaz = {};
    var baglantiEl = document.querySelector('input[name="beko_baglanti"]:checked');
    if (baglantiEl) localCihaz.connection_type = String(baglantiEl.value || '').trim();
    var cid = document.querySelector('input[name="beko_client_id"]');
    var csec = document.querySelector('input[name="beko_client_secret"]');
    var tid = document.querySelector('input[name="beko_terminal_id"]');
    var bid = document.querySelector('input[name="beko_branch_id"]');
    var apiBase = document.querySelector('input[name="beko_cloud_api_base"]');
    var authUrl = document.querySelector('input[name="beko_cloud_auth_url"]');
    var cbUrl = document.querySelector('input[name="beko_cloud_callback_url"]');
    var modeEl = document.querySelector('input[name="beko_basket_mode"]:checked');
    if (cid) localCihaz.client_id = String(cid.value || '').trim();
    if (csec && String(csec.value || '').trim()) localCihaz.client_secret = String(csec.value || '').trim();
    if (tid) localCihaz.terminal_id = String(tid.value || '').trim();
    if (bid) localCihaz.branch_id = String(bid.value || '').trim();
    if (apiBase) {
      localCihaz.cloud_api_base = String(apiBase.value || '').trim();
      localCihaz.api_base_url = localCihaz.cloud_api_base;
    }
    if (authUrl) localCihaz.cloud_auth_url = String(authUrl.value || '').trim();
    if (cbUrl) localCihaz.cloud_callback_url = String(cbUrl.value || '').trim();
    if (modeEl) localCihaz.basket_mode = String(modeEl.value || 'instant').trim();
    if (localCihaz.client_id) payload.client_id = localCihaz.client_id;
    if (localCihaz.terminal_id) payload.terminal_id = localCihaz.terminal_id;
    if (localCihaz.branch_id) payload.branch_id = localCihaz.branch_id;
    if (localCihaz.cloud_api_base) payload.api_base_url = localCihaz.cloud_api_base;
    if (localCihaz.basket_mode) payload.basket_mode = localCihaz.basket_mode;
    // connection_type / baglanti_tipi panele GÖNDERİLMEZ.
    // PHP cihaz_durum + bu alanlar DB'deki CLOUD'u WIRE'a çeviriyordu.

    var afterPanel = function (res) {
      state.busy = false;
      setSaveBusy(false);
      if (localCihaz.connection_type) {
        window.GM_OKC_CONNECTION_TYPE = localCihaz.connection_type;
      }
      if (!res || !res.ok) {
        toast((res && res.mesaj) || 'OKC ayarı kaydedilemedi', 'red');
        return;
      }
      if (res.data) state.data = res.data;
      if (!state.data) state.data = {};
      if (!state.data.okc) state.data.okc = {};
      Object.keys(localCihaz).forEach(function (k) {
        if (localCihaz[k] == null || localCihaz[k] === '') return;
        state.data.okc[k] = localCihaz[k];
      });
      toast(res.mesaj || 'Kaydedildi');
      overlayLocalOkcCihaz({ skipSync: true }).then(function () {
        if (state.data && state.data.okc && localCihaz.connection_type) {
          state.data.okc.connection_type = localCihaz.connection_type;
          window.GM_OKC_CONNECTION_TYPE = localCihaz.connection_type;
        }
        renderBody();
      });
    };

    var panelSave = function () {
      return api()
        .postForm('/islem/ayarlar-json.php', payload)
        .then(afterPanel)
        .catch(function () {
          state.busy = false;
          setSaveBusy(false);
          toast('Bağlantı hatası', 'red');
        });
    };

    if (localCihaz.connection_type && window.GmHost && typeof window.GmHost.saveOkcCihaz === 'function') {
      window.GmHost.saveOkcCihaz(localCihaz)
        .then(function (r) {
          if (!r || !r.ok) {
            state.busy = false;
            setSaveBusy(false);
            toast((r && r.error) || 'Yerel Beko ayarı yazılamadı', 'red');
            return;
          }
          return panelSave();
        })
        .catch(function (e) {
          state.busy = false;
          setSaveBusy(false);
          toast(String((e && e.message) || e || 'Kayıt hatası'), 'red');
        });
      return;
    }
    panelSave();
  }

  function setSaveBusy(on) {
    ['gm-ay-save', 'gm-ay-save-top'].forEach(function (id) {
      var b = document.getElementById(id);
      if (!b) return;
      b.disabled = !!on;
      if (id === 'gm-ay-save-top') {
        b.innerHTML = on
          ? '<i class="fas fa-circle-notch fa-spin"></i> Kaydediliyor…'
          : '<i class="fas fa-check"></i> Kaydet';
      } else {
        b.innerHTML = on
          ? '<i class="fas fa-circle-notch fa-spin"></i> Kaydediliyor…'
          : '<i class="fas fa-check"></i> Değişiklikleri kaydet';
      }
    });
  }

  function onSave() {
    if (state.sekme === 'program') saveProgram();
    else if (state.sekme === 'okc') saveOkc();
    else if (state.sekme === '2fa') save2fa();
    else if (state.sekme === 'kisisellestir') saveKisisellestir();
    else if (['genel', 'konum', 'guvenlik', 'fatura'].indexOf(state.sekme) >= 0) saveBusiness();
    else if (state.sekme === 'platform' || state.sekme === 'platform-kampanyalar') {
      toast('Bu sekmede kart üzerindeki Kaydet / Yayınla butonlarını kullanın', 'info');
    } else if (state.sekme === 'hub') saveHub();
    else toast('Bu sekme henüz kayda bağlı değil', 'red');
  }

  function bindBody() {
    var root = document.getElementById('gm-ay-body');
    if (!root) return;

    root.querySelectorAll('.ay-choice input[type="radio"]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var name = inp.getAttribute('name');
        root.querySelectorAll('.ay-choice input[name="' + name + '"]').forEach(function (other) {
          var lab = other.closest('.ay-choice');
          if (lab) lab.classList.toggle('is-on', other.checked);
        });
        if (name === 'deviceRole' && inp.checked) {
          var lan = root.querySelector('input[name="lanHubEnabled"]');
          var okc = root.querySelector('input[name="autoStartOkcAgent"]');
          var none = root.querySelector('input[name="secondaryDisplayMode"][value="none"]');
          if (inp.value === 'garson') {
            if (lan) lan.checked = false;
            if (okc) okc.checked = false;
            if (none) {
              none.checked = true;
              none.dispatchEvent(new Event('change'));
            }
          } else {
            if (lan) lan.checked = true;
            if (okc) okc.checked = true;
          }
        }
      });
    });

    var nameInput = root.querySelector('[name="isletme_adi"]');
    if (nameInput) {
      nameInput.addEventListener('input', function () {
        var p = document.getElementById('ay-name-preview');
        if (p) p.textContent = nameInput.value;
      });
    }

    var logoFile = document.getElementById('ay-logo-file');
    if (logoFile) {
      logoFile.addEventListener('change', function () {
        var f = logoFile.files && logoFile.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          state.logoBase64 = String(reader.result || '');
          var box = document.getElementById('ay-logo-preview');
          if (box) box.innerHTML = '<img src="' + esc(state.logoBase64) + '" alt="">';
        };
        reader.readAsDataURL(f);
      });
    }

    var hubKapak = document.getElementById('ay-hub-kapak-file');
    if (hubKapak) {
      hubKapak.addEventListener('change', function () {
        var f = hubKapak.files && hubKapak.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          state.hubKapakBase64 = String(reader.result || '');
          var box = document.getElementById('ay-hub-kapak-preview');
          if (box) box.innerHTML = '<img src="' + esc(state.hubKapakBase64) + '" alt="">';
        };
        reader.readAsDataURL(f);
      });
    }
    var hubMasa = document.getElementById('ay-hub-masa-goster');
    var hubOpts = document.getElementById('ay-hub-masa-opts');
    if (hubMasa && hubOpts) {
      hubMasa.addEventListener('change', function () {
        hubOpts.style.display = hubMasa.checked ? '' : 'none';
      });
    }
    root.querySelectorAll('[data-hub-ext]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        var url = a.getAttribute('data-hub-ext') || a.getAttribute('href');
        if (!url) return;
        if (window.gaziMenu && typeof window.gaziMenu.openExternal === 'function') {
          e.preventDefault();
          window.gaziMenu.openExternal(url);
        }
      });
    });

    var findMe = document.getElementById('ay-find-me');
    if (findMe) {
      findMe.addEventListener('click', function () {
        findMyLocation();
      });
    }

    var adresBtn = document.getElementById('ay-adres-ara-btn');
    var adresInp = document.getElementById('ay-adres-ara');
    if (adresBtn) {
      adresBtn.addEventListener('click', function () {
        searchAddress();
      });
    }
    if (adresInp) {
      adresInp.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          searchAddress();
        }
      });
    }

    root.querySelectorAll('.ay-option-card input[type="radio"], .ay-choice input[type="radio"]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var name = inp.getAttribute('name');
        if (!name) return;
        root.querySelectorAll('input[name="' + name + '"]').forEach(function (other) {
          var card = other.closest('.ay-option-card, .ay-choice');
          if (card) card.classList.toggle('is-on', other.checked);
        });
        if (name === 'beko_baglanti' && inp.checked) {
          if (!state.data) state.data = {};
          if (!state.data.okc) state.data.okc = {};
          if (String(state.data.okc.connection_type || '') !== String(inp.value || '')) {
            state.data.okc.connection_type = inp.value;
            renderBody();
          }
        }
      });
    });

    var konturEkle = document.getElementById('ay-kontur-ekle');
    if (konturEkle) {
      konturEkle.addEventListener('click', function () {
        var wrap = document.getElementById('ay-kontur-rows');
        if (!wrap) return;
        var div = document.createElement('div');
        div.className = 'oturma-kontur-row';
        div.innerHTML =
          '<input type="text" name="oturma_kontur_etiket[]" class="ay-form-input" placeholder="Etiket">' +
          '<input type="number" name="oturma_kontur_dakika[]" class="ay-form-input" value="0" min="0">' +
          '<input type="color" name="oturma_kontur_renk[]" class="ay-form-input" value="#ef4444" style="height:40px;padding:3px">' +
          '<button type="button" class="js-kontur-del ay-kontur-del">Sil</button>';
        wrap.appendChild(div);
      });
    }
    root.querySelectorAll('.js-kontur-del').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var row = btn.closest('.oturma-kontur-row');
        if (row) row.remove();
      });
    });

    root.querySelectorAll('[data-inv]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.invTab = btn.getAttribute('data-inv') || 'kurumsal';
        renderBody();
      });
    });

    var apiToggle = document.getElementById('ay-api-toggle');
    if (apiToggle) {
      apiToggle.addEventListener('click', function () {
        var inp = document.getElementById('ay-api-key');
        if (!inp) return;
        inp.type = inp.type === 'password' ? 'text' : 'password';
      });
    }
    var apiCreate = document.getElementById('ay-api-create');
    if (apiCreate) {
      apiCreate.addEventListener('click', function () {
        if (!window.confirm('Yeni API anahtarı mevcut anahtarın yerini alır. Devam?')) return;
        api()
          .postForm('/islem/ayarlar-json.php', { islem: 'api_key_olustur', format: 'json' })
          .then(function (res) {
            if (res && res.ok) {
              toast(res.mesaj || 'Oluşturuldu');
              return load();
            }
            toast((res && res.mesaj) || 'Hata', 'red');
          })
          .catch(function () {
            toast('Bağlantı hatası', 'red');
          });
      });
    }

    var setupBtn = document.getElementById('ay-open-setup');
    if (setupBtn && window.GmHost && window.GmHost.openSetupWizard) {
      setupBtn.addEventListener('click', function () {
        window.GmHost.openSetupWizard();
      });
    }

    var pickVid = document.getElementById('ay-cd-video-pick');
    if (pickVid && window.GmHost && typeof window.GmHost.pickCustomerDisplayVideo === 'function') {
      pickVid.addEventListener('click', function () {
        pickVid.disabled = true;
        window.GmHost.pickCustomerDisplayVideo()
          .then(function (res) {
            pickVid.disabled = false;
            if (!res || res.cancelled) return;
            if (!res.ok) {
              toast((res && res.error) || 'Video seçilemedi', 'red');
              return;
            }
            state.program = Object.assign({}, resolveProgramSettings(), {
              customerDisplayVideoPath: res.videoPath || '',
              customerDisplayVideoName: res.videoName || '',
            });
            if (window.GM_DESKTOP_BOOTSTRAP) {
              window.GM_DESKTOP_BOOTSTRAP.settings = state.program;
            }
            toast('Reklam videosu kaydedildi');
            renderBody();
          })
          .catch(function (e) {
            pickVid.disabled = false;
            toast((e && e.message) || 'Video seçilemedi', 'red');
          });
      });
    }
    var clearVid = document.getElementById('ay-cd-video-clear');
    if (clearVid && window.GmHost && typeof window.GmHost.clearCustomerDisplayVideo === 'function') {
      clearVid.addEventListener('click', function () {
        clearVid.disabled = true;
        window.GmHost.clearCustomerDisplayVideo()
          .then(function (res) {
            clearVid.disabled = false;
            if (!res || !res.ok) {
              toast((res && res.error) || 'Kaldırılamadı', 'red');
              return;
            }
            state.program = Object.assign({}, resolveProgramSettings(), {
              customerDisplayVideoPath: '',
              customerDisplayVideoName: '',
            });
            if (window.GM_DESKTOP_BOOTSTRAP) {
              window.GM_DESKTOP_BOOTSTRAP.settings = state.program;
            }
            toast('Video kaldırıldı');
            renderBody();
          })
          .catch(function (e) {
            clearVid.disabled = false;
            toast((e && e.message) || 'Kaldırılamadı', 'red');
          });
      });
    }

    var svcRefresh = document.getElementById('ay-svc-refresh');
    if (svcRefresh) {
      svcRefresh.addEventListener('click', function () {
        refreshServices(true);
      });
    }
    root.querySelectorAll('[data-restart]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        restartNamedService(btn.getAttribute('data-restart'));
      });
    });
    bindOkcPavo();
    bind2fa();
    bindKisisellestir();
    bindLanPair();
    bindPlatform();
    bindKampanyalar();
  }

  function formatLanSeen(iso) {
    if (!iso) return '—';
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return '—';
      return d.toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '—';
    }
  }

  function paintLanDevices(devices) {
    var host = document.getElementById('ay-lan-devices');
    if (!host) return;
    devices = Array.isArray(devices) ? devices : [];
    if (!devices.length) {
      host.innerHTML = '<p class="ay-okc-hint">Eşleşmiş cihaz yok.</p>';
      return;
    }
    host.innerHTML = devices
      .map(function (d) {
        return (
          '<div class="ay-lan-dev-row" data-dev="' +
          esc(d.id) +
          '"><div><strong>' +
          esc(d.name || 'Cihaz') +
          '</strong><span>Son: ' +
          esc(formatLanSeen(d.last_seen_at || d.created_at)) +
          '</span></div>' +
          '<button type="button" class="ay-btn-ghost" data-lan-revoke="' +
          esc(d.id) +
          '">İptal et</button></div>'
        );
      })
      .join('');
    host.querySelectorAll('[data-lan-revoke]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-lan-revoke');
        if (!window.GmHost || typeof window.GmHost.lanDeviceRevoke !== 'function') return;
        btn.disabled = true;
        window.GmHost.lanDeviceRevoke(id)
          .then(function (r) {
            if (r && r.ok) {
              toast('Cihaz iptal edildi');
              refreshLanDevices();
            } else {
              btn.disabled = false;
              toast((r && r.error) || 'İptal edilemedi', 'red');
            }
          })
          .catch(function () {
            btn.disabled = false;
            toast('İptal edilemedi', 'red');
          });
      });
    });
  }

  function refreshLanDevices() {
    if (!window.GmHost || typeof window.GmHost.lanDevices !== 'function') {
      paintLanDevices([]);
      return Promise.resolve();
    }
    return window.GmHost.lanDevices()
      .then(function (r) {
        paintLanDevices((r && r.devices) || []);
      })
      .catch(function () {
        paintLanDevices([]);
      });
  }

  function stopLanPairTick() {
    if (state.lanPairTick) {
      clearInterval(state.lanPairTick);
      state.lanPairTick = null;
    }
  }

  function unbindLanPairEsc() {
    if (state.lanPairEsc) {
      document.removeEventListener('keydown', state.lanPairEsc);
      state.lanPairEsc = null;
    }
  }

  function scrubLanPairOverlay() {
    var pinEl = document.getElementById('ay-lan-pair-pin');
    var ttlEl = document.getElementById('ay-lan-pair-ttl');
    var qrEl = document.getElementById('ay-lan-pair-qr');
    var ipEl = document.getElementById('ay-lan-pair-ip');
    if (pinEl) pinEl.textContent = '------';
    if (ttlEl) ttlEl.textContent = '';
    if (qrEl) {
      qrEl.removeAttribute('src');
      qrEl.alt = '';
    }
    if (ipEl) ipEl.textContent = '';
  }

  function ensureLanPairOverlay() {
    var ov = document.getElementById('ay-lan-pair-ov');
    if (ov && !ov.querySelector('.ay-lan-pair-pin-label')) {
      ov.remove();
      ov = null;
    }
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'ay-lan-pair-ov';
    ov.className = 'ay-lan-pair-ov';
    ov.hidden = true;
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.innerHTML =
      '<div class="ay-lan-pair-card">' +
      '<p class="ay-lan-pair-k">Telefon kamerasıyla QR’ı okutun. Tarayıcı açılır, Gazi Menü bağlanır.</p>' +
      '<img id="ay-lan-pair-qr" alt="QR" width="240" height="240">' +
      '<p class="ay-lan-pair-pin-label">PIN</p>' +
      '<div class="ay-lan-pair-pin" id="ay-lan-pair-pin">------</div>' +
      '<p class="ay-lan-pair-ttl" id="ay-lan-pair-ttl"></p>' +
      '<p class="ay-okc-hint mono" id="ay-lan-pair-ip"></p>' +
      '<p class="ay-okc-hint">Kapatınca kod geçersiz olur.</p>' +
      '<button type="button" class="ay-btn-ghost" id="ay-lan-pair-close">Kapat</button>' +
      '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) {
      if (e.target === ov) hideLanPairOverlay({ cancel: true });
    });
    var closeBtn = ov.querySelector('#ay-lan-pair-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        hideLanPairOverlay({ cancel: true });
      });
    }
    return ov;
  }

  function hideLanPairOverlay(opts) {
    opts = opts || {};
    stopLanPairTick();
    unbindLanPairEsc();
    var ov = document.getElementById('ay-lan-pair-ov');
    if (ov) ov.hidden = true;
    scrubLanPairOverlay();
    if (opts.cancel !== false && window.GmHost && typeof window.GmHost.lanPairCancel === 'function') {
      window.GmHost.lanPairCancel().catch(function () {});
    }
  }

  function paintLanPairSession(sess) {
    if (!sess || !sess.ok || !sess.pin) return;
    var ov = ensureLanPairOverlay();
    ov.hidden = false;
    var pinEl = document.getElementById('ay-lan-pair-pin');
    var ttlEl = document.getElementById('ay-lan-pair-ttl');
    var qrEl = document.getElementById('ay-lan-pair-qr');
    var ipEl = document.getElementById('ay-lan-pair-ip');
    if (pinEl) pinEl.textContent = String(sess.pin).replace(/(\d{3})(\d{3})/, '$1 $2');
    var left = Math.max(0, Math.ceil((sess.remaining_ms != null ? sess.remaining_ms : sess.ttl_ms || 0) / 1000));
    if (ttlEl) ttlEl.textContent = left > 0 ? left + ' sn' : 'Süre doldu';
    if (ipEl) {
      ipEl.textContent = sess.lan_ip ? sess.lan_ip + ':' + sess.lan_port : 'IP bekleniyor — PIN yine de geçerli';
    }
    if (qrEl && (sess.pair_qr_url || sess.pair_url)) {
      var dataUrl = qrDataUrl(sess.pair_qr_url || sess.pair_url, 240);
      if (dataUrl) qrEl.src = dataUrl;
    }
  }

  function onLanPairStatus(st) {
    if (state.destroyed) return;
    if (st && st.paired) {
      hideLanPairOverlay({ cancel: false });
      refreshLanDevices();
      toast(st.cihaz_adi ? st.cihaz_adi + ' bağlandı' : 'Cihaz bağlandı');
      return;
    }
    if (!st || !st.active) {
      hideLanPairOverlay({ cancel: false });
      refreshLanDevices();
      if (st && st.locked) toast('Eşleştirme kilitlendi', 'red');
      return;
    }
    paintLanPairSession(st);
  }

  function startLanPairWatch() {
    stopLanPairTick();
    unbindLanPairEsc();
    state.lanPairEsc = function (e) {
      if (e.key === 'Escape') hideLanPairOverlay({ cancel: true });
    };
    document.addEventListener('keydown', state.lanPairEsc);
    state.lanPairTick = setInterval(function () {
      if (!window.GmHost || typeof window.GmHost.lanPairStatus !== 'function') return;
      window.GmHost.lanPairStatus()
        .then(onLanPairStatus)
        .catch(function () {});
    }, 400);
  }

  function bindLanPair() {
    refreshLanDevices();
    var startBtn = document.getElementById('ay-lan-pair-start');
    if (!startBtn) return;
    startBtn.addEventListener('click', function () {
      if (!window.GmHost || typeof window.GmHost.lanPairStart !== 'function') {
        toast('LAN hub kapalı veya eski kurulum', 'red');
        return;
      }
      startBtn.disabled = true;
      window.GmHost.lanPairStart()
        .then(function (sess) {
          startBtn.disabled = false;
          if (!sess || !sess.ok) {
            if (sess && sess.error === 'pair_kilitli') {
              toast('Çok fazla yanlış PIN — birkaç dakika bekleyin', 'red');
              return;
            }
            toast((sess && sess.error) || 'Eşleştirme başlatılamadı', 'red');
            return;
          }
          sess.remaining_ms = sess.ttl_ms;
          paintLanPairSession(sess);
          startLanPairWatch();
        })
        .catch(function () {
          startBtn.disabled = false;
          toast('Eşleştirme başlatılamadı', 'red');
        });
    });
  }

  function paintServices(svc) {
    state.services = svc || resolveServices();
    var host = document.getElementById('ay-svc-list');
    if (!host) return;
    var s = state.services;
    host.innerHTML =
      serviceRow('printAgent', s.printAgent) +
      serviceRow('okcAgent', s.okcAgent) +
      serviceRow('lanHub', s.lanHub);
    host.querySelectorAll('[data-restart]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        restartNamedService(btn.getAttribute('data-restart'));
      });
    });
  }

  function refreshServices(toastOk) {
    if (window.GmHost && typeof window.GmHost.servicesStatus === 'function') {
      return window.GmHost.servicesStatus()
        .then(function (res) {
          paintServices((res && res.services) || resolveServices());
          if (toastOk) toast('Servis durumu güncellendi');
        })
        .catch(function () {
          paintServices(resolveServices());
        });
    }
    if (window.GmHost && typeof window.GmHost.getSettings === 'function') {
      return window.GmHost.getSettings()
        .then(function (info) {
          if (info && info.services) paintServices(info.services);
          if (toastOk) toast('Servis durumu güncellendi');
        })
        .catch(function () { });
    }
    paintServices(resolveServices());
    return Promise.resolve();
  }

  function restartNamedService(name) {
    var map = { printAgent: 'print', okcAgent: 'okc', lanHub: 'lan' };
    var key = map[name] || name;
    if (!(window.GmHost && typeof window.GmHost.restartService === 'function')) {
      toast('Yeniden başlatma için yeni Setup gerekir', 'red');
      return;
    }
    toast('Yeniden başlatılıyor…');
    window.GmHost.restartService(key)
      .then(function (res) {
        paintServices((res && res.services) || resolveServices());
        toast(res && res.ok ? 'Yeniden başlatıldı' : (res && res.error) || 'Başlatılamadı', res && res.ok ? 'ok' : 'red');
      })
      .catch(function () {
        toast('Yeniden başlatılamadı', 'red');
      });
  }

  function bindShell(el) {
    el.querySelector('#gm-ay-menu').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-sekme]');
      if (!btn) return;
      switchSekme(btn.getAttribute('data-sekme'));
    });
    el.querySelector('#gm-ay-save').addEventListener('click', onSave);
    el.querySelector('#gm-ay-save-top').addEventListener('click', onSave);
  }

  function switchSekme(sekme) {
    if (!sekme || !sekmeler()[sekme]) {
      var keys = Object.keys(sekmeler());
      sekme = keys[0] || 'genel';
    }
    if (sekme === 'self-servis') {
      if (window.GmRouter) window.GmRouter.navigate('/self-servis-ayar', true);
      return;
    }
    // Aynı sekme + form zaten duruyor → tıklamada yeniden boyama / donma yok
    if (sekme === state.sekme && document.getElementById('gm-ay-form')) {
      renderMenu();
      return;
    }
    state.sekme = sekme;
    setHashSekme(sekme);
    renderMenu();
    var showSave =
      ['genel', 'konum', 'guvenlik', 'fatura', 'program', 'okc', '2fa', 'kisisellestir', 'hub'].indexOf(sekme) >= 0;
    ['gm-ay-save', 'gm-ay-save-top'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.style.display = showSave ? '' : 'none';
    });

    function paint() {
      if (state.destroyed || state.sekme !== sekme) return;
      if (sekme === 'program') {
        if (!state.program) state.program = resolveProgramSettings();
        renderBody();
        loadProgram().then(function () {
          if (state.destroyed || state.sekme !== 'program') return;
          refreshServices();
        });
        return;
      }
      if (sekme === 'okc') {
        renderBody();
        overlayLocalOkcCihaz({ skipSync: true }).catch(function () {});
        return;
      }
      if (sekme === 'platform') {
        renderBody();
        loadPlatformListe().then(function () {
          if (state.destroyed || state.sekme !== 'platform') return;
          state._platformListeReady = true;
          renderBody();
        });
        return;
      }
      if (sekme === 'platform-kampanyalar') {
        renderBody();
        loadKampanyaPanel().then(function () {
          if (state.destroyed || state.sekme !== 'platform-kampanyalar') return;
          renderBody();
        });
        return;
      }
      renderBody();
    }

    // İlk boyama senkron — rAF (CDP/background throttle) spinner'da bırakıyordu
    paint();
  }

  function loadProgram() {
    // Önce enjekte edilen bootstrap (Setup açılışında)
    if (window.GM_DESKTOP_BOOTSTRAP && window.GM_DESKTOP_BOOTSTRAP.settings) {
      state.program = Object.assign({}, programDefaults(), window.GM_DESKTOP_BOOTSTRAP.settings);
      if (window.GM_DESKTOP_BOOTSTRAP.services) {
        state.services = window.GM_DESKTOP_BOOTSTRAP.services;
      }
    }
    if (!window.GmHost || typeof window.GmHost.getSettings !== 'function') {
      if (!state.program) state.program = resolveProgramSettings();
      return Promise.resolve();
    }
    return window.GmHost.getSettings()
      .then(function (info) {
        state.program = Object.assign({}, programDefaults(), (info && info.settings) || {});
        state.displayInfo = (info && info.displayInfo) || state.displayInfo || {};
        if (info && info.services) state.services = info.services;
      })
      .catch(function () {
        if (!state.program) state.program = resolveProgramSettings();
      });
  }

  function writeAyarlarCache(data) {
    if (!data || !data.ok) return;
    try {
      sessionStorage.setItem('gm_ayarlar_cache', JSON.stringify(data));
    } catch (eS) {
      /* ignore */
    }
  }

  function peekAyarlarCache() {
    if (state.data && state.data.ok && state.data.isletme) return state.data;
    try {
      var cached = JSON.parse(sessionStorage.getItem('gm_ayarlar_cache') || 'null');
      if (cached && cached.ok && cached.isletme) return cached;
    } catch (eC) {
      /* ignore */
    }
    return null;
  }

  function ensureAyarlarSekmeler(data) {
    if (!data) return data;
    if (!data.sekmeler) data.sekmeler = {};
    if (!data.sekmeler.program) {
      data.sekmeler.program = {
        label: 'Program',
        icon: 'fas fa-desktop',
        hint: 'Masaüstü uygulama ayarları',
      };
    }
    return data;
  }

  function paintAyarlarNow(data, wantSekme) {
    state.data = ensureAyarlarSekmeler(data);
    if (!state.program) {
      if (window.GM_DESKTOP_BOOTSTRAP && window.GM_DESKTOP_BOOTSTRAP.settings) {
        state.program = Object.assign({}, programDefaults(), window.GM_DESKTOP_BOOTSTRAP.settings);
        if (window.GM_DESKTOP_BOOTSTRAP.services) {
          state.services = window.GM_DESKTOP_BOOTSTRAP.services;
        }
      } else {
        state.program = resolveProgramSettings();
      }
    }
    var userEl = document.querySelector('#gm-ay-root .gm-pro-ay-user span');
    if (userEl) userEl.textContent = userName();
    var want = wantSekme || parseHashSekme();
    if (!sekmeler()[want]) want = Object.keys(sekmeler())[0] || 'genel';
    state.uiPainted = true;
    switchSekme(want);
    return want;
  }

  function loadFail(msg) {
    var body = document.getElementById('gm-ay-body');
    if (body) {
      body.innerHTML =
        '<div class="ay-panel" style="padding:2rem;text-align:center">' +
        '<p class="text-rose-600 font-bold mb-2">' +
        esc(msg || 'Ayarlar yüklenemedi') +
        '</p>' +
        '<button type="button" id="gm-ay-retry" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black uppercase">Tekrar dene</button></div>';
      var btn = document.getElementById('gm-ay-retry');
      if (btn) btn.addEventListener('click', function () { load({ force: true }); });
    }
    toast(msg || 'Ayarlar yüklenemedi', 'red');
  }

  /**
   * İlk boyama: cache/bellekten anında.
   * Arka plan: yalnızca state + sessionStorage güncelle — formu ASLA yeniden basma
   * (kullanıcı yazarken / tıklarken donma + input kaybı olmasın).
   */
  function load(opts) {
    opts = opts || {};
    var force = !!opts.force;
    var want = parseHashSekme();
    var instant = peekAyarlarCache();

    if (instant && !force) {
      paintAyarlarNow(instant, want);
      // Sessiz revalidate — UI yok
      api()
        .fetchJson('/islem/ayarlar-json.php', { timeoutMs: 20000 })
        .then(function (data) {
          if (state.destroyed || !data || !data.ok) return;
          if (data.csrf) api().setCsrf(data.csrf);
          state.data = ensureAyarlarSekmeler(data);
          writeAyarlarCache(state.data);
          if (window.GmThemeArayuz) {
            try {
              window.GmThemeArayuz.apply(data.arayuz || null);
            } catch (eT) {
              /* ignore */
            }
          }
        })
        .catch(function () {});
      // Program ayarlarını arka planda ısıt (render yok)
      loadProgram().catch(function () {});
      return Promise.resolve();
    }

    // Soğuk açılış: spinner → tek boyama
    state.uiPainted = false;
    var getJson = function () {
      return api().fetchJson('/islem/ayarlar-json.php', { timeoutMs: 20000 });
    };
    // Live sync'i durdurma — ayarlar GET'i board'u kilitlemesin
    return getJson()
      .then(function (data) {
        if (state.destroyed) return;
        if (!data || !data.ok) {
          loadFail((data && (data.mesaj || data.error)) || 'Ayarlar yüklenemedi');
          return;
        }
        if (data.csrf) api().setCsrf(data.csrf);
        writeAyarlarCache(ensureAyarlarSekmeler(data));
        if (window.GmThemeArayuz) {
          window.GmThemeArayuz.apply(data.arayuz || null);
        }
        paintAyarlarNow(data, want);
        loadProgram().catch(function () {});
      })
      .catch(function () {
        if (!state.destroyed) loadFail('Bağlantı hatası');
      });
  }

  function mount(el) {
    state.destroyed = false;
    state.logoBase64 = '';
    state.hubKapakBase64 = '';
    state.uiPainted = false;
    document.body.classList.add(BODY, 'gm-route-fullscreen');
    el.innerHTML = shellHtml();
    bindShell(el);
    tickTime();
    state.tickTimer = window.setInterval(tickTime, 15000);
    // Cache varsa spinner göstermeden hemen boya
    var instant = peekAyarlarCache();
    if (instant) {
      paintAyarlarNow(instant, parseHashSekme());
    }
    load();
  }

  function unmount() {
    state.destroyed = true;
    destroyKonumMap();
    document.body.classList.remove(BODY, 'gm-route-fullscreen');
    clearTimeout(state.toastTimer);
    if (state.tickTimer) {
      clearInterval(state.tickTimer);
      state.tickTimer = null;
    }
    stopLanPairTick();
    hideLanPairOverlay({ cancel: true });
    var ov = document.getElementById('ay-lan-pair-ov');
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.ayarlar = {
    name: 'ayarlar',
    path: '/ayarlar',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
