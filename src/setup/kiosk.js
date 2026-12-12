'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { v4: uuidv4 } = require('uuid');
const { getDisplayConfigPath } = require('./paths');

const execFileAsync = promisify(execFile);

async function getOrderedScreens() {
  const script = `
Add-Type -AssemblyName System.Windows.Forms
$primary = [System.Windows.Forms.Screen]::PrimaryScreen
$all = [System.Windows.Forms.Screen]::AllScreens
$rest = $all | Where-Object { $_.DeviceName -ne $primary.DeviceName } | Sort-Object { $_.Bounds.X }, { $_.Bounds.Y }
$ordered = @($primary) + @($rest)
$i = 0
$ordered | ForEach-Object {
  $b = $_.Bounds
  [PSCustomObject]@{ Index = $i; Primary = $_.Primary; X = $b.Left; Y = $b.Top; W = $b.Width; H = $b.Height }
  $i++
} | ConvertTo-Json -Compress
`;
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { windowsHide: true, timeout: 15000 }
  );
  let parsed = JSON.parse(stdout.trim() || '[]');
  if (!Array.isArray(parsed)) parsed = [parsed];
  return parsed;
}

function resolveTerminalId(cfgPath) {
  if (fs.existsSync(cfgPath)) {
    try {
      const old = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      const t = String(old.terminalId || '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '');
      if (t) return t.slice(0, 64);
    } catch (_) {
      /* ignore */
    }
  }
  const hn =
    String(process.env.COMPUTERNAME || 'pc')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toLowerCase() || 'pc';
  return `${hn}-${uuidv4().replace(/-/g, '').slice(0, 8)}`;
}

function addGmTidToUrl(url, terminalId) {
  if (!url || !terminalId || /[?&]gm_tid=/.test(url)) return url;
  return url + (url.includes('?') ? '&' : '?') + 'gm_tid=' + encodeURIComponent(terminalId);
}

/**
 * display-config.json yazar. Ekranlar Electron BrowserWindow ile açılır (Chrome yok).
 */
async function installDisplays(
  gaziRoot,
  otologinUrl,
  ekran2Url = '',
  boardingUrl = '',
  secondaryDisplayMode = 'none'
) {
  const screens = await getOrderedScreens();
  const mode = String(secondaryDisplayMode || 'none').toLowerCase();

  if (!screens.length) throw new Error('Monitör bulunamadı');

  const s0 = screens[0];
  const secondaryWindows = [];

  if (screens.length >= 2) {
    const s1 = screens[1];
    if (mode === 'ekran2') {
      secondaryWindows.push({
        url: 'gm-ui://app/musteri-ekran.html',
        local: true,
        profileSubdir: 'ekran2-m1',
        kiosk: true,
        bounds: { x: s1.X, y: s1.Y, w: s1.W, h: s1.H },
      });
    } else if (mode === 'boarding') {
      if (!boardingUrl) throw new Error('TV board (boarding) linki panelde tanımlı değil');
      secondaryWindows.push({
        url: boardingUrl,
        profileSubdir: 'boarding-m1',
        kiosk: false,
        bounds: { x: s1.X, y: s1.Y, w: s1.W, h: s1.H },
      });
    }
  }

  for (let idx = 2; idx < screens.length; idx++) {
    if (!boardingUrl) continue;
    const sn = screens[idx];
    secondaryWindows.push({
      url: boardingUrl,
      profileSubdir: `boarding-m${idx}`,
      kiosk: false,
      bounds: { x: sn.X, y: sn.Y, w: sn.W, h: sn.H },
    });
  }

  fs.mkdirSync(gaziRoot, { recursive: true });

  const cfgPath = getDisplayConfigPath(gaziRoot);
  const terminalId = resolveTerminalId(cfgPath);
  const menuUrl = addGmTidToUrl(otologinUrl, terminalId);
  for (const w of secondaryWindows) w.url = addGmTidToUrl(w.url, terminalId);

  const cfg = {
    engine: 'electron',
    terminalId,
    menuUrl,
    primaryBounds: { x: s0.X, y: s0.Y, w: s0.W, h: s0.H },
    windows: secondaryWindows,
  };
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf8');
  return cfg;
}

function readDisplayConfig(gaziRoot) {
  const cfgPath = getDisplayConfigPath(gaziRoot);
  if (!fs.existsSync(cfgPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  } catch (_) {
    return null;
  }
}

function getMenuUrlFromConfig(gaziRoot, fallbackUrl = '') {
  const cfg = readDisplayConfig(gaziRoot);
  if (cfg?.menuUrl) return String(cfg.menuUrl).trim();
  const legacy = (cfg?.windows || []).find((w) => w.profileSubdir === 'kiosk-pos');
  if (legacy?.url) return String(legacy.url).trim();
  return String(fallbackUrl || '').trim();
}

/** İkinci ekran pencere listesi (Electron tarafı açar). */
function listSecondaryDisplayWindows(gaziRoot) {
  const cfg = readDisplayConfig(gaziRoot);
  if (!cfg) return [];
  return (cfg.windows || []).filter((w) => w && w.url && w.profileSubdir !== 'kiosk-pos');
}

module.exports = {
  getOrderedScreens,
  installDisplays,
  readDisplayConfig,
  getMenuUrlFromConfig,
  listSecondaryDisplayWindows,
  addGmTidToUrl,
  resolveTerminalId,
  /** @deprecated Chrome yok — boş no-op uyumluluk */
  startSecondaryDisplays: async () => {},
  startAllDisplays: async () => {},
  findChromePath: () => {
    throw new Error('Chrome kullanılmıyor; GaziMenu Electron ile açılır');
  },
};
