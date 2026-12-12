'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

let hubChild = null;
let hubPort = 18787;

/** Token X Connect Wired — IntegrationHub şirket kimliği (işletme adı değil). */
const TOKEN_WIRE_FIRMA = 'TOKEN FINTECH';

function resolveBekoWireFirma(cihazOrName) {
  const raw =
    typeof cihazOrName === 'string'
      ? cihazOrName
      : String(
          (cihazOrName && (cihazOrName.firma_adi || cihazOrName.firma || cihazOrName.company)) || ''
        );
  const name = String(raw || '').trim();
  if (/^token(\s+fintech)?$/i.test(name)) return TOKEN_WIRE_FIRMA;
  // Panel "GaziMenu" / işletme unvanı Token X Connect'te kayıtlı şirket değildir
  return TOKEN_WIRE_FIRMA;
}

function resolveHubDir(appPath, resourcesPath) {
  const candidates = [
    path.join(appPath, 'dist', 'beko-wire-hub'),
    path.join(__dirname, '..', 'beko-wire-hub'),
    path.join(__dirname, '..', '..', 'dist', 'beko-wire-hub'),
    path.join(appPath, 'tools', 'gm-beko-wire-hub', 'publish'),
    resourcesPath ? path.join(resourcesPath, 'beko-wire-hub') : '',
    resourcesPath ? path.join(resourcesPath, 'app.asar.unpacked', 'dist', 'beko-wire-hub') : '',
    path.join(process.cwd(), 'dist', 'beko-wire-hub'),
    'C:\\Program Files\\GaziMenu\\resources\\beko-wire-hub',
    'C:\\Program Files\\GaziMenu\\dist\\beko-wire-hub',
  ].filter(Boolean);
  for (const dir of candidates) {
    const exe = path.join(dir, 'gm-beko-wire-hub.exe');
    if (fs.existsSync(exe)) return dir;
  }
  return '';
}

function stopBekoWireHub() {
  if (hubChild) {
    try {
      hubChild.kill();
    } catch (_) {
      /* ignore */
    }
    hubChild = null;
  }
  try {
    const { spawnSync } = require('child_process');
    spawnSync('taskkill', ['/F', '/IM', 'gm-beko-wire-hub.exe'], { windowsHide: true, timeout: 4000 });
  } catch (_) {
    /* ignore */
  }
}

function ensureHubNativeDlls(dir) {
  // Paket: x86 exe + IntegrationHub.dll + cpp-DLL/Win32 (Cpp, libcrypto-3, libusb, zlib).
  // x64 libcrypto-3-x64 / libusb karistirma.
}

/**
 * Beko Wire Hub — IntegrationHub localhost HTTP.
 * Yalnız WIRE modunda çağırın; Cloud'a dokunmaz.
 */
function startBekoWireHub(opts = {}) {
  stopBekoWireHub();
  const dir = resolveHubDir(opts.appPath || '', opts.resourcesPath || '');
  if (!dir) {
    console.error('[GaziMenu] Beko Wire Hub exe bulunamadi (dist/beko-wire-hub)');
    return { ok: false, error: 'hub_exe_yok' };
  }
  console.error('[GaziMenu] Beko Wire Hub dir=' + dir);
  ensureHubNativeDlls(dir);
  const exe = path.join(dir, 'gm-beko-wire-hub.exe');
  hubPort = parseInt(opts.port, 10) || 18787;
  // IntegrationHub.POSCommunication.getInstance("TOKEN FINTECH")
  const firma = resolveBekoWireFirma(opts.firma);
  try {
    hubChild = spawn(exe, ['--port', String(hubPort), '--firma', firma], {
      cwd: dir,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    hubChild.stdout.on('data', (buf) => {
      const line = String(buf || '').trim();
      if (line) console.error('[beko-wire-hub] ' + line);
    });
    hubChild.stderr.on('data', (buf) => {
      const line = String(buf || '').trim();
      if (line) console.error('[beko-wire-hub] ' + line);
    });
    hubChild.on('exit', (code) => {
      console.error('[GaziMenu] Beko Wire Hub cikis: ' + code);
      hubChild = null;
    });
    return { ok: true, port: hubPort, dir };
  } catch (e) {
    hubChild = null;
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

function bekoWireHubStatus() {
  return {
    running: !!hubChild,
    port: hubPort,
    pid: hubChild && hubChild.pid ? hubChild.pid : 0,
  };
}

module.exports = {
  startBekoWireHub,
  stopBekoWireHub,
  bekoWireHubStatus,
  resolveHubDir,
  resolveBekoWireFirma,
  TOKEN_WIRE_FIRMA,
};
