'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const {
  readPanelBaseUrl,
  getGaziRoot,
  getConfigPath,
  getStatePath,
  getDataRoot,
} = require('./paths');
const {
  panelLogin,
  panelLoginWithApiKey,
  fetchPrintAgentAuth,
  fetchPrintAgentAuthSms,
  buildCredsFromApiKey,
  fetchKurulumBilgi,
  writeAgentConfig,
} = require('./panel-api');
const { installDisplays, startAllDisplays } = require('./kiosk');
const {
  loadSettings,
  saveSettings,
  normalizeDeviceRole,
  normalizeVenueDevices,
  defaultsForDeviceRole,
} = require('./settings');

function normalizeSecondaryMode(mode) {
  const m = String(mode || 'none').toLowerCase();
  if (m === 'ekran2' || m === 'boarding') return m;
  return 'none';
}

function normalizeAuthMode(mode) {
  const m = String(mode || 'password').toLowerCase();
  if (m === 'api_key' || m === 'sms') return m;
  return 'password';
}

async function applyDisplayConfig(userData) {
  const state = loadSetupState(userData);
  if (!state?.displayLinks?.otologin) {
    throw new Error('Kurulum linkleri bulunamadı — kurulumu yeniden yapın');
  }
  const settings = loadSettings(userData);
  const gaziRoot = getGaziRoot(userData);
  const links = state.displayLinks;
  return installDisplays(
    gaziRoot,
    links.otologin,
    String(links.ekran2 || '').trim(),
    String(links.boarding || '').trim(),
    normalizeSecondaryMode(settings.secondaryDisplayMode)
  );
}

async function resolvePrintCreds(options, baseUrl, report) {
  const authMode = normalizeAuthMode(options.authMode);
  const username = String(options.username || '').trim();
  const password = String(options.password || '');

  if (authMode === 'api_key') {
    report('env', 'API anahtarı ile kurulum...');
    const creds = buildCredsFromApiKey(baseUrl, options.apiKey);
    if (!creds.token) throw new Error('API anahtarı gerekli');
    const kioskLogin = await panelLoginWithApiKey(baseUrl, creds.token);
    return {
      creds,
      panelLogin: null,
      savePanelLogin: false,
      kioskLogin,
      localPrintOnly: false,
    };
  }

  if (authMode === 'sms') {
    report('env', 'SMS ile API anahtarı alınıyor...');
    const creds = await fetchPrintAgentAuthSms(
      baseUrl,
      username,
      options.smsKod,
      options.challengeId
    );
    const kioskLogin = await panelLoginWithApiKey(baseUrl, creds.token);
    return {
      creds,
      panelLogin: null,
      savePanelLogin: false,
      kioskLogin,
      localPrintOnly: false,
    };
  }

  report('env', 'Panele bağlanılıyor...');
  const kioskLogin = await panelLogin(baseUrl, username, password);
  try {
    report('env', 'API anahtarı alınıyor (online yazdırma için, isteğe bağlı)...');
    const creds = await fetchPrintAgentAuth(baseUrl, username, password, options.smsKod);
    return {
      creds,
      panelLogin: { kullanici_adi: username, sifre: password },
      savePanelLogin: true,
      kioskLogin,
      localPrintOnly: false,
    };
  } catch (e) {
    if (e.needsSms) {
      throw new Error(
        `${e.message || 'SMS doğrulama gerekli'}. 2FA açıksa SMS kodunu girip tekrar deneyin veya "SMS doğrulama" yöntemini seçin.`
      );
    }
    // Admin/sahip degilse print-agent anahtari alinamaz — yerel yazdirma yeter
    const msg = String(e.message || e || '');
    report(
      'env',
      'Print-agent anahtarı atlandı (yerel yazdırma). Online kuyruk için sahip/admin gerekir.'
    );
    return {
      creds: {
        apiUrl: `${String(baseUrl || '').replace(/\/+$/, '')}/panel/api/mutfak_ajan.php`,
        token: '',
      },
      panelLogin: { kullanici_adi: username, sifre: password },
      savePanelLogin: true,
      kioskLogin,
      localPrintOnly: true,
      agentSkipReason: msg,
    };
  }
}

