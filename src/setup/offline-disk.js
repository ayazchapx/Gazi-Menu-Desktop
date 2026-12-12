'use strict';

const fs = require('fs');
const path = require('path');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeJsonAtomic(file, data) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  const str = JSON.stringify(data);
  // Ayni icerikse disk yazma — kiosk'ta surekli adisyon/bootstrap I/O'yu kes
  try {
    if (fs.existsSync(file)) {
      const prev = fs.readFileSync(file, 'utf8');
      if (prev === str) return;
    }
  } catch (_) {
    /* ignore */
  }
  fs.writeFile(tmp, str, 'utf8', (err) => {
    if (!err) {
      fs.rename(tmp, file, () => {});
    }
  });
}

/** Debounced disk yazma — canli sync frekansinda main thread + SSD'yi rahatlatir */
const _pendingWrites = new Map();
function writeJsonAtomicDebounced(file, data, delayMs) {
  const wait = Math.max(250, delayMs || 2000);
  const prev = _pendingWrites.get(file);
  if (prev && prev.timer) clearTimeout(prev.timer);
  const entry = {
    data,
    timer: setTimeout(() => {
      _pendingWrites.delete(file);
      writeJsonAtomic(file, entry.data);
    }, wait),
  };
  _pendingWrites.set(file, entry);
}

function readJson(file) {
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {
    return null;
  }
}

/**
 * Kalıcı offline snapshot — C:\\Program Files\\GaziMenu\\data\\offline\\
 * - bootstrap.json      katalog + masa özeti + siparisler_masa
 * - masalar-board.json  masalar ekranı anlık görünümü
 * - adisyonlar.json     masa başına listele (adisyon) önbelleği
 * - outbox.json         sunucuya aktarılacak işlem kuyruğu
 */
class OfflineDiskCache {
  /**
   * @param {{ dataRoot: string, installRoot?: string }} roots
   */
  constructor(roots) {
    this.dataRoot = roots.dataRoot;
    this.installRoot = roots.installRoot || path.dirname(roots.dataRoot);
    this.offlineDir = path.join(this.dataRoot, 'offline');
    this.bootstrapFile = path.join(this.offlineDir, 'bootstrap.json');
    this.boardFile = path.join(this.offlineDir, 'masalar-board.json');
    this.adisyonFile = path.join(this.offlineDir, 'adisyonlar.json');
    this.outboxFile = path.join(this.offlineDir, 'outbox.json');
    this.fisSablonFile = path.join(this.offlineDir, 'fis-sablon.json');
    this.ensureLayout();
  }

  ensureLayout() {
    try {
      ensureDir(this.offlineDir);
      ensureDir(path.join(this.dataRoot, 'lan'));
      const keep = path.join(this.offlineDir, '.keep');
      if (!fs.existsSync(keep)) {
        fs.writeFileSync(keep, 'gazimenu-offline\n', 'utf8');
      }
    } catch (e) {
      console.error('[GaziMenu] offline klasor olusturulamadi:', this.offlineDir, e.message || e);
    }
    return this.offlineDir;
  }

  getPaths() {
    return {
      installRoot: this.installRoot,
      dataRoot: this.dataRoot,
      offlineDir: this.offlineDir,
      bootstrapFile: this.bootstrapFile,
      boardFile: this.boardFile,
      adisyonFile: this.adisyonFile,
      outboxFile: this.outboxFile,
      fisSablonFile: this.fisSablonFile,
      exists: fs.existsSync(this.bootstrapFile),
      boardExists: fs.existsSync(this.boardFile),
      adisyonExists: fs.existsSync(this.adisyonFile),
      fisSablonExists: fs.existsSync(this.fisSablonFile),
    };
  }

  load() {
    this.ensureLayout();
    const raw = readJson(this.bootstrapFile);
    if (!raw || typeof raw !== 'object') return null;
    const boot = raw.bootstrap && typeof raw.bootstrap === 'object' ? raw.bootstrap : raw;
    if (!boot || boot.ok !== true) return null;
    if (!Array.isArray(boot.masalar) || !boot.masalar.length) return null;
    return boot;
  }

