'use strict';

/**
 * Profesyonel OKC / Pavo ödeme & iade overlay (bekleme / başarı / iptal).
 * SweetAlert2 üzerine customClass ile bağlanır; vazgeç butonu yoktur.
 */
(function (global) {
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function chipSvg() {
    return (
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<rect x="3" y="6" width="18" height="12" rx="2"/>' +
      '<path d="M3 10h18M7 6v4M17 6v4"/>' +
      '</svg>'
    );
  }

  function cashSvg() {
    return (
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<rect x="2" y="6" width="20" height="12" rx="2"/>' +
      '<circle cx="12" cy="12" r="2.5"/>' +
      '<path d="M6 10v4M18 10v4"/>' +
      '</svg>'
    );
  }

  function refundSvg() {
    return (
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M9 14L4 9l5-5"/>' +
      '<path d="M4 9h10.5a5.5 5.5 0 010 11H12"/>' +
      '</svg>'
    );
  }

  function isRefund(opts) {
    var m = String((opts && (opts.mode || opts.variant)) || '').toLowerCase();
    return m === 'refund' || m === 'iade' || m === 'void' || m === 'cancel_sale';
  }

  function isCash(opts) {
    var m = String((opts && (opts.mode || opts.variant)) || '').toLowerCase();
    if (m === 'cash' || m === 'nakit' || m === 'nakit_odeme' || m === 'refund_cash' || m === 'iade_nakit') {
      return true;
    }
    var pt = String((opts && (opts.payType || opts.odeme_yontemi || opts.odemeTipi)) || '').toLowerCase();
    return (
      pt === 'cash' ||
      pt === 'nakit' ||
      pt === 'nakit_odeme' ||
      pt === 'refund_cash' ||
      pt === 'iade_nakit'
    );
  }

  function isCardPay(opts) {
    var pt = String((opts && (opts.payType || opts.odeme_yontemi || opts.odemeTipi)) || '').toLowerCase();
    return (
      pt === 'kart' ||
      pt === 'card' ||
      pt === 'kredi_karti' ||
      pt === 'credit_card' ||
      pt === 'pos'
    );
  }

  function isPartial(opts) {
    var m = String((opts && (opts.mode || opts.variant || opts.payType)) || '').toLowerCase();
    return m === 'parcali' || m === 'partial' || m === 'split';
  }

  function refundTitle(opts, cash) {
    if (cash) return 'Nakit iadesi';
    if (isCardPay(opts)) return 'Kart iadesi';
    return 'Ödeme iadesi';
  }

  function waitingHtml(opts) {
    opts = opts || {};
    var refund = isRefund(opts);
    var cash = isCash(opts);
    var partial = !refund && !cash && isPartial(opts);
    var title =
      opts.title ||
      (refund
        ? refundTitle(opts, cash)
        : cash
          ? 'Nakit ödeme'
          : partial
            ? 'Parçalı ödeme'
            : 'Kart ödemesi');
    var sub =
      opts.sub ||
      (refund
        ? cash
          ? 'Cihazda nakit iadesi onaylanıyor'
          : 'Cihazda iade onaylanıyor'
        : cash
          ? 'Cihazda nakit işlemi onaylanıyor'
          : 'Ödeme cihazında onay bekleniyor');
    var amount = opts.amountHtml || '';
    var brand =
      opts.brand ||
      (refund
        ? cash
          ? 'Gazi Menü · Nakit İade'
          : 'Gazi Menü · İade'
        : cash
          ? 'Gazi Menü · Nakit'
          : 'Gazi Menü · POS');
    var modClass = refund
      ? ' gm-okc-pay--refund' + (cash ? ' gm-okc-pay--cash' : '')
      : cash
        ? ' gm-okc-pay--cash'
        : partial
          ? ' gm-okc-pay--partial'
          : '';
    var chipClass = refund
      ? ' gm-okc-pay__chip--refund' + (cash ? ' gm-okc-pay__chip--cash' : '')
      : cash
        ? ' gm-okc-pay__chip--cash'
        : '';
    var icon = refund && !cash ? refundSvg() : cash ? cashSvg() : chipSvg();
    return (
      '<div class="gm-okc-pay gm-okc-pay--wait' +
      modClass +
      '">' +
      '<div class="gm-okc-pay__brand">' +
      esc(brand) +
      '</div>' +
      '<div class="gm-okc-pay__orb">' +
      '<div class="gm-okc-pay__ring"></div>' +
      '<div class="gm-okc-pay__ring gm-okc-pay__ring--soft"></div>' +
      '<div class="gm-okc-pay__chip' +
      chipClass +
      '">' +
      icon +
      '</div>' +
      '</div>' +
      '<div class="gm-okc-pay__title">' +
      esc(title) +
      '</div>' +
      (amount ? '<div class="gm-okc-pay__amount">' + amount + '</div>' : '') +
      '<div class="gm-okc-pay__sub" id="gm-okc-pay-sub">' +
      esc(sub) +
      '</div>' +
      '<div class="gm-okc-pay__dots"><span></span><span></span><span></span></div>' +
      '</div>'
    );
  }

  function successHtml(opts) {
    opts = opts || {};
    var refund = isRefund(opts);
    var cash = isCash(opts);
    var title = opts.title || (refund ? 'İade tamamlandı' : 'Ödeme başarılı');
    var sub = opts.sub || (refund ? 'Tutar hesaba iade edildi' : 'İşlem tamamlandı');
    var amount = opts.amountHtml || '';
    var brand =
      opts.brand ||
      (refund
        ? cash
          ? 'Nakit iade onaylandı'
          : 'İade onaylandı'
        : cash
          ? 'Nakit onaylandı'
          : 'Onaylandı');
    var cards;
    if (refund || opts.hideCards) {
      cards =
        '<div class="gm-okc-pay__refund-badge' +
        (cash ? ' gm-okc-pay__refund-badge--cash' : '') +
        '">' +
        '<span class="gm-okc-pay__refund-badge-icon">' +
        (cash ? cashSvg() : refundSvg()) +
        '</span>' +
        '<span>' +
        refundTitle(opts, cash) +
        '</span></div>';
    } else if (cash) {
      cards =
        '<div class="gm-okc-pay__cash-badge">' +
        '<span class="gm-okc-pay__cash-badge-icon">' +
        cashSvg() +
        '</span>' +
        '<span>Nakit</span></div>';
    } else {
      cards =
        '<div class="gm-okc-pay__cards">' +
        '<div class="gm-okc-pay__card gm-okc-pay__card--visa">' +
        '<span class="gm-okc-visa">VISA</span><span class="gm-okc-pay__shine"></span>' +
        '</div>' +
        '<div class="gm-okc-pay__card gm-okc-pay__card--mc">' +
        '<span class="gm-okc-mc"><i></i><i></i></span><span class="gm-okc-pay__shine"></span>' +
        '</div>' +
        '</div>';
    }
    return (
      '<div class="gm-okc-pay gm-okc-pay--ok' +
      (refund ? ' gm-okc-pay--refund' : '') +
      (cash ? ' gm-okc-pay--cash' : '') +
      '">' +
      '<div class="gm-okc-pay__brand">' +
      esc(brand) +
      '</div>' +
      '<div class="gm-okc-pay__check">' +
      '<svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>' +
      '</div>' +
      '<div class="gm-okc-pay__title">' +
      esc(title) +
      '</div>' +
      (amount ? '<div class="gm-okc-pay__amount">' + amount + '</div>' : '') +
      cards +
      '<div class="gm-okc-pay__sub">' +
      esc(sub) +
      '</div>' +
      '</div>'
    );
  }

  function cancelHtml(opts) {
    opts = opts || {};
    var refund = isRefund(opts);
    var title = opts.title || (refund ? 'İade alınamadı' : 'Ödeme iptal edildi');
    var sub = opts.sub || (refund ? 'İşlem tamamlanamadı' : 'İşlem sonlandırıldı');
    var brand = opts.brand || (refund ? 'İade' : 'İptal');
    return (
      '<div class="gm-okc-pay gm-okc-pay--cancel' +
      (refund ? ' gm-okc-pay--refund' : '') +
      '">' +
      '<div class="gm-okc-pay__brand">' +
      esc(brand) +
      '</div>' +
      '<div class="gm-okc-pay__x">' +
      '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
      '</div>' +
      '<div class="gm-okc-pay__title">' +
      esc(title) +
      '</div>' +
      '<div class="gm-okc-pay__sub">' +
      esc(sub) +
      '</div>' +
      '</div>'
    );
  }

  function baseOpts(html) {
    return {
      html: html,
      title: '',
      icon: undefined,
      background: 'transparent',
      backdrop: true,
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      showCancelButton: false,
      showCloseButton: false,
      buttonsStyling: false,
      customClass: {
        container: 'gm-okc-pay-container',
        popup: 'gm-okc-pay-popup',
        htmlContainer: 'gm-okc-pay-html',
      },
    };
  }

  function showWaiting(opts) {
    if (!global.Swal) return Promise.resolve();
    return global.Swal.fire(baseOpts(waitingHtml(opts)));
  }

  function updateSub(text) {
    var el = global.document && global.document.getElementById('gm-okc-pay-sub');
    if (el) el.textContent = String(text || '');
  }

  function showSuccess(opts) {
    if (!global.Swal) return Promise.resolve();
    var o = baseOpts(successHtml(opts));
    o.timer = (opts && opts.timer) || 2400;
    o.showConfirmButton = false;
    return global.Swal.fire(o);
  }

  function showCancel(opts) {
    if (!global.Swal) return Promise.resolve();
    var o = baseOpts(cancelHtml(opts));
    o.timer = (opts && opts.timer) || 2200;
    o.showConfirmButton = false;
    return global.Swal.fire(o);
  }

  /** Teknik Pavo mesajlarını kısa, profesyonel metne çevir. */
  function friendlyWaitSub(raw) {
    var s = String(raw || '').trim();
    if (!s) return 'Ödeme cihazında onay bekleniyor';
    if (/iade|void|cancel.?sale|geri.?al/i.test(s)) return 'Cihazda iade onaylanıyor';
    if (/nakit|cash/i.test(s)) return 'Cihazda nakit işlemi onaylanıyor';
    if (/kart|card|okut/i.test(s)) return 'Kart okutma ekranı açık';
    if (/pairing|eşleş|esles/i.test(s)) return 'Cihaz eşleştirmesi bekleniyor';
    if (/iptal|vazgec|vazgeç|abandon/i.test(s)) return 'İşlem iptal ediliyor';
    if (/tamamla|cihazda|beklen/i.test(s)) return 'Ödeme cihazında onay bekleniyor';
    if (/gönder|gonder|POS/i.test(s)) return 'Ödeme cihazına iletildi';
    return 'Ödeme cihazında onay bekleniyor';
  }

  global.GmOkcPayUi = {
    showWaiting: showWaiting,
    updateSub: updateSub,
    showSuccess: showSuccess,
    showCancel: showCancel,
    friendlyWaitSub: friendlyWaitSub,
    waitingHtml: waitingHtml,
    successHtml: successHtml,
    cancelHtml: cancelHtml,
  };
})(typeof window !== 'undefined' ? window : globalThis);