async function runSetup(options) {
  const { panelBaseUrl, secondaryDisplayMode, onProgress } = options;
  const report = (step, message) => {
    if (onProgress) onProgress({ step, message });
  };

  const userData = app.getPath('userData');
  const appRoot = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..');
  const baseUrl = (panelBaseUrl || readPanelBaseUrl(appRoot)).replace(/\/+$/, '');
  const gaziRoot = getGaziRoot(userData);
  const dataRoot = getDataRoot(userData);
  const configPath = getConfigPath(userData);
  const samplePath = path.join(appRoot, 'config.sample.yaml');

  fs.mkdirSync(dataRoot, { recursive: true });
  fs.mkdirSync(gaziRoot, { recursive: true });

  report('login', 'Panele bağlanılıyor...');
  const resolved = await resolvePrintCreds(options, baseUrl, report);

  report('config', 'Yapılandırma kaydediliyor...');
  writeAgentConfig(
    configPath,
    resolved.creds,
    samplePath,
    null,
    resolved.panelLogin,
    { savePanelLogin: resolved.savePanelLogin }
  );

  report('kurulum', 'Kiosk linkleri alınıyor...');
  const kurulum = await fetchKurulumBilgi(
    resolved.kioskLogin.baseUrl,
    resolved.kioskLogin.csrf,
    resolved.kioskLogin.kurulum || null
  );
  const links = kurulum.links || {};
  const otologin = String(links.otologin || '').trim();
  if (!otologin) throw new Error('Otologin linki sunucudan alınamadı');
  const ekran2 = String(links.ekran2 || '').trim();
  const boarding = String(links.boarding || '').trim();
  const deviceRole = normalizeDeviceRole(options.deviceRole);
  const venueFromObj =
    options.venueDevices && typeof options.venueDevices === 'object'
      ? normalizeVenueDevices(options.venueDevices)
      : normalizeVenueDevices({
          kasa: options.venueKasaCount,
          garson: options.venueGarsonCount,
        });
  const roleDefaults = defaultsForDeviceRole(deviceRole);
  const displayMode =
    deviceRole === 'garson' ? 'none' : normalizeSecondaryMode(secondaryDisplayMode);

  report('displays', 'Menü ve ekranlar yapılandırılıyor...');
  await installDisplays(gaziRoot, otologin, ekran2, boarding, displayMode);

  saveSettings(userData, {
    ...roleDefaults,
    secondaryDisplayMode: displayMode,
    deviceLabel: String(options.deviceLabel || '').trim(),
    venueDevices: venueFromObj,
  });

  const state = {
    setupComplete: true,
    setupAt: new Date().toISOString(),
    panelBaseUrl: baseUrl,
    gaziRoot,
    configPath,
    authMode: normalizeAuthMode(options.authMode),
    displayLinks: {
      otologin,
      ekran2,
      boarding,
    },
  };
  fs.writeFileSync(getStatePath(userData), JSON.stringify(state, null, 2), 'utf8');

  report('done', 'Kurulum tamamlandı');
  return state;
}

function isSetupComplete(userData) {
  try {
    const state = JSON.parse(fs.readFileSync(getStatePath(userData), 'utf8'));
    return !!state.setupComplete && fs.existsSync(getConfigPath(userData));
  } catch (_) {
    return false;
  }
}

function loadSetupState(userData) {
  try {
    return JSON.parse(fs.readFileSync(getStatePath(userData), 'utf8'));
  } catch (_) {
    return null;
  }
}

module.exports = {
  runSetup,
  isSetupComplete,
  loadSetupState,
  applyDisplayConfig,
  startAllDisplays, // no-op; Electron ekranlari app.js acar
  getConfigPath,
};
