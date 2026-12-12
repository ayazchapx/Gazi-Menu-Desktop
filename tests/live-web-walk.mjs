/**
 * Canlı web panel gezisi — gerçek Chrome, ekran görüntüsü + görünür sorun tarama.
 * Kullanım: GM_WEB_USER / GM_WEB_PASS ile çalıştır.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'tests', '_out', 'web-live');
fs.mkdirSync(outDir, { recursive: true });

const BASE = process.env.GM_PANEL_BASE || 'https://gazimenu.com.tr';
const USER = process.env.GM_WEB_USER || '';
const PASS = process.env.GM_WEB_PASS || '';
const CHROME =
  process.env.GM_CHROME ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

if (!USER || !PASS) {
  console.error('GM_WEB_USER / GM_WEB_PASS gerekli');
  process.exit(1);
}

function slug(s) {
  return String(s || 'sayfa')
    .replace(/^https?:\/\/[^/]+/i, '')
    .replace(/[?#].*$/, '')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'sayfa';
}

function reportIssues(info) {
  const issues = [];
  const t = String(info.text || '');
  const title = String(info.title || '');
  if (/kullanici_adi|Sisteme Giriş Yap/i.test(t) && !/masalar|dashboard|GAZİ/i.test(title)) {
    issues.push('giriş sayfasına düştü');
  }
  if (/Sayfa bulunamadi|Fatal error|Parse error|Uncaught|Warning:/i.test(t)) {
    issues.push('sunucu/PHP hatası metni');
  }
  if (/yetkiniz yok|Bu sayfayi gorme/i.test(t)) {
    issues.push('yetki reddi');
  }
  if (info.httpStatus && info.httpStatus >= 400) {
    issues.push('HTTP ' + info.httpStatus);
  }
  if (info.consoleErrors && info.consoleErrors.length) {
    issues.push('konsol: ' + info.consoleErrors.slice(0, 3).join(' | '));
  }
  if (info.lowContrast && info.lowContrast.length) {
    issues.push('düşük kontrast: ' + info.lowContrast.slice(0, 4).join(', '));
  }
  if (info.brokenImgs && info.brokenImgs.length) {
    issues.push('kırık görsel: ' + info.brokenImgs.slice(0, 4).join(', '));
  }
  return issues;
}

async function inspect(page) {
  return page.evaluate(() => {
    const lum = (c) => {
      const m = String(c || '').match(/(\d+(?:\.\d+)?)/g);
      if (!m || m.length < 3) return -1;
      return 0.2126 * +m[0] + 0.7152 * +m[1] + 0.0722 * +m[2];
    };
    const lowContrast = [];
    const nodes = document.querySelectorAll('h1,h2,h3,p,span,label,a,button,td,th,li');
    let n = 0;
    for (const el of nodes) {
      if (n > 80) break;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      const txt = (el.innerText || '').trim();
      if (txt.length < 2) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      const fg = lum(st.color);
      let bg = lum(st.backgroundColor);
      let p = el.parentElement;
      while (bg < 0 || (st.backgroundColor === 'rgba(0, 0, 0, 0)' && p)) {
        const ps = p ? getComputedStyle(p) : null;
        bg = ps ? lum(ps.backgroundColor) : 255;
        p = p && p.parentElement;
        if (!p) break;
      }
      if (fg >= 0 && bg >= 0 && Math.abs(fg - bg) < 40) {
        lowContrast.push(txt.slice(0, 40));
        n++;
      }
    }
    const brokenImgs = [...document.images]
      .filter((img) => img.complete && img.naturalWidth === 0 && img.src && !img.src.startsWith('data:'))
      .map((img) => img.src.replace(/^https?:\/\/[^/]+/, '').slice(0, 80));
    const main = document.querySelector('main, .ay-shell, .gm-pro-page-body, .content, #app, body');
    return {
      title: document.title,
      url: location.href,
      text: (document.body && document.body.innerText ? document.body.innerText : '').slice(0, 2500),
      h1: (document.querySelector('h1, .gm-pro-ay-section-title, .ay-section-head h2') || {}).innerText || '',
      lowContrast: [...new Set(lowContrast)].slice(0, 8),
      brokenImgs: [...new Set(brokenImgs)].slice(0, 8),
      hasNav: !!document.querySelector('.sidebar-nav, .nav-link, .gm-pro-ay-item'),
    };
  });
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  defaultViewport: { width: 1440, height: 900 },
  args: ['--disable-notifications', '--no-first-run'],
});

const page = await browser.newPage();
page.setDefaultTimeout(25000);
const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(String(e.message || e).slice(0, 160)));
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(String(msg.text()).slice(0, 160));
});

const results = [];

async function visit(label, url, extraClick) {
  consoleErrors.length = 0;
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch((e) => ({
    status: 0,
    err: String(e.message || e),
  }));
  await new Promise((r) => setTimeout(r, 900));
  if (typeof extraClick === 'function') {
    await extraClick(page).catch(() => {});
    await new Promise((r) => setTimeout(r, 600));
  }
  const info = await inspect(page);
  info.httpStatus = res && res.status ? res.status() : res && res.status;
  info.consoleErrors = consoleErrors.slice();
  const issues = reportIssues(info);
  const file = path.join(outDir, String(results.length).padStart(2, '0') + '-' + slug(label) + '.png');
  await page.screenshot({ path: file, fullPage: false });
  const row = {
    label,
    url: page.url(),
    title: info.title,
    h1: info.h1,
    status: info.httpStatus,
    issues,
    shot: path.relative(root, file).replace(/\\/g, '/'),
    textSnippet: String(info.text || '').replace(/\s+/g, ' ').slice(0, 220),
  };
  results.push(row);
  const mark = issues.length ? 'ISSUE' : 'OK';
  console.log(`[${mark}] ${label} → ${row.url}` + (issues.length ? ' | ' + issues.join('; ') : ''));
  return row;
}

try {
  await visit('giriş 1440', BASE + '/panel/giris');

  await page.type('#kullanici_adi, input[name="kullanici_adi"]', USER, { delay: 20 });
  await page.type('#sifre, input[name="sifre"]', PASS, { delay: 20 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}),
    page.click('button[name="giris_yap"], button[type="submit"]'),
  ]);
  await new Promise((r) => setTimeout(r, 1200));

  if (await page.$('input[name="dogrulama_kodu"], #dogrulama_kodu')) {
    throw new Error('2FA istendi — demo hesapta kod yok, durduruldu');
  }

  await visit('giriş sonrası', page.url());

  // Nav gruplarını aç
  await page.$$eval('.nav-group-toggle', (els) => els.forEach((el) => el.click()));
  await new Promise((r) => setTimeout(r, 400));

  const links = await page.$$eval('a.nav-link, .sidebar-nav a[href]', (els) => {
    const out = [];
    const seen = new Set();
    for (const a of els) {
      const href = a.getAttribute('href') || '';
      if (!href || href === '#' || href.startsWith('javascript:')) continue;
      const cls = a.className || '';
      if (/\bhidden\b/.test(cls) && !a.offsetParent) continue;
      const abs = new URL(href, location.href).href;
      if (!abs.includes('/panel/')) continue;
      if (seen.has(abs)) continue;
      seen.add(abs);
      out.push({ href: abs, text: (a.innerText || href).replace(/\s+/g, ' ').trim().slice(0, 60) });
    }
    return out;
  });

  console.log('Nav link sayısı:', links.length);

  const extra = [
    { href: BASE + '/panel/ayarlar?sekme=fatura', text: 'Ayarlar fatura' },
    { href: BASE + '/panel/ayarlar?sekme=genel', text: 'Ayarlar genel' },
    { href: BASE + '/panel/ayarlar?sekme=konum', text: 'Ayarlar konum' },
    { href: BASE + '/panel/ayarlar?sekme=guvenlik', text: 'Ayarlar güvenlik' },
    { href: BASE + '/panel/paket', text: 'Paket / abonelik' },
    { href: BASE + '/panel/teklifler', text: 'Teklifler' },
  ];

  const queue = [];
  const seen = new Set();
  for (const item of [...extra, ...links]) {
    if (seen.has(item.href)) continue;
    seen.add(item.href);
    queue.push(item);
  }

  for (const item of queue) {
    await visit(item.text || item.href, item.href);
  }

  // Fatura sekmeleri
  if (page.url().includes('ayarlar')) {
    await page.goto(BASE + '/panel/ayarlar?sekme=fatura', { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 700));
    const sahis = await page.$('#inv-tab-sahis');
    if (sahis) {
      await sahis.click();
      await new Promise((r) => setTimeout(r, 500));
      await visit('Fatura şahıs sekmesi', page.url());
      const kurumsal = await page.$('#inv-tab-kurumsal');
      if (kurumsal) {
        await kurumsal.click();
        await new Promise((r) => setTimeout(r, 400));
        await visit('Fatura kurumsal sekmesi', page.url());
      }
    }
  }

  const summary = {
    ok: results.filter((r) => !r.issues.length).length,
    issue: results.filter((r) => r.issues.length).length,
    pages: results.length,
  };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify({ summary, results }, null, 2));
  console.log('\nÖzet:', summary.ok, 'temiz,', summary.issue, 'sorunlu,', summary.pages, 'sayfa');
} finally {
  await browser.close().catch(() => {});
}
