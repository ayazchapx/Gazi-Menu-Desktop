'use strict';

const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');
const {
  isAllowedPanelFetchUrl,
  isAllowedExternalUrl,
  denyUnlessGmUi,
  denyUnlessGmPos,
  denyUnlessTrusted,
  denyUnlessFileRenderer,
  senderHref,
  hrefFromWebContents,
  isAyarlarKonumUrl,
} = require('./origin-guard');
const { PrintAgentRunner } = require('../agent/agent-runner');
const { OkcAgentRunner } = require('../okc-agent/okc-runner');
const {
  runSetup,
  isSetupComplete,
  loadSetupState,
  applyDisplayConfig,
  getConfigPath,
} = require('../setup/installer');
const { syncDesktopFromPanel, patchOkcCihaz, loadYamlConfig, fetchPanelOkcCihaz } = require('../setup/startup-sync');
const {
  syncOkcBundleFromPanel,
  getCachedOkcBundle,
  startOkcBundleChild,
  stopOkcBundleChild,
} = require('../setup/okc-bundle-sync');
const { syncPanelUiFromPanel, syncPanelUiFromPublic } = require('../setup/panel-ui-sync');
const { maybeInstallAppUpdate } = require('../setup/app-auto-update');
const { parseApplyUpdateArgs, runApplyUpdateMode } = require('../setup/apply-update-mode');
const { readPanelBaseUrl, getGaziRoot } = require('../setup/paths');
const { loadSettings, saveSettings, normalizeWindowMode, settingsForRenderer } = require('../setup/settings');
const {
  getCustomerDisplayVideoMeta,
  pickCustomerDisplayVideo,
  clearCustomerDisplayVideo,
} = require('../setup/customer-display-video');
const {
  getOrderedScreens,
  listSecondaryDisplayWindows,
  getMenuUrlFromConfig,
  readDisplayConfig,
} = require('../setup/kiosk');
const { LanHubManager } = require('../lan');
const { resolveDataRoots, DEFAULT_INSTALL_ROOT } = require('../setup/paths');
const { migrateLegacyIntoInstallRoot } = require('../setup/migrate-legacy');
const {
  registerPanelUiSchemePrivileged,
  registerPanelUiProtocolHandler,
  localUiEntryUrl,
  localCustomerDisplayUrl,
} = require('../setup/panel-ui-protocol');
const { registerMediaProtocolHandler, prefetchMediaUrls, prefetchFromBootstrap } = require('../setup/media-cache');
const { OfflineDiskCache } = require('../setup/offline-disk');
const { printJobLocal, warmPrintRaster, warmRasterWindow } = require('../lan/print-local');
const { listWindowsPrinters } = require('../agent/transport-win32');
const {
  startBekoWireHub,
  stopBekoWireHub,
  bekoWireHubStatus,
  resolveBekoWireFirma,
} = require('./beko-wire-hub');
const { ensureBekoWireDriver } = require('./beko-wire-driver');

const APP_NAME = 'Gazi Menü';
/** Chromium User-Agent / protocol başlığı Latin-1 olmak zorunda — ü burada kırılır. */
const APP_NAME_CHROMIUM = 'GaziMenu';

function asciiUserAgent(ua) {
  return String(ua || '')
    .replace(/Gazi Men[^\x00-\x7F]*/gi, APP_NAME_CHROMIUM)
    .replace(/[^\x00-\x7F]/g, '');
}

function applyAsciiUserAgent(ses) {
  try {
    const raw = String(
      (ses && typeof ses.getUserAgent === 'function' && ses.getUserAgent()) ||
        app.userAgentFallback ||
        ''
    );
    const next = asciiUserAgent(raw);
    if (!next) return;
    if (ses && typeof ses.setUserAgent === 'function') ses.setUserAgent(next);
    app.userAgentFallback = next;
  } catch (_) {
    /* ignore */
  }
}

const __gmApplyMode = process.argv.includes('--gm-apply-update');

// gm-ui:// + gm-media:// — app ready öncesi kayıt zorunlu
registerPanelUiSchemePrivileged();

// Kurulum: Program Files | Veri: %APPDATA%\\GaziMenu\\data
const __gmRoots = resolveDataRoots(process.execPath, app.isPackaged);
try {
  app.setPath('userData', __gmRoots.userData);
  app.setPath('sessionData', path.join(__gmRoots.userData, 'session'));
} catch (eSetPath) {
  console.error('[GaziMenu] userData yolu ayarlanamadi:', eSetPath);
}
process.env.GM_GAZI_ROOT = __gmRoots.gaziRoot;
process.env.GM_INSTALL_ROOT = __gmRoots.installRoot;
process.env.GM_DATA_ROOT = __gmRoots.dataRoot;
if (!__gmApplyMode) {
  try {
    const mig = migrateLegacyIntoInstallRoot(__gmRoots.installRoot, __gmRoots.dataRoot);
    if (mig.copied > 0) {
      console.error(
        `[GaziMenu] Eski veri tasindi (${mig.copied} dosya): ${mig.sources.join(' | ')} → ${__gmRoots.dataRoot}`
      );
    }
  } catch (eMig) {
    console.error('[GaziMenu] migrate:', eMig.message || eMig);
  }
  try {
    saveSettings(__gmRoots.userData, { gaziRoot: __gmRoots.installRoot });
  } catch (_) {
    /* ignore */
  }
}
const __gmOffline = new OfflineDiskCache({
  dataRoot: __gmRoots.dataRoot,
  installRoot: __gmRoots.installRoot,
});
try {
  __gmOffline.ensureLayout();
  console.error(`[GaziMenu] Offline: ${__gmOffline.offlineDir}`);
} catch (_) {
  /* ignore */
}
console.error(`[GaziMenu] Kurulum kok: ${__gmRoots.installRoot}`);
console.error(`[GaziMenu] Veri: ${__gmRoots.userData}`);
console.error('[GaziMenu] UI: local panel-ui (gm-ui://) · veri: panel API');
console.error('[GaziMenu] Ekranlar: Electron (Google Chrome kullanilmaz)');
if (__gmRoots.writable === false) {
  console.error(
    '[GaziMenu] KRITIK: AppData yazilamiyor — %APPDATA%\\GaziMenu erisimini kontrol edin.'
  );
}

/** Düşük donanım: HW acceleration app.ready öncesi kapatılmalı */
(function applyLowGpuPolicy() {
  if (__gmApplyMode) return;
  try {
    const s = loadSettings(__gmRoots.userData);
    if (s.lowGpuMode === false) {
      console.error('[GaziMenu] GPU: donanim hizlandirma acik');
      return;
    }
    app.disableHardwareAcceleration();
    app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
    console.error('[GaziMenu] GPU: dusuk donanim modu (yazilim grafik)');
  } catch (eGpu) {
    try {
      app.disableHardwareAcceleration();
    } catch (_) {
      /* ignore */
    }
    console.error('[GaziMenu] GPU: dusuk donanim (varsayilan)', eGpu && eGpu.message ? eGpu.message : eGpu);
  }
})();

process.on('uncaughtException', (err) => {
  console.error('[GaziMenu] uncaughtException:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[GaziMenu] unhandledRejection:', reason);
});

let tray = null;
let setupWindow = null;
let settingsWindow = null;
let menuWindow = null;
let paymentWindow = null;
let splashWindow = null;
/** @type {import('electron').BrowserWindow[]} */
let secondaryWindows = [];
/** Son müşteri ekranı durumu — geç açılan 2. pencereye tekrar gönderilir */
let lastCustomerDisplayPayload = { mode: 'idle' };
let agentRunner = null;
let agentLoop = null;
let okcAgentRunner = null;
let okcAgentLoop = null;
let lanHub = null;
let geoOnceUntil = 0;
let injectMenuHostFlags = null;

if (process.platform === 'win32') {
  app.setAppUserModelId('com.gazimenu.desktop');
}
try {
  app.setName(APP_NAME_CHROMIUM);
} catch (_) {
  /* ignore */
}

function isProduction() {
  return app.isPackaged;
}

function isDevToolsShortcut(input) {
  if (!input || input.type !== 'keyDown') return false;
  const key = String(input.key || '');
  if (key === 'F12') return true;
  const letter = key.length === 1 ? key.toUpperCase() : key;
  if (input.control && input.shift && (letter === 'I' || letter === 'J' || letter === 'C')) return true;
  if (input.meta && input.alt && letter === 'I') return true;
  return false;
}

function hardenWindow(win) {
  win.setMenuBarVisibility(false);
  try {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  } catch (_) {
    /* ignore */
  }
  const allowDevTools = !isProduction();
  win.webContents.on('before-input-event', (event, input) => {
    if (!isDevToolsShortcut(input)) return;
    event.preventDefault();
    if (!allowDevTools) return;
    if (win.webContents.isDevToolsOpened()) {
      win.webContents.closeDevTools();
    } else {
      win.webContents.openDevTools({ mode: 'detach' });
    }
  });
  if (!allowDevTools) {
    win.webContents.on('devtools-opened', () => {
      try {
        win.webContents.closeDevTools();
      } catch (_) {
        /* ignore */
      }
    });
  }
}

