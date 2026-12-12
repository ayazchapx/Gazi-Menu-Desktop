/**
 * HTML kaçış — innerHTML birleştirmelerinde sunucu/API metnini ham basma.
 * CSP script’i keser; yine de etiket enjeksiyonu arayüzü bozabilir.
 */
(function (window) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  window.GmEsc = esc;
})(window);
