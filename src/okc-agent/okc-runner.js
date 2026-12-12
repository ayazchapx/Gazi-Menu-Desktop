'use strict';

const { OKC_AGENT_VERSION, loadOkcConfig, deriveOkcWakeUrl, resolveOkcFromConfig } = require('./config');
const { getJson, postJson, postForm } = require('../agent/http');
const { createOkcClient } = require('./client-factory');
const { OkcWsBridge } = require('./ws-bridge');
const { refreshDesktopConfigFromPanel, patchOkcCihaz, fetchPanelOkcCihaz, loadYamlConfig } = require('../setup/startup-sync');
const { flattenOkcCihaz, isBekoCloudCihaz, mergeLivePreferred, scoreCihaz } = require('./okc-cihaz-normalize');

function sleep(sec) {
  return new Promise((r) => setTimeout(r, sec * 1000));
}

function logLine(level, event, detail) {
  const ts = new Date().toISOString();
  const extra = detail && Object.keys(detail).length ? ` ${JSON.stringify(detail)}` : '';
  console.error(`[okc-agent ${ts}] ${level} ${event}${extra}`);
}

class OkcAgentRunner {
  constructor(configPath) {
    this.configPath = configPath;
    this._stop = false;
    this._startedAt = Date.now();
    this._wsBridge = null;
    this._pairingBusy = false;
    this._lastAutoPairAt = 0;
    this._liveCihaz = null;
    this._liveAt = 0;
    this._liveSource = '';
  }

  stop() {
    this._stop = true;
    if (this._wsBridge) this._wsBridge.stop();
  }

  _resolve() {
    const cfg = loadOkcConfig(this.configPath);
    if (!cfg) throw new Error(`Config okunamadi: ${this.configPath}`);
    return resolveOkcFromConfig(this.configPath, cfg);
  }

  async _syncCihazDurum(url, token, state) {
    try {
      const safe = { ...(state || {}) };
      // PHP bunları okc_entegrasyon_json.connection_type'a yazıyor — yapılandırmayı ezme
      delete safe.mode;
      delete safe.connection_type;
      delete safe.baglanti_tipi;
      await postJson(url, token, { islem: 'cihaz_durum', ...safe }, 15000);
    } catch (e) {
      logLine('warn', 'cihaz_durum_sync_fail', { err: String(e.message || e) });
    }
  }

  async _postTamam(url, token, kuyrukId, sonuc) {
    const resp = await postJson(url, token, { islem: 'tamam', kuyruk_id: kuyrukId, sonuc }, 20000);
    if (resp && resp.status === 'error') {
      throw new Error(String(resp.mesaj || 'Kuyruk tamamlanamadi'));
    }
  }

  async _postBasarisiz(url, token, kuyrukId, neden, sonuc) {
    await postJson(url, token, { islem: 'basarisiz', kuyruk_id: kuyrukId, neden, sonuc }, 20000);
  }

  async _postIlerleme(url, token, kuyrukId, sonuc) {
    await postJson(url, token, { islem: 'ilerleme', kuyruk_id: kuyrukId, sonuc }, 15000);
  }

  async _wakePoll(wakeUrl, token, rev) {
    try {
      const u = `${wakeUrl}${wakeUrl.includes('?') ? '&' : '?'}rev=${encodeURIComponent(String(rev))}&t=12`;
      const data = await getJson(u, token, 20000);
      if (data && data.changed) return parseInt(data.rev, 10) || rev + 1;
    } catch (_) {
      /* ignore */
    }
    return rev;
  }

  async _maybeAutoPairPavo(url, token, configDir, cihaz) {
    if (!cihaz || this._pairingBusy) return;
    const now = Date.now();
    if (now - this._lastAutoPairAt < 30000) return;
    this._lastAutoPairAt = now;
    this._pairingBusy = true;

    let client;
    try {
      client = createOkcClient('pavo', cihaz, configDir, {
        onPairingProgress: (detail) => logLine('info', 'pavo_auto_pairing', detail),
      });
      if (typeof client.runPairing === 'function') {
        await client.runPairing();
      } else if (typeof client.executePairingOnly === 'function') {
        await client.executePairingOnly();
      }
      await this._syncCihazDurum(url, token, client.getStateForSync());
      logLine('info', 'pavo_auto_pair_ok', {});
    } catch (e) {
      logLine('warn', 'pavo_auto_pair_fail', { err: String(e.message || e) });
    } finally {
      this._pairingBusy = false;
    }
  }

