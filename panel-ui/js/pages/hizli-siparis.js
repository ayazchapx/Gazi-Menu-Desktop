/**
 * Hızlı satış — panel Pro birebir (çoklu masa taslak + hizli_toplu_ekle)
 */
(function (window) {
  'use strict';

  var state = {
    destroyed: true,
    activeMasaId: 0,
    carts: {},
    tip: 'urun',
    kat: 'all',
    masaKat: 'all',
    slug: 'default',
    urunler: [],
    nargileler: [],
    kategoriler: [],
    masalar: [],
    katlar: [],
    varyasyonIds: [],
    varyasyonGruplari: {},
    personelId: 0,
    loadGen: 0,
    _catalogFp: '',
  };

  function api() {
    return window.GmLocalApi;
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

  function fmtTl(n) {
    var x = Number(n) || 0;
    try {
      return x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch (e) {
      return x.toFixed(2);
    }
  }

  function money(n) {
    return fmtTl(n) + ' ₺';
  }

  function toast(msg, tone) {
    var el = document.getElementById('gm-hs-toast');
    if (el) {
      el.textContent = String(msg || '');
      el.classList.toggle('error', tone === 'red');
      el.classList.add('show');
      clearTimeout(toast._t);
      toast._t = setTimeout(function () {
        el.classList.remove('show');
      }, 2600);
      return;
    }
    if (window.GmNotify) {
      window.GmNotify.toast(msg, tone === 'red' ? 'error' : 'success');
      return;
    }
    if (window.Swal) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: tone === 'red' ? 'error' : 'success',
        title: msg,
        showConfirmButton: false,
        timer: 2200,
        backdrop: false,
        heightAuto: false,
      });
    }
  }

  function imgUrl(gorsel) {
    var g = String(gorsel || '').trim();
    if (!g) return '';
    var opts = { thumb: true };
    if (/^https?:\/\//i.test(g)) return api().mediaUrl(g, opts) || g;
    if (g.charAt(0) === '/') return api().mediaUrl(g, opts);
    return api().mediaUrl(
      '/img/urunler/' + encodeURIComponent(state.slug || 'default') + '/' + encodeURIComponent(g),
      opts
    );
  }

  function getMasaMeta(masaId) {
    var id = Number(masaId || 0);
    var m = (state.masalar || []).find(function (x) {
      return Number(x.id) === id;
    });
    return {
      masa_adi: m ? m.masa_adi || 'Masa ' + id : 'Masa ' + id,
      kat_id: m ? Number(m.kat_id || 0) : 0,
      kat_adi: m ? m.kat_adi || '' : '',
    };
  }

  function ensureCart(masaId, masaAd) {
    var key = String(masaId);
    var meta = getMasaMeta(masaId);
    if (!state.carts[key]) {
      state.carts[key] = {
        masaId: Number(masaId),
        masaAd: masaAd || meta.masa_adi,
        katId: meta.kat_id,
        katAdi: meta.kat_adi,
        items: {},
      };
    } else {
      if (masaAd) state.carts[key].masaAd = masaAd;
      state.carts[key].katId = meta.kat_id;
      state.carts[key].katAdi = meta.kat_adi;
    }
    return state.carts[key];
  }

  function activeCart() {
    return state.carts[String(state.activeMasaId || 0)] || null;
  }

  function cartLabel(cart) {
    if (!cart) return { masaAd: 'Masa Seçiniz', katAdi: '' };
    var meta = getMasaMeta(cart.masaId);
    return { masaAd: cart.masaAd || meta.masa_adi, katAdi: cart.katAdi || meta.kat_adi };
  }

  function globalStats() {
    var tableCount = 0;
    var totalItems = 0;
    Object.keys(state.carts).forEach(function (k) {
      var cart = state.carts[k];
      var items = Object.keys(cart.items || {}).map(function (ik) {
        return cart.items[ik];
      });
      var has = items.some(function (i) {
        return (i.adet || 0) > 0;
      });
      if (has) {
        tableCount++;
        items.forEach(function (i) {
          totalItems += Number(i.adet || 0);
        });
      }
    });
    return { tableCount: tableCount, totalItems: totalItems };
  }

  function varyasyonKeySuffix(secimler) {
    if (!Array.isArray(secimler) || !secimler.length) return '';
    var norm = secimler
      .map(function (s) {
        return { g: Number(s.grup_id || 0), s: Number(s.secenek_id || 0) };
      })
      .sort(function (a, b) {
        return a.g - b.g || a.s - b.s;
      });
    return (
      ':v:' +
      norm
        .map(function (x) {
          return x.g + '-' + x.s;
        })
        .join('_')
    );
  }

  function buildCartKey(type, id, secimler) {
    return type + ':' + id + varyasyonKeySuffix(secimler);
  }

  function productQtyInCart(cart, type, id) {
    if (!cart) return 0;
    var prefix = type + ':' + id;
    return Object.keys(cart.items || {}).reduce(function (acc, key) {
      if (key === prefix || key.indexOf(prefix + ':v:') === 0) acc += Number(cart.items[key].adet || 0);
      return acc;
    }, 0);
  }

  function userName() {
    var el = document.getElementById('kd-user-name');
    if (!el) return 'Kullanıcı';
    return ((el.childNodes[0] && el.childNodes[0].textContent) || el.textContent || 'Kullanıcı')
      .replace(/Değiştir/gi, '')
      .trim();
  }

  function renderShell(el) {
    el.innerHTML =
      '<div class="gm-hs-root">' +
      '<header class="gm-hs-header">' +
      '<div class="header-left">' +
      '<a href="#/dashboard" class="back-btn" title="Geri"><svg viewBox="0 0 24 24"><path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg></a>' +
      '<div class="logo">' + (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'Hızlı Sipariş' }) : '') + '</div>' +
      '<div class="active-tab" id="header-pending-count">Taslak Yok</div>' +
      '</div>' +
      '<div class="header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<div class="user-profile-btn"><div class="user-avatar">' +
      esc((userName() || 'K').charAt(0).toUpperCase()) +
      '</div><div class="user-info-text"><span class="user-name">' +
      esc(userName()) +
      '</span><span class="user-role">PERSONEL</span></div></div>' +
      '</div></header>' +
      '<div class="mobile-cart-overlay" id="mobile-cart-overlay"></div>' +
      '<div class="mobile-cart-toggle" id="mobile-cart-toggle"><span id="mobile-toggle-text">0 Masa Bekliyor</span><span class="mobile-cart-toggle-sub">Sepeti Aç</span></div>' +
      '<div class="main-workspace">' +
      '<aside class="action-sidebar">' +
      '<button type="button" class="action-btn" id="gm-hs-masa-sec"><svg viewBox="0 0 24 24"><path d="M2 20h20v-2H2v2zm2-4h16V6H4v10zM12 8c1.1 0 2 .9 2 2s-.9 2-2 2-2-.9-2-2 .9-2 2-2zm0 6c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg> Masa Seç</button>' +
      '<button type="button" class="action-btn" id="gm-hs-iptal"><svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg> İptal Et</button>' +
      '<div style="flex:1"></div>' +
      '<button type="button" class="action-btn action-send" id="gm-hs-send-all-side"><svg viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg> Tümünü Gönder</button>' +
      '</aside>' +
      '<section class="cart-panel" id="cart-panel">' +
      '<div class="cart-header" id="active-table-badge">' +
      '<div class="table-badge"><div class="table-badge-text">' +
      '<span id="active-table-kat" class="table-badge-kat" style="display:none"></span>' +
      '<span id="active-table-name" class="table-badge-name">Masa Seçiniz</span>' +
      '</div><svg viewBox="0 0 24 24"><path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"/></svg></div>' +
      '<button type="button" class="mobile-cart-close" id="gm-hs-cart-close">✕</button>' +
      '</div>' +
      '<div class="pending-tables-bar" id="pending-tabs-container"></div>' +
      '<div class="cart-items" id="cart-items"><div class="empty-cart-msg">Önce bir masa seçin veya bekleyen taslaklara tıklayın.</div></div>' +
      '<div class="cart-summary"><div class="cart-footer">' +
      '<div class="total-row"><span class="total-label">BU MASA TOPLAMI</span><span class="total-amount" id="current-table-total">0.00 ₺</span></div>' +
      '<button type="button" class="send-one-link" id="btn-send-one" disabled>Sadece bu masayı gönder</button>' +
      '<button type="button" class="checkout-btn" id="btn-send-all" disabled>TÜM BEKLEYENLERİ GÖNDER<span class="checkout-sub" id="btn-send-subtext">(0 Masa - 0 Ürün)</span></button>' +
      '</div></div></section>' +
      '<section class="products-panel" id="products-panel">' +
      '<div class="products-header"><div class="products-header-top">' +
      '<div class="breadcrumb"><span id="current-cat-title">Masa Seçin</span></div></div>' +
      '<div class="mobile-search-wrap"><i class="fas fa-search mobile-search-icon"></i>' +
      '<input type="text" id="urunAra" class="search-box" placeholder="Ürün veya nargile ara…"></div></div>' +
      '<div class="products-grid" id="products-grid"></div></section>' +
      '<aside class="category-sidebar"><div class="cat-title">MENÜLER</div><div class="cat-list" id="cat-list"></div></aside>' +
      '</div>' +
      '<div class="modal-overlay" id="table-modal" style="display:none">' +
      '<div class="tables-modal"><div class="tables-header"><h2>Sipariş Girilecek Masayı Seçin</h2>' +
      '<button type="button" class="close-modal" id="gm-hs-modal-close">✕</button></div>' +
      '<div class="modal-kat-tabs" id="modal-kat-tabs"></div>' +
      '<div class="tables-body"><div class="table-grid" id="table-grid-container"></div></div></div></div>' +
      '<div id="gm-hs-toast"></div></div>';

    bindShell(el);
  }

  function bindShell(el) {
    el.querySelector('#gm-hs-masa-sec').addEventListener('click', openTableModal);
    el.querySelector('#active-table-badge').addEventListener('click', openTableModal);
    el.querySelector('#gm-hs-modal-close').addEventListener('click', closeTableModal);
    el.querySelector('#gm-hs-iptal').addEventListener('click', clearCurrentTable);
    el.querySelector('#gm-hs-send-all-side').addEventListener('click', sendAllOrders);
    el.querySelector('#btn-send-one').addEventListener('click', sendCurrentTable);
    el.querySelector('#btn-send-all').addEventListener('click', sendAllOrders);
    el.querySelector('#mobile-cart-toggle').addEventListener('click', toggleMobileCart);
    el.querySelector('#mobile-cart-overlay').addEventListener('click', toggleMobileCart);
    el.querySelector('#gm-hs-cart-close').addEventListener('click', toggleMobileCart);
    el.querySelector('#urunAra').addEventListener('input', renderProductGrid);
    el.querySelector('#table-modal').addEventListener('click', function (e) {
      if (e.target.id === 'table-modal') closeTableModal();
    });
    el.querySelector('#pending-tabs-container').addEventListener('click', function (e) {
      var tab = e.target.closest('.js-pending-tab');
      if (!tab) return;
      switchTable(tab.getAttribute('data-masa-id'), tab.getAttribute('data-masa-ad'));
    });
    el.querySelector('#cart-items').addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn) return;
      var cart = activeCart();
      if (!cart) return;
      var key = btn.getAttribute('data-key') || '';
      if (!key || !cart.items[key]) return;
      if (btn.classList.contains('js-cart-inc')) cart.items[key].adet += 1;
      else if (btn.classList.contains('js-cart-dec')) {
        cart.items[key].adet = Math.max(0, (cart.items[key].adet || 0) - 1);
        if (cart.items[key].adet === 0) delete cart.items[key];
      } else if (btn.classList.contains('js-cart-del')) delete cart.items[key];
      if (Object.keys(cart.items).length === 0 && Number(state.activeMasaId) === Number(cart.masaId)) {
        /* keep cart shell until clear */
      }
      updateSummary();
    });
    el.querySelector('#products-grid').addEventListener('click', function (e) {
      var card = e.target.closest('.js-card-add');
      if (!card) return;
      onProductClick(card);
    });
    el.querySelector('#table-grid-container').addEventListener('click', function (e) {
      var btn = e.target.closest('.js-masa-pick');
      if (!btn) return;
      switchTable(btn.getAttribute('data-masa-id'), btn.getAttribute('data-masa-ad'));
      closeTableModal();
    });
  }

  function openTableModal() {
    renderModalKats();
    renderTableGrid();
    var modal = document.getElementById('table-modal');
    if (!modal) return;
    modal.style.display = 'flex';
    setTimeout(function () {
      modal.classList.add('active');
    }, 10);
  }

  function closeTableModal() {
    var modal = document.getElementById('table-modal');
    if (!modal) return;
    modal.classList.remove('active');
    setTimeout(function () {
      modal.style.display = 'none';
    }, 200);
  }

  function toggleMobileCart() {
    var panel = document.getElementById('cart-panel');
    var overlay = document.getElementById('mobile-cart-overlay');
    if (!panel) return;
    var open = !panel.classList.contains('open');
    panel.classList.toggle('open', open);
    if (overlay) overlay.classList.toggle('open', open);
    document.body.classList.toggle('cart-open', open);
  }

  function switchTable(masaId, masaAd) {
    masaId = Number(masaId || 0);
    if (masaId < 1) return;
    ensureCart(masaId, masaAd || 'Masa ' + masaId);
    state.activeMasaId = masaId;
    updateSummary();
  }

  function clearCurrentTable() {
    var cart = activeCart();
    if (!cart) {
      toast('Önce masa seçin', 'red');
      return;
    }
    var hasItems = Object.keys(cart.items || {}).some(function (k) {
      return (cart.items[k].adet || 0) > 0;
    });
    if (!hasItems) return;
    if (!window.confirm(cart.masaAd + ' için girilen tüm taslak ürünler silinecek. Emin misiniz?')) return;
    delete state.carts[String(cart.masaId)];
    state.activeMasaId = 0;
    updateSummary();
  }

  function renderCats() {
    var box = document.getElementById('cat-list');
    if (!box) return;
    var html = '<button type="button" class="cat-btn js-kat-tab' + (state.kat === 'all' && state.tip === 'urun' ? ' active' : '') + '" data-kat="all">Tüm Ürünler</button>';
    state.kategoriler.forEach(function (k) {
      var id = String(k.id);
      var count = state.urunler.filter(function (u) {
        return String(u.kategori_id) === id;
      }).length;
      if (!count) return;
      html +=
        '<button type="button" class="cat-btn js-kat-tab' +
        (state.kat === id && state.tip === 'urun' ? ' active' : '') +
        '" data-kat="' +
        esc(id) +
        '">' +
        esc(k.kategori_adi || 'Kategori') +
        '</button>';
    });
    if (state.nargileler.length) {
      html +=
        '<button type="button" class="cat-btn cat-nargile js-cat-nargile' +
        (state.tip === 'nargile' ? ' active' : '') +
        '">NARGİLELER</button>';
    }
    box.innerHTML = html;
    box.querySelectorAll('.js-kat-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.tip = 'urun';
        state.kat = btn.getAttribute('data-kat') || 'all';
        renderCats();
        renderProductGrid();
      });
    });
    var nar = box.querySelector('.js-cat-nargile');
    if (nar) {
      nar.addEventListener('click', function () {
        state.tip = 'nargile';
        state.kat = '';
        renderCats();
        renderProductGrid();
      });
    }
  }

  function productCardHtml(item, type) {
    var isNar = type === 'nargile';
    var id = Number(item.id);
    var ad = isNar ? item.nargile_adi : item.urun_adi;
    var fiyat = Number(item.fiyat) || 0;
    var gorsel = item.gorsel || '';
    var img = imgUrl(gorsel);
    var vary = !isNar && state.varyasyonIds.indexOf(id) >= 0;
    var qty = productQtyInCart(activeCart(), type, id);
    var html =
      '<div class="product-card js-card-add" data-type="' +
      type +
      '" data-id="' +
      id +
      '" data-title="' +
      esc(ad) +
      '" data-price="' +
      fiyat.toFixed(2) +
      '" data-varyasyon="' +
      (vary ? '1' : '0') +
      '"><div class="product-img">';
    if (qty > 0) html += '<span class="product-qty-badge">' + qty + '</span>';
    if (vary) html += '<span class="product-varbadge">VARY.</span>';
    if (img) {
      html +=
        '<img src="' +
        esc(img) +
        '" alt="" loading="lazy" decoding="async" onerror="this.parentElement.querySelector(\'img\')&&this.remove();">';
    } else {
      html += '<span class="product-placeholder">GAZİMENU</span>';
    }
    html +=
      '<div class="product-add-btn">+</div></div><div class="product-info"><div class="product-name">' +
      esc(ad) +
      '</div><div class="product-price">' +
      money(fiyat) +
      '</div></div></div>';
    return html;
  }

  function renderProductGrid() {
    var grid = document.getElementById('products-grid');
    var title = document.getElementById('current-cat-title');
    if (!grid) return;
    var q = String((document.getElementById('urunAra') && document.getElementById('urunAra').value) || '')
      .toLowerCase()
      .trim();
    if (state.tip === 'nargile') {
      if (title) title.textContent = 'Nargileler';
      var nlist = state.nargileler.filter(function (n) {
        return !q || String(n.nargile_adi || '').toLowerCase().indexOf(q) >= 0;
      });
      grid.innerHTML = nlist.length
        ? nlist
            .map(function (n) {
              return productCardHtml(n, 'nargile');
            })
            .join('')
        : '<div class="products-empty">Nargile bulunamadı.</div>';
      return;
    }
    var items = state.urunler.slice();
    if (state.kat && state.kat !== 'all') {
      items = items.filter(function (u) {
        return String(u.kategori_id) === String(state.kat);
      });
      var btn = document.querySelector('.js-kat-tab[data-kat="' + state.kat + '"]');
      if (title) title.textContent = btn ? btn.textContent.trim() : 'Ürünler';
    } else if (title) title.textContent = 'Tüm Ürünler';
    if (q) {
      items = items.filter(function (u) {
        return String(u.urun_adi || '').toLowerCase().indexOf(q) >= 0;
      });
    }
    grid.innerHTML = items.length
      ? items
          .map(function (u) {
            return productCardHtml(u, 'urun');
          })
          .join('')
      : '<div class="products-empty">Ürün yok.</div>';
  }

  function renderModalKats() {
    var box = document.getElementById('modal-kat-tabs');
    if (!box) return;
    var html =
      '<button type="button" class="modal-kat-btn js-kat-filter' +
      (state.masaKat === 'all' ? ' active' : '') +
      '" data-kat="all">Tüm Katlar</button>';
    state.katlar.forEach(function (k) {
      var id = String(k.id);
      html +=
        '<button type="button" class="modal-kat-btn js-kat-filter' +
        (state.masaKat === id ? ' active' : '') +
        '" data-kat="' +
        esc(id) +
        '">' +
        esc(k.kat_adi || 'Kat') +
        '</button>';
    });
    box.innerHTML = html;
    box.querySelectorAll('.js-kat-filter').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.masaKat = btn.getAttribute('data-kat') || 'all';
        renderModalKats();
        renderTableGrid();
      });
    });
  }

  function renderTableGrid() {
    var box = document.getElementById('table-grid-container');
    if (!box) return;
    var list = state.masalar.slice();
    if (state.masaKat !== 'all') {
      list = list.filter(function (m) {
        return String(m.kat_id) === String(state.masaKat);
      });
    }
    if (!list.length) {
      box.innerHTML = '<div class="products-empty" style="grid-column:1/-1">Masa bulunamadı.</div>';
      return;
    }
    box.innerHTML = list
      .map(function (m) {
        return (
          '<button type="button" class="table-btn js-masa-pick" data-masa-id="' +
          esc(m.id) +
          '" data-masa-ad="' +
          esc(m.masa_adi) +
          '"><span class="table-btn-kat">' +
          esc(m.kat_adi || '') +
          '</span><span class="table-btn-name">' +
          esc(m.masa_adi) +
          '</span></button>'
        );
      })
      .join('');
  }

  function updateActiveBadge() {
    var cart = activeCart();
    var info = cartLabel(cart);
    var nameEl = document.getElementById('active-table-name');
    var katEl = document.getElementById('active-table-kat');
    if (nameEl) nameEl.textContent = info.masaAd;
    if (katEl) {
      katEl.textContent = info.katAdi || '';
      katEl.style.display = info.katAdi ? '' : 'none';
    }
  }

  function renderActiveCart() {
    var box = document.getElementById('cart-items');
    var totalEl = document.getElementById('current-table-total');
    var btnOne = document.getElementById('btn-send-one');
    var cart = activeCart();
    updateActiveBadge();
    if (!box) return;
    if (!cart) {
      box.innerHTML = '<div class="empty-cart-msg">Önce bir masa seçin veya bekleyen taslaklara tıklayın.</div>';
      if (totalEl) totalEl.textContent = money(0);
      if (btnOne) btnOne.disabled = true;
      return;
    }
    var entries = Object.keys(cart.items || {})
      .map(function (k) {
        return { key: k, it: cart.items[k] };
      })
      .filter(function (x) {
        return (x.it.adet || 0) > 0;
      });
    var sub = 0;
    if (!entries.length) {
      box.innerHTML = '<div class="empty-cart-msg">Ürün ekleyin.</div>';
    } else {
      box.innerHTML = entries
        .map(function (row) {
          var it = row.it;
          var line = (Number(it.fiyat) || 0) * (Number(it.adet) || 0);
          sub += line;
          var ozet = it.varyasyon_ozet
            ? '<div class="item-meta-line">' + esc(it.varyasyon_ozet) + '</div>'
            : '';
          return (
            '<div class="cart-item"><div class="item-main"><div><div class="item-name">' +
            esc(it.ad) +
            '</div><div class="item-meta-line">' +
            money(it.fiyat) +
            ' × ' +
            esc(it.adet) +
            '</div>' +
            ozet +
            '</div><div class="item-price-total">' +
            money(line) +
            '</div></div><div class="item-controls"><div class="qty-box">' +
            '<button type="button" class="qty-btn js-cart-dec" data-key="' +
            esc(row.key) +
            '">-</button><div class="qty-val">' +
            esc(it.adet) +
            '</div><button type="button" class="qty-btn js-cart-inc" data-key="' +
            esc(row.key) +
            '">+</button></div>' +
            '<button type="button" class="action-sm-btn delete js-cart-del" data-key="' +
            esc(row.key) +
            '">Sil</button></div></div>'
          );
        })
        .join('');
    }
    if (totalEl) totalEl.textContent = money(sub);
    if (btnOne) btnOne.disabled = entries.length === 0;
  }

  function renderPendingTabs() {
    var box = document.getElementById('pending-tabs-container');
    if (!box) return;
    var carts = Object.keys(state.carts)
      .map(function (k) {
        return state.carts[k];
      })
      .filter(function (c) {
        return Object.keys(c.items || {}).some(function (ik) {
          return (c.items[ik].adet || 0) > 0;
        });
      });
    if (!carts.length) {
      box.innerHTML =
        '<div style="font-size:12px;color:rgba(255,255,255,0.45);padding:4px 0">Bekleyen taslak sipariş yok.</div>';
      return;
    }
    box.innerHTML = carts
      .map(function (c) {
        var count = Object.keys(c.items || {}).reduce(function (s, ik) {
          return s + (c.items[ik].adet || 0);
        }, 0);
        var info = cartLabel(c);
        var active = Number(c.masaId) === Number(state.activeMasaId);
        return (
          '<div class="pending-tab' +
          (active ? ' active' : '') +
          ' js-pending-tab" data-masa-id="' +
          c.masaId +
          '" data-masa-ad="' +
          esc(c.masaAd) +
          '">' +
          (info.katAdi ? '<span class="pending-kat">' + esc(info.katAdi) + '</span> ' : '') +
          esc(info.masaAd) +
          ' <span class="item-count">' +
          count +
          '</span></div>'
        );
      })
      .join('');
  }

  function updateGlobalUI() {
    var stats = globalStats();
    var header = document.getElementById('header-pending-count');
    var mobile = document.getElementById('mobile-toggle-text');
    var sub = document.getElementById('btn-send-subtext');
    var btnAll = document.getElementById('btn-send-all');
    if (stats.tableCount > 0) {
      if (btnAll) btnAll.disabled = false;
      var txt = stats.tableCount + ' Masa Bekliyor';
      if (header) {
        header.textContent = txt;
        header.style.background = 'var(--warning-orange)';
      }
      if (mobile) mobile.textContent = txt;
      if (sub) sub.textContent = '(' + stats.tableCount + ' Masa - Toplam ' + stats.totalItems + ' Ürün)';
    } else {
      if (btnAll) btnAll.disabled = true;
      if (header) {
        header.textContent = 'Taslak Yok';
        header.style.background = 'var(--text-muted)';
      }
      if (mobile) mobile.textContent = 'Taslak Yok';
      if (sub) sub.textContent = '(Gönderilecek sipariş yok)';
    }
  }

  function updateSummary() {
    if (state.destroyed) return;
    renderActiveCart();
    renderPendingTabs();
    updateGlobalUI();
    renderProductGrid();
  }

  function addProductToCart(cart, type, id, ad, fiyat, secimler, ozet) {
    var key = buildCartKey(type, id, secimler);
    var adet = ((cart.items[key] && cart.items[key].adet) || 0) + 1;
    cart.items[key] = {
      tip: type,
      id: id,
      adet: adet,
      ad: ad,
      fiyat: fiyat,
      varyasyon_secimleri: secimler || [],
      varyasyon_ozet: ozet || '',
    };
    updateSummary();
  }

  function varyasyonModalHtml(gruplar, urunFiyat) {
    urunFiyat = Number(urunFiyat) || 0;
    var html = '<div class="gm-vary-modal" style="text-align:left"><div class="gm-vary-list">';
    (gruplar || []).forEach(function (grup) {
      var zorunlu = String(grup.zorunlu) === '1';
      var coklu = grup.secim_tipi === 'coklu';
      html +=
        '<div class="gm-vary-group" data-varyasyon-grup="' +
        esc(grup.id) +
        '" style="margin-bottom:12px;border:1px solid #e2e8f0;border-radius:12px;padding:12px"><div style="font-weight:800;margin-bottom:8px">' +
        esc(grup.baslik || '') +
        (zorunlu ? ' <span style="color:#ef4444;font-size:11px">Zorunlu</span>' : '') +
        '</div>';
      (grup.secenekler || []).forEach(function (secenek) {
        var inputType = coklu ? 'checkbox' : 'radio';
        var inputName = coklu ? 'v_' + grup.id + '_' + secenek.id : 'v_' + grup.id;
        var ek = parseFloat(secenek.ek_fiyat || 0) || 0;
        html +=
          '<label style="display:flex;align-items:center;gap:8px;padding:8px 0;cursor:pointer"><input type="' +
          inputType +
          '" name="' +
          esc(inputName) +
          '" data-grup-id="' +
          esc(grup.id) +
          '" data-secenek-id="' +
          esc(secenek.id) +
          '" data-ek="' +
          ek +
          '"> <span style="flex:1">' +
          esc(secenek.ad || '') +
          '</span><span style="font-weight:700">' +
          (coklu ? (ek > 0 ? '+' + fmtTl(ek) : 'Ücretsiz') : fmtTl(urunFiyat + ek)) +
          ' ₺</span></label>';
      });
      html += '</div>';
    });
    html += '</div></div>';
    return html;
  }

  function varyasyonSecimleriOku(gruplar) {
    var secimler = [];
    (gruplar || []).forEach(function (grup) {
      document
        .querySelectorAll('.gm-vary-group[data-varyasyon-grup="' + grup.id + '"] input:checked')
        .forEach(function (inp) {
          secimler.push({
            grup_id: parseInt(inp.getAttribute('data-grup-id'), 10),
            secenek_id: parseInt(inp.getAttribute('data-secenek-id'), 10),
          });
        });
    });
    return secimler;
  }

  function varyasyonMeta(baseFiyat, gruplar, secimler) {
    var ek = 0;
    var parts = [];
    secimler.forEach(function (secim) {
      (gruplar || []).forEach(function (grup) {
        if (parseInt(grup.id, 10) !== parseInt(secim.grup_id, 10)) return;
        (grup.secenekler || []).forEach(function (secenek) {
          if (parseInt(secenek.id, 10) !== parseInt(secim.secenek_id, 10)) return;
          ek += parseFloat(secenek.ek_fiyat || 0) || 0;
          parts.push((grup.baslik || '') + ': ' + (secenek.ad || ''));
        });
      });
    });
    return { fiyat: baseFiyat + ek, ozet: parts.join(', ') };
  }

  function onProductClick(card) {
    var cart = activeCart();
    if (!cart) {
      toast('Önce masa seçin', 'red');
      openTableModal();
      return;
    }
    var type = card.getAttribute('data-type') || 'urun';
    var id = Number(card.getAttribute('data-id'));
    var ad = card.getAttribute('data-title') || 'Ürün';
    var fiyat = parseFloat(card.getAttribute('data-price') || '0') || 0;
    var vary = card.getAttribute('data-varyasyon') === '1';
    if (type === 'nargile' || !vary) {
      addProductToCart(cart, type, id, ad, fiyat, [], '');
      return;
    }
    var gruplar = state.varyasyonGruplari[String(id)] || [];
    if (!gruplar.length) {
      addProductToCart(cart, type, id, ad, fiyat, [], '');
      return;
    }
    if (!window.Swal) {
      addProductToCart(cart, type, id, ad, fiyat, [], '');
      return;
    }
    Swal.fire({
      title: 'Varyasyon Seç',
      html: varyasyonModalHtml(gruplar, fiyat),
      showCancelButton: true,
      confirmButtonText: 'Ekle',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#1976d2',
      preConfirm: function () {
        var secimler = varyasyonSecimleriOku(gruplar);
        for (var i = 0; i < gruplar.length; i++) {
          var g = gruplar[i];
          if (String(g.zorunlu) === '1') {
            var ok = secimler.some(function (s) {
              return s.grup_id === parseInt(g.id, 10);
            });
            if (!ok) {
              Swal.showValidationMessage('"' + (g.baslik || 'Seçenek') + '" seçimi zorunlu.');
              return false;
            }
          }
        }
        return secimler;
      },
    }).then(function (r) {
      if (!r.isConfirmed || !Array.isArray(r.value)) return;
      var meta = varyasyonMeta(fiyat, gruplar, r.value);
      addProductToCart(cart, type, id, ad, meta.fiyat, r.value, meta.ozet);
    });
  }

  function kalemlerFromCart(cart) {
    return Object.keys(cart.items || {})
      .map(function (k) {
        return cart.items[k];
      })
      .filter(function (x) {
        return (x.adet || 0) > 0;
      });
  }

  function hizliGonderPayload(masaId, kalemler) {
    var payload = {
      islem: 'hizli_toplu_ekle',
      masa_id: masaId,
      kalemler: JSON.stringify(kalemler),
    };
    if (state.personelId > 0) payload.personel_id = state.personelId;
    var printMode = api().readKitchenPrintMode ? api().readKitchenPrintMode() : 'local';
    var useAgent = printMode === 'agent';
    if (
      !useAgent &&
      (window.GM_GAZISETUP_HOST === true ||
        (window.GmHost && typeof window.GmHost.printLocal === 'function'))
    ) {
      payload.yerel_yazdir = 1;
    }
    return payload;
  }

  function hizliGonderOk(data) {
    return !!(data && data.durum === 'tamam' && Number(data.eklenen_adet || 0) > 0);
  }

  function hizliPrintYerelJobs(data) {
    var printMode = api().readKitchenPrintMode ? api().readKitchenPrintMode() : 'local';
    var useAgent = printMode === 'agent';
    if (useAgent) {
      return Promise.resolve();
    }
    if (!(window.GmHost && typeof window.GmHost.printLocal === 'function') && !window.GM_GAZISETUP_HOST) {
      return Promise.resolve();
    }
    if (!api().printYerelJobsFromList) return Promise.resolve();
    return api().printYerelJobsFromList((data && data.yerel_print_jobs) || [], data && data.mutfak_mesaj);
  }

  function hizliYerelYaziciVar() {
    var printMode = api().readKitchenPrintMode ? api().readKitchenPrintMode() : 'local';
    if (printMode === 'agent') return false;
    return !!(
      window.GM_GAZISETUP_HOST === true ||
      (window.GmHost && typeof window.GmHost.printLocal === 'function')
    );
  }

  function hizliBasYerel(masaAd, kalemler) {
    if (!hizliYerelYaziciVar()) return false;
    if (!api().buildLocalMutfakJobsFromDraft || !api().printYerelJobsFromList) return false;
    var boot = api().peekBootstrap ? api().peekBootstrap() : null;
    var jobs = api().buildLocalMutfakJobsFromDraft(kalemler, {
      isletme: window.GM_ISLETME_ADI || '',
      masa: masaAd || '',
      garson: String((boot && (boot.kullanici_adi || boot.ad_soyad)) || '').trim(),
    });
    if (!jobs || !jobs.length) return false;
    api()
      .printYerelJobsFromList(jobs, '')
      .catch(function () {});
    return true;
  }

  /** Hızlı satış sonrası board + adisyon cache'i hemen doldur */
  function syncHizliLocal(masaId, kalemler) {
    if (!masaId || !kalemler || !kalemler.length) return;
    var draftItems = kalemler.map(function (k) {
      return {
        tip: k.tip === 'nargile' ? 'nargile' : 'urun',
        id: Number(k.id || k.urun_id || k.nargile_id) || 0,
        adet: Number(k.adet) || 1,
        ad: String(k.ad || k.urun_adi || 'Ürün'),
        fiyat: Number(k.fiyat) || 0,
        varyasyon_secimleri: k.varyasyon_secimleri || [],
        varyasyon_ozet: k.varyasyon_ozet || '',
        not: k.not || '',
      };
    });
    function apply(base) {
      try {
        var merged = api().mergeDraftIntoAdisyon(base || api().emptyAdisyonPayload(), draftItems);
        api().saveAdisyonSnapshot(masaId, merged);
        api().syncBoardFromAdisyon(masaId, merged);
      } catch (eSync) {
        /* ignore */
      }
    }
    try {
      var peek = api().peekAdisyonSync && api().peekAdisyonSync(masaId);
      if (peek && peek.listele) {
        apply(peek.listele);
        return;
      }
    } catch (ePeek) {
      /* ignore */
    }
    api()
      .resolveOfflineAdisyon(masaId)
      .then(function (off) {
        apply(off && off.ok ? off.listele : api().emptyAdisyonPayload());
      })
      .catch(function () {
        apply(api().emptyAdisyonPayload());
      });
  }

  function peekAdisyonClone(masaId) {
    try {
      var peek = api().peekAdisyonSync && api().peekAdisyonSync(masaId);
      if (peek && peek.listele) {
        return JSON.parse(JSON.stringify(peek.listele));
      }
    } catch (e) {
      /* ignore */
    }
    return null;
  }

  function restoreHizliLocal(masaId, prevListele) {
    try {
      if (prevListele) {
        api().saveAdisyonSnapshot(masaId, prevListele);
        api().syncBoardFromAdisyon(masaId, prevListele);
      } else {
        api().saveAdisyonSnapshot(masaId, api().emptyAdisyonPayload());
        api().syncBoardFromAdisyon(masaId, api().emptyAdisyonPayload());
      }
    } catch (eRest) {
      /* ignore */
    }
  }

  function hizliPinPrompt(mesaj, onPin) {
    if (!window.Swal) {
      toast(mesaj || 'PIN gerekli', 'red');
      return;
    }
    Swal.fire({
      title: 'Yetki PIN',
      input: 'password',
      inputPlaceholder: 'PIN',
      text: mesaj || 'İşlem için PIN giriniz',
      showCancelButton: true,
      confirmButtonText: 'Onayla',
      cancelButtonText: 'Vazgeç',
    }).then(function (r) {
      if (r.isConfirmed && r.value) onPin(String(r.value));
    });
  }

  function sendCurrentTable() {
    var cart = activeCart();
    if (!cart) {
      toast('Önce masa seçin', 'red');
      return;
    }
    var kalemler = kalemlerFromCart(cart);
    if (!kalemler.length) {
      toast('En az bir ürün seçin', 'red');
      return;
    }
    var masaAd = cart.masaAd || 'Masa';
    var masaId = cart.masaId;
    var payload = hizliGonderPayload(masaId, kalemler);
    var printedLocal = hizliBasYerel(masaAd, kalemler);
    if (printedLocal) payload.yerel_basildi = 1;
    if (api().ensureClientOpId) api().ensureClientOpId(payload);
    var prevListele = peekAdisyonClone(masaId);
    var cartSnap = JSON.parse(JSON.stringify(cart.items || {}));
    syncHizliLocal(masaId, kalemler);
    // Yerelde hemen temizle — API arka planda
    cart.items = {};
    if (Number(state.activeMasaId) === Number(masaId)) state.activeMasaId = 0;
    updateSummary();
    toast(masaAd + ' gönderildi', 'success');

    function rollbackHizli() {
      restoreHizliLocal(masaId, prevListele);
      if (state.carts && state.carts[String(masaId)]) {
        state.carts[String(masaId)].items = cartSnap;
      } else if (cart) {
        cart.items = cartSnap;
      }
      updateSummary();
    }

    function queueHizli() {
      try {
        if (api().markPanelUnreachable) api().markPanelUnreachable();
      } catch (eM) {}
      return api()
        .enqueueMutation({ path: '/islem/siparis-islem.php', fields: payload })
        .then(function () {
          toast(masaAd + ' yerelde kaydedildi — internet gelince aktarılacak', 'info');
          try {
            api().flushOutbox();
          } catch (e) {
            /* ignore */
          }
        });
    }

    function postHizli() {
      return api()
        .postForm('/islem/siparis-islem.php', payload, { timeoutMs: 5000 })
        .then(function (data) {
          if (hizliGonderOk(data)) {
            if (printedLocal) return;
            return hizliPrintYerelJobs(data);
          }
          if (data && (data.durum === 'pin_iste' || data.durum === 'pin_hatali')) {
            hizliPinPrompt((data && data.mesaj) || 'PIN giriniz', function (pin) {
              payload.pin = pin;
              postHizli().catch(function () {
                queueHizli();
              });
            });
            return;
          }
          if (api().looksLikeTransientNetworkFail && api().looksLikeTransientNetworkFail(data, null)) {
            return queueHizli();
          }
          if (data && data.durum === 'hata') {
            rollbackHizli();
            toast((data && data.mesaj) || 'Sipariş gönderilemedi', 'red');
          }
        });
    }

    if (api().isPanelLikelyOffline && api().isPanelLikelyOffline()) {
      queueHizli();
      return;
    }

    postHizli().catch(function () {
      queueHizli();
    });
  }

  function sendAllOrders() {
    var stats = globalStats();
    if (stats.tableCount === 0) {
      toast('Gönderilecek sipariş yok', 'red');
      return;
    }
    if (
      !window.confirm(
        stats.tableCount +
          ' farklı masaya ait toplam ' +
          stats.totalItems +
          ' ürün mutfağa gönderilecek.\n\nOnaylıyor musunuz?'
      )
    ) {
      return;
    }
    var carts = Object.keys(state.carts)
      .map(function (k) {
        return state.carts[k];
      })
      .filter(function (c) {
        return kalemlerFromCart(c).length > 0;
      });
    var queued = [];
    carts.forEach(function (c) {
      var kalemler = kalemlerFromCart(c);
      var payload = hizliGonderPayload(c.masaId, kalemler);
      var printedLocal = hizliBasYerel(c.masaAd, kalemler);
      if (printedLocal) payload.yerel_basildi = 1;
      if (api().ensureClientOpId) api().ensureClientOpId(payload);
      syncHizliLocal(c.masaId, kalemler);
      queued.push({ cart: c, payload: payload, masaAd: c.masaAd, printedLocal: printedLocal });
      c.items = {};
    });
    state.activeMasaId = 0;
    updateSummary();
    toast(queued.length + ' masa gönderildi', 'success');
    var chain = Promise.resolve();
    queued.forEach(function (q) {
      chain = chain.then(function () {
        return api()
          .postForm('/islem/siparis-islem.php', q.payload)
          .then(function (data) {
            if (hizliGonderOk(data) && !q.printedLocal) return hizliPrintYerelJobs(data);
          })
          .catch(function () {
            return api().enqueueMutation({ path: '/islem/siparis-islem.php', fields: q.payload });
          });
      });
    });
    chain.then(function () {
      try {
        api().flushOutbox();
      } catch (e) {
        /* ignore */
      }
    });
  }

  function loadCatalog() {
    var gen = ++state.loadGen;
    function catalogFp(boot) {
      if (!boot) return '';
      try {
        var u = boot.urunler || [];
        var n = boot.nargileler || [];
        var k = boot.urun_kategorileri || [];
        var parts = [
          u.length,
          n.length,
          k.length,
          String(boot.panel_live_rev || ''),
          String(boot.isletme_subdomain_slug || ''),
        ];
        var i;
        for (i = 0; i < u.length; i++) {
          var x = u[i];
          if (!x) continue;
          parts.push(
            String(x.id || '') +
              ':' +
              String(x.fiyat != null ? x.fiyat : '') +
              ':' +
              String(x.stok != null ? x.stok : x.stokta_mi != null ? x.stokta_mi : '') +
              ':' +
              String(x.gorsel || x.resim || '')
          );
        }
        for (i = 0; i < n.length; i++) {
          var y = n[i];
          if (!y) continue;
          parts.push('n' + String(y.id || '') + ':' + String(y.fiyat != null ? y.fiyat : ''));
        }
        return parts.join('|');
      } catch (e) {
        return String(Date.now());
      }
    }
    function applyBoot(boot, opts) {
      opts = opts || {};
      if (state.destroyed || gen !== state.loadGen || !boot) return;
      var fp = catalogFp(boot);
      var same = !!(fp && fp === state._catalogFp);
      if (boot.csrf) api().setCsrf(boot.csrf);
      state.slug = boot.isletme_subdomain_slug || 'default';
      state.urunler = Array.isArray(boot.urunler) ? boot.urunler : [];
      state.nargileler = Array.isArray(boot.nargileler) ? boot.nargileler : [];
      state.kategoriler = Array.isArray(boot.urun_kategorileri) ? boot.urun_kategorileri : [];
      state.masalar = Array.isArray(boot.masalar) ? boot.masalar : [];
      state.varyasyonIds = Array.isArray(boot.urun_varyasyon_urun_ids)
        ? boot.urun_varyasyon_urun_ids.map(Number)
        : [];
      state.varyasyonGruplari = boot.urun_varyasyon_gruplari || {};
      state.personelId = Number(boot.kullanici_id || boot.personel_id || 0) || 0;
      var katMap = {};
      state.masalar.forEach(function (m) {
        var kid = Number(m.kat_id || 0);
        if (kid > 0 && !katMap[kid]) {
          katMap[kid] = { id: kid, kat_adi: m.kat_adi || 'Kat ' + kid, sira: Number(m.kat_sira || 0) };
        }
      });
      state.katlar = Object.keys(katMap)
        .map(function (k) {
          return katMap[k];
        })
        .sort(function (a, b) {
          return a.sira - b.sira || a.id - b.id;
        });
      if (!state.kat || state.kat === '') state.kat = 'all';
      // Aynı katalog → grid'i yeniden basma (çift boyama / donma)
      if (same && !opts.forceRender) {
        updateSummary();
        return;
      }
      state._catalogFp = fp;
      renderCats();
      renderProductGrid();
      updateSummary();
      try {
        if (api().prefetchProductMedia) api().prefetchProductMedia(boot);
      } catch (ePref) {
        /* ignore */
      }
    }
    return api()
      .fetchBootstrap({ force: false })
      .then(function (boot) {
        applyBoot(boot);
        // Arka plan revalidate — aynıysa render yok
        return api()
          .fetchBootstrap({ force: true })
          .then(function (fresh) {
            applyBoot(fresh);
            return fresh;
          })
          .catch(function () {
            return boot;
          });
      })
      .catch(function () {
        if (state.destroyed || gen !== state.loadGen) return;
        toast('Katalog yüklenemedi', 'red');
      });
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.hizliSiparis = {
    name: 'hizli-siparis',
    path: '/hizli-siparis',
    mount: function (el) {
      state.destroyed = false;
      state.activeMasaId = 0;
      state.carts = {};
      state.tip = 'urun';
      state.kat = 'all';
      state.masaKat = 'all';
      document.body.classList.add('gm-pro-hizli-body', 'gm-route-fullscreen');
      document.body.classList.remove(
        'gm-route-dashboard',
        'gm-pro-masalar-body',
        'gm-pro-masa-detay-body'
      );
      function boot() {
        if (state.destroyed) return;
        renderShell(el);
        loadCatalog();
      }
      function afterMesai() {
        if (window.GmPersonelMesai && typeof window.GmPersonelMesai.ensureCheckedIn === 'function') {
          window.GmPersonelMesai.ensureCheckedIn().then(function (ok) {
            if (!ok) {
              if (window.GmRouter) window.GmRouter.navigate('/dashboard');
              return;
            }
            boot();
          });
          return;
        }
        boot();
      }
      if (window.GmIsGunu && typeof window.GmIsGunu.ensureOpenForSale === 'function') {
        window.GmIsGunu.ensureOpenForSale().then(function (ok) {
          if (!ok) {
            if (window.GmRouter) window.GmRouter.navigate('/dashboard');
            return;
          }
          afterMesai();
        });
        return;
      }
      afterMesai();
    },
    unmount: function () {
      state.destroyed = true;
      state.loadGen += 1;
      document.body.classList.remove('gm-pro-hizli-body', 'gm-route-fullscreen', 'cart-open');
    },
  };
})(window);
