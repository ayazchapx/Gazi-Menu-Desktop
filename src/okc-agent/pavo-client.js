'use strict';

const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const {
  httpsRequestOptions,
  attachHttpsPinGuard,
} = require('../net/tls-policy');
const os = require('os');
const path = require('path');
const { okcDocumentDiscountTl, okcPavoAddedAdjustments, okcDiscountCoversGap } = require('./okc-discount');

const {
  REFERER_APP,
  REFERER_VERSION,
  pavoPaymentHintIsCard,
  normalizePavoPayments,
  normalizeAddedSaleItems,
  applyPavoDocumentTypeFields,
  pavoForceRetailDocumentType,
  buildPavoSaleCore,
  applyPavoDocumentDiscount,
  ensureAddedSaleItems,
  buildPavoReceiptInformation,
  pavoSaleReason,
  evaluatePavoSalePaymentState,
  extractSaleNumberFromResponse,
  isPavoSaleResultPendingError,
  isPavoSaleNotFoundError,
  isPavoSuspendedSale,
  applyPavoCurrencyFields,
  resolvePavoCustomerParty,
  sumPavoFisItemsOnly,
  normalizePavoPartialSaleFis,
  PAVO_ERROR_SALE_NOT_FOUND,
  PAVO_ERROR_SEQUENCE,
  PAVO_ERROR_TX_HANDLE,
  PAVO_ERROR_RECEIPT_PRINTING,
  pavoRemainingPaymentAmount,
  nowIso,
} = require('./pavo-rest-utils');

const TIMEOUT_MS = 25000;
const CARD_SALE_HTTP_TIMEOUT_MS = 35000;
const PAIRING_HTTP_TIMEOUT_MS = 180000;
/**
 * Kart beklerken POS durum sorgusu (yalnizca yerel REST — UniCloud bu client'i kullanmaz).
 * 400ms GetSaleResult + 73 recovery Ping, cihazda surekli kod 73 basiyordu.
 */
const CARD_PAYMENT_POLL_MS = 2000;
/** Panel lease yenileme (POS'a istek yok). */
const CARD_PAYMENT_LEASE_MS = 2000;
/** Pavo Sale.CardReadTimeout (sn) — sadece POS kart ekrani; program beklemesi degil. */
const CARD_READ_TIMEOUT_SEC = 30;
/**
 * Program max bekleme (guvenlik tavanı). Sure dolunca POS durumu kontrol edilir;
 * POS hâlâ bekliyorsa iptal edilmez — abort yalnizca POS iptal/askı veya tavan.
 */
const CARD_PAYMENT_WAIT_MS = 10 * 60 * 1000;
const MAX_PROBE_RETRIES = 8;
const MAX_SALE_SEQ_RETRIES = 8;
const PAIRING_POLL_MS = 5000;
const PAIRING_POLL_MAX_MS = 180000;

/** Ayni anda tek eslestirme — heartbeat + kuyruk cakismasini onler. */
let _pavoPairingFlight = null;

function makeSourceFingerprint(serialNo, salt = '') {
  const extra = String(salt || '').trim();
  const seed = `${os.hostname()}|${serialNo}|GaziMenu|1.0${extra ? `|${extra}` : ''}`;
  return crypto.createHash('sha256').update(seed, 'utf8').digest('hex');
}

function extractPavoErrorCode(result) {
  if (!result || typeof result !== 'object') {
    return 0;
  }
  const direct = parseInt(result.ErrorCode, 10);
  if (Number.isFinite(direct) && direct > 0) {
    return direct;
  }
  const msg = String(result.Message || result.ErrorMessage || '');
  const match = msg.match(/\b(7[1-8]|19[0-9])\b/);
  return match ? parseInt(match[1], 10) : 0;
}

function isLikelyDeviceBuildFingerprint(fp) {
  const s = String(fp || '').trim();
  if (!s) return false;
  return /[\/\\]/.test(s) || /^[A-Z]{2,}[\/\\]/i.test(s) || s.length > 128;
}

function isValidTargetFingerprint(fp) {
  const s = String(fp || '').trim();
  if (!s || isLikelyDeviceBuildFingerprint(s)) return false;
  return /^[a-f0-9]{32,128}$/i.test(s);
}

function findDeepValue(obj, keys, depth = 0, maxDepth = 8) {
  if (!obj || typeof obj !== 'object' || depth > maxDepth) return '';
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      const val = obj[key];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim();
      }
    }
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      const found = findDeepValue(val, keys, depth + 1, maxDepth);
      if (found) return found;
    }
  }
  return '';
}

function extractTargetFingerprint(result) {
  if (!result || typeof result !== 'object') return '';
  const keys = [
    'TargetFingerPrint',
    'targetFingerPrint',
    'TargetFingerprint',
    'targetFingerprint',
  ];
  const direct = findDeepValue(result, keys);
  if (isValidTargetFingerprint(direct)) return direct;
  if (direct && !isLikelyDeviceBuildFingerprint(direct)) return direct;
  return '';
}

function extractPairingCode(result) {
  if (!result || typeof result !== 'object') return '';
  return findDeepValue(result, ['PairingCode', 'pairingCode']);
}

function extractPairingId(result) {
  if (!result || typeof result !== 'object') return '';
  const direct = findDeepValue(result, ['PairingId', 'pairingId']);
  if (direct) return direct;
  const data = result.Data;
  if (data && typeof data === 'object') {
    const fromData = findDeepValue(data, ['PairingId', 'pairingId', 'Id', 'id']);
    if (fromData) return String(fromData);
  }
  return '';
}

function extractPairingApproved(result) {
  if (!result || typeof result !== 'object') return false;
  const direct = findDeepValue(result, ['IsApproved', 'isApproved']);
  if (direct === true || direct === 1 || direct === '1' || String(direct).toLowerCase() === 'true') {
    return true;
  }
  const data = result.Data;
  if (data && typeof data === 'object') {
    const inner = data.IsApproved ?? data.isApproved;
    if (inner === true || inner === 1 || inner === '1' || String(inner).toLowerCase() === 'true') {
      return true;
    }
  }
  return false;
}

function pairingResponseSnippet(result, maxLen = 500) {
  try {
    return JSON.stringify(result).slice(0, maxLen);
  } catch (_) {
    return String(result).slice(0, maxLen);
  }
}

function sleepMs(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function pavoPost(baseUrl, apiPath, payload, timeoutMs = TIMEOUT_MS, tlsCtx = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(apiPath, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
    const body = JSON.stringify(payload);
    const req = https.request(
      httpsRequestOptions(url, {
        hostname: url.hostname,
        port: url.port || 4567,
        path: url.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: timeoutMs,
      }),
      (res) => {
        let data = '';
        res.on('data', (c) => {
          data += c;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(data || '{}'));
          } catch (e) {
            reject(new Error(`Pavo JSON: ${e.message}; body=${data.slice(0, 400)}`));
          }
        });
      }
    );
    attachHttpsPinGuard(req, url, tlsCtx || {});
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Pavo baglanti zaman asimi'));
    });
    req.write(body);
    req.end();
  });
}

class PavoClient {
  constructor(cihaz, stateDir, options = {}) {
    this.ip = String(cihaz.pavo_ip || '').trim();
    this.serialNo = String(cihaz.serial_no || '').trim();
    const port = parseInt(String(cihaz.cihaz_port || '4567'), 10) || 4567;
    this.port = port;
    this.baseUrl = `https://${this.ip}:${port}`;
    this.stateDir = stateDir;
    this.stateFile = path.join(stateDir, '.gm_pavo_state.json');
    this._localStateLoaded = false;
    this.sequence = 1;
    this._saleSequence = 1;
    this.paired = false;
    this.targetFingerprint = '';
    this.sourceFingerprint = String(cihaz.source_fingerprint || '').trim() || makeSourceFingerprint(this.serialNo);
    this.pairingResetAt = String(cihaz.pairing_reset_at || '').trim();
    this.paymentMediators = [];
    this.onPairingProgress = typeof options.onPairingProgress === 'function' ? options.onPairingProgress : null;
    this.onCardProgress = typeof options.onCardProgress === 'function' ? options.onCardProgress : null;
    this._saleSeqRecoveryPairingAttempted = false;
    this._cardPaymentQueryMode = false;
    this._cardQueryFrozenSequence = 0;
    this._dispatchedTransactionSequence = 0;
    this._saleInFlight = false;
    this._userAbort = false;
    this._cardWaitSaleNumber = '';
    this._cardWaitOrderNo = '';
    this._lastSeqSyncAt = 0;
    this._panelCihaz = cihaz && typeof cihaz === 'object' ? cihaz : {};
    this.tlsCertSha256 = '';

    this._loadLocalState();
    this._initSequenceWithoutLocalState(cihaz);

    const panelSource = String(cihaz.source_fingerprint || '').trim();
    if (panelSource) {
      this.sourceFingerprint = panelSource;
    }

    this._applyPanelPairingAuthority(cihaz);

    if (this.paired && !String(this.sourceFingerprint || '').trim()) {
      this.paired = false;
    }

    this._syncSaleSequence();
  }

  /** Panel eslestirme kaynagi — pavodocs: Fingerprint harici uygulama tarafindan belirlenir. */
  _applyPanelPairingAuthority(cihaz) {
    const panelSource = String(cihaz.source_fingerprint || '').trim();
    const panelPairedAt = String(cihaz.paired_at || '').trim();
    const panelResetAt = String(cihaz.pairing_reset_at || '').trim();
    const panelPairedFlag =
      cihaz.pavo_paired === true ||
      cihaz.pavo_paired === 1 ||
      cihaz.pavo_paired === '1';
    const panelExplicitUnpaired =
      cihaz.pavo_paired === false ||
      cihaz.pavo_paired === 0 ||
      cihaz.pavo_paired === '0';

    if (panelResetAt !== '') {
      this.clearLocalPairingState();
      if (panelSource) {
        this.sourceFingerprint = panelSource;
      }
      this.pairingResetAt = panelResetAt;
      return;
    }

    if (!panelPairedFlag && panelExplicitUnpaired) {
      this.paired = false;
      this.targetFingerprint = '';
      if (panelSource) {
        this.sourceFingerprint = panelSource;
      }
      return;
    }

    const panelPaired =
      panelPairedFlag || (panelSource !== '' && panelPairedAt !== '');

    if (panelPaired && panelSource) {
      this.sourceFingerprint = panelSource;
      this.targetFingerprint = panelSource;
      this.paired = true;
    }
    this._mergePanelSequence(cihaz);
  }

  /**
   * pavodocs: ayni Fingerprint ile ortak TransactionSequence — panel + yerel dosyadan buyuk olani al.
   */
  _mergePanelSequence(cihaz) {
    const src = cihaz && typeof cihaz === 'object' ? cihaz : this._panelCihaz;
    const panelSeq = parseInt(String(src && src.transaction_sequence != null ? src.transaction_sequence : ''), 10);
    if (!Number.isFinite(panelSeq) || panelSeq <= 0) {
      return;
    }
    if (panelSeq > this.sequence) {
      this.sequence = panelSeq;
      this._syncSaleSequence();
      this._saveLocalState();
    }
  }

  /** pavodocs: /Pairing oncesi yerel eslesmeyi temizle; source fingerprint sabit kalir. */
  clearLocalPairingState() {
    this.paired = false;
    this.targetFingerprint = '';
    this.tlsCertSha256 = '';
    this.sequence = 1;
    this._syncSaleSequence();
    this._saveLocalState({
      pairing_pending: false,
      pairing_code: null,
      pairing_id: null,
      pairing_response: null,
      paired: false,
      paired_at: null,
      target_fingerprint: '',
      transaction_sequence: 1,
      tls_cert_sha256: '',
    });
  }

  _panelPairedFlag(cihaz) {
    return (
      cihaz.pavo_paired === true ||
      cihaz.pavo_paired === 1 ||
      cihaz.pavo_paired === '1' ||
      String(cihaz.paired_at || '').trim() !== ''
    );
  }

  _loadLocalStatePaired() {
    try {
      if (!fs.existsSync(this.stateFile)) return false;
      const st = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
      return st.paired === true || !!st.paired_at;
    } catch (_) {
      return false;
    }
  }

  /** Panel transaction_sequence eski/hatali olabilir — yalnizca yerel dosya yoksa varsayilan. */
  _initSequenceWithoutLocalState(cihaz) {
    if (this._localStateLoaded) return;
    // pavodocs: eslestirme sonrasi ilk islem TransactionSequence=2
    this.sequence = this._panelPairedFlag(cihaz) || this.paired ? 2 : 1;
    this._syncSaleSequence();
  }

  /**
   * pavodocs: POS cevaptaki TransactionSequence = son kaydedilen deger.
   * Sonraki istek mutlaka bundan BUYUK olmali (aksi halde hata 73).
   * Basarili istekte POS gonderileni kaydeder; 73'te de gonderileni kaydeder.
   */
  _nextSequenceFromDevice(sentSeq, data) {
    const sent = parseInt(sentSeq, 10);
    const handle = data && data.TransactionHandle ? data.TransactionHandle : {};
    const devSeq = parseInt(handle.TransactionSequence, 10);
    let next = Math.max(1, this.sequence);
    if (Number.isFinite(sent) && sent > 0) {
      next = Math.max(next, sent + 1);
    }
    if (Number.isFinite(devSeq) && devSeq > 0) {
      next = Math.max(next, devSeq + 1);
    }
    if (!(Number.isFinite(sent) && sent > 0) && !(Number.isFinite(devSeq) && devSeq > 0)) {
      next = Math.max(next, this.sequence + 1);
    }
    return next;
  }

  /** Ping/basarili cevap: bir sonraki gonderilecek sirayi hesapla (asla ayni seq'i tekrar kullanma). */
  _syncSequenceFromPingResponse(data, sentSeq = 0) {
    const next = this._nextSequenceFromDevice(sentSeq || this.sequence, data);
    if (next > this.sequence) {
      this.sequence = next;
      this._syncSaleSequence();
      return true;
    }
    // Cevap eski/eksik olsa bile ayni sirayi tekrar gondermemek icin en az +1
    if (Number.isFinite(parseInt(sentSeq, 10)) && parseInt(sentSeq, 10) > 0) {
      const minNext = parseInt(sentSeq, 10) + 1;
      if (minNext > this.sequence) {
        this.sequence = minNext;
        this._syncSaleSequence();
        return true;
      }
    }
    return false;
  }

  /** Basarili satis/sorgu yaniti: sonraki istek icin seq = max(sent+1, devSeq+1). */
  _advanceSequenceAfterSuccessfulRequest(sentSeq, data) {
    const next = this._nextSequenceFromDevice(sentSeq, data);
    if (next > this.sequence) {
      this.sequence = next;
      this._syncSaleSequence();
      return true;
    }
    return false;
  }

  /** Hata 73/78: POS gonderilen degeri kaydeder; sonraki istek +1 (pavodocs transactionhandle). */
  _advanceSequenceAfterError(data, sentSeq = 0) {
    this.sequence = Math.max(1, this._nextSequenceFromDevice(sentSeq, data));
    this._syncSaleSequence();
    this._saveLocalState();
  }

  _beginSaleSequenceRecovery() {
    this._saleSeqRecoveryPairingAttempted = false;
  }

  _syncSaleSequence() {
    this._saleSequence = this.sequence;
  }

  _pavoTls() {
    return {
      pinSha256: this.tlsCertSha256 || '',
      onPin: (fp) => {
        const hex = String(fp || '').toLowerCase();
        if (!/^[0-9a-f]{64}$/.test(hex) || hex === this.tlsCertSha256) return;
        this.tlsCertSha256 = hex;
        this._saveLocalState();
      },
    };
  }

  _post(apiPath, payload, timeoutMs) {
    return pavoPost(this.baseUrl, apiPath, payload, timeoutMs, this._pavoTls());
  }

  _loadLocalState() {
    try {
      if (!fs.existsSync(this.stateFile)) return;
      const st = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
      if (st.serial_no && st.serial_no !== this.serialNo) return;
      this._localStateLoaded = true;
      if (st.paired === true || st.paired_at) {
        this.paired = true;
      }
      if (st.source_fingerprint) {
        this.sourceFingerprint = st.source_fingerprint;
        this.targetFingerprint = st.target_fingerprint || st.source_fingerprint;
      } else if (isValidTargetFingerprint(st.target_fingerprint)) {
        this.targetFingerprint = st.target_fingerprint;
        this.paired = true;
      }
      if (Array.isArray(st.payment_mediators)) this.paymentMediators = st.payment_mediators;
      if (st.transaction_sequence && this.paired) {
        this.sequence = parseInt(st.transaction_sequence, 10) || 2;
      }
      const pin = String(st.tls_cert_sha256 || '')
        .toLowerCase()
        .replace(/[^0-9a-f]/g, '');
      if (/^[0-9a-f]{64}$/.test(pin)) this.tlsCertSha256 = pin;
      this._syncSaleSequence();
    } catch (_) {
      /* ignore */
    }
  }

  /**
   * Ajan + program ayni .gm_pavo_state.json kullanmali.
   * Her satis oncesi diskten yeniden oku (aksi halde 73).
   */
  _reloadSequenceFromDisk() {
    try {
      if (!fs.existsSync(this.stateFile)) return false;
      const st = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
      if (st.serial_no && st.serial_no !== this.serialNo) return false;
      const diskSeq = parseInt(st.transaction_sequence, 10);
      if (!Number.isFinite(diskSeq) || diskSeq <= 0) return false;
      if (diskSeq > this.sequence) {
        this.sequence = diskSeq;
        this._syncSaleSequence();
        return true;
      }
    } catch (_) {
      /* ignore */
    }
    return false;
  }

  _saveLocalState(extra = {}) {
    try {
      fs.mkdirSync(this.stateDir, { recursive: true });
      const payload = {
        serial_no: this.serialNo,
        target_fingerprint: this.targetFingerprint,
        source_fingerprint: this.sourceFingerprint,
        transaction_sequence: this.sequence,
        paired: this.paired,
        paired_at: this.paired ? nowIso() : null,
        payment_mediators: this.paymentMediators,
        tls_cert_sha256: this.tlsCertSha256 || '',
        updated_at: nowIso(),
        ...extra,
      };
      fs.writeFileSync(this.stateFile, JSON.stringify(payload, null, 2), 'utf8');
    } catch (_) {
      /* ignore */
    }
  }

  getStateForSync() {
    const paired = this.isPaired();
    const fp = String(this.sourceFingerprint || '').trim();
    return {
      transaction_sequence: this.sequence,
      source_fingerprint: fp,
      target_fingerprint: paired ? fp : '',
      pavo_paired: paired,
      paired_at: paired ? nowIso() : null,
    };
  }

  /** pavodocs: eslestirme = /Pairing basarili + ayni Fingerprint ile islem yapilabilir. */
  isPaired() {
    return this.paired === true && String(this.sourceFingerprint || '').trim() !== '';
  }

  /** Cihazin bildirdigi sirayi son kayit kabul et — sonraki gonderim her zaman +1. */
  applyDeviceSequence(devSeq, afterSuccess = false) {
    const n = parseInt(devSeq, 10);
    if (!Number.isFinite(n) || n <= 0) return false;
    this.sequence = Math.max(this.sequence, n + 1);
    this._syncSaleSequence();
    this._saveLocalState();
    return true;
  }

  /** 73/78 sonrasi cihazla senkronize et (Ping probe + yerel kayit). */
  async _recoverSequenceForRetry(data, sentSeq = 0) {
    if (data) {
      this._advanceSequenceAfterError(data, sentSeq);
    }
    if (this._cardPaymentQueryMode) {
      // Kart beklerken Ping ATMA — her basarisiz Ping POS ekranina tekrar 73 basar (REST).
      // Sayaçi +1 yapip poll araliginda sessizce GetSaleResult dene.
      this._cardQueryFrozenSequence = this.sequence;
      this._dispatchedTransactionSequence = this.sequence;
      this._saveLocalState();
      await sleepMs(250);
      return;
    }
    await this.probeTransactionSequence();
    this._saveLocalState();
    await sleepMs(250);
  }

  /** 73 = sira uyumsuz, 78 = TransactionHandle hatasi (probe + yeniden dene). */
  _isSequenceRetryError(code) {
    return [73, 78].includes(parseInt(code, 10));
  }

