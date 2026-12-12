'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { downloadFile, fetchJson } = require('../agent/http');
const { requireSha256Hex, requireHttpsUpdateUrl } = require('./update-integrity');

const UI_DIR_NAME = 'panel-ui';
const UI_REV_FILE = '.gm_panel_ui_rev';
const PUBLIC_UI_META = '/setupyeni/GaziMenu-ui-latest.json';

function uiCacheRoot(userData) {
  const base = path.basename(userData).toLowerCase() === 'data' ? userData : path.join(userData, 'data');
  return path.join(base, UI_DIR_NAME);
}

function uiRevPath(userData) {
  return path.join(uiCacheRoot(userData), UI_REV_FILE);
}

function readCachedUiRev(userData) {
  try {
    return fs.readFileSync(uiRevPath(userData), 'utf8').trim();
  } catch (_) {
    return '';
  }
}

function writeCachedUiRev(userData, rev) {
  const root = uiCacheRoot(userData);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(uiRevPath(userData), String(rev || ''), 'utf8');
}

function hasCachedUi(userData) {
  const idx = path.join(uiCacheRoot(userData), 'index.html');
  return fs.existsSync(idx);
}

/** Hot-update cache eksik/kritik dosya yoksa → kuruludaki packaged UI kullan */
function cacheLooksComplete(userData) {
  const root = uiCacheRoot(userData);
  const must = [
    path.join(root, 'index.html'),
    path.join(root, 'js', 'app.js'),
    path.join(root, 'js', 'router.js'),
    path.join(root, 'js', 'pages', 'dashboard.js'),
    path.join(root, 'js', 'pages', 'istek-parcalar.js'),
    path.join(root, 'js', 'pages', 'web-panel.js'),
    path.join(root, 'js', 'personel-lock.js'),
    path.join(root, 'js', 'lock-paint.js'),
  ];
  return must.every((f) => fs.existsSync(f));
}

function resolvePanelUiRoot(userData, packagedRoot, opts) {
  opts = opts && typeof opts === 'object' ? opts : {};
  // Geliştirme (electron . / unpackaged): workspace panel-ui — hot-update cache geliştirmeyi ezmesin
  if (opts.preferPackaged === true || process.env.GM_PANEL_UI_DEV === '1') {
    return packagedRoot;
  }
  if (userData && hasCachedUi(userData) && cacheLooksComplete(userData)) {
    return uiCacheRoot(userData);
  }
  return packagedRoot;
}

function rimraf(dir) {
  if (!fs.existsSync(dir)) return;
  fs.rmSync(dir, { recursive: true, force: true });
}

function extractZipTar(zipPath, destDir) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(destDir, { recursive: true });
    const tar = process.platform === 'win32' ? 'tar.exe' : 'tar';
    const child = spawn(tar, ['-xf', zipPath, '-C', destDir], {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    child.stderr.on('data', (d) => {
      err += String(d);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`tar extract failed (${code}): ${err.slice(0, 400)}`));
    });
  });
}

function extractZipPowershell(zipPath, destDir) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(destDir, { recursive: true });
    const ps = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`,
      ],
      { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }
    );
    let err = '';
    ps.stderr.on('data', (d) => {
      err += String(d);
    });
    ps.on('error', reject);
    ps.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Expand-Archive failed (${code}): ${err.slice(0, 400)}`));
    });
  });
}

async function extractZip(zipPath, destDir) {
  try {
    await extractZipTar(zipPath, destDir);
  } catch (e1) {
    if (process.platform === 'win32') {
      await extractZipPowershell(zipPath, destDir);
      return;
    }
    throw e1;
  }
}

function normalizeExtractedUi(extractDir) {
  const direct = path.join(extractDir, 'index.html');
  if (fs.existsSync(direct)) return extractDir;
  const nested = path.join(extractDir, 'panel-ui', 'index.html');
  if (fs.existsSync(nested)) return path.join(extractDir, 'panel-ui');
  const entries = fs.readdirSync(extractDir).filter((n) => !n.startsWith('.'));
  for (const name of entries) {
    const p = path.join(extractDir, name);
    if (fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, 'index.html'))) {
      return p;
    }
  }
  throw new Error('UI zip icinde index.html bulunamadi');
}

