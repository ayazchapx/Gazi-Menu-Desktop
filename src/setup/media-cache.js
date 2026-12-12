'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { net, app, protocol } = require('electron');

const SCHEME = 'gm-media';
const REVALIDATE_MS = 12 * 60 * 60 * 1000; // aynı dosya adı 12 saatte bir kontrol
const THUMB_MAX_PX = 96;
const THUMB_QUALITY = 52;
const PREFETCH_CONCURRENCY = 2;
const THUMB_BUILD_CONCURRENCY = 2;

/** 1×1 webp — thumb yokken asla tam boy JPEG/PNG decode etme */
const TINY_WEBP = Buffer.from(
  'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
  'base64'
);

/** Thumb üretimi sınırlı paralellik — UI'yi kilitlemeden hızlı */
let thumbActive = 0;
const thumbWaiters = [];
function queuedEnsureThumbnail(paths, force) {
  return new Promise((resolve, reject) => {
    const start = () => {
      thumbActive += 1;
      Promise.resolve()
        .then(() => ensureThumbnail(paths, force))
        .then(
          (v) => {
            thumbActive -= 1;
            resolve(v);
            pumpThumbQueue();
          },
          (e) => {
            thumbActive -= 1;
            reject(e);
            pumpThumbQueue();
          }
        );
    };
    if (thumbActive < THUMB_BUILD_CONCURRENCY) start();
    else thumbWaiters.push(start);
  });
}
function pumpThumbQueue() {
  while (thumbActive < THUMB_BUILD_CONCURRENCY && thumbWaiters.length) {
    const next = thumbWaiters.shift();
    if (next) next();
  }
}

function bufferResponse(buf, contentType, tag) {
  return new Response(buf, {
    status: 200,
    headers: {
      'Content-Type': contentType || 'image/webp',
      'Cache-Control': 'public, max-age=86400',
      'X-GM-Media-Cache': tag || 'buf',
    },
  });
}

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.m4v': 'video/x-m4v',
  '.avi': 'video/x-msvideo',
};

let sharpLib = null;
function getSharp() {
  if (sharpLib === false) return null;
  if (sharpLib) return sharpLib;
  try {
    sharpLib = require('sharp');
    return sharpLib;
  } catch (_) {
    sharpLib = false;
    return null;
  }
}

