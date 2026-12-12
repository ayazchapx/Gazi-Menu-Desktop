/**
 * Electron runner — HW accel OFF, GmHost.panelFetch + offline snapshots.
 * Çağıran: scripts/perf-page-crawl.cjs
 */
'use strict';

const { app, BrowserWindow, ipcMain, session, net } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = process.env.GM_PERF_ROOT || path.resolve(__dirname, '..');
const PANEL_UI = path.join(ROOT, 'panel-ui');
const OUT_JSON = process.env.GM_PERF_OUT_JSON;
const OUT_MD = process.env.GM_PERF_OUT_MD;
const PRELOAD = path.join(ROOT, 'dist', 'preload', 'menu-preload.js');
const PRELOAD_SRC = path.join(ROOT, 'src', 'preload', 'menu-preload.js');
const preloadPath = fs.existsSync(PRELOAD) ? PRELOAD : PRELOAD_SRC;

const DATA = path.join(process.env.APPDATA || '', 'GaziMenu', 'data');
const OFFLINE = path.join(DATA, 'offline');
const SETUP = path.join(DATA, 'setup-state.json');
const SETTINGS = path.join(DATA, 'app-settings.json');

const { OfflineDiskCache } = require(path.join(ROOT, 'src', 'setup', 'offline-disk'));
const offlineDisk = new OfflineDiskCache({ dataRoot: DATA });

const ROUTES = JSON.parse(process.env.GM_PERF_ROUTES || '[]');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('in-process-gpu');

process.on('unhandledRejection', (e) => {
  console.error('unhandledRejection', e);
  try {
    fs.writeFileSync(
      OUT_JSON || path.join(ROOT, 'logs', 'perf-crawl-error.json'),
      JSON.stringify({ error: String(e && e.stack ? e.stack : e) }, null, 2)
    );
  } catch (_) {}
});

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function mime(p) {
  const e = path.extname(p).toLowerCase();
  return (
    {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
      '.woff2': 'font/woff2',
      '.woff': 'font/woff',
      '.ttf': 'font/ttf',
      '.mp3': 'audio/mpeg',
    }[e] || 'application/octet-stream'
  );
}

