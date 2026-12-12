/**
 * Diğer Pro sayfalar — Pro chrome (gm-pro-ay-*) + sayfa body class + liste API
 */
(function (window) {
  'use strict';

  var activeBodyClass = '';

  function api() {
    return window.GmLocalApi;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtTl(n) {
    var x = Number(n) || 0;
    try {
      return x.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    } catch (e) {
      return String(Math.round(x));
    }
  }

  function userName() {
    var el = document.getElementById('kd-user-name');
    if (!el) return 'Personel';
    return (el.childNodes[0] && el.childNodes[0].textContent) || el.textContent.replace(/Değiştir/g, '').trim() || 'Personel';
  }

  function clearBodyClass() {
    if (activeBodyClass) {
      document.body.classList.remove(activeBodyClass);
      activeBodyClass = '';
    }
  }

  function setBodyClass(cls) {
    clearBodyClass();
    if (cls) {
      document.body.classList.add(cls);
      activeBodyClass = cls;
    }
  }

  function proChrome(subtitle) {
    return (
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: subtitle }) : '') + '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProAyTime">--:--</div>' +
      '</div></header>'
    );
  }

  function tickAyTime() {
    var el = document.getElementById('gmProAyTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function shell(el, opts) {
    opts = opts || {};
    document.body.classList.add('gm-route-fullscreen');
    setBodyClass(opts.bodyClass || '');
    el.innerHTML =
      '<div class="' +
      esc(opts.wrapClass || 'gm-pro-page') +
      '">' +
      proChrome(opts.subtitle || '') +
      '<div class="gm-pro-page-body">' +
      (opts.bodyHtml || '') +
      '</div></div>';
    tickAyTime();
    if (!window.__gmProAyTimer) {
      window.__gmProAyTimer = window.setInterval(tickAyTime, 1000);
    }
  }

  function listFromBoot(el, opts, picker) {
    shell(el, {
      subtitle: opts.subtitle,
      bodyClass: opts.bodyClass,
      wrapClass: opts.wrapClass,
      bodyHtml: '<div class="gm-ms-loading" style="padding:2rem;color:#fff;font-weight:600">Yükleniyor…</div>',
    });
    api()
      .fetchBootstrap()
      .then(function (boot) {
        if (boot && boot.csrf) api().setCsrf(boot.csrf);
        var html = picker(boot || {});
        el.querySelector('.gm-pro-page-body').innerHTML = html;
      })
      .catch(function () {
        el.querySelector('.gm-pro-page-body').innerHTML =
          '<p class="gm-pg-empty" style="color:#fff;padding:2rem">Veri alınamadı</p>';
      });
  }

  function pageSelf(el) {
    var mid = Number(window.GM_SELF_SERVIS_MASA_ID || 0);
    if (mid > 0) {
      window.GmRouter.navigate('/masa/' + mid);
      return;
    }
    shell(el, {
      subtitle: 'SELF SERVİS',
      bodyClass: 'gm-pro-self-servis-ayar-body',
      wrapClass: 'gm-pro-page',
      bodyHtml:
        '<p style="color:#fff;padding:1.5rem">Self servis masası tanımlı değil. Ayarlardan kasa masası seçin.</p>' +
        '<a class="gm-pg-cta" href="#/ayarlar">Ayarlar</a>',
    });
  }

  function pageStok(el) {
    window.GmRouter.navigate('/toplu-stok', true);
  }

  function pageSimple(el, title, text, bodyClass, wrapClass) {
    shell(el, {
      subtitle: title,
      bodyClass: bodyClass || 'gm-pro-ayarlar-body',
      wrapClass: wrapClass || 'gm-pro-ayarlar',
      bodyHtml: '<p style="color:#fff;padding:2rem;line-height:1.5">' + esc(text) + '</p>',
    });
  }

  function wrapMount(fn) {
    return function (el, params) {
      clearBodyClass();
      fn(el, params);
    };
  }

  var DEFS = [
    { name: 'self-servis', path: '/self-servis', mount: wrapMount(pageSelf) },
    { name: 'stok', path: '/stok', mount: wrapMount(pageStok) },
  ];

  window.GmPages = window.GmPages || {};
  window.GmPages.genericDefs = DEFS;
  window.GmPages.clearGenericBodyClass = clearBodyClass;
})(window);
