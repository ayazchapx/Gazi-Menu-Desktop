/**
 * Dashboard — Pro kiosk-dashboard birebir (kartlar API + pager + klasör)
 * Hızlı route değişiminde stale fetch "Yükleniyor…"da bırakmasın.
 */
(function (window) {
  'use strict';

  var state = {
    cards: [],
    rawCards: [],
    page: 0,
    folder: null,
    destroyed: true,
    loadGen: 0,
    paketUyari: null,
    pagerCleanup: null,
    rootEl: null,
  };

  function api() {
    return window.GmLocalApi;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isLive(gen) {
    return !state.destroyed && gen === state.loadGen && document.body.getAttribute('data-gm-route') === 'dashboard';
  }

  function chunk(arr, n) {
    var out = [];
    for (var i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
    return out;
  }

  function cardHtml(c, idx) {
    var isFolder = c.type === 'folder';
    var badge =
      c.badge_count > 0
        ? '<span class="absolute top-4 right-4 min-w-[22px] h-[22px] px-1.5 rounded-full bg-indigo-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white shadow-sm">' +
          c.badge_count +
          '</span>'
        : isFolder && c.items
          ? '<span class="absolute top-4 right-4 min-w-[22px] h-[22px] px-1.5 rounded-full bg-indigo-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white shadow-sm">' +
            c.items.length +
            '</span>'
          : '';
    var inner =
      '<div class="kd-mlx-icon"><i class="' +
      esc(c.icon || 'fas fa-grip') +
      '"></i></div>' +
      '<div class="text-center px-2"><div class="font-semibold text-lg text-slate-900 tracking-tight leading-tight">' +
      esc(c.title) +
      '</div></div>' +
      badge;
    if (isFolder) {
      return (
        '<button type="button" class="kd-mlx-card group text-left w-full touch-manipulation relative" data-folder="' +
        idx +
        '">' +
        inner +
        '</button>'
      );
    }
    var route = String(c.route || '#/dashboard');
    var pageKey = String(c.page || c.href || '')
      .replace(/\.php$/i, '')
      .replace(/^\/+/, '');
    var pageLow = String(pageKey || '').toLowerCase();
    var coreNative = {
      'yazicilar-mutfak': '#/yazicilar-mutfak',
      yazicilar: '#/yazicilar',
      'fis-sablonlari': '#/fis-sablonlari',
      fis_sablonlari: '#/fis-sablonlari',
      'fis-tasarimci': '#/fis-sablonlari',
      mutfak: '#/mutfak',
      'mutfak-siparis-tahta': '#/mutfak',
    };
    if (coreNative[pageKey] || coreNative[pageLow]) {
      route = coreNative[pageKey] || coreNative[pageLow];
    }
    if (/mutfak-siparis-tahta|^mutfak$/i.test(route + ' ' + pageKey)) route = '#/mutfak';
    if (/yazicilar-mutfak/i.test(route + ' ' + pageKey)) route = '#/yazicilar-mutfak';
    if (/fis-sablon|fis_sablon|fis-tasarimci/i.test(route + ' ' + pageKey)) route = '#/fis-sablonlari';
    if (window.GmProLight && typeof GmProLight.remapDashboardRoute === 'function') {
      route = GmProLight.remapDashboardRoute(route, pageKey, c.query || c.params || {});
    }
    if (
      pageKey === 'istek_parcalar' ||
      pageKey === 'istek-parcalar' ||
      /istek.?parca/i.test(String(c.title || ''))
    ) {
      route = '#/istek-parcalar';
    }
    // Ana menü «Rezerve» → masalar rezervasyon modu (düz masa listesi değil)
    var titleLow = String(c.title || '').toLowerCase();
    var routeLow = route.toLowerCase();
    if (
      /rezerv/.test(pageLow) ||
      /rezerv/.test(titleLow) ||
      routeLow.indexOf('mode=rezerve') >= 0 ||
      ((pageLow === 'masalar' || pageLow === 'masa' || /masalar/.test(routeLow)) &&
        /rezerv/.test(titleLow))
    ) {
      route = '#/masalar?mode=rezerve';
    }
    // <a href> gm-ui protokolünde path navigasyonuna dönüşebiliyor → button
    return (
      '<button type="button" class="kd-mlx-card group relative text-left w-full touch-manipulation" data-gm-route="' +
      esc(route) +
      '">' +
      inner +
      '</button>'
    );
  }

  function paketBannerHtml() {
    var u = state.paketUyari;
    if (!u || !u.goster) return '';
    var expired = !!u.expired || Number(u.kalan_gun) <= 0;
    var kg = Number(u.kalan_gun) || 0;
    var href = '#/paket';
    if (expired) {
      return (
        '<div class="kd-paket-banner kd-paket-banner--expired">' +
        '<div class="kd-paket-banner__body">' +
        '<div class="kd-paket-banner__icon"><i class="fa-solid fa-circle-xmark"></i></div>' +
        '<div class="kd-paket-banner__text">' +
        '<h4 class="kd-paket-banner__title">Paket Süreniz Bitti</h4>' +
        '<p class="kd-paket-banner__desc">Erişim kısıtlandı. Kullanmaya devam etmek için <strong>paketinizi yenileyin</strong>.</p>' +
        '</div></div>' +
        '<a href="' +
        esc(href) +
        '" class="kd-paket-banner__cta">Paketi Yenile</a></div>'
      );
    }
    return (
      '<div class="kd-paket-banner kd-paket-banner--warn">' +
      '<div class="kd-paket-banner__body">' +
      '<div class="kd-paket-banner__icon"><i class="fa-solid fa-triangle-exclamation"></i></div>' +
      '<div class="kd-paket-banner__text">' +
      '<h4 class="kd-paket-banner__title">Paket Süreniz Dolmak Üzere</h4>' +
      '<p class="kd-paket-banner__desc">Kesinti yaşamamak için paketinizi yenileyin. Kalan: <strong class="kd-paket-banner__days">' +
      esc(kg) +
      ' gün</strong></p>' +
      '</div></div>' +
      '<a href="' +
      esc(href) +
      '" class="kd-paket-banner__cta">Paketi Uzat</a></div>'
    );
  }

  function destroyPager() {
    if (typeof state.pagerCleanup === 'function') {
      try {
        state.pagerCleanup();
      } catch (e) {}
    }
    state.pagerCleanup = null;
  }

  /** Pro kiosk-dashboard pager — yumuşak settle + hız damperi (keskin snap yok) */
  function initPager(root) {
    destroyPager();
    var pager = root.querySelector('#kd-pro-pager');
    if (!pager) return;
    var pages = Array.prototype.slice.call(pager.querySelectorAll('.kd-pro-page'));
    var dots = Array.prototype.slice.call(root.querySelectorAll('.kd-pro-dots [data-dot]'));
    var active = Math.max(0, Math.min(pages.length - 1, state.page || 0));
    var scrollRaf = 0;
    var dragRaf = 0;
    var animRaf = 0;
    var scrollIdleTimer = 0;
    var pendingDragX = 0;
    var settling = false;
    var tracking = false;
    var dragging = false;

    function pageWidth() {
      return Math.max(1, pager.clientWidth);
    }

    function easeOutQuint(t) {
      var u = 1 - t;
      return 1 - u * u * u * u * u;
    }

    function updateDots() {
      state.page = active;
      dots.forEach(function (d, i) {
        var on = i === active;
        d.classList.toggle('is-active', on);
        d.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }

    function cancelSettle() {
      if (animRaf) {
        window.cancelAnimationFrame(animRaf);
        animRaf = 0;
      }
      settling = false;
      pager.classList.remove('is-settling', 'is-smooth');
    }

    function animateToLeft(targetLeft, durationMs) {
      cancelSettle();
      var startLeft = pager.scrollLeft;
      var dist = targetLeft - startLeft;
      if (Math.abs(dist) < 0.5) {
        pager.scrollLeft = targetLeft;
        return;
      }
      var dur = Math.min(560, Math.max(320, durationMs != null ? durationMs : Math.abs(dist) * 0.55 + 260));
      var t0 = performance.now();
      settling = true;
      pager.classList.add('is-settling');
      function frame(now) {
        var p = Math.min(1, (now - t0) / dur);
        pager.scrollLeft = startLeft + dist * easeOutQuint(p);
        if (p < 1) {
          animRaf = window.requestAnimationFrame(frame);
          return;
        }
        animRaf = 0;
        settling = false;
        pager.scrollLeft = targetLeft;
        pager.classList.remove('is-settling');
      }
      animRaf = window.requestAnimationFrame(frame);
    }

    function goTo(idx, animate) {
      active = Math.max(0, Math.min(pages.length - 1, idx));
      updateDots();
      var target = active * pageWidth();
      if (animate === false) {
        cancelSettle();
        pager.scrollLeft = target;
        return;
      }
      animateToLeft(target);
    }

    function nearestIndex() {
      return Math.max(0, Math.min(pages.length - 1, Math.round(pager.scrollLeft / pageWidth())));
    }

    function settleFromRelease(dx, velocityX) {
      var w = pageWidth();
      var progress = pager.scrollLeft / w;
      var idx = nearestIndex();
      // px/ms — sağa sürükleme önceki sayfaya (scrollLeft azalır)
      if (Math.abs(velocityX) > 0.42) {
        idx = velocityX > 0 ? Math.floor(progress) : Math.ceil(progress);
      } else if (Math.abs(dx) > w * 0.18) {
        idx = active + (dx < 0 ? 1 : -1);
      }
      idx = Math.max(0, Math.min(pages.length - 1, idx));
      var dist = Math.abs(idx * w - pager.scrollLeft);
      var velBoost = Math.min(120, Math.abs(velocityX) * 90);
      active = idx;
      updateDots();
      animateToLeft(idx * w, Math.max(280, 320 + dist * 0.38 - velBoost * 0.35));
    }

    function syncDotsOnly() {
      scrollRaf = 0;
      if (settling || dragging) return;
      var next = nearestIndex();
      if (next !== active) {
        active = next;
        updateDots();
      }
    }

    function onScroll() {
      if (settling) return;
      pager.classList.add('is-scrolling');
      if (!scrollRaf) scrollRaf = window.requestAnimationFrame(syncDotsOnly);
      if (scrollIdleTimer) window.clearTimeout(scrollIdleTimer);
      scrollIdleTimer = window.setTimeout(function () {
        pager.classList.remove('is-scrolling');
        if (settling || dragging || tracking) return;
        var idx = nearestIndex();
        if (Math.abs(pager.scrollLeft - idx * pageWidth()) > 1.5) {
          goTo(idx, true);
        } else {
          active = idx;
          updateDots();
        }
      }, 120);
    }

    function onResize() {
      goTo(active, false);
    }

    pager.addEventListener('scroll', onScroll, { passive: true });
    dots.forEach(function (d) {
      d.addEventListener('click', function () {
        goTo(parseInt(d.getAttribute('data-dot') || '0', 10), true);
      });
    });
    window.addEventListener('resize', onResize);

    goTo(active, false);

    var pointerId = null;
    var startX = 0;
    var startScroll = 0;
    var lastX = 0;
    var lastT = 0;
    var velocityX = 0;
    var suppressClick = false;
    var onPointerDown = null;
    var onPointerMove = null;
    var onPointerUp = null;
    var onPointerLeave = null;
    var onClickCapture = null;

    if (pages.length >= 2) {
      onPointerDown = function (e) {
        // mouse + pen; touch native pan-x + idle settle
        if (e.pointerType === 'touch' || e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest('.kd-pro-dot')) return;
        cancelSettle();
        tracking = true;
        dragging = false;
        pointerId = e.pointerId;
        startX = e.clientX;
        startScroll = pager.scrollLeft;
        lastX = e.clientX;
        lastT = performance.now();
        velocityX = 0;
      };
      onPointerMove = function (e) {
        if (!tracking || e.pointerId !== pointerId) return;
        var now = performance.now();
        var dx = e.clientX - startX;
        var dt = Math.max(1, now - lastT);
        velocityX = (e.clientX - lastX) / dt;
        lastX = e.clientX;
        lastT = now;
        if (!dragging) {
          if (Math.abs(dx) < 8) return;
          dragging = true;
          pager.classList.add('is-dragging');
          try {
            pager.setPointerCapture(e.pointerId);
          } catch (err) {}
        }
        pendingDragX = startScroll - dx;
        if (!dragRaf) {
          dragRaf = window.requestAnimationFrame(function () {
            dragRaf = 0;
            if (dragging) pager.scrollLeft = pendingDragX;
          });
        }
      };
      onPointerUp = function (e) {
        if (!tracking || e.pointerId !== pointerId) return;
        var wasDragging = dragging;
        var dx = e.clientX - startX;
        tracking = false;
        dragging = false;
        pointerId = null;
        if (dragRaf) {
          window.cancelAnimationFrame(dragRaf);
          dragRaf = 0;
        }
        pager.classList.remove('is-dragging');
        try {
          pager.releasePointerCapture(e.pointerId);
        } catch (err) {}
        if (!wasDragging) return;
        suppressClick = true;
        settleFromRelease(dx, velocityX);
        window.setTimeout(function () {
          suppressClick = false;
        }, 280);
      };
      onPointerLeave = function () {
        if (tracking && !dragging) {
          tracking = false;
          pointerId = null;
        }
      };
      onClickCapture = function (e) {
        if (!suppressClick) return;
        e.preventDefault();
        e.stopPropagation();
      };
      pager.addEventListener('pointerdown', onPointerDown);
      pager.addEventListener('pointermove', onPointerMove, { passive: true });
      pager.addEventListener('pointerup', onPointerUp);
      pager.addEventListener('pointercancel', onPointerUp);
      pager.addEventListener('pointerleave', onPointerLeave);
      pager.addEventListener('click', onClickCapture, true);
    }

    state.pagerCleanup = function () {
      pager.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (onPointerDown) pager.removeEventListener('pointerdown', onPointerDown);
      if (onPointerMove) pager.removeEventListener('pointermove', onPointerMove);
      if (onPointerUp) {
        pager.removeEventListener('pointerup', onPointerUp);
        pager.removeEventListener('pointercancel', onPointerUp);
      }
      if (onPointerLeave) pager.removeEventListener('pointerleave', onPointerLeave);
      if (onClickCapture) pager.removeEventListener('click', onClickCapture, true);
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
      if (dragRaf) window.cancelAnimationFrame(dragRaf);
      cancelSettle();
      if (scrollIdleTimer) window.clearTimeout(scrollIdleTimer);
      pager.classList.remove('is-dragging', 'is-scrolling', 'is-smooth', 'is-settling');
    };
  }

  function render(root) {
    if (!root || state.destroyed) return;
    destroyPager();
    var cards = state.folder ? state.folder.items || [] : state.cards;
    var pages = chunk(cards, 8);
    if (!pages.length) pages = [[]];
    if (state.page >= pages.length) state.page = 0;
    var html = '<div class="gm-dash-root">';
    if (!state.folder) {
      html += paketBannerHtml();
      try {
        if (window.GmSetupAdminBanner && typeof window.GmSetupAdminBanner.dashboardHtml === 'function') {
          html += window.GmSetupAdminBanner.dashboardHtml();
        }
      } catch (eBan) {
        /* ignore */
      }
    }
    html += '<div class="kd-pro-grid-wrap' + (state.folder ? ' is-folder-open' : '') + '">';

    if (!state.folder && !(state.cards || []).length) {
      html +=
        '<div class="kd-mlx-grid"><div class="kd-mlx-card" style="pointer-events:none;opacity:.85">' +
        '<div class="font-semibold text-slate-900">Bu hesapta görüntülenecek menü yok</div>' +
        '<div class="text-sm text-slate-500 mt-1">Yetkili bir kullanıcı ile giriş yapın.</div></div></div>';
    } else if (state.folder) {
      html +=
        '<div class="kd-pro-folder-view is-open">' +
        '<div class="kd-pro-folder-bar">' +
        '<button type="button" class="kd-pro-folder-back" id="kd-folder-back"><i class="fas fa-chevron-left"></i></button>' +
        '<div class="kd-pro-folder-meta"><strong>' +
        esc(state.folder.title) +
        '</strong><span>' +
        (state.folder.items || []).length +
        ' sayfa</span></div></div>' +
        '<div class="kd-mlx-grid kd-pro-folder-grid">';
      (state.folder.items || []).forEach(function (c, i) {
        html += cardHtml(c, i);
      });
      html += '</div></div>';
    } else {
      html += '<div class="kd-pro-pager" id="kd-pro-pager" tabindex="0" aria-label="Kısayol sayfaları">';
      pages.forEach(function (pg, pi) {
        html +=
          '<div class="kd-pro-page' +
          (pi === state.page ? ' is-active' : '') +
          '" data-page="' +
          pi +
          '"><div class="kd-mlx-grid">';
        pg.forEach(function (c) {
          var globalIdx = state.cards.indexOf(c);
          html += cardHtml(c, globalIdx);
        });
        html += '</div></div>';
      });
      html += '</div>';
      if (pages.length > 1) {
        html += '<div class="kd-pro-dots" id="kd-pro-dots">';
        pages.forEach(function (_, i) {
          html +=
            '<button type="button" class="kd-pro-dot' +
            (i === state.page ? ' is-active' : '') +
            '" data-dot="' +
            i +
            '" aria-selected="' +
            (i === state.page ? 'true' : 'false') +
            '"></button>';
        });
        html += '</div>';
      }
    }
    html += '</div></div>';
    root.innerHTML = html;

    try {
      if (window.GmSetupAdminBanner && typeof window.GmSetupAdminBanner.bindBar === 'function') {
        window.GmSetupAdminBanner.bindBar(root.querySelector('#kd-setup-admin-banner'));
      }
    } catch (eBind) {
      /* ignore */
    }

    root.querySelectorAll('[data-folder]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var i = Number(btn.getAttribute('data-folder'));
        var c = state.cards[i];
        if (c && c.type === 'folder') {
          state.folder = c;
          state.page = 0;
          render(root);
        }
      });
    });
    root.querySelectorAll('[data-gm-route]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        if (window.GmPaketKilit && window.GmPaketKilit.isLocked()) {
          e.preventDefault();
          e.stopPropagation();
          try {
            window.GmPaketKilit.lock();
          } catch (eL) {
            /* ignore */
          }
          return;
        }
        var r = el.getAttribute('data-gm-route') || '';
        if (!r) return;
        e.preventDefault();
        e.stopPropagation();
        var path = r.charAt(0) === '#' ? r.slice(1) : r;
        if (!path) path = '/dashboard';
        if (window.GmRouter && typeof window.GmRouter.navigate === 'function') {
          window.GmRouter.navigate(path, false);
        } else {
          window.location.hash = path.charAt(0) === '/' ? path : '/' + path;
        }
      });
    });
    var back = root.querySelector('#kd-folder-back');
    if (back) {
      back.addEventListener('click', function () {
        state.folder = null;
        render(root);
      });
    }

    if (!state.folder) {
      initPager(root);
    }
  }

  function ensureMutfakCard(cards) {
    if (window.GmAccess && window.GmAccess.can && !window.GmAccess.can('mutfak')) {
      return Array.isArray(cards) ? cards : [];
    }
    var role = '';
    try {
      if (window.GmAccess && typeof window.GmAccess.userRole === 'function') {
        role = String(window.GmAccess.userRole() || '').toLowerCase();
      }
    } catch (eR) {
      role = '';
    }
    if (!/mutfak|kitchen|asci/.test(role)) return Array.isArray(cards) ? cards : [];
    var list = Array.isArray(cards) ? cards.slice() : [];
    var has = false;
    function walk(arr) {
      (arr || []).forEach(function (c) {
        if (!c) return;
        if (c.type === 'folder') walk(c.items);
        var blob = String(c.page || '') + ' ' + String(c.route || '') + ' ' + String(c.href || '') + ' ' + String(c.title || '');
        if (/mutfak/i.test(blob) && !/yazici|recete/i.test(blob)) has = true;
      });
    }
    walk(list);
    if (has) return list;
    list.unshift({
      type: 'card',
      title: 'Mutfak',
      icon: 'fa-solid fa-kitchen-set',
      route: '#/mutfak',
      page: 'mutfak-siparis-tahta.php',
      href: 'mutfak-siparis-tahta',
    });
    return list;
  }

  function applyAccessFilter() {
    if (window.GmAccess && typeof window.GmAccess.filterCards === 'function') {
      state.cards = ensureMutfakCard(window.GmAccess.filterCards(state.rawCards || []));
    } else {
      state.cards = ensureMutfakCard((state.rawCards || []).slice());
    }
    if (state.folder && state.folder.title) {
      var title = state.folder.title;
      var next = null;
      (state.cards || []).forEach(function (c) {
        if (c && c.type === 'folder' && c.title === title) next = c;
      });
      state.folder = next;
    }
    if (!state.destroyed && state.rootEl) render(state.rootEl);
  }

  function applyDashPayload(root, data) {
    if (!data || !data.ok) return false;
    if (data.csrf) api().setCsrf(data.csrf);
    try {
      if (window.GmAccess && typeof window.GmAccess.applyMeta === 'function') {
        window.GmAccess.applyMeta(data);
      }
    } catch (eAcc) {
      /* ignore */
    }
    state.rawCards = Array.isArray(data.cards) ? data.cards : [];
    if (window.GmAccess && typeof window.GmAccess.filterCards === 'function') {
      state.cards = ensureMutfakCard(window.GmAccess.filterCards(state.rawCards));
    } else {
      state.cards = ensureMutfakCard(state.rawCards.slice());
    }
    state.page = 0;
    state.folder = null;
    state.paketUyari = data.paket_uyari && data.paket_uyari.goster ? data.paket_uyari : null;
    if (state.paketUyari && (state.paketUyari.expired || Number(state.paketUyari.kalan_gun) <= 0)) {
      try {
        if (window.GmPaketKilit) window.GmPaketKilit.lock(state.paketUyari);
      } catch (eLock) {
        /* ignore */
      }
    }
    if (data.isletme_adi) {
      var v = document.getElementById('kd-isletme-adi');
      if (v) v.textContent = data.isletme_adi;
      var w = document.getElementById('kd-weather-desc');
      if (w) w.textContent = data.isletme_adi;
    }
    if (
      data.kullanici_adi &&
      !(window.GmAccess && typeof window.GmAccess.hasPersonelOverride === 'function' && window.GmAccess.hasPersonelOverride())
    ) {
      var u = document.getElementById('kd-user-name');
      if (u) u.innerHTML = esc(data.kullanici_adi) + '<small>Değiştir</small>';
    } else if (window.GmAccess && typeof window.GmAccess.applyPersonelChrome === 'function') {
      window.GmAccess.applyPersonelChrome();
    }
    if (data.bildirimler && typeof window.GmApplyBildirimCounts === 'function') {
      window.GmApplyBildirimCounts(data.bildirimler);
    }
    if (data.self_servis_masa_id) {
      window.GM_SELF_SERVIS_MASA_ID = Number(data.self_servis_masa_id) || 0;
    }
    window.GM_SELF_SERVIS_ISIM_AKTIF = !!data.self_servis_isim_aktif;
    window.GM_SELF_SERVIS_SIRA_AKTIF = !!data.self_servis_sira_aktif;
    render(root);
    return true;
  }

  function load(root) {
    var gen = ++state.loadGen;
    state.destroyed = false;

    var cached = window.__gmDashMeta;
    if ((!cached || !cached.ok) && api().peekDashboardLocal) {
      cached = api().peekDashboardLocal();
    }
    if (cached && cached.ok && applyDashPayload(root, cached)) {
      window.__gmDashMeta = null;
    } else if (state.cards.length) {
      state.folder = null;
      render(root);
    } else {
      root.innerHTML =
        '<div class="kd-mlx-grid"><div class="kd-mlx-card" style="pointer-events:none;opacity:.7"><div class="font-semibold text-slate-900">Yükleniyor…</div></div></div>';
    }

    var pull = api().fetchDashboardJson
      ? api().fetchDashboardJson()
      : api().fetchJson('/islem/kiosk_dashboard_json.php');
    return pull
      .then(function (data) {
        if (!isLive(gen)) return;
        if (!data || !data.ok) {
          if (!state.cards.length) {
            root.innerHTML = '<p style="color:#fff;padding:2rem;font-weight:700">Kartlar alınamadı</p>';
          }
          return;
        }
        window.__gmDashMeta = null;
        applyDashPayload(root, data);
      })
      .catch(function (err) {
        if (!isLive(gen)) return;
        if (state.cards.length) {
          render(root);
          return;
        }
        root.innerHTML =
          '<p style="color:#fecaca;padding:2rem;font-weight:700">Bağlantı hatası' +
          (err && err.status ? ' (' + err.status + ')' : '') +
          '</p>';
      });
  }

  window.addEventListener('gm-access-updated', function () {
    if (state.destroyed || !state.rootEl) return;
    applyAccessFilter();
  });

  window.addEventListener('gm-setup-admin-banner-refresh', function () {
    if (state.destroyed || !state.rootEl || state.folder) return;
    try {
      render(state.rootEl);
    } catch (eR) {
      /* ignore */
    }
  });

  window.GmPages = window.GmPages || {};
  window.GmPages.dashboard = {
    name: 'dashboard',
    path: '/dashboard',
    mount: function (el) {
      state.destroyed = false;
      state.rootEl = el;
      document.body.classList.add('gm-route-dashboard');
      try {
        if (window.GmLazyPages && typeof window.GmLazyPages.ensureMasaDetay === 'function') {
          window.GmLazyPages.ensureMasaDetay();
        }
      } catch (eWarmMd) {
        /* ignore */
      }
      document.body.classList.remove(
        'gm-route-fullscreen',
        'gm-pro-masalar-body',
        'gm-pro-masa-detay-body',
        'gm-pro-hizli-body',
        'gm-pro-istek-body',
        'gm-pro-web-body',
        'gm-pro-light-shell',
        'cart-open'
      );
      var sub = document.getElementById('kd-page-subtitle');
      if (sub) sub.textContent = 'Ana Sayfa';
      load(el);
    },
    unmount: function () {
      state.destroyed = true;
      state.rootEl = null;
      state.loadGen += 1;
      destroyPager();
      document.body.classList.remove('gm-route-dashboard');
    },
  };
})(window);
