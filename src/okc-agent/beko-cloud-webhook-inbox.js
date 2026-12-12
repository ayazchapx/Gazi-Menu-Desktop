'use strict';

/**
 * Token Cloud odeme sonucu resmi olarak webhook ile gelir (Get Basket poll yasak / 429).
 * Panel callback URL yoksa ajan gecici bir inbox (webhook.site) acar ve Pavo'daki gibi
 * sonucu oradan bekler — Token Get Basket'e basmaz.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function requestJson(urlStr, method, payload, options = {}) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(urlStr);
    } catch (e) {
      reject(new Error(`Gecersiz URL: ${urlStr}`));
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
      {
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: url.pathname + url.search,
        method: method || 'GET',
        headers,
        timeout: options.timeoutMs || 15000,
      },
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
          resolve({ httpStatus: res.statusCode || 0, body: parsed, raw: data });
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      try {
        req.destroy();
      } catch (_) {
        /* ignore */
      }
      reject(new Error('HTTP timeout'));
    });
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

function inboxStatePath(stateDir) {
  return path.join(String(stateDir || ''), 'beko-cloud-webhook-inbox.json');
}

function loadInboxState(stateDir) {
  try {
    const p = inboxStatePath(stateDir);
    if (!p || !fs.existsSync(p)) return null;
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (j && j.uuid && j.callbackUrl) return j;
  } catch (_) {
    /* ignore */
  }
  return null;
}

function saveInboxState(stateDir, state) {
  try {
    const p = inboxStatePath(stateDir);
    if (!p) return;
    fs.writeFileSync(p, JSON.stringify(state, null, 2), 'utf8');
  } catch (_) {
    /* ignore */
  }
}

async function createWebhookSiteInbox() {
  const res = await requestJson('https://webhook.site/token', 'POST', {});
  const uuid = res.body && res.body.uuid;
  if (!uuid) throw new Error('Webhook inbox olusturulamadi');
  return {
    provider: 'webhook.site',
    uuid: String(uuid),
    callbackUrl: `https://webhook.site/${uuid}`,
    created_at: new Date().toISOString(),
    seen_ids: [],
  };
}

/**
 * @returns {Promise<{ callbackUrl: string, provider: string, uuid?: string, ephemeral: boolean }>}
 */
async function ensureCloudCallback(cihaz, stateDir) {
  const explicit = String(
    (cihaz &&
      (cihaz.cloud_callback_url ||
        cihaz.callback_url ||
        cihaz.webhook_url ||
        cihaz.token_webhook_url)) ||
      ''
  ).trim();
  if (explicit && /^https?:\/\//i.test(explicit)) {
    return { callbackUrl: explicit, provider: 'config', ephemeral: false };
  }

  let state = loadInboxState(stateDir);
  if (!state || !state.uuid) {
    state = await createWebhookSiteInbox();
    saveInboxState(stateDir, state);
    try {
      console.error(
        `[beko-cloud] odeme sonucu icin gecici webhook inbox: ${state.callbackUrl} (panel cloud_callback_url yok)`
      );
    } catch (_) {
      /* ignore */
    }
  }
  return {
    callbackUrl: state.callbackUrl,
    provider: state.provider || 'webhook.site',
    uuid: state.uuid,
    ephemeral: true,
  };
}

