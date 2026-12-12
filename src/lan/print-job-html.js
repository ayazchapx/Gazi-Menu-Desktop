'use strict';

const {
  loadSablon,
  loadStore,
  renderBlocksInner,
  tipFromPayload,
  resolveTipSablon,
  garsonFromPayload,
  flattenPaketReceiptPayload,
} = require('./fis-sablon');

/** Panel fis-sablonlari görsel önizleme ile aynı varsayılan CSS (mono 12px, 72mm). */
const FIS_CSS =
  '<style>'
  + '.fis-wrap{font-family:monospace;font-size:12px;color:#000;background:#fff;width:72mm;max-width:72mm;padding:8px 10px;box-sizing:border-box;line-height:1.55;}'
  + '.fis-wrap .fh{text-align:center;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:8px;}'
  + '.fis-wrap .fis-biz{display:block;font-size:16px;font-weight:900;letter-spacing:.8px;text-transform:uppercase;}'
  + '.fis-wrap .fis-sub{display:block;font-size:10px;color:#444;margin-top:2px;}'
  + '.fis-wrap .fis-badge{display:inline-block;border:2px solid #000;font-weight:700;font-size:12px;padding:2px 10px;margin-top:5px;letter-spacing:.5px;}'
  + '.fis-wrap .fis-lbl{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.5px;font-weight:700;color:#333;margin:6px 0 2px;}'
  + '.fis-wrap .fis-val{display:block;font-size:16px;font-weight:900;text-align:center;}'
  + '.fis-wrap hr{border:none;border-top:1px dashed #000;margin:6px 0;}'
  + '.fis-wrap table.ft{width:100%;border-collapse:collapse;margin:6px 0;}'
  + '.fis-wrap table.ft thead tr{border-bottom:1px solid #000;}'
  + '.fis-wrap table.ft th{font-size:inherit;text-transform:uppercase;padding:4px 3px;letter-spacing:.3px;text-align:left;}'
  + '.fis-wrap table.ft th.c,.fis-wrap table.ft td.c{text-align:center;width:28px;padding:4px 2px;}'
  + '.fis-wrap table.ft th.r,.fis-wrap table.ft td.r{text-align:right;white-space:nowrap;}'
  + '.fis-wrap table.ft td{padding:5px 3px;font-size:inherit;font-weight:600;vertical-align:top;}'
  + '.fis-wrap .gm-fis-line{display:block;}'
  + '.fis-wrap .gm-fs-lg{font-size:1.35em;}'
  + '.fis-wrap .gm-fs-xl{font-size:1.7em;font-weight:900;}'
  + '.fis-wrap table.ft tbody tr:last-child td{border-bottom:1px dashed #000;}'
  + '.fis-wrap .fs-blok{margin-top:4px;}'
  + '.fis-wrap table.fs-sum{width:100%;border-collapse:collapse;margin:8px 0 2px;table-layout:fixed;}'
  + '.fis-wrap table.fs-sum td{padding:4px 2px;font-size:13px;vertical-align:top;}'
  + '.fis-wrap table.fs-sum td.lbl{text-align:left;width:58%;}'
  + '.fis-wrap table.fs-sum td.val{text-align:right;width:42%;white-space:nowrap;font-weight:700;}'
  + '.fis-wrap table.fs-sum tr.total td{font-size:18px;font-weight:900;border-top:2px solid #000;padding-top:6px;}'
  + '.fis-wrap .fis-mutfak-urun{font-weight:700;font-size:1em;}'
  + '.fis-wrap .fis-mutfak-adet{text-align:center;font-size:1.6em;font-weight:900;letter-spacing:2px;}'
  + '.fis-wrap .fis-footer{text-align:center;border-top:1px dashed #000;padding-top:10px;margin-top:10px;}'
  + '.fis-wrap .fis-brand{display:inline-block;text-align:left;line-height:1.05;}'
  + '.fis-wrap .fis-marka{display:block;font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:900;'
  + 'letter-spacing:-0.4px;color:#000;text-transform:lowercase;line-height:1;}'
  + '.fis-wrap .fis-marka-by{display:block;font-family:Arial,Helvetica,sans-serif;font-size:10px;font-weight:400;'
  + 'letter-spacing:0.3px;color:#000;text-align:right;margin-top:2px;line-height:1.1;}'
  + '</style>';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(n) {
  const v = parseFloat(n);
  if (!Number.isFinite(v)) return '0,00';
  return v.toFixed(2).replace('.', ',');
}

