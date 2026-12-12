/**
 * Müşteriler (CRM) — Pro tema
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-musteriler-body';
  var state = {
    destroyed: false,
    rootEl: null,
    q: '',
    view: 'list',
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
        icon: type === 'error' ? 'error' : 'success',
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

  function mu(fields) {
    return api().postForm('/islem/musteriler-api.php', fields || {});
  }

  function root() {
    return state.rootEl;
  }

  function renderList() {
    var el = root();
    if (!el) return;
    state.view = 'list';
    el.innerHTML =
      '<div class="gm-pro-musteriler">' +
      chrome('MÜŞTERİLER') +
      '<main class="main-content gm-mu-main">' +
      '<div class="gm-mu-hero">' +
      '<div><h1>Müşteri <span style="color:#4f46e5">CRM</span></h1>' +
      '<p class="gm-mu-lede">Sadakat, puan ve iletişim bilgileri. Veresiye için <a href="#/cariler">Cariler</a> sayfasını kullanın.</p></div>' +
      '<button type="button" class="gm-mu-btn is-primary" id="mu-yeni"><i class="fas fa-plus"></i> Yeni müşteri</button>' +
      '</div>' +
      '<div class="gm-mu-stats">' +
      '<div class="gm-mu-stat"><span>Toplam</span><strong id="mu-toplam">…</strong></div>' +
      '<div class="gm-mu-stat"><span>Son 30 gün aktif</span><strong id="mu-aktif">…</strong></div>' +
      '<div class="gm-mu-stat"><span>Kara liste</span><strong id="mu-kara">…</strong></div>' +
      '</div>' +
      '<div class="gm-mu-actions">' +
      '<input type="search" id="mu-q" class="gm-mu-input" placeholder="Ad, telefon veya e-posta…" value="' +
      esc(state.q) +
      '">' +
      '<button type="button" class="gm-mu-btn" id="mu-ara">Ara</button>' +
      '</div>' +
      '<div class="gm-mu-card"><div id="mu-list">Yükleniyor…</div></div>' +
      '</main></div>';
    tickTime();
    el.querySelector('#mu-ara').addEventListener('click', function () {
      state.q = (el.querySelector('#mu-q') && el.querySelector('#mu-q').value) || '';
      loadList();
    });
    el.querySelector('#mu-q').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        state.q = ev.target.value || '';
        loadList();
      }
    });
    el.querySelector('#mu-yeni').addEventListener('click', renderForm);
    loadList();
  }

  function loadList() {
    var box = document.getElementById('mu-list');
    if (box) box.innerHTML = '<div class="gm-mu-empty">Yükleniyor…</div>';
    mu({ islem: 'listele', q: state.q })
      .then(function (res) {
        if (state.destroyed || state.view !== 'list') return;
        if (!res || !res.ok) {
          if (box) {
            box.innerHTML =
              '<div class="gm-mu-empty">' + esc((res && res.mesaj) || 'Liste alınamadı') + '</div>';
          }
          return;
        }
        var t = document.getElementById('mu-toplam');
        var a = document.getElementById('mu-aktif');
        var k = document.getElementById('mu-kara');
        if (t) t.textContent = String(res.toplam || 0);
        if (a) a.textContent = String(res.aktif_30 || 0);
        if (k) k.textContent = String(res.kara_liste || 0);
        paintRows(res.musteriler || []);
      })
      .catch(function () {
        if (box) box.innerHTML = '<div class="gm-mu-empty">Bağlantı hatası</div>';
      });
  }

  function paintRows(rows) {
    var box = document.getElementById('mu-list');
    if (!box) return;
    if (!rows.length) {
      box.innerHTML =
        '<div class="gm-mu-empty"><i class="fas fa-user-friends"></i><p>Müşteri bulunamadı</p></div>';
      return;
    }
    var html =
      '<table class="gm-mu-table"><thead><tr>' +
      '<th>Müşteri</th><th>Statü</th><th class="r">Harcama</th><th class="r">Puan</th><th class="r">Son sipariş</th>' +
      '</tr></thead><tbody>';
    rows.forEach(function (m) {
      html +=
        '<tr>' +
        '<td><strong>' +
        esc(m.ad_soyad) +
        '</strong>' +
        (m.telefon ? '<div class="gm-mu-muted">' + esc(m.telefon) + '</div>' : '') +
        (m.kara_liste ? '<span class="gm-mu-badge is-dark">Kara liste</span>' : '') +
        '</td>' +
        '<td>' +
        esc(m.statu_etiket || '—') +
        '</td>' +
        '<td class="r">' +
        fmtTl(m.toplam_harcama) +
        '</td>' +
        '<td class="r">' +
        esc(m.toplam_puan || 0) +
        '</td>' +
        '<td class="r gm-mu-muted">' +
        esc(m.son_siparis || '—') +
        '</td></tr>';
    });
    html += '</tbody></table>';
    box.innerHTML = html;
  }

  function renderForm() {
    var el = root();
    if (!el) return;
    state.view = 'form';
    el.innerHTML =
      '<div class="gm-pro-musteriler">' +
      chrome('YENİ MÜŞTERİ') +
      '<main class="main-content gm-mu-main">' +
      '<button type="button" class="gm-mu-back" id="mu-geri"><i class="fas fa-arrow-left"></i> Geri</button>' +
      '<div class="gm-mu-card gm-mu-form">' +
      '<label>Ad soyad <input id="f-ad" class="gm-mu-input" maxlength="120"></label>' +
      '<label>Telefon <input id="f-tel" class="gm-mu-input"></label>' +
      '<label>E-posta <input id="f-mail" class="gm-mu-input" type="email"></label>' +
      '<button type="button" class="gm-mu-btn is-primary" id="mu-kaydet">Kaydet</button>' +
      '</div></main></div>';
    tickTime();
    el.querySelector('#mu-geri').addEventListener('click', renderList);
    el.querySelector('#mu-kaydet').addEventListener('click', function () {
      mu({
        islem: 'kaydet',
        ad_soyad: (document.getElementById('f-ad') || {}).value || '',
        telefon: (document.getElementById('f-tel') || {}).value || '',
        email: (document.getElementById('f-mail') || {}).value || '',
      }).then(function (res) {
        if (!res || !res.ok) {
          toast((res && res.mesaj) || 'Kaydedilemedi', 'error');
          return;
        }
        toast(res.mesaj || 'Kaydedildi');
        renderList();
      });
    });
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    document.body.classList.add(BODY, 'gm-pro-light-shell', 'gm-route-fullscreen');
    document.body.classList.remove('gm-route-dashboard');
    if (!window.__gmProAyTimer) {
      window.__gmProAyTimer = window.setInterval(tickTime, 1000);
    }
    renderList();
  }

  function unmount() {
    state.destroyed = true;
    state.rootEl = null;
    document.body.classList.remove(BODY, 'gm-pro-light-shell', 'gm-route-fullscreen');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.musteriler = {
    name: 'musteriler',
    path: '/musteriler',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
