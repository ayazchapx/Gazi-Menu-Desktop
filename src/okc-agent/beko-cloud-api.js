'use strict';

const http = require('http');
const https = require('https');
const { httpsRequestOptions } = require('../net/tls-policy');

/** Panel TEST varsayılanı; üretim Token e-postasındaki URL ile ezilir. */
const DEFAULT_API_BASE = 'https://api.tokeninc.com';
const DEFAULT_TEST_API_BASE = 'https://test-api.devtokeninc.com/dtokc/integration';
/** Token e-postası: TEST_AUTH_URL — Base URL altındaki /v1/auth/token değil. */
const DEFAULT_TEST_AUTH_URL = 'https://test-api.devtokeninc.com/app-store/external/v1/auth/token';
const DEFAULT_PROD_AUTH_URL = 'https://api.tokeninc.com/app-store/external/v1/auth/token';

const INSTANT_PATHS = [
  '/v1/instant-basket',
  '/v1/instant-baskets',
  '/v1/basket/instant',
  '/v1/baskets/instant',
  '/v1/instant/basket',
];
const LIST_PATHS = ['/v1/basket', '/v1/baskets'];
const FISCAL_PATHS = [
  '/v1/fiscal-parameters',
  '/v1/fiscal/parameters',
  '/v1/fiscalParameters',
  '/v1/parameters',
];
const OPEN_PATHS = ['/v1/baskets/open', '/v1/open-baskets', '/v1/baskets?status=open'];
const TERMINAL_PATHS = ['/v1/terminal', '/v1/terminals'];
const SETTINGS_PATHS = ['/v1/client-settings', '/v1/client/settings'];

const INSTANT_DEVICE_HINT =
  'ÖKC: Satış Uygulamaları → TokenX Connect (Kablosuz) açık kalsın, sağ üstten "Sepet ödemesini hemen al" seçin. Liste modunda anlık sepet düşmez.';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function stripSlash(u) {
  return String(u || '').trim().replace(/\/+$/, '');
}

function tokenErrorMessage(body, fallback) {
  if (!body || typeof body !== 'object') return fallback;
  const desc = String(body.description || body.message || body.error || '').trim();
  const st = body.status != null ? String(body.status) : '';
  if (st === '1104') return `1104: Cihaz anlık sepete kapalı. ${INSTANT_DEVICE_HINT}`;
  if (st === '1100') {
    return '1100: Bu cihazda açık anlık sepet var. Ödeyin, iptal edin veya sepeti silin; sonra tekrar gönderin.';
  }
  if (desc && st) return `${st}: ${desc}`;
  return desc || fallback;
}

