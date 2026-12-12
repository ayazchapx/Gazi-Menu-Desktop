'use strict';

const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { promisify } = require('util');
const { downloadFile } = require('../agent/http');
const {
  requireSha256Hex,
  requireHttpsUpdateUrl,
  assertAuthenticodeIfSelfSigned,
} = require('./update-integrity');
const { showUpdateWindow, setUpdateProgress, closeUpdateWindow } = require('./update-ui');

const execFileAsync = promisify(execFile);

let updateInFlight = false;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function updateStatePath() {
  const { app } = require('electron');
  return path.join(app.getPath('userData'), 'update-state.json');
}

function readUpdateState() {
  try {
    const raw = JSON.parse(fs.readFileSync(updateStatePath(), 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch (_) {
    return {};
  }
}

function writeUpdateState(partial) {
  try {
    const next = { ...readUpdateState(), ...partial, at: new Date().toISOString() };
    fs.writeFileSync(updateStatePath(), JSON.stringify(next, null, 2), 'utf8');
  } catch (_) {
    /* ignore */
  }
}

function sha256File(file) {
  const hash = cryptoHash();
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(1024 * 1024);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function cryptoHash() {
  return require('crypto').createHash('sha256');
}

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

function isUpdateAvailable(appInfo, localVersion) {
  if (!appInfo || !appInfo.auto_update) return false;
  if (appInfo.manual_setup_only || appInfo.nsis_auto === false) return false;
  const remote = String(appInfo.version || '').trim();
  const local = String(localVersion || '').trim();
  if (!remote || !local) return false;
  if (remote === local) return false;
  return compareVersions(remote, local) > 0;
}

function psEscape(s) {
  return String(s || '').replace(/'/g, "''");
}

/**
 * electron net.request ile parçalı indirme + ilerleme.
 */
function downloadWithProgress(url, destPath, { timeoutMs = 600000, expectedSha256 = '', headers = {}, onProgress } = {}) {
  const crypto = require('crypto');
  const wantSha = requireSha256Hex(expectedSha256, 'guncelleme sha256');
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(val);
    };

    const timer = setTimeout(() => done(new Error(`Indirme zaman asimi (${timeoutMs}ms)`)), timeoutMs);

    let usedFallback = false;
    let bytesStarted = false;
    const fallback = async () => {
      if (usedFallback || bytesStarted) return;
      usedFallback = true;
      try {
        if (typeof onProgress === 'function') onProgress(-1, 0);
        const r = await downloadFile(url, destPath, {
          timeoutMs,
          expectedSha256: wantSha,
          requireSha256: true,
          headers,
        });
        assertAuthenticodeIfSelfSigned(destPath);
        if (typeof onProgress === 'function') onProgress(r.bytes, r.bytes);
        done(null, r);
      } catch (e) {
        done(e);
      }
    };

    let net;
    try {
      net = require('electron').net;
    } catch (_) {
      fallback();
      return;
    }
    if (!net || typeof net.request !== 'function') {
      fallback();
      return;
    }

    const hash = crypto.createHash('sha256');
    const tmp = `${destPath}.tmp`;
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    let out;
    try {
      out = fs.createWriteStream(tmp);
    } catch (e) {
      done(e);
      return;
    }

    let req;
    try {
      req = net.request({ url, method: 'GET', headers: { Accept: '*/*', ...headers } });
    } catch (_) {
      try {
        out.close();
      } catch (_) {
        /* ignore */
      }
      fallback();
      return;
    }

    req.on('response', (res) => {
      const status = res.statusCode || 0;
      if (status < 200 || status >= 300) {
        try {
          out.close();
        } catch (_) {
          /* ignore */
        }
        done(Object.assign(new Error(`HTTP ${status}`), { status }));
        return;
      }
      const total = parseInt(String(res.headers['content-length'] || res.headers['Content-Length'] || '0'), 10) || 0;
      let received = 0;
      res.on('data', (chunk) => {
        bytesStarted = true;
        received += chunk.length;
        hash.update(chunk);
        out.write(chunk);
        if (typeof onProgress === 'function') onProgress(received, total);
      });
      res.on('end', () => {
        out.end(() => {
          const sha = hash.digest('hex');
          if (sha !== wantSha) {
            try {
              fs.unlinkSync(tmp);
            } catch (_) {
              /* ignore */
            }
            done(new Error(`sha256 uyusmadi: ${sha.slice(0, 12)} != ${wantSha.slice(0, 12)}`));
            return;
          }
          try {
            fs.renameSync(tmp, destPath);
            assertAuthenticodeIfSelfSigned(destPath);
          } catch (e) {
            try {
              fs.unlinkSync(destPath);
            } catch (_) {
              /* ignore */
            }
            done(e);
            return;
          }
          done(null, { bytes: received, sha256: sha });
        });
      });
      res.on('error', (e) => {
        try {
          out.close();
        } catch (_) {
          /* ignore */
        }
        done(e);
      });
    });
    req.on('error', (e) => {
      try {
        out.close();
      } catch (_) {
        /* ignore */
      }
      if (bytesStarted) {
        done(e || new Error('indirme koptu'));
        return;
      }
      fallback();
    });
    req.end();
  });
}

async function expandZip(zipPath, stageDir) {
  fs.mkdirSync(stageDir, { recursive: true });
  const expandPs = `
$ErrorActionPreference='Stop'
Expand-Archive -LiteralPath '${psEscape(zipPath)}' -DestinationPath '${psEscape(stageDir)}' -Force
`;
  await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-Command', expandPs],
    { windowsHide: true, timeout: 300000, maxBuffer: 4 * 1024 * 1024 }
  );
}

function resolvePayloadDir(stage) {
  if (fs.existsSync(path.join(stage, 'GaziMenu.exe'))) return stage;
  let kids = [];
  try {
    kids = fs.readdirSync(stage).filter((n) => {
      try {
        return fs.statSync(path.join(stage, n)).isDirectory();
      } catch (_) {
        return false;
      }
    });
  } catch (_) {
    kids = [];
  }
  for (const k of kids) {
    if (fs.existsSync(path.join(stage, k, 'GaziMenu.exe'))) {
      return path.join(stage, k);
    }
  }
  return null;
}

/**
 * Zip güncellemesi: UI göster → indir → aç → stage'den uygulayıcı başlat (CMD yok).
 */
async function applyPortableZipAndRelaunch(zipPath, remoteVer) {
  const { app } = require('electron');
  const installDir = path.dirname(process.execPath);
  const exeName = path.basename(process.execPath);
  const tmpRoot = path.join(app.getPath('temp'), 'gazimenu-update-apply');
  const stage = path.join(tmpRoot, `stage-${Date.now()}`);

  setUpdateProgress({
    status: 'Paket açılıyor…',
    percent: 72,
    version: remoteVer,
  });

  await expandZip(zipPath, stage);

  const payloadDir = resolvePayloadDir(stage);
  if (!payloadDir) {
    throw new Error('Guncelleme paketinde GaziMenu.exe yok');
  }
  assertAuthenticodeIfSelfSigned(path.join(payloadDir, 'GaziMenu.exe'));

  setUpdateProgress({
    status: 'Kurulum başlatılıyor…',
    percent: 88,
    version: remoteVer,
  });

  // Stage'deki yeni exe uygulayıcıyı çalıştırır — kurulum klasörü kilitlenmez
  const updaterExe = path.join(payloadDir, 'GaziMenu.exe');
  const args = [
    '--gm-apply-update',
    `--gm-install-dir=${installDir}`,
    `--gm-payload-dir=${payloadDir}`,
    `--gm-exe-name=${exeName}`,
    `--gm-wait-pid=${process.pid}`,
    `--gm-version=${remoteVer}`,
  ];

  const child = spawn(updaterExe, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    cwd: payloadDir,
  });
  child.unref();

  try {
    app.releaseSingleInstanceLock();
  } catch (_) {
    /* ignore */
  }

  setTimeout(() => {
    try {
      app.quit();
    } catch (_) {
      /* ignore */
    }
  }, 500);

  return {
    ok: true,
    updated: true,
    reason: 'portable_zip_applied',
    path: zipPath,
    remoteVersion: remoteVer,
    installDir,
  };
}

