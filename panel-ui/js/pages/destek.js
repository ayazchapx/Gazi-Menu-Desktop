/**
 * Destek — native SPA (API: destek-islem.php). iframe oturum/beyaz ekran sorununa düşmez.
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-destek-body';
  var state = {
    destroyed: false,
    talepler: [],
    aktifId: 0,
    mesajlar: [],
    pollTimer: null,
    liveDebounce: null,
    onLiveUpdated: null,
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

  function userName() {
    var el = document.getElementById('kd-user-name');
    if (!el) return 'Personel';
    return (
      (el.childNodes[0] && el.childNodes[0].textContent) ||
      el.textContent.replace(/Değiştir/gi, '').trim() ||
      'Personel'
    );
  }

  function toast(msg, ok) {
    if (window.GmNotify) {
      window.GmNotify.toast(msg, ok === false ? 'error' : 'success');
      return;
    }
    if (window.Swal) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: ok === false ? 'error' : 'success',
        title: msg,
        showConfirmButton: false,
        timer: 2200,
      });
    }
  }

  function shell() {
    return (
      '<div class="gm-pro-destek" id="gm-ds-root">' +
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' + (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'DESTEK' }) : '') + '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>DEĞİŞTİR</small></span></button>' +
      '<a href="#/yazicilar-mutfak" class="gm-ds-link"><i class="fas fa-print"></i> Yazıcılar</a>' +
      '<a href="#/ayarlar" class="gm-ds-link"><i class="fas fa-cog"></i> Ayarlar</a>' +
      '</div></header>' +
      '<div class="gm-ds-layout">' +
      '<aside class="gm-ds-side">' +
      '<div class="gm-ds-side-head"><h2>Talepler</h2>' +
      '<button type="button" id="gm-ds-yeni" class="gm-ds-btn"><i class="fas fa-plus"></i> Yeni</button></div>' +
      '<div id="gm-ds-list" class="gm-ds-list"><div class="gm-ds-empty">Yükleniyor…</div></div>' +
      '</aside>' +
      '<section class="gm-ds-chat">' +
      '<div id="gm-ds-chat-head" class="gm-ds-chat-head">Destek seçin veya yeni talep açın</div>' +
      '<div id="gm-ds-msgs" class="gm-ds-msgs"></div>' +
      '<form id="gm-ds-form" class="gm-ds-form" hidden>' +
      '<input id="gm-ds-input" type="text" placeholder="Mesaj yazın…" autocomplete="off">' +
      '<button type="submit"><i class="fas fa-paper-plane"></i></button>' +
      '</form></section></div></div>'
    );
  }

  function renderList() {
    var host = document.getElementById('gm-ds-list');
    if (!host) return;
    if (!state.talepler.length) {
      host.innerHTML = '<div class="gm-ds-empty">Henüz talep yok — Yeni ile açın</div>';
      return;
    }
    host.innerHTML = state.talepler
      .map(function (t) {
        return (
          '<button type="button" class="gm-ds-item' +
          (Number(t.id) === Number(state.aktifId) ? ' is-on' : '') +
          '" data-id="' +
          esc(t.id) +
          '"><strong>' +
          esc(t.konu || 'Talep') +
          '</strong><span>' +
          esc(t.durum_etiket || t.durum) +
          ' · ' +
          esc(t.oncelik_etiket || t.oncelik) +
          '</span><small>' +
          esc(t.mesaj || '') +
          '</small></button>'
        );
      })
      .join('');
    host.querySelectorAll('[data-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openTalep(Number(btn.getAttribute('data-id') || 0));
      });
    });
  }

  function renderMsgs() {
    var host = document.getElementById('gm-ds-msgs');
    if (!host) return;
    if (!state.mesajlar.length) {
      host.innerHTML = '<div class="gm-ds-empty">Mesaj yok — yazmaya başlayın</div>';
      return;
    }
    host.innerHTML = state.mesajlar
      .map(function (m) {
        var mine = String(m.gonderen_tip || '') === 'isletme';
        return (
          '<div class="gm-ds-bubble' +
          (mine ? ' is-mine' : '') +
          '"><div class="gm-ds-bubble-text">' +
          esc(m.mesaj || m.icerik || '') +
          '</div><small>' +
          esc(m.tarih_fmt || m.olusturma_tarihi || m.tarih || '') +
          '</small></div>'
        );
      })
      .join('');
    host.scrollTop = host.scrollHeight;
  }

  function loadTalepler() {
    return api()
      .fetchJson('/islem/destek-islem.php?islem=talepler')
      .then(function (res) {
        if (state.destroyed) return;
        if (res && res.durum === 'hata') {
          throw new Error(res.mesaj || 'Talepler alınamadı');
        }
        state.talepler = (res && res.talepler) || [];
        renderList();
        if (!state.aktifId && state.talepler.length) {
          openTalep(Number(state.talepler[0].id) || 0);
        }
      });
  }

  function loadMesajlar(id) {
    return api()
      .fetchJson('/islem/destek-islem.php?islem=mesajlar&talep_id=' + encodeURIComponent(id))
      .then(function (res) {
        if (state.destroyed) return;
        if (res && res.durum === 'hata') {
          throw new Error(res.mesaj || 'Mesajlar alınamadı');
        }
        state.mesajlar = (res && res.mesajlar) || [];
        var head = document.getElementById('gm-ds-chat-head');
        if (head && res && res.talep) {
          head.textContent =
            (res.talep.konu || 'Destek') +
            ' · ' +
            (res.talep.durum_etiket || res.talep.durum || '');
        }
        var form = document.getElementById('gm-ds-form');
        if (form) {
          form.hidden = !!(res && res.talep && String(res.talep.durum) === 'kapatildi');
        }
        renderMsgs();
      });
  }

  function openTalep(id) {
    if (!id) return;
    state.aktifId = id;
    renderList();
    loadMesajlar(id).catch(function (err) {
      toast((err && err.message) || 'Mesajlar alınamadı', false);
    });
    startPoll();
  }

  function startPoll() {
    stopPoll();
    // Destek sohbeti panel WS'te yok — kendi timer'ı her zaman çalışır
    state.pollTimer = window.setInterval(function () {
      if (state.destroyed || !state.aktifId || document.hidden) return;
      loadMesajlar(state.aktifId).catch(function () {});
    }, 8000);
  }

  function stopPoll() {
    if (state.pollTimer) {
      window.clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  function onLiveBump() {
    if (state.destroyed || document.hidden) return;
    if (state.liveDebounce) return;
    state.liveDebounce = window.setTimeout(function () {
      state.liveDebounce = null;
      if (state.destroyed) return;
      loadTalepler().catch(function () {});
      if (state.aktifId) {
        loadMesajlar(state.aktifId).catch(function () {});
      }
    }, 80);
  }

  function createTalep(konu, mesaj) {
    return api()
      .postForm('/islem/destek-islem.php', {
        islem: 'talep_olustur',
        konu: konu,
        mesaj: mesaj,
        oncelik: 'normal',
      })
      .then(function (res) {
        if (res && res.durum === 'tamam' && res.talep_id) {
          toast('Talep oluşturuldu');
          return loadTalepler().then(function () {
            openTalep(res.talep_id);
          });
        }
        toast((res && res.mesaj) || 'Oluşturulamadı', false);
      });
  }

  function yeniTalep() {
    if (window.Swal) {
      Swal.fire({
        title: 'Yeni destek talebi',
        html:
          '<input id="ds-konu" class="swal2-input" placeholder="Konu">' +
          '<textarea id="ds-mesaj" class="swal2-textarea" placeholder="Mesajınız"></textarea>',
        showCancelButton: true,
        confirmButtonText: 'Gönder',
        cancelButtonText: 'Vazgeç',
        preConfirm: function () {
          var konu = (document.getElementById('ds-konu') || {}).value || '';
          var mesaj = (document.getElementById('ds-mesaj') || {}).value || '';
          if (!String(konu).trim() || !String(mesaj).trim()) {
            Swal.showValidationMessage('Konu ve mesaj gerekli');
            return false;
          }
          return { konu: String(konu).trim(), mesaj: String(mesaj).trim() };
        },
      }).then(function (r) {
        if (!r.isConfirmed || !r.value) return;
        createTalep(r.value.konu, r.value.mesaj).catch(function () {
          toast('Bağlantı hatası', false);
        });
      });
      return;
    }
    var konu = window.prompt('Konu');
    if (!konu) return;
    var mesaj = window.prompt('Mesajınız');
    if (!mesaj) return;
    createTalep(String(konu).trim(), String(mesaj).trim()).catch(function () {
      toast('Bağlantı hatası', false);
    });
  }

  function bind(el) {
    var yeni = el.querySelector('#gm-ds-yeni');
    if (yeni) yeni.addEventListener('click', yeniTalep);
    var form = el.querySelector('#gm-ds-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var inp = document.getElementById('gm-ds-input');
        var msg = inp ? String(inp.value || '').trim() : '';
        if (!msg || !state.aktifId) return;
        inp.value = '';
        api()
          .postForm('/islem/destek-islem.php', {
            islem: 'mesaj_gonder',
            talep_id: state.aktifId,
            mesaj: msg,
          })
          .then(function (res) {
            if (res && res.durum === 'tamam') loadMesajlar(state.aktifId);
            else toast((res && res.mesaj) || 'Gönderilemedi', false);
          })
          .catch(function () {
            toast('Gönderilemedi', false);
          });
      });
    }
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.destek = {
    name: 'destek',
    path: '/destek',
    mount: function (el) {
      state.destroyed = false;
      state.aktifId = 0;
      state.mesajlar = [];
      state.talepler = [];
      document.body.classList.add(BODY, 'gm-route-fullscreen');
      document.body.classList.remove(
        'gm-route-dashboard',
        'gm-pro-ayarlar-body',
        'gm-pro-web-body',
        'gm-pro-light-shell'
      );
      el.innerHTML = shell();
      bind(el);
      if (state.onLiveUpdated) {
        window.removeEventListener('gm-live-updated', state.onLiveUpdated);
      }
      state.onLiveUpdated = onLiveBump;
      window.addEventListener('gm-live-updated', state.onLiveUpdated);
      loadTalepler().catch(function (err) {
        var list = document.getElementById('gm-ds-list');
        if (list) {
          list.innerHTML =
            '<div class="gm-ds-empty">' +
            esc((err && err.message) || 'Talepler alınamadı') +
            '</div>';
        }
      });
    },
    unmount: function () {
      state.destroyed = true;
      stopPoll();
      if (state.liveDebounce) {
        window.clearTimeout(state.liveDebounce);
        state.liveDebounce = null;
      }
      if (state.onLiveUpdated) {
        window.removeEventListener('gm-live-updated', state.onLiveUpdated);
        state.onLiveUpdated = null;
      }
      document.body.classList.remove(BODY, 'gm-route-fullscreen');
    },
  };
})(window, document);
