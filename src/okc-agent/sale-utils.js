'use strict';

const { okcDocumentDiscountTl, okcDiscountCoversGap } = require('./okc-discount');

function normalizeItems(fis) {
  const raw = Array.isArray(fis.items) ? fis.items : [];
  const mapped = raw.map((it) => {
    if (!it || typeof it !== 'object') {
      return { name: 'Urun', quantity: 1, unit_price: 0, total: 0, dept_id: 1 };
    }
    if (it.Name) {
      return {
        name: String(it.Name || ''),
        quantity: Math.max(1, parseInt(it.ItemQuantity, 10) || 1),
        unit_price: Number(it.UnitPriceAmount || 0),
        total: Number(it.TotalPriceAmount || it.GrossPriceAmount || 0),
        dept_id: parseInt(it.DepartmentId, 10) || 1,
      };
    }
    const qty = Math.max(
      1,
      parseInt(it.quantity != null ? it.quantity : it.adet != null ? it.adet : it.qty, 10) || 1
    );
    let unitPrice = Number(
      it.unit_price != null
        ? it.unit_price
        : it.birim_fiyat != null
          ? it.birim_fiyat
          : it.fiyat != null
            ? it.fiyat
            : it.price != null
              ? it.price
              : 0
    );
    const total = Number(it.total != null ? it.total : it.tutar != null ? it.tutar : 0);
    if (!(unitPrice > 0) && total > 0) {
      unitPrice = Math.round((total / qty) * 100) / 100;
    }
    return {
      name: String(it.name || it.urun_adi || it.ad || 'Urun'),
      quantity: qty,
      unit_price: unitPrice,
      total: total || unitPrice * qty,
      dept_id: parseInt(it.dept_id, 10) || 1,
    };
  });
  if (mapped.length) return mapped;
  // Panel bazen items bos, sadece total_price gonderir
  const fallback = Number(fis.total_price || fis.gross_price || fis.tutar || fis.amount || 0);
  if (fallback > 0.009) {
    return [
      {
        name: String(fis.masa_adi || fis.title || fis.order_no || 'Adisyon').slice(0, 64),
        quantity: 1,
        unit_price: fallback,
        total: fallback,
        dept_id: 1,
      },
    ];
  }
  return mapped;
}

function normalizePayments(fis) {
  const raw = Array.isArray(fis.payments) ? fis.payments : [];
  return raw.map((p) => {
    if (p.PaymentAmount !== undefined) {
      const typeId = parseInt(p.PaymentTypeId, 10) || 1;
      return {
        method: typeId === 2 ? 'kart' : 'nakit',
        amount: Number(p.PaymentAmount || 0),
        payment_type_id: typeId,
        payment_mediator_id: parseInt(p.PaymentMediatorId, 10) || typeId,
        description: String(p.description || p.Description || ''),
        prepaid: !!(p.prepaid || p.Prepaid),
      };
    }
    return {
      method: String(p.method || 'nakit'),
      amount: Number(p.amount || 0),
      payment_type_id: parseInt(p.payment_type_id, 10) || (p.method === 'kart' ? 2 : 1),
      payment_mediator_id: parseInt(p.payment_mediator_id, 10) || (p.method === 'kart' ? 2 : 1),
      description: String(p.description || ''),
      prepaid: !!(p.prepaid),
    };
  });
}

function toHuginSale(fis, cihaz) {
  const dept = parseInt(cihaz.department_id, 10) || 1;
  const items = normalizeItems(fis);
  const disc = okcDocumentDiscountTl(fis);
  return {
    FiscalItems: items.map((it, idx) => ({
      Id: idx + 1,
      Quantity: it.quantity,
      Price: it.unit_price,
      Name: it.name,
      Barcode: null,
      DeptId: it.dept_id || dept,
      Status: 1,
    })),
    Adjustments:
      disc > 0.009
        ? [{ Type: 1, Amount: disc, Description: 'İNDİRİM' }]
        : [],
    Payments: normalizePayments(fis).map((p) => ({
      Type: p.method === 'kart' ? 2 : 1,
      Amount: p.amount,
    })),
    FooterNotes: Array.isArray(fis.footer_notes) ? fis.footer_notes : [],
    EndOfReceipts: [{ CloseReceiptFlag: true, BarcodeFlag: false, Barcode: null }],
  };
}