function resolveAssetPath(fileName) {
  const bases = [];
  if (app.isPackaged) {
    bases.push(path.join(process.resourcesPath, 'app.asar.unpacked', 'assets'));
    bases.push(path.join(process.resourcesPath, 'assets'));
  }
  bases.push(path.join(app.getAppPath(), 'assets'));
  bases.push(path.join(__dirname, '..', '..', 'assets'));

  for (const base of bases) {
    const p = path.join(base, fileName);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function loadAppIcon() {
  // Gerçek PNG önce (yanlış uzantılı JPEG / bozuk ICO görev çubuğunda boş kalır)
  for (const name of ['favicon-32.png', 'favicon.png', 'icon.ico', 'favicon.ico']) {
    const p = resolveAssetPath(name);
    if (!p) continue;
    try {
      const img = nativeImage.createFromPath(p);
      if (img && !img.isEmpty()) return img;
    } catch (_) {
      /* next */
    }
  }
  return nativeImage.createEmpty();
}

/** Görev çubuğu / tray için 16–32px */
function loadSmallAppIcon(px = 32) {
  const base = loadAppIcon();
  if (base.isEmpty()) return base;
  try {
    const size = Math.max(16, Math.min(64, Number(px) || 32));
    return base.resize({ width: size, height: size, quality: 'best' });
  } catch (_) {
    return base;
  }
}

function getIconPath() {
  return (
    resolveAssetPath('favicon.ico') ||
    resolveAssetPath('icon.ico') ||
    resolveAssetPath('favicon.png')
  );
}

/** Windows görev çubuğu / başlık ikonu — PNG nativeImage güvenilir */
function applyWindowIcon(win) {
  if (!win || win.isDestroyed()) return;
  const icon = loadAppIcon();
  const small = loadSmallAppIcon(32);
  try {
    if (!small.isEmpty()) {
      win.setIcon(small);
      return;
    }
    if (!icon.isEmpty()) {
      win.setIcon(icon);
      return;
    }
  } catch (_) {
    /* ignore */
  }
  // Son çare: dosya yolu (.ico)
  try {
    const iconPath = getIconPath();
    if (iconPath) win.setIcon(iconPath);
  } catch (_) {
    /* ignore */
  }
}

function looksLikeHostedPaymentHtml(html) {
  const s = String(html || '');
  if (s.length < 20 || s.length > 900000) return false;
  if (/<form[^>]*action\s*=\s*['"]\s*(javascript|vbscript|data|file):/i.test(s)) return false;
  if (!/<form[\s>]/i.test(s) && !/<html[\s>]/i.test(s)) return false;
  return /nkolayislem|paynkolay|gm-pnk-form|tosla|paycell|param\.com\.tr|Vpos|3dsecure|3d-secure|PaReq|TermUrl/i.test(
    s
  );
}

function wrapPaymentHtmlDocument(inner) {
  const raw = String(inner || '').trim();
  if (/^<!DOCTYPE/i.test(raw) || /^<html[\s>]/i.test(raw)) return raw;
  let form = raw;
  const m = raw.match(/<form\b[\s\S]*?<\/form>/i);
  if (m) {
    form = m[0].replace(/\s+target\s*=\s*(['"]).*?\1/gi, '');
  }
  return (
    '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Kart ödemesi</title>' +
    '<style>html,body{margin:0;height:100%;background:#fff;font-family:system-ui,sans-serif}' +
    '#gm-pay-wait{padding:28px;color:#334155;font-size:15px}</style></head><body>' +
    '<p id="gm-pay-wait">Güvenli ödeme sayfası açılıyor…</p>' +
    form +
    '<script>(function(){var f=document.getElementById("gm-pnk-form")||document.querySelector("form");' +
    'if(!f){var w=document.getElementById("gm-pay-wait");if(w)w.textContent="Ödeme formu bulunamadı.";return;}' +
    'f.removeAttribute("target");f.setAttribute("target","_self");try{f.submit();}catch(e){}})();</script>' +
    '</body></html>'
  );
}

function notifyPaymentClosed(detail) {
  try {
    if (menuWindow && !menuWindow.isDestroyed()) {
      menuWindow.webContents.send('gm-payment-closed', detail || {});
    }
  } catch (_) {
    /* ignore */
  }
}

function openHostedPaymentWindow(html) {
  return new Promise((resolve) => {
    try {
      if (paymentWindow && !paymentWindow.isDestroyed()) {
        try {
          paymentWindow.close();
        } catch (_) {
          /* ignore */
        }
        paymentWindow = null;
      }
      const dir = path.join(app.getPath('temp'), 'gm-pay');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'pay-' + Date.now() + '.html');
      fs.writeFileSync(file, wrapPaymentHtmlDocument(html), 'utf8');

      const winIcon = loadAppIcon();
      const win = new BrowserWindow({
        width: 720,
        height: 920,
        minWidth: 480,
        minHeight: 640,
        title: 'Kart ödemesi',
        icon: winIcon.isEmpty() ? undefined : winIcon,
        autoHideMenuBar: true,
        parent: menuWindow && !menuWindow.isDestroyed() ? menuWindow : undefined,
        modal: false,
        show: false,
        backgroundColor: '#ffffff',
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          webSecurity: true,
          allowRunningInsecureContent: false,
          devTools: !isProduction(),
        },
      });
      paymentWindow = win;
      let finished = false;
      win.setMenuBarVisibility(false);
      applyWindowIcon(win);

      win.webContents.setWindowOpenHandler(({ url }) => {
        try {
          const u = new URL(String(url || ''));
          if (u.protocol === 'https:' || u.protocol === 'http:') {
            return {
              action: 'allow',
              overrideBrowserWindowOptions: {
                width: 720,
                height: 800,
                autoHideMenuBar: true,
                webPreferences: {
                  contextIsolation: true,
                  nodeIntegration: false,
                  sandbox: true,
                  webSecurity: true,
                },
              },
            };
          }
        } catch (_) {
          /* ignore */
        }
        return { action: 'deny' };
      });

      const finish = (detail) => {
        if (finished) return;
        finished = true;
        notifyPaymentClosed(detail || { ok: true });
        try {
          if (!win.isDestroyed()) win.close();
        } catch (_) {
          /* ignore */
        }
      };

      const onMainNav = (_e, url) => {
        const s = String(url || '');
        if (!s || s.startsWith('file:')) return;
        if (isAllowedExternalUrl(s)) finish({ ok: true, url: s });
      };
      win.webContents.on('did-navigate', onMainNav);
      win.webContents.on('did-navigate-in-page', onMainNav);
      win.webContents.on('did-create-window', (child) => {
        try {
          child.webContents.on('did-navigate', onMainNav);
        } catch (_) {
          /* ignore */
        }
      });
      win.webContents.on('will-navigate', (e, url) => {
        const s = String(url || '');
        if (s.startsWith('file:')) return;
        try {
          const u = new URL(s);
          if (u.protocol === 'https:' || u.protocol === 'http:') return;
        } catch (_) {
          /* ignore */
        }
        try {
          e.preventDefault();
        } catch (_) {
          /* ignore */
        }
      });
      win.webContents.on('did-fail-load', (_e, code, desc, url, isMain) => {
        if (!isMain || code === -3) return;
        console.error('[GaziMenu] payment load:', code, desc, url);
      });
      win.on('closed', () => {
        paymentWindow = null;
        try {
          fs.unlinkSync(file);
        } catch (_) {
          /* ignore */
        }
        if (!finished) notifyPaymentClosed({ ok: true, closed: true });
      });
      win.once('ready-to-show', () => {
        if (!win.isDestroyed()) {
          win.show();
          win.focus();
        }
      });

      win
        .loadFile(file)
        .then(() => resolve({ ok: true }))
        .catch((err) => {
          resolve({ ok: false, error: String(err && err.message ? err.message : err) });
        });
    } catch (e) {
      resolve({ ok: false, error: String(e && e.message ? e.message : e) });
    }
  });
}

function getPreloadPath() {
  return path.join(app.getAppPath(), 'dist', 'preload', 'setup-preload.js');
}

function createTray() {
  const icon = loadSmallAppIcon(16);
  if (icon.isEmpty()) {
    tray = new Tray(nativeImage.createEmpty());
  } else {
    tray = new Tray(icon);
  }
  tray.setToolTip(APP_NAME);
  refreshTrayMenu();
}

function refreshTrayMenu() {
  const userData = app.getPath('userData');
  const configured = isSetupComplete(userData);
  const items = [
    { label: APP_NAME, enabled: false },
    { type: 'separator' },
  ];

  if (configured) {
    items.push({
      label: 'Menüyü Aç',
      click: () => launchDisplays().catch((e) => showError(String(e))),
    });
    items.push({
      label: 'Yazdırma ajanını yeniden başlat',
      click: () => restartAgent(),
    });
    items.push({
      label: 'OKC ajanını yeniden başlat',
      click: () => restartOkcAgent(),
    });
    const lanLabel = lanHub && lanHub.getStatus && lanHub.getStatus().lan_base_url
      ? `LAN: ${lanHub.getStatus().lan_base_url}`
      : 'LAN hub yeniden başlat';
    items.push({
      label: lanLabel,
      click: () => startLanHub().catch((e) => showError(String(e))),
    });
    items.push({
      label: 'Ayarlar',
      click: () => openSettingsWindow(),
    });
  }

  items.push({
    label: configured ? 'Kurulumu yeniden yap' : 'Kurulum',
    click: () => openSetupWindow(),
  });
  items.push({ type: 'separator' });
  items.push({ label: 'Çıkış', click: () => app.quit() });

  tray.setContextMenu(Menu.buildFromTemplate(items));
}

function showError(msg) {
  if (setupWindow && !setupWindow.isDestroyed()) {
    setupWindow.webContents.send('setup-error', msg);
    return;
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('settings-error', msg);
    return;
  }
  const { dialog } = require('electron');
  dialog.showErrorBox(APP_NAME, msg);
}

function openBrowserWindow(htmlFile, title, width, height) {
  const icon = loadAppIcon();
  const isSetup = String(htmlFile || '').indexOf('setup/') === 0;
  const win = new BrowserWindow({
    width,
    height,
    title,
    icon: icon.isEmpty() ? undefined : icon,
    resizable: isSetup,
    maximizable: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !isProduction(),
    },
  });
  applyWindowIcon(win);
  hardenWindow(win);
  win.loadFile(path.join(app.getAppPath(), 'renderer', htmlFile));
  return win;
}

function openSetupWindow() {
  if (setupWindow && !setupWindow.isDestroyed()) {
    setupWindow.focus();
    return;
  }
  setupWindow = openBrowserWindow('setup/index.html', `${APP_NAME} Kurulum`, 540, 760);
  setupWindow.on('closed', () => {
    setupWindow = null;
  });
}

function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = openBrowserWindow('settings/index.html', `${APP_NAME} Ayarlar`, 480, 620);
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

async function startAgent() {
  stopAgent();
  const configPath = getConfigPath(app.getPath('userData'));
  if (!fs.existsSync(configPath)) return;

  // Yerel yazdırma ajansız çalışır; online kuyruk için token gerekir
  try {
    const { loadConfig } = require('../agent/config');
    const cfg = loadConfig(configPath);
    const token = String((cfg && cfg.token) || '').trim();
    if (!token) {
      return;
    }
  } catch (_) {
    /* devam */
  }

  agentRunner = new PrintAgentRunner(configPath);
  agentLoop = agentRunner.run().catch((e) => {
    if (!app.isQuitting) {
      showError(`Yazdirma ajani durdu: ${e.message}`);
      setTimeout(() => startAgent(), 5000);
    }
  });
}

function stopAgent() {
  if (agentRunner) {
    agentRunner.stop();
    agentRunner = null;
  }
  agentLoop = null;
}

function restartAgent() {
  stopAgent();
  return startAgent();
}

function getServicesStatus() {
  if (lanHub && typeof lanHub.refreshSnapshot === 'function') {
    try {
      lanHub.refreshSnapshot();
    } catch (_) {
      /* ignore */
    }
  }
  const lanSt = lanHub && typeof lanHub.getStatus === 'function' ? lanHub.getStatus() : null;
  const candidates = Array.isArray(lanSt && lanSt.candidates) ? lanSt.candidates : [];
  let lanIp = lanSt && lanSt.lan_ip ? String(lanSt.lan_ip).trim() : '';
  if (!lanIp || lanIp === '0.0.0.0') {
    lanIp = candidates[0] ? String(candidates[0]).trim() : '';
  }
  const lanPort = lanSt && lanSt.lan_port ? Number(lanSt.lan_port) : 0;
  return {
    printAgent: {
      running: !!(agentRunner && agentLoop),
      label: 'Yazdırma ajanı',
    },
    okcAgent: {
      running: !!okcAgentRunner,
      label: 'OKC ajanı',
    },
    bekoWireHub: {
      running: !!bekoWireHubStatus().running,
      label: 'Beko Wire Hub',
      ...bekoWireHubStatus(),
    },
    lanHub: {
      running: !!(lanSt && lanSt.listening),
      label: 'LAN hub',
      url: lanIp && lanPort ? `http://${lanIp}:${lanPort}` : lanSt && lanSt.lan_base_url ? String(lanSt.lan_base_url) : '',
      ip: lanIp,
      port: lanPort,
      candidates,
    },
  };
}

function buildDesktopBootstrap(userData) {
  const settings = loadSettings(userData, app.getAppPath());
  let terminalId = '';
  try {
    const cfg = readDisplayConfig(getGaziRoot(userData));
    terminalId = String((cfg && cfg.terminalId) || '').trim();
  } catch (_) {
    terminalId = '';
  }
  return {
    settings: settingsForRenderer(settings),
    services: getServicesStatus(),
    terminalId,
    at: Date.now(),
  };
}

async function restartService(name) {
  const key = String(name || '').toLowerCase();
  if (key === 'print' || key === 'printagent' || key === 'yazdirma') {
    await restartAgent();
    return { ok: true, service: 'printAgent', services: getServicesStatus() };
  }
  if (key === 'okc' || key === 'okcagent') {
    await restartOkcAgent();
    return { ok: true, service: 'okcAgent', services: getServicesStatus() };
  }
  if (key === 'lan' || key === 'lanhub') {
    await startLanHub();
    return { ok: true, service: 'lanHub', services: getServicesStatus() };
  }
  return { ok: false, error: 'unknown_service', services: getServicesStatus() };
}

async function startOkcAgent() {
  stopOkcAgent();
  const configPath = getConfigPath(app.getPath('userData'));
  if (!fs.existsSync(configPath)) {
    console.error('[GaziMenu] OKC ajani: config.yaml bulunamadi');
    return;
  }

  const { loadOkcConfig, resolveOkcFromConfig } = require('../okc-agent/config');
  const preview = resolveOkcFromConfig(configPath, loadOkcConfig(configPath));
  if (!preview.enabled || !preview.url || !preview.token) {
    console.error(
      '[GaziMenu] OKC ajani kapali — config.yaml icinde okc.api_url/token eksik. Panel > Entegrasyon aktif mi? Setup\'i yeniden baslatin.'
    );
    return;
  }

  // Beko Wire Hub = IntegrationHub (DLL) + localhost:18787
  // Ornek: POSCommunication.getInstance("TOKEN FINTECH") → sendBasket(json)
  // Cloud (Token API) bu process'i kullanmaz.
  if (process.platform === 'win32') {
    try {
      let liveCihaz = null;
      try {
        const live = await fetchPanelOkcCihaz(configPath, { cacheToYaml: true });
        if (live && live.ok && live.cihaz) liveCihaz = live.cihaz;
      } catch (_) {
        /* yaml yedek */
      }
      const cfg = loadOkcConfig(configPath) || {};
      const okc = cfg.okc && typeof cfg.okc === 'object' ? cfg.okc : {};
      const { isBekoCloudCihaz, isExplicitWireType } = require('../okc-agent/okc-cihaz-normalize');
      const { mergeLivePreferred } = require('../okc-agent/okc-cihaz-normalize');
      const yamlCihaz = okc.cihaz && typeof okc.cihaz === 'object' ? okc.cihaz : {};
      const cihaz = mergeLivePreferred(liveCihaz, {}, yamlCihaz);
      const marka = String(okc.marka || cfg.marka || cihaz.marka || '').toLowerCase();
      const tip = String(cihaz.connection_type || '')
        .toUpperCase()
        .replace(/[- ]/g, '_');
      const isCloud = isBekoCloudCihaz(cihaz) && !isExplicitWireType(cihaz);
      const wantWire =
        marka === 'beko' &&
        (isExplicitWireType(cihaz) ||
          (!isCloud &&
            (tip === '' ||
              tip.includes('WIRE') ||
              tip.includes('HUB') ||
              tip.includes('KABLO') ||
              tip.includes('USB') ||
              tip.includes('SERIAL'))));
      if (wantWire) {
        // Token X Connect Wired sürücü yoksa / X30TR WPD ise kurulum aracını çalıştır
        try {
          const drv = await ensureBekoWireDriver({
            userDataPath: app.getPath('userData'),
            appPath: app.getAppPath(),
            resourcesPath: process.resourcesPath,
          });
          if (drv && drv.installed) {
            console.error('[GaziMenu] Beko Wire driver kuruldu — Hub yeniden baslatilacak');
          } else if (drv && !drv.ok && !drv.skipped) {
            console.error('[GaziMenu] Beko Wire driver: ' + (drv.error || drv.reason || 'basarisiz'));
          }
        } catch (eDrv) {
          console.error(
            '[GaziMenu] Beko Wire driver hata: ' + String(eDrv && eDrv.message ? eDrv.message : eDrv)
          );
        }
        // Token X Connect Wired: getInstance("TOKEN FINTECH") — işletme adı değil
        const firma = resolveBekoWireFirma(cihaz);
        const hub = startBekoWireHub({
          appPath: app.getAppPath(),
          resourcesPath: process.resourcesPath,
          firma,
          port: 18787,
        });
        if (hub.ok) {
          console.error(`[GaziMenu] Beko Wire Hub baslatildi :${hub.port} firma=${firma}`);
        } else {
          console.error(`[GaziMenu] Beko Wire Hub: ${hub.error || 'basarisiz'}`);
        }
      }
    } catch (eHub) {
      console.error('[GaziMenu] Beko Wire Hub hata: ' + String(eHub && eHub.message ? eHub.message : eHub));
    }
  }

  const panelBundle = getCachedOkcBundle(app.getPath('userData'));
  let usePanelBundle = Boolean(panelBundle);
  // npm start / unpackaged: her zaman dist içindeki ajan (hot cache geride kalmasın)
  if (!app.isPackaged) {
    usePanelBundle = false;
    console.error('[GaziMenu] Gelistirme: yerlesik OKC ajani (dist) — hot-update kapali.');
  } else if (usePanelBundle) {
    try {
      const hot = require(panelBundle);
      const cfgAll = loadOkcConfig(configPath) || {};
      const okcBlk = cfgAll.okc && typeof cfgAll.okc === 'object' ? cfgAll.okc : {};
      const markaCfg = String(okcBlk.marka || cfgAll.marka || '').toLowerCase();
      // Hot bundle beko destekliyorsa onu kullan (eski asar geride kalmasin).
      const { SUPPORTED: localSupported } = require('../okc-agent/client-factory');
      const hotHasSupported =
        hot &&
        typeof hot.createOkcClient === 'function' &&
        hot.SUPPORTED &&
        typeof hot.SUPPORTED.has === 'function';
      if (hotHasSupported && hot.SUPPORTED.has('beko')) {
        console.error('[GaziMenu] OKC ajani panel/local hot bundle (beko) ile baslatilacak.');
        usePanelBundle = true;
      } else if (localSupported.has('beko') && markaCfg === 'beko') {
        console.error('[GaziMenu] Beko: yerlesik OKC ajani kullanilacak (hot bundle beko yok).');
        usePanelBundle = false;
      } else {
      let hotEksik = [];
      if (hotHasSupported) {
        for (const m of localSupported) {
          if (!hot.SUPPORTED.has(m)) hotEksik.push(m);
        }
      }
      if (!hotHasSupported) {
        console.error('[GaziMenu] Panel OKC bundle eksik/eski; yerlesik ajan kullanilacak.');
        usePanelBundle = false;
      } else if (hotEksik.length) {
        console.error(
          `[GaziMenu] Panel OKC bundle eksik marka (${hotEksik.join(', ')}); yerlesik ajan kullanilacak.`
        );
        usePanelBundle = false;
      } else if (markaCfg && !hot.SUPPORTED.has(markaCfg)) {
        console.error(
          `[GaziMenu] Panel OKC bundle markayi desteklemiyor (${markaCfg}); yerlesik ajan kullanilacak.`
        );
        usePanelBundle = false;
      }
      }
    } catch (eHot) {
      console.error(
        '[GaziMenu] Panel OKC bundle yuklenemedi, yerlesik ajan: ' +
          String(eHot && eHot.message ? eHot.message : eHot)
      );
      usePanelBundle = false;
    }
  }
  if (usePanelBundle) {
    console.error(`[GaziMenu] OKC ajani panel bundle ile baslatiliyor: ${panelBundle}`);
    const child = startOkcBundleChild(panelBundle, configPath);
    okcAgentRunner = { stop: stopOkcBundleChild };
    okcAgentLoop = new Promise((resolve) => {
      child.once('exit', (code) => {
        resolve(code);
        if (!app.isQuitting && code !== 0) {
          showError(`OKC ajani durdu: cikis kodu ${code}`);
          setTimeout(() => startOkcAgent(), 8000);
        }
      });
    });
    okcAgentLoop.catch((e) => {
      if (!app.isQuitting) {
        showError(`OKC ajani durdu: ${e.message}`);
        setTimeout(() => startOkcAgent(), 8000);
      }
    });
    return;
  }

  okcAgentRunner = new OkcAgentRunner(configPath);
  okcAgentLoop = okcAgentRunner.run().catch((e) => {
    if (!app.isQuitting) {
      showError(`OKC ajani durdu: ${e.message}`);
      setTimeout(() => startOkcAgent(), 8000);
    }
  });
}

function stopOkcAgent() {
  stopBekoWireHub();
  if (okcAgentRunner) {
    okcAgentRunner.stop();
    okcAgentRunner = null;
  }
  stopOkcBundleChild();
  okcAgentLoop = null;
}

/** OKC yeniden baslatmayi gerektiren alanlar (token/link degisince). */
function okcRestartFingerprint(configPath) {
  try {
    const { loadOkcConfig } = require('../okc-agent/config');
    const cfg = loadOkcConfig(configPath) || {};
    const okc = cfg.okc && typeof cfg.okc === 'object' ? cfg.okc : {};
    const c = okc.cihaz && typeof okc.cihaz === 'object' ? okc.cihaz : {};
    return JSON.stringify({
      marka: String(okc.marka || cfg.marka || c.marka || '').toLowerCase(),
      url: String(okc.api_url || ''),
      tok: okc.token || cfg.token ? '1' : '',
      ct: String(c.connection_type || c.baglanti_tipi || ''),
      cid: String(c.client_id || c.cloud_client_id || ''),
      tid: String(c.terminal_id || ''),
      bid: String(c.branch_id || ''),
      api: String(c.cloud_api_base || c.api_base_url || ''),
      auth: String(c.cloud_auth_url || ''),
      basket: String(c.basket_mode || c.sepet_modu || ''),
    });
  } catch (_) {
    return '';
  }
}

async function restartOkcAgent() {
  stopOkcAgent();
  // Eski WS kapanmadan yeni baglanti acilirsa "Parse Error: Expected HTTP/" gorulur
  await new Promise((r) => setTimeout(r, 450));
  return startOkcAgent();
}

async function startLanHub() {
  stopLanHub();
  const userData = app.getPath('userData');
  if (!isSetupComplete(userData)) return null;

  const settings = loadSettings(userData, app.getAppPath());
  if (settings.lanHubEnabled === false) {
    console.error('[GaziMenu LAN] Hub kapali (ayarlar).');
    return null;
  }

  const configPath = getConfigPath(userData);
  lanHub = new LanHubManager({
    userData,
    configPath,
    appVersion: app.getVersion(),
    lanPort: Number(settings.lanPort) || 8787,
    preferredIp: String(settings.lanPreferredIp || '').trim(),
    lanToken: String(settings.lanToken || '').trim(),
    localSecret: String(settings.lanLocalSecret || '').trim(),
    enabled: true,
  });
  lanHub.onPrintWake(() => {
    // Yerel yazdırma kuyruğunu hemen dene; bulut ajanı da WS ile uyanır
    if (lanHub) {
      lanHub.drainLocalPrintQueue().catch(() => {});
    }
  });
  lanHub.onHubEvent((msg) => {
    try {
      if (menuWindow && !menuWindow.isDestroyed()) {
        menuWindow.webContents.send('gm-lan-hub-event', msg || {});
      }
    } catch (_) {
      /* ignore */
    }
  });
  lanHub.onGarsonCloud((relay) => relayLanGarsonToPanel(relay));

  try {
    const st = await lanHub.start();
    if (st.ok) {
      console.error(`[GaziMenu LAN] Hazir: ${st.lan_base_url || ''} (telefon ayni Wi-Fi ile baglanir)`);
    }
    return st;
  } catch (e) {
    console.error('[GaziMenu LAN] Baslatilamadi:', String(e.message || e));
    lanHub = null;
    return null;
  }
}

async function relayLanGarsonToPanel(relay) {
  if (!relay || !relay.path) return { ok: false, reason: 'relay_yok' };
  const userData = app.getPath('userData');
  const settings = loadSettings(userData, app.getAppPath());
  const origin = String(settings.panelBaseUrl || '')
    .replace(/\/+$/, '')
    .replace(/\/panel$/i, '');
  const pathPart = `/${String(relay.path || '').replace(/^\/+/, '')}`;
  const fields = relay.fields && typeof relay.fields === 'object' ? { ...relay.fields } : {};

  const skipPrint =
    fields.yerel_basildi === 1 ||
    fields.yerel_basildi === '1' ||
    fields.yerel_basildi === true ||
    fields.local_printed === 1 ||
    fields.local_printed === '1' ||
    fields.local_printed === true;
  const viaRenderer = await relayGarsonViaKiosk(pathPart, fields, { skipPrint });
  if (viaRenderer && viaRenderer.via === 'kiosk') return viaRenderer;

  if (!origin) return { ok: false, reason: 'panel_yok' };
  const url = `${origin}/panel${pathPart}`;
  let csrf = '';
  try {
    if (menuWindow && !menuWindow.isDestroyed()) {
      csrf = String(
        (await menuWindow.webContents.executeJavaScript(
          'String(window.GM_CSRF_TOKEN||"")',
          true
        )) || ''
      );
    }
  } catch (_) {
    csrf = '';
  }
  if (csrf && !fields.csrf_token) fields.csrf_token = csrf;
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) {
    if (v == null) continue;
    body.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  const ses =
    menuWindow && !menuWindow.isDestroyed()
      ? menuWindow.webContents.session
      : session.defaultSession;
  let res;
  try {
    res = await ses.fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Accept: 'application/json, text/plain, */*',
        'X-GM-GAZISETUP': '1',
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      },
      body: body.toString(),
    });
  } catch (e) {
    console.error('[GaziMenu LAN] garson panel:', e && e.message ? e.message : e);
    return { ok: false, reason: String(e && e.message ? e.message : e) };
  }
  let text = '';
  try {
    text = await res.text();
  } catch (_) {
    return { ok: false, reason: 'body_yok' };
  }
  let data = null;
  try {
    data = JSON.parse(text);
  } catch (_) {
    data = null;
  }
  if (!data) {
    console.error(
      '[GaziMenu LAN] garson panel JSON degil',
      res.status,
      url,
      String(text || '').slice(0, 180)
    );
  }
  return finishGarsonRelay(res.ok, data, 'fetch', { skipPrint });
}

async function relayGarsonViaKiosk(pathPart, fields, opts) {
  opts = opts || {};
  if (!menuWindow || menuWindow.isDestroyed()) return null;
  const payload = JSON.stringify({ path: pathPart, fields: fields || {} });
  let result = null;
  try {
    result = await menuWindow.webContents.executeJavaScript(
      `(function(){
        var p = ${payload};
        var api = window.GmLocalApi;
        if (!api || typeof api.postForm !== 'function') {
          return Promise.resolve({ ok: false, reason: 'api_yok' });
        }
        return api.postForm(p.path, p.fields, { timeoutMs: 8000 }).then(function (data) {
          var ok = false;
          var d = {};
          if (data == null || data === '') {
            ok = true;
            d = { durum: 'tamam', raw: '' };
          } else if (typeof data === 'string') {
            var t = String(data).trim().toLowerCase();
            ok = t === '' || t === 'ok' || t === 'tamam' || t.indexOf('tamam') >= 0;
            d = { durum: ok ? 'tamam' : 'hata', raw: data };
          } else if (data && typeof data === 'object') {
            d = data;
            var raw = String(d.raw != null ? d.raw : '').trim().toLowerCase();
            var emptyObj = !d.durum && !d.mesaj && !d.status && !raw && d.ok == null;
            ok =
              emptyObj ||
              d.durum === 'tamam' ||
              d.durum === 'ok' ||
              d.status === 'ok' ||
              d.ok === true ||
              d.ok === 1 ||
              d.ok === '1' ||
              Number(d.eklenen_adet) > 0 ||
              raw === 'ok' ||
              raw === 'tamam';
          }
          return { ok: ok, data: d, via: 'kiosk' };
        }).catch(function (e) {
          return {
            ok: false,
            reason: String((e && (e.message || e.body)) || e || 'post_hata'),
            via: 'kiosk',
          };
        });
      })()`,
      true
    );
  } catch (e) {
    console.error('[GaziMenu LAN] kiosk relay:', e && e.message ? e.message : e);
    return null;
  }
  if (!result || typeof result !== 'object') return null;
  if (result.reason === 'api_yok') return null;
  return finishGarsonRelay(!!result.ok, result.data || {}, result.via || 'kiosk', opts);
}

function finishGarsonRelay(httpOk, data, via, opts) {
  opts = opts || {};
  const skipPrint = opts.skipPrint === true;
  const jobs =
    skipPrint || !(data && Array.isArray(data.yerel_print_jobs)) ? [] : data.yerel_print_jobs;
  if (jobs.length && lanHub && lanHub.store) {
    for (const job of jobs) {
      if (!job || typeof job !== 'object') continue;
      lanHub.store.enqueuePrint({
        source: 'lan_garson',
        metin: job.metin || '',
        escpos_b64: job.escpos_b64 || '',
        print_job: job.print_job || job,
        html: job.html || '',
        yazici_adi: job.yazici_adi || '',
        yazici_ip: job.yazici_ip || '',
        yazici_port: job.yazici_port || 9100,
        win32_printer: job.win32_printer || job.yazici_adi || '',
        paper_chars: job.paper_chars || 42,
        kuyruk_id: job.kuyruk_id || null,
        siparis_id: job.siparis_id || null,
      });
    }
    lanHub.drainLocalPrintQueue().catch(() => {});
  }
  const raw = String((data && data.raw) != null ? data.raw : '').trim().toLowerCase();
  const phpOk =
    !!httpOk &&
    !!data &&
    (data.durum === 'tamam' ||
      data.durum === 'ok' ||
      data.status === 'ok' ||
      data.ok === true ||
      data.ok === 1 ||
      data.ok === '1' ||
      Number(data.eklenen_adet) > 0 ||
      raw === 'ok' ||
      raw === 'tamam');
  if (!phpOk) {
    const empty =
      !data ||
      (data.durum == null &&
        data.mesaj == null &&
        data.status == null &&
        (data.raw == null || String(data.raw).trim() === ''));
    if (via === 'kiosk' && empty) {
      return { ok: true, data: data || { durum: 'tamam' }, via };
    }
    console.error(
      '[GaziMenu LAN] garson panel yazilmadi',
      via || 'fetch',
      (data && (data.mesaj || data.durum || data.status || data.raw || data.reason)) || 'bos_yanit'
    );
  }
  return { ok: phpOk, data: data || {}, via: via || 'fetch' };
}

function stopLanHub() {
  if (lanHub) {
    try {
      lanHub.stop();
    } catch (_) {
      /* ignore */
    }
    lanHub = null;
  }
}

function resolveMenuUrl(userData) {
  const gaziRoot = getGaziRoot(userData);
  const state = loadSetupState(userData);
  const fallback = state?.displayLinks?.otologin || '';
  const url = getMenuUrlFromConfig(gaziRoot, fallback);
  if (!url) throw new Error('Menü adresi bulunamadı — kurulumu yeniden yapın');
  return url;
}

/** Ayarlardan/F11’den programatik geçişte persist döngüsünü keser */
let applyingMenuWindowMode = false;
let menuWindowModeRetry = null;

function persistMenuWindowMode(mode) {
  try {
    saveSettings(app.getPath('userData'), { windowMode: normalizeWindowMode(mode) });
  } catch (_) {
    /* ignore */
  }
}

function menuDisplayForWindow(win) {
  const { screen } = require('electron');
  try {
    return screen.getDisplayMatching(win.getBounds()) || screen.getPrimaryDisplay();
  } catch (_) {
    return screen.getPrimaryDisplay();
  }
}

function applyWindowedMenuBounds(win) {
  try {
    if (win.isMaximized()) win.unmaximize();
  } catch (_) {
    /* ignore */
  }
  const display = menuDisplayForWindow(win);
  const wa = display.workArea || display.bounds;
  const ww = Math.min(1280, Math.max(960, Math.round(wa.width * 0.85)));
  const wh = Math.min(820, Math.max(640, Math.round(wa.height * 0.85)));
  win.setBounds({
    x: Math.round(wa.x + (wa.width - ww) / 2),
    y: Math.round(wa.y + (wa.height - wh) / 2),
    width: ww,
    height: wh,
  });
}

/**
 * Ana menü: tam ekran = native F11 (görev çubuğu + başlık gizlenir).
 * Pencereli = çerçeveli, taşınabilir pencere.
 * @param {import('electron').BrowserWindow | null} win
 * @param {string} mode
 */
function applyMenuWindowMode(win, mode) {
  if (!win || win.isDestroyed()) return;
  const m = normalizeWindowMode(mode);
  applyingMenuWindowMode = true;
  try {
    if (m === 'windowed') {
      if (win.isFullScreen()) win.setFullScreen(false);
      applyWindowedMenuBounds(win);
      try {
        win.setMenuBarVisibility(false);
      } catch (_) {
        /* ignore */
      }
    } else {
      try {
        if (win.isMaximized()) win.unmaximize();
      } catch (_) {
        /* ignore */
      }
      try {
        const b = menuDisplayForWindow(win).bounds;
        win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
      } catch (_) {
        /* ignore */
      }
      try {
        if (!win.isVisible()) win.show();
      } catch (_) {
        /* ignore */
      }
      try {
        win.focus();
      } catch (_) {
        /* ignore */
      }
      if (!win.isFullScreen()) win.setFullScreen(true);
    }
  } catch (e) {
    console.error('[GaziMenu] windowMode:', e && e.message ? e.message : e);
  } finally {
    setTimeout(() => {
      applyingMenuWindowMode = false;
    }, 500);
  }
}

/** Windows: gizli/yeni pencerede setFullScreen bazen tutmaz — kısa tekrar. */
function scheduleMenuWindowMode(win, mode) {
  applyMenuWindowMode(win, mode);
  if (normalizeWindowMode(mode) !== 'fullscreen') return;
  if (menuWindowModeRetry) {
    clearTimeout(menuWindowModeRetry);
    menuWindowModeRetry = null;
  }
  menuWindowModeRetry = setTimeout(() => {
    menuWindowModeRetry = null;
    if (!win || win.isDestroyed()) return;
    if (!win.isFullScreen()) applyMenuWindowMode(win, 'fullscreen');
  }, 180);
}

function attachMenuWindowModeControls(win) {
  win.webContents.on('before-input-event', (event, input) => {
    if (!input || input.type !== 'keyDown') return;
    if (input.alt || input.control || input.meta || input.shift) return;
    const key = String(input.key || '');
    if (key !== 'F11' && key !== 'f11') return;
    event.preventDefault();
    if (!win || win.isDestroyed()) return;
    const next = win.isFullScreen() ? 'windowed' : 'fullscreen';
    applyMenuWindowMode(win, next);
    persistMenuWindowMode(next);
  });
  win.on('enter-full-screen', () => {
    if (applyingMenuWindowMode) return;
    persistMenuWindowMode('fullscreen');
  });
  win.on('leave-full-screen', () => {
    if (applyingMenuWindowMode) return;
    persistMenuWindowMode('windowed');
  });
}

async function openMenuWindow() {
  const userData = app.getPath('userData');
  const otologinUrl = resolveMenuUrl(userData);
  const panelApiBase = String(readPanelBaseUrl(app.getAppPath()) || 'https://gazimenu.com.tr')
    .replace(/\/$/, '')
    .replace(/\/panel$/i, '');
  const panelRoot = panelApiBase + '/panel';
  const icon = loadAppIcon();

  if (menuWindow && !menuWindow.isDestroyed()) {
    menuWindow.focus();
    menuWindow.show();
    if (menuWindow.isMinimized()) menuWindow.restore();
    return;
  }

  const gaziRoot = getGaziRoot(userData);
  const cfg = readDisplayConfig(gaziRoot);
  let x = 0;
  let y = 0;
  let w = 1280;
  let h = 800;
  if (cfg?.primaryBounds) {
    x = cfg.primaryBounds.x ?? x;
    y = cfg.primaryBounds.y ?? y;
    w = cfg.primaryBounds.w ?? w;
    h = cfg.primaryBounds.h ?? h;
  } else {
    try {
      const screens = await getOrderedScreens();
      if (screens[0]) {
        x = screens[0].X;
        y = screens[0].Y;
        w = screens[0].W;
        h = screens[0].H;
      }
    } catch (_) {
      /* ignore */
    }
  }

  const splashPath = path.join(app.getAppPath(), 'renderer', 'splash', 'index.html');
  const splashW = 440;
  const splashH = 320;
  const splashX = Math.round(x + (w - splashW) / 2);
  const splashY = Math.round(y + (h - splashH) / 2);
  splashWindow = new BrowserWindow({
    x: splashX,
    y: splashY,
    width: splashW,
    height: splashH,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: true,
    title: APP_NAME,
    icon: icon.isEmpty() ? undefined : icon,
    backgroundColor: '#0b1220',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: false,
    },
  });
  splashWindow.setMenuBarVisibility(false);
  try {
    splashWindow.setBounds({ x: splashX, y: splashY, width: splashW, height: splashH });
    splashWindow.center();
  } catch (_) {
    /* ignore */
  }
  splashWindow.loadFile(splashPath).catch(() => {});
  hardenWindow(splashWindow);
  const setSplash = (text, pct) => {
    if (!splashWindow || splashWindow.isDestroyed()) return;
    const t = JSON.stringify(String(text || ''));
    const p = Number(pct) || 0;
    splashWindow.webContents
      .executeJavaScript(`try{window.setSplashStatus(${t},${p});}catch(e){}`)
      .catch(() => {});
  };
  setSplash('Giriş yapılıyor…', 15);

  const winIcon = loadAppIcon();
  menuWindow = new BrowserWindow({
    x,
    y,
    width: w,
    height: h,
    minWidth: 800,
    minHeight: 600,
    title: APP_NAME,
    icon: winIcon.isEmpty() ? undefined : winIcon,
    frame: true,
    fullscreen: false,
    fullscreenable: true,
    maximizable: true,
    minimizable: true,
    closable: true,
    resizable: true,
    autoHideMenuBar: true,
    show: false,
    skipTaskbar: false,
    paintWhenInitiallyHidden: true,
    backgroundColor: '#0a1f3f',
    webPreferences: {
      preload: path.join(__dirname, '../preload/menu-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !isProduction(),
    },
  });
  applyWindowIcon(menuWindow);
  attachMenuWindowModeControls(menuWindow);

  /**
   * gm-ui:// içindeki iframe'lerde SameSite=Lax oturum çerezi gönderilmez (beyaz ekran).
   * Electron cookie jar'daki panel çerezlerini ekle — her istekte cookies.get YAPMA (kiosk CPU).
   */
  try {
    const ses = menuWindow.webContents.session;
    applyAsciiUserAgent(ses);
    if (ses && !ses.__gmPanelCookieBridge) {
      ses.__gmPanelCookieBridge = true;
      let rootOrigin = 'https://gazimenu.com.tr';
      try {
        rootOrigin = new URL(String(panelRoot || rootOrigin)).origin;
      } catch (_) {
        /* keep default */
      }
      let cookieHeader = '';
      let cookieAt = 0;
      const refreshCookies = () => {
        ses.cookies
          .get({ url: `${rootOrigin}/` })
          .then((list) => {
            cookieHeader =
              Array.isArray(list) && list.length
                ? list.map((c) => `${c.name}=${c.value}`).join('; ')
                : '';
            cookieAt = Date.now();
          })
          .catch(() => {});
      };
      refreshCookies();
      try {
        ses.cookies.on('changed', () => {
          cookieAt = 0;
        });
      } catch (_) {
        /* ignore */
      }
      const filter = { urls: [`${rootOrigin}/*`] };
      ses.webRequest.onBeforeSendHeaders(filter, (details, callback) => {
        const headers = Object.assign({}, details.requestHeaders || {});
        if (!cookieHeader || Date.now() - cookieAt > 45000) {
          ses.cookies
            .get({ url: `${rootOrigin}/` })
            .then((list) => {
              if (Array.isArray(list) && list.length) {
                cookieHeader = list.map((c) => `${c.name}=${c.value}`).join('; ');
                cookieAt = Date.now();
                headers.Cookie = cookieHeader;
              }
              callback({ requestHeaders: headers });
            })
            .catch(() => {
              callback({ requestHeaders: headers });
            });
          return;
        }
        if (cookieHeader) headers.Cookie = cookieHeader;
        callback({ requestHeaders: headers });
      });
    }
  } catch (eCookie) {
    console.error('[GaziMenu] panel cookie bridge:', eCookie && eCookie.message ? eCookie.message : eCookie);
  }

  // Konum — varsayılan red. Yalnız Ayarlar → Konum’da, Yerimi bul ile kısa süre.
  try {
    const ses = menuWindow.webContents.session;
    if (ses && !ses.__gmGeoPermission) {
      ses.__gmGeoPermission = true;
      const geoOk = (wc, details) => {
        try {
          if (wc && menuWindow && !menuWindow.isDestroyed() && wc !== menuWindow.webContents) {
            return false;
          }
        } catch (_) {
          return false;
        }
        const href = hrefFromWebContents(wc, details);
        if (/musteri-ekran\.html/i.test(href)) return false;
        if (Date.now() < geoOnceUntil) return true;
        return isAyarlarKonumUrl(href);
      };
      ses.setPermissionRequestHandler((wc, permission, callback, details) => {
        if (permission === 'geolocation') {
          callback(geoOk(wc, details));
          return;
        }
        callback(false);
      });
      ses.setPermissionCheckHandler((wc, permission, _origin, details) => {
        if (permission === 'geolocation') return geoOk(wc, details);
        return false;
      });
    }
  } catch (eGeo) {
    console.error('[GaziMenu] geolocation permission:', eGeo && eGeo.message ? eGeo.message : eGeo);
  }

  hardenWindow(menuWindow);
  menuWindow.on('page-title-updated', (e) => {
    e.preventDefault();
    menuWindow.setTitle(APP_NAME);
  });
  menuWindow.on('show', () => applyWindowIcon(menuWindow));
  menuWindow.on('maximize', () => applyWindowIcon(menuWindow));
  menuWindow.on('unmaximize', () => applyWindowIcon(menuWindow));
  menuWindow.on('closed', () => {
    menuWindow = null;
  });

  let revealed = false;
  let localUiLoaded = false;
  let localUiAttempts = 0;
  const revealMenu = () => {
    if (revealed) return;
    revealed = true;
    try {
      if (menuWindow && !menuWindow.isDestroyed()) {
        const mode = loadSettings(userData, app.getAppPath()).windowMode;
        menuWindow.show();
        menuWindow.focus();
        scheduleMenuWindowMode(menuWindow, mode);
      }
    } catch (_) {
      /* ignore */
    }
    try {
      if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.close();
      }
    } catch (_) {
      /* ignore */
    }
    splashWindow = null;
  };

  const injectHostFlags = async () => {
    if (!menuWindow || menuWindow.isDestroyed()) return;
    const baseJson = JSON.stringify(panelRoot);
    const lanJson = JSON.stringify('http://127.0.0.1:8787');
    let desktop = {};
    try {
      desktop = buildDesktopBootstrap(userData);
    } catch (_) {
      desktop = {};
    }
    const deskJson = JSON.stringify(desktop);
    const kitchenModeJson = JSON.stringify(String((desktop.settings && desktop.settings.kitchenPrintMode) || 'local'));
    let perfSaver = false;
    try {
      perfSaver = !!(desktop.settings && desktop.settings.perfSaverActive);
      if (!desktop.settings) {
        perfSaver = !!loadSettings(userData).perfSaverActive;
      }
    } catch (_) {
      perfSaver = false;
    }
    await menuWindow.webContents.executeJavaScript(
      `window.GM_GAZISETUP_HOST=true;window.GM_APP_VERSION=${JSON.stringify(app.getVersion())};window.GM_PANEL_API_BASE=${baseJson};window.PANEL_WEB_ROOT=${baseJson};window.GM_LAN_LOCAL_HINT=${lanJson};window.GM_DESKTOP_BOOTSTRAP=${deskJson};window.GM_TERMINAL_ID=${JSON.stringify(String(desktop.terminalId || ''))};window.GM_PERF_SAVER=${perfSaver ? 'true' : 'false'};try{localStorage.setItem('gm_kitchen_print_mode_v1',${kitchenModeJson});}catch(e){}`,
      true
    );
    await menuWindow.webContents.executeJavaScript(
      `(function(){
        if (window.__gmPayInjectHooked) return;
        window.__gmPayInjectHooked = 1;
        var off = null;
        function remount(){
          try {
            var raw = String(location.hash || '').replace(/^#/, '') || '/paket';
            if (/([?&])_pay=\\d+/.test(raw)) raw = raw.replace(/([?&])_pay=\\d+/, '$1_pay=' + Date.now());
            else raw += (raw.indexOf('?') >= 0 ? '&' : '?') + '_pay=' + Date.now();
            if (window.GmRouter && window.GmRouter.navigate) window.GmRouter.navigate(raw, true);
          } catch (e) {}
        }
        function listenOnce(){
          if (!window.GmHost || typeof window.GmHost.onPaymentClosed !== 'function') return;
          if (off) try { off(); } catch (e) {}
          off = window.GmHost.onPaymentClosed(function () {
            var x = off; off = null;
            try { if (x) x(); } catch (e) {}
            remount();
          });
        }
        function apply(){
          if (!window.GmProLight || typeof window.GmProLight.inject3d !== 'function') return;
          if (window.GmProLight.__gmPayWin) return;
          window.GmProLight.__gmPayWin = 1;
          var orig = window.GmProLight.inject3d;
          window.GmProLight.inject3d = function (html) {
            if (html && window.GmHost && typeof window.GmHost.openPaymentHtml === 'function') {
              listenOnce();
              window.GmHost.openPaymentHtml(String(html)).then(function (r) {
                if (r && r.ok) return;
                if (off) { try { off(); } catch (e) {} off = null; }
                try { orig.call(window.GmProLight, html); } catch (e2) {}
              }).catch(function () {
                if (off) { try { off(); } catch (e) {} off = null; }
                try { orig.call(window.GmProLight, html); } catch (e2) {}
              });
              return true;
            }
            return orig.call(window.GmProLight, html);
          };
        }
        apply();
        setTimeout(apply, 0);
        setTimeout(apply, 500);
      })();`,
      true
    );
  };
  injectMenuHostFlags = injectHostFlags;

  const isLocalUiUrl = (u) => String(u || '').startsWith('gm-ui:');
  const isAuthUrl = (u) => {
    const s = String(u || '');
    return /otologin|giris|login/i.test(s) && !/kiosk-dashboard|masalar|masa-detay|index/i.test(s);
  };
  const isWebPanelUrl = (u) => {
    const s = String(u || '');
    if (!s || isLocalUiUrl(s) || isAuthUrl(s)) return false;
    return /\/panel\//i.test(s) || /kiosk-dashboard|masalar|masa-detay/i.test(s);
  };

  const loadLocalUi = async () => {
    if (localUiLoaded || !menuWindow || menuWindow.isDestroyed()) return;
    setSplash('Arayüz açılıyor…', 75);
    try {
      menuWindow.once('ready-to-show', () => {
        setSplash('Hazır', 100);
        revealMenu();
      });
      if (!menuWindow.webContents.__gmDomInject) {
        menuWindow.webContents.__gmDomInject = true;
        menuWindow.webContents.once('dom-ready', () => {
          injectHostFlags().catch(() => {});
        });
      }
      await menuWindow.loadURL(localUiEntryUrl());
      localUiLoaded = true;
      await injectHostFlags();
      setSplash('Hazır', 100);
      if (!revealed) revealMenu();
    } catch (e) {
      const msg = String((e && e.message) || e || '');
      const aborted = /ERR_ABORTED|-3|ERR_ABORTED/i.test(msg) || /aborted/i.test(msg);
      if (aborted && localUiAttempts < 3) {
        localUiAttempts += 1;
        console.error('[GaziMenu] local UI iptal, yeniden deneniyor:', msg);
        await new Promise((r) => setTimeout(r, 150));
        return loadLocalUi();
      }
      console.error('[GaziMenu] local UI yuklenemedi:', msg);
      setSplash('Panel açılıyor…', 90);
      setTimeout(revealMenu, 400);
    }
  };

  /** Oturum gerçekten geçerli mi — offline-bootstrap ile doğrula (cookie'ye güvenme) */
  const panelSessionOk = async () => {
    try {
      const ses = menuWindow.webContents.session;
      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(() => {
        try {
          if (ac) ac.abort();
        } catch (_) {
          /* ignore */
        }
      }, 8000);
      try {
        const res = await ses.fetch(panelRoot + '/islem/offline-bootstrap.php?probe=1', {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': 'GaziMenu-Desktop/session-check',
          },
          ...(ac ? { signal: ac.signal } : {}),
        });
        if (!res.ok) return false;
        const text = await res.text();
        let data = null;
        try {
          data = JSON.parse(text);
        } catch (_) {
          return /"ok"\s*:\s*true/.test(String(text || '').slice(0, 400));
        }
        return !!(data && data.ok === true);
      } finally {
        clearTimeout(timer);
      }
    } catch (_) {
      return false;
    }
  };

  /** Otologin'i gizli fetch ile yap — eski web dashboard boyanmasın */
  const silentOtologin = async () => {
    try {
      const ses = menuWindow.webContents.session;
      const res = await ses.fetch(otologinUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: { Accept: 'text/html,*/*', 'User-Agent': 'GaziMenu-Desktop/otologin' },
      });
      await res.text();
      return await panelSessionOk();
    } catch (e) {
      console.error('[GaziMenu] silent otologin:', e.message || e);
      return false;
    }
  };

  const blockWebPaint = (url) => {
    if (localUiLoaded) return false;
    if (!isWebPanelUrl(url)) return false;
    loadLocalUi().catch((e) => console.error('[GaziMenu] local UI:', e));
    return true;
  };

  menuWindow.webContents.on('will-redirect', (e, url) => {
    if (blockWebPaint(url)) {
      try {
        e.preventDefault();
      } catch (_) {
        /* ignore */
      }
    }
  });
  menuWindow.webContents.on('will-navigate', (e, url) => {
    if (blockWebPaint(url)) {
      try {
        e.preventDefault();
      } catch (_) {
        /* ignore */
      }
      return;
    }
    // gm-ui://app/istek-parcalar gibi SPA path navigasyonu → hash route (boş ekranı önler)
    try {
      const s = String(url || '');
      if (!s.startsWith('gm-ui:')) return;
      const u = new URL(s);
      let path = decodeURIComponent(u.pathname || '');
      if (!path || path === '/') return;
      if (path.endsWith('/index.html') || path === '/index.html') return;
      if (/\.[a-z0-9]+$/i.test(path)) return; // css/js/img
      e.preventDefault();
      if (!path.startsWith('/')) path = '/' + path;
      const spa = JSON.stringify(path);
      menuWindow.webContents
        .executeJavaScript(
          `try{if(window.GmRouter)window.GmRouter.navigate(${spa},true);else location.hash=${spa};}catch(err){}`,
          true
        )
        .catch(() => {});
    } catch (_) {
      /* ignore */
    }
  });

  menuWindow.webContents.on('did-finish-load', () => {
    applyWindowIcon(menuWindow);
    const cur = menuWindow.webContents.getURL() || '';
    injectHostFlags().catch(() => {});
    if (isLocalUiUrl(cur)) {
      // Yanlışlıkla gm-ui://app/istek-parcalar yüklendiyse → index + hash
      try {
        const u = new URL(cur);
        let p = decodeURIComponent(u.pathname || '');
        if (p && p !== '/' && !p.endsWith('index.html') && !/\.[a-z0-9]+$/i.test(p)) {
          if (!p.startsWith('/')) p = '/' + p;
          menuWindow
            .loadURL(localUiEntryUrl() + '#' + p)
            .catch((err) => console.error('[GaziMenu] spa recover:', err.message || err));
          return;
        }
      } catch (_) {
        /* ignore */
      }
      setSplash('Hazır', 100);
      setTimeout(revealMenu, 100);
      return;
    }
    if (isAuthUrl(cur)) {
      setSplash('Giriş yapılıyor…', 30);
      return;
    }
    if (isWebPanelUrl(cur) && !localUiLoaded) {
      loadLocalUi().catch((e) => console.error('[GaziMenu] local UI:', e));
    }
  });
  menuWindow.webContents.on('page-favicon-updated', () => {
    applyWindowIcon(menuWindow);
  });

  const fallbackTimer = setTimeout(() => {
    if (!localUiLoaded) {
      loadLocalUi().finally(() => revealMenu());
    } else {
      revealMenu();
    }
  }, 25000);
  menuWindow.on('closed', () => clearTimeout(fallbackTimer));

  // Önce oturum (gizli fetch), sonra yerel UI — pencereye otologin yüklemek local UI'yi ERR_ABORTED yapar
  setSplash('Oturum kontrol ediliyor…', 25);
  try {
    let ok = await panelSessionOk();
    if (!ok) {
      setSplash('Giriş yapılıyor…', 45);
      ok = await silentOtologin();
    }
    if (!ok) {
      setSplash('Giriş (yedek)…', 55);
      ok = await silentOtologin();
    }
    if (ok) setSplash('Arayüz açılıyor…', 75);
  } catch (eSes) {
    console.error('[GaziMenu] oturum:', eSes.message || eSes);
  }
  await loadLocalUi();
}

