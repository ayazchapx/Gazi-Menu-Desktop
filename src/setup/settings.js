'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { normalizeBaseUrl, DEFAULT_PANEL, getStatePath, isLegacyGaziRoot, DEFAULT_INSTALL_ROOT } = require('./paths');

const DEFAULTS = {
  autoStartChrome: true,
  autoStartPrintAgent: true,
  autoStartOkcAgent: true,
  panelBaseUrl: DEFAULT_PANEL,
  gaziRoot: DEFAULT_INSTALL_ROOT,
  secondaryDisplayMode: 'none',
  /** fullscreen = native F11 tam ekran, windowed = çerçeveli pencere */
  windowMode: 'fullscreen',
  /** local = hemen yerel bas (şablon ESC/POS); agent = mutfak ajanı kuyruğu (PDF/şablon) */
  kitchenPrintMode: 'local',
  /** Müşteri ekranı reklam videosu (yerel kopya yolu) */
  customerDisplayVideoPath: '',
  customerDisplayVideoName: '',
  lanHubEnabled: true,
  lanPort: 8787,
  lanPreferredIp: '',
  lanToken: '',
  /** Loopback HTTP yazma (garson/print/bootstrap). Renderer'a verilmez. */
  lanLocalSecret: '',
  /**
   * Bu PC’nin görevi. Mekânda birden fazla Electron kiosk olabilir
   * (kasa/admin + garson kiosk). Telefon APK sayısı buraya yazılmaz.
   * kasa | garson
   */
  deviceRole: 'kasa',
  deviceLabel: '',
  venueDevices: { kasa: 1, garson: 0 },
  /**
   * Düşük donanım: yazılım grafik.
   * false = donanım GPU (güçlü PC'de daha akıcı).
   * Varsayılan false — i9/dGPU'da yazılım grafik ürün resimlerini kasıtıyor.
   */
  lowGpuMode: false,
  /**
   * Zayıf kiosk performansı: 'auto' | true | false
   * auto = ≤8.75GB RAM veya ≤4 çekirdek → aç
   * Açıkken: daha az media prefetch, raster ısıtma yok, 2. ekran throttle
   */
  perfSaver: 'auto',
};

function detectWeakKiosk() {
  try {
    const gb = os.totalmem() / (1024 * 1024 * 1024);
    const cpus = (os.cpus() || []).length;
    return gb <= 8.75 || (cpus > 0 && cpus <= 4);
  } catch (_) {
    return false;
  }
}

/** Kaydedilmiş değerden efektif perfSaver (boolean) */
function resolvePerfSaver(savedValue) {
  if (savedValue === true || savedValue === 'on' || savedValue === 'true') return true;
  if (savedValue === false || savedValue === 'off' || savedValue === 'false') return false;
  return detectWeakKiosk();
}

function normalizePerfSaver(value) {
  if (value === true || value === 'on' || value === 'true') return true;
  if (value === false || value === 'off' || value === 'false') return false;
  return 'auto';
}

function getSettingsPath(userDataPath) {
  // userData zaten .../GaziMenu/data
  if (path.basename(userDataPath).toLowerCase() === 'data') {
    return path.join(userDataPath, 'app-settings.json');
  }
  return path.join(userDataPath, 'data', 'app-settings.json');
}

/** LAN bind kapısı (0.0.0.0 vs 127.0.0.1). Hub kimliği değil; buluta gönderilmez. */
function generateLanToken() {
  return crypto.randomBytes(32).toString('hex');
}

/** Renderer / IPC — ham lanToken sızmasın */
function settingsForRenderer(settings) {
  const out = { ...(settings || {}) };
  const has = !!String(out.lanToken || '').trim();
  out.lanTokenSet = has;
  out.lanToken = '';
  out.lanLocalSecret = '';
  return out;
}

/**
 * Diskte lanToken yoksa bir kez üret ve yaz. Mevcut ayarları ezmez.
 */
function ensureLanToken(userDataPath) {
  const file = getSettingsPath(userDataPath);
  let saved = {};
  try {
    if (fs.existsSync(file)) {
      saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!saved || typeof saved !== 'object') saved = {};
    }
  } catch (_) {
    saved = {};
  }
  const existing = String(saved.lanToken || '').trim();
  if (existing) return existing;
  const token = generateLanToken();
  saved.lanToken = token;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(saved, null, 2), 'utf8');
  } catch (e) {
    console.error('[GaziMenu] lanToken yazilamadi:', e && e.message ? e.message : e);
  }
  return token;
}

function ensureLanLocalSecret(userDataPath) {
  const file = getSettingsPath(userDataPath);
  let saved = {};
  try {
    if (fs.existsSync(file)) {
      saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!saved || typeof saved !== 'object') saved = {};
    }
  } catch (_) {
    saved = {};
  }
  const existing = String(saved.lanLocalSecret || '').trim();
  if (existing) return existing;
  const token = generateLanToken();
  saved.lanLocalSecret = token;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(saved, null, 2), 'utf8');
  } catch (e) {
    console.error('[GaziMenu] lanLocalSecret yazilamadi:', e && e.message ? e.message : e);
  }
  return token;
}

