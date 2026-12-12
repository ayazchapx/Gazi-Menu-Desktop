'use strict';

/**
 * --gm-apply-update: kurulum dizinini kilitlemeden (stage'den çalışarak)
 * dosyaları kopyalar ve yeni sürümü başlatır. CMD penceresi yok.
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

function parseApplyUpdateArgs(argv = process.argv) {
  const map = {};
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i] || '');
    if (a === '--gm-apply-update') {
      map.apply = true;
      continue;
    }
    const m = a.match(/^--gm-([^=]+)=(.*)$/);
    if (m) {
      map[m[1].replace(/-/g, '_')] = m[2];
      continue;
    }
    if (a.startsWith('--gm-') && argv[i + 1] && !String(argv[i + 1]).startsWith('-')) {
      map[a.slice(5).replace(/-/g, '_')] = argv[++i];
    }
  }
  if (!map.apply) return null;
  return {
    installDir: String(map.install_dir || '').trim(),
    exeName: String(map.exe_name || 'GaziMenu.exe').trim() || 'GaziMenu.exe',
    payloadDir: String(map.payload_dir || '').trim(),
    waitPid: parseInt(map.wait_pid || '0', 10) || 0,
    version: String(map.version || '').trim(),
  };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function pidAlive(pid) {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (_) {
    return false;
  }
}

async function waitForPidExit(pid, timeoutMs = 120000) {
  if (!pid || pid <= 0) {
    await sleep(1500);
    return;
  }
  const start = Date.now();
  while (pidAlive(pid)) {
    if (Date.now() - start > timeoutMs) {
      try {
        process.kill(pid);
      } catch (_) {
        /* ignore */
      }
      await sleep(800);
      if (pidAlive(pid)) {
        try {
          spawn('taskkill', ['/F', '/PID', String(pid), '/T'], {
            windowsHide: true,
            stdio: 'ignore',
          });
        } catch (_) {
          /* ignore */
        }
        await sleep(1000);
      }
      return;
    }
    await sleep(400);
  }
  await sleep(600);
}

function copyTree(src, dest, { onProgress } = {}) {
  if (!fs.existsSync(src)) throw new Error('Guncelleme paketi bulunamadi');
  fs.mkdirSync(dest, { recursive: true });

  const files = [];
  const walk = (dir, rel = '') => {
    for (const name of fs.readdirSync(dir)) {
      if (name === 'GUNCELLE.cmd') continue;
      const from = path.join(dir, name);
      const relPath = rel ? path.join(rel, name) : name;
      let st;
      try {
        st = fs.statSync(from);
      } catch (_) {
        continue;
      }
      if (st.isDirectory()) walk(from, relPath);
      else files.push({ from, relPath, size: st.size });
    }
  };
  walk(src);

  let done = 0;
  const total = Math.max(1, files.length);
  for (const f of files) {
    const to = path.join(dest, f.relPath);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    try {
      fs.copyFileSync(f.from, to);
    } catch (e) {
      // Kilitli dosya: kısa bekleyip tekrar
      const until = Date.now() + 400;
      while (Date.now() < until) {
        /* spin */
      }
      fs.copyFileSync(f.from, to);
    }
    done += 1;
    if (typeof onProgress === 'function') {
      onProgress(Math.round((done / total) * 100), f.relPath);
    }
  }
}

/**
 * Stage'den çalışan uygulayıcı UI + kopyala + yeniden başlat.
 */
async function runApplyUpdateMode(args) {
  const { app } = require('electron');
  const { showUpdateWindow, setUpdateProgress, closeUpdateWindow } = require('./update-ui');

  const installDir = args.installDir;
  const payloadDir = args.payloadDir;
  const exeName = args.exeName || 'GaziMenu.exe';
  const version = args.version || '';

  if (!installDir || !payloadDir) {
    console.error('[GaziMenu] apply-update: install_dir / payload_dir eksik');
    app.quit();
    return;
  }
  if (!fs.existsSync(path.join(payloadDir, exeName)) && !fs.existsSync(path.join(payloadDir, 'GaziMenu.exe'))) {
    console.error('[GaziMenu] apply-update: payload icinde exe yok');
    app.quit();
    return;
  }

  showUpdateWindow({
    status: 'Önceki sürüm kapatılıyor…',
    percent: 8,
    version,
  });

  await waitForPidExit(args.waitPid, 120000);

  setUpdateProgress({
    status: 'Dosyalar kuruluyor…',
    percent: 15,
    version,
  });

  try {
    copyTree(payloadDir, installDir, {
      onProgress: (pct) => {
        const mapped = 15 + Math.round((pct / 100) * 75);
        setUpdateProgress({
          status: 'Dosyalar kuruluyor…',
          percent: mapped,
          version,
        });
      },
    });
  } catch (e) {
    setUpdateProgress({
      status: 'Kurulum hatası: ' + String(e.message || e),
      percent: 100,
      version,
    });
    await sleep(4000);
    closeUpdateWindow();
    app.quit();
    return;
  }

  setUpdateProgress({
    status: 'Güncelleme tamamlandı — başlatılıyor…',
    percent: 100,
    version,
  });
  await sleep(700);

  const targetExe = path.join(installDir, exeName);
  const launchExe = fs.existsSync(targetExe) ? targetExe : path.join(installDir, 'GaziMenu.exe');
  try {
    const child = spawn(launchExe, [], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      cwd: installDir,
    });
    child.unref();
  } catch (e) {
    console.error('[GaziMenu] apply-update relaunch:', e.message || e);
  }

  closeUpdateWindow();
  setTimeout(() => {
    try {
      app.quit();
    } catch (_) {
      /* ignore */
    }
  }, 400);
}

module.exports = {
  parseApplyUpdateArgs,
  runApplyUpdateMode,
  waitForPidExit,
  copyTree,
};