function broadcastCustomerDisplay(payload) {
  const prevIsletme =
    lastCustomerDisplayPayload && lastCustomerDisplayPayload.isletme
      ? String(lastCustomerDisplayPayload.isletme).trim()
      : '';
  const next =
    payload && typeof payload === 'object'
      ? Object.assign({}, payload)
      : { mode: 'idle' };
  if (!next.mode) next.mode = 'idle';
  if (!next.at) next.at = Date.now();
  if (!String(next.isletme || '').trim() && prevIsletme) next.isletme = prevIsletme;
  try {
    Object.assign(next, getCustomerDisplayVideoMeta(app.getPath('userData')));
  } catch (_) {
    /* ignore */
  }
  lastCustomerDisplayPayload = next;
  for (const w of secondaryWindows) {
    if (!w || w.isDestroyed()) continue;
    try {
      w.webContents.send('gm-customer-display', lastCustomerDisplayPayload);
    } catch (_) {
      /* ignore */
    }
  }
  return { ok: true };
}

function broadcastCustomerDisplayConfig() {
  let meta = { videoUrl: '', videoName: '', videoPath: '' };
  try {
    meta = getCustomerDisplayVideoMeta(app.getPath('userData'));
  } catch (_) {
    /* ignore */
  }
  if (lastCustomerDisplayPayload && typeof lastCustomerDisplayPayload === 'object') {
    Object.assign(lastCustomerDisplayPayload, meta);
  } else {
    lastCustomerDisplayPayload = Object.assign({ mode: 'idle', at: Date.now() }, meta);
  }
  for (const w of secondaryWindows) {
    if (!w || w.isDestroyed()) continue;
    try {
      w.webContents.send('gm-customer-display-config', meta);
      w.webContents.send('gm-customer-display', lastCustomerDisplayPayload);
    } catch (_) {
      /* ignore */
    }
  }
  return meta;
}

