/**
 * Personel görevleri, görev ayarları, SMS bakiye, kampanya SMS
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
  function fmtTl(n) {
    try {
      return Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch (e) {
      return String(n || '0');
    }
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
  function life(state, loadFn) {
    function mount(el) {
      state.destroyed = false;
      state.rootEl = el;
      document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
      el.innerHTML = shell(state.title, '#/dashboard', '<p class="font-bold text-slate-500">Yükleniyor…</p>');
      el.addEventListener('click', state.onClick);
      if (L().tickTime) {
        L().tickTime();
        state.tick = window.setInterval(L().tickTime, 1000);
      }
      loadFn();
    }
    function unmount() {
      state.destroyed = true;
      if (state.rootEl) state.rootEl.removeEventListener('click', state.onClick);
      state.rootEl = null;
      if (state.tick) window.clearInterval(state.tick);
      document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
    }
    return { mount: mount, unmount: unmount };
  }

  var GUN = [
    { v: '1', l: 'Pzt' },
    { v: '2', l: 'Sal' },
    { v: '3', l: 'Çar' },
    { v: '4', l: 'Per' },
    { v: '5', l: 'Cum' },
    { v: '6', l: 'Cmt' },
    { v: '7', l: 'Paz' },
  ];
  var TEKRAR = { once: 'Tek sefer', daily: 'Her gün', weekly: 'Haftalık', weekdays: 'Belirli günler' };

  var go = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'PERSONEL GÖREVLERİ',
    boot: {},
    rows: [],
    form: null,
  };
  function goPost(f) {
    return L().posPost('/islem/personel-gorev-islem.php', f || {}, 20000);
  }
  function goOk(d) {
    return d && (d.success === true || d.ok === true);
  }
  function goFormHtml(g) {
    g = g || {};
    var tekrar = g.tekrar_tipi || 'daily';
    var gunler = [];
    try {
      gunler = JSON.parse(g.tekrar_gunleri || '[]') || [];
    } catch (e) {
      gunler = [];
    }
    var pids = {};
    (g.personel_ids || []).forEach(function (id) {
      pids[String(id)] = true;
    });
    var saat = String(g.saat || '09:00:00').slice(0, 5);
    var tek = (g.tek_sefer_tarih || '').replace(' ', 'T').slice(0, 16);
    return shell(
      g.id ? 'GÖREV DÜZENLE' : 'YENİ GÖREV',
      '#/personel-gorevler',
      '<button type="button" data-back class="mb-4 text-sm font-bold text-slate-500"><i class="fa-solid fa-arrow-left mr-2"></i>Liste</button>' +
        '<form id="gm-go-form" class="bg-white rounded-[32px] border p-6 space-y-3 max-w-lg">' +
        '<input type="hidden" name="id" value="' +
        esc(String(g.id || 0)) +
        '">' +
        '<label class="block text-xs font-black uppercase text-slate-400">Başlık<input name="baslik" required class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
        esc(g.baslik || '') +
        '"></label>' +
        '<label class="block text-xs font-black uppercase text-slate-400">Açıklama / mesaj<textarea name="aciklama" rows="3" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        esc(g.aciklama || '') +
        '</textarea></label>' +
        '<label class="block text-xs font-black uppercase text-slate-400">Tekrar<select name="tekrar_tipi" id="gm-go-tekrar" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        Object.keys(TEKRAR)
          .map(function (k) {
            return '<option value="' + k + '"' + (tekrar === k ? ' selected' : '') + '>' + TEKRAR[k] + '</option>';
          })
          .join('') +
        '</select></label>' +
        '<div id="gm-go-once" class="' +
        (tekrar === 'once' ? '' : 'hidden') +
        '"><label class="block text-xs font-black uppercase text-slate-400">Tarih ve saat<input type="datetime-local" name="tek_sefer_tarih" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
        esc(tek) +
        '"></label></div>' +
        '<div class="grid grid-cols-2 gap-3"><label class="block text-xs font-black uppercase text-slate-400">Saat<input type="time" name="saat" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" value="' +
        esc(saat) +
        '"></label>' +
        '<label class="block text-xs font-black uppercase text-slate-400">Kanal<select name="kanal" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        ['inherit', 'telegram', 'sms', 'mobil']
          .map(function (k) {
            var lab =
              k === 'inherit'
                ? 'İşletme ayarı'
                : k === 'telegram'
                  ? 'Telegram'
                  : k === 'sms'
                    ? 'SMS'
                    : 'Mobil uygulama';
            return '<option value="' + k + '"' + ((g.kanal || 'inherit') === k ? ' selected' : '') + '>' + lab + '</option>';
          })
          .join('') +
        '</select></label></div>' +
        '<div id="gm-go-gunler" class="' +
        (tekrar === 'weekly' || tekrar === 'weekdays' ? '' : 'hidden') +
        '"><p class="text-xs font-black uppercase text-slate-400 mb-2">Günler</p><div class="flex flex-wrap gap-2">' +
        GUN.map(function (g0) {
          return (
            '<label class="inline-flex items-center gap-1 text-xs font-bold bg-slate-50 px-2 py-1 rounded-lg border"><input type="checkbox" name="tekrar_gunleri" value="' +
            g0.v +
            '"' +
            (gunler.indexOf(Number(g0.v)) >= 0 || gunler.indexOf(g0.v) >= 0 ? ' checked' : '') +
            '> ' +
            g0.l +
            '</label>'
          );
        }).join('') +
        '</div></div>' +
        '<p class="text-xs font-black uppercase text-slate-400">Personel</p><div class="max-h-40 overflow-y-auto border rounded-xl p-2 space-y-1">' +
        ((go.boot.personeller || [])
          .map(function (p) {
            return (
              '<label class="flex items-center gap-2 text-sm py-1"><input type="checkbox" name="personel_ids" value="' +
              esc(String(p.id)) +
              '"' +
              (pids[String(p.id)] ? ' checked' : '') +
              '> ' +
              esc(p.ad_soyad) +
              '</label>'
            );
          })
          .join('') || '<p class="text-xs text-slate-400">Personel yok</p>') +
        '</div>' +
        '<label class="flex items-center gap-2 font-bold text-sm"><input type="checkbox" name="aktif" value="1"' +
        (Number(g.aktif) !== 0 ? ' checked' : '') +
        '> Aktif</label>' +
        '<button type="submit" class="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase">Kaydet</button></form>'
    );
  }
  function goListHtml() {
    var kanal = go.boot.kanal || 'kapali';
    var rows = go.rows || [];
    var list = rows.length
      ? rows
          .map(function (r) {
            var on = Number(r.aktif) === 1;
            return (
              '<article class="bg-white rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">' +
              '<div><p class="font-black text-slate-900">' +
              esc(r.baslik) +
              '</p><p class="text-xs text-slate-500 mt-1">' +
              esc(TEKRAR[r.tekrar_tipi] || r.tekrar_tipi) +
              ' · ' +
              esc(String(r.saat || '').slice(0, 5)) +
              ' · ' +
              (r.atama_sayisi || 0) +
              ' personel</p>' +
              '<p class="text-xs text-indigo-600 font-bold mt-1">Sonraki: ' +
              esc(r.sonraki_calisma_at || '-') +
              '</p></div>' +
              '<div class="flex gap-2">' +
              '<button type="button" data-toggle="' +
              esc(String(r.id)) +
              '" class="px-3 py-2 rounded-xl text-xs font-bold border">' +
              (on ? 'Durdur' : 'Başlat') +
              '</button>' +
              '<button type="button" data-edit="' +
              esc(String(r.id)) +
              '" class="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100">Düzenle</button>' +
              '<button type="button" data-sil="' +
              esc(String(r.id)) +
              '" class="px-3 py-2 rounded-xl text-xs font-bold text-rose-600 border border-rose-100">Sil</button></div></article>'
            );
          })
          .join('')
      : '<div class="bg-white rounded-3xl border border-dashed p-12 text-center text-slate-400 font-bold">Henüz görev yok</div>';
    return shell(
      'PERSONEL GÖREVLERİ',
      '#/dashboard',
      '<div class="flex flex-col md:flex-row justify-between gap-4 mb-8"><div><h1 class="text-3xl font-black text-slate-900 uppercase">Personel görevleri</h1>' +
        '<p class="text-slate-500 text-sm mt-1">Kanal: <strong>' +
        esc(kanal) +
        '</strong>' +
        (kanal === 'sms' ? ' · Kalan SMS: <strong>' + (go.boot.sms_bakiye || 0) + '</strong>' : '') +
        '</p></div><div class="flex flex-wrap gap-2">' +
        '<a href="#/personel-gorev-ayarlar" class="px-4 py-2 rounded-xl border bg-white text-sm font-bold">Ayarlar</a>' +
        (kanal === 'sms'
          ? '<a href="#/sms-bakiye" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold">SMS Yükle</a>'
          : '') +
        '<button type="button" data-yeni class="px-5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-black uppercase">+ Yeni görev</button></div></div><div class="grid gap-4">' +
        list +
        '</div>'
    );
  }
  function goPaint() {
    if (!go.rootEl) return;
    go.rootEl.innerHTML = go.form ? goFormHtml(go.form) : goListHtml();
    var sel = go.rootEl.querySelector('#gm-go-tekrar');
    if (sel) {
      sel.addEventListener('change', function () {
        var once = go.rootEl.querySelector('#gm-go-once');
        var gun = go.rootEl.querySelector('#gm-go-gunler');
        if (once) once.classList.toggle('hidden', sel.value !== 'once');
        if (gun) gun.classList.toggle('hidden', sel.value !== 'weekly' && sel.value !== 'weekdays');
      });
    }
    var form = go.rootEl.querySelector('#gm-go-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(form);
        var gunler = [];
        form.querySelectorAll('[name="tekrar_gunleri"]:checked').forEach(function (c) {
          gunler.push(c.value);
        });
        var pids = [];
        form.querySelectorAll('[name="personel_ids"]:checked').forEach(function (c) {
          pids.push(c.value);
        });
        goPost({
          islem: 'kaydet',
          id: fd.get('id') || '0',
          baslik: fd.get('baslik') || '',
          aciklama: fd.get('aciklama') || '',
          tekrar_tipi: fd.get('tekrar_tipi') || 'daily',
          saat: fd.get('saat') || '09:00',
          kanal: fd.get('kanal') || 'inherit',
          aktif: form.querySelector('[name="aktif"]').checked ? '1' : '0',
          tek_sefer_tarih: fd.get('tek_sefer_tarih') || '',
          tekrar_gunleri: gunler,
          personel_ids: pids,
        }).then(function (d) {
          if (!goOk(d)) {
            toast((d && d.mesaj) || 'Kaydedilemedi', 'error');
            return;
          }
          toast(d.mesaj || 'Kaydedildi', 'success');
          go.form = null;
          goLoad();
        });
      });
    }
  }
  function goLoad() {
    Promise.all([goPost({ islem: 'boot' }), goPost({ islem: 'liste' })]).then(function (arr) {
      if (go.destroyed) return;
      var boot = arr[0] || {};
      var liste = arr[1] || {};
      if (!goOk(boot) && !boot.personeller) {
        toast((boot && boot.mesaj) || 'Görevler alınamadı', 'error');
      }
      go.boot = {
        kanal: boot.kanal || 'kapali',
        sms_bakiye: boot.sms_bakiye || 0,
        has_token: boot.has_token,
        personeller: boot.personeller || [],
      };
      go.rows = liste.rows || [];
      goPaint();
    });
  }
  go.onClick = function (e) {
    if (e.target.closest('[data-yeni]')) {
      go.form = { id: 0, aktif: 1, tekrar_tipi: 'daily', kanal: 'inherit', personel_ids: [] };
      goPaint();
      return;
    }
    if (e.target.closest('[data-back]')) {
      go.form = null;
      goPaint();
      return;
    }
    var tog = e.target.closest('[data-toggle]');
    if (tog) {
      goPost({ islem: 'toggle', id: tog.getAttribute('data-toggle') }).then(function () {
        goLoad();
      });
      return;
    }
    var ed = e.target.closest('[data-edit]');
    if (ed) {
      goPost({ islem: 'detay', id: ed.getAttribute('data-edit') }).then(function (d) {
        if (!goOk(d) || !d.gorev) {
          toast((d && d.mesaj) || 'Detay alınamadı', 'error');
          return;
        }
        go.form = d.gorev;
        goPaint();
      });
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil && window.confirm('Görev silinsin mi?')) {
      goPost({ islem: 'sil', id: sil.getAttribute('data-sil') }).then(function () {
        toast('Silindi', 'success');
        goLoad();
      });
    }
  };
  var goLife = life(go, goLoad);

  /* ayarlar */
  var ga = { destroyed: false, rootEl: null, tick: null, title: 'GÖREV AYARLARI', boot: {} };
  function gaPaint() {
    if (!ga.rootEl) return;
    var b = ga.boot || {};
    var kanal = b.kanal || 'kapali';
    ga.rootEl.innerHTML = shell(
      'GÖREV AYARLARI',
      '#/personel-gorevler',
      '<h1 class="text-2xl font-black text-slate-800 mb-2">Bildirim ayarları</h1>' +
        '<p class="text-sm text-slate-500 mb-6">Görev hatırlatmalarının nasıl gideceğini seçin. SMS bakiye: <strong>' +
        (b.sms_bakiye || 0) +
        '</strong></p>' +
        '<form id="gm-ga-form" class="bg-white rounded-[32px] border p-6 space-y-4 max-w-lg">' +
        '<label class="block text-xs font-black uppercase text-slate-400">Kanal<select name="bildirim_kanali" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold">' +
        '<option value="kapali"' +
        (kanal === 'kapali' ? ' selected' : '') +
        '>Kapalı</option>' +
        '<option value="telegram"' +
        (kanal === 'telegram' ? ' selected' : '') +
        '>Telegram</option>' +
        '<option value="sms"' +
        (kanal === 'sms' ? ' selected' : '') +
        '>SMS</option>' +
        '<option value="mobil"' +
        (kanal === 'mobil' ? ' selected' : '') +
        '>Mobil uygulama</option></select></label>' +
        '<label class="block text-xs font-black uppercase text-slate-400">Telegram bot token' +
        (b.has_token ? ' <span class="text-emerald-600 normal-case font-bold">(kayıtlı)</span>' : '') +
        '<input name="telegram_bot_token" type="password" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold" placeholder="Yalnızca değiştirmek için doldurun"></label>' +
        '<button type="submit" class="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase">Kaydet</button></form>' +
        '<form id="gm-ga-test" class="bg-white rounded-[32px] border p-6 space-y-4 max-w-lg mt-6">' +
        '<h3 class="font-black">Test gönder</h3>' +
        '<select name="kullanici_id" class="w-full px-4 py-3 rounded-2xl border font-semibold">' +
        ((b.personeller || [])
          .map(function (p) {
            return '<option value="' + esc(String(p.id)) + '">' + esc(p.ad_soyad) + '</option>';
          })
          .join('') || '<option value="">Personel yok</option>') +
        '</select>' +
        '<input name="mesaj" class="w-full px-4 py-3 rounded-2xl border font-semibold" value="Test bildirimi — Gazi Menü">' +
        '<button type="submit" class="w-full bg-slate-900 text-white py-3 rounded-2xl font-black text-sm">Gönder</button></form>' +
        '<div class="flex gap-2 mt-6"><a href="#/sms-bakiye" class="px-4 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-sm font-bold">SMS bakiye</a>' +
        '<a href="#/kampanya-sms" class="px-4 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-sm font-bold">Kampanya SMS</a></div>'
    );
    var form = ga.rootEl.querySelector('#gm-ga-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(form);
        goPost({
          islem: 'ayar_kaydet',
          bildirim_kanali: fd.get('bildirim_kanali') || 'kapali',
          telegram_bot_token: fd.get('telegram_bot_token') || '',
        }).then(function (d) {
          if (!goOk(d)) toast((d && d.mesaj) || 'Kaydedilemedi', 'error');
          else {
            toast(d.mesaj || 'Kaydedildi', 'success');
            gaLoad();
          }
        });
      });
    }
    var tf = ga.rootEl.querySelector('#gm-ga-test');
    if (tf) {
      tf.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(tf);
        goPost({
          islem: 'test_gonder',
          kullanici_id: fd.get('kullanici_id') || '0',
          mesaj: fd.get('mesaj') || '',
        }).then(function (d) {
          toast((d && d.mesaj) || (goOk(d) ? 'Gönderildi' : 'Hata'), goOk(d) ? 'success' : 'error');
        });
      });
    }
  }
  function gaLoad() {
    goPost({ islem: 'boot' }).then(function (d) {
      if (ga.destroyed) return;
      ga.boot = d || {};
      gaPaint();
    });
  }
  ga.onClick = function () {};
  var gaLife = life(ga, gaLoad);

  /* SMS bakiye */
  var sm = { destroyed: false, rootEl: null, tick: null, title: 'SMS BAKİYE', data: null, secim: null };
  function smPost(f) {
    return L().posPost('/islem/sms-bakiye-islem.php', f || {}, 20000);
  }
  function smPay(f) {
    return L().posPost('/islem/sms-bakiye-pos-islem.php', f || {}, 45000);
  }
  function smPaint() {
    if (!sm.rootEl) return;
    var d = sm.data || {};
    var paketler = d.paketler || [];
    var birim = Number(d.birim_fiyat || 0.45);
    var sec = sm.secim;
    sm.rootEl.innerHTML = shell(
      'SMS BAKİYE',
      '#/dashboard',
      '<h1 class="text-2xl font-black text-slate-800 mb-1 flex items-center gap-3"><span class="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center"><i class="fa-solid fa-comment-sms"></i></span> SMS kontör yükle</h1>' +
        '<p class="text-sm text-slate-500 mb-8">Personel görev ve kampanya SMS’leri için bakiye.</p>' +
        '<div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">' +
        '<div class="bg-white rounded-[32px] border p-6"><p class="text-xs font-black text-slate-400 uppercase">Bakiye</p><p class="text-3xl font-black text-emerald-600">' +
        (d.bakiye || 0) +
        '</p></div>' +
        '<div class="bg-white rounded-[32px] border p-6"><p class="text-xs font-black text-slate-400 uppercase">Kanal</p><p class="text-xl font-black">' +
        esc(d.kanal || 'kapali') +
        '</p></div>' +
        '<div class="bg-white rounded-[32px] border p-6"><p class="text-xs font-black text-slate-400 uppercase">Birim fiyat</p><p class="text-xl font-black">₺' +
        fmtTl(d.birim_fiyat) +
        '</p></div></div>' +
        '<div class="grid grid-cols-1 xl:grid-cols-3 gap-6">' +
        '<div class="xl:col-span-2 space-y-6"><h2 class="text-sm font-black uppercase text-slate-400">Hazır paketler</h2>' +
        (paketler.length
          ? '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' +
            paketler
              .map(function (p) {
                var pid = String(p.id);
                var adet = p.sms_adet || p.adet || 0;
                var fiyat = p.fiyat_tl || p.fiyat || 0;
                var sel = sec && sec.tip === 'paket' && String(sec.paket_id) === pid;
                return (
                  '<button type="button" data-paket="' +
                  esc(pid) +
                  '" data-adet="' +
                  esc(String(adet)) +
                  '" data-fiyat="' +
                  esc(String(fiyat)) +
                  '" data-ad="' +
                  esc(p.ad || p.paket_adi || adet + ' SMS') +
                  '" class="text-left bg-white rounded-[28px] border-2 p-5 ' +
                  (sel ? 'border-emerald-500 bg-emerald-50/40' : 'border-slate-100') +
                  '"><p class="font-black text-slate-800">' +
                  esc(p.ad || p.paket_adi || adet + ' SMS') +
                  '</p><p class="text-3xl font-black mt-1">' +
                  adet +
                  '</p><p class="text-xs text-slate-400 font-bold">SMS</p><p class="text-emerald-600 font-black text-lg mt-3">₺' +
                  fmtTl(fiyat) +
                  '</p></button>'
                );
              })
              .join('') +
            '</div>'
          : '<p class="text-sm text-slate-400 font-bold">Paket listesi yok</p>') +
        '<div class="rounded-[28px] bg-slate-900 text-white p-6"><h2 class="font-black mb-2">Özel tutar</h2><p class="text-sm text-slate-300 mb-4">Minimum 10 TL. Birim ₺' +
        fmtTl(birim) +
        '</p><div class="flex gap-3 items-end"><label class="flex-1 text-xs font-black uppercase text-slate-400">Tutar ₺<input id="gm-sm-ozel" type="number" min="10" class="mt-2 w-full px-4 py-3 rounded-2xl text-slate-900 font-black" value="' +
        esc(sec && sec.tip === 'ozel' ? String(sec.ozel_tutar || '') : '') +
        '"></label><button type="button" data-ozel class="px-5 py-3 rounded-2xl bg-white text-slate-900 font-black text-sm">Devam</button></div></div></div>' +
        '<div>' +
        (sec
          ? '<form id="gm-sm-kart" class="bg-white rounded-[28px] border p-6 space-y-3"><h2 class="font-black">Ödeme</h2><p class="text-sm text-slate-500">' +
            esc(sec.ozet || '') +
            '</p>' +
            '<label class="block text-xs font-black uppercase text-slate-400">Kart sahibi<input name="card_owner" required class="mt-1 w-full px-4 py-3 rounded-xl border font-semibold"></label>' +
            '<label class="block text-xs font-black uppercase text-slate-400">Kart numarası<input name="card_no" required maxlength="19" class="mt-1 w-full px-4 py-3 rounded-xl border font-semibold" placeholder="0000 0000 0000 0000"></label>' +
            '<div class="grid grid-cols-3 gap-2"><input name="card_month" required maxlength="2" placeholder="AA" class="px-3 py-3 rounded-xl border font-bold text-center"><input name="card_year" required maxlength="4" placeholder="YY" class="px-3 py-3 rounded-xl border font-bold text-center"><input name="card_cvv" required maxlength="4" placeholder="CVV" class="px-3 py-3 rounded-xl border font-bold text-center"></div>' +
            '<button type="submit" class="w-full py-4 rounded-2xl bg-emerald-600 text-white font-black uppercase text-sm"><i class="fa-solid fa-lock mr-2"></i> Ödemeyi başlat</button></form>'
          : '<div class="rounded-[28px] border-2 border-dashed p-8 text-center text-slate-400 font-bold">Paket veya özel tutar seçin</div>') +
        '<a href="#/kampanya-sms" class="inline-block mt-4 text-sm font-bold text-indigo-600">Kampanya SMS →</a></div></div>'
    );
    var form = sm.rootEl.querySelector('#gm-sm-kart');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(form);
        if (!sm.secim) return;
        smPay({
          islem: 'sms_yukleme_baslat',
          yukleme_tip: sm.secim.tip,
          paket_id: sm.secim.paket_id || '0',
          ozel_tutar: sm.secim.ozel_tutar || '0',
          card_owner: fd.get('card_owner') || '',
          card_no: fd.get('card_no') || '',
          card_month: fd.get('card_month') || '',
          card_year: fd.get('card_year') || '',
          card_cvv: fd.get('card_cvv') || '',
        }).then(function (res) {
          if (res && res.status === 'success' && res.html_3d) {
            if (window.GmProLight && typeof GmProLight.inject3d === 'function') {
              GmProLight.inject3d(res.html_3d);
            } else {
              var holder = document.createElement('div');
              holder.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;overflow:auto';
              holder.innerHTML = res.html_3d;
              document.body.appendChild(holder);
              var forms = holder.getElementsByTagName('form');
              if (forms.length) forms[0].submit();
            }
            return;
          }
          toast((res && (res.message || res.mesaj)) || 'Ödeme başlatılamadı', 'error');
        });
      });
    }
  }
  function smLoad() {
    smPost({ islem: 'liste' }).then(function (d) {
      if (sm.destroyed) return;
      if (!d || d.ok === false) {
        toast((d && d.mesaj) || 'Bakiye alınamadı', 'error');
        return;
      }
      sm.data = d;
      smPaint();
    });
  }
  sm.onClick = function (e) {
    var pk = e.target.closest('[data-paket]');
    if (pk) {
      sm.secim = {
        tip: 'paket',
        paket_id: pk.getAttribute('data-paket'),
        ozel_tutar: '0',
        ozet:
          (pk.getAttribute('data-ad') || 'Paket') +
          ' · ' +
          pk.getAttribute('data-adet') +
          ' SMS — ₺' +
          pk.getAttribute('data-fiyat'),
      };
      smPaint();
      return;
    }
    if (e.target.closest('[data-ozel]')) {
      var inp = document.getElementById('gm-sm-ozel');
      var t = parseFloat(inp && inp.value);
      var birim = Number((sm.data && sm.data.birim_fiyat) || 0.45);
      if (!(t >= 10)) {
        toast('Minimum 10 TL', 'error');
        return;
      }
      var adet = birim > 0 ? Math.floor(t / birim) : 0;
      if (adet < 1) {
        toast('Tutar yetersiz', 'error');
        return;
      }
      sm.secim = {
        tip: 'ozel',
        paket_id: '0',
        ozel_tutar: String(t),
        ozet: 'Özel tutar · ' + adet + ' SMS — ₺' + t.toFixed(2),
      };
      smPaint();
    }
  };
  var smLife = life(sm, smLoad);

  /* kampanya SMS */
  var ks = { destroyed: false, rootEl: null, tick: null, title: 'KAMPANYA SMS', ozet: {}, rows: [] };
  function ksPost(f) {
    return L().posPost('/islem/kampanya-sms-islem.php', f || {}, 40000);
  }
  function ksPaint() {
    if (!ks.rootEl) return;
    var o = ks.ozet || {};
    var rows = ks.rows || [];
    ks.rootEl.innerHTML = shell(
      'KAMPANYA SMS',
      '#/dashboard',
      '<div class="flex justify-between gap-4 mb-6"><div><h1 class="text-2xl font-black text-slate-800">Kampanya SMS</h1><p class="text-sm text-slate-500">Kayıtlı müşterilere toplu mesaj.</p></div>' +
        '<a href="#/sms-bakiye" class="px-4 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-sm font-bold">Bakiye: ' +
        (o.bakiye || 0) +
        '</a></div>' +
        '<div class="grid grid-cols-2 gap-4 mb-6"><div class="bg-white rounded-[32px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Hedef müşteri</p><p class="text-2xl font-black">' +
        (o.hedef || 0) +
        '</p></div><div class="bg-white rounded-[32px] border p-5"><p class="text-xs font-black text-slate-400 uppercase">Ziyaretçi</p><p class="text-2xl font-black">' +
        (o.ziyaret || 0) +
        '</p></div></div>' +
        '<form id="gm-ks-form" class="bg-white rounded-[32px] border p-6 space-y-4 max-w-xl mb-8">' +
        '<label class="block text-xs font-black uppercase text-slate-400">Başlık<input name="baslik" required class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold"></label>' +
        '<label class="block text-xs font-black uppercase text-slate-400">Mesaj<textarea name="mesaj" required rows="4" class="mt-2 w-full px-4 py-3 rounded-2xl border font-semibold"></textarea></label>' +
        '<button type="submit" class="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase">Gönder</button></form>' +
        '<h2 class="text-sm font-black uppercase text-slate-400 mb-3">Geçmiş</h2>' +
        (rows.length
          ? rows
              .map(function (r) {
                return (
                  '<article class="bg-white rounded-2xl border p-4 mb-2"><p class="font-black">' +
                  esc(r.baslik || 'Kampanya') +
                  '</p><p class="text-xs text-slate-500 mt-1">' +
                  esc(r.olusturma || r.tarih || '') +
                  ' · gönderilen ' +
                  (r.gonderilen || r.adet || 0) +
                  '</p></article>'
                );
              })
              .join('')
          : '<p class="text-sm text-slate-400 font-bold">Kayıt yok</p>')
    );
    var form = ks.rootEl.querySelector('#gm-ks-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var fd = new FormData(form);
        if (!window.confirm('Kampanya SMS gönderilsin mi?')) return;
        ksPost({ islem: 'gonder', baslik: fd.get('baslik') || '', mesaj: fd.get('mesaj') || '' }).then(function (d) {
          if (!d || d.success === false) {
            toast((d && d.mesaj) || 'Gönderilemedi', 'error');
            return;
          }
          toast(d.mesaj || 'Gönderildi', 'success');
          ksLoad();
        });
      });
    }
  }
  function ksLoad() {
    Promise.all([ksPost({ islem: 'hedef_sayisi' }), ksPost({ islem: 'liste' })]).then(function (arr) {
      if (ks.destroyed) return;
      ks.ozet = arr[0] || {};
      ks.rows = (arr[1] && arr[1].rows) || [];
      ksPaint();
    });
  }
  ks.onClick = function () {};
  var ksLife = life(ks, ksLoad);

  window.GmPages = window.GmPages || {};
  window.GmPages.personelGorevler = {
    name: 'personel-gorevler',
    path: '/personel-gorevler',
    mount: goLife.mount,
    unmount: goLife.unmount,
  };
  window.GmPages.personelGorevAyarlar = {
    name: 'personel-gorev-ayarlar',
    path: '/personel-gorev-ayarlar',
    mount: gaLife.mount,
    unmount: gaLife.unmount,
  };
  window.GmPages.smsBakiye = { name: 'sms-bakiye', path: '/sms-bakiye', mount: smLife.mount, unmount: smLife.unmount };
  window.GmPages.kampanyaSms = {
    name: 'kampanya-sms',
    path: '/kampanya-sms',
    mount: ksLife.mount,
    unmount: ksLife.unmount,
  };
})(window, document);
