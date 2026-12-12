/**
 * Panel API client — Electron GmHost.panelFetch (session cookie) veya doğrudan fetch.
 */
(function (window) {
  'use strict';

  function panelBase() {
    var b =
      (typeof window.GM_PANEL_API_BASE === 'string' && window.GM_PANEL_API_BASE) ||
      (typeof window.PANEL_WEB_ROOT === 'string' && window.PANEL_WEB_ROOT) ||
      'https://gazimenu.com.tr/panel';
    b = String(b || '').trim().replace(/\/+$/, '');
    // SPA / pretty-URL sızıntısı: .../panel/fis-sablonlari → .../panel
    // Yoksa relative islem/* istekleri yanlış dizine kayar.
    b = b.replace(/\/(?:fis-sablonlari|fis_sablonlari|fis-tasarimci|yazicilar-mutfak|yazicilar)(?:\/.*)?$/i, '');
    b = b.replace(/\/app\/pages(?:\/.*)?$/i, '');
    if (!b) b = 'https://gazimenu.com.tr/panel';
    return b.replace(/\/+$/, '');
  }

  function siteOrigin() {
    try {
      return new URL(panelBase()).origin;
    } catch (e) {
      return 'https://gazimenu.com.tr';
    }
  }

  /** Absolute https URL for /img/... (gm-ui:// altında relative kırılır). */
  function absoluteMediaUrl(path) {
    var p = String(path || '').trim();
    if (!p) return '';
    if (/^(javascript|data|vbscript|file):/i.test(p)) return '';
    if (/^https?:\/\//i.test(p)) {
      try {
        var hu = new URL(p);
        if (hu.protocol !== 'http:' && hu.protocol !== 'https:') return '';
        return hu.href;
      } catch (eAbs) {
        return '';
      }
    }
    if (/^gm-media:/i.test(p)) {
      try {
        var gu = new URL(p);
        return siteOrigin() + gu.pathname + (gu.search || '');
      } catch (e) {
        return '';
      }
    }
    if (p.charAt(0) !== '/') p = '/' + p;
    return siteOrigin() + p;
  }

  /**
   * Ürün görseli URL.
   * Yeni Setup + gm-media varsa yerel önbellek; yoksa siteden HTTPS (görünsün).
   * opts.thumb=true → küçük önizleme (diskte .thumb.webp).
   */
  function mediaUrl(path, opts) {
    var abs = absoluteMediaUrl(path);
    if (!abs) return '';
    var wantThumb = opts && opts.thumb;
    if (window.GmHost && window.GmHost.mediaCache === true) {
      try {
        var u = new URL(abs);
        if (u.pathname.indexOf('/img/') === 0) {
          var q = u.search || '';
          if (wantThumb) {
            q = q ? q + (q.indexOf('thumb=') >= 0 ? '' : '&thumb=1') : '?thumb=1';
            if (q.charAt(0) !== '?') q = '?' + q;
          }
          return 'gm-media://local' + u.pathname + q;
        }
      } catch (e) {
        /* fall through */
      }
    }
    return abs;
  }

  /** Bootstrap gorsellerini (varsa) disk önbelleğine indir — UI thread'i kilitleme. */
  function prefetchProductMedia(bootOrUrls) {
    var urls = [];
    var seen = {};
    var slug = 'default';
    function pushPath(rel) {
      var r = String(rel || '').trim();
      if (!r || seen[r]) return;
      seen[r] = 1;
      urls.push(r.charAt(0) === '/' ? r : '/' + r);
    }
    function pushFile(folder, file) {
      var f = String(file || '').trim();
      if (!f) return;
      if (/^https?:\/\//i.test(f) || f.indexOf('/img/') === 0) {
        pushPath(f);
        return;
      }
      if (f.indexOf('/') >= 0) {
        pushPath(f.charAt(0) === '/' ? f : '/' + f);
        return;
      }
      pushPath('/img/' + folder + '/' + slug + '/' + f);
    }
    if (Array.isArray(bootOrUrls)) {
      bootOrUrls.forEach(function (x) {
        if (typeof x === 'string') pushPath(x);
        else if (x && (x.gorsel || x.resim)) pushFile('urunler', x.gorsel || x.resim);
      });
    } else if (bootOrUrls && typeof bootOrUrls === 'object') {
      slug = String(bootOrUrls.isletme_subdomain_slug || bootOrUrls.slug || 'default');
      (bootOrUrls.urunler || []).forEach(function (u) {
        pushFile('urunler', u && (u.gorsel || u.resim));
      });
      (bootOrUrls.nargileler || []).forEach(function (n) {
        pushFile('urunler', n && (n.gorsel || n.resim));
      });
    }
    if (!urls.length) return;

    // Sadece main-process disk önbelleği — renderer'da Image() yağmuru UI kasar
    function kick() {
      if (window.GmHost && typeof window.GmHost.prefetchMedia === 'function') {
        try {
          var cap = 64;
          try {
            if (window.GM_PERF_SAVER) cap = 32;
          } catch (eCap) {
            /* ignore */
          }
          window.GmHost.prefetchMedia(urls.slice(0, cap));
        } catch (e) {
          /* ignore */
        }
      }
    }
    var delay = 1800;
    try {
      if (window.GM_PERF_SAVER) delay = 6000;
    } catch (eD) {
      /* ignore */
    }
    setTimeout(kick, delay);
  }

  function panelUrl(path) {
    var p = String(path || '');
    if (/^https?:\/\//i.test(p)) {
      // Yanlış birleşmiş: .../panel/fis-sablonlari/islem/... → .../panel/islem/...
      try {
        var abs = new URL(p);
        abs.pathname = String(abs.pathname || '').replace(
          /\/panel\/(?:fis-sablonlari|fis_sablonlari|fis-tasarimci|yazicilar-mutfak|yazicilar)\/islem\//i,
          '/panel/islem/'
        );
        return abs.href;
      } catch (eAbs) {
        return p;
      }
    }
    if (p.charAt(0) !== '/') p = '/' + p;
    if (p.indexOf('/panel/') === 0 || p === '/panel') {
      return siteOrigin() + p;
    }
    if (p.indexOf('/app/pages/') === 0) {
      return panelBase() + p.replace(/^\/app\/pages/, '');
    }
    return panelBase() + p;
  }

  function baseHeaders(extra) {
    var h = {
      Accept: 'application/json',
      'X-GM-GAZISETUP': '1',
    };
    if (window.GM_CSRF_TOKEN) {
      h['X-CSRF-Token'] = String(window.GM_CSRF_TOKEN);
    }
    if (window.GM_APP_VERSION) {
      h['X-GM-App-Version'] = String(window.GM_APP_VERSION).slice(0, 32);
    }
    if (window.GM_TERMINAL_ID) {
      h['X-GM-Terminal-Id'] = String(window.GM_TERMINAL_ID).slice(0, 64);
    }
    if (extra) {
      Object.keys(extra).forEach(function (k) {
        h[k] = extra[k];
      });
    }
    return h;
  }

  function parseBody(status, ct, text) {
    if (status < 200 || status >= 300) {
      var err = new Error('http_' + status);
      err.status = status;
      err.body = text;
      try {
        var fail = JSON.parse(String(text || ''));
        if (fail && fail.reason === 'hesap_pasif') {
          try {
            window.location.href = panelBase() + '/giris';
          } catch (eLoc) {
            /* ignore */
          }
        }
      } catch (eParse) {
        /* ignore */
      }
      throw err;
    }
    var raw = String(text || '');
    ct = String(ct || '');
    function tryParse(s) {
      try {
        return JSON.parse(s);
      } catch (e) {
        return null;
      }
    }
    var parsed = tryParse(raw);
    if (parsed) return parsed;
    // Yan etki sonrası çift JSON: {"durum":"tamam"...}{"durum":"hata"...}
    var first = raw.indexOf('{');
    var last = raw.lastIndexOf('}');
    if (first >= 0 && last > first) {
      parsed = tryParse(raw.slice(first, last + 1));
      if (parsed) return parsed;
      // İlk nesneyi ayır
      var depth = 0;
      for (var i = first; i < raw.length; i++) {
        if (raw.charAt(i) === '{') depth++;
        else if (raw.charAt(i) === '}') {
          depth--;
          if (depth === 0) {
            parsed = tryParse(raw.slice(first, i + 1));
            if (parsed) return parsed;
            break;
          }
        }
      }
    }
    return { ok: false, raw: raw };
  }

  /** Gün içi POS yazımları için kısa süre — takılı istek offline kuyruğa düşsün. */
  function withTimeout(promise, timeoutMs, label) {
    var ms = Number(timeoutMs) || 0;
    if (ms <= 0 || !promise || typeof promise.then !== 'function') {
      return promise;
    }
    return new Promise(function (resolve, reject) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        var err = new Error(label || 'timeout');
        err.status = 0;
        err.code = 'timeout';
        reject(err);
      }, ms);
      promise.then(
        function (v) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(v);
        },
        function (e) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(e);
        }
      );
    });
  }

  function hostFetch(url, opts) {
    opts = opts || {};
    var host = window.GmHost;
    if (!host || typeof host.panelFetch !== 'function') {
      return null;
    }
    var p = host
      .panelFetch({
        url: url,
        method: opts.method || 'GET',
        headers: opts.headers || {},
        body: opts.body != null ? String(opts.body) : null,
        timeoutMs: opts.timeoutMs || 0,
      })
      .then(function (res) {
        var ct = (res.headers && (res.headers['content-type'] || res.headers['Content-Type'])) || '';
        return parseBody(res.status, ct, res.body || '');
      });
    return withTimeout(p, opts.timeoutMs, 'host_fetch_timeout');
  }

  function browserFetch(url, opts) {
    opts = opts || {};
    var fetchOpts = {
      method: opts.method || 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: opts.headers || {},
      body: opts.body || undefined,
    };
    var ms = Number(opts.timeoutMs) || 0;
    if (ms > 0 && typeof AbortController !== 'undefined') {
      var ctrl = new AbortController();
      fetchOpts.signal = ctrl.signal;
      setTimeout(function () {
        try {
          ctrl.abort();
        } catch (eA) {
          /* ignore */
        }
      }, ms);
    }
    var p = fetch(url, fetchOpts).then(function (r) {
      return r.text().then(function (t) {
        return parseBody(r.status, r.headers.get('content-type') || '', t);
      });
    });
    return withTimeout(p, ms, 'browser_fetch_timeout');
  }

  function request(url, opts) {
    opts = opts || {};
    var viaHost = hostFetch(url, opts);
    if (viaHost) return viaHost;
    return browserFetch(url, opts);
  }

  function fetchJson(path, opts) {
    opts = opts || {};
    return request(panelUrl(path), {
      method: opts.method || 'GET',
      headers: baseHeaders(opts.headers),
      body: opts.body || undefined,
      timeoutMs: opts.timeoutMs || 0,
    }).then(function (data) {
      try {
        if (window.GmPaketKilit && typeof window.GmPaketKilit.maybeFromPayload === 'function') {
          window.GmPaketKilit.maybeFromPayload(data);
        }
      } catch (ePk) {
        /* ignore */
      }
      return data;
    });
  }

  var dashJson = { data: null, at: 0, inflight: null };
  var DASH_MEM_MS = 2500;
  var DASH_LS_KEY = 'gm_dash_cards_v2';

  function readDashLocal() {
    try {
      var raw = window.localStorage.getItem(DASH_LS_KEY);
      var o = raw ? JSON.parse(raw) : null;
      if (o && o.ok && Array.isArray(o.cards) && o.cards.length) return o;
    } catch (e) {}
    return null;
  }

  function writeDashLocal(data) {
    if (!data || !data.ok || !Array.isArray(data.cards)) return;
    try {
      window.localStorage.setItem(
        DASH_LS_KEY,
        JSON.stringify({
          ok: true,
          cards: data.cards,
          isletme_adi: data.isletme_adi || '',
          kullanici_adi: data.kullanici_adi || '',
          csrf: data.csrf || '',
          paket_uyari: data.paket_uyari || null,
          self_servis_masa_id: data.self_servis_masa_id || 0,
          self_servis_isim_aktif: !!data.self_servis_isim_aktif,
          self_servis_sira_aktif: !!data.self_servis_sira_aktif,
          bildirimler: data.bildirimler || {},
          at: Date.now(),
        })
      );
    } catch (eLs) {}
  }

  /** Dashboard kart JSON — boot'ta çift isteği birleştirir, son kartları diske yazar. */
  function fetchDashboardJson(opts) {
    opts = opts || {};
    var force = !!opts.force;
    var now = Date.now();
    if (!force && dashJson.data && dashJson.data.ok && now - dashJson.at < DASH_MEM_MS) {
      return Promise.resolve(dashJson.data);
    }
    if (dashJson.inflight) return dashJson.inflight;
    dashJson.inflight = fetchJson('/islem/kiosk_dashboard_json.php', { timeoutMs: opts.timeoutMs || 18000 })
      .then(function (data) {
        dashJson.inflight = null;
        if (data && data.ok) {
          dashJson.data = data;
          dashJson.at = Date.now();
          writeDashLocal(data);
        }
        return data;
      })
      .catch(function (err) {
        dashJson.inflight = null;
        throw err;
      });
    return dashJson.inflight;
  }

  function peekDashboardLocal() {
    if (dashJson.data && dashJson.data.ok) return dashJson.data;
    return readDashLocal();
  }

  function postForm(path, fields, opts) {
    opts = opts || {};
    fields = fields || {};
    if (window.GmSchema && typeof window.GmSchema.sanitizeRecord === 'function') {
      fields = window.GmSchema.sanitizeRecord(fields);
    }
    var body = new URLSearchParams();
    Object.keys(fields).forEach(function (k) {
      var v = fields[k];
      if (v === undefined || v === null) return;
      if (Array.isArray(v)) {
        v.forEach(function (item) {
          body.append(k + '[]', String(item));
        });
        return;
      }
      body.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    });
    if (window.GM_CSRF_TOKEN && !fields.csrf_token) {
      body.append('csrf_token', String(window.GM_CSRF_TOKEN));
    }
    return request(panelUrl(path), {
      method: 'POST',
      headers: baseHeaders({
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Accept: '*/*',
      }),
      body: body.toString(),
      timeoutMs: opts.timeoutMs != null ? Number(opts.timeoutMs) : 0,
    }).then(function (data) {
      try {
        if (window.GmPaketKilit && typeof window.GmPaketKilit.maybeFromPayload === 'function') {
          window.GmPaketKilit.maybeFromPayload(data);
        }
      } catch (ePk2) {
        /* ignore */
      }
      return data;
    });
  }

  /** Sunucu cevap vermiyor / bozulmuş HTML — iş kuralı hatası değil, kuyruğa alınabilir. */
  function looksLikeTransientNetworkFail(res, err) {
    if (err) {
      var st = Number(err.status);
      if (err.code === 'timeout' || st === 0 || st >= 500) return true;
      var msg = String(err.message || err.code || '').toLowerCase();
      if (
        msg.indexOf('timeout') >= 0 ||
        msg.indexOf('network') >= 0 ||
        msg.indexOf('failed to fetch') >= 0 ||
        msg.indexOf('http_0') >= 0 ||
        msg.indexOf('http_5') >= 0 ||
        msg.indexOf('abort') >= 0
      ) {
        return true;
      }
    }
    if (!res) return true;
    if (res.durum === 'hata' || res.durum === 'pin_iste' || res.durum === 'okc_bekle') return false;
    if (res.durum === 'tamam' || res.ok === true || res.siparis_id || Number(res.eklenen_adet) > 0) {
      return false;
    }
    if (res.ok === false && (res.error || res.raw != null) && !res.durum) return true;
    if (res.raw != null && !res.durum) return true;
    return false;
  }

  function markPanelUnreachable() {
    try {
      if (window.GmPanelOffline && typeof window.GmPanelOffline.markServerUnreachable === 'function') {
        window.GmPanelOffline.markServerUnreachable();
      }
    } catch (eM) {
      /* ignore */
    }
  }

  function isPanelLikelyOffline() {
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    } catch (eN) {
      /* ignore */
    }
    try {
      if (typeof window.gmPanelNetDown === 'function' && window.gmPanelNetDown()) return true;
    } catch (eG) {
      /* ignore */
    }
    return false;
  }

  /** Müşteri ekranı — yerel IPC */
  function desktopTerminalId() {
    var boot = window.GM_DESKTOP_BOOTSTRAP || {};
    var tid = String(boot.terminalId || window.GM_TERMINAL_ID || '').trim();
    return tid;
  }

  function isletmeAdiForDisplay() {
    try {
      var el = document.getElementById('kd-isletme-adi');
      if (el && el.textContent) return String(el.textContent).trim();
    } catch (e1) {
      /* ignore */
    }
    var boot = window.GM_DESKTOP_BOOTSTRAP || {};
    return String(boot.isletme_adi || window.GM_ISLETME_ADI || '').trim();
  }

  function pushCustomerDisplayLocal(payload) {
    if (!(window.GmHost && typeof window.GmHost.pushCustomerDisplay === 'function')) {
      return Promise.resolve({ ok: false, reason: 'no_host' });
    }
    var body = Object.assign({ at: Date.now() }, payload || {});
    if (!body.isletme) body.isletme = isletmeAdiForDisplay();
    if (!body.mode) body.mode = 'idle';
    return Promise.resolve(window.GmHost.pushCustomerDisplay(body)).catch(function () {
      return { ok: false };
    });
  }

  function sendEkranSinyal(komut) {
    var k = String(komut || 'guncelle');
    if (k === 'ana_ekran') {
      return pushCustomerDisplayLocal({ mode: 'idle' });
    }
    return Promise.resolve({ ok: true });
  }

  function pushMusteriEkranAdisyon(detail) {
    return pushCustomerDisplayLocal(
      Object.assign({ mode: 'adisyon' }, detail && typeof detail === 'object' ? detail : {})
    );
  }

  function pushMusteriEkranIdle(extra) {
    return pushCustomerDisplayLocal(
      Object.assign({ mode: 'idle' }, extra && typeof extra === 'object' ? extra : {})
    );
  }

  function setCsrf(token) {
    if (token) window.GM_CSRF_TOKEN = String(token);
  }

  /** Ortak katalog önbelleği — sayfa geçişlerinde tekrar indirmeyi keser. */
  var BOOT_TTL_MS = 45 * 1000;
  var bootCache = { data: null, at: 0, inflight: null };
  var BOARD_LS_KEY = 'gm_masalar_board_v1';
  var OUTBOX_LS_KEY = 'gm_masa_outbox_v1';
  var ADISYON_LS_KEY = 'gm_adisyon_cache_v1';
  var boardCache = { data: null, at: 0, katId: 'tumu', filtre: 'tumu' };
  /** Kapatılan masa: sunucu hâlâ dolu dönse bile kısa süre yerelde boş tut */
  var boardLocalClearUntil = {};
  var BOARD_LOCAL_CLEAR_MS = 60000;
  var BOARD_CLEAR_LS_KEY = 'gm_board_local_clear_v1';

  function loadBoardLocalClears() {
    try {
      var packed = lsGet(BOARD_CLEAR_LS_KEY);
      if (!packed || typeof packed !== 'object') return;
      var now = Date.now();
      Object.keys(packed).forEach(function (k) {
        var until = Number(packed[k]) || 0;
        if (until > now) boardLocalClearUntil[k] = until;
      });
    } catch (eLoad) {
      /* ignore */
    }
  }

  function persistBoardLocalClears() {
    try {
      var now = Date.now();
      var out = {};
      Object.keys(boardLocalClearUntil).forEach(function (k) {
        if (boardLocalClearUntil[k] > now) out[k] = boardLocalClearUntil[k];
      });
      lsSet(BOARD_CLEAR_LS_KEY, out);
    } catch (eSave) {
      /* ignore */
    }
  }

  loadBoardLocalClears();
  var adisyonMem = {};
  var ADISYON_MEM_MAX = 48;
  var outboxFlushInflight = null;
  /** Outbox load/persist sırası — flush sırasında enqueue kaybını önler */
  var outboxChain = Promise.resolve();
  /** App ömrü boyunca canlı senkron: WS birincil, longpoll yalnız WS kapalıyken */
  var liveSync = {
    running: false,
    gen: 0,
    rev: 0,
    backupTimer: null,
    adisyonInflight: {},
    adisyonDirty: {},
    pauseDepth: 0,
    tickFn: null,
    ws: null,
    wsStop: false,
    wsReconnectTimer: null,
    wsRefreshTimer: null,
    wsConnected: false,
    lastBumpAt: 0,
    onBump: null,
    lpInflight: false,
    lpTimer: null,
  };

  function withOutboxLock(fn) {
    var run = outboxChain.then(function () {
      return typeof fn === 'function' ? fn() : null;
    });
    outboxChain = run.then(
      function () {},
      function () {}
    );
    return run;
  }

  function trimAdisyonMem() {
    var keys = Object.keys(adisyonMem);
    if (keys.length <= ADISYON_MEM_MAX) return;
    keys.sort(function (a, b) {
      var ta = (adisyonMem[a] && adisyonMem[a].saved_at) || '';
      var tb = (adisyonMem[b] && adisyonMem[b].saved_at) || '';
      return String(ta).localeCompare(String(tb));
    });
    var drop = keys.length - ADISYON_MEM_MAX;
    for (var i = 0; i < drop; i++) {
      try {
        delete adisyonMem[keys[i]];
      } catch (eTrim) {
        /* ignore */
      }
    }
  }

  function defaultPanelWsUrl() {
    try {
      var origin = siteOrigin();
      if (/^https:/i.test(origin)) return origin.replace(/^https:/i, 'wss:') + '/ws-panel';
      if (/^http:/i.test(origin)) return origin.replace(/^http:/i, 'ws:') + '/ws-panel';
    } catch (e) {
      /* ignore */
    }
    return 'wss://gazimenu.com.tr/ws-panel';
  }

  function isWsKeepaliveMsg(msg) {
    if (!msg || typeof msg !== 'object') return true;
    var t = String(msg.type || msg.event || msg.kind || '').toLowerCase();
    return t === 'ping' || t === 'pong' || t === 'hello' || t === 'auth_required' || t === 'ack';
  }

  function shouldBumpFromWs(msg) {
    if (isWsKeepaliveMsg(msg)) return false;
    if (msg.changed || msg.mutfak_print || msg.okc_fis || msg.masalar || msg.siparisler || msg.adisyon) {
      return true;
    }
    if (msg.masa_id || msg.siparis_id || msg.web_siparis || msg.qr) return true;
    if (msg.garson || msg.hesap || msg.paket || msg.anons || msg.nargile) return true;
    if (typeof msg.rev === 'number' && msg.rev !== liveSync.rev) return true;
    if (typeof msg.panel_live_rev === 'number' && msg.panel_live_rev !== liveSync.rev) return true;
    var t = String(msg.type || msg.event || msg.kind || '').toLowerCase();
    if (!t) return false;
    if (t === 'ok' || t === 'status' || t === 'heartbeat' || t === 'hb') return false;
    return true;
  }

  function parseWsTokenExp(token) {
    try {
      var parts = String(token || '').split('.');
      if (parts.length < 2) return 0;
      var b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      var pad = b64.length % 4;
      if (pad) b64 += '===='.slice(0, 4 - pad);
      var json = JSON.parse(atob(b64));
      return parseInt(json.exp, 10) || 0;
    } catch (e) {
      return 0;
    }
  }

  function isPanelLiveWsConnected() {
    return !!(
      liveSync.wsConnected &&
      liveSync.ws &&
      liveSync.ws.readyState === 1
    );
  }

  /** Soket açık ≠ olay geliyor. Panel-rev ekranları (sipariş/masa/garson/hesap) için
   *  asıl canlı hat: arka plan WS. Longpoll yalnız WS kopunca. Destek/anons/nargile buna güvenmesin. */
  function isPanelLivePipelineRunning() {
    return !!(liveSync.running && typeof liveSync.tickFn === 'function');
  }

  function stopPanelLiveWs() {
    liveSync.wsStop = true;
    liveSync.wsConnected = false;
    if (liveSync.wsReconnectTimer) {
      window.clearTimeout(liveSync.wsReconnectTimer);
      liveSync.wsReconnectTimer = null;
    }
    if (liveSync.wsRefreshTimer) {
      window.clearTimeout(liveSync.wsRefreshTimer);
      liveSync.wsRefreshTimer = null;
    }
    if (liveSync.ws) {
      try {
        liveSync.ws.onopen = null;
        liveSync.ws.onmessage = null;
        liveSync.ws.onerror = null;
        liveSync.ws.onclose = null;
        liveSync.ws.close();
      } catch (eC) {
        /* ignore */
      }
      liveSync.ws = null;
    }
  }

  function startPanelLiveWs(onBump, gen) {
    liveSync.wsStop = false;
    liveSync.onBump = onBump;
    var failStreak = 0;
    var reconnectMs = 500;

    function scheduleReconnect() {
      if (liveSync.wsStop || gen !== liveSync.gen) return;
      if (liveSync.wsReconnectTimer) window.clearTimeout(liveSync.wsReconnectTimer);
      liveSync.wsReconnectTimer = window.setTimeout(connect, reconnectMs);
      reconnectMs = Math.min(8000, Math.floor(reconnectMs * 1.5));
    }

    function connect() {
      if (liveSync.wsStop || gen !== liveSync.gen) return;
      if (liveSync.wsReconnectTimer) {
        window.clearTimeout(liveSync.wsReconnectTimer);
        liveSync.wsReconnectTimer = null;
      }
      fetchJson('/islem/panel-live-ws-token.php', { timeoutMs: 12000 })
        .then(function (data) {
          if (liveSync.wsStop || gen !== liveSync.gen) return;
          var token = data && (data.token || data.ws_token);
          var enabled = data && data.enabled !== false && data.ok !== false && !data.error;
          var wsUrl = (data && (data.ws_url || data.url)) || defaultPanelWsUrl();
          if (!enabled || !token) {
            liveSync.wsConnected = false;
            failStreak += 1;
            scheduleReconnect();
            return;
          }
          var exp = parseWsTokenExp(token);
          var nowSec = Math.floor(Date.now() / 1000);
          if (exp > 0 && exp <= nowSec + 5) {
            liveSync.wsConnected = false;
            scheduleReconnect();
            return;
          }
          if (liveSync.ws) {
            try {
              liveSync.ws.onclose = null;
              liveSync.ws.close();
            } catch (eOld) {
              /* ignore */
            }
          }
          var full =
            String(wsUrl) +
            (String(wsUrl).indexOf('?') >= 0 ? '&' : '?') +
            'token=' +
            encodeURIComponent(String(token));
          var ws = new WebSocket(full);
          liveSync.ws = ws;
          ws.onopen = function () {
            if (liveSync.ws !== ws) return;
            liveSync.wsConnected = true;
            failStreak = 0;
            reconnectMs = 500;
            try {
              window.GM_PANEL_LIVE_WS = true;
            } catch (eF) {
              /* ignore */
            }
            // WS birincil — bekleyen yedek longpoll timer'ını kes (FPM tutma)
            if (liveSync.lpTimer) {
              window.clearTimeout(liveSync.lpTimer);
              liveSync.lpTimer = null;
            }
            // Token bitmeden yenile (önceki timer'ı temizle — reconnect storm olmasın)
            if (liveSync.wsRefreshTimer) {
              window.clearTimeout(liveSync.wsRefreshTimer);
              liveSync.wsRefreshTimer = null;
            }
            if (exp > nowSec + 60) {
              var refreshIn = Math.max(30, exp - nowSec - 90) * 1000;
              liveSync.wsRefreshTimer = window.setTimeout(function () {
                liveSync.wsRefreshTimer = null;
                if (liveSync.wsStop || gen !== liveSync.gen) return;
                if (liveSync.ws === ws) {
                  try {
                    ws.close(4000, 'token_refresh');
                  } catch (eR) {
                    /* ignore */
                  }
                }
              }, refreshIn);
            }
          };
          ws.onmessage = function (ev) {
            if (liveSync.ws !== ws || liveSync.wsStop || gen !== liveSync.gen) return;
            var raw = ev && ev.data != null ? String(ev.data) : '';
            var msg;
            try {
              msg = JSON.parse(raw);
            } catch (eP) {
              return;
            }
            if (!msg || typeof msg !== 'object') return;
            if (!shouldBumpFromWs(msg)) return;
            if (typeof liveSync.onBump === 'function') {
              liveSync.onBump(
                Object.assign({ changed: true, via: 'ws' }, msg, {
                  rev:
                    typeof msg.rev === 'number'
                      ? msg.rev
                      : typeof msg.panel_live_rev === 'number'
                        ? msg.panel_live_rev
                        : typeof liveSync.rev === 'number'
                          ? liveSync.rev
                          : undefined,
                })
              );
            }
          };
          ws.onerror = function () {
            /* close handles reconnect */
          };
          ws.onclose = function (ev) {
            if (liveSync.ws === ws) {
              liveSync.ws = null;
              liveSync.wsConnected = false;
              try {
                window.GM_PANEL_LIVE_WS = false;
              } catch (eF2) {
                /* ignore */
              }
            }
            if (liveSync.wsStop || gen !== liveSync.gen) return;
            failStreak += 1;
            scheduleReconnect();
            var refreshClose = !!(ev && ev.code === 4000);
            if (!refreshClose && typeof liveSync.tickFn === 'function') {
              try {
                liveSync.tickFn();
              } catch (eTick) {
                /* ignore */
              }
            }
          };
        })
        .catch(function () {
          liveSync.wsConnected = false;
          failStreak += 1;
          scheduleReconnect();
          if (typeof liveSync.tickFn === 'function') {
            try {
              liveSync.tickFn();
            } catch (eTick2) {
              /* ignore */
            }
          }
        });
    }

    connect();
  }

  function hasHostOffline() {
    return !!(
      window.GmHost &&
      typeof window.GmHost.offlineSnapshotGet === 'function' &&
      typeof window.GmHost.offlineSnapshotSet === 'function'
    );
  }

  function lsGet(key) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function lsSet(key, val) {
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      /* quota */
    }
  }

  function persistBootstrapDisk(boot) {
    if (!boot || !boot.ok || !hasHostOffline()) return;
    try {
      var p = window.GmHost.offlineSnapshotSet('bootstrap', boot);
      if (p && typeof p.then === 'function') p.catch(function () {});
    } catch (e) {
      /* ignore */
    }
  }

  function bootstrapCatalogHeaders() {
    var etag = bootCache.data && bootCache.data.catalog_etag ? String(bootCache.data.catalog_etag) : '';
    if (!etag) return {};
    return { 'If-None-Match': '"' + etag + '"' };
  }

  function applyBootstrapNotModified(slim) {
    var prev = bootCache.data;
    if (!prev || !prev.ok) return null;
    var merged = {};
    Object.keys(prev).forEach(function (k) {
      merged[k] = prev[k];
    });
    if (slim.csrf) merged.csrf = slim.csrf;
    if (slim.panel_live_rev != null) merged.panel_live_rev = slim.panel_live_rev;
    if (slim.catalog_etag) merged.catalog_etag = slim.catalog_etag;
    if (slim.generated_at) merged.generated_at = slim.generated_at;
    if (Array.isArray(slim.siparisler_masa)) {
      var mid = slim.live_masa_id != null ? Number(slim.live_masa_id) : 0;
      var prevSip = Array.isArray(prev.siparisler_masa) ? prev.siparisler_masa : [];
      if (mid > 0) {
        merged.siparisler_masa = prevSip
          .filter(function (r) {
            return !r || Number(r.masa_id) !== mid;
          })
          .concat(slim.siparisler_masa);
      } else {
        merged.siparisler_masa = slim.siparisler_masa;
      }
    }
    merged.ok = true;
    merged.not_modified = true;
    return merged;
  }

  function rememberBootstrap(boot, opts) {
    opts = opts || {};
    if (!boot || !boot.ok) return boot;
    var prevRev = bootCache.data && bootCache.data.panel_live_rev != null ? Number(bootCache.data.panel_live_rev) : null;
    var nextRev = boot.panel_live_rev != null ? Number(boot.panel_live_rev) : null;
    bootCache.data = boot;
    bootCache.at = Date.now();
    // Diskten gelen eski CSRF oturumla uyuşmaz → 403; CSRF yalnız ağ bootstrap'ından
    if (boot.csrf && !opts.skipCsrf) setCsrf(boot.csrf);
    try {
      if (boot.okc_connection_type != null) {
        window.GM_OKC_CONNECTION_TYPE = String(boot.okc_connection_type || '');
      }
      if (boot.okc_marka != null) {
        window.GM_OKC_MARKA = String(boot.okc_marka || '').toLowerCase();
        window.GM_OKC_BRAND = window.GM_OKC_MARKA;
      }
      try {
        if (window.GmHost && typeof window.GmHost.getOkcCihaz === 'function') {
          // Panel sync yok — bootstrap hot path'i dondurmasın
          window.GmHost.getOkcCihaz({ localOnly: true })
            .then(function (r) {
              if (r && r.ok && r.cihaz && r.cihaz.connection_type) {
                window.GM_OKC_CONNECTION_TYPE = String(r.cihaz.connection_type);
              }
            })
            .catch(function () {});
        }
      } catch (eLocalOkc) {
        /* ignore */
      }
    } catch (eOkc) {
      /* ignore */
    }
    syncPrinterPrefsFromBootstrap(boot);
    if (!opts.skipPersist) persistBootstrapDisk(boot);
    // siparisler_masa → adisyon bellek (masa girişinde şak diye)
    try {
      hydrateAdisyonsFromBootstrap(boot);
    } catch (eHyd) {
      /* ignore */
    }
    // Masalar yüklenirken görselleri + thumb'ları ısıt — adisyona girince bekleme olmasın
    try {
      prefetchProductMedia(boot);
    } catch (ePf) {
      /* ignore */
    }
    try {
      if (window.GmAccess && typeof window.GmAccess.applyMeta === 'function') {
        window.GmAccess.applyMeta(boot);
      }
    } catch (eAcc) {
      /* ignore */
    }
    try {
      window.dispatchEvent(
        new CustomEvent('gm-bootstrap-updated', {
          detail: {
            boot: boot,
            revChanged: prevRev != null && nextRev != null && prevRev !== nextRev,
            at: bootCache.at,
          },
        })
      );
    } catch (eEv) {
      /* ignore */
    }
    return boot;
  }

  /** Kasa Siparişler onay/iptal: LAN bootstrap'taki bekleyen kuyruğunu düşür, telefona anında bildir. */
  function applyBekleyenCekLocal(fields) {
    fields = fields || {};
    var islem = String(fields.islem || '').toLowerCase();
    if (
      islem !== 'onayla' &&
      islem !== 'iptal' &&
      islem !== 'onayla_masa' &&
      islem !== 'iptal_masa' &&
      islem !== 'onayla_paket' &&
      islem !== 'iptal_paket'
    ) {
      return Promise.resolve();
    }

    function patchList(list) {
      list = Array.isArray(list) ? list.slice() : [];
      var id = Number(fields.id) || 0;
      var masaId = Number(fields.masa_id) || 0;
      var paketId = Number(fields.paket_id) || 0;
      if (islem === 'onayla' || islem === 'iptal') {
        return list.filter(function (x) {
          return Number(x && x.id) !== id;
        });
      }
      if (islem === 'onayla_masa' || islem === 'iptal_masa') {
        return list.filter(function (x) {
          return Number(x && x.masa_id) !== masaId;
        });
      }
      if (islem === 'onayla_paket' || islem === 'iptal_paket') {
        return list.filter(function (x) {
          return Number(x && (x.paket_id || x.platform_siparis_id)) !== paketId;
        });
      }
      return list;
    }

    function broadcast() {
      try {
        if (window.GmHost && typeof window.GmHost.lanBroadcast === 'function') {
          var extra = { source: 'pos', changed: true, islem: islem };
          var masaId = Number(fields.masa_id) || 0;
          var id = Number(fields.id) || 0;
          if (masaId) extra.masa_id = masaId;
          if (id) extra.siparis_id = id;
          window.GmHost.lanBroadcast('siparis', extra);
        }
      } catch (eBc) {
        /* ignore */
      }
    }

    function applyToBoot(boot) {
      if (!boot || typeof boot !== 'object') return null;
      boot.bekleyen_musteri_siparisler = patchList(boot.bekleyen_musteri_siparisler);
      if (boot.ok == null) boot.ok = true;
      rememberBootstrap(boot, { skipCsrf: true });
      return boot;
    }

    var cached = bootCache.data;
    if (cached && cached.ok) {
      applyToBoot(cached);
      broadcast();
      return Promise.resolve();
    }
    if (!hasHostOffline()) {
      broadcast();
      return Promise.resolve();
    }
    return Promise.resolve(window.GmHost.offlineSnapshotGet('bootstrap'))
      .then(function (res) {
        var boot = res && (res.bootstrap || res);
        if (boot) applyToBoot(boot);
        broadcast();
      })
      .catch(function () {
        broadcast();
      });
  }

  /** Programa girince mutfak yazıcı ayarlarını yerel basmaya kopyala */
  function syncPrinterPrefsFromBootstrap(boot) {
    if (!boot || !boot.ok) return;
    var list = Array.isArray(boot.mutfak_yazicilar) ? boot.mutfak_yazicilar : [];
    if (!list.length) return;
    var adisyonId = Number(boot.adisyon_yazici_id) || 0;
    var pick = null;
    if (adisyonId > 0) {
      pick = list.find(function (y) {
        return Number(y.id) === adisyonId;
      });
    }
    if (!pick) {
      pick = list.find(function (y) {
        return y.otomatik_yazdir;
      });
    }
    if (!pick) pick = list[0];
    if (!pick) return;
    rememberPrinterPrefs({
      yazici_adi: pick.yazici_adi || '',
      win32_printer: pick.win32_printer || pick.yazici_adi || '',
      yazici_ip: pick.yazici_ip || '',
      yazici_port: pick.yazici_port || 9100,
      paper_chars: pick.paper_chars || 42,
      yazici_id: pick.id || 0,
    });
    try {
      lsSet('gm_mutfak_yazicilar_v1', {
        adisyon_yazici_id: adisyonId,
        paket_yazici_id: Number(boot.paket_yazici_id) || 0,
        yazicilar: list,
        urun_yazici_map: boot.urun_yazici_map || {},
        kategori_yazici_map: boot.kategori_yazici_map || {},
        at: Date.now(),
      });
    } catch (e) {
      /* ignore */
    }
  }

  function loadMutfakYaziciCache() {
    var cached = lsGet('gm_mutfak_yazicilar_v1');
    if (cached && Array.isArray(cached.yazicilar)) return cached;
    var boot = bootCache.data;
    if (boot && Array.isArray(boot.mutfak_yazicilar)) {
      return {
        adisyon_yazici_id: Number(boot.adisyon_yazici_id) || 0,
        yazicilar: boot.mutfak_yazicilar,
        urun_yazici_map: boot.urun_yazici_map || {},
        kategori_yazici_map: boot.kategori_yazici_map || {},
      };
    }
    return null;
  }

  function resolveMutfakYaziciPrefs(yaziciId) {
    var cache = loadMutfakYaziciCache();
    var prefs = loadPrinterPrefs() || {};
    if (!cache || !cache.yazicilar || !cache.yazicilar.length) return prefs;
    var yid = Number(yaziciId) || Number(prefs.yazici_id) || Number(cache.adisyon_yazici_id) || 0;
    var pick =
      (yid > 0 &&
        cache.yazicilar.find(function (y) {
          return Number(y.id) === yid;
        })) ||
      cache.yazicilar.find(function (y) {
        return y.otomatik_yazdir;
      }) ||
      cache.yazicilar[0];
    if (!pick) return prefs;
    return {
      yazici_adi: pick.yazici_adi || prefs.yazici_adi || '',
      win32_printer: pick.win32_printer || pick.yazici_adi || prefs.win32_printer || '',
      yazici_ip: pick.yazici_ip || prefs.yazici_ip || '',
      yazici_port: pick.yazici_port || prefs.yazici_port || 9100,
      paper_chars: pick.paper_chars || prefs.paper_chars || 42,
      yazici_id: pick.id || prefs.yazici_id || 0,
    };
  }

  /** Ürün/kategori → mutfak yazıcı id listesi (bootstrap haritası; sunucu ile aynı sıra) */
  function resolveYaziciIdsForUrun(urunId, kategoriId) {
    var cache = loadMutfakYaziciCache() || {};
    var ids = [];
    var uid = Number(urunId) || 0;
    var kid = Number(kategoriId) || 0;
    var umap = cache.urun_yazici_map || {};
    var kmap = cache.kategori_yazici_map || {};
    function mapIds(raw) {
      if (!raw) return [];
      var arr = Array.isArray(raw) ? raw : [raw];
      return arr
        .map(function (x) {
          return Number(x) || 0;
        })
        .filter(function (x) {
          return x > 0;
        });
    }
    if (uid > 0) {
      ids = mapIds(umap[String(uid)] != null ? umap[String(uid)] : umap[uid]);
    }
    if (!ids.length && kid > 0) {
      ids = mapIds(kmap[String(kid)] != null ? kmap[String(kid)] : kmap[kid]);
    }
    if (!ids.length) {
      var aid = Number(cache.adisyon_yazici_id) || 0;
      if (aid > 0) ids = [aid];
      else {
        var auto = (cache.yazicilar || []).find(function (y) {
          return y && y.otomatik_yazdir;
        });
        if (auto && Number(auto.id) > 0) ids = [Number(auto.id)];
        else if (cache.yazicilar && cache.yazicilar[0] && Number(cache.yazicilar[0].id) > 0) {
          ids = [Number(cache.yazicilar[0].id)];
        }
      }
    }
    var list = cache.yazicilar || [];
    var autoOnly = ids.filter(function (id) {
      var y = list.find(function (yy) {
        return Number(yy.id) === id;
      });
      return !!(y && y.otomatik_yazdir);
    });
    return autoOnly.length ? autoOnly : ids;
  }

  function formatLocalFisTarih(d) {
    d = d || new Date();
    function pad(n) {
      return (n < 10 ? '0' : '') + n;
    }
    return (
      pad(d.getDate()) +
      '.' +
      pad(d.getMonth() + 1) +
      '.' +
      d.getFullYear() +
      ' ' +
      pad(d.getHours()) +
      ':' +
      pad(d.getMinutes())
    );
  }

  /**
   * Taslak kalemlerinden yerel mutfak fişleri — ağ beklemeden Gönder'de basılır.
   * @param {Array} draftItems
   * @param {{isletme?:string,masa?:string,tarih?:string,garson?:string,personel_isim?:string}} [meta]
   */
  function buildLocalMutfakJobsFromDraft(draftItems, meta) {
    meta = meta || {};
    if (!String(meta.garson || meta.personel_isim || '').trim()) {
      try {
        var bootAd = String(
          ((bootCache && bootCache.data && (bootCache.data.kullanici_adi || bootCache.data.ad_soyad)) || '')
        ).trim();
        if (bootAd) {
          meta.garson = bootAd;
          if (!meta.personel_isim) meta.personel_isim = bootAd;
        }
      } catch (eBootAd) {
        /* ignore */
      }
    }
    function draftVaryasyonMetni(d) {
      if (!d) return '';
      var ozet = String(d.varyasyon_ozet || d.varyasyon || '').trim();
      if (ozet) return ozet;
      var secs = d.varyasyon_secimleri;
      if (!Array.isArray(secs) || !secs.length) return '';
      var parts = [];
      secs.forEach(function (s) {
        if (!s) return;
        var ad = String(s.ad || s.secenek_ad || s.secenek || s.name || s.baslik || '').trim();
        if (ad) parts.push(ad);
      });
      return parts.join(', ');
    }
    var byY = {};
    (Array.isArray(draftItems) ? draftItems : []).forEach(function (d) {
      if (!d) return;
      var tip = d.tip === 'nargile' ? 'nargile' : 'urun';
      var yids =
        tip === 'urun'
          ? resolveYaziciIdsForUrun(d.id, d.kategori_id)
          : resolveYaziciIdsForUrun(0, d.kategori_id);
      if (!yids.length) yids = [0];
      var ad = String(d.ad || 'Ürün');
      var varOzet = draftVaryasyonMetni(d);
      var adet = Number(d.adet) || 1;
      if (adet <= 0) return;
      var notTxt = String(d.not || d.kalem_notu || '').trim();
      // Mutfak fişi — ürün / varyasyon / adet / not (fiyat yok)
      var satir = {
        ad: ad,
        adet: Math.max(1, Math.round(adet)),
      };
      if (varOzet) {
        satir.varyasyon_ozet = varOzet;
        satir.varyasyon = varOzet;
      }
      if (notTxt) satir.opsiyonlar = notTxt;
      yids.forEach(function (yid) {
        var key = String(Number(yid) || 0);
        if (!byY[key]) {
          byY[key] = { yazici_id: Number(yid) || 0, satirlar: [] };
        }
        byY[key].satirlar.push(satir);
      });
    });
    var tarih = meta.tarih || formatLocalFisTarih();
    var jobs = [];
    Object.keys(byY).forEach(function (key) {
      var g = byY[key];
      if (!g.satirlar.length) return;
      var job = mergeYerelPrintJobPrefs({
        yazici_id: g.yazici_id,
        // Yerel mutfak — masaüstü fiş şablonu
        prefer_visual: true,
        print_job: {
          v: 1,
          kind: 'masa_adisyon',
          payload: {
            v: 3,
            tip: 'mutfak',
            gizle_fiyat: 1,
            isletme: meta.isletme || '',
            masa: meta.masa || '',
            tarih: tarih,
            garson: String(meta.garson || meta.personel_isim || meta.personel_ad || '').trim(),
            personel_isim: String(meta.personel_isim || meta.garson || meta.personel_ad || '').trim(),
            satirlar: g.satirlar,
          },
        },
      });
      if (yerelPrintJobGecerli(job)) jobs.push(job);
    });
    return jobs;
  }

  function invalidateBootstrap() {
    bootCache.data = null;
    bootCache.at = 0;
  }

  function markBoardLocalClear(masaId) {
    var mid = String(Number(masaId) || masaId || '');
    if (!mid || mid === '0') return;
    boardLocalClearUntil[mid] = Date.now() + BOARD_LOCAL_CLEAR_MS;
    persistBoardLocalClears();
  }

  function clearBoardLocalClear(masaId) {
    var mid = String(Number(masaId) || masaId || '');
    if (!mid) return;
    delete boardLocalClearUntil[mid];
    persistBoardLocalClears();
  }

  function applyLocalBoardClears(board) {
    if (!board || !Array.isArray(board.masalar)) return board;
    var now = Date.now();
    Object.keys(boardLocalClearUntil).forEach(function (k) {
      if (boardLocalClearUntil[k] < now) delete boardLocalClearUntil[k];
    });
    board.masalar.forEach(function (m) {
      var until = boardLocalClearUntil[String(m.id)];
      if (!until || until < now) return;
      m.adisyon_adet = 0;
      m.masa_toplam = 0;
      m.bos_adisyon = 0;
      if (m.rezerve) {
        m.durum = 'rezerve';
      } else {
        m.durum = 'bos';
        m.oturma_baslangic = null;
      }
    });
    return board;
  }

  function hasPendingOutboxForMasaSync(masaId) {
    var mid = String(Number(masaId) || masaId || '');
    if (!mid || mid === '0') return false;
    function fieldTouches(f) {
      if (!f) return false;
      if (String(f.masa_id || f.masaId || '') === mid) return true;
      if (String(f.kaynak_id || '') === mid || String(f.hedef_id || '') === mid) return true;
      if (String(f.masaIdKaynak || '') === mid || String(f.masaIdHedef || '') === mid) return true;
      var list = f.masalar;
      if (Array.isArray(list)) {
        for (var j = 0; j < list.length; j++) {
          if (String(list[j]) === mid) return true;
        }
      } else if (typeof list === 'string' && list) {
        var parts = list.split(/[,\s]+/);
        for (var k = 0; k < parts.length; k++) {
          if (String(parts[k]) === mid) return true;
        }
      }
      return false;
    }
    try {
      var raw = lsGet(OUTBOX_LS_KEY);
      var items = raw && Array.isArray(raw.items) ? raw.items : raw && Array.isArray(raw) ? raw : [];
      for (var i = 0; i < items.length; i++) {
        if (fieldTouches(items[i] && items[i].fields)) return true;
      }
    } catch (e) {
      /* ignore */
    }
    return false;
  }

  var boardPersistTimer = null;
  var boardPersistPending = null;

  function rememberBoard(board, katId, filtre) {
    if (!board || !board.ok) return board;
    applyLocalBoardClears(board);
    boardCache.data = board;
    boardCache.at = Date.now();
    boardCache.katId = katId != null ? String(katId) : 'tumu';
    boardCache.filtre = filtre != null ? String(filtre) : 'tumu';
    if (board.csrf) setCsrf(board.csrf);
    return board;
  }

  function flushBoardSnapshotPersist() {
    boardPersistTimer = null;
    var pending = boardPersistPending;
    boardPersistPending = null;
    if (!pending || !pending.board) return Promise.resolve({ ok: false });
    var meta = {
      kat_id: pending.katId,
      filtre: pending.filtre,
      panel_live_rev:
        typeof pending.board.panel_live_rev === 'number' ? pending.board.panel_live_rev : null,
      board: pending.board,
      saved_at: new Date().toISOString(),
    };
    try {
      lsSet(BOARD_LS_KEY, meta);
    } catch (eLs) {
      /* ignore */
    }
    if (!hasHostOffline()) return Promise.resolve({ ok: true, via: 'localStorage' });
    return Promise.resolve(window.GmHost.offlineSnapshotSet('board', meta)).catch(function () {
      return { ok: true, via: 'localStorage' };
    });
  }

  function saveBoardSnapshot(board, katId, filtre) {
    rememberBoard(board, katId, filtre);
    boardPersistPending = {
      board: boardCache.data,
      katId: boardCache.katId,
      filtre: boardCache.filtre,
    };
    if (boardPersistTimer) {
      return Promise.resolve({ ok: true, via: 'memory' });
    }
    boardPersistTimer = setTimeout(function () {
      flushBoardSnapshotPersist();
    }, 800);
    return Promise.resolve({ ok: true, via: 'memory' });
  }

  function loadBoardSnapshot(opts) {
    opts = opts || {};
    var wantKat = opts.katId != null ? String(opts.katId) : null;
    var wantFiltre = opts.filtre != null ? String(opts.filtre) : null;

    if (boardCache.data && boardCache.data.ok) {
      if (
        (!wantKat || boardCache.katId === wantKat) &&
        (!wantFiltre || boardCache.filtre === wantFiltre)
      ) {
        return Promise.resolve({
          ok: true,
          board: boardCache.data,
          kat_id: boardCache.katId,
          filtre: boardCache.filtre,
          via: 'memory',
        });
      }
    }

    function fromPacked(packed, via) {
      if (!packed || !packed.board || !packed.board.ok) return null;
      if (wantKat && String(packed.kat_id || 'tumu') !== wantKat) return null;
      if (wantFiltre && String(packed.filtre || 'tumu') !== wantFiltre) return null;
      rememberBoard(packed.board, packed.kat_id, packed.filtre);
      return {
        ok: true,
        board: packed.board,
        kat_id: packed.kat_id || 'tumu',
        filtre: packed.filtre || 'tumu',
        panel_live_rev: packed.panel_live_rev,
        saved_at: packed.saved_at,
        via: via,
      };
    }

    if (hasHostOffline()) {
      return Promise.resolve(window.GmHost.offlineSnapshotGet('board'))
        .then(function (res) {
          var hit = fromPacked(res, 'disk');
          if (hit) return hit;
          return fromPacked(lsGet(BOARD_LS_KEY), 'localStorage') || { ok: false };
        })
        .catch(function () {
          return fromPacked(lsGet(BOARD_LS_KEY), 'localStorage') || { ok: false };
        });
    }

    return Promise.resolve(fromPacked(lsGet(BOARD_LS_KEY), 'localStorage') || { ok: false });
  }

  function loadOutboxItems() {
    if (hasHostOffline()) {
      return Promise.resolve(window.GmHost.offlineSnapshotGet('outbox'))
        .then(function (res) {
          if (res && Array.isArray(res.items)) return res.items;
          var ls = lsGet(OUTBOX_LS_KEY);
          return ls && Array.isArray(ls.items) ? ls.items : [];
        })
        .catch(function () {
          var ls = lsGet(OUTBOX_LS_KEY);
          return ls && Array.isArray(ls.items) ? ls.items : [];
        });
    }
    var ls = lsGet(OUTBOX_LS_KEY);
    return Promise.resolve(ls && Array.isArray(ls.items) ? ls.items : []);
  }

  function persistOutboxItems(items) {
    var list = Array.isArray(items) ? items.slice(0, 200) : [];
    lsSet(OUTBOX_LS_KEY, { items: list, saved_at: new Date().toISOString() });
    if (!hasHostOffline()) return Promise.resolve({ ok: true });
    return Promise.resolve(window.GmHost.offlineSnapshotSet('outbox', { items: list })).catch(
      function () {
        return { ok: true };
      }
    );
  }

  function newClientOpId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      try {
        return window.crypto.randomUUID();
      } catch (e) {
        /* fall through */
      }
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var v = (Math.random() * 16) | 0;
      return (c === 'x' ? v : (v & 0x3) | 0x8).toString(16);
    });
  }

  /** Sunucu idempotency: fields.client_operation_id (UUID) garantile. */
  function ensureClientOpId(fields) {
    fields = fields || {};
    var id = String(fields.client_operation_id || '').trim();
    if (!id) {
      id = newClientOpId();
      fields.client_operation_id = id;
    }
    return id;
  }

  function enqueueMutation(entry) {
    if (!entry || !entry.path) return Promise.resolve({ ok: false });
    var fields = sanitizeMutationFieldsForKitchenMode(Object.assign({}, entry.fields || {}));
    var id = ensureClientOpId(fields);
    var item = {
      id: id,
      path: String(entry.path),
      fields: fields,
      created_at: new Date().toISOString(),
      tries: 0,
    };
    return withOutboxLock(function () {
      return loadOutboxItems().then(function (items) {
        var exists = items.some(function (x) {
          return x && String(x.id) === id;
        });
        if (!exists) items.push(item);
        return persistOutboxItems(items).then(function () {
          try {
            window.dispatchEvent(
              new CustomEvent('gm-outbox-changed', { detail: { pending: items.length } })
            );
          } catch (e) {
            /* ignore */
          }
          return { ok: true, id: item.id, count: items.length };
        });
      });
    });
  }

  /** Outbox kaydına alan ekle (ör. yerel basıldıktan sonra ikinci fişi engelle). */
  function patchOutboxMutationFields(clientOpId, patch) {
    var id = String(clientOpId || '').trim();
    if (!id || !patch || typeof patch !== 'object') return Promise.resolve({ ok: false });
    return withOutboxLock(function () {
      return loadOutboxItems().then(function (items) {
        var changed = false;
        items.forEach(function (item) {
          if (!item) return;
          var match =
            String(item.id) === id ||
            String((item.fields && item.fields.client_operation_id) || '') === id;
          if (!match) return;
          item.fields = Object.assign({}, item.fields || {}, patch);
          item.tries = 0;
          item._needs_pin = false;
          changed = true;
        });
        if (!changed) return { ok: false };
        return persistOutboxItems(items).then(function () {
          return { ok: true };
        });
      });
    });
  }

  function responseLooksOk(res) {
    if (!res) return false;
    if (res.durum === 'tamam' || res.ok === true) return true;
    if (Number(res.eklenen_adet) > 0) return true;
    var raw = String(res.raw != null ? res.raw : '')
      .trim()
      .toLowerCase();
    return raw === 'ok' || raw.indexOf('"durum":"tamam"') >= 0;
  }

  function outboxItemMasaIds(item) {
    var f = (item && item.fields) || {};
    var ids = [];
    var seen = {};
    function add(v) {
      var n = String(Number(v) || v || '').trim();
      if (!n || n === '0' || seen[n]) return;
      seen[n] = true;
      ids.push(n);
    }
    add(f.masa_id || f.masaId);
    add(f.kaynak_id || f.masaIdKaynak);
    add(f.hedef_id || f.masaIdHedef);
    if (Array.isArray(f.masalar)) {
      f.masalar.forEach(add);
    } else if (typeof f.masalar === 'string' && f.masalar) {
      f.masalar.split(/[,\s]+/).forEach(add);
    }
    return ids;
  }

  /** Ortak masa kesişen işler aynı zincirde (sıra bozulmasın). */
  function groupOutboxChains(items) {
    var list = Array.isArray(items) ? items : [];
    var n = list.length;
    if (!n) return [];
    var parent = [];
    for (var i = 0; i < n; i++) parent[i] = i;
    function find(a) {
      if (parent[a] !== a) parent[a] = find(parent[a]);
      return parent[a];
    }
    function union(a, b) {
      a = find(a);
      b = find(b);
      if (a !== b) parent[b] = a;
    }
    var owner = {};
    for (var i = 0; i < n; i++) {
      var masas = outboxItemMasaIds(list[i]);
      if (!masas.length) masas = ['__solo:' + String((list[i] && list[i].id) || i)];
      for (var m = 0; m < masas.length; m++) {
        var mid = masas[m];
        if (owner[mid] != null) union(owner[mid], i);
        owner[mid] = find(i);
      }
      for (var m2 = 0; m2 < masas.length; m2++) {
        owner[masas[m2]] = find(i);
      }
    }
    var chains = {};
    var order = [];
    for (var j = 0; j < n; j++) {
      var r = find(j);
      if (!chains[r]) {
        chains[r] = [];
        order.push(r);
      }
      chains[r].push(list[j]);
    }
    return order.map(function (k) {
      return chains[k];
    });
  }

  function flushOutbox() {
    if (outboxFlushInflight) return outboxFlushInflight;
    var batchIds = {};
    var succeededIds = {};
    var retryById = {};
    var flushed = 0;
    var CONCURRENCY = 3;

    outboxFlushInflight = withOutboxLock(function () {
      return loadOutboxItems();
    })
      .then(function (items) {
        if (!items.length) return { ok: true, flushed: 0, remaining: 0 };
        items.forEach(function (it) {
          if (it && it.id != null) batchIds[String(it.id)] = true;
        });

        function sendOne(item) {
          var fields = sanitizeMutationFieldsForKitchenMode(item.fields || {});
          if (!fields.client_operation_id) fields.client_operation_id = item.id;
          var id = String(item.id);
          return postForm(item.path, fields, { timeoutMs: 10000 })
            .then(function (res) {
              if (responseLooksOk(res)) {
                flushed += 1;
                succeededIds[id] = true;
                var alreadyPrinted =
                  fields.yerel_basildi === 1 ||
                  fields.yerel_basildi === '1' ||
                  fields.yerel_basildi === true ||
                  fields.local_printed === 1 ||
                  fields.local_printed === '1' ||
                  fields.local_printed === true;
                if (
                  !alreadyPrinted &&
                  prefersLocalKitchenPrint() &&
                  res &&
                  Array.isArray(res.yerel_print_jobs) &&
                  res.yerel_print_jobs.length
                ) {
                  try {
                    window.dispatchEvent(
                      new CustomEvent('gm-yerel-print-jobs', {
                        detail: {
                          jobs: res.yerel_print_jobs,
                          mesaj: res.mutfak_mesaj || res.mesaj || '',
                        },
                      })
                    );
                  } catch (eEv) {
                    /* ignore */
                  }
                }
                return;
              }
              var durum = String((res && res.durum) || '');
              if (durum === 'pin_iste' || durum === 'okc_bekle' || durum === 'okc_yerel' || durum === 'okc_pairing') {
                item.tries = (item.tries || 0) + 1;
                item._needs_pin = durum === 'pin_iste';
                retryById[id] = item;
                if (durum === 'pin_iste') {
                  try {
                    window.dispatchEvent(
                      new CustomEvent('gm-outbox-pin-iste', {
                        detail: {
                          item: item,
                          mesaj: (res && res.mesaj) || 'Outbox işlemi için PIN gerekli',
                        },
                      })
                    );
                  } catch (ePinEv) {
                    /* ignore */
                  }
                }
                return;
              }
              item.tries = (item.tries || 0) + 1;
              if (item.tries < 8) retryById[id] = item;
            })
            .catch(function () {
              markPanelUnreachable();
              item.tries = (item.tries || 0) + 1;
              if (item.tries < 8) retryById[id] = item;
            });
        }

        function runChain(chain) {
          return (chain || []).reduce(function (p, item) {
            return p.then(function () {
              return sendOne(item);
            });
          }, Promise.resolve());
        }

        function runPool(chains) {
          var idx = 0;
          var workers = [];
          function next() {
            if (idx >= chains.length) return Promise.resolve();
            var chain = chains[idx++];
            return runChain(chain).then(next);
          }
          for (var w = 0; w < Math.min(CONCURRENCY, chains.length); w++) {
            workers.push(next());
          }
          return Promise.all(workers);
        }

        return runPool(groupOutboxChains(items)).then(function () {
          return withOutboxLock(function () {
            return loadOutboxItems().then(function (current) {
              var next = [];
              var seen = {};
              (current || []).forEach(function (item) {
                if (!item || item.id == null) return;
                var id = String(item.id);
                if (succeededIds[id]) return;
                if (retryById[id]) {
                  next.push(retryById[id]);
                  seen[id] = true;
                  return;
                }
                // Bu flush turunda denendi ama bitti (tries doldu) → düş
                if (batchIds[id]) return;
                next.push(item);
                seen[id] = true;
              });
              Object.keys(retryById).forEach(function (id) {
                if (!seen[id] && !succeededIds[id]) next.push(retryById[id]);
              });
              return persistOutboxItems(next).then(function () {
                try {
                  window.dispatchEvent(
                    new CustomEvent('gm-outbox-flushed', {
                      detail: { flushed: flushed, remaining: next.length },
                    })
                  );
                  window.dispatchEvent(
                    new CustomEvent('gm-outbox-changed', { detail: { pending: next.length } })
                  );
                } catch (e) {
                  /* ignore */
                }
                return { ok: true, flushed: flushed, remaining: next.length };
              });
            });
          });
        });
      })
      .then(function (r) {
        outboxFlushInflight = null;
        return r;
      })
      .catch(function (e) {
        outboxFlushInflight = null;
        return { ok: false, error: String(e && e.message ? e.message : e) };
      });
    return outboxFlushInflight;
  }

  /**
   * Yoğun saat: işi kuyruğa al, arka planda flush et (UI beklemesin).
   * Aynı client_operation_id ile tekrar güvenli.
   */
  function queueMutationAndFlush(path, fields) {
    fields = Object.assign({}, fields || {});
    ensureClientOpId(fields);
    return enqueueMutation({ path: path, fields: fields }).then(function (q) {
      setTimeout(function () {
        try {
          flushOutbox();
        } catch (e) {
          /* ignore */
        }
      }, 0);
      return q;
    });
  }

  function adisyonFingerprint(listele) {
    if (!listele || typeof listele !== 'object') return '';
    if (typeof listele._gmFp === 'string' && listele._gmFp) return listele._gmFp;
    var kals = Array.isArray(listele.kalemler) ? listele.kalemler.slice() : [];
    var needSort = false;
    for (var i = 1; i < kals.length; i++) {
      if (Number(kals[i].id || 0) < Number(kals[i - 1].id || 0)) {
        needSort = true;
        break;
      }
    }
    if (needSort) {
      kals.sort(function (a, b) {
        return Number(a.id || 0) - Number(b.id || 0);
      });
    }
    var body = kals
      .map(function (k) {
        return [
          k.id,
          k.adet,
          k.net_adet != null ? k.net_adet : '',
          k.iade_adet || 0,
          k.fiyat,
          k.durum,
          k.indirim_tutar,
          k.ekstra_tip || 'normal',
          k.iade ? 1 : 0,
          k._pendingClientOp ? 1 : 0,
          String(k.mutfak_durum || ''),
          String(k.mutfak_personel_isim || ''),
          String(k.kalem_notu || k.not || '').slice(0, 40),
          String(k.varyasyon_ozet || '').slice(0, 40),
        ].join(':');
      })
      .join('|');
    var fp =
      body +
      '#' +
      String(listele.kalan_tutar != null ? listele.kalan_tutar : listele.toplam || 0) +
      '#' +
      String(listele.ara_toplam || 0) +
      '#' +
      String(listele.odenen_tutar || 0) +
      '#' +
      String(listele.servis_ucreti || 0) +
      '#' +
      String(listele.genel_indirim || 0) +
      '#' +
      (listele._from_offline ? 1 : 0);
    try {
      listele._gmFp = fp;
    } catch (eFp) {
      /* ignore */
    }
    return fp;
  }

  function slimAdisyonPayload(listele) {
    if (!listele || typeof listele !== 'object') return null;
    var out = Object.assign({}, listele);
    if (out.html) delete out.html;
    try {
      delete out._gmFp;
    } catch (eFp) {
      /* ignore */
    }
    return out;
  }

  var _adisyonPersistTimers = {};
  var _adisyonPersistPending = {};

  function flushAdisyonSnapshotPersist(id) {
    var row = _adisyonPersistPending[id];
    delete _adisyonPersistPending[id];
    delete _adisyonPersistTimers[id];
    if (!row || !row.listele) return;
    try {
      var all = lsGet(ADISYON_LS_KEY) || { byMasaId: {} };
      if (!all.byMasaId) all.byMasaId = {};
      all.byMasaId[id] = { listele: row.listele, saved_at: row.saved_at };
      all.saved_at = new Date().toISOString();
      lsSet(ADISYON_LS_KEY, all);
    } catch (eLs) {
      /* ignore */
    }
    if (hasHostOffline()) {
      try {
        window.GmHost.offlineSnapshotSet('adisyon', { masa_id: id, listele: row.listele });
      } catch (eHost) {
        /* ignore */
      }
    }
  }

  function saveAdisyonSnapshot(masaId, listele) {
    var id = String(masaId || '');
    if (!id || !listele) return Promise.resolve({ ok: false });
    var slim = slimAdisyonPayload(listele);
    var savedAt = new Date().toISOString();
    adisyonMem[id] = { listele: slim, saved_at: savedAt };
    trimAdisyonMem();
    // Bellek anında; localStorage/disk debounce — kiosk main thread'i rahatlatır
    _adisyonPersistPending[id] = { listele: slim, saved_at: savedAt };
    if (_adisyonPersistTimers[id]) clearTimeout(_adisyonPersistTimers[id]);
    _adisyonPersistTimers[id] = setTimeout(function () {
      flushAdisyonSnapshotPersist(id);
    }, 900);
    return Promise.resolve({ ok: true, via: 'memory' });
  }

  function loadAdisyonSnapshot(masaId) {
    var id = String(masaId || '');
    if (!id) return Promise.resolve({ ok: false });
    if (adisyonMem[id] && adisyonMem[id].listele) {
      return Promise.resolve({
        ok: true,
        masa_id: id,
        listele: adisyonMem[id].listele,
        saved_at: adisyonMem[id].saved_at,
        via: 'memory',
      });
    }
    function fromLs() {
      var all = lsGet(ADISYON_LS_KEY);
      var row = all && all.byMasaId && all.byMasaId[id];
      if (!row || !row.listele) return null;
      adisyonMem[id] = row;
      return {
        ok: true,
        masa_id: id,
        listele: row.listele,
        saved_at: row.saved_at,
        via: 'localStorage',
      };
    }
    if (hasHostOffline()) {
      return Promise.resolve(window.GmHost.offlineSnapshotGet('adisyon:' + id))
        .then(function (res) {
          if (res && res.ok && res.listele) {
            adisyonMem[id] = { listele: res.listele, saved_at: res.saved_at };
            return {
              ok: true,
              masa_id: id,
              listele: res.listele,
              saved_at: res.saved_at,
              via: 'disk',
            };
          }
          return fromLs() || { ok: false };
        })
        .catch(function () {
          return fromLs() || { ok: false };
        });
    }
    return Promise.resolve(fromLs() || { ok: false });
  }

  function adisyonFromBootstrapRows(rows, masaId) {
    var mid = Number(masaId) || 0;
    var list = Array.isArray(rows) ? rows : [];
    var filtered = list.filter(function (r) {
      return Number(r.masa_id) === mid;
    });
    var kalemler = [];
    var ara = 0;
    var servis = 0;
    var bahsis = 0;
    var indirim = 0;
    var odenen = 0;
    filtered.forEach(function (s) {
      var ekstra = String(s.ekstra_tip || 'normal');
      var durum = String(s.durum || '');
      var ad =
        String(
          s.join_urun_adi ||
            s.urun_adi ||
            s.join_nargile_adi ||
            s.nargile_adi ||
            (ekstra === 'servis' ? 'Servis' : ekstra === 'bahsis' ? 'Bahşiş' : ekstra === 'indirim' ? 'İndirim' : 'Ürün')
        ) || 'Ürün';
      var adet =
        s.net_adet != null && s.net_adet !== ''
          ? Number(s.net_adet)
          : Math.max(0, (Number(s.adet) || 0) - (Number(s.iade_adet) || 0));
      if (adet < 0) adet = 0;
      var fiyat = Number(s.fiyat) || 0;
      var ind = Number(s.indirim_tutar) || 0;
      var brut = fiyat * adet;
      var net = Math.max(0, brut - ind);
      if (durum !== 'odendi') {
        if (ekstra === 'servis') servis += brut;
        else if (ekstra === 'bahsis') bahsis += brut;
        else if (ekstra === 'indirim') indirim += Math.abs(brut) || ind;
        else {
          ara += brut;
          indirim += ind;
        }
      } else if (ekstra === 'normal') {
        odenen += net;
      }
      kalemler.push({
        id: Number(s.id) || 0,
        urun_id: Number(s.urun_id) || 0,
        nargile_id: Number(s.nargile_id) || 0,
        urun_adi: ad,
        adet: adet,
        net_adet: adet,
        fiyat: fiyat,
        indirim_tutar: ind,
        ekstra_tip: ekstra,
        durum: durum,
        varyasyon_ozet: String(s.varyasyon_ozet || ''),
        kalem_notu: String(s.kalem_notu || s.not || ''),
        iade: false,
        personel_isim: String(s.personel_isim || s.personel_ad || s.ad_soyad || s.join_personel_isim || ''),
        ilk_ekleyen_isim: String(s.ilk_ekleyen_isim || s.join_ilk_ekleyen_isim || ''),
        mutfak_durum: String(s.mutfak_durum || ''),
        gelis: Number(s.gelis) === 2 ? 2 : 1,
        mutfak_personel_id: Number(s.mutfak_personel_id) || 0,
        mutfak_personel_isim: String(s.mutfak_personel_isim || ''),
        tarih: String(s.tarih || s.olusturma_tarihi || ''),
        _offline: true,
      });
    });
    var acik = Math.max(0, ara + servis + bahsis - indirim);
    var kalan = Math.max(0, acik - odenen);
    return {
      kalemler: kalemler,
      ara_toplam: ara.toFixed(2),
      servis_ucreti: servis.toFixed(2),
      bahsis_ucreti: bahsis.toFixed(2),
      genel_indirim: indirim.toFixed(2),
      acik_toplam: acik.toFixed(2),
      odenen_tutar: odenen.toFixed(2),
      kalan_tutar: kalan.toFixed(2),
      toplam: kalan.toFixed(2),
      toplam_adet: kalemler
        .filter(function (k) {
          return k.ekstra_tip === 'normal' && k.durum !== 'odendi';
        })
        .reduce(function (n, k) {
          return n + (Number(k.adet) || 0);
        }, 0),
      _from_offline: true,
    };
  }

  function resolveOfflineAdisyon(masaId) {
    var id = String(masaId || '');
    return loadAdisyonSnapshot(id).then(function (snap) {
      if (snap && snap.ok && snap.listele) {
        return { ok: true, listele: snap.listele, via: snap.via || 'disk' };
      }
      return fetchBootstrap({ allowStale: true })
        .then(function (boot) {
          if (!boot || !Array.isArray(boot.siparisler_masa)) {
            return { ok: false };
          }
          var mapped = adisyonFromBootstrapRows(boot.siparisler_masa, id);
          saveAdisyonSnapshot(id, mapped);
          return { ok: true, listele: mapped, via: 'bootstrap' };
        })
        .catch(function () {
          return { ok: false };
        });
    });
  }

  function mergeDraftIntoAdisyon(listele, draftItems) {
    var base = slimAdisyonPayload(listele) || {
      kalemler: [],
      ara_toplam: '0.00',
      servis_ucreti: '0.00',
      genel_indirim: '0.00',
      kalan_tutar: '0.00',
      toplam: '0.00',
      odenen_tutar: '0.00',
    };
    var kalemler = Array.isArray(base.kalemler) ? base.kalemler.slice() : [];
    var ara = Number(base.ara_toplam) || 0;
    var pending = Array.isArray(draftItems) ? draftItems : [];
    var tmpId = -Date.now();
    pending.forEach(function (d, idx) {
      var adet = Number(d.adet) || 0;
      var fiyat = Number(d.fiyat) || 0;
      ara += fiyat * adet;
      kalemler.push({
        id: tmpId - idx,
        urun_id: d.tip === 'urun' ? Number(d.id) || 0 : 0,
        nargile_id: d.tip === 'nargile' ? Number(d.id) || 0 : 0,
        urun_adi: d.ad || 'Ürün',
        adet: adet,
        fiyat: fiyat,
        indirim_tutar: 0,
        ekstra_tip: 'normal',
        durum: 'hazirlaniyor',
        varyasyon_ozet: d.varyasyon_ozet || '',
        kalem_notu: d.not || '',
        iade: false,
        personel_isim: String(d.personel_isim || ''),
        tarih: String(d.tarih || new Date().toISOString().slice(0, 19).replace('T', ' ')),
        _pendingClientOp: true,
        _offline: true,
      });
    });
    var srv = Number(base.servis_ucreti) || 0;
    var bhs = Number(base.bahsis_ucreti) || 0;
    var ind = Number(base.genel_indirim) || 0;
    var odenen = Number(base.odenen_tutar) || 0;
    var acik = Math.max(0, ara + srv + bhs - ind);
    var kalan = Math.max(0, acik - odenen);
    base.kalemler = kalemler;
    base.ara_toplam = ara.toFixed(2);
    base.acik_toplam = acik.toFixed(2);
    base.kalan_tutar = kalan.toFixed(2);
    base.toplam = kalan.toFixed(2);
    base._from_offline = true;
    try {
      delete base._gmFp;
    } catch (eMergeFp) {
      /* ignore */
    }
    return base;
  }

  function emptyAdisyonPayload() {
    return {
      kalemler: [],
      ara_toplam: '0.00',
      servis_ucreti: '0.00',
      bahsis_ucreti: '0.00',
      genel_indirim: '0.00',
      acik_toplam: '0.00',
      odenen_tutar: '0.00',
      kalan_tutar: '0.00',
      toplam: '0.00',
      toplam_adet: 0,
      _from_offline: true,
    };
  }

  function recomputeAdisyonTotals(listele) {
    var base = slimAdisyonPayload(listele) || emptyAdisyonPayload();
    try {
      delete base._gmFp;
    } catch (eFpClear) {
      /* ignore */
    }
    var kalemler = Array.isArray(base.kalemler) ? base.kalemler : [];
    var ara = 0;
    var servis = 0;
    var bahsis = 0;
    var indirim = 0;
    var odenen = 0;
    var adet = 0;
    kalemler.forEach(function (k) {
      if (k && (k.iade || String(k.ekstra_tip || '') === 'iade')) return;
      var ekstra = String(k.ekstra_tip || 'normal');
      var durum = String(k.durum || '');
      var ham = Number(k.adet) || 0;
      var a = k.net_adet != null && k.net_adet !== '' ? Number(k.net_adet) : ham;
      if (a < 0) a = 0;
      var f = Number(k.fiyat) || 0;
      var ind = Number(k.indirim_tutar) || 0;
      if (ham > 0 && a < ham && ind > 0) {
        ind = Math.round(ind * (a / ham) * 100) / 100;
      }
      var brut = f * a;
      var net = Math.max(0, brut - ind);
      if (durum === 'odendi') {
        if (ekstra === 'normal') odenen += net;
        return;
      }
      if (ekstra === 'servis') servis += brut;
      else if (ekstra === 'bahsis') bahsis += brut;
      else if (ekstra === 'indirim') indirim += Math.abs(brut) || ind;
      else {
        ara += brut;
        indirim += ind;
        adet += a;
      }
    });
    var acik = Math.max(0, ara + servis + bahsis - indirim);
    var avans = Number(base.avans_tutar || base.odenen_avans || base.avans || 0) || 0;
    var fromServer = !base._from_offline;
    if (fromServer) {
      var serverOdenen = Number(base.odenen_tutar) || 0;
      if (serverOdenen > odenen + 0.009) {
        avans = Math.max(avans, Math.round((serverOdenen - odenen) * 100) / 100);
      }
      var serverKalan =
        base.kalan_tutar != null && base.kalan_tutar !== '' ? Number(base.kalan_tutar) : NaN;
      if (Number.isFinite(serverKalan) && serverKalan >= 0 && serverKalan < acik - avans - 0.009) {
        avans = Math.max(avans, Math.round((acik - serverKalan) * 100) / 100);
      }
    }
    var kalan = Math.max(0, acik - avans);
    base.ara_toplam = ara.toFixed(2);
    base.servis_ucreti = servis.toFixed(2);
    base.bahsis_ucreti = bahsis.toFixed(2);
    base.genel_indirim = indirim.toFixed(2);
    base.acik_toplam = acik.toFixed(2);
    base.odenen_tutar = Math.max(odenen + avans, Number(base.odenen_tutar) || 0).toFixed(2);
    base.kalan_tutar = kalan.toFixed(2);
    base.avans_tutar = avans;
    base.toplam = kalan.toFixed(2);
    base.toplam_adet = adet;
    return base;
  }

  function mergeAdisyonListele(dst, src) {
    var a = slimAdisyonPayload(dst) || emptyAdisyonPayload();
    var b = slimAdisyonPayload(src) || emptyAdisyonPayload();
    var seen = {};
    var kalemler = [];
    (Array.isArray(a.kalemler) ? a.kalemler : []).forEach(function (k) {
      kalemler.push(k);
      if (k && k.id != null) seen[String(k.id)] = true;
    });
    (Array.isArray(b.kalemler) ? b.kalemler : []).forEach(function (k) {
      if (k && k.id != null && seen[String(k.id)]) return;
      kalemler.push(k);
    });
    a.kalemler = kalemler;
    a._from_offline = true;
    return recomputeAdisyonTotals(a);
  }

  function clearMasaFromBootstrap(masaId) {
    var mid = Number(masaId) || 0;
    if (!mid) return;
    var boot = bootCache.data;
    if (!boot || typeof boot !== 'object') return;
    if (Array.isArray(boot.siparisler_masa)) {
      boot.siparisler_masa = boot.siparisler_masa.filter(function (r) {
        return Number(r.masa_id) !== mid;
      });
    }
    if (Array.isArray(boot.masalar)) {
      boot.masalar.forEach(function (m) {
        if (Number(m.id) !== mid) return;
        m.adisyon_adet = 0;
        m.masa_toplam = 0;
        if (m.rezerve) m.durum = 'rezerve';
        else {
          m.durum = 'bos';
          m.oturma_baslangic = null;
        }
      });
    }
    persistBootstrapDisk(boot);
  }

  function patchBootstrapMasaTransfer(fromId, toId) {
    var fid = Number(fromId) || 0;
    var tid = Number(toId) || 0;
    if (!fid || !tid || fid === tid) return;
    var boot = bootCache.data;
    if (!boot || !Array.isArray(boot.siparisler_masa)) return;
    boot.siparisler_masa.forEach(function (r) {
      if (Number(r.masa_id) === fid) r.masa_id = tid;
    });
    persistBootstrapDisk(boot);
  }

  /**
   * Masa aktarımı: adisyonu kaynak → hedef yerelde hemen taşı.
   * Masaya girince ağ beklemeden boyansın; sunucu arka planda güncellenir.
   */
  function transferAdisyonLocal(fromId, toId) {
    var fid = String(fromId || '');
    var tid = String(toId || '');
    if (!fid || !tid || fid === tid) return Promise.resolve({ ok: false });

    function peekLocal(id) {
      if (adisyonMem[id] && adisyonMem[id].listele) return adisyonMem[id].listele;
      try {
        var all = lsGet(ADISYON_LS_KEY);
        var row = all && all.byMasaId && all.byMasaId[id];
        if (row && row.listele) {
          adisyonMem[id] = row;
          return row.listele;
        }
      } catch (e) {
        /* ignore */
      }
      return null;
    }

    function fromBootstrap(mid) {
      var boot = bootCache.data;
      if (!boot || !Array.isArray(boot.siparisler_masa)) return null;
      var mapped = adisyonFromBootstrapRows(boot.siparisler_masa, mid);
      if (!mapped || !mapped.kalemler || !mapped.kalemler.length) return null;
      return mapped;
    }

    function apply(fromListele, toListele) {
      var merged = mergeAdisyonListele(toListele || emptyAdisyonPayload(), fromListele || emptyAdisyonPayload());
      adisyonMem[tid] = { listele: merged, saved_at: new Date().toISOString() };
      adisyonMem[fid] = { listele: emptyAdisyonPayload(), saved_at: new Date().toISOString() };
      try {
        var all = lsGet(ADISYON_LS_KEY) || { byMasaId: {} };
        if (!all.byMasaId) all.byMasaId = {};
        all.byMasaId[tid] = adisyonMem[tid];
        all.byMasaId[fid] = adisyonMem[fid];
        all.saved_at = new Date().toISOString();
        lsSet(ADISYON_LS_KEY, all);
      } catch (eLs) {
        /* ignore */
      }
      patchBootstrapMasaTransfer(fid, tid);
      return Promise.all([
        saveAdisyonSnapshot(tid, merged),
        saveAdisyonSnapshot(fid, emptyAdisyonPayload()),
        syncBoardFromAdisyon(tid, merged),
        syncBoardFromAdisyon(fid, emptyAdisyonPayload()),
      ]).then(function () {
        return { ok: true, listele: merged };
      });
    }

    var fromSync = peekLocal(fid) || fromBootstrap(fid);
    var toSync = peekLocal(tid) || emptyAdisyonPayload();
    if (fromSync) {
      return apply(fromSync, toSync);
    }

    return Promise.all([resolveOfflineAdisyon(fid), loadAdisyonSnapshot(tid)])
      .then(function (pair) {
        var from = pair[0] && pair[0].ok ? pair[0].listele : emptyAdisyonPayload();
        var to = pair[1] && pair[1].ok ? pair[1].listele : emptyAdisyonPayload();
        return apply(from, to);
      })
      .catch(function () {
        return apply(emptyAdisyonPayload(), emptyAdisyonPayload());
      });
  }

  function kalemNetAdetApi(k) {
    if (!k) return 0;
    if (k.net_adet != null && k.net_adet !== '') return Math.max(0, Number(k.net_adet) || 0);
    return Math.max(0, (Number(k.adet) || 0) - (Number(k.iade_adet) || 0));
  }

  function summaryFromListele(listele) {
    var data = listele || {};
    var kalemler = Array.isArray(data.kalemler) ? data.kalemler : [];
    var adet = 0;
    var lines = 0;
    kalemler.forEach(function (k) {
      if (k.iade) return;
      if (String(k.ekstra_tip || 'normal') !== 'normal') return;
      var paid = String(k.durum) === 'odendi';
      var a = kalemNetAdetApi(k);
      if (paid) return;
      if (a <= 0.0001) return;
      adet += a;
      lines += 1;
    });
    var hasExplicit =
      (data.kalan_tutar != null && data.kalan_tutar !== '') ||
      (data.acik_toplam != null && data.acik_toplam !== '') ||
      (data.toplam != null && data.toplam !== '');
    var toplam = 0;
    if (data.kalan_tutar != null && data.kalan_tutar !== '') {
      toplam = Number(data.kalan_tutar) || 0;
    } else if (data.acik_toplam != null && data.acik_toplam !== '') {
      toplam = Number(data.acik_toplam) || 0;
    } else if (data.toplam != null && data.toplam !== '') {
      toplam = Number(data.toplam) || 0;
    }
    // Kalan 0 geçerli (tam indirim / tam ödeme). 0'ı "yok" sanıp ürün fiyatını yeniden toplama.
    if (!hasExplicit && adet > 0) {
      toplam = 0;
      kalemler.forEach(function (k) {
        if (k.iade || String(k.durum) === 'odendi') return;
        var ekstra = String(k.ekstra_tip || 'normal');
        var a = kalemNetAdetApi(k);
        var f = Number(k.fiyat) || 0;
        if (ekstra === 'indirim') {
          toplam -= Math.abs(f * (a || Number(k.adet) || 1) - (Number(k.indirim_tutar) || 0));
          return;
        }
        if (ekstra === 'servis' || ekstra === 'bahsis') {
          toplam += f * (a || 1);
          return;
        }
        if (ekstra !== 'normal') return;
        if (a <= 0.0001) return;
        var ham = Number(k.adet) || 0;
        var ind = Number(k.indirim_tutar) || 0;
        if (ham > 0 && a < ham && ind > 0) ind = Math.round(ind * (a / ham) * 100) / 100;
        toplam += f * a - ind;
      });
      toplam = Math.round(Math.max(0, toplam) * 100) / 100;
    }
    var odenen = Number(data.odenen_tutar) || 0;
    var bosAdisyon =
      (Number(data.bos_adisyon) === 1 || data.bos_adisyon === true) &&
      lines <= 0 &&
      toplam <= 0.009;
    var busy = lines > 0 || toplam > 0.009 || bosAdisyon;
    return {
      adisyon_adet: lines > 0 ? lines : Math.round(adet * 1000) / 1000,
      masa_toplam: Math.round(toplam * 100) / 100,
      bos_adisyon: bosAdisyon ? 1 : 0,
      durum: busy ? 'dolu' : 'bos',
      busy: busy,
    };
  }

  /** Adisyon değişince masalar kartını yerelde güncelle (adet / tutar / dolu). */
  function syncBoardFromAdisyon(masaId, listele, opts) {
    opts = opts || {};
    var mid = Number(masaId) || 0;
    if (!mid) return Promise.resolve({ ok: false });
    var sum;
    if (opts.occupancy && typeof opts.occupancy === 'object') {
      var occAdet = Number(opts.occupancy.adisyon_adet) || 0;
      var occTutar = Number(opts.occupancy.masa_toplam) || 0;
      var occBos = Number(opts.occupancy.bos_adisyon) === 1 || opts.occupancy.bos_adisyon === true;
      var occBusy = occAdet > 0 || occTutar > 0.009 || occBos;
      sum = {
        adisyon_adet: occAdet,
        masa_toplam: Math.round(occTutar * 100) / 100,
        bos_adisyon: occBos ? 1 : 0,
        durum: occBusy ? 'dolu' : 'bos',
        busy: occBusy,
      };
    } else {
      sum = summaryFromListele(listele);
    }
    if (!sum.busy) {
      markBoardLocalClear(mid);
      clearMasaFromBootstrap(mid);
    } else if (boardLocalClearUntil[String(mid)] && boardLocalClearUntil[String(mid)] > Date.now()) {
      sum = {
        adisyon_adet: 0,
        masa_toplam: 0,
        bos_adisyon: 0,
        durum: 'bos',
        busy: false,
      };
    } else {
      clearBoardLocalClear(mid);
    }

    function patchBoardObj(board) {
      if (!board || !Array.isArray(board.masalar)) return false;
      var hit = false;
      board.masalar.forEach(function (m) {
        if (Number(m.id) !== mid && Number(m.masa_id) !== mid) return;
        hit = true;
        m.adisyon_adet = sum.adisyon_adet;
        m.masa_toplam = sum.masa_toplam;
        m.bos_adisyon = sum.bos_adisyon ? 1 : 0;
        if (sum.busy) {
          m.durum = 'dolu';
        } else if (m.rezerve) {
          m.durum = 'rezerve';
        } else {
          m.durum = 'bos';
          m.oturma_baslangic = null;
        }
      });
      return hit;
    }

    function afterSave(res) {
      var board = boardCache.data;
      if (board && board.ok) {
        try {
          emitBoardUpdated(board, {
            masa_id: mid,
            adisyon_adet: sum.adisyon_adet,
            skipLan: !!opts.skipLan,
            forceUi: !!opts.forceUi,
          });
        } catch (eEm) {
          /* ignore */
        }
      }
      return res;
    }

    if (boardCache.data && boardCache.data.ok && patchBoardObj(boardCache.data)) {
      return saveBoardSnapshot(boardCache.data, boardCache.katId, boardCache.filtre).then(afterSave);
    }

    return loadBoardSnapshot({}).then(function (pack) {
      if (!pack || !pack.ok || !pack.board) return { ok: false };
      if (!patchBoardObj(pack.board)) return { ok: false };
      return saveBoardSnapshot(pack.board, pack.kat_id, pack.filtre).then(afterSave);
    });
  }

  /**
   * Sunucu board'u boşken yerel adisyon varsa kartı doldur (yalnız outbox beklerken).
   * Kapatılmış / boş yerel adisyonu asla doluya çevirme.
   */
  function reconcileBoardFromAdisyonCache(board) {
    if (!board || !Array.isArray(board.masalar)) {
      return Promise.resolve({ ok: false, board: board });
    }
    applyLocalBoardClears(board);
    var store = {};
    try {
      Object.keys(adisyonMem).forEach(function (k) {
        if (adisyonMem[k] && adisyonMem[k].listele) store[k] = adisyonMem[k].listele;
      });
      var ls = lsGet(ADISYON_LS_KEY);
      if (ls && ls.byMasaId) {
        Object.keys(ls.byMasaId).forEach(function (k) {
          if (!store[k] && ls.byMasaId[k] && ls.byMasaId[k].listele) {
            store[k] = ls.byMasaId[k].listele;
          }
        });
      }
    } catch (e) {
      /* ignore */
    }

    var changed = false;
    board.masalar.forEach(function (m) {
      var id = String(m.id);
      // Az önce kapatıldıysa sunucu gecikse bile boş bırak
      if (boardLocalClearUntil[id] && boardLocalClearUntil[id] > Date.now()) {
        if ((Number(m.adisyon_adet) || 0) > 0 || (Number(m.masa_toplam) || 0) > 0.009) {
          m.adisyon_adet = 0;
          m.masa_toplam = 0;
          m.durum = m.rezerve ? 'rezerve' : 'bos';
          m.oturma_baslangic = null;
          changed = true;
        }
        return;
      }
      var listele = store[id];
      if (!listele) return;
      var sum = summaryFromListele(listele);
      if (!sum.busy) {
        var remoteBusyClear =
          (Number(m.adisyon_adet) || 0) > 0 || (Number(m.masa_toplam) || 0) > 0.009;
        if (remoteBusyClear && listele._from_offline) {
          m.adisyon_adet = 0;
          m.masa_toplam = 0;
          m.durum = m.rezerve ? 'rezerve' : 'bos';
          m.oturma_baslangic = null;
          changed = true;
        }
        return;
      }
      var remoteBusy =
        (Number(m.adisyon_adet) || 0) > 0 ||
        (Number(m.masa_toplam) || 0) > 0.009 ||
        Number(m.bos_adisyon) === 1;
      if (!remoteBusy && !hasPendingOutboxForMasaSync(id) && !sum.busy) return;
      var curToplam = Number(m.masa_toplam) || 0;
      var curAdet = Number(m.adisyon_adet) || 0;
      if (
        Math.abs(curToplam - sum.masa_toplam) > 0.009 ||
        curAdet !== sum.adisyon_adet ||
        String(m.durum) !== 'dolu'
      ) {
        m.adisyon_adet = sum.adisyon_adet;
        m.masa_toplam = sum.masa_toplam;
        m.bos_adisyon = sum.bos_adisyon ? 1 : 0;
        m.durum = 'dolu';
        changed = true;
      }
    });

    if (!changed) return Promise.resolve({ ok: true, board: board, changed: false });
    return saveBoardSnapshot(
      board,
      boardCache.katId || 'tumu',
      boardCache.filtre || 'tumu'
    ).then(function () {
      return { ok: true, board: board, changed: true };
    });
  }

  var warmBoardTimer = null;
  var warmBoardWaiters = [];

  /** Açılışta masalar board'unu ağa çekip diske yaz — Masalar'a girince şak diye gelsin. */
  function warmMasalarBoard() {
    return fetchJson('/islem/masa_listele_json.php?kat_id=tumu&filtre=tumu')
      .then(function (data) {
        if (data && data.ok) {
          applyLocalBoardClears(data);
          try {
            reconcileBoardFromAdisyonCache(data);
          } catch (eRec) {
            /* ignore */
          }
          saveBoardSnapshot(data, 'tumu', 'tumu');
        }
        return data;
      })
      .catch(function () {
        return null;
      });
  }

  /** Live bump fırtınasında tek fetch — 80ms debounce. */
  function warmMasalarBoardDebounced(delayMs) {
    var ms = typeof delayMs === 'number' ? delayMs : 80;
    return new Promise(function (resolve) {
      warmBoardWaiters.push(resolve);
      if (warmBoardTimer) clearTimeout(warmBoardTimer);
      warmBoardTimer = setTimeout(function () {
        warmBoardTimer = null;
        var waiters = warmBoardWaiters.slice();
        warmBoardWaiters = [];
        warmMasalarBoard().then(function (data) {
          waiters.forEach(function (fn) {
            try {
              fn(data);
            } catch (eW) {
              /* ignore */
            }
          });
        });
      }, ms);
    });
  }

  /** Senkron peek — Promise/IPC yok; masa detay ilk frame'de boyasın. */
  function peekAdisyonSync(masaId) {
    var id = String(masaId || '');
    if (!id) return null;
    if (adisyonMem[id] && adisyonMem[id].listele) {
      return {
        ok: true,
        masa_id: id,
        listele: adisyonMem[id].listele,
        saved_at: adisyonMem[id].saved_at,
        via: 'memory',
      };
    }
    try {
      var all = lsGet(ADISYON_LS_KEY);
      var row = all && all.byMasaId && all.byMasaId[id];
      if (row && row.listele) {
        adisyonMem[id] = row;
        return {
          ok: true,
          masa_id: id,
          listele: row.listele,
          saved_at: row.saved_at,
          via: 'localStorage',
        };
      }
    } catch (ePeek) {
      /* ignore */
    }
    return null;
  }

  function peekBoardMasaSync(masaId) {
    var mid = Number(masaId) || 0;
    if (!mid || !boardCache.data || !Array.isArray(boardCache.data.masalar)) return null;
    var hit = null;
    boardCache.data.masalar.some(function (m) {
      if (Number(m.id) === mid) {
        hit = m;
        return true;
      }
      return false;
    });
    return hit;
  }

  /**
   * Bootstrap siparisler_masa satırlarını masa bazlı adisyon belleğine yaz.
   * Taze ağ listele'sini (son 90sn) ezmez.
   */
  function hydrateAdisyonsFromBootstrap(boot) {
    if (!boot || !Array.isArray(boot.siparisler_masa) || !boot.siparisler_masa.length) {
      return 0;
    }
    var ids = {};
    boot.siparisler_masa.forEach(function (r) {
      var mid = String(Number(r && r.masa_id) || '');
      if (mid && mid !== '0') ids[mid] = true;
    });
    var keys = Object.keys(ids);
    if (!keys.length) return 0;
    var all = null;
    try {
      all = lsGet(ADISYON_LS_KEY) || { byMasaId: {} };
    } catch (eLs) {
      all = { byMasaId: {} };
    }
    if (!all.byMasaId) all.byMasaId = {};
    var n = 0;
    var now = Date.now();
    keys.forEach(function (mid) {
      var existing = adisyonMem[mid];
      if (existing && existing.listele) {
        // Az önce kapatılmış / boş yerel — bootstrap ile doldurma
        if (boardLocalClearUntil[mid] && boardLocalClearUntil[mid] > now) return;
        var existingSum = summaryFromListele(existing.listele);
        if (!existingSum.busy) {
          var emptyAge = now - Date.parse(existing.saved_at || '');
          if (isFinite(emptyAge) && emptyAge >= 0 && emptyAge < 120000) return;
        }
        if (!existing.listele._from_offline) {
          var age = now - Date.parse(existing.saved_at || '');
          if (isFinite(age) && age >= 0 && age < 90000) return;
        }
      }
      var mapped = adisyonFromBootstrapRows(boot.siparisler_masa, mid);
      var slim = slimAdisyonPayload(mapped);
      var row = { listele: slim, saved_at: new Date().toISOString() };
      adisyonMem[mid] = row;
      all.byMasaId[mid] = row;
      n += 1;
    });
    if (n) {
      all.saved_at = new Date().toISOString();
      try {
        lsSet(ADISYON_LS_KEY, all);
      } catch (eSet) {
        /* ignore */
      }
    }
    return n;
  }

  function busyMasaIdsFromBoard(board) {
    var ids = [];
    var seen = {};
    var src = board && Array.isArray(board.masalar) ? board.masalar : null;
    if (!src && boardCache.data && Array.isArray(boardCache.data.masalar)) {
      src = boardCache.data.masalar;
    }
    if (!src) return ids;
    src.forEach(function (m) {
      var id = Number(m && m.id) || 0;
      if (!id || seen[id]) return;
      var busy =
        String(m.durum || '') === 'dolu' ||
        (Number(m.adisyon_adet) || 0) > 0 ||
        (Number(m.masa_toplam) || 0) > 0.009;
      if (!busy) return;
      seen[id] = true;
      ids.push(id);
    });
    return ids;
  }

  function currentOpenMasaId() {
    try {
      var cur = window.GmRouter && typeof window.GmRouter.current === 'function' ? window.GmRouter.current() : null;
      if (cur && cur.route && cur.route.name === 'masa-detay' && cur.params && cur.params.id) {
        return Number(cur.params.id) || 0;
      }
    } catch (eR) {
      /* ignore */
    }
    try {
      var hash = String((window.location && window.location.hash) || '');
      var mm = hash.match(/#?\/masa\/(\d+)/);
      if (mm && mm[1]) return Number(mm[1]) || 0;
    } catch (eH) {
      /* ignore */
    }
    return 0;
  }

  function warmAdisyonListele(masaId, opts) {
    opts = opts || {};
    var id = String(masaId || '');
    if (!id) return Promise.resolve(null);
    var force = !!opts.force;
    if (liveSync.adisyonInflight[id]) {
      if (force) liveSync.adisyonDirty[id] = true;
      return liveSync.adisyonInflight[id];
    }
    var p = postForm('/islem/siparis-islem.php', { islem: 'listele', masa_id: id })
      .then(function (data) {
        var remote = data || {};
        var remoteSum = summaryFromListele(remote);
        var existing = adisyonMem[id];
        if (
          !remoteSum.busy &&
          existing &&
          existing.listele &&
          summaryFromListele(existing.listele).busy
        ) {
          return existing.listele;
        }
        saveAdisyonSnapshot(id, remote);
        try {
          syncBoardFromAdisyon(id, remote);
        } catch (eSb) {
          /* ignore */
        }
        try {
          window.dispatchEvent(
            new CustomEvent('gm-adisyon-updated', {
              detail: { masa_id: Number(id) || 0, listele: remote, via: 'bg-warm' },
            })
          );
        } catch (eEv) {
          /* ignore */
        }
        return remote;
      })
      .catch(function () {
        return null;
      })
      .then(function (r) {
        delete liveSync.adisyonInflight[id];
        if (liveSync.adisyonDirty[id]) {
          liveSync.adisyonDirty[id] = false;
          return warmAdisyonListele(id, { force: true });
        }
        return r;
      });
    liveSync.adisyonInflight[id] = p;
    return p;
  }

  /** Dolu masaların adisyonunu arka planda sırayla ısıt (eş 1 — zayıf CPU). */
  function warmBusyAdisyons(board) {
    try {
      if (bootCache.data) hydrateAdisyonsFromBootstrap(bootCache.data);
    } catch (eH) {
      /* ignore */
    }
    var ids = busyMasaIdsFromBoard(board);
    if (!ids.length) return Promise.resolve({ ok: true, count: 0 });
    var i = 0;
    var concurrency = 1;
    function nextBatch() {
      if (i >= ids.length) return Promise.resolve();
      var batch = [];
      while (batch.length < concurrency && i < ids.length) {
        batch.push(warmAdisyonListele(ids[i++]));
      }
      return Promise.all(batch).then(nextBatch);
    }
    return nextBatch().then(function () {
      return { ok: true, count: ids.length };
    });
  }

  function emitLiveUpdated(detail) {
    try {
      window.dispatchEvent(new CustomEvent('gm-live-updated', { detail: detail || {} }));
    } catch (e) {
      /* ignore */
    }
  }

  function emitBoardUpdated(board, opts) {
    try {
      window.dispatchEvent(
        new CustomEvent('gm-board-updated', {
          detail: { board: board || null, force: !!(opts && opts.forceUi) },
        })
      );
    } catch (e) {
      /* ignore */
    }
    if (opts && opts.skipLan) return;
    try {
      if (window.GmHost && typeof window.GmHost.lanBroadcast === 'function') {
        if (window.__gmLanBcTimer) window.clearTimeout(window.__gmLanBcTimer);
        var masaId = 0;
        try {
          masaId = Number((opts && opts.masa_id) || currentOpenMasaId() || 0) || 0;
        } catch (eMid) {
          masaId = 0;
        }
        var extra = { changed: true, source: 'pos' };
        if (masaId) extra.masa_id = masaId;
        if (opts && opts.adisyon_adet != null) extra.adisyon_adet = opts.adisyon_adet;
        window.__gmLanBcTimer = window.setTimeout(function () {
          window.__gmLanBcTimer = null;
          window.GmHost.lanBroadcast('masa_guncelle', extra);
        }, 80);
      }
    } catch (eLan) {
      /* ignore */
    }
  }

  /**
   * Uygulama genelinde canlı senkron.
   * Birincil: bulut WS + LAN hub WS. Yedek: sunucunun rev longpoll'u
   * (istek açık kalır, rev değişince döner — 2sn timer değil).
   */
  function startBackgroundLiveSync() {
    if (liveSync.running) return;
    liveSync.running = true;
    liveSync.pauseDepth = 0;
    liveSync.gen += 1;
    var gen = liveSync.gen;
    var failStreak = 0;

    try {
      if (typeof window.GM_PANEL_LIVE_REV === 'number') {
        liveSync.rev = Number(window.GM_PANEL_LIVE_REV) || 0;
      }
    } catch (eRev) {
      /* ignore */
    }

    // İlk ısıtma
    warmMasalarBoard().then(function (data) {
      if (!liveSync.running || gen !== liveSync.gen) return;
      if (data && data.ok) {
        emitBoardUpdated(data);
        warmBusyAdisyons(data);
      }
    });
    fetchBootstrap({ allowStale: true })
      .then(function (boot) {
        if (boot) hydrateAdisyonsFromBootstrap(boot);
      })
      .catch(function () {});

    function occupancyListele(adet, toplam) {
      var a = Number(adet) || 0;
      var t = Number(toplam) || 0;
      if (a <= 0 && t <= 0.009) return emptyAdisyonPayload();
      var qty = Math.max(1, Math.round(a) || 1);
      return {
        kalemler: [
          {
            adet: qty,
            fiyat: t / qty,
            durum: 'hazirlaniyor',
            ekstra_tip: 'normal',
          },
        ],
        kalan_tutar: t,
        toplam: t,
        toplam_adet: a,
        _from_offline: true,
      };
    }

    function applyLanMasaTasiFromEvent(msg) {
      var k = Number(msg && msg.kaynak_id) || 0;
      var h = Number(msg && msg.hedef_id) || 0;
      if (!k || !h) return applyLanGarsonLocal(msg && msg.masa_id, msg);
      if (msg.kaynak_adisyon_adet == null && msg.hedef_adisyon_adet == null) {
        return applyLanGarsonLocal(msg.masa_id, msg);
      }
      var kOcc = {
        adisyon_adet: Number(msg.kaynak_adisyon_adet) || 0,
        masa_toplam: Number(msg.kaynak_masa_toplam) || 0,
      };
      var hOcc = {
        adisyon_adet: Number(msg.hedef_adisyon_adet) || 0,
        masa_toplam: Number(msg.hedef_masa_toplam) || 0,
      };
      var kList = occupancyListele(kOcc.adisyon_adet, kOcc.masa_toplam);
      var hList = occupancyListele(hOcc.adisyon_adet, hOcc.masa_toplam);
      saveAdisyonSnapshot(k, kList);
      saveAdisyonSnapshot(h, hList);
      try {
        window.dispatchEvent(
          new CustomEvent('gm-adisyon-updated', {
            detail: { masa_id: k, listele: kList, via: 'lan_garson' },
          })
        );
        window.dispatchEvent(
          new CustomEvent('gm-adisyon-updated', {
            detail: { masa_id: h, listele: hList, via: 'lan_garson' },
          })
        );
      } catch (eEv) {
        /* ignore */
      }
      try {
        window.dispatchEvent(
          new CustomEvent('gm-lan-masa-tasi', {
            detail: {
              kaynak_id: k,
              hedef_id: h,
              kaynak_adisyon_adet: kOcc.adisyon_adet,
              hedef_adisyon_adet: hOcc.adisyon_adet,
              kaynak_masa_toplam: kOcc.masa_toplam,
              hedef_masa_toplam: hOcc.masa_toplam,
            },
          })
        );
      } catch (eTasi) {
        /* ignore */
      }
      return syncBoardFromAdisyon(k, kList, {
        skipLan: true,
        forceUi: true,
        occupancy: kOcc,
      }).then(function () {
        return syncBoardFromAdisyon(h, hList, {
          skipLan: true,
          forceUi: true,
          occupancy: hOcc,
        });
      });
    }

    function applyLanGarsonLocal(masaId, extra) {
      extra = extra && typeof extra === 'object' ? extra : {};
      var ids = [];
      function addId(v) {
        var n = Number(v) || 0;
        if (n > 0 && ids.indexOf(n) < 0) ids.push(n);
      }
      addId(masaId);
      addId(extra.masa_id);
      addId(extra.kaynak_id);
      addId(extra.hedef_id);
      if (!ids.length || !hasHostOffline()) return Promise.resolve();
      return Promise.resolve(window.GmHost.offlineSnapshotGet('bootstrap'))
        .then(function (res) {
          var boot = res && res.bootstrap;
          if (!boot) return null;
          try {
            if (boot.ok) rememberBootstrap(boot, { skipCsrf: true, skipPersist: true });
          } catch (eBoot) {
            /* ignore */
          }
          var rows = Array.isArray(boot.siparisler_masa) ? boot.siparisler_masa : [];
          var chain = Promise.resolve();
          ids.forEach(function (id) {
            chain = chain.then(function () {
              var mapped = adisyonFromBootstrapRows(rows, id);
              if (!summaryFromListele(mapped).busy) {
                var mm = null;
                var masalar = Array.isArray(boot.masalar) ? boot.masalar : [];
                for (var i = 0; i < masalar.length; i++) {
                  var cand = masalar[i];
                  if (Number(cand && (cand.id || cand.masa_id)) === id) {
                    mm = cand;
                    break;
                  }
                }
                if (
                  mm &&
                  ((Number(mm.adisyon_adet) || 0) > 0 || (Number(mm.masa_toplam) || 0) > 0.009)
                ) {
                  mapped = occupancyListele(mm.adisyon_adet, mm.masa_toplam);
                } else if (
                  id === Number(extra.hedef_id) &&
                  ((Number(extra.hedef_adisyon_adet) || 0) > 0 ||
                    (Number(extra.hedef_masa_toplam) || 0) > 0.009)
                ) {
                  mapped = occupancyListele(extra.hedef_adisyon_adet, extra.hedef_masa_toplam);
                }
              }
              saveAdisyonSnapshot(id, mapped);
              try {
                window.dispatchEvent(
                  new CustomEvent('gm-adisyon-updated', {
                    detail: { masa_id: id, listele: mapped, via: 'lan_garson' },
                  })
                );
              } catch (eEv) {
                /* ignore */
              }
              return syncBoardFromAdisyon(id, mapped, { skipLan: true });
            });
          });
          return chain;
        })
        .catch(function () {
          return null;
        });
    }

    var lastLanHubKey = '';
    function ingestLanHubMsg(msg) {
      if (!msg || typeof msg !== 'object') return;
      var t = String(msg.type || '');
      if (t === 'hello' || t === 'pong' || t === 'auth_required' || t === 'mutfak_print' || t === 'wake') {
        return;
      }
      var key = [
        t,
        msg.rev || '',
        msg.kaynak_id || '',
        msg.hedef_id || '',
        msg.masa_id || '',
        msg.at || '',
      ].join(':');
      if (key && key === lastLanHubKey) return;
      lastLanHubKey = key;
      if (t === 'masa_guncelle' || t === 'siparis' || t === 'adisyon' || msg.changed) {
        var fromLan = msg.source === 'lan_garson' || msg.source === 'lan_hub';
        var localP = Promise.resolve();
        if (fromLan) {
          var tasi = (Number(msg.kaynak_id) || 0) > 0 && (Number(msg.hedef_id) || 0) > 0;
          localP = tasi ? applyLanMasaTasiFromEvent(msg) : applyLanGarsonLocal(msg.masa_id, msg);
        }
        localP.finally(function () {
          onLiveBump({
            changed: true,
            masa_id: msg.masa_id,
            source: fromLan ? 'lan_hub' : msg.source || 'lan_hub',
            rev: msg.rev,
            masalar: fromLan ? false : undefined,
            adisyon: fromLan ? false : undefined,
            bootstrap: fromLan ? false : undefined,
          });
        });
      }
    }

    function startLanHubSocket() {
      try {
        if (window.location.protocol === 'https:') {
          return;
        }
      } catch (eHttps) {
        /* continue */
      }
      if (window.__gmLanHubWsConnecting) return;
      var backoff = 400;
      function connect() {
        if (!liveSync.running || gen !== liveSync.gen) return;
        window.__gmLanHubWsConnecting = true;
        var ws;
        var hint = '';
        try {
          hint = String(window.GM_LAN_LOCAL_HINT || 'http://127.0.0.1:8787');
        } catch (eHint) {
          hint = 'http://127.0.0.1:8787';
        }
        var wsUrl = 'ws://127.0.0.1:8787/ws';
        try {
          var hu = new URL(hint);
          wsUrl = 'ws://' + (hu.hostname || '127.0.0.1') + ':' + (hu.port || '8787') + '/ws';
        } catch (eUrl) {
          /* keep */
        }
        try {
          ws = new WebSocket(wsUrl);
        } catch (eWs) {
          window.__gmLanHubWsConnecting = false;
          window.setTimeout(connect, backoff);
          backoff = Math.min(8000, Math.floor(backoff * 1.6));
          return;
        }
        window.__gmLanHubWs = ws;
        ws.onopen = function () {
          backoff = 400;
          window.__gmLanHubWsConnecting = false;
        };
        ws.onmessage = function (ev) {
          var msg = null;
          try {
            msg = JSON.parse(ev && ev.data);
          } catch (eParse) {
            return;
          }
          ingestLanHubMsg(msg);
        };
        ws.onclose = function () {
          window.__gmLanHubWs = null;
          window.__gmLanHubWsConnecting = false;
          if (!liveSync.running || gen !== liveSync.gen) return;
          window.setTimeout(connect, backoff);
          backoff = Math.min(8000, Math.floor(backoff * 1.6));
        };
        ws.onerror = function () {
          try {
            ws.close();
          } catch (eClose) {
            /* ignore */
          }
        };
      }
      connect();
    }
    startLanHubSocket();
    try {
      if (window.GmHost && typeof window.GmHost.onLanHubEvent === 'function') {
        window.GmHost.onLanHubEvent(ingestLanHubMsg);
      }
    } catch (eIpc) {
      /* ignore */
    }

    function onLiveBump(r) {
      liveSync.lastBumpAt = Date.now();
      if (r && typeof r.rev === 'number') {
        liveSync.rev = r.rev;
        try {
          window.GM_PANEL_LIVE_REV = r.rev;
        } catch (eG) {
          /* ignore */
        }
      }
      emitLiveUpdated(r);
      // Açık adisyon: ilgili masa (veya masa_id yoksa) tazele
      var openMid = currentOpenMasaId();
      if (r && r.changed && openMid && r.adisyon !== false) {
        var bumpMid = Number(r.masa_id) || 0;
        if (!bumpMid || bumpMid === openMid) {
          warmAdisyonListele(openMid, { force: true });
        }
      }
      if (r && r.changed && r.masalar !== false) {
        warmMasalarBoardDebounced(80).then(function (data) {
          if (!liveSync.running || gen !== liveSync.gen) return;
          if (data && data.ok) {
            emitBoardUpdated(data, { skipLan: r.source === 'lan_hub' });
            // Masa detay açıkken diğer masaları ısıtma — açık adisyon öncelikli kalsın
            if (!currentOpenMasaId()) {
              return warmBusyAdisyons(data);
            }
          }
        });
      } else if (r && r.changed && r.bootstrap !== false) {
        refreshBootstrapBackground();
      }
    }

    function scheduleBackupTick(ms) {
      if (liveSync.lpTimer) {
        window.clearTimeout(liveSync.lpTimer);
        liveSync.lpTimer = null;
      }
      liveSync.lpTimer = window.setTimeout(function () {
        liveSync.lpTimer = null;
        tick();
      }, Math.max(0, Number(ms) || 0));
    }

    function tick() {
      if (!liveSync.running || gen !== liveSync.gen) return;
      if (isPanelLiveWsConnected()) {
        return;
      }
      if (liveSync.pauseDepth > 0) {
        scheduleBackupTick(400);
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) {
        scheduleBackupTick(4000);
        return;
      }
      if (liveSync.lpInflight) return;

      // Yedek: WS kopukken Redis wait. t=6 (5–8) — 12/25 sn FPM tutmaz.
      var rev = Number(liveSync.rev) || 0;
      var holdSec = 6;
      var startedAt = Date.now();
      liveSync.lpInflight = true;
      fetchJson(
        '/islem/panel-live-longpoll.php?rev=' +
          encodeURIComponent(rev) +
          '&t=' +
          holdSec +
          '&_=' +
          Date.now(),
        { timeoutMs: (holdSec + 8) * 1000 }
      )
        .then(function (r) {
          liveSync.lpInflight = false;
          if (!liveSync.running || gen !== liveSync.gen) return;
          failStreak = 0;
          if (r && typeof r.rev === 'number') liveSync.rev = r.rev;
          if (r && r.changed) onLiveBump(r);
          if (isPanelLiveWsConnected()) return;
          var wait = r && r.changed ? 150 : Number(r && r.next_poll_ms) || 150;
          if (!(r && r.changed) && Date.now() - startedAt < 2000) {
            wait = Math.max(wait, 2000 - (Date.now() - startedAt));
          }
          scheduleBackupTick(Math.min(Math.max(wait, 80), 2000));
        })
        .catch(function () {
          liveSync.lpInflight = false;
          if (!liveSync.running || gen !== liveSync.gen) return;
          if (isPanelLiveWsConnected()) return;
          failStreak += 1;
          var backoff = Math.min(2500 * failStreak, 12000);
          if (failStreak === 1 || failStreak % 3 === 0) {
            warmMasalarBoard().then(function (d) {
              if (d && d.ok) {
                emitBoardUpdated(d);
                if (!currentOpenMasaId()) warmBusyAdisyons(d);
              }
            });
          }
          scheduleBackupTick(backoff);
        });
    }

    liveSync.tickFn = tick;

    if (liveSync.backupTimer) {
      window.clearInterval(liveSync.backupTimer);
      liveSync.backupTimer = null;
    }
    liveSync.backupTimer = window.setInterval(function () {
      if (!liveSync.running || gen !== liveSync.gen || liveSync.pauseDepth > 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      // Yalnız WS kopuksa board'u yedekle; bağlıyken bump yeter
      if (isPanelLiveWsConnected()) return;
      if (liveSync.lastBumpAt && Date.now() - liveSync.lastBumpAt < 8000) {
        return;
      }
      warmMasalarBoard().then(function (d) {
        if (d && d.ok) {
          emitBoardUpdated(d);
          if (!currentOpenMasaId()) warmBusyAdisyons(d);
        }
      });
    }, 15000);

    startPanelLiveWs(onLiveBump, gen);
    // WS 800ms içinde açılırsa longpoll hiç başlamaz (FPM worker tutulmaz).
    scheduleBackupTick(800);
  }

  /** Sayfa yükü sırasında yeni longpoll başlatma (PHP session / bağlantı serbest kalsın). */
  function pauseBackgroundLiveSync() {
    liveSync.pauseDepth = (liveSync.pauseDepth || 0) + 1;
  }

  function resumeBackgroundLiveSync() {
    liveSync.pauseDepth = Math.max(0, (liveSync.pauseDepth || 0) - 1);
  }

  function withLiveSyncPaused(work) {
    pauseBackgroundLiveSync();
    return Promise.resolve()
      .then(function () {
        return typeof work === 'function' ? work() : work;
      })
      .then(
        function (v) {
          resumeBackgroundLiveSync();
          return v;
        },
        function (e) {
          resumeBackgroundLiveSync();
          throw e;
        }
      );
  }

  function stopBackgroundLiveSync() {
    liveSync.running = false;
    liveSync.pauseDepth = 0;
    liveSync.gen += 1;
    liveSync.tickFn = null;
    liveSync.onBump = null;
    liveSync.lpInflight = false;
    if (liveSync.lpTimer) {
      window.clearTimeout(liveSync.lpTimer);
      liveSync.lpTimer = null;
    }
    stopPanelLiveWs();
    if (liveSync.backupTimer) {
      window.clearInterval(liveSync.backupTimer);
      liveSync.backupTimer = null;
    }
  }

  function isBackgroundLiveSyncRunning() {
    return !!liveSync.running;
  }

  function refreshBootstrapBackground() {
    if (bootCache.inflight) return bootCache.inflight;
    bootCache.inflight = fetchBootstrapPayload('/islem/offline-bootstrap.php')
      .then(function (boot) {
        return rememberBootstrap(boot);
      })
      .catch(function () {
        return bootCache.data;
      })
      .then(function (boot) {
        bootCache.inflight = null;
        return boot;
      });
    return bootCache.inflight;
  }

  function fetchBootstrapPayload(path, skipEtag) {
    var headers = skipEtag ? {} : bootstrapCatalogHeaders();
    return fetchJson(path, { headers: headers }).then(function (boot) {
      if (boot && boot.not_modified) {
        var merged = applyBootstrapNotModified(boot);
        if (merged) return merged;
        if (!skipEtag) return fetchBootstrapPayload(path, true);
        throw new Error('bootstrap_stale_etag');
      }
      return boot;
    });
  }

  function fetchBootstrapFromNetwork(opts) {
    opts = opts || {};
    if (bootCache.inflight) return bootCache.inflight;

    var path = '/islem/offline-bootstrap.php';
    if (opts.masaId) {
      path += '?masa_id=' + encodeURIComponent(opts.masaId);
    }

    bootCache.inflight = fetchBootstrapPayload(path)
      .then(function (boot) {
        return rememberBootstrap(boot);
      })
      .then(function (boot) {
        bootCache.inflight = null;
        return boot;
      })
      .catch(function (err) {
        bootCache.inflight = null;
        if (bootCache.data && bootCache.data.ok) return bootCache.data;
        if (hasHostOffline()) {
          return Promise.resolve(window.GmHost.offlineSnapshotGet('bootstrap')).then(function (res) {
            if (res && res.bootstrap && res.bootstrap.ok) {
              return rememberBootstrap(res.bootstrap);
            }
            throw err;
          });
        }
        throw err;
      });

    return bootCache.inflight;
  }

  function loadBootstrapFromDisk() {
    if (!hasHostOffline()) return Promise.resolve(null);
    return Promise.resolve(window.GmHost.offlineSnapshotGet('bootstrap'))
      .then(function (res) {
        if (res && res.bootstrap && res.bootstrap.ok) {
          // Hemen boya; CSRF'yi ağ yenilemesi gelsin diye diskten yazma (403 önlemi)
          return rememberBootstrap(res.bootstrap, { skipCsrf: true, skipPersist: true });
        }
        return null;
      })
      .catch(function () {
        return null;
      });
  }

  /**
   * offline-bootstrap — bellek / disk önce, ağ arka planda (stale-while-revalidate).
   * opts.force: ağı zorla
   * opts.allowStale: disk/bellek ile hemen dön (varsayılan: true, force değilse)
   * opts.masaId: sunucuya masa_id ileter (önbellek anahtarı aynı; adisyon ayrı çekilir)
   */
  function fetchBootstrap(opts) {
    opts = opts || {};
    var force = !!opts.force;
    var allowStale = opts.allowStale != null ? !!opts.allowStale : !force;
    var now = Date.now();
    var fresh =
      !force &&
      bootCache.data &&
      bootCache.data.ok &&
      now - bootCache.at < BOOT_TTL_MS;

    if (fresh) {
      return Promise.resolve(bootCache.data);
    }

    // Eski ama dolu bellek: hemen boya, arka planda yenile
    if (allowStale && bootCache.data && bootCache.data.ok) {
      refreshBootstrapBackground();
      return Promise.resolve(bootCache.data);
    }

    if (force) {
      return fetchBootstrapFromNetwork(opts);
    }

    // Soğuk açılış: diskten anında göster, ağı arka planda çek
    if (allowStale && hasHostOffline() && !(bootCache.data && bootCache.data.ok)) {
      return loadBootstrapFromDisk().then(function (diskBoot) {
        if (diskBoot && diskBoot.ok) {
          refreshBootstrapBackground();
          return diskBoot;
        }
        return fetchBootstrapFromNetwork(opts);
      });
    }

    return fetchBootstrapFromNetwork(opts);
  }

  var PRINTER_LS_KEY = 'gm_adisyon_printer_v1';
  var printerPrefs = null;

  function isPlaceholderPrinterName(name) {
    var n = String(name || '')
      .trim()
      .toLowerCase();
    if (!n) return true;
    return (
      n === 'yerel yazici' ||
      n === 'yerel yazıcı' ||
      n === 'mutfak yazicisi' ||
      n === 'mutfak yazıcısı' ||
      n === 'yazici' ||
      n === 'yazıcı'
    );
  }

  function rememberPrinterPrefs(p) {
    if (!p || typeof p !== 'object') return;
    var yaziciAdi = String(p.yazici_adi || '');
    var win32 = String(p.win32_printer || '');
    if (!win32 && !isPlaceholderPrinterName(yaziciAdi)) {
      win32 = yaziciAdi;
    }
    if (isPlaceholderPrinterName(win32)) win32 = '';
    if (isPlaceholderPrinterName(yaziciAdi)) yaziciAdi = '';
    var ip = String(p.yazici_ip || '').trim();
    if (!win32 && !ip && !yaziciAdi) return;
    printerPrefs = {
      yazici_adi: yaziciAdi,
      win32_printer: win32,
      yazici_ip: ip,
      yazici_port: Number(p.yazici_port) || 9100,
      paper_chars: Number(p.paper_chars) || 42,
      yazici_id: Number(p.yazici_id) || 0,
    };
    lsSet(PRINTER_LS_KEY, printerPrefs);
  }

  /** Sunucu + bootstrap + kayıtlı tercihleri birleştir (sahte «Yerel yazıcı» adını yok say). */
  function mergeYerelPrintJobPrefs(job) {
    job = job && typeof job === 'object' ? Object.assign({}, job) : {};
    var cached = resolveMutfakYaziciPrefs(Number(job.yazici_id) || 0) || {};
    var prefs = loadPrinterPrefs() || {};
    function pickName(primary, secondary, tertiary) {
      var candidates = [primary, secondary, tertiary];
      for (var i = 0; i < candidates.length; i++) {
        var v = String(candidates[i] || '').trim();
        if (v && !isPlaceholderPrinterName(v)) return v;
      }
      return '';
    }
    var yaziciAdi = pickName(job.yazici_adi, cached.yazici_adi, prefs.yazici_adi);
    var win32 = pickName(job.win32_printer, cached.win32_printer, prefs.win32_printer);
    if (!win32) win32 = yaziciAdi;
    var ip = String(job.yazici_ip || cached.yazici_ip || prefs.yazici_ip || '').trim();
    var port = Number(job.yazici_port || cached.yazici_port || prefs.yazici_port) || 9100;
    var paper = Number(job.paper_chars || cached.paper_chars || prefs.paper_chars) || 42;
    var yid = Number(job.yazici_id || cached.yazici_id || prefs.yazici_id) || 0;
    job.yazici_adi = yaziciAdi;
    job.win32_printer = win32;
    job.yazici_ip = ip;
    job.yazici_port = port;
    job.paper_chars = paper;
    job.yazici_id = yid;
    return job;
  }

  function loadPrinterPrefs() {
    if (printerPrefs) return printerPrefs;
    printerPrefs = lsGet(PRINTER_LS_KEY) || null;
    if (printerPrefs && isPlaceholderPrinterName(printerPrefs.win32_printer)) {
      printerPrefs.win32_printer = '';
    }
    if (printerPrefs && isPlaceholderPrinterName(printerPrefs.yazici_adi)) {
      printerPrefs.yazici_adi = '';
    }
    return printerPrefs;
  }

  /**
   * Mutfak ayarındaki yazıcıya anında bas (PrintAgent kuyruğu yok).
   * Electron IPC → winspool / TCP :9100.
   */
  function printLocal(job) {
    job = mergeYerelPrintJobPrefs(job && typeof job === 'object' ? job : {});
    var payload = {
      print_job: job.print_job || null,
      metin: job.print_job ? '' : job.metin || '',
      escpos_b64: job.print_job ? '' : job.escpos_b64 || '',
      html: job.print_job ? '' : job.html || '',
      pdf_mode: job.print_job ? false : job.pdf_mode === true || job.pdf_mode === 1 || job.pdf_mode === '1',
      pdf_b64: job.print_job ? '' : job.pdf_b64 || '',
      yazici_adi: job.yazici_adi || '',
      win32_printer: job.win32_printer || job.yazici_adi || '',
      yazici_ip: job.yazici_ip || '',
      yazici_port: job.yazici_port || 9100,
      paper_chars: job.paper_chars || 42,
      yazici_id: job.yazici_id || 0,
      transport: job.transport || 'auto',
      prefer_visual: !!(job.print_job && job.print_job.kind) || job.prefer_visual === true || job.prefer_visual === 1 || job.prefer_visual === '1',
      immediate: true,
      cloud_ack: false,
      source: 'gazisetup_local',
    };
    if (payload.print_job && payload.print_job.kind) {
      payload.use_raster = true;
      payload.native_sablon = true;
    } else if (payload.prefer_visual || job.use_raster === true || job.use_raster === 1 || job.native_sablon === true) {
      payload.use_raster = true;
      payload.native_sablon = true;
    }
    if (payload.win32_printer || payload.yazici_ip) {
      rememberPrinterPrefs(payload);
    }
    if (job.raster_cache_key) payload.raster_cache_key = String(job.raster_cache_key);
    if (!(window.GmHost && typeof window.GmHost.printLocal === 'function')) {
      return Promise.reject(new Error('printLocal_yok'));
    }
    return Promise.resolve(window.GmHost.printLocal(payload)).then(function (r) {
      if (r && (r.ok === true || r.printed === true || r.status === 'ok')) return r;
      var err = new Error((r && (r.error || (r.print && r.print.error))) || 'yazdırılamadı');
      err.result = r;
      throw err;
    });
  }

  var KITCHEN_MODE_LS = 'gm_kitchen_print_mode_v1';

  function normalizeKitchenPrintMode(mode) {
    var m = String(mode || 'local').toLowerCase();
    if (m === 'agent' || m === 'ajan' || m === 'mutfak' || m === 'queue' || m === 'kuyruk') {
      return 'agent';
    }
    return 'local';
  }

  function readKitchenPrintMode() {
    var boot =
      (window.GM_DESKTOP_BOOTSTRAP && window.GM_DESKTOP_BOOTSTRAP.settings) ||
      window.GM_DESKTOP_SETTINGS ||
      null;
    if (boot && boot.kitchenPrintMode != null && boot.kitchenPrintMode !== '') {
      var fromBoot = normalizeKitchenPrintMode(boot.kitchenPrintMode);
      try {
        localStorage.setItem(KITCHEN_MODE_LS, fromBoot);
      } catch (eB) {
        /* ignore */
      }
      return fromBoot;
    }
    try {
      var cached = localStorage.getItem(KITCHEN_MODE_LS);
      if (cached) return normalizeKitchenPrintMode(cached);
    } catch (eL) {
      /* ignore */
    }
    return 'local';
  }

  function persistKitchenPrintMode(mode) {
    var m = normalizeKitchenPrintMode(mode);
    try {
      localStorage.setItem(KITCHEN_MODE_LS, m);
    } catch (e) {
      /* ignore */
    }
    try {
      window.GM_DESKTOP_BOOTSTRAP = window.GM_DESKTOP_BOOTSTRAP || {};
      window.GM_DESKTOP_BOOTSTRAP.settings = Object.assign(
        {},
        (window.GM_DESKTOP_BOOTSTRAP && window.GM_DESKTOP_BOOTSTRAP.settings) ||
          window.GM_DESKTOP_SETTINGS ||
          {},
        { kitchenPrintMode: m }
      );
    } catch (e2) {
      /* ignore */
    }
    return m;
  }

  function prefersLocalKitchenPrint() {
    return readKitchenPrintMode() !== 'agent';
  }

  function prefersAgentKitchenPrint() {
    return !prefersLocalKitchenPrint();
  }

  function shouldUseYerelKitchenPrint() {
    if (!prefersLocalKitchenPrint()) return false;
    return !!(window.GM_GAZISETUP_HOST === true || (window.GmHost && typeof window.GmHost.printLocal === 'function'));
  }

  /** Outbox replay: güncel mutfak modu ajan ise eski yerel_yazdir bayrağını düşür */
  function sanitizeMutationFieldsForKitchenMode(fields) {
    var next = Object.assign({}, fields || {});
    if (!prefersLocalKitchenPrint()) {
      delete next.yerel_yazdir;
      delete next.local_print;
      delete next.yerel_basildi;
      delete next.local_printed;
    }
    return next;
  }

  function yerelPrintJobGecerli(job) {
    if (!job) return false;
    if (job.pdf_b64 && String(job.pdf_b64).trim()) return true;
    if (job.pdf_mode === true || job.pdf_mode === 1 || job.pdf_mode === '1') return true;
    if (job.escpos_b64 && String(job.escpos_b64).trim()) return true;
    var metin = typeof job.metin === 'string' ? job.metin : '';
    if (metin.length > 0 && metin.charCodeAt(0) === 0x1b) return true;
    var html = typeof job.html === 'string' ? job.html.trim() : '';
    if (html.length > 40) return true;
    var pj = job.print_job;
    if (pj && typeof pj === 'object' && Number(pj.v) === 1) {
      var pl = pj.payload;
      if (pj.kind === 'masa_adisyon' && pl && Array.isArray(pl.satirlar) && pl.satirlar.length) {
        return true;
      }
    }
    return false;
  }

  function yerelPrintErrorMessage(err) {
    var msg = String((err && err.message) || err || 'hata');
    if (msg.length > 220 || /powershell|add-type/i.test(msg)) {
      if (/pdf|master pdf|sanal/i.test(msg)) {
        return 'PDF/sanal yazıcı — termal fiş için panelden mutfak yazıcısı (ESC/POS) seçin';
      }
      return 'Yazdırma başarısız — yazıcı adını veya IP adresini kontrol edin';
    }
    if (msg === 'yazici_hedefi_yok') {
      return 'Yazıcı bulunamadı — panelden mutfak yazıcısı tanımlayın veya Windows varsayılan yazıcıyı kontrol edin';
    }
    if (msg === 'bos_payload') return 'Fiş içeriği boş';
    if (msg === 'sablon_yok') return 'Fiş şablonu alınamadı';
    return msg;
  }

  function printYerelJobsFromList(jobs, okMsg) {
    var list = (Array.isArray(jobs) ? jobs : []).filter(yerelPrintJobGecerli);
    if (!list.length) return Promise.resolve();
    // Paralel bas — birden fazla mutfak yazıcısında sıra beklenmesin
    return Promise.all(
      list.map(function (job) {
        job = mergeYerelPrintJobPrefs(job);
        if (job.win32_printer || job.yazici_ip) rememberPrinterPrefs(job);
        return printLocal({
          print_job: job.print_job || null,
          metin: job.metin || '',
          escpos_b64: job.escpos_b64 || '',
          html: job.html || '',
          pdf_mode: job.pdf_mode,
          pdf_b64: job.pdf_b64 || '',
          yazici_adi: job.yazici_adi || '',
          win32_printer: job.win32_printer || job.yazici_adi || '',
          yazici_ip: job.yazici_ip || '',
          yazici_port: job.yazici_port || 9100,
          paper_chars: job.paper_chars || 42,
          yazici_id: job.yazici_id || 0,
        }).then(function (r) {
          try {
            if (window.GmHost && typeof window.GmHost.lanBroadcast === 'function') {
              window.GmHost.lanBroadcast('mutfak_print', { job_id: r && r.job_id });
            }
          } catch (eBc) {
            /* ignore */
          }
          return r;
        });
      })
    );
  }

  if (!window.__gmYerelPrintBridge) {
    window.__gmYerelPrintBridge = true;
    window.addEventListener('gm-yerel-print-jobs', function (ev) {
      if (!prefersLocalKitchenPrint()) return;
      if (!(window.GM_GAZISETUP_HOST === true || (window.GmHost && typeof window.GmHost.printLocal === 'function'))) {
        return;
      }
      var d = ev && ev.detail;
      if (!d || !Array.isArray(d.jobs) || !d.jobs.length) return;
      printYerelJobsFromList(d.jobs, d.mesaj || '').catch(function () {});
    });
  }

  window.GmLocalApi = {
    panelBase: panelBase,
    siteOrigin: siteOrigin,
    mediaUrl: mediaUrl,
    absoluteMediaUrl: absoluteMediaUrl,
    prefetchProductMedia: prefetchProductMedia,
    panelUrl: panelUrl,
    fetchJson: fetchJson,
    fetchDashboardJson: fetchDashboardJson,
    peekDashboardLocal: peekDashboardLocal,
    peekBootstrap: function () {
      return bootCache.data;
    },
    postForm: postForm,
    desktopTerminalId: desktopTerminalId,
    sendEkranSinyal: sendEkranSinyal,
    pushMusteriEkranAdisyon: pushMusteriEkranAdisyon,
    pushMusteriEkranIdle: pushMusteriEkranIdle,
    pushCustomerDisplayLocal: pushCustomerDisplayLocal,
    setCsrf: setCsrf,
    fetchBootstrap: fetchBootstrap,
    invalidateBootstrap: invalidateBootstrap,
    rememberBootstrap: rememberBootstrap,
    applyBekleyenCekLocal: applyBekleyenCekLocal,
    rememberBoard: rememberBoard,
    saveBoardSnapshot: saveBoardSnapshot,
    loadBoardSnapshot: loadBoardSnapshot,
    warmMasalarBoard: warmMasalarBoard,
    warmMasalarBoardDebounced: warmMasalarBoardDebounced,
    applyLocalBoardClears: applyLocalBoardClears,
    markBoardLocalClear: markBoardLocalClear,
    peekAdisyonSync: peekAdisyonSync,
    peekBoardMasaSync: peekBoardMasaSync,
    hydrateAdisyonsFromBootstrap: hydrateAdisyonsFromBootstrap,
    warmBusyAdisyons: warmBusyAdisyons,
    warmAdisyonListele: warmAdisyonListele,
    currentOpenMasaId: currentOpenMasaId,
    startBackgroundLiveSync: startBackgroundLiveSync,
    stopBackgroundLiveSync: stopBackgroundLiveSync,
    pauseBackgroundLiveSync: pauseBackgroundLiveSync,
    resumeBackgroundLiveSync: resumeBackgroundLiveSync,
    withLiveSyncPaused: withLiveSyncPaused,
    isBackgroundLiveSyncRunning: isBackgroundLiveSyncRunning,
    isPanelLiveWsConnected: isPanelLiveWsConnected,
    isPanelLivePipelineRunning: isPanelLivePipelineRunning,
    enqueueMutation: enqueueMutation,
    patchOutboxMutationFields: patchOutboxMutationFields,
    hasPendingOutboxForMasa: hasPendingOutboxForMasaSync,
    flushOutbox: flushOutbox,
    queueMutationAndFlush: queueMutationAndFlush,
    newClientOpId: newClientOpId,
    ensureClientOpId: ensureClientOpId,
    looksLikeTransientNetworkFail: looksLikeTransientNetworkFail,
    isPanelLikelyOffline: isPanelLikelyOffline,
    markPanelUnreachable: markPanelUnreachable,
    saveAdisyonSnapshot: saveAdisyonSnapshot,
    loadAdisyonSnapshot: loadAdisyonSnapshot,
    resolveOfflineAdisyon: resolveOfflineAdisyon,
    mergeDraftIntoAdisyon: mergeDraftIntoAdisyon,
    transferAdisyonLocal: transferAdisyonLocal,
    emptyAdisyonPayload: emptyAdisyonPayload,
    recomputeAdisyonTotals: recomputeAdisyonTotals,
    syncBoardFromAdisyon: syncBoardFromAdisyon,
    reconcileBoardFromAdisyonCache: reconcileBoardFromAdisyonCache,
    summaryFromListele: summaryFromListele,
    adisyonFingerprint: adisyonFingerprint,
    readKitchenPrintMode: readKitchenPrintMode,
    persistKitchenPrintMode: persistKitchenPrintMode,
    printLocal: printLocal,
    printYerelJobsFromList: printYerelJobsFromList,
    prefersLocalKitchenPrint: prefersLocalKitchenPrint,
    prefersAgentKitchenPrint: prefersAgentKitchenPrint,
    shouldUseYerelKitchenPrint: shouldUseYerelKitchenPrint,
    sanitizeMutationFieldsForKitchenMode: sanitizeMutationFieldsForKitchenMode,
    rememberPrinterPrefs: rememberPrinterPrefs,
    loadPrinterPrefs: loadPrinterPrefs,
    mergeYerelPrintJobPrefs: mergeYerelPrintJobPrefs,
    yerelPrintJobGecerli: yerelPrintJobGecerli,
    yerelPrintErrorMessage: yerelPrintErrorMessage,
    isPlaceholderPrinterName: isPlaceholderPrinterName,
    syncPrinterPrefsFromBootstrap: syncPrinterPrefsFromBootstrap,
    loadMutfakYaziciCache: loadMutfakYaziciCache,
    resolveMutfakYaziciPrefs: resolveMutfakYaziciPrefs,
    resolveYaziciIdsForUrun: resolveYaziciIdsForUrun,
    buildLocalMutfakJobsFromDraft: buildLocalMutfakJobsFromDraft,
  };
})(window);