function closeSecondaryWindows() {
  for (const w of secondaryWindows) {
    try {
      if (w && !w.isDestroyed()) w.close();
    } catch (_) {
      /* ignore */
    }
  }
  secondaryWindows = [];
}

function openSecondaryElectronWindows(gaziRoot) {
  closeSecondaryWindows();
  const list = listSecondaryDisplayWindows(gaziRoot);
  if (!list.length) {
    console.error('[GaziMenu] Ikinci ekran: display-config windows bos (mod=none veya tek monitör?)');
    return;
  }

  const { screen } = require('electron');
  const primary = screen.getPrimaryDisplay();
  const others = screen
    .getAllDisplays()
    .filter((d) => d.id !== primary.id)
    .sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
  const ordered = [primary, ...others];
  const displayPreload = path.join(__dirname, '../preload/customer-display-preload.js');

  for (let i = 0; i < list.length; i++) {
    const spec = list[i];
    const display = ordered[Math.min(i + 1, ordered.length - 1)] || primary;
    const live = display && display.bounds ? display.bounds : null;
    const stored = spec.bounds || {};
    const x = live ? Number(live.x) : Number(stored.x) || 0;
    const y = live ? Number(live.y) : Number(stored.y) || 0;
    const w = Math.max(320, live ? Number(live.width) : Number(stored.w) || 1280);
    const h = Math.max(240, live ? Number(live.height) : Number(stored.h) || 720);
    const isLocal =
      spec.local === true ||
      String(spec.url || '').indexOf('gm-ui://') === 0 ||
      /musteri-ekran\.html/i.test(String(spec.url || '')) ||
      String(spec.profileSubdir || '').indexOf('ekran2') === 0;
    const loadUrl = isLocal ? localCustomerDisplayUrl() : String(spec.url || '');
    // Yerel gm-ui:// yalnızca default session'da kayıtlı — özel partition Windows'a düşüp
    // "gm-ui edinin" diyaloğunu açıyordu.
    const partition = isLocal
      ? undefined
      : `persist:gm-display-${String(spec.profileSubdir || 'sec').replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const icon = loadAppIcon();
    const winOpts = {
      x,
      y,
      width: w,
      height: h,
      title: `${APP_NAME} Ekran`,
      icon: icon.isEmpty() ? undefined : icon,
      frame: !spec.kiosk,
      fullscreen: false,
      autoHideMenuBar: true,
      show: false,
      skipTaskbar: true,
      backgroundColor: '#0a1f3f',
      webPreferences: {
        preload: isLocal ? displayPreload : undefined,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        // Yerel 2. ekran: güçlü PC'de throttle kapalı (video akıcı).
        // PerfSaver / zayıf kiosk: POS odaktayken müşteri ekranı CPU çalmasın.
        backgroundThrottling: (() => {
          if (!isLocal) return true;
          try {
            return !!loadSettings(app.getPath('userData')).perfSaverActive;
          } catch (_) {
            return false;
          }
        })(),
        devTools: !isProduction(),
      },
    };
    if (partition) {
      winOpts.webPreferences.partition = partition;
    }
    const win = new BrowserWindow(winOpts);
    applyWindowIcon(win);
    try {
      applyAsciiUserAgent(win.webContents.session);
    } catch (_) {
      /* ignore */
    }
    hardenWindow(win);
    win.on('page-title-updated', (e) => {
      e.preventDefault();
      win.setTitle(`${APP_NAME} Ekran`);
    });
    win.on('closed', () => {
      secondaryWindows = secondaryWindows.filter((x) => x !== win);
    });
    win.webContents.on('did-finish-load', () => {
      applyWindowIcon(win);
      if (isLocal) {
        try {
          win.webContents.send('gm-customer-display', lastCustomerDisplayPayload);
        } catch (_) {
          /* ignore */
        }
      } else {
        win.webContents
          .executeJavaScript(
            `window.GM_GAZISETUP_HOST=true;window.GM_LAN_LOCAL_HINT='http://127.0.0.1:8787';try{if(window.GmPanelLan&&window.GmPanelLan.refresh)window.GmPanelLan.refresh();}catch(e){}`
          )
          .catch(() => {});
      }
    });
    win.webContents.on('did-fail-load', (_e, code, desc, url) => {
      console.error('[GaziMenu] ikinci ekran yukleme hatasi:', code, desc, url);
      const msg = JSON.stringify(
        `İkinci ekran yüklenemedi (${code}).\n${desc || ''}\n${url || ''}\n\nKurulumu yeniden yapın veya Ayarlar > 2. ekranı kontrol edin.`
      );
      win
        .loadURL(
          `data:text/html;charset=utf-8,` +
            encodeURIComponent(
              `<!doctype html><html><body style="margin:0;background:#0a1f3f;color:#fff;font:16px/1.4 system-ui;display:flex;align-items:center;justify-content:center;height:100vh;padding:24px;text-align:center"><pre style="white-space:pre-wrap;max-width:40rem"></pre><script>document.querySelector('pre').textContent=${msg}</script></body></html>`
            )
        )
        .catch(() => {});
    });

    const revealSec = () => {
      try {
        win.setBounds({ x, y, width: w, height: h });
      } catch (_) {
        /* ignore */
      }
      try {
        win.show();
      } catch (_) {
        /* ignore */
      }
      if (spec.kiosk) {
        setTimeout(() => {
          try {
            win.setBounds({ x, y, width: w, height: h });
            win.setFullScreen(true);
          } catch (_) {
            /* ignore */
          }
        }, 150);
      }
    };
    win.once('ready-to-show', revealSec);
    win.loadURL(loadUrl).catch((e) => {
      console.error('[GaziMenu] ikinci ekran yuklenemedi:', e.message || e);
      revealSec();
    });
    secondaryWindows.push(win);
  }
  console.error(`[GaziMenu] Ikinci ekran (Electron): ${secondaryWindows.length}`);
}

async function launchDisplays() {
  const userData = app.getPath('userData');
  const gaziRoot = getGaziRoot(userData);
  // display-config yoksa eski C:\GaziMenu'den veya kurulumdan üret
  try {
    const cfgPath = path.join(gaziRoot, 'display-config.json');
    if (!fs.existsSync(cfgPath)) {
      const legacyCfg = 'C:\\GaziMenu\\display-config.json';
      if (fs.existsSync(legacyCfg)) {
        fs.mkdirSync(gaziRoot, { recursive: true });
        fs.copyFileSync(legacyCfg, cfgPath);
        console.error('[GaziMenu] display-config C:\\GaziMenu → Program Files kopyalandi');
      } else {
        const state = loadSetupState(userData);
        const links = state && state.displayLinks ? state.displayLinks : null;
        if (links && links.otologin) {
          await applyDisplayConfig(userData);
          console.error('[GaziMenu] display-config yeniden olusturuldu');
        }
      }
    }
  } catch (eCfg) {
    console.error('[GaziMenu] display-config:', eCfg.message || eCfg);
  }

  // Ana menu + ikinci ekranlar: tamamen Electron (Google Chrome yok)
  await openMenuWindow();
  try {
    openSecondaryElectronWindows(gaziRoot);
  } catch (eSec) {
    console.error('[GaziMenu] Ikinci ekran:', eSec.message || eSec);
  }
}

let softwareSyncBusy = false;
let softwareSyncTimer = null;
/** Yerel saat — her gün bir kez (açılış kontrolünden ayrı). */
const SOFTWARE_SYNC_HOUR = 11;

function reloadMenuUi() {
  try {
    if (menuWindow && !menuWindow.isDestroyed()) {
      menuWindow.webContents.reloadIgnoringCache();
    }
  } catch (_) {
    /* ignore */
  }
}

/**
 * UI hot-update + tam uygulama güncellemesi (sessiz = kiosk’ta soru sorma).
 * Açılış ve her gün 11:00 aynı yolu kullanır.
 */
async function applyRemoteSoftwareUpdates(userData, opts = {}) {
  const silent = opts.silent !== false;
  const settings = loadSettings(userData, app.getAppPath());
  const sync = opts.sync;
  let uiUpdated = false;
  let appUp = { ok: true, updated: false, reason: 'up_to_date' };

  if (sync && sync.ok && sync.sync && sync.sync.app) {
    try {
      const uiSync = await syncPanelUiFromPanel(userData, sync.sync.app);
      if (uiSync.ok && uiSync.updated) {
        uiUpdated = true;
        console.error(`[GaziMenu] Arayuz (panel-ui) guncellendi: ${String(uiSync.rev || '').slice(0, 12)}`);
        reloadMenuUi();
      }
    } catch (eUi) {
      console.error('[GaziMenu] UI guncelleme (sync) atlandi:', String(eUi.message || eUi));
    }
    try {
      appUp = await maybeInstallAppUpdate({
        appInfo: sync.sync.app,
        localVersion: app.getVersion(),
        silent,
      });
      if (appUp.updated) {
        console.error(`[GaziMenu] Uygulama guncelleyici baslatildi: ${appUp.remoteVersion || ''}`);
        return { uiUpdated, appUp };
      }
      if (appUp.reason === 'no_download_url' && sync.updateAvailable) {
        console.error(
          `[GaziMenu] Yeni surum var (${sync.sync.app.version}) ama setup dosyasi sunucuda yok — UI hot-update kullanildi.`
        );
      }
    } catch (eUp) {
      console.error('[GaziMenu] Uygulama guncelleme atlandi:', String(eUp.message || eUp));
      appUp = { ok: false, updated: false, reason: 'error', message: String(eUp.message || eUp) };
    }
  }

  try {
    const panelBase =
      (settings && settings.panelBaseUrl) ||
      readPanelBaseUrl(app.getAppPath()) ||
      'https://gazimenu.com.tr';
    const pub = await syncPanelUiFromPublic(userData, panelBase);
    if (pub.ok && pub.updated) {
      uiUpdated = true;
      console.error(`[GaziMenu] Arayuz (public) guncellendi: ${String(pub.rev || '').slice(0, 12)}`);
      reloadMenuUi();
    }
  } catch (ePub) {
    console.error('[GaziMenu] UI public guncelleme atlandi:', String(ePub.message || ePub));
  }

  return { uiUpdated, appUp };
}

function msUntilNextDailySoftwareSync() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), SOFTWARE_SYNC_HOUR, 0, 0, 0);
  if (next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 1);
  }
  return Math.max(60 * 1000, next.getTime() - now.getTime());
}

function runScheduledSoftwareSync() {
  const userData = app.getPath('userData');
  if (!isSetupComplete(userData) || softwareSyncBusy) {
    startPeriodicSoftwareSync();
    return;
  }
  softwareSyncBusy = true;
  console.error('[GaziMenu] Gunluk 11:00 guncelleme kontrolu');
  syncDesktopFromPanel(userData, { appVersion: app.getVersion() })
    .then((sync) => applyRemoteSoftwareUpdates(userData, { silent: true, sync }))
    .catch((e) => {
      console.error('[GaziMenu] Gunluk guncelleme:', String(e && e.message ? e.message : e));
    })
    .finally(() => {
      softwareSyncBusy = false;
      startPeriodicSoftwareSync();
    });
}

function startPeriodicSoftwareSync() {
  if (softwareSyncTimer) {
    clearTimeout(softwareSyncTimer);
    softwareSyncTimer = null;
  }
  const wait = msUntilNextDailySoftwareSync();
  const when = new Date(Date.now() + wait);
  console.error(
    `[GaziMenu] Sonraki guncelleme kontrolu: ${when.toLocaleString('tr-TR')} (her gun ${SOFTWARE_SYNC_HOUR}:00)`
  );
  softwareSyncTimer = setTimeout(runScheduledSoftwareSync, wait);
  if (softwareSyncTimer && typeof softwareSyncTimer.unref === 'function') {
    softwareSyncTimer.unref();
  }
}

async function runStartupServices() {
  const userData = app.getPath('userData');
  const settings = loadSettings(userData, app.getAppPath());
  const configPath = getConfigPath(userData);
  const okcFpBefore = okcRestartFingerprint(configPath);

  // Panel senkronu arka planda — UI diskten açılsın, internet beklenmesin
  const backgroundSync = async () => {
    if (!isSetupComplete(userData)) return { configChanged: false, okcNeedsRestart: false };
    if (softwareSyncBusy) return { configChanged: false, okcNeedsRestart: false };
    softwareSyncBusy = true;
    let configChanged = false;
    try {
      const sync = await syncDesktopFromPanel(userData, { appVersion: app.getVersion() });
      configChanged = !!(sync && sync.ok && sync.configChanged);
      if (sync.ok && (sync.configChanged || sync.linksChanged)) {
        console.error('[GaziMenu] Panel senkronu tamamlandi (config/link guncellendi).');
      }
      const soft = await applyRemoteSoftwareUpdates(userData, { silent: true, sync });
      if (soft && soft.appUp && soft.appUp.updated) {
        return { configChanged, okcNeedsRestart: false };
      }
      if (sync.ok && sync.sync && sync.sync.okc_agent) {
        const okcSync = await syncOkcBundleFromPanel(userData, sync.sync);
        if (okcSync.ok && okcSync.updated) {
          console.error(`[GaziMenu] OKC agent panelden guncellendi: ${okcSync.version || ''}`);
        }
      }
    } catch (e) {
      console.error('[GaziMenu] Panel senkronu atlandi (offline devam):', String(e.message || e));
    } finally {
      softwareSyncBusy = false;
    }
    const okcFpAfter = okcRestartFingerprint(configPath);
    return {
      configChanged,
      okcNeedsRestart: !!(okcFpBefore && okcFpAfter && okcFpBefore !== okcFpAfter),
    };
  };

  // Senkronu başlat ama bekleme — ekran hemen açılsın
  const syncPromise = backgroundSync().catch((e) => {
    console.error('[GaziMenu] Arka plan senkron:', String(e && e.message ? e.message : e));
    return { configChanged: false, okcNeedsRestart: false };
  });

  // 2) LAN hub — internetsiz yerel yazıcı + telefon Wi‑Fi erişimi; IP buluta kaydedilir
  await startLanHub();

  // 3) Yazdırma / OKC / ekranlar — kiosk RAM için kademeli baslat (hepsini ayni anda acma)
  const startHeavy = async () => {
    if (settings.autoStartPrintAgent) {
      await startAgent();
    }
    await new Promise((r) => setTimeout(r, 800));
    if (settings.autoStartOkcAgent !== false) {
      await startOkcAgent();
    }
    await new Promise((r) => setTimeout(r, 600));
    // autoStartChrome = menüyü aç (eski ayar adı; Chrome kullanılmaz)
    if (settings.autoStartChrome !== false) {
      await launchDisplays();
    }
  };
  void startHeavy().catch((e) => {
    console.error('[GaziMenu] servis baslatma:', String(e && e.message ? e.message : e));
  });

  // Sadece OKC cihaz/baglanti gercekten degistiyse yeniden baslat (her sync'te degil)
  void syncPromise.then((result) => {
    if (result && result.okcNeedsRestart) {
      console.error('[GaziMenu] OKC ajani panel cihaz ayarina gore yeniden baslatiliyor.');
      return restartOkcAgent();
    }
  });
  startPeriodicSoftwareSync();
}

function registerAutoLaunch() {
  if (!isSetupComplete(app.getPath('userData'))) return;
  app.setLoginItemSettings({
    openAtLogin: true,
    openAsHidden: true,
    name: APP_NAME,
    path: process.execPath,
    args: ['--background'],
  });
}

function ipcDeny(event, policy = 'pos') {
  if (policy === 'pos') return denyUnlessGmPos(event);
  if (policy === 'ui') return denyUnlessGmUi(event);
  if (policy === 'setup') return denyUnlessFileRenderer(event);
  return denyUnlessTrusted(event);
}

function overlayOkcNetworkFromYaml(ipcCihaz, yamlCihaz) {
  const out = ipcCihaz && typeof ipcCihaz === 'object' ? { ...ipcCihaz } : {};
  const src = yamlCihaz && typeof yamlCihaz === 'object' ? yamlCihaz : {};
  const keys = [
    'pavo_ip',
    'cihaz_ip',
    'cihaz_port',
    'bridge_url',
    'serial_no',
    'client_id',
    'client_secret',
    'cloud_client_id',
    'cloud_client_secret',
    'connection_type',
    'api_base_url',
    'cloud_api_base',
    'cloud_auth_url',
    'terminal_id',
    'branch_id',
  ];
  for (const k of keys) {
    if (src[k] != null && String(src[k]).trim() !== '') out[k] = src[k];
  }
  return out;
}

function personelOverridePath() {
  return path.join(app.getPath('userData'), 'personel-override.json');
}

function readPersonelOverrideFile() {
  try {
    const raw = fs.readFileSync(personelOverridePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

function writePersonelOverrideFile(data) {
  try {
    const payload =
      data && typeof data === 'object'
        ? {
            kullanici_rol: String(data.kullanici_rol || ''),
            yetkiler: Array.isArray(data.yetkiler) ? data.yetkiler : [],
            kullanici_id: Number(data.kullanici_id) || 0,
            kullanici_adi: String(data.kullanici_adi || ''),
          }
        : {};
    fs.writeFileSync(personelOverridePath(), JSON.stringify(payload), 'utf8');
    return true;
  } catch (_) {
    return false;
  }
}

ipcMain.on('gm-personel-override-get', (event) => {
  if (ipcDeny(event, 'pos')) {
    event.returnValue = {};
    return;
  }
  event.returnValue = readPersonelOverrideFile() || {};
});

ipcMain.on('gm-personel-override-set', (event, data) => {
  if (ipcDeny(event, 'pos')) {
    event.returnValue = false;
    return;
  }
  event.returnValue = writePersonelOverrideFile(data);
});

ipcMain.handle('gm-customer-display-push', (event, payload) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  return broadcastCustomerDisplay(payload);
});

ipcMain.handle('gm-customer-display-get', (event) => {
  const denied = ipcDeny(event, 'ui');
  if (denied) return denied;
  const base = lastCustomerDisplayPayload || { mode: 'idle' };
  try {
    return Object.assign({}, base, getCustomerDisplayVideoMeta(app.getPath('userData')));
  } catch (_) {
    return base;
  }
});

ipcMain.handle('gm-customer-display-pick-video', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    const userData = app.getPath('userData');
    const win = BrowserWindow.fromWebContents(event.sender) || menuWindow;
    const res = await pickCustomerDisplayVideo(userData, win && !win.isDestroyed() ? win : undefined);
    if (res && res.ok) broadcastCustomerDisplayConfig();
    return res;
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-customer-display-clear-video', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    const res = clearCustomerDisplayVideo(app.getPath('userData'));
    broadcastCustomerDisplayConfig();
    return res;
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-prefetch-media', async (event, urls) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    const result = await prefetchMediaUrls(Array.isArray(urls) ? urls : []);
    return { ok: true, ...result };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-offline-snapshot-get', async (event, key) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    return __gmOffline.getSnapshot(key);
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-offline-snapshot-set', async (event, payload) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    const key = payload && payload.key != null ? payload.key : '';
    const data = payload && Object.prototype.hasOwnProperty.call(payload, 'data') ? payload.data : payload;
    return __gmOffline.setSnapshot(key, data);
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

/** Mutfak ayarındaki yazıcıya doğrudan bas — PrintAgent kuyruğu yok. */
ipcMain.handle('gm-print-local', async (event, job) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return { ok: false, printed: false, status: 'error', error: denied.error };
  try {
    const payload = job && typeof job === 'object' ? job : {};
    const cfgPath = getConfigPath(app.getPath('userData'));
    let cfg = {};
    try {
      if (fs.existsSync(cfgPath)) {
        const yaml = require('js-yaml');
        const raw = yaml.load(fs.readFileSync(cfgPath, 'utf8'));
        if (raw && typeof raw === 'object') cfg = raw;
      }
    } catch (_) {
      cfg = {};
    }
    const result = await printJobLocal(payload, cfg);
    return {
      ok: !!result.ok,
      printed: !!result.ok,
      status: result.ok ? 'ok' : 'error',
      print: result,
      error: result.ok ? null : String(result.error || 'yazdırılamadı'),
    };
  } catch (e) {
    return {
      ok: false,
      printed: false,
      status: 'error',
      error: String(e && e.message ? e.message : e),
    };
  }
});

/** Fiş raster'ını arka planda hazırla (Yazdır tuşu için) */
ipcMain.handle('gm-warm-print-raster', async (event, job) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    const result = await warmPrintRaster(job && typeof job === 'object' ? job : {});
    return { ok: !!result.ok, ...result };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

/**
 * Dashboard «Güncellemeleri kontrol et»:
 * panel sync + UI hot-update + Setup.exe (varsa).
 */
ipcMain.handle('gm-check-updates', async (event, payload) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  const userData = app.getPath('userData');
  const settings = loadSettings(userData, app.getAppPath());
  const localVersion = app.getVersion();
  const silent = !!(payload && payload.silent);
  const out = {
    ok: true,
    localVersion,
    uiUpdated: false,
    uiRev: '',
    appUpdateStarted: false,
    appRemoteVersion: '',
    message: '',
  };
  try {
    if (!isSetupComplete(userData)) {
      out.ok = false;
      out.message = 'Kurulum tamamlanmamış.';
      return out;
    }

    let sync = null;
    try {
      sync = await syncDesktopFromPanel(userData, { appVersion: localVersion });
    } catch (eSync) {
      sync = { ok: false, reason: String(eSync.message || eSync) };
    }

    if (sync && sync.ok && sync.sync && sync.sync.app) {
      try {
        const uiSync = await syncPanelUiFromPanel(userData, sync.sync.app);
        if (uiSync.ok && uiSync.updated) {
          out.uiUpdated = true;
          out.uiRev = String(uiSync.rev || '');
        }
      } catch (eUi) {
        /* public yola düş */
      }
      try {
        const appUp =
          payload && payload.uiOnly
            ? { ok: true, updated: false, reason: 'ui_only', remoteVersion: String(sync.sync.app.version || '') }
            : await maybeInstallAppUpdate({
                appInfo: sync.sync.app,
                localVersion,
                silent,
              });
        out.appRemoteVersion = String(appUp.remoteVersion || sync.sync.app.version || '');
        out.reason = String(appUp.reason || '');
        if (appUp.updated) {
          out.appUpdateStarted = true;
          out.message = `Güncelleniyor ${out.appRemoteVersion} — program kapanıp yeniden açılacak…`;
          return out;
        }
        if (appUp.reason === 'deferred') {
          out.message = `Yeni sürüm var (${out.appRemoteVersion}) — sonra denenebilir.`;
        } else if (appUp.reason === 'no_download_url') {
          // UI hot-update yeter; yanlışlıkla eski portable indirmeyi önledik.
          // Kurulum .exe/zip yoksa kullanıcıyı “Şimdi güncelle” ile kilitleme.
          if (!out.uiUpdated) {
            out.message =
              `Arayüz güncel. Tam kurulum paketi (${out.appRemoteVersion}) henüz yayınlanmadı.`;
          }
        } else if (appUp.reason === 'portable_zip_applied' || appUp.reason === 'installer_started') {
          out.message = `Güncelleniyor: ${out.appRemoteVersion} — program yeniden başlayacak…`;
          out.appUpdateStarted = true;
        } else if (appUp.reason === 'portable_zip_opened') {
          // Eski sürümler zip klasörünü açar; bir kerelik GUNCELLE.cmd
          out.message =
            `Güncelleme indirildi (${out.appRemoteVersion}). Açılan klasörde zip'i açıp GUNCELLE.cmd dosyasına çift tıklayın — sonrası otomatik olur.`;
        } else if (appUp.reason === 'up_to_date' && sync.updateAvailable) {
          out.message = `Sunucuda ${out.appRemoteVersion || sync.sync.app.version} var.`;
        }
      } catch (eUp) {
        out.message = 'Uygulama güncellemesi atlandı: ' + String(eUp.message || eUp);
      }
    }

    try {
      const panelBase =
        (settings && settings.panelBaseUrl) ||
        readPanelBaseUrl(app.getAppPath()) ||
        'https://gazimenu.com.tr';
      const pub = await syncPanelUiFromPublic(userData, panelBase);
      if (pub.ok && pub.updated) {
        out.uiUpdated = true;
        out.uiRev = String(pub.rev || out.uiRev || '');
      }
    } catch (ePub) {
      /* offline */
    }

    if (out.uiUpdated && menuWindow && !menuWindow.isDestroyed()) {
      try {
        await menuWindow.webContents.session.clearCache();
      } catch (_) {
        /* ignore */
      }
      try {
        menuWindow.reload();
      } catch (_) {
        /* ignore */
      }
    }

    if (!out.message) {
      if (out.uiUpdated) {
        out.message = 'Arayüz güncellendi. Sayfa yenileniyor…';
      } else {
        out.message = 'Güncelleme yok. Kurulu sürüm: ' + localVersion;
      }
    }
    return out;
  } catch (e) {
    return {
      ok: false,
      localVersion,
      uiUpdated: false,
      appUpdateStarted: false,
      message: String(e && e.message ? e.message : e),
    };
  }
});

