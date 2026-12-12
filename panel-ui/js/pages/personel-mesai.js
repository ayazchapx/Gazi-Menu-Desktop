/**
 * Personel giriş / çıkış — native POS (islem/personel-mesai-islem.php)
 */
(function (window, document) {
  'use strict';

  function L() {
    return window.GmProLight || {};
  }
  function esc(s) {
    return L().esc ? L().esc(s) : String(s == null ? '' : s);
  }
  function toast(msg, icon) {
    if (L().toast) L().toast(msg, icon);
  }
  function post(fields) {
    return L().posPost('/islem/personel-mesai-islem.php', fields || {}, 20000);
  }
  function qrDataUrl(text, size) {
    size = size || 200;
    try {
      if (!text || typeof window.QRious !== 'function') return '';
      var c = document.createElement('canvas');
      new window.QRious({ element: c, value: String(text), size: size, level: 'M' });
      return c.toDataURL('image/png');
    } catch (e) {
      return '';
    }
  }
  function fmtDt(s) {
    if (!s) return '—';
    var d = new Date(String(s).replace(' ', 'T'));
    if (isNaN(d.getTime())) return String(s);
    return (
      String(d.getDate()).padStart(2, '0') +
      '.' +
      String(d.getMonth() + 1).padStart(2, '0') +
      ' ' +
      String(d.getHours()).padStart(2, '0') +
      ':' +
      String(d.getMinutes()).padStart(2, '0')
    );
  }
  function fmtSure(sn) {
    sn = Number(sn) || 0;
    var h = Math.floor(sn / 3600);
    var m = Math.floor((sn % 3600) / 60);
    return h + ' sa ' + String(m).padStart(2, '0') + ' dk';
  }
  function toLocal(s) {
    if (!s) return '';
    var d = new Date(String(s).replace(' ', 'T'));
    if (isNaN(d.getTime())) return '';
    var p = function (n) {
      return String(n).padStart(2, '0');
    };
    return (
      d.getFullYear() +
      '-' +
      p(d.getMonth() + 1) +
      '-' +
      p(d.getDate()) +
      'T' +
      p(d.getHours()) +
      ':' +
      p(d.getMinutes())
    );
  }

  var BODY = 'gm-pro-kullanicilar-body';
  var FILTRE = [
    { id: 'bugun', label: 'Bugün' },
    { id: 'dun', label: 'Dün' },
    { id: 'bu_hafta', label: 'Bu hafta' },
    { id: 'bu_ay', label: 'Bu ay' },
  ];
  var state = {
    destroyed: false,
    rootEl: null,
    tick: null,
    qrTick: null,
    filtre: 'bugun',
    gun: '',
    kullaniciId: 0,
    data: null,
    modal: null,
    qrOpen: false,
    kisiId: 0,
  };

  function filtreLabel() {
    if (state.gun) return state.gun;
    for (var i = 0; i < FILTRE.length; i++) {
      if (FILTRE[i].id === state.filtre) return FILTRE[i].label;
    }
    return 'Seçili aralık';
  }

  function stopQrTick() {
    if (state.qrTick) {
      window.clearInterval(state.qrTick);
      state.qrTick = null;
    }
  }

  function startQrTick() {
    stopQrTick();
    state.qrTick = window.setInterval(function () {
      if (!state.destroyed && state.qrOpen) loadQr();
    }, 70000);
  }

  function closeQr() {
    state.qrOpen = false;
    stopQrTick();
  }

  function lanPairThenQr() {
    var fields = { islem: 'qr_olustur', kaynak: 'kiosk' };
    var host = window.GmHost;
    var p =
      host && typeof host.lanPairStatus === 'function'
        ? host.lanPairStatus().catch(function () {
            return null;
          })
        : Promise.resolve(null);
    return p.then(function (sess) {
      if (sess && sess.ok && (sess.active || sess.pin)) {
        if (sess.lan_ip) fields.ip = sess.lan_ip;
        if (sess.lan_port) fields.port = sess.lan_port;
        if (sess.pin) fields.pin = sess.pin;
      }
      return post(fields);
    });
  }

  function paint() {
    var d = state.data || {};
    var aktif = !!d.aktif;
    if (!aktif && state.qrOpen && d && d.ok !== false && Object.prototype.hasOwnProperty.call(d, 'aktif')) {
      closeQr();
    }
    var rows = d.kayitlar || [];
    var ic = d.iceride || [];
    var people = d.personeller || [];
    var chips = FILTRE.map(function (f) {
      return (
        '<button type="button" data-filtre="' +
        f.id +
        '" class="gm-pm-chip' +
        (state.filtre === f.id && !state.gun ? ' is-on' : '') +
        '">' +
        f.label +
        '</button>'
      );
    }).join('');
    var userOpts =
      '<option value="0">Tüm personel</option>' +
      people
        .map(function (p) {
          return (
            '<option value="' +
            esc(String(p.id)) +
            '"' +
            (Number(state.kullaniciId) === Number(p.id) ? ' selected' : '') +
            '>' +
            esc(p.ad_soyad || p.kullanici_adi) +
            '</option>'
          );
        })
        .join('');
    var icNames = ic
      .map(function (x) {
        return esc(x.ad_soyad || x.kullanici_adi);
      })
      .join(', ');
    var ozet = d.ozet && d.ozet.length ? d.ozet : [];
    if (!ozet.length) {
      var by = {};
      people.forEach(function (p) {
        by[String(p.id)] = {
          kullanici_id: p.id,
          ad_soyad: p.ad_soyad || p.kullanici_adi,
          kullanici_adi: p.kullanici_adi,
          rol: p.rol,
          iceride: ic.some(function (x) {
            return Number(x.kullanici_id) === Number(p.id);
          }),
          sure_sn: 0,
          oturum: 0,
        };
      });
      rows.forEach(function (r) {
        var k = String(r.kullanici_id);
        if (!by[k]) {
          by[k] = {
            kullanici_id: r.kullanici_id,
            ad_soyad: r.ad_soyad || r.kullanici_adi,
            rol: r.rol,
            iceride: false,
            sure_sn: 0,
            oturum: 0,
          };
        }
        by[k].sure_sn += Number(r.sure_sn) || 0;
        by[k].oturum += 1;
      });
      ozet = Object.keys(by).map(function (k) {
        return by[k];
      });
    }
    var kisi = null;
    if (state.kisiId) {
      for (var i = 0; i < ozet.length; i++) {
        if (Number(ozet[i].kullanici_id) === Number(state.kisiId)) kisi = ozet[i];
      }
    }
    var body;
    if (kisi) {
      var kisiRows = rows.filter(function (r) {
        return Number(r.kullanici_id) === Number(kisi.kullanici_id);
      });
      var gunMap = {};
      kisiRows.forEach(function (r) {
        var g = String(r.giris_at || '').slice(0, 10);
        if (!gunMap[g]) gunMap[g] = { gun: g, sure_sn: 0, kayitlar: [] };
        gunMap[g].sure_sn += Number(r.sure_sn) || 0;
        gunMap[g].kayitlar.push(r);
      });
      var gunKeys = Object.keys(gunMap).sort().reverse();
      var gunHtml = gunKeys.length
        ? gunKeys
            .map(function (g) {
              var block = gunMap[g];
              var oturumlar = block.kayitlar
                .map(function (r) {
                  return (
                    '<div class="gm-pm-shift">' +
                    '<span>' +
                    esc(fmtDt(r.giris_at)) +
                    ' → ' +
                    (r.cikis_at ? esc(fmtDt(r.cikis_at)) : '<em>İçeride</em>') +
                    '</span>' +
                    '<strong>' +
                    esc(fmtSure(r.sure_sn)) +
                    '</strong>' +
                    '<span class="gm-pm-acts">' +
                    '<button type="button" data-edit-id="' +
                    esc(String(r.id)) +
                    '">Düzenle</button>' +
                    '<button type="button" class="is-danger" data-sil="' +
                    esc(String(r.id)) +
                    '">Sil</button></span></div>'
                  );
                })
                .join('');
              return (
                '<div class="gm-pm-day">' +
                '<div class="gm-pm-day-h"><strong>' +
                esc(g.split('-').reverse().join('.')) +
                '</strong><span>Toplam ' +
                esc(fmtSure(block.sure_sn)) +
                '</span></div>' +
                oturumlar +
                '</div>'
              );
            })
            .join('')
        : '<p class="gm-pm-empty">Bu aralıkta kayıt yok.</p>';
      body =
        '<div class="gm-pm-kisi">' +
        '<button type="button" class="gm-per-btn gm-per-btn--outline" id="gmPmKisiGeri"><i class="fas fa-arrow-left"></i> Personel listesi</button>' +
        '<div class="gm-pm-kisi-head"><h2>' +
        esc(kisi.ad_soyad || kisi.kullanici_adi) +
        '</h2><p>' +
        esc(filtreLabel()) +
        ' · ' +
        esc(fmtSure(kisi.sure_sn)) +
        ' · ' +
        String(kisi.oturum) +
        ' oturum' +
        (kisi.iceride ? ' · içeride' : '') +
        '</p></div>' +
        gunHtml +
        '</div>';
    } else {
      body = ozet.length
        ? '<div class="gm-pm-people">' +
          ozet
            .map(function (p) {
              return (
                '<button type="button" class="gm-pm-person" data-kisi="' +
                esc(String(p.kullanici_id)) +
                '">' +
                '<div class="gm-pm-person-name"><strong>' +
                esc(p.ad_soyad || p.kullanici_adi) +
                '</strong>' +
                (p.iceride ? '<span class="gm-pm-badge gm-pm-badge--in">İçeride</span>' : '') +
                '</div>' +
                '<div class="gm-pm-person-meta">' +
                esc(fmtSure(p.sure_sn)) +
                ' · ' +
                String(p.oturum || 0) +
                ' giriş</div></button>'
              );
            })
            .join('') +
          '</div>'
        : '<p class="gm-pm-empty">Personel bulunamadı.</p>';
    }

    var modal = '';
    if (state.modal) {
      var m = state.modal;
      var mOpts = people
        .map(function (p) {
          return (
            '<option value="' +
            esc(String(p.id)) +
            '"' +
            (Number(m.kullanici_id) === Number(p.id) ? ' selected' : '') +
            '>' +
            esc(p.ad_soyad || p.kullanici_adi) +
            '</option>'
          );
        })
        .join('');
      modal =
        '<div class="gm-per-overlay" id="gmPmModal">' +
        '<form id="gmPmForm" class="gm-per-modal gm-pm-form">' +
        '<div class="gm-per-modal-head"><div><h2>' +
        (m.id ? 'Kaydı düzenle' : 'Manuel kayıt') +
        '</h2><p>Giriş ve çıkış saatini buradan yazın.</p></div>' +
        '<button type="button" class="gm-per-close" id="gmPmIptal" title="Kapat"><i class="fas fa-xmark"></i></button></div>' +
        '<input type="hidden" name="id" value="' +
        esc(String(m.id || 0)) +
        '">' +
        '<label class="gm-per-field">Personel<select name="kullanici_id" required>' +
        mOpts +
        '</select></label>' +
        '<label class="gm-per-field">Giriş<input type="datetime-local" name="giris_at" value="' +
        esc(toLocal(m.giris_at)) +
        '" required></label>' +
        '<label class="gm-per-field">Çıkış <small class="gm-per-hint" style="display:inline">boş = içeride</small>' +
        '<input type="datetime-local" name="cikis_at" value="' +
        esc(toLocal(m.cikis_at)) +
        '"></label>' +
        '<label class="gm-per-field">Not<input type="text" name="notlar" value="' +
        esc(m.notlar || '') +
        '"></label>' +
        '<div class="gm-per-foot">' +
        '<button type="button" class="gm-per-btn gm-per-btn--outline" id="gmPmIptal2">Vazgeç</button>' +
        '<button type="submit" class="gm-per-save" style="margin-top:0;width:auto;padding:11px 22px">Kaydet</button>' +
        '</div></form></div>';
    }

    var qrBox = '';
    if (state.qrOpen && aktif) {
      var src = d.qr ? qrDataUrl(d.qr, 240) : '';
      qrBox =
        '<div class="gm-pm-qr-overlay" id="gmPmQrModal">' +
        '<div class="gm-pm-qr-card" role="dialog" aria-label="Kasa QR">' +
        '<button type="button" class="gm-pm-qr-close" id="gmPmQrKapat" title="Kapat"><i class="fas fa-xmark"></i></button>' +
        '<p class="gm-pm-qr-kicker">Kasa QR</p>' +
        '<div class="gm-pm-qr-box">' +
        (src
          ? '<img src="' + src + '" alt="Personel QR">'
          : '<p>QR hazırlanıyor…</p>') +
        '</div>' +
        '<p class="gm-pm-qr-hint">Aynı QR hem giriş hem çıkış içindir. Telefondan okutun; ikinci okutuş çıkış kaydı açar. LAN da bağlanır.</p>' +
        '<button type="button" class="gm-pm-qr-yenile" id="gmPmQrYenile">Kodu yenile</button>' +
        '</div></div>';
    }

    state.rootEl.innerHTML =
      '<div class="gm-pro-kategoriler">' +
      L().chrome('PERSONEL MESAİ', '#/kullanicilar') +
      '<main class="main-content gm-per-page">' +
      '<div class="gm-per-head">' +
      '<div><h1>PERSONEL GİRİŞ / ÇIKIŞ</h1>' +
      '<p>Aynı personel QR’sı önce giriş, sonra çıkış yapar. Saatleri buradan görün ve düzeltin.</p></div>' +
      '<div class="gm-per-actions">' +
      (aktif
        ? '<button type="button" class="gm-per-btn gm-per-btn--violet" id="gmPmQrAc">' +
          '<i class="fas fa-qrcode"></i> QR OKUT</button>'
        : '') +
      '<label class="gm-pm-switch">' +
      '<input type="checkbox" id="gmPmAktif"' +
      (aktif ? ' checked' : '') +
      '>' +
      '<span class="gm-pm-switch-track"></span>' +
      '<span>' +
      (aktif ? 'Modül açık' : 'Modül kapalı') +
      '</span></label>' +
      '</div></div>' +
      '<div class="gm-pm-stats">' +
      '<div class="gm-pm-stat"><span>İçeride</span><strong>' +
      String(ic.length) +
      '</strong><small>' +
      (ic.length ? icNames : 'Şu an kimse yok') +
      '</small></div>' +
      '<div class="gm-pm-stat"><span>Kayıt</span><strong>' +
      String(rows.length) +
      '</strong><small>' +
      esc(filtreLabel()) +
      '</small></div>' +
      '<div class="gm-pm-stat"><span>Modül</span><strong class="' +
      (aktif ? 'is-on' : 'is-off') +
      '">' +
      (aktif ? 'Açık' : 'Kapalı') +
      '</strong><small>' +
      (aktif ? 'Personel telefonda QR okutabilir' : 'Açınca QR butonu çıkar') +
      '</small></div></div>' +
      '<div class="gm-pm-card">' +
      '<div class="gm-pm-toolbar">' +
      '<div class="gm-pm-chips">' +
      chips +
      '</div>' +
      '<div class="gm-pm-tools">' +
      '<input type="date" id="gmPmGun" value="' +
      esc(state.gun) +
      '">' +
      '<button type="button" class="gm-per-btn gm-per-btn--violet" id="gmPmYeni">' +
      '<i class="fas fa-plus"></i> MANUEL EKLE</button></div></div>' +
      '<div class="gm-pm-list">' +
      body +
      '</div></div>' +
      modal +
      qrBox +
      '</main></div>';
  }

  function mergeQr(qrData) {
    if (!state.data) state.data = {};
    if (!qrData) return;
    state.data.aktif = !!qrData.aktif;
    state.data.qr = qrData.qr || '';
    state.data.token = qrData.token || '';
  }

  function loadListe() {
    return post({
      islem: 'liste',
      filtre: state.filtre,
      gun: state.gun,
      kullanici_id: state.kullaniciId,
    }).then(function (data) {
      if (state.destroyed) return;
      if (!data || data.ok === false || data.durum === 'hata') {
        toast((data && data.mesaj) || 'Liste alınamadı', 'error');
        return;
      }
      var prevQr = state.data && state.data.qr;
      state.data = data;
      if (prevQr && !data.qr) state.data.qr = prevQr;
      paint();
    });
  }

  function loadQr() {
    return lanPairThenQr().then(function (data) {
      if (state.destroyed) return;
      mergeQr(data);
      paint();
    });
  }

  function rowById(id) {
    var rows = (state.data && state.data.kayitlar) || [];
    for (var i = 0; i < rows.length; i++) {
      if (Number(rows[i].id) === Number(id)) return rows[i];
    }
    return null;
  }

  function onRootClick(e) {
    var kisiBtn = e.target.closest('[data-kisi]');
    if (kisiBtn) {
      state.kisiId = Number(kisiBtn.getAttribute('data-kisi')) || 0;
      paint();
      return;
    }
    if (e.target.closest('#gmPmKisiGeri')) {
      state.kisiId = 0;
      paint();
      return;
    }
    var f = e.target.closest('[data-filtre]');
    if (f) {
      state.filtre = f.getAttribute('data-filtre');
      state.gun = '';
      state.kisiId = 0;
      loadListe();
      return;
    }
    if (e.target.closest('#gmPmQrAc')) {
      e.preventDefault();
      e.stopPropagation();
      if (!(state.data && state.data.aktif)) return;
      state.qrOpen = true;
      window.setTimeout(function () {
        if (state.destroyed) return;
        paint();
        loadQr();
        startQrTick();
      }, 0);
      return;
    }
    if (e.target.closest('#gmPmQrKapat') || e.target.id === 'gmPmQrModal') {
      closeQr();
      paint();
      return;
    }
    if (e.target.closest('#gmPmQrYenile')) {
      loadQr();
      return;
    }
    if (e.target.closest('#gmPmYeni')) {
      var first = ((state.data && state.data.personeller) || [])[0];
      state.modal = { id: 0, kullanici_id: first ? first.id : 0, giris_at: '', cikis_at: '', notlar: '' };
      paint();
      return;
    }
    if (e.target.closest('#gmPmIptal') || e.target.closest('#gmPmIptal2') || e.target.id === 'gmPmModal') {
      state.modal = null;
      paint();
      return;
    }
    var ed = e.target.closest('[data-edit-id]');
    if (ed) {
      state.modal = Object.assign({}, rowById(ed.getAttribute('data-edit-id')) || {});
      paint();
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil) {
      if (window.confirm && !window.confirm('Kayıt silinsin mi?')) return;
      post({ islem: 'sil', id: sil.getAttribute('data-sil') }).then(function (d) {
        if (!d || !d.ok) {
          toast((d && d.mesaj) || 'Silinemedi', 'error');
          return;
        }
        toast('Silindi', 'success');
        state.modal = null;
        loadListe();
      });
    }
  }

  function onRootChange(e) {
    if (e.target && e.target.id === 'gmPmAktif') {
      var on = !!e.target.checked;
      post({ islem: 'ayar', aktif: on ? '1' : '0' }).then(function (d) {
        if (!d || d.ok === false) {
          toast((d && d.mesaj) || 'Ayar kaydedilemedi', 'error');
          e.target.checked = !on;
          return;
        }
        toast(on ? 'Personel takip açıldı' : 'Personel takip kapandı', 'success');
        if (!on) closeQr();
        loadListe();
      });
      return;
    }
    if (e.target && e.target.id === 'gmPmGun') {
      state.gun = e.target.value || '';
      loadListe();
      return;
    }
    if (e.target && e.target.id === 'gmPmUser') {
      state.kullaniciId = Number(e.target.value) || 0;
      loadListe();
    }
  }

  function onRootSubmit(e) {
    var form = e.target.closest('#gmPmForm');
    if (!form) return;
    e.preventDefault();
    post({
      islem: 'kaydet',
      id: (form.querySelector('[name="id"]') || {}).value || 0,
      kullanici_id: (form.querySelector('[name="kullanici_id"]') || {}).value || 0,
      giris_at: (form.querySelector('[name="giris_at"]') || {}).value || '',
      cikis_at: (form.querySelector('[name="cikis_at"]') || {}).value || '',
      notlar: (form.querySelector('[name="notlar"]') || {}).value || '',
    }).then(function (d) {
      if (!d || !d.ok) {
        toast((d && d.mesaj) || 'Kaydedilemedi', 'error');
        return;
      }
      toast(d.mesaj || 'Kaydedildi', 'success');
      state.modal = null;
      loadListe();
    });
  }

  function mount(el) {
    state.destroyed = false;
    state.rootEl = el;
    state.modal = null;
    state.qrOpen = false;
    document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    el.addEventListener('click', onRootClick);
    el.addEventListener('change', onRootChange);
    el.addEventListener('submit', onRootSubmit);
    el.innerHTML =
      '<div class="gm-pro-kategoriler">' +
      L().chrome('PERSONEL MESAİ', '#/kullanicilar') +
      '<main class="main-content gm-per-page"><p class="gm-per-empty">Yükleniyor…</p></main></div>';
    if (L().tickTime) {
      L().tickTime();
      state.tick = window.setInterval(L().tickTime, 1000);
    }
    loadListe();
  }

  function unmount() {
    state.destroyed = true;
    if (state.rootEl) {
      state.rootEl.removeEventListener('click', onRootClick);
      state.rootEl.removeEventListener('change', onRootChange);
      state.rootEl.removeEventListener('submit', onRootSubmit);
    }
    state.rootEl = null;
    if (state.tick) window.clearInterval(state.tick);
    stopQrTick();
    state.qrOpen = false;
    document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.personelMesai = {
    name: 'personel-mesai',
    path: '/personel-mesai',
    mount: mount,
    unmount: unmount,
  };
})(window, document);
