'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { httpJsonRequest } = require('./http-bridge-client');
const { toBekoBasket } = require('./sale-utils');
const { TokenCloudApi } = require('./beko-cloud-api');
const { flattenOkcCihaz, maybePromoteTokenCloud, isBekoCloudCihaz, hasTokenCloudCredentials, isStrippedBekoWireSnapshot, isExplicitWireType } = require('./okc-cihaz-normalize');

function loadYamlCihaz(stateDir) {
  if (!stateDir) return {};
  const cfgPath = path.join(stateDir, 'config.yaml');
  try {
    if (!fs.existsSync(cfgPath)) return {};
    const cfg = yaml.load(fs.readFileSync(cfgPath, 'utf8'));
    const cihaz = cfg && cfg.okc && cfg.okc.cihaz;
    return cihaz && typeof cihaz === 'object' ? cihaz : {};
  } catch (_) {
    return {};
  }
}

const CLOUD_FILL_KEYS = [
  'client_id',
  'client_secret',
  'cloud_client_id',
  'cloud_client_secret',
  'terminal_id',
  'branch_id',
  'merchant_id',
  'cloud_api_base',
  'api_base_url',
  'cloud_auth_url',
  'basket_mode',
  'sepet_modu',
  'api_ortam',
  'x_application_resource',
  'application_resource',
  'cloud_app_resource',
  'cloud_callback_url',
  'callback_url',
  'webhook_url',
  'token_webhook_url',
];

function fillEmptyKeys(target, source, keys) {
  keys.forEach((k) => {
    if (target[k] != null && String(target[k]).trim() !== '') return;
    if (source[k] != null && String(source[k]).trim() !== '') target[k] = source[k];
  });
}

function mergeCihaz(jobCihaz, stateDir) {
  const yamlCihaz = flattenOkcCihaz(loadYamlCihaz(stateDir));
  const job = flattenOkcCihaz(jobCihaz || {});
  const merged = { ...yamlCihaz, ...job };
  fillEmptyKeys(merged, yamlCihaz, CLOUD_FILL_KEYS);

  const yamlCloud = isBekoCloudCihaz(yamlCihaz) || hasTokenCloudCredentials(yamlCihaz);
  const yamlWire = isExplicitWireType(yamlCihaz) && !isStrippedBekoWireSnapshot(yamlCihaz);
  if (yamlCloud || yamlWire) {
    merged.connection_type = yamlCihaz.connection_type || yamlCihaz.baglanti_tipi ||
      (yamlCloud ? 'TOKEN_CLOUD' : 'WIRE');
    if (yamlWire && !merged.bridge_url) merged.bridge_url = 'http://127.0.0.1:18787';
    return maybePromoteTokenCloud(merged);
  }

  const wireWanted = isExplicitWireType(job) || isExplicitWireType(merged);
  if (wireWanted) {
    const src = isExplicitWireType(job) ? job : merged;
    merged.connection_type = src.connection_type || src.baglanti_tipi || 'WIRE';
    if (!merged.bridge_url) merged.bridge_url = 'http://127.0.0.1:18787';
    return merged;
  }

  if (hasTokenCloudCredentials(merged)) {
    merged.connection_type = 'TOKEN_CLOUD';
  } else if (job.connection_type && !isExplicitWireType(job)) {
    merged.connection_type = job.connection_type;
  } else if (yamlCihaz.connection_type) {
    merged.connection_type = yamlCihaz.connection_type;
  }
  return maybePromoteTokenCloud(merged);
}

/**
 * Beko Token X Connect — Wire (USB IntegrationHub) veya Cloud (Token API).
 */
class BekoClient {
  constructor(cihaz, stateDir, options = {}) {
    this.stateDir = stateDir;
    this.cihaz = mergeCihaz(cihaz, stateDir);
    this._fiscalInfo = null;
    this._cloud = null;
    this._lastBasketId = '';
    this._userAbort = false;
    this._inflightReq = null;
    this.onCardProgress =
      options && typeof options.onCardProgress === 'function' ? options.onCardProgress : null;
  }

  throwIfAborted() {
    if (this._userAbort) throw new Error('İptal edildi.');
  }

