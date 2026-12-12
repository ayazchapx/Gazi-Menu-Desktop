/**
 * Cariler (Veresiye) — Pro tema, tam yönetim
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-veresiye-body';
  var state = {
    destroyed: false,
    rootEl: null,
    view: 'list', // list | detail | form
    q: '',
    aktif: '1',
    list: null,
    detay: null,
    cariId: 0,
    sepet: {},
    formCari: null,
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

  function toast(msg, type) {
    if (window.Swal) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: type === 'error' ? 'error' : type === 'info' ? 'info' : 'success',
        title: msg,
        showConfirmButton: false,
        timer: 2200,
      });
      return;
    }
    try {
      window.alert(msg);
    } catch (e) {}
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
    var el = document.getElementById('gmProAyTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function fmtTl(n) {
    var x = Number(n);
    if (isNaN(x)) x = 0;
    try {
      return (
        x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺'
      );
    } catch (e) {
      return x.toFixed(2).replace('.', ',') + ' ₺';
    }
  }

  function chrome(subtitle) {
    return (
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: subtitle }) : '') + '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProAyTime">--:--</div>' +
      '</div></header>'
    );
  }

  function ve(fields) {
    return api().postForm('/islem/veresiye-api.php', fields || {});
  }

  function root() {
    return state.rootEl;
  }

  /* —— LIST —— */
  function renderList() {
    var el = root();
    if (!el) return;
    state.view = 'list';
    el.innerHTML =
      '<div class="gm-pro-veresiye">' +
      chrome('VERESİYE') +
      '<main class="main-content gm-ve-main">' +
      '<div class="gm-ve-hero">' +
      '<div><h1>Veresiye <span class="text-violet-600">Cari</span></h1>' +
      '<p class="gm-ve-lede">Esnaf ve düzenli müşteriler için aylık / dönemsel borç takibi.</p></div>' +
      '<button type="button" class="gm-ve-btn is-primary" id="ve-yeni"><i class="fas fa-plus"></i> Yeni cari hesap</button>' +
      '</div>' +
      '<div class="gm-ve-stats">' +
      '<div class="gm-ve-stat is-rose"><span>Toplam açık borç</span><strong id="ve-toplam-acik">…</strong></div>' +
      '<div class="gm-ve-stat is-dark"><span>Aktif cari hesap</span><strong id="ve-aktif-sayi">…</strong></div>' +
      '</div>' +
      '<div class="gm-ve-actions">' +
      '<input type="search" id="ve-q" class="gm-ve-input" placeholder="İsim veya telefon ara…" value="' +
      esc(state.q) +
      '">' +
      '<button type="button" class="gm-ve-btn" id="ve-ara">Ara</button>' +
      '</div>' +
      '<div class="gm-ve-card"><div id="ve-list" class="gm-ve-list">Yükleniyor…</div></div>' +
      '</main></div>';
    tickTime();
    bindList();
    loadList();
  }

  function bindList() {
    var el = root();
    if (!el) return;
    el.querySelector('#ve-ara').addEventListener('click', function () {
      state.q = (el.querySelector('#ve-q') && el.querySelector('#ve-q').value) || '';
      loadList();
    });
    el.querySelector('#ve-q').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        state.q = ev.target.value || '';
        loadList();
      }
    });
    el.querySelector('#ve-yeni').addEventListener('click', function () {
      state.formCari = null;
      renderForm();
    });
  }

  function loadList() {
    var box = document.getElementById('ve-list');
    if (box) box.innerHTML = '<div class="gm-ve-empty">Yükleniyor…</div>';
    ve({ islem: 'listele', q: state.q, aktif: state.aktif })
      .then(function (res) {
        if (state.destroyed || state.view !== 'list') return;
        if (!res || !res.ok) {
          if (box) {
            box.innerHTML =
              '<div class="gm-ve-empty">' +
              esc((res && res.mesaj) || 'Liste alınamadı') +
              '</div>';
          }
          return;
        }
        state.list = res;
        var acik = document.getElementById('ve-toplam-acik');
        var sayi = document.getElementById('ve-aktif-sayi');
        if (acik) acik.textContent = res.toplam_acik_yazi || fmtTl(res.toplam_acik);
        if (sayi) sayi.textContent = String(res.aktif_sayisi || 0);
        renderListRows(res.cariler || []);
      })
      .catch(function () {
        if (box) box.innerHTML = '<div class="gm-ve-empty">Bağlantı hatası</div>';
      });
  }

  function renderListRows(cariler) {
    var box = document.getElementById('ve-list');
    if (!box) return;
    if (!cariler.length) {
      box.innerHTML =
        '<div class="gm-ve-empty"><i class="fas fa-hand-holding-dollar"></i><p>Henüz cari hesap yok</p>' +
        '<p class="gm-ve-muted">Veresiye vereceğiniz müşteri veya esnaf için cari açın.</p></div>';
      return;
    }
    var html =
      '<table class="gm-ve-table"><thead><tr>' +
      '<th>Cari</th><th>Plan</th><th class="r">Bakiye</th><th class="r">Son işlem</th><th></th>' +
      '</tr></thead><tbody>';
    cariler.forEach(function (c) {
      var bakClass = Number(c.bakiye) > 0.001 ? 'is-rose' : 'is-ok';
      html +=
        '<tr data-id="' +
        esc(c.id) +
        '">' +
        '<td><strong>' +
        esc(c.unvan) +
        '</strong>' +
        (c.telefon ? '<div class="gm-ve-muted">' + esc(c.telefon) + '</div>' : '') +
        '</td>' +
        '<td>' +
        esc(c.plan || '') +
        '</td>' +
        '<td class="r ' +
        bakClass +
        '">' +
        esc(c.bakiye_yazi || fmtTl(c.bakiye)) +
        '</td>' +
        '<td class="r gm-ve-muted">' +
        esc(c.son_islem || '—') +
        '</td>' +
        '<td class="r"><button type="button" class="gm-ve-link" data-open="' +
        esc(c.id) +
        '">Detay <i class="fas fa-arrow-right"></i></button></td></tr>';
    });
    html += '</tbody></table>';
    box.innerHTML = html;
    box.querySelectorAll('[data-open]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openDetail(Number(btn.getAttribute('data-open') || 0));
      });
    });
    box.querySelectorAll('tr[data-id]').forEach(function (tr) {
      tr.addEventListener('dblclick', function () {
        openDetail(Number(tr.getAttribute('data-id') || 0));
      });
    });
  }

  /* —— FORM (yeni/düzenle) —— */
  function renderForm() {
    var el = root();
    if (!el) return;
    state.view = 'form';
    var c = state.formCari || {};
    var isEdit = !!c.id;
    el.innerHTML =
      '<div class="gm-pro-veresiye">' +
      chrome(isEdit ? 'CARİ DÜZENLE' : 'YENİ CARİ') +
      '<main class="main-content gm-ve-main">' +
      '<button type="button" class="gm-ve-back" id="ve-form-geri"><i class="fas fa-arrow-left"></i> Geri</button>' +
      '<div class="gm-ve-card gm-ve-form">' +
      '<label>Unvan / ad <input id="f-unvan" class="gm-ve-input" maxlength="200" value="' +
      esc(c.unvan || '') +
      '" placeholder="Örn. Ahmet Bakkal"></label>' +
      '<label>Telefon <input id="f-telefon" class="gm-ve-input" value="' +
      esc(c.telefon || '') +
      '"></label>' +
      '<label>Ödeme periyodu <select id="f-periyod" class="gm-ve-input">' +
      opt('aylik', 'Aylık', c.odeme_periyodu) +
      opt('haftalik', 'Haftalık', c.odeme_periyodu) +
      opt('serbest', 'Serbest', c.odeme_periyodu) +
      '</select></label>' +
      '<label>Vade günü (1–28, aylık) <input id="f-vade" type="number" min="1" max="28" class="gm-ve-input" value="' +
      esc(c.vade_gunu || 1) +
      '"></label>' +
      '<label>Adres <input id="f-adres" class="gm-ve-input" value="' +
      esc(c.adres || '') +
      '"></label>' +
      '<label>Notlar <textarea id="f-notlar" class="gm-ve-input" rows="3">' +
      esc(c.notlar || '') +
      '</textarea></label>' +
      '<div class="gm-ve-form-actions">' +
      '<button type="button" class="gm-ve-btn is-primary" id="ve-form-kaydet">Kaydet</button>' +
      '</div></div></main></div>';
    tickTime();
    el.querySelector('#ve-form-geri').addEventListener('click', function () {
      if (isEdit) openDetail(c.id);
      else renderList();
    });
    el.querySelector('#ve-form-kaydet').addEventListener('click', saveCariForm);
  }

  function opt(val, label, cur) {
    return (
      '<option value="' +
      esc(val) +
      '"' +
      (String(cur || 'aylik') === val ? ' selected' : '') +
      '>' +
      esc(label) +
      '</option>'
    );
  }

  function saveCariForm() {
    var payload = {
      islem: 'cari_kaydet',
      cari_id: state.formCari && state.formCari.id ? state.formCari.id : 0,
      unvan: (document.getElementById('f-unvan') || {}).value || '',
      telefon: (document.getElementById('f-telefon') || {}).value || '',
      adres: (document.getElementById('f-adres') || {}).value || '',
      notlar: (document.getElementById('f-notlar') || {}).value || '',
      odeme_periyodu: (document.getElementById('f-periyod') || {}).value || 'aylik',
      vade_gunu: (document.getElementById('f-vade') || {}).value || 1,
    };
    ve(payload).then(function (res) {
      if (!res || !res.ok) {
        toast((res && res.mesaj) || 'Kaydedilemedi', 'error');
        return;
      }
      toast(res.mesaj || 'Kaydedildi');
      openDetail(Number(res.cari_id || payload.cari_id || 0));
    });
  }

  /* —— DETAIL —— */
  function openDetail(id) {
    if (!id) return;
    state.cariId = id;
    state.sepet = {};
    state.view = 'detail';
    var el = root();
    if (!el) return;
    el.innerHTML =
      '<div class="gm-pro-veresiye">' +
      chrome('CARİ DETAY') +
      '<main class="main-content gm-ve-main"><div class="gm-ve-empty">Yükleniyor…</div></main></div>';
    tickTime();
    ve({ islem: 'detay', cari_id: id })
      .then(function (res) {
        if (state.destroyed || state.view !== 'detail') return;
        if (!res || !res.ok || !res.cari) {
          toast((res && res.mesaj) || 'Detay alınamadı', 'error');
          renderList();
          return;
        }
        state.detay = res;
        paintDetail();
      })
      .catch(function () {
        toast('Bağlantı hatası', 'error');
        renderList();
      });
  }

  function paintDetail() {
    var el = root();
    var d = state.detay;
    if (!el || !d || !d.cari) return;
    var c = d.cari;
    var bakClass = Number(c.bakiye) > 0.001 ? 'is-rose' : 'is-ok';
    var html =
      '<div class="gm-pro-veresiye">' +
      chrome('CARİ DETAY') +
      '<main class="main-content gm-ve-main">' +
      '<button type="button" class="gm-ve-back" id="ve-det-geri"><i class="fas fa-arrow-left"></i> Tüm cariler</button>' +
      '<div class="gm-ve-det-head">' +
      '<div><h1>' +
      esc(c.unvan) +
      '</h1>' +
      (c.telefon ? '<p class="gm-ve-muted"><i class="fas fa-phone"></i> ' + esc(c.telefon) + '</p>' : '') +
      '<p class="gm-ve-plan">' +
      esc(c.plan || '') +
      '</p></div>' +
      '<div class="gm-ve-det-side">' +
      '<div class="gm-ve-stat ' +
      bakClass +
      '"><span>Bakiye</span><strong>' +
      esc(c.bakiye_yazi || fmtTl(c.bakiye)) +
      '</strong></div>' +
      '<button type="button" class="gm-ve-btn" id="ve-duzenle">Düzenle</button>' +
      '</div></div>' +
      '<div class="gm-ve-grid">' +
      '<section class="gm-ve-card">' +
      '<h2><i class="fas fa-cart-plus"></i> Veresiye ekle (borç)</h2>' +
      '<input type="search" id="ve-urun-ara" class="gm-ve-input" placeholder="Ürün ara…">' +
      '<div class="gm-ve-urunler" id="ve-urunler"></div>' +
      '<div class="gm-ve-sepet" id="ve-sepet"></div>' +
      '<label>Manuel tutar <input type="number" step="0.01" min="0" id="ve-borc-tutar" class="gm-ve-input" placeholder="0,00"></label>' +
      '<label>Açıklama <input id="ve-borc-ack" class="gm-ve-input" placeholder="İsteğe bağlı"></label>' +
      '<label>Vade <input type="date" id="ve-borc-vade" class="gm-ve-input" value="' +
      esc(d.varsayilan_vade || '') +
      '"></label>' +
      '<button type="button" class="gm-ve-btn is-primary" id="ve-borc-kaydet">Borç kaydet</button>' +
      '</section>' +
      '<section class="gm-ve-card">' +
      '<h2><i class="fas fa-money-bill-wave"></i> Ödeme al</h2>' +
      '<label>Tutar <input type="number" step="0.01" min="0" id="ve-odeme-tutar" class="gm-ve-input" placeholder="0,00"></label>' +
      '<label>Açıklama <input id="ve-odeme-ack" class="gm-ve-input"></label>' +
      '<button type="button" class="gm-ve-btn is-ok" id="ve-odeme-kaydet">Ödeme kaydet</button>' +
      '<hr class="gm-ve-hr">' +
      '<button type="button" class="gm-ve-btn is-warn" id="ve-pasif">Pasife al</button>' +
      '<button type="button" class="gm-ve-btn is-danger" id="ve-sil">Kalıcı sil</button>' +
      '</section></div>' +
      '<section class="gm-ve-card">' +
      '<h2>Hareketler</h2>' +
      '<div id="ve-hareketler"></div>' +
      '</section></main></div>';
    el.innerHTML = html;
    tickTime();
    paintUrunler('');
    paintSepet();
    paintHareketler(d.hareketler || []);
    bindDetail();
  }

  function bindDetail() {
    var el = root();
    if (!el) return;
    el.querySelector('#ve-det-geri').addEventListener('click', renderList);
    el.querySelector('#ve-duzenle').addEventListener('click', function () {
      state.formCari = state.detay.cari;
      renderForm();
    });
    el.querySelector('#ve-urun-ara').addEventListener('input', function (ev) {
      paintUrunler(ev.target.value || '');
    });
    el.querySelector('#ve-borc-kaydet').addEventListener('click', kaydetBorc);
    el.querySelector('#ve-odeme-kaydet').addEventListener('click', kaydetOdeme);
    el.querySelector('#ve-pasif').addEventListener('click', function () {
      if (!window.confirm('Cari pasife alınsın mı?')) return;
      ve({ islem: 'cari_pasif', cari_id: state.cariId }).then(function (res) {
        toast((res && res.mesaj) || (res && res.ok ? 'Tamam' : 'Hata'), res && res.ok ? 'success' : 'error');
        if (res && res.ok) renderList();
      });
    });
    el.querySelector('#ve-sil').addEventListener('click', function () {
      if (!window.confirm('Cari kalıcı silinsin mi? Bu işlem geri alınamaz.')) return;
      ve({ islem: 'cari_sil', cari_id: state.cariId }).then(function (res) {
        toast((res && res.mesaj) || (res && res.ok ? 'Silindi' : 'Hata'), res && res.ok ? 'success' : 'error');
        if (res && res.ok) renderList();
      });
    });
  }

  function paintUrunler(q) {
    var box = document.getElementById('ve-urunler');
    if (!box || !state.detay) return;
    var qq = String(q || '')
      .toLowerCase()
      .trim();
    var list = (state.detay.urunler || []).filter(function (u) {
      if (!qq) return true;
      return String(u.urun_adi || '')
        .toLowerCase()
        .includes(qq);
    });
    var html = '';
    list.slice(0, 80).forEach(function (u) {
      html +=
        '<button type="button" class="gm-ve-urun" data-uid="' +
        esc(u.id) +
        '"><span>' +
        esc(u.urun_adi) +
        '</span><strong>' +
        fmtTl(u.fiyat) +
        '</strong></button>';
    });
    box.innerHTML = html || '<div class="gm-ve-muted">Ürün yok</div>';
    box.querySelectorAll('.gm-ve-urun').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = Number(btn.getAttribute('data-uid') || 0);
        var u = (state.detay.urunler || []).find(function (x) {
          return Number(x.id) === id;
        });
        if (!u) return;
        var cur = state.sepet[id];
        if (cur) cur.adet = Math.round((cur.adet + 1) * 1000) / 1000;
        else
          state.sepet[id] = {
            urun_id: id,
            urun_adi: u.urun_adi,
            birim_fiyat: Number(u.fiyat) || 0,
            adet: 1,
          };
        paintSepet();
      });
    });
  }

  function paintSepet() {
    var box = document.getElementById('ve-sepet');
    if (!box) return;
    var keys = Object.keys(state.sepet);
    if (!keys.length) {
      box.innerHTML = '<div class="gm-ve-muted">Sepet boş — ürün seçin veya manuel tutar girin</div>';
      return;
    }
    var toplam = 0;
    var html = '<ul class="gm-ve-sepet-list">';
    keys.forEach(function (k) {
      var it = state.sepet[k];
      var t = Math.round(it.adet * it.birim_fiyat * 100) / 100;
      toplam += t;
      html +=
        '<li><span>' +
        esc(it.urun_adi) +
        ' × ' +
        esc(it.adet) +
        '</span><strong>' +
        fmtTl(t) +
        '</strong>' +
        '<button type="button" data-rm="' +
        esc(k) +
        '">×</button></li>';
    });
    html +=
      '</ul><div class="gm-ve-sepet-toplam">Sepet: <strong>' + fmtTl(toplam) + '</strong></div>';
    box.innerHTML = html;
    box.querySelectorAll('[data-rm]').forEach(function (b) {
      b.addEventListener('click', function () {
        delete state.sepet[b.getAttribute('data-rm')];
        paintSepet();
      });
    });
  }

  function paintHareketler(list) {
    var box = document.getElementById('ve-hareketler');
    if (!box) return;
    if (!list.length) {
      box.innerHTML = '<div class="gm-ve-muted">Hareket yok</div>';
      return;
    }
    var html = '<ul class="gm-ve-hareket">';
    list.forEach(function (h) {
      var tipLabel = h.tip === 'odeme' ? 'Ödeme' : 'Borç';
      var tipClass = h.tip === 'odeme' ? 'is-ok' : 'is-rose';
      if (h.durum !== 'aktif') tipClass = 'is-mute';
      html +=
        '<li class="' +
        tipClass +
        '"><div><strong>' +
        tipLabel +
        '</strong> · ' +
        esc(h.tarih) +
        (h.aciklama ? '<div class="gm-ve-muted">' + esc(h.aciklama) + '</div>' : '') +
        (h.durum !== 'aktif' ? '<div class="gm-ve-muted">İptal</div>' : '') +
        '</div><div class="gm-ve-har-right"><strong>' +
        esc(h.tutar_yazi || fmtTl(h.tutar)) +
        '</strong>' +
        (h.iptal_edilebilir
          ? '<button type="button" class="gm-ve-link" data-iptal="' +
            esc(h.id) +
            '" data-tip="' +
            esc(h.tip) +
            '">İptal</button>'
          : '') +
        '</div></li>';
    });
    html += '</ul>';
    box.innerHTML = html;
    box.querySelectorAll('[data-iptal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!window.confirm('Bu hareket iptal edilsin mi?')) return;
        ve({
          islem: 'hareket_iptal',
          cari_id: state.cariId,
          hareket_id: btn.getAttribute('data-iptal'),
        }).then(function (res) {
          toast((res && res.mesaj) || (res && res.ok ? 'İptal' : 'Hata'), res && res.ok ? 'success' : 'error');
          if (res && res.ok) openDetail(state.cariId);
        });
      });
    });
  }

  function kaydetBorc() {
    var kalemler = Object.keys(state.sepet).map(function (k) {
      return state.sepet[k];
    });
    var tutar = Number((document.getElementById('ve-borc-tutar') || {}).value || 0) || 0;
    ve({
      islem: 'borc_ekle',
      cari_id: state.cariId,
      tutar: tutar,
      aciklama: (document.getElementById('ve-borc-ack') || {}).value || '',
      vade_tarihi: (document.getElementById('ve-borc-vade') || {}).value || '',
      kalemler_json: JSON.stringify(kalemler),
    }).then(function (res) {
      toast((res && res.mesaj) || (res && res.ok ? 'Kaydedildi' : 'Hata'), res && res.ok ? 'success' : 'error');
      if (res && res.ok) {
        state.sepet = {};
        openDetail(state.cariId);
      }
    });
  }

  function kaydetOdeme() {
    ve({
      islem: 'odeme_ekle',
      cari_id: state.cariId,
      tutar: (document.getElementById('ve-odeme-tutar') || {}).value || 0,
      aciklama: (document.getElementById('ve-odeme-ack') || {}).value || '',
    }).then(function (res) {
      toast((res && res.mesaj) || (res && res.ok ? 'Kaydedildi' : 'Hata'), res && res.ok ? 'success' : 'error');
      if (res && res.ok) openDetail(state.cariId);
    });
  }

  /* —— PAGE —— */
  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    document.body.classList.add(BODY, 'gm-pro-light-shell', 'gm-route-fullscreen');
    document.body.classList.remove('gm-route-dashboard');
    if (!window.__gmProAyTimer) {
      window.__gmProAyTimer = window.setInterval(tickTime, 1000);
    }
    var hash = String(window.location.hash || '');
    var m = hash.match(/[?&]id=(\d+)/);
    if (m) openDetail(Number(m[1]));
    else renderList();
  }

  function unmount() {
    state.destroyed = true;
    state.rootEl = null;
    document.body.classList.remove(BODY, 'gm-pro-light-shell', 'gm-route-fullscreen');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.cariler = {
    name: 'cariler',
    path: '/cariler',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