function loadSettings(userDataPath, appRoot) {
  const file = getSettingsPath(userDataPath);
  let saved = {};
  try {
    if (fs.existsSync(file)) {
      saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  } catch (_) {
    saved = {};
  }

  let panelBaseUrl = saved.panelBaseUrl;
  if (!panelBaseUrl) {
    try {
      const state = JSON.parse(fs.readFileSync(getStatePath(userDataPath), 'utf8'));
      panelBaseUrl = state.panelBaseUrl;
    } catch (_) {
      /* ignore */
    }
  }
  if (!panelBaseUrl && appRoot) {
    const { readPanelBaseUrl } = require('./paths');
    panelBaseUrl = readPanelBaseUrl(appRoot);
  }

  let gaziRoot = String(saved.gaziRoot || DEFAULTS.gaziRoot).trim() || DEFAULTS.gaziRoot;
  if (isLegacyGaziRoot(gaziRoot)) {
    gaziRoot = process.env.GM_INSTALL_ROOT || process.env.GM_GAZI_ROOT || DEFAULT_INSTALL_ROOT;
  }

  const perfSaverStored = Object.prototype.hasOwnProperty.call(saved, 'perfSaver')
    ? normalizePerfSaver(saved.perfSaver)
    : DEFAULTS.perfSaver;

  const lanToken = String(saved.lanToken || '').trim() || ensureLanToken(userDataPath);
  const lanLocalSecret = String(saved.lanLocalSecret || '').trim() || ensureLanLocalSecret(userDataPath);

  return {
    ...DEFAULTS,
    ...saved,
    panelBaseUrl: normalizeBaseUrl(panelBaseUrl || DEFAULT_PANEL),
    gaziRoot,
    autoStartChrome: saved.autoStartChrome !== false,
    autoStartPrintAgent: saved.autoStartPrintAgent !== false,
    autoStartOkcAgent: saved.autoStartOkcAgent !== false,
    secondaryDisplayMode: normalizeSecondaryMode(saved.secondaryDisplayMode),
    windowMode: normalizeWindowMode(saved.windowMode),
    kitchenPrintMode: normalizeKitchenPrintMode(saved.kitchenPrintMode),
    lanHubEnabled: saved.lanHubEnabled !== false,
    lanPort: Math.max(1, Math.min(65535, parseInt(saved.lanPort || DEFAULTS.lanPort, 10) || 8787)),
    lanPreferredIp: String(saved.lanPreferredIp || '').trim(),
    lanToken,
    lanLocalSecret,
    deviceRole: normalizeDeviceRole(saved.deviceRole),
    deviceLabel: String(saved.deviceLabel || '').trim(),
    venueDevices: normalizeVenueDevices(saved.venueDevices),
    customerDisplayVideoPath: String(saved.customerDisplayVideoPath || '').trim(),
    customerDisplayVideoName: String(saved.customerDisplayVideoName || '').trim(),
    lowGpuMode: Object.prototype.hasOwnProperty.call(saved, 'lowGpuMode')
      ? saved.lowGpuMode !== false
      : DEFAULTS.lowGpuMode,
    perfSaver: perfSaverStored,
    /** UI / main için çözülmüş boolean */
    perfSaverActive: resolvePerfSaver(perfSaverStored),
  };
}

function normalizeSecondaryMode(mode) {
  const m = String(mode || 'none').toLowerCase();
  if (m === 'ekran2' || m === 'boarding') return m;
  return 'none';
}

function normalizeWindowMode(mode) {
  const m = String(mode || 'fullscreen').toLowerCase();
  if (m === 'windowed' || m === 'window' || m === 'pencere') return 'windowed';
  return 'fullscreen';
}

function normalizeKitchenPrintMode(mode) {
  const m = String(mode || 'local').toLowerCase();
  if (m === 'agent' || m === 'ajan' || m === 'mutfak' || m === 'queue' || m === 'kuyruk') return 'agent';
  return 'local';
}

function normalizeDeviceRole(role) {
  const r = String(role || 'kasa')
    .toLowerCase()
    .trim();
  if (r === 'garson' || r === 'waiter' || r === 'garson_kiosk' || r === 'waiter_kiosk') return 'garson';
  return 'kasa';
}

function normalizeVenueDevices(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const kasaRaw = src.kasa != null ? src.kasa : src.admin;
  const garsonRaw = src.garson != null ? src.garson : src.waiter;
  const kasa = Math.max(1, Math.min(20, parseInt(kasaRaw, 10) || 1));
  const garson = Math.max(0, Math.min(50, parseInt(garsonRaw, 10) || 0));
  return { kasa, garson };
}

/** Kurulum / rol değişiminde önerilen servis tavanı (garson kiosk LAN/OKC host etmez). */
function defaultsForDeviceRole(role) {
  const r = normalizeDeviceRole(role);
  if (r === 'garson') {
    return {
      deviceRole: 'garson',
      lanHubEnabled: false,
      autoStartOkcAgent: false,
      secondaryDisplayMode: 'none',
    };
  }
  return {
    deviceRole: 'kasa',
    lanHubEnabled: true,
    autoStartOkcAgent: true,
  };
}

function saveSettings(userDataPath, partial) {
  const file = getSettingsPath(userDataPath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const current = loadSettings(userDataPath);
  const next = {
    ...current,
    ...partial,
    panelBaseUrl: normalizeBaseUrl(partial.panelBaseUrl || current.panelBaseUrl),
    gaziRoot: (() => {
      const gr = String(partial.gaziRoot || current.gaziRoot).trim() || DEFAULTS.gaziRoot;
      if (isLegacyGaziRoot(gr)) {
        return process.env.GM_INSTALL_ROOT || process.env.GM_GAZI_ROOT || DEFAULT_INSTALL_ROOT;
      }
      return gr;
    })(),
  };
  if (partial.secondaryDisplayMode !== undefined) {
    next.secondaryDisplayMode = normalizeSecondaryMode(partial.secondaryDisplayMode);
  }
  if (partial.windowMode !== undefined) {
    next.windowMode = normalizeWindowMode(partial.windowMode);
  }
  if (partial.kitchenPrintMode !== undefined) {
    next.kitchenPrintMode = normalizeKitchenPrintMode(partial.kitchenPrintMode);
  }
  if (partial.lanHubEnabled !== undefined) {
    next.lanHubEnabled = partial.lanHubEnabled !== false;
  }
  if (partial.lanPort !== undefined) {
    next.lanPort = Math.max(1, Math.min(65535, parseInt(partial.lanPort, 10) || 8787));
  }
  if (partial.lanPreferredIp !== undefined) {
    next.lanPreferredIp = String(partial.lanPreferredIp || '').trim();
  }
  if (partial.lanToken !== undefined) {
    const t = String(partial.lanToken || '').trim();
    next.lanToken = t || current.lanToken || generateLanToken();
  } else if (!String(next.lanToken || '').trim()) {
    next.lanToken = generateLanToken();
  }
  if (partial.lanLocalSecret !== undefined) {
    next.lanLocalSecret = current.lanLocalSecret || generateLanToken();
  } else if (!String(next.lanLocalSecret || '').trim()) {
    next.lanLocalSecret = current.lanLocalSecret || generateLanToken();
  }
  if (partial.customerDisplayVideoPath !== undefined) {
    next.customerDisplayVideoPath = String(partial.customerDisplayVideoPath || '').trim();
  }
  if (partial.customerDisplayVideoName !== undefined) {
    next.customerDisplayVideoName = String(partial.customerDisplayVideoName || '').trim();
  }
  if (partial.lowGpuMode !== undefined) {
    next.lowGpuMode = partial.lowGpuMode !== false;
  }
  if (partial.perfSaver !== undefined) {
    next.perfSaver = normalizePerfSaver(partial.perfSaver);
  }
  if (partial.deviceRole !== undefined) {
    next.deviceRole = normalizeDeviceRole(partial.deviceRole);
  }
  if (partial.deviceLabel !== undefined) {
    next.deviceLabel = String(partial.deviceLabel || '').trim();
  }
  if (partial.venueDevices !== undefined) {
    next.venueDevices = normalizeVenueDevices(partial.venueDevices);
  } else if (partial.venueKasaCount !== undefined || partial.venueGarsonCount !== undefined) {
    next.venueDevices = normalizeVenueDevices({
      kasa: partial.venueKasaCount != null ? partial.venueKasaCount : current.venueDevices && current.venueDevices.kasa,
      garson:
        partial.venueGarsonCount != null
          ? partial.venueGarsonCount
          : current.venueDevices && current.venueDevices.garson,
    });
  }
  next.perfSaverActive = resolvePerfSaver(next.perfSaver);
  // Diskte yalnızca kalıcı alanlar
  const toWrite = { ...next };
  delete toWrite.perfSaverActive;
  delete toWrite.venueKasaCount;
  delete toWrite.venueGarsonCount;
  fs.writeFileSync(file, JSON.stringify(toWrite, null, 2), 'utf8');
  if (partial.gaziRoot) {
    process.env.GM_GAZI_ROOT = next.gaziRoot;
  }
  if (partial.panelBaseUrl) {
    process.env.GM_PANEL_BASE_URL = next.panelBaseUrl;
  }
  return next;
}

module.exports = {
  DEFAULTS,
  getSettingsPath,
  loadSettings,
  saveSettings,
  generateLanToken,
  ensureLanToken,
  ensureLanLocalSecret,
  settingsForRenderer,
  normalizeSecondaryMode,
  normalizeWindowMode,
  normalizeKitchenPrintMode,
  normalizeDeviceRole,
  normalizeVenueDevices,
  defaultsForDeviceRole,
  detectWeakKiosk,
  resolvePerfSaver,
  normalizePerfSaver,
};
