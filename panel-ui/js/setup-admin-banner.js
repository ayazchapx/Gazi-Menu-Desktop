/**
 * Eski kasa: programı bir kez yönetici açınca NSIS güncellemesi kurulur.
 * 2026.8.31+ bu bantı göstermez.
 */
(function (window, document) {
  'use strict';

  var SETUP_URL = 'https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-latest.exe';
  var HIDE_KEY = 'gm_setup_admin_banner_hide_until';
  var HIDE_MS = 12 * 60 * 60 * 1000;
  var MIN_OK = '2026.8.31';

  function compareVersions(a, b) {
    var pa = String(a).split(/[.-]/);
    var pb = String(b).split(/[.-]/);
    var n = Math.max(pa.length, pb.length);
    for (var i = 0; i < n; i++) {
      var sa = String(pa[i] || '');
      var sb = String(pb[i] || '');
      var ma = sa.match(/^(\d+)([a-zA-Z]*)$/);
      var mb = sb.match(/^(\d+)([a-zA-Z]*)$/);
      var na = ma ? parseInt(ma[1], 10) : parseInt(sa, 10) || 0;
      var nb = mb ? parseInt(mb[1], 10) : parseInt(sb, 10) || 0;
      if (na > nb) return 1;
      if (na < nb) return -1;
      var la = (ma && ma[2] ? ma[2] : '').toLowerCase();
      var lb = (mb && mb[2] ? mb[2] : '').toLowerCase();
      if (la > lb) return 1;
      if (la < lb) return -1;
    }
    return 0;
  }

  function isHost() {
    return !!(window.GmHost && window.GmHost.isHost);
  }

  function updaterFixed() {
    var v = String(window.GM_APP_VERSION || '');
    return !!(v && compareVersions(v, MIN_OK) >= 0);
  }

  function hideUntil() {
    try {
      return Number(window.localStorage.getItem(HIDE_KEY) || 0) || 0;
    } catch (e) {
      return 0;
    }
  }

  function isHidden() {
    return updaterFixed() || hideUntil() > Date.now();
  }

  function hideFor(ms) {
    try {
      window.localStorage.setItem(HIDE_KEY, String(Date.now() + (Number(ms) || HIDE_MS)));
    } catch (e) {
      /* ignore */
    }
    refresh();
  }

  function copyUrl() {
    var text = SETUP_URL;
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch (e) {
        /* ignore */
      }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(function () {
        fallback();
      });
    }
    fallback();
    return Promise.resolve();
  }

  function openUrl() {
    var host = window.GmHost;
    if (host && typeof host.openExternal === 'function') {
      return Promise.resolve(host.openExternal(SETUP_URL)).catch(function () {
        return copyUrl();
      });
    }
    return copyUrl();
  }

  function toastCopied() {
    var el = document.getElementById('gm-setup-admin-copied');
    if (!el) return;
    el.hidden = false;
    window.setTimeout(function () {
      el.hidden = true;
    }, 2200);
  }

  function bindBar(root) {
    if (!root || root.getAttribute('data-bound') === '1') return;
    root.setAttribute('data-bound', '1');
    root.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-setup-admin]') : null;
      if (!t) return;
      e.preventDefault();
      var act = t.getAttribute('data-setup-admin');
      if (act === 'copy') {
        Promise.resolve(copyUrl()).then(toastCopied);
      } else if (act === 'open') {
        Promise.resolve(openUrl()).then(toastCopied);
      } else if (act === 'later') {
        hideFor(HIDE_MS);
      }
    });
  }

  function stripHtml() {
    var canOpen = !!(window.GmHost && typeof window.GmHost.openExternal === 'function');
    return (
      '<div class="gm-setup-admin-bar__inner">' +
      '<div class="gm-setup-admin-bar__text">' +
      '<strong>Kasaya gitmenize gerek yok.</strong> ' +
      'Program kısa süre kapanır; Windows izin penceresinde bir kez <em>Evet</em> yeterli.' +
      ' <span class="gm-setup-admin-bar__url">' +
      SETUP_URL +
      '</span>' +
      ' <span id="gm-setup-admin-copied" class="gm-setup-admin-bar__copied" hidden>Kopyalandı</span>' +
      '</div>' +
      '<div class="gm-setup-admin-bar__actions">' +
      '<button type="button" class="gm-setup-admin-bar__btn" data-setup-admin="copy">Adresi kopyala</button>' +
      (canOpen
        ? '<button type="button" class="gm-setup-admin-bar__btn gm-setup-admin-bar__btn--pri" data-setup-admin="open">Tarayıcıda aç</button>'
        : '') +
      '<button type="button" class="gm-setup-admin-bar__btn gm-setup-admin-bar__btn--ghost" data-setup-admin="later">12 saat gizle</button>' +
      '</div></div>'
    );
  }

  function dashboardHtml() {
    if (!isHost() || isHidden()) return '';
    var canOpen = !!(window.GmHost && typeof window.GmHost.openExternal === 'function');
    return (
      '<div class="kd-paket-banner kd-paket-banner--warn kd-setup-admin-banner" id="kd-setup-admin-banner">' +
      '<div class="kd-paket-banner__body">' +
      '<div class="kd-paket-banner__icon"><i class="fa-solid fa-download"></i></div>' +
      '<div class="kd-paket-banner__text">' +
      '<h4 class="kd-paket-banner__title">Güncelleme kasada otomatik</h4>' +
      '<p class="kd-paket-banner__desc">Program kısa süre kapanır. Ekranda Windows izin penceresi çıkınca bir kez <strong>Evet</strong> deyin. İsterseniz Setup’ı tarayıcıdan da kurabilirsiniz.</p>' +
      '<p class="kd-setup-admin-banner__url">' +
      SETUP_URL +
      ' <span id="gm-setup-admin-copied" class="gm-setup-admin-bar__copied" hidden>Kopyalandı</span>' +
      '</p></div></div>' +
      '<div class="kd-setup-admin-banner__cta">' +
      '<button type="button" class="kd-paket-banner__cta" data-setup-admin="copy">Adresi kopyala</button>' +
      (canOpen
        ? '<button type="button" class="kd-paket-banner__cta kd-setup-admin-banner__open" data-setup-admin="open">Tarayıcıda aç</button>'
        : '') +
      '<button type="button" class="kd-setup-admin-banner__later" data-setup-admin="later">12 saat gizle</button>' +
      '</div></div>'
    );
  }

  function mountStrip() {
    var existing = document.getElementById('gm-setup-admin-bar');
    if (!isHost() || isHidden()) {
      if (existing) existing.remove();
      document.documentElement.classList.remove('gm-setup-admin-banner-on');
      return;
    }
    var onDash =
      (window.location.hash || '#/dashboard') === '#/dashboard' ||
      window.location.hash === '' ||
      window.location.hash === '#' ||
      window.location.hash === '#/';
    if (onDash) {
      if (existing) existing.remove();
      document.documentElement.classList.remove('gm-setup-admin-banner-on');
      return;
    }
    var bar = existing;
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'gm-setup-admin-bar';
      bar.className = 'gm-setup-admin-bar';
      bar.setAttribute('role', 'status');
      document.body.appendChild(bar);
    }
    bar.innerHTML = stripHtml();
    bindBar(bar);
    document.documentElement.classList.add('gm-setup-admin-banner-on');
  }

  function refresh() {
    mountStrip();
    try {
      window.dispatchEvent(new Event('gm-setup-admin-banner-refresh'));
    } catch (e) {
      /* ignore */
    }
  }

  function bootBanner() {
    if (!isHost()) return;
    mountStrip();
    window.addEventListener('hashchange', mountStrip);
  }

  window.GmSetupAdminBanner = {
    url: SETUP_URL,
    isHost: isHost,
    isHidden: isHidden,
    hideFor: hideFor,
    copyUrl: copyUrl,
    openUrl: openUrl,
    dashboardHtml: dashboardHtml,
    bindBar: bindBar,
    refresh: refresh,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootBanner);
  } else {
    bootBanner();
  }
})(window, document);
