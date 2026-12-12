'use strict';

const steps = ['login', 'env', 'config', 'kurulum', 'displays', 'done', 'services', 'finished'];
const stepPct = {
  login: 10,
  env: 25,
  config: 40,
  kurulum: 55,
  displays: 75,
  done: 85,
  services: 95,
  finished: 100,
};

const panelSetup = document.getElementById('panel-setup');
const panelProgress = document.getElementById('panel-progress');
const panelDone = document.getElementById('panel-done');
const secondaryDisplaySection = document.getElementById('secondaryDisplaySection');
const panelUrl = document.getElementById('panelUrl');
const blockPassword = document.getElementById('block-password');
const blockApiKey = document.getElementById('block-apikey');
const blockSms = document.getElementById('block-sms');
const username = document.getElementById('username');
const password = document.getElementById('password');
const smsCodeInline = document.getElementById('smsCodeInline');
const apiKey = document.getElementById('apiKey');
const smsUsername = document.getElementById('smsUsername');
const smsCode = document.getElementById('smsCode');
const btnSmsSend = document.getElementById('btnSmsSend');
const smsStatus = document.getElementById('smsStatus');
const btnStart = document.getElementById('btnStart');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const logList = document.getElementById('logList');
const doneDetail = document.getElementById('doneDetail');

let smsChallengeId = '';
let hasSecondScreen = false;

function appendLog(msg) {
  const li = document.createElement('li');
  li.textContent = msg;
  logList.appendChild(li);
  logList.scrollTop = logList.scrollHeight;
}

function showDone(message) {
  panelProgress.hidden = true;
  panelDone.hidden = false;
  if (message && doneDetail) doneDetail.textContent = message;
}

function getAuthMode() {
  const picked = document.querySelector('input[name="authMode"]:checked');
  return picked ? picked.value : 'password';
}

function setAuthBlocks(mode) {
  blockPassword.hidden = mode !== 'password';
  blockApiKey.hidden = mode !== 'api_key';
  blockSms.hidden = mode !== 'sms';
}

function getDeviceRole() {
  const picked = document.querySelector('input[name="deviceRole"]:checked');
  return picked && picked.value === 'garson' ? 'garson' : 'kasa';
}

function getVenueCounts() {
  const kasaEl = document.getElementById('venueKasaCount');
  const garsonEl = document.getElementById('venueGarsonCount');
  const kasa = Math.max(1, Math.min(20, parseInt(kasaEl && kasaEl.value, 10) || 1));
  const garson = Math.max(0, Math.min(50, parseInt(garsonEl && garsonEl.value, 10) || 0));
  return { kasa, garson };
}

function getDeviceLabel() {
  const el = document.getElementById('deviceLabel');
  return el ? String(el.value || '').trim() : '';
}

function syncDeviceRoleUi() {
  const role = getDeviceRole();
  const hint = document.getElementById('deviceRoleHint');
  if (hint) {
    hint.textContent =
      role === 'garson'
        ? 'Garson kiosk: LAN hub ve OKC bu PC’de kapalı kalır. Telefonlar kasa cihazına bağlanır.'
        : 'Kasa / admin cihaz: LAN hub ve yazar kasa ajanı bu PC’de çalışabilir.';
  }
  if (secondaryDisplaySection) {
    secondaryDisplaySection.hidden = role === 'garson' || !hasSecondScreen;
  }
}

function withDeviceFields(payload) {
  const counts = getVenueCounts();
  payload.deviceRole = getDeviceRole();
  payload.deviceLabel = getDeviceLabel();
  payload.venueKasaCount = counts.kasa;
  payload.venueGarsonCount = counts.garson;
  payload.venueDevices = counts;
  if (payload.deviceRole === 'garson') payload.secondaryDisplayMode = 'none';
  return payload;
}

function setSmsStatus(text, kind) {
  smsStatus.textContent = text || '';
  smsStatus.className = 'sms-status' + (kind ? ' ' + kind : '');
}

function getSecondaryDisplayMode() {
  const picked = document.querySelector('input[name="secondaryDisplay"]:checked');
  return picked ? picked.value : 'none';
}

function secondaryMode() {
  if (!secondaryDisplaySection || secondaryDisplaySection.hidden) return 'none';
  return getSecondaryDisplayMode();
}

function readPanelUrl() {
  let url = String((panelUrl && panelUrl.value) || '').trim();
  if (!url && panelUrl) {
    url = String(panelUrl.getAttribute('value') || '').trim();
  }
  if (!url) url = 'https://gazimenu.com.tr';
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
  return url.replace(/\/+$/, '');
}

function setupResultError(res) {
  if (!res || typeof res !== 'object') return null;
  if (res.ok === false || res.error === 'ipc_kaynak') {
    if (res.error === 'ipc_kaynak') return 'Kurulum penceresi doğrulanamadı. Programı kapatıp yeniden açın.';
    return String(res.mesaj || res.error || 'Kurulum başlatılamadı.');
  }
  return null;
}

