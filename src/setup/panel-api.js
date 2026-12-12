'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const PANEL_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) GaziMenu-Setup/2026.06.05 Chrome/120.0.0.0 Safari/537.36';

const SETUP_PARTITION = 'persist:gazimenu-setup';

function getElectronNet() {
  try {
    const { net, session } = require('electron');
    return { net, session };
  } catch (_) {
    return null;
  }
}

async function clearSetupSession() {
  const electron = getElectronNet();
  if (!electron) return;
  const ses = electron.session.fromPartition(SETUP_PARTITION);
  await ses.clearStorageData();
}

async function httpRequest(url, options = {}) {
  const headers = {
    'User-Agent': PANEL_UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
    ...(options.headers || {}),
  };

  const electron = getElectronNet();
  if (electron) {
    const ses = electron.session.fromPartition(SETUP_PARTITION);
    // Cookie'lerin partition'da kalması için ses.fetch kullan
    const fetchFn = typeof ses.fetch === 'function' ? ses.fetch.bind(ses) : electron.net.fetch.bind(electron.net);
    const fetchOpts = {
      method: options.method || 'GET',
      headers,
      body: options.body,
      credentials: 'include',
      redirect: options.redirect || 'follow',
    };
    if (fetchFn === electron.net.fetch || fetchFn.name === 'fetch') {
      // net.fetch fallback: session seçeneği desteklenirse ekle
      if (typeof ses.fetch !== 'function') {
        fetchOpts.session = ses;
      }
    }
    const res = await fetchFn(url, fetchOpts);
    if (options.binary) {
      return { res, body: Buffer.from(await res.arrayBuffer()), url: res.url };
    }
    return { res, body: await res.text(), url: res.url };
  }

  return httpRequestWithCookieJar(url, options, headers);
}

class CookieJar {
  constructor() {
    this._cookies = {};
  }

