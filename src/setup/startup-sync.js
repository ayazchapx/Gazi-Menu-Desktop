'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { getJson, postJson } = require('../agent/http');
const {
  getConfigPath,
  getStatePath,
  getGaziRoot,
  getDisplayConfigPath,
} = require('./paths');
const { addGmTidToUrl, resolveTerminalId } = require('./kiosk');
const { flattenOkcCihaz, extractOkcCihazFromSync, mergeOkcCihazLocalRemote, scoreCihaz, isStrippedBekoWireSnapshot } = require('../okc-agent/okc-cihaz-normalize');

const SYNC_REV_FILE = '.gm_desktop_sync_rev';

function loadYamlConfig(configPath) {
  if (!configPath || !fs.existsSync(configPath)) return {};
  try {
    const cfg = yaml.load(fs.readFileSync(configPath, 'utf8'));
    return cfg && typeof cfg === 'object' ? cfg : {};
  } catch (_) {
    return {};
  }
}

function saveYamlConfig(configPath, cfg) {
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, yaml.dump(cfg, { lineWidth: 120 }), 'utf8');
}

function mergeConfigFromSync(existing, remote) {
  if (!remote || typeof remote !== 'object') return { cfg: existing, changed: false };
  const cfg = { ...existing };
  let changed = false;

  const setKey = (key, val) => {
    if (val === undefined || val === null || val === '') return;
    if (cfg[key] !== val) {
      cfg[key] = val;
      changed = true;
    }
  };

  setKey('api_url', remote.api_url);
  setKey('token', remote.token);

  if (remote.okc && typeof remote.okc === 'object') {
    const prev = cfg.okc && typeof cfg.okc === 'object' ? cfg.okc : {};
    const next = {
      ...prev,
      enabled: remote.okc.enabled !== false,
      api_url: remote.okc.api_url || prev.api_url,
      token: remote.okc.token || prev.token,
      poll_sec: remote.okc.poll_sec ?? prev.poll_sec ?? 2,
      ws: remote.okc.ws !== false,
      wake: remote.okc.wake !== false,
    };
    if (remote.okc.marka) next.marka = String(remote.okc.marka).toLowerCase();
    if (remote.okc.cihaz && typeof remote.okc.cihaz === 'object') {
      next.cihaz = mergeOkcCihazLocalRemote(prev.cihaz || {}, remote.okc.cihaz);
    } else if (remote.okc.connection_type || remote.okc.client_id) {
      next.cihaz = mergeOkcCihazLocalRemote(prev.cihaz || {}, remote.okc);
    }
    const prevJson = JSON.stringify(prev);
    const nextJson = JSON.stringify(next);
    if (prevJson !== nextJson) {
      cfg.okc = next;
      changed = true;
    }
  }

  // Panel okc_entegrasyon_json / desktop_sync.okc_cihaz → config.yaml okc.cihaz
  // Kaynak panel: iç içe `cihaz` nesnesi ve tüm skaler alanlar kopyalanır.
  const remoteCihaz = extractOkcCihazFromSync(remote) || remote.okc_cihaz || null;
  if (remoteCihaz && typeof remoteCihaz === 'object') {
    const prev = cfg.okc && typeof cfg.okc === 'object' ? cfg.okc : {};
    const next = { ...prev };
    const flat = flattenOkcCihaz(remoteCihaz);
    const m = String(flat.marka || remoteCihaz.marka || '').toLowerCase().trim();
    if (m) next.marka = m;
    const cihazPrev = prev.cihaz && typeof prev.cihaz === 'object' ? prev.cihaz : {};
    next.cihaz = mergeOkcCihazLocalRemote(cihazPrev, remoteCihaz);
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      cfg.okc = next;
      changed = true;
    }
  }

  return { cfg, changed };
}

