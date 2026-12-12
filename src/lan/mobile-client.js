'use strict';

/**
 * Telefon/tablet LAN istemcisi — Faz 4.
 *
 * Bu dosyayı mobil uygulamaya kopyalayın. device_token düz SharedPreferences’ta durmasın:
 *   Android EncryptedSharedPreferences / expo-secure-store / react-native-keychain
 *   iOS Keychain (kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly)
 *
 *   const client = new GmLanMobileClient({
 *     storage: wrapKvStorage(SecureStore),
 *     cihazAdi: 'Mutfak tablet',
 *   });
 *
 * Akış:
 *   1) cloudHint(panel lan_register IP)  — yalnız adres
 *   2) discover()  — cache → ipucu → aynı /24 kısa tarama
 *   3) pair / pairFromQr(gazimenu://lan-pair?ip=&port=&pin=)
 *   4) print / bootstrap / connectLive  — HTTP: X-GM-Device-Token; WS: ilk {type:'auth'} (query yok)
 *   5) 401 → PAIR_REQUIRED, token sil, kasada Cihaz bağla
 *   6) LAN yok (4G) → printOrCloud / withFallback  (yavaş yedek)
 *
 * iOS ATS: NSAllowsLocalNetworking = YES
 */

const STORAGE_KEY = 'gm_lan_device_token';
const DEVICE_NAME_KEY = 'gm_lan_device_name';
const HOST_KEY = 'gm_lan_host';
const PORT_KEY = 'gm_lan_port';
const HINT_IP_KEY = 'gm_lan_hint_ip';
const HINT_PORT_KEY = 'gm_lan_hint_port';
const PAIR_MSG = "Kasada Ayarlar → Cihaz bağla'ya basın";
const SERVICE_NAME = 'gazimenu-lan-hub';

function createMemoryLanStorage() {
  const mem = {};
  return {
    async getItem(key) {
      return Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : null;
    },
    async setItem(key, value) {
      mem[key] = String(value);
    },
    async removeItem(key) {
      delete mem[key];
    },
  };
}

function wrapKvStorage(backend) {
  if (!backend || typeof backend !== 'object') {
    throw new Error('secure_storage_yok');
  }
  const get =
    backend.getItemAsync ||
    backend.getItem ||
    (backend.get && backend.get.bind(backend));
  const set =
    backend.setItemAsync ||
    backend.setItem ||
    (backend.set && backend.set.bind(backend));
  const del =
    backend.deleteItemAsync ||
    backend.removeItem ||
    backend.deleteItem ||
    (backend.remove && backend.remove.bind(backend));
  if (typeof get !== 'function' || typeof set !== 'function' || typeof del !== 'function') {
    throw new Error('secure_storage_api');
  }
  return {
    async getItem(key) {
      const v = await get.call(backend, key);
      return v == null ? null : String(v);
    },
    async setItem(key, value) {
      await set.call(backend, key, String(value));
    },
    async removeItem(key) {
      await del.call(backend, key);
    },
  };
}

class GmLanPairRequiredError extends Error {
  constructor(message) {
    super(message || PAIR_MSG);
    this.name = 'GmLanPairRequiredError';
    this.code = 'lan_pair_gerekli';
    this.status = 401;
    this.pairing_required = true;
  }
}

function parsePairUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    const ip = u.searchParams.get('ip') || '';
    const port = parseInt(u.searchParams.get('port'), 10) || 8787;
    const pin = u.searchParams.get('pin') || '';
    if (!pin) return null;
    return { ip, port, pin };
  } catch (_) {
    return null;
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function isLanIpv4(ip) {
  const s = String(ip || '').trim();
  if (!s || s === '0.0.0.0' || s.indexOf('127.') === 0 || s.indexOf('169.254.') === 0) return false;
  const p = s.split('.');
  if (p.length !== 4) return false;
  return p.every((n) => {
    const v = parseInt(n, 10);
    return v >= 0 && v <= 255 && String(v) === String(parseInt(n, 10));
  });
}

function subnetNeighbors(ip, radius) {
  const p = String(ip || '').split('.');
  if (p.length !== 4) return [];
  const last = parseInt(p[3], 10);
  if (!Number.isFinite(last)) return [];
  const prefix = p[0] + '.' + p[1] + '.' + p[2] + '.';
  const out = [];
  const r = Math.max(1, parseInt(radius, 10) || 16);
  for (let d = 1; d <= r; d++) {
    if (last - d >= 1) out.push(prefix + (last - d));
    if (last + d <= 254) out.push(prefix + (last + d));
  }
  return out;
}

async function fetchWithTimeout(fetchImpl, url, init, ms) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer = null;
  const opts = Object.assign({}, init || {});
  if (ctrl) opts.signal = ctrl.signal;
  const raced = fetchImpl(url, opts);
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try {
        if (ctrl) ctrl.abort();
      } catch (_) {
        /* ignore */
      }
      reject(new Error('timeout'));
    }, ms);
  });
  try {
    return await Promise.race([raced, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

class GmLanMobileClient {
  /**
   * @param {{ storage?: object, cihazAdi?: string, fetchImpl?: Function, WebSocketImpl?: Function, discoverTimeoutMs?: number }} opts
   */
  constructor(opts) {
    opts = opts || {};
    this.storage = opts.storage || createMemoryLanStorage();
    this.cihazAdi = String(opts.cihazAdi || '').trim();
    this._fetch = opts.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    this._WS = opts.WebSocketImpl || (typeof WebSocket === 'function' ? WebSocket : null);
    this.discoverTimeoutMs = Number(opts.discoverTimeoutMs) || 300;
    this.onPairRequired = typeof opts.onPairRequired === 'function' ? opts.onPairRequired : null;
    this._liveStop = null;
  }

  pairRequiredError() {
    return new GmLanPairRequiredError();
  }

  async _load() {
    const [token, host, port, hintIp, hintPort] = await Promise.all([
      this.storage.getItem(STORAGE_KEY),
      this.storage.getItem(HOST_KEY),
      this.storage.getItem(PORT_KEY),
      this.storage.getItem(HINT_IP_KEY),
      this.storage.getItem(HINT_PORT_KEY),
    ]);
    return {
      token: String(token || '').trim(),
      host: String(host || '').trim(),
      port: parseInt(port, 10) || 8787,
      hintIp: String(hintIp || '').trim(),
      hintPort: parseInt(hintPort, 10) || 8787,
    };
  }

  async isPaired() {
    const s = await this._load();
    return !!(s.token && s.host);
  }

  /** Panel lan_register cevabı — yalnız IP/port, sır değil. */
  async setCloudHint(ip, port) {
    const h = String(ip || '').trim();
    if (!isLanIpv4(h)) return false;
    await this.storage.setItem(HINT_IP_KEY, h);
    await this.storage.setItem(HINT_PORT_KEY, String(parseInt(port, 10) || 8787));
    return true;
  }

  async authHeaders() {
    const s = await this._load();
    if (!s.token) throw this.pairRequiredError();
    return { 'X-GM-Device-Token': s.token };
  }

  async _probe(host, port, timeoutMs) {
    if (!this._fetch || !isLanIpv4(host)) return null;
    const p = parseInt(port, 10) || 8787;
    try {
      const res = await fetchWithTimeout(
        this._fetch,
        'http://' + host + ':' + p + '/v1/discover',
        { method: 'GET', headers: { Accept: 'application/json' } },
        timeoutMs || this.discoverTimeoutMs
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data && data.service === SERVICE_NAME) {
        return { host, port: p, version: data.version || '', pairing_required: !!data.pairing_required };
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  async _probeMany(hosts, port, timeoutMs, concurrency) {
    const list = (hosts || []).filter(isLanIpv4);
    const conc = Math.max(1, concurrency || 24);
    for (let i = 0; i < list.length; i += conc) {
      const batch = list.slice(i, i + conc);
      const found = await Promise.all(batch.map((h) => this._probe(h, port, timeoutMs)));
      const hit = found.find(Boolean);
      if (hit) return hit;
    }
    return null;
  }

  /**
   * 1) kayıtlı kasa  2) bulut IP ipucu  3) aynı /24 komşular (±16, ~300ms)
   */
  async discover(opts) {
    opts = opts || {};
    const s = await this._load();
    const port = parseInt(opts.port, 10) || s.port || s.hintPort || 8787;
    const timeoutMs = Number(opts.timeoutMs) || this.discoverTimeoutMs;
    const tried = {};
    const ordered = [];
    function push(ip) {
      if (!isLanIpv4(ip) || tried[ip]) return;
      tried[ip] = true;
      ordered.push(ip);
    }
    push(s.host);
    push(opts.host);
    push(s.hintIp);
    const extra = Array.isArray(opts.hintHosts) ? opts.hintHosts : [];
    extra.forEach(push);

    let hit = await this._probeMany(ordered, port, timeoutMs, 8);
    if (!hit && opts.scan !== false) {
      const base = ordered[0] || s.host || s.hintIp;
      if (isLanIpv4(base)) {
        hit = await this._probeMany(subnetNeighbors(base, opts.scanRadius || 16), port, timeoutMs, 24);
      }
    }
    if (!hit) return null;
    if (s.token) {
      await this.storage.setItem(HOST_KEY, hit.host);
      await this.storage.setItem(PORT_KEY, String(hit.port));
    }
    return hit;
  }

  async pairFromQr(qr, cihazAdi) {
    const parsed = parsePairUrl(qr);
    if (!parsed || !parsed.pin) throw new Error('qr_gecersiz');
    return this.pair({
      host: parsed.ip,
      port: parsed.port,
      pin: parsed.pin,
      cihazAdi: cihazAdi || this.cihazAdi,
    });
  }

  async pair({ host, port, pin, cihazAdi }) {
    if (!this._fetch) throw new Error('fetch_yok');
    let h = String(host || '').trim();
    const p = parseInt(port, 10) || 8787;
    const kod = String(pin || '').replace(/\D/g, '').slice(0, 6);
    if (kod.length !== 6) throw new Error('pair_eksik');
    if (!h) {
      const found = await this.discover({ port: p });
      h = found && found.host;
    }
    if (!h) throw new Error('pair_eksik');
    const res = await fetchWithTimeout(
      this._fetch,
      'http://' + h + ':' + p + '/v1/pair',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          pin: kod,
          cihaz_adi: String(cihazAdi || this.cihazAdi || 'Mobil').slice(0, 80),
        }),
      },
      8000
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.device_token) {
      const err = new Error(data.mesaj || data.error || 'pair_basarisiz');
      err.status = res.status;
      err.body = data;
      throw err;
    }
    await this.storage.setItem(STORAGE_KEY, data.device_token);
    await this.storage.setItem(HOST_KEY, data.lan_ip || h);
    await this.storage.setItem(PORT_KEY, String(data.lan_port || p));
    if (cihazAdi || this.cihazAdi) {
      await this.storage.setItem(DEVICE_NAME_KEY, String(cihazAdi || this.cihazAdi));
    }
    return data;
  }

  async clearPairing() {
    await this.storage.removeItem(STORAGE_KEY);
    await this.storage.removeItem(HOST_KEY);
    await this.storage.removeItem(PORT_KEY);
  }

  async _notifyPairRequired() {
    const err = this.pairRequiredError();
    if (this.onPairRequired) {
      try {
        this.onPairRequired(err);
      } catch (_) {
        /* ignore */
      }
    }
    throw err;
  }

  async request(path, init) {
    if (!this._fetch) throw new Error('fetch_yok');
    const s = await this._load();
    if (!s.token || !s.host) return this._notifyPairRequired();
    const url = 'http://' + s.host + ':' + s.port + (path.charAt(0) === '/' ? path : '/' + path);
    const headers = Object.assign(
      { 'Content-Type': 'application/json; charset=utf-8' },
      (init && init.headers) || {},
      await this.authHeaders()
    );
    let res;
    try {
      res = await this._fetch(url, Object.assign({}, init || {}, { headers }));
    } catch (e) {
      const err = new Error('lan_ulasilamadi');
      err.cause = e;
      err.network = true;
      throw err;
    }
    if (res.status === 401) {
      await this.clearPairing();
      return this._notifyPairRequired();
    }
    return res;
  }

  async print(job) {
    const body = Object.assign({}, job || {});
    delete body.yazici_ip;
    delete body.yazici_adi;
    delete body.win32_printer;
    const res = await this.request('/v1/print', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return res.json();
  }

  async bootstrap() {
    const res = await this.request('/v1/offline-bootstrap', { method: 'GET' });
    return res.json();
  }

  async wake() {
    const res = await this.request('/v1/wake', { method: 'POST', body: '{}' });
    return res.json();
  }

  /**
   * LAN birincil. 401 eşleşme ister (buluta düşmez). Ağ yoksa cloudFn — yavaş yedek.
   */
  async withFallback(lanFn, cloudFn) {
    try {
      if (await this.isPaired()) {
        const result = await lanFn();
        return { via: 'lan', delayed: false, result: result };
      }
    } catch (e) {
      if (e && (e.pairing_required || e.status === 401)) throw e;
    }
    if (typeof cloudFn !== 'function') {
      const err = new Error('lan_yok_bulut_yok');
      err.delayed = true;
      throw err;
    }
    const result = await cloudFn();
    return { via: 'cloud', delayed: true, result: result };
  }

  async printOrCloud(job, cloudFn) {
    return this.withFallback(() => this.print(job), cloudFn);
  }

  async wsUrl() {
    const s = await this._load();
    if (!s.token || !s.host) throw this.pairRequiredError();
    return 'ws://' + s.host + ':' + s.port + '/ws';
  }

  /**
   * Canlı masa/mutfak. 4401 → eşleşme. Kopunca onStatus({ via:'cloud', delayed:true }).
   * @returns {function} stop
   */
  connectLive(opts) {
    opts = opts || {};
    const WS = opts.WebSocketImpl || this._WS;
    const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null;
    const onStatus = typeof opts.onStatus === 'function' ? opts.onStatus : null;
    if (!WS) throw new Error('websocket_yok');
    if (this._liveStop) this._liveStop();
    let stopped = false;
    let socket = null;
    const self = this;

    async function loop() {
      let backoff = 400;
      while (!stopped) {
        try {
          if (!(await self.isPaired())) {
            if (onStatus) onStatus({ connected: false, via: 'none', pairing_required: true, delayed: true });
            await self._notifyPairRequired();
          }
          const s = await self._load();
          const url = await self.wsUrl();
          const ws = new WS(url);
          socket = ws;
          let liveEnded = null;
          await new Promise((resolve, reject) => {
            const t = setTimeout(() => reject(new Error('ws_timeout')), 8000);
            ws.onopen = function () {
              try {
                ws.send(JSON.stringify({ type: 'auth', device_token: s.token }));
              } catch (_) {
                /* ignore */
              }
            };
            ws.onmessage = function (ev) {
              let msg = null;
              try {
                msg = JSON.parse(String(ev && ev.data != null ? ev.data : ev));
              } catch (_) {
                return;
              }
              if (!msg || typeof msg !== 'object') return;
              if (msg.type === 'hello') {
                clearTimeout(t);
                resolve();
                return;
              }
              if (msg.type === 'ping' || msg.type === 'auth_required') return;
              if (onEvent) onEvent(msg);
            };
            ws.onerror = function () {
              clearTimeout(t);
              reject(new Error('ws_error'));
            };
            ws.onclose = function (ev) {
              const code = ev && ev.code;
              if (code === 4401) {
                self.clearPairing().then(function () {
                  if (onStatus) onStatus({ connected: false, via: 'none', pairing_required: true });
                  if (self.onPairRequired) self.onPairRequired(self.pairRequiredError());
                });
              }
              clearTimeout(t);
              if (liveEnded) liveEnded();
              else {
                const err = new Error(code === 4401 ? 'ws_auth' : 'ws_closed');
                if (code === 4401) err.pairing_required = true;
                reject(err);
              }
            };
          });
          backoff = 400;
          if (onStatus) onStatus({ connected: true, via: 'lan', delayed: false });
          await new Promise((resolve) => {
            liveEnded = resolve;
            if (!ws || ws.readyState === 3) resolve();
          });
        } catch (e) {
          if (e && (e.pairing_required || e.status === 401)) {
            if (onStatus) onStatus({ connected: false, via: 'none', pairing_required: true, delayed: true });
            return;
          }
          if (onStatus) onStatus({ connected: false, via: 'cloud', delayed: true, error: String(e && e.message ? e.message : e) });
        }
        if (stopped) return;
        await sleep(backoff);
        backoff = Math.min(8000, Math.floor(backoff * 1.6));
      }
    }

    loop().catch(() => {});
    this._liveStop = function stop() {
      stopped = true;
      try {
        if (socket) socket.close();
      } catch (_) {
        /* ignore */
      }
      socket = null;
    };
    return this._liveStop;
  }
}

const api = {
  GmLanMobileClient,
  GmLanPairRequiredError,
  createMemoryLanStorage,
  wrapKvStorage,
  parsePairUrl,
  STORAGE_KEY,
  PAIR_MSG,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof globalThis !== 'undefined') {
  globalThis.GmLan = api;
}
