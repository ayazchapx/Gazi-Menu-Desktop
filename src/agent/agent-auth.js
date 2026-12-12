'use strict';

const fs = require('fs');
const path = require('path');
const { postJson, fetchJson } = require('./http');

function env(name, defaultValue = '') {
  return String(process.env[name] || defaultValue).trim();
}

function isJwtCredential(token) {
  return String(token || '').includes('.');
}

function cachePath(configPath) {
  return path.join(path.dirname(path.resolve(configPath || 'config.yaml')), '.gm_print_agent_api_key');
}

function readCache(configPath) {
  try {
    const p = cachePath(configPath);
    if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8').trim();
  } catch (_) {
    /* ignore */
  }
  return '';
}

function writeCache(configPath, apiKey) {
  try {
    const p = cachePath(configPath);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, apiKey, { encoding: 'utf8', mode: 0o600 });
  } catch (_) {
    /* ignore */
  }
}

function invalidateCachedApiKey(configPath) {
  try {
    const p = cachePath(configPath);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch (_) {
    /* ignore */
  }
}

function deriveAuthUrl(ajanUrl) {
  const u = String(ajanUrl || '').trim();
  if (!u) return '';
  if (u.includes('mutfak_ajan.php')) return u.replace('mutfak_ajan.php', 'print_agent_auth.php');
  const parsed = new URL(u);
  parsed.pathname = parsed.pathname.replace(/\/?$/, '/print_agent_auth.php');
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

async function fetchApiKey(authUrl, kullaniciAdi, sifre, challengeId = '', kod = '') {
  const payload =
    challengeId && kod
      ? { islem: 'sms_dogrula', challenge_id: challengeId, kod }
      : { islem: 'login', kullanici_adi: kullaniciAdi, sifre };
  const out = await fetchJson(authUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      Accept: 'application/json',
      'X-GaziMenu-Client': 'print-agent',
    },
    body: JSON.stringify(payload),
    timeoutMs: 45000,
  });
  if (out.status === 'needs_sms') return out;
  if (out.status !== 'ok') {
    if (out.reason === 'invalid_credentials') {
      const sms = await fetchJson(authUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
        body: JSON.stringify({ islem: 'sms_gonder', kullanici_adi: kullaniciAdi }),
        timeoutMs: 45000,
      });
      if (sms.status === 'needs_sms') return sms;
    }
    throw new Error(out.mesaj || 'API anahtari alinamadi');
  }
  const apiKey = String(out.api_key || '').trim();
  if (!apiKey) throw new Error('Sunucu api_key donmedi');
  return out;
}

async function resolveMutfakCredential(cfgPath, cfg, opts = {}) {
  const url = env('GM_MUTFAK_AJAN_URL') || String(cfg.api_url || '').trim();
  const explicitToken = env('GM_MUTFAK_AJAN_TOKEN') || String(cfg.token || '').trim();
  const loginCfg = cfg.panel_login && typeof cfg.panel_login === 'object' ? cfg.panel_login : {};
  const kullanici =
    env('GM_PANEL_KULLANICI') ||
    String(loginCfg.kullanici_adi || loginCfg.username || '').trim();
  const sifre =
    env('GM_PANEL_SIFRE') || String(loginCfg.sifre || loginCfg.password || '').trim();
  const cachedKey = readCache(cfgPath);

  if (explicitToken) {
    if (!url) return { url: '', token: '', error: 'api_url bos' };
    return { url, token: explicitToken, error: null };
  }

  if (kullanici && sifre) {
    const authUrl = env('GM_PRINT_AGENT_AUTH_URL') || deriveAuthUrl(url);
    if (!authUrl) return { url: '', token: '', error: 'print_agent_auth URL turetilemedi' };
    try {
      let out = await fetchApiKey(authUrl, kullanici, sifre);
      if (out.status === 'needs_sms') {
        const kod = String(opts.smsKod || env('GM_PRINT_AGENT_SMS_KOD') || '').trim();
        const ch = String(out.challenge_id || '').trim();
        if (!kod || !ch) {
          return {
            url: '',
            token: '',
            error: out.mesaj || 'SMS dogrulama gerekli',
            needsSms: true,
            challengeId: ch,
          };
        }
        out = await fetchApiKey(authUrl, kullanici, sifre, ch, kod);
      }
      const apiKey = String(out.api_key || '').trim();
      const ajanUrl = String(out.ajan_url || url).trim() || url;
      writeCache(cfgPath, apiKey);
      return { url: ajanUrl, token: apiKey, error: null };
    } catch (e) {
      if (cachedKey && url) return { url, token: cachedKey, error: null };
      return { url: '', token: '', error: String(e.message || e) };
    }
  }

  if (cachedKey && url) return { url, token: cachedKey, error: null };
  if (explicitToken && url) return { url, token: explicitToken, error: null };

  return {
    url: '',
    token: '',
    error: 'Kimlik bilgisi yok: panel_login veya token',
  };
}

function isAuthForbiddenResponse(data) {
  if (!data || typeof data !== 'object') return false;
  if (String(data.status || '') !== 'error') return false;
  return ['invalid_or_expired', 'invalid_api_key'].includes(String(data.reason || ''));
}

async function tryRefreshCredential(cfgPath, cfg, url, token) {
  const loginCfg = cfg.panel_login && typeof cfg.panel_login === 'object' ? cfg.panel_login : {};
  const kullanici =
    env('GM_PANEL_KULLANICI') ||
    String(loginCfg.kullanici_adi || loginCfg.username || '').trim();
  const sifre =
    env('GM_PANEL_SIFRE') || String(loginCfg.sifre || loginCfg.password || '').trim();
  if (!(kullanici && sifre) || env('GM_MUTFAK_AJAN_TOKEN')) {
    return { url, token, refreshed: false };
  }
  invalidateCachedApiKey(cfgPath);
  const next = await resolveMutfakCredential(cfgPath, cfg);
  if (next.url && next.token && next.token !== token) {
    return { url: next.url, token: next.token, refreshed: true };
  }
  return { url, token, refreshed: false };
}

module.exports = {
  isJwtCredential,
  deriveAuthUrl,
  fetchApiKey,
  resolveMutfakCredential,
  invalidateCachedApiKey,
  isAuthForbiddenResponse,
  tryRefreshCredential,
};