function updateDisplayConfigLinks(gaziRoot, links) {
  const cfgPath = getDisplayConfigPath(gaziRoot);
  if (!fs.existsSync(cfgPath) || !links) return false;

  let cfg;
  try {
    cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  } catch (_) {
    return false;
  }

  const tid = resolveTerminalId(cfgPath);
  if (!cfg.terminalId) cfg.terminalId = tid;

  let changed = false;

  if (links.otologin) {
    const menuUrl = addGmTidToUrl(links.otologin, cfg.terminalId || tid);
    if (menuUrl && menuUrl !== cfg.menuUrl) {
      cfg.menuUrl = menuUrl;
      changed = true;
    }
  }

  for (const w of cfg.windows || []) {
    const sub = String(w.profileSubdir || '');
    if (sub.startsWith('ekran2-')) {
      const localUrl = 'gm-ui://app/musteri-ekran.html';
      if (w.url !== localUrl || w.local !== true) {
        w.url = localUrl;
        w.local = true;
        changed = true;
      }
      continue;
    }
    let newBase = '';
    if (sub === 'kiosk-pos' && links.otologin) newBase = links.otologin;
    else if (sub.startsWith('boarding-') && links.boarding) newBase = links.boarding;
    else continue;

    const nu = addGmTidToUrl(newBase, cfg.terminalId || tid);
    if (nu && nu !== w.url) {
      w.url = nu;
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf8');
  }
  return changed;
}

function updateSetupStateLinks(userData, links, panelBase) {
  const statePath = getStatePath(userData);
  if (!fs.existsSync(statePath) || !links) return false;

  let state;
  try {
    state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  } catch (_) {
    return false;
  }

  let changed = false;
  state.displayLinks = state.displayLinks || {};
  for (const k of ['otologin', 'ekran2', 'boarding']) {
    if (links[k] && state.displayLinks[k] !== links[k]) {
      state.displayLinks[k] = links[k];
      changed = true;
    }
  }
  if (panelBase && state.panelBaseUrl !== panelBase) {
    state.panelBaseUrl = panelBase;
    changed = true;
  }
  if (changed) {
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8');
  }
  return changed;
}

function readSyncRevFile(userData) {
  const base = path.basename(userData).toLowerCase() === 'data' ? userData : path.join(userData, 'data');
  const p = path.join(base, SYNC_REV_FILE);
  try {
    return fs.readFileSync(p, 'utf8').trim();
  } catch (_) {
    return '';
  }
}

function writeSyncRevFile(userData, rev) {
  const dir = path.basename(userData).toLowerCase() === 'data' ? userData : path.join(userData, 'data');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, SYNC_REV_FILE), String(rev || ''), 'utf8');
}

/**
 * Açılışta panelden config + link + sürüm bilgisi çeker.
 * @returns {Promise<{ok:boolean,configChanged:boolean,linksChanged:boolean,updateAvailable:boolean,sync:any}>}
 */
async function syncDesktopFromPanel(userData, opts = {}) {
  const localVersion = String(opts.appVersion || '0');
  const configPath = getConfigPath(userData);
  const cfg = loadYamlConfig(configPath);
  const apiUrl = String(cfg.api_url || '').trim();
  const token = String(cfg.token || '').trim();

  if (!apiUrl || !token) {
    return { ok: false, configChanged: false, linksChanged: false, updateAvailable: false, reason: 'no_config' };
  }

  const syncUrl = `${apiUrl}${apiUrl.includes('?') ? '&' : '?'}islem=desktop_sync`;
  let data;
  try {
    data = await getJson(syncUrl, token, 25000);
  } catch (e) {
    return { ok: false, configChanged: false, linksChanged: false, updateAvailable: false, reason: String(e.message || e) };
  }

  if (!data || data.status !== 'ok') {
    return { ok: false, configChanged: false, linksChanged: false, updateAvailable: false, reason: 'bad_response' };
  }

  const bundleRev = String(data.app?.bundle_rev || data.sync_at || '');
  const prevRev = readSyncRevFile(userData);
  const revChanged = bundleRev !== '' && bundleRev !== prevRev;

  const remoteSync = { ...(data.config || {}) };
  if (data.okc_cihaz) remoteSync.okc_cihaz = data.okc_cihaz;
  if (data.okc_entegrasyon) remoteSync.okc_entegrasyon = data.okc_entegrasyon;
  if (data.okc_entegrasyon_json) remoteSync.okc_entegrasyon_json = data.okc_entegrasyon_json;
  if (data.okc) remoteSync.okc = data.okc;
  const { cfg: merged, changed: configChanged } = mergeConfigFromSync(cfg, remoteSync);
  if (configChanged) {
    saveYamlConfig(configPath, merged);
  }

  const gaziRoot = getGaziRoot(userData);
  const linksChanged =
    updateDisplayConfigLinks(gaziRoot, data.links) ||
    updateSetupStateLinks(userData, data.links, data.panel_base_url);

  if (bundleRev) {
    writeSyncRevFile(userData, bundleRev);
  }

  const serverVersion = String(data.app?.version || '');
  const updateAvailable =
    serverVersion !== '' &&
    serverVersion !== localVersion &&
    compareVersions(serverVersion, localVersion) > 0;

  if (updateAvailable) {
    console.error(
      `[startup-sync] Yeni surum: ${serverVersion} (kurulu: ${localVersion}) — ${data.app?.download_url || ''}`
    );
  }

  return {
    ok: true,
    configChanged,
    linksChanged,
    updateAvailable,
    revChanged,
    sync: data,
  };
}

