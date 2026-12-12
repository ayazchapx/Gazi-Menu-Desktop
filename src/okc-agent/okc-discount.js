'use strict';

/** Fiş üzerindeki belge iskontosu (TL). Açık alan yoksa kalem-ödeme farkını kullanma. */
function okcDocumentDiscountTl(fis) {
  if (!fis || typeof fis !== 'object') return 0;
  const keys = ['indirim', 'discount_amount', 'iskonto', 'document_discount'];
  for (let i = 0; i < keys.length; i++) {
    const v = Number(fis[keys[i]]);
    if (Number.isFinite(v) && v > 0.009) return Math.round(v * 100) / 100;
  }
  const lists = [fis.AddedAdjustments, fis.added_adjustments, fis.adjustments, fis.Adjustments];
  for (let i = 0; i < lists.length; i++) {
    const arr = lists[i];
    if (!Array.isArray(arr) || !arr.length) continue;
    let sum = 0;
    for (let j = 0; j < arr.length; j++) {
      const row = arr[j];
      if (!row || typeof row !== 'object') continue;
      const typ = parseInt(row.Type != null ? row.Type : row.type, 10) || 1;
      if (typ !== 1) continue;
      const amt = Number(row.Amount != null ? row.Amount : row.amount);
      if (Number.isFinite(amt) && amt > 0) sum += amt;
    }
    if (sum > 0.009) return Math.round(sum * 100) / 100;
  }
  return 0;
}

function okcPavoAddedAdjustments(amountTl) {
  const amt = Math.round(Number(amountTl) * 100) / 100;
  if (!(amt > 0.009)) return [];
  return [
    {
      Type: 1,
      Amount: amt,
      Percentage: 0,
      Note: 'İNDİRİM',
    },
  ];
}

function okcDiscountCoversGap(itemSum, collect, discountTl) {
  const items = Math.round(Number(itemSum) * 100) / 100;
  const pay = Math.round(Number(collect) * 100) / 100;
  const disc = Math.round(Number(discountTl) * 100) / 100;
  if (!(items > 0.009) || !(pay > 0.009)) return false;
  if (!(disc > 0.009)) return false;
  return Math.abs(items - disc - pay) <= 0.05;
}

module.exports = {
  okcDocumentDiscountTl,
  okcPavoAddedAdjustments,
  okcDiscountCoversGap,
};
