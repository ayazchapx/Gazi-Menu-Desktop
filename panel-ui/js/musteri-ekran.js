/**
 * Yerel müşteri ekranı — web panel /panel/ekran2 birebir yapı.
 * Uzun liste: otomatik yavaş kaydır (aşağı → tepeye dön).
 * scrollTop yerine transform kullanır (Electron/flex'te daha güvenilir).
 */
(function () {
  'use strict';

  function esc(s) {
    if (typeof window.GmEsc === 'function') return window.GmEsc(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtMoney(n) {
    var x = Number(n) || 0;
    try {
      return (
        x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺'
      );
    } catch (e) {
      return x.toFixed(2) + ' ₺';
    }
  }

  function fmtUnit(n) {
    var x = Number(n) || 0;
    try {
      return (
        '₺ ' +
        x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
        ' / Adet'
      );
    } catch (e) {
      return '₺ ' + x.toFixed(2) + ' / Adet';
    }
  }

  function $(id) {
    return document.getElementById(id);
  }

  var scrollRaf = 0;
  var pauseTimer = null;
  var lastKalemFp = '';
  var scrollY = 0;
  var SCROLL_PX_PER_SEC = 28;
  var PAUSE_BOTTOM_MS = 2200;
  var PAUSE_TOP_MS = 1400;
  var currentVideoUrl = '';

  function playVideoEl(el) {
    if (!el) return;
    var p = el.play();
    if (p && typeof p.catch === 'function') p.catch(function () {});
  }

  function applyVideoUrl(url) {
    url = String(url || '').trim();
    var changed = url !== currentVideoUrl;
    currentVideoUrl = url;
    var has = !!url;
    document.body.classList.toggle('gm-me-has-video', has);
    var pattern = $('gm-me-left-pattern');
    if (pattern) pattern.classList.toggle('is-hidden', has);

    ['gm-me-idle-video', 'gm-me-left-video'].forEach(function (id) {
      var v = $(id);
      if (!v) return;
      if (!has) {
        v.pause();
        v.removeAttribute('src');
        try {
          v.load();
        } catch (eL) {
          /* ignore */
        }
        v.classList.add('is-hidden');
        return;
      }
      v.classList.remove('is-hidden');
      v.muted = true;
      v.loop = true;
      v.setAttribute('playsinline', '');
      if (changed || !v.getAttribute('src')) {
        v.src = url;
        try {
          v.load();
        } catch (e2) {
          /* ignore */
        }
      }
      playVideoEl(v);
    });
  }

  function syncVisibleVideo() {
    if (!currentVideoUrl) return;
    var idle = $('gm-me-idle');
    var ad = $('gm-me-adisyon');
    var idleOn = idle && !idle.classList.contains('is-hidden');
    var adOn = ad && !ad.classList.contains('is-hidden');
    if (idleOn) playVideoEl($('gm-me-idle-video'));
    if (adOn) playVideoEl($('gm-me-left-video'));
  }

  function clearScrollTimers() {
    if (scrollRaf) {
      cancelAnimationFrame(scrollRaf);
      scrollRaf = 0;
    }
    if (pauseTimer) {
      clearTimeout(pauseTimer);
      pauseTimer = null;
    }
  }

  function setInnerY(y) {
    scrollY = y;
    var inner = $('gm-me-list-inner');
    if (inner) inner.style.transform = 'translate3d(0,' + -Math.round(y) + 'px,0)';
  }

  function stopAutoScroll() {
    clearScrollTimers();
    lastKalemFp = '';
    setInnerY(0);
  }

  function overflowPx() {
    var list = $('gm-me-list');
    var inner = $('gm-me-list-inner');
    if (!list || !inner) return 0;
    void list.offsetHeight;
    void inner.offsetHeight;
    return Math.max(0, inner.scrollHeight - list.clientHeight);
  }

  function kalemFingerprint(kalemler) {
    if (!kalemler || !kalemler.length) return '0';
    var parts = [];
    for (var i = 0; i < kalemler.length; i++) {
      var k = kalemler[i] || {};
      parts.push(
        String(k.urun_adi || k.ad || '') +
          '|' +
          String(k.adet != null ? k.adet : k.net_adet || 0) +
          '|' +
          String(k.fiyat || 0) +
          '|' +
          String(k.varyasyon_ozet || k.kalem_notu || k.not || '')
      );
    }
    return String(kalemler.length) + '#' + parts.join(';');
  }

  function runDownLoop() {
    clearScrollTimers();
    var lastTs = 0;

    function tick(ts) {
      var ad = $('gm-me-adisyon');
      if (!ad || ad.classList.contains('is-hidden')) {
        stopAutoScroll();
        return;
      }
      var max = overflowPx();
      if (max <= 4) {
        setInnerY(0);
        stopAutoScroll();
        return;
      }
      if (!lastTs) lastTs = ts;
      var dt = Math.min(64, ts - lastTs) / 1000;
      lastTs = ts;
      var next = scrollY + SCROLL_PX_PER_SEC * dt;
      if (next >= max) {
        setInnerY(max);
        scrollRaf = 0;
        pauseTimer = setTimeout(function () {
          pauseTimer = null;
          setInnerY(0);
          pauseTimer = setTimeout(function () {
            pauseTimer = null;
            runDownLoop();
          }, PAUSE_TOP_MS);
        }, PAUSE_BOTTOM_MS);
        return;
      }
      setInnerY(next);
      scrollRaf = requestAnimationFrame(tick);
    }

    scrollRaf = requestAnimationFrame(tick);
  }

  function startAutoScroll() {
    clearScrollTimers();
    setInnerY(0);
    var max = overflowPx();
    if (max <= 4) return;
    pauseTimer = setTimeout(function () {
      pauseTimer = null;
      runDownLoop();
    }, 700);
  }

  function showIdle(payload) {
    stopAutoScroll();
    var idle = $('gm-me-idle');
    var ad = $('gm-me-adisyon');
    if (idle) idle.classList.remove('is-hidden');
    if (ad) ad.classList.add('is-hidden');
    var isletme = String((payload && payload.isletme) || '').trim();
    var sub = $('gm-me-isletme');
    if (sub) {
      if (isletme) {
        sub.textContent = isletme.toUpperCase();
        sub.classList.remove('is-hidden');
      } else {
        sub.textContent = '';
        sub.classList.add('is-hidden');
      }
    }
    if (payload && payload.videoUrl != null) applyVideoUrl(payload.videoUrl);
    syncVisibleVideo();
  }

  function kalemKartHtml(k) {
    var adet = Number(k.adet != null ? k.adet : k.net_adet) || 0;
    var fiyat = Number(k.fiyat) || 0;
    var line = adet * fiyat;
    if (k.indirim_tutar != null && Number(k.indirim_tutar) > 0) {
      line = Math.max(0, line - Number(k.indirim_tutar));
    }
    var adetLbl =
      (Math.abs(adet - Math.round(adet)) < 0.001 ? String(Math.round(adet)) : String(adet)) + 'x';
    var name = String(k.urun_adi || k.ad || 'Ürün').toUpperCase();
    var note = String(k.varyasyon_ozet || k.kalem_notu || k.not || '').trim();
    return (
      '<div class="bg-white p-5 rounded-2xl shadow-sm flex items-center gap-4">' +
      '<div class="w-14 h-14 shrink-0 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-black text-lg">' +
      esc(adetLbl) +
      '</div>' +
      '<div class="flex-1 min-w-0">' +
      '<div class="font-black text-slate-800 text-xl uppercase tracking-tight leading-tight">' +
      esc(name) +
      '</div>' +
      '<div class="text-slate-400 font-bold text-sm mt-1">' +
      esc(fmtUnit(fiyat)) +
      '</div>' +
      (note
        ? '<div class="text-slate-500 font-medium text-sm mt-1 normal-case tracking-normal">' +
          esc(note) +
          '</div>'
        : '') +
      '</div>' +
      '<div class="font-black text-slate-800 text-xl whitespace-nowrap">' +
      esc(fmtMoney(line)) +
      '</div>' +
      '</div>'
    );
  }

  function showAdisyon(payload) {
    var idle = $('gm-me-idle');
    var ad = $('gm-me-adisyon');
    if (idle) idle.classList.add('is-hidden');
    if (ad) ad.classList.remove('is-hidden');

    var katEl = $('gm-me-kat');
    var katAd = String((payload && payload.masa_kat) || '').trim();
    if (katEl) {
      if (katAd) {
        katEl.textContent = katAd.toUpperCase();
        katEl.classList.remove('is-hidden');
      } else {
        katEl.textContent = '';
        katEl.classList.add('is-hidden');
      }
    }

    var masaEl = $('gm-me-masa');
    if (masaEl) {
      var adM =
        String((payload && payload.masa_adi) || '').trim() ||
        (payload && payload.masa_id ? 'MASA ' + payload.masa_id : 'MASA');
      masaEl.textContent = adM.toUpperCase();
    }

    var list = $('gm-me-list');
    var inner = $('gm-me-list-inner');
    var kalemler = (payload && payload.kalemler) || [];
    var fp = kalemFingerprint(kalemler);
    var listChanged = fp !== lastKalemFp;

    if (inner) {
      if (!kalemler.length) {
        stopAutoScroll();
        lastKalemFp = fp;
        inner.innerHTML =
          '<div class="h-full flex flex-col items-center justify-center opacity-30 text-slate-500 py-16">' +
          '<i class="fa-solid fa-basket-shopping text-8xl mb-4"></i>' +
          '<h3 class="text-3xl font-black uppercase">Sipariş Bekleniyor</h3>' +
          '</div>';
      } else if (listChanged) {
        lastKalemFp = fp;
        inner.innerHTML = kalemler.map(kalemKartHtml).join('');
        // Layout oturunca kaydır
        setTimeout(startAutoScroll, 80);
        setTimeout(function () {
          if (overflowPx() > 4 && !scrollRaf && !pauseTimer) startAutoScroll();
        }, 450);
      }
      // Aynı ürün listesi: kaydırmayı bozma (sadece toplamlar güncellenir)
    } else if (list) {
      // Eski DOM yedek (inner yoksa)
      if (!kalemler.length) {
        stopAutoScroll();
        list.innerHTML =
          '<div class="h-full flex flex-col items-center justify-center opacity-30 text-slate-500">' +
          '<i class="fa-solid fa-basket-shopping text-8xl mb-4"></i>' +
          '<h3 class="text-3xl font-black uppercase">Sipariş Bekleniyor</h3>' +
          '</div>';
      } else if (listChanged) {
        lastKalemFp = fp;
        list.innerHTML = kalemler.map(kalemKartHtml).join('');
        setTimeout(startAutoScroll, 80);
      }
    }

    var araEl = $('gm-me-ara');
    if (araEl) araEl.textContent = fmtMoney(payload.ara_toplam);

    var indN = Math.abs(Number(payload.genel_indirim) || 0);
    var indEl = $('gm-me-ind');
    if (indEl) indEl.textContent = '- ' + fmtMoney(indN);

    var srvN = Number(payload.servis_ucreti) || 0;
    var srvRow = $('gm-me-row-srv');
    var srvEl = $('gm-me-srv');
    if (srvEl) srvEl.textContent = fmtMoney(srvN);
    if (srvRow) {
      if (Math.abs(srvN) < 0.009) srvRow.classList.add('is-hidden');
      else srvRow.classList.remove('is-hidden');
    }

    var odenenN = Number(payload.odenen_tutar) || 0;
    var odRow = $('gm-me-row-odenen');
    var odEl = $('gm-me-odenen');
    if (odEl) odEl.textContent = fmtMoney(odenenN);
    if (odRow) {
      if (Math.abs(odenenN) < 0.009) odRow.classList.add('is-hidden');
      else odRow.classList.remove('is-hidden');
    }

    var kalan =
      payload.kalan_tutar != null
        ? payload.kalan_tutar
        : payload.toplam != null
          ? payload.toplam
          : 0;
    var kalanEl = $('gm-me-kalan');
    if (kalanEl) kalanEl.textContent = fmtMoney(kalan);
    if (payload && payload.videoUrl != null) applyVideoUrl(payload.videoUrl);
    syncVisibleVideo();
  }

  function apply(payload) {
    payload = payload || { mode: 'idle' };
    if (payload.videoUrl != null) applyVideoUrl(payload.videoUrl);
    var mode = String(payload.mode || 'idle').toLowerCase();
    if (mode === 'adisyon') showAdisyon(payload);
    else showIdle(payload);
  }

  function boot() {
    var host = window.GmHost;
    if (host && typeof host.getCustomerDisplay === 'function') {
      Promise.resolve(host.getCustomerDisplay())
        .then(apply)
        .catch(function () {
          apply({ mode: 'idle' });
        });
    } else {
      apply({ mode: 'idle' });
    }
    if (host && typeof host.onCustomerDisplay === 'function') {
      host.onCustomerDisplay(apply);
    }
    if (host && typeof host.onCustomerDisplayConfig === 'function') {
      host.onCustomerDisplayConfig(function (cfg) {
        applyVideoUrl(cfg && cfg.videoUrl);
        syncVisibleVideo();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
