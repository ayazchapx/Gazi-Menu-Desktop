'use strict';

/**
 * HTML fiş şablonu → ESC/POS raster (GS v 0).
 * Zoom yok (sağa kayma olmasın); pencere içeriğe göre uzar; mürekkep kutusuna göre kırpılır.
 * Gizli BrowserWindow yeniden kullanılır (her işte create/destroy yok).
 */

const iconv = require('iconv-lite');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const ESC = Buffer.from([0x1b]);
const GS = Buffer.from([0x1d]);

/** Tek gizli pencere — ardışık yazdırmalar hızlı */
let _rasterWin = null;
let _rasterQueue = Promise.resolve();
const RASTER_WIN_H = 16000;
/** fingerprint → hazır ESC/POS buffer (Yazdır anında TCP) */
const _rasterBufCache = new Map();
const RASTER_CACHE_MAX = 12;
const RASTER_CACHE_TTL_MS = 3 * 60 * 1000;

function ensureEscposInit() {
  return Buffer.concat([ESC, Buffer.from('@'), ESC, Buffer.from('t\r'), ESC, Buffer.from('a\x00')]);
}

/** Kısmi kesim — ekstra feed yok. */
function cutCmd() {
  return Buffer.from([0x1d, 0x56, 0x01]);
}

function escposText(text) {
  try {
    return iconv.encode(String(text || ''), 'cp857');
  } catch (_) {
    return Buffer.from(String(text || ''), 'latin1');
  }
}

function brandFooterCmd() {
  return Buffer.concat([
    Buffer.from([0x0a]),
    Buffer.from([0x1b, 0x61, 0x01]),
    Buffer.from([0x1b, 0x45, 0x01]),
    Buffer.from([0x1b, 0x21, 0x30]),
    escposText('gazimenü'),
    Buffer.from('\n'),
    Buffer.from([0x1b, 0x21, 0x00]),
    Buffer.from([0x1b, 0x45, 0x00]),
    escposText('by gazidijital'),
    Buffer.from('\n'),
    Buffer.from([0x1b, 0x61, 0x00]),
    Buffer.from([0x1b, 0x64, 0x03]),
  ]);
}

function rowInkBounds(bgra, y, w, stride, whiteLuma) {
  let left = -1;
  let right = -1;
  let dark = 0;
  const row = y * stride;
  for (let x = 0; x < w; x++) {
    const i = row + x * 4;
    const luma = (bgra[i + 2] * 299 + bgra[i + 1] * 587 + bgra[i] * 114) / 1000;
    if (luma < whiteLuma) {
      dark++;
      if (left < 0) left = x;
      right = x;
    }
  }
  return { dark, left, right, ratio: dark / Math.max(1, w) };
}

/**
 * Üst/alt/sol/sağ beyazı kırp — sağa kaymış boşluk ve alttaki kuyruk gitsin,
 * TOPLAM satırı kalsın.
 */
function cropInkBox(image, whiteLuma = 248, pad = 8, minInkRatio = 0.0005) {
  if (!image || image.isEmpty()) return image;
  const { width: w, height: h } = image.getSize();
  if (w < 8 || h < 40) return image;
  const bgra = image.toBitmap();
  const stride = w * 4;

  let top = 0;
  let bottom = h - 1;
  let left = w - 1;
  let right = 0;
  let any = false;

  while (top < h - 8 && rowInkBounds(bgra, top, w, stride, whiteLuma).ratio < minInkRatio) top++;
  while (bottom > top + 8 && rowInkBounds(bgra, bottom, w, stride, whiteLuma).ratio < minInkRatio) bottom--;

  for (let y = top; y <= bottom; y++) {
    const b = rowInkBounds(bgra, y, w, stride, whiteLuma);
    if (b.ratio < minInkRatio) continue;
    any = true;
    if (b.left >= 0) left = Math.min(left, b.left);
    if (b.right >= 0) right = Math.max(right, b.right);
  }
  if (!any) return image;

  left = Math.max(0, left - pad);
  right = Math.min(w - 1, right + pad);
  top = Math.max(0, top - Math.min(4, pad));
  bottom = Math.min(h - 1, bottom + pad);

  const nw = right - left + 1;
  const nh = bottom - top + 1;
  if (nw < 32 || nh < 48) return image;
  if (nw >= w - 2 && nh >= h - 2 && left <= 1 && top <= 1) return image;

  try {
    const cropped = image.crop({ x: left, y: top, width: nw, height: nh });
    return cropped && !cropped.isEmpty() ? cropped : image;
  } catch (_) {
    return image;
  }
}

