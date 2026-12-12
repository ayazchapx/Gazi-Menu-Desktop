'use strict';

const path = require('path');
const fs = require('fs');
const { protocol, app } = require('electron');
const { resolvePanelUiRoot } = require('./panel-ui-sync');

const SCHEME = 'gm-ui';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
};

function packagedPanelUiRoot() {
  return path.join(app.getAppPath(), 'panel-ui');
}

function panelUiRoot() {
  try {
    const userData = app.getPath('userData');
    return resolvePanelUiRoot(userData, packagedPanelUiRoot(), {
      preferPackaged: !app.isPackaged,
    });
  } catch (_) {
    return packagedPanelUiRoot();
  }
}

function registerPanelUiSchemePrivileged() {
  const { registerMediaSchemePrivilegedExtra } = require('./media-cache');
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
        bypassCSP: false,
      },
    },
    registerMediaSchemePrivilegedExtra(),
  ]);
}

function registerPanelUiProtocolHandler() {
  protocol.handle(SCHEME, (request) => {
    try {
      const root = path.resolve(panelUiRoot());
      const u = new URL(request.url);
      let rel = decodeURIComponent(u.pathname || '/');
      if (!rel || rel === '/') rel = '/index.html';
      rel = rel.replace(/^\/+/, '');
      const filePath = path.resolve(path.join(root, rel));
      if (!filePath.startsWith(root + path.sep) && filePath !== root) {
        return new Response('Forbidden', { status: 403 });
      }
      let servePath = filePath;
      if (!fs.existsSync(servePath) || fs.statSync(servePath).isDirectory()) {
        const ext = path.extname(servePath).toLowerCase();
        // JS/CSS eksikken index.html döndürmek sessiz syntax hatası + boş route üretir
        if (ext && ext !== '.html') {
          return new Response('Not Found', { status: 404 });
        }
        const idx = path.join(root, 'index.html');
        if (!fs.existsSync(idx)) {
          return new Response('Not Found', { status: 404 });
        }
        servePath = idx;
      }
      const buf = fs.readFileSync(servePath);
      const ext = path.extname(servePath).toLowerCase();
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        Pragma: 'no-cache',
      };
      for (const k of Object.keys(headers)) {
        headers[k] = String(headers[k]).replace(/[^\x00-\xFF]/g, '');
      }
      if (ext === '.html') {
        try {
          const { cspHeaderValue } = require('../main/origin-guard');
          headers['Content-Security-Policy'] = cspHeaderValue();
        } catch (_) {
          /* ignore */
        }
      }
      return new Response(buf, {
        status: 200,
        headers,
      });
    } catch (e) {
      return new Response(String(e && e.message ? e.message : e), { status: 500 });
    }
  });
}

function localUiEntryUrl() {
  return SCHEME + '://app/index.html';
}

function localCustomerDisplayUrl() {
  return SCHEME + '://app/musteri-ekran.html';
}

module.exports = {
  SCHEME,
  panelUiRoot,
  registerPanelUiSchemePrivileged,
  registerPanelUiProtocolHandler,
  localUiEntryUrl,
  localCustomerDisplayUrl,
};
