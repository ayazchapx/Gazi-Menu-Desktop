'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const { sendRaw, parseHostPort } = require('../agent/transport-tcp');
const {
  printRawWindows,
  printTextWindows,
  resolveWin32PrinterName,
  listWindowsPrinters,
} = require('../agent/transport-win32');
const {
  printJobToEscpos,
  metinToEscposWrapped,
  escposBufferToPlainText,
  isVirtualDocumentPrinter,
} = require('../agent/render-escpos');
const { printHtmlWindows, htmlToPdfBuffer } = require('../agent/transport-html');
const { printPdfWindows } = require('../agent/transport-pdf');
const { resolveVisualHtml, normalizePrintJobForLocalSablon } = require('./print-job-html');
const { htmlToEscposRaster, rasterCacheGet, warmRasterWindow } = require('../agent/html-to-escpos-raster');
const { parseHtmlToEscpos } = require('../agent/html-to-escpos-parser');

function ensureEscposCp857Init(payload) {
  if (!payload || !payload.length) return payload;
  const head = payload.slice(0, 96);
  if (head.includes(Buffer.from([0x1b, 0x74, 0x0d]))) return payload;
  if (payload[0] === 0x1b && payload[1] === 0x40) {
    return Buffer.concat([Buffer.from([0x1b, 0x40, 0x1b, 0x74, 0x0d]), payload.slice(2)]);
  }
  return Buffer.concat([Buffer.from([0x1b, 0x40, 0x1b, 0x74, 0x0d]), payload]);
}

function jobPdfMode(job) {
  return (
    job.pdf_mode === true ||
    job.pdf_mode === 1 ||
    job.pdf_mode === '1' ||
    (typeof job.pdf_b64 === 'string' && job.pdf_b64.trim() !== '')
  );
}

function jobHasServerEscpos(job) {
  if (typeof job.escpos_b64 === 'string' && job.escpos_b64.trim()) {
    if (!escposB64LooksLikeTemplateJson(job.escpos_b64)) return true;
  }
  const metin = typeof job.metin === 'string' ? job.metin : '';
  return metin.length > 0 && metin.charCodeAt(0) === 0x1b && !looksLikeFisTemplateJson(metin);
}

function looksLikeFisTemplateJson(raw) {
  const t = String(raw || '').trim();
  if (!t || t.charAt(0) !== '{') return false;
  if (t.charCodeAt(0) === 0x1b) return false;
  return /"mode"\s*:|"blocks"\s*:|"updated_at"\s*:|gorsel_v2|görsel_v2|gorse_v2|görse_v2/i.test(t);
}

function escposB64LooksLikeTemplateJson(b64) {
  const raw = String(b64 || '').trim();
  if (!raw) return false;
  try {
    const buf = Buffer.from(raw, 'base64');
    if (!buf.length) return false;
    const s = buf.toString('latin1');
    return /gorsel_v2|görsel_v2|gorse_v2|görse_v2|"mode"\s*:/.test(s) && /"html"\s*:|"blocks"\s*:/.test(s);
  } catch (_) {
    return false;
  }
}

function printableHtmlFromJob(job) {
  const html = String((job && job.html) || '').trim();
  if (html.length > 40 && /<[a-z!/]/i.test(html) && !looksLikeFisTemplateJson(html)) {
    return html;
  }
  const metin = String((job && job.metin) || '').trim();
  if (looksLikeFisTemplateJson(metin)) {
    try {
      const o = JSON.parse(metin);
      const inner = String((o && o.html) || '').trim();
      if (inner.length > 40 && /<[a-z!/]/i.test(inner)) return inner;
    } catch (_) {
      /* ignore */
    }
  }
  return '';
}

/**
 * Hesap / mutfak: sunucu escpos varsa RAW şablon.
 * Termal yazıcıda HTML GDI genelde düz/boş düşer → tasarimli ESC/POS RAW kullan.
 * Ofis/PDF yazıcıda HTML görsel şablon.
 */