function footerHtml() {
  return (
    '<div class="fis-footer">'
    + '<div class="fis-brand">'
    + '<div class="fis-marka">gazimenü</div>'
    + '<div class="fis-marka-by">by gazidijital</div>'
    + '</div>'
    + '</div>'
  );
}

function wrapFisPrintPage(bodyInner, title) {
  const pageCss =
    '@page{margin:0;size:80mm auto;}'
    + 'body{margin:0;padding:4px;background:#fff;}'
    + '.fis-wrap{width:72mm!important;max-width:72mm!important;margin:0;padding:6px 8px;box-sizing:border-box;}'
    + '@media print{body{margin:0;padding:0;}.fis-wrap{page-break-inside:avoid;}}';
  return (
    '<!DOCTYPE html><html lang="tr"><head>'
    + '<meta charset="UTF-8">'
    + '<title>' + esc(title || 'Fiş') + '</title>'
    + '<style>' + pageCss + '</style>'
    + '</head><body>'
    + FIS_CSS
    + '<div class="fis-wrap">'
    + bodyInner
    + '</div></body></html>'
  );
}

function peelIadeFromMasa(masa) {
  let s = String(masa || '').trim();
  let sebep = '';
  const m = s.match(/^(.*?)\s*[—\-–]\s*(?:İADE|IADE)(?:\s*\(([^)]*)\))?\s*$/i);
  if (m) {
    s = String(m[1] || '').trim();
    sebep = String(m[2] || '').trim();
  } else {
    s = s.replace(/\s*(?:İADE|IADE)\s*$/i, '').trim();
  }
  return { masa: s, sebep };
}

function satirIadeMi(sl) {
  if (!sl || typeof sl !== 'object') return false;
  if (sl.iade === true || sl.iade === 1 || sl.iade === '1') return true;
  const ad = String(sl.ad || sl.urun_adi || sl.nargile_adi || '');
  return /^(?:İADE|IADE)\b/i.test(ad.trim());
}

function payloadIadeMi(p) {
  if (!p || typeof p !== 'object') return false;
  const tip = String(p.tip || '').toLowerCase();
  if (tip === 'iade' || p.iade === true || p.iade === 1 || p.iade === '1') return true;
  const masa = String(p.masa || p.masa_adi || '');
  if (/(?:İADE|IADE)/i.test(masa)) return true;
  const satirlar = Array.isArray(p.satirlar) ? p.satirlar : [];
  return satirlar.some(satirIadeMi);
}

function temizIadeUrunAdi(ad) {
  return String(ad || '')
    .replace(/^\s*(?:İADE|IADE)\s*[:.\-–—]?\s*/i, '')
    .trim();
}

/**
 * Web kuyruğu / PHP html-escpos yok: ürün verisi + masaüstü şablon.
 * İade: mutfak şablonu, fiyat yok, İADE rozeti.
 */
function normalizePrintJobForLocalSablon(job) {
  if (!job || typeof job !== 'object') return job;
  const out = { ...job };
  const pj = out.print_job && typeof out.print_job === 'object' ? { ...out.print_job } : null;
  if (!pj) return out;
  const pl = pj.payload && typeof pj.payload === 'object' ? { ...pj.payload } : {};
  const iade = payloadIadeMi(pl);
  if (iade) {
    const peeled = peelIadeFromMasa(pl.masa || pl.masa_adi || '');
    pl.tip = 'iade';
    pl.iade = true;
    pl.gizle_fiyat = 1;
    pl.ara_toplam = 0;
    pl.servis = 0;
    pl.bahsis = 0;
    pl.indirim = 0;
    pl.toplam = 0;
    pl.masa = peeled.masa || String(pl.masa || pl.masa_adi || '').trim();
    pl.masa_adi = pl.masa;
    if (peeled.sebep && !pl.iade_sebep) pl.iade_sebep = peeled.sebep;
    pl.satirlar = (Array.isArray(pl.satirlar) ? pl.satirlar : []).map((sl) => {
      if (!sl || typeof sl !== 'object') return sl;
      const next = { ...sl };
      const ad = temizIadeUrunAdi(next.ad || next.urun_adi || next.nargile_adi || 'Ürün');
      next.ad = ad;
      next.urun_adi = ad;
      delete next.tutar;
      next.iade = true;
      return next;
    });
  } else if (String(pj.kind || '') === 'paket_receipt' || String(pl.tip || '').toLowerCase() === 'paket') {
    Object.assign(pl, flattenPaketReceiptPayload(pl));
  } else if (
    String(pl.tip || '').toLowerCase() === 'mutfak' ||
    String(pl.tip || '').toLowerCase() === 'not' ||
    pl.gizle_fiyat === 1 ||
    pl.gizle_fiyat === true ||
    pl.gizle_fiyat === '1'
  ) {
    pl.gizle_fiyat = 1;
    pl.satirlar = (Array.isArray(pl.satirlar) ? pl.satirlar : []).map((sl) => {
      if (!sl || typeof sl !== 'object') return sl;
      const next = { ...sl };
      delete next.tutar;
      return next;
    });
  }
  pj.payload = pl;
  out.print_job = pj;
  out.html = '';
  out.escpos_b64 = '';
  out.metin = '';
  out.pdf_mode = false;
  out.pdf_b64 = '';
  out.prefer_visual = true;
  out.use_raster = true;
  out.native_sablon = true;
  return out;
}

