'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULT_PANEL = 'https://gazimenu.com.tr';
/** Kurulu binary / Wire Hub — salt okunur kurulum kökü */
const DEFAULT_INSTALL_ROOT = 'C:\\Program Files\\GaziMenu';

function normalizeBaseUrl(url) {
  let u = String(url || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u;
}

function readPanelBaseUrl(appRoot) {
  const env = String(process.env.GM_PANEL_BASE_URL || '').trim();
  if (env) return normalizeBaseUrl(env);
  const bundled = path.join(appRoot, 'setup', 'panel-base.url');
  if (fs.existsSync(bundled)) {
    const line = fs.readFileSync(bundled, 'utf8').trim().split(/\r?\n/)[0];
    if (line) return normalizeBaseUrl(line);
  }
  return DEFAULT_PANEL;
}

/**
 * Kurulum kökü: NSIS → EXE yanındaki klasör (Program Files\\GaziMenu).
 * Portable temp'te açılırsa Program Files.
 * Geliştirme (npm start): Program Files varsa onu kullan (Wire Hub); yoksa proje kökü değil PF varsayılanı.
 */
function resolveInstallRoot(execPath, isPackaged) {
  if (process.env.GM_INSTALL_ROOT) {
    const env = String(process.env.GM_INSTALL_ROOT).trim();
    if (env && !isForbiddenRoot(env)) return env;
  }
  if (isPackaged && execPath) {
    const dir = path.dirname(execPath);
    const lower = dir.toLowerCase();
    if (lower.includes('temp') || lower.includes('\\appdata\\local\\temp')) {
      return DEFAULT_INSTALL_ROOT;
    }
    if (!isForbiddenRoot(dir)) {
      return dir;
    }
  }
  return DEFAULT_INSTALL_ROOT;
}

/** Kullanıcı verisi: %APPDATA%\\GaziMenu (Roaming) — config, offline, session, UI cache */
function resolveAppDataRoot() {
  if (process.env.GM_APPDATA_ROOT) {
    const env = String(process.env.GM_APPDATA_ROOT).trim();
    if (env) return path.normalize(env);
  }
  const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(roaming, 'GaziMenu');
}

function ensureWritableDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.gm_write_test');
    fs.writeFileSync(probe, '1', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch (_) {
    return false;
  }
}

function icaclsSilent(args) {
  try {
    const { execFileSync } = require('child_process');
    execFileSync('icacls', args, { stdio: 'ignore', windowsHide: true, timeout: 20000 });
    return true;
  } catch (_) {
    return false;
  }
}

/** Yalnız yazılabilir veri klasörü — kurulum köküne uygulanmaz. */
function tryGrantUsersModify(dir) {
  if (process.platform !== 'win32' || !dir) return;
  icaclsSilent([dir, '/grant:r', '*S-1-5-32-545:(OI)(CI)M', '/T']);
}

/**
 * H3: Users exe/asar yazamasın. Eski /T Modify ACE kalkar; data ve chrome-profiles yazılır.
 */
function hardenInstallRootAcls(installRoot) {
  if (process.platform !== 'win32' || !installRoot) return;
  const root = path.resolve(installRoot);
  if (!root || !fs.existsSync(root)) return;
  icaclsSilent([root, '/remove:g', '*S-1-5-32-545', '/T']);
  icaclsSilent([root, '/grant', '*S-1-5-32-545:(OI)(CI)RX']);
  const exe = path.join(root, 'GaziMenu.exe');
  if (fs.existsSync(exe)) icaclsSilent([exe, '/grant:r', '*S-1-5-32-545:RX']);
  const asar = path.join(root, 'resources', 'app.asar');
  if (fs.existsSync(asar)) icaclsSilent([asar, '/grant:r', '*S-1-5-32-545:R']);
  const data = path.join(root, 'data');
  const chrome = path.join(root, 'chrome-profiles');
  if (fs.existsSync(data)) tryGrantUsersModify(data);
  if (fs.existsSync(chrome)) tryGrantUsersModify(chrome);
}

/** Program Files: binary salt okunur. Yazılamasa da olur. */
function prepareInstallTree(installRoot) {
  const exe = String(process.execPath || '').toLowerCase();
  if (exe.endsWith('\\node.exe') || exe.includes('\\node_modules\\electron\\')) {
    return true;
  }
  hardenInstallRootAcls(installRoot);
  return true;
}

function prepareDataTree(dataRoot) {
  if (!ensureWritableDir(dataRoot)) return false;
  ensureWritableDir(path.join(dataRoot, 'lan'));
  ensureWritableDir(path.join(dataRoot, 'offline'));
  ensureWritableDir(path.join(dataRoot, 'okc-agent'));
  ensureWritableDir(path.join(dataRoot, 'session'));
  ensureWritableDir(path.join(dataRoot, 'panel-ui'));
  return true;
}

function copyFileIfAbsent(src, dest) {
  try {
    if (!fs.existsSync(src) || fs.existsSync(dest)) return false;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    return true;
  } catch (_) {
    return false;
  }
}

function copyDirIfAbsent(src, dest) {
  if (!src || !fs.existsSync(src)) return 0;
  let n = 0;
  let st;
  try {
    st = fs.statSync(src);
  } catch (_) {
    return 0;
  }
  if (st.isFile()) {
    return copyFileIfAbsent(src, dest) ? 1 : 0;
  }
  if (!st.isDirectory()) return 0;
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    n += copyDirIfAbsent(path.join(src, name), path.join(dest, name));
  }
  return n;
}