  ingest(response) {
    const raw = response.headers.getSetCookie?.() || [];
    for (const line of raw) {
      const part = String(line).split(';')[0];
      const idx = part.indexOf('=');
      if (idx > 0) this._cookies[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
  }

  header() {
    return Object.entries(this._cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }
}

async function httpRequestWithCookieJar(url, options, baseHeaders) {
  const jar = options.jar || new CookieJar();
  let currentUrl = url;
  let method = options.method || 'GET';
  let body = options.body;

  for (let hop = 0; hop < 16; hop++) {
    const headers = { ...baseHeaders };
    const cookie = jar.header();
    if (cookie) headers.Cookie = cookie;

    const res = await fetch(currentUrl, {
      method,
      headers,
      body,
      redirect: 'manual',
    });
    jar.ingest(res);

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) break;
      currentUrl = new URL(loc, currentUrl).toString();
      method = 'GET';
      body = undefined;
      continue;
    }

    if (options.binary) {
      return { res, body: Buffer.from(await res.arrayBuffer()), url: currentUrl, jar };
    }
    return { res, body: await res.text(), url: currentUrl, jar };
  }

  throw new Error('Çok fazla yönlendirme — panel URL kontrol edin.');
}

function getCsrfFromHtml(html) {
  const patterns = [
    /name=["']csrf_token["'][^>]*\bvalue=["']([^"']+)["']/i,
    /\bvalue=["']([^"']+)["'][^>]*name=["']csrf_token["']/i,
    /name=csrf_token\s+value=([^\s>"']+)/i,
    /csrf_token["']\s*:\s*["']([^"']+)["']/i,
    /data-csrf=["']([^"']+)["']/i,
    /<meta[^>]+name=["']csrf-token["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']csrf-token["']/i,
    /name=["']csrf["'][^>]*\bvalue=["']([^"']+)["']/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) return m[1].trim();
  }
  return null;
}

function isLoginPageHtml(html) {
  return (
    /Kurumsal Giri/i.test(html) &&
    /name=["']kullanici_adi["']/i.test(html) &&
    /name=["']sifre["']/i.test(html)
  );
}

async function resolveGirisUrl(baseUrl) {
  for (const pathPart of ['/panel/giris', '/panel/giris.php']) {
    try {
      const { res } = await httpRequest(`${baseUrl}${pathPart}`);
      if (res.ok) return `${baseUrl}${pathPart}`;
    } catch (_) {
      /* next */
    }
  }
  throw new Error(`Panel giriş sayfası açılamadı. URL doğru mu? (${baseUrl}/panel/giris)`);
}

function isMutfakYaziciPageHtml(html) {
  if (!html) return false;
  return (
    /Mutfak Yaz[ıi]c[ıi]lar[ıi]/i.test(html) &&
    (/mutfak_yazici_kaydet/i.test(html) || /name=["']csrf_token["']/i.test(html))
  );
}

function isMutfakAccessDenied(html, finalUrl) {
  if (finalUrl && /durum=yetkisiz/i.test(finalUrl)) return true;
  if (isLoginPageHtml(html)) return false;
  if (/Bu bölüme erişim yetkiniz yok|Bu sayfayi gorme yetkiniz yok|Bu sayfaya erişim yetkiniz yok/i.test(html)) {
    return true;
  }
  return false;
}

async function waitMobilIkiAsamali(url, token) {
  const deadline = Date.now() + 300000;
  const started = Date.now();
  let emailOffered = false;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000));
    const { body: raw } = await httpRequest(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({ '2fa_token': token }),
    });
    let data;
    try {
      data = JSON.parse(raw);
    } catch (_) {
      continue;
    }
    if (data && data.status === 'ok') return data;
    if (data && data.status === 'needs_2fa') {
      if (!emailOffered && (data.email_hazir || Date.now() - started >= 60000)) {
        emailOffered = true;
        const kod = await promptMobilEmailKod(url, token);
        if (kod) {
          const { body: rawKod } = await httpRequest(url, {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json; charset=utf-8',
            },
            body: JSON.stringify({ '2fa_token': token, '2fa_kod': kod }),
          });
          try {
            const done = JSON.parse(rawKod);
            if (done && done.status === 'ok') return done;
            if (done && done.reason === 'invalid_code') {
              throw new Error('E-posta kodu hatalı.');
            }
          } catch (eKod) {
            if (/hatalı|hatali/i.test(String(eKod && eKod.message))) throw eKod;
          }
        }
      }
      continue;
    }
    const reason = String((data && data.reason) || '');
    if (reason === 'rejected') {
      throw new Error('Mobil uygulamada giriş reddedildi.');
    }
    throw new Error(String((data && data.mesaj) || 'Mobil onay alınamadı. Uygulamada oturum açık olmalı.'));
  }
  throw new Error('Mobil onay süresi doldu. Gazi Menü uygulamasında oturum açık olmalı.');
}

async function promptMobilEmailKod(url, token) {
  try {
    const { dialog } = require('electron');
    const ask = await dialog.showMessageBox({
      type: 'question',
      buttons: ['E-postaya kod gönder', 'Beklemeye devam'],
      defaultId: 0,
      cancelId: 1,
      message: 'Mobil onay gelmedi',
      detail: '1 dakika doldu. E-postanıza 6 haneli kod gönderebiliriz.',
    });
    if (ask.response !== 0) return '';
    await httpRequest(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({ '2fa_token': token, '2fa_email': 1 }),
    });
    const { app, BrowserWindow, ipcMain } = require('electron');
    const path = require('path');
    return await new Promise((resolve) => {
      let settled = false;
      const finish = (kod) => {
        if (settled) return;
        settled = true;
        resolve(kod);
      };
      const parent = BrowserWindow.getFocusedWindow();
      const w = new BrowserWindow({
        width: 420,
        height: 220,
        resizable: false,
        modal: !!parent,
        parent: parent || undefined,
        autoHideMenuBar: true,
        webPreferences: {
          preload: path.join(app.getAppPath(), 'dist', 'preload', '2fa-preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          devTools: false,
        },
      });
      const onKod = (event, v) => {
        if (w.isDestroyed() || event.sender !== w.webContents) return;
        const kod = String(v || '').replace(/\D/g, '').slice(0, 6);
        ipcMain.removeListener('gm-2fa-kod', onKod);
        try {
          w.close();
        } catch (_) {}
        finish(kod);
      };
      ipcMain.on('gm-2fa-kod', onKod);
      w.webContents.on('will-navigate', (e) => e.preventDefault());
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      w.on('closed', () => {
        ipcMain.removeListener('gm-2fa-kod', onKod);
        finish('');
      });
      w.loadFile(path.join(app.getAppPath(), 'renderer', 'setup', '2fa-kod.html')).catch(() => {
        ipcMain.removeListener('gm-2fa-kod', onKod);
        try {
          if (!w.isDestroyed()) w.close();
        } catch (_) {}
        finish('');
      });
    });
  } catch (_) {
    return '';
  }
}

async function fetchKurulumWithCredentials(baseUrl, username, password) {
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const urls = [`${root}/panel/api/desktop_kurulum.php`, `${root}/panel/app/pages/api/desktop_kurulum.php`];
  const body = JSON.stringify({
    kullanici_adi: String(username || '').trim(),
    sifre: String(password || ''),
  });
  let lastErr = null;
  for (const url of urls) {
    try {
      const { res, body: raw } = await httpRequest(url, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json; charset=utf-8',
        },
        body,
      });
      let data;
      try {
        data = JSON.parse(raw);
      } catch (_) {
        lastErr = new Error('Kurulum yanıtı JSON değil');
        continue;
      }
      if (data.status === 'ok') return data;
      if (data.status === 'needs_2fa' && data.token) {
        return await waitMobilIkiAsamali(url, String(data.token));
      }
      const msg = String(data.mesaj || 'Kurulum bilgisi alınamadı');
      if (data.reason === 'invalid_credentials' || res.status === 401) {
        throw new Error('Panel girişi başarısız. Kullanıcı adı veya şifre hatalı.');
      }
      lastErr = new Error(msg);
    } catch (e) {
      if (/şifre hatalı|sifre hatali|girişi başarısız|girisi basarisiz|reddedildi|onay süresi|onay suresi|oturum açık|oturum acik/i.test(String(e && e.message))) throw e;
      lastErr = e;
    }
  }
  throw lastErr || new Error('Kurulum bilgisi alınamadı');
}

async function fetchKurulumWithApiKey(baseUrl, apiKey) {
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('API anahtarı boş');
  const urls = [`${root}/panel/api/desktop_kurulum.php`, `${root}/panel/app/pages/api/desktop_kurulum.php`];
  const body = JSON.stringify({ api_key: key });
  let lastErr = null;
  for (const url of urls) {
    try {
      const { res, body: raw } = await httpRequest(url, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json; charset=utf-8',
        },
        body,
      });
      let data;
      try {
        data = JSON.parse(raw);
      } catch (_) {
        lastErr = new Error('Kurulum yanıtı JSON değil');
        continue;
      }
      if (data.status === 'ok') return data;
      if (data.reason === 'invalid_api_key' || res.status === 401) {
        throw new Error('API anahtarı geçersiz. Panel > Ayarlar > Güvenlik anahtarını kontrol edin.');
      }
      lastErr = new Error(String(data.mesaj || 'Kurulum bilgisi alınamadı'));
    } catch (e) {
      if (/API anahtarı geçersiz|API anahtari gecersiz/i.test(String(e && e.message))) throw e;
      lastErr = e;
    }
  }
  throw lastErr || new Error('Kurulum bilgisi alınamadı');
}

async function panelLogin(baseUrl, username, password) {
  await clearSetupSession();
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const kurulum = await fetchKurulumWithCredentials(root, username, password);
  return {
    csrf: '',
    baseUrl: root,
    kurulum,
  };
}

async function panelLoginWithApiKey(baseUrl, apiKey) {
  await clearSetupSession();
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const kurulum = await fetchKurulumWithApiKey(root, apiKey);
  return {
    csrf: '',
    baseUrl: root,
    kurulum,
  };
}

async function panelPostForm(baseUrl, csrf, fields) {
  const postUrl = `${baseUrl}/panel/islem/yazici-mutfak-islem.php`;
  const body = new URLSearchParams({
    csrf_token: csrf,
    mutfak_yazici_kaydet: '1',
    ...fields,
  });
  return httpRequest(postUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    redirect: 'follow',
  });
}

async function fetchPrintAgentAuth(baseUrl, username, password, smsKod = '') {
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const authUrl = `${root}/panel/api/print_agent_auth.php`;
  const { fetchApiKey } = require('../agent/agent-auth');
  let out = await fetchApiKey(authUrl, username, password);
  if (out.status === 'needs_sms') {
    const kod = String(smsKod || '').trim();
    const ch = String(out.challenge_id || '').trim();
    if (!kod || !ch) {
      const err = new Error(out.mesaj || 'SMS doğrulama kodu gerekli');
      err.needsSms = true;
      err.challengeId = ch;
      throw err;
    }
    out = await fetchApiKey(authUrl, username, password, ch, kod);
  }
  return buildPrintAgentCreds(root, out);
}

function defaultAjanUrl(baseUrl) {
  return `${String(baseUrl || '').replace(/\/+$/, '')}/panel/api/mutfak_ajan.php`;
}

function buildPrintAgentCreds(root, out) {
  return {
    apiUrl: String(out?.ajan_url || defaultAjanUrl(root)).trim(),
    token: String(out?.api_key || '').trim(),
    isletmeId: out?.isletme_id,
  };
}

function buildCredsFromApiKey(baseUrl, apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('API anahtarı boş');
  return {
    apiUrl: defaultAjanUrl(baseUrl),
    token: key,
  };
}

async function requestPrintAgentSms(baseUrl, username) {
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const authUrl = `${root}/panel/api/print_agent_auth.php`;
  const { fetchJson } = require('../agent/http');
  const out = await fetchJson(authUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      Accept: 'application/json',
      'X-GaziMenu-Client': 'print-agent',
    },
    body: JSON.stringify({ islem: 'sms_gonder', kullanici_adi: String(username || '').trim() }),
    timeoutMs: 45000,
  });
  if (String(out.status || '') !== 'needs_sms') {
    throw new Error(out.mesaj || 'SMS gönderilemedi');
  }
  const challengeId = String(out.challenge_id || '').trim();
  if (!challengeId) throw new Error('Sunucu doğrulama kimliği dönmedi');
  return {
    challengeId,
    mesaj: String(out.mesaj || 'Doğrulama kodu kayıtlı telefona gönderildi.'),
  };
}

