'use strict';

const WebSocket = require('ws');
const { appendMutfakAuthQuery, mutfakAuthHeaders, postJson } = require('./http');
const { websocketTlsOptions } = require('../net/tls-policy');
const { openWebSocket, isWsHttpParseError } = require('../net/ws-handshake-gate');

function appendIslemParam(apiUrl, islem) {
  const base = String(apiUrl || '').trim();
  if (!base) return '';
  const u = new URL(base);
  u.searchParams.set('islem', islem);
  return u.toString();
}

async function fetchWsConfig(apiUrl, token, timeoutMs = 12000) {
  if (!apiUrl || !token) return { enabled: false, reason: 'missing_url_or_token' };
  try {
    const data = await postJson(apiUrl, token, { islem: 'ws_config' }, timeoutMs);
    return data && typeof data === 'object' ? data : { enabled: false, reason: 'bad_json' };
  } catch (e) {
    return { enabled: false, reason: String(e.status ? `http_${e.status}` : e.message), body: e.body };
  }
}

class WsPrintBridge {
  constructor() {
    this._printPending = false;
    this._connected = false;
    this._forceWake = false;
    this._stop = false;
    this._failCount = 0;
    this._ws = null;
    this._timer = null;
    this._pingInterval = null;
    this._lastRxAt = 0;
    this._openWaiters = [];
  }

  waitUntilOpen(timeoutMs) {
    if (this._connected) {
      const p = Promise.resolve(true);
      p.cancel = function () {};
      return p;
    }
    let timer;
    let done;
    const p = new Promise((resolve) => {
      timer = setTimeout(() => {
        this._openWaiters = this._openWaiters.filter((w) => w !== done);
        resolve(false);
      }, Math.max(50, Number(timeoutMs) || 0));
      done = () => {
        clearTimeout(timer);
        resolve(true);
      };
      this._openWaiters.push(done);
    });
    const self = this;
    p.cancel = function () {
      clearTimeout(timer);
      self._openWaiters = self._openWaiters.filter((w) => w !== done);
    };
    return p;
  }

  _flushOpenWaiters() {
    const list = this._openWaiters;
    this._openWaiters = [];
    for (let i = 0; i < list.length; i++) {
      try {
        list[i]();
      } catch (_) {
        /* ignore */
      }
    }
  }

  static async start(apiUrl, ajanToken, logFn, logLevel = 1, maxFailBeforeWake = 5) {
    const cfg = await fetchWsConfig(apiUrl, ajanToken);
    if (!cfg.enabled || !cfg.ws_url || !cfg.token) {
      logFn(logLevel, 'info', 'ws_disabled', { reason: cfg.reason || 'config' });
      return null;
    }
    const bridge = new WsPrintBridge();
    bridge._run(String(cfg.ws_url), String(cfg.token), logFn, logLevel, maxFailBeforeWake);
    logFn(logLevel, 'info', 'ws_thread_started', { ws_url: String(cfg.ws_url).split('?')[0] });
    return bridge;
  }

  isConnected() {
    return this._connected;
  }

  /** Longpoll/wake yalnız WS kapalıyken (veya ardışık kopma eşiği aşıldıysa reconnect sırasında) */
  useWakeFallback() {
    if (this._connected) return false;
    return this._forceWake || !this._connected;
  }

  consumePrintSignal() {
    if (this._printPending) {
      this._printPending = false;
      return true;
    }
    return false;
  }

  waitOrSleep(timeoutSec) {
    if (this.useWakeFallback()) return Promise.resolve(false);
    return new Promise((resolve) => {
      if (this._printPending) return resolve(true);
      this._timer = setTimeout(() => resolve(this.consumePrintSignal()), Math.max(50, timeoutSec * 1000));
    });
  }

  stop() {
    this._stop = true;
    if (this._timer) clearTimeout(this._timer);
    if (this._pingInterval) clearInterval(this._pingInterval);
    if (this._ws) {
      try {
        this._ws.terminate();
      } catch (_) {
        /* ignore */
      }
    }
  }