/** Token Wire taxPercent zaten ×100 (1000=%10). vat_ratio panelde düz % (10). */
function normalizeBekoTaxPercent(raw, opts) {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) return 1000;
  const fromFiscal = !!(opts && opts.fromFiscal);
  // Fiscal/cihazdan gelen değerler zaten Token biriminde
  if (fromFiscal || n > 100) return n;
  return Math.round(n * 100);
}

/**
 * tokenbeko: item.taxPercent + sectionNo fiscal section'dan gelir.
 * KISIM1 taxPercent=0 → asla seçme.
 * status=0 kısımlar sektörde kapalı → "Sektör kodunuza uygun olmayan KDV" hatası.
 */
function resolveBekoSectionTax(cihaz, fiscalInfo) {
  const wantTax = normalizeBekoTaxPercent(cihaz && (cihaz.vat_ratio || cihaz.tax_percent));
  const preferSection = Math.max(1, parseInt(cihaz && cihaz.department_id, 10) || 1);
  const sections =
    fiscalInfo && Array.isArray(fiscalInfo.sections) ? fiscalInfo.sections : [];

  const taxOf = (s) => parseInt(s && s.taxPercent, 10) || 0;
  const statusOf = (s) => {
    if (s == null || s.status === undefined || s.status === null || s.status === '') return 1;
    return parseInt(s.status, 10);
  };
  // status:1 = sektörde açık; status:0 = kapalı (cihaz reddeder)
  let usable = sections.filter((s) => s && taxOf(s) > 0 && statusOf(s) !== 0);
  if (!usable.length) {
    usable = sections.filter((s) => s && taxOf(s) > 0);
  }

  let matched = usable.find((s) => parseInt(s.sectionNo, 10) === preferSection);
  if (!matched) {
    matched = usable.find((s) => taxOf(s) === wantTax);
  }
  if (!matched) {
    // Yaygın TR: %10 (1000) yoksa aktif %20 (2000) / %1 (100)
    matched =
      usable.find((s) => taxOf(s) === 1000) ||
      usable.find((s) => taxOf(s) === 2000) ||
      usable.find((s) => taxOf(s) === 100) ||
      usable.slice().sort((a, b) => Math.abs(taxOf(a) - wantTax) - Math.abs(taxOf(b) - wantTax))[0];
  }

  if (matched) {
    return {
      sectionNo: Math.max(1, parseInt(matched.sectionNo, 10) || preferSection),
      taxPercent: taxOf(matched) > 0 ? taxOf(matched) : wantTax,
    };
  }

  return { sectionNo: preferSection > 1 ? preferSection : 6, taxPercent: wantTax === 1000 ? 2000 : wantTax };
}

