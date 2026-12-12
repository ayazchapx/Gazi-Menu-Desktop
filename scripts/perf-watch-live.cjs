/**
 * Gerçek `npm start` penceresine CDP ile bağlanır; sayfa sayfa gezer, etkileşir, jank not eder.
 * Önkoşul: electron --remote-debugging-port=9222
 *
 * Kullanım: node scripts/perf-watch-live.cjs
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = Number(process.env.GM_CDP_PORT || 9222);
const OUT_DIR = path.join(__dirname, '..', 'logs');
fs.mkdirSync(OUT_DIR, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUT_JSON = path.join(OUT_DIR, `perf-live-${stamp}.json`);
const OUT_MD = path.join(OUT_DIR, `perf-live-${stamp}.md`);

const ROUTES = [
  '/dashboard',
  '/masalar',
  '/masa/157',
  '/siparisler',
  '/hizli-siparis',
  '/paket-siparis',
  '/garson',
  '/hesap',
  '/istek-parcalar',
  '/ayarlar',
  '/ayarlar?sekme=program',
  '/ayarlar?sekme=okc',
  '/urunler',
  '/kategoriler',
  '/katlar',
  '/kullanicilar',
  '/yazicilar',
  '/raporlar',
  '/gecmis-adisyonlar',
  '/is-gunu',
  '/cariler',
  '/musteriler',
  '/destek',
  '/nargile-siparisler',
  '/anons',
  '/wiki',
  '/market',
  '/paket',
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(d));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject);
  });
}

async function waitForTargets(timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const list = await getJson(`http://127.0.0.1:${PORT}/json/list`);
      const pages = (list || []).filter(
        (t) =>
          t.type === 'page' &&
          t.webSocketDebuggerUrl &&
          /gm-ui:\/\/app\/index\.html/i.test(t.url || '')
      );
      if (pages.length) return pages;
      const anyGm = (list || []).filter(
        (t) =>
          t.type === 'page' &&
          t.webSocketDebuggerUrl &&
          /gm-ui:/i.test(t.url || '') &&
          !/musteri-ekran|splash/i.test(t.url || '')
      );
      if (anyGm.length) return anyGm;
      const any = (list || []).filter(
        (t) => t.type === 'page' && t.webSocketDebuggerUrl && !/devtools|splash|musteri-ekran/i.test(t.url || '')
      );
      if (any.length) return any;
    } catch (_) {}
    await sleep(1000);
  }
  throw new Error('CDP target bulunamadı (port ' + PORT + ')');
}

class Cdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.ws = null;
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
    this.ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch (_) {
        return;
      }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  send(method, params) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error('CDP timeout ' + method));
        }
      }, 60000);
    });
  }
  async eval(expression, awaitPromise) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: !!awaitPromise,
      returnByValue: true,
      userGesture: true,
    });
    if (r.exceptionDetails) {
      const t =
        (r.exceptionDetails.exception && r.exceptionDetails.exception.description) ||
        r.exceptionDetails.text ||
        'eval error';
      throw new Error(t);
    }
    return r.result && r.result.value;
  }
  close() {
    try {
      this.ws.close();
    } catch (_) {}
  }
}

async function main() {
  console.log('CDP bekleniyor :' + PORT + ' …');
  const targets = await waitForTargets(180000);
  console.log(
    'Hedefler:',
    targets.map((t) => ({ title: t.title, url: (t.url || '').slice(0, 80) }))
  );

  // Ana POS penceresi — müşteri ekranı / splash değil
  let target =
    targets.find((t) => /gm-ui:\/\/app\/index\.html/i.test(t.url || '')) ||
    targets.find((t) => /index\.html/i.test(t.url || '') && !/musteri-ekran/i.test(t.url || '')) ||
    targets.find((t) => /#\/dashboard|Gazi Cafe|Pos/i.test((t.title || '') + (t.url || ''))) ||
    targets[0];

  console.log('Seçilen hedef:', target.title, target.url);

  const cdp = new Cdp(target.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');

  // Longtask + jank observer
  await cdp.eval(`
    (function(){
      window.__gmLivePerf = window.__gmLivePerf || { longTasks: [], notes: [] };
      window.__gmLivePerf.longTasks = [];
      try {
        if (!window.__gmLivePo) {
          window.__gmLivePo = new PerformanceObserver(function(list){
            list.getEntries().forEach(function(e){
              if (e.duration >= 50) {
                window.__gmLivePerf.longTasks.push({
                  t: Date.now(),
                  dur: Math.round(e.duration),
                  start: Math.round(e.startTime)
                });
              }
            });
          });
          window.__gmLivePo.observe({ entryTypes: ['longtask'] });
        }
      } catch (e) {}
      true;
    })();
  `);

  // Boot hazır mı?
  for (let i = 0; i < 60; i++) {
    const ok = await cdp.eval(
      `!!(window.GmRouter && window.GmLocalApi && document.getElementById('app'))`
    );
    if (ok) break;
    await sleep(500);
  }

  const report = {
    startedAt: new Date().toISOString(),
    mode: 'npm-start + CDP live watch',
    target: { title: target.title, url: target.url },
    routes: [],
    summary: {},
  };

  async function snap(label) {
    return cdp.eval(
      `
      (function(){
        var app = document.getElementById('app');
        var html = app ? app.innerHTML : '';
        var longs = (window.__gmLivePerf && window.__gmLivePerf.longTasks) || [];
        var max = 0, sum = 0;
        longs.forEach(function(x){ max = Math.max(max, x.dur||0); sum += x.dur||0; });
        var mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize/1048576*10)/10 : null;
        var cards = app ? app.querySelectorAll('.masa-card,.product-card,[data-masa-id],.urun-kart,.wiki-article,tr').length : 0;
        var errTxt = '';
        try {
          var body = (app && app.innerText) || '';
          var m = body.match(/ba[gğ]lant[ıi].{0,40}|CORS|Failed to fetch|NetworkError|oturum|401|403|Yükleniyor/i);
          if (m) errTxt = m[0].slice(0,80);
        } catch(e){}
        return {
          label: ${JSON.stringify(label)},
          hash: location.hash,
          route: document.body.getAttribute('data-gm-route') || '',
          nodes: app ? app.querySelectorAll('*').length : 0,
          cards: cards,
          htmlLen: html.length,
          snippet: ((app && app.innerText) || '').replace(/\\s+/g,' ').trim().slice(0,140),
          longCount: longs.length,
          longMax: max,
          longSum: sum,
          heapMB: mem,
          hint: errTxt,
          title: document.title
        };
      })();
    `,
      false
    );
  }

  async function clearLongs() {
    await cdp.eval(`window.__gmLivePerf.longTasks = []; true;`);
  }

  async function navigate(route) {
    await cdp.eval(
      `
      (function(){
        if (window.GmRouter && window.GmRouter.navigate) {
          window.GmRouter.navigate(${JSON.stringify(route)}, true);
        } else {
          location.hash = ${JSON.stringify('#' + route)};
        }
        return true;
      })();
    `
    );
  }

  async function tryInteract(route) {
    const notes = [];
    // Genel: scroll
    try {
      await cdp.eval(`
        (function(){
          var el = document.getElementById('app') || document.scrollingElement;
          if (el) { el.scrollTop = Math.min(600, el.scrollHeight); }
          window.scrollBy(0, 400);
          return true;
        })();
      `);
      notes.push('scroll');
    } catch (_) {}

    if (/masalar/.test(route)) {
      try {
        const clicked = await cdp.eval(`
          (function(){
            var c = document.querySelector('.masa-card,[data-masa-id],.gm-pro-ms-tables [data-id]');
            if (c) { c.click(); return c.getAttribute('data-id') || c.getAttribute('data-masa-id') || 'yes'; }
            var btn = document.querySelector('[data-pro-view="grid"],.gm-pro-ms-view-btn');
            if (btn) { btn.click(); return 'view'; }
            return null;
          })();
        `);
        if (clicked) notes.push('masa-click:' + clicked);
        await sleep(800);
      } catch (e) {
        notes.push('masa-interact-fail');
      }
    }

    if (/masa\//.test(route)) {
      try {
        await cdp.eval(`
          (function(){
            var kat = document.querySelector('.cat-btn,.kategori-btn,[data-kat],.js-kat-tab');
            if (kat) kat.click();
            var card = document.querySelector('.product-card,.urun-kart,.js-card-add');
            if (card) card.click();
            var search = document.querySelector('input[type="search"],input[placeholder*="Ara"],#gm-urun-ara,.search-input');
            if (search) {
              search.focus();
              search.value = 'a';
              search.dispatchEvent(new Event('input', { bubbles: true }));
            }
            return true;
          })();
        `);
        notes.push('masa-detay:kat+urun+arama');
        await sleep(900);
      } catch (_) {
        notes.push('masa-detay-fail');
      }
    }

    if (/hizli-siparis/.test(route)) {
      try {
        await cdp.eval(`
          (function(){
            var kat = document.querySelector('.cat-btn,.js-kat-tab');
            if (kat) kat.click();
            var card = document.querySelector('.product-card,.js-card-add');
            if (card) card.click();
            return true;
          })();
        `);
        notes.push('hizli:kat+urun');
        await sleep(700);
      } catch (_) {}
    }

    if (/urunler/.test(route)) {
      try {
        await cdp.eval(`
          (function(){
            var inp = document.querySelector('input[type="search"],input[type="text"]');
            if (inp) {
              inp.focus();
              inp.value = 'çay';
              inp.dispatchEvent(new Event('input', { bubbles: true }));
            }
            var row = document.querySelector('tbody tr, .urun-row');
            if (row) row.click();
            return true;
          })();
        `);
        notes.push('urunler:arama+satır');
        await sleep(600);
      } catch (_) {}
    }

    if (/ayarlar/.test(route)) {
      try {
        await cdp.eval(`
          (function(){
            var tabs = document.querySelectorAll('[data-sekme],.gm-pro-ay-tab,button[data-tab],.ay-sekme');
            if (tabs && tabs[1]) tabs[1].click();
            else if (tabs && tabs[0]) tabs[0].click();
            return tabs ? tabs.length : 0;
          })();
        `);
        notes.push('ayarlar:sekme');
        await sleep(700);
      } catch (_) {}
    }

    if (/wiki/.test(route)) {
      try {
        await cdp.eval(`
          (function(){
            var a = document.querySelector('.wiki-nav a, .wiki-sidebar a, a[href*="wiki"]');
            if (a) a.click();
            var el = document.getElementById('app');
            if (el) el.scrollTop = 1200;
            return true;
          })();
        `);
        notes.push('wiki:link+scroll');
        await sleep(1000);
      } catch (_) {}
    }

    if (/siparisler|paket-siparis|garson|hesap|istek|nargile|anons|destek/.test(route)) {
      try {
        await cdp.eval(`
          (function(){
            var btn = document.querySelector('button,.gm-pro-ay-tab,[data-filtre]');
            if (btn) btn.click();
            return true;
          })();
        `);
        notes.push('liste:click');
        await sleep(500);
      } catch (_) {}
    }

    return notes;
  }

  function scoreRow(row) {
    let score = 0;
    const reasons = [];
    if (row.settleMs >= 2500) {
      score += 3;
      reasons.push('yavaş settle ' + row.settleMs + 'ms');
    } else if (row.settleMs >= 1200) {
      score += 2;
      reasons.push('orta settle ' + row.settleMs + 'ms');
    }
    if (row.after && row.after.longMax >= 200) {
      score += 3;
      reasons.push('longtask ' + row.after.longMax + 'ms');
    } else if (row.after && row.after.longMax >= 100) {
      score += 2;
      reasons.push('longtask ' + row.after.longMax + 'ms');
    }
    if (row.interact && row.interact.longMax >= 150) {
      score += 2;
      reasons.push('etkileşim longtask ' + row.interact.longMax + 'ms');
    }
    if (row.after && row.after.nodes >= 4000) {
      score += 3;
      reasons.push('DOM ' + row.after.nodes);
    } else if (row.after && row.after.nodes >= 2000) {
      score += 2;
      reasons.push('DOM ' + row.after.nodes);
    }
    if (row.after && /ba[gğ]lant|Failed|CORS|403|401/i.test(row.after.hint || '')) {
      score += 1;
      reasons.push('uyarı: ' + row.after.hint);
    }
    if (row.after && /Yükleniyor/i.test(row.after.hint || '') && row.settleMs >= 1500) {
      score += 1;
      reasons.push('uzun loading');
    }
    row.score = score;
    row.severity = score >= 5 ? 'high' : score >= 3 ? 'medium' : 'low';
    row.reasons = reasons;
  }

  for (const route of ROUTES) {
    const row = { route };
    console.log('→', route);
    try {
      await clearLongs();
      const t0 = Date.now();
      await navigate(route);

      // settle: DOM stabilize
      let last = 0;
      let stable = 0;
      for (let i = 0; i < 40; i++) {
        const s = await snap('poll');
        if (s.htmlLen > 300 && s.htmlLen === last) stable++;
        else stable = 0;
        last = s.htmlLen;
        if (stable >= 2 && !/Yükleniyor/i.test(s.hint || '')) break;
        await sleep(150);
      }
      row.settleMs = Date.now() - t0;
      row.after = await snap('after-nav');
      await sleep(400);

      await clearLongs();
      const tInt = Date.now();
      row.actions = await tryInteract(route);
      await sleep(600);
      row.interact = await snap('after-interact');
      row.interactMs = Date.now() - tInt;

      scoreRow(row);
      console.log(
        JSON.stringify({
          route,
          settleMs: row.settleMs,
          nodes: row.after && row.after.nodes,
          cards: row.after && row.after.cards,
          longMax: row.after && row.after.longMax,
          intLong: row.interact && row.interact.longMax,
          severity: row.severity,
          reasons: row.reasons,
          snippet: row.after && row.after.snippet,
        })
      );
    } catch (e) {
      row.error = String(e.message || e);
      row.severity = 'high';
      row.score = 9;
      row.reasons = ['ölçüm hatası: ' + row.error];
      console.log('ERR', route, row.error);
    }
    report.routes.push(row);
    try {
      await navigate('/dashboard');
      await sleep(300);
    } catch (_) {}
  }

  report.finishedAt = new Date().toISOString();
  report.summary = {
    high: report.routes.filter((r) => r.severity === 'high').length,
    medium: report.routes.filter((r) => r.severity === 'medium').length,
    low: report.routes.filter((r) => r.severity === 'low').length,
    worst: report.routes
      .slice()
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, 12)
      .map((r) => ({
        route: r.route,
        settleMs: r.settleMs,
        nodes: r.after && r.after.nodes,
        longMax: r.after && r.after.longMax,
        intLong: r.interact && r.interact.longMax,
        severity: r.severity,
        reasons: r.reasons,
        actions: r.actions,
        snippet: r.after && r.after.snippet,
      })),
  };

  const md = [];
  md.push('# GaziMenu live perf (npm start + CDP)');
  md.push('');
  md.push('- ' + report.startedAt);
  md.push('- Target: `' + (report.target.url || '').slice(0, 100) + '`');
  md.push(
    '- High **' +
      report.summary.high +
      '** · Medium **' +
      report.summary.medium +
      '** · Low ' +
      report.summary.low
  );
  md.push('');
  md.push('## Kasma / donma adayları');
  md.push('');
  md.push('| Route | Settle | Nodes | Nav long | Etkileşim long | Seviye | Not |');
  md.push('|---|---:|---:|---:|---:|---|---|');
  report.summary.worst.forEach((r) => {
    md.push(
      '| `' +
        r.route +
        '` | ' +
        (r.settleMs || '') +
        ' | ' +
        (r.nodes || '') +
        ' | ' +
        (r.longMax || '') +
        ' | ' +
        (r.intLong || '') +
        ' | ' +
        r.severity +
        ' | ' +
        (r.reasons || []).join('; ') +
        ' |'
    );
  });
  md.push('');
  md.push('## Gözlem notları');
  md.push('');
  report.routes.forEach((r) => {
    if ((r.score || 0) < 3 && !(r.interact && r.interact.longMax >= 100)) return;
    md.push(
      '- **`' +
        r.route +
        '`**: settle ' +
        (r.settleMs || '?') +
        'ms, DOM ' +
        ((r.after && r.after.nodes) || '?') +
        ', longtask nav ' +
        ((r.after && r.after.longMax) || 0) +
        'ms / etkileşim ' +
        ((r.interact && r.interact.longMax) || 0) +
        'ms' +
        (r.actions && r.actions.length ? ' · aksiyon: ' + r.actions.join(', ') : '') +
        (r.reasons && r.reasons.length ? ' · ' + r.reasons.join('; ') : '')
    );
  });

  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2), 'utf8');
  fs.writeFileSync(OUT_MD, md.join('\n'), 'utf8');
  console.log('WROTE', OUT_JSON);
  console.log('WROTE', OUT_MD);
  console.log(md.join('\n'));
  cdp.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