function parseWebhookPayload(raw) {
  let body = raw;
  if (typeof raw === 'string') {
    try {
      body = JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }
  if (!body || typeof body !== 'object') return null;
  const op = String(body.operation || body.Operation || '').toUpperCase();
  const data =
    body.data && typeof body.data === 'object'
      ? body.data
      : body.Data && typeof body.Data === 'object'
        ? body.Data
        : body;
  const basketID = String(
    (data && (data.basketID || data.basketId || data.BasketID)) ||
      body.basketID ||
      body.basketId ||
      ''
  ).trim();
  return { operation: op, data, basketID, raw: body };
}

/** webhook.site created_at genelde "YYYY-MM-DD HH:mm:ss" UTC — Z yoksa yerel sanilmasin (TR +3 filtreyi bozar). */
function parseWebhookCreatedMs(raw) {
  const s = String(raw || '').trim();
  if (!s) return 0;
  if (/Z$/i.test(s) || /[+-]\d{2}:?\d{2}$/.test(s)) {
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : 0;
  }
  const iso = s.includes('T') ? `${s}Z` : `${s.replace(' ', 'T')}Z`;
  const utc = Date.parse(iso);
  if (Number.isFinite(utc)) return utc;
  const local = Date.parse(s);
  return Number.isFinite(local) ? local : 0;
}

/**
 * Inbox'tan (webhook.site) yeni BASKET_COMPLETED kayitlarini oku.
 */
async function pollWebhookSiteInbox(uuid, seenIds, opts = {}) {
  const seen = new Set(Array.isArray(seenIds) ? seenIds : []);
  const minCreatedMs = opts.minCreatedMs > 0 ? opts.minCreatedMs : 0;
  const wantBasketId = String(opts.basketId || '').trim();
  const res = await requestJson(
    `https://webhook.site/token/${encodeURIComponent(uuid)}/requests?sorting=newest&per_page=20`,
    'GET',
    null
  );
  const rows = (res.body && Array.isArray(res.body.data) && res.body.data) || [];
  const events = [];
  for (const row of rows) {
    const id = String((row && (row.uuid || row.id)) || '');
    if (!id || seen.has(id)) continue;
    const createdRaw = row && (row.created_at || row.createdAt || row.time);
    const createdMs = parseWebhookCreatedMs(createdRaw);
    const parsed = parseWebhookPayload(row.content);
    if (!parsed) {
      // Icerik cozulmezse bir daha deneme — goruldu say
      seen.add(id);
      continue;
    }
    if (parsed.operation && parsed.operation !== 'BASKET_COMPLETED') {
      seen.add(id);
      continue;
    }
    if (!parsed.basketID) {
      seen.add(id);
      continue;
    }
    // Istenen basketID eslesiyorsa zaman filtresi YOK (UTC/local sapmasi eski sayip kacirmasin)
    const exactMatch = wantBasketId && parsed.basketID === wantBasketId;
    if (!exactMatch && wantBasketId && parsed.basketID !== wantBasketId) {
      seen.add(id);
      continue;
    }
    if (
      !exactMatch &&
      minCreatedMs > 0 &&
      createdMs > 0 &&
      createdMs < minCreatedMs - 5000
    ) {
      // Henuz seen'e yazma — saat duzelince / basket eslesince tekrar bakilabilsin
      continue;
    }
    seen.add(id);
    events.push({ requestId: id, createdMs, ...parsed });
  }
  return { events, seenIds: Array.from(seen).slice(-200) };
}

/**
 * Inbox'taki mevcut istekleri goruldu isaretle (yeni BASKET_COMPLETED icin).
 */
async function primeWebhookInbox(callbackMeta, stateDir) {
  if (!callbackMeta || callbackMeta.provider !== 'webhook.site' || !callbackMeta.uuid) return;
  try {
    const primed = await pollWebhookSiteInbox(callbackMeta.uuid, []);
    if (stateDir) {
      const st = loadInboxState(stateDir) || {
        uuid: callbackMeta.uuid,
        callbackUrl: callbackMeta.callbackUrl,
        provider: 'webhook.site',
      };
      st.seen_ids = primed.seenIds;
      saveInboxState(stateDir, st);
    }
  } catch (_) {
    /* ignore */
  }
}

/**
 * Pavo waitForCardPaymentResult benzeri: webhook gelene kadar bekle.
 * Token Get Basket yalnizca seyrek fallback.
 */
async function waitViaWebhookInbox(opts) {
  const {
    basketId,
    callbackMeta,
    stateDir,
    timeoutMs,
    onTick,
    fallbackGet,
    minCreatedMs,
    shouldAbort,
  } = opts;
  const started = Date.now();
  const gateMs = minCreatedMs > 0 ? minCreatedMs : started;
  const limit = Math.max(30000, timeoutMs || 180000);
  let seenIds = [];
  const state = loadInboxState(stateDir);
  if (state && Array.isArray(state.seen_ids)) seenIds = state.seen_ids.slice();

  const uuid = callbackMeta && callbackMeta.uuid;
  const useInbox = !!(uuid && callbackMeta.provider === 'webhook.site');
  let lastFallbackAt = 0; // hemen ilk turda fallback dene (webhook kacmissa)
  let lastTickAt = 0;
  let sawPending = false;

  while (Date.now() - started < limit) {
    if (typeof shouldAbort === 'function' && shouldAbort()) {
      throw new Error('İptal edildi.');
    }
    const now = Date.now();
    if (typeof onTick === 'function' && now - lastTickAt > 5000) {
      lastTickAt = now;
      try {
        await onTick({ source: 'webhook_wait', apiStatus: '1111', http: 0 });
      } catch (_) {
        /* ignore */
      }
    }

    if (useInbox) {
      try {
        const polled = await pollWebhookSiteInbox(uuid, seenIds, {
          basketId,
          minCreatedMs: gateMs,
        });
        seenIds = polled.seenIds;
        if (stateDir) {
          const st = loadInboxState(stateDir) || { uuid, callbackUrl: callbackMeta.callbackUrl };
          st.seen_ids = seenIds;
          // Her poll'da disk yazma — ~10 sn'de bir veya basarida
          if (!st._lastFlushAt || Date.now() - st._lastFlushAt > 10000) {
            st._lastFlushAt = Date.now();
            saveInboxState(stateDir, st);
          } else {
            try {
              global.__bekoInboxSeen = seenIds;
            } catch (_) {
              /* ignore */
            }
          }
        }
        for (const ev of polled.events) {
          // pollWebhookSiteInbox zaten basketId filtreledi
          const data = ev.data || {};
          const stNum = data.status != null ? parseInt(data.status, 10) : 0;
          if (stNum === -1 || String(data.message || '').toUpperCase() === 'CANCELLED') {
            throw new Error('Odeme cihazdan iptal edildi');
          }
          try {
            console.error(
              `[beko-cloud] webhook BASKET_COMPLETED id=${String(basketId).slice(0, 8)} status=${stNum}`
            );
          } catch (_) {
            /* ignore */
          }
          if (stateDir) {
            const st = loadInboxState(stateDir) || { uuid, callbackUrl: callbackMeta.callbackUrl };
            st.seen_ids = seenIds;
            saveInboxState(stateDir, st);
          }
          return {
            basketID: basketId,
            status: stNum === 0 || Number.isNaN(stNum) ? 0 : stNum,
            message: 'completed via webhook',
            receiptNo: data.receiptNo,
            paymentItems: data.paymentItems,
            paymentCount: data.paymentCount,
            zNo: data.zNo,
            UUID: data.UUID,
            ...data,
          };
        }
      } catch (e) {
        if (/iptal/i.test(String(e.message || e))) throw e;
        /* inbox gecici hata — fallback dene */
      }
    }

    // Token Get Basket: webhook varken orta (12sn). Inbox yoksa 8sn.
    const fallbackEvery = useInbox ? 12000 : 8000;
    if (typeof fallbackGet === 'function' && now - lastFallbackAt > fallbackEvery) {
      lastFallbackAt = now;
      try {
        const snap = await fallbackGet();
        const body = (snap && snap.body) || {};
        const apiStatus = String(body.status != null ? body.status : '');
        const http = (snap && snap.httpStatus) || 0;
        const result =
          body.result && typeof body.result === 'object'
            ? body.result
            : snap.result && typeof snap.result === 'object'
              ? snap.result
              : {};

        if (apiStatus === '1111' || (http === 409 && apiStatus !== '1102')) {
          sawPending = true;
        } else if (apiStatus === '1112' || http === 429) {
          await sleep(90000);
          continue;
        } else if (apiStatus === '1102' || apiStatus === '1006' || http === 404) {
          if (sawPending || apiStatus === '1102') {
            return {
              basketID: basketId,
              status: 0,
              message: 'completed (token fallback)',
              ...result,
            };
          }
        } else if (http > 0 && http < 400 && (apiStatus === '0' || apiStatus === '0000')) {
          const st = result.status != null ? parseInt(result.status, 10) : null;
          if (st === -1) throw new Error('Odeme cihazdan iptal edildi');
          const receiptNo = result.receiptNo != null ? parseInt(result.receiptNo, 10) : 0;
          const pays = Array.isArray(result.paymentItems) ? result.paymentItems : [];
          if (receiptNo > 0 || pays.length > 0 || st === 0 || sawPending) {
            return result.basketID ? result : { basketID: basketId, status: 0, ...result };
          }
        }
      } catch (e) {
        if (/iptal/i.test(String(e.message || e))) throw e;
        if (sawPending && /1006|404|bulunamad|not found/i.test(String(e.message || e))) {
          return { basketID: basketId, status: 0, message: 'completed (basket closed)' };
        }
      }
    }

    await sleep(useInbox ? 600 : 3000);
  }

  throw new Error(
    'Token Cloud: odeme sonucu gelmedi (webhook/timeout). Cihazda odeme tamamlandi mi? Panel cloud_callback_url tanimli mi?'
  );
}

module.exports = {
  ensureCloudCallback,
  primeWebhookInbox,
  waitViaWebhookInbox,
  parseWebhookPayload,
};