function jobPreferVisualSablon(job) {
  if (!job || typeof job !== 'object') return false;
  if (job.prefer_visual === true || job.prefer_visual === 1 || job.prefer_visual === '1') {
    return true;
  }
  if (job.print_job && typeof job.print_job === 'object' && job.print_job.kind) {
    return true;
  }
  if (jobHasServerEscpos(job)) return false;
  const html = printableHtmlFromJob(job);
  if (html.length > 40) return true;
  return false;
}

function buildPayloadFromJob(job) {
  const paper = parseInt(job.paper_chars || 42, 10) || 42;
  if (typeof job.escpos_b64 === 'string' && job.escpos_b64.trim() && !escposB64LooksLikeTemplateJson(job.escpos_b64)) {
    return ensureEscposCp857Init(Buffer.from(job.escpos_b64.trim(), 'base64'));
  }
  const metin = typeof job.metin === 'string' ? job.metin : '';
  if (metin.trim() && !looksLikeFisTemplateJson(metin)) {
    const raw = Buffer.from(metin, 'latin1');
    if (raw[0] === 0x1b) {
      return ensureEscposCp857Init(raw);
    }
  }
  if (job.print_job && typeof job.print_job === 'object') {
    const b = printJobToEscpos(job.print_job, paper);
    if (b && b.length) return ensureEscposCp857Init(b);
  }
  if (metin.trim() && !looksLikeFisTemplateJson(metin)) {
    return ensureEscposCp857Init(metinToEscposWrapped(metin, paper));
  }
  return Buffer.alloc(0);
}

/**
 * Görsel şablon: sunucu pdf_b64 veya HTML → PDF → yazdır → sil.
 */
async function printJobLocalPdf(job, winName, htmlOverride) {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'pdf_yalnizca_windows', transport: 'pdf_failed' };
  }

  let pdfPath = '';
  const tmpPaths = [];
  try {
    const b64 = typeof job.pdf_b64 === 'string' ? job.pdf_b64.trim() : '';
    const html = htmlOverride || resolveVisualHtml(job);
    if (b64) {
      pdfPath = path.join(os.tmpdir(), `gm_yerel_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`);
      fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));
      tmpPaths.push(pdfPath);
    } else if (html) {
      const pdfBuf = await htmlToPdfBuffer(html);
      if (!pdfBuf || !pdfBuf.length) {
        return { ok: false, error: 'pdf_olusturulamadi', transport: 'pdf_failed' };
      }
      pdfPath = path.join(os.tmpdir(), `gm_yerel_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`);
      fs.writeFileSync(pdfPath, pdfBuf);
      tmpPaths.push(pdfPath);
    } else {
      return null;
    }

    const [ok, det] = await printPdfWindows(pdfPath, winName);
    if (!ok) {
      return {
        ok: false,
        error: String((det && det.error) || 'pdf_yazdirma_basarisiz'),
        transport: String((det && det.final_transport) || 'pdf_failed'),
        printer: winName || '(default)',
      };
    }
    return {
      ok: true,
      transport: String((det && det.pdf_print_method) || det.final_transport || 'pdf'),
      printer: winName || '(default)',
      bytes: fs.statSync(pdfPath).size,
      pdf_print_method: det.pdf_print_method,
    };
  } catch (e) {
    return { ok: false, error: String(e.message || e), transport: 'pdf_failed' };
  } finally {
    for (const p of tmpPaths) {
      try {
        fs.unlinkSync(p);
      } catch (_) {
        /* ignore */
      }
    }
  }
}

function looksLikeIpv4(host) {
  const h = String(host || '').trim();
  if (!h || h === '0.0.0.0' || h === '127.0.0.1') return false;
  const parts = h.split('.');
  if (parts.length !== 4) return false;
  return parts.every((n) => /^\d{1,3}$/.test(n) && Number(n) >= 0 && Number(n) <= 255);
}

function looksLikeIp(host) {
  const h = String(host || '').trim();
  if (!h) return false;
  if (/^0\.0\.0\.0$/.test(h) || /^127\.0\.0\.1$/.test(h)) return false;
  return true;
}

