'use strict';

/** Token Wire sürücü + native DLL → dist/beko-wire-hub (paket + npm start). */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DEST_DIR = path.join(ROOT, 'dist', 'beko-wire-hub');
const VENDOR = path.join(ROOT, 'tools', 'gm-beko-wire-hub', 'vendor');
const DRIVER_EXE = 'TokenX-Connect-Wired-Driver-Setup-v2.9.3.exe';
const VENDOR_FILES = [
  DRIVER_EXE,
  'IntegrationHub.dll',
  'IntegrationHubCpp.dll',
  'libcrypto-3.dll',
  'libusb-1.0.dll',
  'zlib1.dll',
];

function copyIfNeeded(src, dest) {
  if (!fs.existsSync(src)) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const need = !fs.existsSync(dest) || fs.statSync(dest).size !== fs.statSync(src).size;
  if (need) fs.copyFileSync(src, dest);
  return true;
}

function main() {
  if (!fs.existsSync(VENDOR)) {
    console.warn('[ensure-beko-wire-driver] vendor yok:', VENDOR);
    return 1;
  }
  fs.mkdirSync(DEST_DIR, { recursive: true });
  let ok = 0;
  for (const name of VENDOR_FILES) {
    const src = path.join(VENDOR, name);
    const dest = path.join(DEST_DIR, name);
    if (copyIfNeeded(src, dest)) ok++;
    else console.warn('[ensure-beko-wire-driver] eksik:', name);
  }
  if (ok < VENDOR_FILES.length) return 1;
  console.log('[ensure-beko-wire-driver] hazir:', DEST_DIR);
  return 0;
}

process.exit(main());