  async abortCurrentSale() {
    this._userAbort = true;
    if (this._inflightReq) {
      try {
        this._inflightReq.destroy(new Error('İptal edildi.'));
      } catch (_) {
        /* ignore */
      }
      this._inflightReq = null;
    }
    if (this.isCloud() && this._lastBasketId) {
      try {
        await this.cloud().deleteBasket(this._lastBasketId);
      } catch (_) {
        /* sepet zaten kapali olabilir */
      }
      return;
    }
    try {
      const base = this.bridgeBase();
      await httpJsonRequest(`${base}/void?timeout_ms=15000`, 'POST', { isVoid: true }, {
        timeoutMs: 20000,
      });
    } catch (_) {
      /* void opsiyonel */
    }
  }

  async _reportCardProgress(partial) {
    if (typeof this.onCardProgress !== 'function') return;
    try {
      await this.onCardProgress(partial);
    } catch (_) {
      /* ignore */
    }
  }

  isCloud() {
    if (isExplicitWireType(this.cihaz)) return false;
    return isBekoCloudCihaz(this.cihaz) || hasTokenCloudCredentials(this.cihaz);
  }

  cloud() {
    if (!this._cloud) this._cloud = new TokenCloudApi(this.cihaz, this.stateDir);
    return this._cloud;
  }

  async loadFiscalInfo(force) {
    const cacheMs = 10 * 60 * 1000;
    if (
      !force &&
      this._fiscalInfo &&
      Array.isArray(this._fiscalInfo.sections) &&
      this._fiscalInfo.sections.length &&
      this._fiscalAt &&
      Date.now() - this._fiscalAt < cacheMs
    ) {
      return this._fiscalInfo;
    }
    if (this.isCloud()) {
      try {
        const info = await this.cloud().getFiscalParameters();
        if (info && Array.isArray(info.sections) && info.sections.length) {
          this._fiscalInfo = info;
          this._fiscalAt = Date.now();
        }
      } catch (_) {
        /* ignore */
      }
      return this._fiscalInfo;
    }
    try {
      const res = await httpJsonRequest(`${this.bridgeBase()}/fiscal-info`, 'GET', null, {
        timeoutMs: 8000,
      });
      let info = null;
      const raw = res && res.fiscal_info;
      if (typeof raw === 'string' && raw.trim()) {
        try {
          info = JSON.parse(raw);
        } catch (_) {
          info = null;
        }
      } else if (raw && typeof raw === 'object') {
        info = raw;
      }
      if (info && Array.isArray(info.sections)) {
        this._fiscalInfo = info;
        this._fiscalAt = Date.now();
      }
    } catch (_) {
      /* hub/cihaz fiscal vermezse vat_ratio fallback */
    }
    return this._fiscalInfo;
  }

  getStateForSync() {
    if (this.isCloud()) {
      return {
        brand: 'beko',
        mode: 'cloud',
        terminal_id: this.cloud().terminalId(),
        connected: true,
      };
    }
    return {
      brand: 'beko',
      mode: 'wire',
      bridge_url: this.bridgeBase(),
    };
  }

  bridgeBase() {
    const url = String(this.cihaz.bridge_url || '').trim().replace(/\/$/, '');
    if (url) return url;
    return 'http://127.0.0.1:18787';
  }

  async health() {
    if (this.isCloud()) {
      try {
        const fiscal = await this.loadFiscalInfo(true);
        const secs = fiscal && Array.isArray(fiscal.sections) ? fiscal.sections : [];
        return {
          ok: true,
          brand: 'beko',
          mode: 'cloud',
          connected: secs.length > 0,
          fiscal_ready: secs.length > 0,
          fiscal_id: this.cloud().terminalId(),
          device_model: 'TOKEN_CLOUD',
        };
      } catch (e) {
        return {
          ok: false,
          brand: 'beko',
          mode: 'cloud',
          connected: false,
          fiscal_ready: false,
          message: String(e.message || e),
        };
      }
    }
    const base = this.bridgeBase();
    return httpJsonRequest(`${base}/health`, 'GET', null, { timeoutMs: 4000 });
  }

