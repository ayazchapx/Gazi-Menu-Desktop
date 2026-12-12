'use strict';

const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { URL } = require('url');
const { printJobLocal } = require('./print-local');
const { loginStaff } = require('./staff-login');
const { pairOpenPage } = require('./pair-page');

const LAN_HUB_VERSION = '2026.08.30m4';

function sendHtml(res, status, html) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(html);
}

function sendJson(res, status, body, extraHeaders) {
  const raw = JSON.stringify(body);
  res.writeHead(status, Object.assign(
    {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    extraHeaders || {}
  ));
  res.end(raw);
}

function sanitizeJsonBody(parsed) {
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('invalid_json_body');
  }
  const keys = Object.keys(parsed);
  if (keys.length > 200) {
    throw new Error('invalid_json_body');
  }
  for (const k of keys) {
    if (!k || k.length > 80 || k === '__proto__' || k === 'constructor' || k === 'prototype') {
      throw new Error('invalid_json_keys');
    }
  }
  return parsed;
}

function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('body_too_large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const buf = Buffer.concat(chunks);
      if (!buf.length) return resolve(null);
      const ct = String(req.headers['content-type'] || '');
      const text = buf.toString('utf8');
      if (ct.includes('application/json')) {
        try {
          resolve(sanitizeJsonBody(JSON.parse(text)));
        } catch (e) {
          reject(e);
        }
        return;
      }
      resolve(text);
    });
    req.on('error', reject);
  });
}

function isLoopbackAddr(addr) {
  const s = String(addr || '').replace(/^::ffff:/i, '');
  return s === '127.0.0.1' || s === '::1' || s === 'localhost';
}

function headerToken(req) {
  const headers = (req && req.headers) || {};
  const raw = String(
    headers['x-gm-device-token'] || headers['x-gm-lan-token'] || headers.authorization || ''
  ).trim();
  return raw.replace(/^Bearer\s+/i, '').trim();
}