  _isPairingPath(apiPath) {
    const p = String(apiPath || '').toLowerCase();
    return p.includes('pairing');
  }

  /** Pairing istegi: dokumana gore TransactionSequence her zaman 1 + source fingerprint. */
  pairingTransactionHandle(sourceFp) {
    const fp = String(sourceFp || this.sourceFingerprint || '').trim();
    if (!fp) {
      throw new Error('Pavo eslestirme icin source fingerprint gerekli');
    }
    return {
      SerialNumber: this.serialNo,
      TransactionSequence: 1,
      TransactionDate: nowIso(),
      Fingerprint: fp,
    };
  }

  absorbSequenceFromDeviceResponse(data, afterSuccess = false) {
    if (!data || typeof data !== 'object') return false;
    const handle = data.TransactionHandle || {};
    const devSeq = handle.TransactionSequence;
    if (devSeq === undefined || devSeq === null) return false;
    return this.applyDeviceSequence(devSeq, afterSuccess);
  }

  /**
   * pavodocs TransactionHandle: Fingerprint = harici uygulamanin sabit PRIVATE_FINGERPRINT degeri.
   * TargetFingerPrint REST isteklerinde kullanilmaz.
   */
  transactionHandle(seq) {
    const fp = String(this.sourceFingerprint || '').trim();
    if (!fp) {
      throw new Error('Pavo source fingerprint gerekli');
    }
    if (!this.isPaired()) {
      throw new Error('Pavo eslestirme gerekli');
    }
    const useSeq = seq !== undefined ? seq : this._saleSequence;
    return {
      SerialNumber: this.serialNo,
      TransactionSequence: useSeq,
      TransactionDate: nowIso(),
      Fingerprint: fp,
    };
  }

  /**
   * Satis oncesi cihazdan guncel TransactionSequence okur.
   * Bos JSON (196) veya hatali istek cevabindaki TransactionHandle kullanilir.
   */
  async probeTransactionSequence() {
    if (!String(this.sourceFingerprint || '').trim()) {
      this.sourceFingerprint = makeSourceFingerprint(this.serialNo);
    }

    for (let attempt = 0; attempt < MAX_PROBE_RETRIES; attempt++) {
      try {
        const payload = {
          TransactionHandle: {
            SerialNumber: this.serialNo,
            TransactionSequence: this.sequence,
            TransactionDate: nowIso(),
            Fingerprint: this.sourceFingerprint,
          },
        };
        const sentSeq = this.sequence;
        const data = await this._post('/Ping', payload);
        if (!data.HasError) {
          this._syncSequenceFromPingResponse(data, sentSeq);
          this._lastSeqSyncAt = Date.now();
          this._saveLocalState();
          return { ok: true, sequence: this.sequence, via: 'Ping', result: data };
        }

        const code = parseInt(data.ErrorCode, 10);
        if (code === 73 || code === 78) {
          this._advanceSequenceAfterError(data, sentSeq);
          continue;
        }
        if (code === 74) {
          return { ok: false, sequence: this.sequence, needsPairing: true, result: data };
        }
        const msg = String(data.Message || '').toLowerCase();
        if (msg.includes('eslestir') || msg.includes('eşleştir') || msg.includes('pairing')) {
          return { ok: false, sequence: this.sequence, needsPairing: true, result: data };
        }
        if (code === 196) {
          this._advanceSequenceAfterError(data, sentSeq);
          continue;
        }
        return { ok: false, sequence: this.sequence };
      } catch (_) {
        return { ok: false, sequence: this.sequence };
      }
    }

    return { ok: false, sequence: this.sequence };
  }

  /** Her POS round-trip sonrasi yerel sirayi guncelle (basari, 73, saleNotFound dahil). */
  _commitSequenceAfterRoundTrip(sentSeq, data) {
    if (data && !data.HasError) {
      this._advanceSequenceAfterSuccessfulRequest(sentSeq, data);
    } else if (data && this._isSequenceRetryError(parseInt(data.ErrorCode, 10))) {
      this._advanceSequenceAfterError(data, sentSeq);
    } else {
      const sent = parseInt(sentSeq, 10);
      if (Number.isFinite(sent) && sent > 0) {
        this.sequence = Math.max(this.sequence, sent + 1);
        this._syncSaleSequence();
      }
    }
    this._lastSeqSyncAt = Date.now();
    this._saveLocalState();
  }

  /** pavodocs: Ping basarili = eslestirme OK. Cevaptaki Fingerprint cihaz build bilgisidir. */
  _pingIndicatesPaired(ping) {
    if (!ping || !ping.ok || !ping.result) {
      return false;
    }
    const handle = ping.result.TransactionHandle || {};
    const deviceFp = String(handle.Fingerprint || '').trim();
    const ourFp = String(this.sourceFingerprint || '').trim();
    if (!ourFp) {
      return false;
    }
    if (deviceFp === '' || isLikelyDeviceBuildFingerprint(deviceFp)) {
      return true;
    }
    return deviceFp === ourFp;
  }

  _markDeviceReady() {
    this.paired = true;
    this.targetFingerprint = this.sourceFingerprint;
    this._mergePanelSequence(this._panelCihaz);
    this._syncSaleSequence();
    this._saveLocalState({
      paired: true,
      paired_at: nowIso(),
      pavo_paired: true,
      source_fingerprint: this.sourceFingerprint,
      target_fingerprint: this.sourceFingerprint,
      transaction_sequence: this.sequence,
    });
    this._notifyPairingProgress({
      stage: 'device_ready',
      via: 'Ping',
      source_fingerprint: this.sourceFingerprint,
      transaction_sequence: this.sequence,
    });
    return {
      sequence: this.sequence,
      paired: true,
      verified: true,
    };
  }

  /** Odeme oncesi: guncel seq ile /Ping — basarili ise hazir. */
  async _probeDeviceForPaymentReady() {
    const probe = await this.probeTransactionSequence();
    if (!probe.ok || !probe.result) {
      return {
        ok: false,
        needsPairing: !!probe.needsPairing,
        result: probe.result || null,
      };
    }
    return {
      ok: this._pingIndicatesPaired({ ok: true, result: probe.result }),
      needsPairing: false,
      result: probe.result,
      sequence: this.sequence,
    };
  }

  /**
   * pavodocs: odeme oncesi /Ping; gerekirse /Pairing + kullanici onayi, sonra satisa devam.
   */
  async ensurePavoReady(opts = {}) {
    const resuming = opts.resumingCard === true;

    if (!String(this.sourceFingerprint || '').trim()) {
      this.sourceFingerprint = makeSourceFingerprint(this.serialNo);
    }

    // Zaten esli ve yakin zamanda Ping OK → anlik satis (cift Ping yok)
    if (
      !opts.force &&
      this.isPaired() &&
      this._lastSeqSyncAt &&
      Date.now() - this._lastSeqSyncAt < 12000
    ) {
      this._reloadSequenceFromDisk();
      this._mergePanelSequence(this._panelCihaz);
      return this._markDeviceReady();
    }

    this._notifyPairingProgress({ stage: 'device_probe', via: 'Ping' });

    let probe = await this.probeTransactionSequence();
    if (probe.ok && this._pingIndicatesPaired({ ok: true, result: probe.result })) {
      return this._markDeviceReady();
    }

    if (resuming) {
      throw new Error(
        'Pavo cihaz dogrulanamadi — odeme devam edemiyor. Cihazda eslestirmeyi kontrol edin.'
      );
    }

    const forceNewFp =
      opts.force === true && String(opts.pairing_reset_at || this.pairingResetAt || '').trim() !== '';

    this._notifyPairingProgress({ stage: 'await_device', via: 'Pairing' });
    await this.runPairing({
      force: true,
      pairing_reset_at: forceNewFp ? String(opts.pairing_reset_at || this.pairingResetAt) : '',
    });

    return this._markDeviceReady();
  }

  /** pavodocs: eslestirme gerekirse /Pairing (TransactionSequence=1). */
  async ensurePairingIfNeeded(opts = {}) {
    const force = opts.force === true;
    if (!force && this.isPaired()) {
      return { paired: true, via: 'existing' };
    }
    return this.runPairing(opts);
  }

  async post(apiPath, payload, retryOn73 = true, timeoutMs = null) {
    const pairingPath = this._isPairingPath(apiPath);
    const effectiveTimeout = timeoutMs ?? (pairingPath ? PAIRING_HTTP_TIMEOUT_MS : TIMEOUT_MS);
    const sentSeq =
      payload &&
      payload.TransactionHandle &&
      payload.TransactionHandle.TransactionSequence != null
        ? payload.TransactionHandle.TransactionSequence
        : this._saleSequence;

    const logToPanel = async (response, level = 'info') => {
      try {
        if (this._panelCihaz && this._panelCihaz.api_url && this._panelCihaz.token) {
          const { postJson } = require('../agent/http');
          await postJson(this._panelCihaz.api_url, this._panelCihaz.token, {
            islem: 'pavo_log',
            endpoint: apiPath,
            payload: payload,
            response: response,
            level: level
          }, 5000);
        }
      } catch (e) {
        // Log gönderimi başarısız olursa ana akışı bozma
      }
    };

    let data;
    try {
      data = await this._post(apiPath, payload, effectiveTimeout);
      logToPanel(data, data.HasError ? 'error' : 'info');
    } catch (e) {
      logToPanel({ error: e.message }, 'error');
      throw e;
    }

    if (!data.HasError) {
      this._commitSequenceAfterRoundTrip(sentSeq, data);
      return data;
    }

    const code = parseInt(data.ErrorCode, 10);

    if (retryOn73 && this._isSequenceRetryError(code) && !pairingPath) {
      this._advanceSequenceAfterError(data, sentSeq);
      this._syncSaleSequence();
      // Sessizce Ping ile dogru sirayi yakala — POS'a ayni hatali satisi tekrar basma
      try {
        await this.probeTransactionSequence();
      } catch (_) {
        /* probe opsiyonel */
      }
      const next = { ...payload };
      if (next.TransactionHandle) {
        next.TransactionHandle = this.transactionHandle(this.sequence);
      }
      return this.post(apiPath, next, false, timeoutMs);
    }

    return data;
  }

  /**
   * GetSaleResult / CheckPendingSale — satis beklerken sorgu.
   * pavodocs: her istek guncel TransactionSequence ile gider; 73'te tek retry.
   */
  async _postPavoQuery(apiPath, payload, maxRetries = 3) {
    // Kart beklerken ayni tick'te GetSaleResult retry etme — her 73 POS ekraninda gorunur (REST).
    // Sirayi ilerletip ust poll dongusune birak (CARD_PAYMENT_POLL_MS / pause).
    const retryLimit = this._cardPaymentQueryMode ? 0 : maxRetries;
    let req = payload;
    let last = null;

    const logToPanel = async (reqPayload, response, level = 'info') => {
      try {
        if (this._panelCihaz && this._panelCihaz.api_url && this._panelCihaz.token) {
          const { postJson } = require('../agent/http');
          await postJson(this._panelCihaz.api_url, this._panelCihaz.token, {
            islem: 'pavo_log',
            endpoint: apiPath,
            payload: reqPayload,
            response: response,
            level: level
          }, 5000);
        }
      } catch (e) {
        // ignore
      }
    };

    for (let attempt = 0; attempt <= retryLimit; attempt++) {
      const sentSeq =
        req.TransactionHandle && req.TransactionHandle.TransactionSequence != null
          ? req.TransactionHandle.TransactionSequence
          : this._saleSequence;
      
      let data;
      try {
        data = await this._post(apiPath, req, TIMEOUT_MS);
        logToPanel(req, data, data.HasError ? 'error' : 'info');
      } catch (e) {
        logToPanel(req, { error: e.message }, 'error');
        throw e;
      }
      
      last = data;
      if (!data.HasError) {
        // Kart beklerken de her basarili sorgu sirayi ilerletir (aksi halde 73 dongusu)
        this._commitSequenceAfterRoundTrip(sentSeq, data);
        if (this._cardPaymentQueryMode) {
          this._cardQueryFrozenSequence = this.sequence;
          this._dispatchedTransactionSequence = this.sequence;
        }
        return data;
      }
      const code = parseInt(data.ErrorCode, 10);
      if (isPavoSaleResultPendingError(data) || code === PAVO_ERROR_SALE_NOT_FOUND) {
        this._commitSequenceAfterRoundTrip(sentSeq, data);
        if (this._cardPaymentQueryMode) {
          this._cardQueryFrozenSequence = this.sequence;
          this._dispatchedTransactionSequence = this.sequence;
        }
        return data;
      }
      if (this._isSequenceRetryError(code) && attempt < retryLimit) {
        // 73: POS gonderileni kaydeder — eski frozen seq ile tekrar deneme
        this._advanceSequenceAfterError(data, sentSeq);
        if (this._cardPaymentQueryMode) {
          this._cardQueryFrozenSequence = this.sequence;
          this._dispatchedTransactionSequence = this.sequence;
        }
        this._syncSaleSequence();
        req = { ...req };
        if (req.TransactionHandle) {
          req.TransactionHandle = this.transactionHandle(this._saleSequence);
        }
        continue;
      }
      if (data.TransactionHandle) {
        this._commitSequenceAfterRoundTrip(sentSeq, data);
        if (this._cardPaymentQueryMode) {
          this._cardQueryFrozenSequence = this.sequence;
          this._dispatchedTransactionSequence = this.sequence;
        }
      }
      return data;
    }
    return last;
  }

  _notifyPairingProgress(detail) {
    if (this.onPairingProgress) {
      try {
        this.onPairingProgress(detail);
      } catch (_) {
        /* ignore */
      }
    }
  }

  _buildPairingPayload(sourceFp) {
    return {
      TransactionHandle: this.pairingTransactionHandle(sourceFp),
    };
  }

  /** pavodocs: farkli Fingerprint yeniden eslestirme ekranini acar; 73 onlemi. */
  _refreshFingerprintForForcePairing(opts = {}) {
    const resetAt = String(opts.pairing_reset_at || this.pairingResetAt || '').trim();
    const salt = resetAt || String(Date.now());
    this.sourceFingerprint = makeSourceFingerprint(this.serialNo, salt);
    this._notifyPairingProgress({
      stage: 'new_fingerprint',
      source_fingerprint: this.sourceFingerprint,
      pairing_reset_at: resetAt || null,
    });
  }

  /** pavodocs: yalnizca tek /Pairing — TransactionHandle.TransactionSequence=1. */
  async _postPairing(sourceFp) {
    const body = this._buildPairingPayload(sourceFp);
    return this._post('/Pairing', body, PAIRING_HTTP_TIMEOUT_MS);
  }

  _pairingErrorHints(code) {
    const hints = [];
    if (code === 77) {
      hints.push('Pavo sistem hatasi (77): cihazi yeniden baslatin, REST modunu kontrol edin.');
    }
    if (code === 78) {
      hints.push(
        'TransactionHandle hatasi (78): seri no, saat (±5 dk) ve eslestirme sira no (1) kontrol edildi.'
      );
    }
    if (code === 71) {
      hints.push('Seri numarasi uyumsuz (71): paneldeki PAV seri no ile cihaz etiketi ayni olmali.');
    }
    if (code === 72) {
      hints.push('Saat uyumsuz (72): kasa PC saatini internet saati ile esitleyin.');
    }
    if (code === 73) {
      hints.push(
        'Islem sira numarasi hatasi (73): pavodocs — /Pairing ile sifirlayin; cihazda eski eslestirme varsa yeniden onaylayin.'
      );
    }
    if (code === 74) {
      hints.push('Fingerprint uyumsuz (74): panelden «Pavo eslestir» ile yeniden eslestirin (pavodocs).');
    }
    return hints;
  }

  /** pavodocs pairing-cihaz-eslestirme: basarili cevapta TransactionSequence >= 2. */
  _isPairingCompleteResponse(result) {
    if (!result || result.HasError) {
      return false;
    }
    const handle = result.TransactionHandle || {};
    const seq = parseInt(handle.TransactionSequence, 10);
    return Number.isFinite(seq) && seq >= 2;
  }

