'use strict';

const { app } = require('electron');
const { loadSettings } = require('../setup/settings');
const { readPanelBaseUrl, normalizeBaseUrl } = require('../setup/paths');

function panelOrigin() {
  let raw = 'https://gazimenu.com.tr';
  try {
    const s = loadSettings(app.getPath('userData'), app.getAppPath());
    raw = s.panelBaseUrl || readPanelBaseUrl(app.getAppPath()) || raw;
  } catch (_) {
    try {
      raw = readPanelBaseUrl(app.getAppPath()) || raw;
    } catch (_e) {
      /* keep default */
    }
  }
  try {
    return new URL(normalizeBaseUrl(raw)).origin;
  } catch (_) {
    return 'https://gazimenu.com.tr';
  }
}

function hostAliases(host) {
  const h = String(host || '').toLowerCase();
  const set = new Set([h, 'gazimenu.com.tr', 'www.gazimenu.com.tr']);
  if (h.startsWith('www.')) set.add(h.slice(4));
  else if (h) set.add('www.' + h);
  return set;
}

function isLoopbackHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0.0.0.0';
}

function parseHttpUrl(urlStr) {
  let u;
  try {
    u = new URL(String(urlStr || ''));
  } catch (_) {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  return u;
}

function isAllowedPanelFetchUrl(urlStr) {
  const u = parseHttpUrl(urlStr);
  if (!u) return false;
  if (isLoopbackHost(u.hostname)) return false;
  let origin;
  try {
    origin = new URL(panelOrigin());
  } catch (_) {
    return false;
  }
  if (u.protocol === 'http:' && origin.protocol !== 'http:') return false;
  return hostAliases(origin.hostname).has(u.hostname.toLowerCase());
}

function isAllowedExternalUrl(urlStr) {
  const u = parseHttpUrl(urlStr);
  if (!u) return false;
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  if (isLoopbackHost(u.hostname)) return false;
  let origin;
  try {
    origin = new URL(panelOrigin());
  } catch (_) {
    return false;
  }
  if (u.protocol === 'http:' && origin.protocol !== 'http:') return false;
  return hostAliases(origin.hostname).has(u.hostname.toLowerCase());
}

function senderHref(event) {
  try {
    if (event && event.senderFrame && event.senderFrame.url) {
      return String(event.senderFrame.url);
    }
    if (event && event.sender && typeof event.sender.getURL === 'function') {
      return String(event.sender.getURL() || '');
    }
  } catch (_) {
    /* ignore */
  }
  return '';
}

function urlHash(urlStr) {
  const href = String(urlStr || '');
  try {
    return new URL(href).hash || '';
  } catch (_) {
    const i = href.indexOf('#');
    return i >= 0 ? href.slice(i) : '';
  }
}

function hrefFromWebContents(wc, details) {
  try {
    if (details && details.requestingUrl) return String(details.requestingUrl);
  } catch (_) {
    /* ignore */
  }
  try {
    if (wc && !wc.isDestroyed() && typeof wc.getURL === 'function') {
      return String(wc.getURL() || '');
    }
  } catch (_) {
    /* ignore */
  }
  return '';
}

/** Ayarlar → Konum haritası (Yerimi bul). Müşteri ekranı asla. */
function isAyarlarKonumUrl(urlStr) {
  const href = String(urlStr || '');
  if (!href || /musteri-ekran\.html/i.test(href)) return false;
  const pos = /^gm-ui:/i.test(href) || (/^file:/i.test(href) && /[/\\]panel-ui[/\\]/i.test(href));
  if (!pos) return false;
  const hash = urlHash(href);
  if (/[?&]sekme=konum(?:&|$)/i.test(hash)) return true;
  if (/#\/ayarlar\/konum(?:[/?#]|$)/i.test(href)) return true;
  return false;
}

function isGmUiSender(event) {
  return /^gm-ui:/i.test(senderHref(event));
}

function isCustomerDisplaySender(event) {
  const u = senderHref(event);
  return /^gm-ui:/i.test(u) && /musteri-ekran\.html/i.test(u);
}

function isGmPosSender(event) {
  return isGmUiSender(event) && !isCustomerDisplaySender(event);
}

function isRendererFileSender(event) {
  const u = senderHref(event);
  if (!u || !/^file:/i.test(u)) return false;
  let dec = u;
  try {
    dec = decodeURIComponent(u);
  } catch (_) {
    /* keep */
  }
  if (/(?:^|[\/\\])renderer(?:[\/\\]|$)/i.test(dec)) return true;
  return /(?:setup|settings)\/index\.html/i.test(dec);
}

function denyUnlessGmUi(event) {
  if (isGmUiSender(event)) return null;
  return { ok: false, error: 'ipc_kaynak' };
}

function denyUnlessGmPos(event) {
  if (isGmPosSender(event)) return null;
  return { ok: false, error: 'ipc_kaynak' };
}

function denyUnlessTrusted(event) {
  if (isGmPosSender(event) || isRendererFileSender(event)) return null;
  return { ok: false, error: 'ipc_kaynak' };
}

function denyUnlessFileRenderer(event) {
  if (isRendererFileSender(event)) return null;
  return { ok: false, error: 'ipc_kaynak' };
}

function cspHeaderValue() {
  const origin = panelOrigin();
  let ws = 'wss://gazimenu.com.tr';
  try {
    const u = new URL(origin);
    ws = (u.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + u.host;
  } catch (_) {
    /* keep */
  }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: gm-media: " + origin + ' https://*.tile.openstreetmap.org https://tile.openstreetmap.org',
    "font-src 'self' data:",
    "media-src 'self' blob: gm-media:",
    "connect-src 'self' " +
      origin +
      ' ' +
      ws +
      ' http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*' +
      ' https://*.tile.openstreetmap.org https://get.geojs.io',
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    // 3D ödeme: Paynkolay/Tosla/Paycell/Param form POST + banka ACS iframe
    "form-action 'self' " +
      origin +
      ' https://*.nkolayislem.com.tr https://*.paynkolay.com.tr' +
      ' https://*.tosla.com https://*.paycell.com.tr https://*.param.com.tr',
    "frame-src 'self' " + origin + ' https:',
    "frame-ancestors 'none'",
  ].join('; ');
}

module.exports = {
  panelOrigin,
  isAllowedPanelFetchUrl,
  isAllowedExternalUrl,
  senderHref,
  hrefFromWebContents,
  isAyarlarKonumUrl,
  isGmUiSender,
  isGmPosSender,
  isCustomerDisplaySender,
  isRendererFileSender,
  denyUnlessGmUi,
  denyUnlessGmPos,
  denyUnlessTrusted,
  denyUnlessFileRenderer,
  cspHeaderValue,
};
