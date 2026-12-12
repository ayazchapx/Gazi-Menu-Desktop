/**
 * Kullanıcılar — native POS (web Personel Yönetimi görünümü)
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-kullanicilar-body';
  var ROLLER = [
    { id: 'yonetici', label: 'Yönetici', icon: 'fa-shield-halved', tone: 'violet' },
    { id: 'admin', label: 'Admin', icon: 'fa-shield-halved', tone: 'violet' },
    { id: 'garson', label: 'Garson', icon: 'fa-user', tone: 'green' },
    { id: 'kasiyer', label: 'Kasiyer', icon: 'fa-cash-register', tone: 'blue' },
    { id: 'barista', label: 'Barista', icon: 'fa-mug-hot', tone: 'orange' },
    { id: 'dj', label: 'DJ', icon: 'fa-music', tone: 'fuchsia' },
    { id: 'mutfak', label: 'Mutfak', icon: 'fa-kitchen-set', tone: 'amber' },
  ];

  var state = {
    destroyed: false,
    rootEl: null,
    q: '',
    rows: [],
    katlar: [],
    oturumId: 0,
    modal: null,
    tickTimer: null,
    searchTimer: null,
    yetkiKatalog: [],
    yetkiProfiller: [],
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
    var el = document.getElementById('gmProKuTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function isFail(data) {
    return !data || data.ok === false || data.durum === 'hata';
  }

  function kullanici(fields) {
    return api().postForm('/islem/kullanici-islem.php', fields || {}, { timeoutMs: 20000 });
  }

  function refreshBoot() {
    try {
      if (api() && typeof api().invalidateBootstrap === 'function') api().invalidateBootstrap();
      if (api() && typeof api().fetchBootstrap === 'function') {
        api().fetchBootstrap({ force: true }).catch(function () {});
      }
    } catch (e) {}
  }

  function rolMeta(rol) {
    var r = String(rol || '').toLowerCase();
    if (r === 'admin' || r === 'sahip' || r === 'yonetici' || r === 'yönetici' || r === 'mudur' || r === 'müdür') {
      return { id: 'yonetici', label: 'Yönetici', icon: 'fa-shield-halved', tone: 'violet' };
    }
    for (var i = 0; i < ROLLER.length; i++) {
      if (ROLLER[i].id === r) return ROLLER[i];
    }
    return { id: r || 'personel', label: rol || 'Personel', icon: 'fa-user', tone: 'slate' };
  }

  function isOwner(u) {
    var r = String((u && u.rol) || '').toLowerCase();
    return !!u && (u.sahip || r === 'admin' || r === 'sahip');
  }

  function initial(name) {
    var s = String(name || 'P').trim();
    return s ? s.charAt(0).toUpperCase() : 'P';
  }

  function chrome() {
    return (
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'KULLANICILAR' }) : '') +
      '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProKuTime">--:--</div>' +
      '</div></header>'
    );
  }

  function listShell() {
    return (
      '<div class="gm-pro-kategoriler">' +
      chrome() +
      '<main class="main-content gm-per-page">' +
      '<div class="gm-per-head">' +
      '<div><h1>PERSONEL YÖNETİMİ</h1>' +
      '<p>Ekibinizin iletişim, yetki ve özlük bilgilerini buradan yönetin.</p></div>' +
      '<div class="gm-per-actions">' +
      '<a href="#/personel-mesai" class="gm-per-btn gm-per-btn--outline"><i class="fas fa-clock"></i> GİRİŞ / ÇIKIŞ</a>' +
      '<button type="button" class="gm-per-btn gm-per-btn--green" id="gm-ku-hizli"><i class="fas fa-grip"></i> HIZLI GARSON EKLE</button>' +
      '<button type="button" class="gm-per-btn gm-per-btn--violet" id="gm-ku-yeni"><i class="fas fa-user-plus"></i> YENİ PERSONEL EKLE</button>' +
      '<button type="button" class="gm-per-btn gm-per-btn--outline" id="gm-ku-roller"><i class="fas fa-user-gear"></i> ÖZEL ROLLER</button>' +
      '</div></div>' +
      '<div class="gm-per-search">' +
      '<i class="fas fa-magnifying-glass"></i>' +
      '<input type="search" id="gm-ku-q" placeholder="Personel ara…" value="' +
      esc(state.q) +
      '"></div>' +
      '<div class="gm-per-grid" id="gm-ku-list"></div>' +
      '<div id="gm-ku-modal-root"></div>' +
      '</main></div>'
    );
  }

  function field(label, name, value, opts) {
    opts = opts || {};
    var req = opts.required ? ' <span class="gm-per-req">*</span>' : '';
    var hint = opts.hint ? '<small class="gm-per-hint">' + esc(opts.hint) + '</small>' : '';
    var extra = opts.readonly ? ' readonly' : '';
    var type = opts.type || 'text';
    var ph = opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : '';
    var lock = opts.readonly
      ? '<i class="fas fa-lock gm-per-lock-ico"></i>'
      : '';
    return (
      '<label class="gm-per-field">' +
      esc(label) +
      req +
      '<span class="gm-per-input-wrap">' +
      '<input type="' +
      type +
      '" name="' +
      esc(name) +
      '" value="' +
      esc(value || '') +
      '"' +
      extra +
      ph +
      '>' +
      lock +
      '</span>' +
      hint +
      '</label>'
    );
  }

  function loadYetkiMeta() {
    return kullanici({ islem: 'yetki_profilleri' })
      .then(function (data) {
        if (isFail(data)) return;
        state.yetkiKatalog = Array.isArray(data.katalog) ? data.katalog : [];
        state.yetkiProfiller = Array.isArray(data.profiller) ? data.profiller : [];
      })
      .catch(function () {
        state.yetkiKatalog = [];
        state.yetkiProfiller = [];
      });
  }

  function yetkiMatrixHtml(selectedKeys) {
    selectedKeys = Array.isArray(selectedKeys) ? selectedKeys : [];
    var byGrup = {};
    (state.yetkiKatalog || []).forEach(function (row) {
      var g = row.grup || 'Diğer';
      if (!byGrup[g]) byGrup[g] = [];
      byGrup[g].push(row);
    });
    var html = '<div class="gm-per-yetki-matrix" id="gm-ku-yetki-matrix">';
    Object.keys(byGrup).forEach(function (g) {
      html += '<div class="gm-per-yetki-grup"><strong>' + esc(g) + '</strong>';
      byGrup[g].forEach(function (row) {
        html +=
          '<label class="gm-per-check"><input type="checkbox" name="yetki_keys" value="' +
          esc(row.key) +
          '"' +
          (selectedKeys.indexOf(row.key) >= 0 ? ' checked' : '') +
          '> ' +
          esc(row.label) +
          '</label>';
      });
      html += '</div>';
    });
    if (!(state.yetkiKatalog || []).length) {
      html +=
        '<span class="gm-per-hint">Yetki listesi yüklenemedi — panele güncel kullanici-islem.php kopyalayın.</span>';
    }
    html += '</div>';
    return html;
  }

  function profilSelectHtml(selected) {
    var opts = [{ id: '', label: 'Rol varsayılan' }];
    (state.yetkiProfiller || []).forEach(function (p) {
      opts.push({ id: String(p.id), label: p.ad || String(p.id) });
    });
    return selectField('YETKİ PROFİLİ', 'yetki_profil', opts, selected || '');
  }

  function selectField(label, name, options, selected) {
    var html = '<label class="gm-per-field">' + esc(label) + '<select name="' + esc(name) + '">';
    options.forEach(function (o) {
      html +=
        '<option value="' +
        esc(o.id) +
        '"' +
        (String(selected) === String(o.id) ? ' selected' : '') +
        '>' +
        esc(o.label) +
        '</option>';
    });
    return html + '</select></label>';
  }

  function modalHtml(u) {
    u = u || {
      id: 0,
      ad_soyad: '',
      kullanici_adi: '',
      rol: 'garson',
      aktif: 1,
      telefon: '',
      email: '',
      telegram_id: '',
      tc_kimlik: '',
      adres: '',
      ise_baslama: '',
      bigel_erisim: 'tam',
      yetki_profil: '',
      ozel_yetki: 0,
      kat_ids: [],
    };
    var rolSel = String(u.rol || 'garson').toLowerCase();
    if (rolSel === 'admin' || rolSel === 'sahip' || rolSel === 'yönetici' || rolSel === 'mudur' || rolSel === 'müdür') {
      rolSel = 'yonetici';
    }
    var katIds = Array.isArray(u.kat_ids) ? u.kat_ids.map(Number) : [];
    var katHtml = '';
    (state.katlar || []).forEach(function (k) {
      katHtml +=
        '<label class="gm-per-check"><input type="checkbox" name="kat_ids" value="' +
        esc(String(k.id)) +
        '"' +
        (katIds.indexOf(Number(k.id)) >= 0 ? ' checked' : '') +
        '> ' +
        esc(k.kat_adi) +
        '</label>';
    });
    if (!katHtml) katHtml = '<span class="gm-per-hint">Kat kaydı yok — bildirimler tüm katlara gider.</span>';
    return (
      '<div class="gm-per-overlay" id="gm-ku-overlay">' +
      '<div class="gm-per-modal" role="dialog">' +
      '<div class="gm-per-modal-head">' +
      '<div><h2>' +
      (u.id ? 'PERSONEL DÜZENLE' : 'YENİ PERSONEL') +
      '</h2><p>' +
      (u.id ? 'Personelin özlük ve sistem yetkilerini güncelleyin.' : 'Yeni personel kaydı oluşturun.') +
      '</p></div>' +
      '<button type="button" class="gm-per-close" id="gm-ku-close"><i class="fas fa-xmark"></i></button></div>' +
      '<form id="gm-ku-form">' +
      '<input type="hidden" name="id" value="' +
      esc(String(u.id || 0)) +
      '">' +
      '<div class="gm-per-cols">' +
      '<section><div class="gm-per-sec"><i class="fas fa-id-card"></i> KİŞİSEL BİLGİLER</div>' +
      field('AD SOYAD', 'ad_soyad', u.ad_soyad, { required: true }) +
      field('TC KİMLİK NO', 'tc_kimlik', u.tc_kimlik) +
      field('TELEFON', 'telefon', u.telefon) +
      field('TELEGRAM USER ID', 'telegram_id', u.telegram_id, {
        hint: 'Sayısal chat id; @kullanıcı adı değil. Personel önce botunuza /start yazmalı.',
      }) +
      field('E-POSTA', 'email', u.email) +
      field('İŞE BAŞLAMA TARİHİ', 'ise_baslama', u.ise_baslama, { type: 'date', placeholder: 'gg.aa.yyyy' }) +
      '</section>' +
      '<section><div class="gm-per-sec"><i class="fas fa-desktop"></i> SİSTEM BİLGİLERİ</div>' +
      '<div class="gm-per-row">' +
      selectField('ROL ATAMA', 'rol', ROLLER.filter(function (r) { return r.id !== 'admin'; }), rolSel) +
      selectField('DURUM', 'aktif', [
        { id: '1', label: 'Aktif' },
        { id: '0', label: 'Pasif' },
      ], u.aktif ? '1' : '0') +
      '</div>' +
      selectField('GAZİ PAKET (BİGEL) PANEL ERİŞİMİ', 'bigel_erisim', [
        { id: 'tam', label: 'Tam (tüm modüller)' },
        { id: 'mutfak', label: 'Sadece mutfak' },
        { id: 'yok', label: 'Yok' },
      ], u.bigel_erisim || 'tam') +
      '<small class="gm-per-hint">Mutfak personeli için rolü Mutfak seçin. Bigel ‘Sadece mutfak’ eski kayıtlarda da geçerlidir.</small>' +
      profilSelectHtml(u.yetki_profil || '') +
      '<label class="gm-per-ozel"><input type="checkbox" name="ozel_yetki" value="1" id="gm-ku-ozel-yetki"' +
      (u.ozel_yetki ? ' checked' : '') +
      '> Kişiye özel yetki aktif (profilin üstüne yazar)</label>' +
      '<div id="gm-ku-yetki-wrap" style="' +
      (u.ozel_yetki ? '' : 'display:none') +
      '">' +
      yetkiMatrixHtml(u.yetki_json || []) +
      '</div>' +
      field('KULLANICI ADI', 'kullanici_adi', u.kullanici_adi, { readonly: !!u.id, required: !u.id }) +
      field('YENİ ŞİFRE', 'yeni_sifre', '', {
        type: 'password',
        hint: u.id ? 'değişmeyecekse boş bırakın' : 'PIN yoksa şifre zorunlu',
      }) +
      field('PIN', 'pin', '', {
        placeholder: '4-6 hane',
        hint: u.id ? 'değişmeyecekse boş bırakın' : 'Yeni personelde 4-6 haneli PIN zorunlu',
        required: !u.id,
      }) +
      '<label class="gm-per-field">ADRES BİLGİSİ<textarea name="adres" rows="3">' +
      esc(u.adres || '') +
      '</textarea></label>' +
      '</section></div>' +
      '<div class="gm-per-kat">' +
      '<div class="gm-per-sec"><i class="fas fa-layer-group"></i> KAT ATAMASI (BİLDİRİM)</div>' +
      '<p class="gm-per-hint">Seçilen katların garson, hesap ve sipariş bildirimleri bu personele gider. Hiç seçilmezse tüm katlar gelir.</p>' +
      '<div class="gm-per-kat-list">' +
      katHtml +
      '</div></div>' +
      '<button type="submit" class="gm-per-save">DEĞİŞİKLİKLERİ KAYDET</button>' +
      '</form></div></div>'
    );
  }

  function renderRows() {
    var el = document.getElementById('gm-ku-list');
    if (!el) return;
    if (!state.rows.length) {
      el.innerHTML =
        '<div class="gm-per-empty"><i class="fas fa-users"></i><p>Personel bulunamadı</p></div>';
      return;
    }
    el.innerHTML = state.rows
      .map(function (u) {
        var meta = rolMeta(u.rol);
        var me = Number(u.id) === Number(state.oturumId);
        var owner = isOwner(u);
        var katLbl =
          u.kat_ids && u.kat_ids.length
            ? u.kat_ids
                .map(function (id) {
                  var hit = (state.katlar || []).find(function (k) {
                    return Number(k.id) === Number(id);
                  });
                  return hit ? hit.kat_adi : '';
                })
                .filter(Boolean)
                .join(', ') || 'Tüm katlar'
            : 'Tüm katlar';
        return (
          '<article class="gm-per-card' +
          (u.aktif ? '' : ' is-pasif') +
          '">' +
          '<div class="gm-per-card-top">' +
          '<div class="gm-per-avatar gm-per-avatar--' +
          esc(meta.tone) +
          '">' +
          esc(initial(u.ad_soyad)) +
          (owner ? '<span class="gm-per-crown" title="Yönetici"><i class="fas fa-crown"></i></span>' : '') +
          '</div>' +
          '<div class="gm-per-who"><strong>' +
          esc(u.ad_soyad || '—') +
          '</strong><span>@' +
          esc(u.kullanici_adi || '—') +
          (me ? ' · siz' : '') +
          '</span></div></div>' +
          '<div class="gm-per-contact">' +
          '<div><i class="fas fa-phone"></i> ' +
          esc(u.telefon || '—') +
          '</div>' +
          '<div><i class="fas fa-envelope"></i> ' +
          esc(u.email || '—') +
          '</div></div>' +
          '<div class="gm-per-meta-row"><span class="gm-per-lbl">KAT BİLDİRİMİ</span>' +
          '<span class="gm-per-chip"><i class="fas fa-layer-group"></i> ' +
          esc(katLbl) +
          '</span></div>' +
          '<div class="gm-per-meta-grid">' +
          '<div><span class="gm-per-lbl">YETKİ GRUBU</span>' +
          '<span class="gm-per-role gm-per-role--' +
          esc(meta.tone) +
          '"><i class="fas ' +
          meta.icon +
          '"></i> ' +
          esc(meta.label) +
          '</span></div>' +
          '<div><span class="gm-per-lbl">DURUM</span>' +
          '<span class="gm-per-status' +
          (u.aktif ? '' : ' is-off') +
          '"><i class="fas fa-circle"></i> ' +
          (u.aktif ? 'Aktif' : 'Pasif') +
          '</span></div></div>' +
          '<div class="gm-per-foot">' +
          '<button type="button" class="gm-per-incele" data-edit="' +
          esc(String(u.id)) +
          '"><i class="fas fa-pen"></i> İNCELE / DÜZENLE</button>' +
          (me || owner
            ? '<button type="button" class="gm-per-ico gm-per-ico--lock" title="Kilitli" disabled><i class="fas fa-lock"></i></button>'
            : '<button type="button" class="gm-per-ico gm-per-ico--del" data-sil="' +
              esc(String(u.id)) +
              '" title="Pasife al"><i class="fas fa-trash"></i></button>') +
          '</div></article>'
        );
      })
      .join('');
  }

  function closeModal() {
    state.modal = null;
    var root = document.getElementById('gm-ku-modal-root');
    if (root) root.innerHTML = '';
  }

  function openModal(u) {
    state.modal = u || { id: 0, rol: 'garson', aktif: 1 };
    var root = document.getElementById('gm-ku-modal-root');
    if (!root) return;
    loadYetkiMeta().then(function () {
      if (state.destroyed) return;
      root.innerHTML = modalHtml(state.modal);
      bindModal();
    });
  }

  function bindModal() {
    var close = document.getElementById('gm-ku-close');
    var overlay = document.getElementById('gm-ku-overlay');
    if (close) close.addEventListener('click', closeModal);
    if (overlay) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closeModal();
      });
    }
    var ozel = document.getElementById('gm-ku-ozel-yetki');
    var wrap = document.getElementById('gm-ku-yetki-wrap');
    if (ozel && wrap) {
      ozel.addEventListener('change', function () {
        wrap.style.display = ozel.checked ? '' : 'none';
      });
    }
    var profilSel = document.querySelector('#gm-ku-form [name="yetki_profil"]');
    if (profilSel) {
      profilSel.addEventListener('change', function () {
        if (!ozel || !ozel.checked) return;
        var pid = String(profilSel.value || '');
        var hit = (state.yetkiProfiller || []).find(function (p) {
          return String(p.id) === pid;
        });
        if (!hit) return;
        var keys = hit.yetkiler || [];
        document.querySelectorAll('#gm-ku-yetki-matrix [name="yetki_keys"]').forEach(function (cb) {
          cb.checked = keys.indexOf(cb.value) >= 0;
        });
      });
    }
    var form = document.getElementById('gm-ku-form');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var pin = String((form.querySelector('[name="pin"]') || {}).value || '').replace(/\D/g, '');
      var idVal = parseInt(form.querySelector('[name="id"]').value || '0', 10) || 0;
      var sifre = String((form.querySelector('[name="yeni_sifre"]') || {}).value || '');
      if (idVal <= 0 && !pin && !sifre) {
        toast('Yeni personel için PIN (4-6 hane) veya şifre girin', 'error');
        return;
      }
      if (pin && (pin.length < 4 || pin.length > 6)) {
        toast('PIN 4-6 hane olmalı', 'error');
        return;
      }
      var katIds = [];
      form.querySelectorAll('[name="kat_ids"]:checked').forEach(function (c) {
        katIds.push(c.value);
      });
      var yetkiKeys = [];
      form.querySelectorAll('[name="yetki_keys"]:checked').forEach(function (c) {
        yetkiKeys.push(c.value);
      });
      kullanici({
        islem: 'kaydet',
        id: idVal,
        ad_soyad: form.querySelector('[name="ad_soyad"]').value || '',
        kullanici_adi: form.querySelector('[name="kullanici_adi"]').value || '',
        rol: form.querySelector('[name="rol"]').value || 'garson',
        aktif: form.querySelector('[name="aktif"]').value === '1' ? 1 : 0,
        pin: pin,
        yeni_sifre: (form.querySelector('[name="yeni_sifre"]') || {}).value || '',
        telefon: (form.querySelector('[name="telefon"]') || {}).value || '',
        email: (form.querySelector('[name="email"]') || {}).value || '',
        telegram_id: (form.querySelector('[name="telegram_id"]') || {}).value || '',
        tc_kimlik: (form.querySelector('[name="tc_kimlik"]') || {}).value || '',
        adres: (form.querySelector('[name="adres"]') || {}).value || '',
        ise_baslama: (form.querySelector('[name="ise_baslama"]') || {}).value || '',
        bigel_erisim: (form.querySelector('[name="bigel_erisim"]') || {}).value || 'tam',
        yetki_profil: (form.querySelector('[name="yetki_profil"]') || {}).value || '',
        ozel_yetki: form.querySelector('[name="ozel_yetki"]').checked ? 1 : 0,
        yetki_json: JSON.stringify(yetkiKeys),
        kat_ids: katIds,
      })
        .then(function (data) {
          if (isFail(data)) {
            toast((data && data.mesaj) || 'Kaydedilemedi', 'error');
            return;
          }
          toast('Kaydedildi', 'success');
          refreshBoot();
          closeModal();
          loadListe();
        })
        .catch(function (err) {
          toast((err && (err.mesaj || err.message)) || 'Kaydedilemedi', 'error');
        });
    });
  }

  function rollerModalHtml() {
    var list = (state.yetkiProfiller || [])
      .map(function (p) {
        return (
          '<article class="gm-per-profil-card">' +
          '<div><strong>' +
          esc(p.ad) +
          '</strong><span>' +
          esc((p.yetkiler || []).length) +
          ' yetki' +
          (p.sistem ? ' · sistem' : '') +
          '</span></div>' +
          (p.sistem
            ? ''
            : '<div class="gm-per-profil-acts">' +
              '<button type="button" data-profil-edit="' +
              esc(String(p.id)) +
              '">Düzenle</button>' +
              '<button type="button" data-profil-sil="' +
              esc(String(p.id)) +
              '">Sil</button></div>') +
          '</article>'
        );
      })
      .join('');
    return (
      '<div class="gm-per-overlay" id="gm-ku-roller-overlay">' +
      '<div class="gm-per-modal gm-per-modal--roller">' +
      '<div class="gm-per-modal-head"><div><h2>ÖZEL ROLLER</h2>' +
      '<p>Yetki profilleri oluşturun; personelde seçin veya kişiye özel işaretleyin.</p></div>' +
      '<button type="button" class="gm-per-close" id="gm-ku-roller-close"><i class="fas fa-xmark"></i></button></div>' +
      '<div class="gm-per-profil-list">' +
      (list || '<div class="gm-per-empty"><p>Profil yok</p></div>') +
      '</div>' +
      '<form id="gm-ku-profil-form" class="gm-per-profil-form">' +
      '<input type="hidden" name="id" value="0">' +
      field('PROFİL ADI', 'ad', '', { required: true, placeholder: 'Örn. Gece garsonu' }) +
      yetkiMatrixHtml([]) +
      '<button type="submit" class="gm-per-save">PROFİLİ KAYDET</button></form></div></div>'
    );
  }

  function openRollerModal() {
    var root = document.getElementById('gm-ku-modal-root');
    if (!root) return;
    loadYetkiMeta().then(function () {
      if (state.destroyed) return;
      root.innerHTML = rollerModalHtml();
      var close = document.getElementById('gm-ku-roller-close');
      var overlay = document.getElementById('gm-ku-roller-overlay');
      if (close) close.addEventListener('click', closeModal);
      if (overlay) {
        overlay.addEventListener('click', function (e) {
          if (e.target === overlay) {
            closeModal();
            return;
          }
          var edit = e.target.closest('[data-profil-edit]');
          if (edit) {
            var id = String(edit.getAttribute('data-profil-edit') || '');
            var hit = (state.yetkiProfiller || []).find(function (p) {
              return String(p.id) === id;
            });
            if (!hit) return;
            var formE = document.getElementById('gm-ku-profil-form');
            if (!formE) return;
            formE.querySelector('[name="id"]').value = hit.id;
            formE.querySelector('[name="ad"]').value = hit.ad || '';
            var keys = hit.yetkiler || [];
            formE.querySelectorAll('[name="yetki_keys"]').forEach(function (cb) {
              cb.checked = keys.indexOf(cb.value) >= 0;
            });
            return;
          }
          var sil = e.target.closest('[data-profil-sil]');
          if (!sil) return;
          var sid = Number(sil.getAttribute('data-profil-sil')) || 0;
          if (!sid || (window.confirm && !window.confirm('Profil silinsin mi?'))) return;
          kullanici({ islem: 'yetki_profil_sil', id: sid })
            .then(function (data) {
              if (isFail(data)) {
                toast((data && data.mesaj) || 'Silinemedi', 'error');
                return;
              }
              state.yetkiProfiller = Array.isArray(data.profiller) ? data.profiller : state.yetkiProfiller;
              toast('Silindi', 'success');
              openRollerModal();
            })
            .catch(function () {
              toast('Silinemedi', 'error');
            });
        });
      }
      var form = document.getElementById('gm-ku-profil-form');
      if (!form) return;
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var keys = [];
        form.querySelectorAll('[name="yetki_keys"]:checked').forEach(function (c) {
          keys.push(c.value);
        });
        kullanici({
          islem: 'yetki_profil_kaydet',
          id: form.querySelector('[name="id"]').value || 0,
          ad: form.querySelector('[name="ad"]').value || '',
          yetki_json: JSON.stringify(keys),
        })
          .then(function (data) {
            if (isFail(data)) {
              toast((data && data.mesaj) || 'Kaydedilemedi', 'error');
              return;
            }
            state.yetkiProfiller = Array.isArray(data.profiller) ? data.profiller : state.yetkiProfiller;
            toast('Profil kaydedildi', 'success');
            openRollerModal();
          })
          .catch(function () {
            toast('Kaydedilemedi', 'error');
          });
      });
    });
  }

  function loadListe() {
    return kullanici({ islem: 'liste', q: state.q || '' })
      .then(function (data) {
        if (state.destroyed) return;
        if (isFail(data)) {
          toast((data && data.mesaj) || 'Liste alınamadı', 'error');
          return;
        }
        state.rows = Array.isArray(data.kullanicilar) ? data.kullanicilar : [];
        if (Array.isArray(data.katlar)) state.katlar = data.katlar;
        if (data.oturum_id) state.oturumId = Number(data.oturum_id) || 0;
        renderRows();
      })
      .catch(function () {
        if (state.destroyed) return;
        toast('Bağlantı hatası — kullanici-islem.php kurulu mu?', 'error');
        var el = document.getElementById('gm-ku-list');
        if (el) el.innerHTML = '<div class="gm-per-empty"><p>Liste yüklenemedi. Panele güncel kullanici-islem.php kopyalayın.</p></div>';
      });
  }

  function onRootClick(e) {
    if (e.target.closest('#gm-ku-yeni')) {
      openModal({ id: 0, rol: 'garson', aktif: 1 });
      return;
    }
    if (e.target.closest('#gm-ku-hizli')) {
      openModal({ id: 0, rol: 'garson', aktif: 1 });
      return;
    }
    if (e.target.closest('#gm-ku-roller')) {
      openRollerModal();
      return;
    }
    var edit = e.target.closest('[data-edit]');
    if (edit) {
      var id = Number(edit.getAttribute('data-edit')) || 0;
      kullanici({ islem: 'detay', id: id })
        .then(function (data) {
          if (state.destroyed) return;
          if (isFail(data) || !data.kullanici) {
            toast((data && data.mesaj) || 'Kullanıcı alınamadı', 'error');
            return;
          }
          if (Array.isArray(data.katlar)) state.katlar = data.katlar;
          openModal(data.kullanici);
        })
        .catch(function () {
          toast('Kullanıcı alınamadı', 'error');
        });
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (!sil) return;
    var sid = Number(sil.getAttribute('data-sil')) || 0;
    if (window.confirm && !window.confirm('Bu personel pasife alınsın mı?')) return;
    kullanici({ islem: 'sil', id: sid })
      .then(function (data) {
        if (isFail(data)) {
          toast((data && data.mesaj) || 'Silinemedi', 'error');
          return;
        }
        toast('Pasife alındı', 'success');
        refreshBoot();
        loadListe();
      })
      .catch(function () {
        toast('Silinemedi', 'error');
      });
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    state.modal = null;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.addEventListener('click', onRootClick);
    el.innerHTML = listShell();
    var q = el.querySelector('#gm-ku-q');
    if (q) {
      q.addEventListener('input', function () {
        state.q = String(q.value || '').trim();
        if (state.searchTimer) window.clearTimeout(state.searchTimer);
        state.searchTimer = window.setTimeout(loadListe, 280);
      });
    }
    loadYetkiMeta();
    loadListe();
    if (state.tickTimer) window.clearInterval(state.tickTimer);
    state.tickTimer = window.setInterval(tickTime, 1000);
    tickTime();
  }

  function unmount() {
    state.destroyed = true;
    if (state.rootEl) state.rootEl.removeEventListener('click', onRootClick);
    state.rootEl = null;
    if (state.tickTimer) {
      window.clearInterval(state.tickTimer);
      state.tickTimer = null;
    }
    if (state.searchTimer) {
      window.clearTimeout(state.searchTimer);
      state.searchTimer = null;
    }
    document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.kullanicilar = {
    name: 'kullanicilar',
    path: '/kullanicilar',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