function pickSablonFor(payload, kind, sablonOpt) {
  const tip = tipFromPayload(payload, kind);
  let sablon = resolveTipSablon(sablonOpt, tip);
  if (!sablon || !Array.isArray(sablon.blocks) || !sablon.blocks.length) {
    const fromDisk = loadSablon(undefined, tip) || loadStore();
    sablon = resolveTipSablon(fromDisk, tip) || null;
    if ((!sablon || !Array.isArray(sablon.blocks)) && fromDisk && Array.isArray(fromDisk.blocks)) {
      sablon = fromDisk;
    }
  }
  // Disk/UI yoksa bile tasarımcı varsayılan blokları — eski sabit HTML yoluna düşme
  if (!sablon || !Array.isArray(sablon.blocks) || !sablon.blocks.length) {
    const { defaultBlocksForTip } = require('./fis-sablon');
    sablon = { fis_tipi: tip, blocks: defaultBlocksForTip(tip) };
  }
  const inner = renderBlocksInner(sablon.blocks, payload, { tip, kind });
  if (inner) {
    return wrapFisPrintPage(
      inner,
      tip + ' · ' + String((payload && (payload.masa || payload.masa_adi)) || '-')
    );
  }
  return '';
}

function htmlMasaAdisyon(payload, sablonOpt) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const satirlar = Array.isArray(p.satirlar) ? p.satirlar : [];
  if (!satirlar.length) return '';

  const custom = pickSablonFor(p, 'masa_adisyon', sablonOpt);
  if (custom) return custom;

  const tip = String(p.tip || '').toLowerCase();
  const mutfakMod =
    tip === 'mutfak' ||
    tip === 'not' ||
    tip === 'iade' ||
    p.iade === true ||
    p.iade === 1 ||
    p.gizle_fiyat === 1 ||
    p.gizle_fiyat === true ||
    p.gizle_fiyat === '1';

  const masa = esc(p.masa || '-');
  const isletme = esc(p.isletme || '');
  const tarih = esc(p.tarih || '');
  const garson = esc(garsonFromPayload(p));
  const head =
    '<div class="fh">'
    + (isletme ? '<span class="fis-biz">' + isletme + '</span>' : '')
    + (tarih ? '<span class="fis-sub">' + tarih + '</span>' : '')
    + '<span class="fis-badge">MASA: ' + masa + '</span>'
    + (garson ? '<span class="fis-sub">GARSON: ' + garson + '</span>' : '')
    + '</div>';

  if (mutfakMod) {
    let items = '';
    satirlar.forEach(function (sl, i) {
      if (!sl || typeof sl !== 'object') return;
      const ad = esc(sl.ad || sl.urun_adi || sl.nargile_adi || 'Ürün');
      const adet = parseFloat(sl.adet) || 1;
      if (adet <= 0) return;
      const vary = String(sl.varyasyon_ozet || sl.varyasyon || '').trim();
      const ops = String(sl.opsiyonlar || sl.not || sl.kalem_notu || '').trim();
      if (i > 0) items += '<hr>';
      items +=
        '<div class="fis-mutfak-urun" style="font-weight:700;">' + ad + '</div>'
        + (vary
          ? '<div class="fis-mutfak-vary" style="font-size:1.05em;font-weight:800;margin-top:4px;text-align:center;">'
            + esc(vary)
            + '</div>'
          : '')
        + (ops
          ? '<div class="fis-mutfak-ops" style="font-size:1.15em;font-weight:900;margin-top:4px;">*** NOT: '
            + esc(ops)
            + ' ***</div>'
          : '')
        + '<div class="fis-mutfak-adet">× ' + adet + '</div>';
    });
    if (!items) return '';
    return wrapFisPrintPage(head + items + footerHtml(), 'Mutfak · ' + String(p.masa || '-'));
  }

  let rows = '';
  satirlar.forEach(function (sl) {
    if (!sl || typeof sl !== 'object') return;
    const ad = esc(sl.ad || sl.urun_adi || sl.nargile_adi || 'Ürün');
    const adet = parseFloat(sl.adet) || 1;
    if (adet <= 0) return;
    const tutar = fmtMoney(sl.tutar != null ? sl.tutar : 0);
    const vary = String(sl.varyasyon_ozet || sl.varyasyon || '').trim();
    const ops = String(sl.opsiyonlar || sl.not || sl.kalem_notu || '').trim();
    let extraHtml = '';
    if (vary) {
      extraHtml +=
        '<br><span style="font-size:1.05em;font-weight:800;color:#000;">' + esc(vary) + '</span>';
    }
    if (ops) {
      extraHtml +=
        '<br><span style="font-size:1.1em;font-weight:900;color:#000;">*** NOT: ' + esc(ops) + ' ***</span>';
    }
    rows +=
      '<tr><td class="c" style="font-size:1.15em;font-weight:800;">' + adet + '</td>'
      + '<td style="font-size:1.08em;font-weight:700;">' + ad + extraHtml + '</td>'
      + '<td class="r" style="font-size:1.12em;font-weight:800;">' + tutar + ' ₺</td></tr>';
  });
  if (!rows) return '';

  const bahsisAmt = Number(p.bahsis) || 0;
  let sum =
    '<table class="fs-sum"><tbody>'
    + '<tr><td class="lbl">Ara Toplam</td><td class="val">' + fmtMoney(p.ara_toplam) + ' ₺</td></tr>'
    + '<tr><td class="lbl">Servis (+)</td><td class="val">' + fmtMoney(p.servis) + ' ₺</td></tr>'
    + (bahsisAmt > 0.009
      ? '<tr><td class="lbl">Bahşiş (+)</td><td class="val">' + fmtMoney(p.bahsis) + ' ₺</td></tr>'
      : '')
    + '<tr><td class="lbl">İndirim (−)</td><td class="val">' + fmtMoney(p.indirim) + ' ₺</td></tr>'
    + '<tr class="total"><td class="lbl">TOPLAM TUTAR</td><td class="val">' + fmtMoney(p.toplam != null ? p.toplam : p.ara_toplam) + ' ₺</td></tr>'
    + '</tbody></table>';

  const body =
    head
    + '<table class="ft"><thead><tr><th class="c">AD</th><th>ÜRÜN</th><th class="r">FİYAT</th></tr></thead><tbody>'
    + rows
    + '</tbody></table>'
    + '<div class="fs-blok">' + sum + '</div>'
    + '<div style="height:12px;line-height:12px;font-size:1px;color:#000;">.</div>'
    + footerHtml();

  return wrapFisPrintPage(body, 'Adisyon · ' + String(p.masa || '-'));
}

