'use strict';

const { detectLanIp, listLanCandidates } = require('./lan-ip');
const { postJson, getJson, fetchText } = require('../agent/http');

async function probeCloudOnline(apiUrl, token, timeoutMs = 6000) {
  if (!apiUrl || !token) return false;
  try {
    const u = `${apiUrl}${apiUrl.includes('?') ? '&' : '?'}islem=metrik`;
    await getJson(u, token, timeoutMs);
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * PC LAN IP + port bilgisini buluta kaydeder.
 * mutfak_ajan.php?islem=lan_register (POST JSON)
 * Yalnız adres defteri: lan_token / cihaz sırrı gönderilmez.
 */
async function registerLanEndpoint({ apiUrl, token, cihazKimligi, lanIp, lanPort, version, online }) {
  if (!apiUrl || !token || !lanIp) {
    return { ok: false, reason: 'missing' };
  }
  const payload = {
    islem: 'lan_register',
    cihaz_kimligi: cihazKimligi || '',
    lan_ip: lanIp,
    lan_port: Number(lanPort) || 8787,
    lan_base_url: `http://${lanIp}:${Number(lanPort) || 8787}`,
    versiyon: version || '',
    online: online !== false,
  };
  try {
    const res = await postJson(apiUrl, token, payload, 15000);
    return { ok: res?.status === 'ok', res };
  } catch (e) {
    return { ok: false, reason: String(e.message || e) };
  }
}

async function flushOutboxItem(item, { apiUrl, token, panelBaseUrl }) {
  const kind = String(item.kind || item.type || '').toLowerCase();
  if (kind === 'http_relay' || kind === 'outbox_relay') {
    const method = String(item.method || 'POST').toUpperCase();
    const url = String(item.url || '').trim();
    if (!url) throw new Error('relay_url_bos');
    const headers = { ...(item.headers || {}) };
    if (token && !headers.Authorization && !headers['X-GM-Api-Key']) {
      headers.Authorization = `Bearer ${token}`;
    }
    const body =
      item.body == null
        ? undefined
        : typeof item.body === 'string'
          ? item.body
          : JSON.stringify(item.body);
    if (body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
    }
    const { res, text } = await fetchText(url, {
      method,
      headers,
      body,
      timeoutMs: Number(item.timeout_ms) || 45000,
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      err.body = text.slice(0, 800);
      throw err;
    }
    return { ok: true, status: res.status };
  }

  if (kind === 'print_ack' && apiUrl && token && item.kuyruk_id) {
    const fields = { islem: 'tamam', kuyruk_id: String(item.kuyruk_id) };
    const body = new URLSearchParams(fields).toString();
    const { postForm } = require('../agent/http');
    await postForm(apiUrl, token, fields);
    return { ok: true };
  }

  if (kind === 'panel_form' && panelBaseUrl) {
    const path = String(item.path || '').replace(/^\//, '');
    const url = `${String(panelBaseUrl).replace(/\/$/, '')}/${path}`;
    const body =
      typeof item.body === 'string'
        ? item.body
        : new URLSearchParams(item.body || {}).toString();
    const { res, text } = await fetchText(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Accept: 'application/json, text/plain, */*',
        ...(item.headers || {}),
      },
      body,
      timeoutMs: 45000,
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      err.body = text.slice(0, 800);
      throw err;
    }
    return { ok: true, status: res.status };
  }

  throw new Error(`bilinmeyen_outbox_kind:${kind || 'bos'}`);
}

async function syncOutbox(store, ctx) {
  const pending = store.pendingOutbox(25);
  let ok = 0;
  let fail = 0;
  for (const item of pending) {
    try {
      await flushOutboxItem(item, ctx);
      store.removeOutbox(item.id);
      ok += 1;
    } catch (e) {
      fail += 1;
      const attempts = (item.attempts || 0) + 1;
      store.updateOutbox(item.id, {
        status: attempts >= 40 ? 'dead' : 'retry',
        attempts,
        last_error: String(e.message || e).slice(0, 240),
      });
    }
  }
  return { ok, fail, pending: pending.length };
}

function resolveLanSnapshot(preferredIp, port) {
  const lanIp = detectLanIp(preferredIp);
  const lanPort = Number(port) || 8787;
  return {
    lan_ip: lanIp,
    lan_port: lanPort,
    lan_base_url: lanIp ? `http://${lanIp}:${lanPort}` : '',
    candidates: listLanCandidates().slice(0, 6),
  };
}

module.exports = {
  probeCloudOnline,
  registerLanEndpoint,
  flushOutboxItem,
  syncOutbox,
  resolveLanSnapshot,
};
