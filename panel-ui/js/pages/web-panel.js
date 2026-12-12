/**
 * #/web/:page — native POS yönlendirmesi. HTML panel / iframe gömülmez.
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-web-body';

  function goNative(path) {
    if (window.GmRouter) window.GmRouter.navigate(path, true);
    else window.location.replace('#' + path);
  }

  function mount(el, params, query) {
    var slug = String((params && params.page) || '')
      .replace(/\.php$/i, '')
      .replace(/^\/+/, '');
    query = query || {};
    var core = {
      'yazicilar-mutfak': '/yazicilar-mutfak',
      yazicilar: '/yazicilar',
      'fis-sablonlari': '/fis-sablonlari',
      fis_sablonlari: '/fis-sablonlari',
      'fis-tasarimci': '/fis-sablonlari',
    };
    if (core[slug]) {
      goNative(core[slug]);
      return;
    }
    if (window.GmProLight && typeof GmProLight.webNativePath === 'function') {
      var nativePath = GmProLight.webNativePath(slug, query);
      if (nativePath) {
        goNative(nativePath);
        return;
      }
    }
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.innerHTML =
      '<div class="gm-pro-web">' +
      '<header class="gm-pro-ay-header"><div class="gm-pro-ay-header-left">' +
      '<button type="button" class="gm-pro-ay-back" data-gm-web-back title="Geri"><i class="fas fa-chevron-left"></i></button>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'POS' }) : '') +
      '</div></div></header>' +
      '<div class="gm-pro-page-body p-8"><p class="font-black text-lg text-slate-800">Bu ekran native POS’ta.</p>' +
      '<p class="text-sm text-slate-500 mt-2">HTML panel gömülmez. Dashboard’dan ilgili karta gidin.</p>' +
      '<a href="#/dashboard" class="inline-block mt-6 px-5 py-3 rounded-2xl bg-indigo-600 text-white font-black text-sm">Ana sayfa</a></div></div>';
    var back = el.querySelector('[data-gm-web-back]');
    if (back) {
      back.addEventListener('click', function (e) {
        e.preventDefault();
        goNative('/dashboard');
      });
    }
  }

  function unmount() {
    document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.webPanel = {
    name: 'web-panel',
    path: '/web/:page',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
