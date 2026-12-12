'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { v4: uuidv4 } = require('uuid');

const PRINT_AGENT_VERSION = '2026.07.11';

function env(name, defaultValue = '') {
  return String(process.env[name] || defaultValue).trim();
}

function boolEnv(name) {
  return ['1', 'true', 'yes', 'on'].includes(env(name).toLowerCase());
}

function getDefaultConfigPath(userDataRoot) {
  return path.join(userDataRoot, 'config.yaml');
}

function loadConfig(configPath) {
  if (!configPath || !fs.existsSync(configPath)) {
    throw new Error(`Config bulunamadi: ${configPath}`);
  }
  const ext = path.extname(configPath).toLowerCase();
  const raw = fs.readFileSync(configPath, 'utf8');
  if (['.yaml', '.yml'].includes(ext)) {
    const cfg = yaml.load(raw);
    if (!cfg || typeof cfg !== 'object') throw new Error('config gecersiz');
    return cfg;
  }
  if (ext === '.json') {
    const cfg = JSON.parse(raw);
    if (!cfg || typeof cfg !== 'object') throw new Error('config gecersiz');
    return cfg;
  }
  throw new Error('Desteklenen uzanti: .yaml .yml .json');
}

function saveConfig(configPath, cfg) {
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, yaml.dump(cfg, { lineWidth: 120 }), 'utf8');
}

function deriveWakeUrl(ajanUrl) {
  const explicit = env('GM_MUTFAK_AJAN_WAKE_URL');
  if (explicit) return explicit;
  const u = String(ajanUrl || '').trim();
  if (!u) return '';
  if (u.includes('mutfak_ajan_wake.php')) return u;
  if (u.includes('mutfak_ajan.php')) return u.replace('mutfak_ajan.php', 'mutfak_ajan_wake.php');
  return '';
}

function deriveKesfetUrl(ajanUrl) {
  const explicit = env('GM_MUTFAK_KESFET_URL');
  if (explicit) return explicit;
  const u = String(ajanUrl || '').trim();
  if (!u) return '';
  if (u.includes('mutfak_yazici_kesfet.php')) return u;
  if (u.includes('mutfak_ajan.php')) return u.replace('mutfak_ajan.php', 'mutfak_yazici_kesfet.php');
  return '';
}

function resolveCihazKimligi(configDir, raw) {
  const t = String(raw || '').trim();
  if (t && t.length <= 36) return { id: t, meta: null };

  const sidecar = path.join(configDir, '.gm_print_agent_cihaz_kimligi');
  try {
    if (fs.existsSync(sidecar)) {
      const got = fs.readFileSync(sidecar, 'utf8').trim();
      if (got && got.length <= 36) {
        return { id: got, meta: { kaynak: 'kalici_dosya', dosya_adi: path.basename(sidecar) } };
      }
    }
  } catch (_) {
    /* ignore */
  }

  const newId = uuidv4();
  try {
    fs.mkdirSync(configDir, { recursive: true });
    fs.writeFileSync(sidecar, newId + '\n', { encoding: 'utf8', mode: 0o600 });
    return { id: newId, meta: { kaynak: 'yeni_dosya', dosya_adi: path.basename(sidecar) } };
  } catch (_) {
    return { id: newId, meta: { kaynak: 'gecici', dosya_adi: null } };
  }
}

function cfgWakeDefault(cfg) {
  const w = cfg.wake;
  if (w === undefined || w === null) return true;
  if (typeof w === 'boolean') return w;
  return ['1', 'true', 'yes', 'on'].includes(String(w).toLowerCase());
}

function cfgWsDefault(cfg) {
  const w = cfg.ws;
  if (w === undefined || w === null) return true;
  if (typeof w === 'boolean') return w;
  return ['1', 'true', 'yes', 'on'].includes(String(w).toLowerCase());
}

async function resolveConfigAsync(cfgPath, cfg, opts = {}) {
  const { resolveMutfakCredential } = require('./agent-auth');
  const resolved = await resolveMutfakCredential(cfgPath, cfg, opts);
  return {
    url: resolved.url,
    token: resolved.token,
    configDir: path.dirname(path.resolve(cfgPath)),
    error: resolved.error,
    needsSms: resolved.needsSms,
    challengeId: resolved.challengeId,
  };
}

function resolveConfig(cfgPath, cfg) {
  const url = env('GM_MUTFAK_AJAN_URL') || String(cfg.api_url || '').trim();
  const token = env('GM_MUTFAK_AJAN_TOKEN') || String(cfg.token || '').trim();
  return { url, token, configDir: path.dirname(path.resolve(cfgPath)) };
}

module.exports = {
  PRINT_AGENT_VERSION,
  env,
  boolEnv,
  getDefaultConfigPath,
  loadConfig,
  saveConfig,
  deriveWakeUrl,
  deriveKesfetUrl,
  resolveCihazKimligi,
  cfgWakeDefault,
  cfgWsDefault,
  resolveConfig,
  resolveConfigAsync,
};
