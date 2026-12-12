'use strict';

const fs = require('fs');
const path = require('path');

function existsDir(p) {
  try {
    return fs.existsSync(p) && fs.statSync(p).isDirectory();
  } catch (_) {
    return false;
  }
}

function copyFileSafe(src, dest) {
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (!fs.existsSync(dest)) {
      fs.copyFileSync(src, dest);
      return true;
    }
  } catch (_) {
    /* ignore */
  }
  return false;
}

function copyDirRecursive(src, dest) {
  if (!existsDir(src)) return 0;
  let n = 0;
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const from = path.join(src, name);
    const to = path.join(dest, name);
    let st;
    try {
      st = fs.statSync(from);
    } catch (_) {
      continue;
    }
    if (st.isDirectory()) {
      n += copyDirRecursive(from, to);
    } else if (st.isFile()) {
      if (!fs.existsSync(to)) {
        try {
          fs.copyFileSync(from, to);
          n += 1;
        } catch (_) {
          /* ignore */
        }
      }
    }
  }
  return n;
}

function isLegacyRoot(p) {
  const s = String(p || '')
    .replace(/[/\\]+$/, '')
    .toLowerCase();
  // C:\\GaziMenu yasak; AppData\\GaziMenu artık asıl veri — legacy değil
  return s === 'c:\\gazimenu' || /^[a-z]:\\gazimenu$/i.test(s);
}

/**
 * Eski C:\\GaziMenu (+ isteğe bağlı LocalAppData) → %APPDATA%\\GaziMenu\\data
 * Not: Roaming\\GaziMenu artık asıl veri kökü — kaynak olarak kullanılmaz.
 */
function migrateLegacyIntoInstallRoot(installRoot, dataRoot) {
  const report = { copied: 0, sources: [] };
  if (!installRoot || !dataRoot) return report;

  const localAppData = process.env.LOCALAPPDATA || '';
  const pfData = path.join(installRoot, 'data');

  const legacyRoots = [
    'C:\\GaziMenu',
    localAppData ? path.join(localAppData, 'gazimenu') : '',
    // Eski yanlışlıkla Local'e yazılmış kopya
    localAppData ? path.join(localAppData, 'GaziMenu') : '',
    // Program Files data (AppData'ya taşınmadan önceki yerleşim)
    pfData,
  ].filter(Boolean);

  const dataRootNorm = path.resolve(dataRoot).toLowerCase();

  for (const legacy of legacyRoots) {
    if (!existsDir(legacy) && !fs.existsSync(legacy)) continue;
    try {
      const leg = path.resolve(legacy).toLowerCase();
      if (leg === dataRootNorm) continue;
      if (leg === path.resolve(installRoot).toLowerCase()) continue;
    } catch (_) {
      continue;
    }

    report.sources.push(legacy);

    if (copyFileSafe(path.join(legacy, 'display-config.json'), path.join(dataRoot, 'display-config.json'))) {
      report.copied += 1;
    }
    if (copyFileSafe(path.join(path.dirname(legacy), 'display-config.json'), path.join(dataRoot, 'display-config.json'))) {
      report.copied += 1;
    }

    const legacyData = existsDir(path.join(legacy, 'data')) ? path.join(legacy, 'data') : legacy;
    const targets = [
      ['config.yaml', path.join(dataRoot, 'config.yaml')],
      ['setup-state.json', path.join(dataRoot, 'setup-state.json')],
      ['app-settings.json', path.join(dataRoot, 'app-settings.json')],
    ];
    for (const [name, dest] of targets) {
      if (copyFileSafe(path.join(legacyData, name), dest)) report.copied += 1;
      if (copyFileSafe(path.join(legacy, name), dest)) report.copied += 1;
    }

    report.copied += copyDirRecursive(path.join(legacyData, 'offline'), path.join(dataRoot, 'offline'));
    report.copied += copyDirRecursive(path.join(legacyData, 'lan'), path.join(dataRoot, 'lan'));
    report.copied += copyDirRecursive(path.join(legacyData, 'okc-agent'), path.join(dataRoot, 'okc-agent'));
    report.copied += copyDirRecursive(path.join(legacyData, 'panel-ui'), path.join(dataRoot, 'panel-ui'));
    report.copied += copyDirRecursive(path.join(legacy, 'offline'), path.join(dataRoot, 'offline'));
    report.copied += copyDirRecursive(path.join(legacy, 'lan'), path.join(dataRoot, 'lan'));
    report.copied += copyDirRecursive(path.join(legacy, 'okc-agent'), path.join(dataRoot, 'okc-agent'));
  }

  try {
    const settingsFile = path.join(dataRoot, 'app-settings.json');
    if (fs.existsSync(settingsFile)) {
      const s = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
      if (s && isLegacyRoot(s.gaziRoot)) {
        s.gaziRoot = installRoot;
        fs.writeFileSync(settingsFile, JSON.stringify(s, null, 2), 'utf8');
      }
    }
  } catch (_) {
    /* ignore */
  }

  return report;
}

module.exports = {
  migrateLegacyIntoInstallRoot,
  isLegacyRoot,
  copyDirRecursive,
};