function trimMonoBottom(mono, widthBytes, h, keepPad = 16) {
  let lastInk = h - 1;
  while (lastInk > 16) {
    let ink = 0;
    const rowStart = lastInk * widthBytes;
    for (let b = 0; b < widthBytes; b++) {
      if (mono[rowStart + b]) {
        ink++;
        break;
      }
    }
    if (ink) break;
    lastInk--;
  }
  if (lastInk <= 16) return h;
  const usedH = Math.min(h, lastInk + 1 + keepPad);
  return usedH < 48 ? h : usedH;
}

function nativeImageToEscposRaster(image, maxWidthDots = 512) {
  if (!image || image.isEmpty()) return null;
  let img = cropInkBox(image);
  let { width: w, height: h } = img.getSize();
  if (w < 8 || h < 8) return null;

  // windowWidth ile aynı tut — gereksiz resize/çift crop yok (hız + kayma riski)
  const targetW = Math.max(384, Math.min(576, maxWidthDots || 512));
  if (w !== targetW) {
    const nh = Math.max(8, Math.round((h * targetW) / w));
    img = img.resize({ width: targetW, height: nh, quality: 'nearest' });
    img = cropInkBox(img, 248, 4);
    ({ width: w, height: h } = img.getSize());
  }

  const widthBytes = Math.ceil(w / 8);
  const bgra = img.toBitmap();
  const stride = w * 4;
  const mono = Buffer.alloc(widthBytes * h, 0x00);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * stride + x * 4;
      const luma = (bgra[i + 2] * 299 + bgra[i + 1] * 587 + bgra[i] * 114) / 1000;
      if (luma < 220) {
        mono[y * widthBytes + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }

  const usedH = trimMonoBottom(mono, widthBytes, h);
  const usedMono = usedH < h ? mono.subarray(0, widthBytes * usedH) : mono;

  const header = Buffer.from([
    0x1d,
    0x76,
    0x30,
    0x00,
    widthBytes & 0xff,
    (widthBytes >> 8) & 0xff,
    usedH & 0xff,
    (usedH >> 8) & 0xff,
  ]);
  return Buffer.concat([
    ensureEscposInit(),
    header,
    usedMono,
    brandFooterCmd(),
    cutCmd(),
  ]);
}

function rasterCacheGet(key) {
  const k = String(key || '').trim();
  if (!k) return null;
  const e = _rasterBufCache.get(k);
  if (!e) return null;
  if (Date.now() - e.at > RASTER_CACHE_TTL_MS) {
    _rasterBufCache.delete(k);
    return null;
  }
  return e.buf;
}

function rasterCacheSet(key, buf) {
  const k = String(key || '').trim();
  if (!k || !buf || !buf.length) return;
  _rasterBufCache.set(k, { buf, at: Date.now() });
  while (_rasterBufCache.size > RASTER_CACHE_MAX) {
    const oldest = _rasterBufCache.keys().next().value;
    _rasterBufCache.delete(oldest);
  }
}

function warmRasterWindow(winW = 512) {
  try {
    getOrCreateRasterWin(winW);
  } catch (_) {
    /* ignore */
  }
}

function getOrCreateRasterWin(winW) {
  let BrowserWindow;
  try {
    ({ BrowserWindow } = require('electron'));
  } catch (_) {
    return null;
  }
  if (_rasterWin && !_rasterWin.isDestroyed()) {
    try {
      _rasterWin.setContentSize(winW, 800);
      return _rasterWin;
    } catch (_) {
      try {
        _rasterWin.destroy();
      } catch (__) {
        /* ignore */
      }
      _rasterWin = null;
    }
  }
  _rasterWin = new BrowserWindow({
    show: false,
    width: winW,
    height: 800,
    useContentSize: true,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    paintWhenInitiallyHidden: true,
    webPreferences: {
      sandbox: true,
      backgroundThrottling: false,
      zoomFactor: 1,
      offscreen: false,
    },
  });
  try {
    _rasterWin.webContents.setFrameRate(60);
    _rasterWin.webContents.setBackgroundThrottling(false);
  } catch (_) {
    /* ignore */
  }
  return _rasterWin;
}

async function htmlToEscposRasterInner(html, opts = {}) {
  const body = String(html || '').trim();
  if (!body) return null;

  // Native şablon: önizleme ~340px → burada dar çiz, 512'ye büyüt → punto önizleme ile orantılı
  const respectFonts =
    opts.respectFonts === true ||
    opts.respectFonts === 1 ||
    opts.respectFonts === '1' ||
    opts.nativeSablon === true;
  const maxWidthDots = Math.max(384, Math.min(576, parseInt(opts.maxWidthDots, 10) || 512));
  const winWDefault = respectFonts ? 340 : maxWidthDots;
  const winW = Math.max(280, Math.min(576, parseInt(opts.windowWidth, 10) || winWDefault));

  const win = getOrCreateRasterWin(winW);
  if (!win) return null;

  const tmpFile = path.join(
    os.tmpdir(),
    'gm-fis-' + process.pid + '-' + crypto.randomBytes(4).toString('hex') + '.html'
  );

  try {
    const boostCss =
      '<style id="gm-raster-boost">'
      + '*::-webkit-scrollbar{width:0!important;height:0!important;display:none!important;}'
      + 'html,body{width:100%!important;max-width:100%!important;margin:0!important;padding:0!important;'
      + 'background:#fff!important;overflow:hidden!important;height:auto!important;min-height:0!important;}'
      + '.fis-wrap{width:100%!important;max-width:100%!important;box-sizing:border-box!important;'
      + 'padding:8px 8px 28px!important;margin:0 auto!important;line-height:1.35!important;}'
      + (respectFonts
        ? '.fis-wrap .gm-fs-lg,.fis-wrap .gm-fs-xl{font-size:inherit!important;}'
          + '.fis-wrap table.ft,.fis-wrap table.ft td,.fis-wrap table.ft th{font-size:inherit!important;}'
          + '.fis-wrap table.fs-sum td{font-size:inherit!important;}'
          + '.fis-wrap table.fs-sum tr.total td{font-size:1.25em!important;font-weight:900!important;}'
        : '.fis-wrap{font-size:17px!important;}'
          + '.fis-wrap .fis-biz{font-size:22px!important;font-weight:900!important;}'
          + '.fis-wrap .fis-sub{font-size:13px!important;}'
          + '.fis-wrap .fis-badge{font-size:16px!important;padding:3px 10px!important;border-width:2px!important;}'
          + '.fis-wrap .fis-val,.fis-wrap .fis-mutfak-adet{font-size:1.8em!important;font-weight:900!important;}'
          + '.fis-wrap .fis-mutfak-urun{font-size:1.05em!important;font-weight:800!important;}'
          + '.fis-wrap table.ft td,.fis-wrap table.ft th{font-size:17px!important;padding:5px 2px!important;font-weight:700!important;}'
          + '.fis-wrap table.ft td.c{font-size:20px!important;font-weight:900!important;width:34px!important;}'
          + '.fis-wrap table.ft td.r,.fis-wrap table.ft th.r{font-size:17px!important;font-weight:800!important;width:88px!important;}'
          + '.fis-wrap table.fs-sum td{font-size:16px!important;padding:5px 2px!important;}'
          + '.fis-wrap table.fs-sum tr.total td{font-size:20px!important;font-weight:900!important;padding-top:8px!important;}')
      + '.fis-wrap table.ft{width:100%!important;table-layout:fixed!important;}'
      + '.fis-wrap table.ft td,.fis-wrap table.ft th{word-break:break-word!important;overflow-wrap:anywhere!important;}'
      + '.fis-wrap .fs-blok{display:block!important;visibility:visible!important;margin-top:12px!important;'
      + 'padding-bottom:12px!important;}'
      + '.fis-wrap table.fs-sum{display:table!important;visibility:visible!important;width:100%!important;'
      + 'border-collapse:collapse!important;table-layout:fixed!important;}'
      + '.fis-wrap .fis-footer,.fis-wrap .fis-marka,.fis-wrap .fis-marka-by,.fis-wrap .fis-brand{display:none!important;}'
      + '.fis-wrap hr{border-top-width:2px!important;margin:4px 0!important;}'
      + '</style>';

    const injected = body.includes('</head>')
      ? body.replace('</head>', boostCss + '</head>')
      : boostCss + body;

    fs.writeFileSync(tmpFile, injected, 'utf8');
    await win.loadFile(tmpFile);

    const fontMs = Math.max(0, Math.min(80, parseInt(opts.fontWaitMs, 10) || 12));
    await win.webContents
      .executeJavaScript(
        `new Promise((resolve)=>{const d=()=>resolve(true);
          if(document.fonts&&document.fonts.ready)Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,${fontMs}))]).then(d).catch(d);
          else d();})`,
        true
      )
      .catch(() => null);

    if (respectFonts) {
      await win.webContents
        .executeJavaScript(
          `(() => {
            const apply = (el, px) => {
              const n = parseInt(px, 10);
              if (!(n >= 8 && n <= 72)) return;
              el.style.setProperty('font-size', n + 'px', 'important');
              el.style.setProperty('line-height', '1.25', 'important');
            };
            document.querySelectorAll('[data-gm-fs]').forEach((el) => {
              apply(el, el.getAttribute('data-gm-fs'));
            });
            document.querySelectorAll('.fis-wrap [style*="font-size"]').forEach((el) => {
              if (el.hasAttribute('data-gm-fs')) return;
              const m = String(el.getAttribute('style') || '').match(/font-size\\s*:\\s*(\\d+)px/i);
              if (m) apply(el, m[1]);
            });
            return true;
          })()`,
          true
        )
        .catch(() => null);
    }

    const delayMs = Math.max(0, Math.min(80, parseInt(opts.renderDelayMs, 10) || 8));
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }

    let needH = 1000;
    try {
      const metrics = await win.webContents.executeJavaScript(
        `
        (() => {
          document.documentElement.style.overflow = 'hidden';
          document.body.style.overflow = 'hidden';
          const wrap = document.querySelector('.fis-wrap');
          const sum = document.querySelector('.fs-blok, table.fs-sum');
          let bottom = 0;
          const bump = (el) => {
            if (!el) return;
            const r = el.getBoundingClientRect();
            bottom = Math.max(bottom, Math.ceil(r.bottom));
            bottom = Math.max(bottom, Math.ceil((el.offsetTop || 0) + (el.scrollHeight || el.offsetHeight || 0)));
          };
          bump(document.body);
          bump(document.documentElement);
          bump(wrap);
          bump(sum);
          if (wrap) Array.from(wrap.querySelectorAll('table, .fs-blok, tr.total')).forEach(bump);
          const sh = Math.max(
            document.body ? document.body.scrollHeight : 0,
            document.documentElement ? document.documentElement.scrollHeight : 0,
            wrap ? wrap.scrollHeight + (wrap.offsetTop || 0) : 0,
            bottom
          );
          return { bottom: Math.max(bottom, sh) };
        })()
        `,
        true
      );
      needH = Math.max(280, (parseInt(metrics.bottom, 10) || 700) + 56);
    } catch (_) {
      needH = 2400;
    }

    needH = Math.min(needH, RASTER_WIN_H);
    try {
      win.setContentSize(winW, needH);
    } catch (_) {
      try {
        win.setSize(winW, needH);
      } catch (__) {
        /* ignore */
      }
    }
    await win.webContents
      .executeJavaScript(`new Promise((r)=>requestAnimationFrame(()=>r(true)))`, true)
      .catch(() => null);

    let image = await win.webContents.capturePage();
    if (!image || image.isEmpty()) {
      image = await win.webContents.capturePage({
        x: 0,
        y: 0,
        width: winW,
        height: needH,
      });
    }
    if (!image || image.isEmpty()) {
      console.error('[GaziMenu] raster capture empty');
      return null;
    }
    return nativeImageToEscposRaster(image, maxWidthDots);
  } catch (e) {
    console.error('[GaziMenu] raster failed', e && (e.message || e));
    return null;
  } finally {
    try {
      fs.unlinkSync(tmpFile);
    } catch (_) {
      /* ignore */
    }
  }
}

/**
 * Sıralı kuyruk — aynı gizli pencereyi güvenli paylaş.
 * opts.cacheKey verilirse buffer saklanır / okunur (Yazdır anında hazır).
 */
function htmlToEscposRaster(html, opts = {}) {
  const cacheKey = String((opts && opts.cacheKey) || '').trim();
  if (cacheKey) {
    const hit = rasterCacheGet(cacheKey);
    if (hit) return Promise.resolve(hit);
  }
  const run = async () => {
    const buf = await htmlToEscposRasterInner(html, opts);
    if (cacheKey && buf) rasterCacheSet(cacheKey, buf);
    return buf;
  };
  const p = _rasterQueue.then(run, run);
  _rasterQueue = p.then(
    () => undefined,
    () => undefined
  );
  return p;
}

module.exports = {
  htmlToEscposRaster,
  nativeImageToEscposRaster,
  rasterCacheGet,
  rasterCacheSet,
  warmRasterWindow,
};
