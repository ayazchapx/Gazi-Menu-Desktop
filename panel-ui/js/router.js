/**
 * Hash router — #/route / #/masa/:id
 */
(function (window) {
  'use strict';

  var routes = [];
  var current = null;
  var appEl = null;

  function parseHashParts(hash) {
    var h = String(hash || '').replace(/^#/, '');
    if (!h || h === '/') return { path: '/dashboard', query: {} };
    if (h.charAt(0) !== '/') h = '/' + h;
    var query = {};
    var q = h.indexOf('?');
    if (q >= 0) {
      var qs = h.slice(q + 1);
      h = h.slice(0, q);
      qs.split('&').forEach(function (pair) {
        if (!pair) return;
        var i = pair.indexOf('=');
        var k = decodeURIComponent((i >= 0 ? pair.slice(0, i) : pair).replace(/\+/g, ' '));
        var v =
          i >= 0 ? decodeURIComponent((pair.slice(i + 1) || '').replace(/\+/g, ' ')) : '';
        if (k) query[k] = v;
      });
    }
    return { path: h.replace(/\/+$/, '') || '/dashboard', query: query };
  }

  function normalizeHash(hash) {
    return parseHashParts(hash).path;
  }

  function compile(pattern) {
    var keys = [];
    var reStr =
      '^' +
      pattern.replace(/:([a-zA-Z_]+)/g, function (_, key) {
        keys.push(key);
        return '([^/]+)';
      }) +
      '$';
    return { re: new RegExp(reStr), keys: keys };
  }

  function matchRoute(path) {
    for (var i = 0; i < routes.length; i++) {
      var r = routes[i];
      if (!r._compiled) r._compiled = compile(r.path);
      var m = path.match(r._compiled.re);
      if (!m) continue;
      var params = {};
      r._compiled.keys.forEach(function (k, idx) {
        params[k] = decodeURIComponent(m[idx + 1]);
      });
      return { route: r, params: params };
    }
    return null;
  }

  function lockedRenewalAllowed(path) {
    var p = String(path || '').split('?')[0];
    if (p.charAt(0) !== '/') p = '/' + p;
    return (
      p === '/dashboard' ||
      p === '/paket' ||
      p === '/paketler' ||
      p === '/teklifler' ||
      p === '/ayarlar'
    );
  }

  function navigate(path, replace) {
    if (window.GmPaketKilit && window.GmPaketKilit.isLocked()) {
      var rawPath = String(path || '').replace(/^#/, '');
      if (rawPath.charAt(0) !== '/') rawPath = '/' + rawPath;
      if (!lockedRenewalAllowed(rawPath)) {
        path = '/dashboard';
        replace = true;
      }
    }
    var raw = String(path || '').replace(/^#/, '');
    if (!raw || raw === '/') raw = '/dashboard';
    if (raw.charAt(0) !== '/') raw = '/' + raw;
    // Query korunur: #/masalar?mode=rezerve
    var next = '#' + raw;
    if (replace) {
      if (window.location.hash !== next) {
        window.location.replace(next);
      } else {
        dispatch();
      }
    } else if (window.location.hash !== next) {
      window.location.hash = raw;
    } else {
      dispatch();
    }
  }

  function unmount() {
    if (current && typeof current.route.unmount === 'function') {
      try {
        current.route.unmount();
      } catch (e) {}
    }
    current = null;
    if (appEl) appEl.innerHTML = '';
  }

  function dispatch() {
    if (window.GmErrorBoundary && typeof window.GmErrorBoundary.hide === 'function') {
      try {
        window.GmErrorBoundary.hide();
      } catch (eHide) {}
    }
    var parts = parseHashParts(window.location.hash);
    var path = parts.path;
    var query = parts.query || {};
    if (window.GmPaketKilit && window.GmPaketKilit.isLocked() && !lockedRenewalAllowed(path)) {
      navigate('/dashboard', true);
      return;
    }
    if (window.GmAccess && typeof window.GmAccess.canRoute === 'function' && !window.GmAccess.canRoute(path)) {
      if (path !== '/dashboard') {
        navigate('/dashboard', true);
        return;
      }
    }
    var hit = matchRoute(path);
    if (!hit) {
      if (window.GmErrorBoundary && typeof window.GmErrorBoundary.show === 'function') {
        window.GmErrorBoundary.show({ code: 404 });
        return;
      }
      if (path !== '/dashboard') {
        navigate('/dashboard', true);
      }
      return;
    }
    hit.query = query;
    // Aynı route + aynı params/query → yeniden mount etme (hızlı hash spam)
    if (
      current &&
      current.route === hit.route &&
      JSON.stringify(current.params || {}) === JSON.stringify(hit.params || {}) &&
      JSON.stringify(current.query || {}) === JSON.stringify(hit.query || {})
    ) {
      return;
    }
    unmount();
    current = hit;
    document.body.setAttribute('data-gm-route', hit.route.name || path);
    try {
      if (typeof hit.route.mount === 'function') {
        hit.route.mount(appEl, hit.params || {}, hit.query || {});
      }
    } catch (err) {
      console.error('[GmRouter] mount hata:', path, err);
      current = null;
      if (window.GmErrorBoundary && typeof window.GmErrorBoundary.show === 'function') {
        window.GmErrorBoundary.show({
          code: 500,
          detail: String((err && err.message) || err || ''),
        });
      } else if (appEl) {
        appEl.innerHTML =
          '<div style="padding:2rem;color:#fff;font:700 15px/1.45 system-ui">' +
          '<p>Sayfa açılamadı.</p>' +
          '<p style="margin-top:16px"><a href="#/dashboard" style="color:#93c5fd">← Ana sayfa</a></p></div>';
      }
      return;
    }
    if (typeof window.GmSpaOnRoute === 'function') {
      try {
        window.GmSpaOnRoute(hit.route.name || path, hit.params || {});
      } catch (e2) {}
    }
  }

  function register(route) {
    if (!route || !route.path) return;
    for (var i = 0; i < routes.length; i++) {
      if (routes[i].path === route.path) return;
    }
    routes.push(route);
  }

  function start(el) {
    appEl = el;
    window.addEventListener('hashchange', dispatch);
    if (!window.location.hash || window.location.hash === '#') {
      navigate('/dashboard', true);
    } else {
      dispatch();
    }
  }

  window.GmRouter = {
    register: register,
    navigate: navigate,
    start: start,
    current: function () {
      return current;
    },
  };
})(window);