/**
 * Programdan odeme: fis kuyrugu yok — bu bilgisayardan Pavo POS IP'ye REST.
 * Telefon odemeleri ajan + kuyruk kullanmaya devam eder.
 */
let activeOkcSaleClient = null;
ipcMain.handle('gm-pavo-sale', async (event, payload) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return { ok: false, error: denied.error };
  try {
    const body = payload && typeof payload === 'object' ? payload : {};
    const fis = body.fis && typeof body.fis === 'object' ? body.fis : null;
    const cihaz = body.cihaz && typeof body.cihaz === 'object' ? body.cihaz : null;
    const marka = String(body.marka || 'pavo').toLowerCase();
    if (!fis || !cihaz) {
      return { ok: false, error: 'fis veya cihaz eksik', sonuc: { error: 'fis veya cihaz eksik', phase: 'basarisiz' } };
    }
    const stateDir = path.dirname(getConfigPath(app.getPath('userData')));
    fs.mkdirSync(stateDir, { recursive: true });
    let yamlCihaz = {};
    try {
      const yamlCfg = loadYamlConfig(getConfigPath(app.getPath('userData')));
      yamlCihaz = (yamlCfg && yamlCfg.okc && yamlCfg.okc.cihaz) || {};
    } catch (_) {
      yamlCihaz = {};
    }
    let cihazEff = overlayOkcNetworkFromYaml(cihaz, yamlCihaz);
    if (marka === 'beko') {
      try {
        const { mergeCihaz } = require('../okc-agent/beko-client');
        cihazEff = overlayOkcNetworkFromYaml(mergeCihaz(cihazEff, stateDir), yamlCihaz);
      } catch (eMerge) {
        console.error('[gm-pavo-sale] beko merge:', String(eMerge && eMerge.message ? eMerge.message : eMerge));
      }
    }
    // Eski okc-state sirasini bir kez tasi (ajan ile birlesik state)
    try {
      const legacyState = path.join(app.getPath('userData'), 'okc-state', '.gm_pavo_state.json');
      const sharedState = path.join(stateDir, '.gm_pavo_state.json');
      if (fs.existsSync(legacyState)) {
        let legacySeq = 0;
        let sharedSeq = 0;
        try {
          legacySeq = parseInt(JSON.parse(fs.readFileSync(legacyState, 'utf8')).transaction_sequence, 10) || 0;
        } catch (_) {}
        try {
          if (fs.existsSync(sharedState)) {
            sharedSeq = parseInt(JSON.parse(fs.readFileSync(sharedState, 'utf8')).transaction_sequence, 10) || 0;
          }
        } catch (_) {}
        if (legacySeq > sharedSeq) {
          fs.copyFileSync(legacyState, sharedState);
        }
      }
    } catch (_) {
      /* ignore */
    }
    // Ayni .gm_pavo_state.json (ajan + program) — farkli klasor 73 uretiyordu
    // Hot-update: eski 2026.07 bundle avans/parcali duzeltmelerini eziyordu.
    // Gelistirmede ve rev dusukse HER ZAMAN yerlesik client.
    let createOkcClient;
    const { createOkcClient: localCreate, SUPPORTED: localSupported, PAVO_SPLIT_FLOW_REV: localPavoRev } = require(
      '../okc-agent/client-factory'
    );
    const minPavoRev = Number(localPavoRev) || 6;
    if (!app.isPackaged) {
      createOkcClient = localCreate;
    } else {
    try {
      const cachedBundle = getCachedOkcBundle(app.getPath('userData'));
      if (cachedBundle) {
        try {
          delete require.cache[require.resolve(cachedBundle)];
        } catch (_) {
          /* resolve oncesi */
        }
        const hot = require(cachedBundle);
        const markaKey = String(marka || '').toLowerCase();
        let hotCoversLocal = false;
        if (hot && typeof hot.createOkcClient === 'function' && hot.SUPPORTED && typeof hot.SUPPORTED.has === 'function') {
          hotCoversLocal = true;
          for (const m of localSupported) {
            if (!hot.SUPPORTED.has(m)) {
              hotCoversLocal = false;
              break;
            }
          }
        }
        const hotPavoRev = Number(hot && hot.PAVO_SPLIT_FLOW_REV) || 0;
        // Marka bos olsa bile rev sart — aksi halde eski hot her seyi ezer
        const hotSupports =
          hotCoversLocal &&
          (!markaKey || hot.SUPPORTED.has(markaKey)) &&
          hotPavoRev >= minPavoRev;
        if (hotSupports) {
          createOkcClient = hot.createOkcClient;
        } else {
          try {
            const fsHot = require('fs');
            if (fsHot.existsSync(cachedBundle)) {
              fsHot.renameSync(cachedBundle, `${cachedBundle}.stale-${Date.now()}`);
            }
          } catch (_) {
            /* ignore */
          }
        }
      }
    } catch (_) {
      /* eski bundle export etmiyor olabilir */
    }
    }
    if (!createOkcClient) {
      createOkcClient = localCreate;
    }
    let client;
    try {
      client = createOkcClient(marka, cihazEff, stateDir, {
        onCardProgress: async (detail) => {
          try {
            if (_event && _event.sender && !(_event.sender.isDestroyed && _event.sender.isDestroyed())) {
              _event.sender.send('gm-pavo-sale-progress', detail || {});
            }
          } catch (_) {
            /* ignore */
          }
        },
        onPairingProgress: async (detail) => {
          try {
            if (_event && _event.sender && !(_event.sender.isDestroyed && _event.sender.isDestroyed())) {
              _event.sender.send('gm-pavo-pairing-progress', detail || {});
            }
          } catch (_) {
            /* ignore */
          }
        },
      });
    } catch (eCreate) {
      const em = String(eCreate && eCreate.message ? eCreate.message : eCreate);
      if (createOkcClient !== localCreate && /Desteklenmeyen OKC marka/i.test(em)) {
        createOkcClient = localCreate;
        client = createOkcClient(marka, cihazEff, stateDir, {
          onCardProgress: async (detail) => {
            try {
              if (_event && _event.sender && !(_event.sender.isDestroyed && _event.sender.isDestroyed())) {
                _event.sender.send('gm-pavo-sale-progress', detail || {});
              }
            } catch (_) {
              /* ignore */
            }
          },
          onPairingProgress: async (detail) => {
            try {
              if (_event && _event.sender && !(_event.sender.isDestroyed && _event.sender.isDestroyed())) {
                _event.sender.send('gm-pavo-pairing-progress', detail || {});
              }
            } catch (_) {
              /* ignore */
            }
          },
        });
      } else {
        throw eCreate;
      }
    }
    if (typeof client._reloadSequenceFromDisk === 'function') {
      client._reloadSequenceFromDisk();
    }
    activeOkcSaleClient = client;
    // Nakit/kart: executeSale card_payment ile biter; ok yoksa henuz tamam degil
    // Beko masa UI: yerel Token Cloud — acik sepet temizligine izin
    if (marka === 'beko' && fis && typeof fis === 'object') {
      fis._beko_desktop_sale = true;
      if (!fis.kaynak) fis.kaynak = 'yerel_program';
    }

    // UI tahsilat hint — PHP fis tam sepet kalsa bile POS tutari buradan gelir
    const uiHint =
      (body.ui && typeof body.ui === 'object' && body.ui) ||
      (body.payload && typeof body.payload === 'object' && body.payload) ||
      (fis && fis.pavo_ui_hint) ||
      {};
    if (marka === 'pavo' && fis && typeof fis === 'object') {
      try {
        const { normalizePavoPartialSaleFis } = require('../okc-agent/pavo-rest-utils');
        normalizePavoPartialSaleFis(fis, uiHint);
        fis.pavo_ui_hint = uiHint;
      } catch (eNorm) {
        console.error('[gm-pavo-sale] normalize:', String(eNorm && eNorm.message ? eNorm.message : eNorm));
      }
    }

    const sonuc = await client.executeSale(fis, uiHint);
    const cp = sonuc && sonuc.card_payment;
    if (cp && cp.ok === false) {
      return {
        ok: false,
        error: (cp && cp.message) || 'Pavo odemesi tamamlanmadi.',
        sonuc: sonuc || {},
      };
    }
    if (cp && cp.ok === true) {
      return { ok: true, sonuc: sonuc || {}, error: null };
    }
    const dataNodes = [
      sonuc && sonuc.initiate && sonuc.initiate.Data,
      sonuc && sonuc.restaurant && sonuc.restaurant.Data,
      sonuc && sonuc.advance && sonuc.advance.Data,
      sonuc && sonuc.start_advance && sonuc.start_advance.Data,
      sonuc && sonuc.start_sale && sonuc.start_sale.Data,
      sonuc && sonuc.finalize && sonuc.finalize.Data,
    ];
    for (const data of dataNodes) {
      const st = data ? parseInt(data.StatusId, 10) : 0;
      if ([5, 6, 18, 20].includes(st)) {
        return { ok: true, sonuc: sonuc || {}, error: null };
      }
    }
    // Parçalı tam kapanış: StartSaleWithItems + AddPayment + FinalizeSale
    const advOk =
      sonuc &&
      (sonuc.flow === 'advance_sale' ||
        sonuc.flow === 'split_sale' ||
        sonuc.advance_via) &&
      !sonuc.card_pending &&
      ((sonuc.finalize && sonuc.finalize.HasError === false) ||
        (sonuc.advance && sonuc.advance.HasError === false));
    if (advOk) {
      return { ok: true, sonuc: sonuc || {}, error: null };
    }
    return {
      ok: false,
      error: 'Pavo odeme sonucu dogrulanamadi.',
      sonuc: Object.assign({}, sonuc || {}, { phase: 'bekliyor', card_pending: true }),
    };
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    const iptal = /iptal|İptal|vazgec|vazgeç|abandon|tamamlanmad/i.test(msg);
    return {
      ok: false,
      error: msg,
      sonuc: {
        error: msg,
        phase: iptal ? 'iptal' : 'basarisiz',
        card_payment_phase: iptal ? 'iptal' : 'basarisiz',
        card_payment_message: msg,
        card_pending: false,
      },
    };
  } finally {
    activeOkcSaleClient = null;
  }
});

