'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { appendMutfakAuthQuery, mutfakAuthHeaders } = require('./http');
const { resolveWin32PrinterName } = require('./transport-win32');

const execFileAsync = promisify(execFile);

async function fetchPdfToFile(pdfUrl, token, destPath, timeoutMs = 90000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(appendMutfakAuthQuery(pdfUrl, token), {
      headers: mutfakAuthHeaders(token),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`PDF HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(destPath, buf);
    return buf.length;
  } finally {
    clearTimeout(timer);
  }
}

function sumatraCandidates() {
  const env = String(process.env.GM_SUMATRA_PDF || '').trim();
  const root = path.join(__dirname, '..', '..');
  const resources = typeof process.resourcesPath === 'string' ? process.resourcesPath : '';
  const candidates = [
    env,
    path.join(root, 'tools', 'sumatra', 'SumatraPDF.exe'),
    resources ? path.join(resources, 'sumatra', 'SumatraPDF.exe') : '',
    'C:\\Program Files\\SumatraPDF\\SumatraPDF.exe',
    'C:\\Program Files (x86)\\SumatraPDF\\SumatraPDF.exe',
  ].filter(Boolean);
  return [...new Set(candidates.filter((p) => fs.existsSync(p)))];
}

async function trySumatra(pdfPath, printerName) {
  for (const exe of sumatraCandidates()) {
    const args = ['-silent'];
    if (printerName) args.push('-print-to', printerName, pdfPath);
    else args.push('-print-to-default', pdfPath);
    try {
      await execFileAsync(exe, args, { windowsHide: true, timeout: 90000 });
      return { ok: true, method: 'sumatra' };
    } catch (e) {
      /* next */
    }
  }
  return { ok: false, method: 'sumatra' };
}

async function printPdfWindows(pdfPath, printerName = '', waitSec = 0.6) {
  const resolved = await resolveWin32PrinterName(printerName);
  const details = {
    op: 'pdf_print',
    path: pdfPath,
    printer_resolved: resolved || '(varsayilan)',
  };
  if (!pdfPath || !fs.existsSync(pdfPath)) {
    return [false, { ...details, error: 'pdf_dosya_yok', final_transport: 'pdf_failed' }];
  }
  if (process.platform !== 'win32') {
    return [false, { ...details, error: 'pdf_yalnizca_windows', final_transport: 'pdf_failed' }];
  }

  const attempts = [];
  const sumatra = await trySumatra(pdfPath, resolved);
  attempts.push({ method: 'sumatra', ok: sumatra.ok });
  if (sumatra.ok) {
    await new Promise((r) => setTimeout(r, Math.max(200, waitSec * 1000)));
    return [true, { ...details, pdf_print_method: 'sumatra', final_transport: 'pdf_sumatra', attempts }];
  }

  try {
    const ptp = require('pdf-to-printer');
    await ptp.print(pdfPath, resolved ? { printer: resolved } : {});
    await new Promise((r) => setTimeout(r, Math.max(200, waitSec * 1000)));
    attempts.push({ method: 'pdf-to-printer', ok: true });
    return [true, { ...details, pdf_print_method: 'pdf-to-printer', final_transport: 'pdf_pdf-to-printer', attempts }];
  } catch (e) {
    attempts.push({ method: 'pdf-to-printer', ok: false, detail: String(e) });
  }

  return [
    false,
    {
      ...details,
      attempts,
      error: 'pdf_yazdirma_basarisiz',
      final_transport: 'pdf_all_methods_failed',
    },
  ];
}

async function sendPdfJob(cfg, data, token, kuyrukId) {
  const pdfUrl = String(data.pdf_url || '').trim();
  if (!pdfUrl) return [false, { error: 'pdf_url_bos', final_transport: 'pdf_failed' }];

  let winName = '';
  for (const key of ['win32_printer', 'win32_printer_ad']) {
    const v = String(data[key] || '').trim();
    if (v) {
      winName = await resolveWin32PrinterName(v);
      break;
    }
  }
  if (!winName) {
    const ya = String(data.yazici_adi || '').trim();
    if (ya) winName = await resolveWin32PrinterName(ya);
  }
  if (!winName) {
    const cfgv = String(cfg.win32_printer || process.env.GM_MUTFAK_PRINTER || '').trim();
    if (cfgv) winName = await resolveWin32PrinterName(cfgv);
  }

  const tmp = path.join(os.tmpdir(), `gm_kuyruk_${kuyrukId}_${Date.now()}.pdf`);
  try {
    const nbytes = await fetchPdfToFile(pdfUrl, token, tmp);
    const [ok, det] = await printPdfWindows(tmp, winName);
    det.pdf_bytes = nbytes;
    return [ok, det];
  } catch (e) {
    return [false, { error: String(e), final_transport: 'pdf_failed' }];
  } finally {
    try {
      fs.unlinkSync(tmp);
    } catch (_) {
      /* ignore */
    }
  }
}

module.exports = {
  fetchPdfToFile,
  printPdfWindows,
  sendPdfJob,
  resolveWin32PrinterName,
};