async function fetchPrintAgentAuthSms(baseUrl, username, smsKod, challengeId) {
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const authUrl = `${root}/panel/api/print_agent_auth.php`;
  const { fetchApiKey } = require('../agent/agent-auth');
  const ch = String(challengeId || '').trim();
  const kod = String(smsKod || '').trim();
  if (!ch || kod.length !== 6) {
    throw new Error('Geçerli SMS doğrulama kodu gerekli');
  }
  const out = await fetchApiKey(authUrl, username, '', ch, kod);
  return buildPrintAgentCreds(root, out);
}

async function downloadEnvFile(baseUrl, csrf) {
  const tmp = path.join(require('os').tmpdir(), `gm-env-${Date.now()}.txt`);
  const postUrl = `${baseUrl}/panel/islem/yazici-mutfak-islem.php`;
  const body = new URLSearchParams({
    csrf_token: csrf,
    mutfak_yazici_kaydet: '1',
    aksiyon: 'print_agent_env_indir',
  });
  const { res, body: buf } = await httpRequest(postUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    binary: true,
  });
  if (!res.ok) throw new Error(`Panel indirme HTTP ${res.status}`);
  fs.writeFileSync(tmp, buf);
  const text = fs.readFileSync(tmp, 'utf8');
  fs.unlinkSync(tmp);
  const urlMatch = text.match(/GM_MUTFAK_AJAN_URL=(\S+)/);
  const tokenMatch = text.match(/GM_MUTFAK_AJAN_TOKEN=(\S+)/);
  if (!urlMatch || !tokenMatch) throw new Error('Ortam dosyası formatı hatalı');
  const okc = parseOkcFromEnvText(text);
  return { apiUrl: urlMatch[1].trim(), token: tokenMatch[1].trim(), okc, envText: text };
}

