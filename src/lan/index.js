'use strict';

const path = require('path');
const fs = require('fs');
const yaml = require('js-yaml');
const crypto = require('crypto');
const { LanStore, hashDeviceToken, hashPairPin } = require('./store');
const { createLanHubServer, LAN_HUB_VERSION } = require('./hub-server');
const {
  probeCloudOnline,
  registerLanEndpoint,
  syncOutbox,
  resolveLanSnapshot,
} = require('./cloud-sync');
const { printJobLocal } = require('./print-local');
const { ensureLanHubFirewallRule } = require('./windows-firewall');
const { applyGarsonLocal, patchMasaKalemler, parseKalemler } = require('./garson-local');
const { authorizeGarsonOp } = require('./staff-authority');
const { buildLocalMutfakJobsFromDraft, jobsToQueueRows } = require('./print-from-draft');
const { syncStaffCacheFromPanel } = require('../setup/staff-cache-sync');

const DEFAULT_PORT = 8787;

function loadPrintCfg(configPath) {
  try {
    if (!configPath || !fs.existsSync(configPath)) return {};
    const cfg = yaml.load(fs.readFileSync(configPath, 'utf8'));
    return cfg && typeof cfg === 'object' ? cfg : {};
  } catch (_) {
    return {};
  }
}

class LanHubManager {
  /**
   * @param {{userData:string,configPath:string,appVersion?:string,lanPort?:number,preferredIp?:string,lanToken?:string,enabled?:boolean}} opts
   */
  constructor(opts) {
    this.userData = opts.userData;
    this.configPath = opts.configPath;
    this.appVersion = opts.appVersion || LAN_HUB_VERSION;
    this.lanPort = Number(opts.lanPort) || DEFAULT_PORT;
    this.preferredIp = opts.preferredIp || '';
    this.lanToken = opts.lanToken || '';
    this.localSecret = opts.localSecret || opts.lanLocalSecret || '';
    this.enabled = opts.enabled !== false;
    this.store = new LanStore(path.join(this.userData, 'lan'));
    try {
      const offlineDir = path.join(this.userData, 'offline');
      fs.mkdirSync(offlineDir, { recursive: true });
      this.store.offlineDir = offlineDir;
      this.store.bootstrapFile = path.join(offlineDir, 'bootstrap.json');
    } catch (eOff) {
      console.error('[GaziMenu LAN] offline dir:', eOff.message || eOff);
    }
    this._hub = null;
    this._server = null;
    this._timers = [];
    this._cloudOnline = false;
    this._snapshot = resolveLanSnapshot(this.preferredIp, this.lanPort);
    this._printWakeCb = null;
    this._hubEventCb = null;
    this._startedAt = Date.now();
    this._pair = null;
    this._pairLockUntil = 0;
    this._lastPairOk = null;
    this._localRev = 1;
    this._cloudGarson = null;
  }

  onGarsonCloud(cb) {
    this._cloudGarson = typeof cb === 'function' ? cb : null;
  }

  onPrintWake(cb) {
    this._printWakeCb = cb;
  }

  onHubEvent(cb) {
    this._hubEventCb = typeof cb === 'function' ? cb : null;
  }

  getStatus() {
    const snap = this._snapshot || {};
    const candidates = Array.isArray(snap.candidates)
      ? snap.candidates
          .map((c) => (typeof c === 'string' ? c : String((c && c.ip) || '')))
          .filter((ip) => ip && ip !== '0.0.0.0' && !ip.startsWith('127.'))
      : [];
    let lanIp = String(snap.lan_ip || '').trim();
    if (!lanIp || lanIp === '0.0.0.0') {
      lanIp = candidates[0] || '';
    }
    const lanPort = Number(snap.lan_port) || this.lanPort || DEFAULT_PORT;
    return {
      enabled: this.enabled,
      listening: !!this._server,
      lan_ip: lanIp,
      lan_port: lanPort,
      lan_base_url: lanIp ? `http://${lanIp}:${lanPort}` : '',
      ws_url: lanIp ? `ws://${lanIp}:${lanPort}/ws` : '',
      candidates,
      cloud_online: this._cloudOnline,
      clients: this._hub ? this._hub.clientCount() : 0,
      uptime_sec: Math.max(0, Math.floor((Date.now() - this._startedAt) / 1000)),
      version: this.appVersion,
      hub_version: LAN_HUB_VERSION,
    };
  }

