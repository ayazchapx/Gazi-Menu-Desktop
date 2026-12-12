'use strict';

/**
 * İnternet varken masaları / ürünleri / bekleyen siparişleri panel API'den çekip
 * C:\Program Files\GaziMenu\data\offline\bootstrap.json dosyasına yazar.
 * Tarayıcı oturumuna veya IndexedDB'ye güvenmez — Electron main process.
 */

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { getJson } = require('../agent/http');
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

/**
 * @param {string} userData
 * @param {{ offlineDisk: import('./offline-disk').OfflineDiskCache, lanHub?: { store?: { putOfflineBootstrap?: Function } } | null }} deps
 */
async function syncOfflineBootstrapFromPanel(userData, deps = {}) {
  const { offlineDisk, lanHub } = deps;
  if (!offlineDisk || typeof offlineDisk.save !== 'function') {
    return { ok: false, reason: 'no_disk' };
  }

  const cfg = loadYamlConfig(getConfigPath(userData));
  const apiUrl = String(cfg.api_url || '').trim();
  const token = String(cfg.token || '').trim();
  if (!apiUrl || !token) {
    return { ok: false, reason: 'no_credentials' };
  }

  const sep = apiUrl.includes('?') ? '&' : '?';
  const url = `${apiUrl}${sep}islem=offline_bootstrap`;

  let data;
  try {
    data = await getJson(url, token, 45000);
  } catch (e) {
    return { ok: false, reason: 'network', error: String(e.message || e) };
  }

  const boot = data && data.bootstrap && typeof data.bootstrap === 'object' ? data.bootstrap : null;
  if (!boot || boot.ok !== true || !Array.isArray(boot.masalar) || !boot.masalar.length) {
    return {
      ok: false,
      reason: 'empty',
      status: data && data.status,
      mesaj: data && data.mesaj,
    };
  }

  boot.source = 'mutfak_ajan_offline_bootstrap';
  boot.synced_at = new Date().toISOString();

  let saved;
  try {
    saved = offlineDisk.save(boot);
  } catch (e) {
    return { ok: false, reason: 'disk_write', error: String(e.message || e) };
  }

  // Ürün görsellerini klasöre indir + thumbnail üret (arka plan)
  try {
    const { prefetchFromBootstrap } = require('./media-cache');
    setImmediate(() => {
      prefetchFromBootstrap(boot).catch((err) => {
        console.error('[GaziMenu] media prefetch:', err && err.message ? err.message : err);
      });
    });
  } catch (_) {
    /* ignore */
  }

  if (lanHub && lanHub.store && typeof lanHub.store.putOfflineBootstrap === 'function') {
    try {
      lanHub.store.putOfflineBootstrap(boot);
    } catch (_) {
      /* ignore */
    }
  }

  return {
    ok: true,
    masa_count: saved.masa_count,
    urun_count: saved.urun_count,
    path: saved.path,
    bekleyen: Array.isArray(boot.bekleyen_musteri_siparisler)
      ? boot.bekleyen_musteri_siparisler.length
      : 0,
  };
}

module.exports = { syncOfflineBootstrapFromPanel };
