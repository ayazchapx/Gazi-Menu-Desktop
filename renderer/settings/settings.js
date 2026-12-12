'use strict';

const panelUrl = document.getElementById('panelUrl');
const gaziRoot = document.getElementById('gaziRoot');
const autoChrome = document.getElementById('autoChrome');
const autoPrint = document.getElementById('autoPrint');
const lanHub = document.getElementById('lanHub');
const lowGpu = document.getElementById('lowGpu');
const perfSaver = document.getElementById('perfSaver');
const perfSaverHint = document.getElementById('perfSaverHint');
const lanPort = document.getElementById('lanPort');
const deviceLabel = document.getElementById('deviceLabel');
const venueKasaCount = document.getElementById('venueKasaCount');
const venueGarsonCount = document.getElementById('venueGarsonCount');
const displayStatus = document.getElementById('displayStatus');
const secondaryDisplayOptions = document.getElementById('secondaryDisplayOptions');
const btnSave = document.getElementById('btnSave');
const btnSetup = document.getElementById('btnSetup');
const status = document.getElementById('status');

function getDeviceRole() {
  const picked = document.querySelector('input[name="deviceRole"]:checked');
  return picked && picked.value === 'garson' ? 'garson' : 'kasa';
}

function setDeviceRole(role) {
  const value = role === 'garson' ? 'garson' : 'kasa';
  const input = document.querySelector(`input[name="deviceRole"][value="${value}"]`);
  if (input) input.checked = true;
}

function getWindowMode() {
  const picked = document.querySelector('input[name="windowMode"]:checked');
  return picked ? picked.value : 'fullscreen';
}

function setWindowMode(mode) {
  const value = mode === 'windowed' ? 'windowed' : 'fullscreen';
  const input = document.querySelector(`input[name="windowMode"][value="${value}"]`);
  if (input) input.checked = true;
}

function getSecondaryDisplayMode() {
  const picked = document.querySelector('input[name="secondaryDisplay"]:checked');
  return picked ? picked.value : 'none';
}

function setSecondaryDisplayMode(mode) {
  const value = mode || 'none';
  const input = document.querySelector(`input[name="secondaryDisplay"][value="${value}"]`);
  if (input) input.checked = true;
}

function normalizePerfSelect(value) {
  if (value === true || value === 'on' || value === 'true') return 'on';
  if (value === false || value === 'off' || value === 'false') return 'off';
  return 'auto';
}

function setPerfSaver(value, active) {
  if (!perfSaver) return;
  perfSaver.value = normalizePerfSelect(value);
  if (perfSaverHint) {
    perfSaverHint.textContent = active
      ? 'Şu an aktif: daha az görsel önbellek, raster ısıtma kapalı.'
      : 'Şu an kapalı: tam önbellek / ısıtma (güçlü PC).';
  }
}

function getPerfSaverPayload() {
  if (!perfSaver) return 'auto';
  const v = perfSaver.value;
  if (v === 'on') return true;
  if (v === 'off') return false;
  return 'auto';
}

async function init() {
  const info = await window.gaziMenu.getSettings();
  document.title = info.appName + ' Ayarlar';
  const s = info.settings || {};
  panelUrl.value = s.panelBaseUrl || '';
  gaziRoot.value = s.gaziRoot || 'C:\\Program Files\\GaziMenu';
  autoChrome.checked = s.autoStartChrome !== false;
  autoPrint.checked = s.autoStartPrintAgent !== false;
  if (lanHub) lanHub.checked = s.lanHubEnabled !== false;
  if (lowGpu) lowGpu.checked = s.lowGpuMode === true;
  if (lanPort) lanPort.value = String(s.lanPort || 8787);
  setPerfSaver(s.perfSaver, s.perfSaverActive);
  setSecondaryDisplayMode(s.secondaryDisplayMode);
  setWindowMode(s.windowMode);
  setDeviceRole(s.deviceRole);
  if (deviceLabel) deviceLabel.value = s.deviceLabel || '';
  const vd = s.venueDevices || {};
  if (venueKasaCount) venueKasaCount.value = String(vd.kasa || 1);
  if (venueGarsonCount) venueGarsonCount.value = String(vd.garson != null ? vd.garson : 0);

  const display = info.displayInfo || {};
  if (display.hasSecondScreen) {
    displayStatus.textContent = `${display.screenCount} monitör algılandı. İkinci ekranda ne gösterilsin?`;
    secondaryDisplayOptions.hidden = false;
  } else {
    displayStatus.textContent =
      'Şu an tek monitör görünüyor. Seçiminiz kaydedilir; ikinci monitör bağlandığında uygulanır.';
    secondaryDisplayOptions.hidden = false;
  }
}

btnSave.addEventListener('click', async () => {
  btnSave.disabled = true;
  status.hidden = true;
  try {
    await window.gaziMenu.saveSettings({
      panelBaseUrl: panelUrl.value.trim(),
      gaziRoot: gaziRoot.value.trim(),
      autoStartChrome: autoChrome.checked,
      autoStartPrintAgent: autoPrint.checked,
      lanHubEnabled: lanHub ? lanHub.checked : true,
      lowGpuMode: lowGpu ? lowGpu.checked : false,
      perfSaver: getPerfSaverPayload(),
      lanPort: lanPort ? parseInt(lanPort.value, 10) || 8787 : 8787,
      secondaryDisplayMode: getSecondaryDisplayMode(),
      windowMode: getWindowMode(),
      deviceRole: getDeviceRole(),
      deviceLabel: deviceLabel ? deviceLabel.value.trim() : '',
      venueDevices: {
        kasa: venueKasaCount ? parseInt(venueKasaCount.value, 10) || 1 : 1,
        garson: venueGarsonCount ? parseInt(venueGarsonCount.value, 10) || 0 : 0,
      },
    });
    status.textContent = 'Ayarlar kaydedildi. Değişiklik için uygulamayı yeniden başlatın.';
    status.hidden = false;
  } catch (e) {
    alert(e.message || String(e));
  } finally {
    btnSave.disabled = false;
  }
});

btnSetup.addEventListener('click', async () => {
  await window.gaziMenu.openSetupWizard();
});

init();