  /** pavodocs ping-cihaz-iletisim-sorgula: eslestirme durumu /Ping ile dogrulanir. */
  async _pingForPairingCheck(seq = 1) {
    const sentSeq = Math.max(1, parseInt(seq, 10) || 1);
    const payload = {
      TransactionHandle: {
        SerialNumber: this.serialNo,
        TransactionSequence: sentSeq,
        TransactionDate: nowIso(),
        Fingerprint: this.sourceFingerprint,
      },
    };
    try {
      const data = await this._post('/Ping', payload, TIMEOUT_MS);
      if (data.HasError) {
        const code = parseInt(data.ErrorCode, 10);
        if (code === 73 || code === 78) {
          this._advanceSequenceAfterError(data, sentSeq);
        }
        return { ok: false, result: data };
      }
      const handle = data.TransactionHandle || {};
      const respSerial = String(handle.SerialNumber || '').trim();
      if (respSerial) {
        this.serialNo = respSerial;
      }
      this._syncSequenceFromPingResponse(data, sentSeq);
      return {
        ok: true,
        result: data,
        sequence: this.sequence,
      };
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  }

  _applyPairingSuccess(result) {
    const handle = result.TransactionHandle || {};
    const respSerial = String(handle.SerialNumber || '').trim();
    if (respSerial) {
      this.serialNo = respSerial;
    }
    // pavodocs: Pairing sonrasi ilk islem TransactionSequence = 2
    this.sequence = 2;
    this.paired = true;
    this.targetFingerprint = this.sourceFingerprint;
    this._syncSaleSequence();
    this._saveLocalState({
      pairing_response: result,
      paired: true,
      paired_at: nowIso(),
      target_fingerprint: this.sourceFingerprint,
      transaction_sequence: this.sequence,
      pairing_pending: false,
      pairing_code: null,
      pairing_id: null,
    });
    this._notifyPairingProgress({
      stage: 'paired',
      source_fingerprint: this.sourceFingerprint,
      transaction_sequence: this.sequence,
      serial_no: this.serialNo,
      via: 'Pairing',
    });
    return result;
  }

  /** pavodocs: /Pairing aninda donerse kullanici onayi /Ping ile beklenir. */
  async _waitPairingConfirmedViaPing() {
    const deadline = Date.now() + PAIRING_POLL_MAX_MS;
    while (Date.now() < deadline) {
      await sleepMs(PAIRING_POLL_MS);
      this._notifyPairingProgress({
        stage: 'polling',
        via: 'Ping',
        remaining_sec: Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
      });
      const ping = await this._pingForPairingCheck(Math.max(2, this.sequence));
      if (ping.ok && ping.result) {
        return ping.result;
      }
    }
    return null;
  }

  async _callPairingOnce(sourceFp) {
    const MAX_PAIRING_TRIES = 5;
    let lastResult = null;

    for (let attempt = 0; attempt < MAX_PAIRING_TRIES; attempt++) {
      lastResult = await this._postPairing(sourceFp);
      if (!lastResult.HasError) {
        return { result: lastResult };
      }

      const code = extractPavoErrorCode(lastResult);
      if (code === 73 || code === 78) {
        this.absorbSequenceFromDeviceResponse(lastResult, false);
        if (attempt < MAX_PAIRING_TRIES - 1) {
          await sleepMs(1000);
          continue;
        }
      }
      if (code === 77 && attempt < MAX_PAIRING_TRIES - 1) {
        await sleepMs(1500);
        continue;
      }
      break;
    }

    return { result: lastResult };
  }

  _pairingTimeoutError(result, waitedSec) {
    const hints = [
      'Pavo cihazinda Harici Entegrasyon > REST acik mi kontrol edin.',
      'pavodocs: /Pairing gonderin, Pavo ekraninda Eslestir tusuna basin.',
      'Eslestirme durumu /Ping ile dogrulanir (GetPairing REST icin yoktur).',
    ];
    if (waitedSec > 0) {
      hints.unshift(`${waitedSec} sn boyunca cihaz onayi beklenildi.`);
    }
    const err = new Error(
      `Pavo eslestirme tamamlanamadi. ${hints.join(' ')} Cevap: ${pairingResponseSnippet(result)}`
    );
    err.pairingDebug = {
      waited_sec: waitedSec,
      response: result,
    };
    return err;
  }

  /** pavodocs /Pairing: TransactionSequence=1, POS ekraninda onay beklenir. */
  async runPairing(opts = {}) {
    if (_pavoPairingFlight) {
      return _pavoPairingFlight;
    }
    _pavoPairingFlight = this._runPairingInner(opts).finally(() => {
      _pavoPairingFlight = null;
    });
    return _pavoPairingFlight;
  }

  async _runPairingInner(opts = {}) {
    this._validatePavoConfig();
    this.clearLocalPairingState();

    const resetAt = String(opts.pairing_reset_at || this.pairingResetAt || '').trim();
    if (resetAt !== '') {
      this._refreshFingerprintForForcePairing(opts);
    } else if (!String(this.sourceFingerprint || '').trim()) {
      this.sourceFingerprint = makeSourceFingerprint(this.serialNo);
    }

    this._notifyPairingProgress({ stage: 'await_device', via: 'Pairing' });

    const { result } = await this._callPairingOnce(this.sourceFingerprint);
    if (result.HasError) {
      const code = extractPavoErrorCode(result);
      const hints = this._pairingErrorHints(code);
      throw new Error(
        `Pairing basarisiz: ${code || result.ErrorCode || '?'} - ${result.Message || result.ErrorMessage || ''}${hints.length ? ' ' + hints.join(' ') : ''}`
      );
    }

    let successResult = result;
    if (!this._isPairingCompleteResponse(result)) {
      successResult = await this._waitPairingConfirmedViaPing();
      if (!successResult) {
        throw this._pairingTimeoutError(result, Math.round(PAIRING_POLL_MAX_MS / 1000));
      }
    }

    this._applyPairingSuccess(successResult);

    const probe = await this.probeTransactionSequence();
    if (!probe.ok) {
      this.paired = false;
      throw new Error(
        'Pairing sonrasi Ping basarisiz. pavodocs: eslestirme /Ping ile dogrulanmali — Pavo ekraninda Eslestir tusuna basin.'
      );
    }

    try {
      await this.fetchPaymentMediators();
    } catch (_) {
      /* opsiyonel */
    }

    return successResult;
  }

  _validatePavoConfig() {
    if (!this.ip) {
      throw new Error('Pavo IP yapilandirilmamis — panelden kaydedin.');
    }
    if (!this.serialNo) {
      throw new Error('Pavo seri numarasi yapilandirilmamis — panelden kaydedin.');
    }
    if (!this.sourceFingerprint) {
      this.sourceFingerprint = makeSourceFingerprint(this.serialNo);
    }
  }

  async fetchPaymentMediators() {
    if (!this.paired) return [];
    this._syncSaleSequence();
    const mediatorSeq = this.sequence;
    const payload = { TransactionHandle: this.transactionHandle(mediatorSeq) };
    const res = await this.post('/PaymentMediators', payload, true);
    if (res.HasError) {
      throw new Error(`PaymentMediators: ${res.Message || res.ErrorCode || 'basarisiz'}`);
    }
    await this._finalizeSequenceFromResponse(res, mediatorSeq);
    const list = res.Data && Array.isArray(res.Data.PaymentMediators) ? res.Data.PaymentMediators : [];
    this.paymentMediators = list;
    this._saveLocalState({ payment_mediators: list });
    return list;
  }

  _resolveMediatorId(mediatorId, paymentTypeId) {
    const mid = parseInt(mediatorId, 10);
    const pt = parseInt(paymentTypeId, 10);
    if (this.paymentMediators.length) {
      if (mid > 0) {
        const byId = this.paymentMediators.find(
          (m) => m && parseInt(m.Id, 10) === mid && m.IsActive !== false
        );
        if (byId) return parseInt(byId.Id, 10);
      }
      if (pt > 0) {
        // Normal odeme: IsExternal olmayan mediator tercih et
        const internal = this.paymentMediators.find(
          (m) =>
            m &&
            parseInt(m.PaymentTypeId, 10) === pt &&
            m.IsActive !== false &&
            m.IsExternal !== true &&
            m.IsExternal !== 1
        );
        if (internal) return parseInt(internal.Id, 10);
        const match = this.paymentMediators.find(
          (m) => m && parseInt(m.PaymentTypeId, 10) === pt && m.IsActive !== false
        );
        if (match) return parseInt(match.Id, 10);
      }
    }
    if (mid > 0) return mid;
    return pt === 2 ? 2 : 1;
  }

  _paymentHintFromFis(fis) {
    const oy = String(fis.odeme_yontemi || '').toLowerCase();
    const parts = [
      fis.odeme_yontemi,
      fis.payment_type,
      fis.force_card ? 'kredi_karti' : '',
    ];
    if (oy === 'nakit' || oy === 'cash') {
      parts.push('nakit');
    }
    if (oy === 'parcali' || fis.pavo_parcali_odeme || fis.pavo_parcali_tam_kapanis) {
      parts.push('parcali');
    }
    return parts.filter(Boolean).join('|');
  }

  _isParcaliPaymentFis(fis) {
    const oy = String((fis && fis.odeme_yontemi) || '').toLowerCase();
    return (
      oy === 'parcali' ||
      oy === 'partial' ||
      fis.pavo_parcali_odeme === true ||
      fis.pavo_parcali_tam_kapanis === true
    );
  }

  _rawSplitCashCardAmounts(fis) {
    let cash = Math.round(parseFloat((fis && (fis.nakit_tutar || fis.pavo_collect_cash_amount)) || 0) * 100) / 100;
    let card = Math.round(
      parseFloat((fis && (fis.kart_tutar || fis.pavo_collect_card_amount || fis.pavo_collect_card)) || 0) * 100
    ) / 100;
    if (cash > 0.009 && card > 0.009) return { cash, card };
    cash = 0;
    card = 0;
    const raw = Array.isArray(fis && fis.payments) ? fis.payments : [];
    for (const p of raw) {
      if (!p || typeof p !== 'object') continue;
      const amt = Math.round(parseFloat(p.Amount ?? p.amount ?? 0) * 100) / 100;
      if (!(amt > 0.009)) continue;
      const med = parseInt(p.Mediator ?? p.mediator ?? 0, 10);
      if (med === 2) card += amt;
      else cash += amt;
    }
    return { cash, card };
  }

  /** Nakit + kart ayni satis — InitiateSale tek belgede kart yazar; Start+AddPayment+Finalize sart. */
  _isSplitPaymentFis(fis) {
    if (!fis || typeof fis !== 'object') return false;
    if (this._isParcaliPaymentFis(fis)) {
      const amount = Math.round(parseFloat(fis.total_price || fis.gross_price || 0) * 100) / 100;
      const payments = this._prepareSalePayments(fis, amount, String(fis.currency_code || 'TRY'));
      let cash = 0;
      let card = 0;
      for (const p of payments) {
        if (!p || !(parseFloat(p.Amount) > 0.009)) continue;
        if (this._paymentMediatorIsCard(p)) card += parseFloat(p.Amount);
        else cash += parseFloat(p.Amount);
      }
      if (cash > 0.009 && card > 0.009) return true;
    }
    const raw = this._rawSplitCashCardAmounts(fis);
    return raw.cash > 0.009 && raw.card > 0.009;
  }

  _ensureSplitPaymentsOnFis(fis) {
    if (!fis || typeof fis !== 'object') return fis;
    let nakit = Math.round(parseFloat(fis.nakit_tutar || 0) * 100) / 100;
    let kart = Math.round(parseFloat(fis.kart_tutar || fis.pavo_collect_card_amount || 0) * 100) / 100;
    const payments = Array.isArray(fis.payments) ? fis.payments : [];
    if (!(nakit > 0.009 && kart > 0.009) && payments.length) {
      nakit = 0;
      kart = 0;
      for (const p of payments) {
        if (!p || typeof p !== 'object') continue;
        const amt = Math.round(parseFloat(p.Amount ?? p.amount ?? 0) * 100) / 100;
        if (!(amt > 0.009)) continue;
        const med = parseInt(p.Mediator ?? p.mediator ?? 0, 10);
        if (med === 2) kart += amt;
        else nakit += amt;
      }
    }
    if (nakit > 0.009 && kart > 0.009) {
      fis.odeme_yontemi = 'parcali';
      fis.pavo_parcali_odeme = true;
      fis.force_card = false;
      fis.pavo_collect_card_amount = kart;
      fis.nakit_tutar = nakit;
      fis.kart_tutar = kart;
      fis.payments = [
        applyPavoCurrencyFields({ Mediator: 1, Amount: nakit }, String(fis.currency_code || 'TRY')),
        applyPavoCurrencyFields({ Mediator: 2, Amount: kart }, String(fis.currency_code || 'TRY')),
      ];
    }
    return fis;
  }

  _fisItemGross(fis) {
    // Parçalı kontrolde total_price fallback YASAK — UI collect yazınca gross=collect sanılıp avans kaçıyordu.
    const fromItems = sumPavoFisItemsOnly(fis);
    if (fromItems > 0.009) return fromItems;
    return 0;
  }

  _fisCollectablePaymentSum(fis) {
    const tagged = Math.round(parseFloat((fis && fis.pavo_collect_amount) || 0) * 100) / 100;
    if (tagged > 0.009) return tagged;
    const explicit = normalizePavoPayments(
      fis && fis.payments,
      0,
      String((fis && fis.currency_code) || 'TRY'),
      this._paymentHintFromFis(fis)
    );
    let sum = 0;
    for (const p of explicit) {
      const amt = parseFloat(p && p.Amount);
      if (Number.isFinite(amt) && amt > 0) sum += amt;
    }
    if (sum > 0.009) return Math.round(sum * 100) / 100;
    const raw = this._rawSplitCashCardAmounts(fis);
    const both = Math.round((raw.cash + raw.card) * 100) / 100;
    if (both > 0.009) return both;
    return 0;
  }

  _fisExternalPaymentSum(fis) {
    const raw = Array.isArray(fis && fis.external_payments) ? fis.external_payments : [];
    let sum = 0;
    for (const row of raw) {
      const amt = parseFloat(row && (row.Amount ?? row.amount));
      if (Number.isFinite(amt) && amt > 0) sum += amt;
    }
    return Math.round(sum * 100) / 100;
  }

  _shrinkFisToAdvanceCollect(fis, collect) {
    const amt = Math.round(parseFloat(collect || 0) * 100) / 100;
    if (!(amt > 0.009) || !fis || typeof fis !== 'object') return fis;
    fis.pavo_flow = 'advance_sale';
    fis.pavo_sale_flow = 'advance_sale';
    fis.sale_reason = String(fis.sale_reason || '').trim() || 'Avans Odeme';
    fis.pavo_collect_amount = amt;
    fis.total_price = amt;
    fis.gross_price = amt;
    fis.TotalPrice = amt;
    fis.GrossPrice = amt;
    fis.items = [];
    fis.pavo_parcali_tam_kapanis = false;
    fis.external_payments = [];
    delete fis.main_document_type;
    // Eski PHP payments tam tutarda kalırsa AddPayment 2171 ister — UI tutarına çek.
    const split = this._rawSplitCashCardAmounts(fis);
    const cur = String(fis.currency_code || 'TRY');
    if (split.cash > 0.009 && split.card > 0.009) {
      const ratio = amt / Math.max(0.01, split.cash + split.card);
      const nakit = Math.round(split.cash * ratio * 100) / 100;
      const kart = Math.round((amt - nakit) * 100) / 100;
      fis.nakit_tutar = nakit;
      fis.kart_tutar = kart;
      fis.pavo_collect_cash_amount = nakit;
      fis.pavo_collect_card_amount = kart;
      fis.odeme_yontemi = 'parcali';
      fis.pavo_parcali_odeme = true;
      fis.force_card = false;
      fis.payments = [
        applyPavoCurrencyFields({ Mediator: 1, Amount: nakit }, cur),
        applyPavoCurrencyFields({ Mediator: 2, Amount: Math.max(0.01, kart) }, cur),
      ];
    } else {
      const isCard = this._isCardPaymentFis(fis) && !(split.cash > 0.009);
      fis.payments = [
        applyPavoCurrencyFields({ Mediator: isCard ? 2 : 1, Amount: amt }, cur),
      ];
      fis.odeme_yontemi = isCard ? 'kredi_karti' : 'nakit';
      fis.force_card = !!isCard;
    }
    return fis;
  }

  /** Hazirlanabilir ExternalPayments toplami (cihazin kabul edecegi). */
  _fisPreparedExternalPaymentSum(fis) {
    try {
      let sum = 0;
      for (const row of this._prepareExternalPayments(fis)) {
        const amt = parseFloat(row && row.Amount);
        if (Number.isFinite(amt) && amt > 0) sum += amt;
      }
      return Math.round(sum * 100) / 100;
    } catch (_) {
      return 0;
    }
  }

  /** UI 1090, POS 2171 olmasın: tahsil + onceki < sepet ise avans (StartAdvanceSale). */
  _forceAdvanceIfPartialCollect(fis) {
    if (!fis || typeof fis !== 'object') return fis;
    const flow = String(fis.pavo_flow || fis.pavo_sale_flow || '').toLowerCase();
    if (flow === 'advance_sale' || flow === 'advance') return fis;
    let collect = this._fisCollectablePaymentSum(fis);
    const wantExt = this._fisExternalPaymentSum(fis);
    const external = this._fisPreparedExternalPaymentSum(fis);
    const gross = this._fisItemGross(fis);
    // Onceki odeme niyeti var ama IsExternal hazir degil → kalan = gross - onceki
    if (!(collect > 0.009) && wantExt > 0.009 && gross > wantExt + 0.05) {
      collect = Math.round((gross - wantExt) * 100) / 100;
    }
    if (!(collect > 0.009) || !(gross > 0.009)) return fis;
    if (collect + external + 0.05 >= gross) return fis;
    return this._shrinkFisToAdvanceCollect(fis, collect);
  }

  /**
   * Onceki tahsilat ExternalPayments olarak cihaza yazilamiyorsa (IsExternal mediator yok),
   * tam sepet + eksik external → POS yine 2171 ister. Bu durumda sadece bu tur tutarina avans.
   */
  _ensureCollectMatchesPosAmount(fis) {
    if (!fis || typeof fis !== 'object') return fis;
    const flow = String(fis.pavo_flow || fis.pavo_sale_flow || '').toLowerCase();
    if (flow === 'advance_sale' || flow === 'advance') return fis;
    const collect = this._fisCollectablePaymentSum(fis);
    const gross = this._fisItemGross(fis);
    if (!(collect > 0.009) || !(gross > 0.009)) return fis;
    if (collect + 0.05 >= gross) return fis;

    const wantExt = this._fisExternalPaymentSum(fis);
    const gotExt = this._fisPreparedExternalPaymentSum(fis);
    if (collect + gotExt + 0.05 >= gross && gotExt + 0.05 >= wantExt) {
      return fis;
    }
    return this._shrinkFisToAdvanceCollect(fis, collect);
  }

  _isCardPaymentFis(fis) {
    if (this._isParcaliPaymentFis(fis)) {
      const kartTutar = Math.round(
        parseFloat(fis.pavo_collect_card_amount || fis.pavo_collect_card || 0) * 100
      ) / 100;
      if (kartTutar > 0.009) {
        return true;
      }
      const payments = Array.isArray(fis.payments) ? fis.payments : [];
      for (const p of payments) {
        if (!p || typeof p !== 'object') continue;
        const med = parseInt(p.Mediator ?? p.mediator ?? 0, 10);
        const amt = parseFloat(p.Amount ?? p.amount ?? 0);
        if (med === 2 && amt > 0.009) return true;
      }
      return false;
    }
    if (fis.force_card === true || fis.force_card === 1 || fis.force_card === '1') {
      return true;
    }
    return pavoPaymentHintIsCard(this._paymentHintFromFis(fis));
  }

  async _reportCardProgress(partial) {
    if (typeof this.onCardProgress !== 'function') return;
    try {
      await this.onCardProgress(partial);
    } catch (_) {
      /* ignore */
    }
  }

  async _resolveCardPaymentAfterSale(fis, saleResponse, viaLabel = 'sale_response', dispatchSeq = 0) {
    const verdict = evaluatePavoSalePaymentState(saleResponse && saleResponse.Data);
    // Nakit dahil: DocumentCreated(5)/Completed(6) vs henuz bitmemis cevap
    if (!this._isCardPaymentFis(fis)) {
      if (verdict.done) {
        if (!verdict.ok) {
          throw new Error(verdict.message || 'Pavo nakit odemesi tamamlanmadi.');
        }
        return {
          ok: true,
          via: viaLabel,
          data: (saleResponse && saleResponse.Data) || {},
        };
      }
      // InitiateSale erken donerse GetSaleResult ile belge olusumunu bekle
      return this._waitCardPaymentWithProgress(fis, saleResponse, { dispatchSeq });
    }
    if (verdict.done) {
      if (!verdict.ok) {
        await this._reportCardProgress({
          card_pending: false,
          phase: verdict.phase || 'iptal',
          card_payment_phase: verdict.phase || 'iptal',
          card_payment_message: verdict.message || 'Pavo odemesi iptal edildi.',
          sale_number: extractSaleNumberFromResponse(saleResponse),
          order_no: String(fis.order_no || '').trim(),
          dispatch_transaction_sequence: dispatchSeq,
          initiate: saleResponse,
          restaurant: saleResponse,
          advance: saleResponse,
          last_probe: saleResponse && saleResponse.Data ? { Data: saleResponse.Data } : null,
          updated_at: nowIso(),
        });
        throw new Error(verdict.message || 'Pavo kart odemesi tamamlanmadi.');
      }
      return {
        ok: true,
        via: viaLabel,
        data: (saleResponse && saleResponse.Data) || {},
      };
    }
    return this._waitCardPaymentWithProgress(fis, saleResponse, { dispatchSeq });
  }

  async _findPendingSaleResponse(fis) {
    const saleNumber = String(fis.pavo_sale_number || fis.sale_number || '').trim();
    const orderNo = String(fis.order_no || '').trim();
    if (!orderNo && !saleNumber) {
      return null;
    }
    this._beginCardPaymentQueryMode();
    try {
      const probe = await this._probeSalePaymentState(
        saleNumber || null,
        saleNumber ? null : orderNo || null,
        true
      );
      if (probe.error && probe.error.HasError) {
        const code = parseInt(probe.error.ErrorCode, 10);
        if (code === PAVO_ERROR_SEQUENCE || code === PAVO_ERROR_TX_HANDLE) {
          return null;
        }
      }
      if (!probe.response || probe.response.HasError) {
        return null;
      }
      const verdict = probe.verdict || evaluatePavoSalePaymentState(probe.response.Data);
      if (verdict.done && !verdict.ok) {
        return null;
      }
      return probe.response;
    } catch (_) {
      return null;
    } finally {
      this._endCardPaymentQueryMode();
    }
  }

  async _resumeCardPaymentIfPending(fis, initialResponse) {
    const pending = initialResponse || (await this._findPendingSaleResponse(fis));
    if (!pending) {
      return null;
    }
    const verdict = evaluatePavoSalePaymentState(pending.Data);
    if (verdict.done && verdict.ok) {
      return {
        ok: true,
        via: 'pending_probe',
        data: pending.Data || {},
      };
    }
    if (verdict.done && !verdict.ok) {
      return null;
    }
    return this._waitCardPaymentWithProgress(fis, pending);
  }

  async _waitCardPaymentWithProgress(fis, initialResponse, opts = {}) {
    const dispatchedSeq = this._resolveDispatchedTransactionSequence(fis, initialResponse, opts);
    // Satis seq N POS'ta kayitli → GetSaleResult N+1 ile baslar (aksi halde surekli 73)
    const queryStartSeq = Math.max(
      (Number.isFinite(dispatchedSeq) && dispatchedSeq > 0 ? dispatchedSeq + 1 : 0),
      this.sequence || 1
    );
    const saleNumber = extractSaleNumberFromResponse(initialResponse);
    const progressBase = {
      card_pending: true,
      phase: 'pos_bekliyor',
      sale_number: saleNumber,
      order_no: String(fis.order_no || '').trim(),
      sale_dispatched: true,
      dispatch_transaction_sequence: dispatchedSeq,
      query_transaction_sequence: queryStartSeq,
      restaurant: initialResponse,
      initiate: initialResponse,
      advance: initialResponse,
      start_advance: initialResponse,
      finalize: initialResponse,
      updated_at: nowIso(),
    };
    await this._reportCardProgress(progressBase);
    this._beginCardPaymentQueryMode(queryStartSeq);
    try {
      const onProgress = async (probeWrap) => {
      const probeRes = probeWrap && probeWrap.response ? probeWrap.response : probeWrap;
      const verdict = (probeWrap && probeWrap.verdict) || {};
      const phase = verdict.phase || 'bekliyor';
      let mesaj = 'Pavo cihazinda kart odemesi bekleniyor…';
      if (phase === 'tamam') mesaj = 'Pavo kart odemesi tamamlandi.';
      else if (phase === 'iptal') mesaj = 'Pavo odemesi iptal edildi.';
      else if (phase === 'basarisiz') mesaj = 'Pavo kart odemesi basarisiz.';
      else if (phase === 'finalize_askida') mesaj = 'Askidaki satis FinalizeSale ile sonlandiriliyor…';
      else if (phase === 'iptal_askida') mesaj = 'Kart suresi doldu; odeme iptal ediliyor…';
      else if (phase === 'timeout_kontrol') mesaj = 'Kart suresi doldu; satis durumu kontrol ediliyor…';
      const cancelled = phase === 'iptal' || phase === 'basarisiz';
      await this._reportCardProgress({
        ...progressBase,
        card_pending: !cancelled,
        phase: cancelled ? phase : progressBase.phase,
        card_payment_phase: phase,
        card_payment_message: mesaj,
        probe_source: (probeWrap && probeWrap.source) || 'GetSaleResult',
        last_probe: probeRes && !probeRes.HasError ? { Data: probeRes.Data || {} } : null,
        updated_at: nowIso(),
      });
    };
      const cardPayment = await this.waitForCardPaymentResult(
        fis,
        initialResponse,
        CARD_PAYMENT_WAIT_MS,
        onProgress,
        { initialPauseMs: 0, passivePosWait: true }
      );
      return cardPayment;
    } finally {
      this._endCardPaymentQueryMode();
    }
  }

  _resolveCardMediatorId() {
    return this._resolveMediatorId(0, 2);
  }

  async _ensurePaymentMediatorsForSale(fis) {
    if (!this.paymentMediators.length) {
      try {
        await this.fetchPaymentMediators();
      } catch (_) {
        /* varsayilan mediator */
      }
    }
  }

  _prepareSalePayments(fis, amount, currency) {
    const hint = this._paymentHintFromFis(fis);
    let payments = normalizePavoPayments(fis.payments, amount, currency, hint);
    const want = Math.round(parseFloat(amount || 0) * 100) / 100;
    let paySum = 0;
    for (const p of payments) {
      const a = parseFloat(p && p.Amount);
      if (Number.isFinite(a) && a > 0) paySum += a;
    }
    paySum = Math.round(paySum * 100) / 100;
    // UI collect 1, PHP payments 2171 → POS AddPayment 2171 isterdi
    if (want > 0.009 && paySum > 0.009 && Math.abs(paySum - want) > 0.05) {
      if (payments.length === 1) {
        payments = [{ ...payments[0], Amount: want }];
      } else {
        const ratio = want / paySum;
        let allocated = 0;
        payments = payments.map((p, idx) => {
          if (idx === payments.length - 1) {
            const last = Math.round((want - allocated) * 100) / 100;
            return { ...p, Amount: Math.max(0.01, last) };
          }
          const next = Math.round(parseFloat(p.Amount) * ratio * 100) / 100;
          allocated += next;
          return { ...p, Amount: next };
        });
      }
    }
    const splitAmts = this._rawSplitCashCardAmounts({
      ...(fis || {}),
      payments: payments.length ? payments : fis && fis.payments,
    });
    const keepSplit =
      this._isParcaliPaymentFis(fis) || (splitAmts.cash > 0.009 && splitAmts.card > 0.009);

    // Nakit+kart satırlarını tek karta düşürme — e-arşivde tüm tutar kart görünür.
    if (!keepSplit && this._isCardPaymentFis(fis)) {
      const hasCash = payments.some((p) => {
        const med = parseInt(p && p.Mediator, 10);
        return med === 1 && parseFloat(p.Amount) > 0.009;
      });
      if (!hasCash) {
        const cardMed = this._resolveCardMediatorId();
        payments = payments.map((p) => ({ ...p, Mediator: cardMed }));
        if (!payments.length && amount > 0) {
          payments = [
            applyPavoCurrencyFields({ Mediator: cardMed, Amount: amount }, currency),
          ];
        }
        return payments;
      }
    }

    return payments.map((p) => {
      const rawMed = parseInt(p && p.Mediator, 10) || 0;
      const wantType = rawMed === 2 ? 2 : 1;
      return {
        ...p,
        Mediator: this._resolveMediatorId(rawMed === 1 || rawMed === 2 ? 0 : rawMed, wantType),
      };
    });
  }

  _resolveExternalPaymentMediator(paymentTypeId = 1) {
    const pt = parseInt(paymentTypeId, 10) || 1;
    if (this.paymentMediators.length) {
      const external = this.paymentMediators.find(
        (m) =>
          m &&
          m.IsActive !== false &&
          (m.IsExternal === true || m.IsExternal === 1) &&
          parseInt(m.PaymentTypeId, 10) === pt
      );
      if (external) return external;
      const byType = this.paymentMediators.find(
        (m) => m && m.IsActive !== false && parseInt(m.PaymentTypeId, 10) === pt
      );
      if (byType) return byType;
    }
    return null;
  }

  _prepareExternalPayments(fis) {
    const raw = Array.isArray(fis.external_payments) ? fis.external_payments : [];
    if (!raw.length) return [];
    const currency = String(fis.currency_code || 'TRY');
    const out = [];
    for (const row of raw) {
      if (!row || typeof row !== 'object') continue;
      const amount = Math.round(parseFloat(row.Amount ?? row.amount ?? 0) * 100) / 100;
      if (amount <= 0) continue;
      const yontem = String(row.odeme_yontemi || row.payment_method || '').toLowerCase();
      const cardHint =
        yontem.includes('kart') ||
        yontem.includes('kredi') ||
        parseInt(row.Mediator ?? row.mediator ?? 0, 10) === 2;
      let type = parseInt(row.Type ?? row.type ?? 0, 10);
      if (!type || type === 20) {
        type = cardHint ? 2 : 1;
      }
      // pavodocs: ExternalPayments yalniz IsExternal mediator kabul eder.
      // Sahte Mediator=1/2 gondermek cihazda yok sayilir; POS tam tutari ister.
      const mediatorRow = this._resolveExternalPaymentMediator(type);
      if (!mediatorRow || !(mediatorRow.IsExternal === true || mediatorRow.IsExternal === 1)) {
        continue;
      }
      const mediator = parseInt(mediatorRow.Id, 10);
      let brandFinal = parseInt(
        mediatorRow.BrandId ?? mediatorRow.PaymentProviderBrandId ?? mediatorRow.Brand ?? 0,
        10
      );
      if (!brandFinal) {
        brandFinal = parseInt(row.Brand ?? row.brand ?? (cardHint ? 2 : 1), 10) || (cardHint ? 2 : 1);
      }
      if (!mediator || !brandFinal) continue;
      if (mediatorRow && parseInt(mediatorRow.PaymentTypeId, 10) > 0) {
        type = parseInt(mediatorRow.PaymentTypeId, 10);
      }
      const ref = String(
        row.ExternalReferenceText ?? row.external_reference_text ?? row.sale_number ?? ''
      ).trim();
      const entry = {
        Type: type,
        Mediator: mediator,
        Brand: brandFinal,
        Amount: amount,
      };
      applyPavoCurrencyFields(entry, currency);
      if (ref) entry.ExternalReferenceText = ref;
      out.push(entry);
    }
    return out;
  }

  _applyCardOnlySaleFlags(sale, fis) {
    if (this._isParcaliPaymentFis(fis)) return sale;
    if (!this._isCardPaymentFis(fis)) return sale;
    const cardMed = this._resolveCardMediatorId();
    sale.AllowedPaymentMediators = [{ Mediator: cardMed }];
    sale.ShowCreditCardMenu = false;
    // pavodocs: false → Tekrar Dene / Nakit / Kredi Kartı menüsü çıkmaz; satış iptal döner
    sale.TryAgainOnPaymentFailure = false;
    sale.ReferOtherMediatorsToRetryPayment = false;
    sale.SkipAmountCash = true;
    sale.SendResponseBeforePrint = false;
    sale.CardReadTimeout = CARD_READ_TIMEOUT_SEC;
    sale.AllowDismissCardRead = false;
    return sale;
  }

  _cardQuerySequenceValue() {
    this._syncSaleSequence();
    if (this._cardPaymentQueryMode && this._cardQueryFrozenSequence > 0) {
      // Frozen = bir sonraki gonderilecek sorgu sirasi (satis seq degil)
      return Math.max(this._cardQueryFrozenSequence, this._saleSequence);
    }
    return this._saleSequence;
  }

  _bumpCardQueryFrozenSequence() {
    if (this._cardPaymentQueryMode) {
      this._syncSaleSequence();
      const next = Math.max(this._cardQueryFrozenSequence, this._saleSequence) + 1;
      this.sequence = Math.max(this.sequence, next);
      this._syncSaleSequence();
      this._cardQueryFrozenSequence = this.sequence;
      this._dispatchedTransactionSequence = this.sequence;
    }
  }

  /**
   * Kart beklerken GetSaleResult sorgulari.
   * @param {number} queryStartSeq - satis dispatch seq DEGIL; satis N ise buraya N+1 gelir.
   */
  _beginCardPaymentQueryMode(queryStartSeq = 0) {
    this._cardPaymentQueryMode = true;
    const pin = parseInt(queryStartSeq, 10);
    const start =
      Number.isFinite(pin) && pin > 0
        ? Math.max(pin, this.sequence || 1)
        : Math.max(1, this.sequence || 1);
    this.sequence = Math.max(this.sequence || 1, start);
    this._syncSaleSequence();
    this._cardQueryFrozenSequence = this.sequence;
    this._dispatchedTransactionSequence = this.sequence;
  }

  _endCardPaymentQueryMode() {
    this._cardPaymentQueryMode = false;
    this._cardQueryFrozenSequence = 0;
    this._dispatchedTransactionSequence = 0;
  }

  /** POS'a gonderilen satis isteginin TransactionSequence degeri. */
  _resolveDispatchedTransactionSequence(fis, initialResponse = null, opts = {}) {
    const fromOpts = parseInt(opts.dispatchSeq, 10);
    if (Number.isFinite(fromOpts) && fromOpts > 0) {
      return fromOpts;
    }
    const resume = fis && fis.resume_sonuc;
    const fromResume = parseInt(
      resume?.dispatch_transaction_sequence ?? resume?.query_transaction_sequence,
      10
    );
    if (Number.isFinite(fromResume) && fromResume > 0) {
      return fromResume;
    }
    const fromResponse = parseInt(initialResponse?.TransactionHandle?.TransactionSequence, 10);
    if (Number.isFinite(fromResponse) && fromResponse > 0) {
      return fromResponse;
    }
    this._syncSaleSequence();
    return this._saleSequence;
  }

  /**
   * pavodocs AbandonSuspendedSale — askidaki avans satisini iptal et (hata 30).
   */
  async _abandonSuspendedSale(saleNumber, orderNo, queryMode = false) {
    const sn = String(saleNumber || '').trim();
    const on = String(orderNo || '').trim();
    if (!sn && !on) {
      return null;
    }
    const seq = queryMode ? this._cardQuerySequenceValue() : this._saleSequence;
    const sale = {
      RefererApp: REFERER_APP,
      RefererAppVersion: REFERER_VERSION,
      CancelReason: 'GaziMenu askidaki satistan vazgecildi.',
      SendResponseBeforePrint: true,
    };
    if (sn) sale.SaleNumber = sn;
    else sale.OrderNo = on;
    const payload = {
      TransactionHandle: this.transactionHandle(seq),
      Sale: sale,
    };
    const res = queryMode
      ? await this._postPavoQuery('/AbandonSuspendedSale', payload, 1)
      : await this.post('/AbandonSuspendedSale', payload, true);
    if (!res.HasError && !queryMode) {
      await this._finalizeSequenceFromResponse(res, seq);
    }
    return res;
  }

  /**
   * pavodocs FinalizeSale — odemesi alinmis askidaki satisi sonlandir.
   */
  async _finalizeSale(saleNumber, orderNo, queryMode = false) {
    const sn = String(saleNumber || '').trim();
    const on = String(orderNo || '').trim();
    if (!sn && !on) {
      return null;
    }
    const seq = queryMode ? this._cardQuerySequenceValue() : this._saleSequence;
    const sale = {
      RefererApp: REFERER_APP,
      RefererAppVersion: REFERER_VERSION,
      SendResponseBeforePrint: true,
    };
    if (sn) sale.SaleNumber = sn;
    else sale.OrderNo = on;
    const payload = {
      TransactionHandle: this.transactionHandle(seq),
      Sale: sale,
    };
    const res = queryMode
      ? await this._postPavoQuery('/FinalizeSale', payload, 1)
      : await this.post('/FinalizeSale', payload, true);
    if (!res.HasError && !queryMode) {
      await this._finalizeSequenceFromResponse(res, seq);
    }
    return res;
  }

  /**
   * pavodocs AbortCurrentPayment — odeme ekraninda Satistan Vazgec (Tekrar Dene menusu).
   */
  async _abortCurrentPayment(queryMode = false) {
    const seq = queryMode ? this._cardQuerySequenceValue() : this._saleSequence;
    const payload = {
      TransactionHandle: this.transactionHandle(seq),
    };
    const res = queryMode
      ? await this._postPavoQuery('/AbortCurrentPayment', payload, 1)
      : await this.post('/AbortCurrentPayment', payload, true);
    if (!res.HasError && !queryMode) {
      await this._finalizeSequenceFromResponse(res, seq);
    }
    return res;
  }

  async abortCurrentSale() {
    this._userAbort = true;
    try {
      await this._abortCurrentPayment(this._cardPaymentQueryMode === true);
    } catch (_) {
      /* AbortCurrentPayment opsiyonel */
    }
    try {
      await this._abandonSuspendedSale(
        this._cardWaitSaleNumber || null,
        this._cardWaitOrderNo || null,
        this._cardPaymentQueryMode === true
      );
    } catch (_) {
      /* abandon opsiyonel */
    }
  }

  /**
   * CardReadTimeout: durum kontrol.
   * Odeme alindiysa FinalizeSale; alinmadiysa Abort + Abandon (Tekrar Dene ekrani cikmasin / kapansin).
   */
  async _handleCardReadTimeoutSale(fis, saleNumber, orderNo, saleId, lastProbe, onProgress) {
    const queryMode = this._cardPaymentQueryMode === true;
    const report = async (source, response, verdict) => {
      if (typeof onProgress !== 'function') return;
      try {
        await onProgress({ source, response, verdict });
      } catch (_) {
        /* ignore */
      }
    };

    let probe = null;
    try {
      probe = await this._probeSalePaymentState(saleNumber, orderNo, queryMode, saleId);
    } catch (_) {
      probe = {
        source: 'timeout_probe',
        response: lastProbe,
        verdict: evaluatePavoSalePaymentState(lastProbe && lastProbe.Data),
      };
    }

    await report(
      (probe && probe.source) || 'timeout_probe',
      (probe && probe.response) || lastProbe,
      (probe && probe.verdict) || { done: false, ok: false, phase: 'timeout_kontrol' }
    );

    if (probe && probe.verdict && probe.verdict.done) {
      if (probe.verdict.ok) {
        return {
          ok: true,
          via: (probe && probe.source) || 'timeout_probe',
          phase: probe.verdict.phase || 'tamam',
          data: (probe.response && probe.response.Data) || {},
        };
      }
      throw new Error(probe.verdict.message || 'Pavo kart odemesi tamamlanmadi.');
    }

    const data = (probe && probe.response && probe.response.Data) || (lastProbe && lastProbe.Data) || null;
    const remaining = pavoRemainingPaymentAmount(data);
    const paidNoRemain = remaining !== null && remaining <= 0.009;
    const statusId = data ? parseInt(data.StatusId, 10) : 0;
    const payments = data && Array.isArray(data.AddedPayments) ? data.AddedPayments : [];
    const payOk = payments.some((p) => p && [2, 10].includes(parseInt(p.StatusId, 10)));

    // Odeme alinmis (Payment Status OK / Remaining≈0) + Sale askida/doc bekliyor → FinalizeSale
    // Sale StatusId 2 PaymentWaiting tek basina Finalize degil; payOk sarti var.
    if ((paidNoRemain || payOk) && (isPavoSuspendedSale(data) || statusId === 4 || (statusId === 2 && payOk))) {
      await report('FinalizeSale', probe && probe.response, {
        done: false,
        ok: false,
        phase: 'finalize_askida',
        message: 'Askidaki satis FinalizeSale ile sonlandiriliyor…',
      });
      try {
        const finRes = await this._finalizeSale(saleNumber, orderNo, queryMode);
        if (finRes && !finRes.HasError && finRes.Data) {
          const after = evaluatePavoSalePaymentState(finRes.Data);
          await report('FinalizeSale', finRes, after);
          if (after.done && after.ok) {
            return { ok: true, via: 'FinalizeSale', phase: after.phase || 'tamam', data: finRes.Data || {} };
          }
        }
      } catch (_) {
        /* asagida iptal */
      }
    }

    // Odeme yok / sure doldu → POS "Tekrar Dene" ekranini kapat, satistan vazgec
    await report('AbortCurrentPayment', probe && probe.response, {
      done: false,
      ok: false,
      phase: 'iptal_askida',
      message: 'Kart suresi doldu; odeme iptal ediliyor…',
    });
    try {
      await this._abortCurrentPayment(queryMode);
    } catch (_) {
      /* AbortCurrentPayment opsiyonel — ekran kapali olabilir */
    }
    try {
      await this._abandonSuspendedSale(saleNumber, orderNo, queryMode);
    } catch (_) {
      /* Abandon opsiyonel */
    }

    const msg = 'Kart okuma suresi doldu; odeme iptal edildi.';
    await report('timeout', (probe && probe.response) || lastProbe, {
      done: true,
      ok: false,
      phase: 'iptal',
      message: msg,
    });
    throw new Error(msg);
  }

  /**
   * pavodocs LastProcessedSale — kart beklerken DB sorgusu yok; InitiateSale cevabini okur.
   */
  async _getLastProcessedSale(queryMode = false) {
    const payload = {
      TransactionHandle: this.transactionHandle(this._cardQuerySequenceValue()),
    };
    const res = queryMode
      ? await this._postPavoQuery('/LastProcessedSale', payload, 1)
      : await this.post('/LastProcessedSale', payload, true);
    if (!res.HasError && !queryMode) {
      await this._finalizeSequenceFromResponse(res);
    }
    return res;
  }

  /**
   * GetSaleResult sorgu anahtari — odeme gonderiminden donen SaleNumber oncelikli (pavodocs).
   * OrderNo yalnizca SaleNumber henuz yoksa kullanilir (73 / ust uste sorgu riski).
   */
  _resolveGetSaleQueryParams(fis, initialResponse = null) {
    const fromResponse = extractSaleNumberFromResponse(initialResponse);
    if (fromResponse) {
      return { saleNumber: fromResponse, orderNo: null, saleId: null };
    }
    const stored = String(
      fis?.pavo_sale_number || fis?.sale_number || fis?.resume_sonuc?.sale_number || ''
    ).trim();
    if (stored) {
      return { saleNumber: stored, orderNo: null, saleId: null };
    }
    const dispatchedOrderNo = String(fis?.order_no || '').trim();
    if (dispatchedOrderNo) {
      return { saleNumber: null, orderNo: dispatchedOrderNo, saleId: null };
    }
    const rawId =
      initialResponse && initialResponse.Data && initialResponse.Data.Id != null
        ? parseInt(initialResponse.Data.Id, 10)
        : null;
    if (Number.isFinite(rawId) && rawId > 0) {
      return { saleNumber: null, orderNo: null, saleId: rawId };
    }
    return { saleNumber: null, orderNo: null, saleId: null };
  }

  /**
   * pavodocs GetSaleResult Sale — Id, SaleNumber veya OrderNo (biri zorunlu).
   * @param {string|null} saleNumber
   * @param {string|null} orderNo
   * @param {number|null} saleId
   */
  _buildSaleQueryRef(saleNumber, orderNo, saleId = null) {
    const sn = String(saleNumber || '').trim();
    const on = String(orderNo || '').trim();
    const id = parseInt(saleId, 10);
    if (sn) return { SaleNumber: sn };
    if (on) return { OrderNo: on };
    if (Number.isFinite(id) && id > 0) return { Id: id };
    throw new Error('GetSaleResult icin SaleNumber, OrderNo veya Id gerekli.');
  }

  /**
   * pavodocs POST /GetSaleResult — TransactionHandle + Sale { SaleNumber | OrderNo | Id }.
   */
  async _getSaleResult(saleNumber, orderNo, queryMode = false, saleId = null) {
    if (!queryMode) {
      this._syncSaleSequence();
    }
    const seq = this._cardQuerySequenceValue();
    const sale = this._buildSaleQueryRef(saleNumber, orderNo, saleId);
    const payload = {
      TransactionHandle: this.transactionHandle(seq),
      Sale: sale,
    };
    const res = queryMode
      ? await this._postPavoQuery('/GetSaleResult', payload, 2)
      : await this.post('/GetSaleResult', payload, true);
    if (!res.HasError && !queryMode) {
      await this._finalizeSequenceFromResponse(res, seq);
    }
    if (queryMode && res.HasError && parseInt(res.ErrorCode, 10) === 73) {
        this._bumpCardQueryFrozenSequence();
    }
    return res;
  }

  /** pavodocs CheckPendingSale — GetSaleResult saleNotFound/ongoingSale yedegi. */
  async _checkPendingSale(saleNumber, orderNo, queryMode = false, saleId = null) {
    if (!queryMode) {
      this._syncSaleSequence();
    }
    const seq = this._cardQuerySequenceValue();
    const sale = this._buildSaleQueryRef(saleNumber, orderNo, saleId);
    const payload = {
      TransactionHandle: this.transactionHandle(seq),
      Sale: sale,
    };
    const res = queryMode
      ? await this._postPavoQuery('/CheckPendingSale', payload, 2)
      : await this.post('/CheckPendingSale', payload, true);
    if (!res.HasError && !queryMode) {
      await this._finalizeSequenceFromResponse(res, seq);
    }
    if (queryMode && res.HasError && parseInt(res.ErrorCode, 10) === 73) {
        this._bumpCardQueryFrozenSequence();
    }
    return res;
  }

  /**
   * pavodocs GetSaleResult — kart beklerken SaleNumber/OrderNo ile satis durumu sorgula.
   * saleNotFound / ongoingSale ise CheckPendingSale yedegi.
   */
  _lastProcessedSaleMatches(lastData, saleNumber, orderNo) {
    if (!lastData || typeof lastData !== 'object') return false;
    const sn = String(saleNumber || '').trim();
    const on = String(orderNo || '').trim();
    const lastSn = String(lastData.SaleNumber || '').trim();
    const lastOn = String(lastData.OrderNo || '').trim();
    if (sn && lastSn && lastSn === sn) return true;
    if (on && lastOn && lastOn === on) return true;
    if (!sn && !on && (lastSn || lastOn)) return true;
    return false;
  }

  async _tryLastProcessedSaleMatch(saleNumber, orderNo, queryMode = false) {
    try {
      const lastRes = await this._getLastProcessedSale(queryMode);
      if (!lastRes || lastRes.HasError || !lastRes.Data) return null;
      if (!this._lastProcessedSaleMatches(lastRes.Data, saleNumber, orderNo)) return null;
      return {
        source: 'LastProcessedSale',
        response: lastRes,
        verdict: evaluatePavoSalePaymentState(lastRes.Data),
      };
    } catch (_) {
      return null;
    }
  }

  async _probeSalePaymentState(saleNumber, orderNo, queryMode = false, saleId = null) {
    const sn = String(saleNumber || '').trim();
    const on = String(orderNo || '').trim();
    const sid = parseInt(saleId, 10);
    const hasId = Number.isFinite(sid) && sid > 0;

    if (!sn && !on && !hasId) {
      throw new Error('GetSaleResult icin SaleNumber, OrderNo veya Id gerekli.');
    }

    const getRes = await this._getSaleResult(sn || null, on || null, queryMode, hasId ? sid : null);
    if (!getRes.HasError && getRes.Data) {
      return {
        source: 'GetSaleResult',
        response: getRes,
        verdict: evaluatePavoSalePaymentState(getRes.Data),
      };
    }

    const code = parseInt(getRes.ErrorCode, 10);
    if (code === PAVO_ERROR_SALE_NOT_FOUND || isPavoSaleResultPendingError(getRes)) {
      const pendingRes = await this._checkPendingSale(sn || null, on || null, queryMode, hasId ? sid : null);
      if (pendingRes && !pendingRes.HasError && pendingRes.Data) {
        return {
          source: 'CheckPendingSale',
          response: pendingRes,
          verdict: evaluatePavoSalePaymentState(pendingRes.Data),
        };
      }
      // ongoingSale(130) / fiş yazdırma: GetSaleResult kilitliyken LastProcessedSale'de
      // DocumentCreated(5) gorunebilir — nakit POS bitmis program bekliyor senaryosu
      const lastMatch = await this._tryLastProcessedSaleMatch(sn, on, queryMode);
      if (lastMatch && lastMatch.verdict && lastMatch.verdict.done) {
        return lastMatch;
      }
      if (code === PAVO_ERROR_SALE_NOT_FOUND || isPavoSaleNotFoundError(getRes)) {
        if (lastMatch) {
          return lastMatch;
        }
        // Kart beklerken saleNotFound = POS'ta iptal/silindi (surekli beklemeyin)
        if (queryMode) {
          return {
            source: 'GetSaleResult',
            response: getRes,
            verdict: {
              done: true,
              ok: false,
              phase: 'iptal',
              message: 'Pavo satisi iptal edildi veya vazgecildi.',
            },
          };
        }
      }
      return {
        source: 'GetSaleResult',
        response: getRes,
        verdict: { done: false, ok: false, phase: queryMode ? 'pos_bekliyor' : 'bekliyor' },
        error: getRes.HasError ? getRes : null,
      };
    }

    if (queryMode && (code === PAVO_ERROR_SEQUENCE || code === PAVO_ERROR_TX_HANDLE)) {
      return {
        source: 'GetSaleResult',
        response: getRes,
        verdict: { done: false, ok: false, phase: 'pos_bekliyor' },
        error: getRes,
      };
    }

    return {
      source: 'GetSaleResult',
      response: getRes,
      verdict: { done: false, ok: false, phase: 'bekliyor' },
      error: getRes,
    };
  }

  async waitForCardPaymentResult(
    fis,
    initialResponse,
    maxWaitMs = CARD_PAYMENT_WAIT_MS,
    onProgress = null,
    opts = {}
  ) {
    const { saleNumber, orderNo, saleId } = this._resolveGetSaleQueryParams(fis, initialResponse);
    this._cardWaitSaleNumber = saleNumber || '';
    this._cardWaitOrderNo = orderNo || '';
    if (!saleNumber && !orderNo && !(Number.isFinite(saleId) && saleId > 0)) {
      throw new Error('Pavo satis sorgusu icin SaleNumber veya OrderNo gerekli.');
    }

    let first = evaluatePavoSalePaymentState(initialResponse && initialResponse.Data);
    if (first.done) {
      if (first.ok) {
        return { ok: true, via: 'initiate_response', data: initialResponse.Data || {} };
      }
      if (typeof onProgress === 'function') {
        try {
          await onProgress({
            source: 'initiate_response',
            response: initialResponse,
            verdict: first,
          });
        } catch (_) {
          /* ignore */
        }
      }
      throw new Error(first.message || 'Pavo kart odemesi tamamlanmadi.');
    }

    const deadline = Date.now() + maxWaitMs;
    const idleUntil = Date.now() + CARD_READ_TIMEOUT_SEC * 1000;
    let paymentBusy = false;
    let lastProbe = null;
    let pollN = 0;
    let consecutive73 = 0;
    let pollPauseUntil =
      opts && opts.initialPauseMs > 0 ? Date.now() + parseInt(opts.initialPauseMs, 10) : 0;

    while (Date.now() < deadline) {
      if (this._userAbort) throw new Error('İptal edildi.');
      const now = Date.now();
      if (pollPauseUntil > now) {
        await sleepMs(Math.min(CARD_PAYMENT_LEASE_MS, pollPauseUntil - now));
        if (typeof onProgress === 'function') {
          try {
            await onProgress({
              source: 'lease',
              response: lastProbe,
              verdict: { done: false, ok: false, phase: 'pos_bekliyor' },
            });
          } catch (_) {
            /* panel ilerleme kaydi basarisiz olabilir */
          }
        }
        continue;
      }

      if (this._saleInFlight) {
        if (typeof onProgress === 'function') {
          try {
            await onProgress({
              source: 'initiate_http',
              response: lastProbe,
              verdict: { done: false, ok: false, phase: 'pos_bekliyor' },
            });
          } catch (_) {
            /* ignore */
          }
        }
        await sleepMs(CARD_PAYMENT_POLL_MS);
        continue;
      }

      // Kart okutulmadıysa 30sn sonra POS + uygulama iptal (CardReadTimeout ile aynı)
      const queryMode = this._cardPaymentQueryMode === true;
      const probe = await this._probeSalePaymentState(saleNumber, orderNo, queryMode, saleId);
      lastProbe = probe.response;
      pollN++;
      if (typeof onProgress === 'function') {
        try {
          await onProgress({
            source: probe.source,
            response: probe.response,
            verdict: probe.verdict,
          });
        } catch (_) {
          /* panel ilerleme kaydi basarisiz olabilir */
        }
      }
      // Iptal/saleNotFound verdict (probe icinde cozulmus olabilir)
      if (probe.verdict && probe.verdict.done) {
        if (probe.verdict.ok) {
          return {
            ok: true,
            via: probe.source,
            phase: probe.verdict.phase || 'tamam',
            data: (probe.response && probe.response.Data) || {},
          };
        }
        throw new Error(probe.verdict.message || 'Pavo satisi iptal edildi veya vazgecildi.');
      }
      if (probe.error && probe.error.HasError) {
        const errCode = parseInt(probe.error.ErrorCode, 10);
        if (isPavoSaleResultPendingError(probe.error)) {
          paymentBusy = true;
          consecutive73 = 0;
          await sleepMs(CARD_PAYMENT_POLL_MS);
          continue;
        }
        if (isPavoSaleNotFoundError(probe.error) || errCode === PAVO_ERROR_SALE_NOT_FOUND) {
          if (typeof onProgress === 'function') {
            try {
              await onProgress({
                source: probe.source,
                response: probe.response,
                verdict: {
                  done: true,
                  ok: false,
                  phase: 'iptal',
                  message: 'Pavo satisi iptal edildi veya vazgecildi.',
                },
              });
            } catch (_) {
              /* ignore */
            }
          }
          throw new Error('Pavo satisi iptal edildi veya vazgecildi.');
        }
        if (errCode === PAVO_ERROR_SEQUENCE || errCode === PAVO_ERROR_TX_HANDLE) {
          consecutive73++;
          // REST: Ping spam yok — seq +1, uzun ara; cloud bu donguyu kullanmaz
          const sentSeq =
            probe.error &&
            probe.error.TransactionHandle &&
            probe.error.TransactionHandle.TransactionSequence != null
              ? probe.error.TransactionHandle.TransactionSequence
              : 0;
          await this._recoverSequenceForRetry(probe.error, sentSeq);
          pollPauseUntil = Date.now() + (consecutive73 >= 2 ? 10000 : 5000);
          if (consecutive73 >= 3) {
            // Cok fazla 73: satis iptal/kaybolmus olabilir — POS spamini kes
            if (typeof onProgress === 'function') {
              try {
                await onProgress({
                  source: 'sequence_abort',
                  response: probe.response,
                  verdict: {
                    done: true,
                    ok: false,
                    phase: 'iptal',
                    message: 'Pavo odemesi iptal edildi (islem sirasi bozuldu).',
                  },
                });
              } catch (_) {
                /* ignore */
              }
            }
            throw new Error('Pavo odemesi iptal edildi veya islem sirasi bozuldu.');
          }
          if (typeof onProgress === 'function') {
            try {
              await onProgress({
                source: probe.source,
                response: probe.response,
                verdict: { done: false, ok: false, phase: 'sira_duzeltiliyor' },
              });
            } catch (_) {
              /* ignore */
            }
          }
          continue;
        }
        throw new Error(`GetSaleResult: ${probe.error.Message || probe.error.ErrorCode || 'basarisiz'}`);
      }
      consecutive73 = 0;
      const verdict = probe.verdict || { done: false, ok: false };
      if (verdict.done) {
        if (verdict.ok) {
          return {
            ok: true,
            via: probe.source,
            phase: verdict.phase || 'tamam',
            data: (probe.response && probe.response.Data) || {},
          };
        }
        if (typeof onProgress === 'function') {
          try {
            await onProgress({
              source: probe.source,
              response: probe.response,
              verdict,
            });
          } catch (_) {
            /* ignore */
          }
        }
        throw new Error(verdict.message || 'Pavo kart odemesi tamamlanmadi.');
      }
      const data = (probe.response && probe.response.Data) || {};
      const pays = Array.isArray(data.AddedPayments) ? data.AddedPayments : [];
      if (pays.some((p) => p && parseInt(p.StatusId, 10) > 0)) paymentBusy = true;
      if (!paymentBusy && Date.now() >= idleUntil) {
        return this._handleCardReadTimeoutSale(fis, saleNumber, orderNo, saleId, lastProbe, onProgress);
      }
      await sleepMs(CARD_PAYMENT_POLL_MS);
    }

    // Guvenlik tavani: POS durumuna bak — hâlâ aktif bekliyorsa bir tur daha uzatmadan abort
    return this._handleCardReadTimeoutSale(fis, saleNumber, orderNo, saleId, lastProbe, onProgress);
  }

  _saleMeta(fis) {
    const orderNo = String(fis.order_no || `GM-${Date.now()}`);
    let amount = Math.round(parseFloat(fis.total_price || fis.gross_price || 0) * 100) / 100;
    let gross = Math.round(parseFloat(fis.gross_price || amount) * 100) / 100;
    const collect = this._fisCollectablePaymentSum(fis);
    const taxCode = fis.tax_group_code;
    const unitCode = fis.unit_code;
    let rawItems = Array.isArray(fis.items) ? fis.items : [];
    let itemSum = 0;
    for (const it of rawItems) {
      if (!it || typeof it !== 'object') continue;
      const v = parseFloat(
        it.TotalPriceAmount ?? it.GrossPriceAmount ?? it.total ?? it.tutar ?? it.amount ?? 0
      );
      if (Number.isFinite(v) && v > 0) itemSum += v;
    }
    itemSum = Math.round(itemSum * 100) / 100;
    const disc = okcDocumentDiscountTl(fis);
    const discountExplains = okcDiscountCoversGap(itemSum, collect, disc);
    // Kismi tahsil (iskonto yok): kalemleri dusur, avans. Iskonto varsa menü fiyatini koru.
    if (collect > 0.009 && itemSum > 0.009 && collect + 0.05 < itemSum && !discountExplains) {
      amount = collect;
      gross = collect;
      rawItems = [];
      fis.total_price = collect;
      fis.gross_price = collect;
      fis.items = [];
      fis.pavo_flow = fis.pavo_flow || 'advance_sale';
      fis.pavo_sale_flow = fis.pavo_sale_flow || 'advance_sale';
    } else if (discountExplains) {
      amount = collect;
      gross = itemSum;
      fis.total_price = collect;
      fis.gross_price = itemSum;
      fis.TotalPrice = collect;
      fis.GrossPrice = itemSum;
      if (!Array.isArray(fis.AddedAdjustments) || !fis.AddedAdjustments.length) {
        fis.AddedAdjustments = okcPavoAddedAdjustments(disc > 0.009 ? disc : itemSum - collect);
      }
    } else if (collect > 0.009 && collect + 0.05 < Math.max(amount, gross)) {
      amount = collect;
      gross = collect;
      fis.total_price = collect;
      fis.gross_price = collect;
    }
    const items = ensureAddedSaleItems(
      normalizeAddedSaleItems(rawItems, taxCode, unitCode),
      gross,
      taxCode,
      unitCode,
      pavoSaleReason(fis).slice(0, 60)
    );
    const currency = String(fis.currency_code || 'TRY');
    const payments = this._prepareSalePayments(fis, amount, currency);
    const receipt = buildPavoReceiptInformation(fis);
    const saleReason = pavoSaleReason(fis);
    const mainDoc = parseInt(fis.main_document_type, 10) || 1;
    const cardPayment = this._isCardPaymentFis(fis);
    const discount = okcDocumentDiscountTl(fis);

    return {
      orderNo,
      amount,
      gross,
      items,
      currency,
      payments,
      receipt,
      saleReason,
      mainDoc,
      cardPayment,
      discount,
    };
  }

  buildInitiateSalePayload(fis, withPayment = true) {
    const meta = this._saleMeta(fis);
    const { orderNo, amount, items, payments, receipt, saleReason, cardPayment } = meta;

    if (!items.length) {
      throw new Error('InitiateSale icin AddedSaleItems bos — adisyon tutari veya urun satirlari kontrol edin.');
    }

    const sale = {
      ...buildPavoSaleCore(meta, fis, { includeDocumentType: false }),
      OrderNo: orderNo,
      TotalAmount: amount,
      TotalPrice: amount,
      GrossPrice: meta.gross,
      SaleReason: saleReason,
      AddedSaleItems: items,
      ReceiptInformation: receipt,
    };
    applyPavoDocumentTypeFields(sale, { main_document_type: 1 });
    applyPavoDocumentDiscount(sale, meta.discount);

    if ((withPayment || cardPayment) && payments.length) {
      sale.PaymentInformations = payments;
    }
    const collectCard = Math.round(parseFloat(fis.pavo_collect_card_amount || 0) * 100) / 100;
    if (collectCard > 0 && cardPayment && !this._isParcaliPaymentFis(fis)) {
      const cardMed = this._resolveCardMediatorId();
      sale.PaymentInformations = [
        applyPavoCurrencyFields(
          { Mediator: cardMed, Amount: collectCard },
          meta.currency || 'TRY'
        ),
      ];
    } else if (
      (withPayment || cardPayment) &&
      (!sale.PaymentInformations || !sale.PaymentInformations.length) &&
      amount > 0
    ) {
      const prepared = this._prepareSalePayments(fis, amount, meta.currency || 'TRY');
      if (prepared.length) {
        sale.PaymentInformations = prepared;
      }
    }
    const externalPayments = this._prepareExternalPayments(fis);
    if (externalPayments.length) {
      sale.ExternalPayments = externalPayments;
    }
    if (this._isCardPaymentFis(fis)) {
      sale.SendResponseBeforePrint = false;
    } else {
      // Nakit: cevap slip bitmeden gelsin; sonraki odeme 90 yemesin
      sale.SendResponseBeforePrint = true;
    }
    this._applyCardOnlySaleFlags(sale, fis);
    pavoForceRetailDocumentType(sale);

    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  /** pavodocs AdvanceSale — tek istekte avans + odeme (MainDocumentType YOK; hata 32 onlemi). */
  buildAdvanceSalePayload(fis) {
    const orderNo = String(fis.order_no || `GM-${Date.now()}`);
    const amount = Math.round(parseFloat(fis.total_price || fis.gross_price || 0) * 100) / 100;
    if (amount <= 0) {
      throw new Error('AdvanceSale icin tutar sifirdan buyuk olmali.');
    }
    const currency = String(fis.currency_code || 'TRY');
    const saleReason = String(fis.sale_reason || '').trim() || 'Avans Odeme';
    const taxCode = fis.tax_group_code;
    const unitCode = fis.unit_code;
    const payments = this._prepareSalePayments(fis, amount, currency);
    const receipt = buildPavoReceiptInformation(fis);
    const items = normalizeAddedSaleItems(
      [
        {
          Name: 'Avans Odeme',
          IsGeneric: true,
          ItemQuantity: 1,
          UnitPriceAmount: amount,
          GrossPriceAmount: amount,
          TotalPriceAmount: amount,
        },
      ],
      taxCode,
      unitCode
    );
    items.forEach((it) => {
      it.IsGeneric = true;
    });

    const sale = {
      RefererApp: REFERER_APP,
      RefererAppVersion: REFERER_VERSION,
      OrderNo: orderNo,
      TotalAmount: amount,
      SaleReason: saleReason,
      AddedSaleItems: items,
      PaymentInformations: payments,
      ReceiptInformation: receipt,
      SendPhoneNotification: false,
      SendEMailNotification: false,
      ShowCreditCardMenu: false,
      SkipAmountCash: true,
      SendResponseBeforePrint: true,
      ReferOtherMediatorsToRetryPayment: false,
    };
    applyPavoCurrencyFields(sale, currency);
    this._applyCardOnlySaleFlags(sale, fis);
    this._copyOptionalSaleFields(sale, fis, ['CustomerParty']);

    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  /** pavodocs StartAdvanceSale — askıya al; MainDocumentType gonderilmez (hata 32). */
  buildStartAdvanceSalePayload(fis) {
    const orderNo = String(fis.order_no || `GM-${Date.now()}`);
    const amount = Math.round(parseFloat(fis.total_price || fis.gross_price || 0) * 100) / 100;
    if (amount <= 0) {
      throw new Error('StartAdvanceSale icin tutar sifirdan buyuk olmali.');
    }
    const currency = String(fis.currency_code || 'TRY');
    const taxCode = fis.tax_group_code;
    const unitCode = fis.unit_code;
    const saleReason = String(fis.sale_reason || '').trim() || pavoSaleReason(fis);
    const items = ensureAddedSaleItems(
      normalizeAddedSaleItems(Array.isArray(fis.items) ? fis.items : [], taxCode, unitCode),
      amount,
      taxCode,
      unitCode,
      'Avans Odeme'
    );
    items.forEach((it) => {
      it.IsGeneric = true;
    });
    const receipt = buildPavoReceiptInformation(fis);

    const sale = {
      RefererApp: REFERER_APP,
      RefererAppVersion: REFERER_VERSION,
      OrderNo: orderNo,
      TotalAmount: amount,
      SaleReason: saleReason,
      AddedSaleItems: items,
      ReceiptInformation: receipt,
      SendPhoneNotification: false,
      SendEMailNotification: false,
      SendResponseBeforePrint: true,
    };
    applyPavoCurrencyFields(sale, currency);
    const party = resolvePavoCustomerParty(fis);
    if (party) sale.CustomerParty = party;
    // MainDocumentType/DocumentType bilerek eklenmez (hata 32)

    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  buildRestaurantSalePayload(fis) {
    const meta = this._saleMeta(fis);
    const { amount, payments, receipt, saleReason } = meta;

    const sale = {
      ...buildPavoSaleCore(meta, fis, { includeDocumentType: false }),
      TotalAmount: amount,
      SaleReason: saleReason,
      PaymentInformations: payments,
      ReceiptInformation: receipt,
    };
    this._applyCardOnlySaleFlags(sale, fis);
    pavoForceRetailDocumentType(sale);

    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  buildAddPaymentFinalizePayload(fis) {
    const meta = this._saleMeta(fis);
    const saleNumber = String(fis.pavo_sale_number || fis.sale_number || '').trim();
    const orderNo = String(fis.order_no || '').trim();
    if (!saleNumber && !orderNo) {
      throw new Error('AddPaymentAndFinalizeSale icin SaleNumber veya OrderNo gerekli.');
    }

    const sale = {
      ...buildPavoSaleCore(meta, fis, { includeDocumentType: false }),
      SkipAmountCash: true,
      PaymentInformations: meta.payments,
      ReceiptInformation: meta.receipt,
    };
    if (saleNumber) sale.SaleNumber = saleNumber;
    else sale.OrderNo = orderNo;
    this._applyCardOnlySaleFlags(sale, fis);

    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  async _finalizeSequenceFromResponse(data, sentSeq = 0) {
    this._advanceSequenceAfterSuccessfulRequest(sentSeq, data);
    this._lastSeqSyncAt = Date.now();
    this._saveLocalState();
  }

  async _handleSaleErrorResponse(res, endpoint, attempt = 0, sentSeq = 0) {
    const code = parseInt(res.ErrorCode, 10);
    if (code === 74) {
      this.paired = false;
      this.targetFingerprint = '';
      await this.runPairing();
      this.sequence = 2;
      this._syncSaleSequence();
      this._saveLocalState();
      return { retry: true, fatal: false };
    }
    if (code === 31) {
      return {
        retry: false,
        fatal: true,
        message: `${endpoint}: Dokuman tipi eksik (31). GaziMenu guncel surum (2026.06.26+) kurulu olmali.`,
      };
    }
    if (this._isSequenceRetryError(code)) {
      // 73'te Pairing ile seq=2'ye sifirlama YAPMA — cihaz yuksek siradayken surekli 73 uretir
      await this._recoverSequenceForRetry(res, sentSeq);
      if (attempt >= MAX_SALE_SEQ_RETRIES - 1) {
        const label = code === 73 ? 'Islem sira numarasi (73)' : 'TransactionHandle (78)';
        return {
          retry: false,
          fatal: true,
          message: `${endpoint}: ${label}. Biraz bekleyip tekrar deneyin; gerekirse panelden «Pavo eslestir».`,
        };
      }
      return { retry: true, fatal: false };
    }
    if (code === 72) {
      throw new Error('Pavo saat uyumsuz (72): magaza PC saatini kontrol edin.');
    }
    if (code === 30) {
      const saleNo = String(
        (res.Data && res.Data.SaleNumber) || res.SaleNumber || ''
      ).trim();
      const orderNo = String((res.Data && res.Data.OrderNo) || res.OrderNo || '').trim();
      if (saleNo || orderNo) {
        try {
          await this._abandonSuspendedSale(saleNo || null, orderNo || null);
          return { retry: true, fatal: false };
        } catch (_) {
          /* abandon basarisiz */
        }
      }
      return {
        retry: false,
        fatal: true,
        message: 'Satışın ödeme seçim ekranına tekrardan gönderebilirsiniz.',
      };
    }
    // pavodocs 90 receiptPrintingProcess — onceki fis/slip bitmeden yeni odeme yok
    if (code === PAVO_ERROR_RECEIPT_PRINTING || code === 90) {
      const waitMs = Math.min(10000, 2000 + attempt * 1500);
      await sleepMs(waitMs);
      if (attempt >= MAX_SALE_SEQ_RETRIES - 1) {
        return {
          retry: false,
          fatal: true,
          message: `${endpoint}: Slip yazdirma devam ediyor (90). Fisin bitmesini bekleyip tekrar deneyin.`,
        };
      }
      return { retry: true, fatal: false };
    }
    if (code === 178) {
      return {
        retry: false,
        fatal: true,
        message: `${endpoint}: Gecersiz belge tipi (178). GaziMenu Setup guncel surumu kurun.`,
      };
    }
    if (code === 22) {
      return {
        retry: false,
        fatal: true,
        message: `${endpoint}: Gecersiz kur (22). ExchangeRate alanini kontrol edin.`,
      };
    }
    return { retry: false, fatal: true, message: `${endpoint}: ${res.ErrorCode} - ${res.Message || ''}` };
  }

  _saleRefFromFis(fis, label = 'Pavo islem') {
    const sale = {};
    const id = parseInt(fis.sale_id ?? fis.pavo_sale_id ?? fis.id ?? 0, 10);
    const saleNumber = String(fis.pavo_sale_number || fis.sale_number || '').trim();
    const orderNo = String(fis.order_no || '').trim();
    const invoiceNo = String(fis.invoice_no || fis.InvoiceNo || '').trim();
    if (Number.isFinite(id) && id > 0) sale.Id = id;
    if (saleNumber) sale.SaleNumber = saleNumber;
    if (orderNo) sale.OrderNo = orderNo;
    if (invoiceNo) sale.InvoiceNo = invoiceNo;
    if (!sale.Id && !sale.SaleNumber && !sale.OrderNo && !sale.InvoiceNo) {
      throw new Error(`${label} icin SaleNumber, OrderNo, InvoiceNo veya Id gerekli.`);
    }
    return sale;
  }

  _copyOptionalSaleFields(sale, fis, keys) {
    for (const key of keys) {
      if (key === 'CustomerParty') {
        const party = resolvePavoCustomerParty(fis);
        if (party) sale.CustomerParty = party;
        continue;
      }
      if (fis[key] !== undefined && fis[key] !== null && fis[key] !== '') {
        sale[key] = fis[key];
      }
    }
    return sale;
  }

  buildStartSaleWithItemsPayload(fis) {
    const meta = this._saleMeta(fis);
    const { orderNo, gross, amount, items, receipt, saleReason } = meta;
    if (!items.length) {
      throw new Error('StartSaleWithItems icin AddedSaleItems bos.');
    }
    const sale = {
      ...buildPavoSaleCore(meta, fis, { includeDocumentType: false }),
      MainDocumentType: parseInt(fis.main_document_type, 10) || 1,
      DocumentType: parseInt(fis.main_document_type, 10) || 1,
      OrderNo: orderNo,
      GrossPrice: gross,
      TotalPrice: amount,
      SaleReason: saleReason,
      IsSuspendedSale: true,
      AddedSaleItems: items,
      ReceiptInformation: receipt,
      SendResponseBeforePrint: fis.send_response_before_print !== false,
      SkipAmountCash: true,
    };
    pavoForceRetailDocumentType(sale);
    applyPavoDocumentDiscount(sale, meta.discount);
    const party = resolvePavoCustomerParty(fis);
    if (party) sale.CustomerParty = party;
    const externalPayments = this._prepareExternalPayments(fis);
    if (externalPayments.length) sale.ExternalPayments = externalPayments;
    if (!this._isParcaliPaymentFis(fis) && !this._isSplitPaymentFis(fis)) {
      this._applyCardOnlySaleFlags(sale, fis);
    }
    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  buildStartCurrentSalePayload(fis) {
    const meta = this._saleMeta(fis);
    const invoiceData = Array.isArray(fis.invoice_data)
      ? fis.invoice_data
      : Array.isArray(fis.InvoiceData)
        ? fis.InvoiceData
        : [];
    if (invoiceData.length === 0) {
      throw new Error('StartCurrentSale icin InvoiceData gerekli.');
    }
    const sale = {
      RefererApp: REFERER_APP,
      RefererAppVersion: REFERER_VERSION,
      TotalAmount: meta.amount,
      SaleReason: meta.saleReason,
      OrderNo: meta.orderNo,
      InvoiceData: invoiceData,
      ReceiptInformation: meta.receipt,
      SendResponseBeforePrint: fis.send_response_before_print !== false,
    };
    applyPavoCurrencyFields(sale, meta.currency);
    this._copyOptionalSaleFields(sale, fis, [
      'CustomerParty',
      'SelectedSlots',
      'SelectedTerminals',
      'NotificationPhone',
      'NotificationEMail',
      'SendPhoneNotification',
      'SendEMailNotification',
      'InstallmentCount',
      'CancelPaymentLater',
      'ShowCreditCardMenu',
      'SkipAmountCash',
      'TryAgainOnPaymentFailure',
    ]);
    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  buildJewellerySalePayload(fis) {
    const currency = String(fis.currency_code || 'TRY');
    const payments = this._prepareSalePayments(fis, parseFloat(fis.total_price || fis.TotalPrice || 0), currency);
    const sale = {
      RefererApp: REFERER_APP,
      RefererAppVersion: REFERER_VERSION,
      JewelleryItem: String(fis.jewellery_item || fis.JewelleryItem || '').trim(),
      TaxGroupCode: String(fis.tax_group_code || fis.TaxGroupCode || '').trim(),
      GramPrice: parseFloat(fis.gram_price ?? fis.GramPrice ?? 0),
      GramWeight: parseFloat(fis.gram_weight ?? fis.GramWeight ?? 0),
      LaborCostPerGram: parseFloat(fis.labor_cost_per_gram ?? fis.LaborCostPerGram ?? 0),
      SingleLaborCost: parseFloat(fis.single_labor_cost ?? fis.SingleLaborCost ?? 0),
      TotalPrice: parseFloat(fis.total_price ?? fis.TotalPrice ?? 0),
      OrderNo: String(fis.order_no || '').trim() || undefined,
      PaymentInformations: payments,
      ReceiptInformation: buildPavoReceiptInformation(fis),
      SendResponseBeforePrint: fis.send_response_before_print !== false,
    };
    for (const k of ['JewelleryItem', 'TaxGroupCode']) {
      if (!sale[k]) throw new Error(`JewellerySale icin ${k} gerekli.`);
    }
    for (const k of ['GramPrice', 'GramWeight', 'TotalPrice']) {
      if (!Number.isFinite(sale[k]) || sale[k] <= 0) throw new Error(`JewellerySale icin ${k} > 0 olmali.`);
    }
    applyPavoCurrencyFields(sale, currency);
    this._copyOptionalSaleFields(sale, fis, [
      'CustomerParty',
      'ExternalPayments',
      'SelectedSlots',
      'SelectedTerminals',
      'NotificationPhone',
      'NotificationEMail',
      'SendPhoneNotification',
      'SendEMailNotification',
      'InstallmentCount',
      'CancelPaymentLater',
      'ShowCreditCardMenu',
      'SkipAmountCash',
      'TryAgainOnPaymentFailure',
    ]);
    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  buildAddPaymentPayload(fis, finalize = false) {
    const meta = this._saleMeta(fis);
    const payments = Array.isArray(meta.payments) ? meta.payments.filter((p) => p && parseFloat(p.Amount) > 0) : [];
    // pavodocs AddPayment: PaymentInformations tek odeme icermeli
    // ExternalPayments StartSaleWithItems'ta olmali — AddPayment'a ekleme (cihaz tutari bozuluyor).
    const sale = {
      RefererApp: REFERER_APP,
      RefererAppVersion: REFERER_VERSION,
      ...this._saleRefFromFis(fis, finalize ? 'AddPaymentAndFinalizeSale' : 'AddPayment'),
      GrossPrice: meta.gross,
      FinalizeAndReturnSale: finalize === true,
      ManuelPaymentSelection: false,
      PaymentInformations: payments.slice(0, 1),
      ReceiptInformation: meta.receipt,
      SkipAmountCash: true,
      SendResponseBeforePrint: fis.send_response_before_print !== false,
    };
    const onlyCash =
      payments.length === 1 && !this._paymentMediatorIsCard(payments[0]);
    if (!onlyCash && !this._isParcaliPaymentFis(fis)) {
      this._applyCardOnlySaleFlags(sale, fis);
    }
    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  buildFinalizeSalePayload(fis) {
    const sale = {
      RefererApp: REFERER_APP,
      RefererAppVersion: REFERER_VERSION,
      ...this._saleRefFromFis(fis, 'FinalizeSale'),
      ReceiptInformation: buildPavoReceiptInformation(fis),
      SendResponseBeforePrint: fis.send_response_before_print !== false,
    };
    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  buildSaleControlPayload(fis, label, opts = {}) {
    const sale = {
      RefererApp: REFERER_APP,
      RefererAppVersion: REFERER_VERSION,
      ...this._saleRefFromFis(fis, label),
    };
    if (opts.cancel) {
      sale.CancelReason = String(fis.cancel_reason || fis.CancelReason || 'GaziMenu islemi iptal edildi.').trim();
      sale.SendResponseBeforePrint = fis.send_response_before_print !== false;
      if (fis.is_void !== undefined) sale.IsVoid = fis.is_void === true || fis.is_void === '1' || fis.is_void === 1;
    }
    if (opts.removePayment) {
      sale.FinalizeAndReturnSale = fis.finalize_and_return_sale !== false;
      const ref = String(fis.payment_reference || fis.PaymentReference || '').trim();
      if (ref) sale.PaymentReference = ref;
      sale.CancelReason = String(fis.cancel_reason || fis.CancelReason || 'GaziMenu odeme kaldirildi.').trim();
    }
    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  buildGetDeviceInfoPayload(fis = {}) {
    const additional = {
      serialNumber: true,
      fingerPrint: true,
      networkStatus: true,
      terminalSettings: true,
      listTerminals: true,
      ...(fis.additional_info || fis.AdditionalInfo || {}),
    };
    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      DeviceInfo: { AdditionalInfo: additional },
    };
  }

  buildPartialReturnPayload(fis) {
    const relatedId = parseInt(fis.related_sale_id ?? fis.RelatedSaleId ?? fis.sale_id ?? 0, 10);
    if (!Number.isFinite(relatedId) || relatedId <= 0) {
      throw new Error('PartialReturn icin RelatedSaleId gerekli.');
    }
    const items = Array.isArray(fis.return_items)
      ? fis.return_items
      : Array.isArray(fis.items)
        ? fis.items
        : [];
    if (!items.length) {
      throw new Error('PartialReturn icin iade edilecek AddedSaleItems gerekli.');
    }
    const amount = items.reduce((sum, item) => {
      const raw = item.ReturnAmount ?? item.TotalPriceAmount ?? item.total ?? 0;
      const v = parseFloat(raw);
      return sum + (Number.isFinite(v) ? v : 0);
    }, 0);
    const sale = {
      RefererApp: REFERER_APP,
      RefererAppVersion: REFERER_VERSION,
      RelatedSaleId: relatedId,
      AddedSaleItems: items,
      PaymentInformations: this._prepareSalePayments(fis, amount, String(fis.currency_code || 'TRY')),
      ReceiptInformation: buildPavoReceiptInformation(fis),
      ReturnReason: String(fis.return_reason || fis.ReturnReason || 'GaziMenu iade').trim(),
      SendResponseBeforePrint: fis.send_response_before_print !== false,
    };
    const externalPayments = this._prepareExternalPayments(fis);
    if (externalPayments.length) sale.ExternalPayments = externalPayments;
    this._copyOptionalSaleFields(sale, fis, ['CustomerParty', 'InvoiceNo', 'InvoiceDate', 'OrderNo']);
    return {
      TransactionHandle: this.transactionHandle(this._saleSequence),
      Sale: sale,
    };
  }

  buildRestOperationPayload(endpoint, fis) {
    switch (endpoint) {
      case 'GetDeviceInfo':
        return this.buildGetDeviceInfoPayload(fis);
      case 'StartSaleWithItems':
        return this.buildStartSaleWithItemsPayload(fis);
      case 'StartCurrentSale':
      case 'CurrentSale':
        return this.buildStartCurrentSalePayload(fis);
      case 'JewellerySale':
        return this.buildJewellerySalePayload(fis);
      case 'AddPayment':
        return this.buildAddPaymentPayload(fis, false);
      case 'FinalizeSale':
        return this.buildFinalizeSalePayload(fis);
      case 'RemovePayment':
        return this.buildSaleControlPayload(fis, endpoint, { removePayment: true });
      case 'CancelSale':
        return this.buildSaleControlPayload(fis, endpoint, { cancel: true });
      case 'AbandonSuspendedSale':
        return this.buildSaleControlPayload(fis, endpoint, { cancel: true });
      case 'GetReturnableSale':
        return {
          TransactionHandle: this.transactionHandle(this._saleSequence),
          Sale: this._saleRefFromFis(fis, endpoint),
        };
      case 'PartialReturn':
        return this.buildPartialReturnPayload(fis);
      case 'AbortCurrentPayment':
      case 'EnterInflightMode':
      case 'ExitInflightMode':
        return { TransactionHandle: this.transactionHandle(this._saleSequence) };
      case 'LastProcessedSale':
        return { TransactionHandle: this.transactionHandle(this._saleSequence) };
      case 'GetSaleResult': {
        const ref = this._saleRefFromFis(fis, endpoint);
        return { TransactionHandle: this.transactionHandle(this._saleSequence), Sale: ref };
      }
      case 'PerformBatchEod': {
        const sale = { AdditionalInfo: {} };
        const med = parseInt(fis.mediator_id, 10);
        if (Number.isFinite(med) && med > 0) sale.MediatorId = med;
        return { TransactionHandle: this.transactionHandle(this._saleSequence), Sale: sale };
      }
      case 'PerformEOD':
        return {
          TransactionHandle: this.transactionHandle(this._saleSequence),
          PerformEOD: { AdditionalInfo: {} },
        };
      case 'CreateReport': {
        let rt = String(fis.report_type || 'ZReport').trim();
        if (rt === 'Z') rt = 'ZReport';
        else if (rt === 'X') rt = 'XReport';
        else if (rt === 'Xfark' || rt === 'XDiff') rt = 'XDiffReport';
        return { TransactionHandle: this.transactionHandle(this._saleSequence), ReportType: rt };
      }
      case 'PrintReport':
        return {
          TransactionHandle: this.transactionHandle(this._saleSequence),
          ReportId: parseInt(fis.report_id, 10) || 0,
          PrepareImage: fis.prepare_image === true,
          ReceiptWidth: String(fis.receipt_width || '58mm'),
        };
      case 'ListReports': {
        const payload = {
          TransactionHandle: this.transactionHandle(this._saleSequence),
          StartDate: String(fis.start_date || '').slice(0, 10),
          EndDate: String(fis.end_date || '').slice(0, 10),
        };
        if (fis.report_type) payload.ReportType = String(fis.report_type);
        return payload;
      }
      case 'RebootDevice':
        return { TransactionHandle: this.transactionHandle(this._saleSequence) };
      default:
        throw new Error(`Desteklenmeyen Pavo REST methodu: ${endpoint}`);
    }
  }

  async executeRestOperation(endpoint, fis = {}) {
    await this.ensurePavoReady({
      force: fis.force_pairing === true,
      pairing_reset_at: String(fis.pairing_reset_at || '').trim(),
    });
    await this._syncSequenceBeforeSale();
    if (['StartSaleWithItems', 'JewellerySale', 'AddPayment', 'PartialReturn'].includes(endpoint)) {
      await this._ensurePaymentMediatorsForSale(fis);
    }
    this._beginSaleSequenceRecovery();
    let lastErr = `${endpoint} basarisiz`;
    const timeout = ['AddPayment', 'CancelSale', 'PartialReturn', 'JewellerySale', 'PerformBatchEod', 'PerformEOD'].includes(
      endpoint
    )
      ? CARD_SALE_HTTP_TIMEOUT_MS
      : TIMEOUT_MS;

    for (let attempt = 0; attempt < MAX_SALE_SEQ_RETRIES; attempt++) {
      this._syncSaleSequence();
      const dispatchSeq = this.sequence;
      const payload = this.buildRestOperationPayload(endpoint, fis);
      payload.TransactionHandle = this.transactionHandle(dispatchSeq);
      const res = await this.post(`/${endpoint}`, payload, true, timeout);
      if (!res.HasError) {
        await this._finalizeSequenceFromResponse(res, dispatchSeq);
        return {
          flow: endpoint,
          response: res,
          sale_number: extractSaleNumberFromResponse(res),
          dispatch_transaction_sequence: dispatchSeq,
        };
      }
      const err = await this._handleSaleErrorResponse(res, endpoint, attempt, dispatchSeq);
      if (err.retry) continue;
      if (err.fatal) {
        lastErr = err.message || lastErr;
        break;
      }
    }
    throw new Error(lastErr);
  }

  async executePing() {
    if (!this.isPaired()) {
      throw new Error('Pavo eslestirme gerekli — once panelden Pavo eslestir.');
    }
    const probe = await this.probeTransactionSequence();
    if (!probe.ok || !probe.result) {
      const code = probe.result ? parseInt(probe.result.ErrorCode, 10) : 0;
      throw new Error(
        `Ping: ${(probe.result && probe.result.Message) || code || 'cihaz yaniti alinamadi'}`
      );
    }
    return { ping: true, response: probe.result, sequence: this.sequence };
  }

  async _syncSequenceBeforeSale() {
    if (!this.isPaired() || this._saleInFlight || this._cardPaymentQueryMode) {
      return;
    }
    this._reloadSequenceFromDisk();
    this._mergePanelSequence(this._panelCihaz);
    // Son 12 sn icinde Ping/seq hazirsa tekrar bekleme — odeme anlik gitsin
    if (this._lastSeqSyncAt && Date.now() - this._lastSeqSyncAt < 12000) {
      return;
    }
    // Satis oncesi Ping ile sirayi hizala — yanlis seq ile odeme gonderme (73 onlemi)
    const probe = await this.probeTransactionSequence();
    if (!probe.ok && !probe.needsPairing) {
      // Bir tur daha dene (disk/panel guncellendi olabilir)
      this._reloadSequenceFromDisk();
      this._mergePanelSequence(this._panelCihaz);
      await this.probeTransactionSequence();
    }
    this._lastSeqSyncAt = Date.now();
    this._saveLocalState();
  }

  async executeRestaurantSale(fis) {
    const resume = fis.resume_sonuc;
    const resumingCard =
      resume &&
      resume.card_pending &&
      this._isCardPaymentFis(fis) &&
      (resume.sale_number || resume.restaurant || resume.order_no);
    await this.ensurePavoReady({
      resumingCard,
      force: fis.force_pairing === true,
      pairing_reset_at: String(fis.pairing_reset_at || '').trim(),
    });
    if (!resumingCard) {
      await this._syncSequenceBeforeSale();
    }
    await this._ensurePaymentMediatorsForSale(fis);
    this._beginSaleSequenceRecovery();
    let lastErr = 'RestaurantSale basarisiz';

    if (resumingCard) {
      const initial = resume.restaurant || { HasError: false, Data: resume.last_probe?.Data || {} };
      const cardPayment = await this._waitCardPaymentWithProgress(fis, initial);
      return {
        ...resume,
        card_pending: false,
        card_payment: cardPayment,
      };
    }

    for (let attempt = 0; attempt < MAX_SALE_SEQ_RETRIES; attempt++) {
      this._syncSaleSequence();
      const dispatchSeq = this.sequence;
      const payload = this.buildRestaurantSalePayload(fis);
      payload.TransactionHandle = this.transactionHandle(dispatchSeq);
      const res = await this.post(
        '/RestaurantSale',
        payload,
        true,
        this._isCardPaymentFis(fis) ? CARD_SALE_HTTP_TIMEOUT_MS : TIMEOUT_MS
      );
      if (!res.HasError) {
        await this._finalizeSequenceFromResponse(res, dispatchSeq);
        const cardPayment = await this._resolveCardPaymentAfterSale(
          fis,
          res,
          'restaurant_response',
          dispatchSeq
        );
        return {
          restaurant: res,
          sale_number: extractSaleNumberFromResponse(res),
          card_payment: cardPayment,
          card_pending: false,
        };
      }
      const err = await this._handleSaleErrorResponse(res, 'RestaurantSale', attempt, dispatchSeq);
      if (err.retry) continue;
      if (err.fatal) {
        lastErr = err.message || lastErr;
        break;
      }
    }
    throw new Error(lastErr);
  }

  _paymentMediatorIsCard(payment) {
    const med = parseInt(payment && (payment.Mediator ?? payment.mediator), 10);
    if (!Number.isFinite(med) || med <= 0) return false;
    if (med === 2) return true;
    return med === this._resolveCardMediatorId();
  }

  _saleHasCapturedPayment(data, payment) {
    if (!data || !payment) return false;
    const list = Array.isArray(data.AddedPayments) ? data.AddedPayments : [];
    const wantMed = parseInt(payment.Mediator, 10);
    const wantAmt = Math.round(parseFloat(payment.Amount) * 100) / 100;
    return list.some((p) => {
      if (!p) return false;
      const ps = parseInt(p.StatusId, 10);
      if (ps !== 2 && ps !== 10) return false;
      const med = parseInt(p.PaymentMediatorId ?? p.Mediator, 10);
      const amt = Math.round(parseFloat(p.PaymentAmount ?? p.Amount) * 100) / 100;
      if (wantMed && med && med !== wantMed) return false;
      if (wantAmt > 0 && Number.isFinite(amt) && Math.abs(amt - wantAmt) > 0.05) return false;
      return true;
    });
  }

  _addPaymentResponseOk(res, payment) {
    if (!res || res.HasError) return false;
    const data = res.Data || {};
    if (this._saleHasCapturedPayment(data, payment)) return true;
    if (Array.isArray(data.AddedSaleItems) || data.RemainingPaymentAmount != null) {
      return false;
    }
    const st = parseInt(data.StatusId, 10);
    if (st !== 2 && st !== 10) return false;
    const amt = parseFloat(data.PaymentAmount ?? data.Amount ?? 0);
    const med = parseInt(data.PaymentMediatorId ?? data.Mediator ?? 0, 10);
    const wantMed = parseInt(payment && payment.Mediator, 10);
    const wantAmt = parseFloat(payment && payment.Amount);
    if (wantMed && med && med !== wantMed) return false;
    if (Number.isFinite(wantAmt) && wantAmt > 0 && amt > 0 && Math.abs(amt - wantAmt) > 0.05) return false;
    return data.PaymentAmount != null || data.PaymentMediatorId != null || !!data.CashPayment;
  }

  _cloneFisForAdvancePayment(fis, payment, saleNumber, gross) {
    const isCard = this._paymentMediatorIsCard(payment);
    return {
      ...fis,
      pavo_sale_number: saleNumber,
      sale_number: saleNumber,
      gross_price: gross,
      total_price: gross,
      payments: [payment],
      odeme_yontemi: isCard ? 'kredi_karti' : 'nakit',
      pavo_parcali_odeme: false,
      pavo_parcali_tam_kapanis: false,
      force_card: isCard,
      pavo_collect_card_amount: isCard ? payment.Amount : 0,
      pavo_collect_amount: Math.round(parseFloat(payment && payment.Amount) * 100) / 100,
      nakit_tutar: isCard ? 0 : Math.round(parseFloat(payment && payment.Amount) * 100) / 100,
      kart_tutar: isCard ? Math.round(parseFloat(payment && payment.Amount) * 100) / 100 : 0,
      external_payments: [],
    };
  }

  /**
   * Askidaki avansta tek odemenin (nakit/kart) tahsil edildigini bekle.
   * Remaining>0 olsa bile bu adim basarilidir — FinalizeSale henuz cagrilmamis olabilir.
   */
  async _waitSuspendedPaymentCaptured(fis, payment, initialResponse, dispatchSeq = 0) {
    const data = initialResponse && initialResponse.Data;
    if (this._addPaymentResponseOk(initialResponse, payment) || this._saleHasCapturedPayment(data, payment)) {
      return { ok: true, via: 'add_payment', data: data || {} };
    }
    const saleNumber = String(
      fis.pavo_sale_number || fis.sale_number || extractSaleNumberFromResponse(initialResponse) || ''
    ).trim();
    const orderNo = String(fis.order_no || '').trim();
    if (!saleNumber && !orderNo) {
      throw new Error('Avans odeme dogrulamasi icin SaleNumber gerekli.');
    }

    const deadline = Date.now() + CARD_PAYMENT_WAIT_MS;
    const queryStart = dispatchSeq > 0 ? dispatchSeq + 1 : 0;
    this._beginCardPaymentQueryMode(queryStart);
    try {
      while (Date.now() < deadline) {
        const probe = await this._probeSalePaymentState(saleNumber || null, saleNumber ? null : orderNo, true);
        const saleData = probe.response && probe.response.Data;
        const verdict = evaluatePavoSalePaymentState(saleData);
        if (verdict.done && !verdict.ok) {
          throw new Error(verdict.message || 'Pavo avans odemesi iptal edildi.');
        }
        if (this._saleHasCapturedPayment(saleData, payment)) {
          return { ok: true, via: 'GetSaleResult', data: saleData || {} };
        }
        await this._reportCardProgress({
          card_pending: true,
          phase: 'pos_bekliyor',
          order_no: orderNo,
          sale_number: saleNumber,
          card_payment_message: 'Pavo cihazinda kart odemesi bekleniyor…',
          updated_at: nowIso(),
        });
        await sleepMs(CARD_PAYMENT_POLL_MS);
      }
    } finally {
      this._endCardPaymentQueryMode();
    }
    throw new Error('Pavo kart odemesi zaman asimina ugradi.');
  }

  async _postAddPaymentForAdvance(stepFis, payment) {
    const isCard = this._paymentMediatorIsCard(payment);
    const timeout = isCard ? CARD_SALE_HTTP_TIMEOUT_MS : TIMEOUT_MS;
    let lastErr = 'AddPayment basarisiz';
    for (let attempt = 0; attempt < MAX_SALE_SEQ_RETRIES; attempt++) {
      this._syncSaleSequence();
      const dispatchSeq = this.sequence;
      const payload = this.buildAddPaymentPayload(stepFis, false);
      payload.TransactionHandle = this.transactionHandle(dispatchSeq);
      this._saleInFlight = true;
      let progressTimer = null;
      if (isCard) {
        progressTimer = setInterval(() => {
          this._reportCardProgress({
            card_pending: true,
            phase: 'pos_bekliyor',
            order_no: String(stepFis.order_no || '').trim(),
            sale_number: String(stepFis.pavo_sale_number || stepFis.sale_number || '').trim(),
            card_payment_message: 'Pavo cihazinda kart odemesi bekleniyor…',
            updated_at: nowIso(),
          }).catch(() => {});
        }, 10000);
      }
      let res;
      try {
        res = await this.post('/AddPayment', payload, false, timeout);
      } catch (netErr) {
        if (isCard) {
          const captured = await this._waitSuspendedPaymentCaptured(stepFis, payment, null, dispatchSeq);
          return { res: { HasError: false, Data: captured.data || {} }, dispatchSeq, card_payment: captured };
        }
        throw netErr;
      } finally {
        if (progressTimer) clearInterval(progressTimer);
        this._saleInFlight = false;
      }
      if (!res.HasError) {
        await this._finalizeSequenceFromResponse(res, dispatchSeq);
        const cardPayment = isCard
          ? await this._waitSuspendedPaymentCaptured(stepFis, payment, res, dispatchSeq)
          : { ok: true, via: 'AddPayment', data: (res && res.Data) || {} };
        return { res, dispatchSeq, card_payment: cardPayment };
      }
      const err = await this._handleSaleErrorResponse(res, 'AddPayment', attempt, dispatchSeq);
      if (err.retry) continue;
      if (err.fatal) {
        lastErr = err.message || lastErr;
        break;
      }
    }
    throw new Error(lastErr);
  }

  async _finalizeAdvanceSaleWithRetry(fis, saleNumber) {
    const payFis = {
      ...fis,
      pavo_sale_number: saleNumber,
      sale_number: saleNumber,
    };
    let lastErr = 'FinalizeSale basarisiz';
    for (let attempt = 0; attempt < MAX_SALE_SEQ_RETRIES; attempt++) {
      this._syncSaleSequence();
      const dispatchSeq = this.sequence;
      const payload = this.buildFinalizeSalePayload(payFis);
      payload.TransactionHandle = this.transactionHandle(dispatchSeq);
      const res = await this.post('/FinalizeSale', payload, false, TIMEOUT_MS);
      if (!res.HasError) {
        await this._finalizeSequenceFromResponse(res, dispatchSeq);
        return { res, dispatchSeq };
      }
      const err = await this._handleSaleErrorResponse(res, 'FinalizeSale', attempt, dispatchSeq);
      if (err.retry) continue;
      if (err.fatal) {
        lastErr = err.message || lastErr;
        break;
      }
    }
    throw new Error(lastErr);
  }

  /**
   * pavodocs: StartAdvanceSale (askiya al) → AddPayment (her nakit/kart ayri) → FinalizeSale.
   * Tek istekte tum mediatorleri gondermek e-faturada birlestirmez; AddPayment tek odeme ister.
   */
  async _addPaymentsThenFinalizeAfterSuspended(fis, startRes) {
    const saleNumber = extractSaleNumberFromResponse(startRes);
    if (!saleNumber) {
      throw new Error('StartAdvanceSale sonucunda SaleNumber alinamadi.');
    }
    const data = (startRes && startRes.Data) || {};
    const gross =
      Math.round(
        parseFloat(data.GrossPrice || data.TotalPrice || fis.total_price || fis.gross_price || 0) * 100
      ) / 100;
    const collect = this._fisCollectablePaymentSum(fis);
    const payments = this._prepareSalePayments(
      fis,
      collect > 0.009 ? collect : gross,
      String(fis.currency_code || 'TRY')
    ).filter((p) => p && parseFloat(p.Amount) > 0);
    if (!payments.length) {
      throw new Error('Avans icin nakit veya kart tutari yok.');
    }

    fis.pavo_sale_number = saleNumber;
    fis.sale_number = saleNumber;

    let saleSnapshot = data;
    if (fis.resume_sonuc) {
      try {
        const probe = await this._probeSalePaymentState(saleNumber, null, true);
        if (probe.response && probe.response.Data) {
          saleSnapshot = probe.response.Data;
        }
      } catch (_) {
        /* start cevabindaki AddedPayments ile devam */
      }
    }

    const added = [];
    let collectedCount = 0;
    let lastCardPayment = null;
    let lastDispatchSeq = 0;

    try {
      for (const payment of payments) {
        if (this._saleHasCapturedPayment(saleSnapshot, payment)) {
          collectedCount += 1;
          continue;
        }
        const isCard = this._paymentMediatorIsCard(payment);
        const stepFis = this._cloneFisForAdvancePayment(fis, payment, saleNumber, gross);
        await this._reportCardProgress({
          card_pending: isCard,
          phase: isCard ? 'odeme_gonderiliyor' : 'nakit',
          order_no: String(fis.order_no || '').trim(),
          sale_number: saleNumber,
          card_payment_message: isCard
            ? 'Pavo kart odemesi gonderiliyor…'
            : 'Pavo nakit odemesi aliniyor…',
          updated_at: nowIso(),
        });
        const step = await this._postAddPaymentForAdvance(stepFis, payment);
        added.push(step.res);
        lastDispatchSeq = step.dispatchSeq;
        lastCardPayment = step.card_payment;
        collectedCount += 1;
        if (step.res && step.res.Data && Array.isArray(step.res.Data.AddedPayments)) {
          saleSnapshot = step.res.Data;
        } else if (step.card_payment && step.card_payment.data) {
          saleSnapshot = step.card_payment.data;
        }
      }

      await this._reportCardProgress({
        card_pending: false,
        phase: 'sonlandiriliyor',
        order_no: String(fis.order_no || '').trim(),
        sale_number: saleNumber,
        card_payment_message: 'Avans satisi sonlandiriliyor (e-fatura)…',
        updated_at: nowIso(),
      });
      const fin = await this._finalizeAdvanceSaleWithRetry(fis, saleNumber);
      const cardPayment = await this._resolveCardPaymentAfterSale(
        fis,
        fin.res,
        'finalize_sale',
        fin.dispatchSeq
      );
      return {
        add_payment: added[added.length - 1] || null,
        add_payments: added,
        finalize: fin.res,
        sale_number: extractSaleNumberFromResponse(fin.res) || saleNumber,
        card_payment: cardPayment || lastCardPayment || { ok: true, via: 'FinalizeSale', data: (fin.res && fin.res.Data) || {} },
        card_pending: false,
        dispatch_transaction_sequence: fin.dispatchSeq || lastDispatchSeq,
      };
    } catch (err) {
      if (collectedCount === 0) {
        try {
          await this._abandonSuspendedSale(saleNumber, String(fis.order_no || '').trim());
        } catch (_) {
          /* askidaki satisi temizleyemedik */
        }
      }
      throw err;
    }
  }

  /**
   * Avans: StartAdvanceSale → AddPayment(ler) → FinalizeSale.
   * Tek istek /AdvanceSale nakit+karti ayni e-faturada birlestirmez.
   */
  async executeAdvanceSale(fis) {
    const resume = fis.resume_sonuc;
    const resumeFinalized = !!(resume && resume.finalize && resume.finalize.HasError === false);
    const resumingCard =
      resume &&
      resume.card_pending &&
      this._isCardPaymentFis(fis) &&
      (resume.sale_number ||
        resume.start_advance ||
        resume.finalize ||
        resume.advance ||
        resume.order_no);
    await this.ensurePavoReady({
      resumingCard,
      force: fis.force_pairing === true,
      pairing_reset_at: String(fis.pairing_reset_at || '').trim(),
    });
    if (!resumingCard) {
      await this._syncSequenceBeforeSale();
    }
    await this._ensurePaymentMediatorsForSale(fis);
    this._beginSaleSequenceRecovery();
    let lastErr = 'Avans odeme basarisiz';

    if (resume && resume.start_advance && !resumeFinalized) {
      const saleNo = resume.sale_number || extractSaleNumberFromResponse(resume.start_advance);
      fis.pavo_sale_number = saleNo;
      fis.sale_number = saleNo;
      const payResult = await this._addPaymentsThenFinalizeAfterSuspended(fis, resume.start_advance);
      return {
        ...resume,
        ...payResult,
        flow: 'advance_sale',
        advance_via: 'StartAdvanceSale',
        start_advance: resume.start_advance,
        card_pending: false,
      };
    }

    if (resumingCard && resumeFinalized) {
      const initial =
        (resume.finalize && resume.finalize.Data ? resume.finalize : null) ||
        resume.finalize ||
        { HasError: false, Data: resume.last_probe?.Data || {} };
      const cardPayment = await this._waitCardPaymentWithProgress(fis, initial);
      return {
        ...resume,
        card_pending: false,
        card_payment: cardPayment,
      };
    }

    const hasCard = this._isCardPaymentFis(fis);
    if (hasCard) {
      await this._reportCardProgress({
        card_pending: true,
        phase: 'gonderiliyor',
        order_no: String(fis.order_no || '').trim(),
        card_payment_message: 'Pavo avans satisi baslatiliyor…',
        updated_at: nowIso(),
      });
    }

    for (let attempt = 0; attempt < MAX_SALE_SEQ_RETRIES; attempt++) {
      this._syncSaleSequence();
      const dispatchSeq = this.sequence;
      const payload = this.buildStartAdvanceSalePayload(fis);
      payload.TransactionHandle = this.transactionHandle(dispatchSeq);
      const startRes = await this.post('/StartAdvanceSale', payload, true, TIMEOUT_MS);
      if (!startRes.HasError) {
        await this._finalizeSequenceFromResponse(startRes, dispatchSeq);
        const saleNumber = extractSaleNumberFromResponse(startRes);
        const result = {
          flow: 'advance_sale',
          advance_via: 'StartAdvanceSale',
          start_advance: startRes,
          sale_number: saleNumber,
          dispatch_transaction_sequence: dispatchSeq,
        };
        fis.pavo_sale_number = saleNumber;
        fis.sale_number = saleNumber;
        const payResult = await this._addPaymentsThenFinalizeAfterSuspended(fis, startRes);
        return {
          ...result,
          ...payResult,
          card_pending: false,
        };
      }
      const errCode = parseInt(startRes.ErrorCode, 10) || 0;
      if (errCode === 32) {
        throw new Error(
          "Avans belge tipi bu cihazda tanimli degil (32). Pavo'da Avans satış uygulamasını kontrol edin."
        );
      }
      const err = await this._handleSaleErrorResponse(startRes, 'StartAdvanceSale', attempt, dispatchSeq);
      if (err.retry) continue;
      if (err.fatal) {
        lastErr = err.message || lastErr;
        break;
      }
    }
    throw new Error(lastErr);
  }

  /**
   * Tam kapanis parçalı: StartSaleWithItems (ürünler) → AddPayment nakit → AddPayment kart → FinalizeSale.
   * InitiateSale nakit+karti tek belgede birlestirmez; e-arşivde tüm tutar kart görünür.
   */
  async executeSplitSale(fis) {
    this._ensureSplitPaymentsOnFis(fis);
    const resume = fis.resume_sonuc;
    const resumeFinalized = !!(resume && resume.finalize && resume.finalize.HasError === false);
    const startNode = (resume && (resume.start_sale || resume.start_advance)) || null;
    const resumingCard =
      resume &&
      resume.card_pending &&
      (resume.sale_number || startNode || resume.finalize || resume.order_no);
    await this.ensurePavoReady({
      resumingCard,
      force: fis.force_pairing === true,
      pairing_reset_at: String(fis.pairing_reset_at || '').trim(),
    });
    if (!resumingCard) {
      await this._syncSequenceBeforeSale();
    }
    await this._ensurePaymentMediatorsForSale(fis);
    this._ensureCollectMatchesPosAmount(fis);
    if (String(fis.pavo_flow || '').toLowerCase() === 'advance_sale') {
      return this.executeAdvanceSale(fis);
    }
    this._beginSaleSequenceRecovery();
    let lastErr = 'Parcali odeme basarisiz';

    if (resume && startNode && !resumeFinalized) {
      const saleNo = resume.sale_number || extractSaleNumberFromResponse(startNode);
      fis.pavo_sale_number = saleNo;
      fis.sale_number = saleNo;
      const payResult = await this._addPaymentsThenFinalizeAfterSuspended(fis, startNode);
      return {
        ...resume,
        ...payResult,
        flow: 'split_sale',
        advance_via: 'StartSaleWithItems',
        start_sale: startNode,
        card_pending: false,
      };
    }

    if (resumingCard && resumeFinalized) {
      const initial =
        (resume.finalize && resume.finalize.Data ? resume.finalize : null) ||
        resume.finalize ||
        { HasError: false, Data: resume.last_probe?.Data || {} };
      const cardPayment = await this._waitCardPaymentWithProgress(fis, initial);
      return {
        ...resume,
        flow: 'split_sale',
        card_pending: false,
        card_payment: cardPayment,
      };
    }

    await this._reportCardProgress({
      card_pending: true,
      phase: 'gonderiliyor',
      order_no: String(fis.order_no || '').trim(),
      card_payment_message: 'Parcali satis baslatiliyor…',
      updated_at: nowIso(),
    });

    for (let attempt = 0; attempt < MAX_SALE_SEQ_RETRIES; attempt++) {
      this._syncSaleSequence();
      const dispatchSeq = this.sequence;
      const payload = this.buildStartSaleWithItemsPayload(fis);
      payload.TransactionHandle = this.transactionHandle(dispatchSeq);
      const startRes = await this.post('/StartSaleWithItems', payload, true, TIMEOUT_MS);
      if (!startRes.HasError) {
        await this._finalizeSequenceFromResponse(startRes, dispatchSeq);
        const saleNumber = extractSaleNumberFromResponse(startRes);
        fis.pavo_sale_number = saleNumber;
        fis.sale_number = saleNumber;
        const payResult = await this._addPaymentsThenFinalizeAfterSuspended(fis, startRes);
        return {
          flow: 'split_sale',
          advance_via: 'StartSaleWithItems',
          start_sale: startRes,
          sale_number: saleNumber,
          dispatch_transaction_sequence: dispatchSeq,
          ...payResult,
          card_pending: false,
        };
      }
      const err = await this._handleSaleErrorResponse(startRes, 'StartSaleWithItems', attempt, dispatchSeq);
      if (err.retry) continue;
      if (err.fatal) {
        lastErr = err.message || lastErr;
        break;
      }
    }
    throw new Error(lastErr);
  }

  async executeAddPaymentAndFinalize(fis) {
    await this.ensurePavoReady({
      force: fis.force_pairing === true,
      pairing_reset_at: String(fis.pairing_reset_at || '').trim(),
    });
    await this._syncSequenceBeforeSale();
    this._beginSaleSequenceRecovery();
    let lastErr = 'AddPaymentAndFinalizeSale basarisiz';

    for (let attempt = 0; attempt < MAX_SALE_SEQ_RETRIES; attempt++) {
      this._syncSaleSequence();
      const dispatchSeq = this.sequence;
      const payload = this.buildAddPaymentFinalizePayload(fis);
      payload.TransactionHandle = this.transactionHandle(dispatchSeq);
      const res = await this.post('/AddPaymentAndFinalizeSale', payload, true);
      if (!res.HasError) {
        await this._finalizeSequenceFromResponse(res, dispatchSeq);
        return { finalize: res, sale_number: extractSaleNumberFromResponse(res) };
      }
      const err = await this._handleSaleErrorResponse(res, 'AddPaymentAndFinalizeSale', attempt, dispatchSeq);
      if (err.retry) continue;
      if (err.fatal) {
        lastErr = err.message || lastErr;
        break;
      }
    }
    throw new Error(lastErr);
  }

  /** pavodocs InitiateSale — tek istekte urun + odeme (PaymentInformations). */
  async executeInitiateSale(fis, withPayment = true) {
    this._ensureCollectMatchesPosAmount(fis);
    if (String(fis.pavo_flow || fis.pavo_sale_flow || '').toLowerCase() === 'advance_sale') {
      return this.executeAdvanceSale(fis);
    }
    if (this._isSplitPaymentFis(fis) || this._fisExternalPaymentSum(fis) > 0.009) {
      return this.executeSplitSale(fis);
    }
    const resume = fis.resume_sonuc;
    const resumingCard =
      resume &&
      resume.card_pending &&
      this._isCardPaymentFis(fis) &&
      (resume.sale_number || resume.initiate || resume.restaurant || resume.advance || resume.start_advance || resume.finalize || resume.order_no);
    await this.ensurePavoReady({
      resumingCard,
      force: fis.force_pairing === true,
      pairing_reset_at: String(fis.pairing_reset_at || '').trim(),
    });
    if (!resumingCard) {
      await this._syncSequenceBeforeSale();
    }
    await this._ensurePaymentMediatorsForSale(fis);
    this._beginSaleSequenceRecovery();

    if (resumingCard) {
      const initial =
        (resume.initiate && resume.initiate.Data ? resume.initiate : null) ||
        (resume.restaurant && resume.restaurant.Data ? resume.restaurant : null) ||
        (resume.advance && resume.advance.Data ? resume.advance : null) ||
        (resume.start_advance && resume.start_advance.Data ? resume.start_advance : null) ||
        (resume.finalize && resume.finalize.Data ? resume.finalize : null) ||
        resume.initiate ||
        resume.restaurant ||
        resume.advance ||
        resume.start_advance ||
        resume.finalize ||
        { HasError: false, Data: resume.last_probe?.Data || {} };
      const cardPayment = await this._waitCardPaymentWithProgress(fis, initial);
      return {
        ...resume,
        flow: withPayment ? 'initiate_sale' : 'initiate_suspend',
        card_pending: false,
        card_payment: cardPayment,
      };
    }

    let lastErr = 'InitiateSale basarisiz';
    const httpTimeout = this._isCardPaymentFis(fis) ? CARD_SALE_HTTP_TIMEOUT_MS : TIMEOUT_MS;
    if (this._isCardPaymentFis(fis)) {
      await this._reportCardProgress({
        card_pending: true,
        phase: 'gonderiliyor',
        order_no: String(fis.order_no || '').trim(),
        card_payment_message: 'Pavo cihazina odeme gonderiliyor…',
        updated_at: nowIso(),
      });
    }
    for (let attempt = 0; attempt < MAX_SALE_SEQ_RETRIES; attempt++) {
      this._syncSaleSequence();
      const dispatchSeq = this.sequence;
      const payload = this.buildInitiateSalePayload(fis, withPayment);
      if (payload && payload.Sale) {
        pavoForceRetailDocumentType(payload.Sale);
      }
      payload.TransactionHandle = this.transactionHandle(dispatchSeq);
      let res;
      this._saleInFlight = true;
      let progressTimer = null;
      if (this._isCardPaymentFis(fis)) {
        progressTimer = setInterval(() => {
          this._reportCardProgress({
            card_pending: true,
            phase: 'pos_bekliyor',
            order_no: String(fis.order_no || '').trim(),
            card_payment_message: 'Pavo cihazinda kart odemesi bekleniyor…',
            updated_at: nowIso(),
          }).catch(() => {});
        }, 10000);
      }
      try {
        res = await this.post('/InitiateSale', payload, true, httpTimeout);
      } catch (netErr) {
        if (this._isCardPaymentFis(fis)) {
          const cardPayment = await this._waitCardPaymentWithProgress(fis, {
            HasError: false,
            Data: {
              OrderNo: String(fis.order_no || '').trim(),
              IsInFlightSale: true,
            },
          }, { dispatchSeq });
          return {
            flow: withPayment ? 'initiate_sale' : 'initiate_suspend',
            initiate: { HasError: false, Data: cardPayment.data || {} },
            sale_number: extractSaleNumberFromResponse({ Data: cardPayment.data || {} }),
            card_payment: cardPayment,
            card_pending: false,
          };
        }
        throw netErr;
      } finally {
        if (progressTimer) clearInterval(progressTimer);
        this._saleInFlight = false;
      }
      if (!res.HasError) {
        await this._finalizeSequenceFromResponse(res, dispatchSeq);
        const cardPayment = await this._resolveCardPaymentAfterSale(
          fis,
          res,
          'initiate_response',
          dispatchSeq
        );
        return {
          flow: withPayment ? 'initiate_sale' : 'initiate_suspend',
          initiate: res,
          sale_number: extractSaleNumberFromResponse(res),
          card_payment: cardPayment,
          card_pending: false,
        };
      }
      const err = await this._handleSaleErrorResponse(res, 'InitiateSale', attempt, dispatchSeq);
      if (err.retry && this._isCardPaymentFis(fis)) {
        const resumed = await this._resumeCardPaymentIfPending(fis, null);
        if (resumed) {
          return {
            flow: withPayment ? 'initiate_sale' : 'initiate_suspend',
            initiate: res,
            sale_number: extractSaleNumberFromResponse(res),
            card_payment: resumed,
            card_pending: false,
          };
        }
      }
      if (err.retry) continue;
      if (err.fatal) {
        lastErr = err.message || lastErr;
        break;
      }
    }
    throw new Error(lastErr);
  }

  async executeRetailSale(fis) {
    return this.executeInitiateSale(fis, true);
  }

  async executePairingOnly(fis = {}) {
    this._validatePavoConfig();
    const force = fis.force === true || fis.pairing_reset === true;

    if (force) {
      this.clearLocalPairingState();
    }

    if (!force && this.isPaired()) {
      return {
        paired: true,
        source_fingerprint: this.sourceFingerprint,
        target_fingerprint: this.targetFingerprint || '',
        transaction_sequence: this.sequence,
      };
    }

    await this.runPairing({
      force,
      pairing_reset_at: String(fis.pairing_reset_at || this.pairingResetAt || '').trim(),
    });
    if (!this.isPaired()) {
      throw new Error('Pavo eslestirme tamamlanamadi. Cihaz ekraninda Eslestir tusuna basin.');
    }
    try {
      await this.fetchPaymentMediators();
    } catch (_) {
      /* opsiyonel */
    }
    return {
      paired: true,
      source_fingerprint: this.sourceFingerprint,
      target_fingerprint: this.targetFingerprint || '',
      transaction_sequence: this.sequence,
    };
  }

  async executeSale(fis, uiHint) {
    this._userAbort = false;
    fis = fis && typeof fis === 'object' ? fis : {};
    normalizePavoPartialSaleFis(fis, uiHint || fis.pavo_ui_hint || {});
    this._ensureSplitPaymentsOnFis(fis);
    this._forceAdvanceIfPartialCollect(fis);
    this._ensureCollectMatchesPosAmount(fis);
    // Son kurus guvenligi: collect < kalem toplami ise avans
    const collect = this._fisCollectablePaymentSum(fis);
    const gross = this._fisItemGross(fis);
    if (collect > 0.009 && gross > 0.009 && collect + 0.05 < gross) {
      this._shrinkFisToAdvanceCollect(fis, collect);
    }
    const party = resolvePavoCustomerParty(fis) || {
      CustomerType: 1,
      FirstName: 'Nihai',
      FamilyName: 'Tüketici',
      TaxNumber: '11111111111',
      Country: 'Türkiye',
      City: 'Istanbul',
      District: 'Merkez',
      Neighborhood: 'Merkez',
      Address: 'Türkiye',
    };
    fis.CustomerParty = party;
    if (!fis.customer_party) {
      fis.customer_party = JSON.stringify({
        mukellef_tipi: 'gercek',
        tc: party.TaxNumber || '11111111111',
        ad: party.FirstName || 'Nihai',
        soyad: party.FamilyName || 'Tüketici',
        il: party.City || 'Istanbul',
        ilce: party.District || 'Merkez',
      });
    }
    let flow = String(fis.pavo_flow || fis.pavo_sale_flow || 'retail').toLowerCase();
    const explicitMethodRaw = String(fis.pavo_method || fis.pavo_rest_method || '').trim();
    const methodMap = {
      getsaleresult: 'GetSaleResult',
      start_sale_with_items: 'StartSaleWithItems',
      startsalewithitems: 'StartSaleWithItems',
      jewellery_sale: 'JewellerySale',
      jewellerysale: 'JewellerySale',
      current_sale: 'CurrentSale',
      currentsale: 'CurrentSale',
      get_device_info: 'GetDeviceInfo',
      getdeviceinfo: 'GetDeviceInfo',
      add_payment: 'AddPayment',
      addpayment: 'AddPayment',
      finalize_sale: 'FinalizeSale',
      finalizesale: 'FinalizeSale',
      start_current_sale: 'StartCurrentSale',
      startcurrentsale: 'StartCurrentSale',
      remove_payment: 'RemovePayment',
      removepayment: 'RemovePayment',
      abandon_suspended_sale: 'AbandonSuspendedSale',
      abandonsuspendedsale: 'AbandonSuspendedSale',
      cancel_sale: 'CancelSale',
      cancelsale: 'CancelSale',
      performbatcheod: 'PerformBatchEod',
      perform_batch_eod: 'PerformBatchEod',
      performeod: 'PerformEOD',
      perform_eod: 'PerformEOD',
      createreport: 'CreateReport',
      create_report: 'CreateReport',
      printreport: 'PrintReport',
      print_report: 'PrintReport',
      listreports: 'ListReports',
      list_reports: 'ListReports',
      rebootdevice: 'RebootDevice',
      reboot_device: 'RebootDevice',
      abort_current_payment: 'AbortCurrentPayment',
      abortcurrentpayment: 'AbortCurrentPayment',
      last_processed_sale: 'LastProcessedSale',
      lastprocessedsale: 'LastProcessedSale',
      partial_return: 'PartialReturn',
      partialreturn: 'PartialReturn',
      get_returnable_sale: 'GetReturnableSale',
      getreturnablesale: 'GetReturnableSale',
      enter_inflight_mode: 'EnterInflightMode',
      enterinflightmode: 'EnterInflightMode',
      exit_inflight_mode: 'ExitInflightMode',
      exitinflightmode: 'ExitInflightMode',
      start_advance_sale: 'StartAdvanceSale',
      startadvancesale: 'StartAdvanceSale',
      advance_sale: 'StartAdvanceSale',
      advancesale: 'StartAdvanceSale',
      add_payment_finalize: 'AddPaymentAndFinalizeSale',
      addpaymentandfinalizesale: 'AddPaymentAndFinalizeSale',
    };
    const explicitKey = explicitMethodRaw.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const mapped = methodMap[explicitKey] || explicitMethodRaw || methodMap[flow];
    const mainDoc = parseInt(fis.main_document_type, 10) || 0;
    const isAdvance =
      mapped === 'StartAdvanceSale' ||
      flow === 'advance_sale' ||
      flow === 'advance' ||
      mainDoc === 7;
    if (isAdvance) {
      return this.executeAdvanceSale(fis);
    }
    if (flow === 'split_sale' || flow === 'split') {
      return this.executeSplitSale(fis);
    }
    const extSum = this._fisExternalPaymentSum(fis);
    if (extSum > 0.009 || this._isSplitPaymentFis(fis)) {
      return this.executeSplitSale(fis);
    }
    if (mapped) {
      if (mapped === 'AddPaymentAndFinalizeSale') {
        return this.executeAddPaymentAndFinalize(fis);
      }
      return this.executeRestOperation(mapped, fis);
    }
    fis.main_document_type = 1;
    const itemList = Array.isArray(fis.items) ? fis.items : [];
    if (itemList.length > 0 && flow === 'restaurant') {
      flow = 'retail';
    }
    if (flow === 'restaurant') {
      return this.executeRestaurantSale(fis);
    }
    if (flow === 'add_payment_finalize') {
      return this.executeAddPaymentAndFinalize(fis);
    }
    if (flow === 'initiate_suspend' || flow === 'suspend') {
      return this.executeInitiateSale(fis, false);
    }
    return this.executeInitiateSale(fis, true);
  }
}

module.exports = { PavoClient, makeSourceFingerprint, nowIso, isValidTargetFingerprint };
