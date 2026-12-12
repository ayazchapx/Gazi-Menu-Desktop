'use strict';

const WebSocket = require('ws');
const { postJson } = require('../agent/http');
const { websocketTlsOptions } = require('../net/tls-policy');
const { openWebSocket, isWsHttpParseError } = require('../net/ws-handshake-gate');

class OkcWsBridge {
  constructor() {
    this._pending = false;
    this._connected = false;
    this._forceWake = false;
    this._stop = false;
    this._failCount = 0;
    this._ws = null;
    this._timer = null;
    this._pingInterval = null;
    this._lastRxAt = 0;
  }

  static async start(apiUrl, token, logFn) {
    try {
      const cfg = await postJson(apiUrl, token, { islem: 'ws_config' }, 12000);
      if (!cfg.enabled || !cfg.ws_url || !cfg.token) {
        logFn('info', 'okc_ws_disabled', { reason: cfg.reason || 'config' });
        return null;
      }
      const bridge = new OkcWsBridge();
      bridge._run(String(cfg.ws_url), String(cfg.token), logFn);
      return bridge;
    } catch (e) {
      logFn('warn', 'okc_ws_config_fail', { err: String(e.message || e) });
      return null;
    }
  }

  isConnected() {
    return this._connected;
  }

  useWakeFallback() {
    if (this._connected) return false;
    return this._forceWake || !this._connected;
  }

  consumeSignal() {
    if (this._pending) {
      this._pending = false;
      return true;
    }
    return false;
  }

  waitOrSleep(timeoutSec) {
    if (this.useWakeFallback()) return Promise.resolve(false);
    return new Promise((resolve) => {
      if (this._pending) return resolve(true);
      this._timer = setTimeout(() => resolve(this.consumeSignal()), Math.max(50, timeoutSec * 1000));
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

  _run(wsUrl, wsToken, logFn) {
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
        logFn('info', 'okc_ws_connected', {});

        this._pingInterval = setInterval(() => {
          if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return;
          if (Date.now() - this._lastRxAt > 45000) {
            logFn('warn', 'okc_ws_stale_terminate', {});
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
          if (data && (data.okc_fis || data.mutfak_print)) {
            this._pending = true;
            logFn('debug', 'okc_ws_signal', {});
          } else if (data && typeof data === 'object') {
            const t = String(data.type || data.event || data.kind || '').toLowerCase();
            if (t === 'okc' || t === 'okc_fis' || t === 'fis' || t === 'job' || t === 'wake' || data.job || data.kuyruk) {
              this._pending = true;
              logFn('debug', 'okc_ws_signal', { type: t || 'flag' });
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
          logFn('warn', 'okc_ws_error', { err: lastErr });
        }
      });

      ws.on('close', () => {
        if (myGen !== gen) return;
        if (this._pingInterval) clearInterval(this._pingInterval);
        this._connected = false;
        if (isWsHttpParseError(lastErr)) {
          if (!this._stop) setTimeout(connect, 50);
          return;
        }
        this._failCount += 1;
        if (this._failCount >= 5) this._forceWake = true;
        if (!this._stop) {
          setTimeout(connect, reconnectMs);
          reconnectMs = Math.min(4000, Math.round(reconnectMs * 1.4));
        }
      });
      });
    };
    connect();
  }
}

module.exports = { OkcWsBridge };