/**
 * Panel arayüzünü (panel-ui) sunucudan indirip userData cache'e yazar.
 * Tam setup kurulumu gerekmez — her açılışta ui_rev farklıysa güncellenir.
 */
async function syncPanelUiFromPanel(userData, appInfo) {
  if (!appInfo || typeof appInfo !== 'object') {
    return { ok: false, updated: false, reason: 'no_app_info' };
  }
  const rev = String(appInfo.ui_rev || '').trim();
  if (!rev) {
    return { ok: false, updated: false, reason: 'no_ui_manifest' };
  }
  let url;
  let sha;
  try {
    url = requireHttpsUpdateUrl(appInfo.ui_download_url, 'ui_download_url');
    sha = requireSha256Hex(appInfo.ui_sha256, 'ui_sha256');
  } catch (e) {
    return { ok: false, updated: false, reason: 'integrity_required', message: e.message || String(e) };
  }

  const current = readCachedUiRev(userData);
  if (current === rev && hasCachedUi(userData)) {
    return { ok: true, updated: false, rev, path: uiCacheRoot(userData) };
  }

  const cacheRoot = uiCacheRoot(userData);
  const stagingParent = path.join(path.dirname(cacheRoot), 'panel-ui-staging');
  const zipPath = path.join(path.dirname(cacheRoot), 'panel-ui-update.zip');
  rimraf(stagingParent);
  fs.mkdirSync(stagingParent, { recursive: true });

  await downloadFile(url, zipPath, {
    timeoutMs: 180000,
    expectedSha256: sha,
    requireSha256: true,
    headers: { Accept: 'application/zip,*/*', 'User-Agent': 'GaziMenu-Desktop/ui-sync' },
  });

  await extractZip(zipPath, stagingParent);
  const uiSrc = normalizeExtractedUi(stagingParent);
  const nextRoot = cacheRoot + '.next';
  rimraf(nextRoot);
  fs.mkdirSync(path.dirname(nextRoot), { recursive: true });
  fs.renameSync(uiSrc, nextRoot);

  if (!fs.existsSync(path.join(nextRoot, 'index.html'))) {
    rimraf(nextRoot);
    throw new Error('UI guncelleme index.html eksik');
  }

  const bak = cacheRoot + '.bak';
  rimraf(bak);
  if (fs.existsSync(cacheRoot)) {
    fs.renameSync(cacheRoot, bak);
  }
  fs.renameSync(nextRoot, cacheRoot);
  writeCachedUiRev(userData, rev);
  rimraf(bak);
  rimraf(stagingParent);
  try {
    fs.unlinkSync(zipPath);
  } catch (_) {
    /* ignore */
  }

  return { ok: true, updated: true, rev, path: cacheRoot };
}

/**
 * desktop_sync olmasa bile public GaziMenu-ui-latest.json ile güncelle.
 */
async function syncPanelUiFromPublic(userData, panelBaseUrl) {
  const base = String(panelBaseUrl || 'https://gazimenu.com.tr').replace(/\/+$/, '');
  const metaUrl = base + PUBLIC_UI_META;
  const meta = await fetchJson(metaUrl, {
    timeoutMs: 30000,
    headers: { Accept: 'application/json', 'User-Agent': 'GaziMenu-Desktop/ui-sync' },
  });
  return syncPanelUiFromPanel(userData, {
    ui_download_url: meta.ui_download_url || base + '/setupyeni/GaziMenu-ui-latest.zip',
    ui_rev: meta.ui_rev,
    ui_sha256: meta.ui_sha256,
  });
}

module.exports = {
  uiCacheRoot,
  readCachedUiRev,
  hasCachedUi,
  resolvePanelUiRoot,
  syncPanelUiFromPanel,
  syncPanelUiFromPublic,
};
