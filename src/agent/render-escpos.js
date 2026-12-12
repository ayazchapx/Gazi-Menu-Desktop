'use strict';

const iconv = require('iconv-lite');

const ESC = Buffer.from([0x1b]);
const GS = Buffer.from([0x1d]);

function s(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  return String(v).trim();
}

function escposTextBytes(text) {
  text = s(text).replace(/₺/g, ' TL').replace(/−/g, '-').replace(/–/g, '-');
  try {
    return iconv.encode(text, 'cp857');
  } catch (_) {
    return Buffer.from(text, 'latin1');
  }
}

function dashLine(paperChars, ch) {
  const w = Math.max(16, Math.min(64, paperChars || 42));
  return String(ch || '-').repeat(w);
}

/**
 * @param {Array<string|{text?:string,t?:string,emph?:boolean,bold?:boolean,double?:boolean,align?:string,sep?:boolean|string}>} lines
 */
function encodeLines(lines, paperChars) {
  const out = [];
  const w = Math.max(16, Math.min(64, paperChars || 42));
  out.push(Buffer.concat([ESC, Buffer.from('@')])); // init
  out.push(Buffer.concat([ESC, Buffer.from('t\r')])); // CP857
  out.push(Buffer.concat([ESC, Buffer.from('a\x00')])); // left

  for (const raw of lines) {
    if (raw && typeof raw === 'object' && !Buffer.isBuffer(raw) && (raw.sep === true || raw.sep === '-' || raw.sep === '=')) {
      const ch = raw.sep === '=' ? '=' : '-';
      out.push(Buffer.concat([ESC, Buffer.from('a\x00')]));
      out.push(Buffer.concat([ESC, Buffer.from([0x21, 0x00])]));
      out.push(Buffer.concat([ESC, Buffer.from([0x45, 0x00])]));
      out.push(escposTextBytes(dashLine(w, ch)));
      out.push(Buffer.from('\n'));
      continue;
    }

    let text = '';
    let emph = false;
    let bold = false;
    let dbl = false;
    let align = 'left';
    if (raw && typeof raw === 'object' && !Buffer.isBuffer(raw)) {
      text = s(raw.text != null ? raw.text : raw.t);
      emph = !!(raw.emph || raw.bold || raw.double);
      bold = !!(raw.bold || raw.emph);
      dbl = !!(raw.double || raw.emph);
      align = String(raw.align || 'left').toLowerCase();
    } else {
      text = s(raw);
    }
    if (!text) {
      out.push(Buffer.from('\n'));
      continue;
    }

    if (align === 'center') out.push(Buffer.concat([ESC, Buffer.from('a\x01')]));
    else if (align === 'right') out.push(Buffer.concat([ESC, Buffer.from('a\x02')]));
    else out.push(Buffer.concat([ESC, Buffer.from('a\x00')]));

    // ESC ! n — bit0 bold-ish via font, bit4 double height, bit5 double width
    let mode = 0;
    if (dbl) mode |= 0x10 | 0x20; // double H+W for badge/adet
    else if (emph) mode |= 0x10; // double height
    out.push(Buffer.concat([ESC, Buffer.from([0x21, mode])]));
    if (bold || emph) out.push(Buffer.concat([ESC, Buffer.from([0x45, 0x01])]));

    const maxW = dbl ? Math.max(12, Math.floor(w / 2)) : w;
    let rest = text;
    while (rest) {
      const chunk = rest.slice(0, maxW);
      rest = rest.slice(maxW);
      out.push(escposTextBytes(chunk));
      out.push(Buffer.from('\n'));
    }

    out.push(Buffer.concat([ESC, Buffer.from([0x45, 0x00])]));
    out.push(Buffer.concat([ESC, Buffer.from([0x21, 0x00])]));
    out.push(Buffer.concat([ESC, Buffer.from('a\x00')]));
  }
  out.push(Buffer.from('\n'));
  out.push(Buffer.concat([ESC, Buffer.from('a\x01')])); // ortala
  out.push(Buffer.concat([ESC, Buffer.from([0x45, 0x01])])); // bold
  out.push(Buffer.concat([ESC, Buffer.from([0x21, 0x30])])); // çift genişlik + çift yükseklik
  out.push(escposTextBytes('gazimenü'));
  out.push(Buffer.from('\n'));
  out.push(Buffer.concat([ESC, Buffer.from([0x21, 0x00])])); // ince / normal
  out.push(Buffer.concat([ESC, Buffer.from([0x45, 0x00])]));
  out.push(escposTextBytes('by gazidijital'));
  out.push(Buffer.from('\n'));
  out.push(Buffer.concat([ESC, Buffer.from('a\x00')]));
  out.push(Buffer.from([0x1b, 0x64, 0x03]));
  out.push(Buffer.concat([GS, Buffer.from('V\x01')])); // partial cut
  return Buffer.concat(out);
}