function parseOkcFromEnvText(text) {
  const urlMatch = text.match(/GM_OKC_AJAN_URL=(\S+)/);
  const tokenMatch = text.match(/GM_OKC_AJAN_TOKEN=(\S+)/);
  if (!urlMatch || !tokenMatch) return null;
  return { apiUrl: urlMatch[1].trim(), token: tokenMatch[1].trim() };
}

async function fetchKurulumBilgi(baseUrl, csrf, cachedKurulum = null) {
  if (cachedKurulum && cachedKurulum.status === 'ok') {
    return cachedKurulum;
  }
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const urls = [`${root}/panel/api/desktop_kurulum.php`, `${root}/panel/app/pages/api/desktop_kurulum.php`];
  let lastErr = null;
  for (const url of urls) {
    try {
      const { res, body: raw } = await httpRequest(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        lastErr = new Error(`Kurulum HTTP ${res.status}`);
        continue;
      }
      let data;
      try {
        data = JSON.parse(raw);
      } catch (_) {
        lastErr = new Error('Kurulum bilgisi JSON degil');
        continue;
      }
      if (data.status !== 'ok') {
        lastErr = new Error(data.mesaj || 'Kurulum bilgisi alınamadı');
        continue;
      }
      return data;
    } catch (e) {
      lastErr = e;
    }
  }

  // Eski paneller: admin mutfak endpoint (geriye uyumluluk)
  if (csrf) {
    try {
      const { res, body: raw } = await panelPostForm(baseUrl, csrf, { aksiyon: 'print_agent_kurulum_bilgi' });
      const data = JSON.parse(raw);
      if (data.status === 'ok') return data;
      throw new Error(data.mesaj || 'Kurulum bilgisi alınamadı');
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Kurulum bilgisi alınamadı');
}

function writeAgentConfig(configPath, creds, samplePath, okcCreds = null, panelLogin = null, opts = {}) {
  const savePanelLogin = opts.savePanelLogin !== false;
  let content;
  const esc = (s) => String(s || '').replace(/"/g, '\\"');
  if (fs.existsSync(samplePath)) {
    content = fs.readFileSync(samplePath, 'utf8');
    content = content.replace(/^api_url:\s*.*$/m, `api_url: "${esc(creds.apiUrl)}"`);
    if (/^token:\s*.*$/m.test(content)) {
      content = content.replace(/^token:\s*.*$/m, `token: "${esc(creds.token)}"`);
    } else {
      content = content.replace(
        /^api_url:\s*.*$/m,
        (m) => `${m}\ntoken: "${esc(creds.token)}"`
      );
    }
    content = content.replace(/^panel_login:[\s\S]*?(?=^\S|\Z)/m, '');
    const login = savePanelLogin ? panelLogin || creds.panelLogin || null : null;
    if (login && login.kullanici_adi && login.sifre) {
      const block = [
        'panel_login:',
        `  kullanici_adi: "${esc(login.kullanici_adi)}"`,
        `  sifre: "${esc(login.sifre)}"`,
      ].join('\n');
      content = content.replace(/^api_url:\s*.*$/m, (m) => `${m}\n\n${block}`);
    }
    content = content.replace(/\n{3,}/g, '\n\n');
  } else {
    const doc = {
      log_level: 'normal',
      log_format: 'text',
      api_url: creds.apiUrl,
      token: creds.token,
      poll_sec: 0.35,
      ws: true,
      wake: true,
      wake_sec: 8,
      kesfet_on_start: true,
      render: 'pdf',
      transport: 'auto',
      tcp_fallback_win32: true,
    };
    const login = savePanelLogin ? panelLogin || creds.panelLogin || null : null;
    if (login && login.kullanici_adi && login.sifre) {
      doc.panel_login = { kullanici_adi: login.kullanici_adi, sifre: login.sifre };
    }
    content = yaml.dump(doc);
  }

  const okc = okcCreds || creds.okc || null;
  if (okc && okc.apiUrl && okc.token) {
    const escUrl = okc.apiUrl.replace(/"/g, '\\"');
    const escToken = okc.token.replace(/"/g, '\\"');
    const okcBlock = [
      'okc:',
      '  enabled: true',
      `  api_url: "${escUrl}"`,
      `  token: "${escToken}"`,
      '  poll_sec: 2',
      '  ws: true',
      '  wake: true',
    ].join('\n');
    if (/^okc:\s*$/m.test(content) || /^okc:\n/m.test(content)) {
      content = content.replace(/^okc:[\s\S]*?(?=^\S|\Z)/m, okcBlock + '\n');
    } else if (!/\nokc:\n/.test(content) && !/^okc:\n/m.test(content)) {
      content = content.trimEnd() + '\n\n' + okcBlock + '\n';
    }
  }

  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, content, 'utf8');
}

module.exports = {
  panelLogin,
  panelLoginWithApiKey,
  fetchPrintAgentAuth,
  requestPrintAgentSms,
  fetchPrintAgentAuthSms,
  buildCredsFromApiKey,
  downloadEnvFile,
  fetchKurulumBilgi,
  fetchKurulumWithCredentials,
  fetchKurulumWithApiKey,
  writeAgentConfig,
};
