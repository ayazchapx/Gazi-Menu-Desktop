'use strict';

const PRINT_AGENT_HTTP_VERSION = '2026.07.11';

function isJwtCredential(token) {
  return String(token || '').includes('.');
}

function getElectronNet() {
  try {
    const { net } = require('electron');
    return net;
  } catch (_) {
    return null;
  }
}

function mutfakUserAgent() {
  return `GaziMenu-PrintAgent/${PRINT_AGENT_HTTP_VERSION}`;
}

function mutfakAuthHeaders(token, extra = {}) {
  const t = String(token || '').trim();
  const h = {
    Accept: 'application/json',
    'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
    'User-Agent': mutfakUserAgent(),
    'X-GaziMenu-Client': 'print-agent',
    ...extra,
  };
  if (isJwtCredential(t)) {
    h.Authorization = `Bearer ${t}`;
    h['X-GM-Auth-Token'] = t;
  } else {
    h['X-GM-Api-Key'] = t;
  }
  return h;
}

function sanitizeHttpUrl(raw, label = 'URL') {
  const u = String(raw || '').trim();
  if (!u) throw new Error(`${label} bos`);
  if (!/^https?:\/\//i.test(u)) {
    throw new Error(`${label} gecersiz (http/https gerekli): ${u.slice(0, 120)}`);
  }
  return u;
}

function appendMutfakAuthQuery(url, token) {
  const base = sanitizeHttpUrl(url, 'api_url');
  const t = String(token || '').trim();
  if (!t) return base;
  const u = new URL(base);
  if (isJwtCredential(t)) {
    if ([...u.searchParams.keys()].includes('auth_token')) return base;
    u.searchParams.set('auth_token', t);
  } else {
    if ([...u.searchParams.keys()].includes('api_key')) return base;
    u.searchParams.set('api_key', t);
  }
  return u.toString();
}

function wrapNetworkError(err) {
  const msg = String(err?.message || err || '');
  if (/Parse Error|Expected HTTP|HPE_|ECONNRESET|EPROTO|CERT_|SSL|socket hang up|aborted/i.test(msg)) {
    return new Error(`Ag/HTTP hatasi: ${msg}`);
  }
  return err instanceof Error ? err : new Error(msg);
}

async function fetchText(url, options = {}) {
  const finalUrl = sanitizeHttpUrl(url);
  const { timeoutMs = 60000, headers = {}, method = 'GET', body } = options;
  const electronNet = getElectronNet();

  const run = async () => {
    if (electronNet) {
      const res = await electronNet.fetch(finalUrl, {
        method,
        headers,
        body,
        bypassCustomProtocolHandlers: true,
      });
      return { res, text: await res.text() };
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(finalUrl, { method, headers, body, signal: ctrl.signal });
      return { res, text: await res.text() };
    } finally {
      clearTimeout(timer);
    }
  };

  let timer;
  try {
    const result = await Promise.race([
      run(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Zaman asimi (${timeoutMs}ms)`)), timeoutMs);
      }),
    ]);
    return result;
  } catch (e) {
    throw wrapNetworkError(e);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchJson(url, options = {}) {
  const { timeoutMs = 60000, headers = {}, method = 'GET', body } = options;
  try {
    const { res, text } = await fetchText(url, { timeoutMs, headers, method, body });
    const raw = text;
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      err.body = raw.slice(0, 1200);
      throw err;
    }
    let out;
    try {
      out = JSON.parse(raw);
    } catch (e) {
      throw new Error(`JSON parse: ${e.message}; govde=${JSON.stringify(raw.slice(0, 500))}`);
    }
    if (!out || typeof out !== 'object') throw new Error('Beklenen JSON nesnesi degil');
    return out;
  } catch (e) {
    throw wrapNetworkError(e);
  }
}

async function postJson(url, token, payload, timeoutMs = 45000) {
  return fetchJson(appendMutfakAuthQuery(url, token), {
    method: 'POST',
    headers: mutfakAuthHeaders(token, { 'Content-Type': 'application/json; charset=utf-8' }),
    body: JSON.stringify(payload),
    timeoutMs,
  });
}

async function getJson(url, token, timeoutMs = 60000) {
  return fetchJson(appendMutfakAuthQuery(url, token), {
    headers: mutfakAuthHeaders(token),
    timeoutMs,
  });
}

async function postForm(url, token, fields, timeoutMs = 60000) {
  const body = new URLSearchParams(fields).toString();
  return fetchJson(appendMutfakAuthQuery(url, token), {
    method: 'POST',
    headers: mutfakAuthHeaders(token, { 'Content-Type': 'application/x-www-form-urlencoded' }),
    body,
    timeoutMs,
  });
}

/**
 * Binary dosya indir (setup.exe / ui.zip).
 * @returns {Promise<{bytes:number,sha256:string}>}
 */
async function downloadFile(url, destPath, options = {}) {
  const fs = require('fs');
  const path = require('path');
  const crypto = require('crypto');
  const { parseSha256Hex, requireSha256Hex } = require('../setup/update-integrity');
  const finalUrl = sanitizeHttpUrl(url);
  const { timeoutMs = 300000, headers = {}, expectedSha256 = '', requireSha256 = false } = options;
  const wantSha = requireSha256
    ? requireSha256Hex(expectedSha256, 'sha256')
    : parseSha256Hex(expectedSha256);
  const electronNet = getElectronNet();

  const run = async () => {
    let buf;
    if (electronNet) {
      const res = await electronNet.fetch(finalUrl, {
        method: 'GET',
        headers,
        bypassCustomProtocolHandlers: true,
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      buf = Buffer.from(await res.arrayBuffer());
    } else {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(finalUrl, { method: 'GET', headers, signal: ctrl.signal });
        if (!res.ok) {
          const err = new Error(`HTTP ${res.status}`);
          err.status = res.status;
          throw err;
        }
        buf = Buffer.from(await res.arrayBuffer());
      } finally {
        clearTimeout(timer);
      }
    }
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (wantSha && sha !== wantSha) {
      throw new Error(`sha256 uyusmadi: ${sha.slice(0, 12)} != ${wantSha.slice(0, 12)}`);
    }
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    const tmp = `${destPath}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, destPath);
    return { bytes: buf.length, sha256: sha };
  };

  let timer;
  try {
    return await Promise.race([
      run(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Indirme zaman asimi (${timeoutMs}ms)`)), timeoutMs);
      }),
    ]);
  } catch (e) {
    throw wrapNetworkError(e);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

module.exports = {
  PRINT_AGENT_HTTP_VERSION,
  mutfakUserAgent,
  mutfakAuthHeaders,
  appendMutfakAuthQuery,
  fetchText,
  fetchJson,
  postJson,
  getJson,
  postForm,
  downloadFile,
};
