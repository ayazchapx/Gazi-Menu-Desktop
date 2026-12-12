/**
 * POS erişim: cihaz rolü (kasa / garson kiosk) ∩ oturumdaki kullanıcı yetkisi.
 * Yetkisiz kart, chrome ve butonlar gizlenir; hash ile de açılamaz.
 */
(function (window, document) {
  'use strict';

  var ALWAYS_ROUTES = {
    '/dashboard': true,
    '/destek': true,
  };

  var QR_KATALOG_BLOCKED_ACTIONS = {
    masalar: true,
    siparisler: true,
    mutfak: true,
    garson: true,
    hesap: true,
    odeme: true,
    hizli_siparis: true,
    paket: true,
    istek_parcalar: true,
    katlar: true,
  };

  var QR_KATALOG_BLOCKED_ROUTES = {
    '/masalar': true,
    '/masa': true,
    '/katlar': true,
    '/siparisler': true,
    '/mutfak': true,
    '/garson': true,
    '/hesap': true,
    '/hizli-siparis': true,
    '/paket-siparis': true,
    '/paket': true,
    '/istek-parcalar': true,
    '/self-servis': true,
  };

  var ROLE_ACTIONS = {
    admin: '*',
    sahip: '*',
    yonetici: '*',
    yönetici: '*',
    mudur: '*',
    müdür: '*',
    kasiyer: {
      dashboard: true,
      masalar: true,
      siparisler: true,
      garson: true,
      odeme: true,
      hesap: true,
      paket: true,
      hizli_siparis: true,
      is_gunu: true,
      gecmis: true,
      musteriler: true,
      cariler: true,
      iade: true,
      indirim: true,
      bol: true,
      iptal: true,
      servis: true,
      bahsis: true,
      yazdir: true,
      masa_aktar: true,
      hesap_aktar: true,
    },
    garson: {
      dashboard: true,
      masalar: true,
      siparisler: true,
      garson: true,
      iade: true,
    },
    barista: {
      dashboard: true,
      masalar: true,
      siparisler: true,
      garson: true,
    },
    dj: {
      dashboard: true,
      istek_parcalar: true,
    },
    mutfak: {
      dashboard: true,
      mutfak: true,
      recete_view: true,
    },
    kurye: {
      dashboard: true,
      paket: true,
    },
  };

  var PAGE_TO_ROUTE = {
    masalar: '/masalar',
    masa: '/masalar',
    'masa-detay': '/masalar',
    siparisler: '/siparisler',
    mutfak: '/mutfak',
    'mutfak-siparis-tahta': '/mutfak',
    garson: '/garson',
    hesap: '/hesap',
    'hizli-siparis': '/hizli-siparis',
    hizli_siparis: '/hizli-siparis',
    hizli_satis: '/hizli-siparis',
    'hizli-satis': '/hizli-siparis',
    'paket-siparis': '/paket-siparis',
    paket_siparis: '/paket-siparis',
    paket: '/paket-siparis',
    'online-siparis': '/paket-siparis',
    ayarlar: '/ayarlar',
    'is-gunu': '/is-gunu',
    is_gunu: '/is-gunu',
    raporlar: '/raporlar',
    'gecmis-adisyonlar': '/gecmis-adisyonlar',
    kullanicilar: '/kullanicilar',
    personel: '/kullanicilar',
    'personel-mesai': '/personel-mesai',
    personel_mesai: '/personel-mesai',
    urunler: '/urunler',
    'urun-recete': '/urun-recete',
    urun_recete: '/urun-recete',
    'urun-recete-goruntule': '/urun-recete-goruntule',
    urun_recete_goruntule: '/urun-recete-goruntule',
    kategoriler: '/kategoriler',
    yazicilar: '/yazicilar',
    'yazicilar-mutfak': '/yazicilar-mutfak',
    'fis-sablonlari': '/fis-sablonlari',
    fis_sablonlari: '/fis-sablonlari',
    'fis-tasarimci': '/fis-sablonlari',
    stok: '/stok',
    'toplu-stok': '/toplu-stok',
    musteriler: '/musteriler',
    cariler: '/cariler',
    veresiye: '/cariler',
    okc: '/okc',
    'kiosk-sayfa-ayar': '/kiosk-sayfa-ayar',
    kiosk_sayfa_ayar: '/kiosk-sayfa-ayar',
    katlar: '/katlar',
    destek: '/destek',
    'istek-parcalar': '/istek-parcalar',
    istek_parcalar: '/istek-parcalar',
    istek_parca: '/istek-parcalar',
    dashboard: '/dashboard',
    'kiosk-dashboard': '/dashboard',
    'personel-gorevler': '/personel-gorevler',
    personel_gorevler: '/personel-gorevler',
    'personel-gorev-ayarlar': '/personel-gorev-ayarlar',
    personel_gorev_ayarlar: '/personel-gorev-ayarlar',
    'sms-bakiye': '/sms-bakiye',
    'kampanya-sms': '/kampanya-sms',
  };

  var ROUTE_ACTION = {
    '/masalar': 'masalar',
    '/masa': 'masalar',
    '/katlar': 'katlar',
    '/siparisler': 'siparisler',
    '/mutfak': 'mutfak',
    '/garson': 'garson',
    '/hesap': 'hesap',
    '/hizli-siparis': 'hizli_siparis',
    '/paket-siparis': 'paket',
    '/paket': 'paket',
    '/paketler': 'paket',
    '/teklifler': 'paket',
    '/istek-parcalar': 'istek_parcalar',
    '/ayarlar': 'ayarlar',
    '/is-gunu': 'is_gunu',
    '/raporlar': 'raporlar',
    '/gecmis-adisyonlar': 'gecmis',
    '/analiz': 'raporlar',
    '/kullanicilar': 'kullanicilar',
    '/personel-mesai': 'kullanicilar',
    '/urunler': 'urunler',
    '/kategoriler': 'urunler',
    '/recete': 'urunler',
    '/urun-recete': 'urunler',
    '/urun-recete-goruntule': 'recete_view',
    '/yazicilar': 'yazicilar',
    '/yazicilar-mutfak': 'yazicilar',
    '/fis-tasarimci': 'yazicilar',
    '/fis-sablonlari': 'yazicilar',
    '/stok': 'stok',
    '/toplu-stok': 'stok',
    '/musteriler': 'musteriler',
    '/cariler': 'cariler',
    '/okc': 'okc',
    '/okc-paket': 'okc',
    '/kiosk-sayfa-ayar': 'ayarlar',
    '/self-servis-ayar': 'ayarlar',
    '/pazarlama': 'ayarlar',
    '/personel-gorevler': 'ayarlar',
    '/personel-gorev-ayarlar': 'ayarlar',
    '/sms-bakiye': 'ayarlar',
    '/kampanya-sms': 'ayarlar',
  };

  var KEY_TO_ACTION = {
    masalar: 'masalar',
    masa: 'masalar',
    katlar: 'katlar',
    kat: 'katlar',
    gecmis: 'gecmis',
    gecmis_adisyonlar: 'gecmis',
    'gecmis-adisyonlar': 'gecmis',
    siparis: 'siparisler',
    siparisler: 'siparisler',
    mutfak: 'mutfak',
    'mutfak-siparis-tahta': 'mutfak',
    garson: 'garson',
    odeme: 'odeme',
    odeme_al: 'odeme',
    kasa: 'odeme',
    hesap: 'hesap',
    hesap_kapat: 'odeme',
    paket: 'paket',
    paket_siparis: 'paket',
    hizli_siparis: 'hizli_siparis',
    'hizli-siparis': 'hizli_siparis',
    istek_parca: 'istek_parcalar',
    istek_parcalar: 'istek_parcalar',
    'istek-parcalar': 'istek_parcalar',
    ayarlar: 'ayarlar',
    settings: 'ayarlar',
    is_gunu: 'is_gunu',
    'is-gunu': 'is_gunu',
    rapor: 'raporlar',
    raporlar: 'raporlar',
    personel: 'kullanicilar',
    kullanicilar: 'kullanicilar',
    urun: 'urunler',
    urunler: 'urunler',
    recete: 'recete_view',
    recete_view: 'recete_view',
    urun_recete_goruntule: 'recete_view',
    'urun-recete-goruntule': 'recete_view',
    yazici: 'yazicilar',
    yazicilar: 'yazicilar',
    lan: 'lan',
    yazilim: 'yazilim',
    ikram: 'ikram',
    iade: 'iade',
    iskonto: 'indirim',
    indirim: 'indirim',
    bol: 'bol',
    iptal: 'iptal',
    servis: 'servis',
    bahsis: 'servis',
    yazdir: 'yazdir',
    stok: 'stok',
    musteriler: 'musteriler',
    cariler: 'cariler',
    okc: 'okc',
  };

  var state = {
    ready: false,
    userRole: '',
    yetkiler: null,
    kioskPages: null,
    actions: null,
    sessionOverride: false,
    qrKatalog: false,
  };

  var PERSONEL_STORE = 'gm-access-personel';

  function norm(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .trim()
      .replace(/\.php$/i, '')
      .replace(/^#/, '')
      .replace(/^\/+/, '')
      .replace(/-/g, '_');
  }

  function pathBase(path) {
    var p = String(path || '').replace(/^#/, '');
    var q = p.indexOf('?');
    if (q >= 0) p = p.slice(0, q);
    if (p.charAt(0) !== '/') p = '/' + p;
    p = p.replace(/\/+$/, '') || '/dashboard';
    if (p.indexOf('/masa/') === 0) return '/masa';
    var bits = p.split('/');
    if (bits.length > 2) return '/' + bits[1];
    return p;
  }

  function deviceSettings() {
    var boot = window.GM_DESKTOP_BOOTSTRAP || {};
    var s = (boot.settings && typeof boot.settings === 'object' ? boot.settings : {}) || {};
    return s;
  }

  function deviceRole() {
    var r = String(deviceSettings().deviceRole || 'kasa').toLowerCase();
    return r === 'garson' ? 'garson' : 'kasa';
  }

  function foldRol(rol) {
    var r = String(rol || '')
      .toLowerCase()
      .trim()
      .replace(/i\u0307/g, 'i')
      .replace(/ı/g, 'i')
      .replace(/İ/g, 'i')
      .replace(/ş/g, 's')
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c');
    return r;
  }

  function userRoleBucket(rol) {
    var r = foldRol(rol);
    if (!r) return '';
    if (
      r === 'admin' ||
      r === 'sahip' ||
      r === 'yonetici' ||
      r === 'mudur' ||
      r.indexOf('yonetici') >= 0 ||
      r.indexOf('mudur') >= 0 ||
      r.indexOf('manager') >= 0 ||
      r.indexOf('owner') >= 0
    ) {
      return 'admin';
    }
    if (
      r === 'kasiyer' ||
      r === 'kasa' ||
      r.indexOf('kasiyer') >= 0 ||
      r.indexOf('cashier') >= 0 ||
      /\bkasa\b/.test(r)
    ) {
      return 'kasiyer';
    }
    if (r === 'garson' || r === 'waiter' || r === 'personel' || r.indexOf('garson') >= 0) return 'garson';
    if (r === 'barista' || r.indexOf('barista') >= 0) return 'barista';
    if (r === 'dj' || r.indexOf('dj') >= 0 || r.indexOf('diskjokey') >= 0 || r.indexOf('muzik') >= 0) {
      return 'dj';
    }
    if (r === 'mutfak' || r.indexOf('mutfak') >= 0 || r === 'kitchen' || r === 'asci') return 'mutfak';
    if (r === 'kurye' || r === 'courier' || r === 'kuryeci' || r.indexOf('kurye') >= 0 || r.indexOf('courier') >= 0) {
      return 'kurye';
    }
    return r;
  }

  function canSeeAdisyonToplam() {
    var b = userRoleBucket(state.userRole);
    return b === 'admin' || b === 'kasiyer';
  }

  function collectKeys(meta) {
    var out = [];
    if (!meta || typeof meta !== 'object') return out;
    var lists = [meta.yetkiler, meta.yetki_keys, meta.izinler, meta.sayfalar, meta.pages, meta.yetki_json];
    lists.forEach(function (list) {
      if (typeof list === 'string') {
        try {
          list = JSON.parse(list);
        } catch (e) {
          list = String(list)
            .split(/[,;\s]+/)
            .filter(Boolean);
        }
      }
      if (!Array.isArray(list)) return;
      list.forEach(function (item) {
        if (item == null) return;
        if (typeof item === 'object') {
          var k = item.key || item.id || item.page || item.kod;
          if (k) out.push(String(k));
          return;
        }
        out.push(String(item));
      });
    });
    return out;
  }

  function collectKioskPages(meta) {
    var list = meta && (meta.kiosk_sayfalar || meta.kiosk_pages);
    if (!Array.isArray(list) || !list.length) return null;
    var set = {};
    list.forEach(function (p) {
      var k = norm(typeof p === 'object' ? p.page || p.key || '' : p);
      if (k) set[k] = true;
    });
    return Object.keys(set).length ? set : null;
  }

  function readPersonelStore() {
    try {
      if (window.GmHost && typeof window.GmHost.personelOverrideGet === 'function') {
        var disk = window.GmHost.personelOverrideGet();
        if (disk && typeof disk === 'object' && disk.kullanici_rol) return disk;
      }
    } catch (eH) {
      /* ignore */
    }
    try {
      var raw = sessionStorage.getItem(PERSONEL_STORE) || localStorage.getItem(PERSONEL_STORE);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function writePersonelStore(payload) {
    var json = JSON.stringify(payload || {});
    try {
      sessionStorage.setItem(PERSONEL_STORE, json);
    } catch (e1) {
      /* ignore */
    }
    try {
      localStorage.setItem(PERSONEL_STORE, json);
    } catch (e2) {
      /* ignore */
    }
    try {
      if (window.GmHost && typeof window.GmHost.personelOverrideSet === 'function') {
        window.GmHost.personelOverrideSet(payload || {});
      }
    } catch (eH) {
      /* ignore */
    }
  }

  function restorePersonelOverride() {
    var saved = readPersonelStore();
    if (!saved || !saved.kullanici_rol) return;
    state.sessionOverride = true;
    state.userRole = String(saved.kullanici_rol || '');
    state.yetkiler = Array.isArray(saved.yetkiler) ? saved.yetkiler : [];
  }

  function actionsFromKeys(keys) {
    if (!keys || !keys.length) return null;
    var actions = { dashboard: true };
    var hit = false;
    keys.forEach(function (raw) {
      var k = norm(raw);
      if (!k) return;
      hit = true;
      if (KEY_TO_ACTION[k]) {
        actions[KEY_TO_ACTION[k]] = true;
      }
      if (k.indexOf('odeme') >= 0 || k.indexOf('kasa') >= 0) actions.odeme = true;
      if (k.indexOf('ayar') >= 0) actions.ayarlar = true;
      if (k.indexOf('rapor') >= 0) actions.raporlar = true;
      if (k.indexOf('personel') >= 0 || k.indexOf('kullanici') >= 0) actions.kullanicilar = true;
      if (k.indexOf('masa') >= 0) actions.masalar = true;
      if (k.indexOf('siparis') >= 0) actions.siparisler = true;
      var page = k.replace(/_/g, '-');
      if (PAGE_TO_ROUTE[k] || PAGE_TO_ROUTE[page]) {
        var route = PAGE_TO_ROUTE[k] || PAGE_TO_ROUTE[page];
        var act = ROUTE_ACTION[pathBase(route)];
        if (act) actions[act] = true;
      }
    });
    if (actions.ayarlar) {
      actions.lan = true;
      actions.yazilim = true;
      actions.okc = true;
    }
    if (actions.hesap) actions.odeme = true;
    if (actions.odeme) {
      actions.hesap = true;
      actions.bol = true;
    }
    return hit ? actions : null;
  }

  function actionsFromRole(role) {
    var bucket = userRoleBucket(role);
    var preset = ROLE_ACTIONS[foldRol(role)] || ROLE_ACTIONS[bucket];
    if (preset === '*') return '*';
    if (preset && typeof preset === 'object') return Object.assign({ dashboard: true }, preset);
    return null;
  }

  function escText(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyPersonelChrome() {
    if (!state.sessionOverride) return;
    var saved = readPersonelStore();
    var name = saved && saved.kullanici_adi ? String(saved.kullanici_adi).trim() : '';
    if (!name) return;
    var u = document.getElementById('kd-user-name');
    if (u) u.innerHTML = escText(name) + '<small>Değiştir</small>';
  }

  function rebuild() {
    var fromKeys = actionsFromKeys(state.yetkiler);
    var fromRole = actionsFromRole(state.userRole);
    var bucket = userRoleBucket(state.userRole);
    // Personel kilidi + restart: kasa sahibinin yetki listesi garsonu yöneticiye çevirmesin.
    // PHP bootstrap çoğu zaman rol=garson + tam yetki anahtarları gönderiyor; anahtarlar kazanırsa
    // isim "garson demo" kalır, menü yönetici olur.
    if (state.sessionOverride || (bucket && bucket !== 'admin')) {
      state.actions = fromRole || Object.assign({ dashboard: true }, ROLE_ACTIONS.garson);
    } else if (fromKeys) {
      state.actions = fromKeys;
    } else if (fromRole) {
      state.actions = fromRole;
    } else {
      state.actions = '*';
    }
    if (deviceRole() === 'garson' && state.actions !== '*') {
      delete state.actions.lan;
      delete state.actions.yazilim;
      delete state.actions.okc;
    }
    if (state.actions !== '*' && state.actions.ayarlar) {
      state.actions.lan = deviceRole() === 'kasa';
      state.actions.yazilim = true;
    }
    if (state.actions !== '*') {
      if (bucket !== 'admin') delete state.actions.ayarlar;
      if (bucket !== 'admin') delete state.actions.ikram;
      if (bucket !== 'admin' && bucket !== 'kasiyer') delete state.actions.is_gunu;
      if (bucket !== 'admin' && bucket !== 'kasiyer' && bucket !== 'garson') {
        delete state.actions.iade;
      }
    }
    state.ready = true;
    applyChrome();
    applyPersonelChrome();
    try {
      document.body.setAttribute('data-gm-device-role', deviceRole());
      document.body.setAttribute('data-gm-user-role', userRoleBucket(state.userRole) || '');
      document.body.classList.toggle('gm-hide-adisyon-toplam', !canSeeAdisyonToplam());
    } catch (e) {
      /* ignore */
    }
    try {
      window.dispatchEvent(new CustomEvent('gm-access-updated'));
    } catch (eEv) {
      /* ignore */
    }
  }

  function can(action) {
    var a = String(action || '').toLowerCase().trim();
    if (!a || a === 'dashboard') return true;
    if (!state.ready) return false;
    if (state.qrKatalog && QR_KATALOG_BLOCKED_ACTIONS[a]) return false;
    var bucket = userRoleBucket(state.userRole);
    if (a === 'ayarlar') return bucket === 'admin';
    if (a === 'ikram') return bucket === 'admin';
    if (a === 'iade') return bucket === 'admin' || bucket === 'kasiyer' || bucket === 'garson';
    if (a === 'is_gunu') return bucket === 'admin' || bucket === 'kasiyer';
    if (a === 'masa_aktar' || a === 'hesap_aktar') return bucket === 'admin' || bucket === 'kasiyer';
    if (state.actions === '*') {
      if ((a === 'lan' || a === 'yazilim') && deviceRole() === 'garson' && !canUserAdmin()) {
        return false;
      }
      if (a === 'lan' && deviceRole() === 'garson') return false;
      return true;
    }
    if (a === 'lan') return !!state.actions.lan || (!!state.actions.ayarlar && deviceRole() === 'kasa');
    if (a === 'yazilim') return !!state.actions.yazilim || !!state.actions.ayarlar;
    return !!state.actions[a];
  }

  function canUserAdmin() {
    return userRoleBucket(state.userRole) === 'admin';
  }

  function canPage(pageKey) {
    var key = norm(pageKey).replace(/^panel_/, '');
    if (!key) return canRoute('/dashboard');
    if (key === 'mutfak' || key === 'mutfak-siparis-tahta' || key === 'mutfak_siparis_tahta') {
      return can('mutfak');
    }
    if (state.kioskPages && !state.kioskPages[key] && !state.kioskPages[key.replace(/_/g, '-')]) {
      if (key !== 'dashboard' && key !== 'destek') return false;
    }
    var route = PAGE_TO_ROUTE[key] || PAGE_TO_ROUTE[key.replace(/_/g, '-')] || '/' + key.replace(/_/g, '-');
    return canRoute(route);
  }

  function canRoute(path) {
    var p = pathBase(path);
    if (ALWAYS_ROUTES[p]) return true;
    if (state.qrKatalog && QR_KATALOG_BLOCKED_ROUTES[p]) return false;
    if (!state.ready) return false;
    var act = ROUTE_ACTION[p];
    if (!act) {
      if (state.actions === '*') return true;
      if (p.indexOf('/web') === 0) return can('ayarlar');
      return canUserAdmin();
    }
    return can(act);
  }

  function setHidden(el, hide) {
    if (!el) return;
    el.classList.toggle('gm-access-hide', !!hide);
    if (hide) el.setAttribute('hidden', '');
    else el.removeAttribute('hidden');
  }

  function applyChrome() {
    if (!document || !document.querySelectorAll) return;
    document.querySelectorAll('[data-gm-need]').forEach(function (el) {
      var need = String(el.getAttribute('data-gm-need') || '');
      if (!need) return;
      var ok = need.split(/[|,]/).some(function (part) {
        return can(part.trim());
      });
      setHidden(el, !ok);
    });
  }

  function applyIn(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('[data-gm-need]').forEach(function (el) {
      var need = String(el.getAttribute('data-gm-need') || '');
      var ok = need.split(/[|,]/).some(function (part) {
        return can(part.trim());
      });
      setHidden(el, !ok);
    });
  }

  function actionFromTitle(title) {
    var t = foldRol(title);
    if (!t) return '';
    if (/is.?gun/.test(t) || /gun.?sonu/.test(t)) return 'is_gunu';
    if (/ayar/.test(t)) return 'ayarlar';
    if (/istek/.test(t) && /parca/.test(t)) return 'istek_parcalar';
    if (/hizli/.test(t) && /(sat|siparis)/.test(t)) return 'hizli_siparis';
    if (/online/.test(t) || (/paket/.test(t) && /siparis/.test(t))) return 'paket';
    if (/hesap/.test(t)) return 'hesap';
    if (/garson/.test(t)) return 'garson';
    if (/rezerv/.test(t)) return 'masalar';
    if (/recete/.test(t)) return 'recete_view';
    if (/mutfak/.test(t) && !/yazici/.test(t)) return 'mutfak';
    if (/siparis/.test(t)) return 'siparisler';
    if (/masa/.test(t)) return 'masalar';
    return '';
  }

  function dummyRoute(route) {
    var r = String(route || '')
      .replace(/^#/, '')
      .split('?')[0]
      .replace(/\/+$/, '');
    return !r || r === '/' || r === '/dashboard';
  }

  function cardAllowed(c) {
    var fromTitle = actionFromTitle(c.title);
    if (fromTitle && !can(fromTitle)) return false;
    var route = String(c.route || '').trim();
    var pageKey = String(c.page || '')
      .replace(/\.php$/i, '')
      .replace(/^\/+/, '')
      .replace(/^panel\//i, '');
    if (!pageKey && c.href) {
      pageKey = String(c.href)
        .replace(/^#/, '')
        .replace(/\.php$/i, '')
        .replace(/^\/+/, '')
        .replace(/^panel\//i, '');
    }
    if (route && !dummyRoute(route)) return canRoute(route);
    if (pageKey) return canPage(pageKey);
    if (fromTitle) return can(fromTitle);
    if (route) return canRoute(route);
    return canUserAdmin();
  }

  function filterCards(cards) {
    if (!Array.isArray(cards)) return [];
    var out = [];
    cards.forEach(function (c) {
      if (!c) return;
      if (c.type === 'folder') {
        var items = filterCards(c.items || []);
        if (!items.length) return;
        var copy = Object.assign({}, c);
        copy.items = items;
        out.push(copy);
        return;
      }
      if (cardAllowed(c)) out.push(c);
    });
    return out;
  }

  function filterNotifications(items) {
    if (!Array.isArray(items)) return [];
    return items.filter(function (it) {
      return canRoute((it && it.href) || '');
    });
  }

  function applyMeta(meta) {
    if (!meta || typeof meta !== 'object') {
      rebuild();
      return;
    }
    var fromPersonel = !!meta.personel_switch;
    var rol = meta.kullanici_rol || meta.rol || meta.user_role || meta.kullaniciRol || '';
    var keys = collectKeys(meta);
    var kiosk = collectKioskPages(meta);
    if (kiosk) state.kioskPages = kiosk;
    var qrFlag = meta.qr_katalog;
    if (qrFlag == null && meta.modules && typeof meta.modules === 'object') {
      qrFlag = meta.modules.qr_katalog;
    }
    state.qrKatalog = qrFlag === true || qrFlag === 1 || qrFlag === '1';
    if (meta.modules && typeof meta.modules === 'object') {
      window.GM_MODULE_STATES = meta.modules;
    }

    if (fromPersonel) {
      state.sessionOverride = true;
      if (rol) state.userRole = String(rol);
      state.yetkiler = [];
      writePersonelStore({
        kullanici_rol: state.userRole,
        yetkiler: [],
        kullanici_id: meta.kullanici_id || meta.current_user_id || 0,
        kullanici_adi: String(meta.kullanici_adi || meta.ad_soyad || '').trim(),
      });
    } else if (!state.sessionOverride) {
      if (rol) state.userRole = String(rol);
      var bucket = userRoleBucket(state.userRole);
      if (bucket && bucket !== 'admin') {
        state.yetkiler = [];
      } else if (keys.length) {
        state.yetkiler = keys;
      }
    }
    rebuild();
  }

  function syncDevice() {
    rebuild();
  }

  function moduleFlagOn(v) {
    if (v === true || v === 1 || v === '1') return true;
    if (typeof v === 'string' && String(v).toLowerCase() === 'true') return true;
    if (v && typeof v === 'object') {
      return moduleFlagOn(v.enabled) || moduleFlagOn(v.on) || moduleFlagOn(v.value);
    }
    return false;
  }

  function moduleOn(key) {
    var m = window.GM_MODULE_STATES || {};
    return moduleFlagOn(m[key]);
  }

  restorePersonelOverride();
  if (state.sessionOverride) rebuild();

  window.GmAccess = {
    applyMeta: applyMeta,
    syncDevice: syncDevice,
    can: can,
    canRoute: canRoute,
    canPage: canPage,
    canChrome: can,
    canAction: can,
    filterCards: filterCards,
    filterNotifications: filterNotifications,
    applyChrome: applyChrome,
    applyIn: applyIn,
    deviceRole: deviceRole,
    roleBucket: function () {
      return userRoleBucket(state.userRole);
    },
    canUserAdmin: canUserAdmin,
    userRole: function () {
      return state.userRole;
    },
    hasPersonelOverride: function () {
      return !!state.sessionOverride;
    },
    peekPersonelStore: readPersonelStore,
    moduleOn: moduleOn,
    applyPersonelChrome: applyPersonelChrome,
    canSeeAdisyonToplam: canSeeAdisyonToplam,
    setHidden: setHidden,
  };
})(window, document);