async function spawnSilentNsisAndRelaunch(setupPath, remoteVer) {
  const { app } = require('electron');
  const installDir = path.dirname(process.execPath);
  const exeName = path.basename(process.execPath);
  const targetExe = path.join(installDir, exeName);
  const tmpDir = app.getPath('temp');
  const helperPath = path.join(tmpDir, 'gazimenu-update-apply.ps1');
  const logPath = path.join(tmpDir, 'gazimenu-update.log');

  const helperPs = `
$ErrorActionPreference='SilentlyContinue'
$log='${psEscape(logPath)}'
function L($m){ try { Add-Content -LiteralPath $log -Value ('[{0}] {1}' -f (Get-Date -Format o), $m) } catch {} }
L 'helper wait pid=${process.pid}'
$waitPid=${Number(process.pid) || 0}
$setup='${psEscape(setupPath)}'
$exe='${psEscape(targetExe)}'
$deadline=(Get-Date).AddSeconds(180)
if ($waitPid -gt 0) {
  while ((Get-Date) -lt $deadline) {
    $alive=$false
    try { Get-Process -Id $waitPid -ErrorAction Stop | Out-Null; $alive=$true } catch { $alive=$false }
    if (-not $alive) { break }
    Start-Sleep -Milliseconds 400
  }
}
Start-Sleep -Seconds 2
L 'running nsis /S --updated'
$p=Start-Process -FilePath $setup -ArgumentList @('/S','--updated') -Wait -PassThru -WindowStyle Hidden
$code=1
if ($p) { $code=[int]$p.ExitCode }
L ('setup exit '+$code)
if ($code -eq 0 -and (Test-Path -LiteralPath $exe)) {
  Start-Sleep -Seconds 1
  L 'relaunch'
  Start-Process -FilePath $exe -WindowStyle Normal
} else {
  L 'setup failed — exe not relaunched'
}
`;
  fs.writeFileSync(helperPath, helperPs, 'utf8');

  setUpdateProgress({
    status: 'Yönetici onayı bekleniyor… Windows izin penceresini onaylayın.',
    percent: 88,
    version: remoteVer,
  });

  const launcher = `
$ErrorActionPreference='Stop'
try {
  $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -PassThru -WindowStyle Hidden -ArgumentList @('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File','${psEscape(helperPath)}')
  if (-not $p) { exit 2 }
  exit 0
} catch {
  exit 2
}
`;

  let uacOk = false;
  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-Command', launcher],
      { windowsHide: true, timeout: 180000, maxBuffer: 1024 * 1024 }
    );
    uacOk = true;
  } catch (e) {
    const code = e && (e.code === 2 || e.status === 2 || String(e.message || '').includes('exited with code 2'));
    if (!code) {
      console.error('[GaziMenu] update UAC:', e && e.message ? e.message : e);
    }
    uacOk = false;
  }

  if (!uacOk) {
    writeUpdateState({
      skipVersion: remoteVer,
      skipUntil: Date.now() + 6 * 60 * 60 * 1000,
      reason: 'uac_cancelled',
    });
    setUpdateProgress({
      status: 'Güncelleme iptal edildi. Program açık kalıyor.',
      percent: 100,
      version: remoteVer,
    });
    await sleep(2200);
    closeUpdateWindow();
    return { ok: false, updated: false, reason: 'uac_cancelled', remoteVersion: remoteVer };
  }

  writeUpdateState({
    lastStartedVersion: remoteVer,
    lastStartedAt: Date.now(),
    reason: 'installer_started',
  });

  try {
    app.releaseSingleInstanceLock();
  } catch (_) {
    /* ignore */
  }

  setUpdateProgress({
    status: 'Kurulum uygulanıyor — program kapanıyor…',
    percent: 95,
    version: remoteVer,
  });

  setTimeout(() => {
    try {
      app.quit();
    } catch (_) {
      /* ignore */
    }
  }, 800);

  return {
    ok: true,
    updated: true,
    reason: 'installer_started',
    path: setupPath,
    remoteVersion: remoteVer,
  };
}

