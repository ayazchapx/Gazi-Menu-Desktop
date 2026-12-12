import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'tests', '_out', 'web-fix');
fs.mkdirSync(outDir, { recursive: true });

const USER = process.env.GM_WEB_USER || '';
const PASS = process.env.GM_WEB_PASS || '';
const CHROME = process.env.GM_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE = 'https://gazimenu.com.tr';

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  defaultViewport: { width: 1440, height: 900 },
  args: ['--disable-notifications', '--no-first-run'],
});
const page = await browser.newPage();
page.setDefaultTimeout(25000);
const logs = [];
page.on('console', (m) => {
  if (m.type() === 'error') logs.push(m.text().slice(0, 180));
});

async function shot(label) {
  await new Promise((r) => setTimeout(r, 800));
  const file = path.join(outDir, label + '.png');
  await page.screenshot({ path: file, fullPage: false });
  const body = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 500));
  console.log('---', label, page.url());
  console.log(body.slice(0, 280));
  return body;
}

try {
  await page.goto(BASE + '/panel/giris', { waitUntil: 'domcontentloaded' });
  await page.type('#kullanici_adi, input[name="kullanici_adi"]', USER, { delay: 10 });
  await page.type('#sifre, input[name="sifre"]', PASS, { delay: 10 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}),
    page.click('button[name="giris_yap"], button[type="submit"]'),
  ]);
  await new Promise((r) => setTimeout(r, 1200));
  const dash = await shot('01-dashboard');
  console.log('dash has 57?', /Bekleyen Sipariş\s*57|BEKLEYEN SİPARİŞ\s*57/i.test(dash));
  const nums = dash.match(/Bekleyen[^\d]{0,20}(\d+)/gi);
  console.log('bekleyen matches', nums);

  await page.goto(BASE + '/panel/mutfak-siparis-tahta', { waitUntil: 'domcontentloaded' });
  await shot('02-mutfak-tahta');
  console.log('mutfak 404?', /Sayfa bulunamadi/i.test(await page.evaluate(() => document.body.innerText)));
  console.log('mutfak yetkisiz?', /yetkisiz/i.test(page.url()));

  await page.goto(BASE + '/panel/mutfak', { waitUntil: 'domcontentloaded' });
  await shot('03-mutfak-eski');
  console.log('mutfak.php url', page.url());

  logs.length = 0;
  await page.goto(BASE + '/panel/menu-ziyaretci-analiz', { waitUntil: 'networkidle0' }).catch(() => {});
  await shot('04-chart');
  console.log('chart errors', logs.filter((t) => /chart/i.test(t)).slice(0, 5));

  await page.goto(BASE + '/panel/ayarlar?sekme=konum', { waitUntil: 'domcontentloaded' });
  const coords = await page.evaluate(() => ({
    enlem: (document.getElementById('enlem') || {}).value,
    boylam: (document.getElementById('boylam') || {}).value,
  }));
  await shot('05-konum');
  console.log('coords', coords);

  await page.goto(BASE + '/panel/kiosk-sayfa-ayar', { waitUntil: 'domcontentloaded' });
  const kiosk = await shot('06-kiosk');
  console.log('kiosk Hizli?', /Hizli Siparis/.test(kiosk), 'Hızlı?', /Hızlı Sipariş/.test(kiosk));

  await page.goto(BASE + '/panel/masalar', { waitUntil: 'domcontentloaded' });
  await shot('07-masalar');
} finally {
  await browser.close();
}