ipcMain.handle('gm-pavo-sale-abort', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return { ok: false, error: denied.error };
  const client = activeOkcSaleClient;
  if (!client) return { ok: true, idle: true };
  try {
    if (typeof client.abortCurrentSale === 'function') {
      await client.abortCurrentSale();
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

ipcMain.handle('gm-list-printers', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return { ok: false, printers: [], error: denied.error };
  try {
    const list = await listWindowsPrinters();
    return { ok: true, printers: Array.isArray(list) ? list : [] };
  } catch (e) {
    return { ok: false, printers: [], error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-panel-fetch', async (event, payload) => {
  try {
    const denied = ipcDeny(event, 'pos');
    if (denied) return { ok: false, status: 403, headers: {}, body: '{"ok":false,"error":"ipc_kaynak"}' };
    let url = String(payload?.url || '');
    if (!isAllowedPanelFetchUrl(url)) {
      return { ok: false, status: 403, headers: {}, body: '{"ok":false,"error":"origin_engelli"}' };
    }
    // /panel/fis-sablonlari/islem/* → /panel/islem/* (pretty-URL relative path hatası)
    try {
      const u = new URL(url);
      const fixed = String(u.pathname || '').replace(
        /\/panel\/(?:fis-sablonlari|fis_sablonlari|fis-tasarimci|yazicilar-mutfak|yazicilar)\/islem\//i,
        '/panel/islem/'
      );
      if (fixed !== u.pathname) {
        console.error('[GaziMenu] panel-fetch URL duzeltildi:', u.pathname, '→', fixed);
        u.pathname = fixed;
        url = u.href;
      }
    } catch (_) {
      /* keep */
    }
    const method = String(payload?.method || 'GET').toUpperCase();
    const headers = Object.assign({}, payload?.headers || {});
    const timeoutMs = Math.max(0, Number(payload?.timeoutMs) || 0);
    const init = { method, headers };
    if (payload?.body != null && method !== 'GET' && method !== 'HEAD') {
      init.body = String(payload.body);
    }
    let abortTimer = null;
    if (timeoutMs > 0 && typeof AbortController !== 'undefined') {
      const ctrl = new AbortController();
      init.signal = ctrl.signal;
      abortTimer = setTimeout(() => {
        try {
          ctrl.abort();
        } catch (_) {
          /* ignore */
        }
      }, timeoutMs);
    }
    const ses = event.sender.session;
    let res;
    try {
      res = await ses.fetch(url, init);
    } finally {
      if (abortTimer) clearTimeout(abortTimer);
    }
    const body = await res.text();
    const hdrs = {};
    try {
      res.headers.forEach((v, k) => {
        hdrs[k] = v;
      });
    } catch (_) {
      /* ignore */
    }
    return { ok: res.ok, status: res.status, headers: hdrs, body };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      headers: {},
      body: JSON.stringify({ ok: false, error: String(e && e.message ? e.message : e) }),
    };
  }
});

ipcMain.handle('get-display-info', async (event) => {
  const denied = ipcDeny(event, 'setup');
  if (denied) return denied;
  try {
    const screens = await getOrderedScreens();
    return {
      screenCount: screens.length,
      hasSecondScreen: screens.length >= 2,
      screens: screens.map((s) => ({
        index: s.Index,
        primary: !!s.Primary,
        width: s.W,
        height: s.H,
      })),
    };
  } catch (e) {
    return { screenCount: 1, hasSecondScreen: false, screens: [], error: String(e.message || e) };
  }
});

ipcMain.handle('get-setup-info', (event) => {
  const denied = ipcDeny(event, 'setup');
  if (denied) return denied;
  const userData = app.getPath('userData');
  const appRoot = app.getAppPath();
  const settings = loadSettings(userData, appRoot);
  return {
    appName: APP_NAME,
    panelBaseUrl: settings.panelBaseUrl || readPanelBaseUrl(appRoot),
    setupComplete: isSetupComplete(userData),
    state: loadSetupState(userData),
    settings: settingsForRenderer(settings),
  };
});

ipcMain.handle('get-settings', async (event) => {
  const denied = ipcDeny(event, 'trusted');
  if (denied) return denied;
  const userData = app.getPath('userData');
  let displayInfo = { screenCount: 1, hasSecondScreen: false, screens: [] };
  try {
    const screens = await getOrderedScreens();
    displayInfo = {
      screenCount: screens.length,
      hasSecondScreen: screens.length >= 2,
      screens: screens.map((s) => ({
        index: s.Index,
        primary: !!s.Primary,
        width: s.W,
        height: s.H,
      })),
    };
  } catch (_) {
    /* ignore */
  }
  const state = loadSetupState(userData);
  return {
    appName: APP_NAME,
    setupComplete: isSetupComplete(userData),
    settings: settingsForRenderer(loadSettings(userData, app.getAppPath())),
    displayInfo,
    displayLinks: state?.displayLinks || null,
    services: getServicesStatus(),
  };
});

ipcMain.handle('gm-services-status', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    return { ok: true, services: getServicesStatus() };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e), services: getServicesStatus() };
  }
});

