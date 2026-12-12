/**
 * Mutfak yazıcı ve fiş — native POS (web: /panel/yazicilar-mutfak)
 */
(function (window) {
  'use strict';

  var BODY = 'gm-pro-ym-body';
  var API = '/islem/yazicilar-mutfak-json.php';
  var state = {
    destroyed: false,
    data: null,
    localPrinters: [],
    editId: 0,
    tab: 'yazicilar',
    routeFilter: 'hepsi',
    routeQ: '',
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
        backdrop: false,
      });
    }
  }

  function okRes(res) {
    return !!(res && (res.ok === true || res.durum === 'tamam' || res.durum === 'ok' || res.status === 'ok'));
  }

  function printerName(p) {
    if (typeof p === 'string') return p;
    return String((p && (p.Name || p.name || p.yazici_adi)) || '');
  }

  function yaziciById(id) {
    var list = (state.data && state.data.yazicilar) || [];
    for (var i = 0; i < list.length; i++) {
      if (Number(list[i].id) === Number(id)) return list[i];
    }
    return null;
  }

  function win32Of(y) {
    return String((y && (y.win32_printer_ad || y.win32_printer || y.yazici_adi)) || '').trim();
  }

  function canEdit() {
    return !state.data || state.data.can_edit !== false;
  }

  function postYm(fields) {
    return api().postForm(API, fields || {}, { timeoutMs: 18000 });
  }

  function shell() {
    return (
      '<div class="gm-pro-ym" id="gm-ym-root">' +
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/ayarlar" class="gm-pro-ay-back" title="Ayarlar"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'YAZICILAR' }) : '') +
      '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<a href="#/fis-sablonlari" class="gm-ym-link"><i class="fas fa-magic"></i> Fiş Şablonu Tasarımcısı</a>' +
      '<a href="#/ayarlar" class="gm-ym-link"><i class="fas fa-cog"></i> Ayarlar</a>' +
      '</div></header>' +
      '<div class="gm-ym-body" id="gm-ym-body"><div class="gm-ym-loading">Yükleniyor…</div></div>' +
      '</div>'
    );
  }

  function optsYazici(selected, emptyLabel) {
    var list = (state.data && state.data.yazicilar) || [];
    var html = '<option value="0">' + esc(emptyLabel || 'Seçilmedi') + '</option>';
    list.forEach(function (y) {
      html +=
        '<option value="' +
        esc(y.id) +
        '"' +
        (Number(selected) === Number(y.id) ? ' selected' : '') +
        '>' +
        esc(y.yazici_adi || 'Yazıcı #' + y.id) +
        '</option>';
    });
    return html;
  }

  function optsLocal(selected) {
    var html = '<option value="">— Windows yazıcı seç —</option>';
    (state.localPrinters || []).forEach(function (p) {
      var name = printerName(p);
      if (!name) return;
      html +=
        '<option value="' +
        esc(name) +
        '"' +
        (selected === name ? ' selected' : '') +
        '>' +
        esc(name) +
        '</option>';
    });
    return html;
  }

  function render() {
    var el = document.getElementById('gm-ym-body');
    if (!el || !state.data) return;
    var d = state.data;
    var list = d.yazicilar || [];
    var cards = list
      .map(function (y) {
        var active = y.durum !== false && y.durum !== 0 && y.durum !== '0';
        var win = win32Of(y);
        var ip = String(y.ip_adresi || '').trim();
        return (
          '<article class="gm-ym-card ym-printer-card' +
          (active ? '' : ' is-off') +
          '" data-id="' +
          esc(y.id) +
          '">' +
          '<div class="gm-ym-card-top">' +
          '<div><h3>' +
          esc(y.yazici_adi || 'Yazıcı') +
          '</h3>' +
          '<p>' +
          esc(y.bolum_adi || 'Mutfak') +
          (win ? ' · ' + esc(win) : '') +
          '</p></div>' +
          '<span class="gm-ym-badge">' +
          (active ? 'Aktif' : 'Kapalı') +
          '</span></div>' +
          '<div class="gm-ym-meta">' +
          '<span><i class="fas fa-network-wired"></i> ' +
          (ip ? esc(ip) + ':' + esc(y.port || 9100) : win ? 'Windows / USB' : 'Hedef yok') +
          '</span>' +
          '<span><i class="fas fa-bolt"></i> ' +
          (y.otomatik_yazdir ? 'Otomatik açık' : 'Manuel') +
          '</span></div>' +
          '<div class="gm-ym-card-actions">' +
          '<button type="button" class="gm-ym-test" data-test="' +
          esc(y.id) +
          '"><i class="fas fa-print"></i> Test</button>' +
          (canEdit()
            ? '<button type="button" class="gm-ym-edit" data-edit="' +
              esc(y.id) +
              '"><i class="fas fa-pen"></i> Düzenle</button>'
            : '') +
          '</div></article>'
        );
      })
      .join('');

    el.innerHTML =
      '<div class="gm-ym-tabs">' +
      '<button type="button" class="gm-ym-tab' +
      (state.tab === 'yazicilar' ? ' is-active' : '') +
      '" data-tab="yazicilar">Yazıcılar</button>' +
      '<button type="button" class="gm-ym-tab' +
      (state.tab === 'yonlendirme' ? ' is-active' : '') +
      '" data-tab="yonlendirme">Ürün yönlendirme</button>' +
      '</div>' +
      (state.tab === 'yonlendirme' ? renderRoutes(d) : renderPrinters(d, cards, list.length)) +
      '<div id="gm-ym-modal" class="gm-ym-modal" hidden></div>';

    bindPage(el);
  }

  function renderPrinters(d, cards, count) {
    return (
      '<div class="gm-ym-layout">' +
      '<section class="gm-ym-panel">' +
      '<header><h2>Hedef yazıcılar</h2><p>Adisyon ve paket fişinin basılacağı yazıcı</p></header>' +
      '<div class="gm-ym-form">' +
      '<label>Masa adisyon yazıcısı<select id="ym-adisyon">' +
      optsYazici(d.adisyon_yazici_id) +
      '</select></label>' +
      '<label>Paket yazıcısı<select id="ym-paket">' +
      optsYazici(d.paket_yazici_id) +
      '</select></label>' +
      (canEdit()
        ? '<button type="button" class="gm-ym-save" id="ym-hedef-kaydet">Hedefleri kaydet</button>'
        : '<p class="gm-ym-note">Düzenleme için yönetici yetkisi gerekir.</p>') +
      '</div></section>' +
      '<section class="gm-ym-panel gm-ym-panel--list">' +
      '<header class="gm-ym-panel-head">' +
      '<div><h2>Mutfak yazıcıları</h2><p>' +
      count +
      ' kayıt · Windows veya ağ (IP:9100)</p></div>' +
      (canEdit()
        ? '<button type="button" class="gm-ym-save" id="ym-yeni"><i class="fas fa-plus"></i> Yazıcı ekle</button>'
        : '') +
      '</header>' +
      '<div class="gm-ym-grid">' +
      (cards || '<div class="gm-ym-empty">Kayıtlı yazıcı yok. «Yazıcı ekle» ile bu kasadaki yazıcıyı tanımlayın.</div>') +
      '</div></section></div>'
    );
  }

  function mapGet(map, id) {
    if (!map) return 0;
    var v = map[String(id)];
    if (v == null) v = map[id];
    if (Array.isArray(v)) v = v[0];
    return Number(v) || 0;
  }

  function routeRows() {
    var d = state.data || {};
    var umap = d.urun_yazici_map || {};
    var kmap = d.kategori_yazici_map || {};
    var q = String(state.routeQ || '').toLowerCase().trim();
    var rows = [];
    (d.kategoriler || []).forEach(function (k) {
      var id = Number(k.id) || 0;
      if (!id) return;
      var ad = k.kategori_adi || k.ad || k.kat_adi || 'Kategori';
      rows.push({
        kind: 'kategori',
        id: id,
        ad: ad,
        assigned: mapGet(kmap, id),
      });
    });
    (d.urunler || []).forEach(function (u) {
      var id = Number(u.id) || 0;
      if (!id) return;
      var ad = u.urun_adi || u.ad || 'Ürün';
      rows.push({
        kind: 'urun',
        id: id,
        ad: ad,
        kat: u.kategori_adi || '',
        assigned: mapGet(umap, id),
      });
    });
    return rows.filter(function (r) {
      if (state.routeFilter === 'kategori' && r.kind !== 'kategori') return false;
      if (state.routeFilter === 'urun' && r.kind !== 'urun') return false;
      if (state.routeFilter === 'atanmis' && !r.assigned) return false;
      if (q && String(r.ad).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  function renderRoutes() {
    var rows = routeRows();
    var chips = [
      { id: 'hepsi', label: 'Tümü' },
      { id: 'kategori', label: 'Kategoriler' },
      { id: 'urun', label: 'Ürünler' },
      { id: 'atanmis', label: 'Atanmış' },
    ];
    var chipHtml = chips
      .map(function (c) {
        return (
          '<button type="button" class="ym-filter-chip' +
          (state.routeFilter === c.id ? ' is-active' : '') +
          '" data-filter="' +
          c.id +
          '">' +
          c.label +
          '</button>'
        );
      })
      .join('');
    var listHtml = rows
      .map(function (r) {
        return (
          '<div class="ym-route-row' +
          (r.assigned ? ' is-assigned' : '') +
          '">' +
          '<div><strong>' +
          esc(r.ad) +
          '</strong><small>' +
          (r.kind === 'kategori' ? 'Kategori' : 'Ürün' + (r.kat ? ' · ' + esc(r.kat) : '')) +
          '</small></div>' +
          '<select class="ym-route-select' +
          (r.assigned ? ' has-value' : '') +
          '" data-kind="' +
          r.kind +
          '" data-id="' +
          r.id +
          '">' +
          optsYazici(r.assigned, 'Varsayılan') +
          '</select></div>'
        );
      })
      .join('');
    return (
      '<section class="gm-ym-panel gm-ym-panel--routes">' +
      '<header><h2>Hangi ürün hangi yazıcıya gitsin</h2>' +
      '<p>Boş bırakılanlar adisyon yazıcısına veya otomatik yazıcıya düşer.</p></header>' +
      '<div class="gm-ym-route-tools">' +
      '<div class="gm-ym-chips">' +
      chipHtml +
      '</div>' +
      '<input type="search" id="ym-route-q" class="ym-input" placeholder="Ürün / kategori ara…" value="' +
      esc(state.routeQ) +
      '">' +
      (canEdit()
        ? '<button type="button" class="gm-ym-save" id="ym-rota-kaydet">Yönlendirmeyi kaydet</button>'
        : '') +
      '</div>' +
      '<div class="gm-ym-routes">' +
      (listHtml || '<div class="gm-ym-empty">Ürün listesi henüz yok. Kasayı yenileyip tekrar deneyin.</div>') +
      '</div></section>'
    );
  }

  function bindPage(el) {
    el.querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.tab = btn.getAttribute('data-tab') || 'yazicilar';
        render();
      });
    });
    var save = document.getElementById('ym-hedef-kaydet');
    if (save) {
      save.addEventListener('click', function () {
        saveHedef();
      });
    }
    var add = document.getElementById('ym-yeni');
    if (add) add.addEventListener('click', function () { openEdit(0); });
    el.querySelectorAll('[data-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openEdit(Number(btn.getAttribute('data-edit') || 0));
      });
    });
    el.querySelectorAll('[data-test]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        testPrint(Number(btn.getAttribute('data-test') || 0));
      });
    });
    el.querySelectorAll('[data-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.routeFilter = btn.getAttribute('data-filter') || 'hepsi';
        render();
      });
    });
    var q = document.getElementById('ym-route-q');
    if (q) {
      q.addEventListener('input', function () {
        state.routeQ = q.value || '';
      });
      q.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          render();
        }
      });
    }
    var rota = document.getElementById('ym-rota-kaydet');
    if (rota) rota.addEventListener('click', saveRota);
    el.querySelectorAll('.ym-route-select').forEach(function (sel) {
      sel.addEventListener('change', function () {
        applyRouteSelect(sel);
      });
    });
  }

  function applyRouteSelect(sel) {
    var kind = sel.getAttribute('data-kind');
    var id = String(sel.getAttribute('data-id') || '');
    var val = Number(sel.value) || 0;
    state.data = state.data || {};
    if (kind === 'urun') {
      state.data.urun_yazici_map = state.data.urun_yazici_map || {};
      if (val) state.data.urun_yazici_map[id] = val;
      else delete state.data.urun_yazici_map[id];
    } else {
      state.data.kategori_yazici_map = state.data.kategori_yazici_map || {};
      if (val) state.data.kategori_yazici_map[id] = val;
      else delete state.data.kategori_yazici_map[id];
    }
    sel.classList.toggle('has-value', !!val);
    var row = sel.closest('.ym-route-row');
    if (row) row.classList.toggle('is-assigned', !!val);
  }

  function collectMaps() {
    var umap = {};
    var kmap = {};
    document.querySelectorAll('.ym-route-select').forEach(function (sel) {
      var val = Number(sel.value) || 0;
      if (!val) return;
      var id = String(sel.getAttribute('data-id') || '');
      if (sel.getAttribute('data-kind') === 'urun') umap[id] = val;
      else kmap[id] = val;
    });
    return { urun: umap, kategori: kmap };
  }

  function saveHedef() {
    var payload = {
      islem: 'hedef_kaydet',
      adisyon_yazici_id: (document.getElementById('ym-adisyon') || {}).value || 0,
      paket_yazici_id: (document.getElementById('ym-paket') || {}).value || 0,
    };
    postYm(payload)
      .then(function (res) {
        if (okRes(res)) {
          toast('Hedefler kaydedildi');
          if (state.data) {
            state.data.adisyon_yazici_id = Number(payload.adisyon_yazici_id) || 0;
            state.data.paket_yazici_id = Number(payload.paket_yazici_id) || 0;
          }
          patchLocalBoot();
        } else toast((res && (res.error || res.mesaj)) || 'Kaydedilemedi', false);
      })
      .catch(function () {
        if (state.data) {
          state.data.adisyon_yazici_id = Number(payload.adisyon_yazici_id) || 0;
          state.data.paket_yazici_id = Number(payload.paket_yazici_id) || 0;
        }
        patchLocalBoot();
        toast('Yerel kaydedildi (sunucu yanıt vermedi)');
      });
  }

  function saveRota() {
    var maps = collectMaps();
    state.data.urun_yazici_map = maps.urun;
    state.data.kategori_yazici_map = maps.kategori;
    postYm({
      islem: 'rota_kaydet',
      urun_yazici_map: JSON.stringify(maps.urun),
      kategori_yazici_map: JSON.stringify(maps.kategori),
    })
      .then(function (res) {
        if (okRes(res) || !res) {
          toast('Yönlendirme kaydedildi');
          patchLocalBoot();
          return;
        }
        return postYm({
          islem: 'map_kaydet',
          urun_yazici_map: JSON.stringify(maps.urun),
          kategori_yazici_map: JSON.stringify(maps.kategori),
        }).then(function (res2) {
          if (okRes(res2)) toast('Yönlendirme kaydedildi');
          else toast('Yerel kaydedildi', true);
          patchLocalBoot();
        });
      })
      .catch(function () {
        patchLocalBoot();
        toast('Yönlendirme bu kasaya yazıldı');
      });
  }

  function openEdit(id) {
    var y =
      id > 0
        ? yaziciById(id) || {}
        : {
            id: 0,
            yazici_adi: '',
            bolum_adi: 'Mutfak',
            win32_printer_ad: '',
            ip_adresi: '',
            port: 9100,
            otomatik_yazdir: 1,
            durum: 1,
          };
    state.editId = Number(y.id) || 0;
    var modal = document.getElementById('gm-ym-modal');
    if (!modal) return;
    var win = win32Of(y);
    var ip = String(y.ip_adresi || '').trim();
    var net = !!ip;
    modal.hidden = false;
    modal.innerHTML =
      '<div class="gm-ym-modal-card">' +
      '<header><h3>' +
      (state.editId ? 'Yazıcı düzenle' : 'Yazıcı ekle') +
      '</h3><button type="button" id="ym-close"><i class="fas fa-xmark"></i></button></header>' +
      '<label>Ad<input id="ym-adi" value="' +
      esc(y.yazici_adi || '') +
      '" placeholder="Mutfak, Bar, Tatlı…"></label>' +
      '<label>Bölüm<input id="ym-bolum" value="' +
      esc(y.bolum_adi || '') +
      '" placeholder="Mutfak"></label>' +
      '<div class="gm-ym-radio-row">' +
      '<label class="ym-radio-card"><input type="radio" name="ym-baglanti" id="ym-mode-win"' +
      (net ? '' : ' checked') +
      '> Windows / USB</label>' +
      '<label class="ym-radio-card"><input type="radio" name="ym-baglanti" id="ym-mode-net"' +
      (net ? ' checked' : '') +
      '> Ağ (IP)</label></div>' +
      '<div id="ym-win-box">' +
      '<label>Windows yazıcı<select id="ym-win32">' +
      optsLocal(win) +
      '</select></label>' +
      '<label>veya yazıcı adı<input id="ym-win32-text" value="' +
      esc(win) +
      '" placeholder="EPSON TM-T20"></label></div>' +
      '<div id="ym-net-box" ' +
      (net ? '' : 'hidden') +
      '>' +
      '<div class="gm-ym-row">' +
      '<label>IP<input id="ym-ip" value="' +
      esc(ip) +
      '" placeholder="192.168.1.50"></label>' +
      '<label>Port<input id="ym-port" type="number" value="' +
      esc(y.port || 9100) +
      '"></label></div></div>' +
      '<label class="gm-ym-check"><input type="checkbox" id="ym-oto"' +
      (y.otomatik_yazdir ? ' checked' : '') +
      '> Otomatik yazdır</label>' +
      '<label class="gm-ym-check"><input type="checkbox" id="ym-durum"' +
      (y.durum !== false && y.durum !== 0 && y.durum !== '0' ? ' checked' : '') +
      '> Aktif</label>' +
      '<div class="gm-ym-modal-actions">' +
      (state.editId
        ? '<button type="button" class="gm-ym-danger" id="ym-sil">Sil</button>'
        : '') +
      '<button type="button" class="gm-ym-save" id="ym-kaydet">Kaydet</button></div></div>';

    var close = document.getElementById('ym-close');
    if (close) close.onclick = function () { modal.hidden = true; };
    modal.onclick = function (e) {
      if (e.target === modal) modal.hidden = true;
    };
    function syncMode() {
      var useNet = !!(document.getElementById('ym-mode-net') && document.getElementById('ym-mode-net').checked);
      var winBox = document.getElementById('ym-win-box');
      var netBox = document.getElementById('ym-net-box');
      if (winBox) winBox.hidden = useNet;
      if (netBox) netBox.hidden = !useNet;
    }
    ['ym-mode-win', 'ym-mode-net'].forEach(function (id) {
      var n = document.getElementById(id);
      if (n) n.addEventListener('change', syncMode);
    });
    syncMode();
    var winSel = document.getElementById('ym-win32');
    if (winSel) {
      winSel.addEventListener('change', function () {
        var t = document.getElementById('ym-win32-text');
        if (t && winSel.value) t.value = winSel.value;
      });
    }
    var kaydet = document.getElementById('ym-kaydet');
    if (kaydet) kaydet.addEventListener('click', saveYazici);
    var sil = document.getElementById('ym-sil');
    if (sil) sil.addEventListener('click', silYazici);
  }

  function formPayload() {
    var useNet = !!(document.getElementById('ym-mode-net') && document.getElementById('ym-mode-net').checked);
    var win =
      ((document.getElementById('ym-win32-text') || {}).value || '').trim() ||
      ((document.getElementById('ym-win32') || {}).value || '').trim();
    return {
      islem: 'kaydet',
      id: state.editId || 0,
      yazici_adi: (document.getElementById('ym-adi') || {}).value || '',
      bolum_adi: (document.getElementById('ym-bolum') || {}).value || '',
      ip_adresi: useNet ? (document.getElementById('ym-ip') || {}).value || '' : '',
      port: (document.getElementById('ym-port') || {}).value || 9100,
      win32_printer_ad: useNet ? '' : win,
      win32_printer: useNet ? '' : win,
      otomatik_yazdir: document.getElementById('ym-oto') && document.getElementById('ym-oto').checked ? 1 : 0,
      durum: document.getElementById('ym-durum') && document.getElementById('ym-durum').checked ? 1 : 0,
    };
  }

  function saveYazici() {
    var payload = formPayload();
    if (!String(payload.yazici_adi || '').trim()) {
      toast('Yazıcı adı yazın', false);
      return;
    }
    postYm(payload)
      .then(function (res) {
        if (okRes(res)) {
          toast('Kaydedildi');
          afterSave(payload, res);
          return;
        }
        toast((res && (res.error || res.mesaj)) || 'Sunucu kaydı olmadı, yerel yazıldı', true);
        afterSave(payload, res);
      })
      .catch(function () {
        toast('Yerel kaydedildi');
        afterSave(payload, null);
      });
  }

  function afterSave(payload, res) {
    var modal = document.getElementById('gm-ym-modal');
    if (modal) modal.hidden = true;
    var list = (state.data && state.data.yazicilar) || [];
    var id = Number((res && (res.id || res.yazici_id)) || payload.id) || 0;
    var row = {
      id: id || Date.now(),
      yazici_adi: payload.yazici_adi,
      bolum_adi: payload.bolum_adi,
      ip_adresi: payload.ip_adresi,
      port: payload.port,
      win32_printer_ad: payload.win32_printer_ad,
      win32_printer: payload.win32_printer,
      otomatik_yazdir: !!payload.otomatik_yazdir,
      durum: !!payload.durum,
    };
    if (payload.id) {
      list = list.map(function (y) {
        return Number(y.id) === Number(payload.id) ? Object.assign({}, y, row, { id: y.id }) : y;
      });
    } else {
      list = list.concat([row]);
    }
    if (state.data) state.data.yazicilar = list;
    if (window.GmLocalApi && window.GmLocalApi.rememberPrinterPrefs) {
      window.GmLocalApi.rememberPrinterPrefs({
        yazici_adi: payload.yazici_adi,
        win32_printer: payload.win32_printer,
        yazici_ip: payload.ip_adresi,
        yazici_port: payload.port,
      });
    }
    patchLocalBoot();
    render();
  }

  function silYazici() {
    if (!state.editId) return;
    if (!window.confirm('Bu yazıcı silinsin mi?')) return;
    var id = state.editId;
    postYm({ islem: 'sil', id: id })
      .then(function (res) {
        if (okRes(res)) return res;
        return postYm({ islem: 'yazici_sil', id: id });
      })
      .then(function (res) {
        if (res && !okRes(res) && res.ok === false) throw new Error(res.error || 'silinemedi');
        if (state.data) {
          state.data.yazicilar = (state.data.yazicilar || []).filter(function (y) {
            return Number(y.id) !== Number(id);
          });
        }
        var modal = document.getElementById('gm-ym-modal');
        if (modal) modal.hidden = true;
        toast('Silindi');
        patchLocalBoot();
        render();
      })
      .catch(function () {
        if (state.data) {
          state.data.yazicilar = (state.data.yazicilar || []).filter(function (y) {
            return Number(y.id) !== Number(id);
          });
        }
        var modal = document.getElementById('gm-ym-modal');
        if (modal) modal.hidden = true;
        patchLocalBoot();
        render();
        toast('Yazıcı bu kasadan kaldırıldı');
      });
  }

  function testPrint(id) {
    var y = yaziciById(id);
    if (!y) return;
    var win = win32Of(y);
    var ip = String(y.ip_adresi || '').trim();
    if (!win && !ip) {
      toast('Önce Windows yazıcı veya IP kaydedin', false);
      return;
    }
    var lines =
      'Gazi Menü TEST\n' +
      String(y.yazici_adi || 'Yazici') +
      '\n' +
      new Date().toLocaleString('tr-TR') +
      '\n.\n';
    var job = {
      metin: lines,
      yazici_adi: y.yazici_adi || win,
      win32_printer: win,
      yazici_ip: ip,
      yazici_port: y.port || 9100,
      yazici_id: y.id,
    };
    var p =
      api() && typeof api().printLocal === 'function'
        ? api().printLocal(job)
        : window.GmHost && typeof window.GmHost.printLocal === 'function'
          ? Promise.resolve(window.GmHost.printLocal(job))
          : Promise.reject(new Error('yazici_yok'));
    p.then(function () {
      toast('Test fişi gönderildi');
    }).catch(function (err) {
      toast((err && err.message) || 'Yazdırılamadı', false);
    });
  }

  function fromBoot(boot) {
    boot = boot || {};
    var cats = boot.urun_kategorileri || boot.kategoriler || boot.masa_katlari || [];
    return {
      ok: true,
      can_edit: true,
      via: 'bootstrap',
      yazicilar: Array.isArray(boot.mutfak_yazicilar) ? boot.mutfak_yazicilar : [],
      adisyon_yazici_id: Number(boot.adisyon_yazici_id) || 0,
      paket_yazici_id: Number(boot.paket_yazici_id) || 0,
      urun_yazici_map: boot.urun_yazici_map || {},
      kategori_yazici_map: boot.kategori_yazici_map || {},
      urunler: Array.isArray(boot.urunler) ? boot.urunler : [],
      kategoriler: Array.isArray(cats) ? cats : [],
    };
  }

  function mergeCatalog(data, boot) {
    if (!data) data = fromBoot(boot);
    data.yazicilar = Array.isArray(data.yazicilar) ? data.yazicilar : [];
    data.urun_yazici_map = data.urun_yazici_map || {};
    data.kategori_yazici_map = data.kategori_yazici_map || {};
    if ((!data.urunler || !data.urunler.length) && boot && boot.urunler) data.urunler = boot.urunler;
    if ((!data.kategoriler || !data.kategoriler.length) && boot) {
      data.kategoriler = boot.urun_kategorileri || boot.kategoriler || [];
    }
    if (data.can_edit == null) data.can_edit = true;
    return data;
  }

  function patchLocalBoot() {
    var d = state.data;
    if (!d || !api()) return;
    var ls = {
      adisyon_yazici_id: Number(d.adisyon_yazici_id) || 0,
      paket_yazici_id: Number(d.paket_yazici_id) || 0,
      yazicilar: d.yazicilar || [],
      urun_yazici_map: d.urun_yazici_map || {},
      kategori_yazici_map: d.kategori_yazici_map || {},
    };
    try {
      window.localStorage.setItem('gm_mutfak_yazicilar_v1', JSON.stringify(ls));
    } catch (eLs) {
      /* ignore */
    }
    var p =
      typeof api().fetchBootstrap === 'function'
        ? api().fetchBootstrap({ allowStale: true })
        : Promise.resolve(null);
    p.then(function (boot) {
      if (!boot || typeof boot !== 'object') return;
      boot.mutfak_yazicilar = ls.yazicilar;
      boot.adisyon_yazici_id = ls.adisyon_yazici_id;
      boot.paket_yazici_id = ls.paket_yazici_id;
      boot.urun_yazici_map = ls.urun_yazici_map;
      boot.kategori_yazici_map = ls.kategori_yazici_map;
      if (boot.ok == null) boot.ok = true;
      if (typeof api().rememberBootstrap === 'function') {
        api().rememberBootstrap(boot, { skipCsrf: true });
      }
    }).catch(function () {});
  }

  function loadLocalPrinters() {
    if (!(window.GmHost && typeof window.GmHost.listPrinters === 'function')) {
      return Promise.resolve([]);
    }
    return Promise.resolve(window.GmHost.listPrinters())
      .then(function (res) {
        return (res && res.printers) || [];
      })
      .catch(function () {
        return [];
      });
  }

  function loadRemote() {
    return api()
      .fetchJson(API + '?islem=liste', { timeoutMs: 12000 })
      .then(function (res) {
        if (okRes(res)) return res;
        return postYm({ islem: 'liste' }).then(function (res2) {
          return okRes(res2) ? res2 : res;
        });
      })
      .catch(function () {
        return postYm({ islem: 'liste' }).catch(function () {
          return null;
        });
      });
  }

  function load(silent) {
    var bootP =
      api() && typeof api().fetchBootstrap === 'function'
        ? api().fetchBootstrap({ allowStale: true }).catch(function () {
            return null;
          })
        : Promise.resolve(null);
    return Promise.all([loadRemote(), loadLocalPrinters(), bootP]).then(function (pair) {
      if (state.destroyed) return;
      var remote = pair[0];
      var boot = pair[2];
      state.localPrinters = pair[1] || [];
      state.data = mergeCatalog(okRes(remote) ? remote : fromBoot(boot), boot);
      if (!silent) render();
      else render();
      patchLocalBoot();
    });
  }

  function mount(el) {
    state.destroyed = false;
    state.tab = 'yazicilar';
    document.body.classList.add(BODY, 'gm-route-fullscreen');
    document.body.classList.remove('gm-route-dashboard', 'gm-pro-ayarlar-body');
    el.innerHTML = shell();
    load().catch(function () {
      var body = document.getElementById('gm-ym-body');
      if (body) {
        body.innerHTML =
          '<div class="gm-ym-empty">Yazıcı listesi alınamadı. «Yazıcı ekle» ile bu kasada tanımlayabilirsiniz.</div>' +
          '<p style="padding:12px 0"><button type="button" class="gm-ym-save" id="ym-yeni">Yazıcı ekle</button></p>' +
          '<div id="gm-ym-modal" class="gm-ym-modal" hidden></div>';
        state.data = fromBoot(null);
        var add = document.getElementById('ym-yeni');
        if (add) add.onclick = function () { openEdit(0); };
      }
    });
  }

  function unmount() {
    state.destroyed = true;
    document.body.classList.remove(BODY, 'gm-route-fullscreen');
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.yazicilar = { name: 'yazicilar', path: '/yazicilar', mount: mount, unmount: unmount };
  window.GmPages.yazicilarMutfak = {
    name: 'yazicilar-mutfak',
    path: '/yazicilar-mutfak',
    mount: mount,
    unmount: unmount,
  };
})(window);
