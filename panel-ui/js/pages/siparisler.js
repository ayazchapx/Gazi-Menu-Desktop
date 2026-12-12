/**
 * Siparişler — Pro Onay Merkezi (siparis-cek listele / onayla / iptal)
 */
(function (window, document) {
  'use strict';

  var BODY = 'gm-pro-siparisler-body';
  var state = {
    destroyed: false,
    personelId: 0,
    timer: null,
    tickTimer: null,
    liveDebounce: null,
    onLiveUpdated: null,
    confirmCb: null,
    lastCount: -1,
    lastMutfakOpen: -1,
    listeFp: '',
    lastListe: null,
    loading: false,
    mutfakTahta: null,
    boardFp: '',
  };

  function api() {
    return window.GmLocalApi;
  }

  function esc(s) {
    if (typeof window.GmEsc === 'function') return window.GmEsc(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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

  function isPlainOk(res) {
    if (res == null) return false;
    if (typeof res === 'string') {
      var t = String(res).trim();
      return t === 'ok' || /(^|\n)ok\s*$/i.test(t);
    }
    if (typeof res === 'object') {
      if (res.ok === true || res.durum === 'tamam' || res.durum === 'ok') return true;
      if (res.raw != null) {
        var r = String(res.raw).trim();
        if (r === 'ok' || /(^|\n)ok\s*$/i.test(r)) return true;
      }
      if (String(res.mesaj || '').trim() === 'ok') return true;
    }
    return false;
  }

  function plainError(res) {
    if (res == null) return 'İşlem başarısız';
    if (typeof res === 'string') return res.trim() || 'İşlem başarısız';
    if (res.raw != null && String(res.raw).trim()) return String(res.raw).trim();
    if (res.mesaj) return String(res.mesaj);
    if (res.hata) return String(res.hata);
    if (res.body) return String(res.body).trim() || 'İşlem başarısız';
    return 'İşlem başarısız';
  }

  function money(n) {
    var x = Number(n) || 0;
    try {
      return x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch (e) {
      return x.toFixed(2);
    }
  }

  function mediaSrc(path) {
    var p = String(path || '');
    if (!p) p = '/img/no-image.png';
    try {
      if (api() && typeof api().mediaUrl === 'function') return api().mediaUrl(p) || p;
    } catch (e) {}
    return p;
  }

  function bootSlug() {
    var boot = peekBoot();
    var s = String((boot && (boot.isletme_subdomain_slug || boot.subdomain_slug)) || '').trim();
    return s || 'default';
  }

  function mutfakImgUrl(gorsel) {
    var g = String(gorsel || '').trim();
    if (!g) return mediaSrc('/img/no-image.png');
    if (/^https?:\/\//i.test(g) || g.indexOf('//') === 0) return mediaSrc(g);
    if (g.charAt(0) === '/') return mediaSrc(g);
    return mediaSrc('/img/urunler/' + encodeURIComponent(bootSlug()) + '/' + encodeURIComponent(g));
  }

  function waitBadge(dk, tone) {
    var cls = 'text-slate-500 bg-slate-100';
    var icon = 'fa-clock';
    if (tone === 'late') {
      cls = 'text-rose-600 bg-rose-100 border border-rose-200 animate-pulse';
      icon = 'fa-clock-rotate-left';
    } else if (tone === 'warn') {
      cls = 'text-amber-600 bg-amber-100 border border-amber-200';
    }
    return (
      '<div class="px-2.5 py-1 rounded-lg flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider shrink-0 ' +
      cls +
      '"><i class="fa-solid ' +
      icon +
      '"></i> ' +
      esc(dk) +
      ' dk</div>'
    );
  }

  function kuponBadge(kod) {
    var k = String(kod || '').toUpperCase();
    var bg = 'bg-emerald-500';
    if (k.indexOf('STATU-') >= 0) bg = 'bg-indigo-600';
    else if (k.indexOf('JOKER') >= 0) bg = 'bg-violet-600';
    return (
      '<span class="' +
      bg +
      ' text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded-md">' +
      esc(k) +
      '</span>'
    );
  }

  function kalemFiyatHtml(k) {
    var net = Number(k.fiyat) || 0;
    var brut = Number(k.brut) || 0;
    if (k.hediye) {
      return (
        '<div class="flex flex-wrap items-center gap-1.5 justify-end">' +
        '<span class="bg-pink-500 text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded-md">HEDİYE</span>' +
        (brut > 0.009
          ? '<span class="text-slate-400 font-bold text-[10px] line-through">₺' + money(brut) + '</span>'
          : '') +
        '<span class="text-pink-600 font-black text-sm">Ücretsiz</span></div>'
      );
    }
    if ((Number(k.indirim) || 0) > 0 || k.kupon_kod) {
      return (
        '<div class="flex flex-wrap items-center gap-1.5 justify-end">' +
        kuponBadge(k.kupon_kod || 'İNDİRİM') +
        '<span class="text-slate-400 font-bold text-[10px] line-through">₺' +
        money(brut) +
        '</span>' +
        '<span class="text-indigo-600 font-black text-sm">₺' +
        money(net) +
        '</span></div>'
      );
    }
    return '<span class="text-slate-800 font-black text-sm">₺' + money(net) + '</span>';
  }

  function kalemSatirHtml(k) {
    var nargile = !!k.nargile;
    var theme = nargile ? 'fuchsia' : 'orange';
    var icon = nargile ? 'fa-wind' : 'fa-utensils';
    var ek = '';
    if (nargile && k.aromalar) {
      ek +=
        '<p class="text-[10px] font-bold text-slate-600 mt-1"><i class="fa-solid fa-flask text-fuchsia-400"></i> ' +
        esc(k.aromalar) +
        '</p>';
    }
    if (k.varyasyon_ozet) {
      ek +=
        '<p class="text-[10px] font-bold text-amber-700 mt-1"><i class="fa-solid fa-sliders text-amber-500"></i> ' +
        esc(k.varyasyon_ozet) +
        '</p>';
    }
    return (
      '<div class="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">' +
      '<div class="relative w-14 h-14 rounded-xl bg-white border border-slate-100 overflow-hidden shrink-0">' +
      '<img src="' +
      esc(mediaSrc(k.gorsel)) +
      '" class="w-full h-full object-cover" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src=\'' +
      esc(mediaSrc('/img/no-image.png')) +
      '\';">' +
      '<span class="absolute -top-0.5 -right-0.5 min-w-[1.25rem] h-5 px-1 bg-indigo-600 text-white rounded-full flex items-center justify-center font-black text-[9px] border border-white">x' +
      esc(k.adet || 1) +
      '</span></div>' +
      '<div class="flex-1 min-w-0"><div class="flex items-center gap-1.5 mb-0.5 flex-wrap">' +
      '<span class="text-[8px] font-black uppercase text-' +
      theme +
      '-600 bg-' +
      theme +
      '-50 px-1.5 py-0.5 rounded border border-' +
      theme +
      '-100"><i class="fa-solid ' +
      icon +
      '"></i> ' +
      esc(k.kategori || '') +
      '</span>' +
      (k.hizli
        ? '<span class="text-[8px] font-black uppercase text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-100"><i class="fa-solid fa-bolt"></i> Hızlı</span>'
        : '') +
      '</div><h4 class="font-extrabold text-xs uppercase text-slate-800 leading-tight truncate">' +
      esc(k.ad || '') +
      '</h4>' +
      ek +
      '</div><div class="text-right shrink-0 max-w-[42%]">' +
      kalemFiyatHtml(k) +
      '</div><div class="flex flex-col gap-1 shrink-0">' +
      '<button type="button" data-sip-act="onayla" data-id="' +
      esc(k.id) +
      '" class="w-9 h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center" title="Mutfağa aktar"><i class="fa-solid fa-arrow-right text-xs"></i></button>' +
      '<button type="button" data-sip-act="iptal" data-id="' +
      esc(k.id) +
      '" class="w-9 h-9 rounded-xl bg-white border border-rose-200 hover:bg-rose-500 hover:text-white text-rose-500 flex items-center justify-center" title="İptal"><i class="fa-solid fa-xmark text-xs"></i></button>' +
      '</div></div>'
    );
  }

  function masaKartHtml(g) {
    var satirlar = (g.kalemler || []).map(kalemSatirHtml).join('');
    return (
      '<div class="order-card bg-white p-5 rounded-[32px] shadow-sm border border-slate-200 relative overflow-hidden flex flex-col group">' +
      '<div class="flex justify-between items-start gap-3 mb-4"><div>' +
      '<p class="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Masa</p>' +
      '<span class="bg-slate-900 text-white px-4 py-2 rounded-xl text-base font-black tracking-wide inline-block shadow-md">' +
      esc(g.masa_adi || '') +
      '</span><p class="text-[10px] font-bold text-slate-500 mt-2">' +
      esc(g.adet || 0) +
      ' kalem sipariş</p></div>' +
      waitBadge(g.dk, g.tone) +
      '</div><div class="space-y-2 mb-4 max-h-[min(52vh,420px)] overflow-y-auto pr-1">' +
      satirlar +
      '</div><div class="flex items-center justify-between pt-3 border-t border-slate-100 mb-3">' +
      '<span class="text-[9px] font-black text-slate-400 uppercase tracking-widest">Masa toplamı</span>' +
      '<span class="text-indigo-600 font-black text-lg">₺' +
      money(g.toplam) +
      '</span></div><div class="flex flex-col gap-2">' +
      '<button type="button" data-sip-act="onayla-masa" data-masa="' +
      esc(g.masa_id) +
      '" class="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3.5 rounded-[16px] text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 shadow-md shadow-indigo-200 flex items-center justify-center gap-2">Tümünü Mutfağa Aktar <i class="fa-solid fa-arrow-right"></i></button>' +
      '<button type="button" data-sip-act="iptal-masa" data-masa="' +
      esc(g.masa_id) +
      '" class="w-full bg-white border-2 border-rose-200 hover:bg-rose-500 hover:border-rose-500 hover:text-white text-rose-600 py-3.5 rounded-[16px] text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 flex items-center justify-center gap-2">Tümünü İptal Et <i class="fa-solid fa-ban"></i></button>' +
      '</div></div>'
    );
  }

  function paketKartHtml(p) {
    var kaynak = String(p.kaynak || '');
    var badge =
      kaynak === 'yemeksepeti'
        ? 'bg-rose-50 text-rose-700 border-rose-100'
        : kaynak === 'getir'
          ? 'bg-purple-50 text-purple-700 border-purple-100'
          : 'bg-orange-50 text-orange-700 border-orange-100';
    var satirlar = (p.kalemler || [])
      .map(function (d) {
        return (
          '<div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">' +
          '<span class="font-bold text-slate-800 truncate">' +
          esc(d.ad || 'Ürün') +
          ' <span class="text-slate-400">x' +
          esc(d.adet || 1) +
          '</span></span>' +
          '<span class="font-black text-slate-700 shrink-0">₺' +
          money(d.fiyat) +
          '</span></div>'
        );
      })
      .join('');
    if (!satirlar) satirlar = '<p class="text-xs text-slate-400">Kalem detayı yok</p>';
    var kanalQ = kaynak ? '?kanal=' + encodeURIComponent(kaynak) : '';
    return (
      '<div class="order-card bg-white p-5 rounded-[32px] shadow-sm border-2 border-violet-100 relative overflow-hidden flex flex-col">' +
      '<div class="flex justify-between items-start gap-3 mb-3"><div>' +
      '<p class="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Paket · Platform</p>' +
      '<span class="inline-block text-[10px] font-black uppercase px-2 py-1 rounded-lg border ' +
      badge +
      '">' +
      esc(p.kaynak_label || kaynak) +
      ' · #' +
      esc(p.liste_id || p.id) +
      '</span>' +
      '<h3 class="font-black text-slate-900 text-lg mt-2">' +
      esc(p.ad_soyad || '') +
      '</h3>' +
      '<p class="text-[11px] text-slate-500"><i class="fa-solid fa-phone text-[9px]"></i> ' +
      esc(p.telefon || '') +
      '</p>' +
      (p.adres
        ? '<p class="text-[10px] text-slate-500 mt-1 truncate" title="' +
          esc(p.adres) +
          '"><i class="fa-solid fa-location-dot"></i> ' +
          esc(p.adres) +
          '</p>'
        : '') +
      (p.not ? '<p class="text-[10px] text-slate-500 mt-1">' + esc(p.not) + '</p>' : '') +
      '</div>' +
      waitBadge(p.dk, p.tone) +
      '</div><div class="space-y-2 mb-4 max-h-[min(40vh,320px)] overflow-y-auto">' +
      satirlar +
      '</div><div class="flex items-center justify-between pt-3 border-t border-slate-100 mb-3">' +
      '<span class="text-[9px] font-black text-slate-400 uppercase tracking-widest">Toplam</span>' +
      '<span class="text-indigo-600 font-black text-lg">₺' +
      money(p.toplam) +
      '</span></div><div class="flex flex-col gap-2">' +
      '<button type="button" data-sip-act="onayla-paket" data-paket="' +
      esc(p.id) +
      '" class="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3.5 rounded-[16px] text-[10px] font-black uppercase tracking-widest shadow-md shadow-indigo-200">Mutfağa Aktar <i class="fa-solid fa-arrow-right ml-1"></i></button>' +
      '<button type="button" data-sip-act="iptal-paket" data-paket="' +
      esc(p.id) +
      '" class="w-full bg-white border-2 border-rose-200 hover:bg-rose-500 hover:text-white text-rose-600 py-3.5 rounded-[16px] text-[10px] font-black uppercase tracking-widest">İptal Et</button>' +
      '<a href="#/paket-siparis' +
      kanalQ +
      '" class="text-center text-[10px] font-bold text-violet-600 hover:underline">Paket sipariş detayı →</a>' +
      '</div></div>'
    );
  }

  function emptyHtml() {
    return (
      '<div class="col-span-full flex flex-col items-center justify-center py-20 text-center">' +
      '<div class="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mb-4 border-2 border-dashed border-slate-300">' +
      '<i class="fa-solid fa-mug-hot text-3xl text-slate-300"></i></div>' +
      '<h3 class="text-xl font-black text-slate-700 tracking-tight">Yeni Sipariş Yok</h3>' +
      '<p class="text-slate-400 font-medium text-sm mt-1">Müşteriler sipariş verdiğinde anında burada belirecektir.</p></div>'
    );
  }

  function renderListe(response) {
    var gruplar = Array.isArray(response && response.gruplar) ? response.gruplar : null;
    var paketler = Array.isArray(response && response.paketler) ? response.paketler : null;
    if (!gruplar || !paketler) return errorHtml();
    if (!gruplar.length && !paketler.length) return emptyHtml();
    return gruplar.map(masaKartHtml).join('') + paketler.map(paketKartHtml).join('');
  }

  function listeFingerprint(response) {
    try {
      var g = (response && response.gruplar) || [];
      var p = (response && response.paketler) || [];
      var parts = [String(response && response.count != null ? response.count : ''), 'g' + g.length, 'p' + p.length];
      var i;
      for (i = 0; i < g.length; i++) {
        var gr = g[i] || {};
        parts.push(
          'm' +
            String(gr.masa_id || gr.id || '') +
            ':' +
            String((gr.siparisler && gr.siparisler.length) || gr.adet || '') +
            ':' +
            String(gr.toplam != null ? gr.toplam : '')
        );
        (gr.siparisler || []).forEach(function (s) {
          parts.push(String(s && s.id) + ':' + String(s && s.durum));
        });
      }
      for (i = 0; i < p.length; i++) {
        var pk = p[i] || {};
        parts.push(
          'pk' + String(pk.id || pk.paket_id || '') + ':' + String(pk.durum || '') + ':' + String(pk.toplam != null ? pk.toplam : '')
        );
      }
      return parts.join('|');
    } catch (e) {
      return '';
    }
  }

  function confirmModalOpen() {
    var modal = document.getElementById('gm-siparis-confirm-modal');
    return !!(modal && !modal.classList.contains('hidden') && modal.style.display !== 'none');
  }

  function onListClick(e) {
    var btn = e.target.closest('[data-sip-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-sip-act');
    var id = Number(btn.getAttribute('data-id')) || 0;
    var masa = Number(btn.getAttribute('data-masa')) || 0;
    var paket = Number(btn.getAttribute('data-paket')) || 0;
    if (act === 'onayla' && id) siparisOnayla(id);
    else if (act === 'iptal' && id) siparisIptal(id);
    else if (act === 'onayla-masa' && masa) siparisMasaOnayla(masa);
    else if (act === 'iptal-masa' && masa) siparisMasaIptal(masa);
    else if (act === 'onayla-paket' && paket) siparisPaketOnayla(paket);
    else if (act === 'iptal-paket' && paket) siparisPaketIptal(paket);
    else if (act === 'mf-durum' && id) {
      mutfakDurumGuncelle(id, { mutfak_durum: btn.getAttribute('data-durum') });
    } else if (act === 'mf-gelis' && id) {
      mutfakDurumGuncelle(id, { gelis: btn.getAttribute('data-gelis') });
    } else if (act === 'mf-durum-masa') {
      var durum = btn.getAttribute('data-durum');
      var ids = String(btn.getAttribute('data-ids') || '')
        .split(',')
        .map(function (x) {
          var n = Number(x);
          return isFinite(n) && n !== 0 ? n : 0;
        })
        .filter(function (n) {
          return n !== 0;
        });
      if (!ids.length) {
        if (window.GmNotify) window.GmNotify.toast('Sipariş seçilmedi', 'error');
        return;
      }
      var chain = Promise.resolve();
      ids.forEach(function (sid) {
        chain = chain.then(function () {
          return mutfakDurumGuncelle(sid, { mutfak_durum: durum }, true);
        });
      });
      chain.then(function () {
        renderMutfakBoard();
      });
    }
  }

  function showToast(text, tone) {
    var toast = document.getElementById('gm-sip-toast');
    var txt = document.getElementById('gm-sip-toast-text');
    if (!toast || !txt) return;
    txt.textContent = text || '';
    toast.classList.toggle('is-err', tone === 'red');
    toast.classList.remove('hidden');
    toast.style.display = 'block';
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      toast.classList.add('hidden');
      toast.style.display = 'none';
    }, 2600);
  }

  function confirmClose() {
    var modal = document.getElementById('gm-siparis-confirm-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.style.display = 'none';
    }
    state.confirmCb = null;
  }

  function confirmOpen(opts) {
    opts = opts || {};
    var variant = opts.variant === 'danger' ? 'danger' : 'primary';
    var title = document.getElementById('gm-siparis-confirm-title');
    var msg = document.getElementById('gm-siparis-confirm-message');
    var cancel = document.getElementById('gm-siparis-confirm-cancel');
    var ok = document.getElementById('gm-siparis-confirm-ok');
    var icon = document.getElementById('gm-siparis-confirm-icon');
    if (title) title.textContent = opts.title || 'Onay';
    if (msg) msg.textContent = opts.message || '';
    if (cancel) cancel.textContent = opts.cancelText || 'Vazgeç';
    if (ok) {
      ok.textContent = opts.confirmText || 'Onayla';
      ok.className =
        'py-3.5 rounded-2xl text-white font-black uppercase text-[10px] tracking-widest shadow-md transition-colors ' +
        (variant === 'danger'
          ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-200'
          : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-200');
    }
    if (icon) {
      icon.className =
        'w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-5 text-2xl ' +
        (variant === 'danger' ? 'bg-rose-50 text-rose-600' : 'bg-indigo-50 text-indigo-600');
      icon.innerHTML =
        variant === 'danger'
          ? '<i class="fa-solid fa-ban"></i>'
          : '<i class="fa-solid fa-utensils"></i>';
    }
    state.confirmCb = typeof opts.onConfirm === 'function' ? opts.onConfirm : null;
    var modal = document.getElementById('gm-siparis-confirm-modal');
    if (modal) {
      modal.classList.remove('hidden');
      modal.style.display = 'flex';
    }
  }

  function isletmeAdi() {
    try {
      var boot =
        (window.GM_DESKTOP_BOOTSTRAP && window.GM_DESKTOP_BOOTSTRAP.isletme_adi) ||
        (window.GM_ISLETME_ADI) ||
        '';
      if (boot) return String(boot);
    } catch (e) {
      /* ignore */
    }
    return '';
  }

  function isOnayIslem(islem) {
    var s = String(islem || '').toLowerCase();
    return s === 'onayla' || s === 'onayla_masa' || s === 'onayla_paket';
  }

  function shouldPrintYerel() {
    try {
      if (api() && typeof api().shouldUseYerelKitchenPrint === 'function') {
        return !!api().shouldUseYerelKitchenPrint();
      }
    } catch (e) {
      /* ignore */
    }
    return !!(window.GmHost && typeof window.GmHost.printLocal === 'function');
  }

  function kalemToDraft(k) {
    if (!k) return null;
    var tip = k.nargile || k.tip === 'nargile' ? 'nargile' : 'urun';
    var id = Number(k.urun_id || k.nargile_id || k.id) || 0;
    var adet = Number(k.adet) || 1;
    if (adet <= 0) return null;
    return {
      tip: tip,
      id: id,
      urun_id: Number(k.urun_id || (tip === 'urun' ? id : 0)) || 0,
      kategori_id: Number(k.kategori_id) || 0,
      ad: String(k.ad || k.urun_adi || k.nargile_adi || 'Ürün'),
      adet: adet,
      not: k.not || k.kalem_notu || '',
      varyasyon_ozet: k.varyasyon_ozet || k.varyasyon || '',
      varyasyon_secimleri: k.varyasyon_secimleri || [],
    };
  }

  function grupKalemleri(g) {
    if (g && Array.isArray(g.kalemler) && g.kalemler.length) return g.kalemler;
    var out = [];
    ((g && g.siparisler) || []).forEach(function (s) {
      (s && (s.kalemler || s.urunler) || []).forEach(function (k) {
        out.push(k);
      });
      if (s && !s.kalemler && !s.urunler && (s.ad || s.urun_adi)) out.push(s);
    });
    return out;
  }

  function captureOnayDraft(fields) {
    var liste = state.lastListe;
    var items = [];
    var masa = '';
    if (!liste || !fields) return { items: items, masa: masa, isletme: isletmeAdi(), garson: String(userName() || '').trim() };
    var islem = String(fields.islem || '').toLowerCase();
    var id = Number(fields.id) || 0;
    var masaId = Number(fields.masa_id) || 0;
    var paketId = Number(fields.paket_id) || 0;
    (liste.gruplar || []).forEach(function (g) {
      if (!g) return;
      var gid = Number(g.masa_id) || 0;
      grupKalemleri(g).forEach(function (k) {
        if (islem === 'onayla' && Number(k && k.id) !== id) return;
        if (islem === 'onayla_masa' && gid !== masaId) return;
        if (islem === 'onayla_paket') return;
        var row = kalemToDraft(k);
        if (!row) return;
        if (k && k.aromalar && !row.not) row.not = String(k.aromalar);
        items.push(row);
        if (!masa) masa = String(g.masa_adi || g.ad || '') || (gid ? 'Masa #' + gid : '');
      });
    });
    if (islem === 'onayla_paket') {
      (liste.paketler || []).forEach(function (p) {
        if (!p) return;
        if (Number(p.id || p.paket_id || p.liste_id) !== paketId) return;
        masa = String(p.kaynak_label || p.kaynak || 'Paket');
        (p.kalemler || []).forEach(function (k) {
          var row = kalemToDraft(k);
          if (row) items.push(row);
        });
      });
    }
    return { items: items, masa: masa, isletme: isletmeAdi(), garson: String(userName() || '').trim() };
  }

  function printOnayLocal(fields, res) {
    if (!isOnayIslem(fields && fields.islem) || !shouldPrintYerel()) return false;
    if (!api() || typeof api().printYerelJobsFromList !== 'function') return false;
    var jobs = res && Array.isArray(res.yerel_print_jobs) ? res.yerel_print_jobs : [];
    if (!jobs.length && api().buildLocalMutfakJobsFromDraft) {
      var draft = captureOnayDraft(fields);
      if (draft.items.length) {
        jobs = api().buildLocalMutfakJobsFromDraft(draft.items, {
          isletme: draft.isletme,
          masa: draft.masa,
          garson: draft.garson,
        });
      }
    }
    if (!jobs || !jobs.length) return false;
    api()
      .printYerelJobsFromList(jobs, '')
      .catch(function () {});
    return true;
  }

  function wakeMutfakPrint() {
    try {
      if (window.GmHost && typeof window.GmHost.lanBroadcast === 'function') {
        window.GmHost.lanBroadcast('mutfak_print', { source: 'siparis-onay' });
      }
    } catch (e) {
      /* ignore */
    }
  }

  function postAction(fields, okMsg, errTone) {
    var payload = Object.assign({}, fields || {});
    if (state.personelId > 0 && payload.personel_id == null) {
      payload.personel_id = state.personelId;
    }
    var printedLocal = false;
    if (isOnayIslem(payload.islem)) {
      printedLocal = printOnayLocal(payload, null);
      if (shouldPrintYerel()) {
        payload.yerel_yazdir = 1;
        if (printedLocal) payload.yerel_basildi = 1;
      }
    }
    function afterOk(res) {
      showToast(okMsg || 'İşlem başarılı');
      if (isOnayIslem(payload.islem) && !printedLocal) {
        printedLocal = printOnayLocal(payload, res);
      }
      if (isOnayIslem(payload.islem)) wakeMutfakPrint();
      try {
        if (typeof api().applyBekleyenCekLocal === 'function') {
          api().applyBekleyenCekLocal(payload);
        }
      } catch (eLocal) {
        /* ignore */
      }
      siparisleriGetir();
      if (typeof window.GmRefreshBildirimler === 'function') {
        window.GmRefreshBildirimler();
      }
    }
    return api()
      .postForm('/islem/siparis-cek.php', payload)
      .then(function (res) {
        if (isPlainOk(res)) {
          afterOk(res);
        } else {
          showToast('HATA: ' + plainError(res), errTone || 'red');
          siparisleriGetir();
        }
      })
      .catch(function (err) {
        var body = err && (err.body || (err.message && String(err.message))) || '';
        if (isPlainOk(body) || isPlainOk({ raw: body })) {
          afterOk(typeof body === 'object' ? body : { raw: body });
          return;
        }
        showToast('Bağlantı hatası', 'red');
        siparisleriGetir();
        if (typeof window.GmRefreshBildirimler === 'function') {
          window.GmRefreshBildirimler();
        }
      });
  }

  function siparisMasaOnayla(masaId) {
    confirmOpen({
      title: 'Mutfağa Aktar',
      message: 'Bu masanın tüm bekleyen siparişlerini mutfağa aktarmak istiyor musunuz?',
      confirmText: 'Tümünü Aktar',
      variant: 'primary',
      onConfirm: function () {
        postAction({ islem: 'onayla_masa', masa_id: masaId }, 'MASA SİPARİŞLERİ AKTARILDI');
      },
    });
  }

  function siparisMasaIptal(masaId) {
    confirmOpen({
      title: 'Tümünü İptal Et',
      message: 'Bu masanın tüm bekleyen siparişlerini iptal etmek istediğinize emin misiniz?',
      confirmText: 'Tümünü İptal Et',
      variant: 'danger',
      onConfirm: function () {
        postAction({ islem: 'iptal_masa', masa_id: masaId }, 'MASA SİPARİŞLERİ İPTAL EDİLDİ', 'red');
      },
    });
  }

  function siparisOnayla(id) {
    confirmOpen({
      title: 'Mutfağa Aktar',
      message: 'Siparişi mutfağa aktarmak istiyor musunuz?',
      confirmText: 'Mutfağa Aktar',
      variant: 'primary',
      onConfirm: function () {
        postAction({ islem: 'onayla', id: id }, 'SİPARİŞ AKTARILDI');
      },
    });
  }

  function siparisIptal(id) {
    confirmOpen({
      title: 'Siparişi İptal Et',
      message: 'Siparişi iptal etmek istediğinize emin misiniz?',
      confirmText: 'İptal Et',
      variant: 'danger',
      onConfirm: function () {
        postAction({ islem: 'iptal', id: id }, 'İPTAL EDİLDİ', 'red');
      },
    });
  }

  function siparisPaketOnayla(paketId) {
    confirmOpen({
      title: 'Mutfağa Aktar',
      message: 'Platform paket siparişini mutfağa ve paket ekranına aktarmak istiyor musunuz?',
      confirmText: 'Mutfağa Aktar',
      variant: 'primary',
      onConfirm: function () {
        postAction({ islem: 'onayla_paket', paket_id: paketId }, 'PAKET SİPARİŞİ AKTARILDI');
      },
    });
  }

  function siparisPaketIptal(paketId) {
    confirmOpen({
      title: 'Paket Siparişini İptal Et',
      message: 'Platform siparişini iptal etmek istediğinize emin misiniz?',
      confirmText: 'İptal Et',
      variant: 'danger',
      onConfirm: function () {
        postAction({ islem: 'iptal_paket', paket_id: paketId }, 'PAKET SİPARİŞİ İPTAL EDİLDİ', 'red');
      },
    });
  }

  // Server HTML onclick → global
  window.siparisOnayla = siparisOnayla;
  window.siparisIptal = siparisIptal;
  window.siparisMasaOnayla = siparisMasaOnayla;
  window.siparisMasaIptal = siparisMasaIptal;
  window.siparisPaketOnayla = siparisPaketOnayla;
  window.siparisPaketIptal = siparisPaketIptal;

  function errorHtml() {
    return (
      '<div class="col-span-full flex flex-col items-center justify-center py-20 text-center">' +
      '<div class="w-20 h-20 bg-rose-50 rounded-full flex items-center justify-center mb-4 border-2 border-dashed border-rose-200">' +
      '<i class="fa-solid fa-triangle-exclamation text-3xl text-rose-400"></i></div>' +
      '<h3 class="text-xl font-black text-slate-700 tracking-tight">Sipariş listesi yüklenemedi</h3>' +
      '<p class="text-slate-400 font-medium text-sm mt-1">Bağlantınızı kontrol edip tekrar deneyin.</p></div>'
    );
  }

  function loadingHtml() {
    return (
      '<div class="col-span-full py-32 text-center">' +
      '<div class="inline-flex items-center justify-center w-16 h-16 bg-indigo-50 rounded-full mb-6">' +
      '<i class="fa-solid fa-spinner fa-spin text-2xl text-indigo-500"></i></div>' +
      '<p class="text-slate-400 font-black uppercase tracking-[0.2em] text-[10px]">Veriler Senkronize Ediliyor...</p></div>'
    );
  }

  function setConn(ok) {
    var el = document.getElementById('siparisler-conn-label');
    if (!el) return;
    el.textContent = ok ? 'Sistem Çevrimiçi' : 'Bağlantı Hatası';
    el.className =
      'text-[10px] font-black uppercase tracking-[0.15em] ' +
      (ok ? 'text-slate-600' : 'text-rose-600');
  }

  function siparisleriGetir() {
    if (state.destroyed || state.loading) return;
    state.loading = true;
    var list = document.getElementById('siparis-listesi');
    var work = function () {
      return api()
        .postForm('/islem/siparis-cek.php', { islem: 'listele', ajax: '1' }, { timeoutMs: 18000 })
        .then(function (response) {
          if (state.destroyed) return;
          setConn(true);
          if (!list) return;
          if (!response || !Array.isArray(response.gruplar) || !Array.isArray(response.paketler)) {
            if (state.lastCount < 0) list.innerHTML = errorHtml();
            return;
          }
          state.lastListe = response;
          var fp = listeFingerprint(response);
          var cnt = parseInt(response.count, 10) || 0;
          // Onay modalı açıkken listeyi silme — tıklama kaybolmasın
          var skipDom = confirmModalOpen() || !!state.confirmCb;
          if (!skipDom && !(fp && fp === state.listeFp)) {
            list.innerHTML = renderListe(response);
            state.listeFp = fp;
          }
          if (state.lastCount >= 0 && cnt > state.lastCount) {
            try {
              if (typeof window.gmSiparisSesiCal === 'function') window.gmSiparisSesiCal();
            } catch (e) {}
          }
          state.lastCount = cnt;
          var badge = document.getElementById('gm-sip-count-badge');
          if (badge) {
            if (cnt > 0) {
              badge.textContent = String(cnt);
              badge.classList.remove('hidden');
            } else badge.classList.add('hidden');
          }
        })
        .catch(function () {
          if (state.destroyed) return;
          setConn(false);
          if (list && state.lastCount < 0) list.innerHTML = errorHtml();
        })
        .then(function () {
          state.loading = false;
        });
    };
    // İlk açılışta longpoll'u duraklat — sonraki poll'lar engellemesin
    if (state.lastCount < 0 && api().withLiveSyncPaused) return api().withLiveSyncPaused(work);
    return work();
  }

  function ensurePersonel() {
    if (state.personelId > 0) return Promise.resolve();
    return api()
      .fetchBootstrap()
      .then(function (boot) {
        if (boot && boot.csrf) api().setCsrf(boot.csrf);
        state.personelId = Number((boot && (boot.kullanici_id || boot.personel_id)) || 0) || 0;
      })
      .catch(function () {});
  }

  function shellHtml(opt) {
    opt = opt || {};
    var subtitle = opt.subtitle || 'SİPARİŞLER';
    var heading = opt.heading || 'Sipariş <span class="text-indigo-600">Onay Merkezi</span>';
    var lead =
      opt.lead || 'QR menü, hızlı onay kuyruğu ve platform paket siparişlerini onaylayın.';
    return (
      '<div class="gm-pro-siparisler" id="gm-sip-root">' +
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/dashboard" class="gm-pro-ay-back" title="Geri"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: subtitle }) : '') + '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-pro-ay-user"><i class="fas fa-user"></i><span>' +
      esc(userName()) +
      '<small>PERSONEL</small></span></button>' +
      '<div class="gm-pro-ay-time" id="gmProAyTime">--:--</div>' +
      '</div></header>' +
      '<main class="main-content">' +
      '<header class="p-6 lg:p-10 pb-0">' +
      '<div class="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 bg-white p-8 rounded-[35px] shadow-sm border border-slate-100">' +
      '<div><div class="flex items-center gap-3 mb-1">' +
      '<h1 class="text-3xl font-black text-slate-800 tracking-tighter uppercase">' +
      heading +
      '</h1>' +
      '<span id="gm-sip-count-badge" class="hidden bg-indigo-600 text-white text-xs font-black px-2.5 py-1 rounded-full"></span>' +
      '</div>' +
      '<p class="text-slate-500 text-sm font-semibold tracking-tight">' +
      esc(lead) +
      '</p></div>' +
      '<div class="flex items-center gap-4">' +
      '<div class="bg-slate-50 px-5 py-3 rounded-2xl flex items-center gap-3">' +
      '<span class="gm-sip-live-pulse"><span class="ping"></span><span class="dot"></span></span>' +
      '<span class="text-[10px] font-black text-slate-600 uppercase tracking-[0.15em]" id="siparisler-conn-label">Sistem Çevrimiçi</span>' +
      '</div>' +
      '<button type="button" id="gm-sip-refresh" class="px-4 py-3 rounded-2xl bg-indigo-50 text-indigo-700 text-[10px] font-black uppercase tracking-widest hover:bg-indigo-100">' +
      '<i class="fas fa-rotate-right mr-1"></i> Yenile</button></div></div></header>' +
      '<div class="p-6 lg:p-10">' +
      '<div id="siparis-listesi" class="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-8">' +
      loadingHtml() +
      '</div></div></main>' +
      '<div id="gm-siparis-confirm-modal" class="hidden fixed inset-0 z-[3500] bg-slate-900/55 backdrop-blur-sm items-center justify-center p-4" role="dialog" aria-modal="true" style="display:none">' +
      '<div class="gm-confirm-card bg-white w-full max-w-md rounded-[32px] p-6 sm:p-8 shadow-2xl border border-slate-100">' +
      '<div id="gm-siparis-confirm-icon" class="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-5 text-2xl bg-indigo-50 text-indigo-600">' +
      '<i class="fa-solid fa-utensils"></i></div>' +
      '<h3 id="gm-siparis-confirm-title" class="text-lg font-black text-slate-900 text-center uppercase tracking-tight mb-2">Onay</h3>' +
      '<p id="gm-siparis-confirm-message" class="text-sm font-medium text-slate-500 text-center leading-relaxed mb-6"></p>' +
      '<div class="grid grid-cols-2 gap-3">' +
      '<button type="button" id="gm-siparis-confirm-cancel" class="py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-black uppercase text-[10px] tracking-widest">Vazgeç</button>' +
      '<button type="button" id="gm-siparis-confirm-ok" class="py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase text-[10px] tracking-widest shadow-md shadow-indigo-200">Onayla</button>' +
      '</div></div></div>' +
      '<div id="gm-sip-toast" class="gm-sip-toast hidden" style="display:none">' +
      '<div class="gm-sip-toast-inner"><i class="fa-solid fa-check"></i><span id="gm-sip-toast-text">İşlem Başarılı</span></div></div>' +
      '</div>'
    );
  }

  function isMutfakRole() {
    try {
      var r =
        window.GmAccess && typeof window.GmAccess.userRole === 'function'
          ? String(window.GmAccess.userRole() || '')
          : '';
      r = r.toLowerCase();
      return r === 'mutfak' || r.indexOf('mutfak') >= 0 || r === 'kitchen' || r === 'asci' || r === 'aşçı';
    } catch (e) {
      return false;
    }
  }

  function peekBoot() {
    try {
      if (api() && typeof api().peekBootstrap === 'function') return api().peekBootstrap() || {};
    } catch (ePeek) {
      /* ignore */
    }
    return {};
  }

  function mutfakShellHtml() {
    return shellHtml({
      subtitle: 'MUTFAK',
      heading: 'Mutfak <span class="text-indigo-600">Sipariş Tahtası</span>',
      lead: 'Açık masa kalemlerini geliş ve hazırlık durumuna göre yönetin.',
    });
  }

  function patchLocalMutfakRow(siparisId, patch) {
    var kim = String(userName() || '').trim();
    var sid = Number(siparisId);
    if (!sid || !patch) return;
    try {
      var boot = peekBoot();
      var rows = Array.isArray(boot.siparisler_masa) ? boot.siparisler_masa : [];
      var hit = false;
      rows.forEach(function (r) {
        if (Number(r.id) !== sid) return;
        hit = true;
        if (patch.mutfak_durum) {
          r.mutfak_durum = patch.mutfak_durum;
          if (kim) r.mutfak_personel_isim = kim;
          if (state.personelId > 0) r.mutfak_personel_id = state.personelId;
        }
        if (patch.gelis) r.gelis = patch.gelis;
      });
      if (state.mutfakTahta && Array.isArray(state.mutfakTahta.rows)) {
        state.mutfakTahta.rows.forEach(function (r) {
          if (Number(r.id) !== sid) return;
          if (patch.mutfak_durum) r.mutfak_durum = patch.mutfak_durum;
          if (patch.gelis) r.gelis = patch.gelis;
        });
      }
      if (hit && api() && typeof api().rememberBootstrap === 'function') {
        api().rememberBootstrap(boot, { skipCsrf: true });
      }
    } catch (eLoc) {
      /* ignore */
    }
  }

  function ackMutfakProgress(siparisId, patch) {
    var d = String((patch && patch.mutfak_durum) || '').toLowerCase();
    if (d !== 'hazirlaniyor' && d !== 'gonderildi') return;
    var sid = Number(siparisId);
    if (sid && typeof window.GmMarkMutfakIdsSeen === 'function') {
      try {
        window.GmMarkMutfakIdsSeen([sid]);
      } catch (eAck) {}
    }
    var masaId = 0;
    try {
      (peekBoot().siparisler_masa || []).forEach(function (r) {
        if (Number(r.id) === sid) masaId = Number(r.masa_id) || 0;
      });
    } catch (eMasa) {}
    if (masaId && typeof window.GmClearLanMutfakFpsForMasa === 'function') {
      try {
        window.GmClearLanMutfakFpsForMasa(masaId);
      } catch (eFp) {}
    }
  }

  function mutfakDurumGuncelle(siparisId, patch, silent) {
    var sid = Number(siparisId);
    if (!sid) return Promise.resolve();
    patchLocalMutfakRow(sid, patch);
    ackMutfakProgress(sid, patch);
    if (sid < 0) {
      if (!silent) renderMutfakBoard();
      return Promise.resolve();
    }
    if (!api() || typeof api().postForm !== 'function') {
      if (!silent) renderMutfakBoard();
      return Promise.resolve();
    }
    var kim = String(userName() || '').trim();
    var payload = Object.assign({ islem: 'mutfak_durum', siparis_id: sid }, patch || {});
    if (state.personelId > 0) payload.personel_id = state.personelId;
    if (kim) payload.personel_isim = kim;
    return api()
      .postForm('/islem/siparis-islem.php', payload, { timeoutMs: 12000 })
      .then(function (res) {
        if (res && (res.durum === 'tamam' || res.ok)) {
          if (!silent) renderMutfakBoard();
          return;
        }
        if (window.GmNotify) {
          window.GmNotify.toast((res && res.mesaj) || 'Güncellenemedi', 'error');
        }
      })
      .catch(function () {
        if (window.GmNotify) window.GmNotify.toast('Bağlantı hatası', 'error');
      });
  }

  function mutfakDurumEtiket(d) {
    d = String(d || 'bekliyor').toLowerCase();
    if (d === 'hazirlaniyor') return 'Hazırlanıyor';
    if (d === 'gonderildi') return 'Gönderildi';
    return 'Bekliyor';
  }

  function mutfakSurecAcik() {
    var m = window.__gmMutfakMod;
    if (!m) return true;
    return m.mutfak_surec !== false && m.mutfak_surec !== 0 && m.mutfak_surec !== '0';
  }

  function mutfakNextDurum(d) {
    d = String(d || 'bekliyor').toLowerCase();
    if (d === 'bekliyor') return 'hazirlaniyor';
    if (d === 'hazirlaniyor') return 'gonderildi';
    return 'bekliyor';
  }

  function mutfakWaitDk(list) {
    var min = 0;
    (list || []).forEach(function (k) {
      var raw = k && (k.tarih || k.olusturma_tarihi || k.created_at);
      var t = raw ? Date.parse(raw) : NaN;
      if (!t) return;
      var dk = Math.max(0, Math.round((Date.now() - t) / 60000));
      if (!min || dk > min) min = dk;
    });
    return min;
  }

  function mutfakWaitTone(dk) {
    if (dk >= 15) return 'late';
    if (dk >= 8) return 'warn';
    return '';
  }

  function mutfakUrunMaps(boot) {
    var urun = {};
    var nargile = {};
    (boot.urunler || []).forEach(function (u) {
      if (u && u.id != null) urun[String(u.id)] = u;
    });
    (boot.nargileler || boot.nargile || []).forEach(function (n) {
      if (n && n.id != null) nargile[String(n.id)] = n;
    });
    return { urun: urun, nargile: nargile };
  }

  function mutfakDurumBadge(md) {
    var cls = 'text-slate-600 bg-slate-100 border border-slate-200';
    var icon = 'fa-clock';
    if (md === 'hazirlaniyor') {
      cls = 'text-amber-700 bg-amber-100 border border-amber-200';
      icon = 'fa-fire-burner';
    } else if (md === 'gonderildi') {
      cls = 'text-emerald-700 bg-emerald-100 border border-emerald-200';
      icon = 'fa-check';
    }
    return (
      '<div class="px-2.5 py-1 rounded-lg flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider shrink-0 ' +
      cls +
      '"><i class="fa-solid ' +
      icon +
      '"></i> ' +
      esc(mutfakDurumEtiket(md)) +
      '</div>'
    );
  }

  function mutfakKalemSatirHtml(k, maps) {
    var adet = Number(k.net_adet != null ? k.net_adet : k.adet) || 0;
    var adetS = adet % 1 === 0 ? String(adet) : String(adet);
    var urun = maps.urun[String(k.urun_id || 0)] || {};
    var narg = maps.nargile[String(k.nargile_id || 0)] || {};
    var nargile = !!(k.nargile_id || k.nargile || narg.id);
    var theme = nargile ? 'fuchsia' : 'orange';
    var icon = nargile ? 'fa-wind' : 'fa-utensils';
    var ad = k.urun_adi || k.join_urun_adi || k.nargile_adi || k.normal_ad || urun.ad || narg.ad || 'Ürün';
    var kat = k.kategori_adi || urun.kategori_adi || narg.kategori_adi || (nargile ? 'Nargile' : 'Mutfak');
    var gorsel = k.gorsel || urun.gorsel || urun.resim || narg.gorsel || '';
    var md = String(k.mutfak_durum || 'bekliyor').toLowerCase();
    var gelis = Number(k.gelis) === 2 ? 2 : 1;
    var nextDurum = mutfakNextDurum(md);
    var nextIcon =
      nextDurum === 'hazirlaniyor' ? 'fa-fire-burner' : nextDurum === 'gonderildi' ? 'fa-check' : 'fa-clock';
    var sid = Number(k.id) || 0;
    var ek = '';
    if (k.varyasyon_ozet) {
      ek +=
        '<p class="text-[10px] font-bold text-amber-700 mt-1"><i class="fa-solid fa-sliders text-amber-500"></i> ' +
        esc(k.varyasyon_ozet) +
        '</p>';
    }
    var not = k.kalem_notu || k.not || k.opsiyonlar || '';
    if (not) {
      ek +=
        '<p class="text-[10px] font-bold text-slate-600 mt-1"><i class="fa-solid fa-note-sticky text-slate-400"></i> ' +
        esc(not) +
        '</p>';
    }
    return (
      '<div class="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">' +
      '<div class="relative w-14 h-14 rounded-xl bg-white border border-slate-100 overflow-hidden shrink-0">' +
      '<img src="' +
      esc(mutfakImgUrl(gorsel)) +
      '" class="w-full h-full object-cover" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src=\'' +
      esc(mediaSrc('/img/no-image.png')) +
      '\';">' +
      '<span class="absolute -top-0.5 -right-0.5 min-w-[1.25rem] h-5 px-1 bg-indigo-600 text-white rounded-full flex items-center justify-center font-black text-[9px] border border-white">x' +
      esc(adetS) +
      '</span></div>' +
      '<div class="flex-1 min-w-0"><div class="flex items-center gap-1.5 mb-0.5 flex-wrap">' +
      '<span class="text-[8px] font-black uppercase text-' +
      theme +
      '-600 bg-' +
      theme +
      '-50 px-1.5 py-0.5 rounded border border-' +
      theme +
      '-100"><i class="fa-solid ' +
      icon +
      '"></i> ' +
      esc(kat) +
      '</span></div>' +
      '<h4 class="font-extrabold text-xs uppercase text-slate-800 leading-tight truncate">' +
      esc(ad) +
      '</h4>' +
      ek +
      '</div>' +
      '<div class="text-right shrink-0">' +
      mutfakDurumBadge(md) +
      '</div>' +
      '<div class="flex flex-col gap-1 shrink-0">' +
      (mutfakSurecAcik()
        ? '<button type="button" data-sip-act="mf-durum" data-id="' +
          sid +
          '" data-durum="' +
          esc(nextDurum) +
          '" class="w-9 h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center" title="' +
          esc(mutfakDurumEtiket(nextDurum)) +
          '"><i class="fa-solid ' +
          nextIcon +
          ' text-xs"></i></button>'
        : '') +
      '<button type="button" data-sip-act="mf-gelis" data-id="' +
      sid +
      '" data-gelis="' +
      (gelis === 2 ? '1' : '2') +
      '" class="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-900 hover:text-white text-slate-700 flex items-center justify-center font-black text-xs" title="' +
      (gelis === 2 ? '1. gelişe al' : '2. gelişe al') +
      '">' +
      gelis +
      '</button>' +
      '</div></div>'
    );
  }

  function mutfakRowSortTs(r) {
    var id = Number(r && r.id) || 0;
    if (id > 0) return id;
    if (id < 0) return Math.abs(id);
    var raw = r && (r.tarih || r.olusturma_tarihi || r.created_at || r.guncelleme_tarihi);
    var t = raw ? Date.parse(raw) : 0;
    return t || 0;
  }

  function mutfakKartHtml(ad, kat, list, maps, masaId) {
    var groups = { 1: [], 2: [] };
    list.forEach(function (k) {
      groups[Number(k.gelis) === 2 ? 2 : 1].push(k);
    });
    function blok(gelisNo, items) {
      if (!items.length) return '';
      var sorted = items.slice().sort(function (a, b) {
        return mutfakRowSortTs(b) - mutfakRowSortTs(a);
      });
      return (
        '<p class="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2 mt-1">' +
        gelisNo +
        '. Geliş</p>' +
        '<div class="space-y-2 mb-3">' +
        sorted.map(function (k) {
          return mutfakKalemSatirHtml(k, maps);
        }).join('') +
        '</div>'
      );
    }
    var dk = mutfakWaitDk(list);
    var ids = list
      .map(function (k) {
        var n = Number(k.id);
        return isFinite(n) && n !== 0 ? n : 0;
      })
      .filter(function (n) {
        return n !== 0;
      })
      .join(',');
    var mid = String(masaId || '');
    return (
      '<div class="order-card bg-white p-5 rounded-[32px] shadow-sm border border-slate-200 relative overflow-hidden flex flex-col group" data-masa="' +
      esc(mid) +
      '">' +
      '<div class="flex justify-between items-start gap-3 mb-4"><div>' +
      '<p class="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Masa</p>' +
      '<span class="bg-slate-900 text-white px-4 py-2 rounded-xl text-base font-black tracking-wide inline-block shadow-md">' +
      esc(ad) +
      '</span>' +
      (kat
        ? '<p class="text-[10px] font-bold text-slate-500 mt-2">' + esc(kat) + '</p>'
        : '') +
      '<p class="text-[10px] font-bold text-slate-500 mt-1">' +
      list.length +
      ' kalem sipariş</p></div>' +
      (dk ? waitBadge(dk, mutfakWaitTone(dk)) : '') +
      '</div>' +
      '<div class="mb-1 max-h-[min(52vh,420px)] overflow-y-auto pr-1" data-masa-scroll="' +
      esc(mid) +
      '">' +
      blok(1, groups[1]) +
      blok(2, groups[2]) +
      '</div>' +
      (mutfakSurecAcik()
        ? '<div class="flex flex-col gap-2 pt-3 border-t border-slate-100">' +
          '<button type="button" data-sip-act="mf-durum-masa" data-ids="' +
          esc(ids) +
          '" data-durum="hazirlaniyor" class="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3.5 rounded-[16px] text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 shadow-md shadow-indigo-200 flex items-center justify-center gap-2">Tümünü hazırlanıyor <i class="fa-solid fa-fire-burner"></i></button>' +
          '<button type="button" data-sip-act="mf-durum-masa" data-ids="' +
          esc(ids) +
          '" data-durum="gonderildi" class="w-full bg-white border-2 border-emerald-200 hover:bg-emerald-500 hover:border-emerald-500 hover:text-white text-emerald-700 py-3.5 rounded-[16px] text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 flex items-center justify-center gap-2">Tümünü gönderildi <i class="fa-solid fa-check"></i></button>' +
          '</div>'
        : '') +
      '</div>'
    );
  }

  function mutfakRowsFromTahta(data) {
    var masalar = data && Array.isArray(data.masalar) ? data.masalar : [];
    var rows = [];
    var masaMap = {};
    masalar.forEach(function (m) {
      if (!m) return;
      var mid = Number(m.masa_id || m.id) || 0;
      if (mid) {
        masaMap[String(mid)] = {
          id: mid,
          masa_adi: m.masa_adi || m.ad || 'Masa ' + mid,
          kat_adi: m.kat_adi || '',
        };
      }
      (m.kalemler || []).forEach(function (k) {
        if (!k) return;
        rows.push(
          Object.assign({}, k, {
            masa_id: Number(k.masa_id) || mid,
            urun_adi: k.urun_adi || k.join_urun_adi || k.nargile_adi,
            gorsel: k.gorsel_url || k.gorsel || '',
            ekstra_tip: k.ekstra_tip || 'normal',
          })
        );
      });
    });
    return { rows: rows, masaMap: masaMap, acik: Number(data && data.acik_kalem) || 0 };
  }

  function mutfakRowsFromBootstrap() {
    var boot = peekBoot();
    var rows = Array.isArray(boot.siparisler_masa) ? boot.siparisler_masa.slice() : [];
    var masaMap = {};
    (Array.isArray(boot.masalar) ? boot.masalar : []).forEach(function (m) {
      if (!m) return;
      var mid = Number(m.id || m.masa_id) || 0;
      if (mid) masaMap[String(mid)] = m;
    });
    return { rows: rows, masaMap: masaMap, acik: 0 };
  }

  function mutfakRowKey(r) {
    var id = Number(r && r.id) || 0;
    if (id > 0) return 'id:' + id;
    if (id < 0) return 'lan:' + id;
    return (
      'm:' +
      (Number(r && r.masa_id) || 0) +
      ':' +
      String((r && (r.urun_id || r.nargile_id)) || '') +
      ':' +
      String((r && (r.urun_adi || r.ad)) || '')
    );
  }

  function mergeMutfakTahta(phpTahta) {
    var local = mutfakRowsFromBootstrap();
    if (!phpTahta || !Array.isArray(phpTahta.rows)) return local;
    var byKey = {};
    phpTahta.rows.forEach(function (r) {
      if (!r) return;
      byKey[mutfakRowKey(r)] = r;
    });
    local.rows.forEach(function (r) {
      if (!r) return;
      var k = mutfakRowKey(r);
      if (!byKey[k]) byKey[k] = r;
    });
    return {
      rows: Object.keys(byKey).map(function (k) {
        return byKey[k];
      }),
      masaMap: Object.assign({}, local.masaMap, phpTahta.masaMap || {}),
      acik: phpTahta.acik || local.acik,
    };
  }

  function loadMutfakTahta() {
    if (!api() || typeof api().postForm !== 'function') {
      state.mutfakTahta = mergeMutfakTahta(state.mutfakTahta);
      renderMutfakBoard();
      return Promise.resolve();
    }
    return api()
      .postForm('/islem/siparis-islem.php', { islem: 'mutfak_tahta', ajax: '1' }, { timeoutMs: 15000 })
      .then(function (res) {
        var php =
          res && (res.durum === 'tamam' || res.ok) && Array.isArray(res.masalar)
            ? mutfakRowsFromTahta(res)
            : null;
        state.mutfakTahta = mergeMutfakTahta(php || state.mutfakTahta);
        setConn(true);
        renderMutfakBoard();
      })
      .catch(function () {
        state.mutfakTahta = mergeMutfakTahta(state.mutfakTahta);
        setConn(false);
        renderMutfakBoard();
      });
  }

  function mutfakScrollRoot() {
    var root = document.getElementById('siparis-listesi');
    if (!root) return null;
    return root.closest('.main-content') || root.parentElement;
  }

  function captureMutfakScroll() {
    var sc = mutfakScrollRoot();
    var inner = {};
    document.querySelectorAll('#siparis-listesi [data-masa-scroll]').forEach(function (el) {
      var mid = el.getAttribute('data-masa-scroll') || '';
      if (mid) inner[mid] = el.scrollTop || 0;
    });
    return { y: sc ? sc.scrollTop || 0 : 0, inner: inner };
  }

  function restoreMutfakScroll(saved) {
    if (!saved) return;
    var sc = mutfakScrollRoot();
    if (sc) sc.scrollTop = saved.y || 0;
    document.querySelectorAll('#siparis-listesi [data-masa-scroll]').forEach(function (el) {
      var mid = el.getAttribute('data-masa-scroll') || '';
      if (mid && saved.inner && saved.inner[mid] != null) el.scrollTop = saved.inner[mid];
    });
  }

  function renderMutfakBoard() {
    var root = document.getElementById('siparis-listesi');
    if (!root) return;
    var boot = peekBoot();
    var tahta = state.mutfakTahta;
    var merged = mergeMutfakTahta(tahta);
    var rows = merged.rows || [];
    var masalar = Array.isArray(boot.masalar) ? boot.masalar : [];
    var masaMap = {};
    masalar.forEach(function (m) {
      if (!m) return;
      masaMap[String(m.id)] = m;
    });
    if (merged.masaMap) {
      Object.keys(merged.masaMap).forEach(function (k) {
        if (!masaMap[k]) masaMap[k] = merged.masaMap[k];
      });
    }
    var maps = mutfakUrunMaps(boot);
    var by = {};
    rows.forEach(function (r) {
      var d = String((r && r.durum) || '').toLowerCase();
      if (d.indexOf('iptal') >= 0 || d === 'odendi') return;
      if (String(r.ekstra_tip || 'normal') !== 'normal') return;
      var md = String((r && r.mutfak_durum) || 'bekliyor').toLowerCase();
      if (md === 'gonderildi') return;
      var mid = String(Number(r && r.masa_id) || 0);
      if (!mid || mid === '0') return;
      if (!by[mid]) by[mid] = [];
      by[mid].push(r);
    });
    var keys = Object.keys(by).sort(function (a, b) {
      var ta = 0;
      var tb = 0;
      (by[a] || []).forEach(function (k) {
        var t = mutfakRowSortTs(k);
        if (t > ta) ta = t;
      });
      (by[b] || []).forEach(function (k) {
        var t = mutfakRowSortTs(k);
        if (t > tb) tb = t;
      });
      return tb - ta;
    });
    var badge = document.getElementById('gm-sip-count-badge');
    var total = keys.reduce(function (n, mid) {
      return n + by[mid].length;
    }, 0);
    var openCnt = 0;
    var fpParts = [];
    keys.forEach(function (mid) {
      (by[mid] || []).forEach(function (k) {
        var md = String((k && k.mutfak_durum) || 'bekliyor').toLowerCase();
        if (md === 'bekliyor' || md === '') openCnt += 1;
        fpParts.push(mutfakRowKey(k) + ':' + md + ':' + String(k.gelis || 1));
      });
    });
    var boardFp = keys.join(',') + '|' + fpParts.join('|');
    if (isMutfakRole() && state.lastMutfakOpen >= 0 && openCnt > state.lastMutfakOpen) {
      try {
        if (typeof window.gmSiparisSesiCal === 'function') window.gmSiparisSesiCal();
      } catch (eSes) {}
      if (window.GmNotify) window.GmNotify.toast('Yeni mutfak siparişi', 'info');
      if (typeof window.GmMarkMutfakNotifSeen === 'function') {
        try {
          window.GmMarkMutfakNotifSeen();
        } catch (eSeen) {}
      }
    }
    state.lastMutfakOpen = openCnt;
    if (badge) {
      if (total > 0) {
        badge.textContent = String(total);
        badge.classList.remove('hidden');
      } else badge.classList.add('hidden');
    }
    setConn(true);
    if (boardFp === state.boardFp && root.childNodes.length) {
      return;
    }
    var savedScroll = captureMutfakScroll();
    state.boardFp = boardFp;
    if (!keys.length) {
      root.innerHTML =
        '<div class="col-span-full flex flex-col items-center justify-center py-20 text-center">' +
        '<div class="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mb-4 border-2 border-dashed border-slate-300">' +
        '<i class="fa-solid fa-mug-hot text-3xl text-slate-300"></i></div>' +
        '<h3 class="text-xl font-black text-slate-700 tracking-tight">Açık mutfak fişi yok</h3>' +
        '<p class="text-slate-400 font-medium text-sm mt-1">Masaya düşen ürünler burada belirecektir.</p></div>';
      return;
    }
    root.innerHTML = keys
      .map(function (mid) {
        var m = masaMap[mid] || {};
        var ad = m.masa_adi || m.ad || 'Masa ' + mid;
        var kat = m.kat_adi || '';
        return mutfakKartHtml(ad, kat, by[mid], maps, mid);
      })
      .join('');
    restoreMutfakScroll(savedScroll);
  }

  function mountMutfak(el) {
    el.innerHTML = mutfakShellHtml();
    bindShell(el);
    tickTime();
    state.tickTimer = window.setInterval(tickTime, 15000);
    ensurePersonel();
    renderMutfakBoard();
    loadMutfakTahta();
    if (api() && typeof api().fetchBootstrap === 'function') {
      api()
        .fetchBootstrap({ force: true })
        .then(function () {
          if (!state.destroyed) renderMutfakBoard();
        })
        .catch(function () {
          setConn(false);
        });
    }
    if (state.onLiveUpdated) {
      window.removeEventListener('gm-live-updated', state.onLiveUpdated);
    }
    state.onLiveUpdated = function (ev) {
      if (state.destroyed || document.hidden) return;
      var d = (ev && ev.detail) || {};
      if (d.source === 'lan_hub' || d.source === 'lan_garson') {
        state.mutfakTahta = mergeMutfakTahta(state.mutfakTahta);
        renderMutfakBoard();
        return;
      }
      if (state.liveDebounce) return;
      state.liveDebounce = window.setTimeout(function () {
        state.liveDebounce = null;
        if (state.destroyed) return;
        loadMutfakTahta();
      }, 250);
    };
    window.addEventListener('gm-live-updated', state.onLiveUpdated);
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
    state.timer = window.setInterval(function () {
      if (state.destroyed || document.hidden) return;
      try {
        if (api() && typeof api().isPanelLivePipelineRunning === 'function' && api().isPanelLivePipelineRunning()) {
          return;
        }
      } catch (eWs) {
        /* ignore */
      }
      loadMutfakTahta();
    }, 8000);
  }

  function bindShell(el) {
    var cancel = el.querySelector('#gm-siparis-confirm-cancel');
    var ok = el.querySelector('#gm-siparis-confirm-ok');
    var modal = el.querySelector('#gm-siparis-confirm-modal');
    var refresh = el.querySelector('#gm-sip-refresh');
    if (cancel) cancel.addEventListener('click', confirmClose);
    if (ok) {
      ok.addEventListener('click', function () {
        var cb = state.confirmCb;
        confirmClose();
        if (typeof cb === 'function') cb();
      });
    }
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) confirmClose();
      });
    }
    if (refresh) {
      refresh.addEventListener('click', function () {
        if (isMutfakRole()) {
          loadMutfakTahta();
          return;
        }
        siparisleriGetir();
      });
    }
    var list = el.querySelector('#siparis-listesi');
    if (list) list.addEventListener('click', onListClick);
    document.addEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (e.key === 'Escape') confirmClose();
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.siparisler = {
    name: 'siparisler',
    path: '/siparisler',
    mount: function (el) {
      state.destroyed = false;
      state.lastCount = -1;
      state.lastMutfakOpen = -1;
      state.listeFp = '';
      state.boardFp = '';
      state.lastListe = null;
      state.loading = false;
      if (isMutfakRole()) {
        try {
          window.location.hash = '#/mutfak';
        } catch (eHash) {
          /* ignore */
        }
        mountMutfak(el);
        return;
      }
      document.body.classList.add(BODY, 'gm-route-fullscreen', 'gm-pro-light-shell');
      el.innerHTML = shellHtml();
      bindShell(el);
      tickTime();
      state.tickTimer = window.setInterval(tickTime, 15000);
      ensurePersonel();
      siparisleriGetir();

      // Anlık: gm-live-updated (bulut WS / LAN / rev). Timer yalnız WS kopunca yedek.
      if (state.onLiveUpdated) {
        window.removeEventListener('gm-live-updated', state.onLiveUpdated);
      }
      state.onLiveUpdated = function () {
        if (state.destroyed || document.hidden) return;
        if (state.liveDebounce) return;
        state.liveDebounce = window.setTimeout(function () {
          state.liveDebounce = null;
          if (!state.destroyed) siparisleriGetir();
        }, 80);
      };
      window.addEventListener('gm-live-updated', state.onLiveUpdated);

      if (state.timer) {
        clearInterval(state.timer);
        state.timer = null;
      }
      state.timer = window.setInterval(function () {
        if (state.destroyed || document.hidden) return;
        try {
          if (api() && typeof api().isPanelLivePipelineRunning === 'function' && api().isPanelLivePipelineRunning()) {
            return;
          }
        } catch (eWs) {
          /* ignore */
        }
        siparisleriGetir();
      }, 8000);
    },
    unmount: function () {
      state.destroyed = true;
      if (state.timer) {
        clearInterval(state.timer);
        state.timer = null;
      }
      if (state.tickTimer) {
        clearInterval(state.tickTimer);
        state.tickTimer = null;
      }
      if (state.liveDebounce) {
        clearTimeout(state.liveDebounce);
        state.liveDebounce = null;
      }
      if (state.onLiveUpdated) {
        window.removeEventListener('gm-live-updated', state.onLiveUpdated);
        state.onLiveUpdated = null;
      }
      document.removeEventListener('keydown', onKey);
      confirmClose();
      document.body.classList.remove(BODY, 'gm-route-fullscreen', 'gm-pro-light-shell');
    },
  };

  window.GmPages.mutfak = {
    name: 'mutfak',
    path: '/mutfak',
    mount: function (el) {
      state.destroyed = false;
      state.lastCount = -1;
      state.lastMutfakOpen = -1;
      state.listeFp = '';
      state.boardFp = '';
      state.lastListe = null;
      state.loading = false;
      document.body.classList.add(BODY, 'gm-route-fullscreen', 'gm-pro-light-shell');
      if (typeof window.GmMarkMutfakNotifSeen === 'function') {
        try {
          window.GmMarkMutfakNotifSeen();
        } catch (eSeen) {}
      }
      mountMutfak(el);
    },
    unmount: window.GmPages.siparisler.unmount,
  };
})(window, document);
