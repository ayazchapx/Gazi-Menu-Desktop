'use strict';

const http = require('http');
const https = require('https');
const { httpsRequestOptions, attachHttpsPinGuard } = require('../net/tls-policy');

const TIMEOUT_MS = 30000;
const localHttpsPins = new Map();

function httpJsonRequest(urlStr, method, payload, options = {}) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(urlStr);
    } catch (e) {
      reject(new Error(`Gecersiz URL: ${urlStr}`));
      return;
    }
    const body = payload !== undefined ? JSON.stringify(payload) : '';
    const isHttps = url.protocol === 'https:';
    const lib = isHttps ? https : http;
    const bodyBuf = body ? Buffer.from(body, 'utf8') : null;
    const origin = `${url.protocol}//${url.host}`;
    const req = lib.request(
      httpsRequestOptions(url, {
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: url.pathname + url.search,
        method: method || 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          Accept: 'application/json',
          ...(bodyBuf ? { 'Content-Length': bodyBuf.length } : {}),
        },
        timeout: options.timeoutMs || options.timeout || TIMEOUT_MS,
      }),
      (res) => {
        const chunks = [];
        res.on('data', (c) => {
          chunks.push(c);
        });
        res.on('end', () => {
          const data = Buffer.concat(chunks).toString('utf8');
          let parsed = {};
          try {
            parsed = data ? JSON.parse(data) : {};
          } catch (_) {
            parsed = { raw: data };
          }
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`HTTP ${res.statusCode}: ${data.slice(0, 400)}`));
            return;
          }
          resolve(parsed);
        });
      }
    );
    attachHttpsPinGuard(req, url, {
      pinSha256: localHttpsPins.get(origin) || '',
      onPin: (fp) => localHttpsPins.set(origin, fp),
    });
    if (typeof options.onRequest === 'function') {
      try {
        options.onRequest(req);
      } catch (_) {
        /* ignore */
      }
    }
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('HTTP zaman asimi')));
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

class HttpBridgeClient {
  constructor(cihaz, options = {}) {
    this.cihaz = cihaz || {};
    this.stateDir = options.stateDir || '';
    this.brand = String(options.brand || '').toLowerCase();
    this.salePath = String(options.salePath || '/api/sale');
    this.pairingPath = options.pairingPath || null;
  }

  getStateForSync() {
    return {};
  }

  baseUrl() {
    if (this.cihaz.bridge_url) {
      return String(this.cihaz.bridge_url).replace(/\/$/, '');
    }
    const ip = String(this.cihaz.cihaz_ip || '').trim();
    const port = parseInt(this.cihaz.cihaz_port, 10) || 9001;
    if (!ip) throw new Error(`${this.brand}: cihaz IP yapilandirilmamis`);
    return `http://${ip}:${port}`;
  }

  async postSale(payload) {
    const url = `${this.baseUrl()}${this.salePath.startsWith('/') ? '' : '/'}${this.salePath}`;
    const result = await httpJsonRequest(url, 'POST', payload);
    if (result && (result.success === false || result.ok === false || result.status === 'error')) {
      throw new Error(String(result.message || result.error || `${this.brand} satis basarisiz`));
    }
    return { ok: true, brand: this.brand, result };
  }

  async executeSale(fis) {
    return this.postSale(fis);
  }

  async executePairingOnly() {
    if (!this.pairingPath) {
      return { ok: true, pairing: 'not_required' };
    }
    const url = `${this.baseUrl()}${this.pairingPath}`;
    const result = await httpJsonRequest(url, 'POST', {});
    return { ok: true, pairing: result };
  }
}

module.exports = { HttpBridgeClient, httpJsonRequest };