/** Query dizesinden token okunmaz (erişim kaydı / Referer sızıntısı). */
function extractPresentedToken(req, body) {
  const fromHeader = headerToken(req);
  if (fromHeader) return fromHeader;
  const fromBody =
    body && typeof body === 'object'
      ? body.device_token || body.lan_token || body.token || ''
      : '';
  return String(fromBody || '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

function localSecretHeader(req) {
  const headers = (req && req.headers) || {};
  return String(headers['x-gm-local-secret'] || headers['x-gm-lan-local-secret'] || '').trim();
}

function localSecretMatches(req, secret) {
  const expected = String(secret || '').trim();
  if (!expected) return true;
  const got = localSecretHeader(req);
  if (!got || got.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(got, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch (_) {
    return false;
  }
}

/** Kimliksiz keşif — sürüm/IP/katalog yok; telefon yalnız servis adını arar. */
function discoverPublicFields() {
  return {
    status: 'ok',
    service: 'gazimenu-lan-hub',
    auth_required: true,
    pairing_required: true,
  };
}

/** Health/discover/pair dışında her şey token veya localhost. CORS yok (native app). */
function isPublicUnauth(method, path) {
  if (method === 'POST' && (path === '/v1/pair' || path === '/pair')) return true;
  if (method !== 'GET') return false;
  return (
    path === '/discover' ||
    path === '/v1/discover' ||
    path === '/v1/pair-open' ||
    path === '/pair-open'
  );
}

function clientIp(req) {
  const s = String((req && req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/i, '');
  if (isLoopbackAddr(s)) return '127.0.0.1';
  return s || 'unknown';
}

function makeLimiter(max, windowMs) {
  const hits = new Map();
  return function rateOk(key) {
    const k = String(key || 'unknown');
    const now = Date.now();
    let row = hits.get(k);
    if (!row || now > row.resetAt) {
      row = { n: 0, resetAt: now + windowMs };
    }
    row.n += 1;
    hits.set(k, row);
    if (hits.size > 4000) {
      for (const [id, v] of hits) {
        if (now > v.resetAt) hits.delete(id);
      }
    }
    return row.n <= max;
  };
}

function printRateKey(presented, ip) {
  const t = String(presented || '').trim();
  if (t) {
    return 'd:' + crypto.createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 20);
  }
  return 'ip:' + String(ip || 'unknown');
}

function printerFromConfig(cfg) {
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  return {
    yazici_adi: c.yazici_adi || '',
    yazici_ip: c.yazici_ip || '',
    yazici_port: c.yazici_port || 9100,
    win32_printer: c.win32_printer || c.yazici_adi || '',
    paper_chars: c.paper_chars || 42,
    transport: c.transport || 'auto',
  };
}

/** LAN istemcisi yazıcı IP/adı seçemez. Localhost (kasa/kiosk) seçebilir. */
function mergePrintTarget(job, cfg, loopback) {
  const fromCfg = printerFromConfig(cfg);
  const j = job && typeof job === 'object' ? job : {};
  if (!loopback) {
    return {
      yazici_adi: fromCfg.yazici_adi,
      yazici_ip: fromCfg.yazici_ip,
      yazici_port: fromCfg.yazici_port,
      win32_printer: fromCfg.win32_printer,
      paper_chars: j.paper_chars || fromCfg.paper_chars,
      transport: fromCfg.transport,
    };
  }
  return {
    yazici_adi: j.yazici_adi || fromCfg.yazici_adi,
    yazici_ip: j.yazici_ip || fromCfg.yazici_ip,
    yazici_port: j.yazici_port || fromCfg.yazici_port,
    win32_printer: j.win32_printer || j.yazici_adi || fromCfg.win32_printer,
    paper_chars: j.paper_chars || fromCfg.paper_chars,
    transport: j.transport || fromCfg.transport,
  };
}

const LAN_EVENT_TYPES = {
  masa_guncelle: true,
  adisyon: true,
  siparis: true,
  mutfak_print: true,
  wake: true,
};

function slimLanEvent(type, extra) {
  const t = String(type || '').toLowerCase();
  extra = extra && typeof extra === 'object' ? extra : {};
  const out = {
    type: LAN_EVENT_TYPES[t] ? t : '',
    source: String(extra.source || 'pos').slice(0, 40),
    at: Date.now(),
    changed: true,
  };
  if (!out.type) return null;
  for (const k of [
    'masa_id',
    'siparis_id',
    'kuyruk_id',
    'rev',
    'job_id',
    'adisyon_adet',
    'kaynak_id',
    'hedef_id',
    'kaynak_adisyon_adet',
    'hedef_adisyon_adet',
    'kaynak_masa_toplam',
    'hedef_masa_toplam',
    'islem',
  ]) {
    if (extra[k] != null && extra[k] !== '') out[k] = extra[k];
  }
  return out;
}

/**
 * Yerel HTTP + WebSocket hub.
 * Telefon/tablet aynı Wi‑Fi'de bu adrese bağlanır; internet gerekmez.
 * LAN kimliği yalnız eşleşmiş cihaz token'ı (hash'i lan-devices.json).
 * Ayarlardaki lanToken ve mutfak api token'ı kabul edilmez.
 */
function createLanHubServer(opts) {
  const {
    store,
    getStatus,
    getPrintConfig,
    onPrintWake,
    completePair,
    onGarsonOp,
    onHubEvent,
    localSecret,
  } = opts;
  const garsonRateOk = makeLimiter(60, 60000);

  const clients = new Set();
  const pairRateOk = makeLimiter(5, 60000);
  const printRateOk = makeLimiter(30, 60000);
  const probeRateOk = makeLimiter(24, 60000);
  const loginRateOk = makeLimiter(8, 60000);

  function sendProbeDenied(res) {
    sendJson(res, 404, { status: 'error' });
  }

  function unauthProbeAllowed(loopback, ip, res) {
    if (loopback) return true;
    if (probeRateOk(ip)) return true;
    sendProbeDenied(res);
    return false;
  }

  function tokenAllowed(presented) {
    if (!presented) return false;
    try {
      return !!(store && typeof store.allowDeviceToken === 'function' && store.allowDeviceToken(presented));
    } catch (_) {
      return false;
    }
  }

  function broadcast(msg) {
    const raw = typeof msg === 'string' ? msg : JSON.stringify(msg);
    for (const ws of clients) {
      if (ws.readyState === 1) {
        try {
          ws.send(raw);
        } catch (_) {
          /* ignore */
        }
      }
    }
    if (typeof onHubEvent === 'function') {
      try {
        onHubEvent(typeof msg === 'string' ? JSON.parse(msg) : msg);
      } catch (_) {
        /* ignore */
      }
    }
  }

  function publish(type, extra) {
    const msg = slimLanEvent(type, extra);
    if (!msg) return { ok: false, error: 'event_tipi' };
    broadcast(msg);
    if (msg.type === 'mutfak_print' || msg.type === 'wake') {
      if (typeof onPrintWake === 'function') onPrintWake();
    }
    return { ok: true, type: msg.type };
  }

  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      const path = u.pathname.replace(/\/+$/, '') || '/';
      const loopback = isLoopbackAddr(req.socket && req.socket.remoteAddress);
      const method = String(req.method || 'GET').toUpperCase();
      const ip = clientIp(req);

      if (method === 'GET' && (path === '/' || path === '/health' || path === '/v1/health')) {
        if (!loopback) {
          sendProbeDenied(res);
          return;
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (method === 'GET' && (path === '/discover' || path === '/v1/discover')) {
        if (!unauthProbeAllowed(loopback, ip, res)) return;
        sendJson(res, 200, discoverPublicFields());
        return;
      }

      if (method === 'GET' && (path === '/v1/pair-open' || path === '/pair-open')) {
        if (!unauthProbeAllowed(loopback, ip, res)) return;
        sendHtml(res, 200, pairOpenPage(u.searchParams));
        return;
      }

      if (method === 'GET' && (path === '/v1/pair' || path === '/pair')) {
        sendProbeDenied(res);
        return;
      }

      let body = null;
      if (method === 'POST') {
        const isBoot = path === '/v1/offline-bootstrap' || path === '/offline-bootstrap';
        const limit = isBoot && loopback ? 32 * 1024 * 1024 : 2 * 1024 * 1024;
        body = await readBody(req, limit);
      }

      const presented = extractPresentedToken(req, body);
      if (method === 'POST' && (path === '/v1/pair' || path === '/pair')) {
        if (!pairRateOk(ip)) {
          sendJson(res, 429, { status: 'error', mesaj: 'cok_fazla_deneme' }, { 'Retry-After': '60' });
          return;
        }
        const pin = body && typeof body === 'object' ? body.pin || body.kod || '' : '';
        const name =
          body && typeof body === 'object' ? body.cihaz_adi || body.name || body.device_name || '' : '';
        if (typeof completePair !== 'function') {
          sendJson(res, 503, { status: 'error', mesaj: 'pairing_yok' });
          return;
        }
        const result = completePair(pin, name);
        if (!result || !result.ok) {
          const code = result && result.error === 'pair_kilitli' ? 429 : 401;
          sendJson(res, code, { status: 'error', mesaj: (result && result.error) || 'pair_basarisiz', ...(result || {}) });
          return;
        }
        sendJson(res, 200, { status: 'ok', ...result });
        return;
      }
      if (presented && !loopback && !tokenAllowed(presented)) {
        sendJson(res, 401, { status: 'error', mesaj: 'cihaz_token gecersiz', pairing_required: true });
        return;
      }
      const authed = loopback || tokenAllowed(presented);
      if (!authed && !isPublicUnauth(method, path)) {
        sendJson(res, 401, { status: 'error', mesaj: 'cihaz_token gerekli', pairing_required: true });
        return;
      }

      const loopbackWrite =
        method === 'POST' &&
        /\/v1\/(garson|print|offline-bootstrap|outbox|wake|event)$|\/(garson|print|offline-bootstrap|outbox|event)$/.test(
          path
        );
      if (loopback && loopbackWrite && !localSecretMatches(req, localSecret)) {
        sendJson(res, 401, { status: 'error', mesaj: 'local_secret_gerekli' });
        return;
      }

      if (method === 'POST' && (path === '/v1/login' || path === '/login')) {
        if (!loopback && !loginRateOk(printRateKey(presented, ip))) {
          sendJson(res, 429, { status: 'error', mesaj: 'cok_fazla_deneme' }, { 'Retry-After': '60' });
          return;
        }
        const loginBody = body && typeof body === 'object' ? body : {};
        const cfg = typeof getPrintConfig === 'function' ? getPrintConfig() || {} : {};
        const result = loginStaff({
          store,
          cfg,
          kullaniciAdi: loginBody.kullanici_adi || loginBody.username || '',
          sifre: loginBody.sifre || loginBody.password || '',
        });
        if (!result || !result.ok) {
          const code = result && result.error === 'eksik' ? 400 : 401;
          sendJson(res, code, {
            status: 'error',
            mesaj: (result && result.mesaj) || 'Giris basarisiz',
            error: (result && result.error) || 'invalid_credentials',
          });
          return;
        }
        if (presented && store && typeof store.bindStaff === 'function') {
          try {
            store.bindStaff(presented, result.user || {});
          } catch (_) {
            /* ignore */
          }
        }
        const user = result.user || {};
        const boot = store.getOfflineBootstrap();
        const meta = store.getOfflineBootstrapMeta() || {};
        sendJson(res, 200, {
          status: 'ok',
          source: 'lan',
          via: result.via || 'lan',
          token: '',
          isletme_id: user.isletme_id || 0,
          isletme_adi: user.isletme_adi || '',
          kullanici_id: user.kullanici_id || 0,
          kullanici_adi: user.kullanici_adi || '',
          ad_soyad: user.ad_soyad || '',
          rol: user.rol || '',
          bigel_erisim: user.bigel_erisim || '',
          vkm_granted: user.vkm_granted || 0,
          vkm_enabled: user.vkm_enabled || 0,
          bootstrap: boot || undefined,
          saved_at: meta.saved_at || null,
        });
        return;
      }

      if (method === 'GET' && path === '/v1/status') {
        sendJson(res, 200, { status: 'ok', ...getStatus(), hub_version: LAN_HUB_VERSION });
        return;
      }

      if (method === 'POST' && (path === '/v1/garson' || path === '/garson')) {
        if (!loopback && !garsonRateOk(printRateKey(presented, ip))) {
          sendJson(res, 429, { status: 'error', mesaj: 'cok_fazla_istek' }, { 'Retry-After': '60' });
          return;
        }
        if (typeof onGarsonOp !== 'function') {
          sendJson(res, 503, { status: 'error', mesaj: 'garson_yok' });
          return;
        }
        const op = body && typeof body === 'object' ? body : {};
        const result = await onGarsonOp(op, { ip, loopback, presented });
        const payload = result && typeof result === 'object' ? result : { status: 'error' };
        const ok =
          payload.status === 'ok' ||
          payload.durum === 'tamam' ||
          payload.durum === 'ok' ||
          payload.queued === true;
        sendJson(res, ok ? 200 : 400, payload);
        return;
      }

      if (method === 'GET' && (path === '/v1/offline-bootstrap' || path === '/offline-bootstrap')) {
        const boot = store.getOfflineBootstrap();
        if (!boot) {
          sendJson(res, 404, {
            status: 'error',
            mesaj: 'no_cache',
            hint: '%APPDATA%\\GaziMenu\\data\\offline\\bootstrap.json',
          });
          return;
        }
        const meta = store.getOfflineBootstrapMeta() || {};
        sendJson(res, 200, {
          status: 'ok',
          source: 'disk',
          saved_at: meta.saved_at || null,
          masa_count: meta.masa_count || 0,
          urun_count: meta.urun_count || 0,
          bootstrap: boot,
        });
        return;
      }

      if (method === 'POST' && (path === '/v1/offline-bootstrap' || path === '/offline-bootstrap')) {
        if (!loopback) {
          sendJson(res, 403, { status: 'error', mesaj: 'bootstrap_yazma_yalniz_localhost' });
          return;
        }
        const boot =
          body && body.bootstrap && typeof body.bootstrap === 'object' ? body.bootstrap : body;
        try {
          const saved = store.putOfflineBootstrap(boot);
          sendJson(res, 200, { status: 'ok', ...saved });
        } catch (ePut) {
          sendJson(res, 400, { status: 'error', mesaj: String(ePut.message || ePut) });
        }
        return;
      }

      if (method === 'POST' && (path === '/v1/print' || path === '/print')) {
        if (!loopback && !printRateOk(printRateKey(presented, ip))) {
          sendJson(res, 429, { status: 'error', mesaj: 'cok_fazla_yazdirma' }, { 'Retry-After': '60' });
          return;
        }
        const job = body && typeof body === 'object' ? body : {};
        const cfg = typeof getPrintConfig === 'function' ? getPrintConfig() || {} : {};
        const target = mergePrintTarget(job, cfg, loopback);
        const queued = store.enqueuePrint({
          source: job.source || 'lan_client',
          metin: job.metin || '',
          escpos_b64: job.escpos_b64 || '',
          print_job: job.print_job || null,
          html: job.html || '',
          yazici_adi: target.yazici_adi,
          yazici_ip: target.yazici_ip,
          yazici_port: target.yazici_port,
          win32_printer: target.win32_printer,
          paper_chars: target.paper_chars,
          transport: target.transport,
          kuyruk_id: job.kuyruk_id || null,
          siparis_id: job.siparis_id || null,
          cloud_ack: job.cloud_ack === true && !!job.kuyruk_id,
        });

        const immediate = job.immediate !== false;
        let printResult = null;
        if (immediate) {
          printResult = await printJobLocal(queued, cfg);
          store.updatePrintJob(queued.id, {
            status: printResult.ok ? 'done' : 'retry',
            attempts: 1,
            last_result: printResult,
          });
          if (printResult.ok && queued.cloud_ack && queued.kuyruk_id) {
            store.enqueueOutbox({
              kind: 'print_ack',
              kuyruk_id: queued.kuyruk_id,
            });
          }
        }

        broadcast({
          type: 'mutfak_print',
          source: 'lan_hub',
          job_id: queued.id,
          at: Date.now(),
        });
        if (typeof onPrintWake === 'function') onPrintWake();

        sendJson(res, 200, {
          status: 'ok',
          job_id: queued.id,
          printed: !!(printResult && printResult.ok),
          print: printResult,
        });
        return;
      }

      if (method === 'POST' && (path === '/v1/outbox' || path === '/outbox')) {
        const item = body && typeof body === 'object' ? body : {};
        const items = Array.isArray(item.items) ? item.items : [item];
        const allowed = loopback
          ? items
          : items.filter((it) => {
              const kind = String((it && (it.kind || it.type)) || '').toLowerCase();
              return kind === 'print_ack';
            });
        if (!loopback && allowed.length !== items.length) {
          sendJson(res, 403, { status: 'error', mesaj: 'outbox_yalniz_print_ack' });
          return;
        }
        const saved = allowed.map((it) => store.enqueueOutbox(it));
        sendJson(res, 200, { status: 'ok', saved: saved.length, ids: saved.map((s) => s.id) });
        return;
      }

      if (method === 'POST' && path === '/v1/wake') {
        if (!loopback && !printRateOk(printRateKey(presented, ip))) {
          sendJson(res, 429, { status: 'error', mesaj: 'cok_fazla_istek' }, { 'Retry-After': '60' });
          return;
        }
        broadcast({ type: 'mutfak_print', source: 'wake', at: Date.now() });
        if (typeof onPrintWake === 'function') onPrintWake();
        sendJson(res, 200, { status: 'ok' });
        return;
      }

      if (method === 'POST' && (path === '/v1/event' || path === '/event')) {
        if (!loopback) {
          sendJson(res, 403, { status: 'error', mesaj: 'event_yalniz_localhost' });
          return;
        }
        const job = body && typeof body === 'object' ? body : {};
        const pub = publish(job.type || job.event, job);
        if (!pub.ok) {
          sendJson(res, 400, { status: 'error', mesaj: pub.error || 'event_tipi' });
          return;
        }
        sendJson(res, 200, { status: 'ok', ...pub });
        return;
      }

      if (method === 'GET' && path === '/v1/queue') {
        sendJson(res, 200, {
          status: 'ok',
          print: store.listPrintJobs().slice(-50),
          outbox: store.listOutbox().slice(-50),
        });
        return;
      }

      sendJson(res, 404, { status: 'error', mesaj: 'not_found', path });
    } catch (e) {
      const msg = String(e && e.message ? e.message : e);
      if (msg === 'body_too_large' || msg === 'invalid_json_body' || msg === 'invalid_json_keys' || e instanceof SyntaxError) {
        sendJson(res, 400, { status: 'error', mesaj: msg === 'body_too_large' ? 'body_too_large' : 'gecersiz_json' });
        return;
      }
      sendJson(res, 500, { status: 'error', mesaj: msg });
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws' });

  function attachWsClient(ws) {
    clients.add(ws);
    try {
      ws.send(
        JSON.stringify({
          type: 'hello',
          service: 'gazimenu-lan-hub',
          version: LAN_HUB_VERSION,
          events: Object.keys(LAN_EVENT_TYPES),
          at: Date.now(),
        })
      );
    } catch (_) {
      /* ignore */
    }
    ws.on('message', (raw) => {
      let msg = null;
      try {
        msg = JSON.parse(String(raw));
      } catch (_) {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ping') {
        try {
          ws.send(JSON.stringify({ type: 'pong', at: Date.now() }));
        } catch (_) {
          /* ignore */
        }
      }
      if (msg.type === 'mutfak_print' || msg.type === 'wake') {
        publish(msg.type === 'wake' ? 'wake' : 'mutfak_print', { source: 'client' });
      }
    });
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => clients.delete(ws));
  }

  function wsTokenFromMessage(msg) {
    if (!msg || typeof msg !== 'object') return '';
    const auth = msg.auth && typeof msg.auth === 'object' ? msg.auth : {};
    const raw =
      msg.device_token ||
      msg.token ||
      msg.lan_token ||
      auth.device_token ||
      auth.token ||
      auth.lan_token ||
      '';
    return String(raw || '')
      .replace(/^Bearer\s+/i, '')
      .trim();
  }

  wss.on('connection', (ws, req) => {
    const loopback = isLoopbackAddr(req && req.socket && req.socket.remoteAddress);
    const presented = headerToken(req);
    if (loopback || tokenAllowed(presented)) {
      attachWsClient(ws);
      return;
    }
    if (presented) {
      try {
        ws.close(4401, 'cihaz_token gecersiz');
      } catch (_) {
        /* ignore */
      }
      return;
    }
    let admitted = false;
    try {
      ws.send(
        JSON.stringify({
          type: 'auth_required',
          header: 'X-GM-Device-Token',
          auth: 'message',
        })
      );
    } catch (_) {
      /* ignore */
    }
    const timer = setTimeout(() => {
      if (!admitted) {
        try {
          ws.close(4401, 'cihaz_token gerekli');
        } catch (_) {
          /* ignore */
        }
      }
    }, 4000);
    ws.once('message', (raw) => {
      if (admitted) return;
      let msg = null;
      try {
        msg = JSON.parse(String(raw));
      } catch (_) {
        msg = null;
      }
      const t = wsTokenFromMessage(msg);
      if (msg && msg.type === 'auth' && tokenAllowed(t)) {
        admitted = true;
        clearTimeout(timer);
        attachWsClient(ws);
        return;
      }
      clearTimeout(timer);
      try {
        ws.close(4401, 'cihaz_token gecersiz');
      } catch (_) {
        /* ignore */
      }
    });
    ws.on('close', () => {
      clearTimeout(timer);
      clients.delete(ws);
    });
    ws.on('error', () => {
      clearTimeout(timer);
      clients.delete(ws);
    });
  });

  return {
    server,
    broadcast,
    publish,
    clientCount: () => clients.size,
  };
}

module.exports = {
  createLanHubServer,
  LAN_HUB_VERSION,
  isLoopbackAddr,
  pairOpenPage,
};
