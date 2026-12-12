/**
 * Native — abonelik/paket, teklifler, davet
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
      '<div class="gm-pro-abonelik">' +
      L().chrome(title, back) +
      '<div class="gm-pro-page-body paket-sayfa-main overflow-y-auto">' +
      body +
      '</div></div>'
    );
  }
  var BODY = 'gm-pro-abonelik-body';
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
      out[el.name] = el.value;
    });
    return out;
  }
  function ok(r) {
    return r && (r.durum === 'tamam' || r.ok || r.status === 'success');
  }
  function failMsg(d, fallback) {
    return (d && (d.mesaj || d.message)) || fallback || 'İşlem başarısız.';
  }
  function tl(n) {
    var x = Number(n) || 0;
    try {
      return x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch (e) {
      return String(x.toFixed(2));
    }
  }
  function fmtDate(s) {
    if (!s) return '—';
    var d = new Date(String(s).replace(/ /g, 'T'));
    if (isNaN(d.getTime())) return String(s);
    return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
  }
  function fmtDateTime(s) {
    if (!s) return '—';
    var d = new Date(String(s).replace(/ /g, 'T'));
    if (isNaN(d.getTime())) return String(s);
    return (
      fmtDate(s) +
      ' ' +
      String(d.getHours()).padStart(2, '0') +
      ':' +
      String(d.getMinutes()).padStart(2, '0')
    );
  }
  function yillikYuzde(d) {
    var n = Number((d && d.yillik_indirim) || 0);
    if (n > 0 && n <= 1) return Math.round(n * 100);
    if (n > 1) return Math.round(n);
    return 0;
  }
  function fiyatHesapla(aylik, ay, yuzde) {
    ay = Math.max(1, Number(ay) || 1);
    aylik = Number(aylik) || 0;
    var ham = Math.round(aylik * ay * 100) / 100;
    var indirim = ay >= 12 && yuzde > 0 ? Math.round(ham * (yuzde / 100) * 100) / 100 : 0;
    var toplam = Math.max(0, Math.round((ham - indirim) * 100) / 100);
    return { ham: ham, indirim: indirim, toplam: toplam, efektif: Math.round((toplam / ay) * 100) / 100 };
  }
  function ayChipMeta(ay, yuzde) {
    ay = Number(ay) || 1;
    if (ay === 12) {
      return { baslik: '1 yıl', alt: 'En avantajlı', indirimli: yuzde > 0, onerilen: true };
    }
    if (ay === 6) return { baslik: '6 ay', alt: '', indirimli: false, onerilen: false };
    if (ay === 3) return { baslik: '3 ay', alt: '', indirimli: false, onerilen: false };
    return { baslik: ay + ' ay', alt: '', indirimli: false, onerilen: false };
  }
  function ozellikSatir(oz) {
    if (oz == null) return null;
    if (typeof oz === 'string') return { tip: '', baslik: oz, ikon: 'fa-circle-check' };
    var baslik = ozText(oz);
    if (!baslik) return null;
    var tip = String(oz.tip || '');
    var low = baslik.toLowerCase();
    if (!tip && /tüm gazimenu modülleri|standart paketteki tüm|standart \+ profesyonel/.test(low)) tip = 'lead';
    if (!tip && /business özellik|profesyonel ekstra|kurumsal business|business özel/.test(low)) tip = 'baslik';
    return { tip: tip, baslik: baslik, ikon: String(oz.ikon || 'fa-circle-check') };
  }
  function tierEtiket(tier) {
    if (tier === 'business') return 'Business';
    if (tier === 'profesyonel') return 'Profesyonel';
    return 'Standart';
  }
  function panelBase() {
    var api = window.GmLocalApi;
    if (api && typeof api.panelBase === 'function') return api.panelBase();
    return 'https://gazimenu.com.tr/panel';
  }
  function openUrl(url) {
    if (!url) return;
    if (!/^(https?:|mailto:|tel:)/i.test(url)) {
      url = panelBase().replace(/\/$/, '') + '/' + String(url).replace(/^\//, '');
    }
    if (window.gaziMenu && typeof window.gaziMenu.openExternal === 'function') {
      window.gaziMenu.openExternal(url);
      return;
    }
    window.open(url, '_blank');
  }
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t);
    else {
      var ta = document.createElement('textarea');
      ta.value = t;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  }
  function inject3d(html) {
    if (L().inject3d) return L().inject3d(html);
    if (!html) return false;
    var holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;overflow:auto';
    holder.innerHTML = html;
    document.body.appendChild(holder);
    var forms = holder.getElementsByTagName('form');
    if (forms.length) {
      forms[0].setAttribute('target', '_self');
      forms[0].submit();
    }
    return true;
  }
  function ozText(o) {
    if (o == null) return '';
    if (typeof o === 'string') return o;
    return String(o.metin || o.label || o.ad || o.baslik || o.text || '');
  }
  function cardFields(extra) {
    extra = extra || '';
    return (
      extra +
      '<input name="card_owner" required placeholder="Kart üzerindeki isim" class="w-full px-3 py-2 border rounded-xl text-sm">' +
      '<input name="card_no" required placeholder="Kart numarası" class="w-full px-3 py-2 border rounded-xl text-sm">' +
      '<div class="grid grid-cols-3 gap-2">' +
      '<input name="card_month" required maxlength="2" placeholder="AA" class="px-3 py-2 border rounded-xl text-sm">' +
      '<input name="card_year" required maxlength="4" placeholder="YY" class="px-3 py-2 border rounded-xl text-sm">' +
      '<input name="card_cvv" required maxlength="4" placeholder="CVV" class="px-3 py-2 border rounded-xl text-sm"></div>'
    );
  }

  function faturaHasAny(f) {
    f = f || {};
    return !!(
      String(f.unvan || '').trim() ||
      String(f.vergi_no || '').trim() ||
      String(f.vergi_dairesi || '').trim() ||
      String(f.il || '').trim() ||
      String(f.ilce || '').trim() ||
      String(f.adres || '').trim()
    );
  }

  function faturaAlan(label, val) {
    var v = String(val || '').trim();
    var empty = !v || v === '-';
    return (
      '<div><p class="text-[10px] font-black uppercase text-slate-400">' +
      esc(label) +
      '</p><p class="font-bold' +
      (empty ? ' text-amber-700' : '') +
      '">' +
      esc(empty ? 'Eksik' : v) +
      '</p></div>'
    );
  }

  function odemeKapaliNeden(d, opts) {
    opts = opts || {};
    if (d && d.fatura_tam === false) {
      return {
        tur: 'fatura',
        metin: 'Fatura bilgisi eksik.',
        cta: 'Tamamla',
        href: '#/ayarlar?sekme=fatura',
      };
    }
    if (d && d.satin_alabilir === false) {
      return { tur: 'yetki', metin: 'Ödeme yalnızca işletme sahibi / yönetici.' };
    }
    if (d && d.param_ready === false) {
      var etiket = String((d && d.pos_etiket) || '').trim();
      return {
        tur: 'param',
        metin: etiket ? etiket + ' şu an kullanılamıyor.' : 'Kart ödemesi şu an hazır değil.',
      };
    }
    if (opts.mevcut) {
      return { tur: 'yenileme', metin: 'Abonelik aktif. Bitime yakın yenileyebilirsiniz.' };
    }
    if (opts.teklif) {
      return { tur: 'teklif', metin: 'Seçili teklif şu an ödenemez.' };
    }
    return { tur: 'kapali', metin: 'Ödeme şu an kapalı.' };
  }

  function odemeKapaliKartHtml(d, opts) {
    var n = odemeKapaliNeden(d, opts);
    var cls =
      n.tur === 'fatura'
        ? 'text-amber-800'
        : n.tur === 'param' || n.tur === 'yetki'
          ? 'text-slate-500'
          : 'text-slate-400';
    return (
      '<p class="text-xs ' +
      cls +
      ' font-bold text-center">' +
      esc(n.metin) +
      (n.href
        ? ' <a href="' +
          esc(n.href) +
          '" class="underline">' +
          esc(n.cta || 'Tamamla') +
          '</a>'
        : '') +
      '</p>'
    );
  }

  function odemeKapaliKutuHtml(d, opts) {
    var n = odemeKapaliNeden(d, opts);
    var wrap =
      n.tur === 'fatura'
        ? 'bg-amber-50 border-amber-200 text-amber-900'
        : 'bg-slate-50 border-slate-200 text-slate-600';
    return (
      '<div class="rounded-2xl border p-4 text-sm font-medium ' +
      wrap +
      '">' +
      esc(n.metin) +
      (n.href
        ? ' <a href="' +
          esc(n.href) +
          '" class="font-black underline">' +
          esc(n.cta || 'Tamamla') +
          '</a>'
        : '') +
      '</div>'
    );
  }

  function faturaKartHtml(d) {
    var f = (d && d.fatura) || {};
    var tam = !!(d && d.fatura_tam);
    var has = faturaHasAny(f);
    var ilceIl = [f.ilce, f.il].filter(function (x) {
      return String(x || '').trim();
    }).join(' / ');
    var inner;
    if (has) {
      inner =
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">' +
        faturaAlan('Ünvan / Ad Soyad', f.unvan) +
        faturaAlan('Vergi / T.C. No', f.vergi_no) +
        faturaAlan('Vergi Dairesi', f.vergi_dairesi) +
        faturaAlan('İl / İlçe', ilceIl) +
        '</div>';
    } else {
      inner =
        '<div class="text-center py-6 bg-slate-50 rounded-xl border border-slate-100 border-dashed">' +
        '<p class="text-sm text-slate-500 mb-3">Fatura bilginiz eksik. Ödeme yapabilmek için tamamlayın.</p>' +
        '<a href="#/ayarlar?sekme=fatura" class="inline-flex items-center gap-2 text-indigo-600 text-xs font-bold">' +
        '<i class="fa-solid fa-plus"></i> Bilgileri Ekle</a></div>';
    }
    return (
      '<div class="bg-white rounded-2xl p-6 lg:p-8 border border-slate-200 flex flex-col justify-between relative group">' +
      '<div class="relative z-10">' +
      '<div class="flex items-center justify-between mb-6">' +
      '<div class="flex items-center gap-3">' +
      '<div class="w-10 h-10 rounded-lg flex items-center justify-center bg-blue-50 text-blue-500">' +
      '<i class="fa-solid fa-file-invoice text-lg"></i></div>' +
      '<h3 class="font-bold text-slate-800 text-base">Fatura Bilgileri</h3></div>' +
      '<a href="#/ayarlar?sekme=fatura" class="w-8 h-8 rounded-lg bg-slate-50 text-slate-400 border border-slate-200 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 transition-colors flex items-center justify-center" title="Fatura ayarlarında düzenle">' +
      '<i class="fa-solid fa-pen text-xs"></i></a></div>' +
      inner +
      '</div>' +
      (tam
        ? ''
        : '<a href="#/ayarlar?sekme=fatura" class="mt-5 w-full py-2.5 rounded-lg text-sm font-bold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors inline-flex items-center justify-center">' +
          '<i class="fa-solid fa-triangle-exclamation mr-1.5"></i> Lütfen bilgileri tamamlayın</a>') +
      '</div>'
    );
  }

  function kampanyaBannerHtml(d) {
    var k = d && d.kampanya;
    if (!k) return '';
    if (typeof k === 'string') {
      if (!k.trim()) return '';
      return (
        '<div class="paket-kampanya-banner mb-0 rounded-2xl border overflow-hidden border-slate-200 bg-white">' +
        '<div class="p-4 sm:px-5 sm:py-3.5 flex items-center gap-3">' +
        '<div class="paket-kampanya-banner__icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-slate-100 text-slate-500"><i class="fa-solid fa-calendar-day"></i></div>' +
        '<h3 class="text-sm font-bold text-slate-800">' +
        esc(k) +
        '</h3></div></div>'
      );
    }
    var aktif = !!k.aktif_bugun;
    var etiket = String(k.etiket || k.ad || k.baslik || k.mesaj || '').trim();
    var aciklama = String(k.aciklama || '').trim();
    var tip = String(k.indirim_tipi || 'yuzde');
    var deger = Number(k.indirim_degeri || 0);
    var indirimMetin =
      tip === 'tutar'
        ? tl(deger) + ' TL indirim'
        : '%' + String(deger).replace(/\.0+$/, '') + ' indirim';
    if (aktif) {
      return (
        '<div class="paket-kampanya-banner mb-0 rounded-2xl border overflow-hidden border-emerald-200 bg-emerald-50/80">' +
        '<div class="p-4 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center gap-3">' +
        '<div class="paket-kampanya-banner__icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-emerald-600 text-white"><i class="fa-solid fa-calendar-day"></i></div>' +
        '<div class="flex-1 min-w-0"><p class="text-[10px] font-black uppercase tracking-widest text-emerald-700 mb-0.5">Bugün geçerli kampanya</p>' +
        '<h3 class="text-sm font-bold text-slate-900">' +
        esc(etiket || 'Özel indirim') +
        (deger > 0 ? ' <span class="text-emerald-700">· ' + esc(indirimMetin) + '</span>' : '') +
        '</h3>' +
        (aciklama ? '<p class="text-xs text-slate-600 mt-0.5">' + esc(aciklama) + '</p>' : '') +
        '</div></div></div>'
      );
    }
    if (!etiket && !k.gunler_metin) return '';
    return (
      '<div class="paket-kampanya-banner mb-0 rounded-2xl border overflow-hidden border-slate-200 bg-white">' +
      '<div class="p-4 sm:px-5 sm:py-3.5 flex items-center gap-3">' +
      '<div class="paket-kampanya-banner__icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-slate-100 text-slate-500"><i class="fa-solid fa-calendar-day"></i></div>' +
      '<div><p class="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-0.5">Yaklaşan fırsat</p>' +
      '<h3 class="text-sm font-bold text-slate-800">' +
      esc(String(k.gunler_metin || etiket || 'Kampanya')) +
      (deger > 0 ? ' · ' + esc(indirimMetin) : '') +
      '</h3></div></div></div>'
    );
  }

  function ozellikListeHtml(p) {
    var tier = String(p.tier || '');
    var items = (p.ozellikler || []).map(ozellikSatir).filter(Boolean);
    var gorunur = [];
    var ekstra = [];
    var sayac = 0;
    items.forEach(function (oz) {
      if (oz.tip === 'lead' || oz.tip === 'baslik' || sayac < 5) {
        gorunur.push(oz);
        if (oz.tip !== 'lead' && oz.tip !== 'baslik') sayac++;
      } else ekstra.push(oz);
    });
    var head =
      tier === 'business'
        ? { etiket: 'Kurumsal kapsam', cls: 'text-slate-600 border-slate-200', ikon: 'fa-building', kutu: 'bg-slate-100' }
        : tier === 'profesyonel'
          ? { etiket: 'Profesyonel kapsam', cls: 'text-violet-600 border-violet-100', ikon: 'fa-crown', kutu: 'bg-violet-50' }
          : { etiket: 'Tüm modüller dahil', cls: 'text-emerald-600 border-emerald-100', ikon: 'fa-grid-2', kutu: 'bg-emerald-50' };
    function li(oz) {
      if (oz.tip === 'baslik') {
        return (
          '<li class="pt-3 first:pt-0 pb-0.5"><p class="text-[10px] font-bold uppercase tracking-widest text-slate-400">' +
          esc(oz.baslik) +
          '</p></li>'
        );
      }
      var lead = oz.tip === 'lead';
      return (
        '<li class="flex items-start gap-2.5 text-[13px] font-medium leading-relaxed ' +
        (lead ? 'text-indigo-900 bg-indigo-50/60 rounded-lg px-2.5 py-2 border border-indigo-100/80' : 'text-slate-600') +
        '"><span class="mt-[2px] w-5 h-5 rounded flex items-center justify-center shrink-0 ' +
        head.kutu +
        '"><i class="fa-solid ' +
        esc(oz.ikon) +
        ' text-[10px] text-emerald-500"></i></span><span class="' +
        (lead ? 'font-bold' : '') +
        '">' +
        esc(oz.baslik) +
        '</span></li>'
      );
    }
    return (
      '<div class="paket-ozellik-liste mb-5 flex-1 flex flex-col min-h-0">' +
      '<p class="text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-2 border-b pb-2 ' +
      head.cls +
      '"><i class="fa-solid ' +
      head.ikon +
      ' text-xs"></i> ' +
      esc(head.etiket) +
      '</p><ul class="space-y-2.5 paket-ozellik-gorunur">' +
      gorunur.map(li).join('') +
      '</ul>' +
      (ekstra.length
        ? '<ul class="space-y-2.5 paket-ozellik-ekstra hidden mt-3 pt-3 border-t border-slate-100">' +
          ekstra.map(li).join('') +
          '</ul>'
        : '') +
      '</div>'
    );
  }

  function ayKutuHtml(p, d) {
    var yuzde = yillikYuzde(d);
    var aylar = [1, 3, 6, 12];
    var secili = Number((pk.aySecim && pk.aySecim[p.id]) || 1);
    if (aylar.indexOf(secili) < 0) secili = 1;
    var fiyat = fiyatHesapla(p.aylik, secili, yuzde);
    var chips = aylar
      .map(function (m) {
        var meta = ayChipMeta(m, yuzde);
        var on = m === secili;
        var cls = 'paket-ay-chip' + (on ? ' is-active' : '') + (meta.indirimli ? ' is-discount' : '') + (meta.onerilen ? ' is-recommended' : '');
        var tag = '';
        if (meta.onerilen) tag = '<span class="paket-ay-chip-tag">Önerilen</span>';
        else if (meta.indirimli) tag = '<span class="paket-ay-chip-tag paket-ay-chip-tag--sale">−%' + yuzde + '</span>';
        return (
          '<button type="button" class="' +
          cls +
          '" data-pk-ay="' +
          m +
          '" data-pk-id="' +
          p.id +
          '" aria-pressed="' +
          (on ? 'true' : 'false') +
          '">' +
          tag +
          '<span class="paket-ay-chip-title">' +
          esc(meta.baslik) +
          '</span>' +
          (meta.alt ? '<span class="paket-ay-chip-sub">' + esc(meta.alt) + '</span>' : '') +
          '</button>'
        );
      })
      .join('');
    return (
      '<div class="paket-abonelik-kutu paket-ay-kutu" data-pk-ay-kutu="' +
      p.id +
      '" data-aylik="' +
      esc(String(p.aylik || 0)) +
      '">' +
      '<input type="hidden" name="satilan_ay" value="' +
      secili +
      '" class="paket-satilan-ay-input">' +
      '<div class="paket-abonelik-head"><div class="paket-abonelik-head-icon" aria-hidden="true"><i class="fa-solid fa-calendar-days"></i></div>' +
      '<div><p class="paket-abonelik-label">Abonelik süresi</p>' +
      '<p class="paket-abonelik-hint">Süreyi seçin; tutar anında güncellenir</p></div></div>' +
      '<div class="paket-abonelik-chips" style="--chip-cols: 4;" role="group">' +
      chips +
      '</div>' +
      '<div class="paket-abonelik-ozet"><div class="paket-abonelik-ozet-sol">' +
      '<span class="paket-abonelik-ozet-label">Ödenecek tutar</span>' +
      '<div class="paket-abonelik-fiyat-row">' +
      '<span class="paket-abonelik-fiyat">₺<span class="paket-toplam-goster">' +
      tl(fiyat.toplam) +
      '</span></span>' +
      '<span class="paket-abonelik-fiyat-ham paket-indirim-satir' +
      (fiyat.indirim > 0 ? '' : ' hidden') +
      '">₺<span class="paket-ham-toplam">' +
      tl(fiyat.ham) +
      '</span></span></div>' +
      '<p class="paket-abonelik-efektif"><span class="paket-abonelik-efektif-val">₺<span class="paket-aylik-goster">' +
      tl(fiyat.indirim > 0 ? fiyat.efektif : p.aylik) +
      '</span></span><span class="paket-abonelik-efektif-unit">/ ay</span>' +
      (fiyat.indirim > 0 ? '<span class="paket-abonelik-efektif-badge">efektif fiyat</span>' : '') +
      '</p></div>' +
      '<div class="paket-abonelik-indirim paket-indirim-badge' +
      (fiyat.indirim > 0 ? '' : ' hidden') +
      '"><i class="fa-solid fa-percent"></i><div>' +
      '<span class="paket-abonelik-indirim-bas">%' +
      yuzde +
      ' yıllık indirim</span>' +
      '<span class="paket-abonelik-indirim-alt">−₺' +
      tl(fiyat.indirim) +
      ' tasarruf</span></div></div></div></div>'
    );
  }

  function planKartHtml(p, d) {
    var kenar = p.mevcut
      ? 'paket-plan-kart--current'
      : p.onerilen
        ? 'paket-plan-kart--recommended'
        : p.teklif_paketi
          ? 'paket-plan-kart--business'
          : 'paket-plan-kart--default';
    var footer;
    if (p.teklif_paketi) {
      var konu = encodeURIComponent('GaziMenu Business Paket Teklif Talebi');
      var govde = encodeURIComponent(
        'Merhaba,\n\n' + (p.paket_adi || 'Business Paket') + ' için fiyat teklifi almak istiyorum.\n\nİşletme adı:\nTelefon:\n\nTeşekkürler.'
      );
      footer =
        '<div class="paket-iletisim-cta space-y-3">' +
        '<div class="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center">' +
        '<p class="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Fiyatlandırma</p>' +
        '<p class="text-lg font-black text-slate-800">Özel teklif</p>' +
        '<p class="text-xs text-slate-500 mt-1">İhtiyacınıza göre hazırlanır</p></div>' +
        '<a href="mailto:destek@gazimenu.com.tr?subject=' +
        konu +
        '&body=' +
        govde +
        '" class="flex w-full items-center justify-center gap-2 py-3.5 rounded-xl font-bold text-sm bg-slate-900 text-white hover:bg-slate-800 transition-colors">' +
        '<i class="fa-solid fa-envelope"></i> Teklif Alın — İletişime Geçin</a>' +
        '<div class="grid grid-cols-2 gap-2 text-center">' +
        '<a href="tel:+905308162738" class="py-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600">Ara</a>' +
        '<a href="https://wa.me/905308162738" target="_blank" rel="noopener" class="py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-700">WhatsApp</a>' +
        '</div></div>';
    } else if (d.iban_odeme) {
      footer =
        '<p class="text-sm font-bold text-amber-800 bg-amber-50 border border-amber-100 rounded-xl p-3">IBAN ödemesi web panelden tamamlanır.</p>';
    } else if (p.odenebilir) {
      footer =
        '<form class="pk-kart-odeme space-y-3" data-pk-form="' +
        p.id +
        '">' +
        ayKutuHtml(p, d) +
        '<button type="submit" class="w-full py-3.5 rounded-lg font-bold transition-all ' +
        (p.mevcut
          ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-md shadow-emerald-100'
          : 'bg-slate-900 text-white hover:bg-indigo-600 shadow-md shadow-slate-200') +
        '">' +
        (p.mevcut ? 'Süreyi Uzat' : 'Bu Pakete Geç') +
        '</button></form>';
    } else {
      footer = odemeKapaliKartHtml(d, { mevcut: !!p.mevcut });
    }
    return (
      '<article id="paket-kart-' +
      p.id +
      '" class="paket-plan-kart ' +
      kenar +
      '"' +
      (p.mevcut ? ' aria-current="true"' : '') +
      '>' +
      (p.mevcut ? '<span class="paket-plan-aktif-serit" aria-hidden="true"></span>' : '') +
      (p.onerilen ? '<span class="paket-plan-rozet paket-plan-rozet--recommended">Önerilen</span>' : '') +
      (p.teklif_paketi ? '<span class="paket-plan-rozet paket-plan-rozet--business">Kurumsal</span>' : '') +
      '<header class="paket-plan-head">' +
      (p.mevcut
        ? '<p class="paket-plan-aktif-etiket"><i class="fa-solid fa-circle-check" aria-hidden="true"></i> Aktif planınız</p>'
        : '') +
      '<p class="paket-plan-tier">' +
      esc(tierEtiket(p.tier)) +
      '</p>' +
      '<h4 class="paket-plan-title">' +
      esc(p.paket_adi) +
      '</h4>' +
      (p.teklif_paketi
        ? '<div class="paket-plan-price paket-plan-price--teklif"><span class="paket-plan-price-main">Özel fiyat</span><span class="paket-plan-price-sub">Teklif ile belirlenir</span></div>'
        : '<div class="paket-plan-price"><span class="paket-plan-price-main">₺' +
          tl(p.aylik) +
          '</span><span class="paket-plan-price-sub">/ ay</span></div>') +
      '</header>' +
      ozellikListeHtml(p) +
      '<footer class="paket-plan-footer">' +
      footer +
      '</footer></article>'
    );
  }

  /* ——— PAKET ——— */
  var pk = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'ABONELİK & FATURA',
    data: null,
    pay: null,
    aySecim: {},
    ozellikAcik: false,
  };
  function pkPost(f, t) {
    return L().posPost('/islem/paket-pos-islem.php', f || {}, t || 25000);
  }
  function pkGuncelleAyKutu(kutu, ay, d) {
    if (!kutu) return;
    ay = Number(ay) || 1;
    var aylik = Number(kutu.getAttribute('data-aylik') || 0);
    var yuzde = yillikYuzde(d);
    var fiyat = fiyatHesapla(aylik, ay, yuzde);
    var hid = kutu.querySelector('.paket-satilan-ay-input');
    if (hid) hid.value = String(ay);
    var tot = kutu.querySelector('.paket-toplam-goster');
    if (tot) tot.textContent = tl(fiyat.toplam);
    var ham = kutu.querySelector('.paket-ham-toplam');
    if (ham) ham.textContent = tl(fiyat.ham);
    var hamRow = kutu.querySelector('.paket-indirim-satir');
    if (hamRow) hamRow.classList.toggle('hidden', !(fiyat.indirim > 0));
    var aylikEl = kutu.querySelector('.paket-aylik-goster');
    if (aylikEl) aylikEl.textContent = tl(fiyat.indirim > 0 ? fiyat.efektif : aylik);
    var badge = kutu.querySelector('.paket-abonelik-efektif-badge');
    if (badge) badge.classList.toggle('hidden', !(fiyat.indirim > 0));
    var ind = kutu.querySelector('.paket-indirim-badge');
    if (ind) {
      ind.classList.toggle('hidden', !(fiyat.indirim > 0));
      var alt = ind.querySelector('.paket-abonelik-indirim-alt');
      if (alt) alt.textContent = '−₺' + tl(fiyat.indirim) + ' tasarruf';
    }
    kutu.querySelectorAll('.paket-ay-chip').forEach(function (chip) {
      var on = Number(chip.getAttribute('data-pk-ay')) === ay;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function pkPaint() {
    var d = pk.data || {};
    var i = d.isletme || {};
    var kalan = Number(i.kalan_gun || 0);
    var paketler = d.paketler || [];
    var html =
      '<div class="paket-sayfa-wrap">' +
      '<header class="paket-sayfa-baslik flex flex-col md:flex-row justify-between items-start md:items-center gap-4">' +
      '<div class="min-w-0"><h1 class="text-xl sm:text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">' +
      '<span class="w-9 h-9 sm:w-10 sm:h-10 bg-indigo-600 text-white rounded-xl flex items-center justify-center text-base sm:text-lg shadow-md shadow-indigo-200 shrink-0">' +
      '<i class="fa-solid fa-cube"></i></span>' +
      '<span class="min-w-0">Abonelik &amp; <span class="text-indigo-600">Fatura</span></span></h1>' +
      '<p class="paket-sayfa-baslik-alt text-slate-500 text-sm font-medium">İşletmenizin paket detaylarını, faturalarını ve ödeme geçmişini yönetin.</p></div></header>';

    if (!d.fatura_tam) {
      html +=
        '<div class="p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center gap-3 bg-amber-50 text-amber-900 border border-amber-200">' +
        '<div class="flex items-start gap-3 flex-1"><i class="fa-solid fa-file-invoice text-xl shrink-0 mt-0.5 text-amber-600"></i>' +
        '<div><p class="font-bold text-sm">Fatura bilgilerinizi giriniz</p>' +
        '<p class="text-xs font-medium text-amber-800/90 mt-0.5">Paket yenileme ve ödeme işlemleri için fatura bilgilerinizi tamamlamanız gerekir.</p></div></div>' +
        '<a href="#/ayarlar?sekme=fatura" class="shrink-0 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold">Fatura Bilgilerini Gir</a></div>';
    }
    if (kalan <= 0) {
      html +=
        '<div class="p-4 rounded-2xl flex items-start gap-3 bg-amber-50 text-amber-900 border border-amber-100">' +
        '<i class="fa-solid fa-clock text-xl shrink-0 mt-0.5"></i>' +
        '<div class="text-sm font-medium leading-relaxed"><p class="font-bold mb-1">Paket süreniz doldu</p>' +
        '<p>Yenileme ödemesi yapılmazsa aboneliğiniz paket bitişinden <strong>3 gün sonra otomatik iptal</strong> edilir. İade yapılmaz.</p></div></div>';
    }
    html +=
      '<div class="paket-ozet-grid">' +
      '<div class="bg-white rounded-2xl p-6 lg:p-8 border border-slate-200 flex flex-col justify-between relative overflow-hidden">' +
      '<div class="absolute -right-6 -top-6 bg-slate-50 w-32 h-32 rounded-full z-0 opacity-50"></div>' +
      '<div class="relative z-10"><div class="flex items-center justify-between mb-6">' +
      '<div class="flex items-center gap-3"><div class="w-10 h-10 rounded-lg flex items-center justify-center bg-indigo-50 text-indigo-600">' +
      '<i class="fa-solid fa-cube text-lg"></i></div><div>' +
      '<p class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Mevcut Paketiniz</p>' +
      '<h3 class="font-bold text-slate-800 text-base leading-tight">' +
      esc(i.paket_adi || 'Paket Yok') +
      '</h3></div></div>' +
      '<span class="px-3 py-1.5 rounded-lg text-xs font-bold ' +
      (kalan > 0 ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' : 'bg-red-50 text-red-600 border border-red-100') +
      '">' +
      (kalan > 0 ? 'AKTİF' : 'SÜRE BİTTİ') +
      '</span></div>' +
      '<div class="grid grid-cols-2 gap-4 mt-6">' +
      '<div class="bg-slate-50 rounded-xl p-4 border border-slate-100"><p class="text-[10px] font-black uppercase text-slate-400 mb-1">Bitiş Tarihi</p>' +
      '<p class="text-sm font-bold text-slate-700">' +
      fmtDate(i.paket_bitis) +
      '</p></div>' +
      '<div class="bg-slate-50 rounded-xl p-4 border border-slate-100"><p class="text-[10px] font-black uppercase text-slate-400 mb-1">Kalan Süre</p>' +
      '<p class="text-sm font-bold ' +
      (kalan < 5 ? 'text-rose-600' : 'text-emerald-600') +
      '">' +
      Math.max(0, kalan) +
      ' Gün</p></div></div></div></div>' +
      faturaKartHtml(d) +
      '</div>';

    html +=
      '<section class="paket-secenekleri-section">' +
      '<div class="paket-secenekleri-head"><div class="paket-secenekleri-head-sol">' +
      '<p class="paket-secenekleri-eyebrow">Planlar</p>' +
      '<h2 class="paket-secenekleri-title">Paket seçenekleri</h2>' +
      '<p class="paket-secenekleri-desc">İşletmenize uygun planı seçin. Standart ve Profesyonel online ödenebilir; Business için özel teklif alın.</p></div>' +
      '<div class="paket-secenekleri-head-sag">' +
      (yillikYuzde(d)
        ? '<span class="paket-secenekleri-badge"><i class="fa-solid fa-percent"></i> 12 ay+ %' +
          yillikYuzde(d) +
          ' indirim</span>'
        : '') +
      (paketler.length
        ? '<button type="button" class="paket-ozellik-global-toggle js-paket-ozellik-global-toggle" aria-expanded="' +
          (pk.ozellikAcik ? 'true' : 'false') +
          '"><span class="js-paket-ozellik-toggle-label">' +
          (pk.ozellikAcik ? 'Özellikleri gizle' : 'Tüm özellikleri görüntüle') +
          '</span><i class="fa-solid fa-chevron-down js-paket-ozellik-toggle-icon"></i></button>'
        : '') +
      '</div></div>' +
      '<div class="paket-plan-grid" data-plan-count="' +
      paketler.length +
      '">' +
      paketler.map(function (p) {
        return planKartHtml(p, d);
      }).join('') +
      '</div></section>';

    html += kampanyaBannerHtml(d);

    html += '<div class="paket-alt-grid">';
    html +=
      '<div class="bg-white rounded-2xl p-6 lg:p-8 border border-slate-200 shadow-sm flex flex-col">' +
      '<div class="flex items-center justify-between mb-6"><div class="flex items-center gap-3">' +
      '<div class="w-10 h-10 rounded-lg flex items-center justify-center bg-slate-50 text-slate-500"><i class="fa-solid fa-clock-rotate-left text-lg"></i></div>' +
      '<h3 class="font-bold text-slate-800 text-base">Paket Alım Geçmişi</h3></div></div>';
    if (!(d.odeme_gecmisi || []).length) {
      html +=
        '<div class="text-center py-8 bg-slate-50 rounded-xl border border-slate-100 border-dashed flex-1 flex flex-col items-center justify-center">' +
        '<i class="fa-solid fa-receipt text-2xl text-slate-300 mb-2"></i>' +
        '<p class="text-sm text-slate-500 font-medium">Henüz paket ödemesi bulunmuyor.</p></div>';
    } else {
      html += '<div class="space-y-3 flex-1 overflow-y-auto max-h-[300px] pr-2">';
      (d.odeme_gecmisi || []).forEach(function (o) {
        html +=
          '<div class="bg-slate-50 border border-slate-100 rounded-xl p-4 flex items-center justify-between">' +
          '<div><p class="text-sm font-bold text-slate-700 mb-0.5">' +
          esc(o.paket_adi || 'Paket Ödemesi') +
          '</p><div class="flex items-center gap-2 text-[11px] font-medium text-slate-500">' +
          '<span><i class="fa-regular fa-calendar mr-1"></i> ' +
          fmtDateTime(o.odeme_tarihi) +
          '</span><span class="text-slate-300">•</span><span>İşlem: ' +
          esc(o.islem_no || '-') +
          '</span></div></div>' +
          '<div class="text-sm font-black text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-lg">₺' +
          tl(o.tutar) +
          '</div></div>';
      });
      html += '</div>';
    }
    html += '</div>';

    html +=
      '<div class="bg-white rounded-2xl p-6 lg:p-8 border border-slate-200 shadow-sm flex flex-col">' +
      '<div class="flex items-center justify-between mb-6"><div class="flex items-center gap-3">' +
      '<div class="w-10 h-10 rounded-lg flex items-center justify-center bg-slate-50 text-slate-500"><i class="fa-solid fa-file-invoice-dollar text-lg"></i></div>' +
      '<h3 class="font-bold text-slate-800 text-base">E-Faturalar</h3></div></div>';
    if (!(d.faturalar || []).length) {
      html +=
        '<div class="text-center py-8 bg-slate-50 rounded-xl border border-slate-100 border-dashed flex-1 flex flex-col items-center justify-center">' +
        '<i class="fa-solid fa-file-excel text-2xl text-slate-300 mb-2"></i>' +
        '<p class="text-sm text-slate-500 font-medium">Henüz fatura kaydı bulunmuyor.</p>' +
        '<p class="text-xs text-slate-400 mt-1">Ödeme sonrası e-faturanız otomatik kesilir ve burada görünür.</p></div>';
    } else {
      html += '<div class="space-y-3 flex-1 overflow-y-auto max-h-[300px] pr-2">';
      (d.faturalar || []).forEach(function (x) {
        var ds = String(x.durum || '').toLowerCase();
        var tag =
          ds.indexOf('iptal') === 0 || ds.indexOf('fail') === 0
            ? '<span class="px-2 py-0.5 bg-rose-100 text-rose-700 rounded text-[9px] uppercase tracking-wider">İptal</span>'
            : ds === 'bekliyor'
              ? '<span class="px-2 py-0.5 bg-amber-100 text-amber-700 rounded text-[9px] uppercase tracking-wider">Kesiliyor</span>'
              : '<span class="px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded text-[9px] uppercase tracking-wider">Kesildi</span>';
        html +=
          '<div class="bg-slate-50 border border-slate-100 rounded-xl p-4 flex items-center justify-between gap-3">' +
          '<div><div class="text-sm font-bold text-slate-700 mb-0.5 flex items-center gap-2">' +
          esc(x.belge_no || 'FAT-' + x.id) +
          ' ' +
          tag +
          '</div><div class="text-[11px] font-medium text-slate-500"><span><i class="fa-regular fa-calendar"></i> ' +
          fmtDate(x.fatura_tarihi) +
          '</span>' +
          (x.mail_gonderildi_at
            ? ' <span class="text-emerald-600"><i class="fa-solid fa-envelope-circle-check"></i> E-posta gönderildi</span>'
            : '') +
          '</div></div>' +
          '<div class="text-right flex flex-col items-end gap-1.5">' +
          '<div class="text-sm font-black text-slate-800 bg-white px-2 py-1 rounded border border-slate-200">' +
          tl(x.tutar) +
          ' ' +
          esc(x.para_birimi || 'TRY') +
          '</div>' +
          (x.pdf_href
            ? '<button type="button" data-pk-pdf="' +
              esc(x.pdf_href) +
              '" class="text-[10px] text-indigo-600 font-bold inline-flex items-center gap-1 bg-indigo-50 px-2 py-1 rounded"><i class="fa-solid fa-file-pdf"></i> PDF</button>'
            : '') +
          '</div></div>';
      });
      html += '</div>';
    }
    html += '</div></div></div>';

    if (pk.pay) {
      html +=
        '<div class="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/50"><div class="bg-white rounded-3xl max-w-md w-full p-6 max-h-[90vh] overflow-y-auto">' +
        '<div class="flex justify-between mb-3"><h2 class="font-black text-slate-800">Paket ödemesi</h2><button type="button" data-pk-kapat class="w-8 h-8 rounded-full bg-slate-100">×</button></div>' +
        '<p class="text-sm text-slate-500 mb-4">' +
        esc(pk.pay.ad) +
        (pk.pay.mevcut ? ' — süre uzatma' : ' — geçiş') +
        ' · ' +
        esc(String(pk.pay.ay || 1)) +
        ' ay</p>';
      if (d.iban_odeme) {
        html += '<p class="text-sm font-bold text-amber-800 bg-amber-50 border border-amber-100 rounded-xl p-3">IBAN ödemesi web panelden tamamlanır.</p>';
      } else {
        html +=
          '<form id="pkOdemeForm" class="space-y-3">' +
          '<input type="hidden" name="satilan_ay" value="' +
          esc(String(pk.pay.ay || 1)) +
          '">' +
          (d.paynkolay ? '<p class="text-xs text-slate-500">Kart bilgisi ödeme sayfasında alınır.</p>' : cardFields()) +
          '<button type="submit" class="w-full py-3 rounded-xl bg-emerald-600 text-white font-black text-sm">Ödemeye devam</button></form>';
      }
      html += '</div></div>';
    }
    paint(pk, html);
    if (pk.ozellikAcik && pk.rootEl) {
      pk.rootEl.querySelectorAll('.paket-ozellik-ekstra').forEach(function (el) {
        el.classList.remove('hidden');
      });
    }
  }
  function pkLoad() {
    pkPost({ islem: 'liste' })
      .then(function (d) {
        if (!ok(d)) {
          paint(pk, '<p class="font-bold text-rose-600">' + esc(failMsg(d, 'Yüklenemedi')) + '</p>');
          return;
        }
        pk.data = d;
        pkPaint();
      })
      .catch(function () {
        paint(pk, '<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }
  pk.onClick = function (e) {
    if (e.target.closest('[data-pk-kapat]')) {
      pk.pay = null;
      pkPaint();
      return;
    }
    var ext = e.target.closest('a[href^="http"], a[href^="mailto:"], a[href^="tel:"]');
    if (ext) {
      e.preventDefault();
      openUrl(ext.getAttribute('href'));
      return;
    }
    var tog = e.target.closest('.js-paket-ozellik-global-toggle');
    if (tog) {
      pk.ozellikAcik = !pk.ozellikAcik;
      var acik = pk.ozellikAcik;
      tog.setAttribute('aria-expanded', acik ? 'true' : 'false');
      var lab = tog.querySelector('.js-paket-ozellik-toggle-label');
      if (lab) lab.textContent = acik ? 'Özellikleri gizle' : 'Tüm özellikleri görüntüle';
      (pk.rootEl || document).querySelectorAll('.paket-ozellik-ekstra').forEach(function (el) {
        el.classList.toggle('hidden', !acik);
      });
      return;
    }
    var chip = e.target.closest('[data-pk-ay]');
    if (chip) {
      e.preventDefault();
      var pid = chip.getAttribute('data-pk-id');
      var ay = Number(chip.getAttribute('data-pk-ay')) || 1;
      pk.aySecim[pid] = ay;
      pkGuncelleAyKutu(chip.closest('.paket-abonelik-kutu'), ay, pk.data || {});
      return;
    }
    var pdf = e.target.closest('[data-pk-pdf]');
    if (pdf) {
      openUrl(pdf.getAttribute('data-pk-pdf'));
      return;
    }
  };
  pk.onChange = noop;
  function pkOdemeBaslat(paketId, satilanAy, kart) {
    kart = kart || {};
    pkPost(
      {
        islem: 'paket_odeme_baslat',
        paket_id: paketId,
        satilan_ay: satilanAy || '1',
        card_owner: kart.card_owner || '',
        card_no: kart.card_no || '',
        card_month: kart.card_month || '',
        card_year: kart.card_year || '',
        card_cvv: kart.card_cvv || '',
      },
      45000
    )
      .then(function (res) {
        if (res && res.status === 'success' && res.html_3d) {
          inject3d(res.html_3d);
          return;
        }
        toast(failMsg(res, 'Ödeme başlatılamadı'), 'error');
      })
      .catch(function () {
        toast('Sunucuya ulaşılamadı', 'error');
      });
  }
  pk.onSubmit = function (e) {
    e.preventDefault();
    var kartForm = e.target.closest('[data-pk-form]');
    if (kartForm) {
      var id = kartForm.getAttribute('data-pk-form');
      var ayInp = kartForm.querySelector('.paket-satilan-ay-input');
      var ay = (ayInp && ayInp.value) || pk.aySecim[id] || '1';
      var p = ((pk.data && pk.data.paketler) || []).find(function (x) {
        return String(x.id) === String(id);
      });
      if (pk.data && pk.data.paynkolay) {
        pkOdemeBaslat(id, ay, {});
        return;
      }
      pk.pay = {
        id: id,
        ad: p ? p.paket_adi : '',
        aylik: p ? p.aylik : 0,
        ay: ay,
        mevcut: !!(p && p.mevcut),
      };
      pkPaint();
      return;
    }
    var form = e.target.closest('#pkOdemeForm');
    if (!form || !pk.pay) return;
    var f = fdFields(form);
    pkOdemeBaslat(pk.pay.id, f.satilan_ay || pk.pay.ay || '1', f);
  };
  var pkLife = bindPage(pk, pkLoad);

  /* ——— TEKLİFLER ——— */
  var tk = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'TEKLİFLERİM',
    data: null,
    secili: null,
    secimler: {},
  };
  function tkPost(f, t) {
    return L().posPost('/islem/teklif-pos-islem.php', f || {}, t || 25000);
  }
  function tkSeciliListe() {
    var ids = [];
    Object.keys(tk.secimler).forEach(function (id) {
      if (tk.secimler[id]) ids.push(id);
    });
    return ids;
  }
  function tkPaint() {
    var d = tk.data || {};
    var list = d.teklifler || [];
    var html = '';
    if (!d.fatura_tam) {
      html +=
        '<div class="mb-4 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm font-medium">Ödeme için fatura bilgisi gerekir. <a href="#/ayarlar?sekme=fatura" class="font-black text-amber-800 underline">Tamamla</a></div>';
    }
    if (!list.length) {
      html += '<div class="bg-white rounded-3xl border p-10 text-center"><p class="font-black">Henüz teklif yok</p><p class="text-sm text-slate-500 mt-2">Yönetici size özel teklif oluşturduğunda burada görünür.</p></div>';
      paint(tk, html);
      return;
    }
    html += '<div class="grid grid-cols-1 lg:grid-cols-3 gap-5"><div class="space-y-3">';
    list.forEach(function (t) {
      var on = tk.secili && String(tk.secili.id) === String(t.id);
      html +=
        '<div class="bg-white rounded-2xl border p-4 ' +
        (on ? 'ring-2 ring-indigo-400' : '') +
        '"><label class="flex gap-3 items-start"><input type="checkbox" class="mt-1" data-tk-check="' +
        t.id +
        '" ' +
        (tk.secimler[t.id] ? 'checked' : '') +
        ' data-odenebilir="' +
        (t.odenebilir ? '1' : '0') +
        '"><button type="button" data-tk-ac="' +
        t.id +
        '" class="flex-1 text-left min-w-0"><p class="font-black truncate">' +
        esc(t.baslik) +
        '</p><p class="text-[11px] text-slate-400">#' +
        t.id +
        ' · ' +
        fmtDate(t.created_at) +
        '</p><p class="font-black mt-1">₺' +
        tl(t.tutar) +
        '</p>' +
        (t.odenen > 0 && t.kalan > 0.009 ? '<p class="text-xs text-indigo-600 font-bold">Kalan ₺' + tl(t.kalan) + '</p>' : '') +
        '<span class="inline-block mt-2 text-[10px] font-black uppercase px-2 py-0.5 rounded-lg bg-slate-100">' +
        esc(t.durum_label) +
        '</span></button></label></div>';
    });
    html += '</div><div class="lg:col-span-2 space-y-4">';
    if (!tk.secili) {
      html += '<div class="bg-white rounded-3xl border p-10 text-center text-slate-500 font-bold">Soldan bir teklif seçin</div>';
    } else {
      var s = tk.secili;
      html +=
        '<div class="bg-white rounded-3xl border p-6"><div class="flex justify-between gap-3 mb-4"><div><p class="text-xs text-slate-400 font-bold">' +
        esc(s.saglayici_adi || '') +
        '</p><h2 class="text-xl font-black">' +
        esc(s.baslik) +
        '</h2></div><span class="text-[10px] font-black uppercase px-2 py-1 rounded-lg bg-slate-100 h-fit">' +
        esc(s.durum_label) +
        '</span></div>' +
        (s.not ? '<p class="text-sm text-slate-600 mb-4 whitespace-pre-wrap">' + esc(s.not) + '</p>' : '') +
        '<div class="space-y-2 mb-4">';
      (s.kalemler || []).forEach(function (k) {
        var ad = k.ad || k.baslik || k.urun || k.aciklama || 'Kalem';
        var tut = k.tutar || k.toplam || k.fiyat || 0;
        html +=
          '<div class="flex justify-between text-sm border-b border-slate-100 py-2"><span>' +
          esc(ad) +
          (k.adet ? ' × ' + k.adet : '') +
          '</span><span class="font-bold">₺' +
          tl(tut) +
          '</span></div>';
      });
      html +=
        '</div><div class="flex justify-between font-black"><span>Toplam</span><span>₺' +
        tl(s.tutar) +
        '</span></div>' +
        (s.odenen > 0 ? '<p class="text-xs text-slate-500 mt-2">Ödenen ₺' + tl(s.odenen) + ' · Kalan ₺' + tl(s.kalan) + '</p>' : '') +
        '</div>';
    }
    var ids = tkSeciliListe();
    var odenebilirIds = ids.filter(function (id) {
      var row = list.find(function (x) {
        return String(x.id) === String(id);
      });
      return row && row.odenebilir;
    });
    var toplamKalan = 0;
    odenebilirIds.forEach(function (id) {
      var row = list.find(function (x) {
        return String(x.id) === String(id);
      });
      if (row) toplamKalan += Number(row.kalan || 0);
    });
    if (odenebilirIds.length && d.satin_alabilir && d.fatura_tam && d.param_ready) {
      html +=
        '<div class="bg-white rounded-3xl border p-6"><h3 class="font-black mb-1">Seçili teklifleri öde</h3><p class="text-sm text-slate-500 mb-4">' +
        odenebilirIds.length +
        ' teklif · ₺' +
        tl(toplamKalan) +
        '</p>';
      if (d.iban_odeme) {
        html += '<p class="text-sm font-bold text-amber-800 bg-amber-50 border border-amber-100 rounded-xl p-3">IBAN ödemesi web panelden tamamlanır.</p>';
      } else {
        html +=
          '<form id="tkOdemeForm" class="space-y-3">' +
          odenebilirIds
            .map(function (id) {
              return '<input type="hidden" name="teklif_ids[]" value="' + esc(id) + '">';
            })
            .join('') +
          (d.kismi_odeme && odenebilirIds.length === 1
            ? '<label class="text-xs font-black uppercase text-slate-400">Kısmi tutar (opsiyonel)<input name="odeme_tutar" type="number" step="0.01" class="mt-1 w-full px-3 py-2 border rounded-xl text-sm"></label>'
            : '') +
          cardFields() +
          '<button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 text-white font-black text-sm">Ödemeyi başlat</button></form>';
      }
      html += '</div>';
    } else if (
      (odenebilirIds.length || (tk.secili && tk.secili.odenebilir)) &&
      (d.fatura_tam === false || d.param_ready === false || d.satin_alabilir === false)
    ) {
      html +=
        '<div class="bg-white rounded-3xl border p-6"><h3 class="font-black mb-3">Ödeme</h3>' +
        odemeKapaliKutuHtml(d) +
        '</div>';
    } else if (ids.length) {
      html +=
        '<div class="bg-white rounded-3xl border p-6"><h3 class="font-black mb-3">Ödeme</h3>' +
        odemeKapaliKutuHtml(d, { teklif: true }) +
        '</div>';
    }
    html += '</div></div>';
    paint(tk, html);
  }
  function tkLoad() {
    tkPost({ islem: 'liste' })
      .then(function (d) {
        if (!ok(d)) {
          paint(tk, '<p class="font-bold text-rose-600">' + esc(failMsg(d, 'Yüklenemedi')) + '</p>');
          return;
        }
        tk.data = d;
        if (tk.query && tk.query.id) {
          tk.secili = (d.teklifler || []).find(function (x) {
            return String(x.id) === String(tk.query.id);
          }) || tk.secili;
          if (tk.secili && tk.secili.odenebilir) tk.secimler[tk.secili.id] = true;
        } else if (tk.secili) {
          tk.secili = (d.teklifler || []).find(function (x) {
            return String(x.id) === String(tk.secili.id);
          }) || tk.secili;
        }
        tkPaint();
      })
      .catch(function () {
        paint(tk, '<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }
  tk.onClick = function (e) {
    var ac = e.target.closest('[data-tk-ac]');
    if (ac) {
      var id = ac.getAttribute('data-tk-ac');
      tk.secili = ((tk.data && tk.data.teklifler) || []).find(function (x) {
        return String(x.id) === String(id);
      });
      tkPaint();
    }
  };
  tk.onChange = function (e) {
    var cb = e.target.closest('[data-tk-check]');
    if (!cb) return;
    tk.secimler[cb.getAttribute('data-tk-check')] = cb.checked;
    tkPaint();
  };
  tk.onSubmit = function (e) {
    e.preventDefault();
    var form = e.target.closest('#tkOdemeForm');
    if (!form) return;
    var f = fdFields(form);
    var payload = {
      islem: 'teklif_odeme_baslat',
      teklif_ids: f.teklif_ids || [],
      odeme_tutar: f.odeme_tutar || '',
      card_owner: f.card_owner || '',
      card_no: f.card_no || '',
      card_month: f.card_month || '',
      card_year: f.card_year || '',
      card_cvv: f.card_cvv || '',
    };
    tkPost(payload, 45000).then(function (res) {
      if (res && res.status === 'success' && res.html_3d) {
        inject3d(res.html_3d);
        return;
      }
      toast(failMsg(res, 'Ödeme başlatılamadı'), 'error');
    }).catch(function () {
      toast('Sunucuya ulaşılamadı', 'error');
    });
  };
  var tkLife = bindPage(tk, tkLoad);

  /* ——— DAVET ——— */
  var dv = { destroyed: false, rootEl: null, tick: null, title: 'ARKADAŞINI DAVET ET', data: null };
  function dvPost(f) {
    return L().posPost('/islem/davet-islem.php', f || {});
  }
  function dvPaint() {
    var d = dv.data || {};
    var html =
      '<p class="text-sm text-slate-500 mb-6 max-w-2xl">Referans kodunuzu paylaşın; davet ettiğiniz işletme ilk paket ödemesini yaptığında 1 ay ücretsiz üyelik kazanırsınız.</p>' +
      '<div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">' +
      '<div class="bg-white rounded-[28px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Toplam davet</p><p class="text-2xl font-black">' +
      (d.toplam || 0) +
      '</p></div>' +
      '<div class="bg-white rounded-[28px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Aktif işletme</p><p class="text-2xl font-black">' +
      (d.aktif || 0) +
      '</p></div>' +
      '<div class="rounded-[28px] p-5 text-white" style="background:linear-gradient(135deg,#4f46e5,#7c3aed)"><p class="text-xs font-black text-white/70 uppercase">Kazanılan ödül</p><p class="text-2xl font-black">' +
      (d.odul_ay || 0) +
      ' ay</p></div></div>' +
      '<div class="grid grid-cols-1 xl:grid-cols-3 gap-6"><div class="bg-white rounded-[28px] border p-6">' +
      '<h3 class="font-black mb-4">Davet paylaş</h3>' +
      '<div class="rounded-2xl p-4 text-white mb-4" style="background:linear-gradient(135deg,#4f46e5,#7c3aed)"><p class="text-[10px] font-black uppercase text-indigo-100 mb-2">Davet kodunuz</p>' +
      '<p class="text-2xl font-black tracking-widest break-all">' +
      esc(d.davet_kodu || '—') +
      '</p><button type="button" data-dv-kod class="mt-4 w-full py-3 rounded-xl bg-white/20 text-xs font-black uppercase">Kodu kopyala</button></div>' +
      '<div class="p-4 bg-slate-50 rounded-2xl border mb-4"><p class="text-[10px] font-black text-slate-400 uppercase mb-2">Kayıt linki</p><p class="text-xs text-slate-600 break-all">' +
      esc(d.kayit_link || '') +
      '</p><button type="button" data-dv-link class="mt-3 w-full py-3 rounded-xl bg-indigo-600 text-white text-xs font-black uppercase">Linki kopyala</button></div>' +
      '<p class="text-xs text-violet-900/80 font-medium">Kodu WhatsApp, e-posta veya sosyal medyada paylaşabilirsiniz.</p></div>' +
      '<div class="xl:col-span-2 space-y-5"><div class="bg-white rounded-[28px] border p-6"><h3 class="font-black mb-3">Nasıl çalışır?</h3>' +
      '<ul class="space-y-3 text-sm text-slate-600"><li><strong>Davet kodunuzu paylaşın</strong> — kayıt olurken bu kod veya link kullanılır.</li>' +
      '<li><strong>Kayıt tamamlanır</strong> — işletme davet listenize eklenir.</li>' +
      '<li><strong>Ödül</strong> — ilk paket satın alımında hesabınıza 1 ay ücretsiz eklenir.</li></ul></div>' +
      '<div class="bg-white rounded-[28px] border overflow-hidden"><div class="px-6 py-4 border-b flex justify-between"><h3 class="font-black">Davet ettiğiniz işletmeler</h3><span class="text-xs font-bold text-slate-400">' +
      (d.liste || []).length +
      ' kayıt</span></div>';
    if (!(d.liste || []).length) {
      html += '<p class="p-10 text-center text-sm text-slate-500 font-bold">Henüz davet ettiğiniz işletme yok</p>';
    } else {
      (d.liste || []).forEach(function (r) {
        html +=
          '<div class="px-6 py-4 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2"><div><p class="font-bold">' +
          esc(r.isletme_adi || '') +
          '</p><p class="text-xs text-slate-400">' +
          fmtDate(r.kayit_tarihi) +
          '</p></div><div class="flex items-center gap-2"><span class="text-[10px] font-black uppercase px-2 py-1 rounded-full ' +
          (r.durum === 'aktif' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500') +
          '">' +
          esc(r.durum || '-') +
          '</span><span class="text-xs font-bold ' +
          (Number(r.odul_verildi) > 0 ? 'text-emerald-600' : 'text-slate-400') +
          '">' +
          (Number(r.odul_verildi) > 0 ? '1 ay verildi' : 'İlk ödeme bekleniyor') +
          '</span></div></div>';
      });
    }
    html += '</div></div></div>';
    paint(dv, html);
  }
  function dvLoad() {
    dvPost({ islem: 'liste' })
      .then(function (d) {
        if (!ok(d)) {
          paint(dv, '<p class="font-bold text-rose-600">' + esc(failMsg(d, 'Yüklenemedi')) + '</p>');
          return;
        }
        dv.data = d;
        dvPaint();
      })
      .catch(function () {
        paint(dv, '<p class="font-bold text-rose-600">Sunucuya ulaşılamadı.</p>');
      });
  }
  dv.onClick = function (e) {
    if (e.target.closest('[data-dv-kod]')) {
      copyText((dv.data && dv.data.davet_kodu) || '');
      toast('Kod kopyalandı', 'success');
      return;
    }
    if (e.target.closest('[data-dv-link]')) {
      copyText((dv.data && dv.data.kayit_link) || '');
      toast('Link kopyalandı', 'success');
    }
  };
  dv.onChange = noop;
  dv.onSubmit = function (e) {
    e.preventDefault();
  };
  var dvLife = bindPage(dv, dvLoad);

  window.GmPages = window.GmPages || {};
  window.GmPages.paket = { name: 'paket', path: '/paket', mount: pkLife.mount, unmount: pkLife.unmount };
  window.GmPages.teklifler = { name: 'teklifler', path: '/teklifler', mount: tkLife.mount, unmount: tkLife.unmount };
  window.GmPages.davet = { name: 'davet', path: '/davet', mount: dvLife.mount, unmount: dvLife.unmount };
})(window, document);
