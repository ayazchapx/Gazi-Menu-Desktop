/**
 * Ağır / seyrek kullanılan sayfa + vendor script'lerini açılıştan sonra yükler.
 * Soğuk açılışta POS (dashboard/masalar) parse maliyetini düşürür.
 * masa-detay kilit idle + unlock'ta ısıtılır — ilk masa tıklamasında parse olmasın.
 */
(function (window, document) {
  'use strict';

  var CORE_DONE = true;
  var loading = null;
  var loaded = false;

  /** İlk ekranda gerekmeyen script'ler — sırayla (bağımlılık: quill/cropper → ürün sayfaları) */
  var DEFERRED = [
    'js/vendor/leaflet/leaflet.js',
    'js/pages/ayarlar.js',
    'js/vendor/chart.umd.min.js',
    'js/vendor/quill/quill.min.js',
    'js/vendor/cropperjs/cropper.min.js',
    'js/vendor/urun-quill-helper.js',
    'js/pages/raporlar.js',
    'js/pages/gecmis-adisyonlar.js',
    'js/pages/gm-pro-light.js',
    'js/pages/urun-galeri.js',
    'js/pages/platform-eslestir.js',
    'js/pages/urunler.js',
    'js/pages/urun-varyasyon.js',
    'js/pages/urun-recete.js',
    'js/pages/toplu-stok.js',
    'js/pages/toplu-urun-aktar.js',
    'js/pages/menu-ceviri.js',
    'js/pages/urun-gorsel-pro.js',
    'js/pages/normal-varyasyonlar.js',
    'js/pages/menu-alerjen-ayar.js',
    'js/pages/kategoriler.js',
    'js/pages/nargileler.js',
    'js/pages/nargile-siparisler.js',
    'js/pages/duyurular.js',
    'js/pages/slider.js',
    'js/pages/finans-giderler.js',
    'js/pages/personel-rapor.js',
    'js/pages/personel-mesai.js',
    'js/pages/pazarlama.js',
    'js/pages/ayar-gap.js',
    'js/pages/operasyon-gap.js',
    'js/pages/sosyal-ilan.js',
    'js/pages/kiosk-zincir.js',
    'js/pages/magaza.js',
    'js/pages/abonelik.js',
    'js/pages/okc-paket.js',
    'js/pages/gorev-sms.js',
    'js/pages/wiki-app.js',
    'js/pages/analiz-diger.js',
  ];

  var AYARLAR_BUNDLE = ['js/vendor/leaflet/leaflet.js', 'js/pages/ayarlar.js'];
  var ayarlarReady = false;
  var MASA_DETAY_SRC = 'js/pages/masa-detay.js';
  var masaDetayReady = false;
  var masaDetayLoading = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      if (document.querySelector('script[src="' + src.replace(/"/g, '') + '"]')) {
        resolve(src);
        return;
      }
      var s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () {
        resolve(src);
      };
      s.onerror = function () {
        reject(new Error('script load fail: ' + src));
      };
      document.head.appendChild(s);
    });
  }

  function loadCss(href) {
    if (document.querySelector('link[data-gm-lazy="' + href + '"]')) return;
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    l.setAttribute('data-gm-lazy', href);
    document.head.appendChild(l);
  }

  async function loadScriptList(list) {
    for (var i = 0; i < list.length; i++) {
      try {
        await loadScript(list[i]);
      } catch (eOne) {
        console.warn('[GmLazy]', eOne && eOne.message ? eOne.message : eOne);
      }
      if (i > 0 && i % 4 === 0) {
        await new Promise(function (r) {
          window.setTimeout(r, 0);
        });
      }
    }
  }

  function ensureMasaDetay() {
    if (
      masaDetayReady ||
      (window.GmPages && window.GmPages.masaDetay && typeof window.GmPages.masaDetay.mount === 'function')
    ) {
      masaDetayReady = true;
      return Promise.resolve(true);
    }
    if (masaDetayLoading) return masaDetayLoading;
    masaDetayLoading = loadScript(MASA_DETAY_SRC)
      .then(function () {
        masaDetayReady = true;
        if (typeof window.GmRegisterDeferredRoutes === 'function') {
          try {
            window.GmRegisterDeferredRoutes();
          } catch (eReg) {
            /* ignore */
          }
        }
        return true;
      })
      .finally(function () {
        masaDetayLoading = null;
      });
    return masaDetayLoading;
  }

  function ensureAyarlar() {
    if (ayarlarReady || (window.GmPages && window.GmPages.ayarlar)) {
      ayarlarReady = true;
      return Promise.resolve(true);
    }
    loadCss('css/vendor/leaflet/leaflet.css');
    return loadScriptList(AYARLAR_BUNDLE).then(function () {
      ayarlarReady = true;
      return true;
    });
  }

  function ensureForPage(key) {
    if (key === 'ayarlar') {
      return ensureAyarlar();
    }
    if (key === 'masaDetay' || key === 'masa-detay') {
      return ensureMasaDetay();
    }
    return ensureDeferred();
  }

  function ensureDeferred() {
    if (loaded) return Promise.resolve(true);
    if (loading) return loading;
    loading = (async function () {
      try {
        loadCss('css/vendor/leaflet/leaflet.css');
        loadCss('css/vendor/quill/quill.snow.css');
        loadCss('css/vendor/cropperjs/cropper.min.css');
        await loadScriptList(DEFERRED);
        loaded = true;
        ayarlarReady = true;
        try {
          window.dispatchEvent(new CustomEvent('gm-lazy-pages-ready'));
        } catch (eEv) {
          /* ignore */
        }
        return true;
      } finally {
        loading = null;
      }
    })();
    return loading;
  }

  var WARM_AFTER_UNLOCK_MS = 18000;

  function lockOverlayOpen() {
    if (document.documentElement.classList.contains('gm-personel-lock-active')) return true;
    var ov = document.querySelector('.gm-personel-lock-overlay');
    return !!(ov && ov.classList.contains('open'));
  }

  function idleWarmMasaDetay() {
    function run() {
      ensureMasaDetay().catch(function () {});
    }
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(function () {
        run();
      }, { timeout: 2200 });
    } else {
      window.setTimeout(run, 450);
    }
  }

  /** Kilit boyandıktan sonra ısıt; PIN sonrası hemen öncelik — ilk masa tıklamasında parse yok. */
  function scheduleMasaDetayWarm() {
    var lockIdleStarted = false;
    function warmWhileLockOpen() {
      if (lockIdleStarted) return;
      lockIdleStarted = true;
      window.setTimeout(idleWarmMasaDetay, 200);
    }
    document.addEventListener('gm-personel-lock-users-ready', function () {
      if (lockOverlayOpen()) warmWhileLockOpen();
    });
    document.addEventListener('gm-personel-lock-closed', function () {
      ensureMasaDetay().catch(function () {});
    });
    window.setTimeout(function () {
      if (lockOverlayOpen()) return;
      ensureMasaDetay().catch(function () {});
    }, 1000);
    window.setTimeout(function () {
      if (lockOverlayOpen() && !lockIdleStarted) warmWhileLockOpen();
    }, 4000);
  }

  /** Kilit / POS ilk saniyelerinde Chart-Quill-Leaflet-Ayarlar çekme. Kilit kapandıktan 18 sn sonra ısıt. */
  function scheduleIdleLoad() {
    var kicked = false;
    function kick() {
      if (kicked) return;
      if (lockOverlayOpen()) return;
      kicked = true;
      ensureDeferred().catch(function () {});
    }
    document.addEventListener('gm-personel-lock-closed', function () {
      window.setTimeout(kick, WARM_AFTER_UNLOCK_MS);
    });
    window.setTimeout(function () {
      if (!lockOverlayOpen()) kick();
    }, WARM_AFTER_UNLOCK_MS);
    scheduleMasaDetayWarm();
  }

  /**
   * Lazy route stub: sayfa henüz yoksa yükle, sonra gerçek mount'a devret.
   * getKey: window.GmPages üzerindeki alan adı (örn. 'urunler')
   */
  function lazyPage(name, path, getKey) {
    var activeUnmount = null;
    return {
      name: name,
      path: path,
      mount: function (el, params, query) {
        var key = typeof getKey === 'function' ? getKey() : getKey;
        var existing = window.GmPages && window.GmPages[key];
        if (existing && typeof existing.mount === 'function') {
          existing.mount(el, params, query);
          activeUnmount = existing.unmount || null;
          return;
        }
        el.innerHTML =
          '<div style="padding:2rem;color:#fff;font:600 15px/1.4 system-ui;opacity:.9">Sayfa yükleniyor…</div>';
        var cancelled = false;
        activeUnmount = function () {
          cancelled = true;
        };
        ensureForPage(key).then(function () {
          if (cancelled) return;
          if (typeof window.GmRegisterDeferredRoutes === 'function') {
            window.GmRegisterDeferredRoutes();
          }
          var page = window.GmPages && window.GmPages[key];
          if (page && typeof page.mount === 'function') {
            el.innerHTML = '';
            page.mount(el, params, query);
            activeUnmount = page.unmount || null;
          } else {
            el.innerHTML =
              '<div style="padding:2rem;color:#fff;font:600 15px/1.4 system-ui">' +
              '<p>Sayfa yüklenemedi.</p>' +
              '<p style="margin-top:12px"><a href="#/dashboard" style="color:#93c5fd">← Ana sayfa</a></p></div>';
          }
        });
      },
      unmount: function () {
        if (typeof activeUnmount === 'function') {
          try {
            activeUnmount();
          } catch (eU) {
            /* ignore */
          }
        }
        activeUnmount = null;
      },
    };
  }

  window.GmLazyPages = {
    ensure: ensureDeferred,
    ensureMasaDetay: ensureMasaDetay,
    scheduleIdleLoad: scheduleIdleLoad,
    lazyPage: lazyPage,
    isLoaded: function () {
      return loaded;
    },
    _core: CORE_DONE,
  };
})(window, document);