function lanHubOrErr() {
  if (!lanHub) return { ok: false, error: 'lan_hub_kapali' };
  return null;
}

ipcMain.handle('gm-geo-allow-once', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  const href = senderHref(event);
  if (!isAyarlarKonumUrl(href)) {
    return { ok: false, error: 'konum_sekmesi_degil' };
  }
  geoOnceUntil = Date.now() + 25000;
  return { ok: true };
});

ipcMain.handle('gm-lan-pair-start', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  const miss = lanHubOrErr();
  if (miss) return miss;
  try {
    return lanHub.startPairing();
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-lan-pair-status', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  const miss = lanHubOrErr();
  if (miss) return miss;
  try {
    return lanHub.pairingStatus();
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-lan-pair-cancel', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  const miss = lanHubOrErr();
  if (miss) return miss;
  try {
    return lanHub.cancelPairing();
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-lan-devices', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  const miss = lanHubOrErr();
  if (miss) return { ok: true, devices: [] };
  try {
    return lanHub.listPairedDevices();
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e), devices: [] };
  }
});

ipcMain.handle('gm-lan-device-revoke', async (event, id) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  const miss = lanHubOrErr();
  if (miss) return miss;
  try {
    return lanHub.revokePairedDevice(id);
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-lan-broadcast', async (event, payload) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  const miss = lanHubOrErr();
  if (miss) return miss;
  try {
    const p = payload && typeof payload === 'object' ? payload : {};
    return lanHub.broadcastEvent(p.type || p.event, p);
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-beko-wire-hub-status', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  return { ok: true, ...bekoWireHubStatus() };
});

ipcMain.handle('gm-beko-wire-hub-restart', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    const { loadOkcConfig } = require('../okc-agent/config');
    const cfg = loadOkcConfig(getConfigPath(app.getPath('userData'))) || {};
    const cihaz = (cfg.okc && cfg.okc.cihaz) || {};
    const { isBekoCloudCihaz, isExplicitWireType } = require('../okc-agent/okc-cihaz-normalize');
    if (isBekoCloudCihaz(cihaz) && !isExplicitWireType(cihaz)) {
      stopBekoWireHub();
      return { ok: true, skipped: 'cloud', message: 'Cloud modunda Wire Hub kapalı' };
    }
    const drv = await ensureBekoWireDriver({
      userDataPath: app.getPath('userData'),
      appPath: app.getAppPath(),
      resourcesPath: process.resourcesPath,
    });
    const hub = startBekoWireHub({
      appPath: app.getAppPath(),
      resourcesPath: process.resourcesPath,
      firma: resolveBekoWireFirma(cihaz),
      port: 18787,
    });
    return { ok: !!hub.ok, ...hub, driver: drv, services: getServicesStatus() };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

function sanitizeOkcCihazForIpc(cihaz) {
  const out = { ...(cihaz || {}) };
  if (out.client_secret) out.client_secret_set = true;
  delete out.client_secret;
  delete out.cloud_client_secret;
  return out;
}

ipcMain.handle('gm-okc-cihaz-get', async (event, opts) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    const cfgPath = getConfigPath(app.getPath('userData'));
    const localOnly = !!(opts && opts.localOnly);
    const cfg = loadYamlConfig(cfgPath);
    const yamlCihaz = (cfg.okc && cfg.okc.cihaz) || {};
    let cihaz = {};
    if (!localOnly) {
      try {
        const live = await fetchPanelOkcCihaz(cfgPath, { cacheToYaml: true });
        if (live && live.ok && live.cihaz) {
          const { mergeOkcCihazLocalRemote } = require('../okc-agent/okc-cihaz-normalize');
          cihaz = mergeOkcCihazLocalRemote(yamlCihaz, live.cihaz);
        }
      } catch (_) {
        /* yaml */
      }
    }
    if (!cihaz || !Object.keys(cihaz).length) {
      cihaz = yamlCihaz;
    }
    return { ok: true, cihaz: sanitizeOkcCihazForIpc(cihaz), source: localOnly ? 'yaml' : 'panel' };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e), cihaz: {} };
  }
});