  save(bootstrap) {
    if (!bootstrap || typeof bootstrap !== 'object' || bootstrap.ok !== true) {
      throw new Error('invalid_bootstrap');
    }
    if (!Array.isArray(bootstrap.masalar) || !bootstrap.masalar.length) {
      throw new Error('bootstrap_masalar_empty');
    }
    this.ensureLayout();
    const payload = {
      saved_at: new Date().toISOString(),
      bootstrap,
    };
    writeJsonAtomic(this.bootstrapFile, payload);
    if (!this._lastBootLogAt || Date.now() - this._lastBootLogAt > 60000) {
      this._lastBootLogAt = Date.now();
      console.error(
        `[GaziMenu] Offline kaydedildi: ${this.bootstrapFile} (${bootstrap.masalar.length} masa)`
      );
    }
    return {
      saved_at: payload.saved_at,
      path: this.bootstrapFile,
      masa_count: bootstrap.masalar.length,
      urun_count: Array.isArray(bootstrap.urunler) ? bootstrap.urunler.length : 0,
    };
  }

  loadBoard() {
    this.ensureLayout();
    const raw = readJson(this.boardFile);
    if (!raw || typeof raw !== 'object') return null;
    const board = raw.board && typeof raw.board === 'object' ? raw.board : raw;
    if (!board || board.ok !== true || !Array.isArray(board.masalar)) return null;
    return {
      board,
      saved_at: raw.saved_at || null,
      kat_id: raw.kat_id != null ? String(raw.kat_id) : 'tumu',
      filtre: raw.filtre != null ? String(raw.filtre) : 'tumu',
      panel_live_rev: typeof raw.panel_live_rev === 'number' ? raw.panel_live_rev : null,
    };
  }

  saveBoard(board, meta) {
    if (!board || typeof board !== 'object' || board.ok !== true) {
      throw new Error('invalid_board');
    }
    if (!Array.isArray(board.masalar)) {
      throw new Error('board_masalar_missing');
    }
    this.ensureLayout();
    meta = meta && typeof meta === 'object' ? meta : {};
    const payload = {
      saved_at: new Date().toISOString(),
      kat_id: meta.kat_id != null ? String(meta.kat_id) : 'tumu',
      filtre: meta.filtre != null ? String(meta.filtre) : 'tumu',
      panel_live_rev:
        typeof meta.panel_live_rev === 'number'
          ? meta.panel_live_rev
          : typeof board.panel_live_rev === 'number'
            ? board.panel_live_rev
            : null,
      board,
    };
    writeJsonAtomicDebounced(this.boardFile, payload, 2500);
    return {
      saved_at: payload.saved_at,
      path: this.boardFile,
      masa_count: board.masalar.length,
    };
  }

  loadAdisyonStore() {
    this.ensureLayout();
    const raw = readJson(this.adisyonFile);
    if (!raw || typeof raw !== 'object') return { byMasaId: {} };
    const by = raw.byMasaId && typeof raw.byMasaId === 'object' ? raw.byMasaId : {};
    return { byMasaId: by, saved_at: raw.saved_at || null };
  }

  saveAdisyonStore(store) {
    this.ensureLayout();
    const by = store && store.byMasaId && typeof store.byMasaId === 'object' ? store.byMasaId : {};
    const keys = Object.keys(by);
    if (keys.length > 80) {
      keys
        .map((k) => ({ k, t: Date.parse((by[k] && by[k].saved_at) || 0) || 0 }))
        .sort((a, b) => a.t - b.t)
        .slice(0, keys.length - 80)
        .forEach((x) => {
          delete by[x.k];
        });
    }
    const payload = {
      saved_at: new Date().toISOString(),
      byMasaId: by,
    };
    writeJsonAtomicDebounced(this.adisyonFile, payload, 2000);
    return { saved_at: payload.saved_at, path: this.adisyonFile, masa_count: Object.keys(by).length };
  }

  loadAdisyon(masaId) {
    const id = String(masaId || '');
    if (!id) return null;
    const store = this.loadAdisyonStore();
    const row = store.byMasaId[id];
    if (!row || !row.listele || typeof row.listele !== 'object') return null;
    return { masa_id: id, saved_at: row.saved_at || null, listele: row.listele };
  }

