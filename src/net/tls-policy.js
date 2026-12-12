'use strict';

const crypto = require('crypto');
const net = require('net');

function hostnameOf(urlOrHost) {
  const s = String(urlOrHost || '').trim();
  if (!s) return '';
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
      return String(new URL(s).hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
    }
  } catch (_) {
    /* fall through */
  }
  let host = s.replace(/^\[|\]$/g, '');
  if (net.isIP(host) === 6) return host.toLowerCase();
  const colon = host.lastIndexOf(':');
  if (colon > 0 && net.isIP(host) === 0 && /^\d+$/.test(host.slice(colon + 1))) {
    host = host.slice(0, colon);
  }
  return host.toLowerCase();
}

function isLoopbackHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return false;
  if (h === 'localhost' || h === 'localhost.') return true;
  if (h === '::1' || h === '0:0:0:0:0:0:0:1') return true;
  if (h === '127.0.0.1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  return false;
}

function isPrivateLanHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return false;
  if (isLoopbackHost(h)) return true;
  const ver = net.isIP(h);
  if (ver === 4) {
    const p = h.split('.').map((n) => parseInt(n, 10));
    if (p[0] === 10) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    return false;
  }
  if (ver === 6) {
    if (h === '::1') return true;
    if (h.startsWith('fe80:')) return true;
    if (h.startsWith('fc') || h.startsWith('fd')) return true;
    return false;
  }
  return h.endsWith('.local') || h.endsWith('.lan') || h.endsWith('.home');
}

/** İnternet hostlarında true (CA doğrula). Yerel ÖKC/köprü false. */
function tlsRejectUnauthorized(urlOrHost) {
  const host = hostnameOf(urlOrHost);
  if (!host) return true;
  return !(isPrivateLanHost(host) || isLoopbackHost(host));
}

function certSha256Hex(cert) {
  if (!cert || !cert.raw) return '';
  return crypto.createHash('sha256').update(cert.raw).digest('hex');
}

function normalizePin(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^0-9a-f]/g, '');
}

function assertPeerCertificatePin(socket, pinSha256, { allowTofu = false, onPin } = {}) {
  if (!socket || typeof socket.getPeerCertificate !== 'function' || !socket.encrypted) {
    return '';
  }
  const fp = certSha256Hex(socket.getPeerCertificate());
  if (!fp) throw new Error('TLS sertifikası alınamadı');
  const want = normalizePin(pinSha256);
  if (want) {
    if (fp !== want) throw new Error('TLS sertifika pini uyuşmadı');
    return fp;
  }
  if (!allowTofu) throw new Error('TLS pin yok');
  if (typeof onPin === 'function') onPin(fp);
  return fp;
}

function attachHttpsPinGuard(req, urlOrHost, tlsCtx = {}) {
  let protocol = '';
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(String(urlOrHost || ''))) {
      protocol = new URL(urlOrHost).protocol;
    }
  } catch (_) {
    protocol = '';
  }
  if (protocol && protocol !== 'https:') return req;

  const host = hostnameOf(urlOrHost);
  const local = isPrivateLanHost(host) || isLoopbackHost(host);
  const pin = tlsCtx.pinSha256 || '';
  const onPin = tlsCtx.onPin;
  if (!local && !pin) return req;

  req.on('socket', (socket) => {
    const guard = () => {
      try {
        if (!socket.encrypted) return;
        assertPeerCertificatePin(socket, pin, { allowTofu: local, onPin });
      } catch (e) {
        req.destroy(e);
      }
    };
    if (socket.encrypted) guard();
    else socket.once('secureConnect', guard);
  });
  return req;
}

function httpsRequestOptions(urlOrHost, extra = {}) {
  return {
    ...extra,
    rejectUnauthorized: tlsRejectUnauthorized(urlOrHost),
  };
}

function websocketTlsOptions(wsUrl) {
  const rejectUnauthorized = tlsRejectUnauthorized(wsUrl);
  const opts = {
    rejectUnauthorized,
    perMessageDeflate: false,
    handshakeTimeout: 8000,
    // WS Upgrade soketi asla HTTP Agent havuzuna girmemeli.
    // Paylaşılan agent, 2. bağlantıya 101 yerine WS frame verir → Parse Error: Expected HTTP/
    agent: false,
  };
  const s = String(wsUrl || '');
  if (/^wss:/i.test(s) || /^https:/i.test(s)) {
    opts.ALPNProtocols = ['http/1.1'];
  }
  return opts;
}

module.exports = {
  hostnameOf,
  isLoopbackHost,
  isPrivateLanHost,
  tlsRejectUnauthorized,
  certSha256Hex,
  assertPeerCertificatePin,
  attachHttpsPinGuard,
  httpsRequestOptions,
  websocketTlsOptions,
};