/** 2026.07.13w > 2026.07.13u — sayısal + harf son ek */
function compareVersions(a, b) {
  const pa = String(a).split(/[.-]/);
  const pb = String(b).split(/[.-]/);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const sa = String(pa[i] || '');
    const sb = String(pb[i] || '');
    const ma = sa.match(/^(\d+)([a-zA-Z]*)$/);
    const mb = sb.match(/^(\d+)([a-zA-Z]*)$/);
    const na = ma ? parseInt(ma[1], 10) : parseInt(sa, 10) || 0;
    const nb = mb ? parseInt(mb[1], 10) : parseInt(sb, 10) || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
    const la = (ma && ma[2] ? ma[2] : '').toLowerCase();
    const lb = (mb && mb[2] ? mb[2] : '').toLowerCase();
    if (la > lb) return 1;
    if (la < lb) return -1;
  }
  return 0;
}

async function refreshDesktopConfigFromPanel(configPath) {
  const cfg = loadYamlConfig(configPath);
  const apiUrl = String(cfg.api_url || '').trim();
  const token = String(cfg.token || '').trim();
  if (!apiUrl || !token) {
    return { ok: false, reason: 'no_config' };
  }
  const syncUrl = `${apiUrl}${apiUrl.includes('?') ? '&' : '?'}islem=desktop_sync`;
  let data;
  try {
    data = await getJson(syncUrl, token, 25000);
  } catch (e) {
    return { ok: false, reason: String(e.message || e), status: e.status || 0 };
  }
  if (!data || data.status !== 'ok') {
    return { ok: false, reason: 'bad_response' };
  }
  const remoteSync = { ...(data.config || {}) };
  if (data.okc_cihaz) remoteSync.okc_cihaz = data.okc_cihaz;
  if (data.okc_entegrasyon) remoteSync.okc_entegrasyon = data.okc_entegrasyon;
  if (data.okc_entegrasyon_json) remoteSync.okc_entegrasyon_json = data.okc_entegrasyon_json;
  if (data.okc) remoteSync.okc = data.okc;
  const { cfg: merged, changed } = mergeConfigFromSync(cfg, remoteSync);
  if (changed) {
    saveYamlConfig(configPath, merged);
  }
  return { ok: true, changed, cfg: merged };
}