function htmlMutfakLine(payload, sablonOpt) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const urun = esc(p.urun_adi || p.ad || 'Ürün');
  const adet = parseInt(p.adet, 10) || 0;
  if (!urun || adet < 1) return '';

  const custom = pickSablonFor(p, 'mutfak_line', sablonOpt);
  if (custom) return custom;

  const isletme = esc(p.isletme_adi || p.isletme || '');
  const tarih = esc(p.tarih || '');
  const masa = esc(p.masa_adi || p.masa || '-');
  const garson = esc(garsonFromPayload(p));
  const not = String(p.not || p.kalem_notu || p.opsiyonlar || '').trim();
  const vary = String(p.varyasyon_ozet || '').trim();

  const body =
    '<div class="fh">'
    + (isletme ? '<span class="fis-biz">' + isletme + '</span>' : '')
    + (tarih ? '<span class="fis-sub">' + tarih + '</span>' : '')
    + '<span class="fis-badge">MASA: ' + masa + '</span>'
    + (garson ? '<span class="fis-sub">GARSON: ' + garson + '</span>' : '')
    + '</div>'
    + '<div class="fis-lbl">Sipariş edilen</div>'
    + '<span class="fis-val">' + urun + '</span>'
    + (vary ? '<div class="fis-sub" style="text-align:center;margin-top:4px;">' + esc(vary) + '</div>' : '')
    + (not ? '<div class="fis-mutfak-ops" style="text-align:center;margin-top:6px;font-size:1.2em;font-weight:900;">*** NOT: ' + esc(not) + ' ***</div>' : '')
    + '<hr>'
    + '<div class="fis-mutfak-adet">× ' + adet + '</div>'
    + footerHtml();

  return wrapFisPrintPage(body, 'Mutfak · ' + String(p.masa_adi || p.masa || 'Masa'));
}

