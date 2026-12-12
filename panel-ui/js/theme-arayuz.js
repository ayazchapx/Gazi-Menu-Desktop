/**
 * Panel kişiselleştirme renklerini Pro SPA CSS değişkenlerine uygular.
 */
(function (window, document) {
  'use strict';

  var LS_KEY = 'gm_panel_arayuz_v1';
  var STYLE_ID = 'gm-arayuz-bridge';

  function clamp(n) {
    return Math.max(0, Math.min(255, Math.round(n)));
  }

  function normalizeHex(hex) {
    var h = String(hex || '').trim().toUpperCase();
    if (!h) return '';
    if (h.charAt(0) !== '#') h = '#' + h;
    if (!/^#[0-9A-F]{6}$/.test(h)) return '';
    return h;
  }

  function hexToRgb(hex) {
    var h = normalizeHex(hex).slice(1);
    if (h.length !== 6) return null;
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  }

  function rgbToHex(r, g, b) {
    return (
      '#' +
      [r, g, b]
        .map(function (n) {
          return ('0' + clamp(n).toString(16)).slice(-2);
        })
        .join('')
        .toUpperCase()
    );
  }

  function mix(hex, toward, amount) {
    var a = hexToRgb(hex);
    var b = hexToRgb(toward);
    if (!a || !b) return normalizeHex(hex) || '#1976D2';
    return rgbToHex(
      a.r * (1 - amount) + b.r * amount,
      a.g * (1 - amount) + b.g * amount,
      a.b * (1 - amount) + b.b * amount
    );
  }

  function darken(hex, amount) {
    return mix(hex, '#000000', amount);
  }

  function lighten(hex, amount) {
    return mix(hex, '#FFFFFF', amount);
  }

  function rgba(hex, alpha) {
    var rgb = hexToRgb(hex);
    if (!rgb) return 'rgba(25,118,210,' + alpha + ')';
    return 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + alpha + ')';
  }

  function radiusMap(radius) {
    var r = String(radius || 'normal').toLowerCase();
    if (r === 'soft') return { sm: '10px', md: '16px', lg: '22px', xl: '28px' };
    if (r === 'sharp') return { sm: '4px', md: '6px', lg: '8px', xl: '10px' };
    return { sm: '8px', md: '12px', lg: '16px', xl: '20px' };
  }

  function resolveTheme(arayuz) {
    var primary = normalizeHex(arayuz && arayuz.primary);
    if (!primary) return null;

    var lightAuto = arayuz.light_auto !== false;
    var accentAuto = arayuz.accent_auto !== false;
    var occupiedAuto = arayuz.occupied_auto !== false;
    var surfaceAuto = arayuz.surface_auto !== false;

    var light = lightAuto
      ? lighten(primary, 0.9)
      : normalizeHex(arayuz.primary_light) || lighten(primary, 0.9);
    var accent = accentAuto
      ? darken(primary, 0.12)
      : normalizeHex(arayuz.accent) || darken(primary, 0.12);
    var occupied = occupiedAuto
      ? primary
      : normalizeHex(arayuz.occupied) || primary;
    var surface = surfaceAuto
      ? lighten(primary, 0.92)
      : normalizeHex(arayuz.surface) || lighten(primary, 0.92);

    return {
      ozel: true,
      primary: primary,
      primary_light: light,
      accent: accent,
      occupied: occupied,
      surface: surface,
      radius: String(arayuz.radius || 'normal').toLowerCase(),
      light_auto: lightAuto,
      accent_auto: accentAuto,
      occupied_auto: occupiedAuto,
      surface_auto: surfaceAuto,
    };
  }

  function persist(arayuz) {
    try {
      if (!arayuz) {
        window.localStorage.removeItem(LS_KEY);
        return;
      }
      window.localStorage.setItem(LS_KEY, JSON.stringify(arayuz));
    } catch (e) {
      /* ignore */
    }
  }

  function readCached() {
    try {
      var raw = window.localStorage.getItem(LS_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.primary) return null;
      return o;
    } catch (e) {
      return null;
    }
  }

  var THEME_KEYS = [
    '--primary',
    '--primary-light',
    '--kd-brand-blue',
    '--kd-brand-light',
    '--kd-brand-soft',
    '--kd-accent',
    '--kd-grad-base',
    '--kd-grad-mesh',
    '--kd-grad',
    '--pro-ms-accent',
    '--pro-ms-accent-deep',
    '--pro-ms-occupied',
    '--pro-ms-occupied-alt',
    '--pro-ms-bg-tables',
    '--pro-ms-bg-grad',
    '--pro-ms-dark',
    '--pro-brand',
    '--pro-brand-light',
    '--ay-btn-grad',
    '--ay-btn-grad-hover',
    '--ay-btn-shadow',
    '--gm-radius-sm',
    '--gm-radius',
    '--gm-radius-lg',
    '--gm-radius-xl',
    '--gm-theme-primary',
    '--gm-theme-accent',
    '--gm-theme-deep',
    '--gm-theme-surface',
  ];

  function clearInlineTheme(root) {
    THEME_KEYS.forEach(function (k) {
      root.style.removeProperty(k);
    });
    root.removeAttribute('data-gm-arayuz');
    root.removeAttribute('data-gm-radius');
    var st = document.getElementById(STYLE_ID);
    if (st && st.parentNode) st.parentNode.removeChild(st);
  }

  function ensureBridgeCss(t) {
    var deep = darken(t.primary, 0.32);
    var mid = t.accent;
    var soft = lighten(t.primary, 0.55);
    var css =
      'html[data-gm-arayuz="1"]{' +
      '--primary:' +
      t.primary +
      ';--primary-light:' +
      t.primary_light +
      ';--kd-brand-blue:' +
      deep +
      ';--kd-brand-light:' +
      t.primary +
      ';--kd-brand-soft:' +
      soft +
      ';--kd-accent:' +
      mid +
      ';--pro-ms-accent:' +
      t.primary +
      ';--pro-ms-accent-deep:' +
      deep +
      ';--pro-ms-occupied:' +
      t.occupied +
      ';--pro-ms-occupied-alt:' +
      darken(t.occupied, 0.18) +
      ';--pro-ms-bg-tables:' +
      t.surface +
      ';--pro-brand:' +
      deep +
      ';--pro-brand-light:' +
      t.primary +
      ';--gm-theme-primary:' +
      t.primary +
      ';--gm-theme-accent:' +
      mid +
      ';--gm-theme-deep:' +
      deep +
      ';--gm-theme-surface:' +
      t.surface +
      ';}' +
      'html[data-gm-arayuz="1"] .kd-pro-brand span,' +
      'html[data-gm-arayuz="1"] .gm-pro-ms-brand .menu{color:var(--kd-brand-soft)!important;}' +
      'html[data-gm-arayuz="1"] img.gm-brand-logo{filter:brightness(0) invert(1)!important;}' +
      'html[data-gm-arayuz="1"] .gm-pro-ms-nav-item.is-active,' +
      'html[data-gm-arayuz="1"] .gm-pro-ms-nav-item.is-active i{color:var(--pro-ms-accent)!important;}' +
      'html[data-gm-arayuz="1"] .ay-btn-primary,' +
      'html[data-gm-arayuz="1"] .ay-sekme.is-on,' +
      'html[data-gm-arayuz="1"] .ay-renk-kart.is-on{border-color:var(--pro-ms-accent)!important;}' +
      'html[data-gm-arayuz="1"] input[type=checkbox],html[data-gm-arayuz="1"] input[type=radio],' +
      'html[data-gm-arayuz="1"] input[type=range]{accent-color:var(--pro-ms-accent)!important;}' +
      'html[data-gm-arayuz="1"] .gm-pl-card.is-selected,' +
      'html[data-gm-arayuz="1"] .gm-pl-row.is-selected{border-color:var(--pro-ms-accent)!important;}' +
      'html[data-gm-arayuz="1"] .gm-pl-pin-btn,' +
      'html[data-gm-arayuz="1"] .gm-pl-continue{background:var(--pro-ms-accent)!important;}' +
      'html[data-gm-arayuz="1"] body.gm-pro-masalar-body,' +
      'html[data-gm-arayuz="1"][data-kiosk-theme="pro"] body{background-color:var(--pro-ms-dark,#0a1f3f)!important;}' +
      'html[data-gm-arayuz="1"] .gm-pro-ms-filter.is-on,' +
      'html[data-gm-arayuz="1"] .gm-pro-ms-view-btn.is-active{background:var(--pro-ms-accent)!important;color:#fff!important;}' +
      'html[data-gm-arayuz="1"] #drag-container.edit-mode .masa-card{border-color:var(--pro-ms-accent)!important;}';

    var el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      document.head.appendChild(el);
    }
    el.textContent = css;
  }

  /**
   * @param {object|null} arayuz
   * @param {{persist?:boolean}=} opts
   */
  function apply(arayuz, opts) {
    opts = opts || {};
    var root = document.documentElement;
    if (!root) return false;

    if (!arayuz || !arayuz.ozel) {
      clearInlineTheme(root);
      if (opts.persist !== false) persist(null);
      return false;
    }

    var t = resolveTheme(arayuz);
    if (!t) return false;

    var deep = darken(t.primary, 0.32);
    var mid = t.accent;
    var deeper = darken(t.primary, 0.48);
    var darkest = mix(deep, '#071428', 0.55);
    var soft = lighten(t.primary, 0.55);
    var rad = radiusMap(t.radius);

    root.style.setProperty('--primary', t.primary);
    root.style.setProperty('--primary-light', t.primary_light);
    root.style.setProperty('--kd-brand-blue', deep);
    root.style.setProperty('--kd-brand-light', t.primary);
    root.style.setProperty('--kd-brand-soft', soft);
    root.style.setProperty('--kd-accent', mid);
    root.style.setProperty('--pro-ms-accent', t.primary);
    root.style.setProperty('--pro-ms-accent-deep', deep);
    root.style.setProperty('--pro-ms-occupied', t.occupied);
    root.style.setProperty('--pro-ms-occupied-alt', darken(t.occupied, 0.18));
    root.style.setProperty('--pro-ms-bg-tables', t.surface);
    root.style.setProperty('--pro-ms-dark', darkest);
    root.style.setProperty('--pro-brand', deep);
    root.style.setProperty('--pro-brand-light', t.primary);
    root.style.setProperty('--gm-theme-primary', t.primary);
    root.style.setProperty('--gm-theme-accent', mid);
    root.style.setProperty('--gm-theme-deep', deep);
    root.style.setProperty('--gm-theme-surface', t.surface);
    root.style.setProperty('--gm-radius-sm', rad.sm);
    root.style.setProperty('--gm-radius', rad.md);
    root.style.setProperty('--gm-radius-lg', rad.lg);
    root.style.setProperty('--gm-radius-xl', rad.xl);

    var gradBase =
      'linear-gradient(152deg, ' +
      mid +
      ' 0%, ' +
      deep +
      ' 28%, ' +
      deeper +
      ' 62%, ' +
      darkest +
      ' 100%)';
    var gradMesh =
      'radial-gradient(ellipse 70% 55% at 12% 18%, ' +
      rgba(t.primary, 0.42) +
      ' 0%, transparent 58%),' +
      'radial-gradient(ellipse 55% 45% at 88% 12%, ' +
      rgba(mid, 0.36) +
      ' 0%, transparent 55%),' +
      'radial-gradient(ellipse 60% 50% at 78% 88%, ' +
      rgba(deep, 0.48) +
      ' 0%, transparent 60%),' +
      'radial-gradient(ellipse 45% 40% at 28% 78%, ' +
      rgba(lighten(t.primary, 0.35), 0.16) +
      ' 0%, transparent 55%),' +
      'radial-gradient(circle at 50% 48%, rgba(255,255,255,0.06) 0%, transparent 42%)';

    root.style.setProperty('--kd-grad-base', gradBase);
    root.style.setProperty('--kd-grad-mesh', gradMesh);
    root.style.setProperty(
      '--kd-grad',
      'var(--kd-grad-pattern), var(--kd-grad-mesh), var(--kd-grad-base)'
    );
    root.style.setProperty(
      '--pro-ms-bg-grad',
      'linear-gradient(135deg, ' + mid + ' 0%, ' + deep + ' 42%, ' + darkest + ' 100%)'
    );
    root.style.setProperty(
      '--ay-btn-grad',
      'linear-gradient(135deg, ' + deep + ' 0%, ' + t.primary + ' 100%)'
    );
    root.style.setProperty(
      '--ay-btn-grad-hover',
      'linear-gradient(135deg, ' + deeper + ' 0%, ' + mid + ' 100%)'
    );
    root.style.setProperty('--ay-btn-shadow', '0 6px 14px ' + rgba(deep, 0.28));
    root.setAttribute('data-gm-arayuz', '1');
    root.setAttribute('data-gm-radius', t.radius);
    ensureBridgeCss(t);

    if (opts.persist !== false) persist(t);
    return true;
  }

  function applyCached() {
    return apply(readCached(), { persist: false });
  }

  function previewFromForm(partial) {
    var base = readCached() || {};
    var merged = {};
    Object.keys(base).forEach(function (k) {
      merged[k] = base[k];
    });
    if (partial) {
      Object.keys(partial).forEach(function (k) {
        merged[k] = partial[k];
      });
    }
    merged.ozel = true;
    return apply(merged, { persist: false });
  }

  window.GmThemeArayuz = {
    apply: apply,
    applyCached: applyCached,
    previewFromForm: previewFromForm,
    resolveTheme: resolveTheme,
    normalizeHex: normalizeHex,
    lighten: lighten,
    darken: darken,
  };

  try {
    applyCached();
  } catch (eBoot) {
    /* ignore */
  }
})(window, document);
