'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { isBekoCloudCihaz } = require('./okc-cihaz-normalize');

const OKC_AGENT_VERSION = '2026.08.25c';

function env(name, defaultValue = '') {
  return String(process.env[name] || defaultValue).trim();
}

function boolEnv(name) {
  return ['1', 'true', 'yes', 'on'].includes(env(name).toLowerCase());
}

function loadOkcConfig(configPath) {
  if (!configPath || !fs.existsSync(configPath)) {
    return null;
  }
  const ext = path.extname(configPath).toLowerCase();
  const raw = fs.readFileSync(configPath, 'utf8');
  let cfg;
  if (['.yaml', '.yml'].includes(ext)) {
    cfg = yaml.load(raw);
  } else if (ext === '.json') {
    cfg = JSON.parse(raw);
  } else {
    return null;
  }
  if (!cfg || typeof cfg !== 'object') return null;
  return cfg;
}

function deriveOkcWakeUrl(ajanUrl) {
  const explicit = env('GM_OKC_AJAN_WAKE_URL');
  if (explicit) return explicit;
  const u = String(ajanUrl || '').trim();
  if (!u) return '';
  if (u.includes('okc_ajan_wake.php')) return u;
  if (u.includes('okc_ajan.php')) return u.replace('okc_ajan.php', 'okc_ajan_wake.php');
  return '';
}

function resolveOkcFromConfig(cfgPath, cfg) {
  const okcBlock = cfg && typeof cfg.okc === 'object' ? cfg.okc : {};
  const enabled =
    boolEnv('GM_OKC_ENABLED') ||
    okcBlock.enabled === true ||
    okcBlock.enabled === 'true' ||
    (String(okcBlock.api_url || cfg.okc_api_url || env('GM_OKC_AJAN_URL') || '').trim() !== '' &&
      String(okcBlock.token || cfg.okc_token || env('GM_OKC_AJAN_TOKEN') || '').trim() !== '');
  const url = env('GM_OKC_AJAN_URL') || String(okcBlock.api_url || cfg.okc_api_url || '').trim();
  const token = env('GM_OKC_AJAN_TOKEN') || String(okcBlock.token || cfg.okc_token || '').trim();
  let pollSec = parseFloat(env('GM_OKC_POLL_SEC') || okcBlock.poll_sec || cfg.okc_poll_sec || '2');
  // Beko Wire: kuyruk icin biraz daha sik — ama 0.15 gibi agresif poll kiosk CPU'yu yakar
  const marka = String(okcBlock.marka || cfg.okc_marka || (okcBlock.cihaz && okcBlock.cihaz.marka) || '')
    .toLowerCase()
    .trim();
  const cihazBlk = okcBlock.cihaz && typeof okcBlock.cihaz === 'object' ? okcBlock.cihaz : {};
  const bekoWire = marka === 'beko' && !isBekoCloudCihaz(cihazBlk);
  if (!Number.isFinite(pollSec) || pollSec < 0.5) pollSec = bekoWire ? 0.75 : 2;
  if (bekoWire && pollSec > 2) pollSec = 1;
  let wakeSec = parseFloat(okcBlock.wake_sec || cfg.okc_wake_sec || '2') || 2;
  if (bekoWire && wakeSec > 2) wakeSec = 1.5;
  return {
    enabled,
    url,
    token,
    pollSec: Number.isFinite(pollSec) && pollSec >= 0.5 ? pollSec : bekoWire ? 0.75 : 2,
    configDir: path.dirname(path.resolve(cfgPath)),
    wake: okcBlock.wake !== false && cfg.okc_wake !== false,
    ws: okcBlock.ws !== false && cfg.okc_ws !== false,
    wakeSec,
  };
}

module.exports = {
  OKC_AGENT_VERSION,
  env,
  boolEnv,
  loadOkcConfig,
  deriveOkcWakeUrl,
  resolveOkcFromConfig,
};
