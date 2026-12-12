'use strict';

/**
 * Fiş şablonu HTML → Windows yazıcı (Electron silent print, CSS dahil).
 * Mutfak ajanındaki html / PDF yolu ile aynı görünüm.
 */
async function printHtmlWindows(printerName, html, opts = {}) {
  const body = String(html || '').trim();
  if (!body) throw new Error('bos_html');
  if (process.platform !== 'win32') throw new Error('html_print_yalnizca_windows');

  let BrowserWindow;
  try {
    ({ BrowserWindow } = require('electron'));
  } catch (_) {
    throw new Error('html_print_electron_gerekli');
  }

  const win = new BrowserWindow({
    show: false,
    width: 340,
    height: 1400,
    webPreferences: {
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  try {
    const url = 'data:text/html;charset=utf-8,' + encodeURIComponent(body);
    await win.loadURL(url);
    await win.webContents.executeJavaScript(
      `
      new Promise((resolve) => {
        const done = () => resolve(true);
        if (document.fonts && document.fonts.ready) {
          Promise.race([
            document.fonts.ready,
            new Promise((r) => setTimeout(r, 40))
          ]).then(done).catch(done);
        } else {
          done();
        }
      });
      `,
      true
    ).catch(() => null);
    await new Promise((r) => setTimeout(r, Math.max(0, parseInt(opts.renderDelayMs, 10) || 40)));

    const printOpts = {
      silent: true,
      printBackground: true,
      margins: { marginType: 'none' },
    };
    const pn = String(printerName || '').trim();
    if (pn) printOpts.deviceName = pn;

    const printTimeoutMs = Math.max(3500, parseInt(opts.printTimeoutMs, 10) || 6000);
    await Promise.race([
      new Promise((resolve, reject) => {
        win.webContents.print(printOpts, (success, failureReason) => {
          if (success) resolve();
          else reject(new Error(failureReason || 'html_print_failed'));
        });
      }),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('html_print_timeout')), printTimeoutMs);
      }),
    ]);
  } finally {
    try {
      win.destroy();
    } catch (_) {
      /* ignore */
    }
  }
}

/** 80mm fiş — Dompdf ile aynı en-boy oranı (offline yerel PDF). */
async function htmlToPdfBuffer(html, opts = {}) {
  const body = String(html || '').trim();
  if (!body) return null;
  if (process.platform !== 'win32') return null;

  let BrowserWindow;
  try {
    ({ BrowserWindow } = require('electron'));
  } catch (_) {
    return null;
  }

  const win = new BrowserWindow({
    show: false,
    width: 340,
    height: 1400,
    webPreferences: {
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  try {
    const url = 'data:text/html;charset=utf-8,' + encodeURIComponent(body);
    await win.loadURL(url);
    await new Promise((r) => setTimeout(r, Math.max(0, parseInt(opts.renderDelayMs, 10) || 40)));
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      pageSize: {
        width: 80000,
        height: 450000,
      },
    });
    return Buffer.from(pdf);
  } catch (_) {
    return null;
  } finally {
    try {
      win.destroy();
    } catch (_) {
      /* ignore */
    }
  }
}

module.exports = { printHtmlWindows, htmlToPdfBuffer };