function bekoBasketId(fis) {
  const raw = String((fis && fis.basket_id) || '').trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw)) {
    return raw;
  }
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `gm-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function bekoPaymentItems(payments, forceKart, forceNakit, opts) {
  const prepaid = !!(opts && opts.prepaid);
  return payments.map((p) => {
    const m = String(p.method || '').toLowerCase();
    const typeId = parseInt(p.payment_type_id, 10) || 0;
    let isKart;
    if (forceNakit) isKart = false;
    else if (forceKart) isKart = true;
    else {
      isKart =
        m.indexOf('kart') >= 0 ||
        m === 'card' ||
        m === 'credit' ||
        typeId === 3 ||
        // Pavo/panel: PaymentTypeId 2 = kart (Beko Cloud type 3'e map)
        typeId === 2;
    }
    const amtTl = Number(p.amount) || 0;
    const descCustom = String(p.description || '').trim();
    const desc =
      descCustom ||
      (isKart
        ? prepaid
          ? `KREDI KARTI ${amtTl.toFixed(2)} TL`
          : 'KREDI KARTI'
        : prepaid
          ? `NAKIT ${amtTl.toFixed(2)} TL`
          : 'NAKIT');
    // Token: 8 = PAYMENT_ODEMESIZ — avanslarda tahsil edilmis; urun fisinde tekrar cekim yok
    if (prepaid || p.prepaid) {
      return {
        description: desc,
        amount: Math.max(1, Math.round(amtTl * 100)),
        type: 8,
      };
    }
    return {
      description: desc,
      amount: Math.max(1, Math.round(amtTl * 100)),
      type: isKart ? 3 : 1,
    };
  });
}

function toBekoBasket(fis, cihaz, fiscalInfo) {
  const resolved = resolveBekoSectionTax(cihaz || {}, fiscalInfo || null);
  let payments = normalizePayments(fis);
  // Panel: odeme_tipi (nakit|kredi_karti|parcali); eski alanlar da desteklenir
  const tipHint = String(
    fis.odeme_tipi ||
      fis.odeme_yontemi ||
      fis.payment_method ||
      fis.payment_type ||
      ''
  ).toLowerCase();
  const isParcali = tipHint === 'parcali' || tipHint.indexOf('parcal') >= 0;
  const forceKart =
    !isParcali &&
    (tipHint.indexOf('kart') >= 0 ||
      tipHint === 'card' ||
      tipHint === 'credit' ||
      tipHint === 'pos');
  const forceNakit =
    !isParcali &&
    !forceKart &&
    (tipHint === 'nakit' ||
      tipHint === 'cash' ||
      tipHint.indexOf('nakit') >= 0 ||
      tipHint === 'cash_payment');

  const docTypeRaw = parseInt(
    fis.beko_document_type != null
      ? fis.beko_document_type
      : fis.documentType != null
        ? fis.documentType
        : fis.document_type,
    10
  );
  const isAdvance =
    !!fis.beko_advance || docTypeRaw === 9000 || String(fis.pavo_flow || '').toLowerCase() === 'advance_sale';

  const basketID = bekoBasketId(fis);

  // Token Avans Bilgi Fişi (documentType 9000) — ürün yok; taxFreeAmount kuruş
  if (isAdvance) {
    let collectTl =
      Number(fis.tax_free_amount != null ? fis.tax_free_amount : fis.beko_tax_free_amount) || 0;
    if (!(collectTl > 0.009)) {
      collectTl = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
    }
    if (!(collectTl > 0.009)) {
      collectTl = Number(fis.total_price || fis.gross_price || fis.tutar || 0) || 0;
    }
    if (!payments.length && collectTl > 0.009) {
      payments = [{ method: forceKart ? 'kart' : 'nakit', amount: collectTl }];
    } else if (forceKart && payments.length) {
      const amt = payments.reduce((s, p) => s + Number(p.amount || 0), 0) || collectTl;
      payments = [{ method: 'kart', amount: amt }];
    } else if (forceNakit && payments.length) {
      const amt = payments.reduce((s, p) => s + Number(p.amount || 0), 0) || collectTl;
      payments = [{ method: 'nakit', amount: amt }];
    }
    const taxFree = Math.max(1, Math.round(collectTl * 100));
    const custName = String(
      fis.customer_name ||
        (fis.customerInfo && fis.customerInfo.name) ||
        'Nihai Tüketici'
    ).slice(0, 80);
    const taxId = String(
      fis.customer_tax_id ||
        (fis.customerInfo && (fis.customerInfo.taxID || fis.customerInfo.taxId)) ||
        '11111111111'
    ).replace(/\D/g, '').slice(0, 11) || '11111111111';

    return {
      basketID,
      createInvoice: false,
      documentType: 9000,
      isVoid: false,
      taxFreeAmount: taxFree,
      customerInfo: { name: custName, taxID: taxId },
      items: [],
      paymentItems: bekoPaymentItems(payments, forceKart, forceNakit, null),
    };
  }

  const isProductAfterAdvance =
    !!fis.beko_final_product_sale || !!fis.beko_payments_prepaid;
  const items = normalizeItems(fis);

  // Satir toplami (kuruş): Token price * qty (adet)
  let itemsTotalKurus = items.reduce((s, it) => {
    const price = Math.round(Number(it.unit_price) * 100);
    const qty = Math.max(1, Math.round(it.quantity));
    return s + price * qty;
  }, 0);
  let itemsTotalTl = itemsTotalKurus / 100;

  if (!payments.length && itemsTotalTl > 0) {
    payments = [
      {
        method: forceKart ? 'kart' : 'nakit',
        amount: itemsTotalTl,
      },
    ];
  }

  // Panel tipine gore paymentItems kesin: nakit=1, kart=3 (Pavo PaymentTypeId:2 kart sanilmasin)
  // parcali: coklu paymentItems korunur
  if (!isParcali && forceKart) {
    const amt =
      payments.reduce((s, p) => s + Number(p.amount || 0), 0) || itemsTotalTl;
    payments = [{ method: 'kart', amount: amt > 0 ? amt : itemsTotalTl }];
  } else if (!isParcali && forceNakit) {
    const amt =
      payments.reduce((s, p) => s + Number(p.amount || 0), 0) || itemsTotalTl;
    payments = [{ method: 'nakit', amount: amt > 0 ? amt : itemsTotalTl }];
  }

  let paySum = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const discTl = okcDocumentDiscountTl(fis);
  const discKurus = Math.max(0, Math.round(discTl * 100));
  const hasDocumentDiscount = discKurus > 0 && okcDiscountCoversGap(itemsTotalTl, paySum, discTl);

  const keepPaymentAmount =
    isProductAfterAdvance ||
    !!fis.beko_keep_payment_amount ||
    !!fis.beko_final_after_advance ||
    isParcali ||
    payments.length > 1 ||
    hasDocumentDiscount ||
    (paySum > 0.009 && itemsTotalTl > 0.009 && paySum + 0.05 < itemsTotalTl);

  // Odeme tutari satir toplamıyla birebir (kart uygulamaları tutarsızlığa düşer)
  // Kismi kapanis / avans sonrasi kalan: panel tutarini koru
  if (itemsTotalTl > 0.009 && payments.length === 1 && !keepPaymentAmount) {
    payments[0].amount = itemsTotalTl;
    paySum = itemsTotalTl;
  }

  // Token 1103: items === payments. Iskonto varsa menü fiyatını bölüştürme.
  // Avans sonrasi URUN fisi: odemeleri urun toplamına esitle (prepaid); kismi retail ölçekleme yapma.
  paySum = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const payKurus = Math.max(0, Math.round(paySum * 100));
  if (
    !isProductAfterAdvance &&
    !hasDocumentDiscount &&
    payKurus > 0 &&
    items.length &&
    itemsTotalKurus > payKurus + 5
  ) {
    const factor = payKurus / itemsTotalKurus;
    let allocated = 0;
    for (let i = 0; i < items.length; i++) {
      const qty = Math.max(1, Math.round(items[i].quantity));
      let lineKurus;
      if (i === items.length - 1) {
        lineKurus = Math.max(1, payKurus - allocated);
      } else {
        const rawLine =
          Math.round(Number(items[i].unit_price) * 100) * qty;
        lineKurus = Math.max(1, Math.round(rawLine * factor));
        allocated += lineKurus;
      }
      items[i].unit_price = lineKurus / (qty * 100);
      items[i].total = lineKurus / 100;
    }
    itemsTotalKurus = payKurus;
    itemsTotalTl = payKurus / 100;
  } else if (isProductAfterAdvance && itemsTotalKurus > 0 && payKurus > 0 && Math.abs(itemsTotalKurus - payKurus) > 1) {
    // Prepaid urun fisi: paymentItems toplamini items ile esitle (son satira fark)
    const diff = itemsTotalKurus - payKurus;
    if (payments.length) {
      const last = payments[payments.length - 1];
      last.amount = Math.round((Number(last.amount) * 100 + diff)) / 100;
      if (last.amount < 0.01) last.amount = 0.01;
    }
    paySum = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  } else if (
    !hasDocumentDiscount &&
    payKurus > 0 &&
    items.length &&
    Math.abs(itemsTotalKurus - payKurus) > 1 &&
    itemsTotalKurus <= payKurus + 5
  ) {
    // Küçük kuruş farkını son satıra yedir
    const diff = payKurus - itemsTotalKurus;
    const last = items[items.length - 1];
    const qty = Math.max(1, Math.round(last.quantity));
    const lastLine = Math.round(Number(last.unit_price) * 100) * qty + diff;
    last.unit_price = Math.max(1, lastLine) / (qty * 100);
    last.total = Math.max(1, lastLine) / 100;
    itemsTotalKurus = payKurus;
    itemsTotalTl = payKurus / 100;
  }

  const mappedItems = items.map((it) => ({
    name: String(it.name || 'Urun').slice(0, 64).normalize('NFC'),
    quantity: Math.max(1000, Math.round(it.quantity) * 1000),
    price: Math.round(Number(it.unit_price) * 100),
    sectionNo: resolved.sectionNo,
    taxPercent: resolved.taxPercent,
    vatID: parseInt((cihaz && cihaz.vat_id) || 0, 10) || 0,
    type: 0,
    // Token Cloud: UNECE birim kodu (C62=Adet). "Adet" metni 1013/10 hatasi verir.
    unit: String((cihaz && (cihaz.pavo_unit_code || cihaz.unit_code || cihaz.unit)) || 'C62')
      .trim()
      .toUpperCase() || 'C62',
    pluNo: 0,
  }));

  let paymentItems = bekoPaymentItems(payments, forceKart, forceNakit, {
    prepaid: isProductAfterAdvance,
  });
  // Token 1103: kalem − sepet iskontosu = ödeme. ODEMESIZ (type 8) ikinci ödeme planı açıp
  // kasada "Ödemesiz / Kredi kartı" seçtiriyordu; belge iskontosu `adjust` ile gider.
  const productKurus = mappedItems.reduce(
    (s, it) => s + it.price * Math.max(1, Math.round(it.quantity / 1000)),
    0
  );
  let dueKurus = productKurus;
  if (hasDocumentDiscount && discKurus > 0 && productKurus > discKurus) {
    dueKurus = productKurus - discKurus;
  }
  let payItemsKurus = paymentItems.reduce((s, p) => s + (parseInt(p.amount, 10) || 0), 0);
  if (dueKurus > 0 && paymentItems.length === 1 && payItemsKurus !== dueKurus) {
    paymentItems[0].amount = dueKurus;
    payItemsKurus = dueKurus;
  } else if (dueKurus > 0 && paymentItems.length > 1 && payItemsKurus !== dueKurus) {
    const diff = dueKurus - payItemsKurus;
    const last = paymentItems[paymentItems.length - 1];
    last.amount = Math.max(1, (parseInt(last.amount, 10) || 0) + diff);
    payItemsKurus = paymentItems.reduce((s, p) => s + (parseInt(p.amount, 10) || 0), 0);
  } else if (dueKurus <= 0 && productKurus > 0) {
    paymentItems = [
      {
        description: 'İNDİRİM',
        amount: productKurus,
        type: 8,
      },
    ];
    payItemsKurus = productKurus;
  }

  const out = {
    basketID,
    createInvoice: false,
    documentType: 0,
    isVoid: false,
    items: mappedItems,
    paymentItems,
  };
  if (hasDocumentDiscount && discKurus > 0 && productKurus > 0) {
    out.adjust = {
      description: 'İNDİRİM',
      discountOrSurcharge: 0,
      type: 0,
      value: Math.min(discKurus, productKurus),
    };
  }
  if (isProductAfterAdvance) {
    out.note = String(fis.note || 'Avans mahsubu · Nakit/Kart dokumu').slice(0, 120);
  }
  return out;
}

function toPaxSale(fis, cihaz) {
  const items = normalizeItems(fis);
  const payments = normalizePayments(fis);
  return {
    orderNo: String(fis.order_no || ''),
    serialNo: String(cihaz.serial_no || ''),
    items: items.map((it) => ({
      name: it.name,
      quantity: it.quantity,
      unitPrice: it.unit_price,
      departmentId: it.dept_id,
    })),
    payments: payments.map((p) => ({
      type: p.method === 'kart' ? 'card' : 'cash',
      amount: p.amount,
    })),
    footerNotes: Array.isArray(fis.footer_notes) ? fis.footer_notes : [],
  };
}

function toGmp3Sale(fis, cihaz) {
  const items = normalizeItems(fis);
  const payments = normalizePayments(fis);
  return {
    protocol: 'gmp3',
    orderNo: String(fis.order_no || ''),
    sicilNo: String(cihaz.sicil_no || ''),
    appNo: parseInt(cihaz.app_no, 10) || 1,
    total: Number(fis.total_price || fis.gross_price || 0),
    items: items.map((it) => ({
      name: it.name,
      qty: it.quantity,
      price: it.unit_price,
      total: it.total,
    })),
    payments: payments.map((p) => ({
      type: p.method === 'kart' ? 2 : 1,
      amount: p.amount,
    })),
  };
}

module.exports = {
  normalizeItems,
  normalizePayments,
  toHuginSale,
  toBekoBasket,
  normalizeBekoTaxPercent,
  resolveBekoSectionTax,
  toPaxSale,
  toGmp3Sale,
};