  saleResult(mode, receiptObj, fis, extra) {
    const receiptNo = String(
      (receiptObj && (receiptObj.receiptNo || receiptObj.DocumentNo || receiptObj.documentNo)) ||
        fis.order_no ||
        ''
    );
    return {
      ok: true,
      brand: 'beko',
      mode,
      phase: 'tamam',
      card_payment_phase: 'tamam',
      card_payment_message: String((extra && extra.message) || 'Odeme basarili'),
      card_payment: { ok: true, brand: 'beko', mode },
      transaction_no: receiptNo,
      receipt_no: receiptNo,
      sale_status: extra && extra.sale_status,
      result: extra && extra.result,
    };
  }

  async executeSale(fis) {
    if (
      fis &&
      (fis.isVoid === true ||
        fis.islem === 'beko_void' ||
        fis.islem === 'void' ||
        fis.kaynak === 'odeme_geri_al')
    ) {
      return this.executeVoid(fis);
    }
    if (this.isCloud()) {
      return this.executeCloudSale(fis);
    }
    return this.executeWireSale(fis);
  }

  async executeCloudSale(fis) {
    const api = this.cloud();
    const { ensureCloudCallback, primeWebhookInbox } = require('./beko-cloud-webhook-inbox');

    // 1) Fiscal + callback URL — POS'a sepeti geciktirmeden hazirla
    let fiscal = await this.loadFiscalInfo(false);
    if (!fiscal || !Array.isArray(fiscal.sections) || !fiscal.sections.length) {
      fiscal = await this.loadFiscalInfo(true);
    }
    if (!fiscal || !Array.isArray(fiscal.sections) || !fiscal.sections.length) {
      throw new Error(
        'Beko Cloud fiscal yok. TokenX Connect (Kablosuz) acik olsun, terminal-id / client-id dogru olsun.'
      );
    }

    let callbackMeta = null;
    try {
      callbackMeta = await ensureCloudCallback(this.cihaz, this.stateDir);
      // setClientSettings arka planda — addBasket'i bekletme
      if (callbackMeta && callbackMeta.callbackUrl && api._callbackUrl !== callbackMeta.callbackUrl) {
        api.setClientSettings(callbackMeta.callbackUrl).catch((e) => {
          try {
            console.error('[beko-cloud] setClientSettings: ' + String(e.message || e));
          } catch (_) {
            /* ignore */
          }
        });
      }
    } catch (e) {
      try {
        console.error('[beko-cloud] webhook inbox: ' + String(e.message || e));
      } catch (_) {
        /* ignore */
      }
    }

    const basket = toBekoBasket(fis, this.cihaz, fiscal);
    basket.title = String(fis.masa_adi || fis.title || fis.adisyon_no || '').slice(0, 64);
    // Instant Cloud: checkNumber gonderme — ayni adisyon tekrarinda 1101 + test sepeti artigi ile cakisir.
    // Test sepeti de checkNumber gondermez; masa yolu ayni olmali.
    const isInstant = String(this.cihaz.basket_mode || this.cihaz.sepet_modu || 'instant').toLowerCase() !== 'list';
    if (!isInstant) {
      const checkNo = parseInt(fis.adisyon_id || fis.checkNumber || fis.check_number, 10);
      if (Number.isFinite(checkNo) && checkNo > 0) basket.checkNumber = checkNo;
    }
    this._userAbort = false;
    this._lastBasketId = basket.basketID;
    if (callbackMeta && callbackMeta.callbackUrl) basket.callbackUrl = callbackMeta.callbackUrl;
    const isAdvanceBasket = parseInt(basket.documentType, 10) === 9000;
    if (!isAdvanceBasket && (!basket.items || !basket.items.length)) {
      throw new Error('Beko Cloud: fis kalemi yok (panel items/total_price bos).');
    }
    if (isAdvanceBasket) {
      const taxFree = parseInt(basket.taxFreeAmount, 10) || 0;
      if (!(taxFree > 0)) {
        throw new Error('Beko Cloud: avans (9000) taxFreeAmount gecersiz.');
      }
    }
    const payType =
      Array.isArray(basket.paymentItems) && basket.paymentItems[0]
        ? parseInt(basket.paymentItems[0].type, 10)
        : 0;
    const isCash = payType === 1;
    const isPrepaid = payType === 8 || !!(fis && (fis.beko_payments_prepaid || fis.beko_final_product_sale));
    const waitMsg = isAdvanceBasket
      ? isCash
        ? 'Avans nakit onayi bekleniyor'
        : 'Avans: karti okutun'
      : isPrepaid
        ? 'Urun fisi (avans mahsubu) basiliyor…'
        : isCash
          ? 'Cihazda nakit onayi bekleniyor'
          : 'Kart okutma ekrani acik';

    try {
      console.error(
        `[beko-cloud] sale_send doc=${basket.documentType || 0} items=${
          (basket.items && basket.items.length) || 0
        } payType=${payType} total=${
          basket.paymentItems && basket.paymentItems[0] ? basket.paymentItems[0].amount : 0
        } id=${String(basket.basketID).slice(0, 8)}`
      );
    } catch (_) {
      /* ignore */
    }

    this._reportCardProgress({
      phase: 'kart_bekleniyor',
      card_payment_phase: 'kart_bekleniyor',
      card_payment_message: waitMsg,
      card_pending: true,
      basket_id: basket.basketID,
      odeme_tipi: isCash ? 'nakit' : 'kredi_karti',
    });

    // Eski webhook'lari goruldu isaretle — sonra sepet; yeni BASKET_COMPLETED kacilmasin
    if (callbackMeta) {
      await primeWebhookInbox(callbackMeta, this.stateDir).catch(() => null);
    }
    const saleGateMs = Date.now();

    // Masa UI yerel satisi (yerel_program) acik sepeti temizleyebilir.
    // Ajan kuyrugu ASLA baskasinin acik sepetini silmesin (cift sale_send → 1100 + UI sepeti dusuyor).
    const allowClearOpen =
      fis._force_clear_open === true ||
      String(fis.kaynak || '') === 'yerel_program' ||
      String(fis.kaynak || '') === 'test' ||
      fis._beko_desktop_sale === true;

    if (isInstant) {
      const open = await api.getOpenBaskets().catch(() => []);
      if (Array.isArray(open) && open.length) {
        if (!allowClearOpen) {
          const ids = open
            .map((b) => (b && (b.basketID || b.basketId || b.id)) || '')
            .filter(Boolean)
            .map((id) => String(id).slice(0, 8));
          throw new Error(
            `1100: POS'ta acik sepet var (${ids.join(',') || 'id?'}). Masa odemesi suruyor — ajan atlandi.`
          );
        }
        await api.clearOpenBaskets().catch(() => null);
      }
    }

    // Once sepeti POS'a gonder — ekran acilsin
    try {
      await api.addBasket(basket);
    } catch (e) {
      const st = String(e.tokenStatus || '');
      if ((st === '1100' || st === '1101') && allowClearOpen) {
        await api.clearOpenBaskets();
        await api.deleteBasket(basket.basketID).catch(() => null);
        delete basket.checkNumber;
        await api.addBasket(basket);
      } else if (st === '1100' || st === '1101') {
        throw new Error(
          '1100: POS\'ta acik anlik sepet var (masa odemesi). Ajan sepeti silmeden durdu.'
        );
      } else {
        throw e;
      }
    }

    this.throwIfAborted();

    const timeoutMs = Math.max(30000, parseInt(this.cihaz.card_read_timeout_ms, 10) || 30000);
    let lastTickAt = 0;
    let paid;
    try {
      paid = await api.waitBasketResult(
        basket.basketID,
        timeoutMs,
        async () => {
          this.throwIfAborted();
          const now = Date.now();
          if (now - lastTickAt < 8000) return;
          lastTickAt = now;
          await this._reportCardProgress({
            phase: 'kart_bekleniyor',
            card_payment_phase: 'kart_bekleniyor',
            card_payment_message: waitMsg,
            card_pending: true,
            basket_id: basket.basketID,
            odeme_tipi: isCash ? 'nakit' : 'kredi_karti',
          });
        },
        {
          stateDir: this.stateDir,
          cihaz: this.cihaz,
          minCreatedMs: saleGateMs,
          shouldAbort: () => this._userAbort === true,
        }
      );
    } catch (eWait) {
      if (!this._userAbort) {
        try {
          await this.abortCurrentSale();
        } catch (_) {
          /* ignore */
        }
      }
      const msg = String((eWait && eWait.message) || eWait || '');
      if (/timeout|sonucu gelmedi|zaman asimi/i.test(msg)) {
        throw new Error('Kart okuma süresi doldu; ödeme iptal edildi.');
      }
      throw eWait;
    }
    this.throwIfAborted();
    return this.saleResult('cloud', paid, fis, {
      result: paid,
      message: isCash ? 'Nakit odeme basarili' : 'Odeme basarili',
    });
  }