function mediaRoot() {
  return path.join(app.getPath('userData'), 'offline', 'media');
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function safeRelPath(pathname) {
  let rel = String(pathname || '').replace(/^\/+/, '');
  try {
    rel = decodeURIComponent(rel);
  } catch (_) {
    /* keep */
  }
  rel = rel.replace(/\\/g, '/');
  if (!rel || rel.includes('..') || path.isAbsolute(rel)) {
    return null;
  }
  // Sadece /img/ altını önbelleğe al
  if (!rel.startsWith('img/')) {
    return null;
  }
  return rel;
}

function cachePaths(rel) {
  const root = mediaRoot();
  const filePath = path.resolve(path.join(root, rel));
  if (!filePath.startsWith(root + path.sep) && filePath !== root) {
    return null;
  }
  return {
    root,
    filePath,
    metaPath: filePath + '.gmmeta.json',
    thumbPath: filePath + '.thumb.webp',
  };
}

function readMeta(metaPath) {
  try {
    if (!fs.existsSync(metaPath)) return null;
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch (_) {
    return null;
  }
}

function writeMeta(metaPath, meta) {
  ensureDir(path.dirname(metaPath));
  const tmp = `${metaPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(meta, null, 0), 'utf8');
  fs.renameSync(tmp, metaPath);
}

function writeFileAtomic(filePath, buf) {
  ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, filePath);
}

function defaultOrigin() {
  try {
    const { loadSettings } = require('./settings');
    const { readPanelBaseUrl } = require('./paths');
    const settings = loadSettings(app.getPath('userData'), app.getAppPath());
    const base = settings.panelBaseUrl || readPanelBaseUrl(app.getAppPath()) || 'https://gazimenu.com.tr';
    return new URL(base).origin;
  } catch (_) {
    return 'https://gazimenu.com.tr';
  }
}

function sourceUrlFor(rel, search) {
  const origin = defaultOrigin();
  // thumb query yerel; indirmede gönderme
  let q = search || '';
  try {
    const sp = new URLSearchParams(q.startsWith('?') ? q.slice(1) : q);
    sp.delete('thumb');
    const s = sp.toString();
    q = s ? '?' + s : '';
  } catch (_) {
    if (/[?&]thumb=/i.test(q)) {
      q = q
        .replace(/([?&])thumb=[^&]*/gi, '$1')
        .replace(/\?&/, '?')
        .replace(/[?&]$/, '');
    }
  }
  return origin + '/' + rel.replace(/^\/+/, '') + q;
}

function wantsThumb(search) {
  try {
    const sp = new URLSearchParams(String(search || '').replace(/^\?/, ''));
    const v = String(sp.get('thumb') || '').toLowerCase();
    return v === '1' || v === 'true' || v === 'yes';
  } catch (_) {
    return /(?:^|[?&])thumb=(?:1|true)\b/i.test(String(search || ''));
  }
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * Tam boyutu indirildikten sonra küçük webp üret (ürün kartları için).
 */
async function ensureThumbnail(paths, force) {
  if (!paths || !paths.filePath) return null;
  if (!force && fs.existsSync(paths.thumbPath)) {
    return paths.thumbPath;
  }
  if (!fs.existsSync(paths.filePath)) return null;
  const ext = path.extname(paths.filePath).toLowerCase();
  if (ext === '.svg' || ext === '.ico') {
    return null; // yeniden boyutlama yok — tam dosya kullanılır
  }
  const sharp = getSharp();
  if (!sharp) return null;
  try {
    const out = await sharp(paths.filePath, { failOn: 'none' })
      .rotate()
      .resize(THUMB_MAX_PX, THUMB_MAX_PX, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: THUMB_QUALITY })
      .toBuffer();
    if (!out || !out.length) return null;
    writeFileAtomic(paths.thumbPath, out);
    const meta = readMeta(paths.metaPath) || {};
    meta.thumbAt = Date.now();
    meta.thumbBytes = out.length;
    writeMeta(paths.metaPath, meta);
    return paths.thumbPath;
  } catch (e) {
    console.error('[GaziMenu] media thumb:', e && e.message ? e.message : e);
    return null;
  }
}

async function downloadToCache(rel, search, existingMeta) {
  const paths = cachePaths(rel);
  if (!paths) throw new Error('bad_path');
  const url = sourceUrlFor(rel, search);
  const headers = {
    Accept: 'image/*,*/*',
    'User-Agent': 'GaziMenu-Desktop/media-cache',
  };
  if (existingMeta && existingMeta.etag) {
    headers['If-None-Match'] = String(existingMeta.etag);
  }
  if (existingMeta && existingMeta.lastModified) {
    headers['If-Modified-Since'] = String(existingMeta.lastModified);
  }

  const res = await net.fetch(url, { method: 'GET', headers });
  if (res.status === 304 && fs.existsSync(paths.filePath)) {
    const meta = Object.assign({}, existingMeta || {}, {
      checkedAt: Date.now(),
      sourceUrl: url,
    });
    writeMeta(paths.metaPath, meta);
    await ensureThumbnail(paths, false);
    return paths.filePath;
  }
  if (!res.ok) {
    throw new Error('http_' + res.status);
  }
  const ab = await res.arrayBuffer();
  const buf = Buffer.from(ab);
  if (!buf.length) throw new Error('empty_body');
  writeFileAtomic(paths.filePath, buf);
  // yeni dosya → thumb yenile
  try {
    if (fs.existsSync(paths.thumbPath)) fs.unlinkSync(paths.thumbPath);
  } catch (_) {
    /* ignore */
  }
  const etag = res.headers.get('etag') || '';
  const lastModified = res.headers.get('last-modified') || '';
  writeMeta(paths.metaPath, {
    sourceUrl: url,
    etag,
    lastModified,
    sha256: sha256(buf),
    size: buf.length,
    savedAt: Date.now(),
    checkedAt: Date.now(),
  });
  await ensureThumbnail(paths, true);
  return paths.filePath;
}

/**
 * Yerelde yoksa indir; aynı dosya adı uzun süre önce indiyse ETag ile doğrula.
 */
async function ensureCached(rel, search) {
  const paths = cachePaths(rel);
  if (!paths) throw new Error('bad_path');
  ensureDir(paths.root);
  const meta = readMeta(paths.metaPath);
  const exists = fs.existsSync(paths.filePath);
  const age = meta && meta.checkedAt ? Date.now() - Number(meta.checkedAt || 0) : Infinity;
  if (exists && age < REVALIDATE_MS) {
    await ensureThumbnail(paths, false);
    return paths.filePath;
  }
  if (exists) {
    try {
      return await downloadToCache(rel, search, meta);
    } catch (_) {
      await ensureThumbnail(paths, false);
      return paths.filePath; // ağ yoksa eski dosyayı kullan
    }
  }
  return downloadToCache(rel, search, null);
}

function fileResponse(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    'Content-Type': MIME[ext] || 'image/webp',
    'Cache-Control': 'public, max-age=86400',
    'X-GM-Media-Cache': 'hit',
  };
  // Sync readFileSync UI'yi kasmamalı — stream ile servis et
  try {
    const { Readable } = require('stream');
    const nodeStream = fs.createReadStream(filePath);
    const body =
      typeof Readable.toWeb === 'function' ? Readable.toWeb(nodeStream) : nodeStream;
    return new Response(body, { status: 200, headers });
  } catch (_) {
    const buf = fs.readFileSync(filePath);
    return new Response(buf, { status: 200, headers });
  }
}

function registerMediaSchemePrivilegedExtra() {
  // gm-ui ile birlikte app.js'te tek registerSchemesAsPrivileged çağrısı yapılır
  return {
    scheme: SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      bypassCSP: false,
    },
  };
}

function registerMediaProtocolHandler() {
  protocol.handle(SCHEME, async (request) => {
    try {
      const u = new URL(request.url);
      const rawPath = decodeURIComponent(u.pathname || '').replace(/\\/g, '/');
      if (/\/__gm\/customer-video\/?$/i.test(rawPath) || /\/__gm\/customer-video$/i.test(rawPath)) {
        const { resolveVideoPath } = require('./customer-display-video');
        const filePath = resolveVideoPath(app.getPath('userData'));
        if (!filePath) return new Response('Not Found', { status: 404 });
        return fileResponse(filePath);
      }
      // gm-media://local/img/urunler/...
      const rel = safeRelPath(u.pathname);
      if (!rel) {
        return new Response('Forbidden', { status: 403 });
      }
      const search = u.search || '';
      const paths = cachePaths(rel);
      if (!paths) {
        return new Response('Forbidden', { status: 403 });
      }
      const thumb = wantsThumb(search);

      // Sıcak yol: diskte thumb varsa ağ/revalidate yok
      if (thumb && fs.existsSync(paths.thumbPath)) {
        return fileResponse(paths.thumbPath);
      }
      if (fs.existsSync(paths.filePath)) {
        if (thumb) {
          // Tam boyutu ASLA grid'e verme — thumb üret veya tiny placeholder
          try {
            const t = await queuedEnsureThumbnail(paths, false);
            if (t && fs.existsSync(paths.thumbPath)) {
              return fileResponse(paths.thumbPath);
            }
          } catch (_) {
            /* ignore */
          }
          // Arka planda tekrar dene; şimdilik 1px (decode maliyeti yok)
          setImmediate(() => {
            queuedEnsureThumbnail(paths, false).catch(() => {});
          });
          return bufferResponse(TINY_WEBP, 'image/webp', 'thumb-pending');
        }
        return fileResponse(paths.filePath);
      }

      const filePath = await ensureCached(rel, search);
      if (thumb) {
        try {
          const t = await queuedEnsureThumbnail(paths, false);
          if (t && fs.existsSync(paths.thumbPath)) return fileResponse(t);
        } catch (_) {
          /* ignore */
        }
        return bufferResponse(TINY_WEBP, 'image/webp', 'thumb-pending');
      }
      return fileResponse(filePath);
    } catch (e) {
      // İndirme başarısızsa orijinal HTTPS'e yönlendir (Response redirect)
      try {
        const u = new URL(request.url);
        const rel = safeRelPath(u.pathname);
        if (rel) {
          const abs = sourceUrlFor(rel, u.search || '');
          return Response.redirect(abs, 302);
        }
      } catch (_) {
        /* ignore */
      }
      return new Response(String(e && e.message ? e.message : e), { status: 502 });
    }
  });
}

function parseMediaRef(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let pathname = '';
  let search = '';
  if (/^https?:\/\//i.test(s)) {
    const u = new URL(s);
    pathname = u.pathname;
    search = u.search || '';
  } else if (s.startsWith('gm-media://')) {
    const u = new URL(s);
    pathname = u.pathname;
    search = u.search || '';
  } else {
    pathname = s.startsWith('/') ? s : '/' + s;
  }
  const rel = safeRelPath(pathname);
  if (!rel) return null;
  return { rel, search };
}

/**
 * Renderer'dan toplu ısıtma — bootstrap gorsel listesi (+ thumbnail).
 * @param {string[]} urls absolute https or /img/... paths
 */
async function prefetchMediaUrls(urls) {
  const list = Array.isArray(urls) ? urls : [];
  let ok = 0;
  let fail = 0;
  let i = 0;

  async function worker() {
    while (i < list.length) {
      const idx = i++;
      const parsed = parseMediaRef(list[idx]);
      if (!parsed) continue;
      try {
        await ensureCached(parsed.rel, parsed.search);
        ok++;
      } catch (_) {
        fail++;
      }
    }
  }

  const n = Math.min(PREFETCH_CONCURRENCY, Math.max(1, list.length));
  const workers = [];
  for (let w = 0; w < n; w++) workers.push(worker());
  await Promise.all(workers);
  return { ok, fail, total: list.length };
}

/**
 * Bootstrap içindeki ürün/nargile görsellerini disk + thumb olarak ısıt.
 */
function mediaUrlsFromBootstrap(boot) {
  const urls = [];
  const seen = {};
  const slug = String((boot && (boot.isletme_subdomain_slug || boot.slug)) || 'default');
  function push(rel) {
    const r = String(rel || '').trim();
    if (!r || seen[r]) return;
    seen[r] = 1;
    urls.push(r.charAt(0) === '/' ? r : '/' + r);
  }
  function pushFile(file) {
    const f = String(file || '').trim();
    if (!f) return;
    if (/^https?:\/\//i.test(f) || f.indexOf('/img/') === 0) {
      push(f);
      return;
    }
    if (f.indexOf('/') >= 0) {
      push(f.charAt(0) === '/' ? f : '/' + f);
      return;
    }
    push('/img/urunler/' + slug + '/' + f);
  }
  if (!boot || typeof boot !== 'object') return urls;
  (boot.urunler || []).forEach((u) => pushFile(u && (u.gorsel || u.resim)));
  (boot.nargileler || []).forEach((n) => pushFile(n && (n.gorsel || n.resim)));
  return urls;
}

async function prefetchFromBootstrap(boot, opts) {
  const urls = mediaUrlsFromBootstrap(boot);
  if (!urls.length) return { ok: 0, fail: 0, total: 0 };
  const max =
    opts && opts.max != null
      ? Math.max(0, Math.min(500, parseInt(opts.max, 10) || 0))
      : 500;
  if (!max) return { ok: 0, fail: 0, total: 0 };
  return prefetchMediaUrls(urls.slice(0, max));
}

function toGmMediaUrl(httpsOrPath) {
  const s = String(httpsOrPath || '').trim();
  if (!s) return '';
  try {
    if (s.startsWith('gm-media://')) return s;
    let pathname = '';
    let search = '';
    if (/^https?:\/\//i.test(s)) {
      const u = new URL(s);
      pathname = u.pathname;
      search = u.search || '';
    } else {
      pathname = s.startsWith('/') ? s : '/' + s;
    }
    const rel = safeRelPath(pathname);
    if (!rel) return s;
    return SCHEME + '://local/' + rel + search;
  } catch (_) {
    return s;
  }
}

module.exports = {
  SCHEME,
  mediaRoot,
  registerMediaSchemePrivilegedExtra,
  registerMediaProtocolHandler,
  prefetchMediaUrls,
  prefetchFromBootstrap,
  mediaUrlsFromBootstrap,
  toGmMediaUrl,
  ensureCached,
};