  async _loadLiveCihaz(force) {
    if (!force && this._liveCihaz && Date.now() - this._liveAt < 8000) {
      return this._liveCihaz;
    }
    try {
      const fetched = await fetchPanelOkcCihaz(this.configPath, { cacheToYaml: true });
      if (fetched && fetched.ok && fetched.cihaz) {
        this._liveCihaz = fetched.cihaz;
        this._liveAt = Date.now();
        this._liveSource = fetched.source || '';
        logLine('info', 'okc_live_cihaz', {
          source: this._liveSource,
          connection_type: String(fetched.cihaz.connection_type || ''),
          cloud: isBekoCloudCihaz(fetched.cihaz),
          has_client_id: Boolean(fetched.cihaz.client_id),
          score: fetched.score,
        });
        return this._liveCihaz;
      }
    } catch (e) {
      logLine('warn', 'okc_live_cihaz_fail', { err: String(e.message || e) });
    }
    return this._liveCihaz;
  }

  _yamlCihaz() {
    try {
      const cfg = loadYamlConfig(this.configPath);
      return (cfg.okc && cfg.okc.cihaz) || {};
    } catch (_) {
      return {};
    }
  }

  async _processJob(url, token, job, configDir) {
    const kuyrukId = parseInt(job.kuyruk_id, 10);
    const fis = job.fis || {};
    const live = await this._loadLiveCihaz(false);
    const cihaz = mergeLivePreferred(live, job.cihaz || {}, this._yamlCihaz());
    logLine('info', 'okc_job_cihaz', {
      connection_type: String(cihaz.connection_type || ''),
      cloud: isBekoCloudCihaz(cihaz),
      has_client_id: Boolean(cihaz.client_id),
      live_source: this._liveSource || '',
      job_score: scoreCihaz(flattenOkcCihaz(job.cihaz || {})),
      fis_items: Array.isArray(fis.items) ? fis.items.length : 0,
      odeme_tipi: String(fis.odeme_tipi || fis.odeme_yontemi || ''),
      adisyon_id: fis.adisyon_id || job.adisyon_id || '',
    });
    const marka = String(job.marka || cihaz.marka || fis.marka || 'pavo').toLowerCase();
    const pairingOnly = fis.islem === 'pairing_only' || fis.kaynak === 'pairing_only';
    const pingOnly = fis.islem === 'ping_only' || fis.kaynak === 'ping_only';

    let client;
    try {
      client = createOkcClient(marka, cihaz, configDir, {
        onPairingProgress: async (detail) => {
          logLine('info', `${marka}_pairing`, { kuyruk_id: kuyrukId, ...detail });
          const reportProgress =
            pairingOnly ||
            fis.auto_pair_before_sale ||
            fis.force_pairing ||
            fis.verify_device_before_sale;
          if (reportProgress) {
            const stage = String(detail.stage || '');
            const brandLabel = marka === 'beko' ? 'Beko' : marka === 'pavo' ? 'Pavo' : marka.toUpperCase();
            const progress = {
              pairing_progress: detail,
              pairing_pending: stage !== 'paired' && stage !== 'device_ready',
            };
            if (stage === 'device_probe') {
              progress.card_payment_phase = 'cihaz_dogrulaniyor';
              progress.card_payment_message = `${brandLabel} cihazi sorgulaniyor…`;
            } else if (stage === 'await_device' || stage === 'polling' || stage === 'new_fingerprint') {
              progress.card_payment_phase = 'eslestirme_bekliyor';
              progress.card_payment_message = `${brandLabel} cihazinda Eslestir tusuna basin…`;
            } else if (stage === 'paired' || stage === 'device_ready') {
              progress.card_payment_phase = 'eslestirme_tamam';
              progress.card_payment_message = 'Cihaz dogrulandi, odeme gonderiliyor…';
            }
            try {
              await this._postIlerleme(url, token, kuyrukId, progress);
              if (
                (stage === 'device_ready' || stage === 'paired') &&
                client &&
                typeof client.getStateForSync === 'function'
              ) {
                await this._syncCihazDurum(url, token, client.getStateForSync());
              }
            } catch (_) {
              /* ignore */
            }
          }
        },
        onCardProgress: async (partial) => {
          await this._postIlerleme(url, token, kuyrukId, partial);
          // Beko Cloud: her ilerleme adiminda cihaz_durum senkronu satisi yavaslatir / WIRE ezebilir
          if (marka !== 'beko' && typeof client.getStateForSync === 'function') {
            await this._syncCihazDurum(url, token, client.getStateForSync());
          }
        },
      });
    } catch (e) {
      await this._postBasarisiz(url, token, kuyrukId, String(e.message || e));
      return;
    }

    try {
      if (job.resume_sonuc && typeof job.resume_sonuc === 'object') {
        fis.resume_sonuc = job.resume_sonuc;
      }
      // Ajan kuyrugu (UniCloud): UI patch yok — fis'ten avans/collect cikar
      if (marka === 'pavo' && fis && typeof fis === 'object') {
        try {
          const { normalizePavoPartialSaleFis } = require('./pavo-rest-utils');
          const uiHint = {
            tutar: fis.pavo_collect_amount || fis.odenecek_tutar || fis.collect_amount || 0,
            nakit_tutar: fis.nakit_tutar || 0,
            kart_tutar: fis.kart_tutar || fis.pavo_collect_card_amount || 0,
            odeme_tipi: fis.odeme_tipi || fis.odeme_yontemi || '',
            odeme_modu: fis.panel_odeme_modu || fis.odeme_modu || '',
            onceki_tahsilat: fis.pavo_prior_paid || fis.onceki_tahsilat || 0,
            force_advance:
              fis.pavo_advance === true ||
              fis.pavo_flow === 'advance_sale' ||
              Number(fis.pavo_prior_paid || 0) > 0.009,
          };
          normalizePavoPartialSaleFis(fis, uiHint);
          logLine('info', 'pavo_fis_normalized', {
            kuyruk_id: kuyrukId,
            flow: fis.pavo_flow || fis.pavo_sale_flow,
            collect: fis.pavo_collect_amount,
            items: Array.isArray(fis.items) ? fis.items.length : 0,
            total: fis.total_price,
            party: fis.CustomerParty && fis.CustomerParty.TaxNumber,
          });
        } catch (eNorm) {
          logLine('warn', 'pavo_fis_normalize_fail', { err: String(eNorm && eNorm.message) });
        }
      }
      let sonuc;
      if (pingOnly && typeof client.executePing === 'function') {
        sonuc = await client.executePing();
      } else if (pairingOnly) {
        sonuc = await client.executePairingOnly(fis);
      } else {
        const path = client && typeof client.isCloud === 'function' && client.isCloud() ? 'cloud' : 'wire';
        logLine('info', `${marka}_sale_path`, {
          kuyruk_id: kuyrukId,
          path,
          connection_type: String(cihaz.connection_type || ''),
          has_client_id: Boolean(cihaz.client_id || cihaz.cloud_client_id),
          terminal_id: String(cihaz.terminal_id || '').slice(0, 12),
        });
        sonuc = await client.executeSale(fis);
      }
      await this._syncCihazDurum(url, token, client.getStateForSync());
      await this._postTamam(url, token, kuyrukId, sonuc);
      logLine('info', pingOnly ? `${marka}_ping_ok` : pairingOnly ? `${marka}_pairing_ok` : `${marka}_sale_ok`, {
        kuyruk_id: kuyrukId,
        adisyon: job.adisyon_id,
        marka,
      });
    } catch (e) {
      await this._syncCihazDurum(url, token, client.getStateForSync());
      const msg = String(e.message || e);
      const iptal = /iptal|vazgec|vazgeç|abandon|tamamlanmad[ıi]/i.test(msg);
      const debug = e && e.pairingDebug ? { pairing_debug: e.pairingDebug } : {};
      // Beko Cloud: UI kapandiysa POS'ta yetim sepet kalmasin
      try {
        if (
          marka === 'beko' &&
          client &&
          typeof client.isCloud === 'function' &&
          client.isCloud() &&
          client._lastBasketId &&
          typeof client.cloud === 'function'
        ) {
          await client.cloud().deleteBasket(client._lastBasketId).catch(() => null);
        }
      } catch (_) {
        /* ignore */
      }
      await this._postBasarisiz(url, token, kuyrukId, msg, {
        error: msg,
        marka,
        card_pending: false,
        phase: iptal ? 'iptal' : 'basarisiz',
        card_payment_phase: iptal ? 'iptal' : 'basarisiz',
        card_payment_message: msg,
        beko_path:
          marka === 'beko' && client && typeof client.isCloud === 'function'
            ? client.isCloud()
              ? 'cloud'
              : 'wire'
            : '',
        basket_id: (client && client._lastBasketId) || '',
        ...debug,
      });
      logLine('warn', `${marka}_sale_fail`, {
        kuyruk_id: kuyrukId,
        err: msg,
        iptal,
        beko_path:
          marka === 'beko' && client && typeof client.isCloud === 'function'
            ? client.isCloud()
              ? 'cloud'
              : 'wire'
            : '',
        basket_id: (client && client._lastBasketId) || '',
      });
    }
  }

