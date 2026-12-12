'use strict';

const { okcDocumentDiscountTl, okcPavoAddedAdjustments } = require('./okc-discount');

const REFERER_APP = 'GaziMenu';
const REFERER_VERSION = '2026.08.25';

/** pavodocs hata-kodlari: 130 ongoingSale — satis POS'ta islenirken GetSaleResult sorgulanamaz */
const PAVO_ERROR_SALE_NOT_FOUND = 1;
const PAVO_ERROR_ONGOING_SALE = 130;
const PAVO_ERROR_SEQUENCE = 73;
const PAVO_ERROR_TX_HANDLE = 78;
/** pavodocs: receiptPrintingProcess — slip yazilirken yeni odeme baslatilamaz */
const PAVO_ERROR_RECEIPT_PRINTING = 90;

function nowIso() {
  const d = new Date();
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  // Pavo cevaplari 6 haneli kesir saniye kullanir (ornek: .683219)
  const micro = String(d.getMilliseconds()).padStart(3, '0') + '000';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${micro}`;
}

/** GİB birim kodu — Adet (pavodocs AddedSaleItems.UnitCode) */
const PAVO_UNIT_CODE_ADET = 'C62';
/** Restoran yeme-içme varsayılan vergi grubu (pavodocs referans-bilgiler Tax Group Code) */
const PAVO_TAX_GROUP_DEFAULT = 'KDV10';

/** pavodocs: CurrencyCode TRY iken ExchangeRate null olamaz (hata 22). */
function pavoExchangeRate(currency, explicitRate) {
  const rate = parseFloat(explicitRate);
  if (Number.isFinite(rate) && rate > 0) {
    return Math.round(rate * 1000000) / 1000000;
  }
  return 1.0;
}

function applyPavoCurrencyFields(target, currency = 'TRY', explicitRate) {
  const cur = String(currency || 'TRY').trim().toUpperCase() || 'TRY';
  target.CurrencyCode = cur;
  target.ExchangeRate = pavoExchangeRate(cur, explicitRate);
  return target;
}

function pavoPaymentHintIsCard(hint) {
  const h = String(hint || '').toLowerCase();
  if (!h) return false;
  if (h === 'card') return true;
  return /kart|kredi|pos|card/.test(h);
}

/** @param {unknown[]} payments @param {number} fallbackAmount @param {string} currency @param {string} paymentHint */
function normalizePavoPayments(payments, fallbackAmount, currency = 'TRY', paymentHint = '') {
  const list = Array.isArray(payments) ? payments : [];
  const out = [];
  const cardHint = pavoPaymentHintIsCard(paymentHint);

  for (const p of list) {
    if (!p || typeof p !== 'object') continue;
    const amount = parseFloat(p.Amount ?? p.PaymentAmount ?? p.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    let mediator = parseInt(p.Mediator ?? p.PaymentMediatorId ?? p.payment_mediator_id ?? 0, 10);
    if (!mediator) {
      const pt = parseInt(p.PaymentTypeId ?? p.payment_type_id ?? 0, 10);
      mediator = pt === 2 ? 2 : cardHint ? 2 : 1;
    }

    const row = { Mediator: mediator, Amount: Math.round(amount * 100) / 100 };
    const cur = String(p.CurrencyCode ?? p.currency_code ?? currency ?? 'TRY').trim().toUpperCase() || 'TRY';
    applyPavoCurrencyFields(row, cur, p.ExchangeRate ?? p.exchange_rate);
    if (p.GivenAmount != null) row.GivenAmount = parseFloat(p.GivenAmount);
    out.push(row);
  }

  const total = Math.round(parseFloat(fallbackAmount || 0) * 100) / 100;
  if (out.length === 0 && total > 0) {
    out.push(
      applyPavoCurrencyFields(
        { Mediator: cardHint ? 2 : 1, Amount: total },
        String(currency || 'TRY').trim().toUpperCase() || 'TRY'
      )
    );
  }

  return out;
}

/**
 * pavodocs AddedSaleItems modeli — TaxGroupCode + UnitCode (legacy TaxGroupId/UnitName yok).
 * @param {unknown[]} items
 * @param {string} taxGroupCode
 * @param {string} unitCode
 */
function normalizeAddedSaleItems(items, taxGroupCode = PAVO_TAX_GROUP_DEFAULT, unitCode = PAVO_UNIT_CODE_ADET) {
  const tax = String(taxGroupCode || PAVO_TAX_GROUP_DEFAULT).trim() || PAVO_TAX_GROUP_DEFAULT;
  const unit = String(unitCode || PAVO_UNIT_CODE_ADET).trim() || PAVO_UNIT_CODE_ADET;
  const list = Array.isArray(items) ? items : [];
  const out = [];

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const name = String(raw.Name ?? raw.name ?? '').trim();
    if (!name) continue;

    const qty = Math.max(0.01, parseFloat(raw.ItemQuantity ?? raw.item_quantity ?? raw.quantity ?? 1));
    const total = Math.round(parseFloat(raw.TotalPriceAmount ?? raw.total ?? raw.GrossPriceAmount ?? 0) * 100) / 100;
    if (total <= 0) continue;

    const unitPrice = Math.round(parseFloat(raw.UnitPriceAmount ?? raw.unit_price ?? total / qty) * 100) / 100;
    const gross = Math.round(parseFloat(raw.GrossPriceAmount ?? raw.gross ?? total) * 100) / 100;

    let itemTax = String(raw.TaxGroupCode ?? raw.tax_group_code ?? '').trim();
    if (!itemTax && raw.TaxGroupId != null) {
      const tid = parseInt(raw.TaxGroupId, 10);
      itemTax = tid === 1 ? 'KDV10' : tid === 2 ? 'KDV20' : tax;
    }
    if (!itemTax) itemTax = tax;

    let itemUnit = String(raw.UnitCode ?? raw.unit_code ?? '').trim();
    if (!itemUnit) {
      const legacyUnit = String(raw.UnitName ?? raw.unit_name ?? '').trim().toLowerCase();
      itemUnit = legacyUnit === 'kg' || legacyUnit === 'kilogram' ? 'KGM' : unit;
    }

    const row = {
      Name: name.slice(0, 80),
      IsGeneric: raw.IsGeneric !== false && raw.is_generic !== false,
      UnitCode: itemUnit,
      TaxGroupCode: itemTax,
      ItemQuantity: Math.round(qty * 100) / 100,
      UnitPriceAmount: unitPrice,
      GrossPriceAmount: gross,
      TotalPriceAmount: total,
    };

    const reserved = String(raw.ReservedText ?? raw.reserved_text ?? '').trim();
    if (reserved) row.ReservedText = reserved.slice(0, 120);
    const barcode = String(raw.Barcode ?? raw.barcode ?? '').trim();
    if (barcode) row.Barcode = barcode.slice(0, 64);

    out.push(row);
  }

  return out;
}

const PAVO_SALE_STATUS_SUSPENDED = 1;
const PAVO_SALE_STATUS_COMPLETED = 6;
const PAVO_SALE_STATUS_PAYMENT_WAITING = 2;
const PAVO_SALE_STATUS_DOCUMENT_PENDING = 4;
const PAVO_SALE_STATUS_ABANDONED = 7;
const PAVO_SALE_STATUS_CANCELLED = 11;
const PAVO_SALE_STATUS_PAYMENT_CANCELLED = 13;
const PAVO_SALE_STATUS_UNCOMPLETED = 23;
const PAVO_SALE_STATUS_PENDING = new Set([
  1, 2, 3, 4, 9, 12, 15, 17, 19, 22, 23,
]);
const PAVO_PAYMENT_STATUS_OK = new Set([2, 10]);
const PAVO_PAYMENT_STATUS_FAIL = new Set([3, 5, 7, 11, 13]);
const PAVO_PAYMENT_STATUS_PENDING = new Set([1, 4, 6, 8, 9, 14, 15, 16]);

/** pavodocs GetSaleResult / CheckPendingSale — kalan odeme tutari */
function pavoRemainingPaymentAmount(data) {
  if (!data || typeof data !== 'object') return null;
  const raw = data.RemainingPaymentAmount ?? data.remainingPaymentAmount;
  const v = parseFloat(raw);
  return Number.isFinite(v) ? v : null;
}

/**
 * pavodocs Sale Status: 1=Suspended, 23=UnCompletedSale — askıda kalan satış.
 * CardReadTimeout sonrası FinalizeSale adayı.
 * @param {Record<string, unknown>|null|undefined} data
 */
function isPavoSuspendedSale(data) {
  if (!data || typeof data !== 'object') return false;
  const statusId = parseInt(data.StatusId, 10);
  return statusId === PAVO_SALE_STATUS_SUSPENDED || statusId === PAVO_SALE_STATUS_UNCOMPLETED;
}

/**
 * pavodocs referans-bilgiler: Sale Status + Payment Status ayri alanlardir.
 *
 * Sale StatusId: 1 Suspended, 2 PaymentWaiting, 3 DocumentCreating, 4 DocumentPending,
 *   5 DocumentCreated, 6 Completed, 7 Abandoned, … 23 UnCompletedSale
 * Payment StatusId: 1 Waiting, 2 Completed, 3 Failed, … 10 CompletePayment
 *
 * Sale StatusId=2 tek basina basari degildir (odeme bekliyor).
 * Basari: Sale 5/6/18/20 VEYA Payment 2/10 + RemainingPaymentAmount≈0
 * (FinalizeSale ornekleri Sale StatusId=4 + Payment StatusId=2).
 *
 * @param {Record<string, unknown>|null|undefined} data
 * @returns {{done:boolean,ok:boolean,message?:string,phase?:string}}
 */
function evaluatePavoSalePaymentState(data) {
  if (!data || typeof data !== 'object') {
    return { done: false, ok: false, phase: 'bekliyor' };
  }

  const statusId = parseInt(data.StatusId, 10);

  // Sale FAIL (pavodocs)
  if (
    [
      PAVO_SALE_STATUS_ABANDONED, // 7
      PAVO_SALE_STATUS_CANCELLED, // 11
      PAVO_SALE_STATUS_PAYMENT_CANCELLED, // 13
      8, // DocumentFailed
      10, // SigningFailed
      14, // PaymentCancelFailed
      16, // DocumentCancelFailed
      21, // DocumentNotApproved
    ].includes(statusId)
  ) {
    return { done: true, ok: false, phase: 'iptal', message: 'Pavo satisi iptal edildi veya vazgecildi.' };
  }

  // Sale nihai basari
  if (
    statusId === PAVO_SALE_STATUS_COMPLETED || // 6
    statusId === 5 || // DocumentCreated
    statusId === 18 || // Signed
    statusId === 20 // DocumentApproved
  ) {
    return { done: true, ok: true, phase: 'tamam' };
  }

  if (data.CancelRequested === true) {
    return { done: true, ok: false, phase: 'iptal', message: 'Pavo odeme iptal edildi.' };
  }

  const payments = Array.isArray(data.AddedPayments) ? data.AddedPayments : [];
  if (payments.length) {
    const failed = payments.some((p) => p && PAVO_PAYMENT_STATUS_FAIL.has(parseInt(p.StatusId, 10)));
    if (failed) {
      return { done: true, ok: false, phase: 'basarisiz', message: 'Pavo kart odemesi basarisiz veya iptal edildi.' };
    }
    const pendingPay = payments.some((p) => p && PAVO_PAYMENT_STATUS_PENDING.has(parseInt(p.StatusId, 10)));
    if (pendingPay) {
      return { done: false, ok: false, phase: 'bekliyor' };
    }
  }

  const remaining = pavoRemainingPaymentAmount(data);
  const paidTotal = payments.reduce((sum, p) => {
    if (!p || !PAVO_PAYMENT_STATUS_OK.has(parseInt(p.StatusId, 10))) return sum;
    const amt = parseFloat(p.PaymentAmount ?? p.Amount ?? 0);
    return sum + (Number.isFinite(amt) && amt > 0 ? amt : 0);
  }, 0);
  const saleTotal = (() => {
    const v = parseFloat(data.TotalPrice ?? data.GrossPrice ?? data.TotalAmount ?? 0);
    return Number.isFinite(v) && v > 0 ? v : 0;
  })();
  const hasDocs = Array.isArray(data.FinancialDocuments) && data.FinancialDocuments.length > 0;
  const payOkEarly = payments.some((p) => p && PAVO_PAYMENT_STATUS_OK.has(parseInt(p.StatusId, 10)));
  const paidCovers =
    payOkEarly && saleTotal > 0.009 && paidTotal + 0.05 >= saleTotal;

  // Belge asaması + odeme OK (UniCloud nakit Remaining stale olabilir)
  if (
    payOkEarly &&
    (statusId === 3 ||
      statusId === PAVO_SALE_STATUS_DOCUMENT_PENDING ||
      statusId === 9 ||
      hasDocs ||
      paidCovers)
  ) {
    return { done: true, ok: true, phase: 'tamam' };
  }

  // Kismi odeme: Remaining > 0 ve odenen tutar satisi karsilamiyorsa bekle
  if (remaining !== null && remaining > 0.009 && !paidCovers) {
    return { done: false, ok: false, phase: 'bekliyor' };
  }

  // Payment Status 2/10 + kalan yok → tutar alinmis (Sale 2/4 gecikmeli olabilir)
  if (payments.length) {
    const paid = payments.some((p) => p && PAVO_PAYMENT_STATUS_OK.has(parseInt(p.StatusId, 10)));
    if (paid && (remaining === null || remaining <= 0.009 || paidCovers)) {
      return { done: true, ok: true, phase: 'tamam' };
    }
  }

  // Belge olusuyor / imza (3/9): odeme satiri yok ama Remaining≈0 veya alan yok + nakit
  // (POS DocumentCreated oncesi GetSaleResult gecikmeli StatusId)
  if (
    (statusId === 3 || statusId === 9) &&
    (remaining === null || remaining <= 0.009) &&
    (payments.length === 0 ||
      payments.every((p) => p && PAVO_PAYMENT_STATUS_OK.has(parseInt(p.StatusId, 10))))
  ) {
    return { done: true, ok: true, phase: 'tamam' };
  }

  if (remaining !== null && remaining <= 0.009) {
    if (
      payments.length === 0 ||
      payments.every((p) => p && PAVO_PAYMENT_STATUS_OK.has(parseInt(p.StatusId, 10)))
    ) {
      // Remaining=0 → tutar tamam; Sale 2/3/4/5/9 gecikmeli status olabilir
      if (
        statusId === PAVO_SALE_STATUS_PAYMENT_WAITING ||
        statusId === PAVO_SALE_STATUS_DOCUMENT_PENDING ||
        statusId === 3 ||
        statusId === 5 ||
        statusId === 9 ||
        statusId === PAVO_SALE_STATUS_COMPLETED
      ) {
        return { done: true, ok: true, phase: 'tamam' };
      }
    }
  }

  // Sale 1/23 askıda — odeme kaniti yoksa bekle (2/4 Remaining=0 yukarida tamam)
  if (
    data.IsInFlightSale === true ||
    statusId === PAVO_SALE_STATUS_SUSPENDED ||
    statusId === PAVO_SALE_STATUS_UNCOMPLETED ||
    (statusId === PAVO_SALE_STATUS_PAYMENT_WAITING && (remaining === null || remaining > 0.009)) ||
    (statusId === PAVO_SALE_STATUS_DOCUMENT_PENDING && (remaining === null || remaining > 0.009)) ||
    (PAVO_SALE_STATUS_PENDING.has(statusId) &&
      statusId !== PAVO_SALE_STATUS_DOCUMENT_PENDING &&
      statusId !== PAVO_SALE_STATUS_PAYMENT_WAITING &&
      (remaining === null || remaining > 0.009))
  ) {
    return { done: false, ok: false, phase: 'bekliyor' };
  }

  return { done: false, ok: false, phase: 'bekliyor' };
}

/** pavodocs Sale.MainDocumentType: 1=E-Fatura (sale.md), 9=Gider Pusulasi */
function pavoMainDocumentType(fis) {
  const flow = String((fis && fis.pavo_flow) || (fis && fis.pavo_sale_flow) || '').toLowerCase();
  const v = parseInt(fis && fis.main_document_type, 10);
  // 7 = avans; yalnizca StartAdvanceSale — InitiateSale/RestaurantSale icin gecersiz (hata 178).
  if (v === 7 && flow !== 'advance_sale' && flow !== 'advance') {
    return 1;
  }
  if (Number.isFinite(v) && v > 0) return v;
  return 1;
}

/** Hata 31 (DocumentType bos) icin legacy alan adi — bazi firmware surumleri bunu bekler. */
function applyPavoDocumentTypeFields(sale, fis) {
  const docType = pavoMainDocumentType(fis);
  sale.MainDocumentType = docType;
  sale.DocumentType = docType;
  return sale;
}

/** InitiateSale / RestaurantSale — MainDocumentType 7 (avans) gecersiz (hata 178). */
function pavoForceRetailDocumentType(sale) {
  if (!sale || typeof sale !== 'object') return sale;
  sale.MainDocumentType = 1;
  sale.DocumentType = 1;
  return sale;
}

/** pavodocs Sale zorunlu alanlari */
function buildPavoSaleCore(meta, fis = {}, opts = {}) {
  const includeDoc = opts.includeDocumentType !== false;
  const net = Number.isFinite(Number(meta.amount)) ? Number(meta.amount) : Number(meta.gross);
  const sale = {
    RefererApp: REFERER_APP,
    RefererAppVersion: REFERER_VERSION,
    GrossPrice: meta.gross,
    TotalPrice: Number.isFinite(net) ? Math.round(net * 100) / 100 : meta.gross,
    SendPhoneNotification: false,
    SendEMailNotification: false,
    SendResponseBeforePrint: true,
  };
  applyPavoCurrencyFields(sale, meta.currency || 'TRY', meta.exchangeRate);
  if (includeDoc) {
    applyPavoDocumentTypeFields(sale, fis);
  }
  const party = resolvePavoCustomerParty(fis);
  if (party) {
    sale.CustomerParty = party;
  }
  return sale;
}

function applyPavoDocumentDiscount(sale, discountTl) {
  const adj = okcPavoAddedAdjustments(discountTl);
  if (!adj.length || !sale || typeof sale !== 'object') return sale;
  sale.AddedAdjustments = adj;
  return sale;
}

/** GİB e-arşiv nihai tüketici — POS ad/soyad ekranını atlamak için gönderilir. */
const PAVO_NIHAI_TUKETICI_PARTY = {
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

function isDummyPavoTaxNumber(tax) {
  const d = String(tax || '').replace(/\D/g, '');
  return !d || d === '11111111111' || /^1{10,11}$/.test(d);
}

function isNihaiTuketiciName(first, last) {
  const f = String(first || '')
    .trim()
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g');
  const l = String(last || '')
    .trim()
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g');
  return f === 'nihai' && (l === 'tuketici' || l === 'consumer' || l === 'tüketici');
}

function parsePavoCustomerParty(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return null;
    try {
      return JSON.parse(s);
    } catch (_) {
      return null;
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  return null;
}

function hasRealPavoCustomerParty(party) {
  if (!party || typeof party !== 'object' || Array.isArray(party)) return false;
  const first = String(party.FirstName || party.ad || '').trim();
  const last = String(party.FamilyName || party.soyad || '').trim();
  const company = String(party.CompanyName || party.unvan || '').trim();
  const tax = String(party.TaxNumber || party.tc || party.vkn || '').replace(/\D/g, '');
  if (isNihaiTuketiciName(first, last) && isDummyPavoTaxNumber(tax)) return false;
  return (first.length > 0 && last.length > 0 && !isNihaiTuketiciName(first, last)) ||
    (company.length > 0 && tax.length >= 10 && !isDummyPavoTaxNumber(tax));
}

function mapPanelCustomerParty(party) {
  if (!party || typeof party !== 'object') return null;
  const tip = String(party.mukellef_tipi || '').toLowerCase();
  const isTuzel = tip === 'tuzel' || tip === 'kamu' || !!(party.CompanyName || party.unvan);
  let first = String(party.ad || party.FirstName || '').trim();
  let last = String(party.soyad || party.FamilyName || '').trim();
  const company = String(party.unvan || party.CompanyName || '').trim();
  let tax = String(party.tc || party.vkn || party.TaxNumber || '').replace(/\D/g, '');
  if (isNihaiTuketiciName(first, last) && isDummyPavoTaxNumber(tax)) {
    return { ...PAVO_NIHAI_TUKETICI_PARTY };
  }
  if (!first && !last && !company && tax.length < 10) return null;
  const mapped = {
    CustomerType: isTuzel && company ? 2 : 1,
    Country: String(party.Country || party.ulke || 'Turkiye'),
    City: String(party.il || party.City || '-'),
    District: String(party.ilce || party.District || '-'),
  };
  if (isTuzel && company) {
    mapped.CompanyName = company;
    if (tax.length >= 10) mapped.TaxNumber = tax;
    if (party.vergi_dairesi) mapped.TaxOfficeName = String(party.vergi_dairesi);
  } else {
    // Nihai / Tüketici — mapPanelCustomerParty ile aynı alanlar (12k form yolu)
    if (!first || !last) return null;
    mapped.FirstName = first;
    mapped.FamilyName = last;
    if (tax.length === 11) mapped.TaxNumber = tax;
    // Adres alanları boşsa doldur (POS müşteri ekranı açmasın)
    if (!mapped.City || mapped.City === '-') mapped.City = String(party.il || party.City || 'Istanbul');
    if (!mapped.District || mapped.District === '-') {
      mapped.District = String(party.ilce || party.District || 'Merkez');
    }
    if (!mapped.Neighborhood) mapped.Neighborhood = 'Merkez';
    if (!mapped.Address) mapped.Address = String(party.Address || mapped.Country || 'Türkiye');
  }
  return mapped;
}

/**
 * Gerçek mükellef varsa onu gönder.
 * Yoksa Nihai Tüketici (11111111111) — POS ad/soyad sormasın, e-arşiv nihai kessin.
 */
function resolvePavoCustomerParty(fis) {
  const mapped = mapPanelCustomerParty(
    parsePavoCustomerParty(fis && (fis.CustomerParty || fis.customer_party))
  );
  if (mapped && hasRealPavoCustomerParty(mapped)) return mapped;
  return { ...PAVO_NIHAI_TUKETICI_PARTY };
}

function _roundMoney(v) {
  return Math.round((parseFloat(v) || 0) * 100) / 100;
}

/** Yalnızca AddedSaleItems / items satır toplamı (total_price fallback yok). */
function sumPavoFisItemsOnly(fis) {
  const items = Array.isArray(fis && fis.items) ? fis.items : [];
  let sum = 0;
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const v = parseFloat(
      it.TotalPriceAmount ?? it.GrossPriceAmount ?? it.total ?? it.tutar ?? it.amount ?? 0
    );
    if (Number.isFinite(v) && v > 0) sum += v;
  }
  return _roundMoney(sum);
}

/**
 * UI / IPC hint + fis → parçalı/avans fişi.
 * PHP tam sepet + payments gönderse bile POS'a giden tutar UI tahsilatı olur.
 */
function normalizePavoPartialSaleFis(fis, ui) {
  if (!fis || typeof fis !== 'object') return fis;
  ui = ui && typeof ui === 'object' ? ui : {};

  const tip = String(ui.odeme_tipi || fis.odeme_yontemi || '').toLowerCase();
  const mod = String(ui.odeme_modu || fis.panel_odeme_modu || '').toLowerCase();
  const prior = _roundMoney(ui.onceki_tahsilat != null ? ui.onceki_tahsilat : fis.pavo_prior_paid);
  const forceAdvance = ui.force_advance === true || ui.force_advance === 1 || ui.force_advance === '1';
  const isSecili = mod === 'secili' || fis.pavo_kalem_retail === true;
  const itemGross = sumPavoFisItemsOnly(fis);
  const disc = okcDocumentDiscountTl(fis);
  const itemNet = itemGross > 0.009 ? Math.max(0, Math.round((itemGross - disc) * 100) / 100) : 0;
  const taggedCollect = _roundMoney(fis.pavo_collect_amount);
  const uiTutar = _roundMoney(ui.tutar != null ? ui.tutar : ui.collect);

  // Parçalı: yalnız UI nakit+kart (PHP fis.kart_tutar=910 gibi stale alanları YUTMA)
  let nakit = 0;
  let kart = 0;
  const uiHasSplit =
    (ui.nakit_tutar != null && _roundMoney(ui.nakit_tutar) > 0.009) ||
    (ui.kart_tutar != null && _roundMoney(ui.kart_tutar) > 0.009);
  if (uiHasSplit) {
    nakit = _roundMoney(ui.nakit_tutar);
    kart = _roundMoney(ui.kart_tutar);
  } else if (tip === 'parcali' || tip === 'partial' || fis.pavo_parcali_odeme === true) {
    nakit = _roundMoney(fis.nakit_tutar || fis.pavo_collect_cash_amount);
    kart = _roundMoney(fis.kart_tutar || fis.pavo_collect_card_amount);
  }

  // Öncelik: UI tutar → pavo_collect_amount → nakit+kart → payments
  // ASLA fis.kart_tutar tek başına collect olmasın (son 1₺ → 910₺ kart bug'ı).
  let collect = 0;
  if (uiTutar > 0.009) collect = uiTutar;
  else if (taggedCollect > 0.009) collect = taggedCollect;
  else if (nakit > 0.009 || kart > 0.009) collect = _roundMoney(nakit + kart);
  else if (Array.isArray(fis.payments)) {
    let ps = 0;
    for (const p of fis.payments) {
      const a = parseFloat(p && (p.Amount ?? p.amount));
      if (Number.isFinite(a) && a > 0) ps += a;
    }
    collect = _roundMoney(ps);
  }

  // Müşteri: gerçek mükellef veya Nihai/Tüketici/11111111111 (12k form ile aynı)
  fis.CustomerParty = resolvePavoCustomerParty(fis) || { ...PAVO_NIHAI_TUKETICI_PARTY };
  if (!fis.customer_party) {
    const p = fis.CustomerParty;
    fis.customer_party = JSON.stringify({
      mukellef_tipi: 'gercek',
      tc: p.TaxNumber || '11111111111',
      ad: p.FirstName || 'Nihai',
      soyad: p.FamilyName || 'Tüketici',
      il: p.City || 'Istanbul',
      ilce: p.District || 'Merkez',
    });
  }

  if (!(collect > 0.009)) return fis;
  fis.pavo_collect_amount = collect;
  fis.pavo_prior_paid = prior;

  // Önceki avans / kısmi tahsil / zaten avans flow → her zaman StartAdvanceSale
  const alreadyAdvance =
    String(fis.pavo_flow || fis.pavo_sale_flow || '').toLowerCase() === 'advance_sale' ||
    String(fis.pavo_flow || '').toLowerCase() === 'advance';
  const needAdvance =
    !isSecili &&
    (forceAdvance ||
      prior > 0.009 ||
      alreadyAdvance ||
      (itemNet > 0.009 && collect + 0.05 < itemNet));

  const isSplit =
    (nakit > 0.009 && kart > 0.009) ||
    tip === 'parcali' ||
    tip === 'partial' ||
    fis.pavo_parcali_odeme === true;

  if (isSplit && nakit > 0.009 && kart > 0.009) {
    // Split tutarları collect ile uyuşmuyorsa oranla (UI tutar öncelikli)
    let useNakit = nakit;
    let useKart = kart;
    const splitSum = _roundMoney(nakit + kart);
    if (Math.abs(splitSum - collect) > 0.05 && splitSum > 0.009) {
      const ratio = collect / splitSum;
      useNakit = _roundMoney(nakit * ratio);
      useKart = _roundMoney(collect - useNakit);
    }
    fis.odeme_yontemi = 'parcali';
    fis.pavo_parcali_odeme = true;
    fis.force_card = false;
    fis.nakit_tutar = useNakit;
    fis.kart_tutar = useKart;
    fis.pavo_collect_cash_amount = useNakit;
    fis.pavo_collect_card_amount = useKart;
    fis.payments = [
      applyPavoCurrencyFields({ Mediator: 1, Amount: useNakit }, String(fis.currency_code || 'TRY')),
      applyPavoCurrencyFields({ Mediator: 2, Amount: useKart }, String(fis.currency_code || 'TRY')),
    ];
    if (needAdvance) {
      fis.pavo_flow = 'advance_sale';
      fis.pavo_sale_flow = 'advance_sale';
      fis.sale_reason = String(fis.sale_reason || '').trim() || 'Avans Odeme';
      fis.pavo_parcali_tam_kapanis = false;
      fis.items = [];
      fis.external_payments = [];
      fis.total_price = collect;
      fis.gross_price = collect;
      fis.TotalPrice = collect;
      fis.GrossPrice = collect;
      delete fis.main_document_type;
      delete fis.pavo_method;
    } else {
      fis.pavo_flow = 'split_sale';
      fis.pavo_sale_flow = 'split_sale';
      fis.pavo_method = 'StartSaleWithItems';
      fis.pavo_parcali_tam_kapanis = true;
      fis.gross_price = itemGross > 0.009 ? itemGross : collect;
      fis.GrossPrice = fis.gross_price;
      fis.total_price = disc > 0.009 ? collect : fis.gross_price;
      fis.TotalPrice = fis.total_price;
    }
    return fis;
  }

  if (needAdvance) {
    const isCard =
      tip === 'kredi_karti' || tip === 'kart' || tip === 'card' || fis.force_card === true;
    fis.pavo_flow = 'advance_sale';
    fis.pavo_sale_flow = 'advance_sale';
    fis.sale_reason = String(fis.sale_reason || '').trim() || 'Avans Odeme';
    fis.items = [];
    fis.external_payments = [];
    fis.pavo_parcali_tam_kapanis = false;
    fis.total_price = collect;
    fis.gross_price = collect;
    fis.TotalPrice = collect;
    fis.GrossPrice = collect;
    // Stale PHP alanlarını temizle — AddPayment/StartAdvance 910 çekmesin
    fis.nakit_tutar = isCard ? 0 : collect;
    fis.kart_tutar = isCard ? collect : 0;
    fis.pavo_collect_cash_amount = isCard ? 0 : collect;
    fis.pavo_collect_card_amount = isCard ? collect : 0;
    delete fis.main_document_type;
    delete fis.pavo_method;
    if (isCard) {
      fis.odeme_yontemi = 'kredi_karti';
      fis.force_card = true;
      fis.payments = [
        applyPavoCurrencyFields({ Mediator: 2, Amount: collect }, String(fis.currency_code || 'TRY')),
      ];
    } else {
      fis.odeme_yontemi = 'nakit';
      fis.force_card = false;
      fis.payments = [
        applyPavoCurrencyFields({ Mediator: 1, Amount: collect }, String(fis.currency_code || 'TRY')),
      ];
    }
    return fis;
  }

  // Tam kapanış (tek aracı): payments UI tutarına çek
  const isCardFull =
    tip === 'kredi_karti' || tip === 'kart' || tip === 'card' || fis.force_card === true;
  fis.nakit_tutar = isCardFull ? 0 : collect;
  fis.kart_tutar = isCardFull ? collect : 0;
  if (Array.isArray(fis.payments) && fis.payments.length) {
    const paySum = fis.payments.reduce((s, p) => s + (parseFloat(p && p.Amount) || 0), 0);
    if (Math.abs(_roundMoney(paySum) - collect) > 0.05) {
      fis.payments = [
        applyPavoCurrencyFields(
          { Mediator: isCardFull ? 2 : 1, Amount: collect },
          String(fis.currency_code || 'TRY')
        ),
      ];
    }
  }
  return fis;
}

/** Satir yoksa tek kalem fallback (AddedSaleItems zorunlu). */
function ensureAddedSaleItems(items, gross, taxGroupCode, unitCode, label = 'Restoran Satisi') {
  const list = Array.isArray(items) ? items : [];
  if (list.length > 0) return list;
  const amount = Math.round(parseFloat(gross || 0) * 100) / 100;
  if (amount <= 0) return [];
  return normalizeAddedSaleItems(
    [
      {
        Name: label,
        ItemQuantity: 1,
        UnitPriceAmount: amount,
        GrossPriceAmount: amount,
        TotalPriceAmount: amount,
      },
    ],
    taxGroupCode,
    unitCode
  );
}

/** @param {Record<string, unknown>} fis */
function buildPavoReceiptInformation(fis) {
  const notes = Array.isArray(fis.footer_notes) ? fis.footer_notes.filter(Boolean) : [];
  const receipt = {
    ReceiptImageEnabled: false,
    ReceiptJsonEnabled: false,
    ReceiptTextEnabled: false,
    ReceiptWidth: String(fis.receipt_width || '58mm'),
    PrintCustomerReceipt: fis.print_customer_receipt !== false,
    PrintCustomerReceiptCopy: fis.print_customer_receipt_copy === true,
    PrintMerchantReceipt: fis.print_merchant_receipt !== false,
  };
  if (notes.length) {
    receipt.FooterNotes = notes.slice(0, 8);
  }
  return receipt;
}

/** @param {Record<string, unknown>} fis */
function pavoSaleReason(fis) {
  const custom = String(fis.sale_reason || '').trim();
  if (custom) return custom.slice(0, 120);
  const masa = String(fis.masa_adi || '').trim();
  if (masa) return `Restoran Satisi - ${masa}`.slice(0, 120);
  return 'GaziMenu Restoran Satisi';
}

/** @param {Record<string, unknown>} data */
/**
 * GetSaleResult / CheckPendingSale — satis POS'ta hala isleniyor (pavodocs 130 ongoingSale).
 * NOT: ErrorCode 1 (saleNotFound) burada DEGIL — iptal/silinmis satis "bekliyor" sanilmasin.
 * @param {Record<string, unknown>|null|undefined} err
 */
function isPavoSaleResultPendingError(err) {
  if (!err || typeof err !== 'object' || !err.HasError) return false;
  const code = parseInt(err.ErrorCode, 10);
  // 130 ongoingSale — satis islenirken GetSaleResult kilitli
  // 90 receiptPrintingProcess — slip yazilirken sorgu/yeni odeme engeli
  if (code === PAVO_ERROR_ONGOING_SALE || code === PAVO_ERROR_RECEIPT_PRINTING) return true;
  const msg = String(err.Message || err.message || '').toLowerCase();
  if (msg.includes('devam etmektedir') || msg.includes('devam ediyor')) return true;
  if (msg.includes('yazdir') || msg.includes('printing') || msg.includes('fiş') || msg.includes('fis')) {
    return true;
  }
  const name = String(err.ErrorName || err.errorName || '').toLowerCase();
  return (
    name === 'ongoingsale' ||
    name.includes('ongoing') ||
    name.includes('receiptprinting') ||
    name.includes('printing')
  );
}

/** GetSaleResult ErrorCode 1 — satis bulunamadi (iptal sonrasi tipik). */
function isPavoSaleNotFoundError(err) {
  if (!err || typeof err !== 'object' || !err.HasError) return false;
  const code = parseInt(err.ErrorCode, 10);
  if (code === PAVO_ERROR_SALE_NOT_FOUND) return true;
  const name = String(err.ErrorName || err.errorName || '').toLowerCase();
  return name === 'salenotfound' || name.includes('notfound') || name.includes('not_found');
}

function extractSaleNumberFromResponse(data) {
  if (!data || typeof data !== 'object') return '';
  const d = data.Data;
  if (d && typeof d === 'object' && d.SaleNumber) return String(d.SaleNumber).trim();
  if (data.SaleNumber) return String(data.SaleNumber).trim();
  return '';
}

module.exports = {
  REFERER_APP,
  REFERER_VERSION,
  PAVO_ERROR_SALE_NOT_FOUND,
  PAVO_ERROR_ONGOING_SALE,
  PAVO_ERROR_SEQUENCE,
  PAVO_ERROR_TX_HANDLE,
  PAVO_ERROR_RECEIPT_PRINTING,
  PAVO_UNIT_CODE_ADET,
  PAVO_TAX_GROUP_DEFAULT,
  PAVO_SALE_STATUS_SUSPENDED,
  PAVO_SALE_STATUS_UNCOMPLETED,
  isPavoSaleResultPendingError,
  isPavoSaleNotFoundError,
  isPavoSuspendedSale,
  evaluatePavoSalePaymentState,
  pavoRemainingPaymentAmount,
  pavoMainDocumentType,
  applyPavoDocumentTypeFields,
  pavoForceRetailDocumentType,
  buildPavoSaleCore,
  applyPavoDocumentDiscount,
  ensureAddedSaleItems,
  nowIso,
  pavoPaymentHintIsCard,
  normalizePavoPayments,
  normalizeAddedSaleItems,
  buildPavoReceiptInformation,
  pavoSaleReason,
  extractSaleNumberFromResponse,
  pavoExchangeRate,
  applyPavoCurrencyFields,
  resolvePavoCustomerParty,
  PAVO_NIHAI_TUKETICI_PARTY,
  sumPavoFisItemsOnly,
  normalizePavoPartialSaleFis,
};