ipcMain.handle('gm-okc-sync-from-panel', async (event) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    const cfgPath = getConfigPath(app.getPath('userData'));
    const live = await fetchPanelOkcCihaz(cfgPath, { cacheToYaml: true });
    const cfg = loadYamlConfig(cfgPath);
    const yamlCihaz = (cfg.okc && cfg.okc.cihaz) || {};
    const { isBekoCloudCihaz, isExplicitWireType, mergeOkcCihazLocalRemote } = require('../okc-agent/okc-cihaz-normalize');
    const cihaz = (live && live.ok && live.cihaz)
      ? mergeOkcCihazLocalRemote(yamlCihaz, live.cihaz)
      : yamlCihaz;
    const startWire = async () => {
      await ensureBekoWireDriver({
        userDataPath: app.getPath('userData'),
        appPath: app.getAppPath(),
        resourcesPath: process.resourcesPath,
      });
      startBekoWireHub({
        appPath: app.getAppPath(),
        resourcesPath: process.resourcesPath,
        firma: resolveBekoWireFirma(cihaz),
        port: 18787,
      });
    };
    if (isExplicitWireType(cihaz)) {
      await startWire();
    } else if (isBekoCloudCihaz(cihaz)) {
      stopBekoWireHub();
    } else if (String((cihaz && cihaz.connection_type) || '').toUpperCase().includes('WIRE')) {
      await startWire();
    }
    return {
      ok: !!(live && live.ok),
      changed: true,
      reason: (live && live.source) || '',
      cihaz: sanitizeOkcCihazForIpc(cihaz),
    };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e), cihaz: {} };
  }
});

ipcMain.handle('gm-okc-cihaz-save', async (event, payload) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    const cfgPath = getConfigPath(app.getPath('userData'));
    const cihaz = patchOkcCihaz(cfgPath, payload && typeof payload === 'object' ? payload : {}, {
      forceType: true,
    });
    const { isBekoCloudCihaz, isExplicitWireType } = require('../okc-agent/okc-cihaz-normalize');
    const startWire = async () => {
      await ensureBekoWireDriver({
        userDataPath: app.getPath('userData'),
        appPath: app.getAppPath(),
        resourcesPath: process.resourcesPath,
      });
      startBekoWireHub({
        appPath: app.getAppPath(),
        resourcesPath: process.resourcesPath,
        firma: resolveBekoWireFirma(cihaz),
        port: 18787,
      });
    };
    if (isExplicitWireType(cihaz)) {
      await startWire();
    } else if (isBekoCloudCihaz(cihaz)) {
      stopBekoWireHub();
    } else if (String((cihaz && cihaz.connection_type) || '').toUpperCase().includes('WIRE')) {
      await startWire();
    }
    const safe = { ...cihaz };
    if (safe.client_secret) safe.client_secret_set = true;
    delete safe.client_secret;
    delete safe.cloud_client_secret;
    return { ok: true, cihaz: safe };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-beko-cloud-test', async (event, payload) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    const { diagnoseBekoCloud } = require('../okc-agent/beko-cloud-api');
    const { maybePromoteTokenCloud } = require('../okc-agent/okc-cihaz-normalize');
    const cfgPath = getConfigPath(app.getPath('userData'));
    const cfg = loadYamlConfig(cfgPath);
    const yamlCihaz = (cfg.okc && cfg.okc.cihaz) || {};
    const form = payload && typeof payload === 'object' ? payload : {};
    const cihaz = maybePromoteTokenCloud({
      ...yamlCihaz,
      ...form,
      connection_type: 'TOKEN_CLOUD',
      api_ortam: form.api_ortam || yamlCihaz.api_ortam || 'TEST',
      api_mode: form.api_mode || yamlCihaz.api_mode || 'TEST',
    });
    if (!cihaz.cloud_api_base && !cihaz.api_base_url) {
      cihaz.api_base_url = 'https://test-api.devtokeninc.com/dtokc/integration';
      cihaz.cloud_api_base = cihaz.api_base_url;
    }
    if (!cihaz.cloud_auth_url) {
      cihaz.cloud_auth_url = 'https://test-api.devtokeninc.com/app-store/external/v1/auth/token';
    }
    if (!cihaz.client_secret && yamlCihaz.client_secret) cihaz.client_secret = yamlCihaz.client_secret;
    patchOkcCihaz(cfgPath, cihaz, { forceType: true });
    stopBekoWireHub();
    const result = await diagnoseBekoCloud(cihaz, { sendBasket: !!form.sendBasket });
    return { ok: !!(result && result.ok), ...result };
  } catch (e) {
    return { ok: false, connected: false, message: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle('gm-restart-service', async (event, name) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return denied;
  try {
    return await restartService(name);
  } catch (e) {
    return {
      ok: false,
      error: String(e && e.message ? e.message : e),
      services: getServicesStatus(),
    };
  }
});

ipcMain.handle('save-settings', async (event, payload) => {
  const denied = ipcDeny(event, 'trusted');
  if (denied) return denied;
  const userData = app.getPath('userData');
  const prev = loadSettings(userData, app.getAppPath());
  const next = saveSettings(userData, payload || {});
  refreshTrayMenu();

  const displayModeChanged =
    payload &&
    'secondaryDisplayMode' in payload &&
    payload.secondaryDisplayMode !== prev.secondaryDisplayMode;

  if (displayModeChanged && isSetupComplete(userData)) {
    try {
      await applyDisplayConfig(userData);
      if (next.autoStartChrome !== false) {
        await launchDisplays();
      }
    } catch (e) {
      showError(`Ekran ayari kaydedildi ancak menu yapilandirmasi guncellenemedi: ${e.message}`);
    }
  }

  const lanChanged =
    payload &&
    ('lanHubEnabled' in payload || 'lanPort' in payload || 'lanPreferredIp' in payload || 'lanToken' in payload);
  if (lanChanged && isSetupComplete(userData)) {
    startLanHub().catch((e) => console.error('[GaziMenu LAN] ayar sonrasi:', e));
  }

  if (payload && 'windowMode' in payload && menuWindow && !menuWindow.isDestroyed()) {
    scheduleMenuWindowMode(menuWindow, next.windowMode);
  }

  if (
    payload &&
    ('kitchenPrintMode' in payload || 'deviceRole' in payload || 'venueDevices' in payload) &&
    injectMenuHostFlags
  ) {
    injectMenuHostFlags().catch(() => {});
  }

  return settingsForRenderer(next);
});

ipcMain.handle('setup-request-sms', async (event, payload) => {
  const denied = ipcDeny(event, 'setup');
  if (denied) return denied;
  const { requestPrintAgentSms } = require('../setup/panel-api');
  return requestPrintAgentSms(payload.panelBaseUrl, payload.username);
});

ipcMain.handle('run-setup', async (event, payload) => {
  const denied = ipcDeny(event, 'setup');
  if (denied) {
    throw new Error('Kurulum penceresi doğrulanamadı. Programı kapatıp yeniden açın.');
  }
  const result = await runSetup({
    authMode: payload.authMode,
    username: payload.username,
    password: payload.password,
    apiKey: payload.apiKey,
    smsKod: payload.smsKod,
    challengeId: payload.challengeId,
    panelBaseUrl: payload.panelBaseUrl,
    secondaryDisplayMode: payload.secondaryDisplayMode,
    deviceRole: payload.deviceRole,
    deviceLabel: payload.deviceLabel,
    venueDevices: payload.venueDevices,
    venueKasaCount: payload.venueKasaCount,
    venueGarsonCount: payload.venueGarsonCount,
    onProgress: (p) => {
      if (setupWindow && !setupWindow.isDestroyed()) {
        setupWindow.webContents.send('setup-progress', p);
      }
    },
  });
  registerAutoLaunch();
  refreshTrayMenu();

  if (setupWindow && !setupWindow.isDestroyed()) {
    setupWindow.webContents.send('setup-progress', {
      step: 'services',
      message: 'Yazıcı ve ekranlar başlatılıyor...',
    });
  }

  await runStartupServices();

  if (setupWindow && !setupWindow.isDestroyed()) {
    setupWindow.webContents.send('setup-progress', {
      step: 'finished',
      message: 'Hazır. Pencere kapanıyor...',
    });
    setTimeout(() => {
      if (setupWindow && !setupWindow.isDestroyed()) setupWindow.close();
    }, 1200);
  }

  return result;
});

ipcMain.handle('open-setup-wizard', (event) => {
  const denied = ipcDeny(event, 'trusted');
  if (denied) return denied;
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.close();
  }
  openSetupWindow();
});

ipcMain.handle('close-window', (e) => {
  const denied = ipcDeny(e, 'trusted');
  if (denied) return denied;
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) win.close();
});

ipcMain.handle('open-menu', (event) => {
  const denied = ipcDeny(event, 'setup');
  if (denied) return denied;
  return launchDisplays();
});

ipcMain.handle('open-external', (event, url) => {
  const denied = ipcDeny(event, 'trusted');
  if (denied) return { ok: false, error: denied.error };
  if (!isAllowedExternalUrl(url)) return { ok: false, error: 'origin_engelli' };
  return shell.openExternal(String(url));
});

ipcMain.handle('gm-open-payment-html', (event, html) => {
  const denied = ipcDeny(event, 'pos');
  if (denied) return { ok: false, error: denied.error };
  const raw = String(html || '');
  if (!looksLikeHostedPaymentHtml(raw)) return { ok: false, error: 'odeme_html' };
  return openHostedPaymentWindow(raw);
});

/** Samsung tarzı güncelleyici: stage'den çalışır, single-instance kilidine girmez */
const __gmApplyArgs = parseApplyUpdateArgs(process.argv);
if (__gmApplyArgs) {
  app.whenReady().then(async () => {
    try {
      await runApplyUpdateMode(__gmApplyArgs);
    } catch (e) {
      console.error('[GaziMenu] apply-update:', e && e.message ? e.message : e);
      try {
        app.quit();
      } catch (_) {
        /* ignore */
      }
    }
  });
  app.on('window-all-closed', (e) => {
    e.preventDefault();
  });
} else {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      if (menuWindow && !menuWindow.isDestroyed()) {
        try {
          if (menuWindow.isMinimized()) menuWindow.restore();
          menuWindow.show();
          menuWindow.focus();
        } catch (_) {
          /* ignore */
        }
      } else if (setupWindow && !setupWindow.isDestroyed()) {
        setupWindow.focus();
      }
    });

    app.whenReady().then(async () => {
      try {
        applyAsciiUserAgent(session.defaultSession);
      } catch (_) {
        /* ignore */
      }
      try {
        registerPanelUiProtocolHandler();
      } catch (eProto) {
        console.error('[GaziMenu] gm-ui protocol:', eProto.message || eProto);
      }
      try {
        registerMediaProtocolHandler();
      } catch (eMedia) {
        console.error('[GaziMenu] gm-media protocol:', eMedia.message || eMedia);
      }
      // Zayıf kiosk: raster penceresi + 500 görsel prefetch açılışı kitler
      let __perfSaver = false;
      try {
        __perfSaver = !!loadSettings(__gmRoots.userData).perfSaverActive;
      } catch (_) {
        __perfSaver = false;
      }
      if (__perfSaver) {
        console.error('[GaziMenu] PerfSaver: acik (zayif kiosk profili)');
      }
      if (!__perfSaver) {
        try {
          setImmediate(() => warmRasterWindow(340));
        } catch (_) {
          /* ignore */
        }
      }
      // Mevcut bootstrap varsa ürün görsellerini arka planda ısıt
      try {
        const snap = __gmOffline.getSnapshot('bootstrap');
        if (snap && snap.ok && snap.bootstrap && snap.bootstrap.ok) {
          const prefetchMax = __perfSaver ? 48 : 120;
          const prefetchDelay = __perfSaver ? 8000 : 2500;
          setTimeout(() => {
            prefetchFromBootstrap(snap.bootstrap, { max: prefetchMax }).catch(() => {});
          }, prefetchDelay);
        }
      } catch (eWarm) {
        /* ignore */
      }
      createTray();
      const userData = app.getPath('userData');
      // Kiosk / kurulum yolu her zaman tek köke kilitli
      try {
        saveSettings(userData, { gaziRoot: __gmRoots.gaziRoot });
      } catch (eSet) {
        console.error('[GaziMenu] gaziRoot kilit:', eSet.message || eSet);
      }

      if (isSetupComplete(userData)) {
        registerAutoLaunch();
        try {
          await runStartupServices();
        } catch (e) {
          showError(String(e));
        }
      } else {
        openSetupWindow();
      }
    });

    app.on('before-quit', () => {
      app.isQuitting = true;
      closeSecondaryWindows();
      stopLanHub();
      stopAgent();
      stopOkcAgent();
    });

    app.on('window-all-closed', (e) => {
      e.preventDefault();
    });
  }
}