  _run(wsUrl, wsToken, logFn, logLevel, maxFailBeforeWake) {
    let reconnectMs = 250;
    let gen = 0;
    const dropSocket = (sock) => {
      if (!sock) return;
      try {
        sock.removeAllListeners();
      } catch (_) {
        /* ignore */
      }
      try {
        sock.terminate();
      } catch (_) {
        /* ignore */
      }
    };
    const connect = () => {
      if (this._stop) return;
      if (this._pingInterval) clearInterval(this._pingInterval);
      dropSocket(this._ws);
      this._ws = null;
      const myGen = ++gen;
      const full = wsUrl + (wsUrl.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(wsToken);
      openWebSocket(full, websocketTlsOptions(full), (ws) => {
        if (this._stop || myGen !== gen) {
          try {
            ws.terminate();
          } catch (_) {
            /* ignore */
          }
          return;
        }
        this._ws = ws;
        let lastErr = '';

      ws.on('open', () => {
        if (myGen !== gen) return;
        this._failCount = 0;
        this._connected = true;
        this._forceWake = false;
        reconnectMs = 500;
        this._lastRxAt = Date.now();
        logFn(logLevel, 'info', 'ws_connected', {});
        this._flushOpenWaiters();

        // Apache protokol pong'u düşürebilir — canlılık JSON ping + lastRx
        this._pingInterval = setInterval(() => {
          if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return;
          if (Date.now() - this._lastRxAt > 45000) {
            logFn(logLevel, 'warn', 'ws_stale_terminate', {});
            try {
              this._ws.terminate();
            } catch (_) {}
            return;
          }
          try {
            this._ws.ping();
          } catch (_) {}
        }, 12000);
      });

      ws.on('pong', () => {
        this._lastRxAt = Date.now();
      });

      ws.on('message', (message) => {
        this._lastRxAt = Date.now();
        try {
          const data = JSON.parse(String(message));
          if (data && data.type === 'ping') return;
          if (data && data.mutfak_print) {
            this._printPending = true;
            logFn(logLevel, 'debug', 'ws_mutfak_print', {});
          } else if (data && typeof data === 'object') {
            const t = String(data.type || data.event || data.kind || '').toLowerCase();
            if (
              t === 'print' ||
              t === 'mutfak_print' ||
              t === 'job' ||
              t === 'kuyruk' ||
              t === 'wake' ||
              data.job ||
              data.kuyruk ||
              data.print
            ) {
              this._printPending = true;
              logFn(logLevel, 'debug', 'ws_print_signal', { type: t || 'flag' });
            }
          }
        } catch (_) {
          /* ignore */
        }
      });

      ws.on('error', (err) => {
        if (myGen !== gen) return;
        lastErr = String(err?.message || err);
        if (!isWsHttpParseError(lastErr)) {
          logFn(logLevel, 'warn', 'ws_error', { err: lastErr });
        }
      });

      ws.on('close', (code, reason) => {
        if (myGen !== gen) return;
        if (this._pingInterval) clearInterval(this._pingInterval);
        this._connected = false;
        if (isWsHttpParseError(lastErr)) {
          if (!this._stop) setTimeout(connect, 50);
          return;
        }
        this._failCount += 1;
        logFn(logLevel, 'warn', 'ws_closed', { code, reason: String(reason || ''), fail_count: this._failCount });

        // Geçici kopmalarda hemen longpoll'a düşme — birkaç reconnect dene
        if (this._failCount >= Math.max(5, maxFailBeforeWake)) {
          this._forceWake = true;
          logFn(logLevel, 'warn', 'ws_fallback_wake', { fail_count: this._failCount });
        }

        if (!this._stop) {
          setTimeout(connect, reconnectMs);
          reconnectMs = Math.min(5000, reconnectMs * 1.5);
        }
      });
      });
    };
    connect();
  }
}

module.exports = { WsPrintBridge, fetchWsConfig };