function jobPlainText(job, escposBuf) {
  const metin = typeof job.metin === 'string' ? job.metin.trim() : '';
  if (metin && metin.charCodeAt(0) !== 0x1b) return metin;
  const fromEsc = escposBufferToPlainText(escposBuf);
  if (fromEsc) return fromEsc;
  if (job.print_job && typeof job.print_job === 'object') {
    try {
      const b = printJobToEscpos(job.print_job, parseInt(job.paper_chars || 42, 10) || 42);
      return escposBufferToPlainText(b) || '';
    } catch (_) {
      return '';
    }
  }
  return '';
}

function sanitizePrintError(err, printerName) {
  const raw = String((err && err.message) || err || 'yazdırılamadı');
  const lower = raw.toLowerCase();
  const pr = String(printerName || '').trim() || 'varsayılan';
  if (isVirtualDocumentPrinter(pr)) {
    return `${pr} PDF/sanal yazıcıdır — termal (ESC/POS) yerine metin/HTML basıldı`;
  }
  if (lower.includes('powershell') || lower.includes('add-type') || raw.length > 180) {
    if (/\bpdf\b/.test(pr.toLowerCase()) || isVirtualDocumentPrinter(pr)) {
      return `${pr} RAW desteklemez — panelden termal yazıcı seçin veya PDF için sanal mod kullanın`;
    }
    return `RAW yazdırma başarısız (${pr}) — yazıcı adını veya IP'yi kontrol edin`;
  }
  return raw.length > 220 ? raw.slice(0, 220) + '…' : raw;
}

function looksLikeThermalPosPrinter(name) {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  if (!n || isVirtualDocumentPrinter(n)) return false;
  // Ofis mürekkep/lazer — ESC/POS şablon + CP857 buraya basılınca düz metin/TR bozuk çıkar
  if (
    /epson\s*l\d|l3360|l1210|m2070|laserjet|officejet|deskjet|inkjet|samsung|brother|canon|hp\s/.test(
      n
    )
  ) {
    return false;
  }
  return (
    /(?:^|[^a-z])pos(?:[^a-z]|$)|mp-?pos|xp-?\d|xprinter|bixolon|citizen|thermal|termal|escpos|receipt|fi[sş]|tsp\d/.test(
      n
    ) || /\b80\b/.test(n)
  );
}

async function resolveEffectiveWinPrinter(winName) {
  let name = String(winName || '').trim();
  let resolved = false;
  if (name) {
    try {
      name = await resolveWin32PrinterName(name);
      resolved = true;
    } catch (_) {
      /* keep */
    }
    return { name, resolved };
  }
  if (process.platform !== 'win32') return { name: '', resolved: false };
  try {
    const list = await listWindowsPrinters();
    const thermal = list.find((p) => looksLikeThermalPosPrinter(p && p.name));
    if (thermal && thermal.name) {
      return { name: String(thermal.name), resolved: true };
    }
    const def = list.find((p) => p.default) || list[0];
    if (def && def.name) return { name: String(def.name), resolved: true };
  } catch (_) {
    /* ignore */
  }
  return { name: '', resolved: false };
}

async function printVirtualDocument(job, winName, winResolved, payload, html) {
  if (html) {
    try {
      await printHtmlWindows(winName, html, { alreadyResolved: winResolved });
      return {
        ok: true,
        transport: 'win32_html',
        printer: winName || '(default)',
        bytes: Buffer.byteLength(html, 'utf8'),
      };
    } catch (_) {
      /* GDI metin */
    }
  }
  const text = jobPlainText(job, payload);
  if (!text.trim()) {
    return { ok: false, error: 'onizleme_metni_bos', transport: 'pdf_preview_failed' };
  }
  await printTextWindows(winName, text, { alreadyResolved: winResolved });
  return {
    ok: true,
    transport: 'win32_gdi_text',
    printer: winName || '(default)',
    bytes: Buffer.byteLength(text, 'utf8'),
  };
}

/**
 * Yazıcı adı config.yaml'dan. IPv4: config yoksa panel işindeki LAN IP (USB kuyruğu aynı).
 */
