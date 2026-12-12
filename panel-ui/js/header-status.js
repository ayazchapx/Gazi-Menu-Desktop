/**
 * Üst bar Internet / Server / LAN — dashboard ile aynı markup.
 */
(function (window, document) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function readId(id, fallback) {
    var el = document.getElementById(id);
    if (!el) return fallback;
    var t = String(el.textContent || '').trim();
    return t || fallback;
  }

  function lanToneClass() {
    var wrap = document.getElementById('kd-lan-status');
    if (!wrap) return '';
    if (wrap.classList.contains('is-on')) return ' is-on';
    if (wrap.classList.contains('is-off')) return ' is-off';
    return '';
  }

  /**
   * @param {{net?:string, server?:string, lan?:string}=} opts
   */
  function html(opts) {
    opts = opts || {};
    var net = opts.net != null ? opts.net : readId('kd-net-lbl', 'ONLINE');
    var srv = opts.server != null ? opts.server : readId('kd-status', 'ONLINE');
    var lan = opts.lan != null ? opts.lan : readId('kd-lan-lbl', '…');
    return (
      '<div class="kd-pro-status gm-hdr-status">' +
      '<i class="fas fa-wifi"></i>' +
      '<span>Internet<small class="gm-hdr-net-lbl">' +
      esc(net) +
      '</small></span></div>' +
      '<div class="kd-pro-status gm-hdr-status">' +
      '<i class="fas fa-server"></i>' +
      '<span>Server<small class="gm-hdr-srv-lbl">' +
      esc(srv) +
      '</small></span></div>' +
      '<div class="kd-pro-status kd-pro-status--lan gm-hdr-lan-status' +
      lanToneClass() +
      '" title="LAN hub">' +
      '<i class="fas fa-network-wired" aria-hidden="true"></i>' +
      '<span>LAN<small class="gm-hdr-lan-lbl">' +
      esc(lan) +
      '</small></span></div>'
    );
  }

  function setByClass(cls, text) {
    var t = text == null ? '' : String(text);
    var nodes = document.querySelectorAll('.' + cls);
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = t;
  }

  function setNet(text) {
    setByClass('gm-hdr-net-lbl', text);
    var el = document.getElementById('kd-net-lbl');
    if (el) el.textContent = text == null ? '' : String(text);
  }

  function setServer(text) {
    setByClass('gm-hdr-srv-lbl', text);
    var el = document.getElementById('kd-status');
    if (el) el.textContent = text == null ? '' : String(text);
  }

  function setLan(text, on) {
    setByClass('gm-hdr-lan-lbl', text);
    var el = document.getElementById('kd-lan-lbl');
    if (el) el.textContent = text == null ? '' : String(text);
    var wraps = document.querySelectorAll('#kd-lan-status, .gm-hdr-lan-status');
    for (var i = 0; i < wraps.length; i++) {
      wraps[i].classList.toggle('is-on', !!on);
      wraps[i].classList.toggle('is-off', !on);
    }
  }

  /** Dashboard değerlerini sayfa etiketlerine kopyala (mount sonrası). */
  function hydrate() {
    setByClass('gm-hdr-net-lbl', readId('kd-net-lbl', 'ONLINE'));
    setByClass('gm-hdr-srv-lbl', readId('kd-status', 'ONLINE'));
    setByClass('gm-hdr-lan-lbl', readId('kd-lan-lbl', '…'));
    var wrap = document.getElementById('kd-lan-status');
    var on = !!(wrap && wrap.classList.contains('is-on'));
    var lanWraps = document.querySelectorAll('.gm-hdr-lan-status');
    for (var i = 0; i < lanWraps.length; i++) {
      lanWraps[i].classList.toggle('is-on', on);
      lanWraps[i].classList.toggle('is-off', !on);
      if (wrap && wrap.title) lanWraps[i].title = wrap.title;
    }
  }

  window.GmHeaderStatus = {
    html: html,
    hydrate: hydrate,
    setNet: setNet,
    setServer: setServer,
    setLan: setLan,
  };
})(window, document);
