/**
 * Masalar — panel Pro birebir (gm-pro-ms-* + rezervasyon / yeni / kat / düzenle / aktar)
 */
(function (window) {
  'use strict';

  var state = {
    katId: 'tumu',
    filtre: 'tumu',
    timer: null,
    liveGen: 0,
    liveRev: 0,
    liveFastTimer: null,
    oturmaTickTimer: null,
    loadInflight: null,
    loadSeq: 0,
    destroyed: false,
    boardFp: '',
    data: null,
    ozellikler: {},
    rezervasyonAktif: true,
    reserveMode: false,
    editMode: false,
    selectedReserve: {},
    linkMode: false,
    selectedLink: {},
    dragSrcId: 0,
    dragSrcName: '',
    mobileTransfer: false,
    transferSourceId: 0,
    transferSourceName: '',
    longPressTimer: null,
    longPressHandled: false,
    pendingReserveMode: false,
  };

  function api() {
    return window.GmLocalApi;
  }

  function fmtTl(n) {
    var x = Number(n) || 0;
    try {
      return x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch (e) {
      return x.toFixed(2);
    }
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

  function toast(msg, icon) {
    if (window.GmNotify) {
      window.GmNotify.toast(msg, icon);
      return;
    }
    if (window.Swal) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: icon || 'info',
        title: msg,
        showConfirmButton: false,
        timer: 2200,
        backdrop: false,
        heightAuto: false,
      });
    }
  }

  function textOk(res) {
    if (!res) return false;
    var raw = String(res.raw != null ? res.raw : typeof res === 'string' ? res : '')
      .trim()
      .toLowerCase();
    if (raw === 'ok') return true;
    if (res.durum === 'tamam' || res.ok === true) return true;
    return false;
  }

  function textRaw(res) {
    if (!res) return '';
    if (typeof res === 'string') return res.trim();
    if (res.mesaj != null && String(res.mesaj).trim() !== '') return String(res.mesaj).trim();
    return String(res.raw != null ? res.raw : '').trim();
  }

  function masaBagliMi(mid) {
    var card = document.querySelector('.masa-card[data-id="' + mid + '"]');
    return !!(card && String(card.getAttribute('data-bagli') || '0') === '1');
  }

  function aktarimEngelliMi(sId, tId) {
    return masaBagliMi(sId) || masaBagliMi(tId);
  }

  function aktarimEngelliUyar() {
    if (window.Swal) {
      Swal.fire('Uyarı', 'Bağlı masalarda hesap aktarma yapılamaz. Önce bağı çözün.', 'warning');
    } else {
      toast('Bağlı masalarda aktarma yapılamaz', 'warning');
    }
  }

  function canOdemeAl() {
    if (window.GmAccess && typeof window.GmAccess.can === 'function') {
      return !!window.GmAccess.can('odeme');
    }
    return true;
  }

  function canHesapAktar() {
    if (window.GmAccess && typeof window.GmAccess.can === 'function') {
      return !!window.GmAccess.can('masa_aktar');
    }
    return true;
  }

  function hesapAktarYetkiUyar() {
    if (window.Swal) {
      Swal.fire('Yetki yok', 'Hesap aktarmayı yalnızca kasiyer ve yönetici yapabilir.', 'warning');
    } else {
      toast('Hesap aktarma yetkiniz yok', 'warning');
    }
  }

  function izin(key) {
    var kurulum = key === 'kat_ekle' || key === 'yeni_masa' || key === 'siralama_duzenle';
    if (kurulum && window.GmAccess && typeof window.GmAccess.can === 'function' && !window.GmAccess.can('katlar')) {
      return false;
    }
    var o = state.ozellikler || {};
    if (o[key] == null) return true;
    return !!o[key];
  }

  function userLabel() {
    var el = document.getElementById('kd-user-name');
    if (!el) return 'PERSONEL';
    return ((el.childNodes[0] && el.childNodes[0].textContent) || el.textContent || 'PERSONEL')
      .replace(/Değiştir/gi, '')
      .trim()
      .toUpperCase();
  }

  function timeFromOturma(iso) {
    if (!iso) return '';
    try {
      var d = new Date(String(iso).replace(' ', 'T'));
      if (isNaN(d.getTime())) return '';
      return (
        String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
      );
    } catch (e) {
      return '';
    }
  }

  /** Oturma başlangıcından bu yana geçen dakika (0+). */
  function dakikaFromOturma(iso) {
    if (!iso) return -1;
    try {
      var raw = String(iso).trim();
      var d = new Date(raw.indexOf('T') >= 0 ? raw : raw.replace(' ', 'T'));
      if (isNaN(d.getTime())) return -1;
      var dk = Math.floor((Date.now() - d.getTime()) / 60000);
      if (!isFinite(dk) || dk < 0) return 0;
      return dk;
    } catch (e) {
      return -1;
    }
  }

  function oturmaSureMetni(dk) {
    if (!(dk >= 0)) return '';
    if (dk < 60) return dk + ' dk';
    var sa = Math.floor(dk / 60);
    var kalan = dk % 60;
    return kalan > 0 ? sa + ' sa ' + kalan + ' dk' : sa + ' sa';
  }

  function savedView() {
    try {
      return localStorage.getItem('gmProMsView') || 'grid';
    } catch (e) {
      return 'grid';
    }
  }

  function setView(el, v) {
    v = v || 'grid';
    document.body.setAttribute('data-pro-ms-view', v);
    try {
      localStorage.setItem('gmProMsView', v);
    } catch (e) {
      /* ignore */
    }
    el.querySelectorAll('[data-pro-view]').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-pro-view') === v);
    });
  }

  function openMasa(id) {
    if (state.reserveMode || state.editMode || state.linkMode) return;
    function go() {
      window.GmRouter.navigate('/masa/' + id);
    }
    function afterMesai() {
      if (window.GmPersonelMesai && typeof window.GmPersonelMesai.ensureCheckedIn === 'function') {
        window.GmPersonelMesai.ensureCheckedIn().then(function (ok) {
          if (ok) go();
        });
        return;
      }
      go();
    }
    if (window.GmIsGunu && typeof window.GmIsGunu.ensureOpenForSale === 'function') {
      window.GmIsGunu.ensureOpenForSale().then(function (ok) {
        if (ok) afterMesai();
      });
      return;
    }
    afterMesai();
  }

  function renderShell(el) {
    el.innerHTML =
      '<div class="gm-pro-ms">' +
      '<header class="gm-pro-ms-header">' +
      '<div class="gm-pro-ms-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ms-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ms-brand">' + (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'Masalar' }) : '') + '</div>' +
      '</div>' +
      '<div class="gm-pro-ms-header-center">' +
      '<nav class="gm-pro-ms-nav" aria-label="Ana menü">' +
      '<a href="#/masalar" class="gm-pro-ms-nav-item is-active" data-nav="masalar">' +
      '<i class="fas fa-layer-group"></i><span>Masalar</span></a>' +
      '<a href="#/paket-siparis" class="gm-pro-ms-nav-item" data-nav="paket">' +
      '<i class="fas fa-shopping-bag"></i><span>Paket</span></a>' +
      '<a href="#/gecmis-adisyonlar" class="gm-pro-ms-nav-item" data-nav="gecmis">' +
      '<i class="fas fa-receipt"></i><span>Geçmiş</span></a>' +
      '</nav>' +
      '</div>' +
      '<div class="gm-pro-ms-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ms-user"><i class="fas fa-user-circle"></i><span><strong id="gm-ms-user">' +
      esc(userLabel()) +
      '</strong><small>DEĞİŞTİR</small></span></button>' +
      '</div></header>' +
      '<div class="gm-pro-ms-body">' +
      '<nav class="gm-pro-ms-actions" id="gmProMsActions" aria-label="Masa işlemleri"></nav>' +
      '<section class="gm-pro-ms-orders" aria-label="Açık adisyonlar">' +
      '<div class="gm-pro-ms-orders-head">' +
      '<div class="gm-pro-ms-orders-head-left">' +
      '<h2>AÇIK ADİSYONLAR</h2>' +
      '<span id="gmProMsOrdersCount" class="gm-pro-ms-orders-count">0</span>' +
      '</div>' +
      '</div>' +
      '<div class="gm-pro-ms-orders-list" id="gmProMsOrdersList"><div class="gm-pro-ms-orders-empty">Açık adisyon yok</div></div>' +
      '<div class="gm-pro-ms-orders-total">' +
      '<div class="gm-pro-ms-orders-total-meta"><span id="gmProMsOrdersMeta">0 Adisyon</span></div>' +
      '<div class="gm-pro-ms-orders-total-row"><span>TOPLAM</span><strong id="gmProMsOrdersTotal">₺0,00</strong></div>' +
      '</div>' +
      '</section>' +
      '<section class="gm-pro-ms-tables">' +
      '<div class="gm-pro-ms-tables-toolbar">' +
      '<div class="gm-pro-ms-crumb">KATLAR &nbsp; <i class="fas fa-chevron-right is-active" style="font-size:10px"></i> &nbsp;<span class="is-active" id="gmProMsCrumbKat">TÜM KATLAR</span></div>' +
      '<div class="gm-pro-ms-views" role="group" aria-label="Masa görünümü">' +
      '<button type="button" class="gm-pro-ms-view-btn" data-pro-view="map" title="Salon planı"><i class="fas fa-map"></i></button>' +
      '<button type="button" class="gm-pro-ms-view-btn" data-pro-view="grid" title="Kart grid"><i class="fas fa-th-large"></i></button>' +
      '<button type="button" class="gm-pro-ms-view-btn" data-pro-view="list" title="Kompakt liste"><i class="fas fa-chair"></i></button>' +
      '</div>' +
      '</div>' +
      '<div class="gm-pro-ms-filters" id="gmProMsFiltersHost"></div>' +
      '<div id="gmProMsReserveBar" class="gm-pro-ms-reserve-bar" hidden>' +
      '<span class="gm-pro-ms-reserve-hint">' +
      '<i class="fas fa-calendar-check"></i>' +
      '<span>Rezervasyon modu<small>Masaları seçin, sonra Rezerve Et veya İptal</small></span>' +
      '</span>' +
      '<div id="gmProMsReserveActionsHost"></div>' +
      '<button type="button" class="gm-pro-ms-reserve-exit" id="gmProMsReserveExit"><i class="fas fa-xmark"></i> Çıkış</button>' +
      '</div>' +
      '<div id="gmProMsLinkBar" class="gm-pro-ms-link-bar" hidden>' +
      '<span class="gm-pro-ms-link-hint">' +
      '<i class="fas fa-link"></i>' +
      '<span>Masa bağlama<small>Ortak adisyon için en az 2 masa seçin</small></span>' +
      '</span>' +
      '<div id="gmProMsLinkActionsHost"></div>' +
      '<button type="button" class="gm-pro-ms-link-exit" id="gmProMsLinkExit"><i class="fas fa-xmark"></i> Çıkış</button>' +
      '</div>' +
      '<div id="gmProMsEditBar" class="gm-pro-ms-edit-bar" hidden>' +
      '<span class="gm-pro-ms-edit-hint">' +
      '<i class="fas fa-arrows-up-down-left-right"></i>' +
      '<span>Düzenleme modu<small>Sürükleyerek sırala · Düzenle / Sil</small></span>' +
      '</span>' +
      '<button type="button" class="gm-pro-ms-edit-exit" id="gmProMsEditExit"><i class="fas fa-check"></i> Bitir</button>' +
      '</div>' +
      '<div class="main-content" style="display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden;padding:0;margin:0;background:transparent">' +
      '<div id="drag-container" class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6 transition-all duration-300">Yükleniyor…</div>' +
      '</div>' +
      '</section>' +
      '<nav class="gm-pro-ms-kats" aria-label="Katlar">' +
      '<div class="gm-pro-ms-kats-head">KATLAR</div>' +
      '<div class="gm-pro-ms-kat-list" id="gmProMsKatList"></div>' +
      '</nav>' +
      '</div></div>';

    el.querySelectorAll('[data-pro-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setView(el, btn.getAttribute('data-pro-view') || 'grid');
      });
    });
    setView(el, savedView());

    applyMasalarAccess(el);

    var exit = el.querySelector('#gmProMsReserveExit');
    if (exit) exit.addEventListener('click', function () { toggleReserveMode(el, false); });
    var editExit = el.querySelector('#gmProMsEditExit');
    if (editExit) editExit.addEventListener('click', function () { toggleEditMode(el, false); });
    var linkExit = el.querySelector('#gmProMsLinkExit');
    if (linkExit) linkExit.addEventListener('click', function () { toggleLinkMode(el, false); });
  }

  function applyMasalarAccess(el) {
    if (!el || !window.GmAccess || typeof window.GmAccess.can !== 'function') return;
    var gecmis = el.querySelector('[data-nav="gecmis"]');
    if (gecmis) gecmis.hidden = !window.GmAccess.can('gecmis');
    var paket = el.querySelector('[data-nav="paket"]');
    if (paket) paket.hidden = !window.GmAccess.can('paket');
  }

  function renderActions(el) {
    var host = el.querySelector('#gmProMsActions');
    if (!host) return;
    var html = '';
    if (izin('yeni_masa')) {
      html += '<button type="button" class="gm-pro-ms-action" id="gmMsYeni"><i class="fas fa-plus-circle"></i> Yeni</button>';
    }
    html += '<a href="#/siparisler" class="gm-pro-ms-action"><i class="fas fa-glass-martini-alt"></i> Sipariş</a>';
    if (!window.GmAccess || window.GmAccess.can('hesap') || window.GmAccess.can('odeme')) {
      html += '<a href="#/hesap" class="gm-pro-ms-action"><i class="fas fa-lira-sign"></i> Ödeme</a>';
    }
    if (!window.GmAccess || window.GmAccess.can('hizli_siparis')) {
      html += '<a href="#/hizli-siparis" class="gm-pro-ms-action"><i class="fas fa-shopping-bag"></i> Satış</a>';
    }
    if (window.GmAccess && window.GmAccess.can('is_gunu')) {
      html +=
        '<a href="#/is-gunu" class="gm-pro-ms-action" id="gmProMsIsGunu"><i class="fas fa-calendar-day"></i> İş günü</a>';
    }
    if (izin('rezerve')) {
      html +=
        '<button type="button" class="gm-pro-ms-action" id="gmProMsRezerveBtn"><i class="fas fa-calendar-check"></i> Rezerve</button>';
    }
    if (izin('siralama_duzenle')) {
      html +=
        '<button type="button" class="gm-pro-ms-action" id="gmMsDuzenle"><i class="fas fa-arrows-up-down-left-right"></i> Düzenle</button>';
    }
    if (izin('masa_bagla')) {
      html +=
        '<button type="button" class="gm-pro-ms-action' +
        (state.linkMode ? ' is-link-on' : '') +
        '" id="gmProMsLinkBtn"><i class="fas fa-link"></i> Bağla</button>';
    }
    if (izin('kat_ekle')) {
      html += '<button type="button" class="gm-pro-ms-action" id="gmMsKat"><i class="fas fa-layer-group"></i> Kat</button>';
    }
    html += '<button type="button" class="gm-pro-ms-action" id="gm-ms-refresh"><i class="fas fa-sync-alt"></i> Yenile</button>';
    host.innerHTML = html;

    // İş günü rozeti
    if (window.GmIsGunu) {
      window.GmIsGunu.durum(false).then(function (d) {
        var link = el.querySelector('#gmProMsIsGunu');
        if (!link) return;
        var open = !!(d && d.acik);
        link.classList.toggle('is-ig-open', open);
        link.classList.toggle('is-ig-closed', !open && !!(d && d.ayar && d.ayar.zorunlu));
        if (open && d.acik && d.acik.baslangic_at) {
          var t = String(d.acik.baslangic_at).replace('T', ' ').slice(11, 16);
          link.title = 'Gün açık · ' + t;
        } else {
          link.title = 'İş günü';
        }
      });
    }

    var ref = el.querySelector('#gm-ms-refresh');
    if (ref) ref.addEventListener('click', function () { load(el, { force: true }); });
    var yeni = el.querySelector('#gmMsYeni');
    if (yeni) yeni.addEventListener('click', function () { openYeniMasa(el); });
    var kat = el.querySelector('#gmMsKat');
    if (kat) kat.addEventListener('click', function () { openYeniKat(el); });
    var rez = el.querySelector('#gmProMsRezerveBtn');
    if (rez) {
      rez.addEventListener('click', function () {
        toggleReserveMode(el, !state.reserveMode);
      });
    }
    var duz = el.querySelector('#gmMsDuzenle');
    if (duz) {
      duz.addEventListener('click', function () {
        toggleEditMode(el, !state.editMode);
      });
    }
    var linkBtn = el.querySelector('#gmProMsLinkBtn');
    if (linkBtn) {
      linkBtn.addEventListener('click', function () {
        toggleLinkMode(el, !state.linkMode);
      });
    }
    syncLinkChrome(el);
  }

  function filterBtnClass(id, active) {
    if (id === 'tumu') {
      return active
        ? 'filter-btn px-4 py-2 rounded-lg font-bold text-xs bg-slate-800 text-white transition-all'
        : 'filter-btn px-4 py-2 rounded-lg font-bold text-xs text-slate-500 bg-slate-50 border border-slate-200 transition-all';
    }
    if (id === 'dolu') {
      return active
        ? 'filter-btn px-4 py-2 rounded-lg font-bold text-xs text-blue-600 bg-blue-100 border border-blue-100 transition-all'
        : 'filter-btn px-4 py-2 rounded-lg font-bold text-xs text-blue-600 bg-blue-50 border border-blue-100 transition-all';
    }
    if (id === 'bos') {
      return active
        ? 'filter-btn px-4 py-2 rounded-lg font-bold text-xs text-slate-700 bg-slate-200 border border-slate-200 transition-all'
        : 'filter-btn px-4 py-2 rounded-lg font-bold text-xs text-slate-500 bg-slate-50 border border-slate-200 transition-all';
    }
    return active
      ? 'filter-btn px-4 py-2 rounded-lg font-bold text-xs text-orange-600 bg-orange-100 border border-orange-100 transition-all'
      : 'filter-btn px-4 py-2 rounded-lg font-bold text-xs text-orange-600 bg-orange-50 border border-orange-100 transition-all';
  }

  function renderFilters(el) {
    var host = el.querySelector('#gmProMsFiltersHost');
    if (!host) return;
    var items = [
      { id: 'tumu', label: 'Tümü', icon: '' },
      { id: 'dolu', label: 'Dolu', icon: '<i class="fa-solid fa-circle text-[8px] mr-1"></i>' },
      { id: 'bos', label: 'Boş', icon: '' },
    ];
    if (izin('rezerve')) {
      items.push({ id: 'rezerve', label: 'Rezerve', icon: '<i class="fa-solid fa-clock text-[10px] mr-1"></i>' });
    }
    host.innerHTML =
      '<div class="flex items-center gap-2 w-full md:w-auto overflow-x-auto hide-scrollbar p-1" id="filter-tabs">' +
      items
        .map(function (it) {
          return (
            '<button type="button" class="' +
            filterBtnClass(it.id, state.filtre === it.id) +
            '" data-filter="' +
            it.id +
            '">' +
            it.icon +
            it.label +
            '</button>'
          );
        })
        .join('') +
      '</div>';
    host.querySelectorAll('[data-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filtre = btn.getAttribute('data-filter') || 'tumu';
        renderFilters(el);
        load(el, { force: true });
      });
    });
  }

  function renderKats(el, katlar) {
    var box = el.querySelector('#gmProMsKatList');
    if (!box) return;
    var html =
      '<button type="button" class="gm-pro-ms-kat' +
      (state.katId === 'tumu' ? ' is-active' : '') +
      '" data-kat="tumu">TÜMÜ</button>';
    (katlar || []).forEach(function (k) {
      var id = String(k.id);
      html +=
        '<button type="button" class="gm-pro-ms-kat' +
        (state.katId === id ? ' is-active' : '') +
        '" data-kat="' +
        esc(id) +
        '">' +
        esc((k.kat_adi || 'Kat').toUpperCase()) +
        '</button>';
    });
    box.innerHTML = html;
    box.querySelectorAll('[data-kat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.katId = btn.getAttribute('data-kat') || 'tumu';
        var crumb = el.querySelector('#gmProMsCrumbKat');
        if (crumb) crumb.textContent = state.katId === 'tumu' ? 'TÜM KATLAR' : btn.textContent || '';
        renderKats(el, katlar);
        load(el, { force: true });
      });
    });
  }

  function renderOrders(el, masalar) {
    var list = el.querySelector('#gmProMsOrdersList');
    var countEl = el.querySelector('#gmProMsOrdersCount');
    var metaEl = el.querySelector('#gmProMsOrdersMeta');
    var totalEl = el.querySelector('#gmProMsOrdersTotal');
    var katlar = resolveKatlar(state.data, masalar);
    var open = (masalar || []).filter(function (m) {
      return masaAcikMi(m);
    });
    var sum = 0;
    open.forEach(function (m) {
      sum += Number(m.masa_toplam) || 0;
    });
    if (countEl) countEl.textContent = String(open.length);
    if (metaEl) metaEl.textContent = open.length + ' Adisyon';
    if (totalEl) totalEl.textContent = '₺' + fmtTl(sum);
    if (!list) return;
    if (!open.length) {
      list.innerHTML = '<div class="gm-pro-ms-orders-empty">Açık adisyon yok</div>';
      return;
    }
    list.innerHTML = open
      .map(function (m, i) {
        var t = timeFromOturma(m.oturma_baslangic) || '--:--';
        var dk = dakikaFromOturma(m.oturma_baslangic);
        var sure = dk >= 0 ? oturmaSureMetni(dk) : '';
        var price = '₺' + fmtTl(m.masa_toplam);
        var katAd = katLabelOf(m, katlar);
        var bagli = !!m.bagli;
        var bagliEtiket = String(m.bagli_etiket || '').trim();
        return (
          '<div class="gm-pro-ms-order' +
          (bagli ? ' is-bagli' : '') +
          '" data-masa-id="' +
          esc(m.id) +
          '">' +
          '<div class="gm-pro-ms-order-badge' +
          (bagli ? ' is-bagli' : '') +
          '">' +
          (bagli ? '<i class="fas fa-link" aria-hidden="true"></i>' : esc(String(i + 1))) +
          '</div>' +
          '<div class="gm-pro-ms-order-main">' +
          '<div class="gm-pro-ms-order-top">' +
          '<div class="gm-pro-ms-order-name">' +
          esc(m.masa_adi) +
          '</div>' +
          '<div class="gm-pro-ms-order-price">' +
          esc(price) +
          '</div>' +
          '</div>' +
          (bagli
            ? '<div class="gm-pro-ms-order-bagli" title="' +
              esc(bagliEtiket || 'Bağlı masa') +
              '"><i class="fas fa-link" aria-hidden="true"></i> ' +
              esc(bagliEtiket || 'Bağlı masa') +
              '</div>'
            : '') +
          (katAd ? '<div class="gm-pro-ms-order-kat">' + esc(katAd) + '</div>' : '') +
          '<div class="gm-pro-ms-order-time" title="' +
          esc(t) +
          '"><i class="fas fa-clock" aria-hidden="true"></i><span class="gm-pro-ms-order-time-text">' +
          esc(sure || t) +
          '</span></div>' +
          '</div></div>'
        );
      })
      .join('');
    list.querySelectorAll('[data-masa-id]').forEach(function (row) {
      row.addEventListener('click', function () {
        var mid = Number(row.getAttribute('data-masa-id'));
        var nameEl = row.querySelector('.gm-pro-ms-order-name');
        var mName = (nameEl && nameEl.textContent) || 'Masa';
        showOpenOrderActions(el, mid, mName);
      });
    });
  }

  function unpaidKalemList(adisyon) {
    var out = [];
    ((adisyon && adisyon.kalemler) || []).forEach(function (k) {
      if (!k || k.iade || String(k.durum) === 'odendi') return;
      if (String(k.ekstra_tip || 'normal') !== 'normal') return;
      var adet = k.net_adet != null && k.net_adet !== '' ? Number(k.net_adet) : Number(k.adet) || 0;
      if (adet <= 0.0001) return;
      var fiyat = Number(k.fiyat) || 0;
      var indirim = Number(k.indirim_tutar) || 0;
      var tutar = Math.max(0, fiyat * adet - indirim);
      out.push({
        id: Number(k.id) || 0,
        adet: adet,
        ad: String(k.urun_adi || k.ad || k.nargile_adi || 'Ürün'),
        varyasyon: String(k.varyasyon_ozet || ''),
        tutar: tutar,
      });
    });
    return out;
  }

  function odemeYontemListesi(boot) {
    var list = (boot && Array.isArray(boot.odeme_yontemleri) && boot.odeme_yontemleri.length
      ? boot.odeme_yontemleri
      : null) || [
      { kod: 'nakit', ad: 'Nakit' },
      { kod: 'kredi_karti', ad: 'Kart' },
    ];
    return list.filter(function (y) {
      var kod = String((y && y.kod) || '');
      return kod && kod !== 'gazi_qr' && kod !== 'parcali';
    });
  }

  function showOpenOrderActions(el, masaId, masaAdi) {
    if (!window.Swal) {
      openMasa(masaId);
      return;
    }
    var bagli = masaBagliMi(masaId);
    var html =
      '<div class="gm-ms-oa-actions">' +
      '<button type="button" class="gm-ms-oa-btn gm-ms-oa-btn--primary" data-oa="adisyon">' +
      '<i class="fas fa-receipt"></i><span>Adisyona git</span></button>' +
      (canOdemeAl()
        ? '<button type="button" class="gm-ms-oa-btn gm-ms-oa-btn--pay" data-oa="odeme">' +
          '<i class="fas fa-wallet"></i><span>Ödeme al</span></button>'
        : '') +
      (bagli || !canHesapAktar()
        ? ''
        : '<button type="button" class="gm-ms-oa-btn gm-ms-oa-btn--transfer" data-oa="aktar">' +
          '<i class="fas fa-arrow-right-arrow-left"></i><span>Masa aktar</span></button>') +
      '</div>';
    Swal.fire({
      title: masaAdi,
      html: html,
      showConfirmButton: false,
      showCancelButton: true,
      cancelButtonText: 'Kapat',
      width: 420,
      customClass: { popup: 'gm-ms-oa-popup rounded-[28px]' },
      didOpen: function (popup) {
        popup.querySelectorAll('[data-oa]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var act = btn.getAttribute('data-oa');
            Swal.close();
            if (act === 'adisyon') {
              openMasa(masaId);
              return;
            }
            if (act === 'aktar') {
              startMobileTransfer(el, masaId, masaAdi);
              return;
            }
            if (act === 'odeme') {
              openQuickPayPopup(el, masaId, masaAdi);
            }
          });
        });
      },
    });
  }

  function openQuickPayPopup(el, masaId, masaAdi) {
    if (!canOdemeAl()) {
      if (window.Swal) {
        Swal.fire('Yetki yok', 'Ödeme almayı yalnızca kasiyer ve yönetici yapabilir.', 'warning');
      } else {
        toast('Ödeme alma yetkiniz yok', 'warning');
      }
      return;
    }
    if (!window.Swal) {
      openMasa(masaId);
      return;
    }
    Swal.fire({
      title: 'Adisyon yükleniyor…',
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      didOpen: function () {
        Swal.showLoading();
      },
    });
    Promise.all([
      api().postForm('/islem/siparis-islem.php', { islem: 'listele', masa_id: masaId }),
      api()
        .fetchBootstrap({ allowStale: true })
        .catch(function () {
          return {};
        }),
    ])
      .then(function (pair) {
        if (state.destroyed) return;
        var adisyon = pair[0] || {};
        var boot = pair[1] || {};
        if (boot.okc_connection_type != null) {
          window.GM_OKC_CONNECTION_TYPE = String(boot.okc_connection_type || '');
        }
        if (boot.okc_marka != null) {
          window.GM_OKC_MARKA = String(boot.okc_marka || '').toLowerCase();
          window.GM_OKC_BRAND = window.GM_OKC_MARKA;
        }
        if (adisyon && adisyon.durum === 'hata') {
          Swal.fire('Hata', String(adisyon.mesaj || 'Adisyon alınamadı'), 'error');
          return;
        }
        var kalan = Number(adisyon.kalan_tutar != null ? adisyon.kalan_tutar : adisyon.toplam) || 0;
        var kalemler = unpaidKalemList(adisyon);
        if (kalan <= 0.009 && !kalemler.length) {
          Swal.fire({
            title: 'Ödenecek tutar yok',
            text: 'Hesap zaten ₺0. Adisyon kapatılsın mı?',
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'Evet, kapat',
            cancelButtonText: 'Vazgeç',
            confirmButtonColor: '#10b981',
          }).then(function (r) {
            if (!r.isConfirmed) return;
            quickPayKapat(el, masaId, 'nakit');
          });
          return;
        }
        renderQuickPaySwal(el, masaId, masaAdi, adisyon, kalemler, kalan, odemeYontemListesi(boot));
      })
      .catch(function (err) {
        Swal.fire('Hata', (err && err.message) || 'Adisyon yüklenemedi', 'error');
      });
  }

  function renderQuickPaySwal(el, masaId, masaAdi, adisyon, kalemler, kalan, yontemler) {
    var tipDefault = (yontemler[0] && yontemler[0].kod) || 'nakit';
    var tipBtns = yontemler
      .map(function (y, i) {
        return (
          '<button type="button" class="gm-ms-qp-tip' +
          (i === 0 ? ' is-active' : '') +
          '" data-tip="' +
          esc(y.kod) +
          '">' +
          esc(String(y.ad || y.kod).toUpperCase()) +
          '</button>'
        );
      })
      .join('');
    var rows =
      kalemler.length > 0
        ? kalemler
            .map(function (k) {
              return (
                '<label class="gm-ms-qp-row">' +
                '<input type="checkbox" class="gm-ms-qp-check" data-id="' +
                esc(k.id) +
                '" data-adet="' +
                esc(k.adet) +
                '" data-tutar="' +
                esc(k.tutar) +
                '" checked>' +
                '<span class="gm-ms-qp-row-main">' +
                '<span class="gm-ms-qp-row-name">' +
                esc(k.ad) +
                (k.varyasyon ? ' <small>' + esc(k.varyasyon) + '</small>' : '') +
                '</span>' +
                '<span class="gm-ms-qp-row-meta">×' +
                esc(String(k.adet)) +
                '</span></span>' +
                '<span class="gm-ms-qp-row-price">₺' +
                esc(fmtTl(k.tutar)) +
                '</span></label>'
              );
            })
            .join('')
        : '<div class="gm-ms-qp-empty">Ürün kalemi yok — kalan tutarın tamamı ödenecek.</div>';

    Swal.fire({
      title: masaAdi + ' — Ödeme',
      width: 520,
      html:
        '<div class="gm-ms-qp">' +
        '<div class="gm-ms-qp-summary">Kalan: <strong>₺' +
        esc(fmtTl(kalan)) +
        '</strong></div>' +
        '<div class="gm-ms-qp-toolbar">' +
        '<button type="button" class="gm-ms-qp-link" id="gmMsQpAll">Tümünü seç</button>' +
        '<button type="button" class="gm-ms-qp-link" id="gmMsQpNone">Seçimi kaldır</button>' +
        '</div>' +
        '<div class="gm-ms-qp-list">' +
        rows +
        '</div>' +
        '<div class="gm-ms-qp-selected">Seçili: <strong id="gmMsQpSel">₺' +
        esc(fmtTl(kalan)) +
        '</strong></div>' +
        '<div class="gm-ms-qp-tips">' +
        tipBtns +
        '</div>' +
        '<input type="hidden" id="gmMsQpTip" value="' +
        esc(tipDefault) +
        '">' +
        '</div>',
      showCancelButton: true,
      confirmButtonText: 'Ödeme al',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#059669',
      customClass: { popup: 'gm-ms-qp-popup rounded-[28px]' },
      didOpen: function (popup) {
        function selectedSum() {
          var sum = 0;
          var n = 0;
          var checks = popup.querySelectorAll('.gm-ms-qp-check');
          if (!checks.length) return kalan;
          checks.forEach(function (c) {
            if (!c.checked) return;
            sum += Number(c.getAttribute('data-tutar')) || 0;
            n += 1;
          });
          return n ? sum : 0;
        }
        function refreshSel() {
          var elSel = popup.querySelector('#gmMsQpSel');
          if (elSel) elSel.textContent = '₺' + fmtTl(selectedSum());
        }
        popup.querySelectorAll('.gm-ms-qp-check').forEach(function (c) {
          c.addEventListener('change', refreshSel);
        });
        var allBtn = popup.querySelector('#gmMsQpAll');
        var noneBtn = popup.querySelector('#gmMsQpNone');
        if (allBtn) {
          allBtn.addEventListener('click', function () {
            popup.querySelectorAll('.gm-ms-qp-check').forEach(function (c) {
              c.checked = true;
            });
            refreshSel();
          });
        }
        if (noneBtn) {
          noneBtn.addEventListener('click', function () {
            popup.querySelectorAll('.gm-ms-qp-check').forEach(function (c) {
              c.checked = false;
            });
            refreshSel();
          });
        }
        popup.querySelectorAll('.gm-ms-qp-tip').forEach(function (btn) {
          btn.addEventListener('click', function () {
            popup.querySelectorAll('.gm-ms-qp-tip').forEach(function (b) {
              b.classList.remove('is-active');
            });
            btn.classList.add('is-active');
            var tipEl = popup.querySelector('#gmMsQpTip');
            if (tipEl) tipEl.value = btn.getAttribute('data-tip') || 'nakit';
          });
        });
        refreshSel();
      },
      preConfirm: function () {
        var tipEl = document.getElementById('gmMsQpTip');
        var tip = (tipEl && tipEl.value) || tipDefault;
        var checks = document.querySelectorAll('.gm-ms-qp-check');
        var selected = [];
        checks.forEach(function (c) {
          if (!c.checked) return;
          selected.push({
            id: Number(c.getAttribute('data-id')),
            adet: Number(c.getAttribute('data-adet')) || 1,
          });
        });
        if (checks.length && !selected.length) {
          Swal.showValidationMessage('En az bir ürün seçin');
          return false;
        }
        var allSelected = checks.length > 0 && selected.length === checks.length;
        var mode = !checks.length || allSelected ? 'tumu' : 'secili';
        return { tip: tip, mode: mode, kalemler: selected };
      },
    }).then(function (r) {
      if (!r.isConfirmed || !r.value) return;
      submitQuickPay(el, masaId, r.value.tip, r.value.mode, r.value.kalemler);
    });
  }

  function submitQuickPay(el, masaId, tip, mode, kalemler) {
    var payload = {
      islem: 'odeme_al',
      masa_id: masaId,
      odeme_tipi: tip || 'nakit',
      odeme_modu: mode || 'tumu',
    };
    if (mode === 'secili') {
      payload.kalemler = JSON.stringify(kalemler || []);
    }
    if (api().ensureClientOpId) api().ensureClientOpId(payload);
    if (quickPayPavoRestKullanMi()) {
      payload.okc_yerel_direkt = 1;
    }
    Swal.fire({
      title: tip === 'nakit' ? 'Nakit ödeme' : tip === 'kredi_karti' ? 'Kart ödeme' : 'Ödeme',
      html:
        '<div style="font-size:13px;font-weight:600;color:#475569;line-height:1.45">' +
        (quickPayPavoVarMi()
          ? quickPayOkcEtiket() + ' cihazına gönderiliyor, yanıt bekleniyor…'
          : 'Ödeme işleniyor…') +
        '</div>',
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      didOpen: function () {
        if (Swal.showLoading) Swal.showLoading();
      },
    });
    api()
      .postForm('/islem/siparis-islem.php', payload)
      .then(function (res) {
        handleQuickOdemeResp(el, masaId, tip, payload, res);
      })
      .catch(function (err) {
        Swal.fire('Hata', (err && err.message) || 'Ödeme alınamadı', 'error');
      });
  }

  function quickPayOkcEtiket() {
    var m = String(window.GM_OKC_MARKA || window.GM_OKC_BRAND || '')
      .toLowerCase()
      .trim();
    if (m === 'beko') return 'Beko';
    if (m === 'pavo') return 'Pavo';
    if (m === 'hugin') return 'Hugin';
    if (m === 'pax') return 'PAX';
    if (m === 'inpos' || m === 'paygo') return 'InPOS';
    if (m) return m.charAt(0).toUpperCase() + m.slice(1);
    return 'OKC';
  }

  function quickPayPavoVarMi() {
    return !!(
      window.GmHost &&
      window.GmHost.isHost &&
      typeof window.GmHost.pavoSale === 'function'
    );
  }

  function quickPayCihazCloudMu(cihaz) {
    var ct = String(
      (cihaz && (cihaz.connection_type || cihaz.connectionType)) ||
        window.GM_OKC_CONNECTION_TYPE ||
        ''
    )
      .toUpperCase()
      .replace(/[-\s]/g, '_');
    return ct === 'UNICLOUD' || ct === 'UNI_CLOUD' || ct === 'CLOUD';
  }

  function quickPayPavoRestKullanMi(cihaz) {
    var marka = String(
      (cihaz && (cihaz.marka || cihaz.brand)) ||
        window.GM_OKC_MARKA ||
        window.GM_OKC_BRAND ||
        ''
    )
      .toLowerCase()
      .trim();
    if (marka === 'beko') return false;
    if (quickPayCihazCloudMu(cihaz)) return false;
    return quickPayPavoVarMi();
  }

  function quickPaySleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function quickPaySlipYaziyorMu(saleRes) {
    var msg = '';
    if (saleRes) {
      msg = String(
        saleRes.error ||
          (saleRes.sonuc &&
            (saleRes.sonuc.error ||
              saleRes.sonuc.card_payment_message ||
              saleRes.sonuc.mesaj ||
              saleRes.sonuc.Message)) ||
          ''
      );
    }
    return (
      /\b90\b/.test(msg) ||
      /receiptPrintingProcess/i.test(msg) ||
      /slip yazma/i.test(msg) ||
      /yazma işlemi devam/i.test(msg) ||
      /yazma islemi devam/i.test(msg)
    );
  }

  function quickPayPavoSaleRetry(args, tries) {
    tries = tries || 0;
    var fis = args && args.fis ? args.fis : null;
    var isCard =
      !!fis &&
      (fis.force_card === true ||
        fis.force_card === 1 ||
        fis.force_card === '1' ||
        String(fis.payment_type || '').toUpperCase() === 'CARD');
    return window.GmHost.pavoSale(args).then(function (saleRes) {
      if (saleRes && saleRes.ok) return saleRes;
      if (!quickPaySlipYaziyorMu(saleRes) || tries >= (isCard ? 6 : 10)) return saleRes;
      try {
        var htmlEl = Swal.getHtmlContainer && Swal.getHtmlContainer();
        if (htmlEl) {
          htmlEl.innerHTML =
            '<div style="font-size:13px;font-weight:600;color:#475569;line-height:1.45">' +
            'POS fiş basıyor, bitince ödeme tekrar gönderiliyor… (' +
            (tries + 1) +
            '/' +
            (isCard ? '6' : '10') +
            ')</div>';
        }
      } catch (eUi) {}
      return quickPaySleep(Math.min(10000, 2000 + tries * 800)).then(function () {
        return quickPayPavoSaleRetry(args, tries + 1);
      });
    });
  }

  function quickPayFinishSuccess(el, masaId, tip, odeme) {
    var kalan = Number(odeme && odeme.kalan_tutar);
    var kapanabilir = !!(odeme && odeme.kapanabilir);
    if (!kapanabilir && odeme && odeme.kalan_tutar != null && !isNaN(kalan)) {
      kapanabilir = kalan <= 0.009;
    }
    var msg =
      'Ödeme alındı' +
      (odeme && odeme.odenen_tutar != null ? ': ₺' + fmtTl(odeme.odenen_tutar) : '');
    if (kapanabilir) {
      return quickPayKapat(el, masaId, tip || 'nakit').then(function () {
        toast(msg + ' — hesap kapatıldı', 'success');
      });
    }
    Swal.close();
    toast(msg, 'success');
    load(el, { silent: true, force: true });
  }

  function handleQuickOdemeResp(el, masaId, tip, payload, odeme) {
    if (!odeme) {
      Swal.fire('Hata', 'Ödeme cevabı alınamadı.', 'error');
      return;
    }

    if (odeme.durum === 'okc_yerel') {
      var bekoMarka =
        String(
          (odeme.marka || window.GM_OKC_MARKA || window.GM_OKC_BRAND || '')
        )
          .toLowerCase()
          .trim() === 'beko';
      // Beko: panel WIRE stub ile yerel Hub'a gitme — yaml Cloud cihaz ile yerel Token satisi
      if (bekoMarka) {
        var runBekoLocal = function (cihazForSale) {
          Swal.fire({
            title: quickPayOkcEtiket(),
            html:
              '<div style="font-size:13px;font-weight:600;color:#475569;line-height:1.45">' +
              esc(odeme.mesaj || 'POS cihazına gönderiliyor…') +
              '</div>',
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: function () {
              if (Swal.showLoading) Swal.showLoading();
            },
          });
          if (!quickPayPavoVarMi()) {
            Swal.fire(
              'Hata',
              'Yerel ' + quickPayOkcEtiket() + ' satışı yalnızca Gazi Menü programında çalışır.',
              'error'
            );
            return;
          }
          quickPayPavoSaleRetry({
            fis: odeme.fis,
            cihaz: cihazForSale || odeme.cihaz,
            marka: 'beko',
          })
            .then(function (saleRes) {
              var nextPayload = Object.assign({}, payload, {
                okc_yerel_direkt: 1,
                okc_yerel_tamam: 1,
                okc_yerel_sonuc: JSON.stringify(
                  (saleRes && saleRes.sonuc) || {
                    error: (saleRes && saleRes.error) || 'Beko satışı başarısız',
                    phase: 'basarisiz',
                  }
                ),
                okc_yerel_fis: JSON.stringify(odeme.fis || {}),
              });
              if (odeme.parcali_okc_asama) {
                nextPayload.parcali_okc_asama = odeme.parcali_okc_asama;
              }
              if (odeme.bekleyen_kuyruk_id) {
                nextPayload.okc_bekleyen_kuyruk_id = odeme.bekleyen_kuyruk_id;
              }
              if (!saleRes || !saleRes.ok) {
                nextPayload.okc_yerel_sonuc = JSON.stringify(
                  (saleRes && saleRes.sonuc) || {
                    error: (saleRes && saleRes.error) || 'Beko ödemesi iptal edildi.',
                    phase: 'iptal',
                  }
                );
              }
              return api()
                .postForm('/islem/siparis-islem.php', nextPayload)
                .then(function (resp) {
                  handleQuickOdemeResp(el, masaId, tip, nextPayload, resp);
                });
            })
            .catch(function (err) {
              Swal.fire(
                'Hata',
                (err && err.message) || quickPayOkcEtiket() + ' yerel satışı başarısız.',
                'error'
              );
            });
        };
        if (window.GmHost && typeof window.GmHost.getOkcCihaz === 'function') {
          window.GmHost.getOkcCihaz({ localOnly: true })
            .then(function (r) {
              var localC = r && r.cihaz ? r.cihaz : null;
              if (localC && (localC.client_id || localC.cloud_client_id || /CLOUD|TOKEN|KABLOSUZ/i.test(String(localC.connection_type || '')))) {
                runBekoLocal(
                  Object.assign({}, localC, { connection_type: 'TOKEN_CLOUD', marka: 'beko' })
                );
              } else {
                runBekoLocal(Object.assign({}, localC || odeme.cihaz || {}, { marka: 'beko' }));
              }
            })
            .catch(function () {
              runBekoLocal(Object.assign({}, odeme.cihaz || {}, { marka: 'beko' }));
            });
        } else {
          runBekoLocal(Object.assign({}, odeme.cihaz || {}, { marka: 'beko' }));
        }
        return;
      }
      if (quickPayCihazCloudMu(odeme.cihaz)) {
        api()
          .postForm(
            '/islem/siparis-islem.php',
            Object.assign({}, payload, { _forceOnline: 1 })
          )
          .then(function (resp) {
            handleQuickOdemeResp(el, masaId, tip, payload, resp);
          })
          .catch(function (err) {
            Swal.fire('Hata', (err && err.message) || 'Ödeme alınamadı', 'error');
          });
        return;
      }
      Swal.fire({
        title: quickPayOkcEtiket(),
        html:
          '<div style="font-size:13px;font-weight:600;color:#475569;line-height:1.45">' +
          esc(odeme.mesaj || 'POS cihazına gönderiliyor…') +
          '</div>',
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: function () {
          if (Swal.showLoading) Swal.showLoading();
        },
      });
      if (!quickPayPavoVarMi()) {
        Swal.fire(
          'Hata',
          'Yerel ' + quickPayOkcEtiket() + ' satışı yalnızca Gazi Menü programında çalışır.',
          'error'
        );
        return;
      }
      quickPayPavoSaleRetry({
        fis: odeme.fis,
        cihaz: odeme.cihaz,
        marka: odeme.marka || 'pavo',
      })
        .then(function (saleRes) {
          var nextPayload = Object.assign({}, payload, {
            okc_yerel_direkt: 1,
            okc_yerel_tamam: 1,
            okc_yerel_sonuc: JSON.stringify(
              (saleRes && saleRes.sonuc) || {
                error: (saleRes && saleRes.error) || 'Pavo satışı başarısız',
                phase: 'basarisiz',
              }
            ),
            okc_yerel_fis: JSON.stringify(odeme.fis || {}),
          });
          if (odeme.parcali_okc_asama) {
            nextPayload.parcali_okc_asama = odeme.parcali_okc_asama;
          }
          if (!saleRes || !saleRes.ok) {
            nextPayload.okc_yerel_sonuc = JSON.stringify(
              (saleRes && saleRes.sonuc) || {
                error: (saleRes && saleRes.error) || 'Pavo ödemesi iptal edildi.',
                phase: 'iptal',
              }
            );
          }
          return api()
            .postForm('/islem/siparis-islem.php', nextPayload)
            .then(function (resp) {
              handleQuickOdemeResp(el, masaId, tip, nextPayload, resp);
            });
        })
        .catch(function (err) {
          Swal.fire('Hata', (err && err.message) || quickPayOkcEtiket() + ' yerel satışı başarısız.', 'error');
        });
      return;
    }

    if (odeme.durum === 'okc_pairing') {
      var pairCode = String(odeme.pairing_code || '').trim();
      if (!pairCode) {
        var msgPair = String(odeme.mesaj || odeme.message || '');
        var mPair = msgPair.match(/(?:eslesme|eşleşme) kodunu girin(?:iz)?:\s*(\S+)/i);
        if (mPair) pairCode = String(mPair[1] || '').trim();
      }
      var pairHtml =
        '<div style="font-size:12px;color:#64748b;margin-bottom:10px">' +
        quickPayOkcEtiket() +
        ' cihazında bu kodu onaylayın.</div>';
      if (pairCode) {
        pairHtml +=
          '<div style="font-size:40px;font-weight:800;letter-spacing:8px;color:#0f172a;margin:14px 0 6px">' +
          esc(pairCode) +
          '</div>';
      }
      pairHtml +=
        '<div style="font-size:12px;color:#94a3b8;margin-top:8px">Onay bekleniyor…</div>';
      var pairAbort = false;
      Swal.fire({
        icon: 'question',
        title: 'Eşleşme kodunu giriniz',
        html: pairHtml,
        allowOutsideClick: false,
        allowEscapeKey: true,
        showConfirmButton: false,
        showCancelButton: true,
        cancelButtonText: 'Vazgeç',
        didOpen: function () {
          if (Swal.showLoading) Swal.showLoading();
        },
      }).then(function (r) {
        if (r && r.dismiss === Swal.DismissReason.cancel) pairAbort = true;
      });
      var pairTries = 0;
      var pollPair = function () {
        if (state.destroyed || pairAbort) return;
        pairTries++;
        api()
          .postForm('/islem/okc-pavo-islem.php', { islem: 'pavo_pairing_durum' })
          .then(function (resp) {
            var st = String((resp && (resp.status || resp.durum)) || '');
            if (st === 'success' || st === 'ok' || (resp && resp.ok === true)) {
              Swal.fire({
                title: 'Ödeme',
                html:
                  '<div style="font-size:13px;font-weight:600;color:#475569">' +
                  quickPayOkcEtiket() +
                  ' işlemi devam ediyor…</div>',
                allowOutsideClick: false,
                allowEscapeKey: false,
                showConfirmButton: false,
                didOpen: function () {
                  if (Swal.showLoading) Swal.showLoading();
                },
              });
              return api()
                .postForm('/islem/siparis-islem.php', payload)
                .then(function (resp2) {
                  handleQuickOdemeResp(el, masaId, tip, payload, resp2);
                });
            }
            if (st === 'rejected' || st === 'cancelled' || (resp && resp.rejected === true)) {
              Swal.fire(
                'Eşleştirme bitti',
                (resp && (resp.message || resp.mesaj)) || 'Eşleştirme reddedildi.',
                'info'
              );
              return;
            }
            if (pairTries < 90) {
              setTimeout(pollPair, 1200);
              return;
            }
            Swal.fire('Hata', 'Eşleştirme durumu alınamadı.', 'error');
          })
          .catch(function () {
            if (pairTries < 90) setTimeout(pollPair, 1200);
          });
      };
      setTimeout(pollPair, 800);
      return;
    }

    if (odeme.durum === 'okc_bekle') {
      var kuyrukId = Number(odeme.kuyruk_id || 0) || 0;
      var pollAborted = false;
      Swal.fire({
        title: quickPayOkcEtiket() + ' / OKC',
        html:
          '<div style="font-size:13px;font-weight:600;color:#475569;line-height:1.45">' +
          esc(odeme.mesaj || 'Cihazda işlemi tamamlayın…') +
          '</div>',
        allowOutsideClick: false,
        allowEscapeKey: true,
        showConfirmButton: false,
        showCancelButton: true,
        cancelButtonText: 'Vazgeç',
        didOpen: function () {
          if (Swal.showLoading) Swal.showLoading();
        },
      }).then(function (r) {
        if (!(r && r.dismiss === Swal.DismissReason.cancel)) return;
        pollAborted = true;
        if (kuyrukId > 0) {
          api()
            .postForm('/islem/okc-pavo-islem.php', {
              islem: 'okc_kuyruk_vazgec',
              kuyruk_id: kuyrukId,
            })
            .catch(function () {});
        }
        Swal.fire('Ödeme iptal', 'Bekleyen ' + quickPayOkcEtiket() + ' işlemi iptal edildi.', 'info');
      });
      var tries = 0;
      var poll = function () {
        if (state.destroyed || pollAborted) return;
        tries++;
        var nextPayload = Object.assign({}, payload, { okc_kuyruk_id: kuyrukId });
        if (odeme.parcali_okc_asama) {
          nextPayload.parcali_okc_asama = odeme.parcali_okc_asama;
        }
        api()
          .postForm('/islem/siparis-islem.php', nextPayload)
          .then(function (resp) {
            if (pollAborted) return;
            if (resp && resp.durum === 'okc_bekle') {
              kuyrukId = Number(resp.kuyruk_id || kuyrukId) || kuyrukId;
              if (resp.parcali_okc_asama) odeme.parcali_okc_asama = resp.parcali_okc_asama;
              var bekleMesaj = String(resp.mesaj || 'Cihazda işlemi tamamlayın…');
              if (/iptal|vazgec|vazgeç|abandon/i.test(bekleMesaj)) {
                Swal.fire('Ödeme iptal', bekleMesaj, 'info');
                return;
              }
              try {
                var htmlEl = Swal.getHtmlContainer && Swal.getHtmlContainer();
                if (htmlEl) {
                  htmlEl.innerHTML =
                    '<div style="font-size:13px;font-weight:600;color:#475569;line-height:1.45">' +
                    esc(bekleMesaj) +
                    '</div>';
                }
              } catch (_) {}
              if (tries < 120) {
                setTimeout(poll, 1200);
                return;
              }
              Swal.fire(quickPayOkcEtiket(), 'Cihaz yanıt vermedi. Tekrar deneyin.', 'warning');
              return;
            }
            handleQuickOdemeResp(el, masaId, tip, nextPayload, resp);
          })
          .catch(function () {
            if (pollAborted) return;
            if (tries < 120) setTimeout(poll, 1500);
            else Swal.fire('Hata', 'Ödeme durumu belirsiz', 'error');
          });
      };
      setTimeout(poll, 800);
      return;
    }

    if (odeme.durum === 'hata' || odeme.ok === false) {
      Swal.fire('Hata', odeme.mesaj || odeme.error || 'Ödeme alınamadı', 'error');
      return;
    }
    if (odeme.durum !== 'tamam' && !textOk(odeme)) {
      Swal.fire('Hata', textRaw(odeme) || 'Ödeme alınamadı', 'error');
      return;
    }
    quickPayFinishSuccess(el, masaId, tip, odeme);
  }

  function quickPayKapat(el, masaId, tip) {
    return api()
      .postForm('/islem/siparis-islem.php', {
        islem: 'kapat',
        masa_id: masaId,
        odeme_yontemi: tip || 'nakit',
      })
      .then(function (res) {
        if (res && res.durum === 'hata') {
          throw new Error(res.mesaj || 'Kapatılamadı');
        }
        if (api().markBoardLocalClear) api().markBoardLocalClear(masaId);
        Swal.close();
        load(el, { silent: true, force: true });
        return res;
      })
      .catch(function (err) {
        Swal.fire('Uyarı', (err && err.message) || 'Ödeme alındı ama hesap kapatılamadı', 'warning');
        load(el, { silent: true, force: true });
      });
  }

  function syncReserveBar(el) {
    var bar = el.querySelector('#gmProMsReserveBar');
    var host = el.querySelector('#gmProMsReserveActionsHost');
    var grid = el.querySelector('#drag-container');
    if (!bar || !host) return;
    if (!state.reserveMode) {
      bar.hidden = true;
      if (grid) grid.classList.remove('reserve-mode');
      return;
    }
    bar.hidden = false;
    if (grid) grid.classList.add('reserve-mode');
    var n = Object.keys(state.selectedReserve).filter(function (k) {
      return state.selectedReserve[k];
    }).length;
    host.innerHTML =
      '<div id="bulkReserveActions" class="flex flex-wrap gap-2">' +
      '<button type="button" class="masa-toolbar-btn bg-orange-500 text-white shadow-lg hover:bg-orange-600" id="gmProMsReserveSave"' +
      (n ? '' : ' disabled') +
      '>REZERVE ET (<span id="selectedCount">' +
      n +
      '</span>)</button>' +
      '<button type="button" class="masa-toolbar-btn bg-red-500 text-white shadow-lg hover:bg-red-600" id="gmProMsReserveCancel">İPTAL ET</button>' +
      '</div>';
    var save = el.querySelector('#gmProMsReserveSave');
    if (save) save.addEventListener('click', function () { saveBulkReserve(el); });
    var cancel = el.querySelector('#gmProMsReserveCancel');
    if (cancel) cancel.addEventListener('click', function () { cancelBulkReserve(el); });
    var rezBtn = el.querySelector('#gmProMsRezerveBtn');
    if (rezBtn) rezBtn.classList.toggle('is-reserve-on', state.reserveMode);
  }

  function selectedLinkIds() {
    return Object.keys(state.selectedLink)
      .filter(function (k) {
        return state.selectedLink[k];
      })
      .map(function (k) {
        return Number(k);
      })
      .filter(function (id) {
        return id > 0;
      });
  }

  function syncLinkChrome(el) {
    var btn = el.querySelector('#gmProMsLinkBtn');
    if (!btn) return;
    var can = izin('masa_bagla');
    btn.hidden = !can;
    btn.classList.toggle('is-link-on', !!state.linkMode);
  }

  function syncLinkBar(el) {
    var bar = el.querySelector('#gmProMsLinkBar');
    var host = el.querySelector('#gmProMsLinkActionsHost');
    var grid = el.querySelector('#drag-container');
    syncLinkChrome(el);
    if (!bar || !host) return;
    if (!state.linkMode) {
      bar.hidden = true;
      if (grid) grid.classList.remove('link-mode');
      return;
    }
    bar.hidden = false;
    if (grid) grid.classList.add('link-mode');
    var ids = selectedLinkIds();
    var n = ids.length;
    var bagliN = ids.filter(function (id) {
      return masaBagliMi(id);
    }).length;
    host.innerHTML =
      '<div class="gm-pro-ms-link-actions">' +
      '<button type="button" class="gm-pro-ms-link-action gm-pro-ms-link-action--bind" id="gmProMsLinkSave"' +
      (n >= 2 ? '' : ' disabled') +
      '>BAĞLA (<span id="selectedLinkCount">' +
      n +
      '</span>)</button>' +
      '<button type="button" class="gm-pro-ms-link-action gm-pro-ms-link-action--unbind" id="gmProMsLinkUnbind"' +
      (bagliN ? '' : ' disabled') +
      '>BAĞI ÇÖZ</button>' +
      '</div>';
    var save = el.querySelector('#gmProMsLinkSave');
    if (save) save.addEventListener('click', function () { saveBulkLink(el); });
    var unbind = el.querySelector('#gmProMsLinkUnbind');
    if (unbind) unbind.addEventListener('click', function () { unlinkSelectedTables(el); });
  }

  function toggleLinkMode(el, on) {
    if (!izin('masa_bagla')) {
      toast('Masa bağlama yetkiniz yok', 'warning');
      return;
    }
    if (on) {
      if (state.editMode) toggleEditMode(el, false);
      if (state.reserveMode) toggleReserveMode(el, false);
      if (state.mobileTransfer) {
        state.mobileTransfer = false;
        state.transferSourceId = 0;
        document.body.classList.remove('gm-pro-ms-transfer-mode');
      }
    }
    state.linkMode = !!on;
    state.selectedLink = {};
    syncLinkBar(el);
    renderMasalar(el, (state.data && state.data.masalar) || []);
  }

  function saveBulkLink(el) {
    var ids = selectedLinkIds();
    if (ids.length < 2) {
      toast('En az iki masa seçin', 'warning');
      return;
    }
    var doSave = function () {
      var names = [];
      ((state.data && state.data.masalar) || []).forEach(function (m) {
        if (ids.indexOf(Number(m.id)) >= 0) names.push(String(m.masa_adi || m.id));
      });
      var etiket = names.length ? names.join(' + ') : 'Bağlı';
      runMasaOp(el, { islem: 'masa_bagla', masalar: ids }, {
        okMsg: 'Masalar bağlandı',
        queuedMsg: 'Bağlama yerelde uygulandı — internet gelince aktarılacak',
        afterOk: function () {
          toggleLinkMode(el, false);
        },
        onFailMsg: function (raw) {
          return raw || 'Masalar bağlanamadı';
        },
        optimistic: function () {
          patchMasalarLocal(el, function (rows) {
            rows.forEach(function (m) {
              if (ids.indexOf(Number(m.id)) < 0) return;
              m.bagli = 1;
              m.bagli_etiket = etiket;
            });
          });
        },
      });
    };
    if (window.Swal) {
      Swal.fire({
        title: 'Masaları Bağla',
        html:
          '<div class="text-sm font-medium text-slate-600">Seçili <b>' +
          ids.length +
          '</b> masa tek adisyonda yönetilecek.</div>',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Bağla',
        confirmButtonColor: '#7c3aed',
        cancelButtonText: 'Vazgeç',
        customClass: { popup: 'rounded-[24px]' },
      }).then(function (result) {
        if (result && result.isConfirmed) doSave();
      });
      return;
    }
    doSave();
  }

  function unlinkSelectedTables(el) {
    var ids = selectedLinkIds().filter(function (id) {
      return masaBagliMi(id);
    });
    if (!ids.length) {
      toast('Seçili masalardan hiçbiri bağlı değil', 'warning');
      return;
    }
    // Bir masa bağı çözmek tüm grubu kapatır — her id için tekrar istek atma
    var masaId = ids[0];
    var doUnlink = function () {
      runMasaOp(
        el,
        {
          islem: 'masa_baglanti_kaldir',
          masa_id: masaId,
          bol: 1,
        },
        {
          okMsg: 'Bağlantı kaldırıldı',
          queuedMsg: 'Bağı çözme yerelde — internet gelince aktarılacak',
          afterOk: function () {
            toggleLinkMode(el, false);
          },
          onFailMsg: function (raw) {
            return raw || 'Bağlantı kaldırılamadı';
          },
          optimistic: function () {
            // Aynı gruptaki tüm bağlıları çöz (UI)
            var etiket = '';
            ((state.data && state.data.masalar) || []).forEach(function (m) {
              if (Number(m.id) === Number(masaId)) etiket = String(m.bagli_etiket || '');
            });
            patchMasalarLocal(el, function (rows) {
              rows.forEach(function (m) {
                if (!m.bagli) return;
                if (
                  Number(m.id) === Number(masaId) ||
                  (etiket && String(m.bagli_etiket || '') === etiket)
                ) {
                  m.bagli = 0;
                  m.bagli_etiket = '';
                }
              });
            });
          },
        }
      );
    };
    if (window.Swal) {
      Swal.fire({
        title: 'Bağı Çöz',
        text: 'Masalar ayrılacak; açık siparişler kendi masalarında kalır.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Bağı Çöz',
        confirmButtonColor: '#475569',
        cancelButtonText: 'Vazgeç',
        customClass: { popup: 'rounded-[24px]' },
      }).then(function (result) {
        if (result && result.isConfirmed) doUnlink();
      });
      return;
    }
    doUnlink();
  }

  function toggleReserveMode(el, on) {
    if (state.editMode) toggleEditMode(el, false);
    if (on && state.linkMode) toggleLinkMode(el, false);
    state.reserveMode = !!on;
    state.selectedReserve = {};
    if (!state.rezervasyonAktif && state.reserveMode) {
      toast('Rezervasyon modülü kapalı', 'warning');
      state.reserveMode = false;
    }
    syncReserveBar(el);
    renderMasalar(el, (state.data && state.data.masalar) || []);
  }

  function syncEditBar(el) {
    var bar = el.querySelector('#gmProMsEditBar');
    var duz = el.querySelector('#gmMsDuzenle');
    if (duz) duz.classList.toggle('is-edit-on', !!state.editMode);
    if (!bar) return;
    bar.hidden = !state.editMode;
  }

  function toggleEditMode(el, on) {
    if (state.reserveMode) toggleReserveMode(el, false);
    if (on && state.linkMode) toggleLinkMode(el, false);
    state.editMode = !!on;
    document.body.classList.toggle('gm-pro-ms-edit-mode', state.editMode);
    var grid = el.querySelector('#drag-container');
    if (grid) grid.classList.toggle('edit-mode', state.editMode);
    syncEditBar(el);
    renderMasalar(el, (state.data && state.data.masalar) || []);
    toast(state.editMode ? 'Düzenleme açık — sürükle veya düzenle/sil' : 'Düzenleme kapandı', 'info');
  }

  function resolveKatlar(data, masalar) {
    var katlar = (data && Array.isArray(data.katlar) ? data.katlar : []).slice();
    if (katlar.length) {
      return katlar.sort(function (a, b) {
        return (Number(a.sira) || 0) - (Number(b.sira) || 0) || (Number(a.id) || 0) - (Number(b.id) || 0);
      });
    }
    var map = {};
    (masalar || []).forEach(function (m) {
      var id = Number(m.kat_id || 0);
      if (id <= 0) return;
      if (!map[id]) {
        map[id] = { id: id, kat_adi: m.kat_adi || 'Kat ' + id, sira: 0 };
      }
    });
    return Object.keys(map)
      .map(function (k) {
        return map[k];
      })
      .sort(function (a, b) {
        return a.id - b.id;
      });
  }

  function katLabelOf(m, katlar) {
    var ad = String((m && m.kat_adi) || '').trim();
    if (ad) return ad;
    var id = Number((m && m.kat_id) || 0);
    var hit = (katlar || []).find(function (k) {
      return Number(k.id) === id;
    });
    return hit ? String(hit.kat_adi || '').trim() : id > 0 ? 'Kat ' + id : '';
  }

  function groupMasalarByKat(masalar, katlar) {
    var order = resolveKatlar({ katlar: katlar }, masalar);
    var byId = {};
    order.forEach(function (k) {
      byId[String(k.id)] = { kat: k, items: [] };
    });
    var other = [];
    (masalar || []).forEach(function (m) {
      var key = String(m.kat_id || 0);
      if (byId[key]) byId[key].items.push(m);
      else other.push(m);
    });
    var sections = [];
    order.forEach(function (k) {
      var block = byId[String(k.id)];
      if (block && block.items.length) sections.push(block);
    });
    if (other.length) {
      sections.push({ kat: { id: 0, kat_adi: 'Diğer' }, items: other });
    }
    return sections;
  }

  function katSectionHeaderHtml(katAdi, count) {
    return (
      '<div class="col-span-full masa-kat-section-header" style="grid-column:1/-1">' +
      '<div class="masa-kat-section-header__line"></div>' +
      '<div class="masa-kat-section-header__pill">' +
      '<i class="fa-solid fa-layer-group"></i>' +
      '<span class="masa-kat-section-header__name">' +
      esc(String(katAdi || 'Kat').toUpperCase()) +
      '</span>' +
      '<small>' +
      esc(String(count)) +
      ' masa</small></div>' +
      '<div class="masa-kat-section-header__line"></div></div>'
    );
  }

  function rezerveNotuOf(m) {
    if (!m) return '';
    return String(
      m.rezerve_notu ||
        m.rezervasyon_notu ||
        m.rezerve_not ||
        m.rezervasyon_not ||
        m.notu ||
        ''
    ).trim();
  }

  function mutfakGonderenOzet(masaId) {
    var boot = null;
    try {
      boot = api() && typeof api().peekBootstrap === 'function' ? api().peekBootstrap() : null;
    } catch (ePeek) {
      boot = null;
    }
    var rows = boot && Array.isArray(boot.siparisler_masa) ? boot.siparisler_masa : [];
    var names = [];
    var seen = {};
    var n = 0;
    rows.forEach(function (r) {
      if (!r || Number(r.masa_id) !== Number(masaId)) return;
      if (String(r.ekstra_tip || 'normal') !== 'normal') return;
      if (String(r.durum || '').toLowerCase() === 'odendi') return;
      if (String(r.mutfak_durum || '').toLowerCase() !== 'gonderildi') return;
      n += 1;
      var ad = String(r.mutfak_personel_isim || '').trim();
      if (!ad || seen[ad]) return;
      seen[ad] = true;
      names.push(ad);
    });
    if (!n) return '';
    if (names.length) return names.join(', ') + ' gönderdi';
    return 'Mutfak gönderdi';
  }

  function masaAcikMi(m) {
    if (!m) return false;
    if (m.bos_adisyon === 1 || m.bos_adisyon === true || m.bos_adisyon === '1') return true;
    if (Math.abs(Number(m.masa_toplam) || 0) > 0.009) return true;
    if ((Number(m.adisyon_adet) || 0) > 0) return true;
    return false;
  }

  function cardHtml(m) {
    var dolu = masaAcikMi(m) ? '1' : '0';
    var rez = m.rezerve ? '1' : '0';
    var bagli = m.bagli ? '1' : '0';
    var bagliEtiket = String(m.bagli_etiket || '').trim();
    var toplam = Number(m.masa_toplam) || 0;
    var sel = !!state.selectedReserve[String(m.id)];
    var selLink = !!state.selectedLink[String(m.id)];
    var oturma = m.oturma_baslangic ? String(m.oturma_baslangic) : '';
    var notu = rezerveNotuOf(m);
    var durumEtiket =
      rez === '1'
        ? notu
          ? notu
          : m.rezerve_odeme_yapildi
            ? 'Ödemeli Rezerve'
            : 'Rezerve'
        : 'Boş';
    var canDrag = !state.reserveMode && !state.mobileTransfer && !state.linkMode;
    var katlar = resolveKatlar(state.data, (state.data && state.data.masalar) || []);
    var katAd = katLabelOf(m, katlar);
    var showKatBadge = state.katId === 'tumu' && katAd;
    var canli = Number(m.canli_muzik) === 1 || m.canli_muzik === true;
    var canliAd = String(m.canli_muzik_adi || 'Etkinlik');
    var html =
      '<div class="masa-card group relative rounded-2xl p-5 transition-all duration-300 hover:shadow-lg cursor-pointer overflow-hidden' +
      (sel ? ' selected-for-reserve' : '') +
      (selLink ? ' selected-for-link' : '') +
      (bagli === '1' ? ' is-bagli' : '') +
      (m._doluAlt ? ' is-dolu-alt' : '') +
      (canli ? ' is-etkinlik' : '') +
      (rez === '1' ? ' is-rezerve' : '') +
      '" draggable="' +
      (canDrag ? 'true' : 'false') +
      '" data-id="' +
      esc(m.id) +
      '" data-name="' +
      esc(m.masa_adi) +
      '" data-kat-id="' +
      esc(m.kat_id) +
      '" data-kat-adi="' +
      esc(katAd) +
      '" data-dolu="' +
      dolu +
      '" data-toplam="' +
      esc(toplam) +
      '" data-adisyon-adet="' +
      esc(m.adisyon_adet || 0) +
      '" data-is-rezerve="' +
      rez +
      '" data-bagli="' +
      bagli +
      '" data-bagli-etiket="' +
      esc(bagliEtiket) +
      '" data-canli-muzik="' +
      (canli ? '1' : '0') +
      '" data-oturma-baslangic="' +
      esc(oturma) +
      '" data-rezerve-notu="' +
      esc(notu) +
      '">';

    if (canli) {
      html +=
        '<div class="masa-etkinlik-badge" title="' +
        esc(canliAd) +
        '"><i class="fa-solid fa-music" aria-hidden="true"></i><span>' +
        esc(canliAd) +
        '</span></div>';
    }

    if (bagli === '1') {
      html +=
        '<div class="masa-bagli-badge" title="' +
        esc(bagliEtiket || 'Bağlı masa') +
        '"><i class="fas fa-link"></i><span>' +
        esc(bagliEtiket ? 'Bağlı · ' + bagliEtiket : 'Bağlı') +
        '</span></div>';
    }

    if (state.editMode && izin('siralama_duzenle')) {
      html +=
        '<div class="edit-overlay"><div class="edit-overlay__handle"><i class="fa-solid fa-grip-vertical text-[9px]"></i> Sürükle</div>' +
        '<div class="edit-overlay__actions">' +
        '<button type="button" class="edit-overlay__btn edit-overlay__btn--edit" data-edit="' +
        esc(m.id) +
        '"><i class="fa-solid fa-pen text-[10px]"></i> Düzenle</button>' +
        '<button type="button" class="edit-overlay__btn edit-overlay__btn--delete" data-sil="' +
        esc(m.id) +
        '"><i class="fa-solid fa-trash-can text-[10px]"></i> Sil</button>' +
        '</div></div>';
    }

    if (izin('rezerve') && !state.editMode) {
      html +=
        '<button type="button" class="rezervasyon-btn absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center transition-all z-20 ' +
        (rez === '1' ? 'bg-orange-500 text-white shadow-md shadow-orange-500/30' : 'bg-slate-50 text-slate-400 hover:bg-orange-50 hover:text-orange-500') +
        '" data-rezerve-btn="' +
        esc(m.id) +
        '" data-is-rez="' +
        rez +
        '" title="' +
        esc(notu || 'Rezervasyon') +
        '"><i class="fa-solid fa-calendar-check text-[13px]"></i></button>';
    }

    if (sel) {
      html += '<div class="selected-badge"><i class="fas fa-check"></i></div>';
    }

    html +=
      '<div class="masa-card-body flex flex-col h-full flex-1 min-h-0 justify-between mt-1 w-full">' +
      '<div class="flex justify-between items-start">' +
      '<div class="flex flex-col flex-1 pr-2">' +
      '<div class="masa-card-meta"><span class="text-xs font-bold uppercase tracking-wider">Masa</span>';
    if (showKatBadge) {
      html +=
        '<div class="masa-card-badges"><span class="masa-kat-badge" title="' +
        esc(katAd) +
        '"><i class="fa-solid fa-layer-group"></i> ' +
        esc(katAd) +
        '</span></div>';
    }
    html +=
      '</div>' +
      (showKatBadge
        ? '<div class="masa-kat-line"><i class="fa-solid fa-layer-group"></i> ' + esc(katAd) + '</div>'
        : '') +
      '<h3 class="text-[17px] font-bold leading-tight whitespace-nowrap tracking-tight">' +
      esc(m.masa_adi) +
      '</h3></div>' +
      '<div class="flex items-center mt-1 mr-10 shrink-0"><div class="h-2.5 w-2.5 rounded-full ' +
      (dolu === '1' ? 'bg-emerald-500' : rez === '1' ? 'bg-orange-500' : 'bg-slate-300') +
      '"></div></div></div>';

    if (dolu === '1') {
      var dk = dakikaFromOturma(oturma);
      var sure = dk >= 0 ? oturmaSureMetni(dk) : '';
      html +=
        '<div class="mt-3"><div class="flex flex-col">' +
        '<span class="text-[11px] font-semibold uppercase">Aktif Sipariş</span>' +
        '<div class="flex items-baseline gap-1 mt-0.5"><span class="text-2xl font-black gm-adisyon-toplam">₺' +
        fmtTl(toplam) +
        '</span></div>' +
        '<div class="flex items-center flex-wrap gap-1.5 mt-2">' +
        '<div class="inline-flex items-center px-2 py-1 rounded-lg w-fit">' +
        '<i class="fa-solid fa-receipt text-[10px] mr-1.5"></i><span class="text-[10px] font-bold">' +
        esc(m.adisyon_adet) +
        ' ÜRÜN</span></div>' +
        (sure
          ? '<div class="masa-oturma-dk inline-flex items-center px-2 py-1 rounded-lg w-fit" data-oturma-live="1" title="Oturma süresi">' +
            '<i class="fa-solid fa-clock text-[10px] mr-1.5"></i><span class="text-[10px] font-bold masa-oturma-dk__text">' +
            esc(sure) +
            '</span></div>'
          : '') +
        (function () {
          var mf = mutfakGonderenOzet(m.id);
          if (!mf) return '';
          return (
            '<div class="inline-flex items-center px-2 py-1 rounded-lg w-fit bg-emerald-50 text-emerald-700" title="Mutfak">' +
            '<i class="fa-solid fa-kitchen-set text-[10px] mr-1.5"></i><span class="text-[10px] font-bold">' +
            esc(mf) +
            '</span></div>'
          );
        })() +
        '</div>' +
        (rez === '1' && notu
          ? '<div class="masa-rezerve-not masa-rezerve-not--inline" title="' +
            esc(notu) +
            '">' +
            esc(notu) +
            '</div>'
          : '') +
        '</div></div>';
    } else {
      html +=
        '<div class="mt-3"><div class="flex flex-col">' +
        '<span class="text-[11px] font-semibold uppercase">Durum</span>' +
        '<span class="text-lg font-bold mt-0.5' +
        (rez === '1' && notu ? ' masa-rezerve-status' : '') +
        '" title="' +
        esc(bagli === '1' ? 'Bağlı' : durumEtiket) +
        '">' +
        esc(bagli === '1' ? 'Bağlı' : durumEtiket) +
        '</span></div></div>';
    }
    html +=
      '</div><div class="absolute bottom-2 left-1/2 -translate-x-1/2 w-12 h-1 rounded-full opacity-50 bg-slate-200"></div></div>';
    return html;
  }

  function clearDragVisuals(grid) {
    if (!grid) return;
    grid.querySelectorAll('.masa-card').forEach(function (c) {
      c.classList.remove('dragging', 'drag-over', 'is-dragging');
    });
  }

  function masaCardContentKey(m) {
    var oturma = String((m && m.oturma_baslangic) || '')
      .replace('T', ' ')
      .slice(0, 16);
    return [
      Number((m && m.adisyon_adet) || 0),
      Number((m && m.masa_toplam) || 0).toFixed(2),
      m && (m.rezerve || m.is_rezerve) ? 1 : 0,
      m && m.rezerve_odeme_yapildi ? 1 : 0,
      m && m.bagli ? 1 : 0,
      m && (Number(m.canli_muzik) === 1 || m.canli_muzik === true) ? 1 : 0,
      String((m && m.canli_muzik_adi) || ''),
      oturma,
      String((m && m.masa_adi) || ''),
      String((m && m.bagli_etiket) || ''),
      String((m && m.durum) || ''),
      m && (m.bos_adisyon === 1 || m.bos_adisyon === true || m.bos_adisyon === '1') ? 1 : 0,
      rezerveNotuOf(m),
      mutfakGonderenOzet(m && m.id),
      m && m._doluAlt ? 1 : 0,
      state.selectedReserve[String((m && m.id) || '')] ? 1 : 0,
      state.selectedLink[String((m && m.id) || '')] ? 1 : 0,
      state.editMode ? 1 : 0,
      state.reserveMode ? 1 : 0,
      state.linkMode ? 1 : 0,
    ].join(':');
  }

  function boardStructureKey(masalar) {
    var ids = (masalar || [])
      .map(function (m) {
        return String(m.id) + '@' + String(m.kat_id || 0);
      })
      .join('|');
    return (
      ids +
      '#' +
      String(state.katId || 'tumu') +
      '#' +
      String(state.filtre || 'tumu') +
      '#' +
      (state.editMode ? 1 : 0) +
      '#' +
      (state.reserveMode ? 1 : 0) +
      '#' +
      (state.linkMode ? 1 : 0)
    );
  }

  /** Aynı masa listesi / sıra: sadece değişen kartları yenile (tam grid yok). */
  function tryPatchMasalar(el, masalar) {
    var grid = el && el.querySelector('#drag-container');
    if (!grid || !masalar || !masalar.length) return false;
    if (!grid.dataset.gmDelegated) return false;
    var struct = boardStructureKey(masalar);
    if (!state._boardStructKey || state._boardStructKey !== struct) return false;
    var cards = grid.querySelectorAll('.masa-card');
    if (cards.length !== masalar.length) return false;
    var byId = {};
    for (var c = 0; c < cards.length; c++) {
      byId[String(cards[c].getAttribute('data-id'))] = cards[c];
    }
    var ordered = masalar;
    if (String(state.katId || 'tumu') === 'tumu') {
      ordered = [];
      groupMasalarByKat(masalar, resolveKatlar(state.data, masalar)).forEach(function (sec) {
        (sec.items || []).forEach(function (m) {
          ordered.push(m);
        });
      });
    }
    var doluIdx = 0;
    for (var i = 0; i < ordered.length; i++) {
      var m = Object.assign({}, ordered[i]);
      if (masaAcikMi(m)) {
        m._doluAlt = doluIdx % 2 === 1;
        doluIdx++;
      }
      var card = byId[String(m.id)];
      if (!card) return false;
      var nextKey = masaCardContentKey(m);
      if (card.getAttribute('data-fp') === nextKey) continue;
      var wrap = document.createElement('div');
      wrap.innerHTML = cardHtml(m);
      var next = wrap.firstElementChild;
      if (!next) return false;
      next.setAttribute('data-fp', nextKey);
      card.replaceWith(next);
    }
    grid.classList.toggle('edit-mode', state.editMode);
    grid.classList.toggle('reserve-mode', state.reserveMode);
    grid.classList.toggle('link-mode', state.linkMode);
    return true;
  }

  function startMobileTransfer(el, id, name) {
    if (!canHesapAktar()) {
      hesapAktarYetkiUyar();
      return;
    }
    if (aktarimEngelliMi(id, id)) {
      aktarimEngelliUyar();
      return;
    }
    if (window.Swal) Swal.close();
    // Diğer modları kapat — tıklama önceliği karışmasın
    state.editMode = false;
    state.reserveMode = false;
    state.linkMode = false;
    state.selectedReserve = {};
    state.selectedLink = {};
    document.body.classList.remove('gm-pro-ms-edit-mode');
    state.mobileTransfer = true;
    state.transferSourceId = id;
    state.transferSourceName = name;
    toast(name + ' → hedef masaya dokunun (iptal: aynı masa)', 'info');
    document.body.classList.add('gm-pro-ms-transfer-mode');
    renderActions(el);
  }

  function showMobileActionPanel(el, card) {
    if (!window.Swal) return;
    var id = Number(card.getAttribute('data-id'));
    var name = card.getAttribute('data-name') || '';
    var isRez = card.getAttribute('data-is-rezerve') === '1';
    var isBagli = card.getAttribute('data-bagli') === '1';
    var dolu = card.getAttribute('data-dolu') === '1';
    var html = '<div class="flex flex-col gap-3 mt-4">';
    if (dolu && !isBagli && canHesapAktar()) {
      html +=
        '<button type="button" id="gmMsAktarBtn" class="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold shadow-md flex items-center justify-center gap-2 text-lg">' +
        '<i class="fa-solid fa-arrow-right-arrow-left"></i> Masa Aktar</button>';
    }
    if (izin('rezerve')) {
      html +=
        '<button type="button" id="gmMsRezBtn" class="w-full ' +
        (isRez ? 'bg-red-500' : 'bg-orange-500') +
        ' text-white py-4 rounded-xl font-bold shadow-md flex items-center justify-center gap-2 text-lg">' +
        '<i class="fa-solid fa-calendar-check"></i> ' +
        (isRez ? 'Rezervasyonu Kaldır' : 'Rezerve Et') +
        '</button>';
    }
    html += '</div>';
    Swal.fire({
      title: name + ' İşlemleri',
      showCancelButton: true,
      showConfirmButton: false,
      cancelButtonText: 'Kapat',
      html: html,
      customClass: { popup: 'rounded-[32px]' },
      didOpen: function () {
        var a = document.getElementById('gmMsAktarBtn');
        if (a) {
          a.addEventListener('click', function () {
            startMobileTransfer(el, id, name);
          });
        }
        var r = document.getElementById('gmMsRezBtn');
        if (r) {
          r.addEventListener('click', function () {
            Swal.close();
            setTimeout(function () {
              rezerveIslem(el, id, isRez);
            }, 200);
          });
        }
      },
    });
  }

  function bindCardEvents(el, grid) {
    if (!grid || grid.dataset.gmDelegated === '1') return;
    grid.dataset.gmDelegated = '1';

    function cardOf(t) {
      return t && t.closest ? t.closest('.masa-card') : null;
    }

    grid.addEventListener('click', function (e) {
      var rezBtn = e.target.closest && e.target.closest('[data-rezerve-btn]');
      if (rezBtn && grid.contains(rezBtn)) {
        e.stopPropagation();
        rezerveIslem(
          el,
          Number(rezBtn.getAttribute('data-rezerve-btn')),
          rezBtn.getAttribute('data-is-rez') === '1'
        );
        return;
      }
      var editBtn = e.target.closest && e.target.closest('[data-edit]');
      if (editBtn && grid.contains(editBtn)) {
        e.stopPropagation();
        var eid = Number(editBtn.getAttribute('data-edit'));
        var em = ((state.data && state.data.masalar) || []).find(function (x) {
          return Number(x.id) === eid;
        });
        if (em) openDuzenleMasa(el, em);
        return;
      }
      var silBtn = e.target.closest && e.target.closest('[data-sil]');
      if (silBtn && grid.contains(silBtn)) {
        e.stopPropagation();
        masaSil(el, Number(silBtn.getAttribute('data-sil')));
        return;
      }
      if (e.target.closest('.rezervasyon-btn') || e.target.closest('.edit-overlay__btn')) return;
      var card = cardOf(e.target);
      if (!card || !grid.contains(card)) return;
      if (state.longPressHandled) {
        state.longPressHandled = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      var id = Number(card.getAttribute('data-id'));
      var name = card.getAttribute('data-name') || '';
      if (state.mobileTransfer) {
        if (id === state.transferSourceId) {
          state.mobileTransfer = false;
          state.transferSourceId = 0;
          document.body.classList.remove('gm-pro-ms-transfer-mode');
          toast('Aktarım iptal', 'info');
          return;
        }
        var src = state.transferSourceId;
        var srcName = state.transferSourceName;
        state.mobileTransfer = false;
        state.transferSourceId = 0;
        document.body.classList.remove('gm-pro-ms-transfer-mode');
        hesapAktar(el, src, id, srcName, name);
        return;
      }
      if (state.reserveMode) {
        state.selectedReserve[String(id)] = !state.selectedReserve[String(id)];
        syncReserveBar(el);
        card.classList.toggle('selected-for-reserve', !!state.selectedReserve[String(id)]);
        var badge = card.querySelector('.selected-badge');
        if (state.selectedReserve[String(id)]) {
          if (!badge) {
            var b = document.createElement('div');
            b.className = 'selected-badge';
            b.innerHTML = '<i class="fas fa-check"></i>';
            card.appendChild(b);
          }
        } else if (badge) {
          badge.remove();
        }
        card.setAttribute('data-fp', '');
        return;
      }
      if (state.linkMode) {
        state.selectedLink[String(id)] = !state.selectedLink[String(id)];
        syncLinkBar(el);
        card.classList.toggle('selected-for-link', !!state.selectedLink[String(id)]);
        card.setAttribute('data-fp', '');
        return;
      }
      if (state.editMode) return;
      openMasa(id);
    });

    grid.addEventListener('dragstart', function (e) {
      var card = cardOf(e.target);
      if (!card || !grid.contains(card)) return;
      if (state.reserveMode || state.mobileTransfer || state.linkMode) {
        e.preventDefault();
        return;
      }
      var sid = Number(card.getAttribute('data-id'));
      if (!state.editMode && !canHesapAktar()) {
        e.preventDefault();
        return;
      }
      if (!state.editMode && masaBagliMi(sid)) {
        e.preventDefault();
        aktarimEngelliUyar();
        return;
      }
      if (!state.editMode && card.getAttribute('data-dolu') !== '1') {
        e.preventDefault();
        toast('Aktarmak için dolu masa sürükleyin', 'info');
        return;
      }
      state.dragSrcId = sid;
      state.dragSrcName = card.getAttribute('data-name') || '';
      try {
        e.dataTransfer.setData('text/plain', String(state.dragSrcId));
        e.dataTransfer.effectAllowed = 'move';
      } catch (err) {
        /* ignore */
      }
      card.classList.add('dragging', 'is-dragging');
    });
    grid.addEventListener('dragend', function () {
      clearDragVisuals(grid);
      state.dragSrcId = 0;
      state.dragSrcName = '';
    });
    grid.addEventListener('dragover', function (e) {
      if (state.reserveMode || state.mobileTransfer || state.linkMode) return;
      var card = cardOf(e.target);
      if (!card || !grid.contains(card)) return;
      e.preventDefault();
      var tid = Number(card.getAttribute('data-id'));
      if (tid !== state.dragSrcId) card.classList.add('drag-over');
    });
    grid.addEventListener('dragleave', function (e) {
      var card = cardOf(e.target);
      if (card) card.classList.remove('drag-over');
    });
    grid.addEventListener('drop', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (state.reserveMode || state.mobileTransfer || state.linkMode) return;
      var card = cardOf(e.target);
      if (!card || !grid.contains(card)) return;
      var hedef = Number(card.getAttribute('data-id'));
      var hedefName = card.getAttribute('data-name') || '';
      var kaynak = state.dragSrcId || Number(e.dataTransfer.getData('text/plain'));
      var kaynakName = state.dragSrcName;
      clearDragVisuals(grid);
      state.dragSrcId = 0;
      state.dragSrcName = '';
      if (!kaynak || !hedef || kaynak === hedef) return;
      if (state.editMode) {
        reorderMasalar(el, kaynak, hedef);
        return;
      }
      hesapAktar(el, kaynak, hedef, kaynakName, hedefName);
    });

    grid.addEventListener(
      'touchstart',
      function (e) {
        if (state.editMode || state.reserveMode || state.mobileTransfer || state.linkMode) return;
        if (e.touches && e.touches.length > 1) return;
        var card = cardOf(e.target);
        if (!card || !grid.contains(card)) return;
        clearTimeout(state.longPressTimer);
        state.longPressHandled = false;
        state.longPressTimer = setTimeout(function () {
          state.longPressHandled = true;
          showMobileActionPanel(el, card);
        }, 550);
      },
      { passive: true }
    );
    grid.addEventListener('touchend', function () {
      clearTimeout(state.longPressTimer);
    });
    grid.addEventListener('touchmove', function () {
      clearTimeout(state.longPressTimer);
    });
    grid.addEventListener('contextmenu', function (e) {
      if (state.editMode || state.reserveMode || state.linkMode) return;
      var card = cardOf(e.target);
      if (!card || !grid.contains(card)) return;
      e.preventDefault();
      state.longPressHandled = true;
      showMobileActionPanel(el, card);
    });
  }

  function renderMasalar(el, masalar) {
    var grid = el.querySelector('#drag-container');
    if (!grid) return;
    if (!masalar || !masalar.length) {
      grid.innerHTML =
        '<div class="col-span-full text-center py-20" style="grid-column:1/-1;color:#64748b;font-weight:700">Bu alanda gösterilecek masa bulunamadı.</div>';
      state._boardStructKey = '';
      syncReserveBar(el);
      return;
    }

    var katlar = resolveKatlar(state.data, masalar);
    var html = '';
    var doluIdx = 0;
    var fps = [];

    function appendCard(m) {
      var copy = Object.assign({}, m);
      if (masaAcikMi(m)) {
        copy._doluAlt = doluIdx % 2 === 1;
        doluIdx++;
      }
      var key = masaCardContentKey(copy);
      fps.push(key);
      var chunk = cardHtml(copy);
      chunk = chunk.replace('class="masa-card', 'data-fp="' + esc(key) + '" class="masa-card');
      html += chunk;
    }

    if (state.katId === 'tumu') {
      var sections = groupMasalarByKat(masalar, katlar);
      sections.forEach(function (sec) {
        html += katSectionHeaderHtml((sec.kat && sec.kat.kat_adi) || 'Kat', (sec.items || []).length);
        (sec.items || []).forEach(appendCard);
      });
    } else {
      masalar.forEach(appendCard);
    }

    grid.innerHTML = html;
    state._boardStructKey = boardStructureKey(masalar);
    grid.classList.toggle('edit-mode', state.editMode);
    grid.classList.toggle('reserve-mode', state.reserveMode);
    grid.classList.toggle('link-mode', state.linkMode);
    bindCardEvents(el, grid);
    syncReserveBar(el);
    syncLinkBar(el);
  }

  function boardFingerprint(data) {
    if (!data || !Array.isArray(data.masalar)) return '';
    var parts = [];
    for (var i = 0; i < data.masalar.length; i++) {
      var m = data.masalar[i] || {};
      var oturma = String(m.oturma_baslangic || '')
        .replace('T', ' ')
        .slice(0, 16);
      var rez = m.rezerve || m.is_rezerve ? 1 : 0;
      parts.push(
        [
          m.id,
          Number(m.adisyon_adet) || 0,
          Number(m.masa_toplam || 0).toFixed(2),
          rez,
          m.rezerve_odeme_yapildi ? 1 : 0,
          m.canli_muzik || 0,
          String(m.canli_muzik_adi || ''),
          m.bagli || 0,
          oturma,
          String(m.masa_adi || ''),
          String(m.kat_id || ''),
          String(m.kat_adi || ''),
          String(m.bagli_etiket || ''),
          String(m.durum || ''),
          rezerveNotuOf(m),
        ].join(':')
      );
    }
    // panel_live_rev bilinçli hariç — her bump'ta grid'i yeniden boyamamak için
    return parts.join('|');
  }

  /** Sunucu kısa süreli oturma_baslangic boş dönerse önceki değeri koru (saat gel-git olmasın). */
  function preserveOturmaBaslangic(prevData, nextData) {
    if (!prevData || !Array.isArray(prevData.masalar) || !nextData || !Array.isArray(nextData.masalar)) {
      return nextData;
    }
    var prevMap = {};
    prevData.masalar.forEach(function (m) {
      if (m && m.id != null) prevMap[String(m.id)] = m;
    });
    nextData.masalar.forEach(function (m) {
      if (!m || m.id == null) return;
      var p = prevMap[String(m.id)];
      if (!p) return;
      var busy = (Number(m.adisyon_adet) || 0) > 0 || Math.abs(Number(m.masa_toplam) || 0) > 0.009;
      var hasNew = m.oturma_baslangic != null && String(m.oturma_baslangic).trim() !== '';
      var hasOld = p.oturma_baslangic != null && String(p.oturma_baslangic).trim() !== '';
      if (busy && !hasNew && hasOld) {
        m.oturma_baslangic = p.oturma_baslangic;
      }
      // Rezerve notu: sunucu alan adı farklı/boş dönerse yereldeki notu koru
      var nextNot = rezerveNotuOf(m);
      var prevNot = rezerveNotuOf(p);
      if (nextNot) {
        m.rezerve_notu = nextNot;
      } else if ((m.rezerve || m.is_rezerve) && prevNot) {
        m.rezerve_notu = prevNot;
      }
    });
    return nextData;
  }

  function applyBoardData(el, data, opts) {
    opts = opts || {};
    if (!data || !data.ok) return;
    if (api().applyLocalBoardClears) {
      api().applyLocalBoardClears(data);
    }
    if (state.data) {
      data = preserveOturmaBaslangic(state.data, data);
    }
    var fp = boardFingerprint(data);
    if (!opts.force && fp && fp === state.boardFp) {
      if (typeof data.panel_live_rev === 'number') state.liveRev = data.panel_live_rev;
      state.data = data;
      refreshOturmaSureLabels(el);
      var netSame = el.querySelector('#gm-ms-net-lbl');
      if (netSame && opts.netLabel) netSame.textContent = opts.netLabel;
      if (state.pendingReserveMode) {
        state.pendingReserveMode = false;
        if (state.rezervasyonAktif && izin('rezerve')) {
          toggleReserveMode(el, true);
        }
      }
      return;
    }
    state.boardFp = fp;
    if (data.csrf) api().setCsrf(data.csrf);
    state.data = data;
    state.ozellikler = data.ozellikler || {};
    state.rezervasyonAktif = data.rezervasyon_aktif !== false;
    if (Array.isArray(data.masalar)) {
      data.masalar.forEach(function (m) {
        if (!m) return;
        var n = rezerveNotuOf(m);
        if (n) m.rezerve_notu = n;
      });
    }
    if (typeof data.panel_live_rev === 'number') state.liveRev = data.panel_live_rev;
    if (!opts.skipChrome) {
      renderActions(el);
      renderFilters(el);
    }
    syncLinkChrome(el);
    renderKats(el, resolveKatlar(data, data.masalar || []));
    renderOrders(el, data.masalar || []);
    // force: FP early-return'ü aşar; DOM için önce patch dene
    if (tryPatchMasalar(el, data.masalar || [])) {
      syncReserveBar(el);
      syncLinkBar(el);
    } else {
      renderMasalar(el, data.masalar || []);
    }
    refreshOturmaSureLabels(el);
    var net = el.querySelector('#gm-ms-net-lbl');
    if (net && opts.netLabel) net.textContent = opts.netLabel;
    if (state.pendingReserveMode) {
      state.pendingReserveMode = false;
      if (state.rezervasyonAktif && izin('rezerve')) {
        toggleReserveMode(el, true);
      }
    }
  }

  function persistCurrentBoard() {
    if (!state.data || !state.data.ok) return;
    try {
      api().saveBoardSnapshot(state.data, state.katId, state.filtre);
    } catch (e) {
      /* ignore */
    }
  }

  function cloneBoard() {
    try {
      if (!state.data) return null;
      if (typeof structuredClone === 'function') return structuredClone(state.data);
      return JSON.parse(JSON.stringify(state.data));
    } catch (e) {
      try {
        return JSON.parse(JSON.stringify(state.data));
      } catch (e2) {
        return null;
      }
    }
  }

  function patchMasalarLocal(el, mutator) {
    if (!state.data || !Array.isArray(state.data.masalar)) return;
    mutator(state.data.masalar, state.data);
    applyBoardData(el, state.data, { netLabel: 'YEREL' });
    persistCurrentBoard();
  }

  /** İşlemi yerelde uygula → sunucuya aktar; ağ yoksa kuyruğa al. */
  function runMasaOp(el, fields, opts) {
    opts = opts || {};
    var snap = cloneBoard();
    if (typeof opts.optimistic === 'function') {
      try {
        opts.optimistic();
      } catch (eOpt) {
        /* ignore */
      }
    }
    function undoAll() {
      if (snap) applyBoardData(el, snap, { netLabel: 'ONLINE' });
      if (typeof opts.onUndo === 'function') {
        try {
          opts.onUndo();
        } catch (eU) {
          /* ignore */
        }
      }
    }
    return api()
      .postForm('/islem/masa-islem.php', fields)
      .then(function (res) {
        if (textOk(res)) {
          if (opts.okMsg) toast(opts.okMsg, 'success');
          if (typeof opts.afterOk === 'function') opts.afterOk(res);
          load(el, { silent: true });
          try {
            api().flushOutbox();
          } catch (eFlush) {
            /* ignore */
          }
          return res;
        }
        undoAll();
        var raw = textRaw(res);
        if (opts.onFailMsg) {
          var msg = opts.onFailMsg(raw);
          if (msg) toast(msg || raw || 'İşlem başarısız', 'error');
        } else toast(raw || 'İşlem başarısız', 'error');
        return res;
      })
      .catch(function (err) {
        // Ağ koptu: yerel durum kalsın, kuyruğa yaz
        try {
          api().enqueueMutation({ path: '/islem/masa-islem.php', fields: fields });
        } catch (eQ) {
          /* ignore */
        }
        toast(opts.queuedMsg || 'Yerelde uygulandı — sunucuya aktarılacak', 'info');
        var net = el.querySelector('#gm-ms-net-lbl');
        if (net) net.textContent = 'KUYRUK';
        return err;
      });
  }

  function tryPaintLocal(el) {
    return api()
      .loadBoardSnapshot({ katId: state.katId, filtre: state.filtre })
      .then(function (pack) {
        if (state.destroyed) return false;
        if (!pack || !pack.ok || !pack.board) {
          return api()
            .loadBoardSnapshot({})
            .then(function (any) {
              if (state.destroyed || !any || !any.ok || !any.board) return false;
              if (typeof any.panel_live_rev === 'number') state.liveRev = any.panel_live_rev;
              // Her zaman cache'i uygula — mount'taki eski state.data'yı ezer
              applyBoardData(el, any.board, { netLabel: 'ÖNBELLEK', force: true });
              return true;
            });
        }
        if (typeof pack.panel_live_rev === 'number') state.liveRev = pack.panel_live_rev;
        applyBoardData(el, pack.board, { netLabel: 'ÖNBELLEK', force: true });
        return true;
      })
      .catch(function () {
        return false;
      });
  }

  function paintLoadingOrKeep(el, silent) {
    var grid = el.querySelector('#drag-container');
    if (!grid) return;
    if (silent || (state.data && state.data.masalar)) return;
    grid.innerHTML =
      '<div style="grid-column:1/-1;padding:2rem;text-align:center;color:#64748b;font-weight:600">Yükleniyor…</div>';
  }

  function paintLoadError(el, err) {
    var grid = el.querySelector('#drag-container');
    if (!grid) return;
    if (state.data && state.data.masalar) {
      var net = el.querySelector('#gm-ms-net-lbl');
      if (net) net.textContent = 'ÖNBELLEK';
      return;
    }
    var tip =
      err && (err.code === 'timeout' || String(err.message || '').indexOf('timeout') >= 0)
        ? 'Zaman aşımı'
        : 'Bağlantı hatası';
    grid.innerHTML =
      '<div style="grid-column:1/-1;padding:2rem;text-align:center">' +
      '<div style="color:#b91c1c;font-weight:700;margin-bottom:12px">' +
      tip +
      (err && err.status ? ' (' + err.status + ')' : '') +
      '</div>' +
      '<button type="button" id="gm-ms-retry-load" style="padding:10px 16px;border-radius:10px;background:#1565c0;color:#fff;font-weight:700;border:0;cursor:pointer">Tekrar dene</button>' +
      '</div>';
    var btn = grid.querySelector('#gm-ms-retry-load');
    if (btn) {
      btn.addEventListener('click', function () {
        load(el, { silent: false, force: true });
      });
    }
  }

  function load(el, opts) {
    opts = opts || {};
    var silent = !!opts.silent;
    var force = !!opts.force;
    paintLoadingOrKeep(el, silent);
    if (force) state.loadInflight = null;
    if (state.loadInflight && !force) return state.loadInflight;

    var seq = (state.loadSeq = (state.loadSeq || 0) + 1);
    var fetchOpts = { timeoutMs: 12000 };
    var req = api().fetchJson(
      '/islem/masa_listele_json.php?kat_id=' +
        encodeURIComponent(state.katId) +
        '&filtre=' +
        encodeURIComponent(state.filtre) +
        '&_=' +
        Date.now(),
      fetchOpts
    );
    state.loadInflight = req;

    var done = req
      .then(function (data) {
        if (seq !== state.loadSeq) return;
        if (state.destroyed) return;
        if (!data || !data.ok) {
          if (!silent) paintLoadError(el, { message: 'liste' });
          return;
        }

        // Reconcile kısa tutulsun — takılırsa ham board ile devam
        var reconcileP = Promise.resolve({ changed: false, board: data });
        try {
          if (typeof api().reconcileBoardFromAdisyonCache === 'function') {
            var recRaw = api().reconcileBoardFromAdisyonCache(data).catch(function () {
              return { changed: false, board: data };
            });
            reconcileP = Promise.race([
              recRaw,
              new Promise(function (resolve) {
                window.setTimeout(function () {
                  resolve({ changed: false, board: data });
                }, 1200);
              }),
            ]);
          }
        } catch (eRec) {
          /* ignore */
        }

        return reconcileP.then(function (rec) {
          if (state.destroyed || seq !== state.loadSeq) return;
          var board = rec && rec.board ? rec.board : data;
          try {
            if (typeof api().applyLocalBoardClears === 'function') {
              api().applyLocalBoardClears(board);
            }
          } catch (eClr) {
            /* ignore */
          }
          var label = rec && rec.changed ? 'YEREL' : 'ONLINE';
          applyBoardData(el, board, { netLabel: label });
          persistCurrentBoard();
          try {
            api().flushOutbox();
          } catch (eFlush) {
            /* ignore */
          }
        });
      })
      .catch(function (err) {
        if (seq !== state.loadSeq) return;
        if (state.destroyed) return;
        paintLoadError(el, err);
      })
      .then(function () {
        if (state.loadInflight === req) state.loadInflight = null;
      });

    return done;
  }

  function refreshOturmaSureLabels(el) {
    if (!el) return;
    el.querySelectorAll('.masa-card[data-dolu="1"]').forEach(function (card) {
      var bas = card.getAttribute('data-oturma-baslangic') || '';
      var dk = dakikaFromOturma(bas);
      var metin = dk >= 0 ? oturmaSureMetni(dk) : '';
      var label = card.querySelector('.masa-oturma-dk__text');
      if (label) {
        if (metin) {
          label.textContent = metin;
          var wrap = card.querySelector('.masa-oturma-dk');
          if (wrap) wrap.style.display = '';
        }
      }
    });
    var byId = {};
    if (state.data && Array.isArray(state.data.masalar)) {
      state.data.masalar.forEach(function (x) {
        if (x && x.id != null) byId[String(x.id)] = x;
      });
    }
    el.querySelectorAll('.gm-pro-ms-order').forEach(function (row) {
      var mid = String(Number(row.getAttribute('data-masa-id')) || 0);
      if (!mid || mid === '0') return;
      var m = byId[mid];
      if (!m) return;
      var dk = dakikaFromOturma(m.oturma_baslangic);
      var timeEl = row.querySelector('.gm-pro-ms-order-time-text') || row.querySelector('.gm-pro-ms-order-time');
      if (timeEl && dk >= 0) timeEl.textContent = oturmaSureMetni(dk);
    });
  }

  function startOturmaTick(el) {
    if (state.oturmaTickTimer) {
      window.clearInterval(state.oturmaTickTimer);
      state.oturmaTickTimer = null;
    }
    refreshOturmaSureLabels(el);
    state.oturmaTickTimer = window.setInterval(function () {
      if (state.destroyed) return;
      refreshOturmaSureLabels(el);
    }, 30000);
  }

  function startLiveWatch(el) {
    state.liveGen += 1;
    var gen = state.liveGen;
    if (state.liveFastTimer) {
      window.clearInterval(state.liveFastTimer);
      state.liveFastTimer = null;
    }
    if (state._onBoardUpdated) {
      window.removeEventListener('gm-board-updated', state._onBoardUpdated);
      state._onBoardUpdated = null;
    }
    if (state._onLiveUpdated) {
      window.removeEventListener('gm-live-updated', state._onLiveUpdated);
      state._onLiveUpdated = null;
    }
    if (state._onLanTasi) {
      window.removeEventListener('gm-lan-masa-tasi', state._onLanTasi);
      state._onLanTasi = null;
    }
    startOturmaTick(el);

    function filterMasalarClient(masalar) {
      var list = Array.isArray(masalar) ? masalar : [];
      var kat = String(state.katId || 'tumu');
      var f = String(state.filtre || 'tumu');
      if (kat === 'tumu' && f === 'tumu') return list;
      return list.filter(function (m) {
        if (!m) return false;
        if (kat !== 'tumu' && String(m.kat_id || 0) !== String(kat)) return false;
        var dolu = masaAcikMi(m);
        var rez = !!(m.rezerve || m.is_rezerve);
        if (f === 'dolu') return dolu;
        if (f === 'bos') return !dolu && !rez;
        if (f === 'rezerve') return rez;
        return true;
      });
    }

    function boardForCurrentView(board) {
      if (!board || !board.ok) return board;
      if (state.filtre === 'tumu' && state.katId === 'tumu') return board;
      var next = Object.assign({}, board);
      next.masalar = filterMasalarClient(board.masalar || []);
      return next;
    }

    function refreshBoard() {
      if (state.destroyed || gen !== state.liveGen) return;
      load(el, { silent: true, force: true });
    }

    // App-wide live sync board'u ısıtır — event ile yenile (mümkünse detail.board uygula)
    state._onBoardUpdated = function (ev) {
      if (state.destroyed || gen !== state.liveGen) return;
      var board = ev && ev.detail && ev.detail.board;
      if (board && board.ok && Array.isArray(board.masalar)) {
        // Filtre/kat aktifken force network yok — istemci tarafı filtrele
        applyBoardData(el, boardForCurrentView(board), {
          netLabel: 'CANLI',
          force: !!(ev.detail && ev.detail.force),
        });
        return;
      }
      refreshBoard();
    };
    state._onLiveUpdated = function (ev) {
      // Board güncellemesi gm-board-updated ile gelir; burada force load yapma
      var r = ev && ev.detail;
      if (!(r && r.changed && r.masalar !== false)) return;
      // Yakın zamanda board event gelmezse yedek timer halleder
    };
    window.addEventListener('gm-board-updated', state._onBoardUpdated);
    window.addEventListener('gm-live-updated', state._onLiveUpdated);
    state._onLanTasi = function (ev) {
      if (state.destroyed || gen !== state.liveGen) return;
      var d = ev && ev.detail;
      if (!d) return;
      var k = Number(d.kaynak_id) || 0;
      var h = Number(d.hedef_id) || 0;
      if (!k || !h) return;
      patchMasalarLocal(el, function (rows) {
        rows.forEach(function (m) {
          var id = Number(m.id || m.masa_id);
          if (id === k) {
            m.adisyon_adet = Number(d.kaynak_adisyon_adet) || 0;
            m.masa_toplam = Number(d.kaynak_masa_toplam) || 0;
            m.durum =
              (Number(m.adisyon_adet) || 0) > 0 || (Number(m.masa_toplam) || 0) > 0.009
                ? 'dolu'
                : m.rezerve
                  ? 'rezerve'
                  : 'bos';
            if (m.durum !== 'dolu') m.oturma_baslangic = null;
          }
          if (id === h) {
            m.adisyon_adet = Number(d.hedef_adisyon_adet) || 0;
            m.masa_toplam = Number(d.hedef_masa_toplam) || 0;
            if ((Number(m.adisyon_adet) || 0) > 0 || (Number(m.masa_toplam) || 0) > 0.009) {
              m.durum = 'dolu';
            }
          }
        });
      });
    };
    window.addEventListener('gm-lan-masa-tasi', state._onLanTasi);

    // Bg sync henüz açılmadıysa bir kez ısıtmayı tetikle
    try {
      if (
        typeof api().startBackgroundLiveSync === 'function' &&
        typeof api().isBackgroundLiveSyncRunning === 'function' &&
        !api().isBackgroundLiveSyncRunning()
      ) {
        api().startBackgroundLiveSync();
      }
    } catch (eBg) {
      /* ignore */
    }
  }

  function rezerveIslem(el, masaId, isRez) {
    if (!state.rezervasyonAktif) {
      toast('Rezervasyon kapalı', 'warning');
      return;
    }
    if (!window.Swal) return;
    if (isRez) {
      Swal.fire({
        title: 'Rezervasyon',
        text: 'Rezervasyonu kaldırın veya no-show işaretleyin.',
        icon: 'question',
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: 'Kaldır',
        denyButtonText: 'Gelmedi (no-show)',
        cancelButtonText: 'Vazgeç',
      }).then(function (r) {
        if (r.isDenied) {
          runMasaOp(
            el,
            { islem: 'rezerve_no_show', id: masaId },
            {
              okMsg: 'No-show kaydedildi',
              optimistic: function () {
                patchMasalarLocal(el, function (list) {
                  list.forEach(function (m) {
                    if (Number(m.id) !== Number(masaId)) return;
                    m.rezerve = false;
                    m.durum = (Number(m.adisyon_adet) || 0) > 0 ? 'dolu' : 'bos';
                    m.rezerve_notu = '';
                  });
                });
              },
            }
          );
          return;
        }
        if (!r.isConfirmed) return;
        runMasaOp(
          el,
          { islem: 'rezerve_kaldir', id: masaId },
          {
            okMsg: 'Rezervasyon kaldırıldı',
            optimistic: function () {
              patchMasalarLocal(el, function (list) {
                list.forEach(function (m) {
                  if (Number(m.id) !== Number(masaId)) return;
                  m.rezerve = false;
                  m.durum = (Number(m.adisyon_adet) || 0) > 0 ? 'dolu' : 'bos';
                  m.rezerve_notu = '';
                });
              });
            },
          }
        );
      });
      return;
    }
    Swal.fire({
      title: 'Masa rezerve',
      html:
        '<div style="text-align:left;display:grid;gap:8px">' +
        '<label style="font-size:12px;font-weight:700">Misafir adı</label>' +
        '<input id="gm-rez-ad" class="swal2-input" style="margin:0" placeholder="Opsiyonel">' +
        '<label style="font-size:12px;font-weight:700">Saat</label>' +
        '<input id="gm-rez-saat" type="time" class="swal2-input" style="margin:0">' +
        '<label style="font-size:12px;font-weight:700">Kişi sayısı</label>' +
        '<input id="gm-rez-kisi" type="number" min="1" max="50" value="2" class="swal2-input" style="margin:0">' +
        '<label style="font-size:12px;font-weight:700">Kapora (₺)</label>' +
        '<input id="gm-rez-kapora" type="number" min="0" step="0.01" value="0" class="swal2-input" style="margin:0">' +
        '<label style="font-size:12px;font-weight:700;display:flex;align-items:center;gap:8px">' +
        '<input id="gm-rez-odendi" type="checkbox"> Kapora ödendi</label>' +
        '<label style="font-size:12px;font-weight:700">Not</label>' +
        '<input id="gm-rez-not" class="swal2-input" style="margin:0" placeholder="Opsiyonel">' +
        '</div>',
      showCancelButton: true,
      confirmButtonText: 'Rezerve et',
      cancelButtonText: 'Vazgeç',
      preConfirm: function () {
        var pop = Swal.getPopup();
        return {
          musteri_adi: pop.querySelector('#gm-rez-ad').value || '',
          saat: pop.querySelector('#gm-rez-saat').value || '',
          kisi_sayisi: pop.querySelector('#gm-rez-kisi').value || '2',
          kapora: pop.querySelector('#gm-rez-kapora').value || '0',
          kapora_odendi: pop.querySelector('#gm-rez-odendi').checked ? '1' : '0',
          not: pop.querySelector('#gm-rez-not').value || '',
        };
      },
    }).then(function (r) {
      if (!r.isConfirmed) return;
      var v = r.value || {};
      var note = v.not || '';
      runMasaOp(
        el,
        {
          islem: 'rezerve_et',
          id: masaId,
          not: note,
          notu: note,
          musteri_adi: v.musteri_adi,
          saat: v.saat,
          kisi_sayisi: v.kisi_sayisi,
          kapora: v.kapora,
          kapora_odendi: v.kapora_odendi,
        },
        {
          okMsg: 'Rezerve edildi',
          onFailMsg: function (raw) {
            return raw === 'rezervasyon_kapali' ? 'Rezervasyon kapalı' : raw;
          },
          optimistic: function () {
            patchMasalarLocal(el, function (list) {
              list.forEach(function (m) {
                if (Number(m.id) !== Number(masaId)) return;
                m.rezerve = true;
                m.durum = (Number(m.adisyon_adet) || 0) > 0 ? 'dolu' : 'rezerve';
                m.rezerve_notu = note;
              });
            });
          },
        }
      );
    });
  }

  function saveBulkReserve(el) {
    var ids = Object.keys(state.selectedReserve)
      .filter(function (k) {
        return state.selectedReserve[k];
      })
      .map(Number);
    if (!ids.length) return;
    if (!window.Swal) return;
    Swal.fire({
      title: ids.length + ' masa rezerve',
      html:
        '<div style="text-align:left;display:grid;gap:8px">' +
        '<label style="font-size:12px;font-weight:700">Saat</label>' +
        '<input id="gm-rez-saat" type="time" class="swal2-input" style="margin:0">' +
        '<label style="font-size:12px;font-weight:700">Kişi (masa başı)</label>' +
        '<input id="gm-rez-kisi" type="number" min="1" max="50" value="2" class="swal2-input" style="margin:0">' +
        '<label style="font-size:12px;font-weight:700">Kapora (₺)</label>' +
        '<input id="gm-rez-kapora" type="number" min="0" step="0.01" value="0" class="swal2-input" style="margin:0">' +
        '<label style="font-size:12px;font-weight:700">Not</label>' +
        '<input id="gm-rez-not" class="swal2-input" style="margin:0">' +
        '</div>',
      showCancelButton: true,
      confirmButtonText: 'Kaydet',
      preConfirm: function () {
        var pop = Swal.getPopup();
        return {
          saat: pop.querySelector('#gm-rez-saat').value || '',
          kisi_sayisi: pop.querySelector('#gm-rez-kisi').value || '2',
          kapora: pop.querySelector('#gm-rez-kapora').value || '0',
          not: pop.querySelector('#gm-rez-not').value || '',
        };
      },
    }).then(function (r) {
      if (!r.isConfirmed) return;
      var v = r.value || {};
      var note = v.not || '';
      runMasaOp(
        el,
        {
          islem: 'coklu_rezerve_et',
          masalar: ids,
          not: note,
          notu: note,
          saat: v.saat,
          kisi_sayisi: v.kisi_sayisi,
          kapora: v.kapora,
        },
        {
          okMsg: 'Rezerve edildi',
          afterOk: function () {
            toggleReserveMode(el, false);
          },
          optimistic: function () {
            var set = {};
            ids.forEach(function (id) {
              set[id] = 1;
            });
            patchMasalarLocal(el, function (list) {
              list.forEach(function (m) {
                if (!set[Number(m.id)]) return;
                m.rezerve = true;
                m.durum = (Number(m.adisyon_adet) || 0) > 0 ? 'dolu' : 'rezerve';
                m.rezerve_notu = note;
              });
            });
            toggleReserveMode(el, false);
          },
        }
      );
    });
  }

  function cancelBulkReserve(el) {
    var ids = Object.keys(state.selectedReserve)
      .filter(function (k) {
        return state.selectedReserve[k];
      })
      .map(Number);
    if (!ids.length) {
      toast('Masa seçin', 'info');
      return;
    }
    runMasaOp(
      el,
      { islem: 'coklu_rezerve_kaldir', masalar: ids },
      {
        okMsg: 'Rezerveler kaldırıldı',
        afterOk: function () {
          toggleReserveMode(el, false);
        },
        optimistic: function () {
          var set = {};
          ids.forEach(function (id) {
            set[id] = 1;
          });
          patchMasalarLocal(el, function (list) {
            list.forEach(function (m) {
              if (!set[Number(m.id)]) return;
              m.rezerve = false;
              m.durum = (Number(m.adisyon_adet) || 0) > 0 ? 'dolu' : 'bos';
              m.rezerve_notu = '';
            });
          });
          toggleReserveMode(el, false);
        },
      }
    );
  }

  function openYeniMasa(el) {
    if (window.GmAccess && typeof window.GmAccess.can === 'function' && !window.GmAccess.can('katlar')) return;
    if (!window.Swal) return;
    var katlar = (state.data && state.data.katlar) || [];
    var opts = {};
    katlar.forEach(function (k) {
      opts[String(k.id)] = k.kat_adi;
    });
    Swal.fire({
      title: 'Yeni masa',
      html:
        '<input id="gm-new-masa-adi" class="swal2-input" placeholder="Masa adı">' +
        (Object.keys(opts).length
          ? '<select id="gm-new-masa-kat" class="swal2-select">' +
            Object.keys(opts)
              .map(function (id) {
                return '<option value="' + esc(id) + '">' + esc(opts[id]) + '</option>';
              })
              .join('') +
            '</select>'
          : ''),
      showCancelButton: true,
      confirmButtonText: 'Ekle',
      preConfirm: function () {
        var adi = (document.getElementById('gm-new-masa-adi') || {}).value || '';
        var katEl = document.getElementById('gm-new-masa-kat');
        if (!String(adi).trim()) {
          Swal.showValidationMessage('Masa adı gerekli');
          return false;
        }
        return { masa_adi: String(adi).trim(), kat_id: katEl ? Number(katEl.value) : 0 };
      },
    }).then(function (r) {
      if (!r.isConfirmed || !r.value) return;
      runMasaOp(
        el,
        {
          masa_ekle: 1,
          masa_adi: r.value.masa_adi,
          kat_id: r.value.kat_id,
        },
        { okMsg: 'Masa eklendi' }
      );
    });
  }

  function openYeniKat(el) {
    if (window.GmAccess && typeof window.GmAccess.can === 'function' && !window.GmAccess.can('katlar')) return;
    if (!window.Swal) return;
    Swal.fire({
      title: 'Yeni kat',
      input: 'text',
      inputPlaceholder: 'Kat / salon adı',
      showCancelButton: true,
      confirmButtonText: 'Ekle',
      inputValidator: function (v) {
        return v && String(v).trim() ? null : 'Kat adı gerekli';
      },
    }).then(function (r) {
      if (!r.isConfirmed) return;
      runMasaOp(
        el,
        { islem: 'kat_ekle', kat_adi: String(r.value || '').trim() },
        { okMsg: 'Kat eklendi' }
      );
    });
  }

  function openDuzenleMasa(el, m) {
    if (!window.Swal) return;
    var katlar = (state.data && state.data.katlar) || [];
    Swal.fire({
      title: 'Masa düzenle',
      html:
        '<input id="gm-edit-masa-adi" class="swal2-input" value="' +
        esc(m.masa_adi) +
        '">' +
        '<select id="gm-edit-masa-kat" class="swal2-select">' +
        katlar
          .map(function (k) {
            return (
              '<option value="' +
              esc(k.id) +
              '"' +
              (Number(k.id) === Number(m.kat_id) ? ' selected' : '') +
              '>' +
              esc(k.kat_adi) +
              '</option>'
            );
          })
          .join('') +
        '</select>',
      showCancelButton: true,
      confirmButtonText: 'Kaydet',
      preConfirm: function () {
        return {
          masa_adi: (document.getElementById('gm-edit-masa-adi') || {}).value || '',
          kat_id: Number((document.getElementById('gm-edit-masa-kat') || {}).value || 0),
        };
      },
    }).then(function (r) {
      if (!r.isConfirmed || !r.value) return;
      var nextAdi = r.value.masa_adi;
      var nextKat = r.value.kat_id;
      var katAdi = '';
      katlar.forEach(function (k) {
        if (Number(k.id) === Number(nextKat)) katAdi = k.kat_adi;
      });
      runMasaOp(
        el,
        {
          islem: 'masa_duzenle',
          id: m.id,
          masa_adi: nextAdi,
          kat_id: nextKat,
        },
        {
          okMsg: 'Kaydedildi',
          optimistic: function () {
            patchMasalarLocal(el, function (list) {
              list.forEach(function (row) {
                if (Number(row.id) !== Number(m.id)) return;
                row.masa_adi = nextAdi;
                row.kat_id = nextKat;
                if (katAdi) row.kat_adi = katAdi;
              });
            });
          },
        }
      );
    });
  }

  function masaSil(el, id) {
    if (!window.Swal) return;
    Swal.fire({
      title: 'Masa silinsin mi?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Sil',
      cancelButtonText: 'Vazgeç',
    }).then(function (r) {
      if (!r.isConfirmed) return;
      runMasaOp(
        el,
        { islem: 'masa_sil', id: id },
        {
          okMsg: 'Silindi',
          optimistic: function () {
            patchMasalarLocal(el, function (list) {
              for (var i = list.length - 1; i >= 0; i--) {
                if (Number(list[i].id) === Number(id)) list.splice(i, 1);
              }
            });
          },
        }
      );
    });
  }

  function hesapAktar(el, kaynak, hedef, kaynakName, hedefName) {
    if (!canHesapAktar()) {
      hesapAktarYetkiUyar();
      return;
    }
    if (!window.Swal) return;
    var list = (state.data && state.data.masalar) || [];
    var a = list.find(function (m) {
      return Number(m.id) === Number(kaynak);
    });
    var b = list.find(function (m) {
      return Number(m.id) === Number(hedef);
    });
    var sName = kaynakName || (a && a.masa_adi) || String(kaynak);
    var tName = hedefName || (b && b.masa_adi) || String(hedef);
    if (aktarimEngelliMi(kaynak, hedef)) {
      aktarimEngelliUyar();
      return;
    }

    function proceed(srcAdet, srcToplam) {
      if (!(srcAdet > 0 || srcToplam > 0.009)) {
        toast('Kaynak masada açık adisyon yok', 'info');
        return;
      }
      Swal.fire({
        title: 'HESAP AKTARMA',
        html:
          '<div class="p-4 bg-slate-50 rounded-2xl text-sm font-medium"><b>' +
          esc(sName) +
          '</b> masası <br> <i class="fa-solid fa-arrow-down my-2 text-indigo-500 block"></i> <b>' +
          esc(tName) +
          '</b> masasına aktarılacak.</div>',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Onayla',
        confirmButtonColor: '#6366f1',
        cancelButtonText: 'Vazgeç',
        customClass: { popup: 'rounded-[24px]' },
      }).then(function (r) {
        if (!r.isConfirmed) return;
        var adisyonUndoFrom = null;
        var adisyonUndoTo = null;
        try {
          var peekFrom = api().peekAdisyonSync && api().peekAdisyonSync(kaynak);
          var peekTo = api().peekAdisyonSync && api().peekAdisyonSync(hedef);
          adisyonUndoFrom =
            peekFrom && peekFrom.listele
              ? JSON.parse(JSON.stringify(peekFrom.listele))
              : null;
          adisyonUndoTo =
            peekTo && peekTo.listele ? JSON.parse(JSON.stringify(peekTo.listele)) : null;
        } catch (ePeek) {
          /* ignore */
        }
        runMasaOp(
          el,
          { islem: 'masa_tasi', kaynak_id: kaynak, hedef_id: hedef },
          {
            queuedMsg: 'Aktarım yerelde yapıldı — internet gelince sunucuya gidecek',
            afterOk: function () {
              if (window.GmNotify) window.GmNotify.success('Aktarıldı');
              else toast('Aktarıldı', 'success');
              try {
                api()
                  .postForm('/islem/siparis-islem.php', { islem: 'listele', masa_id: hedef })
                  .then(function (data) {
                    if (data) {
                      api().saveAdisyonSnapshot(hedef, data);
                      api().syncBoardFromAdisyon(hedef, data);
                    }
                    api().saveAdisyonSnapshot(kaynak, api().emptyAdisyonPayload());
                    api().syncBoardFromAdisyon(kaynak, api().emptyAdisyonPayload());
                  })
                  .catch(function () {});
              } catch (eBg) {
                /* ignore */
              }
              try {
                if (window.GmHost && typeof window.GmHost.lanBroadcast === 'function') {
                  var srcM = null;
                  var dstM = null;
                  try {
                    var boot = api() && typeof api().peekBootstrap === 'function' ? api().peekBootstrap() : null;
                    ((boot && boot.masalar) || []).forEach(function (m) {
                      var id = Number(m.id || m.masa_id);
                      if (id === Number(kaynak)) srcM = m;
                      if (id === Number(hedef)) dstM = m;
                    });
                  } catch (eOcc) {}
                  window.GmHost.lanBroadcast('masa_guncelle', {
                    changed: true,
                    source: 'pos',
                    masa_id: hedef,
                    kaynak_id: kaynak,
                    hedef_id: hedef,
                    kaynak_adisyon_adet: srcM ? Number(srcM.adisyon_adet) || 0 : 0,
                    hedef_adisyon_adet: dstM ? Number(dstM.adisyon_adet) || 0 : 0,
                    kaynak_masa_toplam: srcM ? Number(srcM.masa_toplam) || 0 : 0,
                    hedef_masa_toplam: dstM ? Number(dstM.masa_toplam) || 0 : 0,
                  });
                }
              } catch (eLanBc) {}
            },
            onFailMsg: function (raw) {
              if (String(raw || '').toLowerCase() === 'bagli_masa') {
                aktarimEngelliUyar();
                return '';
              }
              return raw || 'Aktarım yapılamadı!';
            },
            onUndo: function () {
              try {
                if (adisyonUndoFrom) {
                  api().saveAdisyonSnapshot(kaynak, adisyonUndoFrom);
                  api().syncBoardFromAdisyon(kaynak, adisyonUndoFrom);
                }
                if (adisyonUndoTo) {
                  api().saveAdisyonSnapshot(hedef, adisyonUndoTo);
                  api().syncBoardFromAdisyon(hedef, adisyonUndoTo);
                } else if (adisyonUndoFrom) {
                  api().saveAdisyonSnapshot(hedef, api().emptyAdisyonPayload());
                  api().syncBoardFromAdisyon(hedef, api().emptyAdisyonPayload());
                }
              } catch (eUndoAd) {
                /* ignore */
              }
            },
            optimistic: function () {
              patchMasalarLocal(el, function (rows) {
                var src = null;
                var dst = null;
                rows.forEach(function (m) {
                  if (Number(m.id) === Number(kaynak)) src = m;
                  if (Number(m.id) === Number(hedef)) dst = m;
                });
                if (!src || !dst) return;
                dst.adisyon_adet = (Number(dst.adisyon_adet) || 0) + srcAdet;
                dst.masa_toplam =
                  Math.round(((Number(dst.masa_toplam) || 0) + srcToplam) * 100) / 100;
                dst.durum = 'dolu';
                src.adisyon_adet = 0;
                src.masa_toplam = 0;
                src.durum = src.rezerve ? 'rezerve' : 'bos';
                src.oturma_baslangic = null;
              });
              try {
                api().transferAdisyonLocal(kaynak, hedef);
              } catch (eTr) {
                /* ignore */
              }
            },
          }
        );
      });
    }

    var boardAdet = Number(a && a.adisyon_adet) || 0;
    var boardToplam = Number(a && a.masa_toplam) || 0;
    if (boardAdet > 0 || boardToplam > 0.009) {
      proceed(boardAdet, boardToplam);
      return;
    }
    // Board boş ama yerel adisyon olabilir (offline gönderim)
    api()
      .resolveOfflineAdisyon(kaynak)
      .then(function (off) {
        if (off && off.ok && off.listele) {
          var sum = api().summaryFromListele(off.listele);
          if (sum.busy) {
            proceed(sum.adisyon_adet, sum.masa_toplam);
            return;
          }
        }
        toast('Kaynak masada açık adisyon yok', 'info');
      })
      .catch(function () {
        toast('Kaynak masada açık adisyon yok', 'info');
      });
  }

  function reorderMasalar(el, kaynak, hedef) {
    if (String(state.filtre || 'tumu') !== 'tumu' || String(state.katId || 'tumu') !== 'tumu') {
      toast('Sıralama için tüm kat / tüm filtre görünümüne geçin', 'info');
      return;
    }
    var list = ((state.data && state.data.masalar) || []).slice();
    var from = list.findIndex(function (m) {
      return Number(m.id) === Number(kaynak);
    });
    var to = list.findIndex(function (m) {
      return Number(m.id) === Number(hedef);
    });
    if (from < 0 || to < 0) return;
    var item = list.splice(from, 1)[0];
    list.splice(to, 0, item);
    var sira = list.map(function (m) {
      return m.id;
    });
    runMasaOp(
      el,
      { islem: 'sira_guncelle', sira: sira },
      {
        okMsg: 'Sıra kaydedildi',
        optimistic: function () {
          patchMasalarLocal(el, function (rows, data) {
            data.masalar = list;
          });
        },
      }
    );
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.masalar = {
    name: 'masalar',
    path: '/masalar',
    mount: function (el, params, query) {
      state.destroyed = false;
      state.katId = 'tumu';
      state.filtre = 'tumu';
      state.reserveMode = false;
      state.editMode = false;
      state.linkMode = false;
      state.selectedReserve = {};
      state.selectedLink = {};
      state.mobileTransfer = false;
      state.transferSourceId = 0;
      state.transferSourceName = '';
      query = query || {};
      var mode = String(query.mode || query.rezerve || '').toLowerCase();
      state.pendingReserveMode = mode === 'rezerve' || mode === '1' || mode === 'true';
      document.body.classList.remove('gm-pro-ms-transfer-mode');
      // Önceki sayfa gezintisinden kalan kilit / yarım istek temizlensin
      state.loadInflight = null;
      state.loadSeq = (state.loadSeq || 0) + 1;
      state.boardFp = '';
      document.body.classList.add('gm-pro-masalar-body', 'gm-route-fullscreen');
      try {
        if (window.GmLazyPages && typeof window.GmLazyPages.ensureMasaDetay === 'function') {
          window.GmLazyPages.ensureMasaDetay();
        }
      } catch (eWarmMd) {
        /* ignore */
      }
      document.body.classList.remove(
        'gm-route-dashboard',
        'gm-pro-ms-edit-mode',
        'gm-pro-hizli-body',
        'gm-pro-masa-detay-body',
        'cart-open'
      );
      renderShell(el);
      renderActions(el);
      renderFilters(el);
      state._onAccessUpdated = function () {
        if (state.destroyed) return;
        applyMasalarAccess(el);
        renderActions(el);
      };
      window.addEventListener('gm-access-updated', state._onAccessUpdated);
      if (api().pushMusteriEkranIdle) {
        api().pushMusteriEkranIdle();
      } else if (api().sendEkranSinyal) {
        api().sendEkranSinyal('ana_ekran', 0);
      }
      // Önce disk/bellek cache (kapatma sonrası bos), sonra gerekirse eski state, sonra ağ
      tryPaintLocal(el).then(function (painted) {
        if (state.destroyed) return;
        if (!painted && state.data && state.data.ok && Array.isArray(state.data.masalar)) {
          applyBoardData(el, state.data, { netLabel: 'ÖNBELLEK', force: true });
        }
        load(el, { silent: !!(state.data && state.data.masalar), force: true });
      });
      startLiveWatch(el);
      try {
        if (window.GmIsGunu && typeof window.GmIsGunu.maybePromptGunSonu === 'function') {
          window.GmIsGunu.maybePromptGunSonu({ source: 'masalar' });
        }
      } catch (eIg) {
        /* ignore */
      }
      try {
        if (typeof api().flushOutbox === 'function') api().flushOutbox();
      } catch (eFl) {
        /* ignore */
      }
    },
    unmount: function () {
      state.destroyed = true;
      state.liveGen += 1;
      state.loadInflight = null;
      state.loadSeq = (state.loadSeq || 0) + 1;
      if (state.timer) {
        window.clearInterval(state.timer);
        state.timer = null;
      }
      if (state.liveFastTimer) {
        window.clearInterval(state.liveFastTimer);
        state.liveFastTimer = null;
      }
      if (state.oturmaTickTimer) {
        window.clearInterval(state.oturmaTickTimer);
        state.oturmaTickTimer = null;
      }
      if (state._onBoardUpdated) {
        window.removeEventListener('gm-board-updated', state._onBoardUpdated);
        state._onBoardUpdated = null;
      }
      if (state._onLiveUpdated) {
        window.removeEventListener('gm-live-updated', state._onLiveUpdated);
        state._onLiveUpdated = null;
      }
      if (state._onLanTasi) {
        window.removeEventListener('gm-lan-masa-tasi', state._onLanTasi);
        state._onLanTasi = null;
      }
      if (state._onAccessUpdated) {
        window.removeEventListener('gm-access-updated', state._onAccessUpdated);
        state._onAccessUpdated = null;
      }
      document.body.classList.remove(
        'gm-pro-masalar-body',
        'gm-route-fullscreen',
        'gm-pro-ms-edit-mode',
        'gm-pro-ms-transfer-mode'
      );
      document.body.removeAttribute('data-pro-ms-view');
      state.mobileTransfer = false;
      state.transferSourceId = 0;
      state.transferSourceName = '';
    },
  };
})(window);