function validateSetupPayload() {
  const mode = getAuthMode();
  const url = readPanelUrl();
  if (panelUrl) panelUrl.value = url;

  if (mode === 'password') {
    const user = username.value.trim();
    const pass = password.value;
    if (!user || !pass) {
      alert('Kullanıcı adı ve şifre gerekli.');
      return null;
    }
    return withDeviceFields({
      authMode: 'password',
      panelBaseUrl: url,
      username: user,
      password: pass,
      smsKod: smsCodeInline.value.trim(),
      secondaryDisplayMode: secondaryMode(),
    });
  }

  if (mode === 'api_key') {
    const key = apiKey.value.trim();
    if (!key || key.length < 16) {
      alert('Geçerli API anahtarı yapıştırın (Panel > Ayarlar > Güvenlik).');
      return null;
    }
    return withDeviceFields({
      authMode: 'api_key',
      panelBaseUrl: url,
      apiKey: key,
      secondaryDisplayMode: secondaryMode(),
    });
  }

  const user = smsUsername.value.trim();
  const kod = smsCode.value.trim();
  if (!user) {
    alert('Kullanıcı adı gerekli.');
    return null;
  }
  if (!smsChallengeId) {
    alert('Önce "SMS kodu gönder" ile telefona kod isteyin.');
    return null;
  }
  if (!kod || kod.length !== 6) {
    alert('6 haneli SMS doğrulama kodunu girin.');
    return null;
  }
  return withDeviceFields({
    authMode: 'sms',
    panelBaseUrl: url,
    username: user,
    smsKod: kod,
    challengeId: smsChallengeId,
    secondaryDisplayMode: secondaryMode(),
  });
}

async function init() {
  let info = {};
  try {
    info = (await window.gaziMenu.getSetupInfo()) || {};
  } catch (e) {
    console.error('getSetupInfo', e);
    info = {};
  }
  if (info.ok === false || info.error === 'ipc_kaynak') {
    info = {};
  }
  document.title = (info.appName || 'Gazi Menü') + ' Kurulum';
  panelUrl.value = info.panelBaseUrl || panelUrl.value || 'https://gazimenu.com.tr';

  document.querySelectorAll('input[name="authMode"]').forEach((el) => {
    el.addEventListener('change', () => setAuthBlocks(getAuthMode()));
  });
  setAuthBlocks('password');

  document.querySelectorAll('input[name="deviceRole"]').forEach((el) => {
    el.addEventListener('change', () => syncDeviceRoleUi());
  });

  const s = info.settings || {};
  if (s.deviceRole === 'garson') {
    const garsonRadio = document.querySelector('input[name="deviceRole"][value="garson"]');
    if (garsonRadio) garsonRadio.checked = true;
  }
  const labelEl = document.getElementById('deviceLabel');
  if (labelEl && s.deviceLabel) labelEl.value = s.deviceLabel;
  const vd = s.venueDevices || {};
  const kasaEl = document.getElementById('venueKasaCount');
  const garsonEl = document.getElementById('venueGarsonCount');
  if (kasaEl && vd.kasa) kasaEl.value = String(vd.kasa);
  if (garsonEl && vd.garson != null) garsonEl.value = String(vd.garson);

  try {
    const display = await window.gaziMenu.getDisplayInfo();
    hasSecondScreen = !!(display && display.hasSecondScreen);
  } catch (e) {
    console.error('getDisplayInfo', e);
    hasSecondScreen = false;
  }
  if (hasSecondScreen && secondaryDisplaySection) {
    secondaryDisplaySection.hidden = false;
    const savedMode = info.settings && info.settings.secondaryDisplayMode;
    if (savedMode && savedMode !== 'none') {
      const input = document.querySelector(`input[name="secondaryDisplay"][value="${savedMode}"]`);
      if (input) input.checked = true;
    }
  }
  syncDeviceRoleUi();
}

if (btnSmsSend) {
  btnSmsSend.addEventListener('click', async () => {
    const user = smsUsername.value.trim();
    const url = readPanelUrl();
    if (panelUrl) panelUrl.value = url;
    if (!user) {
      alert('Panel adresi ve kullanıcı adı gerekli.');
      return;
    }
  btnSmsSend.disabled = true;
  setSmsStatus('Gönderiliyor...', '');
  try {
    const res = await window.gaziMenu.requestSmsCode({ panelBaseUrl: url, username: user });
    smsChallengeId = String(res.challengeId || '');
    setSmsStatus(res.mesaj || 'Kod gönderildi.', 'ok');
  } catch (e) {
    smsChallengeId = '';
    setSmsStatus(e.message || String(e), 'err');
  } finally {
    btnSmsSend.disabled = false;
  }
  });
}

function failSetup(msg) {
  alert(msg);
  panelProgress.hidden = true;
  panelDone.hidden = true;
  panelSetup.hidden = false;
  btnStart.disabled = false;
}

if (btnStart) {
  btnStart.addEventListener('click', async () => {
  let payload;
  try {
    payload = validateSetupPayload();
  } catch (e) {
    failSetup(e.message || String(e));
    return;
  }
  if (!payload) return;

  if (!window.gaziMenu || typeof window.gaziMenu.runSetup !== 'function') {
    failSetup('Kurulum arayüzü yüklenemedi. Programı kapatıp yeniden açın.');
    return;
  }

  btnStart.disabled = true;
  panelSetup.hidden = true;
  panelProgress.hidden = false;
  panelDone.hidden = true;
  logList.innerHTML = '';
  progressText.textContent = 'Kurulum başlatılıyor...';
  appendLog('Kurulum başlatılıyor...');

  window.gaziMenu.onProgress(({ step, message }) => {
    progressFill.style.width = (stepPct[step] || 50) + '%';
    progressText.textContent = message;
    appendLog(message);

    if (step === 'done') {
      showDone('Yazıcı ve menü başlatılıyor...');
    } else if (step === 'services' || step === 'finished') {
      showDone(message);
    }
  });

  window.gaziMenu.onError((msg) => {
    failSetup(msg);
  });

  try {
    const result = await window.gaziMenu.runSetup(payload);
    const err = setupResultError(result);
    if (err) throw new Error(err);
  } catch (e) {
    failSetup(e.message || String(e));
  }
  });
}

init().catch((e) => console.error('setup init', e));
