/**
 * Native gap pages — anons, sadakat, TV menü (boarding)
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
  function para(n) {
    var v = parseFloat(n);
    if (isNaN(v)) return '0,00';
    return v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function tarihFmt(s) {
    if (!s) return '—';
    return String(s).replace('T', ' ').substring(0, 16);
  }
  function chk(on) {
    return on ? 'checked' : '';
  }

  /* ——— ANONS ——— */
  var an = {
    destroyed: false,
    rootEl: null,
    tick: null,
    poll: null,
    liveDebounce: null,
    onLiveUpdated: null,
    title: 'SESLİ ANONS',
    back: '#/dashboard',
    liste: [],
    yapilan: [],
    motor: 'browser',
    hazir: false,
    sesCaliniyor: false,
    sonMetin: '',
    busyId: '',
  };
  function anPost(f) {
    return L().posPost('/islem/anons-islem.php', f || {});
  }
  function anOk(r) {
    return r && (r.durum === 'tamam' || r.ok);
  }
  function anDetayHtml(detay, adisyonId) {
    if (!detay || !detay.urunler || !detay.urunler.length) {
      if (adisyonId) {
        return '<p class="text-xs text-slate-400 mt-2">Adisyon: <span class="font-mono">' + esc(adisyonId) + '</span></p>';
      }
      return '';
    }
    var urunSatir = detay.urunler
      .map(function (u) {
        return (
          '<li class="flex justify-between gap-2 text-xs"><span class="text-slate-600">' +
          esc((u.adet || '') + '× ' + (u.ad || '')) +
          '</span><span class="font-bold text-slate-800 shrink-0">' +
          para(u.satir_toplam) +
          ' ₺</span></li>'
        );
      })
      .join('');
    var alt = '';
    if (detay.odeme_yontemi) {
      alt += '<span class="text-[10px] font-bold uppercase text-slate-400">Ödeme: ' + esc(detay.odeme_yontemi) + '</span>';
    }
    if (detay.net_tutar > 0) {
      alt += '<span class="text-sm font-black text-slate-900">' + para(detay.net_tutar) + ' ₺</span>';
    }
    return (
      '<div class="mt-3 pt-3 border-t border-slate-100">' +
      '<p class="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">Adisyon detayı' +
      (adisyonId ? ' · ' + esc(adisyonId) : '') +
      '</p><ul class="space-y-1 mb-2">' +
      urunSatir +
      '</ul><div class="flex items-center justify-between gap-2">' +
      alt +
      '</div>' +
      (detay.kapanis_tarihi ? '<p class="text-[10px] text-slate-400 mt-1">Kapanış: ' + esc(tarihFmt(detay.kapanis_tarihi)) + '</p>' : '') +
      '</div>'
    );
  }
  function anKart(k, mod) {
    var sira = parseInt(k.sira_no, 10) || 0;
    var isim = (k.musteri_adi || '').trim();
    var baslik = sira > 0 ? '#' + sira : isim || 'Müşteri';
    var aksiyon = '';
    if (mod === 'bekleyen') {
      var busy = String(an.busyId) === String(k.id);
      aksiyon =
        '<div class="flex gap-2 mt-4">' +
        '<button type="button" data-anons="' +
        esc(k.id) +
        '" ' +
        (an.sesCaliniyor || !an.hazir ? 'disabled' : '') +
        ' class="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-black text-sm">' +
        (busy
          ? '<i class="fa-solid fa-spinner fa-spin mr-2"></i>Üretiliyor...'
          : '<i class="fa-solid fa-volume-high mr-2"></i>Anons Yap') +
        '</button>' +
        '<button type="button" data-iptal="' +
        esc(k.id) +
        '" class="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 border border-slate-200" title="İptal"><i class="fa-solid fa-xmark"></i></button></div>';
    } else {
      aksiyon =
        '<p class="text-xs text-emerald-700 font-bold mt-3"><i class="fa-solid fa-check mr-1"></i>Anons: ' +
        esc(tarihFmt(k.anons_tarihi)) +
        '</p>';
    }
    return (
      '<div class="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 flex flex-col">' +
      '<div class="flex items-start justify-between gap-2"><div>' +
      '<p class="text-2xl font-black text-sky-700">' +
      esc(baslik) +
      '</p><p class="text-slate-900 font-bold mt-0.5">' +
      esc(isim || '—') +
      '</p><p class="text-slate-400 text-xs mt-1">' +
      esc(tarihFmt(k.kapanis_tarihi || k.olusturma_tarihi)) +
      '</p></div>' +
      (sira > 0
        ? '<span class="shrink-0 px-3 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-100 text-xs font-black">' +
          sira +
          '. sıra</span>'
        : '') +
      '</div><p class="text-slate-600 text-sm italic mt-2">' +
      esc(k.anons_metni || '') +
      '</p>' +
      anDetayHtml(k.adisyon_detay || {}, k.adisyon_id || '') +
      aksiyon +
      '</div>'
    );
  }
  function anTarayiciSes(metin) {
    return new Promise(function (resolve, reject) {
      if (!('speechSynthesis' in window)) {
        reject(new Error('Tarayıcı ses sentezi desteklenmiyor.'));
        return;
      }
      var utter = new SpeechSynthesisUtterance(metin);
      utter.lang = 'tr-TR';
      utter.rate = 0.95;
      utter.pitch = 1;
      var sesler = window.speechSynthesis.getVoices();
      var trSes = sesler.find(function (v) {
        return (v.lang || '').toLowerCase().indexOf('tr') === 0;
      });
      if (trSes) utter.voice = trSes;
      utter.onend = function () {
        an.sesCaliniyor = false;
        resolve();
      };
      utter.onerror = function () {
        an.sesCaliniyor = false;
        reject(new Error('Tarayıcı sesi çalınamadı'));
      };
      an.sesCaliniyor = true;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    });
  }
  function anMp3(audioBase64, mime) {
    return new Promise(function (resolve, reject) {
      if (!audioBase64) {
        reject(new Error('Ses verisi yok'));
        return;
      }
      var player = document.getElementById('gm-anons-player');
      if (!player) {
        reject(new Error('Ses oynatıcı yok'));
        return;
      }
      player.src = 'data:' + (mime || 'audio/mpeg') + ';base64,' + audioBase64;
      player.onended = function () {
        an.sesCaliniyor = false;
        resolve();
      };
      player.onerror = function () {
        an.sesCaliniyor = false;
        reject(new Error('Ses çalınamadı'));
      };
      an.sesCaliniyor = true;
      player.play().catch(function (e) {
        an.sesCaliniyor = false;
        reject(e);
      });
    });
  }
  function anCal(data) {
    var metin = (data.metin || '').trim();
    if (!metin) return Promise.reject(new Error('Anons metni boş'));
    if ((data.ses_modu || '') === 'browser' || !data.audio_base64) return anTarayiciSes(metin);
    return anMp3(data.audio_base64, data.mime);
  }
  function anPaint() {
    var motorEtiket = an.motor === 'elevenlabs' ? 'ElevenLabs AI' : 'Tarayıcı (ücretsiz)';
    var uyari = '';
    if (!an.hazir) {
      uyari =
        '<div class="mb-6 p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm"><i class="fa-solid fa-info-circle mr-2"></i>Anons modülü aktif değil veya entegrasyon kapalı. Platform yöneticinizden Admin → Anons bölümünde entegrasyonu açmasını isteyin.</div>';
    } else if (an.motor === 'browser') {
      uyari =
        '<div class="mb-6 p-5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 text-sm"><i class="fa-solid fa-volume-high mr-2"></i>Ücretsiz mod: ses tarayıcınızın Türkçe sesiyle okunur (Chrome / Edge önerilir).</div>';
    }
    var bekleyen =
      an.liste.length === 0
        ? '<div class="col-span-full text-center py-14 text-slate-400 border border-dashed border-slate-200 rounded-2xl bg-slate-50"><i class="fa-solid fa-bell-slash text-3xl mb-3 opacity-40"></i><p class="font-bold text-slate-600">Bekleyen anons yok</p><p class="text-xs mt-1">Self serviste isim girilip ödeme alındığında burada görünür</p></div>'
        : an.liste.map(function (k) {
            return anKart(k, 'bekleyen');
          }).join('');
    var yapilan =
      an.yapilan.length === 0
        ? '<div class="col-span-full text-center py-10 text-slate-400 text-sm border border-dashed border-slate-200 rounded-2xl bg-slate-50">Henüz yapılan anons yok</div>'
        : an.yapilan
            .map(function (k) {
              return anKart(k, 'yapilan');
            })
            .join('');
    paint(
      an,
      '<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">' +
        '<div><p class="text-sky-600 text-xs font-black uppercase tracking-widest mb-1">' +
        esc(motorEtiket) +
        '</p><p class="text-slate-500 text-sm">Self servis satışları (isimle)</p></div>' +
        '<div class="flex items-center gap-2"><span class="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-black ' +
        (an.hazir ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200') +
        '"><i class="fa-solid ' +
        (an.hazir ? 'fa-circle-check' : 'fa-triangle-exclamation') +
        '"></i>' +
        (an.hazir ? 'Anons Hazır' : 'Anons Ayarı Eksik') +
        '</span><button type="button" data-yenile class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-bold border border-slate-200 text-slate-700"><i class="fa-solid fa-rotate mr-1"></i> Yenile</button></div></div>' +
        uyari +
        '<section class="mb-10"><div class="flex items-center justify-between gap-3 mb-4"><h2 class="text-lg font-black text-slate-900 flex items-center gap-2"><span class="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center"><i class="fa-solid fa-bell"></i></span>Anons Bekleyenler</h2><span class="text-xs font-black text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">' +
        an.liste.length +
        '</span></div><p class="text-xs text-slate-500 mb-4">Müşteri siparişte ismini girdikten ve ödeme alındıktan sonra burada görünür.</p><div class="grid gap-4 lg:grid-cols-2">' +
        bekleyen +
        '</div></section>' +
        '<section class="mb-10"><div class="flex items-center justify-between gap-3 mb-4"><h2 class="text-lg font-black text-slate-900 flex items-center gap-2"><span class="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center"><i class="fa-solid fa-check"></i></span>Yapılan Anonslar</h2><span class="text-xs font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">' +
        an.yapilan.length +
        '</span></div><div class="grid gap-4 lg:grid-cols-2">' +
        yapilan +
        '</div></section>' +
        '<div class="p-6 rounded-2xl bg-slate-50 border border-slate-200"><h2 class="text-lg font-black mb-4 flex items-center gap-2 text-slate-900"><i class="fa-solid fa-microphone text-sky-600"></i> Manuel Anons</h2><div class="grid sm:grid-cols-3 gap-3"><div class="sm:col-span-2"><label class="text-xs font-bold text-slate-500 uppercase tracking-wider">Müşteri adı</label><input type="text" id="gm-an-isim" maxlength="120" placeholder="Örn: Mehmet veya Sultan" class="mt-1 w-full px-4 py-4 rounded-xl bg-white border border-slate-200 text-slate-900 text-lg font-bold"></div><div><label class="text-xs font-bold text-slate-500 uppercase tracking-wider">Sıra no (opsiyonel)</label><input type="number" id="gm-an-sira" min="0" placeholder="3" class="mt-1 w-full px-4 py-4 rounded-xl bg-white border border-slate-200 text-slate-900 text-lg font-bold"></div></div><button type="button" data-manuel ' +
        (an.hazir && !an.sesCaliniyor ? '' : 'disabled') +
        ' class="mt-4 w-full sm:w-auto px-8 py-4 rounded-2xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-black text-lg"><i class="fa-solid fa-volume-high mr-2"></i> Anons Yap</button><p class="text-slate-500 text-xs mt-3">Örnek: <em>Mehmet Bey Siparişiniz hazır</em></p></div>' +
        (an.sonMetin
          ? '<div class="mt-6 p-5 rounded-2xl bg-sky-50 border border-sky-200"><p class="text-sky-700 text-xs font-black uppercase tracking-widest mb-1">Son anons</p><p class="text-2xl font-black text-slate-900">' +
            esc(an.sonMetin) +
            '</p></div>'
          : '') +
        '<audio id="gm-anons-player" class="hidden"></audio>'
    );
  }
  function anLoad(keepBusy) {
    if (!keepBusy) an.busyId = '';
    return anPost({ islem: 'liste' })
      .then(function (d) {
        if (an.destroyed) return;
        if (!anOk(d)) {
          an.liste = an.liste || [];
          an.yapilan = an.yapilan || [];
          an.hazir = false;
          anPaint();
          return;
        }
        an.liste = d.liste || [];
        an.yapilan = d.yapilan || [];
        an.motor = d.motor || 'browser';
        an.hazir = !!d.hazir;
        try {
          sessionStorage.setItem(
            'gm_anons_cache',
            JSON.stringify({
              liste: an.liste,
              yapilan: an.yapilan,
              motor: an.motor,
              hazir: an.hazir,
              at: Date.now(),
            })
          );
        } catch (eC) {
          /* ignore */
        }
        anPaint();
      })
      .catch(function (err) {
        if (an.destroyed) return;
        an.liste = an.liste || [];
        an.yapilan = an.yapilan || [];
        an.hazir = false;
        var msg = String((err && err.message) || err || '');
        // 401/403 / timeout — spinner'da kalma; UI'yi boya
        anPaint();
        if (msg && !/abort|timeout|403|401|Forbidden|Unauthorized/i.test(msg)) {
          toast(msg.length > 80 ? 'Liste alınamadı' : msg, 'error');
        }
      });
  }
  function anPeekCache() {
    try {
      var c = JSON.parse(sessionStorage.getItem('gm_anons_cache') || 'null');
      if (!c || typeof c !== 'object') return null;
      if (c.at && Date.now() - Number(c.at) > 30 * 60 * 1000) return null;
      return c;
    } catch (e) {
      return null;
    }
  }
  function anBoot() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = function () {
        window.speechSynthesis.getVoices();
      };
    }
    // Anında boya — ağ beklerken spinner'da kalma
    var cached = anPeekCache();
    if (cached) {
      an.liste = cached.liste || [];
      an.yapilan = cached.yapilan || [];
      an.motor = cached.motor || 'browser';
      an.hazir = !!cached.hazir;
    } else {
      an.liste = [];
      an.yapilan = [];
      an.hazir = false;
    }
    anPaint();
    anLoad(true);

    // Anons kuyruğu panel WS'te yok — gm-live-updated bonus, timer asıl kanal
    if (an.onLiveUpdated) {
      window.removeEventListener('gm-live-updated', an.onLiveUpdated);
    }
    an.onLiveUpdated = function () {
      if (an.destroyed || document.hidden || an.sesCaliniyor) return;
      if (an.liveDebounce) return;
      an.liveDebounce = window.setTimeout(function () {
        an.liveDebounce = null;
        if (!an.destroyed && !an.sesCaliniyor) anLoad(true);
      }, 80);
    };
    window.addEventListener('gm-live-updated', an.onLiveUpdated);

    if (an.poll) window.clearInterval(an.poll);
    an.poll = window.setInterval(function () {
      if (an.sesCaliniyor || an.destroyed || document.hidden) return;
      anLoad(true);
    }, 8000);
  }
  an.onClick = function (e) {
    if (e.target.closest('[data-yenile]')) {
      anLoad();
      return;
    }
    var iptal = e.target.closest('[data-iptal]');
    if (iptal) {
      if (!window.confirm('Bu kaydı iptal etmek istiyor musunuz?')) return;
      anPost({ islem: 'iptal', kuyruk_id: iptal.getAttribute('data-iptal') }).then(function () {
        anLoad();
      });
      return;
    }
    var btn = e.target.closest('[data-anons]');
    if (btn) {
      if (an.sesCaliniyor) return;
      var id = btn.getAttribute('data-anons');
      an.busyId = id;
      anPaint();
      anPost({ islem: 'anons_yap', kuyruk_id: id })
        .then(function (data) {
          if (!anOk(data)) {
            toast((data && data.mesaj) || 'Anons yapılamadı', 'error');
            return null;
          }
          an.sonMetin = data.metin || '';
          return anCal(data);
        })
        .then(function (ok) {
          if (ok === null) return;
          return anLoad();
        })
        .catch(function (err) {
          toast((err && err.message) || 'Anons hatası', 'error');
        })
        .then(function () {
          an.busyId = '';
          an.sesCaliniyor = false;
          if (!an.destroyed) anPaint();
        });
      return;
    }
    if (e.target.closest('[data-manuel]')) {
      if (an.sesCaliniyor) return;
      var isimEl = document.getElementById('gm-an-isim');
      var siraEl = document.getElementById('gm-an-sira');
      var isim = ((isimEl && isimEl.value) || '').trim();
      var sira = parseInt((siraEl && siraEl.value) || '0', 10) || 0;
      if (!isim && sira <= 0) {
        toast('Müşteri adı veya sıra numarası girin.', 'error');
        return;
      }
      an.sesCaliniyor = true;
      anPaint();
      anPost({ islem: 'manuel_anons', musteri_adi: isim, sira_no: sira > 0 ? sira : '' })
        .then(function (data) {
          if (!anOk(data)) {
            toast((data && data.mesaj) || 'Anons yapılamadı', 'error');
            return null;
          }
          an.sonMetin = data.metin || '';
          return anCal(data);
        })
        .then(function (ok) {
          if (ok === null) return;
          return anLoad();
        })
        .catch(function (err) {
          toast((err && err.message) || 'Anons hatası', 'error');
        })
        .then(function () {
          an.sesCaliniyor = false;
          if (!an.destroyed) anPaint();
        });
    }
  };
  an.onChange = noop;
  an.onSubmit = function (e) {
    e.preventDefault();
  };
  an.onUnmount = function () {
    if (an.poll) window.clearInterval(an.poll);
    an.poll = null;
    if (an.liveDebounce) window.clearTimeout(an.liveDebounce);
    an.liveDebounce = null;
    if (an.onLiveUpdated) {
      window.removeEventListener('gm-live-updated', an.onLiveUpdated);
      an.onLiveUpdated = null;
    }
    an.sesCaliniyor = false;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  };
  var anLife = bindPage(an, anBoot);

  /* ——— SADAKAT ——— */
  var sd = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'SADAKAT SİSTEMİ',
    back: '#/dashboard',
    ayar: {},
    kademeler: [],
  };
  function sdPost(f) {
    return L().posPost('/islem/sadakat-islem.php', f || {});
  }
  function sdTier(kod) {
    var k = String(kod || '').toLowerCase();
    if (k.indexOf('gold') >= 0) return { icon: 'fa-crown', bg: 'bg-amber-100 text-amber-600' };
    if (k.indexOf('vip') >= 0) return { icon: 'fa-gem', bg: 'bg-violet-100 text-violet-600' };
    if (k.indexOf('business') >= 0 || k.indexOf('is') >= 0) return { icon: 'fa-briefcase', bg: 'bg-blue-100 text-blue-600' };
    return { icon: 'fa-star', bg: 'bg-slate-100 text-slate-600' };
  }
  function sdPaint() {
    var a = sd.ayar || {};
    var oran = parseFloat(a.puan_oran_yuzde || 0) || 0;
    var ornek = Math.round(100 * oran / 100);
    var aktif = parseInt(a.sadakat_aktif, 10) === 1;
    var kullanim = parseInt(a.puan_kullanim_aktif, 10) === 1;
    var statu = parseInt(a.statu_sistemi_aktif, 10) === 1;
    var kad = (sd.kademeler || []).filter(function (k) {
      return parseInt(k.durum, 10) !== 0;
    });
    var kadHtml =
      kad.length === 0
        ? '<div class="text-center py-10 bg-slate-50/50 rounded-3xl border border-dashed border-slate-200"><p class="text-slate-600 font-bold text-sm">Henüz kademe tanımlı değil</p><a href="#/sadakat-statu-kademeleri" class="inline-block mt-3 text-violet-600 font-bold text-xs hover:underline">Kademe ekle →</a></div>'
        : '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
          kad
            .map(function (k) {
              var st = sdTier(k.kod);
              return (
                '<div class="flex items-center gap-4 p-4 rounded-2xl border border-slate-100"><span class="w-11 h-11 rounded-xl ' +
                st.bg +
                ' flex items-center justify-center shrink-0"><i class="fa-solid ' +
                st.icon +
                '"></i></span><div class="min-w-0 flex-1"><p class="font-black text-slate-800 truncate">' +
                esc(k.etiket) +
                '</p><p class="text-[10px] text-slate-400 font-bold">' +
                (parseInt(k.min_kazanim_puan, 10) || 0) +
                '+ puan · Sepet %' +
                (parseFloat(k.sepet_indirim_yuzde) || 0) +
                '</p></div></div>'
              );
            })
            .join('') +
          '</div>';
    paint(
      sd,
      '<div class="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6"><p class="text-slate-500 text-sm font-medium">Puan kazanımı, kullanım ve statü indirimlerini yönetin. <strong class="text-violet-600">1 puan = 1 ₺</strong></p><a href="#/sadakat-statu-kademeleri" class="inline-flex items-center gap-2 bg-white border border-slate-200 text-slate-700 px-5 py-3 rounded-2xl font-bold text-sm"><i class="fa-solid fa-ranking-star text-violet-500"></i>Statü Kademeleri</a></div>' +
        '<div class="bg-gradient-to-r from-violet-600 to-indigo-600 rounded-[28px] p-6 text-white mb-8"><h2 class="text-lg font-black mb-2">Sabit puan değeri: 1 puan = 1 ₺</h2><p class="text-sm text-white/90">Kazanım oranını buna göre belirleyin. Örnek: 100 ₺ sipariş → <strong>' +
        ornek +
        ' puan</strong> = ' +
        ornek +
        ' ₺ indirim.</p></div>' +
        '<div class="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">' +
        '<div class="bg-white p-6 rounded-[32px] border border-slate-100"><p class="text-xs font-black text-slate-400 uppercase">Kazanım Oranı</p><h3 class="text-2xl font-black">%' +
        oran.toLocaleString('tr-TR', { maximumFractionDigits: 1 }) +
        '</h3></div>' +
        '<div class="bg-white p-6 rounded-[32px] border border-slate-100"><p class="text-xs font-black text-slate-400 uppercase">Sistem Durumu</p><h3 class="text-2xl font-black">' +
        (aktif ? 'Aktif' : 'Kapalı') +
        '</h3></div>' +
        '<div class="bg-violet-600 p-6 rounded-[32px] text-white"><p class="text-xs font-black text-white/70 uppercase">Statü Kademesi</p><h3 class="text-2xl font-black">' +
        kad.length +
        ' <span class="text-base font-bold opacity-80">kademe</span></h3></div></div>' +
        '<form id="gm-sd-form" class="grid grid-cols-1 xl:grid-cols-3 gap-8"><div class="xl:col-span-1 bg-white rounded-[32px] p-8 border border-slate-100"><h3 class="font-black text-slate-800 uppercase mb-6">Yapılandırma</h3>' +
        '<label class="mb-6 p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between cursor-pointer"><span><span class="block font-bold text-slate-700 text-sm">Sadakat Sistemi</span><span class="text-xs text-slate-400">Menüde puan ve statü</span></span><input type="checkbox" name="sadakat_aktif" value="1" class="w-5 h-5" ' +
        chk(aktif) +
        '></label>' +
        '<label class="block text-xs font-black text-slate-400 uppercase mb-2">Müşteri Kazanım Oranı</label><div class="relative mb-6"><input type="number" step="0.01" min="0" max="100" name="puan_oran_yuzde" value="' +
        esc(a.puan_oran_yuzde || 0) +
        '" class="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 font-bold text-center text-lg pr-12"><div class="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">%</div></div>' +
        '<label class="p-4 rounded-2xl border border-slate-100 flex items-center justify-between mb-3 cursor-pointer"><span class="font-bold text-slate-700 text-sm">Puan kullanımı</span><input type="checkbox" name="puan_kullanim_aktif" value="1" class="w-5 h-5" ' +
        chk(kullanim) +
        '></label>' +
        '<label class="p-4 rounded-2xl border border-slate-100 flex items-center justify-between mb-8 cursor-pointer"><span class="font-bold text-slate-700 text-sm">Statü indirimi</span><input type="checkbox" name="statu_sistemi_aktif" value="1" class="w-5 h-5" ' +
        chk(statu) +
        '></label>' +
        '<button type="submit" class="w-full bg-violet-600 text-white py-4 rounded-2xl font-black uppercase">Ayarları Kaydet</button></div>' +
        '<div class="xl:col-span-2 bg-white rounded-[32px] p-8 border border-slate-100"><h3 class="font-black text-slate-800 uppercase mb-6">Aktif statü kademeleri</h3>' +
        kadHtml +
        '</div></form>'
    );
  }
  sd.onClick = noop;
  sd.onChange = noop;
  sd.onSubmit = function (e) {
    var form = e.target.closest('#gm-sd-form');
    if (!form) return;
    e.preventDefault();
    var f = fdFields(form);
    f.islem = 'kaydet';
    sdPost(f).then(function (r) {
      if (r && r.ok) {
        toast(r.mesaj || 'Kaydedildi', 'success');
        sdLoad();
      } else toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
    });
  };
  function sdLoad() {
    sdPost({ islem: 'liste' }).then(function (d) {
      if (sd.destroyed) return;
      if (!d || !d.ok) {
        paint(sd, '<p class="text-rose-600 font-bold">' + esc((d && d.mesaj) || 'Yüklenemedi') + '</p>');
        return;
      }
      sd.ayar = d.ayar || {};
      sd.kademeler = d.kademeler || [];
      sdPaint();
    });
  }
  var sdLife = bindPage(sd, sdLoad);

  var sk = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'STATÜ KADEMELERİ',
    back: '#/sadakat-ayarlar',
    kademeler: [],
  };
  function skPaint() {
    var aktif = (sk.kademeler || []).filter(function (k) {
      return parseInt(k.durum, 10) !== 0;
    });
    var transfer = aktif.filter(function (k) {
      return parseInt(k.puan_transfer_aktif, 10) === 1;
    }).length;
    var list =
      aktif.length === 0
        ? '<div class="text-center py-14 bg-slate-50/50 rounded-3xl border border-dashed border-slate-200"><h4 class="text-slate-900 font-bold">Henüz kademe yok</h4><p class="text-slate-500 text-sm mt-1">Yukarıdaki formdan Gold, VIP veya özel statü ekleyin.</p></div>'
        : aktif
            .map(function (k) {
              var st = sdTier(k.kod);
              var sil =
                parseInt(k.silinemez, 10) === 1
                  ? ''
                  : '<button type="button" data-sil="' +
                    esc(k.id) +
                    '" class="w-11 h-11 rounded-xl bg-slate-50 text-slate-400 hover:bg-red-50 hover:text-red-500"><i class="fa-solid fa-trash-can"></i></button>';
              return (
                '<div class="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl border border-slate-100">' +
                '<div class="flex items-center gap-5"><div class="w-14 h-14 rounded-2xl ' +
                st.bg +
                ' flex items-center justify-center"><i class="fa-solid ' +
                st.icon +
                ' text-lg"></i></div><div><p class="text-lg font-black text-slate-800">' +
                esc(k.etiket) +
                (parseInt(k.silinemez, 10) === 1
                  ? ' <span class="text-[9px] font-black uppercase bg-slate-100 text-slate-500 px-2 py-0.5 rounded-md">Temel</span>'
                  : '') +
                (parseInt(k.puan_transfer_aktif, 10) === 1
                  ? ' <span class="text-[9px] font-black uppercase bg-amber-100 text-amber-700 px-2 py-0.5 rounded-md">Transfer</span>'
                  : '') +
                '</p><p class="text-[10px] text-slate-400 font-bold uppercase">' +
                esc(k.kod || '') +
                '</p></div></div>' +
                '<div class="flex flex-wrap items-center gap-6"><div><p class="text-[10px] font-black text-slate-400 uppercase">Min. puan</p><p class="text-xl font-black">' +
                (parseInt(k.min_kazanim_puan, 10) || 0) +
                '</p></div><div><p class="text-[10px] font-black text-emerald-500 uppercase">Sepet</p><p class="text-xl font-black text-emerald-600">%' +
                (parseFloat(k.sepet_indirim_yuzde) || 0) +
                '</p></div>' +
                sil +
                '</div></div>'
              );
            })
            .join('');
    paint(
      sk,
      '<div class="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">' +
        '<div class="bg-white p-6 rounded-[32px] border border-slate-100"><p class="text-xs font-black text-slate-400 uppercase">Toplam Kademe</p><h3 class="text-2xl font-black">' +
        aktif.length +
        '</h3></div>' +
        '<div class="bg-white p-6 rounded-[32px] border border-slate-100"><p class="text-xs font-black text-slate-400 uppercase">Transfer Yetkisi</p><h3 class="text-2xl font-black">' +
        transfer +
        ' kademe</h3></div>' +
        '<div class="bg-violet-600 p-6 rounded-[32px] text-white"><p class="text-xs font-black text-white/70 uppercase">Panel etiketi</p><h3 class="text-lg font-black">STATU-VIP %X</h3></div></div>' +
        '<div class="bg-white rounded-[32px] p-8 border border-slate-100"><h3 class="font-black text-slate-800 uppercase mb-6">Kademe Tanımla</h3>' +
        '<form id="gm-sk-form" class="bg-slate-50 p-6 rounded-[24px] border border-slate-100 mb-8 grid grid-cols-1 md:grid-cols-5 gap-4 items-end">' +
        '<div class="md:col-span-2"><label class="block text-[10px] font-black text-slate-400 uppercase mb-2">Görünen ad</label><input name="yeni_etiket" required placeholder="Örn: Gold Üye" class="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl font-bold text-sm"></div>' +
        '<div><label class="block text-[10px] font-black text-slate-400 uppercase mb-2">Min. puan</label><input type="number" name="yeni_min_puan" min="0" value="0" class="w-full px-4 py-3 bg-white border rounded-xl font-bold text-sm text-center"></div>' +
        '<div><label class="block text-[10px] font-black text-slate-400 uppercase mb-2">Sepet %</label><input type="number" step="0.01" name="yeni_sepet" min="0" value="0" class="w-full px-4 py-3 bg-white border rounded-xl font-bold text-sm text-center"></div>' +
        '<div><label class="flex items-center gap-2 text-[10px] font-black text-slate-500 uppercase mb-2"><input type="checkbox" name="yeni_transfer" value="1"> Transfer</label><button type="submit" class="w-full bg-violet-600 text-white py-3 rounded-xl font-bold text-sm"><i class="fa-solid fa-plus mr-1"></i> Ekle</button></div></form>' +
        list +
        '</div>'
    );
  }
  sk.onClick = function (e) {
    var sil = e.target.closest('[data-sil]');
    if (!sil) return;
    if (!window.confirm('Bu kademe silinsin mi?')) return;
    sdPost({ islem: 'kademe_sil', id: sil.getAttribute('data-sil') }).then(function (r) {
      if (r && r.ok) {
        toast(r.mesaj || 'Güncellendi', 'success');
        skLoad();
      } else toast((r && r.mesaj) || 'Silinemedi', 'error');
    });
  };
  sk.onChange = noop;
  sk.onSubmit = function (e) {
    var form = e.target.closest('#gm-sk-form');
    if (!form) return;
    e.preventDefault();
    var f = fdFields(form);
    f.islem = 'kademe_ekle';
    sdPost(f).then(function (r) {
      if (r && r.ok) {
        toast(r.mesaj || 'Eklendi', 'success');
        skLoad();
      } else toast((r && r.mesaj) || 'Eklenemedi', 'error');
    });
  };
  function skLoad() {
    sdPost({ islem: 'liste' }).then(function (d) {
      if (sk.destroyed) return;
      sk.kademeler = (d && d.kademeler) || [];
      skPaint();
    });
  }
  var skLife = bindPage(sk, skLoad);

  /* ——— TV MENÜ / BOARDING ——— */
  var bd = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'TV MENÜ AYARLARI',
    back: '#/dashboard',
    cihazId: 0,
    data: null,
  };
  function bdPost(f) {
    return L().posPost('/islem/boarding-ayar-islem.php', f || {});
  }
  function bdKatTumunu(a, kategoriler) {
    if (!a) return true;
    if (a.kategori_ids == null) return true;
    var ids = a.kategori_ids;
    if (!Array.isArray(ids)) return true;
    return ids.length === 0 ? false : ids.length >= (kategoriler || []).length;
  }
  function bdKatSecili(a, kid) {
    if (!a || a.kategori_ids == null) return true;
    var ids = (a.kategori_ids || []).map(Number);
    return ids.indexOf(Number(kid)) >= 0;
  }
  function bdPaint() {
    var d = bd.data || {};
    var a = d.ayarlar || {};
    var cihazlar = d.cihazlar || [];
    var kategoriler = d.kategoriler || [];
    var temalar = d.temalar || {};
    var tema = a.tema || 'espresso';
    var videolar = a.videolar || [];
    var cihazChips =
      '<button type="button" data-cihaz="0" class="px-3 py-2 rounded-xl text-xs font-black border ' +
      (bd.cihazId === 0 ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-white border-slate-200') +
      '">Varsayılan</button>' +
      cihazlar
        .map(function (c) {
          var id = parseInt(c.id, 10) || 0;
          return (
            '<button type="button" data-cihaz="' +
            id +
            '" class="px-3 py-2 rounded-xl text-xs font-black border ' +
            (bd.cihazId === id ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-white border-slate-200') +
            '">' +
            esc(c.ad || c.kod || 'Cihaz') +
            '</button>'
          );
        })
        .join('');
    var katHtml =
      kategoriler.length === 0
        ? '<p class="text-sm text-slate-500">Kategori yok.</p>'
        : kategoriler
            .map(function (k) {
              return (
                '<label class="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer"><input type="checkbox" name="kategori_ids[]" value="' +
                esc(k.id) +
                '" class="w-5 h-5" ' +
                chk(bdKatSecili(a, k.id)) +
                '><span class="text-sm font-semibold truncate">' +
                esc(k.kategori_adi) +
                '</span></label>'
              );
            })
            .join('');
    var temaHtml = Object.keys(temalar)
      .map(function (key) {
        var meta = temalar[key] || [key, ''];
        return (
          '<label class="cursor-pointer rounded-2xl border px-3 py-3 ' +
          (tema === key ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-200' : 'border-slate-200 bg-slate-50') +
          '"><input type="radio" name="tema" value="' +
          esc(key) +
          '" class="sr-only" ' +
          (tema === key ? 'checked' : '') +
          '><span class="block text-sm font-black">' +
          esc(meta[0]) +
          '</span><span class="block text-[11px] text-slate-500 mt-0.5">' +
          esc(meta[1]) +
          '</span></label>'
        );
      })
      .join('');
    var videoHtml =
      videolar.length === 0
        ? '<p class="text-xs text-slate-500 font-medium">Henüz video yok. MP4 yükleme POS üzerinden desteklenmez; mevcut videoları silebilirsiniz.</p>'
        : videolar
            .map(function (v) {
              return (
                '<div class="flex items-center gap-3 p-3 rounded-2xl border border-slate-100 bg-slate-50"><div class="min-w-0 flex-1"><p class="text-sm font-bold truncate">' +
                esc(v.ad || v.dosya || 'video') +
                '</p>' +
                (v.url
                  ? '<a href="' +
                    esc(v.url) +
                    '" target="_blank" rel="noopener" class="text-[11px] font-bold text-indigo-600">Önizle</a>'
                  : '') +
                '</div><button type="button" data-video-sil="' +
                esc(v.id) +
                '" class="px-3 py-2 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 border border-rose-100">Sil</button></div>'
              );
            })
            .join('');
    var url = d.aktif_board_url || '';
    var cihazAd = (d.cihaz && d.cihaz.ad) || '';
    paint(
      bd,
      '<div class="flex flex-wrap items-center gap-2 mb-4">' +
        cihazChips +
        '</div>' +
        '<form id="gm-bd-cihaz" class="flex flex-wrap gap-2 mb-4"><input name="cihaz_ad" maxlength="80" placeholder="Örn. Bar TV" class="w-44 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-medium"><button type="submit" class="px-4 py-2 rounded-xl bg-amber-500 text-white text-sm font-black">Cihaz ekle</button></form>' +
        (bd.cihazId
          ? '<form id="gm-bd-rename" class="flex flex-wrap gap-2 mb-6"><input name="cihaz_ad" value="' +
            esc(cihazAd) +
            '" maxlength="80" class="flex-1 min-w-[10rem] bg-white border rounded-xl px-3 py-2 text-sm font-bold"><button type="submit" class="px-4 py-2 rounded-xl bg-slate-800 text-white text-sm font-bold">Adı kaydet</button><button type="button" data-cihaz-sil class="px-4 py-2 rounded-xl bg-rose-50 text-rose-700 text-sm font-bold">Cihazı sil</button></form>'
          : '') +
        (url
          ? '<div class="mb-6 p-4 rounded-2xl bg-indigo-50 border border-indigo-100 text-sm"><p class="text-[10px] font-black uppercase text-indigo-500 mb-1">TV adresi</p><p class="font-mono text-indigo-900 break-all">' +
            esc(url) +
            '</p></div>'
          : '') +
        (!d.kolon_var
          ? '<div class="mb-6 p-4 rounded-2xl bg-rose-50 text-rose-700 font-bold">TV menü kolonu yok.</div>'
          : '') +
        '<form id="gm-bd-form" class="space-y-6">' +
        '<section class="bg-white rounded-2xl border border-slate-100 p-5"><h2 class="text-sm font-black uppercase mb-3">Kategoriler</h2><label class="flex items-center gap-2 mb-3 text-sm font-bold"><input type="checkbox" name="kat_tumunu" value="1" ' +
        chk(bdKatTumunu(a, kategoriler)) +
        '> Tümünü göster</label><div class="grid sm:grid-cols-2 gap-2">' +
        katHtml +
        '</div></section>' +
        '<section class="bg-white rounded-2xl border border-slate-100 p-5"><h2 class="text-sm font-black uppercase mb-3">TV tema</h2><div class="grid grid-cols-2 sm:grid-cols-3 gap-2">' +
        temaHtml +
        '</div></section>' +
        '<section class="bg-white rounded-2xl border border-slate-100 p-5 space-y-3"><h2 class="text-sm font-black uppercase">Sol panel metni</h2>' +
        '<label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" name="isletme_adi_goster" value="1" ' +
        chk(parseInt(a.isletme_adi_goster, 10) !== 0) +
        '> İşletme adını göster</label>' +
        '<input name="hero_satir1" maxlength="80" placeholder="Başlık 1" value="' +
        esc(a.hero_satir1 || '') +
        '" class="w-full bg-slate-50 border rounded-2xl px-4 py-3 font-bold">' +
        '<input name="hero_satir2" maxlength="80" placeholder="Başlık 2" value="' +
        esc(a.hero_satir2 || '') +
        '" class="w-full bg-slate-50 border rounded-2xl px-4 py-3 font-bold">' +
        '<textarea name="hero_tagline" rows="3" maxlength="500" class="w-full bg-slate-50 border rounded-2xl px-4 py-3 text-sm">' +
        esc(a.hero_tagline || '') +
        '</textarea></section>' +
        '<section class="bg-white rounded-2xl border border-slate-100 p-5 space-y-3"><h2 class="text-sm font-black uppercase">QR</h2>' +
        '<label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" name="qr_goster" value="1" ' +
        chk(parseInt(a.qr_goster, 10) !== 0) +
        '> QR alanını göster</label>' +
        '<input name="qr_baslik" maxlength="60" value="' +
        esc(a.qr_baslik || 'Mobil Sipariş Verin') +
        '" class="w-full bg-slate-50 border rounded-2xl px-4 py-3 font-bold">' +
        '<input name="qr_alt_metin" maxlength="120" value="' +
        esc(a.qr_alt_metin || '') +
        '" class="w-full bg-slate-50 border rounded-2xl px-4 py-3 text-sm"></section>' +
        '<section class="bg-white rounded-2xl border border-slate-100 p-5 space-y-3"><h2 class="text-sm font-black uppercase">Rozetler</h2>' +
        '<label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" name="rozet_goster" value="1" ' +
        chk(parseInt(a.rozet_goster, 10) !== 0) +
        '> Rozetleri göster</label>' +
        '<div class="grid sm:grid-cols-3 gap-3">' +
        [1, 2, 3]
          .map(function (n) {
            return (
              '<div class="space-y-2"><input name="rozet' +
              n +
              '_ikon" maxlength="10" value="' +
              esc(a['rozet' + n + '_ikon'] || '') +
              '" class="w-full bg-slate-50 border rounded-xl px-2 py-2 text-center">' +
              '<input name="rozet' +
              n +
              '_baslik" maxlength="30" value="' +
              esc(a['rozet' + n + '_baslik'] || '') +
              '" class="w-full bg-slate-50 border rounded-xl px-3 py-2 font-bold">' +
              '<input name="rozet' +
              n +
              '_metin" maxlength="60" value="' +
              esc(a['rozet' + n + '_metin'] || '') +
              '" class="w-full bg-slate-50 border rounded-xl px-3 py-2 text-xs"></div>'
            );
          })
          .join('') +
        '</div></section>' +
        '<section class="bg-white rounded-2xl border border-slate-100 p-5 space-y-3"><h2 class="text-sm font-black uppercase">Kayan yazı</h2>' +
        '<label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" name="ticker_goster" value="1" ' +
        chk(parseInt(a.ticker_goster, 10) !== 0) +
        '> Göster</label>' +
        '<textarea name="ticker" rows="5" maxlength="2000" class="w-full bg-slate-50 border rounded-2xl px-4 py-3 text-sm">' +
        esc(a.ticker_text || '') +
        '</textarea></section>' +
        '<section class="bg-white rounded-2xl border border-slate-100 p-5 space-y-3"><h2 class="text-sm font-black uppercase">TV Video</h2>' +
        '<label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" name="video_aktif" value="1" ' +
        chk(parseInt(a.video_aktif, 10) === 1) +
        '> Video geçişlerini aç</label>' +
        '<label class="flex items-center gap-2 text-sm"><input type="radio" name="video_modu" value="donusumlu" ' +
        chk((a.video_modu || 'donusumlu') !== 'kapali') +
        '> Dönüşümlü</label>' +
        '<label class="flex items-center gap-2 text-sm"><input type="radio" name="video_modu" value="kapali" ' +
        chk(a.video_modu === 'kapali') +
        '> Sadece menü</label>' +
        '<p class="text-[11px] text-slate-400">MP4 yükleme POS host üzerinden yapılamaz (büyük dosya). Mevcut videolar:</p><div class="space-y-2">' +
        videoHtml +
        '</div></section>' +
        '<button type="submit" class="w-full py-4 rounded-2xl bg-amber-500 text-white font-black uppercase" ' +
        (d.kolon_var ? '' : 'disabled') +
        '>Ayarları kaydet</button></form>'
    );
  }
  function bdLoad() {
    bdPost({ islem: 'liste', cihaz_id: bd.cihazId || 0 }).then(function (d) {
      if (bd.destroyed) return;
      if (!d || !d.ok) {
        paint(bd, '<p class="text-rose-600 font-bold">' + esc((d && d.mesaj) || 'Yüklenemedi') + '</p>');
        return;
      }
      bd.data = d;
      bd.cihazId = parseInt(d.cihaz_id, 10) || 0;
      bdPaint();
    });
  }
  bd.onClick = function (e) {
    var chip = e.target.closest('[data-cihaz]');
    if (chip) {
      bd.cihazId = parseInt(chip.getAttribute('data-cihaz'), 10) || 0;
      bdLoad();
      return;
    }
    if (e.target.closest('[data-cihaz-sil]')) {
      if (!window.confirm('Bu TV cihazı silinsin mi?')) return;
      bdPost({ islem: 'cihaz_sil', cihaz_id: bd.cihazId }).then(function (r) {
        if (r && r.ok) {
          toast(r.mesaj || 'Silindi', 'success');
          bd.cihazId = 0;
          bdLoad();
        } else toast((r && r.mesaj) || 'Silinemedi', 'error');
      });
      return;
    }
    var vs = e.target.closest('[data-video-sil]');
    if (vs) {
      if (!window.confirm('Bu videoyu silmek istiyor musunuz?')) return;
      var form = document.getElementById('gm-bd-form');
      var f = fdFields(form);
      f.islem = 'kaydet';
      f.cihaz_id = bd.cihazId || 0;
      f.kat_tumunu = f.kat_tumunu || '0';
      f.kategori_ids = Array.isArray(f.kategori_ids) ? f.kategori_ids.join(',') : f.kategori_ids || '';
      f.video_sil_hemen = vs.getAttribute('data-video-sil') || '';
      bdPost(f).then(function (r) {
        if (r && r.ok) {
          toast('Video silindi', 'success');
          bdLoad();
        } else toast((r && r.mesaj) || 'Silinemedi', 'error');
      });
    }
  };
  bd.onChange = function (e) {
    if (!e.target || e.target.name !== 'tema') return;
    var form = e.target.closest('#gm-bd-form');
    if (!form) return;
    form.querySelectorAll('[name="tema"]').forEach(function (r) {
      var lab = r.closest('label');
      if (!lab) return;
      lab.className =
        'cursor-pointer rounded-2xl border px-3 py-3 ' +
        (r.checked ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-200' : 'border-slate-200 bg-slate-50');
    });
  };
  bd.onSubmit = function (e) {
    var cihazForm = e.target.closest('#gm-bd-cihaz');
    if (cihazForm) {
      e.preventDefault();
      var ad = ((cihazForm.querySelector('[name="cihaz_ad"]') || {}).value || '').trim();
      bdPost({ islem: 'cihaz_yeni', cihaz_ad: ad }).then(function (r) {
        if (r && r.ok) {
          toast(r.mesaj || 'Eklendi', 'success');
          bd.cihazId = parseInt(r.id, 10) || 0;
          bdLoad();
        } else toast((r && r.mesaj) || 'Eklenemedi', 'error');
      });
      return;
    }
    var rename = e.target.closest('#gm-bd-rename');
    if (rename) {
      e.preventDefault();
      var nad = ((rename.querySelector('[name="cihaz_ad"]') || {}).value || '').trim();
      bdPost({ islem: 'cihaz_ad_kaydet', cihaz_id: bd.cihazId, cihaz_ad: nad }).then(function (r) {
        if (r && r.ok) {
          toast(r.mesaj || 'Kaydedildi', 'success');
          bdLoad();
        } else toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
      });
      return;
    }
    var form = e.target.closest('#gm-bd-form');
    if (!form) return;
    e.preventDefault();
    var f = fdFields(form);
    f.islem = 'kaydet';
    f.cihaz_id = bd.cihazId || 0;
    f.kat_tumunu = f.kat_tumunu || '0';
    f.kategori_ids = Array.isArray(f.kategori_ids) ? f.kategori_ids.join(',') : f.kategori_ids || '';
    bdPost(f).then(function (r) {
      if (r && r.ok) {
        toast(r.mesaj || 'Kaydedildi', 'success');
        bdLoad();
      } else toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
    });
  };
  function bdBoot() {
    bd.cihazId = parseInt((bd.query && bd.query.cihaz) || '0', 10) || 0;
    bdLoad();
  }
  var bdLife = bindPage(bd, bdBoot);

  window.GmPages = window.GmPages || {};
  window.GmPages.anons = { name: 'anons', path: '/anons', mount: anLife.mount, unmount: anLife.unmount };
  window.GmPages.sadakatAyarlar = {
    name: 'sadakat-ayarlar',
    path: '/sadakat-ayarlar',
    mount: sdLife.mount,
    unmount: sdLife.unmount,
  };
  window.GmPages.sadakatStatuKademeleri = {
    name: 'sadakat-statu-kademeleri',
    path: '/sadakat-statu-kademeleri',
    mount: skLife.mount,
    unmount: skLife.unmount,
  };
  window.GmPages.boardingAyar = {
    name: 'boarding-ayar',
    path: '/boarding-ayar',
    mount: bdLife.mount,
    unmount: bdLife.unmount,
  };
})(window, document);
