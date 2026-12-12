/**
 * Canlı panel — ikinci tur: sekmeler, detay tıklamaları, mobil giriş.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'tests', '_out', 'web-live2');
fs.mkdirSync(outDir, { recursive: true });

const BASE = 'https://gazimenu.com.tr';
const USER = process.env.GM_WEB_USER || '';
const PASS = process.env.GM_WEB_PASS || '';
const CHROME =
  process.env.GM_CHROME ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

if (!USER || !PASS) {
  console.error('GM_WEB_USER / GM_WEB_PASS gerekli');
  process.exit(1);
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  defaultViewport: { width: 1440, height: 900 },
  args: ['--disable-notifications', '--no-first-run'],
});
const page = await browser.newPage();
page.setDefaultTimeout(25000);
const notes = [];
let n = 0;

async function shot(label) {
  const file = path.join(outDir, String(n).padStart(2, '0') + '-' + label.replace(/[^\w.-]+/g, '_').slice(0, 70) + '.png');
  n++;
  await page.screenshot({ path: file, fullPage: false });
  const title = await page.title();
  const url = page.url();
  const body = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400));
  const row = { label, url, title, body, shot: path.relative(root, file).replace(/\\/g, '/') };
  notes.push(row);
  console.log('[SHOT]', label, '→', url);
  return row;
}

async function goto(url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 800));
}

try {
  await goto(BASE + '/panel/giris');
  await page.setViewport({ width: 390, height: 844 });
  await new Promise((r) => setTimeout(r, 400));
  await shot('giris-mobil-390');
  const qrVisible = await page.evaluate(() => {
    const el = document.querySelector('[class*="qr"], #qr, .gm-login-qr');
    if (!el) {
      const txt = document.body.innerText || '';
      return { hasQrText: /QR kod ile giriş/i.test(txt), display: 'no-el' };
    }
    const st = getComputedStyle(el);
    return { hasQrText: true, display: st.display, visibility: st.visibility, w: el.offsetWidth };
  });
  notes[notes.length - 1].qr = qrVisible;

  await page.setViewport({ width: 1440, height: 900 });
  await goto(BASE + '/panel/giris');
  await page.type('#kullanici_adi, input[name="kullanici_adi"]', USER, { delay: 15 });
  await page.type('#sifre, input[name="sifre"]', PASS, { delay: 15 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}),
    page.click('button[name="giris_yap"], button[type="submit"]'),
  ]);
  await new Promise((r) => setTimeout(r, 1000));

  // Dashboard numbers
  const dash = await page.evaluate(() => {
    const t = document.body.innerText || '';
    return {
      bekleyen57: /57/.test(t),
      snippet: t.match(/BEKLEYEN[\s\S]{0,40}/gi),
      ciro: t.match(/2[.,]444[.,]00/),
    };
  });
  await shot('dashboard-sayilar');
  notes[notes.length - 1].dash = dash;

  // Ayarlar remaining tabs
  for (const sekme of ['2fa', 'hub', 'platform', 'platform-kampanya', 'self-servis', 'mutfak-yazici', 'kiosk']) {
    await goto(BASE + '/panel/ayarlar?sekme=' + sekme);
    await shot('ayarlar-' + sekme);
  }

  await goto(BASE + '/panel/ayarlar?sekme=fatura');
  await shot('fatura-kurumsal');
  await page.evaluate(() => {
    const el =
      document.querySelector('#inv-tab-sahis') ||
      [...document.querySelectorAll('button, a, span, label')].find((e) => /ŞAHIS/i.test((e.innerText || '').trim()));
    if (el) el.click();
  });
  await new Promise((r) => setTimeout(r, 500));
  await shot('fatura-sahis');

  // Reçete görüntüle
  await goto(BASE + '/panel/urun-recete-goruntule');
  await page.evaluate(() => {
    const a = [...document.querySelectorAll('a, button')].find((e) => /Görüntüle/i.test(e.innerText || ''));
    if (a) a.click();
  });
  await new Promise((r) => setTimeout(r, 900));
  await shot('recete-goruntule-modal');

  // Mutfak
  await goto(BASE + '/panel/yazicilar-mutfak');
  await page.evaluate(() => {
    const a = [...document.querySelectorAll('a, button')].find((e) => /Mutfak Ekran/i.test(e.innerText || ''));
    if (a) a.click();
  });
  await new Promise((r) => setTimeout(r, 1200));
  await shot('mutfak-ekrani');

  await goto(BASE + '/panel/mutfak-siparis-tahta');
  await shot('mutfak-siparis-tahta');

  // Masa 3 detay
  await goto(BASE + '/panel/masalar');
  await page.evaluate(() => {
    const card = [...document.querySelectorAll('a, button, div')].find((e) => /Masa\s*3/i.test(e.innerText || '') && e.closest('a,button,[onclick]'));
    const clickable = card ? card.closest('a') || card : null;
    if (clickable) clickable.click();
  });
  await new Promise((r) => setTimeout(r, 1200));
  await shot('masa-3-detay');

  // Ürünler - first edit
  await goto(BASE + '/panel/urunler');
  await page.evaluate(() => {
    const a = document.querySelector('a[href*="urun"], .urun-card a, [data-urun-id]');
    if (a) a.click();
  });
  await new Promise((r) => setTimeout(r, 1000));
  await shot('urun-detay-ilk');

  // Chart.js network
  const chartHits = [];
  page.on('response', (res) => {
    const u = res.url();
    if (/chart/i.test(u)) chartHits.push({ url: u, status: res.status() });
  });
  await goto(BASE + '/panel/menu-ziyaretci-analiz');
  await new Promise((r) => setTimeout(r, 1500));
  await shot('ziyaretci-analiz-chart');
  notes[notes.length - 1].chartHits = chartHits;

  // Bigel mutfak
  await goto(BASE + '/panel/bigelpanel/index');
  await page.evaluate(() => {
    const a = [...document.querySelectorAll('a')].find((e) => /Mutfak|KDS|Canli Siparis/i.test(e.innerText || ''));
    if (a) location.href = a.href;
  });
  await new Promise((r) => setTimeout(r, 1200));
  await shot('bigel-alt-sayfa');

  // Personel date
  await goto(BASE + '/panel/personel-rapor');
  const dates = await page.evaluate(() => {
    const inputs = [...document.querySelectorAll('input')].map((i) => ({ name: i.name, value: i.value, type: i.type })).filter((i) => i.value);
    return { inputs: inputs.slice(0, 12), text: (document.body.innerText || '').match(/0[1-9]\.\d{2}\.\d{4}/g) };
  });
  await shot('personel-tarih');
  notes[notes.length - 1].dates = dates;

  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(notes, null, 2));
  console.log('İkinci tur sayfa:', notes.length);
} finally {
  await browser.close().catch(() => {});
}
