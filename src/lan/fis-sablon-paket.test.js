'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  flattenPaketReceiptPayload,
  renderBlocksInner,
  defaultBlocksForTip,
} = require('./fis-sablon');
const { htmlFromPrintJob, normalizePrintJobForLocalSablon } = require('./print-job-html');

const nestedPayload = {
  paket_siparis_id: 750,
  siparis: {
    id: 750,
    ad_soyad: 'Ayşe Yılmaz',
    telefon: '0532 000 11 22',
    tam_adres: 'Örnek Sk. No 12 Kat 3',
    mahalle: 'Merkez Mah.',
    adres_tarifi: 'Mavi kapı',
    isletme_adi: 'Demo Restoran',
    siparis_tarihi: '2026-09-01 12:40:00',
    odeme_yontemi: 'nakit',
    tutar_urunler: 100,
    tutar_kurye: 20,
    tutar_indirim: 0,
    tutar_toplam: 120,
    musteri_notu: 'Zili çalma',
  },
  urunler: [{ urun_adi: 'Adana Kebap', adet: 2, toplam_fiyat: 100 }],
};

test('paket_receipt ic ice payload musteri tel adres duzlenir', () => {
  const p = flattenPaketReceiptPayload(nestedPayload);
  assert.equal(p.musteri, 'Ayşe Yılmaz');
  assert.equal(p.telefon, '0532 000 11 22');
  assert.match(p.adres, /Merkez Mah/);
  assert.match(p.adres, /Örnek Sk/);
  assert.equal(p.isletme, 'Demo Restoran');
  assert.equal(p.odeme_yontemi, 'nakit');
  assert.equal(p.satirlar.length, 1);
  assert.equal(p.satirlar[0].ad, 'Adana Kebap');
  assert.equal(p.toplam, 120);
});

test('paket sablon ic ice payload ile tel ve adres basar', () => {
  const html = renderBlocksInner(defaultBlocksForTip('paket'), nestedPayload, { tip: 'paket' });
  assert.match(html, /Ayşe Yılmaz/);
  assert.match(html, /0532 000 11 22/);
  assert.match(html, /Örnek Sk/);
  assert.match(html, /Adana Kebap/);
  assert.doesNotMatch(html, /\{\{\s*telefon\s*\}\}/);
  assert.doesNotMatch(html, /\{\{\s*adres\s*\}\}/);
});

test('PrintJob v1 paket_receipt gorsel HTML sablondan doldurulur', () => {
  const html = htmlFromPrintJob(
    {
      v: 1,
      kind: 'paket_receipt',
      payload: nestedPayload,
    },
    { fis_tipi: 'paket', blocks: defaultBlocksForTip('paket') }
  );
  assert.match(html, /Tel: 0532 000 11 22/);
  assert.match(html, /Merkez Mah/);
  assert.match(html, /PAKET SİPARİŞ/);
});

test('normalizePrintJobForLocalSablon paket alanlarini ust seviyeye tasir', () => {
  const out = normalizePrintJobForLocalSablon({
    print_job: { v: 1, kind: 'paket_receipt', payload: nestedPayload },
    html: '<div>eski sunucu html</div>',
  });
  const pl = out.print_job.payload;
  assert.equal(pl.telefon, '0532 000 11 22');
  assert.match(pl.adres, /Örnek Sk/);
  assert.equal(out.html, '');
});

test('canli PHP paket kuyrugu paket_fis sablonunu kullanir', () => {
  const kuyruk = fs.readFileSync(path.join(__dirname, '../../_r6_ops/live/mutfak-kuyruk.php'), 'utf8');
  assert.match(kuyruk, /fisSablonTermalUret\(\$db, \$isletme_id, 'paket_fis'/);
  assert.match(kuyruk, /\$tip = \$pdfSablon \? 'paket_fis_pdf' : 'paket_fis'/);
  assert.match(kuyruk, /'telefon' => \(string\) \(\$ctx\['telefon'\]/);
  assert.match(kuyruk, /'adres' => \(string\) \(\$ctx\['adres'\]/);
  assert.doesNotMatch(
    kuyruk,
    /kind === 'paket_receipt'[\s\S]{0,400}fisSablonTermalUret\(\$db, \$isletme_id, 'masa_adisyon'/
  );
});