  async executeWireSale(fis) {
    // Açık WIRE seçimi varken Cloud kimlikleri yüzünden Hub'ı atlama
    if (!isExplicitWireType(this.cihaz) && (this.isCloud() || hasTokenCloudCredentials(this.cihaz))) {
      this.cihaz.connection_type = 'TOKEN_CLOUD';
      return this.executeCloudSale(fis);
    }
    this.cihaz.connection_type = this.cihaz.connection_type || 'WIRE';
    if (!this.cihaz.bridge_url) {
      this.cihaz.bridge_url = 'http://127.0.0.1:18787';
    }
    let fiscal = await this.loadFiscalInfo(false);
    if (!fiscal || !Array.isArray(fiscal.sections) || !fiscal.sections.length) {
      fiscal = await this.loadFiscalInfo(true);
    }
    if (!fiscal || !Array.isArray(fiscal.sections) || !fiscal.sections.length) {
      const health = await this.health().catch(() => null);
      if (!health || health.connected !== true) {
        throw new Error('Beko Wire cihazi bagli degil (Hub/Token X Connect).');
      }
      throw new Error('Beko fiscal bilgiler hazir degil. Cihaz baglantisini bekleyip tekrar deneyin.');
    }
    const basket = toBekoBasket(fis, this.cihaz, fiscal);
    this._userAbort = false;
    this._lastBasketId = basket.basketID || this._lastBasketId;
    const base = this.bridgeBase();
    const timeoutMs = Math.max(30000, parseInt(this.cihaz.card_read_timeout_ms, 10) || 30000);
    let result;
    try {
      result = await httpJsonRequest(`${base}/sendBasket?timeout_ms=${timeoutMs}`, 'POST', basket, {
        timeoutMs: timeoutMs + 5000,
        onRequest: (req) => {
          this._inflightReq = req;
        },
      });
    } catch (httpErr) {
      this._inflightReq = null;
      if (this._userAbort) throw new Error('İptal edildi.');
      const raw = String((httpErr && httpErr.message) || httpErr || '');
      if (/zaman asimi|timeout/i.test(raw)) {
        try {
          await this.abortCurrentSale();
        } catch (_) {
          /* ignore */
        }
        throw new Error('Kart okuma süresi doldu; ödeme iptal edildi.');
      }
      const jsonStart = raw.indexOf('{');
      if (jsonStart >= 0) {
        try {
          const parsed = JSON.parse(raw.slice(jsonStart));
          const msg = (parsed && (parsed.message || parsed.error)) || 'Beko Wire odeme basarisiz';
          const err = new Error(String(msg));
          err.result = parsed;
          throw err;
        } catch (inner) {
          if (inner && inner.result) throw inner;
        }
      }
      throw httpErr;
    }
    this._inflightReq = null;
    this.throwIfAborted();
    if (result && result.ok === true) {
      let receiptObj = result.receipt;
      if (typeof receiptObj === 'string') {
        try {
          receiptObj = JSON.parse(receiptObj);
        } catch (_) {
          receiptObj = null;
        }
      }
      return this.saleResult('wire', receiptObj, fis, {
        result,
        message: result.message,
        sale_status: result.sale_status,
      });
    }
    const msg = (result && (result.message || result.error)) || 'Beko Wire sendBasket basarisiz';
    const err = new Error(String(msg));
    err.result = result;
    throw err;
  }

