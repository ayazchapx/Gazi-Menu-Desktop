/**
 * Local Pro SPA boot — Pro kiosk-dashboard shell (bildirimler, kartlar)
 */
(function (window, document) {
  'use strict';

  function api() {
    return window.GmLocalApi;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function tickClock() {
    var now = new Date();
    var el = document.getElementById('kd-clock');
    if (el) el.textContent = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
  }

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text == null ? '' : String(text);
  }

  function esc(s) {
    if (typeof window.GmEsc === 'function') return window.GmEsc(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function applySessionMeta(meta) {
    if (!meta || typeof meta !== 'object') return;
    if (meta.isletme_adi) {
      setText('kd-isletme-adi', meta.isletme_adi);
      setText('kd-weather-desc', meta.isletme_adi);
      document.title = meta.isletme_adi + ' · Gazi Menü';
    }
    if (
      meta.kullanici_adi &&
      !(window.GmAccess && typeof window.GmAccess.hasPersonelOverride === 'function' && window.GmAccess.hasPersonelOverride())
    ) {
      var u = document.getElementById('kd-user-name');
      if (u) {
        u.innerHTML = esc(meta.kullanici_adi) + '<small>Değiştir</small>';
      }
    } else if (window.GmAccess && typeof window.GmAccess.applyPersonelChrome === 'function') {
      window.GmAccess.applyPersonelChrome();
    }
    if (meta.csrf) api().setCsrf(meta.csrf);
    if (window.GmAccess && typeof window.GmAccess.applyMeta === 'function') {
      window.GmAccess.applyMeta(meta);
    }
  }

  var sonBildirimSayilari = null;
  var lastBildirimCounts = {};
  var lanMutfakFps = [];

  function canNotifRoute(href) {
    if (!window.GmAccess || typeof window.GmAccess.canRoute !== 'function') return true;
    return window.GmAccess.canRoute(href);
  }

  function isMutfakRole() {
    return roleBucket() === 'mutfak';
  }

  function isGarsonRole() {
    return roleBucket() === 'garson';
  }

  function roleBucket() {
    if (window.GmAccess && typeof window.GmAccess.roleBucket === 'function') {
      return String(window.GmAccess.roleBucket() || '');
    }
    return '';
  }

  function parseFpIds(fp) {
    return String(fp || '')
      .split(',')
      .map(function (s) {
        return String(s || '').trim();
      })
      .filter(Boolean);
  }

  function readSeenIds(key) {
    try {
      return parseFpIds(sessionStorage.getItem(key));
    } catch (e) {
      return [];
    }
  }

  function writeSeenIds(key, ids) {
    var uniq = [];
    (ids || []).forEach(function (id) {
      if (id && uniq.indexOf(id) < 0) uniq.push(id);
    });
    try {
      sessionStorage.setItem(key, uniq.join(','));
    } catch (e) {
      /* ignore */
    }
  }

  function unseenMutfakIds(fp) {
    var seen = readSeenIds('gm-notif-seen-mutfak-ids');
    return parseFpIds(fp).filter(function (id) {
      return seen.indexOf(id) < 0;
    });
  }

  function currentKullaniciId() {
    try {
      if (window.GmAccess && typeof window.GmAccess.peekPersonelStore === 'function') {
        var store = window.GmAccess.peekPersonelStore();
        var sid = Number(store && store.kullanici_id) || 0;
        if (sid > 0) return sid;
      }
    } catch (e0) {
      /* ignore */
    }
    var meta = window.__gmDashMeta || {};
    return Number(meta.kullanici_id || meta.personel_id || 0) || 0;
  }

  function mutfakMod() {
    var m = window.__gmMutfakMod || {};
    return {
      bildirim: m.mutfak_bildirim !== false && m.mutfak_bildirim !== 0 && m.mutfak_bildirim !== '0',
      garson: m.garson_mutfak_bildirim !== false && m.garson_mutfak_bildirim !== 0 && m.garson_mutfak_bildirim !== '0',
      surec: m.mutfak_surec !== false && m.mutfak_surec !== 0 && m.mutfak_surec !== '0',
    };
  }

  function hazirItemFp(h) {
    var mid = Number(h && h.masa_id) || 0;
    var maxId = Number(h && h.max_id) || 0;
    var gid = Number(h && h.garson_id) || 0;
    return mid + ':' + maxId + ':' + gid;
  }

  function seenHazirHas(fp) {
    return readSeenIds('gm-notif-seen-hazir-ids').indexOf(fp) >= 0;
  }

  function stopNotifSound() {
    if (typeof window.gmSiparisSesiDurdur === 'function') {
      try {
        window.gmSiparisSesiDurdur();
      } catch (e2) {}
    }
  }

  function markNotifSeen(kind, fp, extraId) {
    if (kind === 'gorev') {
      var gid = Number(extraId || fp) || 0;
      if (gid > 0 && api() && typeof api().postForm === 'function') {
        api()
          .postForm(
            '/islem/siparis-cek.php',
            { islem: 'gorev_okundu', ajax: '1', id: gid, personel_id: currentKullaniciId() },
            { timeoutMs: 8000 }
          )
          .catch(function () {});
      }
      if (lastBildirimCounts) lastBildirimCounts.gorev_bildirim = null;
      stopNotifSound();
      return;
    }
    if (kind === 'hazir') {
      var ids = readSeenIds('gm-notif-seen-hazir-ids');
      parseFpIds(fp).forEach(function (id) {
        if (id && ids.indexOf(id) < 0) ids.push(id);
      });
      writeSeenIds('gm-notif-seen-hazir-ids', ids);
      stopNotifSound();
      return;
    }
    if (kind === 'mutfak') {
      var seen = readSeenIds('gm-notif-seen-mutfak-ids');
      parseFpIds(fp).forEach(function (id) {
        if (id && seen.indexOf(id) < 0) seen.push(id);
      });
      writeSeenIds('gm-notif-seen-mutfak-ids', seen);
      lanMutfakFps = [];
      stopNotifSound();
      return;
    }
    try {
      sessionStorage.setItem('gm-notif-seen-' + kind, fp || '');
    } catch (e) {
      /* ignore */
    }
    stopNotifSound();
  }

  function markMutfakNotifSeenNow() {
    var fp = String((lastBildirimCounts && (lastBildirimCounts.mutfak_fp || lastBildirimCounts.mutfak)) || '');
    markNotifSeen('mutfak', fp);
    renderBildirimler(lastBildirimCounts);
  }

  function markMutfakIdsSeen(ids) {
    var seen = readSeenIds('gm-notif-seen-mutfak-ids');
    (ids || []).forEach(function (id) {
      var s = String(id == null ? '' : id).trim();
      if (s && seen.indexOf(s) < 0) seen.push(s);
    });
    writeSeenIds('gm-notif-seen-mutfak-ids', seen);
    renderBildirimler(lastBildirimCounts);
  }

  function clearLanMutfakFpsForMasa(masaId) {
    var prefix = 'lan:' + String(masaId || 0) + ':';
    lanMutfakFps = lanMutfakFps.filter(function (fp) {
      return String(fp || '').indexOf(prefix) !== 0;
    });
    renderBildirimler(lastBildirimCounts);
  }

  window.GmMarkMutfakNotifSeen = markMutfakNotifSeenNow;
  window.GmMarkMutfakIdsSeen = markMutfakIdsSeen;
  window.GmClearLanMutfakFpsForMasa = clearLanMutfakFpsForMasa;

  function bindBildirimClicks() {
    var list = document.getElementById('kd-bildirim-list');
    if (!list || list.getAttribute('data-gm-notif-bound') === '1') return;
    list.setAttribute('data-gm-notif-bound', '1');
    list.addEventListener('click', function (e) {
      var a = e.target.closest('a[data-gm-notif]');
      if (!a) return;
      markNotifSeen(a.getAttribute('data-gm-notif') || '', a.getAttribute('data-fp') || '', a.getAttribute('data-id') || '');
      renderBildirimler(lastBildirimCounts);
    });
  }

  function applyBildirimSes(counts) {
    counts = counts || {};
    if (typeof window.gmBildirimSayilariSesKontrol !== 'function') return;
    var onMutfak = (location.hash || '').indexOf('#/mutfak') === 0;
    var bucket = roleBucket();
    sonBildirimSayilari = window.gmBildirimSayilariSesKontrol(
      sonBildirimSayilari,
      {
        siparis: counts.siparis || 0,
        paket: counts.paket || 0,
        garson: counts.garson || 0,
        hesap: counts.hesap || 0,
        mutfak: bucket === 'mutfak' && !onMutfak ? counts.mutfak || 0 : 0,
        hazir: bucket === 'garson' ? counts.hazir || 0 : 0,
        gorev: counts.gorev || 0,
      },
      ['siparis', 'paket', 'garson', 'hesap', 'mutfak', 'hazir', 'gorev']
    );
  }

  function renderBildirimler(counts) {
    var list = document.getElementById('kd-bildirim-list');
    var badge = document.getElementById('kd-bildirim-badge');
    if (!list) return;
    bindBildirimClicks();
    if (counts && typeof counts === 'object') lastBildirimCounts = counts;
    counts = lastBildirimCounts || {};
    if (counts.mutfak_mod && typeof counts.mutfak_mod === 'object') {
      window.__gmMutfakMod = counts.mutfak_mod;
    }
    var mod = mutfakMod();
    var mutfakRol = isMutfakRole();
    var garsonRol = isGarsonRole();
    var siparisHref = mutfakRol ? '#/mutfak' : '#/siparisler';
    var mutfakFp = String(counts.mutfak_fp || '');
    if (lanMutfakFps.length) {
      var fpIds = parseFpIds(mutfakFp);
      lanMutfakFps.forEach(function (fp) {
        if (fp && fpIds.indexOf(fp) < 0) fpIds.push(fp);
      });
      mutfakFp = fpIds.join(',');
    }
    var hazirAll = Array.isArray(counts.mutfak_hazir) ? counts.mutfak_hazir : [];
    var me = currentKullaniciId();
    var hazirList =
      garsonRol && mod.garson
        ? hazirAll.filter(function (h) {
            var gid = Number(h && h.garson_id) || 0;
            if (gid <= 0 || me <= 0 || gid !== me) return false;
            return !seenHazirHas(hazirItemFp(h));
          })
        : [];
    var mutfakUnseen = mutfakRol && mod.bildirim ? unseenMutfakIds(mutfakFp) : [];
    var mutfakCount = mutfakUnseen.length;
    var showHazir = garsonRol && mod.garson && hazirList.length > 0;
    var gorev = counts.gorev_bildirim && typeof counts.gorev_bildirim === 'object' ? counts.gorev_bildirim : null;
    var gorevId = gorev ? Number(gorev.id) || 0 : 0;
    var vis = {
      paket: canNotifRoute('#/paket-siparis') ? counts.paket || 0 : 0,
      siparis: mutfakRol ? 0 : canNotifRoute(siparisHref) ? counts.siparis || 0 : 0,
      mutfak: mutfakCount,
      hazir: showHazir ? hazirList.length : 0,
      gorev: gorevId > 0 ? 1 : 0,
      garson: canNotifRoute('#/garson') ? counts.garson || 0 : 0,
      hesap: canNotifRoute('#/hesap') ? counts.hesap || 0 : 0,
      stok: canNotifRoute('#/stok') ? counts.stok || 0 : 0,
    };
    applyBildirimSes(vis);
    var items = [];
    if (vis.paket > 0) {
      items.push({
        href: '#/paket-siparis',
        icon: 'fa-solid fa-truck-fast',
        title: 'Paket Servis',
        meta: '<strong>' + vis.paket + '</strong> yeni onay bekliyor',
        tone: 'blue',
      });
    }
    if (vis.siparis > 0) {
      items.push({
        href: siparisHref,
        icon: 'fa-regular fa-rectangle-list',
        title: 'Masa Siparişi',
        meta: '<strong>' + vis.siparis + '</strong> yeni sipariş',
        tone: 'purple',
      });
    }
    if (vis.mutfak > 0) {
      items.push({
        href: '#/mutfak',
        icon: 'fa-solid fa-kitchen-set',
        title: 'Mutfak siparişi',
        meta: '<strong>' + vis.mutfak + '</strong> bekleyen kalem',
        tone: 'indigo',
        notif: 'mutfak',
        fp: mutfakFp,
      });
    }
    if (showHazir) {
      hazirList.forEach(function (h) {
        var mid = Number(h && h.masa_id) || 0;
        var ad = String((h && h.masa_adi) || (mid ? 'Masa ' + mid : 'Masa'));
        items.push({
          href: mid ? '#/masa/' + mid : '#/masalar',
          icon: 'fa-solid fa-bell',
          title: ad + ' siparişi hazır',
          meta: 'Mutfak gönderdi · teslim alın',
          tone: 'emerald',
          urgent: true,
          notif: 'hazir',
          fp: hazirItemFp(h),
          skipFilter: true,
        });
      });
    }
    if (gorevId > 0) {
      items.push({
          href: '#/dashboard',
        icon: 'fa-solid fa-bell',
        title: String(gorev.baslik || 'Görev'),
        meta: esc(String(gorev.mesaj || 'Yeni görev bildirimi')),
        tone: 'indigo',
        urgent: true,
        notif: 'gorev',
        fp: String(gorevId),
        extraId: String(gorevId),
        skipFilter: true,
      });
    }
    if (vis.garson > 0) {
      items.push({
        href: '#/garson',
        icon: 'fa-solid fa-bell-concierge',
        title: 'Garson Çağrısı',
        meta: '<strong>' + vis.garson + '</strong> bekleyen çağrı',
        tone: 'rose',
        urgent: true,
      });
    }
    if (vis.hesap > 0) {
      items.push({
        href: '#/hesap',
        icon: 'fa-regular fa-credit-card',
        title: 'Hesap İsteği',
        meta: '<strong>' + vis.hesap + '</strong> masa hesap istiyor',
        tone: 'emerald',
      });
    }
    if (vis.stok > 0) {
      items.push({
        href: '#/stok',
        icon: 'fa-solid fa-box',
        title: 'Düşük Stok',
        meta: '<strong>' + vis.stok + '</strong> ürün',
        tone: 'amber',
      });
    }
    if (badge) {
      if (items.length) {
        badge.textContent = items.length + ' yeni';
        badge.classList.remove('hidden');
      } else badge.classList.add('hidden');
    }
    if (window.GmAccess && typeof window.GmAccess.canRoute === 'function') {
      items = items.filter(function (it) {
        if (it && it.skipFilter) return true;
        return window.GmAccess.canRoute((it && it.href) || '');
      });
    }
    if (!items.length) {
      list.innerHTML =
        '<div id="bildirim-yok" class="ks-empty"><div class="ks-empty-icon"><i class="fas fa-check"></i></div>' +
        '<div class="ks-empty-title">Bildirim yok</div><div class="ks-empty-sub">Bekleyen işlem bulunmuyor</div></div>';
      return;
    }
    list.innerHTML = items
      .map(function (it) {
        return (
          '<a class="ks-flow-item' +
          (it.urgent ? ' ks-flow-item--urgent' : '') +
          '" href="' +
          it.href +
          '"' +
          (it.notif ? ' data-gm-notif="' + esc(it.notif) + '" data-fp="' + esc(it.fp || '') + '"' + (it.extraId ? ' data-id="' + esc(it.extraId) + '"' : '') : '') +
          '><span class="ks-flow-icon ks-flow-icon--' +
          it.tone +
          '"><i class="' +
          it.icon +
          '"></i></span><div class="ks-flow-body"><div class="ks-flow-title">' +
          esc(it.title) +
          '</div><div class="ks-flow-meta">' +
          it.meta +
          '</div></div><i class="fa-solid fa-chevron-right ks-flow-chevron"></i></a>'
        );
      })
      .join('');
  }

  window.GmApplyBildirimCounts = renderBildirimler;

  var bildirimRefreshing = false;
  window.GmRefreshBildirimler = function () {
    if (bildirimRefreshing) return Promise.resolve(null);
    bildirimRefreshing = true;
    return api()
      .postForm(
        '/islem/siparis-cek.php',
        { islem: 'bildirim_sayilari', dashboard: 'pos', ajax: '1', personel_id: String(currentKullaniciId()) },
        { timeoutMs: 8000 }
      )
      .then(function (data) {
        if (!data || data.hata) return null;
        renderBildirimler({
          siparis: Number(data.siparis) || 0,
          mutfak: Number(data.mutfak) || 0,
          mutfak_fp: data.mutfak_fp || '',
          mutfak_hazir: Array.isArray(data.mutfak_hazir) ? data.mutfak_hazir : [],
          mutfak_hazir_fp: data.mutfak_hazir_fp || '',
          mutfak_mod: data.mutfak_mod || null,
          gorev_bildirim: data.gorev_bildirim || null,
          garson: Number(data.garson) || 0,
          paket: Number(data.paket) || 0,
          hesap: Number(data.hesap) || 0,
          stok: Number(data.dusuk_stok) || Number(data.stok) || 0,
        });
        return data;
      })
      .catch(function () {
        return null;
      })
      .then(function (data) {
        bildirimRefreshing = false;
        return data;
      });
  };

  function loadMeta() {
    var pull = api().fetchDashboardJson
      ? api().fetchDashboardJson()
      : api().fetchJson('/islem/kiosk_dashboard_json.php');
    return pull
      .then(function (data) {
        if (!data || !data.ok) {
          return api()
            .fetchBootstrap()
            .then(function (boot) {
              if (!boot || !boot.ok) return null;
              applySessionMeta({
                isletme_adi: boot.isletme_adi || boot.isletme_subdomain_slug || '',
                kullanici_adi: boot.kullanici_adi || '',
                csrf: boot.csrf || '',
                kullanici_rol: boot.kullanici_rol || boot.rol || '',
                yetkiler: boot.yetkiler,
                yetki_keys: boot.yetki_keys,
              });
              return boot;
            });
        }
        applySessionMeta({
          isletme_adi: data.isletme_adi || '',
          kullanici_adi: data.kullanici_adi || '',
          csrf: data.csrf || '',
          kullanici_id: data.kullanici_id || 0,
          kullanici_rol: data.kullanici_rol || data.rol || '',
          yetkiler: data.yetkiler,
          yetki_keys: data.yetki_keys,
          izinler: data.izinler,
          sayfalar: data.sayfalar,
          kiosk_sayfalar: data.kiosk_sayfalar,
        });
        if (data.arayuz && window.GmThemeArayuz) {
          window.GmThemeArayuz.apply(data.arayuz);
        }
        if (data.self_servis_masa_id) {
          window.GM_SELF_SERVIS_MASA_ID = Number(data.self_servis_masa_id) || 0;
        }
        window.GM_SELF_SERVIS_ISIM_AKTIF = !!data.self_servis_isim_aktif;
        window.GM_SELF_SERVIS_SIRA_AKTIF = !!data.self_servis_sira_aktif;
        renderBildirimler(data.bildirimler || {});
        window.__gmDashMeta = data;
        return data;
      })
      .catch(function () {
        if (window.GmHeaderStatus) GmHeaderStatus.setNet('HATA');
        else setText('kd-net-lbl', 'HATA');
        return null;
      });
  }

  function reg(page) {
    if (page) window.GmRouter.register(page);
  }

  /** Sayfa henüz yüklenmediyse lazy stub; yüklüyse gerçek page */
  function regOrLazy(key, name, path) {
    var P = window.GmPages || {};
    if (P[key]) {
      reg(P[key]);
      return;
    }
    if (window.GmLazyPages && typeof window.GmLazyPages.lazyPage === 'function') {
      reg(window.GmLazyPages.lazyPage(name, path, key));
    }
  }

  function registerRoutes() {
    var P = window.GmPages || {};
    // Çekirdek POS (index.html'de senkron) — masa-detay lazy (kilit/idle ısınma)
    reg(P.dashboard);
    reg(P.masalar);
    regOrLazy('masaDetay', 'masa-detay', '/masa/:id');
    reg(P.siparisler);
    if (P.mutfak) reg(P.mutfak);
    reg(P.garson);
    reg(P.hesap);
    reg(P.hizliSiparis);
    regOrLazy('ayarlar', 'ayarlar', '/ayarlar');
    reg(P.yazicilar);
    if (P.yazicilarMutfak) reg(P.yazicilarMutfak);
    if (P.fisTasarimci) {
      reg(P.fisTasarimci);
      if (P.fisTasarimciAlias) reg(P.fisTasarimciAlias);
    }
    reg(P.katlar);
    reg(P.kullanicilar);
    reg(P.isGunu);
    reg(P.paketSiparis);
    reg(P.cariler);
    reg(P.musteriler);
    reg(P.webPanel);
    reg(P.destek);
    if (P.istekParcalar) {
      reg(P.istekParcalar);
    } else {
      window.GmRouter.register({
        name: 'istek-parcalar',
        path: '/istek-parcalar',
        mount: function (el) {
          document.body.classList.add('gm-route-fullscreen');
          el.innerHTML =
            '<div style="padding:2rem;color:#fff;font:700 16px/1.4 system-ui;max-width:36rem">' +
            '<p>İstek Parçalar arayüzü yüklenemedi.</p>' +
            '<p style="font-weight:500;opacity:.85;margin-top:12px">Sağ üstteki Yazılım durumuna tıklayın veya programı kapatıp açın.</p>' +
            '<p style="margin-top:18px"><a href="#/dashboard" style="color:#93c5fd">← Ana sayfa</a></p></div>';
        },
        unmount: function () {
          document.body.classList.remove('gm-route-fullscreen', 'gm-pro-web-body', 'gm-pro-light-shell');
        },
      });
    }

    // Lazy / deferred sayfalar
    regOrLazy('raporlar', 'raporlar', '/raporlar');
    regOrLazy('gecmisAdisyonlar', 'gecmis-adisyonlar', '/gecmis-adisyonlar');
    regOrLazy('urunler', 'urunler', '/urunler');
    regOrLazy('urunRecete', 'urun-recete', '/urun-recete');
    regOrLazy('urunReceteGoruntule', 'urun-recete-goruntule', '/urun-recete-goruntule');
    if (P.topluStok) {
      reg(P.topluStok);
      window.GmRouter.register({
        name: 'stok',
        path: '/stok',
        mount: P.topluStok.mount,
        unmount: P.topluStok.unmount,
      });
    } else {
      regOrLazy('topluStok', 'toplu-stok', '/toplu-stok');
      if (window.GmLazyPages) {
        reg(window.GmLazyPages.lazyPage('stok', '/stok', 'topluStok'));
      }
    }
    regOrLazy('topluUrunAktar', 'toplu-urun-aktar', '/toplu-urun-aktar');
    regOrLazy('menuCeviri', 'menu-ceviri-duzenle', '/menu-ceviri-duzenle');
    regOrLazy('urunGorselPro', 'urun-gorsel-pro', '/urun-gorsel-pro');
    regOrLazy('normalVaryasyonlar', 'normal-varyasyonlar', '/normal-varyasyonlar');
    regOrLazy('menuAlerjenAyar', 'menu-alerjen-ayar', '/menu-alerjen-ayar');
    regOrLazy('kategoriler', 'kategoriler', '/kategoriler');
    if (P.nargileler) {
      reg(P.nargileler);
      window.GmRouter.register({
        name: 'nargile-ekle',
        path: '/nargile-ekle',
        mount: function (el, params, query) {
          P.nargileler.mount(el, params, Object.assign({}, query || {}, { yeni: '1' }));
        },
        unmount: P.nargileler.unmount,
      });
      window.GmRouter.register({
        name: 'nargile-duzenle',
        path: '/nargile-duzenle',
        mount: P.nargileler.mount,
        unmount: P.nargileler.unmount,
      });
    } else if (window.GmLazyPages) {
      reg(window.GmLazyPages.lazyPage('nargileler', '/nargileler', 'nargileler'));
      window.GmRouter.register({
        name: 'nargile-ekle',
        path: '/nargile-ekle',
        mount: function (el, params, query) {
          var q = Object.assign({}, query || {}, { yeni: '1' });
          var stub = window.GmLazyPages.lazyPage('nargile-ekle', '/nargile-ekle', 'nargileler');
          stub.mount(el, params, q);
          this.__lazyU = stub.unmount;
        },
        unmount: function () {
          if (typeof this.__lazyU === 'function') this.__lazyU();
          this.__lazyU = null;
        },
      });
      reg(window.GmLazyPages.lazyPage('nargile-duzenle', '/nargile-duzenle', 'nargileler'));
    }
    regOrLazy('nargileSiparisler', 'nargile-siparisler', '/nargile-siparisler');
    regOrLazy('duyurular', 'duyurular', '/duyurular');
    regOrLazy('slider', 'slider', '/slider');
    regOrLazy('finansGiderler', 'finans-giderler', '/finans-giderler');
    regOrLazy('personelRapor', 'personel-rapor', '/personel-rapor');
    regOrLazy('personelMesai', 'personel-mesai', '/personel-mesai');
    regOrLazy('kuponlar', 'kuponlar', '/kuponlar');
    regOrLazy('joker', 'joker', '/joker');
    regOrLazy('jokerAyarlar', 'joker-ayarlar', '/joker-ayarlar');
    regOrLazy('etkinlikler', 'etkinlikler', '/etkinlikler');
    regOrLazy('gununMenuleri', 'gunun-menuleri', '/gunun-menuleri');
    if (P.odemeYontemleri) {
      reg(P.odemeYontemleri);
      window.GmRouter.register({
        name: 'odeme-yontemi-duzenle',
        path: '/odeme-yontemi-duzenle',
        mount: P.odemeYontemleri.mount,
        unmount: P.odemeYontemleri.unmount,
      });
    } else {
      regOrLazy('odemeYontemleri', 'odeme-yontemleri', '/odeme-yontemleri');
      if (window.GmLazyPages) {
        reg(window.GmLazyPages.lazyPage('odeme-yontemi-duzenle', '/odeme-yontemi-duzenle', 'odemeYontemleri'));
      }
    }
    regOrLazy('rezervasyonAyarlar', 'rezervasyon-ayarlar', '/rezervasyon-ayarlar');
    regOrLazy('selfServisAyar', 'self-servis-ayar', '/self-servis-ayar');
    regOrLazy('menuDiller', 'menu-diller', '/menu-diller');
    regOrLazy('sepetKampanyalari', 'sepet-kampanyalari', '/sepet-kampanyalari');
    regOrLazy('menuPopup', 'menu-popup', '/menu-popup');
    regOrLazy('anons', 'anons', '/anons');
    regOrLazy('sadakatAyarlar', 'sadakat-ayarlar', '/sadakat-ayarlar');
    regOrLazy('sadakatStatuKademeleri', 'sadakat-statu-kademeleri', '/sadakat-statu-kademeleri');
    if (P.boardingAyar) {
      reg(P.boardingAyar);
      window.GmRouter.register({
        name: 'tv-menu',
        path: '/tv-menu',
        mount: P.boardingAyar.mount,
        unmount: P.boardingAyar.unmount,
      });
    } else {
      regOrLazy('boardingAyar', 'boarding-ayar', '/boarding-ayar');
      if (window.GmLazyPages) {
        reg(window.GmLazyPages.lazyPage('tv-menu', '/tv-menu', 'boardingAyar'));
      }
    }
    if (P.sosyalMedya) {
      reg(P.sosyalMedya);
      window.GmRouter.register({
        name: 'instagram-bagla',
        path: '/instagram-bagla',
        mount: P.sosyalMedya.mount,
        unmount: P.sosyalMedya.unmount,
      });
    } else {
      regOrLazy('sosyalMedya', 'sosyal-medya', '/sosyal-medya');
      if (window.GmLazyPages) {
        reg(window.GmLazyPages.lazyPage('instagram-bagla', '/instagram-bagla', 'sosyalMedya'));
      }
    }
    regOrLazy('isBasvuruIlanlar', 'is-basvuru-ilanlar', '/is-basvuru-ilanlar');
    regOrLazy('isBasvuruBasvurular', 'is-basvuru-basvurular', '/is-basvuru-basvurular');
    if (P.urunAiVideo) {
      reg(P.urunAiVideo);
      window.GmRouter.register({
        name: 'ai-video',
        path: '/ai-video',
        mount: P.urunAiVideo.mount,
        unmount: P.urunAiVideo.unmount,
      });
    } else {
      regOrLazy('urunAiVideo', 'urun-ai-video', '/urun-ai-video');
      if (window.GmLazyPages) {
        reg(window.GmLazyPages.lazyPage('ai-video', '/ai-video', 'urunAiVideo'));
      }
    }
    regOrLazy('kioskSayfaAyar', 'kiosk-sayfa-ayar', '/kiosk-sayfa-ayar');
    regOrLazy('zincirSubeler', 'zincir-subeler', '/zincir-subeler');
    regOrLazy('zincirRaporlar', 'zincir-raporlar', '/zincir-raporlar');
    regOrLazy('entegrasyonParasut', 'entegrasyon-parasut', '/entegrasyon-parasut');
    regOrLazy('entegrasyonNetgsm', 'entegrasyon-netgsm', '/entegrasyon-netgsm');
    regOrLazy('menuTemalar', 'menu-temalar', '/menu-temalar');
    regOrLazy('modulMagazasi', 'modul-magazasi', '/modul-magazasi');
    regOrLazy('market', 'market', '/market');
    if (P.paket) {
      reg(P.paket);
      window.GmRouter.register({
        name: 'paketler',
        path: '/paketler',
        mount: P.paket.mount,
        unmount: P.paket.unmount,
      });
    } else {
      regOrLazy('paket', 'paket', '/paket');
      if (window.GmLazyPages) {
        reg(window.GmLazyPages.lazyPage('paketler', '/paketler', 'paket'));
      }
    }
    regOrLazy('teklifler', 'teklifler', '/teklifler');
    regOrLazy('davet', 'davet', '/davet');
    regOrLazy('entegrasyonPaketleri', 'entegrasyon-paketleri', '/entegrasyon-paketleri');
    regOrLazy('personelGorevler', 'personel-gorevler', '/personel-gorevler');
    regOrLazy('personelGorevAyarlar', 'personel-gorev-ayarlar', '/personel-gorev-ayarlar');
    regOrLazy('smsBakiye', 'sms-bakiye', '/sms-bakiye');
    regOrLazy('kampanyaSms', 'kampanya-sms', '/kampanya-sms');
    regOrLazy('akilliAnaliz', 'akilli-analiz', '/akilli-analiz');
    regOrLazy('menuZiyaretciAnaliz', 'menu-ziyaretci-analiz', '/menu-ziyaretci-analiz');
    regOrLazy('qrYazdir', 'qr-yazdir', '/qr-yazdir');
    regOrLazy('menuGeriBildirimler', 'menu-geri-bildirimler', '/menu-geri-bildirimler');
    regOrLazy('menuAsistan', 'menu-asistan', '/menu-asistan');
    regOrLazy('moduller', 'moduller', '/moduller');
    regOrLazy('wiki', 'wiki', '/wiki');

    (P.genericDefs || []).forEach(function (d) {
      window.GmRouter.register({
        name: d.name,
        path: d.path,
        mount: function (el, params) {
          d.mount(el, params);
        },
        unmount: function () {
          document.body.classList.remove('gm-route-fullscreen');
          if (typeof window.GmPages.clearGenericBodyClass === 'function') {
            window.GmPages.clearGenericBodyClass();
          }
        },
      });
    });
  }

  window.GmRegisterDeferredRoutes = registerRoutes;

  window.GmSpaOnRoute = function (name) {
    var layout = document.getElementById('gm-layout-dashboard');
    var sidebar = document.getElementById('gm-sidebar');
    var footer = document.getElementById('gm-footer');
    var header = document.getElementById('gm-header');
    var isDash = name === 'dashboard';
    /* Masalar / masa-detay / siparişler / diğer Pro sayfalar kendi chrome’larını kullanır */
    var isOwnChrome = !isDash;
    if (layout) {
      layout.classList.toggle('is-dashboard', isDash);
      layout.classList.toggle('is-page', !isDash);
    }
    document.body.classList.toggle('gm-shell-compact', isOwnChrome);
    if (sidebar) sidebar.style.display = isDash ? '' : 'none';
    if (footer) footer.style.display = isDash ? '' : 'none';
    if (header) header.style.display = isOwnChrome ? 'none' : '';
    var sub = document.getElementById('kd-page-subtitle');
    if (sub && isDash) sub.textContent = 'Ana Sayfa';
    if (isOwnChrome && window.GmHeaderStatus && typeof window.GmHeaderStatus.hydrate === 'function') {
      window.setTimeout(function () {
        try {
          window.GmHeaderStatus.hydrate();
        } catch (eHyd) {
          /* ignore */
        }
      }, 0);
    }
  };

  function setSoftStatus(label, tone) {
    var el = document.getElementById('kd-soft-lbl');
    var btn = document.getElementById('kd-soft-status-btn');
    if (el) el.textContent = label == null ? '' : String(label);
    if (!btn) return;
    btn.classList.remove('is-ok', 'is-warn', 'is-busy', 'is-err');
    if (tone) btn.classList.add(tone);
  }

  function desktopSettings() {
    var boot = window.GM_DESKTOP_BOOTSTRAP || {};
    return boot.settings && typeof boot.settings === 'object' ? boot.settings : {};
  }

  function cleanLanIp(ip) {
    var s = String(ip || '').trim();
    if (!s || s === '0.0.0.0' || s.indexOf('127.') === 0 || s.indexOf('169.254.') === 0) {
      return '';
    }
    return s;
  }

  function applyLanStatus(lan) {
    var wrap = document.getElementById('kd-lan-status');
    var el = document.getElementById('kd-lan-lbl');
    lan = lan || {};
    var s = desktopSettings();
    var candidates = Array.isArray(lan.candidates) ? lan.candidates : [];
    var ip = cleanLanIp(lan.ip);
    if (!ip) ip = cleanLanIp(s.lanPreferredIp);
    if (!ip && candidates.length) {
      for (var i = 0; i < candidates.length; i++) {
        ip = cleanLanIp(typeof candidates[i] === 'string' ? candidates[i] : candidates[i] && candidates[i].ip);
        if (ip) break;
      }
    }
    var port = Number(lan.port) || Number(s.lanPort) || 8787;
    var enabled = s.lanHubEnabled !== false;
    var running = !!lan.running;
    var label = '—';
    if (lan.url) {
      var fromUrl = String(lan.url)
        .replace(/^https?:\/\//i, '')
        .replace(/\/$/, '');
      if (fromUrl && fromUrl.indexOf('0.0.0.0') < 0) label = fromUrl;
    }
    if (label === '—' && ip && port) label = ip + ':' + port;
    if (!enabled) {
      label = 'Kapalı';
    } else if (label === '—') {
      label = running ? 'IP bekleniyor…' : 'Kapalı';
    }
    // Çalışıyorsa yeşil (IP gelmese bile); IP varsa göster
    var on = enabled && running;
    var title = on
      ? 'LAN hub aktif' + (ip ? ': ' + label : '')
      : enabled
        ? 'LAN hub ayarı açık — servis çalışmıyor'
        : 'LAN hub kapalı';
    if (window.GmHeaderStatus && typeof window.GmHeaderStatus.setLan === 'function') {
      window.GmHeaderStatus.setLan(label, on);
    } else {
      if (el) el.textContent = label;
      if (wrap) {
        wrap.classList.toggle('is-on', on);
        wrap.classList.toggle('is-off', !on);
      }
    }
    var wraps = document.querySelectorAll('#kd-lan-status, .gm-hdr-lan-status');
    for (var w = 0; w < wraps.length; w++) wraps[w].title = title;
  }

  function pickLanFromServicesPayload(res) {
    // gm-services-status → { ok, services: { lanHub } }
    // eski/bootstrap → { lanHub } veya doğrudan lanHub
    if (!res || typeof res !== 'object') return {};
    if (res.services && res.services.lanHub) return res.services.lanHub;
    if (res.lanHub) return res.lanHub;
    if ('running' in res || 'ip' in res || 'url' in res) return res;
    return {};
  }

  function refreshLanStatus() {
    var boot =
      (window.GM_DESKTOP_BOOTSTRAP && window.GM_DESKTOP_BOOTSTRAP.services) || null;
    var bootSvc = boot && boot.lanHub ? boot.lanHub : null;
    if (bootSvc) applyLanStatus(bootSvc);

    var host = window.GmHost;
    var chain = Promise.resolve();
    if (host && typeof host.getSettings === 'function') {
      chain = Promise.resolve(host.getSettings())
        .then(function (info) {
          if (!info || typeof info !== 'object') return;
          window.GM_DESKTOP_BOOTSTRAP = window.GM_DESKTOP_BOOTSTRAP || {};
          // get-settings → { settings, services } veya düz settings
          if (info.settings && typeof info.settings === 'object') {
            window.GM_DESKTOP_BOOTSTRAP.settings = info.settings;
            if (window.GmAccess && typeof window.GmAccess.syncDevice === 'function') {
              window.GmAccess.syncDevice();
            }
            if (window.GmLocalApi && typeof window.GmLocalApi.persistKitchenPrintMode === 'function') {
              window.GmLocalApi.persistKitchenPrintMode(info.settings.kitchenPrintMode);
            }
          } else if (!info.services && ('lanHubEnabled' in info || 'lanPort' in info)) {
            window.GM_DESKTOP_BOOTSTRAP.settings = info;
          }
          if (info.services && typeof info.services === 'object') {
            window.GM_DESKTOP_BOOTSTRAP.services = info.services;
            if (info.services.lanHub) applyLanStatus(info.services.lanHub);
          }
        })
        .catch(function () {});
    }

    return chain.then(function () {
      if (!host || typeof host.servicesStatus !== 'function') {
        if (!bootSvc) applyLanStatus({ running: false });
        else applyLanStatus(bootSvc);
        return null;
      }
      return Promise.resolve(host.servicesStatus())
        .then(function (res) {
          var lan = pickLanFromServicesPayload(res);
          applyLanStatus(lan);
          try {
            window.GM_DESKTOP_BOOTSTRAP = window.GM_DESKTOP_BOOTSTRAP || {};
            if (res && res.services) {
              window.GM_DESKTOP_BOOTSTRAP.services = res.services;
            } else if (lan && (lan.running != null || lan.ip || lan.url)) {
              window.GM_DESKTOP_BOOTSTRAP.services =
                window.GM_DESKTOP_BOOTSTRAP.services || {};
              window.GM_DESKTOP_BOOTSTRAP.services.lanHub = lan;
            }
          } catch (e) {}
          return lan;
        })
        .catch(function () {
          if (!bootSvc) applyLanStatus({ running: false });
          return null;
        });
    });
  }

  function applySoftCheckResult(res, opts) {
    opts = opts || {};
    var quiet = !!opts.quiet;
    if (res && res.appUpdateStarted) {
      setSoftStatus('Güncelleniyor…', 'is-busy');
      if (!quiet && window.Swal) {
        Swal.fire({
          icon: 'info',
          title: 'Güncelleniyor',
          text: (res && res.message) || 'İndirilip kuruluyor — program yeniden başlayacak.',
          allowOutsideClick: false,
          showConfirmButton: false,
        });
      }
      return;
    }
    if (!res || res.ok === false) {
      setSoftStatus('Hata', 'is-err');
      if (!quiet && window.Swal) {
        Swal.fire('Güncelleme', (res && res.message) || 'Kontrol edilemedi.', 'error');
      }
      return;
    }
    var msg = String(res.message || '');
    var reason = String(res.reason || '');
    // no_download_url = tam Setup henüz yok; UI hot-update yeter → "güncelleme var" uyarısı gösterme
    var hasUpdate =
      reason === 'deferred' ||
      reason === 'portable_zip_opened' ||
      (/yeni sürüm|sunucuda/i.test(msg) && reason !== 'no_download_url' && reason !== 'up_to_date');
    if (res.uiUpdated) {
      setSoftStatus('Güncellendi', 'is-ok');
    } else if (hasUpdate) {
      setSoftStatus('Güncelleme var', 'is-warn');
    } else {
      setSoftStatus('Güncel', 'is-ok');
    }
    if (!quiet && window.Swal) {
      if (res.uiUpdated) {
        Swal.fire({
          icon: 'success',
          title: 'Yazılım',
          text: msg || 'Arayüz güncellendi.',
          timer: 1800,
          showConfirmButton: true,
        });
      } else if (hasUpdate) {
        Swal.fire({
          icon: 'info',
          title: 'Yazılım',
          text: msg || 'Güncelleme mevcut.',
          showConfirmButton: true,
        });
      } else if (!opts.quiet) {
        Swal.fire({
          icon: 'success',
          title: 'Yazılım',
          text: msg || 'Arayüz güncel.',
          timer: 1600,
          showConfirmButton: true,
        });
      }
    }
  }

  function runSoftUpdateCheck(opts) {
    opts = opts || {};
    var host = window.GmHost;
    var btn = document.getElementById('kd-soft-status-btn');
    if (!host || typeof host.checkUpdates !== 'function') {
      setSoftStatus('—', '');
      if (!opts.quiet && window.Swal) {
        Swal.fire(
          'Yazılım',
          'Bu özellik için Gazi Menü programının yeni sürümü gerekir.',
          'info'
        );
      }
      return Promise.resolve(null);
    }
    if (btn) btn.disabled = true;
    setSoftStatus('Kontrol…', 'is-busy');
    return Promise.resolve(host.checkUpdates({ silent: false, uiOnly: true }))
      .then(function (res) {
        applySoftCheckResult(res, opts);
        return res;
      })
      .catch(function (err) {
        setSoftStatus('Hata', 'is-err');
        if (!opts.quiet && window.Swal) {
          Swal.fire('Hata', (err && err.message) || 'Güncelleme kontrol edilemedi.', 'error');
        }
        return null;
      })
      .then(function (res) {
        if (btn) btn.disabled = false;
        return res;
      });
  }

  function bindSoftStatusBtn() {
    var btn = document.getElementById('kd-soft-status-btn');
    if (!btn || btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', function () {
      runSoftUpdateCheck({ quiet: false });
    });
  }

  function startMutfakZamanliTick() {
    if (window._gmMutfakZamanliTick) return;
    window._gmMutfakZamanliTick = true;
    function tick() {
      if (typeof document !== 'undefined' && document.hidden) return;
      var yerel = false;
      try {
        var st =
          window.GmHost && typeof window.GmHost.getSettings === 'function'
            ? window.GmHost.getSettings()
            : null;
        yerel = !!(st && String(st.kitchenPrintMode || '').toLowerCase() === 'local');
      } catch (eSet) {
        /* ignore */
      }
      if (!api() || typeof api().postForm !== 'function') return;
      api()
        .postForm(
          '/islem/siparis-islem.php',
          { islem: 'mutfak_zamanli_tick', yerel_yazdir: yerel ? 1 : 0 },
          { timeoutMs: 12000 }
        )
        .then(function (res) {
          if (!res || res.durum === 'hata') return;
          var jobs = res.yerel_print_jobs;
          if (yerel && Array.isArray(jobs) && jobs.length && api().printYerelJobsFromList) {
            api()
              .printYerelJobsFromList(jobs, res.mesaj || 'Zamanlı mutfak fişi')
              .catch(function () {});
          }
          if ((Number(res.basilan) || 0) > 0) {
            try {
              window.dispatchEvent(new CustomEvent('gm-mutfak-zamanli-basildi', { detail: res }));
            } catch (eEv) {
              /* ignore */
            }
          }
        })
        .catch(function () {});
    }
    window.setTimeout(tick, 8000);
    window.setInterval(tick, 20000);
  }

  function boot() {
    window.GM_GAZISETUP_HOST = true;
    window.PANEL_WEB_ROOT = api().panelBase();
    document.documentElement.setAttribute('data-kiosk-theme', 'pro');

    var gunler = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    var aylar = [
      'Ocak',
      'Şubat',
      'Mart',
      'Nisan',
      'Mayıs',
      'Haziran',
      'Temmuz',
      'Ağustos',
      'Eylül',
      'Ekim',
      'Kasım',
      'Aralık',
    ];
    var d = new Date();
    var dateEl = document.getElementById('kd-date-label');
    if (dateEl) dateEl.textContent = d.getDate() + ' ' + aylar[d.getMonth()] + ' ' + gunler[d.getDay()];

    tickClock();
    // Saat sadece UI — anlık sipariş verisi değil; gizli sekmede durdur
    window.setInterval(function () {
      if (document.hidden) return;
      tickClock();
    }, 1000);
    setText('kd-status', '…');
    if (window.GmHeaderStatus) {
      window.GmHeaderStatus.setServer('…');
    }
    setSoftStatus('…', '');
    applyLanStatus({ running: false });
    bindSoftStatusBtn();
    try {
      if (window.GMPanelPersonelLock && typeof window.GMPanelPersonelLock.lockOnBoot === 'function') {
        window.GMPanelPersonelLock.lockOnBoot();
      }
    } catch (eLockEarly) {
      /* ignore */
    }
    if (window.GmAccess && typeof window.GmAccess.syncDevice === 'function') {
      window.GmAccess.syncDevice();
    }
    try {
      var boot0 = window.GM_DESKTOP_BOOTSTRAP || {};
      var ad0 = String(boot0.isletme_adi || window.GM_ISLETME_ADI || '').trim();
      if (ad0) {
        setText('kd-isletme-adi', ad0);
        setText('kd-weather-desc', ad0);
      }
      if (api() && typeof api().pushMusteriEkranIdle === 'function') {
        api().pushMusteriEkranIdle({ isletme: ad0 });
      }
    } catch (eIdle0) {
      /* ignore */
    }
    refreshLanStatus();
    window.setInterval(function () {
      if (document.hidden) return;
      refreshLanStatus();
    }, 30000);

    // Sidebar bildirim + sipariş sesi: WS bump anlık; kopunca 8sn yedek
    var bildirimLiveTimer = null;
    window.addEventListener('gm-live-updated', function (ev) {
      var d = (ev && ev.detail) || {};
      if (
        (d.source === 'lan_hub' || d.source === 'lan_garson') &&
        isMutfakRole() &&
        mutfakMod().bildirim
      ) {
        var onMutfak = (location.hash || '').indexOf('#/mutfak') === 0;
        if (!onMutfak) {
          var fp = 'lan:' + String(d.masa_id || 0) + ':' + String(d.rev || Date.now());
          if (lanMutfakFps.indexOf(fp) < 0) lanMutfakFps.push(fp);
        }
        renderBildirimler(lastBildirimCounts);
      }
      if (bildirimLiveTimer) return;
      bildirimLiveTimer = window.setTimeout(function () {
        bildirimLiveTimer = null;
        if (typeof window.GmRefreshBildirimler === 'function') {
          window.GmRefreshBildirimler();
        }
      }, 80);
    });
    window.setInterval(function () {
      if (document.hidden) return;
      try {
        if (api() && typeof api().isPanelLivePipelineRunning === 'function' && api().isPanelLivePipelineRunning()) {
          return;
        }
      } catch (eWs) {
        /* ignore */
      }
      if (typeof window.GmRefreshBildirimler === 'function') {
        window.GmRefreshBildirimler();
      }
    }, 8000);

    registerRoutes();
    if (window.GmLazyPages && typeof window.GmLazyPages.scheduleIdleLoad === 'function') {
      window.GmLazyPages.scheduleIdleLoad();
    }
    try {
      window.GmRouter.start(document.getElementById('app'));
    } catch (bootErr) {
      console.error('[GaziMenu] boot:', bootErr);
      if (window.GmErrorBoundary && typeof window.GmErrorBoundary.show === 'function') {
        window.GmErrorBoundary.show({
          code: 500,
          detail: String((bootErr && bootErr.message) || bootErr || ''),
        });
      }
    }
    window.addEventListener('gm-access-updated', function () {
      if (window.GmAccess && typeof window.GmAccess.applyChrome === 'function') {
        window.GmAccess.applyChrome();
      }
      sonBildirimSayilari = null;
      renderBildirimler(lastBildirimCounts);
    });
    window.addEventListener('hashchange', function () {
      if ((location.hash || '').indexOf('#/mutfak') === 0 && isMutfakRole()) {
        markMutfakNotifSeenNow();
      }
    });
    if (window.GmPaketKilit && typeof window.GmPaketKilit.checkLicense === 'function') {
      window.GmPaketKilit.checkLicense().catch(function () {
        return false;
      });
      window.setInterval(function () {
        if (window.GmPaketKilit) window.GmPaketKilit.checkLicense();
      }, 5 * 60 * 1000);
    }
    loadMeta()
      .catch(function () {
        return null;
      })
      .then(function (meta) {
        try {
          if (window.GmPaketKilit && meta) window.GmPaketKilit.maybeFromPayload(meta);
        } catch (eMetaLock) {
          /* ignore */
        }
        if (window.GmHeaderStatus) {
          window.GmHeaderStatus.setServer(window.GM_CSRF_TOKEN ? 'ONLINE' : 'HATA');
          window.GmHeaderStatus.setNet(window.GM_CSRF_TOKEN ? 'ONLINE' : 'HATA');
        } else {
          setText('kd-status', window.GM_CSRF_TOKEN ? 'ONLINE' : 'HATA');
          setText('kd-net-lbl', window.GM_CSRF_TOKEN ? 'ONLINE' : 'HATA');
        }
        refreshLanStatus();
        window.setTimeout(function () {
          runSoftUpdateCheck({ quiet: true, uiOnly: true });
        }, 10000);
        try {
          if (api() && typeof api().pushMusteriEkranIdle === 'function') {
            api().pushMusteriEkranIdle({
              isletme: (meta && (meta.isletme_adi || meta.isletme)) || '',
            });
          }
        } catch (eMe) {
          /* ignore */
        }
        try {
          if (window.GMPanelPersonelLock && typeof window.GMPanelPersonelLock.syncStatus === 'function') {
            window.GMPanelPersonelLock.syncStatus();
          }
        } catch (eLock) {
          /* ignore */
        }
        if (!(window.GmPaketKilit && window.GmPaketKilit.isLocked())) {
          window.setTimeout(function () {
            try {
              if (typeof api().flushOutbox === 'function') api().flushOutbox();
              if (typeof api().startBackgroundLiveSync === 'function') {
                api().startBackgroundLiveSync();
              }
            } catch (eLive) {}
          }, 700);
          window.setTimeout(function () {
            try {
              if (typeof api().warmMasalarBoard === 'function') api().warmMasalarBoard();
            } catch (eBoard) {}
          }, 1600);
          window.setTimeout(function () {
            try {
              api().fetchBootstrap({ allowStale: true });
            } catch (eWarm) {}
          }, 2800);
          try {
            if (window.GmIsGunu && typeof window.GmIsGunu.startGunSonuWatch === 'function') {
              window.GmIsGunu.startGunSonuWatch();
            }
          } catch (eIg) {}
          try {
            if (typeof startMutfakZamanliTick === 'function') startMutfakZamanliTick();
          } catch (eZf) {}
        }
        try {
          window.addEventListener('online', function () {
            if (window.GmHeaderStatus) {
              window.GmHeaderStatus.setServer('ONLINE');
              window.GmHeaderStatus.setNet('ONLINE');
            } else {
              setText('kd-status', 'ONLINE');
              setText('kd-net-lbl', 'ONLINE');
            }
            if (typeof api().flushOutbox !== 'function') return;
            api()
              .flushOutbox()
              .then(function (r) {
                try {
                  window.dispatchEvent(
                    new CustomEvent('gm-outbox-flushed', { detail: r || {} })
                  );
                } catch (eEv) {
                  /* ignore */
                }
                try {
                  api().fetchBootstrap({ force: true });
                  api().warmMasalarBoard();
                } catch (eWarm2) {
                  /* ignore */
                }
              });
          });
          window.addEventListener('offline', function () {
            if (window.GmHeaderStatus) {
              window.GmHeaderStatus.setServer('OFFLINE');
              window.GmHeaderStatus.setNet('OFFLINE');
            } else {
              setText('kd-status', 'OFFLINE');
              setText('kd-net-lbl', 'OFFLINE');
            }
          });
          window.addEventListener('gm-outbox-pin-iste', function (ev) {
            var detail = (ev && ev.detail) || {};
            var item = detail.item || null;
            var msg = detail.mesaj || 'Bekleyen işlem için PIN gerekli';
            if (!item || !item.fields) {
              if (window.GmNotify && window.GmNotify.toast) window.GmNotify.toast(msg, 'warning');
              return;
            }
            if (!window.Swal) {
              if (window.GmNotify && window.GmNotify.toast) window.GmNotify.toast(msg, 'warning');
              return;
            }
            if (window._gmOutboxPinOpen) return;
            window._gmOutboxPinOpen = true;
            Swal.fire({
              title: 'Yetki PIN',
              input: 'password',
              inputPlaceholder: 'PIN',
              text: msg,
              showCancelButton: true,
              confirmButtonText: 'Onayla',
              cancelButtonText: 'Sonra',
              confirmButtonColor: '#1976d2',
            })
              .then(function (r) {
                window._gmOutboxPinOpen = false;
                if (!r.isConfirmed || !r.value) return;
                var pin = String(r.value);
                var opId = item.fields && item.fields.client_operation_id;
                if (opId && api().patchOutboxMutationFields) {
                  api().patchOutboxMutationFields(opId, { pin: pin });
                } else if (item.fields) {
                  item.fields.pin = pin;
                }
                if (typeof api().flushOutbox === 'function') {
                  api().flushOutbox();
                }
              })
              .catch(function () {
                window._gmOutboxPinOpen = false;
              });
          });
        } catch (eOnline) {
          /* ignore */
        }
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window, document);