  refreshSnapshot() {
    this._snapshot = resolveLanSnapshot(this.preferredIp, this.lanPort);
    this.store.setMeta(this._snapshot);
    return this._snapshot;
  }

  async start() {
    if (!this.enabled) return { ok: false, reason: 'disabled' };
    if (this._server) return { ok: true, already: true, ...this.getStatus() };

    this.refreshSnapshot();
    const cfg = loadPrintCfg(this.configPath);
    // Hub LAN'da dinler; kimlik yalnız eşleşmiş cihaz token'ı.
    const bindHost = '0.0.0.0';

    this._hub = createLanHubServer({
      store: this.store,
      getStatus: () => this.getStatus(),
      getPrintConfig: () => loadPrintCfg(this.configPath),
      completePair: (pin, name) => this.completePairing(pin, name),
      onGarsonOp: (op, ctx) => this.handleGarsonOp(op, ctx),
      onPrintWake: () => {
        if (typeof this._printWakeCb === 'function') this._printWakeCb();
      },
      onHubEvent: (msg) => {
        if (typeof this._hubEventCb === 'function') this._hubEventCb(msg);
      },
      localSecret: this.localSecret || '',
    });

    await new Promise((resolve, reject) => {
      this._server = this._hub.server;
      this._server.once('error', reject);
      this._server.listen(this.lanPort, bindHost, () => {
        this._server.removeListener('error', reject);
        resolve();
      });
    });

    console.error(
      `[GaziMenu LAN] Hub dinleniyor: ${this._snapshot.lan_base_url || `http://0.0.0.0:${this.lanPort}`} (ws /ws)`
    );

    if (bindHost === '0.0.0.0') {
      ensureLanHubFirewallRule({
        port: this.lanPort,
        exePath: process.execPath || '',
      })
        .then((fw) => {
          if (fw && fw.ok && !fw.skipped) {
            console.error(`[GaziMenu LAN] Guvenlik duvari Private TCP ${fw.port}`);
          } else if (fw && !fw.ok) {
            console.error(
              '[GaziMenu LAN] Guvenlik duvari kurali yazilamadi (kurulum NSIS / yonetici). ' +
                (fw.detail || fw.reason || '')
            );
          }
        })
        .catch(() => {});
    }

    // İlk internet senkronu + IP kaydı
    await this.tickOnlineCycle(true);

    // Periyodik: IP yenile, buluta kaydet, outbox flush, yerel yazdırma kuyruğu
    this._timers.push(setInterval(() => this.tickOnlineCycle(false).catch(() => {}), 45000));
    // 2.5sn boş kuyruk tarama zayıf kiosk'ta gereksiz wake; 8sn yeterli
    this._timers.push(setInterval(() => this.drainLocalPrintQueue().catch(() => {}), 8000));

    return { ok: true, ...this.getStatus(), cfg_okc: !!(cfg.okc && cfg.okc.enabled) };
  }

  async tickOnlineCycle(forceRegister) {
    this.refreshSnapshot();
    const cfg = loadPrintCfg(this.configPath);
    const apiUrl = String(cfg.api_url || '').trim();
    const token = String(cfg.token || '').trim();
    const cihaz = String(cfg.cihaz_kimligi || '').trim();

    this._cloudOnline = await probeCloudOnline(apiUrl, token, 7000);

    let cihazKimligi = cihaz;
    if (!cihazKimligi) {
      try {
        const { resolveCihazKimligi } = require('../agent/config');
        const configDir = path.dirname(this.configPath);
        cihazKimligi = resolveCihazKimligi(configDir, '').id || '';
      } catch (_) {
        cihazKimligi = '';
      }
    }

    if (this._cloudOnline && this._snapshot.lan_ip) {
      const shouldRegister =
        forceRegister ||
        this.store.getMeta().last_registered_ip !== this._snapshot.lan_ip ||
        Date.now() - Number(this.store.getMeta().last_register_at || 0) > 4 * 60 * 1000;

      if (shouldRegister) {
        const reg = await registerLanEndpoint({
          apiUrl,
          token,
          cihazKimligi,
          lanIp: this._snapshot.lan_ip,
          lanPort: this._snapshot.lan_port,
          version: this.appVersion,
          online: true,
        });
        if (reg.ok) {
          this.store.setMeta({
            last_registered_ip: this._snapshot.lan_ip,
            last_register_at: Date.now(),
            last_register_ok: true,
          });
          console.error(`[GaziMenu LAN] IP veritabanina kaydedildi: ${this._snapshot.lan_base_url}`);
        } else {
          this.store.setMeta({ last_register_ok: false, last_register_error: reg.reason || '' });
        }
      }

      const panelBase = String(cfg.panel_base_url || '').trim();
      await syncOutbox(this.store, { apiUrl, token, panelBaseUrl: panelBase });

      const lastStaff = Number(this.store.getMeta().last_staff_cache_at || 0);
      if (forceRegister || Date.now() - lastStaff > 10 * 60 * 1000) {
        try {
          const staff = await syncStaffCacheFromPanel(this.userData, { lanHub: this });
          if (staff && staff.ok) {
            this.store.setMeta({ last_staff_cache_at: Date.now(), last_staff_cache_ok: true });
          } else {
            this.store.setMeta({
              last_staff_cache_at: Date.now(),
              last_staff_cache_ok: false,
              last_staff_cache_error: (staff && staff.reason) || '',
            });
          }
        } catch (eStaff) {
          this.store.setMeta({
            last_staff_cache_error: String((eStaff && eStaff.message) || eStaff),
          });
        }
      }
    }

    return this.getStatus();
  }

