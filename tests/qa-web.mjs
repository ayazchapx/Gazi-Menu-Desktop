/**
 * Web panel canlı duman testleri (giriş, QR, fatura yönlendirme).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSuite } from './_harness.mjs';
import { gmPanelSafeLoginNext, gmPanelGirisUrlWithNext } from './login-next.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const BASE = process.env.GM_PANEL_BASE || 'https://gazimenu.com.tr';
const UA = 'GaziMenu-QA/2026.08.24';

async function get(path, extra = {}) {
  const res = await fetch(BASE + path, {
    redirect: 'follow',
    headers: { 'User-Agent': UA, Accept: 'text/html,application/json', ...extra.headers },
  });
  const text = await res.text();
  return { res, text, url: res.url, status: res.status };
}

async function postJson(path, body, cookie = '') {
  const headers = {
    'User-Agent': UA,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  let json = null;
  try {
    json = JSON.parse(raw);
  } catch {
    json = null;
  }
  const setCookie = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  return { res, raw, json, status: res.status, setCookie };
}

function cookieHeader(setCookie) {
  return setCookie
    .map((c) => String(c).split(';')[0])
    .filter(Boolean)
    .join('; ');
}

const t = createSuite('web-panel');

t.section('Giriş sayfası');
const giris = await get('/panel/giris');
t.assert('giriş 200', giris.status === 200, `status=${giris.status}`);
t.assert('şifre formu var', /name=["']kullanici_adi["']/.test(giris.text) && /name=["']sifre["']/.test(giris.text));
t.assert('masaüstü QR paneli var', /id=["']gmQrBox["']/.test(giris.text));
t.assert('telefonda QR kutusu yok', !/id=["']gmQrBoxMobile["']/.test(giris.text) && !/id=["']gmQrMobile["']/.test(giris.text));
t.assert('QR API çağrısı var', /\/panel\/api\/qr_giris\.php/.test(giris.text));
t.assert('qrious yükleniyor', /qrious/i.test(giris.text));
t.assert('şifre ile giriş metni duruyor', /Sisteme Giriş Yap/.test(giris.text));

const qrSize = giris.text.match(/new QRious\([\s\S]*?size:\s*(\d+)/);
const qrPx = qrSize ? Number(qrSize[1]) : 0;
t.assert('QRious boyutu okundu', qrPx >= 120 && qrPx <= 400, `size=${qrPx}`);
t.assert('sol panel yalnızca lg ve üstü', /hidden lg:flex/.test(giris.text));
t.assert(
  'giriş formu next parametresini korur',
  /name="next"/.test(read('_ssh_edit/giris.php')) && /gmPanelSafeLoginNext/.test(read('_ssh_edit/giris.php'))
);

t.section('QR giriş API');
const baslat = await postJson('/panel/api/qr_giris.php', { islem: 'baslat' });
t.assert('baslat JSON döner', !!baslat.json, `raw=${baslat.raw.slice(0, 180)}`);
t.assert('baslat ok', baslat.json && baslat.json.status === 'ok', JSON.stringify(baslat.json));
t.assert('token 64 hex', !!(baslat.json && /^[a-f0-9]{64}$/.test(baslat.json.token || '')));
t.assert(
  'qr payload resmi URL',
  !!(baslat.json && String(baslat.json.qr || '').includes('/panel/qr-giris?t=')),
  String(baslat.json && baslat.json.qr)
);
t.assert('ttl 120 sn civarı', !!(baslat.json && Number(baslat.json.ttl) >= 60 && Number(baslat.json.ttl) <= 180));

const cookie = cookieHeader(baslat.setCookie);
const durum = await postJson(
  '/panel/api/qr_giris.php',
  { islem: 'durum', token: baslat.json?.token },
  cookie
);
t.assert(
  'durum pending (aynı oturum)',
  durum.json && durum.json.status === 'ok' && durum.json.durum === 'pending',
  JSON.stringify(durum.json)
);

const durumYabanci = await postJson('/panel/api/qr_giris.php', {
  islem: 'durum',
  token: baslat.json?.token,
});
t.assert(
  'başka oturum token göremez (yok)',
  durumYabanci.json && (durumYabanci.json.durum === 'yok' || durumYabanci.json.status === 'error'),
  JSON.stringify(durumYabanci.json)
);

const getReject = await get('/panel/api/qr_giris.php');
t.assert('GET 405 veya hata', getReject.status === 405 || /Yalnızca POST|error/i.test(getReject.text));

t.section('QR landing');
const landingBad = await get('/panel/qr-giris');
t.assert('qr-giris sayfası açılır', landingBad.status === 200);
t.assert('uygulamayı aç CTA', /Uygulamayı aç|gazimenu:\/\/web-login/.test(landingBad.text));

const tok = (baslat.json && baslat.json.token) || 'a'.repeat(64);
const landingOk = await get('/panel/qr-giris?t=' + tok);
t.assert('geçerli token deep-link', landingOk.text.includes('gazimenu://web-login?t='));
t.assert('Android intent fallback', /intent:\/\/web-login/.test(landingOk.text));

t.section('Korumalı sayfalar');
const faturaFollow = await get('/panel/ayarlar?sekme=fatura');
t.assert(
  'fatura sekmesi girişe yönlenir',
  faturaFollow.status === 200 && (/\/panel\/giris/.test(faturaFollow.url) || /kullanici_adi/.test(faturaFollow.text)),
  `final=${faturaFollow.url}`
);
t.assert(
  'girişsız fatura HTML sızdırmıyor',
  !/kurumsal_unvan|fatura_aktif_tip/.test(faturaFollow.text),
  'oturumsuz fatura formu göründü'
);

const faturaHead = await fetch(BASE + '/panel/ayarlar?sekme=fatura', {
  redirect: 'manual',
  headers: { 'User-Agent': UA, Accept: 'text/html' },
});
const loc = faturaHead.headers.get('location') || '';
let locDecoded = loc;
try {
  locDecoded = decodeURIComponent(loc);
} catch {
  /* keep raw */
}
t.assert(
  'oturumsuz 302/301',
  [301, 302, 303, 307, 308].includes(faturaHead.status),
  `status=${faturaHead.status} loc=${loc}`
);
t.assert(
  'giriş next içinde sekme=fatura durur',
  /\/panel\/giris/.test(loc) && /next=/.test(loc) && /sekme=fatura/.test(locDecoded),
  loc
);

