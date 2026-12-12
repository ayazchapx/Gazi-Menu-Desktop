'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function parseSha256Hex(raw) {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^sha256:/, '');
  return /^[0-9a-f]{64}$/.test(s) ? s : '';
}

function requireSha256Hex(raw, label = 'sha256') {
  const h = parseSha256Hex(raw);
  if (!h) throw new Error(`${label} yok veya gecersiz (64 hex SHA-256 zorunlu)`);
  return h;
}

function requireHttpsUpdateUrl(raw, label = 'download_url') {
  const u = String(raw || '').trim();
  if (!u) throw new Error(`${label} bos`);
  let parsed;
  try {
    parsed = new URL(u);
  } catch (_) {
    throw new Error(`${label} gecersiz`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`${label} HTTPS olmali`);
  }
  return u;
}

function authenticodeStatus(filePath) {
  if (process.platform !== 'win32') return 'NotSigned';
  const abs = path.resolve(String(filePath || ''));
  if (!abs || !fs.existsSync(abs)) return 'NotSigned';
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-AuthenticodeSignature -LiteralPath ${JSON.stringify(abs)}).Status`,
      ],
      { encoding: 'utf8', timeout: 20000, windowsHide: true }
    );
    return String(out || '').trim() || 'Unknown';
  } catch (_) {
    return 'Unknown';
  }
}

function runningAppIsSigned() {
  if (process.platform !== 'win32') return false;
  return authenticodeStatus(process.execPath) === 'Valid';
}

/** Imzali kurulumda gelen .exe de Authenticode Valid olmali. Imzasiz filoda atlanir. */
function assertAuthenticodeIfSelfSigned(downloadedPath) {
  if (process.platform !== 'win32') return;
  const ext = path.extname(String(downloadedPath || '')).toLowerCase();
  if (ext !== '.exe' && ext !== '.msi') return;
  if (!runningAppIsSigned()) {
    console.warn('[gm-update] Authenticode atlandi (calisan exe imzasiz)');
    return;
  }
  const st = authenticodeStatus(downloadedPath);
  if (st !== 'Valid') {
    throw new Error(`Guncelleme imzasi gecersiz (Authenticode ${st})`);
  }
}

module.exports = {
  parseSha256Hex,
  requireSha256Hex,
  requireHttpsUpdateUrl,
  authenticodeStatus,
  runningAppIsSigned,
  assertAuthenticodeIfSelfSigned,
};
