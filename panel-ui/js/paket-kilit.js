/**
 * Paket süresi bitince programı kilitle — POS kullanılamaz.
 */
(function (window, document) {
  'use strict';

  var locked = false;
  var overlayEl = null;
  var lastInfo = null;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function paketUrl(info) {
    return '#/paket';
  }

  function ensureOverlay() {
    if (overlayEl && document.body.contains(overlayEl)) return overlayEl;
    overlayEl = document.getElementById('gm-paket-kilit-overlay');
    if (overlayEl) return overlayEl;
    overlayEl = document.createElement('div');
    overlayEl.id = 'gm-paket-kilit-overlay';
    overlayEl.setAttribute('role', 'dialog');
    overlayEl.setAttribute('aria-modal', 'true');
    overlayEl.style.cssText =
      'position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;' +
      'background:rgba(15,23,42,.92);padding:24px;font-family:system-ui,-apple-system,sans-serif;';
    document.body.appendChild(overlayEl);
    return overlayEl;
  }

  function renderOverlay(info) {
    var el = ensureOverlay();
    var mesaj =
      (info && (info.mesaj || info.message)) ||
      'Paket süreniz bitti. Kullanmaya devam etmek için paketinizi yenileyin.';
    var url = paketUrl(info);
    el.innerHTML =
      '<div style="max-width:420px;width:100%;background:#fff;border-radius:20px;padding:28px 24px;text-align:center;box-shadow:0 25px 50px rgba(0,0,0,.35)">' +
      '<div style="width:64px;height:64px;margin:0 auto 16px;border-radius:18px;background:#fef2f2;color:#dc2626;display:flex;align-items:center;justify-content:center;font-size:28px">' +
      '<i class="fa-solid fa-lock"></i></div>' +
      '<h2 style="margin:0 0 10px;font-size:22px;font-weight:800;color:#0f172a">Paket Süreniz Bitti</h2>' +
      '<p style="margin:0 0 22px;font-size:14px;line-height:1.5;color:#475569;font-weight:600">' +
      esc(mesaj) +
      '</p>' +
      '<a href="' +
      esc(url) +
      '" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;' +
      'min-height:48px;padding:0 22px;border-radius:14px;background:#4f46e5;color:#fff;font-weight:800;font-size:14px;text-decoration:none">' +
      '<i class="fa-solid fa-rotate"></i> Paketi Yenile</a>' +
      '<p style="margin:16px 0 0;font-size:12px;color:#94a3b8;font-weight:600">Ödeme sonrası programı kapatıp yeniden açın.</p>' +
      '</div>';
    el.style.display = 'flex';
  }

  function currentPath() {
    var h = String(window.location.hash || '').replace(/^#/, '');
    if (!h || h === '/') return '/dashboard';
    if (h.charAt(0) !== '/') h = '/' + h;
    var q = h.indexOf('?');
    if (q >= 0) h = h.slice(0, q);
    return h.replace(/\/+$/, '') || '/dashboard';
  }

  function isRenewalPath(path) {
    var p = String(path || currentPath());
    return p === '/paket' || p === '/paketler' || p === '/teklifler' || p === '/ayarlar';
  }

  function syncOverlay() {
    if (!overlayEl) return;
    if (!locked) {
      overlayEl.style.display = 'none';
      return;
    }
    overlayEl.style.display = isRenewalPath() ? 'none' : 'flex';
  }

  function lock(info) {
    locked = true;
    lastInfo = info || lastInfo || {};
    try {
      document.body.classList.add('gm-paket-kilitli');
    } catch (e) {
      /* ignore */
    }
    renderOverlay(lastInfo);
    try {
      if (window.GmRouter && typeof window.GmRouter.navigate === 'function') {
        if (!isRenewalPath() && currentPath().indexOf('dashboard') < 0) {
          window.GmRouter.navigate('/dashboard', true);
        }
      }
    } catch (e2) {
      /* ignore */
    }
    syncOverlay();
  }

  function unlock() {
    locked = false;
    lastInfo = null;
    try {
      document.body.classList.remove('gm-paket-kilitli');
    } catch (e) {
      /* ignore */
    }
    if (overlayEl) overlayEl.style.display = 'none';
  }

  function isLocked() {
    return locked;
  }

  function maybeFromPayload(data) {
    if (!data || typeof data !== 'object') return false;
    if (
      data.paket_kilitli === true ||
      data.code === 'paket_kilitli' ||
      data.reason === 'paket_expired' ||
      (data.paket_uyari && data.paket_uyari.expired) ||
      (data.paket && data.paket.kilitli === true)
    ) {
      lock(data.paket_uyari || data.paket || data);
      return true;
    }
    return false;
  }

  function checkLicense() {
    var api = window.GmLocalApi;
    if (!api || typeof api.fetchJson !== 'function') {
      return Promise.resolve(false);
    }
    return api
      .fetchJson('/islem/offline-license-check.php')
      .then(function (data) {
        if (!data) return false;
        if (data.ok === true && data.paket_gecerli !== false) {
          unlock();
          return false;
        }
        lock(data);
        return true;
      })
      .catch(function () {
        return locked;
      });
  }

  window.GmPaketKilit = {
    lock: lock,
    unlock: unlock,
    isLocked: isLocked,
    maybeFromPayload: maybeFromPayload,
    checkLicense: checkLicense,
    getInfo: function () {
      return lastInfo;
    },
  };

  try {
    window.addEventListener('hashchange', syncOverlay);
  } catch (eH) {
    /* ignore */
  }
})(window, document);