/**
 * Eski Program Files\\GaziMenu\\data → %APPDATA%\\GaziMenu\\data (bir kez).
 * Hedefte config yoksa kaynak doluysa kopyala.
 */
function migrateProgramFilesDataToAppData(installRoot, dataRoot) {
  const report = { copied: 0, from: '' };
  if (!installRoot || !dataRoot) return report;
  const pfData = path.join(installRoot, 'data');
  if (pfData.toLowerCase() === dataRoot.toLowerCase()) return report;
  const destCfg = path.join(dataRoot, 'config.yaml');
  const srcCfg = path.join(pfData, 'config.yaml');
  if (fs.existsSync(destCfg) || !fs.existsSync(srcCfg)) return report;
  report.from = pfData;
  report.copied += copyDirIfAbsent(pfData, dataRoot);
  const pfDisplay = path.join(installRoot, 'display-config.json');
  const destDisplay = path.join(dataRoot, 'display-config.json');
  if (copyFileIfAbsent(pfDisplay, destDisplay)) report.copied += 1;
  return report;
}

/**
 * Kurulum: Program Files (binary / hub).
 * Veri: %APPDATA%\\GaziMenu\\data (yazılabilir — session, config, offline, cache).
 */
function resolveDataRoots(execPath, isPackaged) {
  const installRoot = resolveInstallRoot(execPath, isPackaged);
  prepareInstallTree(installRoot);

  const appDataRoot = resolveAppDataRoot();
  const dataRoot = path.join(appDataRoot, 'data');
  let writable = prepareDataTree(dataRoot);
  if (!writable) {
    console.error(`[GaziMenu] UYARI: AppData yazilamiyor: ${dataRoot}`);
  }

  const mig = migrateProgramFilesDataToAppData(installRoot, dataRoot);
  if (mig.copied > 0) {
    console.error(`[GaziMenu] Veri AppData'ya tasindi (${mig.copied} dosya): ${mig.from} → ${dataRoot}`);
  }

  console.error(`[GaziMenu] Kurulum kok: ${installRoot}`);
  console.error(`[GaziMenu] Veri kok (AppData): ${dataRoot}`);

  return {
    installRoot,
    dataRoot,
    appDataRoot,
    gaziRoot: installRoot,
    userData: dataRoot,
    writable,
  };
}

/** Yasak / eski tek klasör kökleri (artık veri için kullanılmaz) */
function isForbiddenRoot(root) {
  const s = String(root || '')
    .replace(/[/\\]+$/, '')
    .toLowerCase()
    .replace(/\//g, '\\');
  if (!s) return false;
  if (s === 'c:\\gazimenu' || /^[a-z]:\\gazimenu$/i.test(s)) return true;
  return false;
}

/** @deprecated isLegacyGaziRoot adı — C:\\GaziMenu yasak; AppData artık geçerli */
function isLegacyGaziRoot(root) {
  return isForbiddenRoot(root);
}

function getGaziRoot(userDataPath) {
  if (process.env.GM_GAZI_ROOT) {
    const envRoot = String(process.env.GM_GAZI_ROOT).trim();
    if (envRoot && !isForbiddenRoot(envRoot)) return envRoot;
  }
  if (process.env.GM_INSTALL_ROOT) {
    const ir = String(process.env.GM_INSTALL_ROOT).trim();
    if (ir && !isForbiddenRoot(ir)) return ir;
  }
  if (userDataPath) {
    const settingsFile = path.join(userDataPath, 'app-settings.json');
    const legacy = path.join(userDataPath, 'data', 'app-settings.json');
    for (const settingsFileTry of [settingsFile, legacy]) {
      try {
        if (fs.existsSync(settingsFileTry)) {
          const s = JSON.parse(fs.readFileSync(settingsFileTry, 'utf8'));
          if (s.gaziRoot) {
            const gr = String(s.gaziRoot).trim();
            if (gr && !isForbiddenRoot(gr)) return gr;
          }
        }
      } catch (_) {
        /* ignore */
      }
    }
  }
  return DEFAULT_INSTALL_ROOT;
}

function getDataRoot(userDataPath) {
  if (userDataPath && path.basename(userDataPath).toLowerCase() === 'data') {
    return userDataPath;
  }
  return path.join(userDataPath, 'data');
}

function getConfigPath(userDataPath) {
  return path.join(getDataRoot(userDataPath), 'config.yaml');
}

function getStatePath(userDataPath) {
  return path.join(getDataRoot(userDataPath), 'setup-state.json');
}

function getDisplayConfigPath(gaziRoot) {
  // Önce AppData (yazılabilir), yoksa kurulum kökü
  const appDataDisplay = path.join(resolveAppDataRoot(), 'data', 'display-config.json');
  if (fs.existsSync(appDataDisplay)) return appDataDisplay;
  return path.join(gaziRoot || DEFAULT_INSTALL_ROOT, 'display-config.json');
}

module.exports = {
  DEFAULT_PANEL,
  DEFAULT_INSTALL_ROOT,
  normalizeBaseUrl,
  readPanelBaseUrl,
  resolveInstallRoot,
  resolveAppDataRoot,
  resolveDataRoots,
  ensureWritableDir,
  tryGrantUsersModify,
  hardenInstallRootAcls,
  prepareInstallTree,
  prepareDataTree,
  migrateProgramFilesDataToAppData,
  isForbiddenRoot,
  isLegacyGaziRoot,
  getGaziRoot,
  getDataRoot,
  getConfigPath,
  getStatePath,
  getDisplayConfigPath,
};
