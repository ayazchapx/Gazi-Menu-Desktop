/**
 * Native — kiosk sayfa ayarı, zincir şubeler/raporlar, Paraşüt, Netgsm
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
        el.innerHTML = shell(state.title || '', state.back || '#/dashboard', '<p class="font-bold text-slate-500">Yükleniyor…</p>');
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
        if (state.onUnmount) state.onUnmount();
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
    else state.rootEl.innerHTML = shell(state.title, state.back || '#/dashboard', html);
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
  function chk(on) {
    return on ? 'checked' : '';
  }
  function ok(r) {
    return r && (r.durum === 'tamam' || r.ok);
  }
  function panelBase() {
    var api = window.GmLocalApi;
    if (api && typeof api.panelBase === 'function') return api.panelBase();
    return 'https://gazimenu.com.tr/panel';
  }
  function openUrl(url) {
    if (!url) return;
    if (window.gaziMenu && typeof window.gaziMenu.openExternal === 'function') {
      window.gaziMenu.openExternal(url);
      return;
    }
    window.open(url, '_blank');
  }
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t);
      return;
    }
    var ta = document.createElement('textarea');
    ta.value = t;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
  function tl(n) {
    var x = Number(n) || 0;
    try {
      return x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺';
    } catch (e) {
      return String(x.toFixed(2)) + ' ₺';
    }
  }
  function modulKapali(state, msg) {
    paint(
      state,
      '<div class="bg-amber-50 border border-amber-100 rounded-2xl p-6">' +
        '<p class="font-bold text-slate-700">' +
        esc(msg || 'Modül kapalı.') +
        '</p>' +
        '<a href="#/moduller" class="inline-flex mt-4 text-indigo-600 font-black">Modüllere git</a>' +
        '</div>'
    );
  }
  function failMsg(d, fallback) {
    return (d && (d.mesaj || d.message)) || fallback || 'İşlem başarısız.';
  }

  /* ——— KIOSK SAYFA AYARI ——— */
  var ks = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'KIOSK SAYFA AYARLARI',
    data: null,
  };
  function ksPost(fields) {
    return L().posPost('/islem/kiosk-sayfa-ayar-islem.php', fields);
  }
  function ksCount(root) {
    var n = 0;
    (root || document).querySelectorAll('.kiosk-page-cb').forEach(function (cb) {
      if (cb.checked) n += 1;
    });
    var el = (root || document).querySelector('#kioskSelectedCount');
    if (el) el.textContent = String(n);
  }
  function ksSetPages(root, pages) {
    var set = {};
    (pages || []).forEach(function (p) {
      set[p] = true;
    });
    root.querySelectorAll('.kiosk-page-cb').forEach(function (cb) {
      cb.checked = !!set[cb.value];
    });
    ksCount(root);
  }
  function ksTemaPreview(key) {
    if (key === 'masa-detay') {
      return '<div class="h-20 rounded-xl" style="background:linear-gradient(125deg,#1d4ed8,#0f172a)"></div>';
    }
    if (key === 'pro') {
      return '<div class="h-20 rounded-xl" style="background:radial-gradient(ellipse at 20% 20%,rgba(56,140,230,.5),transparent 55%),linear-gradient(152deg,#1a5bb8,#071428)"></div>';
    }
    return '<div class="h-20 rounded-xl bg-slate-100 border border-slate-200"></div>';
  }
  function ksPaint() {
    var d = ks.data || {};
    var gruplar = d.gruplar || [];
    var masalar = d.masalar || [];
    var temalar = d.temalar || [];
    var secili = d.secili || [];
    var secSet = {};
    secili.forEach(function (p) {
      secSet[p] = true;
    });
    var temaNow = d.dashboard_tema || 'default';
    var html =
      '<p class="text-[10px] font-black uppercase tracking-[0.2em] text-indigo-600 mb-1">Otologin / Kiosk</p>' +
      '<p class="text-sm text-slate-500 mb-5 max-w-2xl">Otologin veya kiosk ile girişte hangi sayfaların görüneceğini seçin. Burası izin verilen üst sınırdır.</p>';
    if (!d.yapilandirildi) {
      html +=
        '<div class="mb-5 p-4 rounded-xl bg-amber-50 text-amber-900 text-sm border border-amber-200"><strong>Henüz kaydedilmedi.</strong> Aşağıdaki işaretli sayfalar önerilen varsayılandır.</div>';
    }
    html += '<form id="kioskSayfaForm" class="space-y-5">';
    html +=
      '<div class="flex flex-wrap items-center gap-2">' +
      '<button type="button" data-ks-all class="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold">Tümünü seç</button>' +
      '<button type="button" data-ks-none class="px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-bold">Tümünü kaldır</button>' +
      '<button type="button" data-ks-def class="px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 text-xs font-bold">Varsayılanı yükle</button>' +
      '<span class="text-xs text-slate-500 ml-auto"><span id="kioskSelectedCount">' +
      secili.length +
      '</span> / ' +
      esc(d.toplam || 0) +
      ' seçili</span></div>';
    html +=
      '<section class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">' +
      '<div class="px-5 py-4 border-b border-slate-100 bg-slate-50/80">' +
      '<h2 class="text-sm font-extrabold text-slate-900">Kiosk ana ekran teması</h2>' +
      '<p class="text-xs text-slate-500 mt-1">Açık tema, Yeni Tema veya Pro Tema (GAZİMENU POS dashboard).</p></div>' +
      '<div class="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">';
    temalar.forEach(function (t) {
      var on = temaNow === t.key;
      html +=
        '<label class="relative flex flex-col cursor-pointer rounded-2xl border-2 overflow-hidden ' +
        (on ? 'border-indigo-500 ring-2 ring-indigo-100' : 'border-slate-200') +
        '">' +
        '<input type="radio" name="kiosk_dashboard_tema" value="' +
        esc(t.key) +
        '" class="sr-only kiosk-tema-radio" ' +
        chk(on) +
        '>' +
        ksTemaPreview(t.key) +
        '<div class="p-3"><strong class="block text-slate-800 text-sm">' +
        esc(t.label) +
        '</strong><span class="text-xs text-slate-500">' +
        esc(t.aciklama) +
        '</span></div></label>';
    });
    html += '</div></section>';
    gruplar.forEach(function (g) {
      html +=
        '<section class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">' +
        '<div class="px-5 py-4 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between gap-3">' +
        '<h2 class="text-sm font-extrabold text-slate-900">' +
        esc(String(g.label || '').toUpperCase()) +
        ' AYARLARI</h2>' +
        '<button type="button" class="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold" data-ks-grp="' +
        esc(g.key) +
        '">Grubu değiştir</button></div><div class="divide-y divide-slate-100">';
      (g.pages || []).forEach(function (p) {
        html +=
          '<label class="flex items-start gap-3 px-5 py-3 cursor-pointer hover:bg-slate-50">' +
          '<input type="checkbox" name="kiosk_sayfalar[]" value="' +
          esc(p.page) +
          '" class="kiosk-page-cb mt-1" data-group="' +
          esc(g.key) +
          '" ' +
          chk(secSet[p.page]) +
          '>' +
          '<span><span class="block font-bold text-slate-800 text-sm">' +
          esc(p.label) +
          '</span><span class="text-xs text-slate-400">' +
          esc(String(p.page || '').replace(/\.php$/, '')) +
          '</span></span></label>';
      });
      html += '</div></section>';
    });
    html +=
      '<section class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">' +
      '<div class="px-5 py-4 border-b border-slate-100 bg-slate-50/80"><h2 class="text-sm font-extrabold text-slate-900">MASALAR AYARLARI</h2>' +
      '<p class="text-xs text-slate-500 mt-1">Kiosk Masalar ekranında hangi işlemler açık olsun?</p></div><div class="divide-y divide-slate-100">';
    masalar.forEach(function (m) {
      html +=
        '<label class="flex items-start gap-3 px-5 py-3 cursor-pointer hover:bg-slate-50">' +
        '<input type="checkbox" name="kiosk_masalar[]" value="' +
        esc(m.key) +
        '" class="kiosk-masalar-cb mt-1" ' +
        chk(m.aktif) +
        '>' +
        '<span><span class="block font-bold text-slate-800 text-sm">' +
        esc(m.label) +
        '</span><span class="text-xs text-slate-400">' +
        esc(m.aciklama) +
        '</span></span></label>';
    });
    html +=
      '</div></section>' +
      '<button type="submit" class="w-full sm:w-auto px-8 py-3 rounded-xl bg-indigo-600 text-white text-sm font-black">Kaydet</button></form>';
    paint(ks, html);
  }
  function ksLoad() {
    ksPost({ islem: 'liste' })
      .then(function (d) {
        if (!ok(d)) {
          paint(ks, '<p class="font-bold text-rose-600">' + esc(failMsg(d, 'Yüklenemedi')) + '</p>');
          return;
        }
        ks.data = d;
        ksPaint();
      })
      .catch(function () {
        paint(ks, '<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }
  ks.onClick = function (e) {
    var all = e.target.closest('[data-ks-all]');
    if (all) {
      ks.rootEl.querySelectorAll('.kiosk-page-cb').forEach(function (cb) {
        cb.checked = true;
      });
      ksCount(ks.rootEl);
      return;
    }
    var none = e.target.closest('[data-ks-none]');
    if (none) {
      ks.rootEl.querySelectorAll('.kiosk-page-cb').forEach(function (cb) {
        cb.checked = false;
      });
      ksCount(ks.rootEl);
      return;
    }
    var def = e.target.closest('[data-ks-def]');
    if (def) {
      ksSetPages(ks.rootEl, (ks.data && ks.data.varsayilan) || []);
      return;
    }
    var grp = e.target.closest('[data-ks-grp]');
    if (grp) {
      var key = grp.getAttribute('data-ks-grp');
      var boxes = [];
      ks.rootEl.querySelectorAll('.kiosk-page-cb[data-group="' + key + '"]').forEach(function (cb) {
        boxes.push(cb);
      });
      var allOn = boxes.length && boxes.every(function (cb) {
        return cb.checked;
      });
      boxes.forEach(function (cb) {
        cb.checked = !allOn;
      });
      ksCount(ks.rootEl);
    }
  };
  ks.onChange = function (e) {
    if (e.target.classList.contains('kiosk-page-cb')) ksCount(ks.rootEl);
    if (e.target.classList.contains('kiosk-tema-radio')) {
      ks.rootEl.querySelectorAll('label.relative').forEach(function (lab) {
        var radio = lab.querySelector('.kiosk-tema-radio');
        if (!radio) return;
        lab.classList.toggle('border-indigo-500', radio.checked);
        lab.classList.toggle('ring-2', radio.checked);
        lab.classList.toggle('ring-indigo-100', radio.checked);
        lab.classList.toggle('border-slate-200', !radio.checked);
      });
    }
  };
  ks.onSubmit = function (e) {
    e.preventDefault();
    var form = e.target.closest('#kioskSayfaForm') || e.target;
    var f = fdFields(form);
    ksPost({
      islem: 'kaydet',
      kiosk_sayfalar: f.kiosk_sayfalar || [],
      kiosk_masalar: f.kiosk_masalar || [],
      kiosk_dashboard_tema: f.kiosk_dashboard_tema || 'default',
    }).then(function (d) {
      if (!ok(d)) {
        toast(failMsg(d, 'Kayıt başarısız'), 'error');
        return;
      }
      toast(d.mesaj || 'Kaydedildi.', 'success');
      ksLoad();
    });
  };
  var ksLife = bindPage(ks, ksLoad);

  /* ——— ZİNCİR ——— */
  var zn = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'ZİNCİR & ŞUBELER',
    data: null,
  };
  function znPost(fields, timeoutMs) {
    return L().posPost('/islem/zincir-islem.php', fields, timeoutMs);
  }
  function znGec(fields) {
    return L().posPost('/islem/zincir-sube-gec.php', fields);
  }
  function paketCls(ton) {
    var map = {
      emerald: 'bg-emerald-100 text-emerald-700',
      amber: 'bg-amber-100 text-amber-700',
      rose: 'bg-rose-100 text-rose-700',
      slate: 'bg-slate-100 text-slate-600',
    };
    return map[ton] || map.slate;
  }
  function znPaint() {
    var d = zn.data || {};
    var html = '';
    if (d.sube_oturumu) {
      html +=
        '<div class="mb-5 p-4 rounded-2xl bg-indigo-50 border border-indigo-100 flex flex-wrap items-center gap-3">' +
        '<p class="text-sm font-bold text-indigo-800 flex-1">Şube oturumundasınız. Merkez panele dönebilirsiniz.</p>' +
        '<button type="button" data-zn-merkeze class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black uppercase">Merkeze dön</button></div>';
    }
    if (!d.merkez_modu && d.sube_baglanti) {
      html +=
        '<div class="bg-white rounded-[32px] border border-amber-100 p-8 shadow-sm mb-6">' +
        '<h2 class="text-lg font-black text-slate-800">Şube olarak bağlısınız</h2>' +
        '<p class="text-sm text-slate-500 mt-1">Bu işletme <strong>' +
        esc((d.sube_baglanti && d.sube_baglanti.merkez_adi) || '') +
        '</strong> zincirine bağlıdır. Şube yönetimi merkez işletme tarafından yapılır.</p></div>';
      paint(zn, html);
      return;
    }
    var subeler = d.subeler || [];
    var isletme = d.isletme || {};
    html +=
      '<div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">' +
      '<div class="bg-white p-5 rounded-[28px] border border-slate-100"><p class="text-xs font-black text-slate-400 uppercase">Merkez işletme</p><h3 class="text-lg font-black text-slate-800 mt-1">' +
      esc(isletme.isletme_adi || '') +
      '</h3></div>' +
      '<div class="bg-white p-5 rounded-[28px] border border-slate-100"><p class="text-xs font-black text-slate-400 uppercase">Bağlı şube</p><h3 class="text-2xl font-black text-slate-800 mt-1">' +
      subeler.length +
      '</h3></div>' +
      '<div class="p-5 rounded-[28px] text-white" style="background:linear-gradient(135deg,#4f46e5,#7c3aed)"><p class="text-xs font-black text-white/70 uppercase">Davet kodunuz</p>' +
      '<div class="flex items-center gap-2 mt-1"><h3 class="text-lg font-black font-mono truncate">' +
      esc(d.davet_kodu || '—') +
      '</h3><button type="button" data-zn-copy class="text-xs font-black underline">Kopyala</button></div></div></div>';
    html +=
      '<div class="flex flex-wrap gap-3 mb-6">' +
      '<a href="#/zincir-raporlar" class="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white border border-slate-200 text-sm font-black text-indigo-700">Konsolide raporlar</a>';
    if (subeler.length && d.can_manage) {
      html +=
        '<button type="button" data-zn-sync-all class="inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-white text-sm font-black" style="background:linear-gradient(135deg,#4f46e5,#7c3aed)">Menüyü tüm şubelere gönder</button>';
    }
    html += '</div>';
    html += '<div class="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">';
    if (d.can_manage) {
      html +=
        '<div class="space-y-5">' +
        '<div class="bg-white rounded-[28px] p-6 border border-slate-100">' +
        '<h3 class="font-black text-slate-800 mb-2">Mevcut şube bağla</h3>' +
        '<form id="znBaglaForm" class="space-y-3">' +
        '<input name="davet_kodu" required maxlength="32" placeholder="Örn. GM7X2K9" class="w-full px-4 py-3 rounded-2xl border border-slate-200 font-mono font-bold uppercase">' +
        '<input name="sube_etiket" maxlength="120" placeholder="Şube etiketi (opsiyonel)" class="w-full px-4 py-3 rounded-2xl border border-slate-200">' +
        '<button type="submit" class="w-full py-3 rounded-2xl text-white font-black uppercase" style="background:linear-gradient(135deg,#4f46e5,#7c3aed)">Şubeyi bağla</button></form></div>' +
        '<div class="bg-white rounded-[28px] p-6 border border-violet-100">' +
        '<h3 class="font-black text-slate-800 mb-2">Yeni şube aç</h3>' +
        '<p class="text-xs text-slate-400 mb-4">Şube sahibi kayıt sayfasında hesap oluşturunca otomatik bağlanır.</p>' +
        '<button type="button" data-zn-kayit class="w-full py-3 rounded-2xl bg-violet-600 text-white font-black uppercase">Kayıt sayfasına git</button></div></div>';
    }
    html +=
      '<div class="' +
      (d.can_manage ? 'xl:col-span-2' : 'xl:col-span-3') +
      '"><div class="bg-white rounded-[28px] border border-slate-100 overflow-hidden">' +
      '<div class="px-6 py-4 border-b border-slate-100 flex justify-between"><h3 class="font-black text-slate-800">Şube listesi</h3><span class="text-xs font-bold text-slate-400">' +
      subeler.length +
      ' kayıt</span></div>';
    if (!subeler.length) {
      html += '<div class="p-10 text-center font-bold text-slate-500">Henüz bağlı şube yok</div>';
    } else {
      subeler.forEach(function (s) {
        var sid = s.sube_isletme_id || s.id || 0;
        var ist = s.istatistik || {};
        var slug = (s.subdomain_slug || '').trim();
        var paket = s.paket_durumu || {};
        html +=
          '<div class="p-5 border-t border-slate-100">' +
          '<div class="flex flex-col lg:flex-row lg:items-center gap-3 justify-between">' +
          '<div class="min-w-0"><h4 class="font-black text-slate-800 text-lg">' +
          esc(s.sube_etiket || s.isletme_adi || 'Şube') +
          '</h4><p class="text-xs text-slate-400 mt-1">' +
          esc(s.isletme_adi || '') +
          (slug
            ? ' · <a href="#" data-zn-menu="' +
              esc(slug) +
              '" class="text-indigo-600">Menüyü aç</a>'
            : '') +
          '</p>' +
          '<div class="flex flex-wrap gap-2 mt-3">' +
          '<span class="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold">' +
          (ist.urun || 0) +
          ' ürün</span>' +
          '<span class="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold">' +
          (ist.masa || 0) +
          ' masa</span>' +
          '<span class="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold">' +
          (ist.personel || 0) +
          ' personel</span>' +
          (paket.etiket
            ? '<span class="px-3 py-1 rounded-xl text-xs font-bold ' +
              paketCls(paket.ton) +
              '">Paket: ' +
              esc(paket.etiket) +
              '</span>'
            : '') +
          '</div></div>' +
          (d.can_manage
            ? '<div class="flex flex-wrap gap-2">' +
              '<button type="button" data-zn-gec="' +
              sid +
              '" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black uppercase">Panele geç</button>' +
              '<button type="button" data-zn-sync="' +
              sid +
              '" class="px-4 py-2 rounded-xl border border-indigo-200 text-indigo-600 text-xs font-black uppercase">Menü gönder</button>' +
              '<button type="button" data-zn-kaldir="' +
              sid +
              '" class="px-4 py-2 rounded-xl border border-red-200 text-red-600 text-xs font-black uppercase">Kaldır</button></div>'
            : '') +
          '</div></div>';
      });
    }
    html +=
      '</div></div></div>' +
      '<div class="mt-6 bg-indigo-50 border border-indigo-100 rounded-2xl p-5 text-sm text-indigo-900"><p class="font-bold">Zincir yönetim özellikleri</p>' +
      '<ul class="mt-2 space-y-1 text-indigo-700/80 list-disc list-inside">' +
      '<li>Menü senkronu: kategori, ürün, fiyat ve görseller merkezden şubelere aktarılır</li>' +
      '<li>Konsolide rapor: merkez + tüm şubelerin salon ve paket cirosu tek ekranda</li>' +
      '<li>Panele geç: şube paneline geçip işlem yapın, buradan merkeze dönün</li></ul></div>';
    paint(zn, html);
  }
  function znLoad() {
    znPost({ islem: 'liste' })
      .then(function (d) {
        if (d && d.code === 'modul_kapali') {
          modulKapali(zn, d.mesaj);
          return;
        }
        if (!ok(d)) {
          paint(zn, '<p class="font-bold text-rose-600">' + esc(failMsg(d, 'Yüklenemedi')) + '</p>');
          return;
        }
        zn.data = d;
        znPaint();
      })
      .catch(function () {
        paint(zn, '<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }
  function znSyncFields(extra) {
    return Object.assign(
      { fiyat_dahil: '1', gorsel_dahil: '1', yeni_urun_ekle: '1' },
      extra || {}
    );
  }
  zn.onClick = function (e) {
    if (e.target.closest('[data-zn-copy]')) {
      copyText((zn.data && zn.data.davet_kodu) || '');
      toast('Davet kodu kopyalandı', 'success');
      return;
    }
    if (e.target.closest('[data-zn-kayit]')) {
      openUrl((zn.data && zn.data.kayit_url) || '');
      return;
    }
    var menu = e.target.closest('[data-zn-menu]');
    if (menu) {
      e.preventDefault();
      openUrl('https://' + menu.getAttribute('data-zn-menu') + '.gazimenu.com.tr');
      return;
    }
    if (e.target.closest('[data-zn-merkeze]')) {
      znGec({ islem: 'merkeze_don' }).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Merkeze dönüldü.' : 'İşlem başarısız'), ok(d) ? 'success' : 'error');
        if (ok(d)) window.location.hash = '#/dashboard';
      });
      return;
    }
    if (e.target.closest('[data-zn-sync-all]')) {
      if (!window.confirm('Menü tüm şubelere gönderilsin mi?')) return;
      znPost(znSyncFields({ islem: 'menu_senkron_tum' }), 60000).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Gönderildi.' : 'Senkron başarısız'), ok(d) ? 'success' : 'error');
        if (ok(d)) znLoad();
      });
      return;
    }
    var gec = e.target.closest('[data-zn-gec]');
    if (gec) {
      znGec({ islem: 'sube_gec', sube_id: gec.getAttribute('data-zn-gec') }).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Şubeye geçildi.' : 'Geçiş başarısız'), ok(d) ? 'success' : 'error');
        if (ok(d)) window.location.hash = '#/dashboard';
      });
      return;
    }
    var sync = e.target.closest('[data-zn-sync]');
    if (sync) {
      if (!window.confirm('Menü bu şubeye gönderilsin mi?')) return;
      znPost(znSyncFields({ islem: 'menu_senkron_sube', sube_id: sync.getAttribute('data-zn-sync') }), 60000).then(
        function (d) {
          toast(failMsg(d, ok(d) ? 'Gönderildi.' : 'Senkron başarısız'), ok(d) ? 'success' : 'error');
        }
      );
      return;
    }
    var kaldir = e.target.closest('[data-zn-kaldir]');
    if (kaldir) {
      if (!window.confirm('Bu şubeyi zincirden kaldırmak istediğinize emin misiniz?')) return;
      znPost({ islem: 'sube_kaldir', sube_id: kaldir.getAttribute('data-zn-kaldir') }).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Kaldırıldı.' : 'Kaldırılamadı'), ok(d) ? 'success' : 'error');
        if (ok(d)) znLoad();
      });
    }
  };
  zn.onChange = noop;
  zn.onSubmit = function (e) {
    e.preventDefault();
    var form = e.target.closest('#znBaglaForm');
    if (!form) return;
    var f = fdFields(form);
    znPost({ islem: 'sube_bagla', davet_kodu: f.davet_kodu || '', sube_etiket: f.sube_etiket || '' }).then(function (d) {
      toast(failMsg(d, ok(d) ? 'Bağlandı.' : 'Bağlanamadı'), ok(d) ? 'success' : 'error');
      if (ok(d)) znLoad();
    });
  };
  var znLife = bindPage(zn, znLoad);

  var zr = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'ZİNCİR RAPORLARI',
    back: '#/zincir-subeler',
    period: 'gunluk',
    data: null,
  };
  function zrPaint() {
    var d = zr.data || {};
    var periods = d.periods || { gunluk: 'Bu iş günü', dun: 'Önceki iş günü', haftalik: 'Bu Hafta', aylik: 'Bu Ay' };
    var r = d.rapor || {};
    var html = '<div class="flex flex-wrap gap-2 mb-6">';
    Object.keys(periods).forEach(function (k) {
      html +=
        '<button type="button" data-zr-p="' +
        esc(k) +
        '" class="px-4 py-2 rounded-xl text-xs font-black uppercase ' +
        (zr.period === k ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-600') +
        '">' +
        esc(periods[k]) +
        '</button>';
    });
    html +=
      '</div><div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">' +
      '<div class="bg-white p-6 rounded-[28px] border border-slate-100"><p class="text-xs font-black text-slate-400 uppercase">Toplam ciro</p><p class="text-3xl font-black text-slate-800 mt-2">' +
      tl(r.toplam) +
      '</p></div>' +
      '<div class="bg-white p-6 rounded-[28px] border border-slate-100"><p class="text-xs font-black text-slate-400 uppercase">Salon</p><p class="text-2xl font-black text-emerald-600 mt-2">' +
      tl(r.salon) +
      '</p></div>' +
      '<div class="bg-white p-6 rounded-[28px] border border-slate-100"><p class="text-xs font-black text-slate-400 uppercase">Paket</p><p class="text-2xl font-black text-violet-600 mt-2">' +
      tl(r.paket) +
      '</p></div></div>' +
      '<div class="bg-white rounded-[28px] border border-slate-100 overflow-hidden">' +
      '<div class="px-6 py-4 border-b border-slate-100 flex justify-between"><h2 class="font-black text-slate-800">Şube kırılımı</h2><span class="text-xs text-slate-400 font-bold">' +
      esc(r.period_label || '') +
      '</span></div><div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="bg-slate-50 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">' +
      '<th class="px-6 py-3">İşletme</th><th class="px-6 py-3 text-right">Salon</th><th class="px-6 py-3 text-right">Paket</th><th class="px-6 py-3 text-right">Toplam</th><th class="px-6 py-3 text-right">Pay</th></tr></thead><tbody>';
    (r.subeler || []).forEach(function (satir) {
      var pay = Number(r.toplam) > 0 ? Math.round(((Number(satir.toplam) || 0) / Number(r.toplam)) * 1000) / 10 : 0;
      html +=
        '<tr class="border-t border-slate-100"><td class="px-6 py-4 font-bold text-slate-800">' +
        esc(satir.ad || '') +
        (satir.tip === 'merkez'
          ? ' <span class="ml-2 px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-[9px] font-black uppercase">Merkez</span>'
          : '') +
        '</td><td class="px-6 py-4 text-right">' +
        tl(satir.salon) +
        '</td><td class="px-6 py-4 text-right">' +
        tl(satir.paket) +
        '</td><td class="px-6 py-4 text-right font-black">' +
        tl(satir.toplam) +
        '</td><td class="px-6 py-4 text-right font-bold text-indigo-600">%' +
        pay +
        '</td></tr>';
    });
    html +=
      '</tbody></table></div></div>' +
      '<a href="#/zincir-subeler" class="inline-flex items-center gap-2 mt-5 text-sm font-bold text-indigo-600">Zincir yönetimine dön</a>';
    paint(zr, html);
  }
  function zrLoad() {
    zr.period = (zr.query && zr.query.period) || zr.period || 'gunluk';
    znPost({ islem: 'rapor', period: zr.period })
      .then(function (d) {
        if (d && d.code === 'modul_kapali') {
          modulKapali(zr, d.mesaj);
          return;
        }
        if (!ok(d)) {
          paint(zr, '<p class="font-bold text-rose-600">' + esc(failMsg(d, 'Yüklenemedi')) + '</p>');
          return;
        }
        zr.data = d;
        zr.period = d.period || zr.period;
        zrPaint();
      })
      .catch(function () {
        paint(zr, '<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }
  zr.onClick = function (e) {
    var btn = e.target.closest('[data-zr-p]');
    if (!btn) return;
    zr.period = btn.getAttribute('data-zr-p');
    zrLoad();
  };
  zr.onChange = noop;
  zr.onSubmit = function (e) {
    e.preventDefault();
  };
  var zrLife = bindPage(zr, zrLoad);

  /* ——— PARAŞÜT ——— */
  var ps = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'PARAŞÜT MUHASEBE',
    back: '#/moduller',
    data: null,
  };
  function psPost(fields) {
    return L().posPost('/islem/parasut-islem.php', fields, 45000);
  }
  function psPaint() {
    var d = ps.data || {};
    var b = d.baglanti || {};
    var mask = d.kimlik_mask || {};
    var kuyruk = d.kuyruk || {};
    var html =
      '<p class="text-slate-500 text-sm mb-5 max-w-2xl">Kendi Paraşüt hesabınızı bağlayın — müşteri, ürün ve satış faturalarınız otomatik aktarılır.</p>';
    if (!d.aktif) {
      html +=
        '<section class="bg-white rounded-2xl border border-slate-200 p-5 mb-5">' +
        '<h2 class="font-black text-slate-800 mb-1">Paraşüt hesabınızı bağlayın</h2>' +
        '<p class="text-xs text-slate-500 mb-4">API bilgilerinizi destek@parasut.com üzerinden talep edebilirsiniz.</p>' +
        '<form id="psBaglanForm" class="space-y-4" autocomplete="off">' +
        '<div class="grid sm:grid-cols-2 gap-3">' +
        '<div><label class="text-[10px] font-black uppercase text-slate-400">Firma No *</label>' +
        '<input name="company_id" value="' +
        esc(b.company_id || '') +
        '" class="w-full mt-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-mono" required></div>' +
        '<div><label class="text-[10px] font-black uppercase text-slate-400">Firma Adı</label>' +
        '<input name="company_name" value="' +
        esc(b.company_name || '') +
        '" class="w-full mt-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm"></div></div>' +
        '<div class="grid sm:grid-cols-2 gap-3">' +
        '<div><label class="text-[10px] font-black uppercase text-slate-400">Client ID *</label>' +
        '<input name="client_id" placeholder="' +
        esc(mask.client_id ? 'Kayıtlı: ' + mask.client_id : 'API client_id') +
        '" class="w-full mt-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-mono"></div>' +
        '<div><label class="text-[10px] font-black uppercase text-slate-400">Client Secret</label>' +
        '<input type="password" name="client_secret" placeholder="' +
        esc(mask.has_secret ? 'Değiştirmek için yazın' : 'API client_secret') +
        '" class="w-full mt-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-mono" autocomplete="new-password"></div></div>' +
        '<div class="grid sm:grid-cols-2 gap-3">' +
        '<div><label class="text-[10px] font-black uppercase text-slate-400">Paraşüt E-posta *</label>' +
        '<input type="email" name="parasut_email" value="' +
        esc(b.parasut_email || '') +
        '" class="w-full mt-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm" required></div>' +
        '<div><label class="text-[10px] font-black uppercase text-slate-400">Paraşüt Şifre *</label>' +
        '<input type="password" name="parasut_password" class="w-full mt-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm" required autocomplete="current-password"></div></div>' +
        '<div class="flex flex-wrap gap-2"><button type="submit" class="px-5 py-3 rounded-xl bg-emerald-600 text-white text-sm font-black">Bağlan ve Aktif Et</button>' +
        (d.oauth_hazir && d.oauth_url
          ? '<button type="button" data-ps-oauth class="px-5 py-3 rounded-xl border border-slate-200 text-sm font-bold">OAuth ile Bağlan</button>'
          : '') +
        '</div>' +
        (d.redirect_uri
          ? '<p class="text-[11px] text-slate-400">OAuth redirect URI: <code class="bg-slate-50 px-1 rounded break-all">' +
            esc(d.redirect_uri) +
            '</code></p>'
          : '') +
        '</form></section>';
    }
    html +=
      '<section class="bg-white rounded-2xl border border-slate-200 p-5 mb-5">' +
      '<div class="flex justify-between items-center mb-3"><h2 class="font-black text-slate-800">Bağlantı durumu</h2>' +
      '<span class="text-[10px] font-black px-3 py-1 rounded-full uppercase ' +
      (d.aktif ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500') +
      '">' +
      (d.aktif ? 'Aktif' : 'Pasif') +
      '</span></div>';
    if (d.aktif) {
      html +=
        '<dl class="grid sm:grid-cols-2 gap-3 text-sm">' +
        '<div class="p-3 rounded-xl bg-slate-50"><dt class="text-[10px] font-black uppercase text-slate-400">Firma No</dt><dd class="font-mono font-bold">' +
        esc(b.company_id || '') +
        '</dd></div>' +
        '<div class="p-3 rounded-xl bg-slate-50"><dt class="text-[10px] font-black uppercase text-slate-400">Firma Adı</dt><dd class="font-bold">' +
        esc(b.company_name || '—') +
        '</dd></div>' +
        '<div class="p-3 rounded-xl bg-slate-50"><dt class="text-[10px] font-black uppercase text-slate-400">Paraşüt Hesabı</dt><dd>' +
        esc(b.parasut_email || '—') +
        '</dd></div>' +
        '<div class="p-3 rounded-xl bg-slate-50"><dt class="text-[10px] font-black uppercase text-slate-400">Client ID</dt><dd class="font-mono">' +
        esc(mask.client_id || '—') +
        '</dd></div>' +
        '<div class="p-3 rounded-xl bg-slate-50"><dt class="text-[10px] font-black uppercase text-slate-400">Son senkron</dt><dd>' +
        esc(b.son_senkron_at || '—') +
        '</dd></div>' +
        '<div class="p-3 rounded-xl bg-slate-50"><dt class="text-[10px] font-black uppercase text-slate-400">İlk senkron</dt><dd>' +
        esc(b.ilk_senkron_at || '—') +
        '</dd></div></dl>' +
        (b.son_hata
          ? '<p class="mt-3 text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-xl px-4 py-3">' +
            esc(b.son_hata) +
            '</p>'
          : '');
    } else {
      html += '<p class="text-sm text-slate-500">Yukarıdaki formu doldurarak kendi Paraşüt hesabınızı bağlayın.</p>';
    }
    if (!d.aktif && d.has_tokens && (d.firmalar || []).length) {
      html +=
        '<form id="psFirmaForm" class="space-y-3 pt-4 mt-4 border-t border-slate-100">' +
        '<label class="block text-sm font-bold">Paraşüt firması seçin</label>' +
        '<select name="company_id" id="psFirmaSel" class="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm" required><option value="">— Seçin —</option>';
      (d.firmalar || []).forEach(function (f) {
        html +=
          '<option value="' +
          esc(f.id) +
          '" data-name="' +
          esc(f.name || '') +
          '">' +
          esc(f.name || '') +
          ' (#' +
          esc(f.id) +
          ')</option>';
      });
      html +=
        '</select><input name="company_name" id="psFirmaName" placeholder="Firma adı (opsiyonel)" class="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm">' +
        '<button type="submit" class="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-black">Firmayı Kaydet ve Aktif Et</button></form>';
    }
    html += '</section>';
    if (d.aktif) {
      html +=
        '<section class="bg-white rounded-2xl border border-slate-200 p-5 mb-5">' +
        '<h2 class="font-black text-slate-800 mb-4">Senkron ayarları</h2>' +
        '<form id="psAyarForm" class="space-y-3">' +
        '<label class="flex items-center gap-3 text-sm font-medium"><input type="checkbox" name="auto_invoice" value="1" ' +
        chk(b.auto_invoice) +
        '> Adisyon kapanınca satış faturası oluştur</label>' +
        '<label class="flex items-center gap-3 text-sm font-medium"><input type="checkbox" name="auto_contact" value="1" ' +
        chk(b.auto_contact) +
        '> Müşterileri otomatik aktar</label>' +
        '<label class="flex items-center gap-3 text-sm font-medium"><input type="checkbox" name="auto_product" value="1" ' +
        chk(b.auto_product) +
        '> Ürünleri otomatik aktar</label>' +
        '<div class="grid sm:grid-cols-2 gap-3 pt-2">' +
        '<div><label class="text-[10px] font-black uppercase text-slate-400">Varsayılan KDV %</label>' +
        '<input type="number" step="0.01" name="default_vat_rate" value="' +
        esc(b.default_vat_rate != null ? b.default_vat_rate : '10') +
        '" class="w-full mt-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm"></div>' +
        '<div><label class="text-[10px] font-black uppercase text-slate-400">Fatura serisi</label>' +
        '<input name="invoice_series" value="' +
        esc(b.invoice_series || '') +
        '" class="w-full mt-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm"></div></div>' +
        '<button type="submit" class="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-black">Ayarları Kaydet</button></form></section>' +
        '<section class="bg-white rounded-2xl border border-slate-200 p-5">' +
        '<div class="flex flex-wrap justify-between gap-3 mb-4"><h2 class="font-black text-slate-800">Veri aktarımı</h2>' +
        '<div class="flex gap-2 text-xs">' +
        '<span class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-black">Bekleyen: ' +
        (kuyruk.pending || 0) +
        '</span>' +
        '<span class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-black">Hatalı: ' +
        (kuyruk.failed || 0) +
        '</span></div></div>' +
        '<div class="flex flex-wrap gap-2">' +
        '<button type="button" data-ps-sync class="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-black">Tüm ürün ve müşterileri aktar</button>' +
        '<button type="button" data-ps-test class="px-5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold">Bağlantıyı test et</button>' +
        '<button type="button" data-ps-kes class="px-5 py-2.5 rounded-xl border border-rose-200 text-rose-600 text-sm font-black">Bağlantıyı Kes</button></div>' +
        '<p class="text-xs text-slate-500 mt-4">İlk aktarım kuyruğa alınır; arka planda işlenir.</p></section>';
    }
    paint(ps, html);
  }
  function psLoad() {
    psPost({ islem: 'liste' })
      .then(function (d) {
        if (d && d.code === 'modul_kapali') {
          modulKapali(ps, d.mesaj);
          return;
        }
        if (!ok(d)) {
          paint(ps, '<p class="font-bold text-rose-600">' + esc(failMsg(d, 'Yüklenemedi')) + '</p>');
          return;
        }
        ps.data = d;
        psPaint();
      })
      .catch(function () {
        paint(ps, '<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }
  ps.onClick = function (e) {
    if (e.target.closest('[data-ps-oauth]')) {
      openUrl((ps.data && ps.data.oauth_url) || '');
      return;
    }
    if (e.target.closest('[data-ps-sync]')) {
      psPost({ islem: 'tam_senkron' }).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Kuyruğa alındı.' : 'Başarısız'), ok(d) ? 'success' : 'error');
        if (ok(d)) psLoad();
      });
      return;
    }
    if (e.target.closest('[data-ps-test]')) {
      psPost({ islem: 'test_baglanti' }).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Token geçerli' : 'Token alınamadı'), ok(d) ? 'success' : 'error');
      });
      return;
    }
    if (e.target.closest('[data-ps-kes]')) {
      if (!window.confirm('Paraşüt bağlantısı kesilecek. Emin misiniz?')) return;
      psPost({ islem: 'baglanti_kes' }).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Bağlantı kesildi.' : 'Başarısız'), ok(d) ? 'success' : 'error');
        if (ok(d)) psLoad();
      });
    }
  };
  ps.onChange = function (e) {
    if (e.target && e.target.id === 'psFirmaSel') {
      var opt = e.target.options[e.target.selectedIndex];
      var nameEl = document.getElementById('psFirmaName');
      if (opt && nameEl && !nameEl.value) nameEl.value = opt.getAttribute('data-name') || '';
    }
  };
  ps.onSubmit = function (e) {
    e.preventDefault();
    var baglan = e.target.closest('#psBaglanForm');
    if (baglan) {
      var f = fdFields(baglan);
      psPost(Object.assign({ islem: 'baglanti_kur' }, f)).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Bağlandı.' : 'Bağlanamadı'), ok(d) ? 'success' : 'error');
        if (ok(d)) psLoad();
      });
      return;
    }
    var firma = e.target.closest('#psFirmaForm');
    if (firma) {
      var ff = fdFields(firma);
      psPost({ islem: 'firma_sec', company_id: ff.company_id || '', company_name: ff.company_name || '' }).then(
        function (d) {
          toast(failMsg(d, ok(d) ? 'Firma seçildi.' : 'Kaydedilemedi'), ok(d) ? 'success' : 'error');
          if (ok(d)) psLoad();
        }
      );
      return;
    }
    var ayar = e.target.closest('#psAyarForm');
    if (ayar) {
      var a = fdFields(ayar);
      psPost({
        islem: 'ayar_kaydet',
        auto_invoice: a.auto_invoice || '0',
        auto_contact: a.auto_contact || '0',
        auto_product: a.auto_product || '0',
        default_vat_rate: a.default_vat_rate || '10',
        invoice_series: a.invoice_series || '',
      }).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Ayarlar kaydedildi.' : 'Kaydedilemedi'), ok(d) ? 'success' : 'error');
      });
    }
  };
  var psLife = bindPage(ps, psLoad);

  /* ——— NETGSM ——— */
  var ng = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'NETGSM SMS',
    back: '#/moduller',
    data: null,
  };
  function ngPost(fields) {
    return L().posPost('/islem/netgsm-islem.php', fields);
  }
  function ngPaint() {
    var d = ng.data || {};
    var ayar = d.ayar || {};
    var html =
      '<div class="flex justify-end mb-4"><a href="#/kampanya-sms" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-black uppercase">Kampanya SMS</a></div>' +
      '<div class="grid grid-cols-1 lg:grid-cols-3 gap-6">' +
      '<div class="lg:col-span-2 bg-white rounded-[28px] border border-slate-100 p-6">' +
      '<div class="flex justify-between mb-4"><h2 class="font-black text-slate-800 text-sm uppercase">API bağlantısı</h2>' +
      '<span class="text-[10px] font-black px-2.5 py-1 rounded-lg ' +
      (ayar.hazir ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700') +
      '">' +
      (ayar.hazir ? 'Hazır' : 'Eksik') +
      '</span></div>' +
      '<form id="ngForm" class="grid grid-cols-1 md:grid-cols-2 gap-4">' +
      '<div><label class="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Usercode</label>' +
      '<input name="usercode" value="' +
      esc(ayar.usercode || '') +
      '" class="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold"></div>' +
      '<div><label class="block text-[10px] font-black text-slate-400 uppercase mb-1.5">API şifre</label>' +
      '<input type="password" name="password" placeholder="' +
      esc(ayar.has_password ? 'Kayıtlı — değiştirmek için yazın' : 'API şifresi') +
      '" class="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold" autocomplete="new-password"></div>' +
      '<div><label class="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Mesaj başlığı</label>' +
      '<input name="msgheader" maxlength="11" value="' +
      esc(ayar.msgheader || '') +
      '" class="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold"></div>' +
      '<div><label class="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Uygulama adı</label>' +
      '<input name="appname" value="' +
      esc(ayar.appname || '') +
      '" class="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold"></div>' +
      '<div class="md:col-span-2"><label class="block text-[10px] font-black text-slate-400 uppercase mb-1.5">API adresi</label>' +
      '<input name="api_base" value="' +
      esc(ayar.api_base || '') +
      '" class="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold"></div>' +
      '<div class="md:col-span-2 flex flex-wrap gap-2 pt-2">' +
      '<button type="submit" class="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black uppercase">Kaydet</button>' +
      '<button type="button" data-ng-test class="px-4 py-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-black uppercase border border-rose-100">Test SMS</button></div></form></div>' +
      '<div class="space-y-4"><div class="bg-rose-50 border border-rose-100 rounded-[28px] p-5 text-xs text-rose-900/80 font-medium leading-relaxed">' +
      '<p class="text-xs font-black text-rose-800 uppercase mb-2">Nasıl çalışır?</p>' +
      '<p>1. Netgsm’den API yetkili kullanıcı alın</p><p>2. Onaylı mesaj başlığınızı girin</p><p>3. Kampanya SMS sayfasından müşterilere gönderin</p>' +
      '<button type="button" data-ng-doc class="mt-3 text-[11px] font-bold text-rose-700 underline">Netgsm API dokümanı</button></div>' +
      '<div class="bg-amber-50 border border-amber-100 rounded-[28px] p-5"><p class="text-xs font-black text-amber-800 uppercase mb-1">KVKK / IYS</p>' +
      '<p class="text-[11px] text-amber-900/80 font-medium">Yalnızca kampanya SMS izni veren müşterilere gönderim yapılır.</p></div></div></div>';
    paint(ng, html);
  }
  function ngLoad() {
    ngPost({ islem: 'get' })
      .then(function (d) {
        if (!ok(d)) {
          if (/modül kapalı|modul/i.test(failMsg(d, ''))) {
            modulKapali(ng, d.mesaj);
            return;
          }
          paint(ng, '<p class="font-bold text-rose-600">' + esc(failMsg(d, 'Yüklenemedi')) + '</p>');
          return;
        }
        ng.data = d;
        ngPaint();
      })
      .catch(function () {
        paint(ng, '<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }
  ng.onClick = function (e) {
    if (e.target.closest('[data-ng-doc]')) {
      openUrl('https://www.netgsm.com.tr/dokuman/#api-dokumani');
      return;
    }
    if (e.target.closest('[data-ng-test]')) {
      var tel = window.prompt('Test telefon numarası (5xxxxxxxxx)', '');
      if (!tel) return;
      ngPost({ islem: 'test', telefon: tel }).then(function (d) {
        toast(failMsg(d, ok(d) ? 'Gönderildi.' : 'Gönderilemedi'), ok(d) ? 'success' : 'error');
      });
    }
  };
  ng.onChange = noop;
  ng.onSubmit = function (e) {
    e.preventDefault();
    var form = e.target.closest('#ngForm');
    if (!form) return;
    var f = fdFields(form);
    ngPost(Object.assign({ islem: 'kaydet' }, f)).then(function (d) {
      toast(failMsg(d, ok(d) ? 'Kaydedildi.' : 'Kaydedilemedi'), ok(d) ? 'success' : 'error');
      if (ok(d)) {
        ng.data = d;
        ngPaint();
      }
    });
  };
  var ngLife = bindPage(ng, ngLoad);

  window.GmPages = window.GmPages || {};
  window.GmPages.kioskSayfaAyar = {
    name: 'kiosk-sayfa-ayar',
    path: '/kiosk-sayfa-ayar',
    mount: ksLife.mount,
    unmount: ksLife.unmount,
  };
  window.GmPages.zincirSubeler = {
    name: 'zincir-subeler',
    path: '/zincir-subeler',
    mount: znLife.mount,
    unmount: znLife.unmount,
  };
  window.GmPages.zincirRaporlar = {
    name: 'zincir-raporlar',
    path: '/zincir-raporlar',
    mount: zrLife.mount,
    unmount: zrLife.unmount,
  };
  window.GmPages.entegrasyonParasut = {
    name: 'entegrasyon-parasut',
    path: '/entegrasyon-parasut',
    mount: psLife.mount,
    unmount: psLife.unmount,
  };
  window.GmPages.entegrasyonNetgsm = {
    name: 'entegrasyon-netgsm',
    path: '/entegrasyon-netgsm',
    mount: ngLife.mount,
    unmount: ngLife.unmount,
  };
})(window, document);
