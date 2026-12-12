/**
 * Ortak Pro light-shell yardımcıları (ürün alt sayfaları)
 */
(function (window) {
  'use strict';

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

  function userName() {
    var el = document.getElementById('kd-user-name');
    if (!el) return 'Personel';
    return (
      (el.childNodes[0] && el.childNodes[0].textContent) ||
      el.textContent.replace(/Değiştir/g, '').trim() ||
      'Personel'
    );
  }

  function chrome(subtitle, backHref) {
    return (
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="' +
      esc(backHref || '#/urunler') +
      '" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: subtitle || '' }) : '') +
      '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProLightTime">--:--</div>' +
      '</div></header>'
    );
  }

  function tickTime() {
    var el = document.getElementById('gmProLightTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function posPost(path, fields, timeoutMs) {
    var api = window.GmLocalApi;
    if (api && typeof api.postForm === 'function') {
      var payload = Object.assign({ ajax: '1' }, fields || {});
      return api.postForm(path, payload, { timeoutMs: timeoutMs || 25000 });
    }
    return Promise.reject(new Error('api_yok'));
  }

  function fileToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result || ''));
      };
      reader.onerror = function () {
        reject(new Error('read'));
      };
      reader.readAsDataURL(file);
    });
  }

  /** PHP sayfa anahtarı / #/web slug → native hash path (başı /). Yoksa boş. */
  var WEB_NATIVE = {
    urunler: '/urunler',
    urun: '/urunler',
    'urun-ekle': '/urunler?yeni=1',
    'urun-duzenle': '/urunler',
    kategoriler: '/kategoriler',
    kategori: '/kategoriler',
    katlar: '/katlar',
    kat: '/katlar',
    kullanicilar: '/kullanicilar',
    kullanici: '/kullanicilar',
    'personel-mesai': '/personel-mesai',
    personel_mesai: '/personel-mesai',
    'fis-sablonlari': '/fis-sablonlari',
    fis_sablonlari: '/fis-sablonlari',
    'fis-tasarimci': '/fis-sablonlari',
    'gecmis-adisyonlar': '/gecmis-adisyonlar',
    gecmis_adisyonlar: '/gecmis-adisyonlar',
    'urun-recete': '/urun-recete',
    'urun-recete-goruntule': '/urun-recete-goruntule',
    'menu-alerjen-ayar': '/menu-alerjen-ayar',
    'urun-gorsel-pro': '/urun-gorsel-pro',
    'toplu-stok': '/toplu-stok',
    stok: '/toplu-stok',
    'toplu-urun-aktar': '/toplu-urun-aktar',
    'normal-varyasyonlar': '/normal-varyasyonlar',
    'platform-menu-eslestir': '/urunler?sekme=platform-eslestir',
    'menu-ceviri-duzenle': '/menu-ceviri-duzenle',
    entegrasyonlar: '/ayarlar?sekme=platform',
    'platform-kampanyalar': '/ayarlar?sekme=platform-kampanyalar',
    destek: '/destek',
    istek_parcalar: '/istek-parcalar',
    'istek-parca': '/istek-parcalar',
    'istek-parcalar': '/istek-parcalar',
    nargileler: '/nargileler',
    'nargile-ekle': '/nargileler?yeni=1',
    'nargile-duzenle': '/nargileler',
    'nargile-siparisler': '/nargile-siparisler',
    duyurular: '/duyurular',
    slider: '/slider',
    'finans-giderler': '/finans-giderler',
    'personel-rapor': '/personel-rapor',
    'personel-mesai': '/personel-mesai',
    kuponlar: '/kuponlar',
    kupon: '/kuponlar',
    etkinlikler: '/etkinlikler',
    etkinlik: '/etkinlikler',
    'joker-ayarlar': '/joker-ayarlar',
    joker: '/joker',
    'gunun-menuleri': '/gunun-menuleri',
    'gunun-menu': '/gunun-menuleri',
    'akilli-analiz': '/akilli-analiz',
    'menu-ziyaretci-analiz': '/menu-ziyaretci-analiz',
    'personel-gorevler': '/personel-gorevler',
    'personel-gorev-ayarlar': '/personel-gorev-ayarlar',
    'sms-bakiye': '/sms-bakiye',
    'kampanya-sms': '/kampanya-sms',
    'qr-yazdir': '/qr-yazdir',
    'menu-geri-bildirimler': '/menu-geri-bildirimler',
    'menu-asistan': '/menu-asistan',
    moduller: '/moduller',
    wiki: '/wiki',
    'entegrasyon-yemeksepeti': '/ayarlar?sekme=platform',
    'entegrasyon-getir': '/ayarlar?sekme=platform',
    'entegrasyon-trendyol': '/ayarlar?sekme=platform',
    'entegrasyon-migros': '/ayarlar?sekme=platform',
    'entegrasyon-paketleri': '/entegrasyon-paketleri',
    ayarlar: '/ayarlar',
    raporlar: '/raporlar',
    masalar: '/masalar',
    siparisler: '/siparisler',
    mutfak: '/mutfak',
    'mutfak-siparis-tahta': '/mutfak',
    'odeme-yontemleri': '/odeme-yontemleri',
    'odeme-yontemi-duzenle': '/odeme-yontemleri',
    'rezervasyon-ayarlar': '/rezervasyon-ayarlar',
    'self-servis-ayar': '/self-servis-ayar',
    'menu-diller': '/menu-diller',
    'sepet-kampanyalari': '/sepet-kampanyalari',
    'menu-popup': '/menu-popup',
    anons: '/anons',
    'sadakat-ayarlar': '/sadakat-ayarlar',
    'sadakat-statu-kademeleri': '/sadakat-statu-kademeleri',
    'boarding-ayar': '/boarding-ayar',
    boarding: '/boarding-ayar',
    'tv-menu': '/boarding-ayar',
    'sosyal-medya': '/sosyal-medya',
    instagram_bagla: '/sosyal-medya',
    'instagram-bagla': '/sosyal-medya',
    'is-basvuru-ilanlar': '/is-basvuru-ilanlar',
    'is-basvuru-basvurular': '/is-basvuru-basvurular',
    'urun-ai-video': '/urun-ai-video',
    'ai-video': '/urun-ai-video',
    veresiye: '/cariler',
    'veresiye-cari': '/cariler',
    'veresiye-detay': '/cariler',
    cariler: '/cariler',
    'yazicilar-mutfak': '/yazicilar-mutfak',
    yazicilar: '/yazicilar',
    'paket-siparis': '/paket-siparis',
    garson: '/garson',
    hesap: '/hesap',
    'hizli-siparis': '/hizli-siparis',
    musteriler: '/musteriler',
    'musteri-detay': '/musteriler',
    'slider-ekle': '/slider',
    'slider-duzenle': '/slider',
    'gunun-menu-ekle': '/gunun-menuleri',
    'gunun-menu-duzenle': '/gunun-menuleri',
    'kiosk-sayfa-ayar': '/kiosk-sayfa-ayar',
    kiosk_sayfa_ayar: '/kiosk-sayfa-ayar',
    'zincir-subeler': '/zincir-subeler',
    zincir_subeler: '/zincir-subeler',
    'zincir-raporlar': '/zincir-raporlar',
    zincir_raporlar: '/zincir-raporlar',
    'entegrasyon-parasut': '/entegrasyon-parasut',
    'entegrasyon-netgsm': '/entegrasyon-netgsm',
    'menu-temalar': '/menu-temalar',
    'menu-tema': '/menu-temalar',
    'modul-magazasi': '/modul-magazasi',
    market: '/market',
    paket: '/paket',
    paketler: '/paket',
    teklifler: '/teklifler',
    davet: '/davet',
    'kasa-self-servis': '/self-servis',
    'self-servis': '/self-servis',
    'platform-entegrasyon': '/ayarlar?sekme=platform',
    'hub-ayarlar': '/ayarlar?sekme=hub',
    hub: '/ayarlar?sekme=hub',
    kroki_ciz: '/masalar',
    'kroki-ciz': '/masalar',
    profil: '/ayarlar',
    'kiosk-dashboard': '/dashboard',
    'masa-detay': '/masalar',
    'musteri_duzenle': '/musteriler',
    'musteri_ekle': '/musteriler',
    'musteri-ekle': '/musteriler',
    'offline-yardim': '/wiki',
  };

  function parseQueryString(qs) {
    var out = {};
    String(qs || '')
      .replace(/^\?/, '')
      .split('&')
      .forEach(function (pair) {
        if (!pair) return;
        var p = pair.split('=');
        var k = decodeURIComponent(p[0] || '');
        if (k) out[k] = decodeURIComponent(p[1] || '');
      });
    return out;
  }

  function webNativePath(pageKey, query) {
    var slug = String(pageKey || '')
      .replace(/\.php$/i, '')
      .replace(/^#\/?/, '')
      .replace(/^web\//i, '')
      .replace(/^\/+/, '');
    var qi = slug.indexOf('?');
    var fromSlug = {};
    if (qi >= 0) {
      fromSlug = parseQueryString(slug.slice(qi + 1));
      slug = slug.slice(0, qi);
    }
    var path = WEB_NATIVE[slug];
    if (!path) return '';
    var extra = Object.assign({}, fromSlug, query || {});
    if (slug === 'urun-duzenle' && extra.id) extra.id = extra.id;
    if (slug === 'nargile-duzenle' && extra.id) extra.id = extra.id;
    var bits = path.split('?');
    var base = bits[0];
    var merged = Object.assign({}, parseQueryString(bits[1] || ''), extra);
    var parts = [];
    Object.keys(merged).forEach(function (k) {
      if (merged[k] == null || merged[k] === '') return;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(merged[k]));
    });
    return base + (parts.length ? '?' + parts.join('&') : '');
  }

  function remapDashboardRoute(route, pageKey, query) {
    var native = webNativePath(pageKey, query);
    if (native) return '#' + native;
    var r = String(route || '');
    if (r.indexOf('#/web/') === 0) {
      native = webNativePath(r.slice(6), query);
      if (native) return '#' + native;
    }
    return r;
  }

  var payClosedOff = null;

  function remountAfterPayment() {
    try {
      var raw = String(window.location.hash || '').replace(/^#/, '') || '/paket';
      if (/([?&])_pay=\d+/.test(raw)) {
        raw = raw.replace(/([?&])_pay=\d+/, '$1_pay=' + Date.now());
      } else {
        raw += (raw.indexOf('?') >= 0 ? '&' : '?') + '_pay=' + Date.now();
      }
      if (window.GmRouter && typeof window.GmRouter.navigate === 'function') {
        window.GmRouter.navigate(raw, true);
      }
    } catch (_) {}
  }

  function listenPaymentClosedOnce() {
    if (!window.GmHost || typeof window.GmHost.onPaymentClosed !== 'function') return;
    if (payClosedOff) {
      try {
        payClosedOff();
      } catch (_) {}
      payClosedOff = null;
    }
    payClosedOff = window.GmHost.onPaymentClosed(function () {
      var off = payClosedOff;
      payClosedOff = null;
      try {
        if (off) off();
      } catch (_) {}
      remountAfterPayment();
    });
  }

  function inject3dDom(html) {
    var old = document.getElementById('gm-3d-holder');
    if (old) old.remove();
    var holder = document.createElement('div');
    holder.id = 'gm-3d-holder';
    holder.style.cssText = 'position:fixed;inset:0;z-index:99999';
    holder.innerHTML = html;
    document.body.appendChild(holder);
    var form = holder.querySelector('#gm-pnk-form') || holder.querySelector('form');
    var overlay = holder.querySelector('#gm-pnk-overlay');
    var close = holder.querySelector('#gm-pnk-close');
    if (close) {
      close.addEventListener('click', function () {
        holder.remove();
      });
    }
    if (form) {
      try {
        form.submit();
      } catch (_) {}
    }
    if (!overlay && !form) {
      holder.remove();
      return false;
    }
    return true;
  }

  function inject3d(html) {
    if (!html) return false;
    if (window.GmHost && typeof window.GmHost.openPaymentHtml === 'function') {
      listenPaymentClosedOnce();
      window.GmHost.openPaymentHtml(String(html))
        .then(function (r) {
          if (r && r.ok) return;
          if (payClosedOff) {
            try {
              payClosedOff();
            } catch (_) {}
            payClosedOff = null;
          }
          inject3dDom(html);
        })
        .catch(function () {
          if (payClosedOff) {
            try {
              payClosedOff();
            } catch (_) {}
            payClosedOff = null;
          }
          inject3dDom(html);
        });
      return true;
    }
    return inject3dDom(html);
  }

  window.GmProLight = {
    esc: esc,
    toast: toast,
    userName: userName,
    chrome: chrome,
    tickTime: tickTime,
    posPost: posPost,
    fileToDataUrl: fileToDataUrl,
    inject3d: inject3d,
    webNativePath: webNativePath,
    remapDashboardRoute: remapDashboardRoute,
  };
})(window);