function applyConfigPrintTarget(job, cfg) {
  const out = job && typeof job === 'object' ? { ...job } : {};
  const jobIp = String(out.yazici_ip || '').trim();
  const jobPort = parseInt(out.yazici_port, 10);
  delete out.yazici_ip;
  delete out.yazici_port;
  delete out.yazici_adi;
  delete out.win32_printer;
  delete out.transport;
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  const ip = String(c.yazici_ip || '').trim();
  const port = parseInt(c.yazici_port, 10);
  const name = String(c.yazici_adi || c.win32_printer || '').trim();
  const transport = String(c.transport || '').trim();
  if (ip) out.yazici_ip = ip;
  else if (looksLikeIpv4(jobIp)) out.yazici_ip = jobIp;
  if (Number.isFinite(port) && port > 0) out.yazici_port = port;
  else if (out.yazici_ip && Number.isFinite(jobPort) && jobPort > 0) out.yazici_port = jobPort;
  if (name) {
    out.yazici_adi = name;
    out.win32_printer = name;
  }
  if (transport) out.transport = transport;
  return out;
}

/**
 * Yerel yazdırma:
 * - prefer_visual / native şablon → HTML raster (önizleme ile aynı)
 * - Aksi halde hızlı ESC/POS parse veya sunucu escpos_b64
 * - Son çare: sabit print_job ESC/POS
 */
