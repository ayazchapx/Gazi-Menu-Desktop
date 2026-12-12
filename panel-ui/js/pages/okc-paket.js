/**
 * Native — ÖKC entegrasyon paket satın alma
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
  function tl(n) {
    try {
      return Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 0 });
    } catch (e) {
      return String(n || 0);
    }
  }
  function inject3d(html) {
    if (window.GmProLight && typeof GmProLight.inject3d === 'function') {
      return GmProLight.inject3d(html);
    }
    if (!html) return false;
    var holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;overflow:auto';
    holder.innerHTML = html;
    document.body.appendChild(holder);
    var forms = holder.getElementsByTagName('form');
    if (forms.length) forms[0].submit();
    return true;
  }
  function panelBase() {
    var api = window.GmLocalApi;
    if (api && typeof api.panelBase === 'function') return api.panelBase();
    return 'https://gazimenu.com.tr/panel';
  }
  function media(url) {
    if (!url) return '';
    if (/^https?:/i.test(url)) return url;
    return String(panelBase()).replace(/\/panel\/?$/, '') + (url.charAt(0) === '/' ? url : '/' + url);
  }

  var st = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'ENTEGRASYON PAKETLERİ',
    data: null,
    marka: '',
    taksit: 0,
  };

  function post(f, t) {
    return L().posPost('/islem/okc-pos-islem.php', f || {}, t || 25000);
  }
  function paint(html) {
    if (!st.rootEl || st.destroyed) return;
    var body = st.rootEl.querySelector('.gm-pro-page-body');
    if (body) body.innerHTML = html;
  }
  function render() {
    var d = st.data || {};
    var o = d.okc || {};
    var kalan = Number(o.kalan_gun || 0);
    var aktif = !!o.aktif;
    var html = '';
    if (!d.fatura_tam) {
      html +=
        '<div class="mb-5 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm font-medium">Satın alma için fatura bilgisi gerekir. <a href="#/ayarlar?sekme=fatura" class="font-black text-amber-800 underline">Tamamla</a></div>';
    }
    html +=
      '<div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">' +
      '<div class="rounded-[32px] p-6 text-white" style="background:linear-gradient(135deg,#7c3aed,#4f46e5)">' +
      '<p class="text-[10px] font-black uppercase text-violet-100">ÖKC entegrasyonu</p>' +
      '<h2 class="text-2xl font-black mt-1">' +
      esc(o.marka_etiket || 'Marka seçilmedi') +
      '</h2>' +
      (aktif
        ? '<p class="text-sm text-violet-100 mt-2">Bitiş: ' +
          esc(o.bitis_tarihi || '—') +
          '</p><p class="text-xl font-black mt-3">' +
          Math.max(0, kalan) +
          ' gün kaldı</p>'
        : '<p class="text-sm text-violet-100 mt-2">Adisyon kapanışında fişi yazar kasaya gönderin.</p>') +
      '</div>' +
      '<div class="bg-white rounded-[32px] border p-6">' +
      '<p class="text-[10px] font-black uppercase text-slate-400">Yıllık</p>' +
      '<p class="text-3xl font-black">₺' +
      tl(d.yillik) +
      '</p>' +
      '<p class="text-xs text-slate-500 mt-1">Aylık ₺' +
      tl(d.aylik) +
      ' · ' +
      (d.taksit_sayisi || 6) +
      ' taksit seçeneği</p>' +
      '<a href="#/ayarlar?sekme=okc" class="inline-block mt-4 text-sm font-black text-indigo-600">Cihaz ayarları →</a></div></div>';

    var gruplar = d.gruplar || {};
    var markalar = d.markalar || [];
    Object.keys(gruplar).forEach(function (gk) {
      var g = gruplar[gk] || {};
      var keys = g.keys || [];
      html +=
        '<h3 class="text-sm font-black uppercase text-slate-500 mt-6 mb-1">' +
        esc(g.title || gk) +
        '</h3><p class="text-xs text-slate-400 mb-3">' +
        esc(g.desc || '') +
        '</p><div class="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">';
      keys.forEach(function (key) {
        var m = markalar.find(function (x) {
          return x.key === key;
        });
        if (!m) return;
        var live = aktif && o.marka === key;
        var sel = st.marka === key;
        var locked = aktif && !live && !d.odeme_uygun;
        html +=
          '<button type="button" data-okc-marka="' +
          esc(key) +
          '" ' +
          (locked ? 'disabled' : '') +
          ' class="relative rounded-2xl border-2 p-4 text-center bg-white ' +
          (sel ? 'border-indigo-500' : 'border-slate-100') +
          (live ? ' ring-2 ring-emerald-400' : '') +
          (locked ? ' opacity-40' : '') +
          '">' +
          (live ? '<span class="absolute top-2 left-2 text-[9px] font-black uppercase bg-emerald-600 text-white px-2 py-0.5 rounded-full">Aktif</span>' : '') +
          (m.logo_url
            ? '<img src="' + esc(media(m.logo_url)) + '" alt="" class="h-10 mx-auto mb-2 object-contain">'
            : '<i class="fa-solid ' +
              esc(m.icon || 'fa-receipt') +
              ' text-2xl text-slate-400 mb-2"></i>') +
          '<p class="font-black text-sm">' +
          esc(m.label) +
          '</p>' +
          (m.tag ? '<p class="text-[10px] font-bold text-slate-400 uppercase mt-1">' + esc(m.tag) + '</p>' : '') +
          '</button>';
      });
      html += '</div>';
    });

    var canPay = d.satin_alabilir && d.fatura_tam && d.param_ready && d.odeme_uygun && st.marka;
    html += '<div class="bg-white rounded-[32px] border p-6 mt-4 max-w-lg">';
    if (d.iban_odeme) {
      html += '<p class="text-sm font-bold text-amber-800 bg-amber-50 border border-amber-100 rounded-xl p-3">IBAN ödemesi web panelden tamamlanır.</p>';
    } else if (!canPay) {
      html +=
        '<p class="text-sm text-slate-500 font-medium">' +
        (!d.satin_alabilir
          ? 'Ödeme yalnızca işletme sahibi / yönetici.'
          : !d.odeme_uygun
            ? 'Abonelik aktif. Bitime yakın yenileyebilirsiniz.'
            : !st.marka
              ? 'Ödeme için bir marka seçin.'
              : 'Ödeme şu an kapalı.') +
        '</p>';
    } else {
      html +=
        '<h3 class="font-black mb-3">Ödeme</h3>' +
        '<form id="okcOdemeForm" class="space-y-3">' +
        '<label class="text-xs font-black uppercase text-slate-400">Taksit<select name="okc_taksit" class="mt-1 w-full px-3 py-2 border rounded-xl text-sm font-bold">' +
        '<option value="' +
        esc(String(d.taksit_sayisi || 6)) +
        '">' +
        (d.taksit_sayisi || 6) +
        ' taksit — ₺' +
        tl(d.yillik) +
        '</option>' +
        '<option value="1">Tek çekim — ₺' +
        tl(d.yillik) +
        '</option></select></label>' +
        (d.paynkolay
          ? '<p class="text-xs text-slate-500">Kart bilgisi ödeme sayfasında alınır.</p>'
          : '<input name="card_owner" required placeholder="Kart üzerindeki isim" class="w-full px-3 py-2 border rounded-xl text-sm">' +
            '<input name="card_no" required placeholder="Kart numarası" class="w-full px-3 py-2 border rounded-xl text-sm">' +
            '<div class="grid grid-cols-3 gap-2">' +
            '<input name="card_month" required maxlength="2" placeholder="AA" class="px-3 py-2 border rounded-xl text-sm">' +
            '<input name="card_year" required maxlength="4" placeholder="YY" class="px-3 py-2 border rounded-xl text-sm">' +
            '<input name="card_cvv" required maxlength="4" placeholder="CVV" class="px-3 py-2 border rounded-xl text-sm"></div>') +
        '<button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 text-white font-black text-sm">Ödemeyi başlat</button></form>';
    }
    html += '</div>';
    if ((d.odeme_gecmisi || []).length) {
      html += '<div class="bg-white rounded-[32px] border p-6 mt-4"><h3 class="font-black mb-3">Ödeme geçmişi</h3>';
      d.odeme_gecmisi.forEach(function (x) {
        html +=
          '<div class="flex justify-between py-2 border-t border-slate-100 text-sm"><span>' +
          esc(x.islem_no || '') +
          '</span><span class="font-black">₺' +
          tl(x.tutar) +
          '</span></div>';
      });
      html += '</div>';
    }
    paint(html);
  }

  function load() {
    post({ islem: 'liste' })
      .then(function (d) {
        if (!d || !(d.ok || d.status === 'success')) {
          paint('<p class="font-bold text-rose-600">' + esc((d && (d.mesaj || d.message)) || 'Yüklenemedi') + '</p>');
          return;
        }
        st.data = d;
        var o = d.okc || {};
        st.marka = st.marka || o.marka || '';
        render();
      })
      .catch(function () {
        paint('<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }

  st.onClick = function (e) {
    var b = e.target.closest('[data-okc-marka]');
    if (b && !b.disabled) {
      st.marka = b.getAttribute('data-okc-marka');
      render();
    }
  };
  st.onSubmit = function (e) {
    e.preventDefault();
    var form = e.target.closest('#okcOdemeForm');
    if (!form || !st.marka) return;
    var f = {};
    form.querySelectorAll('[name]').forEach(function (el) {
      f[el.name] = el.value;
    });
    post(
      {
        islem: 'okc_odeme_baslat',
        okc_marka: st.marka,
        okc_taksit: f.okc_taksit || String((st.data && st.data.taksit_sayisi) || 6),
        card_owner: f.card_owner || '',
        card_no: f.card_no || '',
        card_month: f.card_month || '',
        card_year: f.card_year || '',
        card_cvv: f.card_cvv || '',
      },
      45000
    )
      .then(function (res) {
        if (res && res.status === 'success' && res.html_3d) {
          inject3d(res.html_3d);
          return;
        }
        toast((res && (res.message || res.mesaj)) || 'Ödeme başlatılamadı', 'error');
      })
      .catch(function () {
        toast('Sunucuya ulaşılamadı', 'error');
      });
  };

  window.GmPages = window.GmPages || {};
  window.GmPages.entegrasyonPaketleri = {
    name: 'entegrasyon-paketleri',
    path: '/entegrasyon-paketleri',
    mount: function (el) {
      st.destroyed = false;
      st.rootEl = el;
      document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
      el.innerHTML = shell(st.title, '#/dashboard', '<p class="font-bold text-slate-500">Yükleniyor…</p>');
      el.addEventListener('click', st.onClick);
      el.addEventListener('submit', st.onSubmit);
      if (L().tickTime) {
        L().tickTime();
        st.tick = window.setInterval(L().tickTime, 1000);
      }
      load();
    },
    unmount: function () {
      st.destroyed = true;
      if (st.rootEl) {
        st.rootEl.removeEventListener('click', st.onClick);
        st.rootEl.removeEventListener('submit', st.onSubmit);
      }
      st.rootEl = null;
      if (st.tick) window.clearInterval(st.tick);
      document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    },
  };
})(window, document);