function ssBool(v) {
  if (v === true) return true;
  if (v === false || v === null || v === undefined) return false;
  if (typeof v === 'number') return v === 1;
  return ['1', 'true', 'yes'].includes(String(v).trim().toLowerCase());
}

function garsonLabel(payload) {
  return s(
    payload.garson ||
      payload.garson_adi ||
      payload.personel_isim ||
      payload.personel_ad ||
      payload.mutfak_personel_isim
  );
}

function linesMutfakLine(payload) {
  const lines = [];
  if (s(payload.isletme_adi)) lines.push({ text: s(payload.isletme_adi), align: 'center', bold: true, double: true });
  if (s(payload.masa_adi)) {
    lines.push({ sep: '=' });
    lines.push({ text: 'MASA: ' + s(payload.masa_adi).toUpperCase(), align: 'center', bold: true, double: true });
    lines.push({ sep: '=' });
  } else {
    lines.push({ sep: '-' });
  }
  const garson = garsonLabel(payload);
  if (garson) lines.push({ text: 'GARSON: ' + garson, align: 'center', bold: true });
  if (s(payload.urun_adi)) lines.push({ text: s(payload.urun_adi), bold: true });
  if (s(payload.varyasyon_ozet)) lines.push(s(payload.varyasyon_ozet));
  if (s(payload.not)) lines.push({ text: 'NOT: ' + s(payload.not), emph: true });
  if (payload.adet != null && payload.adet !== '') {
    lines.push({ text: 'X ' + payload.adet, align: 'center', bold: true, double: true });
  }
  lines.push({ sep: '-' });
  return lines;
}

function linesSelfServis(payload) {
  const lines = [];
  if (s(payload.isletme)) lines.push({ text: s(payload.isletme), align: 'center', bold: true, double: true });
  if (ssBool(payload.self_servis_isim_aktif) && s(payload.musteri_isim)) {
    lines.push({ text: 'Musteri: ' + s(payload.musteri_isim), align: 'center', bold: true });
  }
  const sn = parseInt(payload.sira_no || 0, 10);
  if (ssBool(payload.self_servis_sira_aktif) && sn > 0) {
    lines.push({ text: 'SIRA: ' + sn, align: 'center', bold: true, double: true });
  }
  if (s(payload.tarih)) lines.push({ text: s(payload.tarih), align: 'center' });
  lines.push({ sep: '=' });
  if (Array.isArray(payload.satirlar)) {
    for (const it of payload.satirlar) {
      if (!it || typeof it !== 'object') continue;
      if (s(it.ad)) lines.push({ text: s(it.ad), bold: true });
      if (it.adet != null && it.adet !== '') {
        lines.push({ text: 'X ' + it.adet, align: 'center', bold: true, double: true });
      }
      lines.push({ sep: '-' });
    }
  }
  return lines;
}