  async executeVoid(fis) {
    if (this.isCloud()) {
      const id = String((fis && (fis.basket_id || fis.basketID)) || this._lastBasketId || '').trim();
      if (id) {
        await this.cloud().deleteBasket(id);
        return {
          ok: true,
          brand: 'beko',
          mode: 'cloud',
          void: true,
          message: 'Acik sepet silindi (Cloud). Kesilmis fis iptali cihazda yapilir.',
          siparis_id: fis && fis.siparis_id ? fis.siparis_id : 0,
        };
      }
      throw new Error('Beko Cloud fis iptali: kesilmis fis TokenX Connect (Kablosuz) uzerinden iptal edilir.');
    }
    const base = this.bridgeBase();
    const timeoutMs = Math.max(15000, parseInt(this.cihaz.wire_void_timeout_ms, 10) || 60000);
    const result = await httpJsonRequest(`${base}/void?timeout_ms=${timeoutMs}`, 'POST', { isVoid: true }, {
      timeoutMs: timeoutMs + 5000,
    });
    if (result && result.ok === true) {
      return {
        ok: true,
        brand: 'beko',
        mode: 'wire',
        void: true,
        message: String((result && result.message) || 'Fis iptali tamam'),
        result,
        siparis_id: fis && fis.siparis_id ? fis.siparis_id : 0,
      };
    }
    const msg = (result && (result.message || result.error)) || 'Beko Wire fis iptali basarisiz';
    const err = new Error(String(msg));
    err.result = result;
    throw err;
  }

