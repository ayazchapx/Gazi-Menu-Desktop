'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { randomUUID } = require('crypto');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return raw == null ? fallback : raw;
  } catch (_) {
    return fallback;
  }
}

function writeJsonAtomic(file, data) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

class LanStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.printQueueFile = path.join(dataDir, 'lan-print-queue.json');
    this.outboxFile = path.join(dataDir, 'lan-sync-outbox.json');
    this.metaFile = path.join(dataDir, 'lan-hub-meta.json');
    this.devicesFile = path.join(dataDir, 'lan-devices.json');
    this.staffCacheFile = path.join(dataDir, 'staff-cache.json');
    // userData = .../GaziMenu/data → offline = .../GaziMenu/data/offline
    this.offlineDir = path.join(path.dirname(dataDir), 'offline');
    this.bootstrapFile = path.join(this.offlineDir, 'bootstrap.json');
    ensureDir(dataDir);
    ensureDir(this.offlineDir);
  }

  getOfflineBootstrap() {
    const raw = readJson(this.bootstrapFile, null);
    if (!raw || typeof raw !== 'object') return null;
    const boot = raw.bootstrap && typeof raw.bootstrap === 'object' ? raw.bootstrap : raw;
    if (!boot || typeof boot !== 'object') return null;
    if (!Array.isArray(boot.masalar) || !boot.masalar.length) return null;
    if (boot.ok !== true) boot.ok = true;
    return boot;
  }

  getOfflineBootstrapMeta() {
    const raw = readJson(this.bootstrapFile, null);
    if (!raw || typeof raw !== 'object') return null;
    return {
      saved_at: raw.saved_at || null,
      masa_count: Array.isArray((raw.bootstrap || raw).masalar)
        ? (raw.bootstrap || raw).masalar.length
        : 0,
      urun_count: Array.isArray((raw.bootstrap || raw).urunler)
        ? (raw.bootstrap || raw).urunler.length
        : 0,
    };
  }

  putOfflineBootstrap(bootstrap) {
    if (!bootstrap || typeof bootstrap !== 'object' || bootstrap.ok !== true) {
      throw new Error('invalid_bootstrap');
    }
    if (!Array.isArray(bootstrap.masalar) || !bootstrap.masalar.length) {
      throw new Error('bootstrap_masalar_empty');
    }
    const payload = {
      saved_at: new Date().toISOString(),
      bootstrap,
    };
    writeJsonAtomic(this.bootstrapFile, payload);
    return {
      saved_at: payload.saved_at,
      bytes: Buffer.byteLength(JSON.stringify(payload), 'utf8'),
      masa_count: bootstrap.masalar.length,
      urun_count: Array.isArray(bootstrap.urunler) ? bootstrap.urunler.length : 0,
    };
  }

  getStaffCache() {
    const raw = readJson(this.staffCacheFile, null);
    if (!raw || typeof raw !== 'object') return null;
    const users = Array.isArray(raw.users) ? raw.users : [];
    if (!users.length) return null;
    return {
      saved_at: raw.saved_at || null,
      isletme_id: Number(raw.isletme_id || 0),
      isletme_adi: String(raw.isletme_adi || ''),
      vkm_granted: Number(raw.vkm_granted || 0),
      vkm_enabled: Number(raw.vkm_enabled || 0),
      expires_at: raw.expires_at || null,
      max_age_hours: Number(raw.max_age_hours || 0) || 48,
      users,
    };
  }

  putStaffCache(payload) {
    const src = payload && typeof payload === 'object' ? payload : {};
    const users = Array.isArray(src.users) ? src.users : [];
    const cleaned = [];
    for (const row of users) {
      if (!row || typeof row !== 'object') continue;
      const kadi = String(row.kullanici_adi || '').trim();
      if (!kadi) continue;
      cleaned.push({
        id: Number(row.id || row.kullanici_id || 0),
        kullanici_adi: kadi,
        email: String(row.email || '').trim(),
        ad_soyad: String(row.ad_soyad || '').trim(),
        rol: String(row.rol || 'garson').trim(),
        bigel_erisim: String(row.bigel_erisim || '').trim(),
        durum: row.durum == null || row.durum === '' ? 1 : Number(row.durum),
        sifre: String(row.sifre || ''),
        isletme_id: Number(row.isletme_id || src.isletme_id || 0),
        isletme_adi: String(row.isletme_adi || src.isletme_adi || ''),
        vkm_granted: Number(row.vkm_granted || src.vkm_granted || 0),
        vkm_enabled: Number(row.vkm_enabled || src.vkm_enabled || 0),
      });
    }
    if (!cleaned.length) {
      throw new Error('staff_cache_empty');
    }
    const out = {
      saved_at: new Date().toISOString(),
      isletme_id: Number(src.isletme_id || cleaned[0].isletme_id || 0),
      isletme_adi: String(src.isletme_adi || cleaned[0].isletme_adi || ''),
      vkm_granted: Number(src.vkm_granted || 0),
      vkm_enabled: Number(src.vkm_enabled || 0),
      expires_at: src.expires_at || src.expires_at_iso || null,
      max_age_hours: Number(src.max_age_hours || 0) || 48,
      personel_mesai_aktif: src.personel_mesai_aktif === true || src.personel_mesai_aktif === 1 || src.personel_mesai_aktif === '1',
      users: cleaned,
    };
    writeJsonAtomic(this.staffCacheFile, out);
    return { saved_at: out.saved_at, user_count: cleaned.length };
  }

  isPersonelMesaiAktif() {
    const truthy = (v) => v === true || v === 1 || v === '1';
    try {
      const meta = this.getMeta();
      if (meta && meta.personel_mesai_aktif != null) return truthy(meta.personel_mesai_aktif);
    } catch (_) {
      /* ignore */
    }
    try {
      const raw = readJson(this.staffCacheFile, null);
      if (raw && raw.personel_mesai_aktif != null) return truthy(raw.personel_mesai_aktif);
    } catch (_) {
      /* ignore */
    }
    try {
      const boot = this.getOfflineBootstrap();
      if (boot && boot.personel_mesai_aktif != null) return truthy(boot.personel_mesai_aktif);
    } catch (_) {
      /* ignore */
    }
    return false;
  }

  getMeta() {
    return readJson(this.metaFile, {});
  }

  setMeta(partial) {
    const next = { ...this.getMeta(), ...partial, updated_at: new Date().toISOString() };
    writeJsonAtomic(this.metaFile, next);
    return next;
  }

  listPrintJobs() {
    const q = readJson(this.printQueueFile, { jobs: [] });
    return Array.isArray(q.jobs) ? q.jobs : [];
  }

  enqueuePrint(job) {
    const jobs = this.listPrintJobs();
    const row = {
      id: String(job.id || randomUUID()),
      created_at: new Date().toISOString(),
      status: 'pending',
      attempts: 0,
      ...job,
    };
    jobs.push(row);
    writeJsonAtomic(this.printQueueFile, { jobs: jobs.slice(-500) });
    return row;
  }

  updatePrintJob(id, patch) {
    const jobs = this.listPrintJobs();
    const i = jobs.findIndex((j) => j.id === id);
    if (i < 0) return null;
    jobs[i] = { ...jobs[i], ...patch, updated_at: new Date().toISOString() };
    writeJsonAtomic(this.printQueueFile, { jobs });
    return jobs[i];
  }

  takePendingPrintJobs(limit = 5) {
    return this.listPrintJobs()
      .filter((j) => j.status === 'pending' || j.status === 'retry')
      .slice(0, limit);
  }

  listOutbox() {
    const q = readJson(this.outboxFile, { items: [] });
    return Array.isArray(q.items) ? q.items : [];
  }

  enqueueOutbox(item) {
    const items = this.listOutbox();
    const row = {
      id: String(item.id || randomUUID()),
      created_at: new Date().toISOString(),
      attempts: 0,
      status: 'pending',
      ...item,
    };
    items.push(row);
    writeJsonAtomic(this.outboxFile, { items: items.slice(-2000) });
    return row;
  }

  updateOutbox(id, patch) {
    const items = this.listOutbox();
    const i = items.findIndex((x) => x.id === id);
    if (i < 0) return null;
    items[i] = { ...items[i], ...patch, updated_at: new Date().toISOString() };
    writeJsonAtomic(this.outboxFile, { items });
    return items[i];
  }

  removeOutbox(id) {
    const items = this.listOutbox().filter((x) => x.id !== id);
    writeJsonAtomic(this.outboxFile, { items });
  }

  pendingOutbox(limit = 20) {
    return this.listOutbox()
      .filter((x) => x.status === 'pending' || x.status === 'retry')
      .slice(0, limit);
  }

  _readDevices() {
    const raw = readJson(this.devicesFile, { devices: [] });
    return Array.isArray(raw.devices) ? raw.devices : [];
  }

  _writeDevices(devices) {
    writeJsonAtomic(this.devicesFile, { devices: devices.slice(-80) });
  }

  listDevicesPublic() {
    return this._readDevices().map((d) => ({
      id: d.id,
      name: d.name || 'Cihaz',
      created_at: d.created_at || null,
      last_seen_at: d.last_seen_at || null,
    }));
  }

  addDevice(name, tokenHash) {
    const devices = this._readDevices();
    if (devices.length >= 40) {
      throw new Error('cihaz_limiti');
    }
    const row = {
      id: randomUUID(),
      name: String(name || 'Cihaz').trim().slice(0, 80) || 'Cihaz',
      token_hash: tokenHash,
      created_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
    };
    devices.push(row);
    this._writeDevices(devices);
    return { id: row.id, name: row.name, created_at: row.created_at };
  }

  revokeDevice(id) {
    const want = String(id || '');
    const devices = this._readDevices();
    const next = devices.filter((d) => d.id !== want);
    if (next.length === devices.length) return false;
    this._writeDevices(next);
    return true;
  }

  allowDeviceToken(presented) {
    return !!this._findDeviceByToken(presented);
  }

  _findDeviceByToken(presented) {
    const hash = hashDeviceToken(presented);
    if (!hash) return null;
    const devices = this._readDevices();
    const hit = devices.find((d) => d.token_hash && tokensEqualHex(d.token_hash, hash));
    if (!hit) return null;
    const prev = Date.parse(hit.last_seen_at || '') || 0;
    if (Date.now() - prev > 30000) {
      hit.last_seen_at = new Date().toISOString();
      this._writeDevices(devices);
    }
    return hit;
  }

  getBoundStaff(presented) {
    const hit = this._findDeviceByToken(presented);
    if (!hit) return null;
    const id = Number(hit.staff_user_id || 0);
    if (id <= 0) return null;
    return { kullanici_id: id, bound_at: Number(hit.staff_bound_at || 0) };
  }

  bindStaff(presented, user) {
    const hash = hashDeviceToken(presented);
    if (!hash) return false;
    const devices = this._readDevices();
    const hit = devices.find((d) => d.token_hash && tokensEqualHex(d.token_hash, hash));
    if (!hit) return false;
    const id = Number((user && (user.kullanici_id || user.id)) || 0);
    if (id <= 0) return false;
    hit.staff_user_id = id;
    hit.staff_bound_at = Date.now();
    hit.last_seen_at = new Date().toISOString();
    this._writeDevices(devices);
    return true;
  }

  clearBoundStaff(presented) {
    const devices = this._readDevices();
    const hash = hashDeviceToken(presented);
    if (!hash) return false;
    const hit = devices.find((d) => d.token_hash && tokensEqualHex(d.token_hash, hash));
    if (!hit) return false;
    delete hit.staff_user_id;
    delete hit.staff_bound_at;
    this._writeDevices(devices);
    return true;
  }
}

function hashDeviceToken(token) {
  const t = String(token || '').trim();
  if (!t) return '';
  return crypto.createHash('sha256').update('gm-lan-dev:' + t, 'utf8').digest('hex');
}

function hashPairPin(pin) {
  return crypto.createHash('sha256').update('gm-lan-pin:' + String(pin || ''), 'utf8').digest('hex');
}

function tokensEqualHex(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (!sa || !sb || sa.length !== sb.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(sa), Buffer.from(sb));
  } catch (_) {
    return false;
  }
}

module.exports = { LanStore, hashDeviceToken, hashPairPin };
