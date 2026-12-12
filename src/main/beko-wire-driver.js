'use strict';

const fs = require('fs');
const path = require('path');
const { spawn, spawnSync, execFileSync } = require('child_process');

const DRIVER_VERSION = '2.9.3';
const DRIVER_EXE_NAME = 'TokenX-Connect-Wired-Driver-Setup-v2.9.3.exe';
const STATE_FILE = 'beko-wire-driver-state.json';

let installInFlight = null;

function resolveDriverInstaller(appPath, resourcesPath) {
  const dirs = [
    path.join(appPath || '', 'dist', 'beko-wire-hub'),
    resourcesPath ? path.join(resourcesPath, 'beko-wire-hub') : '',
    resourcesPath ? path.join(resourcesPath, 'app.asar.unpacked', 'dist', 'beko-wire-hub') : '',
    path.join(__dirname, '..', '..', 'dist', 'beko-wire-hub'),
    path.join(__dirname, '..', '..', 'tools', 'gm-beko-wire-hub', 'vendor'),
    path.join(process.cwd(), 'dist', 'beko-wire-hub'),
    path.join(process.cwd(), 'tools', 'gm-beko-wire-hub', 'vendor'),
    'C:\\Program Files\\GaziMenu\\resources\\beko-wire-hub',
    'C:\\Program Files\\GaziMenu\\dist\\beko-wire-hub',
  ].filter(Boolean);

  const nameHints = [
    DRIVER_EXE_NAME,
    'TokenX Connect (Wired) Sürücü Kurulum Aracı v2.9.3.exe',
    'TokenX Connect (Wired) Surucu Kurulum Araci v2.9.3.exe',
  ];

  for (const dir of dirs) {
    for (const name of nameHints) {
      const p = path.join(dir, name);
      if (fs.existsSync(p)) return p;
    }
    try {
      if (!fs.existsSync(dir)) continue;
      const hit = fs.readdirSync(dir).find((f) => {
        const lower = String(f).toLowerCase();
        return (
          lower.endsWith('.exe') &&
          lower.includes('2.9.3') &&
          (lower.includes('wired') || lower.includes('sürücü') || lower.includes('surucu') || lower.includes('driver'))
        );
      });
      if (hit) return path.join(dir, hit);
    } catch (_) {
      /* ignore */
    }
  }
  return '';
}

function readState(userDataPath) {
  try {
    const p = path.join(userDataPath, STATE_FILE);
    if (!fs.existsSync(p)) return {};
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return j && typeof j === 'object' ? j : {};
  } catch (_) {
    return {};
  }
}

function writeState(userDataPath, patch) {
  try {
    const p = path.join(userDataPath, STATE_FILE);
    const next = { ...readState(userDataPath), ...patch, updated_at: new Date().toISOString() };
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(next, null, 2), 'utf8');
    return next;
  } catch (e) {
    console.error('[GaziMenu] Beko Wire driver state yazilamadi: ' + String(e && e.message ? e.message : e));
    return null;
  }
}

/**
 * Token Wire sürücüsü eksik mi?
 * - X30TR WPD/MTP (Microsoft) görünüyorsa kesinlikle eksik/yanlış
 * - State'de 2.9.3 yoksa eksik kabul (ilk kurulum)
 */
function probeWireDriverStatus() {
  const ps = `
$ErrorActionPreference = 'SilentlyContinue'
$need = $false
$reason = 'ok'
$devices = @()
Get-PnpDevice -PresentOnly | Where-Object {
  $_.FriendlyName -match 'X30TR|300TR' -or
  $_.InstanceId -match 'VID_18D1&PID_4EE1' -or
  $_.InstanceId -match 'VID_18D1&PID_4EE2'
} | ForEach-Object {
  $inf = (Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName 'DEVPKEY_Device_DriverInfPath').Data
  $prov = (Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName 'DEVPKEY_Device_DriverProvider').Data
  $devices += [PSCustomObject]@{
    name = $_.FriendlyName
    class = $_.Class
    id = $_.InstanceId
    inf = $inf
    provider = $prov
  }
  if ($_.Class -eq 'WPD' -or ($inf -and $inf -match 'wpdmtp') -or ($_.InstanceId -match 'VID_18D1&PID_4EE')) {
    $need = $true
    $reason = 'wpd_mtp'
  }
}
$uninst = @()
$paths = @(
  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
foreach ($pp in $paths) {
  Get-ItemProperty $pp | Where-Object {
    $_.DisplayName -match 'TokenX Connect|Token X Connect|Wired.*Driver|Sürücü Kurulum|Surucu Kurulum'
  } | ForEach-Object { $uninst += $_.DisplayName }
}
[PSCustomObject]@{
  need = $need
  reason = $reason
  device_count = $devices.Count
  devices = $devices
  uninstall_hits = $uninst
} | ConvertTo-Json -Compress -Depth 5
`;
  try {
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { windowsHide: true, timeout: 25000, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 }
    );
    const j = JSON.parse(String(out || '').trim() || '{}');
    return {
      need: !!j.need,
      reason: String(j.reason || ''),
      deviceCount: Number(j.device_count || 0) || 0,
      devices: Array.isArray(j.devices) ? j.devices : j.devices ? [j.devices] : [],
      uninstallHits: Array.isArray(j.uninstall_hits) ? j.uninstall_hits : j.uninstall_hits ? [j.uninstall_hits] : [],
    };
  } catch (e) {
    return {
      need: false,
      reason: 'probe_fail',
      error: String(e && e.message ? e.message : e),
      deviceCount: 0,
      devices: [],
      uninstallHits: [],
    };
  }
}

