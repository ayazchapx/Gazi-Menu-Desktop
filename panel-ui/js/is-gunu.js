/**
 * İş günü — gün başlangıcı / gün sonu (panel is-gunu-islem.php)
 */
(function (window) {
  'use strict';

  var CACHE_KEY = 'gm_is_gunu_v1';
  var cache = null;
  var inflight = null;

  function api() {
    return window.GmLocalApi;
  }

  function readLocal() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function writeLocal(data) {
    cache = data;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    } catch (e) {
      /* ignore */
    }
    try {
      window.dispatchEvent(new CustomEvent('gm-is-gunu-updated', { detail: data }));
    } catch (e2) {
      /* ignore */
    }
  }

  function normalize(res) {
    if (!res || typeof res !== 'object') {
      return { ok: false, acik: null, ayar: { zorunlu: true }, satis_izin: false };
    }
    return {
      ok: res.ok !== false && res.durum !== 'hata',
      acik: res.acik || null,
      kapali: res.kapali || null,
      ayar: res.ayar || { zorunlu: true },
      ozet: res.ozet || null,
      satis_izin:
        res.satis_izin != null
          ? !!res.satis_izin
          : !!(res.acik || !(res.ayar && res.ayar.zorunlu)),
      mesaj: res.mesaj || '',
      kod: res.kod || '',
      raw: res,
    };
  }

  function durum(force) {
    if (!force && cache) return Promise.resolve(cache);
    if (!force && inflight) return inflight;
    inflight = api()
      .postForm('/islem/is-gunu-islem.php', { islem: 'durum' }, { timeoutMs: 10000 })
      .then(function (res) {
        var n = normalize(res);
        if (n.ok) writeLocal(n);
        else {
          var loc = readLocal();
          if (loc) {
            cache = loc;
            return loc;
          }
        }
        return n;
      })
      .catch(function () {
        var loc = readLocal();
        if (loc) {
          cache = loc;
          return loc;
        }
        return {
          ok: false,
          acik: null,
          ayar: { zorunlu: false },
          satis_izin: true,
          mesaj: 'Bağlantı yok',
        };
      })
      .then(function (n) {
        inflight = null;
        return n;
      });
    return inflight;
  }

  function baslat(not, nakitAcilis) {
    return api()
      .postForm(
        '/islem/is-gunu-islem.php',
        {
          islem: 'baslat',
          not: not || '',
          nakit_acilis: nakitAcilis != null && nakitAcilis !== '' ? String(nakitAcilis) : '0',
        },
        { timeoutMs: 12000 }
      )
      .then(function (res) {
        var n = normalize(res);
        if (n.ok) writeLocal(n);
        return n;
      });
  }

  function bitir(opts) {
    opts = opts || {};
    return api()
      .postForm(
        '/islem/is-gunu-islem.php',
        {
          islem: 'bitir',
          not: opts.not || '',
          force: opts.force ? '1' : '0',
          nakit_sayilan: opts.nakit_sayilan != null ? String(opts.nakit_sayilan) : '',
          kart_sayilan: opts.kart_sayilan != null ? String(opts.kart_sayilan) : '',
        },
        { timeoutMs: 15000 }
      )
      .then(function (res) {
        var n = normalize(res);
        if (n.ok) {
          writeLocal({
            ok: true,
            acik: null,
            kapali: n.kapali,
            ayar: n.ayar,
            ozet: n.ozet,
            satis_izin: n.satis_izin,
          });
        }
        return n;
      });
  }

  function xRapor() {
    return api()
      .postForm('/islem/is-gunu-islem.php', { islem: 'x_rapor' }, { timeoutMs: 12000 })
      .then(function (res) {
        return res && typeof res === 'object' ? res : { ok: false };
      });
  }

  function kasaSayim(opts) {
    opts = opts || {};
    return api()
      .postForm(
        '/islem/is-gunu-islem.php',
        {
          islem: 'kasa_sayim',
          nakit_sayilan: opts.nakit_sayilan != null ? String(opts.nakit_sayilan) : '',
          kart_sayilan: opts.kart_sayilan != null ? String(opts.kart_sayilan) : '',
        },
        { timeoutMs: 12000 }
      )
      .then(function (res) {
        var n = normalize(res);
        if (n.ok) writeLocal(n);
        return n;
      });
  }

  function liste(limit) {
    return api()
      .postForm(
        '/islem/is-gunu-islem.php',
        { islem: 'liste', limit: limit || 14 },
        { timeoutMs: 12000 }
      )
      .then(function (res) {
        return res && res.ok !== false ? res : { ok: false, liste: [] };
      });
  }

  function ayarKaydet(zorunlu) {
    return api()
      .postForm(
        '/islem/is-gunu-islem.php',
        { islem: 'ayar_kaydet', zorunlu: zorunlu ? '1' : '0' },
        { timeoutMs: 10000 }
      )
      .then(function (res) {
        var n = normalize(Object.assign({}, cache || {}, res, { acik: (cache && cache.acik) || null }));
        if (res && res.ok !== false) {
          n.ayar = res.ayar || { zorunlu: !!zorunlu };
          n.satis_izin = n.acik ? true : !n.ayar.zorunlu;
          writeLocal(n);
        }
        return n;
      });
  }

  /**
   * Satışa izin yoksa uyarı + isteğe bağlı yönlendirme.
   * @returns {Promise<boolean>}
   */
  function ensureOpenForSale(opts) {
    opts = opts || {};
    return durum(!!opts.force).then(function (d) {
      if (d.satis_izin) return true;
      var msg =
        'İş günü başlatılmamış. Önce Gün Başlangıcı yapın; aksi halde adisyonlar doğru güne yazılmaz.';
      if (window.Swal) {
        return window.Swal.fire({
          title: 'Gün başlangıcı gerekli',
          text: msg,
          icon: 'warning',
          showCancelButton: true,
          confirmButtonText: 'Gün başlangıcına git',
          cancelButtonText: 'Vazgeç',
          confirmButtonColor: '#4f46e5',
        }).then(function (r) {
          if (r && r.isConfirmed && window.GmRouter) {
            window.GmRouter.navigate('/is-gunu');
          }
          return false;
        });
      }
      if (window.GmNotify) window.GmNotify.toast(msg, 'warning');
      if (opts.navigate !== false && window.GmRouter) window.GmRouter.navigate('/is-gunu');
      return false;
    });
  }

  function labelShort(d) {
    d = d || cache || readLocal();
    if (!d) return 'İş günü';
    if (d.acik && d.acik.baslangic_at) {
      var t = String(d.acik.baslangic_at).replace('T', ' ').slice(11, 16);
      return 'Gün açık · ' + t;
    }
    if (d.ayar && d.ayar.zorunlu) return 'Gün kapalı';
    return 'İş günü';
  }

  var gunSonuPromptOpen = false;

  function parseBaslangicMs(acik) {
    if (!acik || !acik.baslangic_at) return 0;
    var raw = String(acik.baslangic_at).replace('T', ' ');
    var t = Date.parse(raw.replace(/-/g, '/'));
    if (!t) t = Date.parse(raw);
    return t || 0;
  }

  function snoozeKey(id) {
    return 'gm_ig_24h_snooze_' + String(id || '');
  }

  function isSnoozed(id) {
    try {
      var until = parseInt(sessionStorage.getItem(snoozeKey(id)) || '0', 10);
      return until > Date.now();
    } catch (e) {
      return false;
    }
  }

  function snooze(id, ms) {
    try {
      sessionStorage.setItem(snoozeKey(id), String(Date.now() + (ms || 30 * 60 * 1000)));
    } catch (e) {
      /* ignore */
    }
  }

  function toastIg(msg, icon) {
    if (window.GmNotify && window.GmNotify.toast) window.GmNotify.toast(msg, icon || 'info');
  }

  function showGunSonuOzet(n) {
    if (!window.Swal || !n || !n.ozet) return;
    var od = (n.ozet && n.ozet.odeme) || {};
    Swal.fire({
      title: 'Gün sonu özeti',
      html:
        '<div style="text-align:left;font-size:14px;line-height:1.6">' +
        '<div>Nakit: <b>₺' +
        String(od.nakit_fmt || '0,00') +
        '</b></div>' +
        '<div>Kart: <b>₺' +
        String(od.kart_fmt || '0,00') +
        '</b></div>' +
        '<div>Toplam: <b>₺' +
        String(od.toplam_fmt || '0,00') +
        '</b></div>' +
        '<div>Kapanan adisyon: <b>' +
        String(n.ozet.adisyon_kapanan || 0) +
        '</b></div></div>',
      icon: 'success',
      confirmButtonText: 'Tamam',
    });
  }

  function runBitirWithConfirm(opts) {
    opts = opts || {};
    return bitir({ not: opts.not || '24 saat doldu', force: !!opts.force }).then(function (n) {
      if (!n.ok && n.kod === 'acik_masa') {
        if (!window.Swal) {
          toastIg(n.mesaj || 'Açık masa var', 'warning');
          return n;
        }
        return window.Swal.fire({
          title: 'Açık masa var',
          text: n.mesaj || 'Yine de kapansın mı?',
          icon: 'warning',
          showCancelButton: true,
          confirmButtonText: 'Yine de gün sonu',
          cancelButtonText: 'Vazgeç',
          confirmButtonColor: '#b91c1c',
        }).then(function (r2) {
          if (r2.isConfirmed) return runBitirWithConfirm({ not: opts.not, force: true });
          return n;
        });
      }
      if (!n.ok) {
        toastIg(n.mesaj || 'Gün sonu yapılamadı', 'error');
        return n;
      }
      var top =
        n.ozet && n.ozet.odeme && n.ozet.odeme.toplam_fmt ? '₺' + n.ozet.odeme.toplam_fmt : '';
      toastIg('Gün sonu tamam' + (top ? ' · ' + top : ''), 'success');
      showGunSonuOzet(n);
      return n;
    });
  }

  function maybePromptGunSonu(opts) {
    opts = opts || {};
    if (gunSonuPromptOpen) return Promise.resolve(false);
    if (typeof document !== 'undefined' && document.hidden) return Promise.resolve(false);
    if (window.Swal && typeof window.Swal.isVisible === 'function' && window.Swal.isVisible()) {
      return Promise.resolve(false);
    }
    return durum(!!opts.force).then(function (d) {
      if (!d || !d.acik) return false;
      var start = parseBaslangicMs(d.acik);
      if (!start) return false;
      if (Date.now() - start < 24 * 60 * 60 * 1000) return false;
      var id = d.acik.id || d.acik.baslangic_at;
      if (isSnoozed(id)) return false;
      if (!window.Swal) {
        toastIg('Gün başından itibaren 24 saat geçti. Gün sonu yapılmalı.', 'warning');
        return false;
      }
      gunSonuPromptOpen = true;
      return window.Swal.fire({
        title: 'Gün sonu',
        text: 'Gün başından itibaren 24 saat geçti. Gün sonu yapılsın mı?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Gün sonu yap',
        cancelButtonText: 'Şimdi değil',
        confirmButtonColor: '#b91c1c',
      })
        .then(function (r) {
          gunSonuPromptOpen = false;
          if (!r.isConfirmed) {
            snooze(id, 30 * 60 * 1000);
            return false;
          }
          return runBitirWithConfirm({ not: '24 saat doldu' }).then(function () {
            return true;
          });
        })
        .catch(function () {
          gunSonuPromptOpen = false;
          return false;
        });
    });
  }

  function startGunSonuWatch() {
    if (window._gmIg24hWatch) return;
    window._gmIg24hWatch = true;
    window.setTimeout(function () {
      maybePromptGunSonu({ source: 'boot' });
    }, 2500);
    window.setInterval(function () {
      maybePromptGunSonu({ source: 'interval' });
    }, 15 * 60 * 1000);
  }

  window.GmIsGunu = {
    durum: durum,
    baslat: baslat,
    bitir: bitir,
    xRapor: xRapor,
    kasaSayim: kasaSayim,
    liste: liste,
    ayarKaydet: ayarKaydet,
    ensureOpenForSale: ensureOpenForSale,
    labelShort: labelShort,
    maybePromptGunSonu: maybePromptGunSonu,
    startGunSonuWatch: startGunSonuWatch,
    getCached: function () {
      return cache || readLocal();
    },
  };
})(window);