  saveAdisyon(masaId, listele) {
    const id = String(masaId || '');
    if (!id || !listele || typeof listele !== 'object') {
      throw new Error('invalid_adisyon');
    }
    const slim = Object.assign({}, listele);
    if (slim.html) delete slim.html;
    const store = this.loadAdisyonStore();
    store.byMasaId[id] = {
      saved_at: new Date().toISOString(),
      listele: slim,
    };
    return this.saveAdisyonStore(store);
  }

  loadOutbox() {
    this.ensureLayout();
    const raw = readJson(this.outboxFile);
    if (!raw || typeof raw !== 'object') return [];
    return Array.isArray(raw.items) ? raw.items : [];
  }

  saveOutbox(items) {
    this.ensureLayout();
    const list = Array.isArray(items) ? items.slice(0, 200) : [];
    writeJsonAtomic(this.outboxFile, {
      saved_at: new Date().toISOString(),
      items: list,
    });
    return { count: list.length, path: this.outboxFile };
  }

  /**
   * @param {'bootstrap'|'board'|'outbox'|'adisyon'|'fis_sablon'|'paths'} key
   */
  getSnapshot(key) {
    const k = String(key || '');
    if (k === 'paths') return { ok: true, paths: this.getPaths() };
    if (k === 'bootstrap') {
      const boot = this.load();
      return boot ? { ok: true, bootstrap: boot } : { ok: false };
    }
    if (k === 'board') {
      const packed = this.loadBoard();
      return packed ? { ok: true, ...packed } : { ok: false };
    }
    if (k === 'outbox') {
      return { ok: true, items: this.loadOutbox() };
    }
    if (k === 'fis_sablon' || k === 'fis-sablon') {
      try {
        const { loadStore, loadSablon } = require('../lan/fis-sablon');
        const store = loadStore(this.dataRoot);
        if (store) return { ok: true, sablon: store };
        const legacy = loadSablon(this.dataRoot);
        return legacy ? { ok: true, sablon: legacy } : { ok: false };
      } catch (e) {
        return { ok: false, error: String((e && e.message) || e) };
      }
    }
    if (k === 'adisyon' || k.indexOf('adisyon:') === 0) {
      const masaId = k.indexOf('adisyon:') === 0 ? k.slice('adisyon:'.length) : '';
      if (masaId) {
        const hit = this.loadAdisyon(masaId);
        return hit ? { ok: true, ...hit } : { ok: false };
      }
      const store = this.loadAdisyonStore();
      return { ok: true, byMasaId: store.byMasaId, saved_at: store.saved_at };
    }
    return { ok: false, error: 'unknown_key' };
  }

  /**
   * @param {'bootstrap'|'board'|'outbox'|'adisyon'|'fis_sablon'} key
   * @param {object} data
   */
  setSnapshot(key, data) {
    const k = String(key || '');
    if (k === 'bootstrap') {
      return { ok: true, ...this.save(data && data.bootstrap ? data.bootstrap : data) };
    }
    if (k === 'board') {
      const board = data && data.board ? data.board : data;
      return {
        ok: true,
        ...this.saveBoard(board, {
          kat_id: data && data.kat_id,
          filtre: data && data.filtre,
          panel_live_rev: data && data.panel_live_rev,
        }),
      };
    }
    if (k === 'outbox') {
      return { ok: true, ...this.saveOutbox(data && data.items ? data.items : data) };
    }
    if (k === 'fis_sablon' || k === 'fis-sablon') {
      try {
        const { saveSablon } = require('../lan/fis-sablon');
        const body = data && data.sablon && typeof data.sablon === 'object' ? data.sablon : data;
        return saveSablon(body, this.dataRoot);
      } catch (e) {
        return { ok: false, error: String((e && e.message) || e) };
      }
    }
    if (k === 'adisyon' || k.indexOf('adisyon:') === 0) {
      const masaId =
        (data && data.masa_id != null ? String(data.masa_id) : '') ||
        (k.indexOf('adisyon:') === 0 ? k.slice('adisyon:'.length) : '');
      const listele = data && data.listele ? data.listele : data;
      return { ok: true, ...this.saveAdisyon(masaId, listele) };
    }
    return { ok: false, error: 'unknown_key' };
  }
}

module.exports = { OfflineDiskCache };
