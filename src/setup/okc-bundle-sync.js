'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');
const yaml = require('js-yaml');
const { appendMutfakAuthQuery, fetchText } = require('../agent/http');
const { getConfigPath } = require('./paths');
const { parseSha256Hex, requireHttpsUpdateUrl } = require('./update-integrity');

const OKC_BUNDLE_FILE = 'okc-agent.cjs';
const OKC_REV_FILE = '.gm_okc_agent_rev';

let child = null;

function loadYamlConfig(configPath) {
  try {
    if (!configPath || !fs.existsSync(configPath)) return {};
    const cfg = yaml.load(fs.readFileSync(configPath, 'utf8'));
    return cfg && typeof cfg === 'object' ? cfg : {};
  } catch (_) {
    return {};
  }
}

function okcCacheDir(userData) {
  // userData = .../GaziMenu/data → okc-agent burada (data/data yok)
  if (path.basename(userData).toLowerCase() === 'data') {
    return path.join(userData, 'okc-agent');
  }
  return path.join(userData, 'data', 'okc-agent');
}

function okcBundlePath(userData) {
  return path.join(okcCacheDir(userData), OKC_BUNDLE_FILE);
}

function sha256File(filePath) {
  const h = crypto.createHash('sha256');
  h.update(fs.readFileSync(filePath));
  return h.digest('hex');
}

function readRev(userData) {
  try {
    return fs.readFileSync(path.join(okcCacheDir(userData), OKC_REV_FILE), 'utf8').trim();
  } catch (_) {
    return '';
  }
}

function writeRev(userData, rev) {
  fs.mkdirSync(okcCacheDir(userData), { recursive: true });
  fs.writeFileSync(path.join(okcCacheDir(userData), OKC_REV_FILE), String(rev || ''), 'utf8');
}

function okcManifestFromSync(syncPayload) {
  const manifest = syncPayload && typeof syncPayload === 'object' ? syncPayload.okc_agent : null;
  if (!manifest || typeof manifest !== 'object') return null;
  if (!manifest.bundle_rev || !manifest.download_url || !parseSha256Hex(manifest.sha256)) return null;
  try {
    requireHttpsUpdateUrl(manifest.download_url, 'okc download_url');
  } catch (_) {
    return null;
  }
  return manifest;
}

async function downloadBundle(manifest, token, destPath) {
  const tmp = `${destPath}.tmp`;
  const url = appendMutfakAuthQuery(manifest.download_url, token);
  const { text } = await fetchText(url, { headers: { Accept: 'application/javascript,*/*' }, timeoutMs: 120000 });
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(tmp, text, 'utf8');
  const got = sha256File(tmp);
  const want = parseSha256Hex(manifest.sha256);
  if (!want || got !== want) {
    try {
      fs.unlinkSync(tmp);
    } catch (_) {
      /* ignore */
    }
    throw new Error(`OKC agent sha256 uyusmadi: ${got.slice(0, 12)} != ${(want || String(manifest.sha256)).slice(0, 12)}`);
  }
  fs.renameSync(tmp, destPath);
}

async function syncOkcBundleFromPanel(userData, syncPayload = null) {
  const manifest = okcManifestFromSync(syncPayload);
  if (!manifest) return { ok: false, updated: false, reason: 'no_manifest' };

  const cfg = loadYamlConfig(getConfigPath(userData));
  const token = String(cfg.token || '').trim();
  if (!token) return { ok: false, updated: false, reason: 'no_token' };

  const dest = okcBundlePath(userData);
  const currentRev = readRev(userData);
  const exists = fs.existsSync(dest);
  const validHash = exists && sha256File(dest) === manifest.sha256;
  if (currentRev === manifest.bundle_rev && validHash) {
    return { ok: true, updated: false, path: dest, version: manifest.version, bundleRev: manifest.bundle_rev };
  }

  await downloadBundle(manifest, token, dest);
  writeRev(userData, manifest.bundle_rev);
  fs.writeFileSync(
    path.join(okcCacheDir(userData), 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );
  return { ok: true, updated: true, path: dest, version: manifest.version, bundleRev: manifest.bundle_rev };
}

function getCachedOkcBundle(userData) {
  const p = okcBundlePath(userData);
  return fs.existsSync(p) ? p : '';
}

function startOkcBundleChild(bundlePath, configPath) {
  stopOkcBundleChild();
  child = fork(bundlePath, [configPath], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    env: { ...process.env, GM_OKC_PANEL_BUNDLE: '1' },
  });
  child.on('exit', (code, signal) => {
    console.error(`[okc-agent] panel bundle cikti code=${code} signal=${signal || ''}`);
    if (child && child.killed) child = null;
  });
  return child;
}

function stopOkcBundleChild() {
  if (!child) return;
  const c = child;
  child = null;
  try {
    c.send('stop');
  } catch (_) {
    /* ignore */
  }
  setTimeout(() => {
    try {
      if (!c.killed) c.kill('SIGTERM');
    } catch (_) {
      /* ignore */
    }
  }, 2500);
}

module.exports = {
  syncOkcBundleFromPanel,
  getCachedOkcBundle,
  startOkcBundleChild,
  stopOkcBundleChild,
};