  async executePairingOnly() {
    if (this.isCloud()) {
      return this.executePing();
    }
    const h = await this.health();
    if (h && h.connected) {
      await this.loadFiscalInfo(true);
      return { ok: true, pairing: 'wire_connected', fiscal_id: h.fiscal_id || '' };
    }
    return { ok: false, pairing: 'wire_disconnected', detail: h };
  }

  async executePing() {
    const t = await this.testConnection();
    if (!t.ok || !t.connected) {
      throw new Error(t.message || 'Beko baglanti testi basarisiz');
    }
    return t;
  }

  async testConnection() {
    if (this.isCloud()) {
      try {
        await this.cloud().authenticate(true);
        const fiscal = await this.loadFiscalInfo(true);
        const secs = fiscal && Array.isArray(fiscal.sections) ? fiscal.sections : [];
        const withTax = secs.filter((s) => parseInt(s.taxPercent, 10) > 0);
        return {
          ok: true,
          connected: secs.length > 0,
          fiscal_id: this.cloud().terminalId(),
          mode: 'cloud',
          message:
            secs.length > 0
              ? `Beko Cloud: fiscal alindi · ${secs.length} kisim (${withTax.length} KDV>0)`
              : 'Auth oldu ama fiscal bos. TokenX Connect (Kablosuz) acik, terminal-id dogru olsun.',
        };
      } catch (e) {
        return {
          ok: false,
          connected: false,
          mode: 'cloud',
          message: 'Beko Cloud: ' + String(e.message || e),
        };
      }
    }
    try {
      const h = await this.health();
      let fiscalNote = '';
      if (h && h.connected) {
        const fiscal = await this.loadFiscalInfo(true);
        const secs = fiscal && Array.isArray(fiscal.sections) ? fiscal.sections : [];
        const withTax = secs.filter((s) => parseInt(s.taxPercent, 10) > 0);
        fiscalNote =
          secs.length > 0
            ? ` · ${secs.length} kisim (${withTax.length} KDV>0)`
            : ' · fiscal-info yok';
      }
      return {
        ok: !!(h && h.ok),
        connected: !!(h && h.connected),
        fiscal_id: (h && h.fiscal_id) || '',
        message:
          (h && h.connected
            ? 'Beko Wire hub: cihaz bagli'
            : (h && h.hint) ||
              'Hub ayakta ama cihaz bagli degil. TokenX Connect (Kablolu) acik, ADB kapali, sol Type-C.') +
          fiscalNote,
        detail: h,
      };
    } catch (e) {
      return {
        ok: false,
        connected: false,
        message: 'gm-beko-wire-hub erisilemedi: ' + String(e.message || e),
      };
    }
  }
}

module.exports = { BekoClient, isBekoCloudCihaz, mergeCihaz };