function shouldInstallDriver(userDataPath) {
  const state = readState(userDataPath);
  const probe = probeWireDriverStatus();

  // Cihaz WPD/MTP ise kur — ama az önce kurulduysa spam etme (kablo çıkar-tak beklenir)
  if (probe.need) {
    const last = Date.parse(String(state.installed_at || state.updated_at || '')) || 0;
    if (state.ok === true && state.version === DRIVER_VERSION && last && Date.now() - last < 6 * 3600 * 1000) {
      return { install: false, reason: 'wpd_after_recent_install', probe, state };
    }
    return { install: true, reason: probe.reason || 'wpd_mtp', probe, state };
  }

  // Daha önce bu sürüm başarıyla kurulduysa tekrar açma
  if (state.version === DRIVER_VERSION && state.ok === true) {
    return { install: false, reason: 'state_ok', probe, state };
  }

  // İlk Wire açılışı — sürücü paketini bir kez kur
  if (!state.version || state.ok !== true) {
    return { install: true, reason: 'never_installed', probe, state };
  }

  return { install: false, reason: 'skip', probe, state };
}

function runDriverInstallerElevated(exePath, { quiet = true } = {}) {
  // WiX Burn: /install /quiet /norestart
  const argsQuiet = ['/install', '/quiet', '/norestart'];
  const argsUi = ['/install'];
  const argList = quiet ? argsQuiet : argsUi;
  const argStr = argList.map((a) => `'${String(a).replace(/'/g, "''")}'`).join(',');
  const exeEsc = String(exePath).replace(/'/g, "''");
  const ps = `
$p = Start-Process -FilePath '${exeEsc}' -ArgumentList @(${argStr}) -Verb RunAs -PassThru -Wait
if ($null -eq $p) { Write-Output 'exit=-1'; exit 0 }
Write-Output ('exit=' + $p.ExitCode)
`;
  try {
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { windowsHide: true, timeout: 15 * 60 * 1000, encoding: 'utf8', maxBuffer: 1024 * 1024 }
    );
    const m = String(out || '').match(/exit=(-?\d+)/);
    const code = m ? parseInt(m[1], 10) : 0;
    return { ok: code === 0 || code === 3010, code, raw: String(out || '').trim() };
  } catch (e) {
    return { ok: false, code: -1, error: String(e && e.message ? e.message : e) };
  }
}

/**
 * Wire modunda: sürücü yoksa TokenX Connect Wired Setup'ı (yönetici) çalıştır.
 * @returns {Promise<{ok:boolean, skipped?:boolean, installed?:boolean, reason?:string, error?:string}>}
 */
async function ensureBekoWireDriver(opts = {}) {
  if (process.platform !== 'win32') return { ok: true, skipped: true, reason: 'not_win32' };
  if (installInFlight) return installInFlight;

  installInFlight = (async () => {
    const userDataPath = opts.userDataPath || '';
    const decision = shouldInstallDriver(userDataPath);
    if (!decision.install) {
      console.error('[GaziMenu] Beko Wire driver: kurulum gerekmiyor (' + decision.reason + ')');
      return { ok: true, skipped: true, reason: decision.reason, probe: decision.probe };
    }

    const exe = resolveDriverInstaller(opts.appPath || '', opts.resourcesPath || '');
    if (!exe) {
      console.error('[GaziMenu] Beko Wire driver: kurulum exe bulunamadi (' + DRIVER_EXE_NAME + ')');
      return { ok: false, error: 'driver_exe_yok', reason: decision.reason };
    }

    console.error(
      '[GaziMenu] Beko Wire driver kurulum basliyor: ' + path.basename(exe) + ' reason=' + decision.reason
    );
    try {
      const { dialog } = require('electron');
      dialog.showMessageBoxSync({
        type: 'info',
        title: 'Gazi Menü — Beko Wire sürücü',
        message: 'Token X Connect (Wired) sürücüsü kurulacak.',
        detail:
          'Windows yönetici onayı (UAC) isteyebilir. Kurulum bitince ÖKC kablosunu bir kez çıkar-tak yapın; ekranda "Sepet bekleniyor" görünmeli.',
        buttons: ['Tamam'],
        noLink: true,
      });
    } catch (_) {
      /* headless */
    }

    let result = runDriverInstallerElevated(exe, { quiet: true });
    if (!result.ok) {
      console.error('[GaziMenu] Beko Wire driver quiet basarisiz, UI ile deneniyor: ' + (result.error || result.code));
      result = runDriverInstallerElevated(exe, { quiet: false });
    }

    if (result.ok) {
      writeState(userDataPath, {
        version: DRIVER_VERSION,
        ok: true,
        installed_at: new Date().toISOString(),
        installer: path.basename(exe),
        exit_code: result.code,
        reason: decision.reason,
      });
      console.error('[GaziMenu] Beko Wire driver kurulum tamam (exit=' + result.code + ')');
      return { ok: true, installed: true, reason: decision.reason, code: result.code };
    }

    writeState(userDataPath, {
      version: DRIVER_VERSION,
      ok: false,
      last_error: result.error || ('exit_' + result.code),
      reason: decision.reason,
    });
    console.error('[GaziMenu] Beko Wire driver kurulum basarisiz: ' + (result.error || result.code));
    return {
      ok: false,
      installed: false,
      reason: decision.reason,
      error: result.error || ('exit_' + result.code),
      code: result.code,
    };
  })();

  try {
    return await installInFlight;
  } finally {
    installInFlight = null;
  }
}

module.exports = {
  DRIVER_VERSION,
  DRIVER_EXE_NAME,
  resolveDriverInstaller,
  probeWireDriverStatus,
  shouldInstallDriver,
  ensureBekoWireDriver,
};
