/**
 * Ürünler — native POS (web panel görünümü)
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-urunler-body';
  /** Web panel (urun-alerjen-helper) ile birebir kodlar */
  var ALERJEN_GRUPLAR = [
    { id: 'zorunlu', label: 'Yasal zorunlu alerjenler (AB / Türkiye)' },
    { id: 'tahil', label: 'Tahıllar ve gluten kaynakları' },
    { id: 'kuruyemis', label: 'Kuruyemişler' },
    { id: 'deniz', label: 'Deniz ürünleri (detay)' },
    { id: 'diger', label: 'Diğer yaygın alerjen ve hassasiyetler' },
  ];
  var ALERJENLER = [
    { id: 'gluten', grup: 'zorunlu', label: 'Gluten', ad: 'Gluten içeren tahıllar: buğday, arpa, çavdar, yulaf ve türevleri' },
    { id: 'kabuklu_deniz', grup: 'zorunlu', label: 'Kabuklu deniz', ad: 'Karides, yengeç, ıstakoz, kerevit ve benzeri kabuklular' },
    { id: 'yumurta', grup: 'zorunlu', label: 'Yumurta', ad: 'Yumurta ve yumurta içeren ürünler' },
    { id: 'balik', grup: 'zorunlu', label: 'Balık', ad: 'Balık ve balık ürünleri' },
    { id: 'yer_fistigi', grup: 'zorunlu', label: 'Yer fıstığı', ad: 'Yer fıstığı ve yer fıstığı yağı / ezmesi' },
    { id: 'soya', grup: 'zorunlu', label: 'Soya', ad: 'Soya fasulyesi, soya unu, soya sosu, tofu' },
    { id: 'sut', grup: 'zorunlu', label: 'Süt', ad: 'Süt ve süt ürünleri: peynir, yoğurt, krema, tereyağı' },
    { id: 'sert_kabuk', grup: 'zorunlu', label: 'Kuruyemiş', ad: 'Badem, fındık, ceviz, kaju, antep fıstığı ve benzeri' },
    { id: 'kereviz', grup: 'zorunlu', label: 'Kereviz', ad: 'Kereviz sapı, yaprağı, tohumu ve kereviz tuzu' },
    { id: 'hardal', grup: 'zorunlu', label: 'Hardal', ad: 'Hardal tohumu, hardal sosu ve hardal yağı' },
    { id: 'susam', grup: 'zorunlu', label: 'Susam', ad: 'Susam tohumu, susam yağı, tahin' },
    { id: 'sulfit', grup: 'zorunlu', label: 'Sülfit', ad: 'Kükürt dioksit ve sülfitler (10 mg/kg üzeri)' },
    { id: 'aci_bakla', grup: 'zorunlu', label: 'Acı bakla', ad: 'Acı bakla (lupin) ve lupin unu' },
    { id: 'yumusakca', grup: 'zorunlu', label: 'Yumuşakça', ad: 'Midye, istiridye, kalamar, ahtapot, salyangoz' },
    { id: 'bugday', grup: 'tahil', label: 'Buğday', ad: 'Buğday, un, bulgur, erişte, yufka' },
    { id: 'arpa', grup: 'tahil', label: 'Arpa', ad: 'Arpa, arpa maltı' },
    { id: 'cavdar', grup: 'tahil', label: 'Çavdar', ad: 'Çavdar ve çavdar unu / ekmeği' },
    { id: 'yulaf', grup: 'tahil', label: 'Yulaf', ad: 'Yulaf ve yulaf ezmesi' },
    { id: 'misir', grup: 'tahil', label: 'Mısır', ad: 'Mısır, mısır unu, mısır nişastası' },
    { id: 'pirinc', grup: 'tahil', label: 'Pirinç', ad: 'Pirinç ve pirinç unu / nişastası' },
    { id: 'badem', grup: 'kuruyemis', label: 'Badem', ad: 'Badem ve badem unu / sütü' },
    { id: 'findik', grup: 'kuruyemis', label: 'Fındık', ad: 'Fındık ve fındık ezmesi' },
    { id: 'ceviz', grup: 'kuruyemis', label: 'Ceviz', ad: 'Ceviz ve ceviz yağı' },
    { id: 'kaju', grup: 'kuruyemis', label: 'Kaju', ad: 'Kaju ve kaju kreması' },
    { id: 'antep_fistigi', grup: 'kuruyemis', label: 'Antep fıstığı', ad: 'Antep fıstığı (pistachio)' },
    { id: 'pikan_cevizi', grup: 'kuruyemis', label: 'Pikan', ad: 'Pikan cevizi' },
    { id: 'hindistan_cevizi', grup: 'kuruyemis', label: 'Hindistan cevizi', ad: 'Hindistan cevizi ve sütü / yağı' },
    { id: 'karides', grup: 'deniz', label: 'Karides', ad: 'Karides ve karides ürünleri' },
    { id: 'yengec', grup: 'deniz', label: 'Yengeç', ad: 'Yengeç ve yengeç eti' },
    { id: 'istakoz', grup: 'deniz', label: 'Istakoz', ad: 'Istakoz ve ıstakoz ürünleri' },
    { id: 'kalamar', grup: 'deniz', label: 'Kalamar', ad: 'Kalamar ve kalamar halkası' },
    { id: 'ahtapot', grup: 'deniz', label: 'Ahtapot', ad: 'Ahtapot salatası / ızgara' },
    { id: 'midye', grup: 'deniz', label: 'Midye', ad: 'Midye (tava, dolma)' },
    { id: 'istiridye', grup: 'deniz', label: 'İstiridye', ad: 'İstiridye ve istiridye sosu' },
    { id: 'somon', grup: 'deniz', label: 'Somon', ad: 'Somon ve somon fümesi' },
    { id: 'ton_baligi', grup: 'deniz', label: 'Ton balığı', ad: 'Ton balığı (taze veya konserve)' },
    { id: 'laktoz', grup: 'diger', label: 'Laktoz', ad: 'Laktoz (süt şekeri)' },
    { id: 'kakao', grup: 'diger', label: 'Kakao', ad: 'Kakao ve çikolata' },
    { id: 'maya', grup: 'diger', label: 'Maya', ad: 'Maya ve mayalı hamur işleri' },
    { id: 'domates', grup: 'diger', label: 'Domates', ad: 'Domates, salça, ketçap' },
    { id: 'sarimsak', grup: 'diger', label: 'Sarımsak', ad: 'Sarımsak ve sarımsak tozu' },
    { id: 'sogan', grup: 'diger', label: 'Soğan', ad: 'Soğan, pırasa ve soğan tozu' },
    { id: 'aci_biber', grup: 'diger', label: 'Acı biber', ad: 'Acı biber, pul biber, acı sos' },
    { id: 'kuskonmaz', grup: 'diger', label: 'Kuşkonmaz', ad: 'Kuşkonmaz' },
    { id: 'bal', grup: 'diger', label: 'Bal', ad: 'Bal ve arı ürünleri' },
    { id: 'et', grup: 'diger', label: 'Kırmızı et', ad: 'Sığır, dana, kuzu eti' },
    { id: 'tavuk', grup: 'diger', label: 'Tavuk', ad: 'Tavuk, hindi ve kümes hayvanı' },
    { id: 'domuz', grup: 'diger', label: 'Domuz', ad: 'Domuz eti ve domuz ürünleri' },
    { id: 'nisasta', grup: 'diger', label: 'Nişasta', ad: 'Nişasta (kızartma kaplaması vb.)' },
    { id: 'seker', grup: 'diger', label: 'Şeker', ad: 'Şeker ve tatlandırıcılar' },
    { id: 'karabiber', grup: 'diger', label: 'Karabiber', ad: 'Karabiber ve karabiber sosu' },
    { id: 'vanilya', grup: 'diger', label: 'Vanilya', ad: 'Vanilya ve vanilin aroması' },
    { id: 'tereyagi', grup: 'diger', label: 'Tereyağı', ad: 'Tereyağı ve tereyağlı ürünler' },
    { id: 'hububat', grup: 'diger', label: 'Hububat', ad: 'Hububat karışımları ve çok tahıllı unlar' },
  ];
  var ALERJEN_ALIAS = {
    kabuklular: 'kabuklu_deniz',
    fistik: 'yer_fistigi',
    sert_kabuklu: 'sert_kabuk',
  };
  var state = {
    destroyed: false,
    rootEl: null,
    mode: 'list',
    q: '',
    kat: 'all',
    stok: 'all',
    varyasyon: 'all',
    resim: 'all',
    indirim: 'all',
    platform: 'all',
    rows: [],
    kategoriler: [],
    ozet: null,
    meta: {},
    slug: 'default',
    editing: null,
    pendingGorsel: null,
    sekme: 'urunler',
    quill: null,
    tickTimer: null,
    searchTimer: null,
    lastCheckedIndex: null,
    keyHandler: null,
    rowsFp: '',
    renderGen: 0,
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

  function tickTime() {
    var el = document.getElementById('gmProUrTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function isFail(data) {
    return !data || data.ok === false || data.durum === 'hata';
  }

  function urun(fields) {
    return api().postForm('/islem/urun-islem.php', fields || {}, { timeoutMs: 20000 });
  }

  function stripHtml(s) {
    var t = String(s == null ? '' : s);
    t = t.replace(/<\s*br\s*\/?\s*>/gi, '\n').replace(/<\s*\/\s*p\s*>/gi, '\n');
    t = t.replace(/<[^>]+>/g, ' ');
    return t.replace(/\s+/g, ' ').trim();
  }

  function katAdOf(id) {
    var hit = (state.kategoriler || []).find(function (k) {
      return Number(k.id) === Number(id);
    });
    return hit ? hit.ad || hit.kategori_adi || '' : '';
  }

  function imgUrl(u) {
    if (!u) return '';
    var direct = String((typeof u === 'string' ? '' : u.gorsel_url) || '').trim();
    var g = typeof u === 'string' ? u : String(u.gorsel || '').trim();
    if (direct && api() && typeof api().mediaUrl === 'function') return api().mediaUrl(direct) || direct;
    if (direct) return direct;
    if (!g || !api() || typeof api().mediaUrl !== 'function') return '';
    if (/^https?:\/\//i.test(g) || g.charAt(0) === '/') return api().mediaUrl(g) || g;
    return api().mediaUrl(
      '/img/urunler/' + encodeURIComponent(state.slug || 'default') + '/' + encodeURIComponent(g)
    );
  }

  function alerjenKodlari(u) {
    var raw = (u && (u.alerjen_kodlari || u.alerjenler)) || [];
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch (e) {
        raw = raw.split(/[,\s]+/);
      }
    }
    if (!Array.isArray(raw)) return [];
    var seen = {};
    var out = [];
    raw.forEach(function (x) {
      var k = String(x || '')
        .trim()
        .toLowerCase();
      if (ALERJEN_ALIAS[k]) k = ALERJEN_ALIAS[k];
      if (!k || seen[k]) return;
      seen[k] = true;
      out.push(k);
    });
    return out;
  }

  function beslenmeKalemleri(u) {
    var list = (u && u.beslenme_kalemleri) || [];
    if (!Array.isArray(list) || !list.length) {
      var ic = String((u && u.icerik) || '').trim();
      var kal = u && u.kalori != null && Number(u.kalori) > 0 ? Number(u.kalori) : null;
      if (ic || kal) return [{ metin: ic || 'Porsiyon', kalori: kal }];
      return [{ metin: '', kalori: null }];
    }
    return list.map(function (k) {
      return {
        metin: String((k && k.metin) || ''),
        kalori: k && k.kalori != null && Number(k.kalori) > 0 ? Number(k.kalori) : null,
      };
    });
  }

  function beslenmeSatirHtml(k) {
    k = k || { metin: '', kalori: null };
    return (
      '<div class="gm-ur-bes-row" data-beslenme-row>' +
      '<input type="text" name="beslenme_kalem_metin[]" maxlength="200" autocomplete="off" placeholder="Örn: 200 gr dana et" value="' +
      esc(k.metin || '') +
      '">' +
      '<input type="number" name="beslenme_kalem_kalori[]" class="gm-ur-bes-kcal" min="0" max="9999" placeholder="kcal" inputmode="numeric" value="' +
      (k.kalori != null && Number(k.kalori) > 0 ? esc(String(k.kalori)) : '') +
      '">' +
      '<button type="button" class="gm-ur-bes-sil" title="Satırı sil"><i class="fa-solid fa-trash-can"></i></button>' +
      '</div>'
    );
  }

  function alerjenSectionHtml(secili) {
    var html = '';
    ALERJEN_GRUPLAR.forEach(function (g) {
      var items = ALERJENLER.filter(function (a) {
        return a.grup === g.id;
      });
      if (!items.length) return;
      html +=
        '<div class="gm-ur-al-grup"><h4>' +
        esc(g.label) +
        '</h4><div class="gm-ur-alerjen">';
      items.forEach(function (a) {
        var on = secili.indexOf(a.id) >= 0;
        html +=
          '<label class="gm-ur-al' +
          (on ? ' is-on' : '') +
          '" title="' +
          esc(a.ad) +
          '"><input type="checkbox" name="alerjen" value="' +
          esc(a.id) +
          '"' +
          (on ? ' checked' : '') +
          '><span><strong>' +
          esc(a.label) +
          '</strong><small>' +
          esc(a.ad) +
          '</small></span></label>';
      });
      html += '</div></div>';
    });
    return html;
  }

  function onDocClick(e) {
    if (e.target.closest('#gm-ur-root')) return;
    if (e.target.closest('#gm-ur-edit-overlay') || e.target.closest('#urunEditModal') || e.target.closest('#bulkPriceModal') || e.target.closest('#bulkStockModal')) {
      onRootClick(e);
    }
  }

  function refreshBoot() {
    try {
      if (api() && typeof api().invalidateBootstrap === 'function') api().invalidateBootstrap();
      if (api() && typeof api().fetchBootstrap === 'function') {
        api().fetchBootstrap({ force: true }).catch(function () {});
      }
    } catch (e) {}
  }

  function chrome() {
    return (
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'ÜRÜNLER' }) : '') +
      '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProUrTime">--:--</div>' +
      '</div></header>'
    );
  }

  function katOptions(selected, emptyLabel, emptyVal) {
    var ev = emptyVal != null ? emptyVal : '0';
    var html = '<option value="' + esc(ev) + '">' + esc(emptyLabel || 'Tüm Kategoriler') + '</option>';
    (state.kategoriler || []).forEach(function (k) {
      html +=
        '<option value="' +
        esc(String(k.id)) +
        '"' +
        (String(selected) === String(k.id) ? ' selected' : '') +
        '>' +
        esc(k.ad || k.kategori_adi || '') +
        '</option>';
    });
    return html;
  }

  function meta() {
    return state.meta || {};
  }

  function filterCount() {
    var n = 0;
    if (state.kat && state.kat !== 'all' && Number(state.kat) > 0) n++;
    if (state.stok && state.stok !== 'all') n++;
    if (state.varyasyon && state.varyasyon !== 'all') n++;
    if (state.resim && state.resim !== 'all') n++;
    if (state.indirim && state.indirim !== 'all') n++;
    if (state.platform && state.platform !== 'all') n++;
    if (state.q) n++;
    return n;
  }

  function aktifFiltreChipHtml() {
    var chips = [];
    function chip(param, etiket, icon) {
      chips.push(
        '<button type="button" class="group inline-flex items-center gap-2 px-3 py-2 rounded-full bg-white text-slate-700 border border-slate-100 text-[11px] font-black hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors shadow-sm" data-remove-filter="' +
          esc(param) +
          '"><i class="fa-solid ' +
          esc(icon) +
          ' opacity-70"></i><span>' +
          esc(etiket) +
          '</span><i class="fa-solid fa-xmark opacity-50 group-hover:opacity-100 ml-1"></i></button>'
      );
    }
    if (state.kat && state.kat !== 'all' && Number(state.kat) > 0) {
      chip('kategori', 'Kategori: ' + (katAdOf(state.kat) || state.kat), 'fa-layer-group');
    }
    if (state.stok === '1' || state.stok === '0') {
      chip('stok', 'Stok: ' + (state.stok === '1' ? 'Stokta Var' : 'Tükendi'), 'fa-box');
    }
    if (state.varyasyon === 'var' || state.varyasyon === 'yok') {
      chip('varyasyon', 'Varyasyon: ' + (state.varyasyon === 'var' ? 'Varyasyonlu' : 'Varyasyonsuz'), 'fa-sliders');
    }
    if (state.resim === 'var' || state.resim === 'yok') {
      chip('resim', state.resim === 'yok' ? 'Resimsiz' : 'Resimli', 'fa-image');
    }
    if (state.indirim === 'var' || state.indirim === 'yok') {
      chip('indirim', state.indirim === 'var' ? 'İndirimli' : 'İndirimsiz', 'fa-tag');
    }
    var pf = meta().platform_filtre_secenekleri || {};
    if (state.platform && state.platform !== 'all' && pf[state.platform]) {
      chip('platform', 'Platform: ' + pf[state.platform], 'fa-plug');
    }
    if (state.q) chip('q', 'Arama: "' + state.q + '"', 'fa-magnifying-glass');
    if (!chips.length) {
      return '<span class="text-[11px] font-bold text-slate-400 italic flex items-center gap-2 px-2"><i class="fa-solid fa-circle-info"></i> Filtre uygulanmadı, tüm ürünler gösteriliyor.</span>';
    }
    return (
      chips.join('') +
      '<button type="button" id="gm-ur-filtre-temizle" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-rose-600 border-2 border-rose-100 text-[11px] font-black hover:bg-rose-500 hover:border-rose-500 hover:text-white transition-all shadow-sm ml-auto"><i class="fa-solid fa-trash-can"></i> Temizle</button>'
    );
  }

  function platformFiltreSelect() {
    var opts = meta().platform_filtre_secenekleri || {};
    var keys = Object.keys(opts);
    if (!keys.length) return '';
    var html =
      '<div><label class="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2 ml-1"><i class="fa-solid fa-plug opacity-50 mr-1"></i> Platform eşleşmesi</label>' +
      '<select name="platform" id="gm-ur-platform" class="custom-select w-full px-4 py-3.5 bg-slate-50 border border-slate-100 hover:border-slate-200 rounded-full text-sm font-semibold text-slate-800">' +
      '<option value="all"' +
      (state.platform === 'all' ? ' selected' : '') +
      '>Tüm ürünler</option>';
    keys.forEach(function (k) {
      html +=
        '<option value="' +
        esc(k) +
        '"' +
        (state.platform === k ? ' selected' : '') +
        '>' +
        esc(opts[k]) +
        '</option>';
    });
    return html + '</select></div>';
  }

  function tabsHtml(active) {
    if (!meta().platform_modul && active !== 'platform-eslestir') return '';
    return (
      '<nav class="bg-white p-2 rounded-[20px] border border-slate-100 shadow-sm mb-6 inline-flex" aria-label="Ürün sayfa sekmeleri">' +
      '<div class="urun-sekme-tabs">' +
      '<button type="button" class="urun-sekme-tab' +
      (active === 'urunler' ? ' active' : '') +
      '" data-sekme="urunler"><i class="fa-solid fa-burger"></i><span>Ürünler</span></button>' +
      '<button type="button" class="urun-sekme-tab' +
      (active === 'platform-eslestir' ? ' active' : '') +
      '" data-sekme="platform-eslestir"><i class="fa-solid fa-link"></i><span>Platform Menü Eşleştirme</span></button>' +
      '</div></nav>'
    );
  }

  function listShell() {
    var n = filterCount();
    var collapsed = false;
    try {
      collapsed = localStorage.getItem('gm_urunler_filter_collapsed') === '1';
    } catch (e) {}
    var tabs = tabsHtml('urunler');
    return (
      '<div class="gm-pro-urunler" id="gm-ur-root">' +
      chrome() +
      '<main class="main-content relative">' +
      tabs +
      '<div class="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-8">' +
      '<div><p class="text-sm font-bold text-slate-500 mb-1">Menü yönetimi</p>' +
      '<h1 class="text-3xl md:text-4xl font-black text-slate-900 tracking-tight">Ürünler</h1>' +
      '<p class="text-slate-500 text-sm font-medium mt-1.5">Seçin, filtreleyin ve toplu güncelleyin.</p></div>' +
      '<div class="flex flex-wrap items-center gap-2">' +
      '<a href="#/toplu-stok" class="inline-flex items-center justify-center gap-2 h-11 px-4 bg-white rounded-full shadow-sm border border-slate-100 text-slate-700 hover:text-slate-900 hover:border-slate-200 text-xs font-bold"><i class="fa-solid fa-boxes-stacked text-slate-500"></i> Toplu Stok</a>' +
      '<a href="#/toplu-urun-aktar" class="inline-flex items-center justify-center gap-2 h-11 px-4 bg-white rounded-full shadow-sm border border-slate-100 text-slate-700 hover:text-slate-900 hover:border-slate-200 text-xs font-bold"><i class="fa-solid fa-file-import text-slate-500"></i> Toplu Aktar</a>' +
      '<button type="button" data-act="kategori-fiyat" class="inline-flex items-center justify-center gap-2 h-11 px-4 bg-white rounded-full shadow-sm border border-slate-100 text-slate-700 hover:text-slate-900 hover:border-slate-200 text-xs font-bold"><i class="fa-solid fa-layer-group text-slate-500"></i> Kategori Fiyat</button>' +
      '<button type="button" id="gm-ur-yeni" class="inline-flex items-center justify-center gap-2 h-11 px-5 bg-slate-900 text-white rounded-full text-xs font-black shadow-sm hover:bg-slate-800"><i class="fa-solid fa-plus"></i> Yeni Ürün</button>' +
      '</div></div>' +
      '<div class="bg-white p-5 sm:p-6 rounded-[20px] border border-slate-100 shadow-sm mb-8' +
      (collapsed ? ' collapsed' : '') +
      '" id="filterPanel">' +
      '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4" id="filterPanelHeader">' +
      '<div class="flex items-center gap-3 flex-1"><h2 class="text-base font-black text-slate-800 flex items-center gap-2">' +
      '<span class="w-9 h-9 rounded-full bg-slate-50 text-slate-600 flex items-center justify-center"><i class="fa-solid fa-sliders text-sm"></i></span> Filtrele</h2>' +
      '<span id="filterCountBadge" class="' +
      (n ? '' : 'hidden ') +
      'inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-slate-900 text-white text-[11px] font-black shadow-sm">' +
      n +
      '</span></div>' +
      '<div class="flex items-center gap-3 flex-1 sm:justify-end">' +
      '<div class="p-3 rounded-2xl bg-amber-50 border border-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-1 sm:flex-none filter-amber-note">' +
      '<p class="text-xs text-amber-900 font-semibold leading-relaxed"><i class="fa-solid fa-triangle-exclamation text-amber-600 mr-1.5"></i> Alerjen işaretleyin; QR menüde otomatik gösterilir.</p>' +
      '<button type="button" data-act="alerjen-ayar" class="shrink-0 text-[11px] font-black uppercase text-amber-700 hover:text-slate-900 transition-colors bg-white px-3 py-1.5 rounded-full border border-amber-200 shadow-sm">Alerjen ayarları →</button>' +
      '</div>' +
      '<button type="button" id="filterToggleBtn" class="shrink-0 w-10 h-10 rounded-full bg-white hover:bg-slate-50 border border-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-all shadow-sm" aria-expanded="' +
      (collapsed ? 'false' : 'true') +
      '"><i id="filterToggleIcon" class="fa-solid fa-chevron-up text-sm transition-transform duration-300"></i></button>' +
      '</div></div>' +
      '<div id="filterPanelBody" class="filter-panel-body mt-5">' +
      '<form id="filterForm" class="space-y-4" onsubmit="return false;">' +
      '<div class="relative group/input"><div class="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400"><i class="fa-solid fa-magnifying-glass text-lg"></i></div>' +
      '<input type="text" name="q" id="gm-ur-q" value="' +
      esc(state.q) +
      '" placeholder="Ürün adı, açıklama veya barkod ile arayın..." class="w-full pl-12 pr-4 py-3.5 bg-slate-50 border border-slate-100 hover:border-slate-200 rounded-full text-sm font-semibold text-slate-800 focus:outline-none focus:border-slate-800 focus:bg-white shadow-sm placeholder:text-slate-400"></div>' +
      '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">' +
      '<div><label class="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2 ml-1"><i class="fa-solid fa-layer-group opacity-50 mr-1"></i> Kategori</label>' +
      '<select name="kategori" id="gm-ur-kat" class="custom-select w-full px-4 py-3.5 bg-slate-50 border border-slate-100 rounded-full text-sm font-semibold text-slate-800">' +
      katOptions(state.kat, 'Tüm Kategoriler', 'all') +
      '</select></div>' +
      '<div><label class="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2 ml-1"><i class="fa-solid fa-box opacity-50 mr-1"></i> Stok Durumu</label>' +
      '<select name="stok" id="gm-ur-stok" class="custom-select w-full px-4 py-3.5 bg-slate-50 border border-slate-100 rounded-full text-sm font-semibold text-slate-800">' +
      '<option value="all"' +
      (state.stok === 'all' ? ' selected' : '') +
      '>Tümü</option>' +
      '<option value="1"' +
      (state.stok === '1' ? ' selected' : '') +
      '>Stokta Var</option>' +
      '<option value="0"' +
      (state.stok === '0' ? ' selected' : '') +
      '>Tükendi</option></select></div>' +
      '<div><label class="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2 ml-1"><i class="fa-solid fa-sliders opacity-50 mr-1"></i> Varyasyon</label>' +
      '<select name="varyasyon" id="gm-ur-varyasyon" class="custom-select w-full px-4 py-3.5 bg-slate-50 border border-slate-100 rounded-full text-sm font-semibold text-slate-800"' +
      (meta().varyasyon_sema ? '' : ' disabled') +
      '>' +
      '<option value="all"' +
      (state.varyasyon === 'all' ? ' selected' : '') +
      '>Tümü</option>' +
      '<option value="var"' +
      (state.varyasyon === 'var' ? ' selected' : '') +
      '>Varyasyonlu</option>' +
      '<option value="yok"' +
      (state.varyasyon === 'yok' ? ' selected' : '') +
      '>Varyasyonsuz</option></select></div>' +
      '<div><label class="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2 ml-1"><i class="fa-solid fa-image opacity-50 mr-1"></i> Görsel</label>' +
      '<select name="resim" id="gm-ur-resim" class="custom-select w-full px-4 py-3.5 bg-slate-50 border border-slate-100 rounded-full text-sm font-semibold text-slate-800">' +
      '<option value="all"' +
      (state.resim === 'all' ? ' selected' : '') +
      '>Tümü</option>' +
      '<option value="yok"' +
      (state.resim === 'yok' ? ' selected' : '') +
      '>Resimsiz</option>' +
      '<option value="var"' +
      (state.resim === 'var' ? ' selected' : '') +
      '>Resimli</option></select></div>' +
      '<div><label class="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2 ml-1"><i class="fa-solid fa-tag opacity-50 mr-1"></i> İndirim</label>' +
      '<select name="indirim" id="gm-ur-indirim" class="custom-select w-full px-4 py-3.5 bg-slate-50 border border-slate-100 rounded-full text-sm font-semibold text-slate-800">' +
      '<option value="all"' +
      (state.indirim === 'all' ? ' selected' : '') +
      '>Tümü</option>' +
      '<option value="var"' +
      (state.indirim === 'var' ? ' selected' : '') +
      '>İndirimli</option>' +
      '<option value="yok"' +
      (state.indirim === 'yok' ? ' selected' : '') +
      '>İndirimsiz</option></select></div></div>' +
      platformFiltreSelect() +
      '<div class="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 mt-2" id="activeFiltersContainer">' +
      aktifFiltreChipHtml() +
      '</div></form></div></div>' +
      '<div id="urunAlanContainer">' +
      '<div id="gm-ur-secim-bar"></div>' +
      '<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 pb-2" id="urunGrid">' +
      '<div class="col-span-full py-16 text-center text-slate-400 font-bold">Yükleniyor…</div>' +
      '</div></div></main>' +
      selectionBarHtml() +
      bulkPriceModalHtml() +
      bulkStockModalHtml() +
      '</div>'
    );
  }

  function selectionBarHtml() {
    return (
      '<div id="selectionBar" class="fab-container bg-slate-900/95 backdrop-blur-md shadow-2xl border border-slate-700 text-white rounded-xl sm:rounded-2xl flex flex-row flex-wrap items-center" role="region" aria-label="Seçili ürün işlemleri">' +
      '<div class="flex items-center gap-2 shrink-0 mr-1"><div class="w-7 h-7 rounded-full bg-white text-slate-900 flex items-center justify-center font-black text-xs" id="selectedCount">0</div>' +
      '<span class="text-xs sm:text-sm font-bold text-slate-200 whitespace-nowrap">seçili</span></div>' +
      '<div class="fab-actions flex flex-1 items-center gap-1.5 min-w-0 justify-end sm:justify-center">' +
      '<button type="button" data-act="fab-fiyat" class="px-2.5 sm:px-3 py-1.5 bg-slate-800 hover:bg-slate-900 rounded-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"><i class="fa-solid fa-tag text-[10px]"></i> Fiyat</button>' +
      '<button type="button" data-act="fab-stok" class="px-2.5 sm:px-3 py-1.5 bg-slate-800 hover:bg-emerald-600 rounded-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"><i class="fa-solid fa-box-open text-[10px]"></i> Stok</button>' +
      (meta().ai_foto
        ? '<button type="button" data-act="fab-ai" class="px-2.5 sm:px-3 py-1.5 bg-slate-800 hover:bg-violet-600 rounded-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"><i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i> Ai Foto</button>'
        : '') +
      '</div>' +
      '<button type="button" data-act="secim-kapat" class="text-slate-400 hover:text-rose-400 font-bold text-[11px] sm:text-xs shrink-0 px-1 py-1.5"><i class="fa-solid fa-xmark"></i></button></div>'
    );
  }

  function bulkPriceModalHtml() {
    return (
      '<div id="bulkPriceModal" class="fixed inset-0 z-[9999] hidden">' +
      '<div class="absolute inset-0 bg-slate-900/40 modal-blur opacity-0 transition-opacity duration-300" id="bulkModalOverlay" data-act="close-price"></div>' +
      '<div class="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:p-0">' +
      '<div id="bulkModalContent" class="relative bg-white rounded-[32px] overflow-hidden text-left shadow-2xl transform scale-95 opacity-0 transition-all duration-300 sm:max-w-lg w-full border border-slate-100">' +
      '<div class="bg-slate-50 px-6 py-5 border-b border-slate-100 flex justify-between items-center">' +
      '<div class="flex items-center gap-3"><div class="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center text-slate-900"><i class="fa-solid fa-money-bill-trend-up"></i></div>' +
      '<h3 class="text-lg font-black text-slate-800">Toplu Fiyat Güncelle</h3></div>' +
      '<button type="button" data-act="close-price" class="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-400 hover:text-rose-500 hover:bg-rose-50 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<form id="gm-ur-price-form" class="p-6">' +
      '<input type="hidden" name="secili_idler" id="price_selected_ids" value="">' +
      '<div class="space-y-5">' +
      '<div id="kategori_secim_alani"><label class="block text-xs font-bold text-slate-700 mb-2">Hangi ürünler güncellensin?</label>' +
      '<select name="hedef_kategori" id="hedef_kategori" class="custom-select w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-700">' +
      katOptions('all', 'Tüm Menüdeki Ürünler', 'all') +
      '</select></div>' +
      '<div id="secili_bilgi_alani" class="hidden bg-slate-50 border border-slate-100 p-4 rounded-xl">' +
      '<p class="text-sm font-bold text-slate-700 flex items-center gap-2"><i class="fa-solid fa-check-double"></i> Sadece seçilen <span id="price_modal_count" class="font-black bg-slate-900 text-white px-2 py-0.5 rounded-md">0</span> ürün güncellenecek.</p></div>' +
      '<div class="grid grid-cols-2 gap-4"><div><label class="block text-xs font-bold text-slate-700 mb-2">İşlem Yönü</label>' +
      '<select name="islem_yonu" class="custom-select w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-700"><option value="arttir">Zam Yap (+)</option><option value="azalt">İndirim Yap (-)</option></select></div>' +
      '<div><label class="block text-xs font-bold text-slate-700 mb-2">Değer Tipi</label>' +
      '<select name="islem_tipi" class="custom-select w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-700"><option value="yuzde">Yüzde (%) Olarak</option><option value="tutar">Sabit Tutar (₺)</option></select></div></div>' +
      '<div><label class="block text-xs font-bold text-slate-700 mb-2">Miktar / Oran</label>' +
      '<input type="number" step="0.01" min="0.1" name="miktar" required placeholder="Örn: 15" class="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700">' +
      '<p class="text-[10px] text-slate-400 mt-2 font-medium">Örn: Yüzde seçiliyken 15 yazarsanız %15 işlem yapılır.</p></div></div>' +
      '<div class="mt-8 flex gap-3"><button type="button" data-act="close-price" class="flex-1 px-4 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold text-sm">İptal</button>' +
      '<button type="submit" class="flex-1 px-4 py-3 bg-slate-900 text-white rounded-xl font-bold text-sm">Fiyatları Uygula</button></div></form></div></div></div>'
    );
  }

  function bulkStockModalHtml() {
    return (
      '<div id="bulkStockModal" class="fixed inset-0 z-[9999] hidden">' +
      '<div class="absolute inset-0 bg-slate-900/40 modal-blur opacity-0 transition-opacity duration-300" id="stockModalOverlay" data-act="close-stock"></div>' +
      '<div class="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:p-0">' +
      '<div id="stockModalContent" class="relative bg-white rounded-[32px] overflow-hidden text-left shadow-2xl transform scale-95 opacity-0 transition-all duration-300 sm:max-w-md w-full border border-slate-100">' +
      '<div class="bg-emerald-50/50 px-6 py-5 border-b border-emerald-100/50 flex justify-between items-center">' +
      '<div class="flex items-center gap-3"><div class="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center text-emerald-600"><i class="fa-solid fa-box-open"></i></div>' +
      '<h3 class="text-lg font-black text-slate-800">Toplu Stok Güncelle</h3></div>' +
      '<button type="button" data-act="close-stock" class="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-400 hover:text-rose-500 hover:bg-rose-50 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<form id="gm-ur-stock-form" class="p-6">' +
      '<input type="hidden" name="secili_idler" id="stock_selected_ids" value="">' +
      '<div class="space-y-5"><div class="bg-emerald-50 border border-emerald-100 p-4 rounded-xl">' +
      '<p class="text-sm font-bold text-emerald-700 flex items-center gap-2"><i class="fa-solid fa-layer-group"></i> Toplam <span id="stock_modal_count" class="font-black bg-emerald-600 text-white px-2 py-0.5 rounded-md">0</span> ürün seçildi.</p></div>' +
      '<div><label class="block text-xs font-bold text-slate-700 mb-2">Yeni Stok Durumu Ne Olsun?</label>' +
      '<select name="yeni_stok_durumu" class="custom-select w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700">' +
      '<option value="1">Stokta Var Olarak İşaretle</option><option value="0">Tükendi Olarak İşaretle</option></select></div></div>' +
      '<div class="mt-8 flex gap-3"><button type="button" data-act="close-stock" class="flex-1 px-4 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold text-sm">İptal</button>' +
      '<button type="submit" class="flex-1 px-4 py-3 bg-emerald-600 text-white rounded-xl font-bold text-sm">Stokları Güncelle</button></div></form></div></div></div>'
    );
  }

  function varyasyonPanelHtml() {
    return (
      '<section id="varyasyonlar" class="form-card uv-panel mt-8">' +
      '<div class="uv-panel-head"><div class="uv-panel-head-left">' +
      '<div class="uv-panel-icon"><i class="fa-solid fa-list-check"></i></div>' +
      '<div><h2 class="uv-panel-title">Müşteri seçenekleri</h2>' +
      '<p class="uv-panel-desc">Müşteri sipariş verirken boyut, porsiyon veya ekstra seçim yapsın. Önce grup açın, sonra seçenekleri yazın.</p>' +
      '<div class="uv-panel-steps"><span class="uv-step-pill">1. Grup ekle</span><span class="uv-step-pill">2. Seçenek yaz</span><span class="uv-step-pill">3. Kaydet</span></div>' +
      '</div></div>' +
      '<div class="uv-panel-actions">' +
      '<button type="button" id="varyasyon-sablon-ekle" class="uv-btn uv-btn-ghost uv-btn-lg"><i class="fa-solid fa-book"></i>Hazır listeden</button>' +
      '<button type="button" id="varyasyon-grup-ekle" class="uv-btn uv-btn-primary uv-btn-lg"><i class="fa-solid fa-plus"></i>Yeni grup</button>' +
      '</div></div>' +
      '<div id="varyasyon-toolbar" class="uv-toolbar hidden">' +
      '<div class="uv-search"><i class="fa-solid fa-magnifying-glass"></i>' +
      '<input type="search" id="varyasyon-ara" placeholder="Ara: boyut, porsiyon, sos…" autocomplete="off"></div>' +
      '<span class="uv-stat" id="varyasyon-stat"><strong>0</strong> grup</span>' +
      '<div class="uv-toolbar-actions">' +
      '<button type="button" id="varyasyon-hepsini-ac" class="uv-btn uv-btn-ghost uv-btn-xs">Hepsini aç</button>' +
      '<button type="button" id="varyasyon-hepsini-kapat" class="uv-btn uv-btn-ghost uv-btn-xs">Hepsini kapat</button>' +
      '</div></div>' +
      '<div id="varyasyon-durum" class="uv-durum hidden" role="status" aria-live="polite"></div>' +
      '<div class="uv-liste-wrap"><div id="varyasyon-liste"></div>' +
      '<p id="varyasyon-ara-bos" class="uv-no-result">Aradığınız seçenek bulunamadı.</p></div></section>' +
      '<div id="varyasyon-modal-arkaplan" class="hidden fixed inset-0 z-[2500] bg-slate-900/45 p-4 flex items-start justify-center overflow-y-auto">' +
      '<div class="max-w-lg w-full mx-auto my-8 bg-white rounded-2xl border border-slate-200 shadow-2xl p-6">' +
      '<div class="flex items-center justify-between gap-3 mb-5">' +
      '<h3 id="varyasyon-modal-baslik" class="text-lg font-extrabold text-slate-900">Yeni</h3>' +
      '<button type="button" id="varyasyon-modal-kapat" class="uv-icon-btn" aria-label="Kapat"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<form id="varyasyon-modal-form" class="space-y-4">' +
      '<input type="hidden" id="varyasyon-modal-tip" value="">' +
      '<input type="hidden" id="varyasyon-modal-grup-id" value="">' +
      '<input type="hidden" id="varyasyon-modal-secenek-id" value="">' +
      '<div id="varyasyon-modal-grup-alani">' +
      '<label class="uv-field"><span class="uv-label">Bu seçenek grubunun adı</span>' +
      '<input type="text" id="varyasyon-modal-grup-baslik" class="uv-input uv-input-lg" placeholder="Örnek: Boyut, Porsiyon, Sos"></label>' +
      '<p class="uv-label-hint">Müşteri ekranda bu ismi görür.</p></div>' +
      '<div id="varyasyon-modal-secenek-alani" class="hidden space-y-3">' +
      '<div class="uv-field"><label><span class="uv-label">Seçenek adı</span>' +
      '<input type="text" id="varyasyon-modal-secenek-ad" class="uv-input uv-input-lg" placeholder="Örnek: Küçük, Orta, Büyük"></label></div>' +
      '<div class="uv-field"><label><span class="uv-label" id="varyasyon-modal-fiyat-label">Ek fiyat (₺)</span>' +
      '<input type="number" step="0.01" id="varyasyon-modal-secenek-fiyat" class="uv-input uv-input-lg" value="0" min="0" placeholder="0"></label>' +
      '<p class="uv-label-hint" id="varyasyon-modal-secenek-aciklama">Ürün fiyatına eklenecek tutar. Fark yoksa 0 yazın.</p></div>' +
      '<details class="uv-gelismis-tip" id="varyasyon-modal-gelismis">' +
      '<summary>Gelişmiş tip</summary>' +
      '<select id="varyasyon-modal-secenek-tip" class="uv-input">' +
      '<option value="secenek">Normal — ürüne eklenir</option>' +
      '<option value="porsiyon">Porsiyon — toplam fiyat</option>' +
      '<option value="adet">Adet ile hesaplanır</option>' +
      '<option value="gram">Gram / kilo ile hesaplanır</option>' +
      '<option value="litre">Litre ile hesaplanır</option></select></details></div>' +
      '<div id="varyasyon-modal-sil-alani" class="hidden">' +
      '<p class="text-sm text-slate-600 leading-relaxed" id="varyasyon-modal-sil-mesaj">Silmek istediğinize emin misiniz?</p></div>' +
      '<div class="flex justify-end gap-2 pt-2">' +
      '<button type="button" id="varyasyon-modal-iptal" class="uv-btn uv-btn-ghost">İptal</button>' +
      '<button type="submit" id="varyasyon-modal-kaydet-btn" class="uv-btn uv-btn-primary">Kaydet</button></div>' +
      '</form></div></div>' +
      '<div id="varyasyon-sablon-modal" class="hidden fixed inset-0 z-[2600] bg-slate-900/45 p-4 flex items-start justify-center">' +
      '<div class="max-w-lg w-full mx-auto my-8 bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 flex flex-col max-h-[85vh]">' +
      '<div class="flex items-center justify-between gap-3 mb-4">' +
      '<div><h3 class="text-lg font-extrabold text-slate-900">Hazır listeden ekle</h3>' +
      '<p class="text-xs text-slate-500 mt-0.5">Kütüphanedeki hazır varyasyon gruplarını seçin</p></div>' +
      '<button type="button" id="varyasyon-sablon-kapat" class="uv-icon-btn" aria-label="Kapat"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div id="varyasyon-sablon-liste" class="overflow-y-auto flex-1 space-y-2 min-h-0 mb-4"></div>' +
      '<div class="flex items-center justify-end gap-2">' +
      '<button type="button" id="varyasyon-sablon-iptal" class="uv-btn uv-btn-ghost uv-btn-sm">İptal</button>' +
      '<button type="button" id="varyasyon-sablon-uygula" class="uv-btn uv-btn-primary uv-btn-sm">Seçilenleri ekle</button></div></div></div>'
    );
  }

  function formShell(u) {
    u = u || {
      id: 0,
      urun_adi: '',
      fiyat: '',
      kategori_id: 0,
      stok: 0,
      stokta_mi: 1,
      sinirsiz_stok: 0,
      aciklama: '',
      sira: 0,
      gorsel: '',
      gorsel_url: '',
      alis_fiyati: 0,
      stok_uyari: 0,
      bigel: 0,
      indirim_aktif: 0,
      indirim_tipi: 'yuzde',
      indirim_miktari: 0,
      menu_efekt: 'yok',
      alerjen_kodlari: [],
    };
    var src = imgUrl(u);
    var ad = u.urun_adi || '';
    var fiyat = u.fiyat != null && u.fiyat !== '' ? u.fiyat : '';
    var aciklamaHtml = u.aciklama || u.urun_aciklama || '';
    var aciklama = stripHtml(aciklamaHtml);
    var secili = alerjenKodlari(u);
    var kdv = Number(u.kdv_orani != null ? u.kdv_orani : 10);
    if ([0, 1, 10, 20].indexOf(kdv) < 0) kdv = 10;
    var beslenmeRows = beslenmeKalemleri(u);
    var beslenmeToplam = 0;
    var beslenmeVar = false;
    beslenmeRows.forEach(function (k) {
      if (k.kalori != null && Number(k.kalori) > 0) {
        beslenmeToplam += Number(k.kalori);
        beslenmeVar = true;
      }
    });
    var alerjenHtml = alerjenSectionHtml(secili);
    var beslenmeHtml = beslenmeRows.map(beslenmeSatirHtml).join('');
    return (
      '<div class="gm-ur-detay-page" id="gm-ur-form-root">' +
      '<div class="gm-ur-detay-main">' +
      '<form class="w-full" id="gm-ur-form">' +
      '<input type="hidden" name="id" value="' +
      esc(String(u.id || 0)) +
      '">' +
      '<input type="hidden" name="eski_gorsel" value="' +
      esc(u.gorsel || '') +
      '">' +
      '<div class="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">' +
      '<div class="flex items-center gap-4">' +
      '<button type="button" id="gm-ur-back" class="w-11 h-11 rounded-2xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">' +
      '<i class="fa-solid fa-arrow-left"></i></button>' +
      '<div><h1 class="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">' +
      (u.id ? 'Ürün <span class="text-indigo-600">Düzenle</span>' : 'Yeni <span class="text-indigo-600">Ürün</span>') +
      '</h1><p class="text-slate-500 font-medium mt-1">' +
      (u.id
        ? '#' + esc(String(u.id)) + ' — ' + esc(ad)
        : 'İçerik & kalori, alerjen, KDV, stok') +
      '</p></div></div>' +
      '<div class="flex flex-wrap gap-2">' +
      (u.id && meta().recete_izin
        ? '<a href="#/urun-recete-goruntule?id=' +
          esc(String(u.id)) +
          '" class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-bold hover:bg-slate-50"><i class="fa-solid fa-eye"></i> Görüntüle</a>' +
          '<a href="#/urun-recete?id=' +
          esc(String(u.id)) +
          '" class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-amber-200 text-amber-800 text-sm font-bold hover:bg-amber-50"><i class="fa-solid fa-book"></i> Reçete ve maliyet</a>'
        : '') +
      (u.id && meta().menu_cok_dil
        ? '<a href="#/menu-ceviri-duzenle?id=' +
          esc(String(u.id)) +
          '&tip=urun&geri=urun-duzenle" class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-50 border border-violet-200 text-violet-800 text-sm font-bold hover:bg-violet-100"><i class="fa-solid fa-language"></i> Çeviriler</a>'
        : '') +
      '<button type="submit" class="bg-slate-900 hover:bg-slate-800 text-white px-6 py-3.5 rounded-2xl font-bold flex items-center justify-center gap-2">' +
      '<i class="fa-solid fa-check"></i> DEĞİŞİKLİKLERİ KAYDET</button></div></div>' +
      '<div class="grid grid-cols-1 xl:grid-cols-12 gap-6">' +
      '<section class="xl:col-span-4 bg-white rounded-[24px] border border-slate-100 shadow-sm p-6">' +
      (u.id && window.GmUrunGaleri
        ? window.GmUrunGaleri.markup(u.id, {
            aiFoto: !!meta().ai_foto,
          })
        : '<div class="text-xs font-black uppercase tracking-widest text-slate-400 mb-4">Ürün görseli</div>' +
          '<label class="block cursor-pointer">' +
          '<div id="gm-ur-img-wrap" class="gm-ur-photo-edit relative rounded-[22px] bg-slate-50 border-2 border-dashed border-slate-200 overflow-hidden flex items-center justify-center text-slate-300">' +
          (src
            ? '<img id="gm-ur-img" src="' + esc(src) + '" alt="" class="w-full h-full object-cover">'
            : '<div id="gm-ur-img-ph" class="text-center"><i class="fa-solid fa-camera text-4xl mb-3"></i><div class="text-sm font-bold text-slate-400">Görsel seç</div></div>') +
          '</div>' +
          '<input type="file" id="gm-ur-gorsel" accept="image/*" class="hidden"></label>' +
          '<p class="text-xs font-semibold text-slate-400 mt-3">JPG, PNG veya WEBP. Boş bırakılırsa mevcut görsel korunur.</p>') +
      '</section>' +
      '<div class="xl:col-span-8 space-y-6">' +
      '<section class="bg-white rounded-[24px] border border-slate-100 shadow-sm p-6 space-y-5">' +
      '<div class="text-xs font-black uppercase tracking-widest text-slate-400">Genel bilgiler</div>' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Ürün adı</span>' +
      '<input name="urun_adi" required autocomplete="off" value="' +
      esc(ad) +
      '" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800 outline-none focus:border-indigo-400"></label>' +
      '<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Satış fiyatı (₺)</span>' +
      '<input name="fiyat" type="number" step="0.01" min="0" value="' +
      esc(String(fiyat)) +
      '" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800 outline-none focus:border-indigo-400"></label>' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Alış fiyatı (₺)</span>' +
      '<input name="alis_fiyati" type="number" step="0.01" min="0" value="' +
      esc(String(u.alis_fiyati || 0)) +
      '" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800 outline-none focus:border-indigo-400"></label>' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">KDV oranı (%)</span>' +
      '<select name="kdv_orani" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800">' +
      [0, 1, 10, 20]
        .map(function (o) {
          return (
            '<option value="' +
            o +
            '"' +
            (kdv === o ? ' selected' : '') +
            '>' +
            o +
            '</option>'
          );
        })
        .join('') +
      '</select></label>' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Puan fiyatı</span>' +
      '<input name="puan_fiyati" type="number" step="0.01" min="0" value="' +
      esc(String(u.puan_fiyati || 0)) +
      '" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800 outline-none focus:border-indigo-400"></label>' +
      '<label class="block md:col-span-2"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Kategori</span>' +
      '<select name="kategori_id" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800">' +
      katOptions(u.kategori_id, 'Kategorisiz') +
      '</select></label></div>' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Açıklama</span>' +
      '<div id="urun_aciklama_editor" class="gm-ur-quill bg-white"></div>' +
      '<textarea name="aciklama" id="urun_aciklama" class="hidden">' +
      esc(aciklamaHtml) +
      '</textarea></label></section>' +
      '<section class="gm-ur-beslenme bg-gradient-to-br from-amber-50 via-white to-white rounded-[24px] border border-amber-100 shadow-sm p-6 space-y-4">' +
      '<div class="flex flex-wrap items-start justify-between gap-3">' +
      '<div><div class="text-xs font-black uppercase tracking-widest text-amber-700 mb-1"><i class="fa-solid fa-fire-flame-curved mr-1"></i> İçerik &amp; Kalori</div>' +
      '<p class="text-xs font-semibold text-slate-500">Her satıra bir madde girin (ör. 200 gr et). Kalori varsa madde bazında yazın; toplam otomatik hesaplanır.</p></div>' +
      '<div class="text-right"><span class="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">Toplam</span>' +
      '<span id="gm-ur-bes-toplam" class="text-lg font-black text-amber-700">' +
      (beslenmeVar ? beslenmeToplam + ' kcal' : '—') +
      '</span></div></div>' +
      '<div id="gm-ur-bes-liste" class="space-y-2">' +
      beslenmeHtml +
      '</div>' +
      '<button type="button" id="gm-ur-bes-ekle" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-100 text-amber-800 text-xs font-black hover:bg-amber-200">' +
      '<i class="fa-solid fa-plus"></i> Madde ekle</button>' +
      '<p class="text-[10px] text-slate-400 font-medium">Müşteri menüsünde liste ve toplam kalori görünür.</p></section>' +
      '<section class="bg-white rounded-[24px] border border-slate-100 shadow-sm p-6 space-y-5">' +
      '<div><div class="text-xs font-black uppercase tracking-widest text-amber-700 mb-1"><i class="fa-solid fa-triangle-exclamation mr-1"></i> Alerjen bilgisi</div>' +
      '<p class="text-xs font-semibold text-slate-500 mb-2">Üründe bulunan tüm alerjenleri işaretleyin. Yasal zorunlu 14 madde ile birlikte detaylı seçenekler de mevcuttur. QR menüde gösterilir.</p></div>' +
      alerjenHtml +
      '<p class="text-[10px] text-slate-400 font-medium">Örn: hamburgerde hem Gluten hem Buğday işaretlenebilir.</p></section>' +
      '<section class="bg-white rounded-[24px] border border-slate-100 shadow-sm p-6 space-y-4">' +
      '<div class="text-xs font-black uppercase tracking-widest text-slate-400">Satış ve stok</div>' +
      '<label class="flex items-start gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-100 cursor-pointer">' +
      '<input type="checkbox" name="stokta_mi" value="1" class="mt-1 w-5 h-5 accent-indigo-600"' +
      (u.stokta_mi || u.sinirsiz_stok ? ' checked' : '') +
      '>' +
      '<span><strong class="block text-slate-900 font-extrabold">Menüde göster</strong>' +
      '<small class="text-slate-500 font-semibold">QR menü ve POS satışında görünsün</small></span></label>' +
      '<label class="flex items-start gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-100 cursor-pointer">' +
      '<input type="checkbox" name="sinirsiz_stok" value="1" class="mt-1 w-5 h-5 accent-indigo-600"' +
      (u.sinirsiz_stok ? ' checked' : '') +
      '>' +
      '<span><strong class="block text-slate-900 font-extrabold">Sınırsız stok</strong>' +
      '<small class="text-slate-500 font-semibold">Adet takibi yapılmaz</small></span></label>' +
      '<label class="flex items-start gap-3 p-4 rounded-2xl bg-indigo-50 border border-indigo-100 cursor-pointer">' +
      '<input type="checkbox" name="bigel_online" value="1" class="mt-1 w-5 h-5 accent-indigo-600"' +
      (u.bigel ? ' checked' : '') +
      '>' +
      '<span><strong class="block text-slate-900 font-extrabold">Gazi Paket / Bigel’de yayınla</strong>' +
      '<small class="text-slate-500 font-semibold">Paket kanallarına ürünü gönder</small></span></label>' +
      '<div class="grid grid-cols-1 md:grid-cols-3 gap-4">' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Stok adedi</span>' +
      '<input name="stok" type="number" step="1" min="0" value="' +
      esc(String(u.stok || 0)) +
      '"' +
      (u.sinirsiz_stok ? ' disabled' : '') +
      ' class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800"></label>' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Stok uyarı</span>' +
      '<input name="stok_uyari" type="number" step="1" min="0" value="' +
      esc(String(u.stok_uyari || 0)) +
      '" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800"></label>' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Sıra</span>' +
      '<input name="sira" type="number" step="1" value="' +
      esc(String(u.sira || 0)) +
      '" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800"></label></div></section>' +
      '<section class="bg-white rounded-[24px] border border-slate-100 shadow-sm p-6 space-y-4">' +
      '<div class="text-xs font-black uppercase tracking-widest text-slate-400">İndirim ve menü efekti</div>' +
      '<label class="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 border border-amber-100 cursor-pointer">' +
      '<input type="checkbox" name="indirim_aktif" value="1" class="mt-1 w-5 h-5 accent-amber-500"' +
      (u.indirim_aktif ? ' checked' : '') +
      '>' +
      '<span><strong class="block text-slate-900 font-extrabold">İndirim aktif</strong>' +
      '<small class="text-slate-500 font-semibold">Menüde indirimli fiyat gösterilsin</small></span></label>' +
      '<div class="grid grid-cols-1 md:grid-cols-3 gap-4">' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">İndirim tipi</span>' +
      '<select name="indirim_tipi" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800">' +
      '<option value="yuzde"' +
      (u.indirim_tipi !== 'tutar' ? ' selected' : '') +
      '>Yüzde</option>' +
      '<option value="tutar"' +
      (u.indirim_tipi === 'tutar' ? ' selected' : '') +
      '>Tutar</option></select></label>' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">İndirim miktarı</span>' +
      '<input name="indirim_miktari" type="number" step="0.01" min="0" value="' +
      esc(String(u.indirim_miktari || 0)) +
      '" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800"></label>' +
      '<label class="block"><span class="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">Menü efekti</span>' +
      '<select name="menu_efekt" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 font-semibold text-slate-800">' +
      '<option value="yok"' +
      ((u.menu_efekt || 'yok') === 'yok' ? ' selected' : '') +
      '>Yok</option>' +
      '<option value="badge"' +
      (u.menu_efekt === 'badge' ? ' selected' : '') +
      '>Rozet</option>' +
      '<option value="pulse"' +
      (u.menu_efekt === 'pulse' ? ' selected' : '') +
      '>Pulse</option>' +
      '<option value="parlak"' +
      (u.menu_efekt === 'parlak' ? ' selected' : '') +
      '>Parlak</option></select></label></div>' +
      (u.id
        ? '<button type="button" id="gm-ur-sil" class="w-full md:w-auto px-5 py-3 rounded-2xl bg-rose-50 text-rose-600 font-bold border border-rose-100">Satıştan kaldır</button>'
        : '') +
      '</section></div></div></form>' +
      (u.id ? varyasyonPanelHtml() : '') +
      '</div></div>'
    );
  }

  function renderSecimBar() {
    var el = document.getElementById('gm-ur-secim-bar');
    if (!el) return;
    if (!state.rows.length) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML =
      '<div class="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-3 mb-5 p-4 bg-white rounded-[20px] border border-slate-100 shadow-sm">' +
      '<span class="text-[10px] font-black text-slate-400 uppercase tracking-widest w-full sm:w-auto shrink-0">Toplu seçim</span>' +
      '<button type="button" data-act="sec-hepsi" class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-slate-50 text-slate-700 border border-slate-100 text-xs font-bold hover:bg-slate-900 hover:text-white"><i class="fa-solid fa-check-double"></i> Tümünü seç</button>' +
      (state.kat && state.kat !== 'all'
        ? '<button type="button" data-act="sec-filtre" class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-slate-50 text-slate-700 border border-slate-100 text-xs font-bold hover:bg-slate-900 hover:text-white"><i class="fa-solid fa-filter"></i> Filtredeki tümünü seç</button>'
        : '') +
      '<div class="flex flex-col xs:flex-row sm:flex-row items-stretch sm:items-center gap-2 flex-1 sm:flex-none sm:min-w-[14rem]">' +
      '<select id="selectKatDropdown" class="custom-select flex-1 min-w-0 px-3 py-2.5 bg-slate-50 border border-slate-100 rounded-full text-xs font-bold text-slate-700">' +
      katOptions(state.kat !== 'all' ? state.kat : '', 'Kategori seçin…', '') +
      '</select>' +
      '<button type="button" data-act="sec-kat" class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 shrink-0"><i class="fa-solid fa-folder-tree"></i> Kategorideki tümünü seç</button></div>' +
      '<button type="button" id="clearSelectionBtn" data-act="secim-kapat" class="hidden inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-slate-100 text-slate-600 text-xs font-bold hover:bg-rose-50 hover:text-rose-600 sm:ml-auto"><i class="fa-solid fa-xmark"></i> Seçimi kaldır</button></div>';
  }

  function tavsiyeOf(u) {
    var n = Number(u.satis_90) || 0;
    var stokta = u.sinirsiz_stok || u.stokta_mi;
    if (n >= 50 && stokta) {
      return { text: 'Popüler! Son 90 günde ' + n + ' adet satıldı. Bu hızla stoğa dikkat edin.', cls: 'text-emerald-600 bg-emerald-50 border-emerald-200', ikon: 'fa-fire' };
    }
    if (n >= 20 && !stokta) {
      return { text: 'Kayıp Ciro! Çok talep görüyor (' + n + ' adet satıldı) ama stokta yok.', cls: 'text-rose-600 bg-rose-50 border-rose-200', ikon: 'fa-triangle-exclamation' };
    }
    if (n > 0 && n <= 5) {
      return { text: 'Düşük ilgi. Son 90 günde sadece ' + n + ' adet satıldı. Promosyon yapın.', cls: 'text-amber-600 bg-amber-50 border-amber-200', ikon: 'fa-arrow-trend-down' };
    }
    return null;
  }

  function renderRows(opts) {
    opts = opts || {};
    var el = document.getElementById('urunGrid') || document.getElementById('gm-ur-list');
    if (!el) return;
    renderSecimBar();
    if (!state.rows.length) {
      state.rowsFp = 'empty';
      el.innerHTML =
        '<div class="col-span-full py-24 bg-white rounded-[20px] border border-dashed border-slate-200 text-center">' +
        '<div class="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-5 text-slate-300 text-4xl"><i class="fa-solid fa-box-open"></i></div>' +
        '<h2 class="text-2xl font-black text-slate-800 mb-2">Ürün Bulunamadı</h2>' +
        '<p class="text-slate-500 font-medium max-w-md mx-auto">Filtreleme kriterlerinize uygun ürün bulunamadı veya henüz menünüze ürün eklemediniz.</p></div>';
      return;
    }
    var fp = '';
    try {
      fp = state.rows
        .map(function (u) {
          return (
            String(u.id) +
            ':' +
            String(u.fiyat) +
            ':' +
            String(u.stokta_mi ? 1 : 0) +
            ':' +
            String(u.gorsel || u.resim || '') +
            ':' +
            String(u.urun_adi || u.ad || '')
          );
        })
        .join('|');
    } catch (e) {
      fp = String(Date.now());
    }
    if (!opts.force && fp && fp === state.rowsFp && el.querySelector('.urun-kart, .gm-ur-card, [data-urun-id]')) {
      return;
    }
    state.rowsFp = fp;
    var gen = ++state.renderGen;
    var CHUNK = 24;
    var rows = state.rows;

    function cardHtml(u) {
      var src = imgUrl(u);
      var sinirsiz = !!u.sinirsiz_stok;
      var stokta = sinirsiz || !!u.stokta_mi;
      var tav = tavsiyeOf(u);
      var rozet = (u.platform_rozetler || [])
        .map(function (r) {
          return (
            '<span class="px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wide shadow-sm whitespace-nowrap ' +
            esc(r.class || 'bg-slate-700 text-white') +
            '">' +
            esc(r.label || '') +
            '</span>'
          );
        })
        .join('');
      var alisHtml = '';
      if (meta().alis_fiyati) {
        var alis = Number(u.alis_fiyati) || 0;
        var sf = Number(u.fiyat) || 0;
        if (sf > 0) {
          var marj = ((sf - alis) / sf) * 100;
          alisHtml =
            '<p class="text-[10px] font-semibold text-slate-500 mt-1.5 leading-tight">Alış: ' +
            esc((u.alis_fiyati_fmt || alis.toFixed(2).replace('.', ',')) + '') +
            ' ₺ · Marj %' +
            marj.toFixed(1).replace('.', ',') +
            '</p>';
        }
      }
      return (
        '<div class="product-card bg-white rounded-[20px] overflow-hidden flex flex-col relative group" data-urun-id="' +
        esc(String(u.id)) +
        '">' +
        '<div class="absolute top-4 left-4 z-20"><input type="checkbox" class="product-cb custom-checkbox" data-index="' +
        esc(String(u.id)) +
        '" data-kat-id="' +
        esc(String(u.kategori_id || 0)) +
        '" data-gorsel-var="' +
        (src || u.gorsel_var ? '1' : '0') +
        '" value="' +
        esc(String(u.id)) +
        '"></div>' +
        '<div class="absolute top-4 right-4 z-10 flex flex-col gap-2 items-end max-w-[11rem]">' +
        '<span class="px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 border ' +
        (stokta ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-rose-50 text-rose-700 border-rose-100') +
        '">' +
        (sinirsiz
          ? '<i class="fa-solid fa-infinity"></i> Sınırsız'
          : stokta
            ? '<i class="fa-solid fa-check-circle"></i> Stokta'
            : '<i class="fa-solid fa-circle-xmark"></i> Tükendi') +
        '</span>' +
        (u.varyasyon_var
          ? '<span class="px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 bg-slate-50 text-slate-600 border border-slate-100"><i class="fa-solid fa-sliders"></i> Varyasyonlu</span>'
          : '') +
        rozet +
        '</div>' +
        '<div class="h-44 bg-slate-50 relative overflow-hidden flex items-center justify-center border-b border-slate-100 cursor-pointer select-none product-image-zone" data-cb-id="' +
        esc(String(u.id)) +
        '" title="Seçmek için resme tıklayın">' +
        (src
          ? '<img src="' +
            esc(src) +
            '" alt="" loading="lazy" decoding="async" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500">'
          : '<div class="text-slate-300 flex flex-col items-center gap-2 text-center px-3"><i class="fa-solid fa-image text-4xl"></i><span class="text-[10px] font-bold uppercase tracking-widest text-slate-400">Urun resmi bulunamadi</span></div>') +
        '</div>' +
        '<div class="p-5 flex flex-col flex-1"><span class="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">' +
        esc(u.kategori_adi || 'Kategorisiz') +
        '</span><h3 class="font-extrabold text-slate-800 text-lg leading-tight mb-2 flex-1">' +
        esc(u.urun_adi) +
        '</h3>' +
        (tav
          ? '<div class="mb-4 text-[10px] font-bold border rounded-xl p-2.5 flex items-start gap-2 ' +
            tav.cls +
            '"><i class="fa-solid ' +
            tav.ikon +
            ' mt-0.5"></i><span>' +
            esc(tav.text) +
            '</span></div>'
          : '') +
        '<div class="flex items-end justify-between mt-auto pt-2"><div><p class="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-0.5">Satış Fiyatı</p>' +
        '<span class="text-slate-900 font-black text-2xl">' +
        esc(u.fiyat_fmt || String(u.fiyat != null ? u.fiyat : '0')) +
        ' ₺</span>' +
        alisHtml +
        '</div><div class="flex items-center gap-2">' +
        (meta().recete_izin
          ? '<a href="#/urun-recete-goruntule?id=' +
            esc(String(u.id)) +
            '" class="w-10 h-10 bg-white text-slate-500 rounded-full flex items-center justify-center hover:bg-amber-500 hover:text-white border border-slate-100 shadow-sm" title="Reçeteyi görüntüle"><i class="fa-solid fa-book-open text-sm"></i></a>'
          : '') +
        '<button type="button" class="urun-duzenle-btn w-10 h-10 bg-white text-slate-500 rounded-full flex items-center justify-center hover:bg-slate-900 hover:text-white border border-slate-100 shadow-sm" data-edit="' +
        esc(String(u.id)) +
        '" title="Düzenle"><i class="fa-solid fa-pen text-sm"></i></button>' +
        '<button type="button" class="w-10 h-10 bg-white text-slate-500 rounded-full flex items-center justify-center hover:bg-rose-500 hover:text-white border border-slate-100 shadow-sm" data-sil="' +
        esc(String(u.id)) +
        '" title="Sil"><i class="fa-solid fa-trash-can text-sm"></i></button>' +
        '</div></div></div></div>'
      );
    }

    // İlk chunk senkron — kalanı rAF ile (tek longtask yerine)
    var first = rows.slice(0, CHUNK).map(cardHtml).join('');
    el.innerHTML = first;
    var i = CHUNK;
    function appendMore() {
      if (state.destroyed || state.renderGen !== gen) return;
      if (i >= rows.length) return;
      var slice = rows.slice(i, i + CHUNK);
      i += CHUNK;
      el.insertAdjacentHTML('beforeend', slice.map(cardHtml).join(''));
      if (i < rows.length) {
        window.requestAnimationFrame(appendMore);
      }
    }
    if (i < rows.length) {
      window.requestAnimationFrame(appendMore);
    }
  }

  function paintList() {
    if (!state.rootEl) return;
    state.mode = 'list';
    state.sekme = 'urunler';
    state.pendingGorsel = null;
    closeFormOverlay();
    state.rootEl.innerHTML = listShell();
    // Boş grid'i "Ürün bulunamadı" ile ezme — listShell zaten Yükleniyor…
    if (state.rows.length) renderRows();
    syncFilterBindings();
    bindModalForms();
    tickTime();
  }

  function platformShell() {
    return (
      '<div class="gm-pro-urunler" id="gm-ur-root">' +
      chrome() +
      '<main class="main-content relative">' +
      tabsHtml('platform-eslestir') +
      '<div id="gm-ur-pme"><p class="p-8 font-semibold text-slate-600">Yükleniyor…</p></div>' +
      '</main></div>'
    );
  }

  function loadPlatform(platform) {
    var host = document.getElementById('gm-ur-pme');
    if (!host || !window.GmPlatformEslestir) {
      if (host) {
        host.innerHTML =
          '<p class="p-8 font-semibold text-rose-600">Platform eşleştirme arayüzü yüklenemedi.</p>';
      }
      return;
    }
    window.GmPlatformEslestir.load(platform || '').then(function (boot) {
      if (state.destroyed || state.sekme !== 'platform-eslestir') return;
      if (!boot || boot.ok === false) {
        host.innerHTML =
          '<p class="p-8 font-semibold text-rose-600">' +
          esc((boot && (boot.mesaj || boot.message)) || 'Platform verisi alınamadı') +
          '</p>';
        return;
      }
      host.innerHTML = window.GmPlatformEslestir.html(boot);
      window.GmPlatformEslestir.bind(host.querySelector('[data-pme-root]'), loadPlatform);
    }).catch(function () {
      if (host) {
        host.innerHTML = '<p class="p-8 font-semibold text-rose-600">Bağlantı hatası.</p>';
      }
    });
  }

  function paintPlatform() {
    if (!state.rootEl) return;
    state.mode = 'eslestir';
    state.sekme = 'platform-eslestir';
    closeFormOverlay();
    state.rootEl.innerHTML = platformShell();
    tickTime();
    loadPlatform('');
  }

  function closeFormOverlay() {
    var ov = document.getElementById('gm-ur-edit-overlay');
    if (ov) ov.remove();
    document.body.classList.remove('gm-urun-edit-open');
    state.editing = null;
    if (state.mode === 'form' || state.mode === 'quick') state.mode = 'list';
  }

  function paintForm(u) {
    if (!state.rootEl) return;
    closeFormOverlay();
    state.mode = 'form';
    state.editing = u;
    state.pendingGorsel = null;
    var ov = document.createElement('div');
    ov.id = 'gm-ur-edit-overlay';
    ov.innerHTML = '<div class="gm-ur-edit-sheet gm-ur-detay-sheet">' + formShell(u) + '</div>';
    document.body.appendChild(ov);
    document.body.classList.add('gm-urun-edit-open');
    ov.addEventListener('click', function (e) {
      if (e.target === ov) closeFormOverlay();
    });
    bindForm();
  }

  function uemToggleHtml(name, id, on, color) {
    return (
      '<label class="relative inline-flex items-center cursor-pointer">' +
      '<input type="checkbox" name="' +
      name +
      '" id="' +
      id +
      '" value="1" class="sr-only peer"' +
      (on ? ' checked' : '') +
      '>' +
      '<span class="uem-switch' +
      (color === 'emerald' ? ' uem-switch-emerald' : '') +
      '"></span></label>'
    );
  }

  function quickEditHtml(u) {
    u = u || {};
    var src = imgUrl(u);
    var ad = u.urun_adi || '';
    var aciklama = stripHtml(u.aciklama || u.urun_aciklama || '');
    var alisGoster = !!meta().alis_fiyati;
    var bigelGoster = !!meta().bigel_modul;
    var sinirsiz = Number(u.sinirsiz_stok) === 1;
    var stokta = sinirsiz || Number(u.stokta_mi) === 1;
    var beslenmeRows = beslenmeKalemleri(u);
    var alerjenJson = JSON.stringify(alerjenKodlari(u));
    var beslenmeHtml = beslenmeRows.map(beslenmeSatirHtml).join('');
    return (
      '<div id="urunEditModal" class="fixed inset-0 z-[100100]" aria-hidden="false">' +
      '<div class="absolute inset-0 bg-slate-900/50 modal-blur" id="urunEditOverlay"></div>' +
      '<div class="uem-sheet-wrap flex items-start justify-center min-h-screen px-3 py-6 sm:px-4 sm:py-10 overflow-y-auto">' +
      '<div id="urunEditContent" class="relative bg-white rounded-[28px] overflow-hidden text-left shadow-2xl w-full max-w-4xl border border-slate-100 my-auto">' +
      '<div class="uem-modal-head bg-slate-50/60 px-5 py-4 sm:px-6 border-b border-slate-100 flex justify-between items-center gap-3 sticky top-0 z-10">' +
      '<div class="flex items-center gap-3 min-w-0">' +
      '<div class="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center text-slate-900 shrink-0"><i class="fa-solid fa-pen-to-square"></i></div>' +
      '<div class="min-w-0"><h3 class="text-lg font-black text-slate-800 truncate">Ürün Düzenle</h3>' +
      '<p class="text-xs text-slate-500 font-medium truncate" id="urunEditSubtitle">#' +
      esc(String(u.id || '')) +
      ' — ' +
      esc(ad) +
      '</p></div></div>' +
      '<button type="button" id="urunEditCloseBtn" class="w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-400 hover:text-rose-500 hover:bg-rose-50 flex items-center justify-center transition-colors shrink-0" aria-label="Kapat"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<form id="urunEditForm">' +
      '<input type="hidden" name="id" id="uem-urun-id" value="' +
      esc(String(u.id || 0)) +
      '">' +
      '<input type="hidden" name="eski_gorsel" id="uem-eski-gorsel" value="' +
      esc(u.gorsel || '') +
      '">' +
      '<input type="hidden" name="alerjen_json" value="' +
      esc(alerjenJson) +
      '">' +
      '<input type="hidden" name="kdv_orani" value="' +
      esc(String(u.kdv_orani != null ? u.kdv_orani : 10)) +
      '">' +
      '<input type="hidden" name="puan_fiyati" value="' +
      esc(String(u.puan_fiyati || 0)) +
      '">' +
      '<input type="hidden" name="sira" value="' +
      esc(String(u.sira || 0)) +
      '">' +
      '<div class="uem-form-scroll"><div class="uem-form-grid grid grid-cols-1 lg:grid-cols-5 gap-0">' +
      '<div class="uem-gorsel-col lg:col-span-2 p-5 sm:p-6 border-b lg:border-b-0 lg:border-r border-slate-100 bg-slate-50/40">' +
      '<div id="uem-gorsel-preview" class="uem-gorsel-preview">' +
      (src
        ? '<img src="' + esc(src) + '" alt="">'
        : '<div class="text-slate-300 text-center px-3"><i class="fa-solid fa-image text-3xl mb-2"></i><span class="text-[10px] font-bold uppercase tracking-widest text-slate-400 block">Ürün resmi bulunamadı</span></div>') +
      '</div>' +
      '<p class="text-[10px] text-slate-400 text-center mt-2 leading-relaxed">Galeride <strong>Ana</strong> olarak işaretlediğiniz görsel menüde gösterilir.</p>' +
      '<div id="uem-galeri" class="mt-4">' +
      '<div class="flex items-center justify-between mb-2"><span class="text-[10px] font-black uppercase tracking-widest text-slate-400">Galeri</span></div>' +
      '<div id="uem-dropzone" class="uem-dropzone" role="button" tabindex="0">' +
      '<i class="fa-solid fa-crop-simple text-slate-500 text-xl mb-1"></i>' +
      '<strong class="block text-xs font-extrabold text-slate-700">Görsel ekle / kırp</strong>' +
      '<span class="uem-drop-hint text-[10px] text-slate-500 mt-1 block">Tıkla veya sürükle</span></div>' +
      '<input type="file" id="uem-file-input" accept="image/*" class="hidden">' +
      '<p id="uem-galeri-durum" class="text-[10px] font-semibold text-slate-900 text-center mt-2 min-h-[1rem]"></p></div></div>' +
      '<div class="uem-fields-col lg:col-span-3 p-5 sm:p-6 space-y-4 max-h-[70vh] lg:max-h-none overflow-y-auto">' +
      '<div id="urunEditDurum" class="hidden rounded-xl border px-3 py-2 text-sm font-semibold"></div>' +
      '<div class="uem-adv-banner rounded-xl border border-violet-100 bg-violet-50/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">' +
      '<div class="flex-1 min-w-0"><p class="text-xs font-extrabold text-violet-800">Gelişmiş ayarlar bu ekranda yok</p>' +
      '<p class="text-[11px] text-violet-700/80 mt-0.5 leading-relaxed">Varyasyonlar, alerjenler, AI foto, çeviriler ve reçete için detaylı düzenleme sayfasını kullanın.</p></div>' +
      '<button type="button" id="uem-detayli-duzenle-btn" class="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-violet-200 text-violet-700 text-xs font-extrabold hover:bg-violet-600 hover:text-white hover:border-violet-600 transition-all shadow-sm">' +
      '<i class="fa-solid fa-sliders"></i> Detaylı Düzenle</button></div>' +
      '<div><label class="text-[10px] font-bold text-slate-500 uppercase mb-1.5 block">Ürün Adı</label>' +
      '<input type="text" name="urun_adi" id="uem-urun-adi" required class="uem-form-input" value="' +
      esc(ad) +
      '"></div>' +
      '<div><label class="text-[10px] font-bold text-slate-500 uppercase mb-1.5 block">Açıklama</label>' +
      '<textarea name="urun_aciklama" id="uem-urun-aciklama" rows="3" class="uem-form-input resize-y min-h-[80px]">' +
      esc(aciklama) +
      '</textarea></div>' +
      '<div id="uem-beslenme-wrap" class="gm-ur-beslenme rounded-2xl border border-amber-100 bg-amber-50/40 p-4 space-y-2">' +
      '<p class="text-[10px] font-black uppercase tracking-widest text-amber-700">İçerik &amp; Kalori</p>' +
      '<div id="gm-ur-bes-liste" class="space-y-2">' +
      beslenmeHtml +
      '</div>' +
      '<button type="button" id="gm-ur-bes-ekle" class="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-100 text-amber-800 text-xs font-black"><i class="fa-solid fa-plus"></i> Madde ekle</button></div>' +
      '<div><label class="text-[10px] font-bold text-slate-500 uppercase mb-1.5 block">Kategori</label>' +
      '<select name="kategori_id" id="uem-kategori" required class="uem-form-input custom-select">' +
      katOptions(u.kategori_id, 'Kategorisiz') +
      '</select></div>' +
      '<div class="grid grid-cols-2 gap-3"><div><label class="text-[10px] font-bold text-slate-500 uppercase mb-1.5 block">Fiyat (₺)</label>' +
      '<input type="number" step="0.01" name="fiyat" id="uem-fiyat" required class="uem-form-input" value="' +
      esc(String(u.fiyat != null ? u.fiyat : '')) +
      '"></div>' +
      (alisGoster
        ? '<div><label class="text-[10px] font-bold text-slate-500 uppercase mb-1.5 block">Alış / Maliyet (₺)</label>' +
          '<input type="number" step="0.01" name="alis_fiyati" id="uem-alis-fiyati" min="0" class="uem-form-input" placeholder="0" value="' +
          esc(String(u.alis_fiyati || 0)) +
          '"></div>'
        : '<div></div>') +
      '</div>' +
      '<div class="grid grid-cols-2 gap-3"><div><label class="text-[10px] font-bold text-slate-500 uppercase mb-1.5 block">Stok Adedi</label>' +
      '<input type="number" min="0" name="stok" id="uem-stok" class="uem-form-input" value="' +
      esc(String(u.stok || 0)) +
      '"' +
      (sinirsiz ? ' disabled' : '') +
      '></div>' +
      '<div><label class="text-[10px] font-bold text-slate-500 uppercase mb-1.5 block">Stok Uyarı Eşiği</label>' +
      '<input type="number" min="0" name="stok_uyari" id="uem-stok-uyari" class="uem-form-input" placeholder="Örn: 5" value="' +
      esc(String(u.stok_uyari || 0)) +
      '"' +
      (sinirsiz ? ' disabled' : '') +
      '></div></div>' +
      '<label class="inline-flex items-center gap-3 text-sm font-semibold text-slate-700">' +
      '<input type="checkbox" name="sinirsiz_stok" id="uem-sinirsiz-stok" value="1" class="uem-check-modern"' +
      (sinirsiz ? ' checked' : '') +
      '> Sınırsız stok</label>' +
      '<div class="rounded-xl border border-slate-100 p-4 space-y-3 bg-slate-50">' +
      '<p class="text-[10px] font-black uppercase tracking-widest text-slate-500">Menü İndirimi (QR)</p>' +
      '<label class="inline-flex items-center gap-3 text-sm font-semibold text-slate-700">' +
      '<input type="checkbox" name="indirim_aktif" id="uem-indirim-aktif" value="1" class="uem-check-modern"' +
      (Number(u.indirim_aktif) === 1 ? ' checked' : '') +
      '> İndirim göster</label>' +
      '<div class="grid grid-cols-2 gap-3">' +
      '<select name="indirim_tipi" id="uem-indirim-tipi" class="uem-form-input text-sm custom-select">' +
      '<option value="yuzde"' +
      (u.indirim_tipi !== 'tutar' ? ' selected' : '') +
      '>Yüzde</option>' +
      '<option value="tutar"' +
      (u.indirim_tipi === 'tutar' ? ' selected' : '') +
      '>Tutar (₺)</option></select>' +
      '<input type="number" step="0.01" name="indirim_miktari" id="uem-indirim-miktari" class="uem-form-input text-sm" placeholder="Miktar" value="' +
      esc(String(u.indirim_miktari || 0)) +
      '"></div>' +
      '<select name="menu_efekt" id="uem-menu-efekt" class="uem-form-input text-sm custom-select">' +
      '<option value="yok"' +
      ((u.menu_efekt || 'yok') === 'yok' ? ' selected' : '') +
      '>Efekt yok</option>' +
      '<option value="badge"' +
      (u.menu_efekt === 'badge' ? ' selected' : '') +
      '>İndirim rozeti</option>' +
      '<option value="pulse"' +
      (u.menu_efekt === 'pulse' ? ' selected' : '') +
      '>Pulse</option>' +
      '<option value="parlak"' +
      (u.menu_efekt === 'parlak' ? ' selected' : '') +
      '>Parlak çerçeve</option></select></div>' +
      '<div class="flex items-center justify-between py-1"><div>' +
      '<span class="text-sm font-bold text-slate-700 block">Satış Durumu</span>' +
      '<span class="text-xs text-slate-400">Menüde aktif mi?</span></div>' +
      uemToggleHtml('durum', 'uem-durum', stokta, 'emerald') +
      '</div>' +
      (bigelGoster
        ? '<div class="flex items-center justify-between py-1"><div>' +
          '<span class="text-sm font-bold text-slate-700 block">Bigel Online</span>' +
          '<span class="text-xs text-slate-400">Mağazada yayınlansın mı?</span></div>' +
          uemToggleHtml('bigel_online', 'uem-bigel', Number(u.bigel) === 1, '') +
          '</div>'
        : '') +
      '<div class="uem-desktop-actions flex flex-col sm:flex-row gap-2 pt-2">' +
      '<button type="submit" id="uem-kaydet-btn" class="flex-1 bg-slate-900 text-white py-3.5 rounded-2xl font-black text-sm shadow-lg hover:bg-slate-800 transition-all disabled:opacity-60">Kaydet</button>' +
      '<button type="button" id="urunEditCancelBtn" class="flex-1 bg-slate-100 text-slate-600 py-3.5 rounded-2xl font-bold text-sm hover:bg-slate-200 transition-all">İptal</button></div>' +
      '</div></div></div>' +
      '<div class="uem-mobile-save lg:hidden">' +
      '<button type="button" id="urunEditCancelBtnMobile" class="bg-slate-100 text-slate-600">İptal</button>' +
      '<button type="submit" id="uem-kaydet-btn-mobile" class="bg-slate-900 text-white shadow-lg disabled:opacity-60">Kaydet</button></div>' +
      '</form></div></div></div>'
    );
  }

  function paintQuickEdit(u) {
    if (!state.rootEl) return;
    closeFormOverlay();
    state.mode = 'quick';
    state.editing = u;
    state.pendingGorsel = null;
    var ov = document.createElement('div');
    ov.id = 'gm-ur-edit-overlay';
    ov.className = 'gm-ur-quick-host';
    ov.innerHTML = quickEditHtml(u);
    document.body.appendChild(ov);
    document.body.classList.add('gm-urun-edit-open');
    bindQuickEdit();
  }

  function loadListe() {
    return urun({
      islem: 'liste',
      q: state.q || '',
      kategori: state.kat || 'all',
      stok: state.stok || 'all',
      resim: state.resim || 'all',
      indirim: state.indirim || 'all',
      varyasyon: state.varyasyon || 'all',
      platform: state.platform || 'all',
    })
      .then(function (data) {
        if (state.destroyed) return;
        if (isFail(data)) {
          toast((data && data.mesaj) || 'Liste alınamadı', 'error');
          state.rows = [];
          renderRows();
          return;
        }
        state.kategoriler = Array.isArray(data.kategoriler) ? data.kategoriler : [];
        state.rows = Array.isArray(data.urunler) ? data.urunler : [];
        state.ozet = data.ozet || null;
        var prevMeta = state.meta || {};
        state.meta = data.meta && typeof data.meta === 'object' ? data.meta : {};
        if (state.meta.slug) state.slug = state.meta.slug;
        var needRepaint =
          !prevMeta.slug && !!state.meta.slug ||
          !!prevMeta.platform_modul !== !!state.meta.platform_modul ||
          !!prevMeta.ai_foto !== !!state.meta.ai_foto ||
          JSON.stringify(prevMeta.platform_filtre_secenekleri || {}) !==
            JSON.stringify(state.meta.platform_filtre_secenekleri || {});
        if (needRepaint && state.mode === 'list' && state.sekme !== 'platform-eslestir' && !document.getElementById('gm-ur-edit-overlay')) {
          var keepQ = state.q;
          state.rootEl.innerHTML = listShell();
          state.q = keepQ;
          syncFilterBindings();
          bindModalForms();
        } else {
          var katSel = document.getElementById('gm-ur-kat');
          if (katSel) katSel.innerHTML = katOptions(state.kat, 'Tüm Kategoriler', 'all');
          var chips = document.getElementById('activeFiltersContainer');
          if (chips) chips.innerHTML = aktifFiltreChipHtml();
          var badge = document.getElementById('filterCountBadge');
          if (badge) {
            var n = filterCount();
            badge.textContent = String(n);
            badge.classList.toggle('hidden', n === 0);
          }
        }
        renderRows();
      })
      .catch(function () {
        if (state.destroyed) return;
        toast('Bağlantı hatası — urun-islem.php kurulu mu?', 'error');
        var el = document.getElementById('urunGrid') || document.getElementById('gm-ur-list');
        if (el) {
          el.innerHTML =
            '<div class="col-span-full py-16 text-center text-slate-500 font-semibold">Liste yüklenemedi. Panele <code>urun-islem.php</code> kopyalayın.</div>';
        }
      });
  }

  function syncFilterBindings() {
    var root = state.rootEl;
    if (!root) return;
    var q = root.querySelector('#gm-ur-q');
    if (q && !q.__gmUrBound) {
      q.__gmUrBound = true;
      q.addEventListener('input', function () {
        state.q = String(q.value || '').trim();
        if (state.searchTimer) window.clearTimeout(state.searchTimer);
        state.searchTimer = window.setTimeout(loadListe, 400);
      });
    }
    ['gm-ur-kat', 'gm-ur-stok', 'gm-ur-varyasyon', 'gm-ur-resim', 'gm-ur-indirim', 'gm-ur-platform'].forEach(
      function (id) {
        var el = root.querySelector('#' + id);
        if (!el || el.__gmUrBound) return;
        el.__gmUrBound = true;
        el.addEventListener('change', function () {
          if (id === 'gm-ur-kat') state.kat = el.value || 'all';
          if (id === 'gm-ur-stok') state.stok = el.value || 'all';
          if (id === 'gm-ur-varyasyon') state.varyasyon = el.value || 'all';
          if (id === 'gm-ur-resim') state.resim = el.value || 'all';
          if (id === 'gm-ur-indirim') state.indirim = el.value || 'all';
          if (id === 'gm-ur-platform') state.platform = el.value || 'all';
          loadListe();
        });
      }
    );
  }

  function checkboxes() {
    return Array.prototype.slice.call(document.querySelectorAll('.product-cb'));
  }

  function getSelectedIds() {
    return checkboxes()
      .filter(function (cb) {
        return cb.checked;
      })
      .map(function (cb) {
        return cb.value;
      })
      .join(',');
  }

  function updateSelection() {
    var cbs = checkboxes();
    var n = cbs.filter(function (cb) {
      return cb.checked;
    }).length;
    var countEl = document.getElementById('selectedCount');
    if (countEl) countEl.textContent = String(n);
    cbs.forEach(function (cb) {
      var card = cb.closest('.product-card');
      if (!card) return;
      card.classList.toggle('selected', cb.checked);
    });
    var bar = document.getElementById('selectionBar');
    var clearBtn = document.getElementById('clearSelectionBtn');
    if (clearBtn) clearBtn.classList.toggle('hidden', n === 0);
    if (bar) bar.classList.toggle('fab-visible', n > 0);
    document.body.classList.toggle('has-selection-bar', n > 0);
  }

  function clearSelection() {
    checkboxes().forEach(function (cb) {
      cb.checked = false;
    });
    state.lastCheckedIndex = null;
    updateSelection();
  }

  function selectRange(from, to, checked) {
    var cbs = checkboxes();
    var start = Math.min(from, to);
    var end = Math.max(from, to);
    for (var i = start; i <= end; i++) {
      if (cbs[i]) cbs[i].checked = checked;
    }
  }

  function bindCheckboxes() {
    // Seçim tıklamaları onRootClick ile delegate — N listener yok
  }

  function openModal(id, overlayId, contentId) {
    var modal = document.getElementById(id);
    var overlay = document.getElementById(overlayId);
    var content = document.getElementById(contentId);
    if (!modal) return;
    modal.classList.remove('hidden');
    setTimeout(function () {
      if (overlay) {
        overlay.classList.remove('opacity-0');
        overlay.classList.add('opacity-100');
      }
      if (content) {
        content.classList.remove('opacity-0', 'scale-95');
        content.classList.add('opacity-100', 'scale-100');
      }
    }, 10);
  }

  function closeModal(id, overlayId, contentId) {
    var overlay = document.getElementById(overlayId);
    var content = document.getElementById(contentId);
    if (overlay) {
      overlay.classList.remove('opacity-100');
      overlay.classList.add('opacity-0');
    }
    if (content) {
      content.classList.remove('opacity-100', 'scale-100');
      content.classList.add('opacity-0', 'scale-95');
    }
    setTimeout(function () {
      var modal = document.getElementById(id);
      if (modal) modal.classList.add('hidden');
    }, 300);
  }

  function openBulkPriceModal(type) {
    var katAlani = document.getElementById('kategori_secim_alani');
    var seciliAlani = document.getElementById('secili_bilgi_alani');
    var idsInput = document.getElementById('price_selected_ids');
    if (type === 'selected') {
      var ids = getSelectedIds();
      if (!ids) {
        toast('Önce ürün seçin', 'info');
        return;
      }
      if (idsInput) idsInput.value = ids;
      var cnt = document.getElementById('price_modal_count');
      if (cnt) cnt.textContent = String(ids.split(',').length);
      if (katAlani) katAlani.classList.add('hidden');
      if (seciliAlani) seciliAlani.classList.remove('hidden');
    } else {
      if (idsInput) idsInput.value = '';
      if (katAlani) katAlani.classList.remove('hidden');
      if (seciliAlani) seciliAlani.classList.add('hidden');
    }
    openModal('bulkPriceModal', 'bulkModalOverlay', 'bulkModalContent');
  }

  function openBulkStockModal(idsOverride) {
    var ids = idsOverride || getSelectedIds();
    if (!ids) {
      toast('Önce ürün seçin', 'info');
      return;
    }
    var inp = document.getElementById('stock_selected_ids');
    if (inp) inp.value = ids;
    var cnt = document.getElementById('stock_modal_count');
    if (cnt) cnt.textContent = String(ids.split(',').length);
    openModal('bulkStockModal', 'stockModalOverlay', 'stockModalContent');
  }

  function bindModalForms() {
    var pf = document.getElementById('gm-ur-price-form');
    if (pf && !pf.__gmUrBound) {
      pf.__gmUrBound = true;
      pf.addEventListener('submit', function (e) {
        e.preventDefault();
        urun({
          islem: 'toplu_fiyat',
          secili_idler: (document.getElementById('price_selected_ids') || {}).value || '',
          hedef_kategori: (document.getElementById('hedef_kategori') || {}).value || 'all',
          islem_yonu: (pf.querySelector('[name="islem_yonu"]') || {}).value || 'arttir',
          islem_tipi: (pf.querySelector('[name="islem_tipi"]') || {}).value || 'yuzde',
          miktar: (pf.querySelector('[name="miktar"]') || {}).value || 0,
        })
          .then(function (data) {
            if (isFail(data)) {
              toast((data && data.mesaj) || 'Güncellenemedi', 'error');
              return;
            }
            toast((data.adet || 0) + ' ürün fiyatı güncellendi', 'success');
            closeModal('bulkPriceModal', 'bulkModalOverlay', 'bulkModalContent');
            clearSelection();
            refreshBoot();
            loadListe();
          })
          .catch(function () {
            toast('Güncellenemedi', 'error');
          });
      });
    }
    var sf = document.getElementById('gm-ur-stock-form');
    if (sf && !sf.__gmUrBound) {
      sf.__gmUrBound = true;
      sf.addEventListener('submit', function (e) {
        e.preventDefault();
        urun({
          islem: 'toplu_stok',
          secili_idler: (document.getElementById('stock_selected_ids') || {}).value || '',
          yeni_stok_durumu: (sf.querySelector('[name="yeni_stok_durumu"]') || {}).value || 1,
        })
          .then(function (data) {
            if (isFail(data)) {
              toast((data && data.mesaj) || 'Güncellenemedi', 'error');
              return;
            }
            toast('Stoklar güncellendi', 'success');
            closeModal('bulkStockModal', 'stockModalOverlay', 'stockModalContent');
            clearSelection();
            refreshBoot();
            loadListe();
          })
          .catch(function () {
            toast('Güncellenemedi', 'error');
          });
      });
    }
  }

  function confirmSil(id) {
    var run = function () {
      urun({ islem: 'sil_kalici', id: id })
        .then(function (data) {
          if (isFail(data)) {
            toast((data && data.mesaj) || 'Silinemedi', 'error');
            return;
          }
          toast('Ürün silindi', 'success');
          refreshBoot();
          loadListe();
        })
        .catch(function () {
          toast('Silinemedi', 'error');
        });
    };
    if (window.Swal) {
      Swal.fire({
        title: 'Emin misiniz?',
        text: 'Bu ürün tamamen silinecektir. Geri alınamaz!',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#0f172a',
        cancelButtonColor: '#F43F5E',
        confirmButtonText: 'Evet, Sil',
        cancelButtonText: 'Vazgeç',
        customClass: { popup: 'rounded-[24px]' },
      }).then(function (result) {
        if (result.isConfirmed) run();
      });
      return;
    }
    if (window.confirm && !window.confirm('Bu ürün tamamen silinsin mi?')) return;
    run();
  }

  function bulkAiFoto() {
    var withG = [];
    var without = 0;
    checkboxes().forEach(function (cb) {
      if (!cb.checked) return;
      if (cb.getAttribute('data-gorsel-var') === '1') withG.push(cb.value);
      else without++;
    });
    if (!withG.length) {
      toast(without ? 'Seçilen ürünlerde görsel yok' : 'Önce ürün seçin', 'info');
      return;
    }
    var fd = { islem: 'olustur_toplu', urun_ids: withG };
    api()
      .postForm('/islem/urun-gorsel-pro-islem.php', fd, { timeoutMs: 60000 })
      .then(function (d) {
        if (isFail(d) && d.durum !== 'tamam') {
          toast((d && d.mesaj) || 'Ai Foto gönderilemedi', 'error');
          return;
        }
        toast((d && d.mesaj) || 'Ai Foto kuyruğa alındı', 'success');
        clearSelection();
      })
      .catch(function () {
        toast('Ai Foto API yok veya yetkisiz', 'error');
      });
  }

  function openAktar() {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.xlsx,.xls,.csv';
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      var body = new FormData();
      body.append('dosya', f);
      body.append('ajax', '1');
      if (window.GM_CSRF_TOKEN) body.append('csrf_token', window.GM_CSRF_TOKEN);
      toast('Dosya yükleniyor…', 'info');
      var base = String(
        (typeof window.GM_PANEL_API_BASE === 'string' && window.GM_PANEL_API_BASE) ||
          'https://gazimenu.com.tr/panel'
      ).replace(/\/+$/, '');
      fetch(base + '/islem/toplu-urun-aktar.php', { method: 'POST', body: body, credentials: 'include' })
        .then(function (r) {
          return r.json().catch(function () {
            return {};
          });
        })
        .then(function (d) {
          if (isFail(d) && !d.ok) {
            toast((d && d.mesaj) || 'Aktarım tamamlandı, liste yenileniyor', d && d.ok ? 'success' : 'info');
          } else {
            toast((d && d.mesaj) || 'Toplu aktarım işlendi', 'success');
          }
          refreshBoot();
          loadListe();
        })
        .catch(function () {
          toast('Aktarım endpoint yanıt vermedi — dosya seçildi ama sunucu native JSON bekliyor olabilir', 'error');
        });
    });
    inp.click();
  }

  function onRootClick(e) {
    var zone = e.target.closest('.product-image-zone');
    if (zone && !e.target.closest('a,button')) {
      var cbId = zone.getAttribute('data-cb-id');
      var cbZ = document.querySelector('.product-cb[value="' + cbId + '"]');
      if (cbZ) {
        var cbsZ = checkboxes();
        var idxZ = cbsZ.indexOf(cbZ);
        if (e.shiftKey && state.lastCheckedIndex != null && idxZ >= 0) {
          selectRange(state.lastCheckedIndex, idxZ, !cbZ.checked);
        } else {
          cbZ.checked = !cbZ.checked;
        }
        if (idxZ >= 0) state.lastCheckedIndex = idxZ;
        updateSelection();
        return;
      }
    }
    var cbEl = e.target.closest('.product-cb');
    if (cbEl) {
      var cbs = checkboxes();
      var idx = cbs.indexOf(cbEl);
      if (e.shiftKey && state.lastCheckedIndex != null && idx >= 0) {
        e.preventDefault();
        selectRange(state.lastCheckedIndex, idx, true);
        updateSelection();
        return;
      }
      if (idx >= 0) state.lastCheckedIndex = idx;
      setTimeout(updateSelection, 0);
      return;
    }
    var sekmeBtn = e.target.closest('[data-sekme]');
    if (sekmeBtn) {
      var s = sekmeBtn.getAttribute('data-sekme') || 'urunler';
      var href = s === 'platform-eslestir' ? '/urunler?sekme=platform-eslestir' : '/urunler';
      if (window.GmRouter) window.GmRouter.navigate(href);
      else window.location.hash = href;
      return;
    }
    var act = e.target.closest('[data-act]');
    if (act) {
      var a = act.getAttribute('data-act');
      if (a === 'close-price') closeModal('bulkPriceModal', 'bulkModalOverlay', 'bulkModalContent');
      if (a === 'close-stock') closeModal('bulkStockModal', 'stockModalOverlay', 'stockModalContent');
      if (a === 'kategori-fiyat') openBulkPriceModal('all');
      if (a === 'fab-fiyat') openBulkPriceModal('selected');
      if (a === 'fab-stok') openBulkStockModal();
      if (a === 'fab-ai') bulkAiFoto();
      if (a === 'secim-kapat') clearSelection();
      if (a === 'sec-hepsi') {
        checkboxes().forEach(function (cb) {
          cb.checked = true;
        });
        updateSelection();
      }
      if (a === 'sec-filtre') {
        var kid = String(state.kat || '');
        checkboxes().forEach(function (cb) {
          cb.checked = cb.getAttribute('data-kat-id') === kid;
        });
        updateSelection();
      }
      if (a === 'sec-kat') {
        var sel = document.getElementById('selectKatDropdown');
        var kid2 = sel ? sel.value : '';
        if (!kid2) {
          toast('Kategori seçin', 'info');
          return;
        }
        var n = 0;
        checkboxes().forEach(function (cb) {
          var match = cb.getAttribute('data-kat-id') === kid2;
          cb.checked = match;
          if (match) n++;
        });
        if (!n) toast('Bu kategoride görünen ürün yok', 'info');
        updateSelection();
      }
      if (a === 'toplu-stok') {
        var ids = getSelectedIds();
        if (!ids) {
          ids = checkboxes()
            .map(function (cb) {
              return cb.value;
            })
            .join(',');
        }
        openBulkStockModal(ids);
      }
      if (a === 'toplu-aktar') {
        if (window.GmRouter) window.GmRouter.navigate('/toplu-urun-aktar');
        else window.location.hash = '/toplu-urun-aktar';
      }
      if (a === 'alerjen-ayar') {
        window.GmRouter.navigate('/menu-alerjen-ayar');
      }
      return;
    }
    var rm = e.target.closest('[data-remove-filter]');
    if (rm) {
      var p = rm.getAttribute('data-remove-filter');
      if (p === 'kategori') state.kat = 'all';
      if (p === 'stok') state.stok = 'all';
      if (p === 'varyasyon') state.varyasyon = 'all';
      if (p === 'resim') state.resim = 'all';
      if (p === 'indirim') state.indirim = 'all';
      if (p === 'platform') state.platform = 'all';
      if (p === 'q') state.q = '';
      paintList();
      loadListe();
      return;
    }
    if (e.target.closest('#gm-ur-filtre-temizle')) {
      state.q = '';
      state.kat = 'all';
      state.stok = 'all';
      state.varyasyon = 'all';
      state.resim = 'all';
      state.indirim = 'all';
      state.platform = 'all';
      paintList();
      loadListe();
      return;
    }
    if (e.target.closest('#filterToggleBtn')) {
      var panel = document.getElementById('filterPanel');
      if (!panel) return;
      var collapsed = panel.classList.toggle('collapsed');
      try {
        localStorage.setItem('gm_urunler_filter_collapsed', collapsed ? '1' : '0');
      } catch (err) {}
      return;
    }
    if (e.target.closest('#gm-ur-yeni')) {
      paintForm({ id: 0, stokta_mi: 1, aktif: 1 });
      return;
    }
    var silBtn = e.target.closest('[data-sil]');
    if (silBtn) {
      confirmSil(Number(silBtn.getAttribute('data-sil')) || 0);
      return;
    }
    var edit = e.target.closest('[data-edit]');
    if (edit) {
      var id = Number(edit.getAttribute('data-edit')) || 0;
      urun({ islem: 'detay', id: id })
        .then(function (data) {
          if (state.destroyed) return;
          if (isFail(data) || !data.urun) {
            toast((data && data.mesaj) || 'Ürün alınamadı', 'error');
            return;
          }
          if (Array.isArray(data.kategoriler)) state.kategoriler = data.kategoriler;
          var u = data.urun;
          if (data.gorsel_url) u.gorsel_url = data.gorsel_url;
          paintQuickEdit(u);
        })
        .catch(function () {
          toast('Ürün alınamadı', 'error');
        });
    }
  }

  function bindQuickEdit() {
    var root = document.getElementById('gm-ur-edit-overlay');
    if (!root) return;
    function close() {
      closeFormOverlay();
    }
    var overlay = root.querySelector('#urunEditOverlay');
    ['urunEditCloseBtn', 'urunEditCancelBtn', 'urunEditCancelBtnMobile'].forEach(function (id) {
      var btn = root.querySelector('#' + id);
      if (btn) btn.addEventListener('click', close);
    });
    if (overlay) overlay.addEventListener('click', close);
    var detay = root.querySelector('#uem-detayli-duzenle-btn');
    if (detay) {
      detay.addEventListener('click', function () {
        var u = state.editing;
        if (!u || !u.id) return;
        paintForm(u);
      });
    }
    var sinirsizEl = root.querySelector('#uem-sinirsiz-stok');
    var stokEl = root.querySelector('#uem-stok');
    var uyariEl = root.querySelector('#uem-stok-uyari');
    var durumEl = root.querySelector('#uem-durum');
    if (sinirsizEl && stokEl) {
      sinirsizEl.addEventListener('change', function () {
        var on = !!sinirsizEl.checked;
        stokEl.disabled = on;
        if (uyariEl) uyariEl.disabled = on;
        if (on) {
          stokEl.value = 0;
          if (uyariEl) uyariEl.value = 0;
          if (durumEl) durumEl.checked = true;
        }
      });
    }
    var dropzone = root.querySelector('#uem-dropzone');
    var fileInput = root.querySelector('#uem-file-input');
    function dosyaSecildi(files) {
      var f = files && files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = String(reader.result || '');
        state.pendingGorsel = {
          dataUrl: dataUrl,
          ext: (f.name.split('.').pop() || 'jpg').toLowerCase(),
        };
        var preview = root.querySelector('#uem-gorsel-preview');
        if (preview) preview.innerHTML = '<img src="' + dataUrl + '" alt="">';
        var durum = root.querySelector('#uem-galeri-durum');
        if (durum) durum.textContent = 'Görsel kaydederken yüklenecek';
      };
      reader.readAsDataURL(f);
    }
    if (dropzone && fileInput) {
      dropzone.addEventListener('click', function () {
        fileInput.click();
      });
      dropzone.addEventListener('dragover', function (e) {
        e.preventDefault();
        dropzone.classList.add('is-drag');
      });
      dropzone.addEventListener('dragleave', function () {
        dropzone.classList.remove('is-drag');
      });
      dropzone.addEventListener('drop', function (e) {
        e.preventDefault();
        dropzone.classList.remove('is-drag');
        if (e.dataTransfer && e.dataTransfer.files.length) dosyaSecildi(e.dataTransfer.files);
      });
      fileInput.addEventListener('change', function () {
        dosyaSecildi(this.files);
        this.value = '';
      });
    }
    var form = root.querySelector('#urunEditForm');
    if (!form) return;

    function bindBeslenmeSatir(satir) {
      if (!satir || satir.dataset.bound === '1') return;
      satir.dataset.bound = '1';
      var sil = satir.querySelector('.gm-ur-bes-sil');
      if (sil) {
        sil.addEventListener('click', function () {
          var liste = form.querySelector('#gm-ur-bes-liste');
          var satirlar = liste ? liste.querySelectorAll('[data-beslenme-row]') : [];
          if (satirlar.length <= 1) {
            satir.querySelectorAll('input').forEach(function (inp) {
              inp.value = '';
            });
            return;
          }
          satir.remove();
        });
      }
    }
    form.querySelectorAll('[data-beslenme-row]').forEach(bindBeslenmeSatir);
    var besEkle = form.querySelector('#gm-ur-bes-ekle');
    if (besEkle) {
      besEkle.addEventListener('click', function () {
        var liste = form.querySelector('#gm-ur-bes-liste');
        if (!liste) return;
        var wrap = document.createElement('div');
        wrap.innerHTML = beslenmeSatirHtml({ metin: '', kalori: null });
        var satir = wrap.firstChild;
        liste.appendChild(satir);
        bindBeslenmeSatir(satir);
      });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var kaydetBtn = form.querySelector('#uem-kaydet-btn');
      var kaydetBtnMobile = form.querySelector('#uem-kaydet-btn-mobile');
      function setDisabled(on) {
        if (kaydetBtn) kaydetBtn.disabled = on;
        if (kaydetBtnMobile) kaydetBtnMobile.disabled = on;
      }
      if (sinirsizEl && sinirsizEl.checked) {
        if (durumEl) durumEl.checked = true;
        if (stokEl) {
          stokEl.disabled = false;
          stokEl.value = 0;
        }
        if (uyariEl) {
          uyariEl.disabled = false;
          uyariEl.value = 0;
        }
      }
      var metinler = [];
      var kaloriler = [];
      form.querySelectorAll('[data-beslenme-row]').forEach(function (row) {
        var m = row.querySelector('input[name="beslenme_kalem_metin[]"]');
        var k = row.querySelector('input[name="beslenme_kalem_kalori[]"]');
        metinler.push(m ? m.value || '' : '');
        kaloriler.push(k ? k.value || '' : '');
      });
      var fields = {
        islem: 'kaydet',
        id: (form.querySelector('[name="id"]') || {}).value || 0,
        urun_adi: (form.querySelector('[name="urun_adi"]') || {}).value || '',
        urun_aciklama: (form.querySelector('[name="urun_aciklama"]') || {}).value || '',
        fiyat: (form.querySelector('[name="fiyat"]') || {}).value || 0,
        alis_fiyati: (form.querySelector('[name="alis_fiyati"]') || {}).value || 0,
        puan_fiyati: (form.querySelector('[name="puan_fiyati"]') || {}).value || 0,
        kdv_orani: (form.querySelector('[name="kdv_orani"]') || {}).value || 10,
        kategori_id: (form.querySelector('[name="kategori_id"]') || {}).value || 0,
        stok: (form.querySelector('[name="stok"]') || {}).value || 0,
        stok_uyari: (form.querySelector('[name="stok_uyari"]') || {}).value || 0,
        sira: (form.querySelector('[name="sira"]') || {}).value || 0,
        indirim_tipi: (form.querySelector('[name="indirim_tipi"]') || {}).value || 'yuzde',
        indirim_miktari: (form.querySelector('[name="indirim_miktari"]') || {}).value || 0,
        menu_efekt: (form.querySelector('[name="menu_efekt"]') || {}).value || 'yok',
        eski_gorsel: (form.querySelector('[name="eski_gorsel"]') || {}).value || '',
        alerjen_json: (form.querySelector('[name="alerjen_json"]') || {}).value || '[]',
        beslenme_kalem_metin: metinler,
        beslenme_kalem_kalori: kaloriler,
      };
      if (durumEl && durumEl.checked) fields.durum = 1;
      fields.stokta_mi = durumEl && durumEl.checked ? 1 : 0;
      if (sinirsizEl && sinirsizEl.checked) fields.sinirsiz_stok = 1;
      if (form.querySelector('[name="bigel_online"]') && form.querySelector('[name="bigel_online"]').checked) {
        fields.bigel_online = 1;
      }
      if (form.querySelector('#uem-indirim-aktif') && form.querySelector('#uem-indirim-aktif').checked) {
        fields.indirim_aktif = 1;
      }
      if (state.pendingGorsel && state.pendingGorsel.dataUrl) {
        fields.gorsel_base64 = state.pendingGorsel.dataUrl;
        fields.gorsel_ext = state.pendingGorsel.ext;
      }
      setDisabled(true);
      urun(fields)
        .then(function (data) {
          setDisabled(false);
          if (isFail(data)) {
            toast((data && data.mesaj) || 'Ürün güncellenemedi.', 'error');
            return;
          }
          toast(data.mesaj || 'Ürün güncellendi.', 'success');
          refreshBoot();
          closeFormOverlay();
          loadListe();
        })
        .catch(function () {
          setDisabled(false);
          toast('Bağlantı hatası.', 'error');
        });
    });
  }

  function bindForm() {
    var root = document.getElementById('gm-ur-edit-overlay') || state.rootEl;
    if (!root) return;
    if (state.editing && state.editing.id && window.GmUrunVaryasyon && typeof window.GmUrunVaryasyon.init === 'function') {
      window.GmUrunVaryasyon.init(state.editing.id);
    }
    if (state.editing && state.editing.id && window.GmUrunGaleri && typeof window.GmUrunGaleri.init === 'function') {
      window.GmUrunGaleri.init(state.editing.id, {
        imgBase: '/img/urunler/' + encodeURIComponent(state.slug || 'default') + '/',
        aiFoto: !!meta().ai_foto,
      });
    }
    state.quill = null;
    var editorHost = root.querySelector('#urun_aciklama_editor');
    var aciklamaEl = root.querySelector('#urun_aciklama');
    if (editorHost && window.Quill) {
      state.quill = new window.Quill(editorHost, {
        theme: 'snow',
        placeholder: 'Ürün açıklaması',
        modules: {
          toolbar: [['bold', 'italic', 'underline'], [{ list: 'ordered' }, { list: 'bullet' }], ['link'], ['clean']],
        },
      });
      var html = aciklamaEl ? aciklamaEl.value : '';
      if (typeof window.quillEditorSetHtml === 'function') window.quillEditorSetHtml(state.quill, html);
      else if (html) state.quill.root.innerHTML = html;
    }
    var back = root.querySelector('#gm-ur-back');
    if (back) {
      back.addEventListener('click', function () {
        closeFormOverlay();
        loadListe();
      });
    }
    var sil = root.querySelector('#gm-ur-sil');
    if (sil && state.editing && state.editing.id) {
      sil.addEventListener('click', function () {
        if (window.confirm && !window.confirm('Bu ürün satıştan kaldırılsın mı?')) return;
        urun({ islem: 'sil', id: state.editing.id })
          .then(function (data) {
            if (isFail(data)) {
              toast((data && data.mesaj) || 'Silinemedi', 'error');
              return;
            }
            toast('Satıştan kaldırıldı', 'success');
            refreshBoot();
            closeFormOverlay();
            loadListe();
          })
          .catch(function () {
            toast('Silinemedi', 'error');
          });
      });
    }
    var file = root.querySelector('#gm-ur-gorsel');
    if (file) {
      file.addEventListener('change', function () {
        var f = file.files && file.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          var dataUrl = String(reader.result || '');
          state.pendingGorsel = {
            dataUrl: dataUrl,
            ext: (f.name.split('.').pop() || 'jpg').toLowerCase(),
          };
          var wrap = document.getElementById('gm-ur-img-wrap');
          if (wrap) {
            wrap.innerHTML = '<img id="gm-ur-img" src="' + dataUrl + '" alt="" class="w-full h-full object-cover">';
          }
        };
        reader.readAsDataURL(f);
      });
    }
    var form = root.querySelector('#gm-ur-form');
    if (form) {
      var stokEl = form.querySelector('[name="stok"]');
      var sinirsizEl = form.querySelector('[name="sinirsiz_stok"]');
      if (sinirsizEl && stokEl) {
        sinirsizEl.addEventListener('change', function () {
          stokEl.disabled = !!sinirsizEl.checked;
        });
      }
      form.querySelectorAll('[name="alerjen"]').forEach(function (cb) {
        cb.addEventListener('change', function () {
          var lab = cb.closest('.gm-ur-al');
          if (lab) lab.classList.toggle('is-on', cb.checked);
        });
      });

      function beslenmeToplamGuncelle() {
        var goster = form.querySelector('#gm-ur-bes-toplam');
        if (!goster) return;
        var toplam = 0;
        var varMi = false;
        form.querySelectorAll('.gm-ur-bes-kcal').forEach(function (inp) {
          var v = parseInt(inp.value, 10);
          if (!isNaN(v) && v > 0) {
            toplam += v;
            varMi = true;
          }
        });
        goster.textContent = varMi ? toplam + ' kcal' : '—';
      }

      function bindBeslenmeSatir(satir) {
        if (!satir || satir.dataset.bound === '1') return;
        satir.dataset.bound = '1';
        var sil = satir.querySelector('.gm-ur-bes-sil');
        if (sil) {
          sil.addEventListener('click', function () {
            var liste = form.querySelector('#gm-ur-bes-liste');
            var satirlar = liste ? liste.querySelectorAll('[data-beslenme-row]') : [];
            if (satirlar.length <= 1) {
              satir.querySelectorAll('input').forEach(function (inp) {
                inp.value = '';
              });
              beslenmeToplamGuncelle();
              return;
            }
            satir.remove();
            beslenmeToplamGuncelle();
          });
        }
        var kcal = satir.querySelector('.gm-ur-bes-kcal');
        if (kcal) kcal.addEventListener('input', beslenmeToplamGuncelle);
      }

      form.querySelectorAll('[data-beslenme-row]').forEach(bindBeslenmeSatir);
      var besEkle = form.querySelector('#gm-ur-bes-ekle');
      if (besEkle) {
        besEkle.addEventListener('click', function () {
          var liste = form.querySelector('#gm-ur-bes-liste');
          if (!liste) return;
          var wrap = document.createElement('div');
          wrap.innerHTML = beslenmeSatirHtml({ metin: '', kalori: null });
          var satir = wrap.firstChild;
          liste.appendChild(satir);
          bindBeslenmeSatir(satir);
          var metin = satir.querySelector('input[name="beslenme_kalem_metin[]"]');
          if (metin) metin.focus();
          beslenmeToplamGuncelle();
        });
      }
      beslenmeToplamGuncelle();

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var metinler = [];
        var kaloriler = [];
        form.querySelectorAll('[data-beslenme-row]').forEach(function (row) {
          var m = row.querySelector('input[name="beslenme_kalem_metin[]"]');
          var k = row.querySelector('input[name="beslenme_kalem_kalori[]"]');
          metinler.push(m ? m.value || '' : '');
          kaloriler.push(k ? k.value || '' : '');
        });
        var fields = {
          islem: 'kaydet',
          id: form.querySelector('[name="id"]').value || 0,
          urun_adi: form.querySelector('[name="urun_adi"]').value || '',
          fiyat: form.querySelector('[name="fiyat"]').value || 0,
          alis_fiyati: (form.querySelector('[name="alis_fiyati"]') || {}).value || 0,
          puan_fiyati: (form.querySelector('[name="puan_fiyati"]') || {}).value || 0,
          kdv_orani: (form.querySelector('[name="kdv_orani"]') || {}).value || 10,
          kategori_id: form.querySelector('[name="kategori_id"]').value || 0,
          stok: (form.querySelector('[name="stok"]') || {}).value || 0,
          stok_uyari: (form.querySelector('[name="stok_uyari"]') || {}).value || 0,
          sira: form.querySelector('[name="sira"]').value || 0,
          aciklama: (function () {
            if (state.quill && typeof window.quillEditorGetHtml === 'function') {
              return window.quillEditorGetHtml(state.quill);
            }
            if (state.quill && state.quill.root) return state.quill.root.innerHTML || '';
            return form.querySelector('[name="aciklama"]').value || '';
          })(),
          stokta_mi: form.querySelector('[name="stokta_mi"]').checked ? 1 : 0,
          indirim_tipi: (form.querySelector('[name="indirim_tipi"]') || {}).value || 'yuzde',
          indirim_miktari: (form.querySelector('[name="indirim_miktari"]') || {}).value || 0,
          menu_efekt: (form.querySelector('[name="menu_efekt"]') || {}).value || 'yok',
          eski_gorsel: (form.querySelector('[name="eski_gorsel"]') || {}).value || '',
          beslenme_kalem_metin: metinler,
          beslenme_kalem_kalori: kaloriler,
          alerjen_kodlari: Array.prototype.map.call(
            form.querySelectorAll('[name="alerjen"]:checked'),
            function (el) {
              return el.value;
            }
          ),
          alerjen_json: JSON.stringify(
            Array.prototype.map.call(form.querySelectorAll('[name="alerjen"]:checked'), function (el) {
              return el.value;
            })
          ),
        };
        if (form.querySelector('[name="sinirsiz_stok"]').checked) fields.sinirsiz_stok = 1;
        if (form.querySelector('[name="bigel_online"]') && form.querySelector('[name="bigel_online"]').checked) {
          fields.bigel_online = 1;
        }
        if (form.querySelector('[name="indirim_aktif"]') && form.querySelector('[name="indirim_aktif"]').checked) {
          fields.indirim_aktif = 1;
        }
        if (state.pendingGorsel && state.pendingGorsel.dataUrl) {
          fields.gorsel_base64 = state.pendingGorsel.dataUrl;
          fields.gorsel_ext = state.pendingGorsel.ext;
        }
        urun(fields)
          .then(function (data) {
            if (isFail(data)) {
              toast((data && data.mesaj) || 'Kaydedilemedi', 'error');
              return;
            }
            toast('Kaydedildi', 'success');
            refreshBoot();
            closeFormOverlay();
            loadListe();
          })
          .catch(function () {
            toast('Kaydedilemedi', 'error');
          });
      });
    }
  }

  function openFromQuery(query) {
    query = query || {};
    if (query.yeni === '1' || query.yeni === 'true') {
      paintForm({ id: 0, stokta_mi: 1, aktif: 1 });
      return;
    }
    var id = Number(query.duzenle || query.id || 0);
    if (id <= 0) return;
    urun({ islem: 'detay', id: id })
      .then(function (data) {
        if (state.destroyed) return;
        if (isFail(data) || !data.urun) {
          toast((data && data.mesaj) || 'Ürün alınamadı', 'error');
          return;
        }
        if (Array.isArray(data.kategoriler)) state.kategoriler = data.kategoriler;
        var u = data.urun;
        if (data.gorsel_url) u.gorsel_url = data.gorsel_url;
        paintForm(u);
      })
      .catch(function () {
        toast('Ürün alınamadı', 'error');
      });
  }

  function mount(el, params, query) {
    state.destroyed = false;
    state.rootEl = el;
    state.editing = null;
    query = query || {};
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.addEventListener('click', onRootClick);
    document.addEventListener('click', onDocClick);
    state.keyHandler = function (e) {
      var tag = ((e.target && e.target.tagName) || '').toLowerCase();
      var typing = ['input', 'textarea', 'select'].indexOf(tag) >= 0 || (e.target && e.target.isContentEditable);
      if (typing) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        checkboxes().forEach(function (cb) {
          cb.checked = true;
        });
        updateSelection();
      }
      if (e.key === 'Escape') closeFormOverlay();
    };
    document.addEventListener('keydown', state.keyHandler);
    if (query.sekme === 'platform-eslestir') {
      paintPlatform();
    } else {
      paintList();
      loadListe().then(function () {
        openFromQuery(query);
      });
    }
    if (api() && typeof api().fetchBootstrap === 'function') {
      api()
        .fetchBootstrap()
        .then(function (boot) {
          if (boot && (boot.isletme_subdomain_slug || boot.slug)) {
            state.slug = boot.isletme_subdomain_slug || boot.slug;
            // Sadece slug — grid'i yeniden basma
          }
        })
        .catch(function () {});
    }
    if (state.tickTimer) window.clearInterval(state.tickTimer);
    state.tickTimer = window.setInterval(tickTime, 1000);
  }

  function unmount() {
    state.destroyed = true;
    if (state.rootEl) {
      state.rootEl.removeEventListener('click', onRootClick);
    }
    document.removeEventListener('click', onDocClick);
    if (state.keyHandler) {
      document.removeEventListener('keydown', state.keyHandler);
      state.keyHandler = null;
    }
    closeFormOverlay();
    state.rootEl = null;
    if (state.tickTimer) {
      window.clearInterval(state.tickTimer);
      state.tickTimer = null;
    }
    if (state.searchTimer) {
      window.clearTimeout(state.searchTimer);
      state.searchTimer = null;
    }
    document.body.classList.remove(
      'gm-route-fullscreen',
      BODY,
      'gm-pro-light-shell',
      'has-selection-bar',
      'gm-urun-edit-open'
    );
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.urunler = {
    name: 'urunler',
    path: '/urunler',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