function startStaticServer(injectHead) {
  const inject = String(injectHead || '');
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        let u = decodeURIComponent((req.url || '/').split('?')[0]);
        if (u === '/') u = '/index.html';
        const fp = path.normalize(path.join(PANEL_UI, u.replace(/^\/+/, '')));
        if (!fp.startsWith(PANEL_UI)) {
          res.writeHead(403);
          return res.end('forbidden');
        }
        if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
          res.writeHead(404);
          return res.end('not found');
        }
        if (u === '/index.html' && inject) {
          let html = fs.readFileSync(fp, 'utf8');
          if (html.indexOf('</head>') !== -1) {
            html = html.replace('</head>', inject + '</head>');
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(html);
        }
        res.writeHead(200, { 'Content-Type': mime(fp), 'Cache-Control': 'no-store' });
        fs.createReadStream(fp).pipe(res);
      } catch (e) {
        res.writeHead(500);
        res.end(String(e.message || e));
      }
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` });
    });
    server.on('error', reject);
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function panelFetch(payload) {
  const url = String((payload && payload.url) || '');
  if (!url) return { ok: false, status: 0, error: 'no url' };
  const method = String((payload && payload.method) || 'GET').toUpperCase();
  const headers = Object.assign({}, (payload && payload.headers) || {});
  const body = payload && payload.body != null ? payload.body : null;
  try {
    const res = await net.fetch(url, {
      method,
      headers,
      body: body == null ? undefined : typeof body === 'string' ? body : Buffer.from(body),
      credentials: 'include',
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (_) {
      json = null;
    }
    return {
      ok: res.ok,
      status: res.status,
      headers: Object.fromEntries(res.headers.entries()),
      body: text,
      json,
    };
  } catch (e) {
    return { ok: false, status: 0, error: String(e && e.message ? e.message : e) };
  }
}

function stubIpc() {
  ipcMain.handle('gm-panel-fetch', async (_e, payload) => panelFetch(payload));
  ipcMain.handle('gm-offline-snapshot-get', async (_e, key) => {
    try {
      return offlineDisk.getSnapshot(key);
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  });
  ipcMain.handle('gm-offline-snapshot-set', async (_e, payload) => {
    try {
      const key = payload && payload.key != null ? payload.key : '';
      const data =
        payload && Object.prototype.hasOwnProperty.call(payload, 'data') ? payload.data : payload;
      return offlineDisk.setSnapshot(key, data);
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  });
  ipcMain.handle('get-settings', async () => ({
    appName: 'GaziMenu',
    settings: readJson(SETTINGS, {}),
    displayInfo: { screenCount: 1, hasSecondScreen: false },
    services: {},
  }));
  ipcMain.handle('save-settings', async () => ({ ok: true }));
  ipcMain.handle('open-setup-wizard', async () => ({ ok: true }));
  ipcMain.handle('gm-prefetch-media', async () => ({ ok: true }));
  ipcMain.handle('gm-warm-print-raster', async () => ({ ok: true }));
  ipcMain.handle('gm-print-local', async () => ({ ok: true }));
  ipcMain.handle('gm-pavo-sale', async () => ({ ok: false }));
  ipcMain.handle('gm-check-updates', async () => ({ ok: true }));
  ipcMain.handle('gm-list-printers', async () => []);
  ipcMain.handle('gm-services-status', async () => ({}));
  ipcMain.handle('gm-restart-service', async () => ({ ok: true }));
  ipcMain.handle('gm-customer-display-push', async () => ({ ok: true }));
  ipcMain.handle('gm-customer-display-get', async () => ({ ok: true }));
  ipcMain.handle('gm-customer-display-pick-video', async () => ({ ok: false }));
  ipcMain.handle('gm-customer-display-clear-video', async () => ({ ok: true }));
  ipcMain.handle('gm-okc-cihaz-get', async () => ({ ok: true, cihaz: {} }));
  ipcMain.handle('gm-okc-sync-from-panel', async () => ({ ok: true }));
  ipcMain.handle('gm-okc-cihaz-save', async () => ({ ok: true }));
  ipcMain.handle('gm-beko-cloud-test', async () => ({ ok: false }));
  ipcMain.handle('gm-beko-wire-hub-restart', async () => ({ ok: true }));
  ipcMain.handle('gm-beko-wire-hub-status', async () => ({ ok: true }));
}

app.whenReady().then(async () => {
  stubIpc();
  const report = {
    startedAt: new Date().toISOString(),
    mode: 'hw-accel-off + GmHost.panelFetch + offline seed',
    hwAccel: false,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    totalmemGB: Math.round((require('os').totalmem() / 1e9) * 100) / 100,
    cpus: require('os').cpus().length,
    routes: [],
    boot: {},
    summary: {},
  };

  const settings = readJson(SETTINGS, {});
  const setup = readJson(SETUP, {});
  const panelBase = String(
    (settings && settings.panelBaseUrl) || (setup && setup.panelBaseUrl) || 'https://gazimenu.com.tr'
  ).replace(/\/$/, '');
  report.panelBase = panelBase;

  const injectHead =
    '<script>window.GM_GAZISETUP_HOST=true;window.GM_PANEL_API_BASE=' +
    JSON.stringify(panelBase) +
    ';window.PANEL_WEB_ROOT=' +
    JSON.stringify(panelBase) +
    ';window.GM_PERF_SAVER=true;window.GM_PERF_CRAWL=true;</script>';
  const { server, base } = await startStaticServer(injectHead);
  report.uiBase = base;

  // Auth: skip by default for stability; offline seed covers most paint.
  // Set GM_PERF_AUTH=1 to enable otologin cookie copy.
  const otologin = setup && setup.displayLinks && setup.displayLinks.otologin;
  if (otologin && process.env.GM_PERF_AUTH === '1') {
    try {
      const authWin = new BrowserWindow({
        show: false,
        webPreferences: {
          sandbox: false,
          contextIsolation: true,
          partition: 'persist:gm-perf-auth',
        },
      });
      await Promise.race([
        authWin.loadURL(String(otologin)),
        sleep(12000).then(() => {
          throw new Error('otologin timeout');
        }),
      ]).catch((e) => {
        report.authLoadError = String(e.message || e);
      });
      await sleep(2000);
      const cookies = await authWin.webContents.session.cookies.get({
        url: panelBase,
      });
      let n = 0;
      for (const c of cookies) {
        try {
          const host = String(c.domain || '').replace(/^\./, '') || 'gazimenu.com.tr';
          await session.defaultSession.cookies.set({
            url: 'https://' + host + (c.path || '/'),
            name: c.name,
            value: c.value,
            domain: c.domain || '.gazimenu.com.tr',
            path: c.path || '/',
            secure: true,
            httpOnly: !!c.httpOnly,
            expirationDate: c.expirationDate,
            sameSite: 'no_restriction',
          });
          n += 1;
        } catch (_) {}
      }
      report.authCookies = n;
      try {
        authWin.destroy();
      } catch (_) {}
    } catch (e) {
      report.authError = String(e.message || e);
    }
  }

  const win = new BrowserWindow({
    width: 1366,
    height: 900,
    show: true,
    backgroundColor: '#0a1f3f',
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      backgroundThrottling: false,
      webSecurity: true,
    },
  });
  const wc = win.webContents;
  try {
    wc.setFrameRate(30);
  } catch (_) {}

  wc.on('did-fail-load', (_e, code, desc, url) => {
    console.error('did-fail-load', code, desc, url);
  });

  const tBoot0 = Date.now();
  let loaded = false;
  for (let attempt = 0; attempt < 3 && !loaded; attempt++) {
    try {
      await win.loadURL(base + '/index.html');
      loaded = true;
    } catch (e) {
      console.error('loadURL attempt', attempt + 1, String(e.message || e));
      await sleep(500);
    }
  }
  if (!loaded) {
    report.boot = { ok: false, error: 'loadURL failed', base };
    fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2), 'utf8');
    fs.writeFileSync(OUT_MD, '# crawl failed\n\nloadURL failed: ' + base, 'utf8');
    try {
      server.close();
    } catch (_) {}
    app.quit();
    return;
  }
  await wc.executeJavaScript(
    `window.GM_GAZISETUP_HOST=true;window.GM_PANEL_API_BASE=${JSON.stringify(
      panelBase
    )};window.PANEL_WEB_ROOT=${JSON.stringify(panelBase)};window.GM_PERF_SAVER=true;window.GM_PERF_CRAWL=true;`,
    true
  );
  await wc.executeJavaScript(`
    (function(){
      window.__gmPerf = { longTasks: [] };
      try {
        var po = new PerformanceObserver(function(list){
          list.getEntries().forEach(function(e){
            if (e.duration >= 50) window.__gmPerf.longTasks.push({ start: e.startTime, dur: e.duration });
          });
        });
        po.observe({ entryTypes: ['longtask'] });
      } catch (e) {}
      true;
    })();
  `);

  let bootOk = false;
  for (let i = 0; i < 50; i++) {
    bootOk = await wc.executeJavaScript(
      `!!(window.GmRouter && window.GmLocalApi && window.GmHost && document.getElementById('app'))`
    );
    if (bootOk) break;
    await sleep(200);
  }
  report.boot = { ms: Date.now() - tBoot0, ok: !!bootOk, hasGmHost: true };

  // Offline bootstrap ısıt + doğrula
  try {
    report.warm = await wc.executeJavaScript(`
      (async function(){
        var out = { bootUrun: 0, bootMasa: 0, boardMasa: 0, offlineErr: null };
        try {
          if (window.GmLocalApi && window.GmLocalApi.fetchBootstrap) {
            var b = await window.GmLocalApi.fetchBootstrap({ allowStale: true, force: false });
            out.bootUrun = b && b.urunler ? b.urunler.length : 0;
            out.bootMasa = b && b.masalar ? b.masalar.length : 0;
            out.bootOk = !!(b && b.ok);
          }
          if (window.GmLocalApi && window.GmLocalApi.warmMasalarBoard) {
            var board = await window.GmLocalApi.warmMasalarBoard();
            var m = board && board.board && board.board.masalar;
            out.boardMasa = Array.isArray(m) ? m.length : 0;
            out.boardOk = !!(board && (board.ok || (board.board && board.board.ok)));
          }
          if (window.GmHost && window.GmHost.offlineSnapshotGet) {
            var snap = await window.GmHost.offlineSnapshotGet('bootstrap');
            out.diskBoot = !!(snap && snap.ok && snap.bootstrap && snap.bootstrap.ok);
            out.diskUrun = snap && snap.bootstrap && snap.bootstrap.urunler ? snap.bootstrap.urunler.length : 0;
          }
        } catch (e) {
          out.jsErr = String(e && e.message ? e.message : e);
        }
        return out;
      })();
    `);
    console.log('WARM', JSON.stringify(report.warm));
  } catch (e) {
    report.warm = { error: String(e.message || e) };
  }

  try {
    await wc.executeJavaScript(`
      (window.GmLazyPages && window.GmLazyPages.ensure)
        ? window.GmLazyPages.ensure().then(function(){
            if (window.GmRegisterDeferredRoutes) window.GmRegisterDeferredRoutes();
            return true;
          })
        : Promise.resolve(false)
    `);
  } catch (_) {}
  await sleep(1500);

  async function measureRoute(route) {
    const row = { route };
    const t0 = Date.now();
    const heavy =
      /masalar|masa\/|hizli|urunler|wiki|raporlar|siparisler|paket-siparis|ayarlar/.test(route);
    await wc.executeJavaScript(`
      (function(){
        window.__gmPerf.longTasks = [];
        if (window.GmRouter && window.GmRouter.navigate) {
          window.GmRouter.navigate(${JSON.stringify(route)}, true);
        } else {
          location.hash = ${JSON.stringify('#' + route)};
        }
        return true;
      })();
    `);

    let settled = false;
    let lastLen = 0;
    let lastCards = -1;
    let stable = 0;
    const maxLoops = heavy ? 70 : 45;
    for (let i = 0; i < maxLoops; i++) {
      const snap = await wc.executeJavaScript(`
        (function(){
          var app = document.getElementById('app');
          var html = app ? app.innerHTML : '';
          var cards = app
            ? app.querySelectorAll(
                '.masa-card,.urun-kart,.product-card,.music-card,.gm-pro-ms-card,.hs-urun,.urun-row,tr.urun-row,.wiki-article,.kd-masa'
              ).length
            : 0;
          return {
            len: html.length,
            cards: cards,
            route: document.body.getAttribute('data-gm-route') || '',
            text: (app && app.innerText || '').replace(/\\s+/g,' ').trim().slice(0,120),
            loading: /yükleniyor|Yükleniyor|Senkronize|Ayarlar yükleniyor/i.test(html)
          };
        })();
      `);
      row.domLen = snap.len;
      row.bodyRoute = snap.route;
      row.snippet = snap.text;
      row.hadLoading = !!(row.hadLoading || snap.loading);
      const contentReady = snap.len > 400 && !snap.loading && (snap.cards > 0 || i > 12);
      if (contentReady || (snap.len > 800 && !snap.loading)) {
        if (snap.len === lastLen && snap.cards === lastCards) stable += 1;
        else stable = 0;
        lastLen = snap.len;
        lastCards = snap.cards;
        if (stable >= 3) {
          settled = true;
          break;
        }
      } else {
        stable = 0;
        lastLen = snap.len;
        lastCards = snap.cards;
      }
      await sleep(heavy ? 140 : 110);
    }
    row.settleMs = Date.now() - t0;
    row.settled = settled;
    await sleep(heavy ? 900 : 500);

    const metrics = await wc.executeJavaScript(`
      (function(){
        var mem = performance.memory ? {
          usedMB: Math.round(performance.memory.usedJSHeapSize/1048576*10)/10,
          totalMB: Math.round(performance.memory.totalJSHeapSize/1048576*10)/10
        } : null;
        var longs = (window.__gmPerf && window.__gmPerf.longTasks) || [];
        var maxLong = 0, sumLong = 0;
        longs.forEach(function(x){ maxLong = Math.max(maxLong, x.dur||0); sumLong += x.dur||0; });
        var app = document.getElementById('app');
        return {
          mem: mem,
          longTaskCount: longs.length,
          longTaskMaxMs: Math.round(maxLong*10)/10,
          longTaskSumMs: Math.round(sumLong*10)/10,
          nodes: app ? app.querySelectorAll('*').length : 0,
          cards: app ? app.querySelectorAll('.masa-card,.urun-kart,.product-card,.music-card,.gm-pro-ms-card,.hs-urun,.urun-row,tr.urun-row,.wiki-article,.kd-masa,[data-masa-id],.masa-item,.urun-item').length : 0,
          hash: location.hash
        };
      })();
    `);
    Object.assign(row, metrics);

    try {
      const pm = await app.getAppMetrics();
      row.rendererMemMB = pm
        .filter((p) => p.type === 'Tab' || p.type === 'Render')
        .reduce((a, p) => a + Math.round((p.memory.workingSetSize || 0) / 1024), 0);
    } catch (_) {}

    let score = 0;
    const reasons = [];
    if (row.settleMs >= 2000) {
      score += 3;
      reasons.push('yavaş settle ' + row.settleMs + 'ms');
    } else if (row.settleMs >= 900) {
      score += 2;
      reasons.push('orta settle ' + row.settleMs + 'ms');
    }
    if (row.longTaskMaxMs >= 200) {
      score += 3;
      reasons.push('longtask ' + row.longTaskMaxMs + 'ms');
    } else if (row.longTaskMaxMs >= 100) {
      score += 2;
      reasons.push('longtask ' + row.longTaskMaxMs + 'ms');
    }
    if (row.nodes >= 3000) {
      score += 3;
      reasons.push('DOM ' + row.nodes);
    } else if (row.nodes >= 1500) {
      score += 2;
      reasons.push('DOM ' + row.nodes);
    } else if (row.nodes >= 800) {
      score += 1;
      reasons.push('DOM ' + row.nodes);
    }
    if (row.cards >= 80) {
      score += 2;
      reasons.push('kart ' + row.cards);
    }
    if (row.hadLoading && row.settleMs >= 800) {
      score += 1;
      reasons.push('loading spinner');
    }
    if (!row.settled) {
      score += 2;
      reasons.push('settle yok');
    }
    row.score = score;
    row.severity = score >= 5 ? 'high' : score >= 3 ? 'medium' : 'low';
    row.reasons = reasons;
    return row;
  }

  for (const route of ROUTES) {
    try {
      const row = await measureRoute(route);
      report.routes.push(row);
      console.log(
        JSON.stringify({
          route: row.route,
          settleMs: row.settleMs,
          longMax: row.longTaskMaxMs,
          nodes: row.nodes,
          cards: row.cards,
          mem: row.mem && row.mem.usedMB,
          severity: row.severity,
          reasons: row.reasons,
        })
      );
    } catch (e) {
      report.routes.push({
        route,
        error: String(e.message || e),
        severity: 'high',
        score: 9,
        reasons: ['ölçüm hatası'],
      });
    }
    try {
      await wc.executeJavaScript(`window.GmRouter && window.GmRouter.navigate('/dashboard', true)`);
      await sleep(250);
    } catch (_) {}
  }

  report.summary = {
    routeCount: report.routes.length,
    high: report.routes.filter((r) => r.severity === 'high').length,
    medium: report.routes.filter((r) => r.severity === 'medium').length,
    low: report.routes.filter((r) => r.severity === 'low').length,
    worst: report.routes
      .slice()
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, 10)
      .map((r) => ({
        route: r.route,
        settleMs: r.settleMs,
        longTaskMaxMs: r.longTaskMaxMs,
        nodes: r.nodes,
        cards: r.cards,
        severity: r.severity,
        reasons: r.reasons,
      })),
  };
  report.finishedAt = new Date().toISOString();

  const md = [];
  md.push('# GaziMenu perf crawl (HW accel OFF)');
  md.push('');
  md.push('- ' + report.startedAt);
  md.push('- Electron ' + report.electron + ' / Chrome ' + report.chrome);
  md.push('- RAM ' + report.totalmemGB + ' GB · CPU ' + report.cpus);
  md.push('- Boot ' + report.boot.ms + ' ms');
  md.push('- Panel ' + report.panelBase + ' · cookies ' + (report.authCookies || 0));
  md.push('');
  md.push('## Özet');
  md.push('');
  md.push(
    '- High **' +
      report.summary.high +
      '** · Medium **' +
      report.summary.medium +
      '** · Low ' +
      report.summary.low
  );
  md.push('');
  md.push('## En kötü');
  md.push('');
  md.push('| Route | Settle | LongMax | Nodes | Cards | Seviye | Neden |');
  md.push('|---|---:|---:|---:|---:|---|---|');
  report.summary.worst.forEach((r) => {
    md.push(
      '| `' +
        r.route +
        '` | ' +
        (r.settleMs || '') +
        ' | ' +
        (r.longTaskMaxMs || '') +
        ' | ' +
        (r.nodes || '') +
        ' | ' +
        (r.cards || '') +
        ' | ' +
        r.severity +
        ' | ' +
        (r.reasons || []).join('; ') +
        ' |'
    );
  });
  md.push('');
  md.push('## Tümü');
  md.push('');
  md.push('| Route | Settle | LongMax | Nodes | Cards | Heap | Seviye |');
  md.push('|---|---:|---:|---:|---:|---:|---|');
  report.routes.forEach((r) => {
    md.push(
      '| `' +
        r.route +
        '` | ' +
        (r.settleMs != null ? r.settleMs : r.error || '') +
        ' | ' +
        (r.longTaskMaxMs != null ? r.longTaskMaxMs : '') +
        ' | ' +
        (r.nodes != null ? r.nodes : '') +
        ' | ' +
        (r.cards != null ? r.cards : '') +
        ' | ' +
        (r.mem && r.mem.usedMB != null ? r.mem.usedMB : '') +
        ' | ' +
        (r.severity || '') +
        ' |'
    );
  });

  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2), 'utf8');
  fs.writeFileSync(OUT_MD, md.join('\n'), 'utf8');
  console.log('WROTE', OUT_JSON);
  console.log('WROTE', OUT_MD);
  try {
    server.close();
  } catch (_) {}
  app.quit();
});
