/**
 * POS SPA global error boundary — 404 / 403 / 500 overlay.
 */
(function (window, document) {
  'use strict';

  var STYLE_ID = 'gm-err-boundary-css';
  var ROOT_ID = 'gm-err-boundary';
  var lastSig = '';

  var COPY = {
    403: {
      tag: 'Erişim yok',
      h1: 'Bu sayfaya izin yok',
      lead: 'Bu ekranı görme yetkiniz yok. Ana sayfaya dönebilir veya yöneticiyle konuşabilirsiniz.',
    },
    404: {
      tag: 'Sayfa bulunamadı',
      h1: 'Bu sayfa yok veya taşınmış',
      lead: 'Adres hatalı olabilir. Ana sayfadan devam edin.',
    },
    500: {
      tag: 'Beklenmeyen hata',
      h1: 'Bir şeyler ters gitti',
      lead: 'Ekran yüklenirken bir hata oluştu. Yenileyin; sürerse kaydı bize iletin.',
    },
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent =
      '#' +
      ROOT_ID +
      '{position:fixed;inset:0;z-index:999999;background:linear-gradient(135deg,#0f172a 0%,#1e3a5f 60%,#2d4a6f 100%);color:#fff;overflow:auto;font-family:Inter,system-ui,sans-serif}' +
      '#' +
      ROOT_ID +
      ' .gm-eb-inner{max-width:720px;margin:8vh auto;padding:28px 24px}' +
      '#' +
      ROOT_ID +
      ' .gm-eb-tag{display:inline-block;font-size:11px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#6996ff;margin-bottom:10px}' +
      '#' +
      ROOT_ID +
      ' .gm-eb-code{font-size:clamp(64px,12vw,120px);font-weight:800;line-height:.9;letter-spacing:-.04em;color:#6996ff;margin:4px 0 12px}' +
      '#' +
      ROOT_ID +
      ' h1{font-size:clamp(22px,3vw,32px);font-weight:800;margin:0 0 10px;line-height:1.25}' +
      '#' +
      ROOT_ID +
      ' p{margin:0;font-size:15px;line-height:1.65;opacity:.9;max-width:560px}' +
      '#' +
      ROOT_ID +
      ' .gm-eb-detail{margin-top:14px;font-size:12px;opacity:.55;word-break:break-word}' +
      '#' +
      ROOT_ID +
      ' .gm-eb-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:28px}' +
      '#' +
      ROOT_ID +
      ' .gm-eb-btn{display:inline-flex;align-items:center;gap:8px;padding:11px 20px;border-radius:999px;font-weight:700;font-size:14px;border:0;cursor:pointer;text-decoration:none}' +
      '#' +
      ROOT_ID +
      ' .gm-eb-btn--pri{background:#4f7ce7;color:#fff}' +
      '#' +
      ROOT_ID +
      ' .gm-eb-btn--ghost{background:transparent;color:#fff;border:2px solid rgba(255,255,255,.4)}';
    document.head.appendChild(st);
  }

  function hide() {
    var el = document.getElementById(ROOT_ID);
    if (el) el.remove();
    lastSig = '';
  }

  function show(opts) {
    opts = opts || {};
    var code = parseInt(opts.code, 10) || 500;
    if (code !== 403 && code !== 404) code = 500;
    var copy = COPY[code] || COPY[500];
    var detail = String(opts.detail || '').slice(0, 240);
    var sig = code + '|' + detail;
    if (sig === lastSig && document.getElementById(ROOT_ID)) return;
    lastSig = sig;
    ensureStyle();
    hide();
    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.setAttribute('role', 'alert');
    var home = opts.homeHash || '#/dashboard';
    root.innerHTML =
      '<div class="gm-eb-inner">' +
      '<span class="gm-eb-tag">' +
      esc(copy.tag) +
      '</span>' +
      '<div class="gm-eb-code" aria-hidden="true">' +
      code +
      '</div>' +
      '<h1>' +
      esc(copy.h1) +
      '</h1>' +
      '<p>' +
      esc(opts.lead || copy.lead) +
      '</p>' +
      (detail ? '<p class="gm-eb-detail">' + esc(detail) + '</p>' : '') +
      '<div class="gm-eb-actions">' +
      '<a class="gm-eb-btn gm-eb-btn--pri" href="' +
      esc(home) +
      '">Ana sayfa</a>' +
      '<button type="button" class="gm-eb-btn gm-eb-btn--ghost" data-gm-eb="reload">Yenile</button>' +
      '<button type="button" class="gm-eb-btn gm-eb-btn--ghost" data-gm-eb="close">Kapat</button>' +
      '</div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) {
      var t = e.target.closest('[data-gm-eb]');
      if (!t) return;
      var act = t.getAttribute('data-gm-eb');
      if (act === 'reload') {
        location.reload();
        return;
      }
      if (act === 'close') hide();
    });
  }

  window.addEventListener(
    'error',
    function (ev) {
      if (!ev) return;
      if (ev.target && ev.target !== window && ev.target.tagName) return;
      show({ code: 500, detail: (ev.message || 'Beklenmeyen hata').slice(0, 240) });
    },
    true
  );
  window.addEventListener('unhandledrejection', function (ev) {
    var r = ev && ev.reason;
    var name = r && r.name ? String(r.name) : '';
    if (name === 'AbortError' || name === 'CancelledError') return;
    var msg = r && r.message ? r.message : String(r || 'Promise hatası');
    show({ code: 500, detail: msg.slice(0, 240) });
  });

  window.GmErrorBoundary = { show: show, hide: hide };
})(window, document);