function htmlMutfakSelfServis(payload, sablonOpt) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const satirlar = Array.isArray(p.satirlar) ? p.satirlar : [];
  if (!satirlar.length) return '';

  const custom = pickSablonFor(p, 'mutfak', sablonOpt);
  if (custom) return custom;

  let items = '';
  satirlar.forEach(function (sl, i) {
    if (!sl || typeof sl !== 'object') return;
    const ad = esc(sl.ad || 'Ürün');
    const adet = parseInt(sl.adet, 10) || 0;
    if (adet < 1) return;
    if (i > 0) items += '<hr>';
    items +=
      '<div class="fis-mutfak-urun">' + ad + '</div>'
      + '<div class="fis-mutfak-adet">× ' + adet + '</div>';
  });
  if (!items) return '';

  const body =
    '<div class="fh">'
    + '<span class="fis-biz">' + esc(p.isletme || p.isletme_adi || '') + '</span>'
    + '<span class="fis-sub">' + esc(p.tarih || '') + '</span>'
    + (garsonFromPayload(p) ? '<span class="fis-sub">GARSON: ' + esc(garsonFromPayload(p)) + '</span>' : '')
    + '</div>'
    + items
    + footerHtml();

  return wrapFisPrintPage(body, 'Mutfak · Self');
}

/**
 * Sunucu HTML yoksa PrintJob v1 → panel görsel önizleme HTML (72mm).
 */
function htmlFromPrintJob(printJob, sablonOpt) {
  if (!printJob || typeof printJob !== 'object') return '';
  if (parseInt(printJob.v, 10) !== 1) return '';
  const kind = String(printJob.kind || '');
  const payload = printJob.payload && typeof printJob.payload === 'object' ? printJob.payload : {};
  const sablon =
    sablonOpt ||
    (printJob.sablon && typeof printJob.sablon === 'object' ? printJob.sablon : null) ||
    (payload.sablon && typeof payload.sablon === 'object' ? payload.sablon : null);
  if (kind === 'masa_adisyon') return htmlMasaAdisyon(payload, sablon);
  if (kind === 'mutfak_line') return htmlMutfakLine(payload, sablon);
  if (kind === 'mutfak_self_servis') return htmlMutfakSelfServis(payload, sablon);
  if (kind === 'paket_receipt') {
    const custom = pickSablonFor(flattenPaketReceiptPayload(payload), 'paket', sablon);
    if (custom) return custom;
  }
  return '';
}

/**
 * İş için yazdırılabilir tam HTML sayfası.
 * PrintJob varsa sunucu HTML yok sayılır — masaüstü fiş şablonu.
 */
function resolveVisualHtml(job) {
  const jobSablon =
    job.sablon && typeof job.sablon === 'object'
      ? job.sablon
      : job.print_job && job.print_job.sablon && typeof job.print_job.sablon === 'object'
        ? job.print_job.sablon
        : null;
  if (job.print_job) {
    const builtLocal = htmlFromPrintJob(job.print_job, jobSablon);
    if (builtLocal) return builtLocal;
  }
  const raw = typeof job.html === 'string' ? job.html.trim() : '';
  if (raw.length > 40 && !/^[\s]*\{/.test(raw)) return raw;
  return '';
}

module.exports = {
  resolveVisualHtml,
  htmlFromPrintJob,
  wrapFisPrintPage,
  normalizePrintJobForLocalSablon,
  payloadIadeMi,
};
