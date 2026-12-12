/**
 * Native gap pages — ödeme yöntemleri, rezervasyon, self servis ayar,
 * menü dilleri, sepet kampanyaları, menü popup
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
  function shell(title, back, body) {
    return (
      '<div class="gm-pro-urunler">' +
      L().chrome(title, back) +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto">' +
      body +
      '</div></div>'
    );
  }
  var BODY = 'gm-pro-urunler-body';
  function bindPage(state, loadFn) {
    return {
      mount: function (el, params, query) {
        state.destroyed = false;
        state.rootEl = el;
        state.query = query || {};
        document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
        el.innerHTML = shell(state.title || '', '#/dashboard', '<p class="font-bold text-slate-500">Yükleniyor…</p>');
        el.addEventListener('click', state.onClick);
        el.addEventListener('change', state.onChange || noop);
        el.addEventListener('submit', state.onSubmit || noop);
        if (L().tickTime) {
          L().tickTime();
          state.tick = window.setInterval(L().tickTime, 1000);
        }
        loadFn();
      },
      unmount: function () {
        state.destroyed = true;
        if (state.rootEl) {
          state.rootEl.removeEventListener('click', state.onClick);
          state.rootEl.removeEventListener('change', state.onChange || noop);
          state.rootEl.removeEventListener('submit', state.onSubmit || noop);
        }
        state.rootEl = null;
        if (state.tick) window.clearInterval(state.tick);
        document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
      },
    };
  }
  function noop() {}
  function paint(state, html) {
    if (!state.rootEl || state.destroyed) return;
    var body = state.rootEl.querySelector('.gm-pro-page-body');
    if (body) body.innerHTML = html;
    else state.rootEl.innerHTML = shell(state.title, '#/dashboard', html);
  }
  function fdFields(form) {
    var out = {};
    if (!form) return out;
    form.querySelectorAll('[name]').forEach(function (el) {
      if (!el.name) return;
      if (el.type === 'checkbox') {
        if (el.name.slice(-2) === '[]') {
          var base = el.name.slice(0, -2);
          if (!out[base]) out[base] = [];
          if (el.checked) out[base].push(el.value);
          return;
        }
        out[el.name] = el.checked ? '1' : '0';
        return;
      }
      if (el.type === 'radio') {
        if (el.checked) out[el.name] = el.value;
        return;
      }
      out[el.name] = el.value;
    });
    return out;
  }

  /* ——— ÖDEME YÖNTEMLERİ ——— */
  var oyMeta = {
    nakit: { icon: 'fa-money-bill-wave', desc: 'Fiziksel nakit ödemeleri' },
    kredi_karti: { icon: 'fa-credit-card', desc: 'POS ve kart ile tahsilat' },
  };
  var oy = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'ÖDEME YÖNTEMLERİ',
    sabit: [],
    ozel: [],
    personeller: [],
    ozet: {},
    form: null,
  };
  function oyPost(f) {
    return L().posPost('/islem/odeme-yontemleri-islem.php', f || {});
  }
  function oyFormHtml(y) {
    y = y || {};
    var pids = {};
    (y.personel_ids_arr || []).forEach(function (id) {
      pids[String(id)] = true;
    });
    var mod = y.personel_modu || 'tum';
    var pers =
      oy.personeller.length === 0
        ? '<p class="text-xs text-slate-500">Personel yok. <a href="#/kullanicilar" class="text-violet-600 font-bold">Ekleyin</a>.</p>'
        : oy.personeller
            .map(function (p) {
              return (
                '<label class="flex items-center gap-3 p-3 rounded-xl border bg-slate-50 cursor-pointer">' +
                '<input type="checkbox" name="personel_ids[]" value="' +
                esc(String(p.id)) +
                '"' +
                (pids[String(p.id)] ? ' checked' : '') +
                '> <span class="text-sm font-bold">' +
                esc(p.ad_soyad) +
                '</span></label>'
              );
            })
            .join('');
    return (
      '<button type="button" data-back class="mb-4 text-sm font-bold text-slate-500"><i class="fa-solid fa-arrow-left mr-2"></i>Liste</button>' +
      '<form id="gm-oy-form" class="space-y-4 max-w-xl">' +
      '<input type="hidden" name="id" value="' +
      esc(String(y.id || 0)) +
      '">' +
      '<section class="bg-white rounded-[28px] border p-5"><p class="text-xs font-black uppercase text-slate-400 mb-2">Ödeme yönteminin adı</p>' +
      '<input name="ad" required maxlength="120" class="w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(y.ad || '') +
      '" placeholder="Örn: Multinet"></section>' +
      '<section class="bg-white rounded-[28px] border p-5 space-y-4">' +
      '<p class="text-xs font-black uppercase text-slate-400">Genel ayarlar</p>' +
      '<label class="flex items-center justify-between gap-3"><span><strong>Nakit gibi</strong><span class="block text-[11px] text-slate-500">Para üstü hesabında kullanılır</span></span><input type="checkbox" name="nakit_mi" value="1"' +
      (Number(y.nakit_mi) === 1 ? ' checked' : '') +
      '></label>' +
      '<label class="flex items-center justify-between gap-3"><span><strong>Açıklama zorunlu</strong></span><input type="checkbox" name="aciklama_zorunlu" value="1"' +
      (Number(y.aciklama_zorunlu) === 1 ? ' checked' : '') +
      '></label>' +
      '<label class="flex items-center justify-between gap-3"><span><strong>Gelir değil</strong><span class="block text-[11px] text-slate-500">Ciroya yansımaz (indirim)</span></span><input type="checkbox" name="gelir_degil" value="1"' +
      (Number(y.gelir_degil) === 1 ? ' checked' : '') +
      '></label></section>' +
      '<section class="bg-white rounded-[28px] border p-5 space-y-3"><p class="text-xs font-black uppercase text-slate-400">Kim kullanabilir?</p>' +
      '<label class="block border-2 rounded-2xl p-4 cursor-pointer' +
      (mod === 'tum' ? ' border-violet-500 bg-violet-50' : ' border-slate-200') +
      '"><input type="radio" name="personel_modu" value="tum"' +
      (mod === 'tum' ? ' checked' : '') +
      '> <strong>Tüm çalışanlar</strong></label>' +
      '<label class="block border-2 rounded-2xl p-4 cursor-pointer' +
      (mod === 'secili' ? ' border-violet-500 bg-violet-50' : ' border-slate-200') +
      '"><input type="radio" name="personel_modu" value="secili"' +
      (mod === 'secili' ? ' checked' : '') +
      '> <strong>Seçili çalışanlar</strong></label>' +
      '<div id="gm-oy-pers" class="' +
      (mod === 'secili' ? '' : 'hidden') +
      ' space-y-2 max-h-48 overflow-y-auto">' +
      pers +
      '</div></section>' +
      '<button type="submit" class="w-full py-4 rounded-2xl bg-orange-500 text-white font-black">Kaydet</button></form>'
    );
  }
  function oyListHtml() {
    var o = oy.ozet || {};
    var sabit = (oy.sabit || [])
      .map(function (y) {
        var meta = oyMeta[y.kod] || { icon: 'fa-wallet', desc: 'Sabit ödeme yöntemi' };
        var on = Number(y.aktif) === 1;
        return (
          '<div class="bg-white rounded-2xl border p-4 flex items-center gap-4">' +
          '<span class="w-12 h-12 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center"><i class="fa-solid ' +
          meta.icon +
          '"></i></span><div class="flex-1 min-w-0"><p class="font-extrabold">' +
          esc(y.ad) +
          '</p><p class="text-[11px] text-slate-500">' +
          esc(meta.desc) +
          '</p></div>' +
          '<label class="text-xs font-bold">' +
          (on ? 'Açık' : 'Kapalı') +
          ' <input type="checkbox" data-toggle="' +
          esc(String(y.id)) +
          '"' +
          (on ? ' checked' : '') +
          (y.kapatilamaz ? ' disabled' : '') +
          '></label></div>'
        );
      })
      .join('');
    var ozel =
      (oy.ozel || []).length === 0
        ? '<div class="bg-white rounded-[28px] border border-dashed p-10 text-center"><p class="font-black">Henüz özel yöntem yok</p><button type="button" data-yeni class="mt-4 px-5 py-3 rounded-2xl bg-orange-500 text-white font-black text-sm">İlk yöntemi oluştur</button></div>'
        : (oy.ozel || [])
            .map(function (y) {
              var on = Number(y.aktif) === 1;
              var badges = [];
              if (Number(y.nakit_mi) === 1) badges.push('Nakit gibi');
              if (Number(y.aciklama_zorunlu) === 1) badges.push('Açıklama zorunlu');
              if (Number(y.gelir_degil) === 1) badges.push('Gelir değil');
              return (
                '<div class="flex items-center gap-3 p-4 border-b last:border-0">' +
                '<div class="flex-1 min-w-0"><p class="font-extrabold text-sm">' +
                esc(y.ad) +
                (on ? '' : ' <span class="text-[10px] text-slate-400">Kapalı</span>') +
                '</p><p class="text-[10px] text-slate-400">' +
                esc(badges.join(' · ') || 'Standart') +
                ' · ' +
                (y.personel_modu === 'secili' ? 'Seçili personel' : 'Tüm çalışanlar') +
                '</p></div>' +
                '<input type="checkbox" data-toggle="' +
                esc(String(y.id)) +
                '"' +
                (on ? ' checked' : '') +
                '>' +
                '<button type="button" data-edit="' +
                esc(String(y.id)) +
                '" class="w-9 h-9 rounded-xl border"><i class="fa-solid fa-pen text-xs"></i></button>' +
                '<button type="button" data-sil="' +
                esc(String(y.id)) +
                '" class="w-9 h-9 rounded-xl border text-rose-500"><i class="fa-solid fa-trash text-xs"></i></button></div>'
              );
            })
            .join('');
    return (
      '<div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6"><div><h1 class="text-2xl font-black">Ödeme Yöntemleri</h1><p class="text-sm text-slate-500 mt-1">Masa ve adisyonda görünen tahsilat seçenekleri. Nakit ve kart sabittir.</p></div>' +
      '<button type="button" data-yeni class="px-5 py-3 rounded-2xl bg-slate-900 text-white font-bold text-sm">+ Yeni yöntem</button></div>' +
      '<div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">' +
      '<div class="bg-white rounded-2xl border p-4"><p class="text-[10px] font-black uppercase text-slate-400">Aktif</p><p class="text-2xl font-black">' +
      (o.aktif || 0) +
      ' <span class="text-sm text-slate-400">/ ' +
      (o.toplam || 0) +
      '</span></p></div>' +
      '<div class="bg-white rounded-2xl border p-4"><p class="text-[10px] font-black uppercase text-slate-400">Özel</p><p class="text-2xl font-black">' +
      (o.ozel || 0) +
      '</p></div>' +
      '<div class="bg-orange-500 text-white rounded-2xl p-4"><p class="text-[10px] font-black uppercase opacity-80">Parçalı</p><p class="text-lg font-black">' +
      (o.parcali ? 'Açık' : 'Kapalı') +
      '</p></div></div>' +
      '<h3 class="text-sm font-black uppercase mb-3">Sabit yöntemler</h3><div class="space-y-3 mb-8">' +
      sabit +
      '</div><h3 class="text-sm font-black uppercase mb-3">Özel yöntemler</h3>' +
      '<div class="bg-white rounded-[28px] border overflow-hidden">' +
      ozel +
      '</div>'
    );
  }
  function oyPaint() {
    paint(oy, oy.form ? oyFormHtml(oy.form) : oyListHtml());
  }
  function oyLoad() {
    oyPost({ islem: 'liste' }).then(function (d) {
      if (oy.destroyed) return;
      if (!d || !d.ok) {
        paint(oy, '<p class="text-rose-600 font-bold">' + esc((d && d.mesaj) || 'Yüklenemedi') + '</p>');
        return;
      }
      oy.sabit = d.sabit || [];
      oy.ozel = d.ozel || [];
      oy.personeller = d.personeller || [];
      oy.ozet = d.ozet || {};
      var qid = Number((oy.query && oy.query.id) || 0);
      if (qid && !oy.form) {
        oy.form = (oy.ozel || []).find(function (x) {
          return Number(x.id) === qid;
        }) || { id: qid };
      }
      oyPaint();
    });
  }
  oy.onChange = function (e) {
    var tgl = e.target.closest('[data-toggle]');
    if (tgl && e.target === tgl) {
      oyPost({ islem: 'toggle', yontem_id: tgl.getAttribute('data-toggle'), aktif: tgl.checked ? '1' : '0' }).then(
        function (r) {
          if (!r || !r.ok) {
            toast((r && r.mesaj) || 'Güncellenemedi', 'error');
            tgl.checked = !tgl.checked;
          }
          oyLoad();
        }
      );
    }
    if (e.target.name === 'personel_modu') {
      var wrap = document.getElementById('gm-oy-pers');
      if (wrap) wrap.classList.toggle('hidden', e.target.value !== 'secili');
    }
  };
  oy.onClick = function (e) {
    if (e.target.closest('[data-back]')) {
      oy.form = null;
      oy.query = {};
      oyPaint();
      return;
    }
    if (e.target.closest('[data-yeni]')) {
      oy.form = { id: 0, personel_modu: 'tum', personel_ids_arr: [] };
      oyPaint();
      return;
    }
    var ed = e.target.closest('[data-edit]');
    if (ed) {
      var id = Number(ed.getAttribute('data-edit'));
      oy.form =
        (oy.ozel || []).find(function (x) {
          return Number(x.id) === id;
        }) || { id: id };
      oyPaint();
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil && window.confirm('Bu ödeme yöntemini silmek istediğinize emin misiniz?')) {
      oyPost({ islem: 'sil', id: sil.getAttribute('data-sil') }).then(function (r) {
        toast((r && r.mesaj) || (r && r.ok ? 'Silindi' : 'Silinemedi'), r && r.ok ? 'success' : 'error');
        oyLoad();
      });
    }
  };
  oy.onSubmit = function (e) {
    var form = e.target.closest('#gm-oy-form');
    if (!form) return;
    e.preventDefault();
    var f = fdFields(form);
    f.islem = 'kaydet';
    f.yontem_id = f.id;
    oyPost(f).then(function (r) {
      if (r && r.ok) {
        toast(r.mesaj || 'Kaydedildi', 'success');
        oy.form = null;
        oyLoad();
      } else toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
    });
  };
  var oyLife = bindPage(oy, oyLoad);

  /* ——— REZERVASYON ——— */
  var rz = { destroyed: false, rootEl: null, tick: null, title: 'REZERVASYON AYARLARI', ayar: {} };
  function rzPost(f) {
    return L().posPost('/islem/rezervasyon-ayar-islem.php', f || {});
  }
  function rzPaint() {
    var a = rz.ayar || {};
    var on = Number(a.rezervasyon_aktif) === 1;
    var menu = Number(a.rezervasyon_menu_aktif) === 1;
    var kart = Number(a.kartli_odeme_aktif) === 1;
    var simdi = Number(a.rezervasyon_menu_simdi_kart_aktif) === 1;
    paint(
      rz,
      '<h1 class="text-2xl font-black mb-1">Rezervasyon Ayarları</h1><p class="text-sm text-slate-500 mb-6">Panel ve menü rezervasyonlarını ayrı ayrı yönetin.</p>' +
        '<div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">' +
        '<div class="bg-white rounded-[28px] border p-5"><p class="text-xs font-black uppercase text-slate-400">Sistem</p><p class="text-2xl font-black">' +
        (on ? 'Aktif' : 'Kapalı') +
        '</p></div>' +
        '<div class="bg-white rounded-[28px] border p-5"><p class="text-xs font-black uppercase text-slate-400">Menü rezervasyonu</p><p class="text-2xl font-black">' +
        (on && menu ? 'Açık' : 'Kapalı') +
        '</p></div>' +
        '<div class="bg-orange-600 text-white rounded-[28px] p-5"><p class="text-xs font-black uppercase opacity-80">Şimdi sipariş + ödeme</p><p class="text-2xl font-black">' +
        (on && menu && simdi && kart ? 'Açık' : 'Kapalı') +
        '</p></div></div>' +
        '<form id="gm-rz-form" class="bg-white rounded-[32px] border p-6 max-w-lg space-y-4">' +
        '<label class="flex items-center justify-between gap-3 p-4 bg-slate-50 rounded-2xl"><span><strong>Rezervasyon sistemi</strong><span class="block text-[11px] text-slate-500">Kapalıyken panelden de rezerve edilemez</span></span><input type="checkbox" name="rezervasyon_aktif" id="gm-rz-on" value="1"' +
        (on ? ' checked' : '') +
        '></label>' +
        '<label class="flex items-center justify-between gap-3 p-4 rounded-2xl border"><span><strong>Menüden rezervasyon</strong><span class="block text-[11px] text-slate-500">Müşteri QR menüden ayırtır</span></span><input type="checkbox" name="rezervasyon_menu_aktif" id="gm-rz-menu" value="1"' +
        (menu ? ' checked' : '') +
        (on ? '' : ' disabled') +
        '></label>' +
        '<label class="flex items-center justify-between gap-3 p-4 rounded-2xl border"><span><strong>Şimdi sipariş ver (kart)</strong><span class="block text-[11px] text-slate-500">' +
        (kart ? 'Menüde ödemeli rezervasyon' : 'Kartlı ödeme işletme ayarlarında kapalı') +
        '</span></span><input type="checkbox" name="rezervasyon_menu_simdi_kart_aktif" id="gm-rz-simdi" value="1"' +
        (simdi ? ' checked' : '') +
        (on && menu && kart ? '' : ' disabled') +
        '></label>' +
        '<button type="submit" class="w-full py-4 rounded-2xl bg-orange-500 text-white font-black uppercase">Ayarları kaydet</button></form>' +
        '<ul class="mt-6 text-sm text-slate-600 space-y-2 max-w-2xl"><li>Sadece panel: menüyü kapatırsanız müşteri uzaktan ayırtamaz; siz <a href="#/masalar" class="text-orange-600 font-bold">Masalar</a> üzerinden rezerve edersiniz.</li><li>Sistem kapalı: panel dahil tüm rezervasyon kapanır. Kayıtlar silinmez.</li></ul>'
    );
  }
  function rzSync() {
    var master = document.getElementById('gm-rz-on');
    var menu = document.getElementById('gm-rz-menu');
    var simdi = document.getElementById('gm-rz-simdi');
    var kart = Number((rz.ayar || {}).kartli_odeme_aktif) === 1;
    var on = master && master.checked;
    if (menu) {
      menu.disabled = !on;
      if (!on) menu.checked = false;
    }
    var menuOn = on && menu && menu.checked;
    if (simdi) {
      simdi.disabled = !menuOn || !kart;
      if (!menuOn || !kart) simdi.checked = false;
    }
  }
  rz.onChange = function (e) {
    if (e.target.id === 'gm-rz-on' || e.target.id === 'gm-rz-menu') rzSync();
  };
  rz.onClick = noop;
  rz.onSubmit = function (e) {
    var form = e.target.closest('#gm-rz-form');
    if (!form) return;
    e.preventDefault();
    var f = fdFields(form);
    f.islem = 'kaydet';
    rzPost(f).then(function (r) {
      if (r && r.ok) {
        toast(r.mesaj || 'Kaydedildi', 'success');
        rzLoad();
      } else toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
    });
  };
  function rzLoad() {
    rzPost({ islem: 'liste' }).then(function (d) {
      if (rz.destroyed) return;
      rz.ayar = (d && d.ayar) || {};
      rzPaint();
      rzSync();
    });
  }
  var rzLife = bindPage(rz, rzLoad);

  /* ——— SELF SERVİS AYAR ——— */
  var ss = { destroyed: false, rootEl: null, tick: null, title: 'SELF SERVİS AYARI', data: {} };
  function ssPost(f) {
    return L().posPost('/islem/self-servis-ayar-islem.php', f || {});
  }
  function ssPaint() {
    var d = ss.data || {};
    var opts = (d.masalar || [])
      .map(function (m) {
        return (
          '<option value="' +
          esc(String(m.id)) +
          '"' +
          (Number(d.self_servis_masa_id) === Number(m.id) ? ' selected' : '') +
          '>' +
          esc(m.masa_adi) +
          '</option>'
        );
      })
      .join('');
    var warn = !d.kolon_var
      ? '<div class="p-4 rounded-xl bg-amber-50 text-amber-900 text-sm font-bold mb-4">Veritabanında kasa masası sütunu yok.</div>'
      : '';
    var extra = d.kolon_isim_sira
      ? '<div class="rounded-xl border bg-slate-50 p-4 space-y-3"><p class="text-[10px] font-black uppercase text-slate-400">Kasa masasında</p>' +
        '<label class="flex items-start gap-3 text-sm"><input type="checkbox" name="self_servis_isim_aktif" value="1"' +
        (Number(d.self_servis_isim_aktif) === 1 ? ' checked' : '') +
        '> <span><strong>Müşteri adı</strong> ödeme alınmadan sorulsun; mutfak fişinde görünsün.</span></label>' +
        '<label class="flex items-start gap-3 text-sm"><input type="checkbox" name="self_servis_sira_aktif" value="1"' +
        (Number(d.self_servis_sira_aktif) === 1 ? ' checked' : '') +
        '> <span><strong>Sıra numarası</strong> ödeme alındığında verilsin.</span></label></div>'
      : '';
    var go =
      d.kolon_var && Number(d.self_servis_masa_id) > 0
        ? '<a href="#/masa/' +
          esc(String(d.self_servis_masa_id)) +
          '" class="inline-flex mt-4 font-bold text-indigo-600">Adisyona git →</a>'
        : '';
    paint(
      ss,
      '<h1 class="text-2xl font-black mb-1">Self servis (kasa)</h1><p class="text-sm text-slate-500 mb-6">Kasa masası ve ödeme öncesi seçenekler. Ana menüdeki Self servis kartı bu masayı açar.</p>' +
        warn +
        '<form id="gm-ss-form" class="bg-white rounded-[32px] border p-6 max-w-lg space-y-5">' +
        '<label class="block text-[10px] font-black uppercase text-slate-400">Kasa self servis masası<select name="self_servis_masa_id" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold"' +
        (d.kolon_var ? '' : ' disabled') +
        '><option value="0">— Kapalı —</option>' +
        opts +
        '</select></label>' +
        extra +
        '<button type="submit" class="w-full py-4 rounded-2xl bg-slate-900 text-white font-black uppercase"' +
        (d.kolon_var ? '' : ' disabled') +
        '>Kaydet</button></form>' +
        go
    );
  }
  ss.onClick = noop;
  ss.onChange = noop;
  ss.onSubmit = function (e) {
    var form = e.target.closest('#gm-ss-form');
    if (!form) return;
    e.preventDefault();
    var f = fdFields(form);
    f.islem = 'kaydet';
    ssPost(f).then(function (r) {
      if (r && r.ok) {
        toast(r.mesaj || 'Kaydedildi', 'success');
        ssLoad();
      } else toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
    });
  };
  function ssLoad() {
    ssPost({ islem: 'liste' }).then(function (d) {
      if (ss.destroyed) return;
      ss.data = d && d.ok ? d : {};
      ssPaint();
    });
  }
  var ssLife = bindPage(ss, ssLoad);

  /* ——— MENÜ DİLLERİ ——— */
  var md = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'MENÜ DİLLERİ',
    diller: [],
    eklenebilir: [],
    ozet: {},
    edit: null,
    cevir: '',
  };
  function mdPost(f, ms) {
    return L().posPost('/islem/menu-dil-islem.php', f || {}, ms);
  }
  function mdPaint() {
    if (!md.dataOk && md.modul === false) {
      paint(md, '<p class="font-bold text-slate-600">Çoklu dil modülü kapalı. <a href="#/moduller" class="text-indigo-600">Modüller</a></p>');
      return;
    }
    var o = md.ozet || {};
    var list = (md.diller || [])
      .map(function (d) {
        var on = Number(d.aktif) === 1;
        return (
          '<article class="bg-white rounded-2xl border p-4 flex flex-wrap items-center gap-3">' +
          '<span class="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black text-xs">' +
          esc(String(d.dil_kodu || '').slice(0, 2).toUpperCase()) +
          '</span><div class="flex-1 min-w-0"><p class="font-black">' +
          esc(d.dil_etiket) +
          '</p><p class="text-[11px] text-slate-400">' +
          esc(d.dil_kodu) +
          ' · ' +
          (d.yon === 'rtl' ? 'RTL' : 'LTR') +
          (on ? '' : ' · kapalı') +
          '</p></div>' +
          '<button type="button" data-edit="' +
          esc(String(d.id)) +
          '" class="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100">Düzenle</button>' +
          '<button type="button" data-cevir="' +
          esc(String(d.id)) +
          '" class="px-3 py-2 rounded-xl text-xs font-bold border">Yeniden çevir</button>' +
          '<button type="button" data-sil="' +
          esc(String(d.id)) +
          '" class="px-3 py-2 rounded-xl text-xs font-bold text-rose-600">Sil</button></article>'
        );
      })
      .join('');
    var addOpts = (md.eklenebilir || [])
      .map(function (d) {
        return '<option value="' + esc(d.kod) + '">' + esc(d.etiket) + ' (' + esc(d.kod) + ')</option>';
      })
      .join('');
    var editHtml = '';
    if (md.edit) {
      var e = md.edit;
      editHtml =
        '<form id="gm-md-edit" class="bg-indigo-50 border border-indigo-100 rounded-[28px] p-5 mb-6 max-w-lg">' +
        '<input type="hidden" name="id" value="' +
        esc(String(e.id)) +
        '"><p class="font-black mb-3">' +
        esc(e.dil_etiket) +
        '</p>' +
        '<label class="block text-xs font-black uppercase text-slate-400 mb-3">Yön<select name="yon" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold"><option value="ltr"' +
        (e.yon !== 'rtl' ? ' selected' : '') +
        '>LTR</option><option value="rtl"' +
        (e.yon === 'rtl' ? ' selected' : '') +
        '>RTL</option></select></label>' +
        '<label class="block text-xs font-black uppercase text-slate-400 mb-3">Sıra<input name="sira" type="number" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
        esc(String(e.sira || 0)) +
        '"></label>' +
        '<label class="flex items-center gap-2 font-bold text-sm mb-4"><input type="checkbox" name="aktif" value="1"' +
        (Number(e.aktif) !== 0 ? ' checked' : '') +
        '> Aktif</label>' +
        '<div class="flex gap-2"><button type="submit" class="flex-1 py-3 rounded-2xl bg-indigo-600 text-white font-black">Kaydet</button>' +
        '<button type="button" data-edit-kapat class="px-4 py-3 rounded-2xl border font-bold">Kapat</button></div></form>';
    }
    paint(
      md,
      '<h1 class="text-2xl font-black mb-1">Menü Dilleri</h1><p class="text-sm text-slate-500 mb-6">QR menü çevirileri. Dil eklenince Google ile parça parça çevrilir.</p>' +
        '<div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">' +
        ['Toplam|' + (o.toplam || 0), 'Aktif|' + (o.aktif || 0), 'Çeviri|' + (o.ceviri || 0), 'RTL|' + (o.rtl || 0)]
          .map(function (x) {
            var p = x.split('|');
            return '<div class="bg-white rounded-2xl border p-4"><p class="text-[10px] font-black uppercase text-slate-400">' + p[0] + '</p><p class="text-2xl font-black">' + p[1] + '</p></div>';
          })
          .join('') +
        '</div>' +
        editHtml +
        '<form id="gm-md-ekle" class="bg-white rounded-[28px] border p-5 mb-6 max-w-lg flex flex-col sm:flex-row gap-3">' +
        '<select name="dil_sec" class="flex-1 px-4 py-3 rounded-2xl border font-semibold"' +
        (addOpts ? '' : ' disabled') +
        '>' +
        (addOpts || '<option>Eklenecek dil kalmadı</option>') +
        '</select><button type="submit" class="px-5 py-3 rounded-2xl bg-indigo-600 text-white font-black"' +
        (addOpts ? '' : ' disabled') +
        '>Dil ekle</button></form>' +
        '<div class="space-y-3">' +
        (list || '<p class="text-slate-400 font-bold">Henüz dil yok</p>') +
        '</div>' +
        (md.cevir
          ? '<div class="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-6"><div class="bg-white rounded-[28px] p-8 text-center max-w-sm"><div class="w-12 h-12 mx-auto mb-4 rounded-full border-4 border-indigo-100 border-t-indigo-600 animate-spin"></div><p class="font-black">Menü çevriliyor</p><p class="text-sm text-slate-500 mt-2" id="gm-md-cevir-sub">' +
            esc(md.cevir) +
            '</p></div></div>'
          : '')
    );
  }
  function mdRunCevir(dilId) {
    md.cevir = 'Küçük gruplar halinde çeviriliyor…';
    mdPaint();
    var offset = 0;
    function step() {
      if (md.destroyed) return;
      L()
        .posPost('/islem/menu-dil-ceviri-batch.php', { dil_id: dilId, offset: offset, limit: 10 }, 90000)
        .then(function (data) {
          if (!data || !data.ok) {
            md.cevir = '';
            toast((data && data.message) || 'Çeviri hatası', 'error');
            mdPaint();
            return;
          }
          offset = parseInt(data.offset, 10) || offset;
          md.cevir = data.message || 'İşleniyor… ' + offset + '/' + (data.toplam || '');
          mdPaint();
          if (data.bitti) {
            md.cevir = '';
            toast('Çeviri tamamlandı', 'success');
            mdLoad();
            return;
          }
          window.setTimeout(step, 450);
        })
        .catch(function () {
          md.cevir = '';
          toast('Çeviri bağlantı hatası', 'error');
          mdPaint();
        });
    }
    step();
  }
  md.onClick = function (e) {
    if (e.target.closest('[data-edit-kapat]')) {
      md.edit = null;
      mdPaint();
      return;
    }
    var ed = e.target.closest('[data-edit]');
    if (ed) {
      var id = Number(ed.getAttribute('data-edit'));
      md.edit = (md.diller || []).find(function (x) {
        return Number(x.id) === id;
      }) || { id: id };
      mdPaint();
      return;
    }
    var cv = e.target.closest('[data-cevir]');
    if (cv) {
      mdRunCevir(cv.getAttribute('data-cevir'));
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil && window.confirm('Dil ve tüm çevirileri silinsin mi?')) {
      mdPost({ islem: 'sil', id: sil.getAttribute('data-sil') }).then(function () {
        toast('Silindi', 'success');
        md.edit = null;
        mdLoad();
      });
    }
  };
  md.onChange = noop;
  md.onSubmit = function (e) {
    var edit = e.target.closest('#gm-md-edit');
    var ekle = e.target.closest('#gm-md-ekle');
    if (!edit && !ekle) return;
    e.preventDefault();
    if (edit) {
      var f = fdFields(edit);
      f.islem = 'guncelle';
      mdPost(f).then(function (r) {
        toast((r && r.mesaj) || (r && r.ok ? 'Kaydedildi' : 'Hata'), r && r.ok ? 'success' : 'error');
        if (r && r.ok) {
          md.edit = null;
          mdLoad();
        }
      });
      return;
    }
    var ef = fdFields(ekle);
    ef.islem = 'ekle';
    mdPost(ef).then(function (r) {
      if (r && r.ok) {
        toast(r.mesaj || 'Eklendi', 'success');
        mdLoad();
        if (r.cevir && r.id) mdRunCevir(r.id);
      } else toast((r && r.mesaj) || 'Eklenemedi', 'error');
    });
  };
  function mdLoad() {
    mdPost({ islem: 'liste' }).then(function (d) {
      if (md.destroyed) return;
      md.dataOk = !!(d && d.ok);
      md.modul = d && d.modul_aktif !== false;
      md.diller = (d && d.diller) || [];
      md.eklenebilir = (d && d.eklenebilir) || [];
      md.ozet = (d && d.ozet) || {};
      mdPaint();
    });
  }
  var mdLife = bindPage(md, mdLoad);

  /* ——— SEPET KAMPANYALARI ——— */
  var skTip = {
    hediye: 'Hediye ürün',
    indirim_yuzde: 'Yüzde indirim',
    x_al_y_ode: 'X al Y öde',
  };
  var sk = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'SEPET KAMPANYALARI',
    rows: [],
    urunler: [],
    ozet: {},
    form: null,
  };
  function skPost(f) {
    return L().posPost('/islem/sepet-kampanya-islem.php', f || {});
  }
  function skUrunOpts(sel, empty) {
    return (
      '<option value="">' +
      esc(empty || 'Seçin') +
      '</option>' +
      (sk.urunler || [])
        .map(function (u) {
          return (
            '<option value="' +
            esc(String(u.id)) +
            '"' +
            (Number(sel) === Number(u.id) ? ' selected' : '') +
            '>' +
            esc(u.urun_adi) +
            '</option>'
          );
        })
        .join('')
    );
  }
  function skFormHtml(k) {
    k = k || {};
    var tip = k.tip || 'hediye';
    return (
      '<button type="button" data-back class="mb-4 text-sm font-bold text-slate-500"><i class="fa-solid fa-arrow-left mr-2"></i>Liste</button>' +
      '<form id="gm-sk-form" class="bg-white rounded-[32px] border p-6 space-y-4 max-w-xl">' +
      '<input type="hidden" name="id" value="' +
      esc(String(k.id || 0)) +
      '">' +
      '<label class="block text-xs font-black uppercase text-slate-400">Kampanya adı<input name="ad" required class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(k.ad || '') +
      '"></label>' +
      '<label class="block text-xs font-black uppercase text-slate-400">Tip<select name="tip" id="gm-sk-tip" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
      Object.keys(skTip)
        .map(function (t) {
          return '<option value="' + t + '"' + (tip === t ? ' selected' : '') + '>' + skTip[t] + '</option>';
        })
        .join('') +
      '</select></label>' +
      '<label class="block text-xs font-black uppercase text-slate-400">Tetik ürün<select name="tetik_urun_id" required class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
      skUrunOpts(k.tetik_urun_id) +
      '</select></label>' +
      '<label class="block text-xs font-black uppercase text-slate-400">Min. adet<input name="tetik_min_adet" type="number" min="1" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(k.tetik_min_adet || 1)) +
      '"></label>' +
      '<div data-tip="hediye" class="' +
      (tip === 'hediye' ? '' : 'hidden') +
      ' space-y-3"><label class="block text-xs font-black uppercase text-slate-400">Hediye ürün<select name="odul_urun_id" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
      skUrunOpts(k.odul_urun_id) +
      '</select></label><label class="block text-xs font-black uppercase text-slate-400">Hediye adet<input name="odul_adet" type="number" min="1" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(k.odul_adet || 1)) +
      '"></label></div>' +
      '<div data-tip="indirim_yuzde" class="' +
      (tip === 'indirim_yuzde' ? '' : 'hidden') +
      ' space-y-3"><label class="block text-xs font-black uppercase text-slate-400">İndirim %<input name="indirim_yuzde" type="number" min="1" max="100" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(k.indirim_yuzde || '')) +
      '"></label><label class="block text-xs font-black uppercase text-slate-400">Hedef ürün (opsiyonel)<select name="hedef_urun_id" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
      skUrunOpts(k.hedef_urun_id, 'Tetik ürün') +
      '</select></label></div>' +
      '<div data-tip="x_al_y_ode" class="' +
      (tip === 'x_al_y_ode' ? '' : 'hidden') +
      ' grid grid-cols-2 gap-3"><label class="block text-xs font-black uppercase text-slate-400">Al<input name="al_adet" type="number" min="2" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(k.al_adet || '')) +
      '"></label><label class="block text-xs font-black uppercase text-slate-400">Öde<input name="ode_adet" type="number" min="1" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(k.ode_adet || '')) +
      '"></label></div>' +
      '<div class="grid grid-cols-2 gap-3"><label class="block text-xs font-black uppercase text-slate-400">Min. sepet<input name="minimum_sepet" type="number" step="0.01" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(k.minimum_sepet || 0)) +
      '"></label><label class="block text-xs font-black uppercase text-slate-400">Limit (0=sınırsız)<input name="kullanim_limiti" type="number" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(k.kullanim_limiti || 0)) +
      '"></label></div>' +
      '<div class="grid grid-cols-2 gap-3"><label class="block text-xs font-black uppercase text-slate-400">Başlangıç<input name="baslangic_tarihi" type="date" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(k.baslangic_tarihi || '').slice(0, 10)) +
      '"></label><label class="block text-xs font-black uppercase text-slate-400">Bitiş<input name="bitis_tarihi" type="date" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(k.bitis_tarihi || '').slice(0, 10)) +
      '"></label></div>' +
      '<label class="flex items-center gap-2 font-bold text-sm"><input type="checkbox" name="durum" value="1"' +
      (Number(k.durum) !== 0 ? ' checked' : '') +
      '> Aktif</label>' +
      '<label class="block text-xs font-black uppercase text-slate-400">Sıra<input name="sira" type="number" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
      esc(String(k.sira || 0)) +
      '"></label>' +
      '<button type="submit" class="w-full py-4 rounded-2xl bg-pink-600 text-white font-black uppercase">Kaydet</button></form>'
    );
  }
  function skAciklama(k) {
    var tip = k.tip || '';
    var tetik = k.tetik_urun_adi || 'Ürün';
    if (tip === 'hediye') return tetik + ' alınca ' + (k.odul_urun_adi || 'ürün') + ' hediye';
    if (tip === 'indirim_yuzde') return tetik + ' için %' + Math.round(Number(k.indirim_yuzde) || 0) + ' indirim';
    if (tip === 'x_al_y_ode') return tetik + ' — ' + (k.al_adet || 0) + ' al ' + (k.ode_adet || 0) + ' öde';
    return '';
  }
  function skListHtml() {
    var o = sk.ozet || {};
    var cards = (sk.rows || [])
      .map(function (k) {
        var st = k.panel_durum || {};
        return (
          '<article class="bg-white rounded-2xl border p-4 flex flex-wrap items-center gap-3">' +
          '<div class="flex-1 min-w-0"><p class="font-black">' +
          esc(k.ad) +
          '</p><p class="text-xs text-slate-500">' +
          esc(skTip[k.tip] || k.tip) +
          ' · ' +
          esc(skAciklama(k)) +
          '</p></div><span class="text-[10px] font-black px-2 py-1 rounded-lg bg-slate-100">' +
          esc(st.etiket || '') +
          '</span>' +
          '<button type="button" data-edit="' +
          esc(String(k.id)) +
          '" class="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100">Düzenle</button>' +
          '<button type="button" data-sil="' +
          esc(String(k.id)) +
          '" class="px-3 py-2 rounded-xl text-xs font-bold text-rose-600">Sil</button></article>'
        );
      })
      .join('');
    return (
      '<div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6"><div><h1 class="text-2xl font-black">Sepet Kampanyaları</h1><p class="text-sm text-slate-500 mt-1">Hediye, yüzde indirim, X al Y öde.</p></div>' +
      '<button type="button" data-yeni class="px-5 py-3 rounded-2xl bg-pink-600 text-white font-bold text-sm">+ Yeni kampanya</button></div>' +
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">' +
      ['Aktif|' + (o.aktif || 0), 'Bekleyen|' + (o.bekleyen || 0), 'Kapalı|' + (o.kapali || 0), 'Kullanım|' + (o.kullanim || 0)]
        .map(function (x) {
          var p = x.split('|');
          return '<div class="bg-white rounded-2xl border p-4"><p class="text-[10px] font-black uppercase text-slate-400">' + p[0] + '</p><p class="text-2xl font-black">' + p[1] + '</p></div>';
        })
        .join('') +
      '</div><div class="space-y-3">' +
      (cards || '<div class="bg-white rounded-3xl border border-dashed p-12 text-center text-slate-400 font-bold">Kampanya yok</div>') +
      '</div>'
    );
  }
  function skPaint() {
    paint(sk, sk.form ? skFormHtml(sk.form) : skListHtml());
  }
  function skLoad() {
    skPost({ islem: 'liste' }).then(function (d) {
      if (sk.destroyed) return;
      sk.rows = (d && d.kampanyalar) || [];
      sk.urunler = (d && d.urunler) || [];
      sk.ozet = (d && d.ozet) || {};
      skPaint();
    });
  }
  sk.onChange = function (e) {
    if (e.target.id === 'gm-sk-tip') {
      var tip = e.target.value;
      document.querySelectorAll('[data-tip]').forEach(function (p) {
        p.classList.toggle('hidden', p.getAttribute('data-tip') !== tip);
      });
    }
  };
  sk.onClick = function (e) {
    if (e.target.closest('[data-back]')) {
      sk.form = null;
      skPaint();
      return;
    }
    if (e.target.closest('[data-yeni]')) {
      sk.form = { id: 0, tip: 'hediye', durum: 1, tetik_min_adet: 1, odul_adet: 1 };
      skPaint();
      return;
    }
    var ed = e.target.closest('[data-edit]');
    if (ed) {
      var id = Number(ed.getAttribute('data-edit'));
      sk.form =
        (sk.rows || []).find(function (x) {
          return Number(x.id) === id;
        }) || { id: id };
      skPaint();
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil && window.confirm('Kampanya silinsin mi?')) {
      skPost({ islem: 'sil', id: sil.getAttribute('data-sil') }).then(function () {
        toast('Silindi', 'success');
        skLoad();
      });
    }
  };
  sk.onSubmit = function (e) {
    var form = e.target.closest('#gm-sk-form');
    if (!form) return;
    e.preventDefault();
    var f = fdFields(form);
    f.islem = 'kaydet';
    skPost(f).then(function (r) {
      if (r && r.ok) {
        toast(r.mesaj || 'Kaydedildi', 'success');
        sk.form = null;
        skLoad();
      } else toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
    });
  };
  var skLife = bindPage(sk, skLoad);

  /* ——— MENÜ POPUP ——— */
  var mp = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'MENÜ POPUP',
    popup: {},
    pendingFile: null,
    previewUrl: '',
    silGorsel: false,
  };
  function mpPost(f) {
    return L().posPost('/islem/menu-popup-islem.php', f || {}, 30000);
  }
  function mpImg(p) {
    var u = String((p && p.gorsel_url) || '').trim();
    if (!u) return '';
    var api = window.GmLocalApi;
    return api && api.mediaUrl ? api.mediaUrl(u) || u : u;
  }
  function mpPaint() {
    var p = mp.popup || {};
    var src = mp.previewUrl || (!mp.silGorsel ? mpImg(p) : '');
    var mode = p.gosterim_modu || 'her_oturum';
    var modes = [
      ['her_oturum', 'Her oturumda bir kez', 'Sekme kapanana kadar tekrar göstermez'],
      ['bir_kez', 'Cihazda yalnızca bir kez', 'Bir kez kapatırsa bir daha çıkmaz'],
      ['her_giris', 'Her menü girişinde', 'Her ziyarette yeniden açılır'],
    ];
    paint(
      mp,
      '<h1 class="text-2xl font-black mb-1">Menü Popup</h1><p class="text-sm text-slate-500 mb-6">QR menü açılışında gösterilen duyuru / kampanya.</p>' +
        '<form id="gm-mp-form" class="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl">' +
        '<div class="space-y-4"><label class="flex items-center justify-between bg-white rounded-2xl border p-4 font-bold"><span>Aktif</span><input type="checkbox" name="aktif" value="1"' +
        (Number(p.aktif) === 1 ? ' checked' : '') +
        '></label>' +
        '<label class="cursor-pointer block bg-white rounded-[28px] border p-4"><div id="gm-mp-prev" class="aspect-[4/5] rounded-2xl bg-slate-100 overflow-hidden flex items-center justify-center text-slate-400">' +
        (src ? '<img src="' + esc(src) + '" class="w-full h-full object-cover" alt="">' : '<i class="fa-solid fa-image text-3xl"></i>') +
        '</div><input id="gm-mp-file" type="file" accept="image/jpeg,image/png,image/webp" class="hidden"></label>' +
        (src ? '<button type="button" data-gorsel-sil class="text-sm font-bold text-rose-600">Görseli kaldır</button>' : '') +
        '<label class="block text-xs font-black uppercase text-slate-400">Başlık<input name="baslik" maxlength="255" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
        esc(p.baslik || '') +
        '"></label>' +
        '<label class="block text-xs font-black uppercase text-slate-400">Açıklama<textarea name="aciklama" rows="3" maxlength="512" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        esc(p.aciklama || '') +
        '</textarea></label>' +
        '<label class="block text-xs font-black uppercase text-slate-400">Link<input name="link_url" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
        esc(p.link_url || '') +
        '" placeholder="https://"></label>' +
        '<p class="text-xs font-black uppercase text-slate-400">Gösterim</p>' +
        modes
          .map(function (m) {
            return (
              '<label class="flex gap-3 p-4 rounded-2xl border cursor-pointer' +
              (mode === m[0] ? ' border-indigo-500 bg-indigo-50' : '') +
              '"><input type="radio" name="gosterim_modu" value="' +
              m[0] +
              '"' +
              (mode === m[0] ? ' checked' : '') +
              '><span><strong class="block text-sm">' +
              m[1] +
              '</strong><span class="text-[11px] text-slate-500">' +
              m[2] +
              '</span></span></label>'
            );
          })
          .join('') +
        '<button type="submit" class="w-full py-4 rounded-2xl bg-indigo-600 text-white font-black">Kaydet</button></div>' +
        '<div class="hidden lg:flex items-start justify-center"><div class="w-[260px] bg-slate-900 rounded-[2rem] p-3"><div class="rounded-2xl bg-slate-800 min-h-[420px] flex items-center justify-center text-white text-sm p-4">' +
        (src ? '<img src="' + esc(src) + '" class="rounded-xl max-h-80 object-cover" alt="">' : esc(p.baslik || 'Önizleme')) +
        '</div></div></div></form>'
    );
    var file = document.getElementById('gm-mp-file');
    if (file) {
      file.addEventListener('change', function () {
        var f = file.files && file.files[0];
        if (!f || !L().fileToDataUrl) return;
        L()
          .fileToDataUrl(f)
          .then(function (url) {
            mp.pendingFile = url;
            mp.previewUrl = url;
            mp.silGorsel = false;
            mpPaint();
          });
      });
    }
  }
  mp.onClick = function (e) {
    if (e.target.closest('[data-gorsel-sil]')) {
      mp.pendingFile = null;
      mp.previewUrl = '';
      mp.silGorsel = true;
      mpPaint();
    }
  };
  mp.onChange = noop;
  mp.onSubmit = function (e) {
    var form = e.target.closest('#gm-mp-form');
    if (!form) return;
    e.preventDefault();
    var f = fdFields(form);
    f.islem = 'kaydet';
    f.gorsel_sil = mp.silGorsel ? '1' : '0';
    if (mp.pendingFile) f.gorsel_base64 = mp.pendingFile;
    mpPost(f).then(function (r) {
      if (r && r.ok) {
        toast(r.mesaj || 'Kaydedildi', 'success');
        mp.pendingFile = null;
        mp.previewUrl = '';
        mp.silGorsel = false;
        mp.popup = r.popup || mp.popup;
        mpPaint();
      } else toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
    });
  };
  function mpLoad() {
    mpPost({ islem: 'get' }).then(function (d) {
      if (mp.destroyed) return;
      mp.popup = (d && d.popup) || {};
      mpPaint();
    });
  }
  var mpLife = bindPage(mp, mpLoad);

  window.GmPages = window.GmPages || {};
  window.GmPages.odemeYontemleri = { name: 'odeme-yontemleri', path: '/odeme-yontemleri', mount: oyLife.mount, unmount: oyLife.unmount };
  window.GmPages.rezervasyonAyarlar = {
    name: 'rezervasyon-ayarlar',
    path: '/rezervasyon-ayarlar',
    mount: rzLife.mount,
    unmount: rzLife.unmount,
  };
  window.GmPages.selfServisAyar = {
    name: 'self-servis-ayar',
    path: '/self-servis-ayar',
    mount: ssLife.mount,
    unmount: ssLife.unmount,
  };
  window.GmPages.menuDiller = { name: 'menu-diller', path: '/menu-diller', mount: mdLife.mount, unmount: mdLife.unmount };
  window.GmPages.sepetKampanyalari = {
    name: 'sepet-kampanyalari',
    path: '/sepet-kampanyalari',
    mount: skLife.mount,
    unmount: skLife.unmount,
  };
  window.GmPages.menuPopup = { name: 'menu-popup', path: '/menu-popup', mount: mpLife.mount, unmount: mpLife.unmount };
})(window, document);