  async drainLocalPrintQueue() {
    const cfg = loadPrintCfg(this.configPath);
    const jobs = this.store.takePendingPrintJobs(3);
    for (const job of jobs) {
      if (job.status === 'done') continue;
      const result = await printJobLocal(job, cfg);
      const attempts = (job.attempts || 0) + 1;
      this.store.updatePrintJob(job.id, {
        status: result.ok ? 'done' : attempts >= 8 ? 'dead' : 'retry',
        attempts,
        last_result: result,
      });
      if (result.ok && job.cloud_ack && job.kuyruk_id) {
        this.store.enqueueOutbox({ kind: 'print_ack', kuyruk_id: job.kuyruk_id });
      }
    }
  }

  startPairing() {
    const now = Date.now();
    if (now < this._pairLockUntil) {
      return {
        ok: false,
        error: 'pair_kilitli',
        lock_remaining_ms: this._pairLockUntil - now,
      };
    }
    this._lastPairOk = null;
    const pin = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const ttlMs = 90 * 1000;
    this._pair = {
      pin,
      pinHash: hashPairPin(pin),
      expiresAt: now + ttlMs,
      fails: 0,
    };
    const st = this.getStatus();
    const ip = String(st.lan_ip || '').trim();
    const port = Number(st.lan_port) || this.lanPort || DEFAULT_PORT;
    const pairUrls = this._pairUrls(ip, port, pin);
    return {
      ok: true,
      pin,
      ttl_ms: ttlMs,
      expires_at: this._pair.expiresAt,
      lan_ip: ip,
      lan_port: port,
      ...pairUrls,
    };
  }

  _pairUrls(ip, port, pin) {
    const qs =
      'ip=' +
      encodeURIComponent(String(ip || '')) +
      '&port=' +
      encodeURIComponent(String(port || DEFAULT_PORT));
    return {
      pair_url: 'gazimenu://lan-pair?' + qs,
      pair_qr_url: 'http://' + String(ip || '127.0.0.1') + ':' + String(port || DEFAULT_PORT) + '/v1/pair-open?' + qs,
    };
  }

  pairingStatus() {
    const now = Date.now();
    const last = this._lastPairOk;
    const recentlyPaired = !!(last && now - last.at < 8000);
    if (recentlyPaired) this._lastPairOk = null;
    if (now < this._pairLockUntil) {
      return {
        ok: true,
        active: false,
        locked: true,
        lock_remaining_ms: this._pairLockUntil - now,
      };
    }
    if (!this._pair || now > this._pair.expiresAt) {
      this._pair = null;
      return {
        ok: true,
        active: false,
        paired: recentlyPaired,
        cihaz_adi: recentlyPaired && last ? last.cihaz_adi : undefined,
      };
    }
    const st = this.getStatus();
    return {
      ok: true,
      active: true,
      pin: this._pair.pin,
      remaining_ms: Math.max(0, this._pair.expiresAt - now),
      expires_at: this._pair.expiresAt,
      lan_ip: st.lan_ip || '',
      lan_port: st.lan_port || this.lanPort,
      ...this._pairUrls(st.lan_ip || '', st.lan_port || this.lanPort, this._pair.pin),
    };
  }