function linesMasaAdisyon(payload) {
  const lines = [];
  const tip = s(payload.tip).toLowerCase();
  const mutfakMod =
    tip === 'mutfak' ||
    tip === 'not' ||
    tip === 'iade' ||
    payload.iade === true ||
    payload.iade === 1 ||
    payload.iade === '1' ||
    payload.gizle_fiyat === 1 ||
    payload.gizle_fiyat === true ||
    payload.gizle_fiyat === '1';

  if (s(payload.isletme)) {
    lines.push({ text: s(payload.isletme), align: 'center', bold: true, double: true });
  }
  if (s(payload.tarih)) {
    lines.push({ text: s(payload.tarih), align: 'center' });
  }

  if (s(payload.masa)) {
    const masa = s(payload.masa).replace(/\s*[—\-–]\s*(?:İADE|IADE).*$/i, '').trim();
    const isNot = masa.toUpperCase().includes('NOT');
    lines.push({ sep: '=' });
    if (mutfakMod && (tip === 'iade' || payload.iade)) {
      lines.push({ text: 'IADE', align: 'center', bold: true, double: true });
      const sebep = s(payload.iade_sebep || payload.sebep);
      if (sebep) lines.push({ text: sebep, align: 'center', bold: true });
    }
    lines.push({
      text: isNot ? masa : 'MASA: ' + masa.toUpperCase(),
      align: 'center',
      bold: true,
      double: true,
    });
    lines.push({ sep: '=' });
  } else {
    lines.push({ sep: '-' });
  }

  if (mutfakMod) {
    const garson = garsonLabel(payload);
    if (garson) lines.push({ text: 'GARSON: ' + garson, align: 'center', bold: true });
  }

  if (Array.isArray(payload.satirlar)) {
    let first = true;
    for (const it of payload.satirlar) {
      if (!it || typeof it !== 'object') continue;
      if (!first) lines.push({ sep: '-' });
      first = false;
      if (mutfakMod) {
        const ad = s(it.ad || it.urun_adi).replace(/^\s*(?:İADE|IADE)\s*[:.\-–—]?\s*/i, '');
        if (ad) lines.push({ text: ad, bold: true });
        const vary = s(it.varyasyon_ozet || it.varyasyon);
        if (vary) lines.push({ text: vary, align: 'center', bold: true });
        const ops = s(it.opsiyonlar || it.not || it.kalem_notu);
        if (ops) lines.push({ text: 'NOT: ' + ops, emph: true });
        if (it.adet != null && it.adet !== '') {
          lines.push({ text: 'X ' + it.adet, align: 'center', bold: true, double: true });
        }
      } else {
        const adet = it.adet != null && it.adet !== '' ? String(it.adet) : '';
        const tutar = it.tutar != null && it.tutar !== '' ? String(it.tutar) : '';
        if (s(it.ad)) {
          const right = [adet ? 'x' + adet : '', tutar].filter(Boolean).join(' ');
          lines.push({ text: s(it.ad) + (right ? '  ' + right : ''), bold: true });
        }
        const vary = s(it.varyasyon_ozet || it.varyasyon);
        if (vary) lines.push({ text: vary, bold: true });
        const ops = s(it.opsiyonlar || it.not || it.kalem_notu);
        if (ops) lines.push({ text: 'NOT: ' + ops, emph: true });
      }
    }
  }

  if (!mutfakMod) {
    lines.push({ sep: '=' });
    for (const [label, key, big] of [
      ['Ara', 'ara_toplam', false],
      ['Servis', 'servis', false],
      ['Bahsis', 'bahsis', false],
      ['Indirim', 'indirim', false],
      ['TOPLAM', 'toplam', true],
    ]) {
      if (key === 'bahsis' && !(Number(payload[key]) > 0.009)) continue;
      if (payload[key] !== null && payload[key] !== undefined && payload[key] !== '') {
        lines.push({
          text: label + ': ' + payload[key],
          align: 'right',
          bold: !!big,
          double: !!big,
        });
      }
    }
  } else {
    lines.push({ sep: '=' });
  }
  return lines;
}

function linesPaketReceipt(payload) {
  const { flattenPaketReceiptPayload } = require('../lan/fis-sablon');
  const p = flattenPaketReceiptPayload(payload && typeof payload === 'object' ? payload : {});
  const lines = [{ text: 'PAKET', align: 'center', bold: true, double: true }, { sep: '=' }];
  const isletme = s(p.isletme || p.isletme_adi);
  if (isletme) lines.push({ text: isletme, bold: true });
  if (s(p.musteri)) lines.push({ text: s(p.musteri), bold: true });
  if (s(p.telefon)) lines.push('Tel: ' + s(p.telefon));
  if (s(p.adres)) lines.push(s(p.adres));
  if (s(p.odeme_yontemi)) lines.push(s(p.odeme_yontemi));
  const sip = p.siparis;
  if (!s(p.musteri) && sip && typeof sip === 'object') {
    for (const k of ['isletme_adi', 'id', 'ad_soyad', 'telefon', 'tam_adres', 'mahalle', 'adres_tarifi']) {
      const v = s(sip[k]);
      if (v) lines.push(k === 'isletme_adi' || k === 'ad_soyad' ? { text: v, bold: true } : v);
    }
  }
  lines.push({ sep: '-' });
  const kalemler = Array.isArray(p.satirlar) && p.satirlar.length ? p.satirlar : p.urunler;
  if (Array.isArray(kalemler)) {
    for (const u of kalemler) {
      if (!u || typeof u !== 'object') continue;
      const name = s(u.urun_adi || u.urun_ad || u.ad);
      if (name) lines.push({ text: `${name} x ${u.adet || u.miktar || ''}`, bold: true });
    }
  }
  lines.push({ sep: '=' });
  return lines;
}