function requestJson(urlStr, method, payload, options = {}) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(urlStr);
    } catch (e) {
      reject(new Error(`Gecersiz Token Cloud URL: ${urlStr}`));
      return;
    }
    const hasBody = payload !== undefined && payload !== null && method !== 'GET' && method !== 'HEAD';
    const body = hasBody ? JSON.stringify(payload) : '';
    const bodyBuf = body ? Buffer.from(body, 'utf8') : null;
    const isHttps = url.protocol === 'https:';
    const lib = isHttps ? https : http;
    const headers = {
      Accept: 'application/json',
      ...(options.headers || {}),
    };
    if (bodyBuf) {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json; charset=utf-8';
      headers['Content-Length'] = bodyBuf.length;
    }
    const req = lib.request(
      httpsRequestOptions(url, {
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: url.pathname + url.search,
        method: method || 'GET',
        headers,
        timeout: options.timeoutMs || 25000,
      }),
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const data = Buffer.concat(chunks).toString('utf8');
          let parsed = {};
          try {
            parsed = data ? JSON.parse(data) : {};
          } catch (_) {
            parsed = { raw: data };
          }
          resolve({
            httpStatus: res.statusCode || 0,
            body: parsed,
            raw: data,
          });
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Token Cloud HTTP zaman asimi')));
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

class TokenCloudApi {
  constructor(cihaz, stateDir) {
    this.cihaz = cihaz || {};
    this.stateDir = stateDir || '';
    this._accessToken = '';
    this._tokenExp = 0;
    this._paths = {};
    this._authUrlUsed = '';
    this._callbackUrl = '';
  }

  isTestEnv() {
    const env = String(this.cihaz.api_ortam || this.cihaz.cloud_env || this.cihaz.api_mode || '')
      .toUpperCase()
      .trim();
    const base = this.apiBase();
    return env === 'TEST' || env === 'DEV' || env === 'SANDBOX' || /devtokeninc|test-api/i.test(base);
  }

  apiBase() {
    const explicit = stripSlash(
      this.cihaz.cloud_api_base || this.cihaz.api_base_url || this.cihaz.token_api_base || ''
    );
    if (explicit) return explicit;
    const env = String(this.cihaz.api_ortam || this.cihaz.cloud_env || this.cihaz.api_env || '')
      .toUpperCase()
      .trim();
    if (env === 'TEST' || env === 'DEV' || env === 'SANDBOX') return DEFAULT_TEST_API_BASE;
    return DEFAULT_API_BASE;
  }

  normalizeAuthUrl(raw) {
    const u = stripSlash(raw);
    if (!u) return '';
    if (/\/v1\/auth\/token\/?$/i.test(u)) return u;
    return `${u}/v1/auth/token`;
  }

  authUrlCandidates() {
    const out = [];
    const add = (raw) => {
      const u = this.normalizeAuthUrl(raw);
      if (u && !out.includes(u)) out.push(u);
    };
    add(this.cihaz.cloud_auth_url || this.cihaz.token_auth_url || '');
    if (this._authUrlUsed) add(this._authUrlUsed);
    if (this.isTestEnv()) {
      add(DEFAULT_TEST_AUTH_URL);
      add(`${this.apiBase()}/v1/auth/token`);
      add(DEFAULT_PROD_AUTH_URL);
    } else {
      add(DEFAULT_PROD_AUTH_URL);
      add(`${this.apiBase()}/v1/auth/token`);
      add(DEFAULT_TEST_AUTH_URL);
    }
    return out;
  }

  authUrl() {
    return this._authUrlUsed || this.authUrlCandidates()[0] || DEFAULT_TEST_AUTH_URL;
  }

  clientId() {
    return String(this.cihaz.client_id || this.cihaz.cloud_client_id || '').trim();
  }

  clientSecret() {
    return String(this.cihaz.client_secret || this.cihaz.cloud_client_secret || '').trim();
  }

  terminalId() {
    return String(this.cihaz.terminal_id || this.cihaz.terminalId || '').trim();
  }

  branchId() {
    return String(this.cihaz.branch_id || this.cihaz.branchId || '').trim();
  }

  merchantId() {
    return String(this.cihaz.merchant_id || this.cihaz.merchantId || '').trim();
  }

  appResource() {
    const explicit = String(
      this.cihaz.cloud_app_resource ||
        this.cihaz.x_application_resource ||
        this.cihaz.application_resource ||
        this.cihaz.x_application_resource_header ||
        ''
    ).trim();
    if (explicit) return explicit;
    const id = this.clientId();
    return id || 'tokenx-connect';
  }

  basketMode() {
    const m = String(this.cihaz.basket_mode || this.cihaz.sepet_modu || this.cihaz.cloud_basket_mode || 'instant')
      .toLowerCase()
      .trim();
    if (m === 'list' || m === 'liste' || m === 'open') return 'list';
    return 'instant';
  }

  async authenticate(force) {
    if (!force && this._accessToken && Date.now() < this._tokenExp - 60000) {
      return this._accessToken;
    }
    const id = this.clientId();
    const secret = this.clientSecret();
    if (!id || !secret) {
      throw new Error('Token Cloud: client-id ve client-secret gerekli (Token e-postası).');
    }
    const basic = Buffer.from(`${id}:${secret}`, 'utf8').toString('base64');
    const headers = {
      Authorization: `Basic ${basic}`,
      'x-application-resource': this.appResource(),
    };
    let lastErr = 'Token Cloud auth basarisiz';
    const attempts = [];
    for (const url of this.authUrlCandidates()) {
      try {
        const res = await requestJson(url, 'POST', {}, { timeoutMs: 20000, headers });
        const result = (res.body && res.body.result) || res.body || {};
        const token = String(result.accessToken || result.access_token || '').trim();
        attempts.push({ url, http: res.httpStatus, ok: !!token });
        if (token) {
          this._authUrlUsed = url;
          this._lastAuthAttempts = attempts;
          const expires = parseInt(result.expiresIn || result.expires_in, 10) || 86400;
          this._accessToken = token;
          this._tokenExp = Date.now() + expires * 1000;
          return token;
        }
        lastErr = tokenErrorMessage(res.body, `Token Cloud auth basarisiz (HTTP ${res.httpStatus})`);
      } catch (e) {
        attempts.push({ url, ok: false, error: String(e.message || e) });
        lastErr = String(e.message || e);
      }
    }
    const err = new Error(lastErr);
    err.authAttempts = attempts;
    this._lastAuthAttempts = attempts;
    throw err;
  }

  async authHeaders(extra) {
    const token = await this.authenticate(false);
    const headers = {
      Authorization: `Bearer ${token}`,
      'x-application-resource': this.appResource(),
    };
    const term = this.terminalId();
    const branch = this.branchId();
    const merchant = this.merchantId();
    // Token 0007: terminal-id / branch-id / merchant-id'den yalnizca biri.
    if (extra && extra.terminal && term) {
      headers['terminal-id'] = term;
    } else if (extra && extra.branch && branch) {
      headers['branch-id'] = branch;
    } else if (extra && extra.merchant && merchant) {
      headers['merchant-id'] = merchant;
    }
    return headers;
  }

  async tryPaths(paths, method, payload, headerMode) {
    const key = paths.join('|');
    const cached = this._paths[key];
    const ordered = cached ? [cached, ...paths.filter((p) => p !== cached)] : paths.slice();
    let lastErr = 'Token Cloud endpoint bulunamadi';
    for (const p of ordered) {
      const url = `${this.apiBase()}${p.startsWith('/') ? p : `/${p}`}`;
      try {
        const headers = await this.authHeaders(headerMode || { terminal: true });
        const res = await requestJson(url, method, payload, { headers, timeoutMs: 25000 });
        const code = String((res.body && res.body.status) || '');
        if (res.httpStatus === 404 || code === '1006') continue;
        if (code === '1104' || code === '1100' || code === '0007') {
          this._paths[key] = p;
          return res;
        }
        if (res.httpStatus === 401 || code === '0002' || code === '0003') {
          await this.authenticate(true);
          const headers2 = await this.authHeaders(headerMode || { terminal: true });
          const res2 = await requestJson(url, method, payload, { headers: headers2, timeoutMs: 25000 });
          if (res2.httpStatus >= 400 && res2.httpStatus !== 409) {
            lastErr = tokenErrorMessage(res2.body, `HTTP ${res2.httpStatus}`);
            continue;
          }
          this._paths[key] = p;
          return res2;
        }
        if (res.httpStatus >= 500) {
          lastErr = tokenErrorMessage(res.body, `HTTP ${res.httpStatus}`);
          continue;
        }
        this._paths[key] = p;
        return res;
      } catch (e) {
        lastErr = String(e.message || e);
      }
    }
    throw new Error(lastErr);
  }

  unwrap(res) {
    if (!res || !res.body) return {};
    if (res.body.result && typeof res.body.result === 'object') return res.body.result;
    return res.body;
  }

  async getFiscalParameters() {
    if (!this.terminalId()) throw new Error('Token Cloud: terminal-id gerekli (AV/AT, cihaz QR).');
    const res = await this.tryPaths(FISCAL_PATHS, 'GET', null, { terminal: true });
    const result = this.unwrap(res);
    const sections = Array.isArray(result.sections) ? result.sections : [];
    if (res.httpStatus >= 400 && !sections.length) {
      throw new Error(tokenErrorMessage(res.body, 'Fiscal parametreler alinamadi'));
    }
    return result;
  }

  async getTerminals() {
    const mode = this.terminalId()
      ? { terminal: true }
      : this.branchId()
        ? { branch: true }
        : { merchant: true };
    const res = await this.tryPaths(TERMINAL_PATHS, 'GET', null, mode);
    return this.unwrap(res);
  }

  /** Token: 0 = liste sepeti, 1 = anlık (sepet ödemesini hemen al). */
  async getTerminalMode() {
    try {
      const raw = await this.getTerminals();
      const list = Array.isArray(raw) ? raw : Array.isArray(raw.terminals) ? raw.terminals : [];
      const tid = this.terminalId();
      const hit = list.find((t) => String((t && (t.id || t.terminalId)) || '') === tid) || list[0];
      if (!hit) return { mode: null, terminals: list };
      const mode = hit.mode != null ? parseInt(hit.mode, 10) : null;
      return { mode, terminals: list, terminal: hit };
    } catch (_) {
      return { mode: null, terminals: [] };
    }
  }

  async addBasket(basket, mode) {
    const useInstant = (mode || this.basketMode()) !== 'list';
    if (useInstant && !this.terminalId()) {
      throw new Error('Token Cloud anlik sepet icin terminal-id gerekli (AV/AT, cihaz QR).');
    }
    if (!useInstant && !this.branchId()) {
      throw new Error(
        'Token Cloud liste sepeti icin branch-id (sube UUID) gerekli. Cihaz QR / Token panelinden alin; Ayarlar > Sube ID alanina yapistirin.'
      );
    }
    const paths = useInstant ? INSTANT_PATHS : LIST_PATHS;
    const headerMode = useInstant
      ? { terminal: true }
      : { branch: true };
    const res = await this.tryPaths(paths, 'POST', basket, headerMode);
    const code = String((res.body && res.body.status) || '');
    if (res.httpStatus >= 400 || (code && code !== '0' && code !== '0000' && Number(code) > 0)) {
      throw Object.assign(new Error(tokenErrorMessage(res.body, 'Sepet gonderilemedi')), {
        tokenStatus: code,
        body: res.body,
      });
    }
    return res.body;
  }

  async getBasket(basketId) {
    const id = encodeURIComponent(String(basketId || '').trim());
    if (!id) throw new Error('basketID yok');
    // Anlik sepet: odeme bitmeden 409/1111 gelir — tryPaths bunu "basari" sanip path cache'ler, sorun degil.
    const res = await this.tryPaths(
      [`/v1/basket/${id}`, `/v1/baskets/${id}`],
      'GET',
      null,
      { terminal: true }
    );
    return { httpStatus: res.httpStatus, body: res.body, result: this.unwrap(res) };
  }

  async deleteBasket(basketId) {
    const id = encodeURIComponent(String(basketId || '').trim());
    if (!id) return null;
    try {
      return await this.tryPaths(
        [`/v1/basket/${id}`, `/v1/baskets/${id}`],
        'DELETE',
        null,
        { terminal: true }
      );
    } catch (_) {
      return null;
    }
  }

  async getOpenBaskets() {
    try {
      const res = await this.tryPaths(OPEN_PATHS, 'GET', null, { terminal: true });
      const u = this.unwrap(res);
      if (Array.isArray(u)) return u;
      if (Array.isArray(u.baskets)) return u.baskets;
      if (Array.isArray(u.items)) return u.items;
      return [];
    } catch (_) {
      return [];
    }
  }

  async clearOpenBaskets() {
    const open = await this.getOpenBaskets();
    for (const b of open) {
      const id = b && (b.basketID || b.basketId || b.id);
      if (id) await this.deleteBasket(id);
    }
  }

  /**
   * Token: Set Client Settings — asenkron BASKET_COMPLETED webhook adresi.
   * Poll Get Basket resmi olarak yasak (429/1112).
   */
  async setClientSettings(callbackUrl, callbackAuth) {
    const url = String(callbackUrl || '').trim();
    if (!url) throw new Error('callbackUrl gerekli');
    const payload = { callbackUrl: url };
    if (callbackAuth && typeof callbackAuth === 'object') {
      payload.callbackAuth = callbackAuth;
    }
    const res = await this.tryPaths(SETTINGS_PATHS, 'POST', payload, { bearerOnly: true });
    const code = String((res.body && res.body.status) || '');
    if (res.httpStatus >= 400 || (code && code !== '0' && code !== '0000' && Number(code) > 0)) {
      throw new Error(tokenErrorMessage(res.body, 'Client settings kaydedilemedi'));
    }
    this._callbackUrl = url;
    return res.body;
  }

  /**
   * Pavo modeli: odeme bitince sonuc "push" ile gelir.
   * Token Cloud: webhook (inbox veya panel callbackUrl). Get Basket sadece seyrek fallback.
   */
  async waitBasketResult(basketId, timeoutMs, onTick, waitOpts = {}) {
    const { ensureCloudCallback, waitViaWebhookInbox } = require('./beko-cloud-webhook-inbox');
    const stateDir = waitOpts.stateDir || this.stateDir || '';
    const cihaz = waitOpts.cihaz || this.cihaz || {};
    const meta = await ensureCloudCallback(cihaz, stateDir);
    if (meta.callbackUrl && this._callbackUrl !== meta.callbackUrl) {
      try {
        await this.setClientSettings(meta.callbackUrl);
      } catch (e) {
        try {
          console.error(`[beko-cloud] setClientSettings: ${String(e.message || e)}`);
        } catch (_) {
          /* ignore */
        }
      }
    }
    return waitViaWebhookInbox({
      basketId,
      callbackMeta: meta,
      stateDir,
      timeoutMs,
      onTick,
      minCreatedMs: waitOpts.minCreatedMs || 0,
      shouldAbort: waitOpts.shouldAbort,
      fallbackGet: () => this.getBasket(basketId),
    });
  }
}

async function diagnoseBekoCloud(cihaz, opts = {}) {
  const api = new TokenCloudApi(cihaz || {});
  const steps = [];
  const sendBasket = !!(opts && opts.sendBasket);

  steps.push({
    name: 'kimlik',
    ok: !!(api.clientId() && api.clientSecret() && api.terminalId()),
    client_id: api.clientId() ? `${api.clientId().slice(0, 8)}…` : '',
    terminal_id: api.terminalId(),
    api_base: api.apiBase(),
    basket_mode: api.basketMode(),
    secret_set: !!api.clientSecret(),
  });
  if (!steps[0].ok) {
    return {
      ok: false,
      connected: false,
      steps,
      message: 'client-id, client-secret ve terminal-id gerekli (Token e-postası + cihaz QR).',
    };
  }

  try {
    await api.authenticate(true);
    steps.push({
      name: 'auth',
      ok: true,
      url: api.authUrl(),
    });
  } catch (e) {
    steps.push({
      name: 'auth',
      ok: false,
      url: api.authUrl(),
      attempts: e.authAttempts || [],
      error: String(e.message || e),
    });
    return {
      ok: false,
      connected: false,
      steps,
      message: 'Auth basarisiz: ' + String(e.message || e),
    };
  }

  let fiscal = null;
  try {
    fiscal = await api.getFiscalParameters();
    const secs = fiscal && Array.isArray(fiscal.sections) ? fiscal.sections : [];
    steps.push({
      name: 'fiscal',
      ok: secs.length > 0,
      sections: secs.length,
      terminal: (fiscal && fiscal.terminal) || api.terminalId(),
    });
    if (!secs.length) {
      return {
        ok: false,
        connected: false,
        steps,
        message:
          'Auth oldu ama fiscal bos. Cihazda TokenX Connect (Kablosuz) acik olsun; uygulama acildiktan sonra tekrar dene.',
      };
    }
  } catch (e) {
    steps.push({ name: 'fiscal', ok: false, error: String(e.message || e) });
    return {
      ok: false,
      connected: false,
      steps,
      message: 'Fiscal alinamadi: ' + String(e.message || e),
    };
  }

  let termMode = null;
  try {
    const snap = await api.getTerminalMode();
    termMode = snap.mode;
    steps.push({
      name: 'cihaz_modu',
      ok: true,
      mode: termMode,
      label: termMode === 1 ? 'anlık (hemen al)' : termMode === 0 ? 'liste' : 'bilinmiyor',
    });
  } catch (e) {
    steps.push({ name: 'cihaz_modu', ok: false, error: String(e.message || e) });
  }

  if (!sendBasket) {
    const modeNote =
      termMode === 1
        ? 'Cihaz anlık modda — Ayarlar’da Anlık sepet seçip Test sepeti gönderin.'
        : termMode === 0
          ? 'Cihaz liste modunda. Direkt ödeme ekranı için sağ üstten "Sepet ödemesini hemen al".'
          : '';
    return {
      ok: true,
      connected: true,
      steps,
      message: `Cloud baglandi · auth + ${steps[2].sections} kisim · ${api.terminalId()}${modeNote ? ' · ' + modeNote : ''}`,
    };
  }

  if (api.basketMode() === 'list' && !api.branchId()) {
    steps.push({ name: 'sepet', ok: false, error: 'branch-id bos' });
    return {
      ok: false,
      connected: true,
      steps,
      message:
        'Liste sepeti icin Sube ID (branch-id) zorunlu. Cihaz QR kodundaki sube UUID\'ini Ayarlar > Sube ID alanina yazip tekrar dene.',
    };
  }

  const { toBekoBasket } = require('./sale-utils');
  const fis = {
    items: [{ name: 'TEST SEPET', quantity: 1, unit_price: 1 }],
    payments: [{ method: 'kart', amount: 1 }],
    odeme_yontemi: 'kart',
    title: 'Gazi Menü test',
  };
  const basket = toBekoBasket(fis, cihaz || {}, fiscal);
  basket.title = 'Gazi Menü test';
  try {
    await api.addBasket(basket);
    steps.push({
      name: 'sepet',
      ok: true,
      basketID: basket.basketID,
      mode: api.basketMode(),
    });
  } catch (e) {
    steps.push({
      name: 'sepet',
      ok: false,
      basketID: basket.basketID,
      error: String(e.message || e),
      tokenStatus: e.tokenStatus || '',
    });
    return {
      ok: false,
      connected: true,
      steps,
      message: 'Sepet gonderilemedi: ' + String(e.message || e),
    };
  }

  if (api.basketMode() === 'list') {
    return {
      ok: true,
      connected: true,
      steps,
      basketID: basket.basketID,
      message: `Test sepeti gonderildi (${String(basket.basketID).slice(0, 8)}…). Cihazda TokenX Connect (Kablosuz) > Birden fazla sepeti listele acik olsun.`,
    };
  }

  return {
    ok: true,
    connected: true,
    steps,
    basketID: basket.basketID,
    message:
      `Anlik test sepeti gonderildi (${String(basket.basketID).slice(0, 8)}…). ` +
      'ÖKC ekraninda odeme acilmali. ' +
      INSTANT_DEVICE_HINT,
  };
}

const { isBekoCloudCihaz } = require('./okc-cihaz-normalize');

module.exports = {
  TokenCloudApi,
  isBekoCloudCihaz,
  diagnoseBekoCloud,
  DEFAULT_API_BASE,
  DEFAULT_TEST_API_BASE,
  DEFAULT_TEST_AUTH_URL,
};