  completePairing(pin, name) {
    const now = Date.now();
    if (now < this._pairLockUntil) {
      return { ok: false, error: 'pair_kilitli', lock_remaining_ms: this._pairLockUntil - now };
    }
    if (!this._pair || now > this._pair.expiresAt) {
      this._pair = null;
      return { ok: false, error: 'pin_suresi_doldu' };
    }
    const got = hashPairPin(String(pin || '').replace(/\D/g, '').slice(0, 6));
    let okPin = false;
    try {
      const a = Buffer.from(String(got || ''));
      const b = Buffer.from(String(this._pair.pinHash || ''));
      okPin = a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
    } catch (_) {
      okPin = false;
    }
    if (!okPin) {
      this._pair.fails = (this._pair.fails || 0) + 1;
      if (this._pair.fails >= 5) {
        this._pairLockUntil = now + 5 * 60 * 1000;
        this._pair = null;
        return { ok: false, error: 'pair_kilitli', lock_remaining_ms: 5 * 60 * 1000 };
      }
      return { ok: false, error: 'pin_yanlis', kalan: 5 - this._pair.fails };
    }
    const deviceToken = crypto.randomBytes(32).toString('hex');
    let device;
    try {
      device = this.store.addDevice(name, hashDeviceToken(deviceToken));
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
    this._pair = null;
    this._lastPairOk = { at: now, cihaz_id: device.id, cihaz_adi: device.name };
    const st = this.getStatus();
    return {
      ok: true,
      cihaz_id: device.id,
      cihaz_adi: device.name,
      device_token: deviceToken,
      lan_ip: st.lan_ip || '',
      lan_port: st.lan_port || this.lanPort,
      header: 'X-GM-Device-Token',
      ws_auth: 'message',
    };
  }

  cancelPairing() {
    this._pair = null;
    return { ok: true, cancelled: true, active: false };
  }

  listPairedDevices() {
    return { ok: true, devices: this.store.listDevicesPublic() };
  }

  revokePairedDevice(id) {
    const gone = this.store.revokeDevice(id);
    return { ok: gone, revoked: gone };
  }

  broadcastEvent(type, extra) {
    extra = extra && typeof extra === 'object' ? extra : {};
    const masaId = parseInt(extra.masa_id, 10) || 0;
    const adet = extra.adisyon_adet;
    if (masaId > 0 && (adet === 0 || adet === '0') && this.store) {
      try {
        patchMasaKalemler(this.store, masaId, []);
      } catch (_) {
        /* ignore */
      }
    }
    if (!this._hub || typeof this._hub.publish !== 'function') {
      return { ok: false, error: 'lan_hub_kapali' };
    }
    return this._hub.publish(type, extra);
  }

  async _relayGarsonCloud(applied, op) {
    const cloudData = await Promise.resolve(this._cloudGarson(applied.relay));
    if (!cloudData || typeof cloudData !== 'object') return;
    const d = cloudData.data && typeof cloudData.data === 'object' ? cloudData.data : cloudData;
    const masaId =
      parseInt((op && op.masa_id) || (applied && applied.masa_id) || 0, 10) || 0;
    if (Array.isArray(d.kalemler) && masaId > 0) {
      try {
        patchMasaKalemler(this.store, masaId, d.kalemler);
      } catch (_) {
        /* ignore */
      }
      this.broadcastEvent('siparis', {
        source: 'lan_garson',
        masa_id: masaId,
        changed: true,
        rev: this._localRev,
      });
    }
  }

  enqueueLocalMutfakFromOp(op) {
    const kind = String((op && op.islem) || '').trim().toLowerCase();
    const sub = String((op && (op.siparis_islem || op.islem_detay || op.cek_islem)) || '')
      .trim()
      .toLowerCase();
    const printOps =
      kind === 'siparis' && (sub === 'taslak_gonder' || sub === 'hizli_toplu_ekle' || sub === 'ekle');
    if (!printOps) return 0;
    const boot = this.store.getOfflineBootstrap();
    if (!boot) return 0;
    let kalemler = parseKalemler(op && op.kalemler);
    if (sub === 'ekle' && !kalemler.length) {
      kalemler = [
        {
          tip: 'urun',
          urun_id: op.urun_id,
          id: op.urun_id,
          adet: op.adet || 1,
          ad: op.urun_adi,
          fiyat: op.fiyat,
          kategori_id: op.kategori_id,
        },
      ];
    }
    if (!kalemler.length) return 0;
    const masaId = parseInt((op && op.masa_id) || 0, 10) || 0;
    const masa = (boot.masalar || []).find(
      (m) => parseInt((m && (m.id || m.masa_id)) || 0, 10) === masaId
    );
    const jobs = buildLocalMutfakJobsFromDraft(boot, kalemler, {
      isletme: boot.isletme_adi || boot.isletme || '',
      masa: (masa && (masa.ad || masa.masa_adi || masa.adi)) || (masaId ? `Masa #${masaId}` : ''),
      garson: String(
        (op && (op.personel_isim || op.garson || op.ad_soyad)) ||
          boot.kullanici_adi ||
          boot.ad_soyad ||
          ''
      ).trim(),
    });
    const rows = jobsToQueueRows(jobs);
    if (!rows.length) return 0;
    for (const row of rows) this.store.enqueuePrint(row);
    this.drainLocalPrintQueue().catch(() => {});
    console.error(`[GaziMenu LAN] yerel mutfak fis: ${rows.length} yazici`);
    return rows.length;
  }

  async handleGarsonOp(op, ctx) {
    this._localRev = (this._localRev || 0) + 1;
    const auth = authorizeGarsonOp({
      store: this.store,
      op,
      presented: ctx && ctx.presented,
      loopback: !!(ctx && ctx.loopback),
    });
    if (!auth || !auth.ok) {
      return {
        status: 'error',
        durum: 'hata',
        mesaj: (auth && auth.mesaj) || 'Yetkisiz',
        error: (auth && auth.error) || 'yetkisiz',
      };
    }
    op = auth.op || op;
    const applied = applyGarsonLocal(this.store, op, () => this._localRev);
    const isListele =
      String((op && (op.siparis_islem || op.islem_detay)) || '').toLowerCase() === 'listele';

    if (applied && applied.broadcast && !isListele) {
      this.broadcastEvent(applied.broadcast.type || 'siparis', applied.broadcast);
    }

    let printed = 0;
    try {
      printed = this.enqueueLocalMutfakFromOp(op);
    } catch (ePrint) {
      console.error('[GaziMenu LAN] yerel mutfak fis:', ePrint && ePrint.message ? ePrint.message : ePrint);
    }
    if (applied && applied.relay && applied.relay.fields) {
      applied.relay.fields.lan_relay = 1;
      applied.relay.fields.yerel_yazdir = 1;
      if (printed > 0) {
        applied.relay.fields.yerel_basildi = 1;
      } else {
        delete applied.relay.fields.yerel_basildi;
        delete applied.relay.fields.local_printed;
      }
    }

    const local = (applied && applied.response) || { status: 'error', mesaj: 'garson_bos' };

    if (applied && applied.relay && typeof this._cloudGarson === 'function') {
      if (isListele) {
        try {
          const cloudData = await Promise.resolve(this._cloudGarson(applied.relay));
          if (cloudData && typeof cloudData === 'object' && cloudData.data) {
            const d = cloudData.data;
            const masaId =
              parseInt((op && op.masa_id) || (applied && applied.masa_id) || 0, 10) || 0;
            if (Array.isArray(d.kalemler) && masaId > 0) {
              try {
                patchMasaKalemler(this.store, masaId, d.kalemler);
              } catch (_) {
                /* ignore */
              }
            }
            if (cloudData.ok) {
              return Object.assign({}, local, d, {
                status: d.status || local.status || 'ok',
                durum: d.durum || local.durum || 'tamam',
                source: 'lan+panel',
                kalemler:
                  Array.isArray(d.kalemler) && d.kalemler.length ? d.kalemler : local.kalemler,
              });
            }
          }
        } catch (e) {
          console.error('[GaziMenu LAN] garson bulut:', e && e.message ? e.message : e);
        }
        return local;
      }

      this._relayGarsonCloud(applied, op).catch((e) => {
        console.error('[GaziMenu LAN] garson bulut:', e && e.message ? e.message : e);
      });
    }

    return local;
  }

  stop() {
    for (const t of this._timers) clearInterval(t);
    this._timers = [];
    if (this._server) {
      try {
        this._server.close();
      } catch (_) {
        /* ignore */
      }
      this._server = null;
    }
    this._hub = null;
  }
}

module.exports = {
  LanHubManager,
  DEFAULT_PORT,
  LAN_HUB_VERSION,
};