function printJobToEscpos(job, paperChars = 42) {
  if (!job || typeof job !== 'object') return null;
  if (parseInt(job.v || 0, 10) !== 1) return null;
  const kind = s(job.kind);
  const payload = typeof job.payload === 'object' && job.payload ? job.payload : {};
  let body;
  if (kind === 'mutfak_line') body = linesMutfakLine(payload);
  else if (kind === 'mutfak_self_servis') body = linesSelfServis(payload);
  else if (kind === 'masa_adisyon') body = linesMasaAdisyon(payload);
  else if (kind === 'paket_receipt') body = linesPaketReceipt(payload);
  else return null;
  if (!body || !body.length) return null;
  return encodeLines(body, paperChars);
}

function metinToEscposWrapped(metin, paperChars) {
  let lines = s(metin)
    .split(/\r?\n/)
    .map((ln) => ln.replace(/\s+$/, ''));
  if (!lines.length) lines = ['(bos)'];
  return encodeLines(lines, paperChars);
}

/**
 * ESC/POS binary → okunabilir düz metin (önizleme / PDF sanal yazıcı).
 */
function escposBufferToPlainText(buf) {
  if (!buf || !buf.length) return '';
  const bytes = Buffer.from(buf);
  const textBytes = [];
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b === 0x1b && i + 1 < bytes.length) {
      const cmd = bytes[i + 1];
      if (cmd === 0x40) {
        i += 2;
        continue;
      }
      if (cmd === 0x74 || cmd === 0x61 || cmd === 0x45) {
        i += 3;
        continue;
      }
      if (cmd === 0x21) {
        i += 3;
        continue;
      }
      if (cmd === 0x64) {
        i += 3;
        continue;
      }
      i += 2;
      continue;
    }
    if (b === 0x1d && i + 1 < bytes.length) {
      i += 3;
      continue;
    }
    if (b === 0x0a || b === 0x0d || (b >= 0x20 && b !== 0x1b && b !== 0x1d)) {
      textBytes.push(b);
    }
    i += 1;
  }
  let text;
  try {
    text = iconv.decode(Buffer.from(textBytes), 'cp857');
  } catch (_) {
    text = Buffer.from(textBytes).toString('latin1');
  }
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isVirtualDocumentPrinter(name) {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  if (!n) return false;
  if (
    n.includes('print to pdf') ||
    n.includes('microsoft pdf') ||
    n.includes('microsoft xps') ||
    n.includes('xps document') ||
    n.includes('onenote') ||
    n.includes('fax') ||
    n.includes('send to onenote') ||
    n.includes('adobe pdf') ||
    n.includes('foxit') ||
    n.includes('pdf creator') ||
    n.includes('bullzip') ||
    n.includes('cutepdf') ||
    n.includes('dopdf') ||
    n.includes('master pdf') ||
    n.includes('pdf editor') ||
    n.includes('pdfelement') ||
    n.includes('nitro pdf') ||
    n.includes('document writer') ||
    n.includes('documentwriter') ||
    n.includes('virtual pdf') ||
    n.includes('pdf printer') ||
    n.includes('pdf yazici') ||
    n.includes('pdf yazıcı')
  ) {
    return true;
  }
  if (/\bpdf\b/.test(n) && !/(thermal|termal|pos|escpos|star|epson|bixolon|xprinter|citizen)/.test(n)) {
    return true;
  }
  return false;
}

module.exports = {
  printJobToEscpos,
  metinToEscposWrapped,
  escposBufferToPlainText,
  isVirtualDocumentPrinter,
  encodeLines,
};
