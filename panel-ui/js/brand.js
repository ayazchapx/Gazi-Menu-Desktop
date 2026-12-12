/**
 * Program üst bar — gazimenü wordmark (beyaz).
 */
(function (window) {
  'use strict';

  var REMOTE = 'https://gazimenu.com.tr/img/logo_1779149970.png?v=1779149970';

  function localSrc() {
    try {
      return new URL('img/gazimenu-logo.png', window.location.href).href;
    } catch (e) {
      return 'img/gazimenu-logo.png';
    }
  }

  function escAttr(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;');
  }

  /**
   * @param {{pos?:boolean, subtitle?:string, className?:string}=} opts
   */
  function html(opts) {
    opts = opts || {};
    var cls = 'gm-brand' + (opts.className ? ' ' + opts.className : '');
    var pos = opts.pos
      ? '<span class="gm-brand-pos kd-pro-pos' +
        (opts.posClass ? ' ' + opts.posClass : '') +
        '">Pos</span>'
      : '';
    var sub = opts.subtitle
      ? '<span class="gm-brand-sub kd-pro-subtitle' +
        (opts.subClass ? ' ' + opts.subClass : '') +
        '">' +
        escAttr(opts.subtitle) +
        '</span>'
      : '';
    var loc = escAttr(localSrc());
    return (
      '<span class="' +
      cls +
      '">' +
      '<img class="gm-brand-logo" src="' +
      escAttr(REMOTE) +
      '" alt="gazimenü" decoding="async" onerror="this.onerror=null;this.src=\'' +
      loc.replace(/'/g, "\\'") +
      '\'">' +
      pos +
      sub +
      '</span>'
    );
  }

  window.GmBrand = {
    REMOTE: REMOTE,
    localSrc: localSrc,
    html: html,
  };
})(window);
