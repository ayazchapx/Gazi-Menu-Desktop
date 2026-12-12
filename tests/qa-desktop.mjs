/**
 * Masaüstü (panel-ui) statik / davranış testleri.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSuite } from './_harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const t = createSuite('masaüstü');

t.section('Fatura formu (ayarlar.js)');
const ayarlar = read('panel-ui/js/pages/ayarlar.js');
const renderFatura = ayarlar.slice(
  ayarlar.indexOf('function renderFatura()'),
  ayarlar.indexOf('function programDefaults()')
);
t.assert('renderFatura var', renderFatura.includes('function renderFatura()'));
const kurumsalTabs = (renderFatura.match(/data-inv="kurumsal"/g) || []).length;
const sahisTabs = (renderFatura.match(/data-inv="sahis"/g) || []).length;
t.equal('tek Kurumsal sekmesi', kurumsalTabs, 1);
t.equal('tek Şahıs sekmesi', sahisTabs, 1);
t.equal('kurumsal il alanı bir kez', (renderFatura.match(/name="kurumsal_il"|'kurumsal_il'/g) || []).length, 1);
t.equal('şahıs il alanı bir kez', (renderFatura.match(/name="sahis_il"|'sahis_il'/g) || []).length, 1);
t.assert('aktif tip hidden input', /fatura_aktif_tip/.test(renderFatura));
t.assert('masaüstü formunda mahalle yok (isteğe bağlı)', !/mahalle/.test(renderFatura));
t.assert('iki profil aynı anda görünmesin (display:none)', /ay-inv-sahis[\s\S]*display:none/.test(renderFatura) || /tip === 'sahis'/.test(renderFatura));

t.section('Abonelik / fatura_tam UI');
const abonelik = read('panel-ui/js/pages/abonelik.js');
t.assert('fatura_tam false iken ödeme kartı kilitlenir', /d\.fatura_tam/.test(abonelik));
t.assert('eksik fatura alanı "Eksik" yazar', /empty \? 'Eksik'/.test(abonelik) || /Eksikleri tamamla/.test(abonelik));
t.assert('çift fatura kartı yok (tek faturaKartHtml)', (abonelik.match(/function faturaKartHtml/g) || []).length === 1);
t.assert(
  'odenebilir değilse fatura / param / yenileme ayrımı var',
  /function odemeKapaliNeden/.test(abonelik) &&
    /Fatura bilgisi eksik/.test(abonelik) &&
    /param_ready === false/.test(abonelik) &&
    /Bitime yakın yenileyebilirsiniz/.test(abonelik) &&
    /odemeKapaliKartHtml\(d, \{ mevcut: !!p\.mevcut \}\)/.test(abonelik)
);
t.assert(
  'genel "Ödeme şu an kapalı" yalnızca son çare',
  /tur: 'kapali'/.test(abonelik) && /fatura_tam === false/.test(abonelik) && /param_ready === false/.test(abonelik)
);

t.section('Fatura doğrulama (PHP yardımcı, mahalle zorunlu değil)');
const helper = read('_ssh_edit/fatura-bilgi-helpers.php');
t.assert('mahalle isteğe bağlı yorumu', /mahalle isteğe bağlı/.test(helper));
t.assert(
  'kurumsal zorunlu alanlarda mahalle yok',
  helper.includes("['unvan', 'vergi_dairesi', 'vergi_no', 'il', 'ilce', 'adres']")
);
t.assert(
  'şahıs zorunlularında mahalle yok',
  helper.includes("['unvan', 'vergi_no', 'il', 'ilce', 'adres']")
);

function faturaTam(row) {
  const tip = row.fatura_aktif_tip === 'sahis' ? 'sahis' : 'kurumsal';
  const zorunlu = tip === 'sahis'
    ? ['unvan', 'vergi_no', 'il', 'ilce', 'adres']
    : ['unvan', 'vergi_dairesi', 'vergi_no', 'il', 'ilce', 'adres'];
  for (const alan of zorunlu) {
    const deger = String(row[alan] ?? '').trim();
    if (deger === '' || deger === '-') return false;
  }
  if (tip === 'sahis' && String(row.vergi_no || '').replace(/\D/g, '').length < 11) return false;
  return true;
}

t.assert(
  'mahalle boşken kurumsal tam sayılır',
  faturaTam({
    fatura_aktif_tip: 'kurumsal',
    unvan: 'Test Ltd',
    vergi_dairesi: 'Çankaya',
    vergi_no: '1234567890',
    il: 'Ankara',
    ilce: 'Çankaya',
    adres: 'Atatürk Cd. 1',
    mahalle: '',
  })
);
t.assert(
  'vergi dairesi boşsa tam değil',
  !faturaTam({
    fatura_aktif_tip: 'kurumsal',
    unvan: 'Test Ltd',
    vergi_dairesi: '',
    vergi_no: '1234567890',
    il: 'Ankara',
    ilce: 'Çankaya',
    adres: 'Atatürk Cd. 1',
  })
);
t.assert(
  'şahıs 11 haneli TC ister',
  !faturaTam({
    fatura_aktif_tip: 'sahis',
    unvan: 'Ali Veli',
    vergi_no: '12345',
    il: 'Ankara',
    ilce: 'Çankaya',
    adres: 'Adres 1',
  })
);

t.section('Abonelik CSS kontrast');
const css = read('panel-ui/css/pages/pro-abonelik.css');
t.assert('page-body koyu metin', /\.gm-pro-abonelik \.gm-pro-page-body\s*\{[\s\S]*?color:\s*#0f172a/.test(css));
t.assert(
  'page-body .text-white açık kartta inherit (beyaz üzerine beyaz yok)',
  /\.gm-pro-page-body \.bg-white \.text-white\s*\{[\s\S]*?color:\s*inherit/.test(css) &&
    !/\.gm-pro-page-body \.text-white\s*\{[\s\S]*?color:\s*#fff/.test(css)
);
t.assert('gövde rengi beyaz (header için)', /body\.gm-pro-abonelik-body\s*\{[\s\S]*?color:\s*#fff/.test(css));
t.assert(
  'kiosk paket-sayfa-main .text-white açık kartta inherit',
  /\.paket-sayfa-main \.bg-white \.text-white\s*\{[\s\S]*?color:\s*inherit/.test(css) &&
    !/paket-sayfa-main \.text-white\s*\{[\s\S]*?color:\s*#fff !important/.test(css)
);
t.assert(
  'koyu buton / gradient yazısı beyaz kalır',
  /\.gm-pro-page-body \.bg-slate-900\.text-white[\s\S]*?color:\s*#fff/.test(css) &&
    /\[style\*="linear-gradient"\]\.text-white[\s\S]*?color:\s*#fff/.test(css)
);

const ayarCss = read('panel-ui/css/pages/pro-ayarlar.css');
t.assert('ayarlar kabuğu color #fff (header)', /\.gm-pro-ayarlar \{[\s\S]*?color:\s*#fff/.test(ayarCss));
t.assert('fatura sekmeleri stilleri var', /\.ay-inv-tab/.test(ayarCss));

t.section('QR yok (masaüstü kasıtlı)');
const appJs = read('panel-ui/js/app.js');
t.assert(
  'masaüstü panel-ui QR web girişi içermiyor',
  !/qr_giris|qr-giris|QRious/.test(appJs)
);
const indexHtml = read('panel-ui/index.html');
t.assert('masaüstü index hash router', /js\/app\.js/.test(indexHtml) || /js\/router\.js/.test(indexHtml));

t.section('Paynkolay callback kopyası');
const cb = read('_ssh_edit/paynkolay-odeme-sonuc.php');
t.assert('sunucu tarafı apply var', /gmPanelPaynkolayCallbackServerApply/.test(cb));

const summary = t.summary();
process.exit(summary.fail ? 1 : 0);