async function printJobLocal(job, cfg = {}) {
  job = applyConfigPrintTarget(job, cfg);
  if (job.print_job && typeof job.print_job === 'object') {
    job = normalizePrintJobForLocalSablon(job);
  }
  const visualHtml = resolveVisualHtml(job);
  const preferVisual = jobPreferVisualSablon(job) || !!visualHtml;
  // Görsel şablon varken sabit printJobToEscpos üretme (yanlış fiş basmasın)
  const payload =
    preferVisual || job.native_sablon === true
      ? Buffer.alloc(0)
      : buildPayloadFromJob(job);
  const transport = String(job.transport || cfg.transport || 'auto').toLowerCase();
  const hinted = String(job.win32_printer || job.yazici_adi || cfg.win32_printer || '').trim();
  const forcePdf = jobPdfMode(job);
  const hasServerEscpos = jobHasServerEscpos(job);
  // Sunucu ESC/POS — native görsel şablon varken kullanma
  const sablonRaw =
    hasServerEscpos && payload.length && !preferVisual && job.native_sablon !== true
      ? payload
      : Buffer.alloc(0);
  // Görsel isteniyorsa ve şablon RAW yoksa düz print_job'u termale sokma
  const thermalPayload =
    sablonRaw.length
      ? sablonRaw
      : preferVisual
        ? Buffer.alloc(0)
        : payload;

  const apiIp = String(job.yazici_ip || '').trim();
  const apiPort = parseInt(job.yazici_port || 9100, 10);
  const [host, port] = parseHostPort(apiIp, apiPort, ['', 0]);
  const timeout = parseFloat(job.tcp_timeout_sec || cfg.tcp_timeout_sec || 1.5);

  const canTcp = ['tcp', 'auto'].includes(transport) && looksLikeIp(host);
  const canWin = ['win32', 'auto'].includes(transport);
  const hasVisual = !!(visualHtml || forcePdf);

  let winName = hinted;
  let winResolved = !!hinted;
  // TCP IP biliniyorsa Win32 yazıcı listesini (PowerShell) önceden çekme — raster+TCP yeter
  const needWinResolve =
    !hinted &&
    !canTcp &&
    (canWin ||
      forcePdf ||
      !!visualHtml ||
      preferVisual ||
      transport === 'win32' ||
      (!canTcp && (thermalPayload.length || payload.length)));
  let winResolvePromise = null;
  if (needWinResolve) {
    winResolvePromise = resolveEffectiveWinPrinter('').then((winPick) => {
      winName = winPick.name;
      winResolved = winPick.resolved;
      return winPick;
    });
  }
  async function ensureWinResolved() {
    if (winResolvePromise) await winResolvePromise;
  }
  // TCP yoksa resolve ile raster'ı paralel başlat (aşağıda)
  const virtualDocEarly = canWin && hinted && isVirtualDocumentPrinter(hinted);
  let isThermal =
    canTcp ||
    looksLikeThermalPosPrinter(winName) ||
    (!virtualDocEarly && !!(thermalPayload.length || payload.length || sablonRaw.length));

  async function tryWin32Raw(buf) {
    if (!buf || !buf.length || !canWin) return null;
    await ensureWinResolved();
    const virtualDoc = isVirtualDocumentPrinter(winName);
    if (virtualDoc) return null;
    if (!(winName || transport === 'win32' || transport === 'auto')) return null;
    try {
      await printRawWindows(winName || '', buf, { alreadyResolved: winResolved });
      return {
        ok: true,
        transport: 'win32',
        printer: winName || '(default)',
        bytes: buf.length,
      };
    } catch (e) {
      return {
        ok: false,
        error: sanitizePrintError(e, winName),
        transport: 'win32_failed',
      };
    }
  }

  async function tryHtmlOrPdf() {
    if (!visualHtml || !canWin) return null;
    await ensureWinResolved();
    const virtualDoc = isVirtualDocumentPrinter(winName);
    // Termal POS: HTML/GDI şablon bozulur / düz metin olur — RAW kullan
    if (isThermal && !virtualDoc) return null;
    if (!virtualDoc) {
      try {
        await printHtmlWindows(winName, visualHtml, {
          alreadyResolved: winResolved,
          renderDelayMs: 8,
        });
        return {
          ok: true,
          transport: 'win32_html',
          printer: winName || '(default)',
          bytes: Buffer.byteLength(visualHtml, 'utf8'),
        };
      } catch (_) {
        /* pdf dene */
      }
    }
    if (process.platform === 'win32') {
      const pdfRes = await printJobLocalPdf(job, winName, visualHtml);
      if (pdfRes && pdfRes.ok) return pdfRes;
    }
    if (virtualDoc) {
      try {
        return await printVirtualDocument(job, winName, winResolved, payload, visualHtml);
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  // 1) Hızlı ESC/POS parse — şablon çerçevesi/puntoyu korumaz; raster asıl yol.
  const preferFaithfulVisual =
    preferVisual ||
    job.use_raster === true ||
    job.use_raster === 1 ||
    job.use_raster === '1' ||
    job.native_sablon === true;
  if (
    visualHtml &&
    !(hinted && isVirtualDocumentPrinter(hinted)) &&
    !preferFaithfulVisual
  ) {
    try {
      const paperChars = parseInt(job.paper_chars || 42, 10) || 42;
      const parsedEscpos = parseHtmlToEscpos(visualHtml, paperChars);
      if (parsedEscpos && parsedEscpos.length > 10) {
        if (canTcp) {
          try {
            await sendRaw(host, port, parsedEscpos, timeout);
            return { ok: true, transport: 'tcp_fast_escpos', host, port, bytes: parsedEscpos.length };
          } catch (e) {
            if (transport === 'tcp') {
              return { ok: false, error: String(e.message || e), transport: 'tcp_failed' };
            }
          }
        }
        await ensureWinResolved();
        const rawRes = await tryWin32Raw(parsedEscpos);
        if (rawRes && rawRes.ok) {
          return { ok: true, transport: 'win32_fast_escpos', printer: winName || '(default)', bytes: parsedEscpos.length };
        }
      }
    } catch (eFast) {
      console.error('[GaziMenu] Fast HTML ESC/POS parse error, falling back to raster:', eFast);
    }
  }

  // 1.1) Raster bitmap — yerel şablon (mutfak / iade / hesap aynı tasarımcı)
  if (visualHtml && !(hinted && isVirtualDocumentPrinter(hinted))) {
    try {
      const cacheKey = String(job.raster_cache_key || job.print_cache_key || '').trim();
      let raster = cacheKey ? rasterCacheGet(cacheKey) : null;
      if (!raster) {
        // Win32 resolve (TCP yoksa) raster ile paralel
        const rasterPromise = htmlToEscposRaster(visualHtml, {
          maxWidthDots: 512,
          // Native şablon: önizleme genişliğinde çiz → 512'ye scale (punto büyük/okunur)
          windowWidth: preferFaithfulVisual ? 340 : 512,
          zoomFactor: 1,
          respectFonts: preferFaithfulVisual,
          nativeSablon: preferFaithfulVisual,
          renderDelayMs: preferFaithfulVisual ? 12 : 8,
          fontWaitMs: preferFaithfulVisual ? 12 : 8,
          cacheKey,
        });
        if (winResolvePromise) {
          await Promise.all([rasterPromise, winResolvePromise]);
        }
        raster = await rasterPromise;
      }
      if (raster && raster.length > 64) {
        console.error(
          '[GaziMenu] print raster',
          preferFaithfulVisual ? 'native_sablon' : 'fallback',
          raster.length,
          'bytes'
        );
        if (canTcp) {
          try {
            await sendRaw(host, port, raster, timeout);
            return { ok: true, transport: 'tcp_raster', host, port, bytes: raster.length };
          } catch (e) {
            if (transport === 'tcp') {
              return { ok: false, error: String(e.message || e), transport: 'tcp_failed' };
            }
            // TCP düştü → Win32 için yazıcı çöz
            if (!winResolvePromise && canWin && !hinted) {
              winResolvePromise = resolveEffectiveWinPrinter('').then((winPick) => {
                winName = winPick.name;
                winResolved = winPick.resolved;
                return winPick;
              });
            }
          }
        }
        const rawR = await tryWin32Raw(raster);
        if (rawR && rawR.ok) {
          return { ok: true, transport: 'win32_raster', printer: winName || '(default)', bytes: raster.length };
        }
      } else {
        console.error('[GaziMenu] raster empty, falling back to ESC/POS parse');
      }
    } catch (eRaster) {
      console.error('[GaziMenu] raster error, falling back to ESC/POS parse', eRaster && (eRaster.message || eRaster));
    }
  }

  // Raster yoksa / boşsa: HTML → ESC/POS (şablon birebir değil ama fiş basılır)
  if (visualHtml && !(hinted && isVirtualDocumentPrinter(hinted))) {
    try {
      const paperChars = parseInt(job.paper_chars || 42, 10) || 42;
      const parsedEscpos = parseHtmlToEscpos(visualHtml, paperChars);
      if (parsedEscpos && parsedEscpos.length > 10) {
        if (canTcp) {
          try {
            await sendRaw(host, port, parsedEscpos, timeout);
            return { ok: true, transport: 'tcp_escpos_fallback', host, port, bytes: parsedEscpos.length };
          } catch (e) {
            if (transport === 'tcp') {
              return { ok: false, error: String(e.message || e), transport: 'tcp_failed' };
            }
          }
        }
        await ensureWinResolved();
        const rawRes = await tryWin32Raw(parsedEscpos);
        if (rawRes && rawRes.ok) {
          return {
            ok: true,
            transport: 'win32_escpos_fallback',
            printer: winName || '(default)',
            bytes: parsedEscpos.length,
          };
        }
      }
    } catch (eFast) {
      console.error('[GaziMenu] ESC/POS parse fallback failed:', eFast);
    }
  }

  await ensureWinResolved();
  const virtualDoc = canWin && isVirtualDocumentPrinter(winName);
  isThermal =
    canTcp ||
    looksLikeThermalPosPrinter(winName) ||
    (!virtualDoc && !!(thermalPayload.length || payload.length || sablonRaw.length));

  // 2) Panel sunucu ESC/POS — yerel native şablon varken ASLA (eski panel şablonu basar)
  if (sablonRaw.length && !virtualDoc && !preferFaithfulVisual) {
    if (canTcp) {
      try {
        await sendRaw(host, port, sablonRaw, timeout);
        return { ok: true, transport: 'tcp', host, port, bytes: sablonRaw.length };
      } catch (e) {
        if (transport === 'tcp') {
          return { ok: false, error: String(e.message || e), transport: 'tcp_failed' };
        }
      }
    }
    const rawSablon = await tryWin32Raw(sablonRaw);
    if (rawSablon && rawSablon.ok) return rawSablon;
  }

  // 3) Termal yedek: sabit render-escpos (print_job) — native şablon varken atla
  const rawThermal = sablonRaw.length ? sablonRaw : payload;
  if (isThermal && !virtualDoc && rawThermal.length && !preferFaithfulVisual) {
    if (canTcp) {
      try {
        await sendRaw(host, port, rawThermal, timeout);
        return { ok: true, transport: 'tcp', host, port, bytes: rawThermal.length };
      } catch (e) {
        if (transport === 'tcp') {
          return { ok: false, error: String(e.message || e), transport: 'tcp_failed' };
        }
      }
    }
    const rawRes = await tryWin32Raw(rawThermal);
    if (rawRes && rawRes.ok) return rawRes;
    if (rawRes && rawRes.error && transport === 'win32') return rawRes;
  }

  // 4) Ofis/PDF: görsel HTML şablon
  if ((preferVisual || (!sablonRaw.length && !payload.length)) && visualHtml && !isThermal) {
    const vis = await tryHtmlOrPdf();
    if (vis && vis.ok) return vis;
  }

  if (canWin && virtualDoc && hasVisual) {
    try {
      return await printVirtualDocument(job, winName, winResolved, payload, visualHtml);
    } catch (e) {
      return {
        ok: false,
        error: sanitizePrintError(e, winName),
        transport: 'virtual_doc_failed',
      };
    }
  }

  // 4) Zorlanmış PDF (sanal / açıkça pdf_mode — termal şablon yoksa)
  if (forcePdf && !sablonRaw.length && process.platform === 'win32' && !isThermal) {
    const pdfRes = await printJobLocalPdf(job, winName, visualHtml);
    if (pdfRes && pdfRes.ok) return pdfRes;
  }

  if (visualHtml && !isThermal) {
    const vis2 = await tryHtmlOrPdf();
    if (vis2 && vis2.ok) return vis2;
  }

  // 5) Son çare: ESC/POS (görsel yol boş kaldıysa yine bas)
  const lastEscpos = payload.length ? payload : buildPayloadFromJob(job);
  if (!virtualDoc && lastEscpos.length) {
    if (canTcp) {
      try {
        await sendRaw(host, port, lastEscpos, timeout);
        return { ok: true, transport: 'tcp', host, port, bytes: lastEscpos.length };
      } catch (_) {
        /* fall through */
      }
    }
    const rawRes = await tryWin32Raw(lastEscpos);
    if (rawRes && rawRes.ok) return rawRes;
  }

  if (!lastEscpos.length && !visualHtml) {
    return { ok: false, error: 'bos_payload', transport: null };
  }

  if (canWin && virtualDoc) {
    try {
      return await printVirtualDocument(job, winName, winResolved, payload, visualHtml);
    } catch (e) {
      return {
        ok: false,
        error: sanitizePrintError(e, winName),
        transport: 'virtual_doc_failed',
      };
    }
  }

  return {
    ok: false,
    error: 'yazdirma_basarisiz',
    transport: null,
  };
}

/** Adisyon açıkken arka planda raster hazırla — Yazdır = sadece TCP */
async function warmPrintRaster(job) {
  const visualHtml = resolveVisualHtml(job);
  if (!visualHtml) return { ok: false, reason: 'no_html' };
  const cacheKey = String(job.raster_cache_key || job.print_cache_key || '').trim();
  if (cacheKey && rasterCacheGet(cacheKey)) return { ok: true, cached: true };
  const buf = await htmlToEscposRaster(visualHtml, {
    maxWidthDots: 512,
    windowWidth: 340,
    zoomFactor: 1,
    respectFonts: true,
    nativeSablon: true,
    renderDelayMs: 50,
    fontWaitMs: 40,
    cacheKey,
  });
  return { ok: !!(buf && buf.length > 64), bytes: buf ? buf.length : 0 };
}

module.exports = {
  printJobLocal,
  buildPayloadFromJob,
  resolveVisualHtml,
  warmPrintRaster,
  warmRasterWindow,
  looksLikeFisTemplateJson,
  printableHtmlFromJob,
  escposB64LooksLikeTemplateJson,
};