/**
 * Tam uygulama güncellemesi — Samsung tarzı UI, CMD yok.
 */
async function maybeInstallAppUpdate(opts = {}) {
  if (updateInFlight) {
    return { ok: true, updated: false, reason: 'in_progress' };
  }
  updateInFlight = true;
  try {
    return await maybeInstallAppUpdateInner(opts);
  } finally {
    updateInFlight = false;
  }
}

async function maybeInstallAppUpdateInner(opts = {}) {
  const { app, dialog } = require('electron');
  const appInfo = opts.appInfo || {};
  const localVersion = String(opts.localVersion || app.getVersion());
  if (!isUpdateAvailable(appInfo, localVersion)) {
    return { ok: true, updated: false, reason: 'up_to_date' };
  }

  const remoteVer = String(appInfo.version || '');
  const installerType = String(appInfo.installer_type || '');
  if (!String(appInfo.download_url || '').trim()) {
    return { ok: false, updated: false, reason: 'no_download_url', remoteVersion: remoteVer };
  }

  const st = readUpdateState();
  if (opts.silent !== false) {
    if (st.skipVersion === remoteVer && Number(st.skipUntil || 0) > Date.now()) {
      return { ok: true, updated: false, reason: 'skipped_backoff', remoteVersion: remoteVer };
    }
    if (
      st.lastStartedVersion === remoteVer &&
      Date.now() - Number(st.lastStartedAt || 0) < 15 * 60 * 1000
    ) {
      return { ok: true, updated: false, reason: 'installer_pending', remoteVersion: remoteVer };
    }
  }
  let url;
  let sha;
  try {
    url = requireHttpsUpdateUrl(appInfo.download_url, 'download_url');
    const isZip = url.toLowerCase().endsWith('.zip') || installerType === 'portable_zip';
    sha = requireSha256Hex(
      isZip
        ? appInfo.portable_zip_sha256 || appInfo.setup_sha256
        : appInfo.setup_sha256 || appInfo.portable_zip_sha256,
      isZip ? 'portable_zip_sha256' : 'setup_sha256'
    );
  } catch (e) {
    return {
      ok: false,
      updated: false,
      reason: 'integrity_required',
      remoteVersion: remoteVer,
      message: e.message || String(e),
    };
  }

  if (/Setup-Source/i.test(url) || /gazisetup-src/i.test(url)) {
    return {
      ok: false,
      updated: false,
      reason: 'no_download_url',
      remoteVersion: remoteVer,
      message: 'Kurulum paketi hazir degil',
    };
  }

  // silent (açılış): doğrudan güncelle. Manuel: onay iste (One UI tarzı sade diyalog).
  if (!opts.silent && dialog && typeof dialog.showMessageBoxSync === 'function') {
    const choice = dialog.showMessageBoxSync({
      type: 'info',
      buttons: ['Güncelle', 'Sonra'],
      defaultId: 0,
      cancelId: 1,
      title: 'Gazi Menü',
      message: `Yeni sürüm hazır`,
      detail: `${localVersion} → ${remoteVer}\n\nGüncelleme arka planda kurulur; program kısa süre sonra yeniden açılır.`,
      noLink: true,
    });
    if (choice !== 0) {
      return { ok: true, updated: false, reason: 'deferred', remoteVersion: remoteVer };
    }
  }

  showUpdateWindow({
    status: 'Güncelleme indiriliyor…',
    percent: 4,
    version: remoteVer,
  });

  const tmpDir = path.join(app.getPath('temp'), 'gazimenu-update');
  fs.mkdirSync(tmpDir, { recursive: true });
  const ext = url.toLowerCase().endsWith('.zip') ? '.zip' : '.exe';
  const dest = path.join(tmpDir, `GaziMenu-Update-${remoteVer}${ext}`);

  let alreadyHave = false;
  try {
    if (fs.existsSync(dest) && sha256File(dest) === sha) {
      alreadyHave = true;
      assertAuthenticodeIfSelfSigned(dest);
    }
  } catch (_) {
    alreadyHave = false;
  }

  try {
    if (alreadyHave) {
      setUpdateProgress({
        status: 'İndirilmiş paket kullanılıyor…',
        percent: 70,
        version: remoteVer,
      });
    } else {
      let peakRecv = 0;
      let peakTotal = 0;
      await downloadWithProgress(url, dest, {
        timeoutMs: 600000,
        expectedSha256: sha,
        headers: { Accept: '*/*', 'User-Agent': 'GaziMenu-Desktop/app-update' },
        onProgress: (received, total) => {
          if (received > peakRecv) peakRecv = received;
          if (total > peakTotal) peakTotal = total;
          if (!peakTotal || peakTotal <= 0 || received < 0) {
            const mb = peakRecv > 0 ? (peakRecv / (1024 * 1024)).toFixed(1) : '';
            setUpdateProgress({
              status: mb ? `İndiriliyor… ${mb} MB` : 'Güncelleme indiriliyor…',
              percent: -1,
              version: remoteVer,
            });
            return;
          }
          const showTotal = peakRecv > peakTotal * 1.05 ? peakRecv : peakTotal;
          const pct = Math.max(4, Math.min(70, Math.round((peakRecv / showTotal) * 70)));
          const mb = (peakRecv / (1024 * 1024)).toFixed(1);
          const tmb = (showTotal / (1024 * 1024)).toFixed(1);
          setUpdateProgress({
            status: `İndiriliyor… ${mb} / ${tmb} MB`,
            percent: pct,
            version: remoteVer,
          });
        },
      });
    }
  } catch (e) {
    closeUpdateWindow();
    throw e;
  }

  setUpdateProgress({
    status: 'İndirme tamamlandı',
    percent: 70,
    version: remoteVer,
  });

  if (ext === '.zip' || installerType === 'portable_zip') {
    return applyPortableZipAndRelaunch(dest, remoteVer);
  }

  const isNsis = installerType === 'nsis' || /Setup-/i.test(path.basename(url));
  if (isNsis) {
    return spawnSilentNsisAndRelaunch(dest, remoteVer);
  }

  // Portable .exe — gizli çalıştır
  setUpdateProgress({
    status: 'Kurulum uygulanıyor…',
    percent: 85,
    version: remoteVer,
  });
  const child = spawn(dest, [], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
  try {
    app.releaseSingleInstanceLock();
  } catch (_) {
    /* ignore */
  }
  setTimeout(() => {
    try {
      app.quit();
    } catch (_) {
      /* ignore */
    }
  }, 800);
  return { ok: true, updated: true, reason: 'installer_started', path: dest, remoteVersion: remoteVer };
}

module.exports = {
  compareVersions,
  isUpdateAvailable,
  maybeInstallAppUpdate,
  applyPortableZipAndRelaunch,
  downloadWithProgress,
};
