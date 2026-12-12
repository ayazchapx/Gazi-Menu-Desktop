/**
 * İş günü sayfası — gün başlangıcı / gün sonu
 */
(function (window) {
  'use strict';

  var BODY = 'gm-pro-isgunu-body';
  var state = {
    destroyed: false,
    data: null,
    liste: [],
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg, icon) {
    if (window.GmNotify) {
      window.GmNotify.toast(msg, icon || 'info');
      return;
    }
    if (window.Swal) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: icon === 'red' || icon === 'error' ? 'error' : icon || 'info',
        title: msg,
        showConfirmButton: false,
        timer: 2400,
      });
    }
  }

  function fmtDt(s) {
    if (!s) return '—';
    var t = String(s).replace('T', ' ');
    return t.slice(0, 16);
  }

  function userName() {
    var el = document.getElementById('kd-user-name');
    if (!el) return 'Personel';
    return (
      (el.childNodes[0] && el.childNodes[0].textContent) ||
      el.textContent.replace(/Değiştir/g, '').trim() ||
      'Personel'
    );
  }

  function ozetCards(ozet) {
    if (!ozet || !ozet.odeme) {
      return '<p class="gm-ig-muted">Özet henüz yok.</p>';
    }
    var o = ozet.odeme;
    var k = ozet.kasa || {};
    var kasaHtml = '';
    if (k && (k.beklenen_nakit != null || k.nakit_acilis != null)) {
      kasaHtml =
        '<div class="gm-ig-stat"><span>Kasa açılış nakit</span><strong>₺' +
        esc(k.nakit_acilis_fmt || '0,00') +
        '</strong></div>' +
        '<div class="gm-ig-stat"><span>Beklenen nakit</span><strong>₺' +
        esc(k.beklenen_nakit_fmt || '0,00') +
        '</strong></div>' +
        (k.nakit_sayilan_fmt
          ? '<div class="gm-ig-stat"><span>Sayılan nakit</span><strong>₺' +
            esc(k.nakit_sayilan_fmt) +
            '</strong></div>' +
            '<div class="gm-ig-stat"><span>Nakit fark</span><strong>₺' +
            esc(k.fark_nakit_fmt || '0,00') +
            '</strong></div>'
          : '') +
        (k.kart_sayilan_fmt
          ? '<div class="gm-ig-stat"><span>Sayılan kart</span><strong>₺' +
            esc(k.kart_sayilan_fmt) +
            '</strong></div>' +
            '<div class="gm-ig-stat"><span>Kart fark</span><strong>₺' +
            esc(k.fark_kart_fmt || '0,00') +
            '</strong></div>'
          : '');
    }
    return (
      '<div class="gm-ig-stats">' +
      '<div class="gm-ig-stat"><span>Toplam ciro</span><strong>₺' +
      esc(o.toplam_fmt || '0,00') +
      '</strong></div>' +
      '<div class="gm-ig-stat"><span>Nakit</span><strong>₺' +
      esc(o.nakit_fmt || '0,00') +
      '</strong></div>' +
      '<div class="gm-ig-stat"><span>Kart</span><strong>₺' +
      esc(o.kart_fmt || '0,00') +
      '</strong></div>' +
      '<div class="gm-ig-stat"><span>Diğer</span><strong>₺' +
      esc(o.diger_fmt || '0,00') +
      '</strong></div>' +
      '<div class="gm-ig-stat"><span>Ödeme adedi</span><strong>' +
      esc(o.adet || 0) +
      '</strong></div>' +
      '<div class="gm-ig-stat"><span>Kapanan adisyon</span><strong>' +
      esc(ozet.adisyon_kapanan || 0) +
      '</strong></div>' +
      '<div class="gm-ig-stat"><span>Açık masa</span><strong>' +
      esc(ozet.acik_masa || 0) +
      '</strong></div>' +
      kasaHtml +
      '</div>'
    );
  }

  function shell() {
    return (
      '<div class="gm-pro-isgunu" id="gm-ig-root">' +
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'İŞ GÜNÜ' }) : '') +
      '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>PERSONEL</small></span></button></div></header>' +
      '<main class="main-content gm-ig-main" id="gm-ig-main"><div class="gm-ig-loading">Yükleniyor…</div></main></div>'
    );
  }

  function render() {
    var main = document.getElementById('gm-ig-main');
    if (!main) return;
    var d = state.data || {};
    var acik = d.acik;
    var zorunlu = !!(d.ayar && d.ayar.zorunlu);

    var statusHtml = acik
      ? '<div class="gm-ig-banner is-open"><div><div class="gm-ig-banner-label"><i class="fas fa-sun"></i> Gün açık</div>' +
        '<p>Başlangıç: ' +
        esc(fmtDt(acik.baslangic_at)) +
        '</p></div>' +
        '<div class="gm-ig-banner-actions" style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end">' +
        '<button type="button" class="gm-ig-btn" id="gm-ig-xrapor"><i class="fas fa-file-alt"></i> X raporu</button>' +
        '<button type="button" class="gm-ig-btn" id="gm-ig-sayim"><i class="fas fa-calculator"></i> Kasa sayımı</button>' +
        '<button type="button" class="gm-ig-btn gm-ig-btn--danger" id="gm-ig-bitir"><i class="fas fa-moon"></i> Gün sonu (Z)</button></div></div>'
      : '<div class="gm-ig-banner is-closed"><div><div class="gm-ig-banner-label"><i class="fas fa-moon"></i> Gün kapalı</div>' +
        '<p>Satışlara başlamadan önce gün başlangıcı yapın.</p></div>' +
        '<button type="button" class="gm-ig-btn gm-ig-btn--primary" id="gm-ig-baslat"><i class="fas fa-play"></i> Gün başlangıcı</button></div>';

    var listHtml = '';
    if (state.liste && state.liste.length) {
      listHtml = state.liste
        .map(function (g) {
          var top =
            g.ozet && g.ozet.odeme && g.ozet.odeme.toplam_fmt
              ? '₺' + g.ozet.odeme.toplam_fmt
              : '—';
          return (
            '<div class="gm-ig-row">' +
            '<div><strong>#' +
            esc(g.id) +
            '</strong> · ' +
            esc(g.durum === 'acik' ? 'Açık' : 'Kapalı') +
            '<div class="gm-ig-row-meta">' +
            esc(fmtDt(g.baslangic_at)) +
            (g.bitis_at ? ' → ' + esc(fmtDt(g.bitis_at)) : '') +
            '</div></div>' +
            '<div class="gm-ig-row-ciro">' +
            esc(top) +
            '</div></div>'
          );
        })
        .join('');
    } else {
      listHtml = '<p class="gm-ig-muted">Henüz kayıt yok.</p>';
    }

    main.innerHTML =
      '<div class="gm-ig-hero"><h1>İş <span>Günü</span></h1>' +
      '<p>Gün başlangıcı ve gün sonu ile ciroyu restoran saatine kilitleyin.</p></div>' +
      statusHtml +
      '<section class="gm-ig-card">' +
      '<h2>Canlı özet</h2>' +
      ozetCards(d.ozet) +
      '</section>' +
      '<section class="gm-ig-card">' +
      '<h2>Ayar</h2>' +
      '<label class="gm-ig-check"><input type="checkbox" id="gm-ig-zorunlu"' +
      (zorunlu ? ' checked' : '') +
      '> Gün başlatılmadan satış yapılamasın</label>' +
      '<p class="gm-ig-hint">Açıkken masaya girmek veya hızlı satış için önce gün başlangıcı gerekir.</p>' +
      '</section>' +
      '<section class="gm-ig-card">' +
      '<h2>Son iş günleri</h2>' +
      '<div class="gm-ig-list">' +
      listHtml +
      '</div></section>';

    var baslat = document.getElementById('gm-ig-baslat');
    if (baslat) baslat.addEventListener('click', onBaslat);
    var bitir = document.getElementById('gm-ig-bitir');
    if (bitir) bitir.addEventListener('click', onBitir);
    var xr = document.getElementById('gm-ig-xrapor');
    if (xr) xr.addEventListener('click', onXRapor);
    var sy = document.getElementById('gm-ig-sayim');
    if (sy) sy.addEventListener('click', onKasaSayim);
    var zor = document.getElementById('gm-ig-zorunlu');
    if (zor) {
      zor.addEventListener('change', function () {
        window.GmIsGunu.ayarKaydet(!!zor.checked)
          .then(function (n) {
            state.data = n;
            toast(zor.checked ? 'Satış için gün zorunlu' : 'Gün zorunluluğu kapalı', 'success');
          })
          .catch(function () {
            toast('Ayar kaydedilemedi', 'red');
            zor.checked = !zor.checked;
          });
      });
    }
  }

  function onBaslat() {
    if (!window.Swal) {
      doBaslat('', 0);
      return;
    }
    Swal.fire({
      title: 'Gün başlangıcı',
      html:
        '<div style="text-align:left">' +
        '<label style="font-size:12px;font-weight:700">Not (opsiyonel)</label>' +
        '<input id="gm-ig-not" class="swal2-input" style="margin:8px 0" placeholder="Örn: Sabah vardiyası">' +
        '<label style="font-size:12px;font-weight:700">Çekmece açılış nakit (₺)</label>' +
        '<input id="gm-ig-nakit" type="number" min="0" step="0.01" class="swal2-input" style="margin:8px 0" value="0">' +
        '</div>',
      showCancelButton: true,
      confirmButtonText: 'Başlat',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#4f46e5',
      preConfirm: function () {
        var pop = Swal.getPopup();
        return {
          not: pop.querySelector('#gm-ig-not').value || '',
          nakit: Number(pop.querySelector('#gm-ig-nakit').value) || 0,
        };
      },
    }).then(function (r) {
      if (!r.isConfirmed) return;
      var v = r.value || {};
      doBaslat(v.not || '', v.nakit || 0);
    });
  }

  function doBaslat(not, nakitAcilis) {
    window.GmIsGunu.baslat(not, nakitAcilis)
      .then(function (n) {
        if (!n.ok) {
          toast(n.mesaj || 'Başlatılamadı', 'red');
          return load();
        }
        toast('Gün başlangıcı yapıldı', 'success');
        return load();
      })
      .catch(function () {
        toast('Bağlantı hatası', 'red');
      });
  }

  function kasaOzetHtml(n) {
    var od = (n.ozet && n.ozet.odeme) || {};
    var k = (n.ozet && n.ozet.kasa) || {};
    return (
      '<div style="text-align:left;font-size:14px;line-height:1.6">' +
      '<div>Nakit satış: <b>₺' +
      esc(od.nakit_fmt || '0,00') +
      '</b></div>' +
      '<div>Kart satış: <b>₺' +
      esc(od.kart_fmt || '0,00') +
      '</b></div>' +
      '<div>Toplam: <b>₺' +
      esc(od.toplam_fmt || '0,00') +
      '</b></div>' +
      '<div>Açılış nakit: <b>₺' +
      esc(k.nakit_acilis_fmt || '0,00') +
      '</b></div>' +
      '<div>Beklenen nakit: <b>₺' +
      esc(k.beklenen_nakit_fmt || '0,00') +
      '</b></div>' +
      (k.nakit_sayilan_fmt
        ? '<div>Sayılan nakit: <b>₺' +
          esc(k.nakit_sayilan_fmt) +
          '</b> · fark <b>₺' +
          esc(k.fark_nakit_fmt || '0,00') +
          '</b></div>'
        : '') +
      (k.kart_sayilan_fmt
        ? '<div>Sayılan kart: <b>₺' +
          esc(k.kart_sayilan_fmt) +
          '</b> · fark <b>₺' +
          esc(k.fark_kart_fmt || '0,00') +
          '</b></div>'
        : '') +
      '<div>Kapanan adisyon: <b>' +
      esc((n.ozet && n.ozet.adisyon_kapanan) || 0) +
      '</b></div></div>'
    );
  }

  function onXRapor() {
    window.GmIsGunu.xRapor()
      .then(function (n) {
        if (!n || !n.ok) {
          toast((n && n.mesaj) || 'X raporu alınamadı', 'red');
          return;
        }
        if (window.Swal) {
          Swal.fire({
            title: 'X raporu (gün açık)',
            html: kasaOzetHtml(n),
            icon: 'info',
            confirmButtonText: 'Tamam',
          });
        } else {
          toast('X raporu alındı', 'success');
        }
      })
      .catch(function () {
        toast('Bağlantı hatası', 'red');
      });
  }

  function onKasaSayim() {
    var d = state.data || {};
    var k = (d.ozet && d.ozet.kasa) || {};
    if (!window.Swal) return;
    Swal.fire({
      title: 'Kasa sayımı',
      html:
        '<div style="text-align:left">' +
        '<p style="font-size:13px;color:#64748b">Beklenen nakit: ₺' +
        esc(k.beklenen_nakit_fmt || '0,00') +
        ' · Kart satış: ₺' +
        esc((d.ozet && d.ozet.odeme && d.ozet.odeme.kart_fmt) || '0,00') +
        '</p>' +
        '<label style="font-size:12px;font-weight:700">Sayılan nakit (₺)</label>' +
        '<input id="gm-ig-snakit" type="number" min="0" step="0.01" class="swal2-input" style="margin:8px 0" value="' +
        esc(k.nakit_sayilan != null ? k.nakit_sayilan : '') +
        '">' +
        '<label style="font-size:12px;font-weight:700">Sayılan kart (₺)</label>' +
        '<input id="gm-ig-skart" type="number" min="0" step="0.01" class="swal2-input" style="margin:8px 0" value="' +
        esc(k.kart_sayilan != null ? k.kart_sayilan : '') +
        '">' +
        '</div>',
      showCancelButton: true,
      confirmButtonText: 'Kaydet',
      cancelButtonText: 'Vazgeç',
      preConfirm: function () {
        var pop = Swal.getPopup();
        return {
          nakit_sayilan: pop.querySelector('#gm-ig-snakit').value,
          kart_sayilan: pop.querySelector('#gm-ig-skart').value,
        };
      },
    }).then(function (r) {
      if (!r.isConfirmed) return;
      window.GmIsGunu.kasaSayim(r.value || {})
        .then(function (n) {
          if (!n.ok) {
            toast(n.mesaj || 'Kayıt başarısız', 'red');
            return load();
          }
          toast('Kasa sayımı kaydedildi', 'success');
          return load();
        })
        .catch(function () {
          toast('Bağlantı hatası', 'red');
        });
    });
  }

  function onBitir() {
    if (!window.Swal) {
      doBitir('', false, {});
      return;
    }
    var k = ((state.data && state.data.ozet && state.data.ozet.kasa) || {});
    Swal.fire({
      title: 'Gün sonu (Z)',
      html:
        '<div style="text-align:left">' +
        '<p style="font-size:13px">Bu iş günü kapatılacak. Çekmece sayımını girin.</p>' +
        '<label style="font-size:12px;font-weight:700">Sayılan nakit (₺)</label>' +
        '<input id="gm-ig-znakit" type="number" min="0" step="0.01" class="swal2-input" style="margin:8px 0" value="' +
        esc(k.nakit_sayilan != null ? k.nakit_sayilan : '') +
        '">' +
        '<label style="font-size:12px;font-weight:700">Sayılan kart (₺)</label>' +
        '<input id="gm-ig-zkart" type="number" min="0" step="0.01" class="swal2-input" style="margin:8px 0" value="' +
        esc(k.kart_sayilan != null ? k.kart_sayilan : '') +
        '">' +
        '<label style="font-size:12px;font-weight:700">Not (opsiyonel)</label>' +
        '<input id="gm-ig-znot" class="swal2-input" style="margin:8px 0">' +
        '</div>',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Gün sonu yap',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#b91c1c',
      preConfirm: function () {
        var pop = Swal.getPopup();
        return {
          not: pop.querySelector('#gm-ig-znot').value || '',
          nakit_sayilan: pop.querySelector('#gm-ig-znakit').value,
          kart_sayilan: pop.querySelector('#gm-ig-zkart').value,
        };
      },
    }).then(function (r) {
      if (!r.isConfirmed) return;
      doBitir((r.value && r.value.not) || '', false, r.value || {});
    });
  }

  function doBitir(not, force, sayim) {
    sayim = sayim || {};
    window.GmIsGunu.bitir({
      not: not,
      force: force,
      nakit_sayilan: sayim.nakit_sayilan,
      kart_sayilan: sayim.kart_sayilan,
    })
      .then(function (n) {
        if (!n.ok && n.kod === 'acik_masa') {
          if (!window.Swal) {
            toast(n.mesaj || 'Açık masa var', 'warning');
            return;
          }
          return Swal.fire({
            title: 'Açık masa var',
            text: n.mesaj || 'Yine de kapansın mı?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Yine de gün sonu',
            cancelButtonText: 'Vazgeç',
            confirmButtonColor: '#b91c1c',
          }).then(function (r2) {
            if (r2.isConfirmed) return doBitir(not, true, sayim);
          });
        }
        if (!n.ok) {
          toast(n.mesaj || 'Gün sonu yapılamadı', 'red');
          return load();
        }
        var top =
          n.ozet && n.ozet.odeme && n.ozet.odeme.toplam_fmt
            ? '₺' + n.ozet.odeme.toplam_fmt
            : '';
        toast('Gün sonu tamam' + (top ? ' · ' + top : ''), 'success');
        if (window.Swal && n.ozet) {
          Swal.fire({
            title: 'Gün sonu (Z) özeti',
            html: kasaOzetHtml(n),
            icon: 'success',
            confirmButtonText: 'Tamam',
          });
        }
        return load();
      })
      .catch(function () {
        toast('Bağlantı hatası', 'red');
      });
  }

  function load() {
    return Promise.all([
      window.GmIsGunu.durum(true),
      window.GmIsGunu.liste(20).catch(function () {
        return { liste: [] };
      }),
    ]).then(function (pair) {
      if (state.destroyed) return;
      state.data = pair[0];
      state.liste = (pair[1] && pair[1].liste) || [];
      render();
    });
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.isGunu = {
    name: 'is-gunu',
    path: '/is-gunu',
    mount: function (el) {
      state.destroyed = false;
      document.body.classList.add(BODY, 'gm-route-fullscreen');
      document.body.classList.remove('gm-route-dashboard');
      el.innerHTML = shell();
      load();
    },
    unmount: function () {
      state.destroyed = true;
      document.body.classList.remove(BODY, 'gm-route-fullscreen');
    },
  };
})(window);