const dashboard = await get('/panel/index.php');
t.assert(
  'panel girişsız korunuyor',
  /\/panel\/giris/.test(dashboard.url) || /kullanici_adi/.test(dashboard.text)
);

t.section('Web fatura formu (kaynak, oturum gerekmez)');
const snippet = read('_ssh_edit/ayarlar-fatura-snippet.php');
const secici = read('_ssh_edit/fatura-adres-secici.php');
t.equal('tek Kurumsal tab', (snippet.match(/id="inv-tab-kurumsal"/g) || []).length, 1);
t.equal('tek Şahıs tab', (snippet.match(/id="inv-tab-sahis"/g) || []).length, 1);
t.assert('radyo ile ikinci tip seçimi yok', !/ay-inv-pick/.test(snippet) && !/type="radio" name="fatura_aktif_tip"/.test(snippet));
t.assert('aktif tip hidden input', /type="hidden" name="fatura_aktif_tip"/.test(snippet));
t.assert('şahıs paneli CSS hidden', /id="inv-panel-sahis"[^>]*class="ay-inv-fields hidden"/.test(snippet));
t.assert('hidden paneli grid ezmez', /\.ay-inv-fields\.hidden[\s\S]*?display:\s*none !important/.test(snippet));
t.equal('adres seçici iki profil', (snippet.match(/fatura-adres-secici\.php/g) || []).length, 2);
t.assert('ayarlar.php içinde serbest kurumsal_il text yok', !/name="kurumsal_il"/.test(snippet));
t.assert('il seçici hidden name üretir', /\$p \. '_il'/.test(secici) && /gm-adres-il/.test(secici));
t.assert('sekme query fatura bloğunu açar', /\$ayar_sekme === 'fatura'/.test(snippet));

t.section('login-next güvenli dönüş');
t.equal('ayarlar fatura kabul', gmPanelSafeLoginNext('/panel/ayarlar?sekme=fatura'), '/panel/ayarlar?sekme=fatura');
t.equal('göreli yol panel altına alınır', gmPanelSafeLoginNext('ayarlar?sekme=fatura'), '/panel/ayarlar?sekme=fatura');
t.equal('harici host reddedilir', gmPanelSafeLoginNext('https://evil.example/phish'), '');
t.equal('protocol-relative reddedilir', gmPanelSafeLoginNext('//evil.example/x'), '');
t.equal('giriş sayfası next olamaz', gmPanelSafeLoginNext('/panel/giris'), '');
t.assert(
  'giris url next encode',
  gmPanelGirisUrlWithNext('/panel/ayarlar?sekme=fatura').includes('next=') &&
    decodeURIComponent(gmPanelGirisUrlWithNext('/panel/ayarlar?sekme=fatura')).includes('sekme=fatura')
);

t.section('Görsel / UX');
t.assert('masaüstü QR kutusu duruyor', /id=["']gmQrBox["']/.test(giris.text));
t.assert(
  'QR canvas/img üretimi var',
  /QRious|toDataURL/.test(giris.text)
);
t.issue(
  'Giriş sol paneli Unsplash stok fotoğraf kullanıyor (marka görseli değil)',
  /images\.unsplash\.com/.test(giris.text),
  'photo-1555396273'
);

const summary = t.summary();
process.exit(summary.fail ? 1 : 0);
