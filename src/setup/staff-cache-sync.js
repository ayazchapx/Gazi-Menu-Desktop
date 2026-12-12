'use strict';

/**
 * İnternet varken panelden personel hash listesini çeker (LAN yedek giriş).
 */

const fs = require('fs');
const yaml = require('js-yaml');
const { getConfigPath } = require('./paths');

function loadYamlConfig(configPath) {
  if (!configPath || !fs.existsSync(configPath)) return {};
  try {
    const cfg = yaml.load(fs.readFileSync(configPath, 'utf8'));
    return cfg && typeof cfg === 'object' ? cfg : {};
  } catch (_) {
    return {};
  }
}

function panelBaseFromCfg(cfg) {
  const explicit = String(cfg.panel_base_url || '').trim().replace(/\/+$/, '');
  if (explicit) return explicit;
  const api = String(cfg.api_url || '').trim();
  try {
    if (api) return new URL(api).origin;
  } catch (_) {
    /* ignore */
  }
  return 'https://gazimenu.com.tr';
}

function kurulumUrls(base) {
  const root = String(base || '').replace(/\/+$/, '');
  return [`${root}/panel/api/desktop_kurulum.php`, `${root}/panel/app/pages/api/desktop_kurulum.php`];
}

async function postKurulum(url, payload) {
  const { fetchJson } = require('../agent/http');
  return fetchJson(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json; charset=utf-8',
      'X-GaziMenu-Client': 'lan-staff-cache',
    },
    body: JSON.stringify(payload),
    timeoutMs: 20000,
  });
}

async function fetchStaffCachePayload(cfg) {
  const base = panelBaseFromCfg(cfg);
  const urls = kurulumUrls(base);
  const token = String(cfg.token || '').trim();
  const login = cfg.panel_login && typeof cfg.panel_login === 'object' ? cfg.panel_login : {};
  const attempts = [];
  const kadi = String(login.kullanici_adi || '').trim();
  const sifre = String(login.sifre || '');
  if (kadi && sifre) {
    attempts.push({ kullanici_adi: kadi, sifre, islem: 'lan_staff_cache' });
  }
  if (!attempts.length) {
    return { ok: false, reason: token ? 'staff_cache_requires_password' : 'no_credentials' };
  }

  let lastErr = 'kurulum_yok';
  for (const body of attempts) {
    for (const url of urls) {
      try {
        const data = await postKurulum(url, body);
        if (data && data.status === 'needs_2fa') {
          lastErr = 'needs_2fa';
          continue;
        }
        if (data && data.status === 'ok' && Array.isArray(data.users)) {
          return { ok: true, data };
        }
        lastErr = (data && data.mesaj) || 'bos';
      } catch (e) {
        lastErr = String(e.message || e);
      }
    }
  }
  return { ok: false, reason: lastErr };
}

/**
 * @param {string} userData
 * @param {{ lanHub?: { store?: { putStaffCache?: Function } } | null }} deps
 */
async function syncStaffCacheFromPanel(userData, deps = {}) {
  const { lanHub } = deps;
  if (!lanHub || !lanHub.store || typeof lanHub.store.putStaffCache !== 'function') {
    return { ok: false, reason: 'no_store' };
  }
  const cfg = loadYamlConfig(getConfigPath(userData));
  const fetched = await fetchStaffCachePayload(cfg);
  if (!fetched.ok) return fetched;
  try {
    const saved = lanHub.store.putStaffCache(fetched.data);
    return { ok: true, user_count: saved.user_count, saved_at: saved.saved_at };
  } catch (e) {
    return { ok: false, reason: 'disk_write', error: String(e.message || e) };
  }
}

module.exports = {
  syncStaffCacheFromPanel,
  fetchStaffCachePayload,
  panelBaseFromCfg,
};
