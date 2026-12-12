/**
 * Kategoriler — native POS (web panel görünümü)
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-kategoriler-body';
  var state = {
    destroyed: false,
    rootEl: null,
    q: '',
    durum: 'hepsi',
    rows: [],
    ozet: null,
    slug: 'default',
    tickTimer: null,
    searchTimer: null,
    pendingResim: null,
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
    var el = document.getElementById('gmProKatTime');
    if (!el) return;
    var n = new Date();
    el.textContent =
      String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  }

  function isFail(data) {
    return !data || data.ok === false || data.durum === 'hata';
  }

  function kategori(fields) {
    return api().postForm('/islem/kategori-islem.php', fields || {}, { timeoutMs: 20000 });
  }

  function refreshBoot() {
    try {
      if (api() && typeof api().invalidateBootstrap === 'function') api().invalidateBootstrap();
      if (api() && typeof api().fetchBootstrap === 'function') {
        api().fetchBootstrap({ force: true }).catch(function () {});
      }
    } catch (e) {}
  }

  function imgUrl(k) {
    if (!k) return '';
    var direct = String(k.resim_url || k.gorsel_url || '').trim();
    var g = String(k.resim || k.gorsel || '').trim();
    if (direct && api() && typeof api().mediaUrl === 'function') return api().mediaUrl(direct) || direct;
    if (direct) return direct;
    if (!g || !api() || typeof api().mediaUrl !== 'function') return '';
    if (/^https?:\/\//i.test(g) || g.charAt(0) === '/') return api().mediaUrl(g) || g;
    return api().mediaUrl(
      '/img/kategoriler/' + encodeURIComponent(state.slug || 'default') + '/' + encodeURIComponent(g)
    );
  }

  function chrome() {
    return (
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'KATEGORİLER' }) : '') +
      '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProKatTime">--:--</div>' +
      '</div></header>'
    );
  }

  function listShell() {
    var o = state.ozet || {};
    return (
      '<div class="gm-pro-kategoriler">' +
      chrome() +
      '<main class="main-content gm-kg-page">' +
      '<div class="gm-kg-head">' +
      '<div><h1>KATEGORİ YÖNETİMİ</h1>' +
      '<p>Menü gruplarını, görsellerini ve sırasını buradan yönetin.</p></div>' +
      '<button type="button" id="gm-kat-yeni" class="gm-kg-yeni"><i class="fa-solid fa-plus"></i> YENİ KATEGORİ</button></div>' +
      '<div class="gm-kg-stats">' +
      '<div><span>Toplam</span><strong id="gm-kat-stat-adet">' +
      esc(o.adet != null ? o.adet : '0') +
      '</strong></div>' +
      '<div><span>Aktif</span><strong id="gm-kat-stat-aktif">' +
      esc(o.aktif != null ? o.aktif : '0') +
      '</strong></div>' +
      '<div><span>Pasif</span><strong id="gm-kat-stat-pasif">' +
      esc(o.pasif != null ? o.pasif : '0') +
      '</strong></div>' +
      '<div><span>Ürün</span><strong id="gm-kat-stat-urun">' +
      esc(o.urun_toplam != null ? o.urun_toplam : '0') +
      '</strong></div></div>' +
      '<div class="gm-kg-filters">' +
      '<div class="gm-kg-search"><i class="fa-solid fa-magnifying-glass"></i>' +
      '<input type="search" id="gm-kat-q" placeholder="Kategori ara…" value="' +
      esc(state.q) +
      '"></div>' +
      '<select id="gm-kat-durum">' +
      '<option value="hepsi"' +
      (state.durum === 'hepsi' ? ' selected' : '') +
      '>Tümü</option>' +
      '<option value="aktif"' +
      (state.durum === 'aktif' ? ' selected' : '') +
      '>Aktif</option>' +
      '<option value="pasif"' +
      (state.durum === 'pasif' ? ' selected' : '') +
      '>Pasif</option></select></div>' +
      '<div id="gm-kat-list" class="gm-kg-grid"></div>' +
      '<div id="gm-kat-modal-root"></div>' +
      '</main></div>'
    );
  }

  function modalHtml(k) {
    k = k || { id: 0, kategori_adi: '', sira: 0, aktif: 1, resim: '', resim_url: '' };
    var ad = k.kategori_adi || k.ad || '';
    var src = imgUrl(k);
    return (
      '<div class="gm-kg-overlay" id="gm-kat-overlay">' +
      '<div class="gm-kg-modal" role="dialog">' +
      '<div class="gm-kg-modal-head">' +
      '<div><h2>' +
      (k.id ? 'KATEGORİ DÜZENLE' : 'YENİ KATEGORİ') +
      '</h2><p>' +
      (k.id ? 'Grup adı, görsel ve menü görünürlüğünü güncelleyin.' : 'Menüye yeni bir grup ekleyin.') +
      '</p></div>' +
      '<button type="button" class="gm-kg-close" id="gm-kat-close"><i class="fas fa-xmark"></i></button></div>' +
      '<form id="gm-kat-form">' +
      '<input type="hidden" name="id" value="' +
      esc(String(k.id || 0)) +
      '">' +
      '<label class="gm-kg-photo">' +
      '<div id="gm-kat-img-wrap">' +
      (src
        ? '<img src="' + esc(src) + '" alt="">'
        : '<span><i class="fas fa-image"></i><small>Kategori görseli seç</small></span>') +
      '</div>' +
      '<input type="file" id="gm-kat-resim" accept="image/*"></label>' +
      '<label class="gm-kg-field">KATEGORİ ADI *' +
      '<input type="text" name="kategori_adi" required autocomplete="off" value="' +
      esc(ad) +
      '"></label>' +
      '<div class="gm-kg-row">' +
      '<label class="gm-kg-field">SIRA<input type="number" name="sira" min="0" step="1" value="' +
      esc(String(k.sira != null ? k.sira : 0)) +
      '"></label>' +
      (k.id
        ? '<label class="gm-kg-field">ÜRÜN SAYISI<input type="text" readonly value="' +
          esc(String(k.urun_adet != null ? k.urun_adet : 0)) +
          '"></label>'
        : '<span></span>') +
      '</div>' +
      '<label class="gm-kg-switch"><input type="checkbox" name="aktif"' +
      (k.aktif !== 0 && k.aktif !== false ? ' checked' : '') +
      '><span>Menüde aktif — pasif kategoriler POS ve QR menüde gizlenir</span></label>' +
      (src
        ? '<label class="gm-kg-delimg"><input type="checkbox" name="resmi_sil" value="1"> Mevcut görseli kaldır</label>'
        : '') +
      '<button type="submit" class="gm-kg-save">DEĞİŞİKLİKLERİ KAYDET</button>' +
      (k.id
        ? '<button type="button" id="gm-kat-sil" class="gm-kg-sil">Kategoriyi sil</button>'
        : '') +
      '</form></div></div>'
    );
  }

  function renderStats() {
    var o = state.ozet || {};
    var map = {
      'gm-kat-stat-adet': o.adet != null ? o.adet : 0,
      'gm-kat-stat-aktif': o.aktif != null ? o.aktif : 0,
      'gm-kat-stat-pasif': o.pasif != null ? o.pasif : 0,
      'gm-kat-stat-urun': o.urun_toplam != null ? o.urun_toplam : 0,
    };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = String(map[id]);
    });
  }

  function renderRows() {
    var el = document.getElementById('gm-kat-list');
    if (!el) return;
    if (!state.rows.length) {
      el.innerHTML =
        '<div class="gm-kg-empty"><i class="fas fa-folder-open"></i><p>Kategori bulunamadı</p></div>';
      return;
    }
    el.innerHTML = state.rows
      .map(function (k) {
        var src = imgUrl(k);
        return (
          '<article class="gm-kg-card' +
          (k.aktif ? '' : ' is-pasif') +
          '">' +
          '<div class="gm-kg-thumb">' +
          (src
            ? '<img src="' + esc(src) + '" alt="">'
            : '<i class="fas fa-layer-group"></i>') +
          '</div>' +
          '<div class="gm-kg-body">' +
          '<strong>' +
          esc(k.kategori_adi || '—') +
          '</strong>' +
          '<span>Sıra ' +
          esc(k.sira != null ? k.sira : 0) +
          ' · ' +
          esc(k.urun_adet != null ? k.urun_adet : 0) +
          ' ürün' +
          (k.aktif ? '' : ' · Pasif') +
          '</span></div>' +
          '<div class="gm-kg-actions">' +
          '<button type="button" class="gm-kg-move" data-move="up" data-id="' +
          esc(String(k.id)) +
          '" title="Yukarı"><i class="fas fa-arrow-up"></i></button>' +
          '<button type="button" class="gm-kg-move" data-move="down" data-id="' +
          esc(String(k.id)) +
          '" title="Aşağı"><i class="fas fa-arrow-down"></i></button>' +
          '<button type="button" class="gm-kg-edit" data-edit="' +
          esc(String(k.id)) +
          '"><i class="fas fa-pen"></i> DÜZENLE</button></div></article>'
        );
      })
      .join('');
  }

  function closeModal() {
    state.pendingResim = null;
    var root = document.getElementById('gm-kat-modal-root');
    if (root) root.innerHTML = '';
  }

  function bindModal(k) {
    var close = document.getElementById('gm-kat-close');
    var overlay = document.getElementById('gm-kat-overlay');
    if (close) close.addEventListener('click', closeModal);
    if (overlay) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closeModal();
      });
    }
    var file = document.getElementById('gm-kat-resim');
    if (file) {
      file.addEventListener('change', function () {
        var f = file.files && file.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          var dataUrl = String(reader.result || '');
          state.pendingResim = {
            dataUrl: dataUrl,
            ext: (f.name.split('.').pop() || 'jpg').toLowerCase(),
          };
          var wrap = document.getElementById('gm-kat-img-wrap');
          if (wrap) wrap.innerHTML = '<img src="' + dataUrl + '" alt="">';
        };
        reader.readAsDataURL(f);
      });
    }
    var sil = document.getElementById('gm-kat-sil');
    if (sil && k && k.id) {
      sil.addEventListener('click', function () {
        if (window.confirm && !window.confirm('Bu kategori silinsin mi? Ürünü olan kategoriler silinemez.')) return;
        kategori({ islem: 'sil', id: k.id })
          .then(function (data) {
            if (isFail(data)) {
              toast((data && data.mesaj) || 'Silinemedi', 'error');
              return;
            }
            toast('Silindi', 'success');
            refreshBoot();
            closeModal();
            loadListe();
          })
          .catch(function () {
            toast('Silinemedi', 'error');
          });
      });
    }
    var form = document.getElementById('gm-kat-form');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fields = {
        islem: 'kaydet',
        id: form.querySelector('[name="id"]').value || 0,
        kategori_adi: form.querySelector('[name="kategori_adi"]').value || '',
        sira: form.querySelector('[name="sira"]').value || 0,
        aktif: form.querySelector('[name="aktif"]').checked ? 1 : 0,
      };
      if (form.querySelector('[name="resmi_sil"]') && form.querySelector('[name="resmi_sil"]').checked) {
        fields.resmi_sil = 1;
      }
      if (state.pendingResim && state.pendingResim.dataUrl) {
        fields.resim_base64 = state.pendingResim.dataUrl;
        fields.resim_ext = state.pendingResim.ext;
      }
      kategori(fields)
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
        .catch(function () {
          toast('Kaydedilemedi', 'error');
        });
    });
  }

  function openModal(k) {
    state.pendingResim = null;
    var root = document.getElementById('gm-kat-modal-root');
    if (!root) return;
    root.innerHTML = modalHtml(k || { id: 0, aktif: 1 });
    bindModal(k);
  }

  function loadListe() {
    return kategori({
      islem: 'liste',
      q: state.q || '',
      durum: state.durum || 'hepsi',
    })
      .then(function (data) {
        if (state.destroyed) return;
        if (isFail(data)) {
          toast((data && data.mesaj) || 'Liste alınamadı', 'error');
          return;
        }
        state.rows = Array.isArray(data.kategoriler) ? data.kategoriler : [];
        state.ozet = data.ozet || null;
        if (data.slug) state.slug = data.slug;
        renderStats();
        renderRows();
      })
      .catch(function () {
        if (state.destroyed) return;
        toast('Bağlantı hatası — kategori-islem.php kurulu mu?', 'error');
        var el = document.getElementById('gm-kat-list');
        if (el) {
          el.innerHTML =
            '<div class="gm-kg-empty"><p>Liste yüklenemedi. Panele kategori-islem.php kopyalayın.</p></div>';
        }
      });
  }

  function moveKategori(id, dir) {
    id = Number(id) || 0;
    if (!id || !state.rows.length) return;
    var idx = -1;
    for (var i = 0; i < state.rows.length; i++) {
      if (Number(state.rows[i].id) === id) {
        idx = i;
        break;
      }
    }
    if (idx < 0) return;
    var swap = dir === 'up' ? idx - 1 : idx + 1;
    if (swap < 0 || swap >= state.rows.length) return;
    var tmp = state.rows[idx];
    state.rows[idx] = state.rows[swap];
    state.rows[swap] = tmp;
    renderRows();
    var ids = state.rows.map(function (r) {
      return r.id;
    });
    kategori({ islem: 'sira_guncelle', sira_guncelle: 1, ids: ids.join(',') })
      .then(function (data) {
        if (isFail(data)) {
          toast((data && data.mesaj) || 'Sıra kaydedilemedi', 'error');
          loadListe();
          return;
        }
        toast('Sıra güncellendi', 'success');
        refreshBoot();
        loadListe();
      })
      .catch(function () {
        toast('Sıra kaydedilemedi', 'error');
        loadListe();
      });
  }

  function onRootClick(e) {
    var move = e.target.closest('[data-move]');
    if (move) {
      moveKategori(move.getAttribute('data-id'), move.getAttribute('data-move'));
      return;
    }
    if (e.target.closest('#gm-kat-yeni')) {
      openModal({ id: 0, kategori_adi: '', sira: 0, aktif: 1 });
      return;
    }
    var edit = e.target.closest('[data-edit]');
    if (!edit) return;
    var id = Number(edit.getAttribute('data-edit')) || 0;
    kategori({ islem: 'detay', id: id })
      .then(function (data) {
        if (state.destroyed) return;
        if (isFail(data) || !data.kategori) {
          toast((data && data.mesaj) || 'Kategori alınamadı', 'error');
          return;
        }
        openModal(data.kategori);
      })
      .catch(function () {
        toast('Kategori alınamadı', 'error');
      });
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.addEventListener('click', onRootClick);
    el.innerHTML = listShell();
    var q = el.querySelector('#gm-kat-q');
    if (q) {
      q.addEventListener('input', function () {
        state.q = String(q.value || '').trim();
        if (state.searchTimer) window.clearTimeout(state.searchTimer);
        state.searchTimer = window.setTimeout(loadListe, 280);
      });
    }
    var dur = el.querySelector('#gm-kat-durum');
    if (dur) {
      dur.addEventListener('change', function () {
        state.durum = dur.value || 'hepsi';
        loadListe();
      });
    }
    loadListe();
    if (api() && typeof api().fetchBootstrap === 'function') {
      api()
        .fetchBootstrap()
        .then(function (boot) {
          if (boot && (boot.isletme_subdomain_slug || boot.slug)) {
            state.slug = boot.isletme_subdomain_slug || boot.slug;
            renderRows();
          }
        })
        .catch(function () {});
    }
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
  window.GmPages.kategoriler = {
    name: 'kategoriler',
    path: '/kategoriler',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