function patchOkcCihaz(configPath, patch, opts = {}) {
  const cfg = loadYamlConfig(configPath);
  const prev = cfg.okc && typeof cfg.okc === 'object' ? cfg.okc : {};
  const cihazPrev = prev.cihaz && typeof prev.cihaz === 'object' ? prev.cihaz : {};
  const raw = patch && typeof patch === 'object' ? patch : {};
  let nextCihaz;
  if (opts.forceType) {
    nextCihaz = { ...cihazPrev };
    const src = flattenOkcCihaz(raw, { promote: false });
    Object.keys(src).forEach((k) => {
      const val = src[k];
      if (val === undefined) return;
      if ((k === 'client_secret' || k === 'cloud_client_secret') && String(val).trim() === '') {
        return;
      }
      if (val === null || val === '') {
        delete nextCihaz[k];
        return;
      }
      nextCihaz[k] = val;
    });
    if (raw.connection_type) nextCihaz.connection_type = raw.connection_type;
  } else {
    nextCihaz = mergeOkcCihazLocalRemote(cihazPrev, raw);
  }
  const marka = String(nextCihaz.marka || raw.marka || prev.marka || '')
    .toLowerCase()
    .trim();
  cfg.okc = { ...prev, ...(marka ? { marka } : {}), cihaz: nextCihaz };
  saveYamlConfig(configPath, cfg);
  return nextCihaz;
}

function considerLiveCihaz(best, raw, source) {
  const extracted = extractOkcCihazFromSync({ okc_cihaz: raw }) || raw;
  const flat = flattenOkcCihaz(extracted);
  if (isStrippedBekoWireSnapshot(flat)) {
    if (!best) return { cihaz: flat, score: Math.min(scoreCihaz(flat), 2), source, stripped: true };
    return best;
  }
  const score = scoreCihaz(flat);
  if (!best || best.stripped || score > best.score) {
    return { cihaz: flat, score, source };
  }
  return best;
}

/**
 * isletmeler.okc_entegrasyon_json — panel/DB birincil kaynak.
 * yaml yalnızca çevrimdışı yedek; ajan URL/token yaml'da kalır.
 */
async function fetchPanelOkcCihaz(configPath, opts = {}) {
  const cfg = loadYamlConfig(configPath);
  const mutfakUrl = String(cfg.api_url || '').trim();
  const okcUrl = String((cfg.okc && cfg.okc.api_url) || '').trim();
  const okcToken = String((cfg.okc && cfg.okc.token) || cfg.token || '').trim();
  const mutfakToken = String(cfg.token || okcToken).trim();
  let best = null;

  if (okcUrl && okcToken) {
    for (const islem of ['cihaz', 'okc_cihaz', 'entegrasyon']) {
      try {
        const resp = await postJson(okcUrl, okcToken, { islem }, 8000);
        if (resp && resp.status !== 'error' && resp.status !== 'fail') {
          best = considerLiveCihaz(best, resp.cihaz || resp.okc_cihaz || resp.okc_entegrasyon || resp, `okc_ajan:${islem}`);
        }
      } catch (_) {
        /* eski panel bu islemi bilmeyebilir */
      }
      if (best && best.score >= 6) break;
    }
  }

  if (mutfakUrl && mutfakToken && !(best && best.score >= 8)) {
    try {
      const syncUrl = `${mutfakUrl}${mutfakUrl.includes('?') ? '&' : '?'}islem=desktop_sync`;
      const data = await getJson(syncUrl, mutfakToken, 15000);
      if (data && data.status === 'ok') {
        const raw = extractOkcCihazFromSync(data) || data.okc_cihaz || data.okc_entegrasyon || data.okc;
        best = considerLiveCihaz(best, raw, 'desktop_sync');
      }
    } catch (_) {
      /* offline */
    }
  }

  if (!best || !best.cihaz || best.stripped || best.score < 4) {
    return { ok: false, cihaz: null, source: (best && best.source) || '', score: (best && best.score) || 0 };
  }

  if (opts.cacheToYaml !== false) {
    try {
      patchOkcCihaz(configPath, best.cihaz);
    } catch (_) {
      /* yedek yazilamazsa satis yine live ile devam eder */
    }
  }

  return { ok: true, cihaz: best.cihaz, source: best.source, score: best.score };
}

module.exports = {
  syncDesktopFromPanel,
  refreshDesktopConfigFromPanel,
  fetchPanelOkcCihaz,
  patchOkcCihaz,
  loadYamlConfig,
  flattenOkcCihaz,
  extractOkcCihazFromSync,
};