  async run() {
    let resolved = this._resolve();
    if (!resolved.enabled || !resolved.url || !resolved.token) {
      logLine('info', 'okc_agent_disabled', {
        hint: 'config.yaml icinde okc.api_url ve okc.token gerekli; panelden OKC aktif mi kontrol edin',
      });
      return;
    }

    let { url, token, pollSec, configDir, wakeSec } = resolved;
    const wakeUrl = deriveOkcWakeUrl(url);
    let panelRev = 0;

    logLine('info', 'okc_agent_start', { version: OKC_AGENT_VERSION, url: url.split('?')[0] });

    const applyResolved = () => {
      resolved = this._resolve();
      if (resolved.enabled && resolved.url && resolved.token) {
        url = resolved.url;
        token = resolved.token;
        pollSec = resolved.pollSec;
        configDir = resolved.configDir;
        wakeSec = resolved.wakeSec;
      }
    };

    try {
      const ref = await refreshDesktopConfigFromPanel(this.configPath);
      if (ref.ok && ref.changed) {
        applyResolved();
        logLine('info', 'okc_config_refreshed', { source: 'start' });
      }
    } catch (eStartSync) {
      logLine('warn', 'okc_config_refresh_fail', {
        source: 'start',
        err: String(eStartSync.message || eStartSync),
      });
    }
    await this._loadLiveCihaz(true);

    this._wsBridge = resolved.ws ? await OkcWsBridge.start(url, token, logLine) : null;

    let lastHeartbeatAt = 0;
    const sendHeartbeat = async () => {
      const uptime = Math.floor((Date.now() - this._startedAt) / 1000);
      try {
        const resp = await postJson(
          url,
          token,
          { islem: 'heartbeat', versiyon: OKC_AGENT_VERSION, uptime_sec: uptime },
          12000
        );
        if (resp && resp.cihaz) {
          const flat = flattenOkcCihaz(resp.cihaz);
          const yamlNow = this._yamlCihaz();
          const {
            isExplicitWireType,
            isBekoCloudCihaz,
            hasTokenCloudCredentials,
          } = require('./okc-cihaz-normalize');
          // Panel açıkça Kablolu seçtiyse yaml tipini WIRE yap (Cloud kimlikleri kalsın, tip değişsin)
          if (isExplicitWireType(flat)) {
            const wireMerged = {
              ...yamlNow,
              ...flat,
              connection_type: flat.connection_type || flat.baglanti_tipi || 'WIRE',
            };
            this._liveCihaz = wireMerged;
            this._liveAt = Date.now();
            this._liveSource = 'heartbeat';
            try {
              patchOkcCihaz(this.configPath, {
                connection_type: wireMerged.connection_type,
                bridge_url: wireMerged.bridge_url || 'http://127.0.0.1:18787',
              });
            } catch (_) {
              /* ignore */
            }
          } else if (
            (isBekoCloudCihaz(yamlNow) || hasTokenCloudCredentials(yamlNow)) &&
            !isBekoCloudCihaz(flat) &&
            !hasTokenCloudCredentials(flat)
          ) {
            /* Cloud yaml'ı zayıf panel kaydıyla ezme */
          } else if (scoreCihaz(flat) >= 4) {
            this._liveCihaz = flat;
            this._liveAt = Date.now();
            this._liveSource = 'heartbeat';
            try {
              patchOkcCihaz(this.configPath, flat);
            } catch (_) {
              /* ignore */
            }
          }
        }
        if (resp && resp.pavo_pairing_needed && resp.cihaz) {
          this._maybeAutoPairPavo(url, token, configDir, resp.cihaz).catch(() => {});
        }
        return resp;
      } catch (e) {
        const status = e && e.status ? parseInt(e.status, 10) : 0;
        logLine('warn', 'okc_heartbeat_fail', { err: String(e.message || e), status: status || undefined });
        if (status === 401 || status === 403) {
          try {
            const ref = await refreshDesktopConfigFromPanel(this.configPath);
            if (ref.ok && ref.changed) {
              applyResolved();
              logLine('info', 'okc_config_refreshed', { source: 'auth' });
              return await postJson(
                url,
                token,
                { islem: 'heartbeat', versiyon: OKC_AGENT_VERSION, uptime_sec: uptime },
                12000
              );
            }
          } catch (refreshErr) {
            logLine('warn', 'okc_config_refresh_fail', { err: String(refreshErr.message || refreshErr) });
          }
        }
        return null;
      }
    };
    await sendHeartbeat();
    lastHeartbeatAt = Date.now();

    // Kirada kilitli isler (crash/lease) → POS'a hicbir sey gitmez; bir kez serbest dene
    try {
      const metrik = await postJson(url, token, { islem: 'metrik' }, 12000);
      const kirada = metrik && Number(metrik.kirada || 0);
      const bekleyen = metrik && Number(metrik.bekleyen || 0);
      if (kirada > 0) {
        logLine('warn', 'okc_kuyruk_kirada', { kirada, bekleyen, hint: 'lease kilitli olabilir' });
        try {
          const freed = await postJson(url, token, { islem: 'kirada_serbest' }, 15000);
          if (freed && freed.status === 'ok') {
            logLine('info', 'okc_kirada_serbest', freed);
          } else {
            logLine('warn', 'okc_kirada_serbest_yok', {
              hint: 'Panel okc_ajan.php kirada_serbest eklenmeli — tools/php-patch-okc-kirada-serbest.md',
              body: freed,
            });
          }
        } catch (eFree) {
          logLine('warn', 'okc_kirada_serbest_fail', {
            err: String(eFree.message || eFree),
            hint: 'PHP patch: tools/php-patch-okc-kirada-serbest.md',
          });
        }
      }
    } catch (_) {
      /* ignore */
    }

    while (!this._stop) {
      try {
        if (Date.now() - lastHeartbeatAt >= 90000) {
          try {
            await this._loadLiveCihaz(true);
          } catch (_) {
            /* offline */
          }
          await sendHeartbeat();
          lastHeartbeatAt = Date.now();
        }

        // WS bagliyken idle'da her tur son cagirma — kiosk CPU/TLS yukunu kes
        const wsOk = this._wsBridge && this._wsBridge.isConnected && this._wsBridge.isConnected();
        const wsSignalEarly = this._wsBridge && this._wsBridge.consumeSignal();
        let job = null;
        if (wsSignalEarly || !wsOk || !this._lastSonAt || Date.now() - this._lastSonAt > 8000) {
          job = await getJson(`${url}${url.includes('?') ? '&' : '?'}islem=son`, token, 25000);
          this._lastSonAt = Date.now();
        }
        if (job && job.status === 'ok' && job.kuyruk_id) {
          await this._processJob(url, token, job, configDir);
          this._lastSonAt = 0; // drain: hemen tekrar bak
          continue;
        }

        const wsSignal = wsSignalEarly || (this._wsBridge && this._wsBridge.consumeSignal());
        // WS bağlıyken wake longpoll YOK
        if (!wsSignal && wakeUrl && (!this._wsBridge || this._wsBridge.useWakeFallback())) {
          panelRev = await this._wakePoll(wakeUrl, token, panelRev);
        } else if (this._wsBridge && !this._wsBridge.useWakeFallback()) {
          await this._wsBridge.waitOrSleep(Math.max(pollSec, wsOk ? 1.5 : pollSec));
        } else if (wakeUrl) {
          panelRev = await this._wakePoll(wakeUrl, token, panelRev);
          await sleep(wakeSec);
        } else {
          await sleep(pollSec);
        }
      } catch (e) {
        logLine('warn', 'okc_loop_error', { err: String(e.message || e) });
        await sleep(Math.max(pollSec, 3));
      }
    }
  }
}

module.exports = { OkcAgentRunner, OKC_AGENT_VERSION };
