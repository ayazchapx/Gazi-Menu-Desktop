/**
 * Personel PIN kilidi / kullanıcı değiştir — arama, rol filtresi.
 */
(function (window, document) {
  'use strict';

  var FORCE_STORE = 'gm-personel-force-lock';
  var USERS_STORE = 'gm-personel-lock-users-v1';
  var hardLocked = false;
  var voluntaryOpen = false;
  var forcedLock = false;
  var selectedUserId = 0;
  var pin = '';
  var submitting = false;
  var users = [];
  var filterQ = '';
  var filterRol = 'tumu';
  var overlay = null;
  var currentUserId = 0;
  var mesaiQrTick = null;
  var mesaiQrIgnoreUntil = 0;
  var mesaiAktif = false;
  var mesaiQrOpen = false;
  var usersPending = false;
  var lockRetryTimer = null;
  var lockRetryCount = 0;
  var lockGuardTimer = null;
  var LOCK_FETCH_MS = 12000;

  function persistForced() {
    try {
      sessionStorage.setItem(FORCE_STORE, forcedLock ? '1' : '0');
    } catch (eF) {
      /* ignore */
    }
  }

  function restoreForced() {
    try {
      if (sessionStorage.getItem(FORCE_STORE) === '1') forcedLock = true;
    } catch (eF) {
      /* ignore */
    }
  }

  function api() {
    return window.GmLocalApi;
  }

  function slimLockUser(u) {
    if (!u || typeof u !== 'object') return null;
    return {
      id: Number(u.id) || 0,
      ad_soyad: String(u.ad_soyad || u.ad || ''),
      kullanici_adi: String(u.kullanici_adi || u.username || ''),
      rol: String(u.rol || u.kullanici_rol || ''),
      has_pin: Number(u.has_pin) === 1 ? 1 : 0,
    };
  }

  function loadCachedUsers() {
    try {
      var raw = localStorage.getItem(USERS_STORE);
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr) || !arr.length) return [];
      return arr.map(slimLockUser).filter(function (u) {
        return u && u.id;
      });
    } catch (eC) {
      return [];
    }
  }

  function saveCachedUsers(list) {
    if (!Array.isArray(list) || !list.length) return;
    try {
      var slim = list.map(slimLockUser).filter(function (u) {
        return u && u.id;
      });
      if (slim.length) localStorage.setItem(USERS_STORE, JSON.stringify(slim));
    } catch (eS) {
      /* ignore */
    }
  }

  function emitUsersReady() {
    if (!users.length) return;
    try {
      document.dispatchEvent(new CustomEvent('gm-personel-lock-users-ready'));
    } catch (eR) {
      /* ignore */
    }
  }

  function waitForApi(maxMs) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      function tick() {
        if (api() && typeof api().postForm === 'function') {
          resolve(true);
          return;
        }
        if (Date.now() - t0 >= (maxMs || 2000)) {
          resolve(false);
          return;
        }
        window.setTimeout(tick, 40);
      }
      tick();
    });
  }

  function mergeUsers(next) {
    if (Array.isArray(next) && next.length) {
      var prevById = {};
      users.forEach(function (u) {
        if (u && u.id) prevById[Number(u.id)] = u;
      });
      users = next
        .map(function (raw) {
          var slim = slimLockUser(raw);
          if (!slim || !slim.id) return null;
          var prev = prevById[slim.id];
          // API has_pin göndermezse önceki bilinen PIN bayrağını koru
          if (raw && !Object.prototype.hasOwnProperty.call(raw, 'has_pin') && prev) {
            slim.has_pin = Number(prev.has_pin) === 1 ? 1 : 0;
          }
          return slim;
        })
        .filter(Boolean);
      saveCachedUsers(users);
      usersPending = false;
      emitUsersReady();
      return true;
    }
    if (!users.length) {
      var cached = loadCachedUsers();
      if (cached.length) {
        users = cached;
        usersPending = false;
        emitUsersReady();
      }
    }
    return users.length > 0;
  }

  function postKilit(action) {
    return waitForApi(2000).then(function (ok) {
      if (!ok || !api() || typeof api().postForm !== 'function') {
        throw new Error('api_yok');
      }
      return api().postForm(
        '/islem/panel-personel-kilit.php',
        { action: action },
        { timeoutMs: LOCK_FETCH_MS }
      );
    });
  }

  function fetchLockUsers(action) {
    // Aksiyon bazlı inflight — status ile lock birbirini ezmesin
    var key = String(action || 'lock');
    if (!fetchLockUsers._inflight) fetchLockUsers._inflight = {};
    if (fetchLockUsers._inflight[key]) return fetchLockUsers._inflight[key];
    fetchLockUsers._inflight[key] = postKilit(key)
      .then(function (res) {
        if (res && res.durum === 'ok') {
          mergeUsers(res.users);
          if (typeof res.current_user_id === 'number') {
            currentUserId = res.current_user_id;
          }
          return res;
        }
        throw new Error((res && res.mesaj) || 'Personel listesi alınamadı');
      })
      .finally(function () {
        fetchLockUsers._inflight[key] = null;
      });
    return fetchLockUsers._inflight[key];
  }

  function scheduleLockRetry(delayMs) {
    if (lockRetryTimer) return;
    if (lockRetryCount >= 8) return;
    if (voluntaryOpen) return;
    lockRetryCount += 1;
    lockRetryTimer = window.setTimeout(function () {
      lockRetryTimer = null;
      if (voluntaryOpen) return;
      if (!overlay || !overlay.classList.contains('open')) return;
      activateServerLock()
        .then(function (res) {
          mergeUsers(res && res.users);
          if (typeof (res && res.current_user_id) === 'number') {
            currentUserId = res.current_user_id;
          }
          paintForcedLock({ users: users, current_user_id: currentUserId });
          if (!users.length) scheduleLockRetry(2000);
        })
        .catch(function () {
          mergeUsers(null);
          paintForcedLock({ users: users, current_user_id: currentUserId });
          if (!users.length || !hardLocked) scheduleLockRetry(2500);
        });
    }, delayMs || 2000);
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function initial(name) {
    var t = String(name || '').trim();
    if (!t) return '?';
    return t.charAt(0).toUpperCase();
  }

  function rolLabel(rol) {
    var r = String(rol || '').toLowerCase().trim();
    if (r === 'admin' || r === 'yonetici' || r === 'yönetici' || r === 'mudur' || r === 'müdür' || r === 'sahip') {
      return 'Yönetici';
    }
    if (r === 'garson') return 'Garson';
    if (r === 'kasiyer') return 'Kasiyer';
    if (r === 'barista') return 'Barista';
    if (r === 'dj') return 'DJ';
    if (r === 'mutfak') return 'Mutfak';
    return rol || 'Personel';
  }

  function rolBucket(rol) {
    var r = String(rol || '').toLowerCase().trim();
    if (r === 'admin' || r === 'yonetici' || r === 'yönetici' || r === 'mudur' || r === 'müdür' || r === 'sahip') {
      return 'admin';
    }
    if (r === 'garson') return 'garson';
    if (r === 'kasiyer' || r === 'kasa') return 'kasiyer';
    return 'diger';
  }

  function ensureOverlay() {
    if (overlay && document.body.contains(overlay)) return overlay;
    overlay = document.getElementById('gmPersonelLockOverlay');
    if (overlay) {
      bindOverlay();
      return overlay;
    }
    overlay = document.createElement('div');
    overlay.id = 'gmPersonelLockOverlay';
    overlay.className = 'gm-personel-lock-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Kullanıcı değiştir');
    overlay.innerHTML =
      '<div class="gm-personel-lock-panel">' +
      '<div class="gm-personel-lock-head">' +
      '<div class="gm-personel-lock-head-row">' +
      '<div class="gm-personel-lock-head-text">' +
      '<h2 class="gm-personel-lock-title">Kullanıcı Değiştir</h2>' +
      '<p class="gm-personel-lock-sub">Personel seçin, 6 haneli PIN girin</p>' +
      '</div>' +
      '<div class="gm-personel-lock-head-actions">' +
      '<button type="button" class="gm-personel-lock-qr-btn" id="gmPersonelLockQrBtn" hidden>' +
      '<i class="fa-solid fa-qrcode"></i><span>QR okut</span></button>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="gm-personel-lock-body">' +
      '<div id="gmPersonelLockStepUsers">' +
      '<div class="gm-personel-lock-tools">' +
      '<div class="gm-personel-lock-search-wrap">' +
      '<i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>' +
      '<input type="search" id="gmPersonelLockSearch" class="gm-personel-lock-search" placeholder="İsim veya kullanıcı adı yazın…" autocomplete="off" />' +
      '</div>' +
      '<div class="gm-personel-lock-rol-tabs" id="gmPersonelLockRolTabs" role="tablist">' +
      '<button type="button" class="gm-personel-rol-tab is-active" data-rol="tumu">Hepsi</button>' +
      '<button type="button" class="gm-personel-rol-tab" data-rol="admin">Yönetici</button>' +
      '<button type="button" class="gm-personel-rol-tab" data-rol="garson">Garson</button>' +
      '<button type="button" class="gm-personel-rol-tab" data-rol="kasiyer">Kasiyer</button>' +
      '<button type="button" class="gm-personel-rol-tab" data-rol="diger">Diğer</button>' +
      '</div>' +
      '</div>' +
      '<div id="gmPersonelLockUsers" class="gm-personel-lock-users"></div>' +
      '<div id="gmPersonelLockEmpty" class="gm-personel-lock-empty" hidden>Eşleşen kullanıcı yok.</div>' +
      '<p class="gm-personel-lock-hint" id="gmPersonelLockHint"></p>' +
      '</div>' +
      '<div id="gmPersonelLockStepPin" class="gm-personel-lock-step-pin" hidden>' +
      '<button type="button" class="gm-personel-lock-back" id="gmPersonelLockBackBtn">' +
      '<i class="fa-solid fa-arrow-left"></i> Kullanıcı listesine dön</button>' +
      '<div id="gmPersonelLockSelectedUser" class="gm-personel-lock-selected"></div>' +
      '<div class="gm-personel-pin-dots" id="gmPersonelPinDots" aria-hidden="true">' +
      '<span class="gm-personel-pin-dot"></span><span class="gm-personel-pin-dot"></span><span class="gm-personel-pin-dot"></span>' +
      '<span class="gm-personel-pin-dot"></span><span class="gm-personel-pin-dot"></span><span class="gm-personel-pin-dot"></span>' +
      '</div>' +
      '<div id="gmPersonelLockMsg" class="gm-personel-lock-msg"></div>' +
      '<div class="gm-personel-numpad">' +
      '<button type="button" class="gm-personel-numpad-btn" data-key="1">1</button>' +
      '<button type="button" class="gm-personel-numpad-btn" data-key="2">2</button>' +
      '<button type="button" class="gm-personel-numpad-btn" data-key="3">3</button>' +
      '<button type="button" class="gm-personel-numpad-btn" data-key="4">4</button>' +
      '<button type="button" class="gm-personel-numpad-btn" data-key="5">5</button>' +
      '<button type="button" class="gm-personel-numpad-btn" data-key="6">6</button>' +
      '<button type="button" class="gm-personel-numpad-btn" data-key="7">7</button>' +
      '<button type="button" class="gm-personel-numpad-btn" data-key="8">8</button>' +
      '<button type="button" class="gm-personel-numpad-btn" data-key="9">9</button>' +
      '<button type="button" class="gm-personel-numpad-btn ghost" data-action="clear" aria-label="Sil">' +
      '<i class="fa-solid fa-delete-left"></i></button>' +
      '<button type="button" class="gm-personel-numpad-btn" data-key="0">0</button>' +
      '<button type="button" class="gm-personel-numpad-btn ghost" data-action="clear-all" aria-label="Temizle">' +
      '<i class="fa-solid fa-xmark"></i></button>' +
      '</div>' +
      '</div></div></div>' +
      '<div id="gmPersonelLockQrModal" class="gm-personel-lock-qr-modal" hidden>' +
      '<div class="gm-personel-lock-qr-card" role="dialog" aria-label="Personel QR">' +
      '<button type="button" class="gm-personel-lock-qr-close" id="gmPersonelLockQrClose" title="Kapat">' +
      '<i class="fa-solid fa-xmark"></i></button>' +
      '<p class="gm-personel-lock-qr-kicker">Personel QR</p>' +
      '<div id="gmPersonelLockQrBox" class="gm-personel-lock-qr-box"><p>QR hazırlanıyor…</p></div>' +
      '<p id="gmPersonelLockQrHint" class="gm-personel-lock-qr-hint">Aynı QR giriş ve çıkış içindir. Telefondan okutun.</p>' +
      '<button type="button" class="gm-personel-lock-qr-yenile" id="gmPersonelLockQrYenile">Kodu yenile</button>' +
      '</div></div>';
    document.body.appendChild(overlay);
    bindOverlay();
    return overlay;
  }

  function setBodyLock(on) {
    document.documentElement.classList.toggle('gm-personel-lock-active', !!on);
  }

  function setMsg(text, isError) {
    var msgEl = document.getElementById('gmPersonelLockMsg');
    if (!msgEl) return;
    msgEl.textContent = text || '';
    msgEl.className = 'gm-personel-lock-msg' + (isError ? ' is-error' : '');
  }

  function refreshDots() {
    var pinDotsEl = document.getElementById('gmPersonelPinDots');
    if (!pinDotsEl) return;
    var dots = pinDotsEl.querySelectorAll('.gm-personel-pin-dot');
    for (var i = 0; i < dots.length; i++) {
      dots[i].classList.toggle('filled', i < pin.length);
    }
  }

  function stripDeadAttrs(el) {
    if (!el || !el.removeAttribute) return;
    try {
      el.removeAttribute('inert');
      el.removeAttribute('aria-hidden');
      if (el.getAttribute('tabindex') === '-1' && el.id === 'gmPersonelLockOverlay') {
        el.removeAttribute('tabindex');
      }
    } catch (eA) {
      /* ignore */
    }
  }

  function clearBlockingLayers() {
    closeMesaiQrModal();
    try {
      if (window.Swal && typeof window.Swal.close === 'function') window.Swal.close();
    } catch (eSw) {
      /* ignore */
    }
    try {
      document.querySelectorAll('.swal2-container').forEach(function (n) {
        try {
          n.remove();
        } catch (eR) {
          /* ignore */
        }
      });
      document.body.classList.remove('swal2-shown', 'swal2-height-auto', 'swal2-toast-shown');
      document.documentElement.classList.remove('swal2-shown', 'swal2-toast-shown');
      // Swal kapanmadan container silinince sibling'lerde inert/aria-hidden kalabiliyor
      document.querySelectorAll('[inert], [aria-hidden="true"]').forEach(function (n) {
        if (overlay && (n === overlay || (overlay.contains && overlay.contains(n)))) {
          stripDeadAttrs(n);
          return;
        }
        if (n.id === 'gmPersonelLockOverlay' || (n.classList && n.classList.contains('gm-personel-lock-overlay'))) {
          stripDeadAttrs(n);
        }
      });
    } catch (eDom) {
      /* ignore */
    }
    try {
      document.querySelectorAll('.cart-overlay.open, .mobile-cart-overlay.open, .adisyon-side.open').forEach(function (n) {
        n.classList.remove('open');
      });
    } catch (eCart) {
      /* ignore */
    }
  }

  function reviveLockSurface() {
    ensureOverlay();
    if (!overlay) return;
    stripDeadAttrs(overlay);
    try {
      overlay.querySelectorAll('[inert], [aria-hidden="true"]').forEach(stripDeadAttrs);
    } catch (eStrip) {
      /* ignore */
    }
    try {
      overlay.querySelectorAll(
        '#gmPersonelLockCancelBtn, #gmPersonelLockCancelPinBtn, .gm-personel-lock-cancel, .gm-personel-lock-cancel-wide'
      ).forEach(function (n) {
        n.remove();
      });
    } catch (eCancel) {
      /* ignore */
    }
    try {
      overlay.style.zIndex = '2147483646';
      overlay.style.pointerEvents = 'auto';
      overlay.style.touchAction = 'manipulation';
      document.body.appendChild(overlay);
    } catch (eRaise) {
      /* ignore */
    }
    // Paket kilidi aynı z-index'te üstte kalmasın
    try {
      var pk = document.getElementById('gm-paket-kilit-overlay');
      if (pk && pk.style.display !== 'none') {
        pk.style.zIndex = '2147483000';
      }
    } catch (ePk) {
      /* ignore */
    }
  }

  function startLockGuard() {
    if (lockGuardTimer) return;
    lockGuardTimer = window.setInterval(function () {
      if (!overlay || !overlay.classList.contains('open')) {
        stopLockGuard();
        return;
      }
      clearBlockingLayers();
      reviveLockSurface();
      setBodyLock(true);
    }, 500);
  }

  function stopLockGuard() {
    if (!lockGuardTimer) return;
    window.clearInterval(lockGuardTimer);
    lockGuardTimer = null;
  }

  function handleLockPointer(e) {
    if (!overlay || !overlay.classList.contains('open')) return false;
    var t = e.target;
    if (!t || !overlay.contains(t)) {
      // Kilit açıkken dışarıdaki her tıklamayı yut — Swal/dashboard ele geçirmesin
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
      reviveLockSurface();
      return true;
    }
    return false;
  }

  function handleLockAction(e) {
    if (!overlay || !overlay.classList.contains('open')) return;
    if (!e.target || !overlay.contains(e.target)) return;

    if (e.target.closest('#gmPersonelLockQrBtn')) {
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
      openMesaiQrModal();
      return;
    }
    if (e.target.closest('#gmPersonelLockQrYenile')) {
      e.preventDefault();
      e.stopPropagation();
      refreshMesaiQr();
      return;
    }
    if (e.target.closest('#gmPersonelLockQrClose')) {
      if (Date.now() < mesaiQrIgnoreUntil) return;
      e.preventDefault();
      e.stopPropagation();
      closeMesaiQrModal();
      return;
    }

    var tab = e.target.closest('.gm-personel-rol-tab');
    if (tab && overlay.contains(tab)) {
      e.preventDefault();
      e.stopPropagation();
      filterRol = tab.getAttribute('data-rol') || 'tumu';
      overlay.querySelectorAll('.gm-personel-rol-tab').forEach(function (x) {
        x.classList.toggle('is-active', x === tab);
      });
      renderUsers();
      return;
    }

    var chip = e.target.closest('.gm-personel-user-chip');
    if (chip && overlay.contains(chip)) {
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
      selectUser(chip);
      return;
    }

    var pad = e.target.closest('.gm-personel-numpad-btn');
    if (pad && overlay.contains(pad)) {
      e.preventDefault();
      e.stopPropagation();
      var key = pad.getAttribute('data-key');
      var action = pad.getAttribute('data-action');
      if (key !== null) {
        if (pin.length >= 6) return;
        pin += key;
        refreshDots();
        if (pin.length === 6) trySwitch();
        return;
      }
      if (action === 'clear') {
        pin = pin.slice(0, -1);
        refreshDots();
      } else if (action === 'clear-all') {
        pin = '';
        refreshDots();
        setMsg('', false);
      }
      return;
    }

    if (e.target.closest('#gmPersonelLockBackBtn')) {
      e.preventDefault();
      e.stopPropagation();
      resetToUsers();
    }
  }

  function updateCancelVisibility() {
    // Vazgeç yok — sadece forced bayrağı / alt yazı
    if (overlay) overlay.classList.toggle('is-forced', !!(forcedLock || hardLocked));
    var sub = overlay && overlay.querySelector('.gm-personel-lock-sub');
    if (sub && overlay && !overlay.classList.contains('is-pin')) {
      sub.textContent = forcedLock || hardLocked
        ? 'Sipariş gönderildi. Sıradaki personel kendini bulup PIN girsin.'
        : 'Personel seçin, 6 haneli PIN girin';
    }
  }

  function setStep(which) {
    var pinOn = which === 'pin';
    var stepUsers = document.getElementById('gmPersonelLockStepUsers');
    var stepPin = document.getElementById('gmPersonelLockStepPin');
    if (stepUsers) stepUsers.hidden = pinOn;
    if (stepPin) stepPin.hidden = !pinOn;
    if (overlay) overlay.classList.toggle('is-pin', pinOn);
    var title = overlay && overlay.querySelector('.gm-personel-lock-title');
    var sub = overlay && overlay.querySelector('.gm-personel-lock-sub');
    if (title) title.textContent = pinOn ? 'PIN Girin' : 'Kullanıcı Değiştir';
    if (pinOn && sub) sub.textContent = '6 haneli PIN';
    else updateCancelVisibility();
  }

  function filteredUsers() {
    var q = String(filterQ || '')
      .toLowerCase()
      .trim();
    return users
      .filter(function (u) {
        if (filterRol !== 'tumu' && rolBucket(u.rol) !== filterRol) return false;
        if (!q) return true;
        var name = String(u.ad_soyad || '').toLowerCase();
        var uname = String(u.kullanici_adi || u.username || '').toLowerCase();
        var rol = String(u.rol || '').toLowerCase();
        return name.indexOf(q) !== -1 || uname.indexOf(q) !== -1 || rol.indexOf(q) !== -1;
      })
      .sort(function (a, b) {
        return String(a.ad_soyad || '').localeCompare(String(b.ad_soyad || ''), 'tr', {
          sensitivity: 'base',
        });
      });
  }

  function letterOf(name) {
    var t = String(name || '')
      .trim()
      .toLocaleUpperCase('tr');
    return t ? t.charAt(0) : '#';
  }

  function refreshRolTabCounts() {
    if (!overlay) return;
    var counts = { tumu: users.length, admin: 0, garson: 0, kasiyer: 0, diger: 0 };
    users.forEach(function (u) {
      var b = rolBucket(u.rol);
      if (counts[b] == null) counts.diger += 1;
      else counts[b] += 1;
    });
    overlay.querySelectorAll('.gm-personel-rol-tab').forEach(function (t) {
      var key = t.getAttribute('data-rol') || 'tumu';
      var n = counts[key] || 0;
      var label =
        key === 'tumu'
          ? 'Hepsi'
          : key === 'admin'
            ? 'Yönetici'
            : key === 'garson'
              ? 'Garson'
              : key === 'kasiyer'
                ? 'Kasiyer'
                : 'Diğer';
      t.textContent = label + ' · ' + n;
    });
  }

  function renderUsers(list) {
    if (Array.isArray(list)) users = list;
    var host = document.getElementById('gmPersonelLockUsers');
    var empty = document.getElementById('gmPersonelLockEmpty');
    var hint = document.getElementById('gmPersonelLockHint');
    if (!host) return;

    var shown = filteredUsers();
    var pinli = users.filter(function (u) {
      return Number(u.has_pin) === 1;
    }).length;
    if (hint) {
      hint.textContent =
        users.length +
        ' kullanıcı · ' +
        pinli +
        ' PIN tanımlı' +
        (shown.length !== users.length ? ' · gösterilen: ' + shown.length : '');
    }

    refreshRolTabCounts();
    if (users.length) emitUsersReady();
    if (!shown.length) {
      host.innerHTML = '';
      if (empty) {
        empty.hidden = false;
        empty.textContent =
          usersPending && !users.length
            ? 'Personel listesi yükleniyor…'
            : users.length
              ? 'Arama / filtreye uyan kullanıcı yok.'
              : 'Aktif kullanıcı bulunamadı.';
      }
      return;
    }
    if (empty) empty.hidden = true;

    var html = '';
    var lastLetter = '';
    shown.forEach(function (u) {
      var id = Number(u.id) || 0;
      var name = String(u.ad_soyad || 'Kullanıcı');
      var letter = letterOf(name);
      if (letter !== lastLetter) {
        lastLetter = letter;
        html += '<div class="gm-personel-letter">' + esc(letter) + '</div>';
      }
      var rol = rolLabel(u.rol);
      var hasPin = Number(u.has_pin) === 1;
      var isCurrent = currentUserId > 0 && id === currentUserId;
      var cls =
        'gm-personel-user-chip' +
        (hasPin ? '' : ' is-disabled') +
        (isCurrent ? ' is-current' : '');
      // disabled attribute kullanma — tıklanınca PIN adımına geçip uyarı gösterilsin
      html +=
        '<button type="button" class="' +
        cls +
        '" data-user-id="' +
        id +
        '" data-user-name="' +
        esc(name) +
        '" data-has-pin="' +
        (hasPin ? '1' : '0') +
        '">' +
        '<span class="gm-personel-user-avatar">' +
        esc(initial(name)) +
        '</span>' +
        '<span class="gm-personel-user-meta">' +
        '<span class="gm-personel-user-name">' +
        esc(name) +
        '</span>' +
        '<span class="gm-personel-user-role">' +
        esc(rol) +
        (hasPin ? '' : ' · PIN yok') +
        '</span>' +
        '</span>' +
        (hasPin
          ? '<i class="fa-solid fa-chevron-right gm-personel-user-chevron" aria-hidden="true"></i>'
          : '<i class="fa-solid fa-lock gm-personel-user-chevron" aria-hidden="true"></i>') +
        '</button>';
    });
    host.innerHTML = html;
  }

  function stopMesaiQr() {
    if (mesaiQrTick) {
      window.clearInterval(mesaiQrTick);
      mesaiQrTick = null;
    }
  }

  function setQrBtnVisible(on) {
    var btn = lockEl('gmPersonelLockQrBtn');
    if (btn) btn.hidden = !on;
  }

  function lockEl(id) {
    if (overlay) {
      var found = overlay.querySelector('#' + id);
      if (found) return found;
    }
    return document.getElementById(id);
  }

  function mesaiAktifFlag(d) {
    if (!d) return null;
    if (d.aktif === true || d.aktif === 1 || d.aktif === '1') return true;
    if (d.aktif === false || d.aktif === 0 || d.aktif === '0') return false;
    return null;
  }

  function closeMesaiQrModal() {
    mesaiQrOpen = false;
    stopMesaiQr();
    var modal = lockEl('gmPersonelLockQrModal');
    if (modal) modal.hidden = true;
  }

  function openMesaiQrModal() {
    if (!mesaiAktif) return;
    mesaiQrIgnoreUntil = Date.now() + 2000;
    var modal = lockEl('gmPersonelLockQrModal');
    if (modal) modal.hidden = false;
    mesaiQrOpen = true;
    startMesaiQr();
  }

  function paintMesaiQr(aktif, qr, opts) {
    var box = lockEl('gmPersonelLockQrBox');
    var hint = lockEl('gmPersonelLockQrHint');
    opts = opts || {};
    if (aktif) {
      mesaiAktif = true;
      setQrBtnVisible(true);
    } else if (opts.modulKapali) {
      mesaiAktif = false;
      setQrBtnVisible(false);
      closeMesaiQrModal();
      return;
    }
    if (!mesaiQrOpen || !box) return;
    var src = '';
    try {
      if (qr && typeof window.QRious === 'function') {
        var c = document.createElement('canvas');
        new window.QRious({ element: c, value: String(qr), size: 240, level: 'M' });
        src = c.toDataURL('image/png');
      }
    } catch (eQ) {
      src = '';
    }
    if (src) {
      box.innerHTML = '<img src="' + src + '" alt="Personel QR">';
      if (hint) hint.textContent = 'Aynı QR ile giriş ve çıkış. Telefondan bu kodu okutun.';
    } else {
      box.innerHTML = '<p>QR hazırlanıyor…</p>';
      if (hint) hint.textContent = 'Biraz bekleyin veya kodu yenileyin.';
    }
  }

  function attachLanToQrFields(fields) {
    var host = window.GmHost;
    if (!host || typeof host.lanPairStatus !== 'function') {
      return Promise.resolve(fields);
    }
    return host
      .lanPairStatus()
      .catch(function () {
        return null;
      })
      .then(function (sess) {
        if (sess && sess.ok && (sess.active || sess.pin)) {
          if (sess.lan_ip) fields.ip = sess.lan_ip;
          if (sess.lan_port) fields.port = sess.lan_port;
          if (sess.pin) fields.pin = sess.pin;
        }
        return fields;
      });
  }

  function refreshMesaiQr() {
    var a = api();
    if (!a || typeof a.postForm !== 'function') {
      var box0 = lockEl('gmPersonelLockQrBox');
      var hint0 = lockEl('gmPersonelLockQrHint');
      if (box0) box0.innerHTML = '<p>QR alınamadı. İnterneti kontrol edin.</p>';
      if (hint0) hint0.textContent = 'Personel Yönetimi → Giriş / Çıkış';
      return;
    }
    var fields = { islem: 'qr_olustur', kaynak: 'kiosk' };
    attachLanToQrFields(fields)
      .then(function (next) {
        return a.postForm('/islem/personel-mesai-islem.php', next);
      })
      .then(function (d) {
        if (!overlay || !overlay.classList.contains('open') || !mesaiQrOpen) return;
        if (!d || d.ok === false || d.durum === 'hata') {
          var box = lockEl('gmPersonelLockQrBox');
          var hint = lockEl('gmPersonelLockQrHint');
          if (box) box.innerHTML = '<p>' + (d && d.mesaj ? String(d.mesaj) : 'QR alınamadı.') + '</p>';
          if (hint) hint.textContent = 'Personel Yönetimi → Giriş / Çıkış';
          return;
        }
        var flag = mesaiAktifFlag(d);
        if (flag === false && !d.qr) {
          paintMesaiQr(false, '', { modulKapali: true });
          return;
        }
        paintMesaiQr(true, d.qr);
      })
      .catch(function () {
        if (!overlay || !overlay.classList.contains('open') || !mesaiQrOpen) return;
        var box = lockEl('gmPersonelLockQrBox');
        var hint = lockEl('gmPersonelLockQrHint');
        if (box) box.innerHTML = '<p>QR alınamadı. İnterneti kontrol edin.</p>';
        if (hint) hint.textContent = 'Personel Yönetimi → Giriş / Çıkış';
      });
  }

  function startMesaiQr() {
    stopMesaiQr();
    refreshMesaiQr();
    mesaiQrTick = window.setInterval(refreshMesaiQr, 70000);
  }

  function probeMesaiAktif() {
    mesaiAktif = false;
    setQrBtnVisible(false);
    closeMesaiQrModal();
    var a = api();
    if (!a || typeof a.postForm !== 'function') return;
    a.postForm('/islem/personel-mesai-islem.php', { islem: 'durum' })
      .then(function (d) {
        if (!overlay || !overlay.classList.contains('open')) return;
        mesaiAktif = mesaiAktifFlag(d) === true;
        setQrBtnVisible(mesaiAktif);
      })
      .catch(function () {
        mesaiAktif = false;
        setQrBtnVisible(false);
      });
  }

  function showOverlay(opts) {
    opts = opts || {};
    ensureOverlay();
    clearBlockingLayers();
    reviveLockSurface();
    if (Array.isArray(opts.users) && opts.users.length) renderUsers(opts.users);
    else renderUsers(users);
    if (typeof opts.forced === 'boolean') {
      forcedLock = opts.forced;
      persistForced();
    }
    if (typeof opts.current_user_id === 'number') {
      currentUserId = opts.current_user_id;
    }
    voluntaryOpen = !!opts.voluntary && !forcedLock;
    if (voluntaryOpen) {
      hardLocked = false;
    }
    updateCancelVisibility();
    overlay.classList.add('open');
    setBodyLock(true);
    startLockGuard();
    pin = '';
    submitting = false;
    selectedUserId = 0;
    setStep('users');
    overlay.querySelectorAll('.gm-personel-user-chip').forEach(function (b) {
      b.classList.remove('active');
    });
    refreshDots();
    setMsg('', false);
    probeMesaiAktif();
    var search = document.getElementById('gmPersonelLockSearch');
    if (search) {
      search.value = filterQ || '';
      if (voluntaryOpen) {
        try {
          search.focus();
        } catch (eF) {
          /* ignore */
        }
      }
    }
  }

  function hideOverlay() {
    if (lockRetryTimer) {
      window.clearTimeout(lockRetryTimer);
      lockRetryTimer = null;
    }
    stopLockGuard();
    if (!overlay) overlay = document.getElementById('gmPersonelLockOverlay');
    if (!overlay) return;
    closeMesaiQrModal();
    mesaiAktif = false;
    setQrBtnVisible(false);
    overlay.classList.remove('open');
    overlay.classList.remove('is-forced');
    overlay.classList.remove('is-pin');
    overlay.classList.remove('has-mesai-qr');
    setBodyLock(false);
    pin = '';
    submitting = false;
    selectedUserId = 0;
    voluntaryOpen = false;
    forcedLock = false;
    persistForced();
    try {
      document.dispatchEvent(new CustomEvent('gm-personel-lock-closed'));
    } catch (eClosed) {
      /* ignore */
    }
  }

  function resetToUsers() {
    pin = '';
    refreshDots();
    setMsg('', false);
    setStep('users');
  }

  function selectUser(btn) {
    if (!btn) return;
    selectedUserId = Number(btn.getAttribute('data-user-id') || 0);
    if (!selectedUserId) {
      setUsersHint('Kullanıcı seçilemedi, tekrar deneyin.', true);
      return;
    }
    var hasPin = btn.getAttribute('data-has-pin') === '1';
    overlay.querySelectorAll('.gm-personel-user-chip').forEach(function (b) {
      b.classList.remove('active');
    });
    btn.classList.add('active');
    var name = btn.getAttribute('data-user-name') || 'Kullanıcı';
    var selectedUserEl = document.getElementById('gmPersonelLockSelectedUser');
    if (selectedUserEl) {
      selectedUserEl.innerHTML =
        '<span class="gm-personel-lock-selected-avatar">' +
        esc(initial(name)) +
        '</span><span class="gm-personel-lock-selected-name">' +
        esc(name) +
        '</span>';
    }
    setStep('pin');
    pin = '';
    refreshDots();
    if (!hasPin) {
      setMsg('Bu kullanıcıda PIN tanımlı değil. Yönetici panelinden PIN girin.', true);
    } else {
      setMsg('', false);
    }
  }

  function setUsersHint(text, isError) {
    var empty = document.getElementById('gmPersonelLockEmpty');
    var hint = document.getElementById('gmPersonelLockHint');
    if (empty && (!users.length || isError)) {
      empty.hidden = false;
      empty.textContent = text || '';
      empty.classList.toggle('is-error', !!isError);
    }
    if (hint && text && !isError) hint.textContent = text;
  }

  function trySwitch() {
    if (submitting) return;
    if (!selectedUserId) {
      setMsg('Önce kullanıcı seçin.', true);
      return;
    }
    if (pin.length !== 6) {
      setMsg('PIN 6 hane olmalı.', true);
      return;
    }
    if (!api() || typeof api().postForm !== 'function') {
      setMsg('API hazır değil.', true);
      return;
    }
    submitting = true;
    setMsg('Kontrol ediliyor…', false);
    api()
      .postForm('/islem/kullanici-degistir.php', {
        user_id: selectedUserId,
        sifre: pin,
        login_type: 'pin',
      })
      .then(function (res) {
        if (res && res.durum === 'ok') {
          hardLocked = false;
          voluntaryOpen = false;
          forcedLock = false;
          persistForced();
          try {
            sessionStorage.setItem('gm-personel-boot-unlocked', '1');
          } catch (eBoot) {
            /* ignore */
          }
          setMsg('Giriş başarılı…', false);
          try {
            var switched = users.find(function (u) {
              return Number(u.id) === selectedUserId;
            });
            var rol =
              (res && (res.kullanici_rol || res.rol || res.user_role)) ||
              (switched && (switched.rol || switched.kullanici_rol || switched.role || switched.gorev)) ||
              '';
            if (window.GmAccess && typeof window.GmAccess.applyMeta === 'function') {
              window.GmAccess.applyMeta({
                personel_switch: true,
                kullanici_id: (switched && switched.id) || selectedUserId,
                kullanici_rol: rol,
                kullanici_adi:
                  (switched && (switched.ad_soyad || switched.ad || switched.kullanici_adi)) || '',
                yetkiler: [],
              });
            }
          } catch (eSw) {
            /* ignore */
          }
          window.setTimeout(function () {
            window.location.reload();
          }, 350);
          return;
        }
        submitting = false;
        pin = '';
        refreshDots();
        setMsg((res && res.mesaj) || 'Giriş başarısız.', true);
      })
      .catch(function () {
        submitting = false;
        setMsg('Bağlantı hatası.', true);
      });
  }

  function activateServerLock() {
    return fetchLockUsers('lock').then(function (res) {
      if (res && res.durum === 'ok') {
        hardLocked = true;
        if (typeof res.current_user_id === 'number') {
          currentUserId = res.current_user_id;
        }
        return res;
      }
      throw new Error((res && res.mesaj) || 'Kilit aktifleştirilemedi');
    });
  }

  function cancelSwitch() {
    // Vazgeç yok — zorla kilitte hiçbir şey yapma
    return;
  }

  function bindOverlay() {
    if (!overlay || overlay.dataset.bound === '1') return;
    overlay.dataset.bound = '1';

    overlay.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'gmPersonelLockSearch') {
        filterQ = e.target.value || '';
        renderUsers();
      }
    });
  }

  function isUserSwitchTarget(el) {
    if (!el || !el.closest) return null;
    return (
      el.closest('#kd-user-btn') ||
      el.closest('.kd-pro-user') ||
      el.closest('.gm-pro-ay-user') ||
      el.closest('.gm-pro-ms-user') ||
      el.closest('.user-profile-btn') ||
      el.closest('.pk-header__user')
    );
  }

  function paintForcedLock(res) {
    mergeUsers(res && res.users);
    showOverlay({
      users: users,
      voluntary: false,
      forced: true,
      current_user_id: Number((res && res.current_user_id) || currentUserId) || 0,
    });
    var search = document.getElementById('gmPersonelLockSearch');
    if (search) {
      search.value = '';
      try {
        search.focus();
      } catch (eF) {
        /* ignore */
      }
    }
    if (overlay) {
      overlay.querySelectorAll('.gm-personel-rol-tab').forEach(function (t) {
        t.classList.toggle('is-active', t.getAttribute('data-rol') === 'tumu');
      });
    }
  }

  function paintLockShell() {
    lockRetryCount = 0;
    mergeUsers(null);
    if (users.length) {
      usersPending = false;
      paintForcedLock({ users: users, current_user_id: currentUserId });
    } else {
      usersPending = true;
      paintForcedLock({ users: [], current_user_id: currentUserId });
    }
  }

  function followServerLock(res) {
    mergeUsers(res && res.users);
    if (typeof (res && res.current_user_id) === 'number') {
      currentUserId = res.current_user_id;
    }
    usersPending = !users.length;
    paintForcedLock({ users: users, current_user_id: currentUserId });
    if (!users.length) scheduleLockRetry(1500);
  }

  function followServerLockFail() {
    mergeUsers(null);
    if (!users.length) usersPending = true;
    paintForcedLock({ users: users, current_user_id: currentUserId });
    scheduleLockRetry(1500);
  }

  function openLock(opts) {
    opts = opts || {};
    filterQ = '';
    filterRol = 'tumu';
    if (opts.voluntary) {
      forcedLock = false;
      persistForced();
      voluntaryOpen = true;
      hardLocked = false;
      if (lockRetryTimer) {
        window.clearTimeout(lockRetryTimer);
        lockRetryTimer = null;
      }
      mergeUsers(null);
      usersPending = !users.length;
      showOverlay({
        users: users,
        voluntary: true,
        forced: false,
        current_user_id: currentUserId,
      });
      if (!users.length) {
        setUsersHint('Personel listesi yükleniyor…', false);
      }
      var tryLoad = function (attempt) {
        return fetchLockUsers('status')
          .then(function (res) {
            if (!voluntaryOpen) return;
            mergeUsers(res && res.users);
            if (typeof (res && res.current_user_id) === 'number') {
              currentUserId = res.current_user_id;
            }
            usersPending = false;
            showOverlay({
              users: users,
              voluntary: true,
              forced: false,
              current_user_id: currentUserId,
            });
            if (!users.length) {
              setUsersHint('Aktif personel bulunamadı.', true);
            }
          })
          .catch(function () {
            if (!voluntaryOpen) return;
            mergeUsers(null);
            usersPending = false;
            showOverlay({
              users: users,
              voluntary: true,
              forced: false,
              current_user_id: currentUserId,
            });
            if (!users.length && attempt < 3) {
              setUsersHint('Liste yükleniyor… (' + (attempt + 1) + ')', false);
              window.setTimeout(function () {
                tryLoad(attempt + 1);
              }, 800);
              return;
            }
            if (!users.length) {
              setUsersHint('Personel listesi alınamadı. Bağlantıyı kontrol edin.', true);
            }
          });
      };
      tryLoad(1);
      return;
    }
    forcedLock = true;
    persistForced();
    voluntaryOpen = false;
    hardLocked = true;
    paintLockShell();
    activateServerLock().then(followServerLock).catch(followServerLockFail);
  }

  function paintLockShellVoluntary() {
    // geriye dönük — openLock voluntary içinde doğrudan showOverlay kullanılıyor
    mergeUsers(null);
    showOverlay({
      users: users,
      voluntary: true,
      forced: false,
      current_user_id: currentUserId,
    });
  }

  function goDashboard() {
    try {
      if (window.location.hash !== '#/dashboard') {
        window.location.hash = '#/dashboard';
      }
    } catch (eH) {
      /* ignore */
    }
  }

  function forceAfterOrder() {
    forcedLock = true;
    persistForced();
    voluntaryOpen = false;
    hardLocked = true;
    filterQ = '';
    filterRol = 'tumu';
    clearBlockingLayers();
    goDashboard();
    // Hemen boya — 2 sn bekleyip tıklanamaz ekran bırakma
    window.setTimeout(function () {
      clearBlockingLayers();
      reviveLockSurface();
      paintLockShell();
      startLockGuard();
      activateServerLock().then(followServerLock).catch(followServerLockFail);
    }, 40);
    window.setTimeout(function () {
      clearBlockingLayers();
      reviveLockSurface();
      if (!overlay || !overlay.classList.contains('open')) {
        paintLockShell();
      } else {
        overlay.classList.add('open');
        setBodyLock(true);
        startLockGuard();
      }
    }, 350);
    window.setTimeout(function () {
      clearBlockingLayers();
      reviveLockSurface();
    }, 900);
  }

  function lockOnBoot() {
    try {
      if (sessionStorage.getItem('gm-personel-boot-unlocked') === '1') {
        hideOverlay();
        return syncStatus();
      }
    } catch (eB) {
      /* ignore */
    }
    openLock();
    return Promise.resolve(null);
  }

  function syncStatus() {
    if (!api() || typeof api().postForm !== 'function') return Promise.resolve(null);
    return api()
      .postForm('/islem/panel-personel-kilit.php', { action: 'status' }, { timeoutMs: LOCK_FETCH_MS })
      .then(function (res) {
        if (!res || res.durum !== 'ok') return res;
        mergeUsers(res.users);
        hardLocked = !!res.kilit;
        currentUserId = Number(res.current_user_id) || 0;
        try {
          var hit = users.find(function (u) {
            return Number(u.id) === currentUserId;
          });
          var hitRol =
            (hit && (hit.rol || hit.kullanici_rol || hit.role || hit.gorev)) || '';
          var folded = String(hitRol)
            .toLowerCase()
            .replace(/ı/g, 'i')
            .replace(/İ/g, 'i')
            .replace(/ş/g, 's')
            .replace(/ğ/g, 'g')
            .replace(/ü/g, 'u')
            .replace(/ö/g, 'o')
            .replace(/ç/g, 'c');
          var hitAdmin =
            !folded ||
            /yonetici|admin|sahip|mudur|manager|owner/.test(folded);
          if (
            hit &&
            !hitAdmin &&
            window.GmAccess &&
            typeof window.GmAccess.applyMeta === 'function'
          ) {
            window.GmAccess.applyMeta({
              personel_switch: true,
              kullanici_id: hit.id,
              kullanici_rol: hitRol,
              kullanici_adi: hit.ad_soyad || hit.ad || hit.kullanici_adi || '',
              yetkiler: [],
            });
          } else if (
            window.GmAccess &&
            typeof window.GmAccess.hasPersonelOverride === 'function' &&
            window.GmAccess.hasPersonelOverride() &&
            typeof window.GmAccess.applyPersonelChrome === 'function'
          ) {
            window.GmAccess.applyPersonelChrome();
          }
        } catch (eAcc) {
          /* ignore */
        }
        if (hardLocked) {
          restoreForced();
          showOverlay({
            users: users,
            voluntary: false,
            forced: forcedLock,
            current_user_id: currentUserId,
          });
        }
        return res;
      })
      .catch(function () {
        return null;
      });
  }

  document.addEventListener(
    'pointerdown',
    function (e) {
      handleLockPointer(e);
    },
    true
  );
  document.addEventListener(
    'mousedown',
    function (e) {
      handleLockPointer(e);
    },
    true
  );
  document.addEventListener(
    'touchstart',
    function (e) {
      handleLockPointer(e);
    },
    true
  );
  document.addEventListener(
    'click',
    function (e) {
      if (handleLockPointer(e)) return;
      handleLockAction(e);
      var btn = isUserSwitchTarget(e.target);
      if (!btn) return;
      if (overlay && overlay.classList.contains('open') && (hardLocked || forcedLock)) return;
      e.preventDefault();
      e.stopPropagation();
      openLock({ voluntary: true });
    },
    true
  );

  document.addEventListener('keydown', function (e) {
    if (!overlay || !overlay.classList.contains('open')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (mesaiQrOpen) {
        closeMesaiQrModal();
        return;
      }
      // Zorla kilitte Escape ile kapanmaz; vazgeç yok
      return;
    }
    var stepPin = document.getElementById('gmPersonelLockStepPin');
    if (stepPin && stepPin.hidden) return;
    if (/^[0-9]$/.test(e.key) && pin.length < 6) {
      pin += e.key;
      refreshDots();
      if (pin.length === 6) trySwitch();
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      pin = pin.slice(0, -1);
      refreshDots();
    }
  });

  window.GMPanelPersonelLock = {
    isHardLocked: function () {
      return hardLocked || forcedLock;
    },
    open: openLock,
    forceAfterOrder: forceAfterOrder,
    lockOnBoot: lockOnBoot,
    show: function () {
      showOverlay({ users: users, voluntary: false });
    },
    cancel: cancelSwitch,
    syncStatus: syncStatus,
  };
  window.openLockScreen = openLock;

  try {
    if (sessionStorage.getItem('gm-personel-boot-unlocked') !== '1') {
      var cached0 = loadCachedUsers();
      var ov0 = document.getElementById('gmPersonelLockOverlay');
      if (cached0.length && ov0 && ov0.classList.contains('open')) {
        users = cached0;
        usersPending = false;
        showOverlay({ users: cached0, voluntary: false, forced: true });
      }
    }
  } catch (eEarly) {
    /* ignore */
  }
})(window, document);
