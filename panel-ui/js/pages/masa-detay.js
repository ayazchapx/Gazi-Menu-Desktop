/**
 * Masa detay — panel Pro POS (ürün kartı + resim + adisyon HTML + aksiyonlar)
 */
(function (window) {
  'use strict';

  var state = {
    masaId: 0,
    masaAdi: '',
    masaKat: '',
    masaRezerve: false,
    slug: 'default',
    destroyed: false,
    urunler: [],
    nargileler: [],
    kategoriler: [],
    varyasyonIds: [],
    varyasyonGruplari: {},
    katFilter: 'tumu',
    adisyon: null,
    busy: false,
    q: '',
    selected: {},
    iadeSecim: {},
    lastKalemId: 0,
    lastKalemAd: '',
    draftItems: [],
    draftPrintJobs: [],
    selectedDraftKey: '',
    odemeYontemleri: [
      { kod: 'nakit', ad: 'Nakit', nakit_mi: true, aciklama_zorunlu: false },
      { kod: 'kredi_karti', ad: 'Kart', nakit_mi: false, aciklama_zorunlu: false },
    ],
    odemeParcaliAktif: true,
    okcAvansOdemeAktif: false,
    personelId: 0,
    personelAd: '',
    kullaniciRol: '',
    personeller: [],
    /** Yerel Yazdır: sunucu ESC/POS şablonu (ajan ile aynı) önbellek */
    yazdirCache: null,
    etkinlikBilgiGosterildi: false,
    canliAcilisDurum: { aktif: false, eklendi: false, ucret: 0, ad: '' },
    acilisKararSwalAcik: false,
    acilisKararBuOturumdaAlindi: false,
    etkinlikFiyatUrun: {},
    etkinlikFiyatNargile: {},
    pendingKapatYontem: '',
    vkmKapatBusy: false,
  };

  var IADE_SEBEPLER = {
    yanlis_siparis: 'Yanlış sipariş',
    hatali_urun: 'Hatalı ürün',
    yabanci_madde: 'Yabancı madde',
    musteri_iptali: 'Müşteri iptali',
    garson_hatasi: 'Garson hatası',
    servis_kazasi: 'Servis kazası',
    siparis_degisti: 'Sipariş değişti',
    miktar_degisti: 'Miktar değişti',
  };

  var gaziQrPollTimer = null;
  var gaziQrAktifOturumId = 0;
  var gaziQrBaslangicOdenen = 0;
  var gaziQrOdemeBildirildi = false;
  var gaziQrOtomatikKapandi = false;
  var gaziQrKapanmaTimer = null;
  var odemeModalPrefillTutar = null;
  var ekranPinTimer = null;
  var kalemMetaTimer = null;

  function api() {
    return window.GmLocalApi;
  }

  function accessCan(action) {
    return !window.GmAccess || window.GmAccess.can(action);
  }

  function accessDeny(action) {
    if (accessCan(action)) return false;
    if (window.GmNotify) window.GmNotify.toast('Bu işlem için yetkiniz yok', 'warning');
    else toast('Bu işlem için yetkiniz yok', 'warning');
    return true;
  }

  function isGarsonRole() {
    return !!(
      window.GmAccess &&
      typeof window.GmAccess.roleBucket === 'function' &&
      window.GmAccess.roleBucket() === 'garson'
    );
  }

  function kalemIadeKalanAdet(k) {
    if (!k || k.iade) return 0;
    if (String(k.durum) === 'odendi') return 0;
    if (String(k.ekstra_tip || 'normal') !== 'normal') return 0;
    var ham = Number(k.adet) || 0;
    var prevIade = Number(k.iade_adet) || 0;
    var net = Number(k.net_adet);
    if (Number.isFinite(net) && net >= 0) return net;
    return Math.max(0, ham - prevIade);
  }

  function adisyonIadeKalanToplam(adisyon, takeMap) {
    takeMap = takeMap || {};
    var left = 0;
    ((adisyon && adisyon.kalemler) || []).forEach(function (k) {
      var kalan = kalemIadeKalanAdet(k);
      if (!(kalan > 0.0001)) return;
      var take = Number(takeMap[String(k.id)]) || 0;
      left += Math.max(0, kalan - take);
    });
    return Math.round(left * 1000) / 1000;
  }

  function garsonIadeMasayiBosaltir(kalemler) {
    if (!isGarsonRole()) return false;
    var map = {};
    (kalemler || []).forEach(function (it) {
      map[String(it.siparis_id)] = Number(it.adet) || 0;
    });
    return adisyonIadeKalanToplam(state.adisyon, map) < 0.0001;
  }

  function applyMasaDetayAccess(root) {
    var el = root && root.querySelector ? root : document;
    if (!window.GmAccess) return;
    var map = [
      ['#gm-md-ikram', 'ikram'],
      ['#gm-md-iade', 'iade'],
      ['#gm-md-bol', 'bol'],
      ['#gm-md-iskonto', 'indirim'],
      ['#gm-md-servis', 'servis'],
      ['#gm-md-bahsis', 'servis'],
      ['#btn-odeme-al', 'odeme'],
      ['#btn-gazi-qr', 'odeme'],
      ['#btn-hesap-kapat', 'odeme'],
      ['#cart-pay-actions', 'odeme'],
      ['#btn-gazi-qr-iade', 'odeme'],
    ];
    map.forEach(function (row) {
      var node = el.querySelector(row[0]);
      if (!node) return;
      node.classList.toggle('gm-access-hide', !window.GmAccess.can(row[1]));
    });
    var garsonKapat = el.querySelector('#btn-garson-kapat');
    if (garsonKapat) {
      var isGarson =
        typeof window.GmAccess.roleBucket === 'function' && window.GmAccess.roleBucket() === 'garson';
      garsonKapat.classList.toggle('hidden', !isGarson);
      garsonKapat.classList.toggle('gm-access-hide', !isGarson);
    }
    el.querySelectorAll('.adisyon-kalem-btn--ode').forEach(function (btn) {
      btn.classList.toggle('gm-access-hide', !window.GmAccess.can('odeme'));
    });
    el.querySelectorAll('.masa-gecmis-iade-btn').forEach(function (btn) {
      btn.classList.toggle('gm-access-hide', !window.GmAccess.can('odeme'));
    });
  }

  function ekranPinBaslat() {
    /* yerel müşteri ekranı: poll yok — syncMusteriEkran ile push */
    syncMusteriEkran();
  }

  function ekranPinDurdur() {
    if (ekranPinTimer) {
      clearInterval(ekranPinTimer);
      ekranPinTimer = null;
    }
  }

  var musteriEkranTimer = null;
  function syncMusteriEkran() {
    if (state.destroyed || !state.masaId) return;
    if (!api().pushMusteriEkranAdisyon) return;
    if (musteriEkranTimer) clearTimeout(musteriEkranTimer);
    musteriEkranTimer = setTimeout(function () {
      musteriEkranTimer = null;
      if (state.destroyed || !state.masaId) return;
      var ad = state.adisyon || {};
      var kals = Array.isArray(ad.kalemler) ? ad.kalemler : [];
      var open = kals.filter(function (k) {
        if (!k) return false;
        if (k.iade) return false;
        var d = String(k.durum || '').toLowerCase();
        if (d === 'odendi' || d === 'iptal') return false;
        var adet = Number(k.net_adet != null ? k.net_adet : k.adet) || 0;
        return adet > 0.0001;
      });
      api().pushMusteriEkranAdisyon({
        masa_id: state.masaId,
        masa_adi: state.masaAdi || 'Masa #' + state.masaId,
        masa_kat: state.masaKat || '',
        isletme: bootCacheIsletmeAdi() || window.GM_ISLETME_ADI || '',
        kalemler: open.map(function (k) {
          return {
            id: k.id,
            urun_adi: k.urun_adi || k.ad || 'Ürün',
            adet: Number(k.net_adet != null ? k.net_adet : k.adet) || 0,
            fiyat: Number(k.fiyat) || 0,
            indirim_tutar: Number(k.indirim_tutar) || 0,
            varyasyon_ozet: k.varyasyon_ozet || '',
            kalem_notu: k.kalem_notu || k.not || '',
          };
        }),
        ara_toplam: Number(ad.ara_toplam) || 0,
        servis_ucreti: Number(ad.servis_ucreti) || 0,
        genel_indirim: Number(ad.genel_indirim) || 0,
        odenen_tutar: Number(ad.odenen_tutar) || 0,
        kalan_tutar: Number(ad.kalan_tutar != null ? ad.kalan_tutar : ad.toplam) || 0,
        toplam: Number(ad.toplam) || 0,
      });
    }, 80);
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

  function fmtTl(n) {
    var x = Number(n) || 0;
    try {
      return x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch (e) {
      return x.toFixed(2);
    }
  }

  function formatTL(v) {
    return fmtTl(v) + ' ₺';
  }

  function parseTrMoney(text) {
    var s = String(text || '')
      .replace(/[^\d,.-]/g, '')
      .trim();
    if (!s) return 0;
    if (s.indexOf(',') >= 0) return parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0;
    return parseFloat(s) || 0;
  }

  function kalemNetAdet(k) {
    if (!k) return 0;
    if (k.net_adet != null && k.net_adet !== '') return Number(k.net_adet) || 0;
    var ham = Number(k.adet) || 0;
    var iade = Number(k.iade_adet) || 0;
    return Math.max(0, Math.round((ham - iade) * 1000) / 1000);
  }

  function parseKalemTarih(raw) {
    var s = String(raw || '').trim();
    if (!s) return null;
    var ms = Date.parse(s.indexOf('T') >= 0 ? s : s.replace(' ', 'T'));
    if (!isFinite(ms) || ms <= 0) return null;
    var d = new Date(ms);
    return isNaN(d.getTime()) ? null : d;
  }

  function kalemTarihDate(k) {
    if (!k) return null;
    return parseKalemTarih(k.tarih || k.iade_tarih || k.olusturma_tarihi || k.created_at || '');
  }

  function formatSaat(d) {
    if (!d) return '';
    var h = d.getHours();
    var m = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function dakikaOnceMetin(d) {
    if (!d) return '';
    var dk = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
    if (dk < 1) return 'az önce';
    if (dk < 60) return dk + ' dk önce';
    var sa = Math.floor(dk / 60);
    var rm = dk % 60;
    if (sa < 24) return rm ? sa + ' sa ' + rm + ' dk önce' : sa + ' sa önce';
    var gun = Math.floor(sa / 24);
    return gun + ' gn önce';
  }

  function iadeSebepEtiket(k) {
    if (!k) return '';
    if (k.iade_sebep) return String(k.iade_sebep);
    var kod = String(k.iade_sebep_kod || k.kupon_kod || '')
      .replace(/^iade:/i, '')
      .trim();
    if (IADE_SEBEPLER[kod]) return IADE_SEBEPLER[kod];
    return k.iade ? 'İade' : '';
  }

  function kalemPersonelAd(k) {
    var ad = String(
      (k &&
        (k.ilk_ekleyen_isim || k.personel_isim || k.personel_ad || k.garson_adi || k.garson)) ||
        ''
    ).trim();
    if (ad) return ad;
    if (k && k._pendingClientOp) {
      return String(state.personelAd || '').trim() || 'Personel';
    }
    return 'Sistem';
  }

  function kalemIsPending(k) {
    return !!(k && k._pendingClientOp);
  }

  function kalemMetaHtml(k, pending) {
    var parts = '';
    var personel = kalemPersonelAd(k);
    if (personel) {
      parts +=
        '<span class="adisyon-kalem-meta-personel"><i class="fa-solid fa-user"></i> ' +
        esc(personel) +
        '</span>';
    }
    var dt = kalemTarihDate(k);
    var saat = (k && k.saat) || (dt ? formatSaat(dt) : '');
    var ts = dt ? String(dt.getTime()) : '';
    if (saat) {
      parts +=
        '<span class="adisyon-kalem-meta-saat"' +
        (ts ? ' data-kalem-ts="' + esc(ts) + '"' : '') +
        '><i class="fa-solid fa-clock"></i> ' +
        esc(saat) +
        '</span>';
    }
    if (dt) {
      parts +=
        '<span class="adisyon-kalem-meta-sure" data-kalem-ts="' +
        esc(ts) +
        '"><i class="fa-solid fa-hourglass-half"></i> ' +
        esc(dakikaOnceMetin(dt)) +
        '</span>';
    }
    if (pending) {
      parts +=
        '<span class="adisyon-kalem-meta-saat"><i class="fa-solid fa-cloud-arrow-up"></i> İnternet gelince aktarılacak</span>';
    }
    if (!parts) return '';
    return '<div class="adisyon-kalem-meta">' + parts + '</div>';
  }

  function sonIslemTarihBul(ad) {
    var best = null;
    var raw = ad && ad.son_islem_tarih;
    if (raw) best = parseKalemTarih(raw);
    (ad && ad.kalemler ? ad.kalemler : []).forEach(function (k) {
      var d = kalemTarihDate(k);
      if (d && (!best || d > best)) best = d;
    });
    return best;
  }

  function renderSonIslem(el, ad) {
    var box = el && el.querySelector ? el.querySelector('#gm-md-son-islem') : null;
    if (!box) return;
    var d = sonIslemTarihBul(ad || state.adisyon || {});
    if (!d) {
      box.hidden = true;
      box.textContent = '';
      box.removeAttribute('data-kalem-ts');
      return;
    }
    box.hidden = false;
    box.setAttribute('data-kalem-ts', String(d.getTime()));
    box.innerHTML =
      '<i class="fa-solid fa-clock-rotate-left"></i> Son işlem ' + esc(dakikaOnceMetin(d));
  }

  function renderZamanliFis(el, ad) {
    var box = el && el.querySelector ? el.querySelector('#gm-md-zamanli-fis') : null;
    if (!box) return;
    var list = (ad && ad.mutfak_zamanli) || [];
    if (!list.length) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    var saatler = [];
    list.forEach(function (x) {
      var s = String((x && x.basim_saat) || '').trim();
      if (s && saatler.indexOf(s) < 0) saatler.push(s);
    });
    if (!saatler.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.innerHTML =
      '<i class="fa-solid fa-clock"></i> Mutfak fişi ' + esc(saatler.join(', ')) + ' çıkacak';
  }

  function tickKalemMetaSure() {
    if (state.destroyed) return;
    var nodes = document.querySelectorAll('#app [data-kalem-ts]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var ts = Number(el.getAttribute('data-kalem-ts')) || 0;
      if (!ts) continue;
      var d = new Date(ts);
      if (el.id === 'gm-md-son-islem') {
        el.innerHTML =
          '<i class="fa-solid fa-clock-rotate-left"></i> Son işlem ' + esc(dakikaOnceMetin(d));
        continue;
      }
      if (el.classList.contains('adisyon-kalem-meta-sure')) {
        el.innerHTML =
          '<i class="fa-solid fa-hourglass-half"></i> ' + esc(dakikaOnceMetin(d));
      }
    }
  }

  function startKalemMetaTick() {
    if (kalemMetaTimer) clearInterval(kalemMetaTimer);
    kalemMetaTimer = setInterval(tickKalemMetaSure, 15000);
  }

  function stopKalemMetaTick() {
    if (kalemMetaTimer) {
      clearInterval(kalemMetaTimer);
      kalemMetaTimer = null;
    }
  }

  /** Dokunmatik ekran için PIN numpad (ödeme geri alma / yetki). */
  function pinPadAc(opts) {
    opts = opts || {};
    if (!window.Swal) return;
    var title = opts.title || 'Yetki PIN';
    var text = opts.text || 'PIN giriniz';
    var errorText = opts.errorText || '';
    Swal.fire({
      title: title,
      html:
        (errorText
          ? '<div style="font-size:13px;color:#dc2626;font-weight:800;margin-bottom:8px;text-align:center">' +
            esc(errorText) +
            '</div>'
          : '') +
        '<div style="font-size:12px;color:#64748b;margin-bottom:8px;text-align:center">' +
        esc(text) +
        '</div>' +
        '<input id="gm-pin-display" type="password" readonly maxlength="8" ' +
        'style="width:100%;text-align:center;font-size:28px;font-weight:900;letter-spacing:0.4em;' +
        'border:1px solid #e2e8f0;border-radius:12px;padding:14px;margin-bottom:12px;background:#f8fafc">' +
        '<div id="gm-pin-pad" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">' +
        [1, 2, 3, 4, 5, 6, 7, 8, 9]
          .map(function (n) {
            return (
              '<button type="button" class="gm-pin-key" data-v="' +
              n +
              '" style="padding:16px;border-radius:12px;border:0;background:#f1f5f9;font-weight:900;font-size:18px">' +
              n +
              '</button>'
            );
          })
          .join('') +
        '<button type="button" class="gm-pin-clear" style="padding:16px;border-radius:12px;border:0;background:#fffbeb;color:#b45309;font-weight:900">Temizle</button>' +
        '<button type="button" class="gm-pin-key" data-v="0" style="padding:16px;border-radius:12px;border:0;background:#f1f5f9;font-weight:900;font-size:18px">0</button>' +
        '<button type="button" class="gm-pin-del" style="padding:16px;border-radius:12px;border:0;background:#fff1f2;color:#be123c;font-weight:900">Sil</button>' +
        '</div>',
      showCancelButton: true,
      confirmButtonText: 'Onayla',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#1976d2',
      didOpen: function () {
        var popup = Swal.getPopup();
        if (!popup) return;
        var el = popup.querySelector('#gm-pin-display');
        var pad = popup.querySelector('#gm-pin-pad');
        if (!el || !pad) return;
        pad.addEventListener('click', function (ev) {
          var t = ev.target && ev.target.closest ? ev.target.closest('button') : null;
          if (!t || !pad.contains(t)) return;
          var cur = String(el.value || '');
          if (t.classList.contains('gm-pin-key')) {
            var v = String(t.getAttribute('data-v') || '');
            if (v && cur.length < 8) el.value = cur + v;
            return;
          }
          if (t.classList.contains('gm-pin-del')) {
            el.value = cur.slice(0, -1);
            return;
          }
          if (t.classList.contains('gm-pin-clear')) {
            el.value = '';
          }
        });
      },
      preConfirm: function () {
        var popup = Swal.getPopup();
        var el = popup ? popup.querySelector('#gm-pin-display') : null;
        var pin = String((el && el.value) || '');
        if (!pin) {
          Swal.showValidationMessage('PIN giriniz.');
          return false;
        }
        return pin;
      },
    }).then(function (r) {
      if (r.isConfirmed && r.value && typeof opts.onConfirm === 'function') {
        opts.onConfirm(String(r.value));
      }
      if (!r.isConfirmed && typeof opts.onCancel === 'function') {
        opts.onCancel();
      }
    });
  }

  function pinTanimliDegilMi(mesaj) {
    return /tanımlı değil/i.test(String(mesaj || ''));
  }

  function pinYanitIsle(res, pinOpts) {
    pinOpts = pinOpts || {};
    if (!res || (res.durum !== 'pin_iste' && res.durum !== 'pin_hatali')) return false;
    var mesaj = String(res.mesaj || '');
    if (res.durum === 'pin_hatali' && pinTanimliDegilMi(mesaj)) {
      toast(mesaj || 'İptal PIN tanımlı değil.', 'error');
      if (typeof pinOpts.onCancel === 'function') pinOpts.onCancel();
      return true;
    }
    if (res.durum === 'pin_hatali') {
      toast(mesaj || 'PIN hatalı.', 'error');
    }
    pinPadAc({
      title: pinOpts.title || 'Yetki PIN',
      text: mesaj || pinOpts.text || 'PIN giriniz',
      errorText: res.durum === 'pin_hatali' ? mesaj || 'PIN hatalı.' : '',
      onConfirm: pinOpts.onConfirm,
      onCancel: pinOpts.onCancel,
    });
    return true;
  }

  function masaKalanTutarOku() {
    var ad = state.adisyon || {};
    var kalanEl = document.getElementById('kalan-toplam');
    var toplamEl = document.getElementById('genel-toplam');
    var kalan = kalanEl ? parseTrMoney(kalanEl.textContent) : Number(ad.kalan_tutar != null ? ad.kalan_tutar : ad.toplam) || 0;
    var toplam = toplamEl ? parseTrMoney(toplamEl.textContent) : Number(ad.acik_toplam != null ? ad.acik_toplam : ad.toplam) || 0;
    return { kalan: kalan, toplam: toplam };
  }

  function odemeYontemBul(kod) {
    return (state.odemeYontemleri || []).find(function (y) {
      return String(y.kod) === String(kod);
    }) || null;
  }

  function odemeNakitMi(kod) {
    if (String(kod) === 'nakit') return true;
    var y = odemeYontemBul(kod);
    return y ? !!y.nakit_mi : false;
  }

  function odemeAciklamaZorunluMu(kod) {
    var y = odemeYontemBul(kod);
    return y ? !!y.aciklama_zorunlu : false;
  }

  function odemeParaUstuHesapla(odemeTipi, girilenTutar, kalanTutar) {
    if (!odemeNakitMi(odemeTipi)) return null;
    var alinan = parseFloat(girilenTutar) || 0;
    var kalan = parseFloat(kalanTutar) || 0;
    if (alinan <= kalan + 0.009) return null;
    return Math.round((alinan - kalan) * 100) / 100;
  }

  function odemeButonlariHtml(btnClass, cols) {
    var list = state.odemeYontemleri || [];
    if (!list.length) {
      list = [
        { kod: 'nakit', ad: 'Nakit' },
        { kod: 'kredi_karti', ad: 'Kart' },
      ];
    }
    var colN = cols || (list.length + (state.odemeParcaliAktif ? 1 : 0) > 2 ? 3 : 2);
    var html = '<div class="grid grid-cols-' + colN + ' gap-2" style="display:grid;grid-template-columns:repeat(' + colN + ',minmax(0,1fr));gap:8px">';
    list.forEach(function (y, i) {
      var active = i === 0 ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600';
      var style =
        i === 0
          ? 'background:#4f46e5;color:#fff;border-color:#4f46e5'
          : 'background:#fff;color:#475569';
      html +=
        '<button type="button" class="' +
        btnClass +
        ' py-3 rounded-xl border ' +
        active +
        ' font-black text-xs" style="padding:12px;border-radius:12px;border:1px solid #e2e8f0;font-weight:900;font-size:11px;cursor:pointer;' +
        style +
        '" data-tip="' +
        esc(y.kod) +
        '">' +
        esc(String(y.ad || y.kod || '').toUpperCase()) +
        '</button>';
    });
    if (state.odemeParcaliAktif) {
      html +=
        '<button type="button" class="' +
        btnClass +
        ' py-3 rounded-xl border bg-white text-slate-600 font-black text-xs" style="padding:12px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;color:#475569;font-weight:900;font-size:11px;cursor:pointer" data-tip="parcali">PARÇALI</button>';
    }
    html += '</div>';
    return html;
  }

  function odemeSonucMetni(odeme) {
    var paraUstu = parseFloat(odeme.para_ustu) || 0;
    var satir = '';
    if (paraUstu > 0.009) {
      satir =
        'Hesap: ' +
        formatTL(odeme.odenen_tutar) +
        '\nAlınan: ' +
        formatTL(odeme.alinan_tutar) +
        '\nPara üstü: ' +
        formatTL(paraUstu);
    } else {
      satir = 'Ödenen: ' + formatTL(odeme.odenen_tutar);
    }
    var sn = parseInt(odeme && odeme.self_servis_sira, 10) || 0;
    if (sn > 0) satir += '\nMüşteri sırası: ' + sn;
    return satir;
  }

  function isSelfServisKasaMasa() {
    var mid = Number(window.GM_SELF_SERVIS_MASA_ID || 0);
    return mid > 0 && mid === Number(state.masaId);
  }

  function selfServisIsimGerekli() {
    return isSelfServisKasaMasa() && !!window.GM_SELF_SERVIS_ISIM_AKTIF;
  }

  function selfServisSiraAktif() {
    return isSelfServisKasaMasa() && !!window.GM_SELF_SERVIS_SIRA_AKTIF;
  }

  /**
   * Self servis kasa: ödeme öncesi müşteri adı (mutfak fişinde görünür).
   * @param {(ek: {self_servis_musteri_adi?: string}) => void} sonra
   */
  function selfServisOdemeOnAdimiYap(sonra) {
    if (!selfServisIsimGerekli()) {
      sonra({});
      return;
    }
    if (!window.Swal) {
      sonra({});
      return;
    }
    Swal.fire({
      title: 'Müşteri adı',
      width: 520,
      html:
        '<div class="text-left" style="text-align:left">' +
        '<label class="text-xs font-bold text-slate-600" for="ss_od_isim" style="font-size:12px;font-weight:700;color:#475569">Mutfak fişinde görünecek isim</label>' +
        '<input id="ss_od_isim" type="text" maxlength="120" autocomplete="off" spellcheck="false" ' +
        'class="w-full border border-slate-200 rounded-xl p-3 mt-1 font-semibold" ' +
        'style="width:100%;border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin-top:6px;font-weight:600" placeholder="İsim">' +
        (selfServisSiraAktif()
          ? '<p class="text-xs text-slate-500" style="font-size:12px;color:#64748b;margin-top:8px">Sıra numarası ödeme alındıktan sonra verilir.</p>'
          : '') +
        '</div>',
      showCancelButton: true,
      confirmButtonText: 'Ödemeye geç',
      cancelButtonText: 'Vazgeç',
      focusConfirm: false,
      didOpen: function () {
        var el = document.getElementById('ss_od_isim');
        if (!el) return;
        try {
          el.focus();
        } catch (e) {
          /* ignore */
        }
      },
      preConfirm: function () {
        var isim = String((document.getElementById('ss_od_isim') || {}).value || '').trim();
        if (!isim) {
          Swal.showValidationMessage('Müşteri adı girin.');
          return false;
        }
        return { self_servis_musteri_adi: isim };
      },
    }).then(function (r) {
      if (!r.isConfirmed || !r.value) return;
      sonra(r.value);
    });
  }

  function selfServisOdemeSonrasiSiraModal(odeme, sonraFn) {
    var sn = parseInt(odeme && odeme.self_servis_sira, 10) || 0;
    if (sn <= 0) {
      if (typeof sonraFn === 'function') sonraFn();
      return;
    }
    if (!window.Swal) {
      if (typeof sonraFn === 'function') sonraFn();
      return;
    }
    var kasaTam = isSelfServisKasaMasa() && odeme && odeme.kapanabilir;
    Swal.fire({
      title: 'Müşteriye söyleyin',
      html:
        '<div style="text-align:center;padding-top:4px">' +
        '<p style="font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#4f46e5;margin:0">Müşteri sırası</p>' +
        '<div style="font-size:72px;font-weight:900;color:#4f46e5;line-height:1;margin:8px 0">' +
        sn +
        '</div>' +
        '<p style="font-size:14px;color:#475569;margin:0">Mutfağa giden fişte de bu numara yer alır.</p></div>',
      width: 440,
      icon: 'success',
      confirmButtonText: kasaTam ? 'Tamam, kasadan çık' : 'Tamam',
      allowOutsideClick: false,
    }).then(function () {
      if (typeof sonraFn === 'function') sonraFn();
    });
  }

  function gaziQrPollDurdur() {
    if (gaziQrPollTimer) {
      clearInterval(gaziQrPollTimer);
      gaziQrPollTimer = null;
    }
    if (gaziQrKapanmaTimer) {
      clearTimeout(gaziQrKapanmaTimer);
      gaziQrKapanmaTimer = null;
    }
  }

  function gaziQrSwalButonlariGizle(gizle) {
    var popup = window.Swal && Swal.getPopup ? Swal.getPopup() : null;
    if (!popup) return;
    var actions = popup.querySelector('.swal2-actions');
    if (actions) actions.style.display = gizle ? 'none' : '';
  }

  function updatePuanOdenen(ad) {
    ad = ad || state.adisyon || {};
    var tutar = parseFloat(ad.puan_odenen_tutar) || 0;
    var satir = document.getElementById('puan-odenen-satir');
    var notu = document.getElementById('puan-kazanim-notu');
    var el = document.getElementById('puan-odenen-toplam');
    var iadeBtn = document.getElementById('btn-gazi-qr-iade');
    var kalan = Number(ad.kalan_tutar != null ? ad.kalan_tutar : ad.toplam) || 0;
    var iadeYapilabilir = !!ad.gazi_qr_iade_yapilabilir || (tutar > 0.009 && kalan > 0.009);
    var iadePuan = parseInt(ad.gazi_qr_iade_puan || 0, 10) || 0;
    var iadeTutar = parseFloat(ad.gazi_qr_iade_tutar || tutar) || tutar;

    if (tutar > 0.009) {
      if (el) el.textContent = formatTL(tutar);
      if (satir) {
        satir.classList.remove('hidden');
        satir.style.display = 'flex';
      }
      if (notu) notu.classList.remove('hidden');
    } else {
      if (satir) {
        satir.classList.add('hidden');
        satir.style.display = 'none';
      }
      if (notu) notu.classList.add('hidden');
    }
    if (iadeBtn) {
      if (iadeYapilabilir) {
        iadeBtn.classList.remove('hidden');
        iadeBtn.dataset.puan = String(iadePuan > 0 ? iadePuan : Math.ceil(tutar));
        iadeBtn.dataset.tutar = String(iadeTutar > 0 ? iadeTutar : tutar);
      } else {
        iadeBtn.classList.add('hidden');
      }
    }
  }

  function toast(msg, icon) {
    if (window.GmNotify) {
      window.GmNotify.toast(msg, icon);
      return;
    }
    if (window.Swal) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: icon || 'info',
        title: msg,
        showConfirmButton: false,
        timer: 2200,
        backdrop: false,
        heightAuto: false,
      });
    }
  }

  function userName() {
    var el = document.getElementById('kd-user-name');
    if (!el) return 'Kullanıcı';
    return (el.childNodes[0] && el.childNodes[0].textContent) || el.textContent || 'Kullanıcı';
  }

  function appRoot() {
    return document.getElementById('app');
  }

  function urunImgUrl(gorsel) {
    var g = String(gorsel || '').trim();
    if (!g) return '';
    var opts = { thumb: true };
    if (/^https?:\/\//i.test(g)) return api().mediaUrl(g, opts) || g;
    if (g.charAt(0) === '/') return api().mediaUrl(g, opts);
    return api().mediaUrl(
      '/img/urunler/' + encodeURIComponent(state.slug || 'default') + '/' + encodeURIComponent(g),
      opts
    );
  }

  function renderShell(el) {
    el.innerHTML =
      '<header class="gm-topbar">' +
      '<div class="left">' +
      '<a href="#/masalar" class="back-btn" title="Masalara dön"><i class="fa-solid fa-chevron-left"></i></a>' +
      '<div class="logo">Gazi Menü <span>POS</span></div>' +
      '<div class="active-tab">ADİSYON</div>' +
      '</div>' +
      '<div class="right">' +
      '<div class="status-indicator" title="İnternet: Bağlı"><span class="status-ico" aria-hidden="true"><i class="fa-solid fa-wifi"></i></span><div class="status-labels"><div><span class="status-dot">●</span> İnternet</div><div class="status-sub">BAĞLI</div></div></div>' +
      '<div class="status-indicator" title="Sunucu: Bağlı"><span class="status-ico" aria-hidden="true"><i class="fa-solid fa-server"></i></span><div class="status-labels"><div><span class="status-dot">●</span> Sunucu</div><div class="status-sub">BAĞLI</div></div></div>' +
      '<div class="user-profile-btn"><div class="user-avatar"><i class="fa-solid fa-user"></i></div>' +
      '<div class="user-info-text"><span class="user-name">' +
      esc(userName()) +
      '</span><span class="user-role">PERSONEL</span></div></div>' +
      '</div></header>' +
      '<div class="main-container">' +
      '<aside class="gm-action-sidebar">' +
      '<button class="gm-action-btn" type="button" id="gm-md-yeni" title="Masalar / Yeni adisyon"><i class="fa-solid fa-plus"></i><span>Yeni</span></button>' +
      '<button class="gm-action-btn is-success" type="button" id="gm-md-ikram" title="İkram — ürün seçiliyse sadece ona; değilse genel indirim (₺ / %)"><i class="fa-solid fa-gift"></i><span>İkram</span></button>' +
      '<button class="gm-action-btn is-warning" type="button" id="gm-md-iade" title="Seçili ürünleri iade et"><i class="fa-solid fa-rotate-left"></i><span>İade</span></button>' +
      '<button class="gm-action-btn" type="button" id="gm-md-bol" title="Hesabı böl"><i class="fa-solid fa-divide"></i><span>Böl</span></button>' +
      '<button class="gm-action-btn" type="button" id="gm-md-iskonto" title="İskonto uygula"><i class="fa-solid fa-percent"></i><span>İskonto</span></button>' +
      '<button class="gm-action-btn" type="button" id="gm-md-servis" title="Servis ücreti"><i class="fa-solid fa-bell-concierge"></i><span>Servis</span></button>' +
      '<button class="gm-action-btn" type="button" id="gm-md-bahsis" title="Bahşiş"><i class="fa-solid fa-hand-holding-dollar"></i><span>Bahşiş</span></button>' +
      '<button class="gm-action-btn" type="button" id="gm-md-yazdir" title="Yazdır"><i class="fa-solid fa-print"></i><span>Yazdır</span></button>' +
      '<button class="gm-action-btn is-danger" type="button" id="gm-md-iptal" title="Adisyonu iptal et"><i class="fa-solid fa-xmark"></i><span>İptal</span></button>' +
      '</aside>' +
      '<section class="adisyon-side" id="adisyon-zone">' +
      '<div class="adisyon-header">' +
      '<div class="table-badge"><i class="fa-solid fa-receipt"></i>' +
      '<div class="table-badge-text">' +
      '<span class="table-badge-kat" id="gm-md-masa-kat"></span>' +
      '<span class="table-badge-name" id="gm-md-masa-adi">Masa</span>' +
      '</div></div>' +
      '<div class="adisyon-header-meta" id="gm-md-son-islem" hidden></div>' +
      '<div class="adisyon-header-meta gm-md-zamanli-fis" id="gm-md-zamanli-fis" hidden></div>' +
      '<span id="masa-durum" class="header-status text-emerald-500">BOŞ</span>' +
      '<div class="adisyon-secim-bar">' +
      '<button type="button" class="adisyon-secim-btn" id="gm-md-sec-hepsi">Tümünü seç</button>' +
      '<button type="button" class="adisyon-secim-btn" id="gm-md-sec-yok">Seçimi kaldır</button>' +
      '</div>' +
      '</div>' +
      '<div id="gm-md-etkinlik-banner" class="gm-md-etkinlik-banner hidden" role="status"></div>' +
      '<div class="adisyon-layout">' +
      '<aside class="adisyon-not-rail" aria-label="Kalem notları">' +
      '<button type="button" class="adisyon-not-rail-btn adisyon-not-rail-btn--gecmis" id="gm-md-gecmis"><i class="fa-solid fa-clock-rotate-left"></i> Geçmiş</button>' +
      '<button type="button" class="adisyon-not-rail-btn" id="gm-md-not"><i class="fa-solid fa-note-sticky"></i> Not</button>' +
      '</aside>' +
      '<div class="adisyon-main">' +
      '<div class="personel-row" id="gm-md-personel-row">' +
      '<span class="personel-row-label">GARSON:</span>' +
      '<select id="secili_personel_id" aria-label="Garson seçimi"></select>' +
      '</div>' +
      '<div id="adisyon-taslak" class="adisyon-taslak is-empty" hidden>' +
      '<div class="adisyon-taslak-head">' +
      '<div class="adisyon-taslak-title"><i class="fa-solid fa-basket-shopping"></i> Gönderilecek</div>' +
      '<span class="adisyon-taslak-sum" id="adisyon-taslak-sum">0.00 ₺</span>' +
      '</div>' +
      '<div id="adisyon-taslak-listesi" class="adisyon-taslak-list"></div>' +
      '<button type="button" id="btn-taslak-gonder" class="btn-taslak-gonder" disabled>' +
      '<i class="fa-solid fa-paper-plane"></i> Gönder</button>' +
      '</div>' +
      '<div class="adisyon-scroll no-scrollbar" id="adisyon-listesi"><div class="adisyon-empty">Hesap boş</div></div>' +
      '<div class="adisyon-footer">' +
      '<div id="adisyon-ozet-wrap" class="adisyon-ozet-wrap is-collapsed">' +
      '<button type="button" class="adisyon-ozet-toggle" id="gm-md-ozet-toggle" aria-expanded="false">' +
      '<span id="adisyon-ozet-toggle-label">Detayları göster</span>' +
      '<i class="fa-solid fa-chevron-up" aria-hidden="true"></i>' +
      '</button>' +
      '<div id="adisyon-ozet-body" class="adisyon-ozet-body">' +
      '<div class="gm-md-ozet-row gm-md-ozet-muted"><span>Ara Toplam</span><span id="ara-toplam">0.00 ₺</span></div>' +
      '<div class="gm-md-ozet-row gm-md-ozet-servis"><span>Servis Ücreti (+)</span><span id="servis-ucreti">0.00 ₺</span></div>' +
      '<div class="gm-md-ozet-row gm-md-ozet-bahsis"><span>Bahşiş (+)</span><span id="bahsis-ucreti">0.00 ₺</span></div>' +
      '<div class="gm-md-ozet-row gm-md-ozet-indirim"><span>İndirim (-)</span><span id="genel-indirim">0.00 ₺</span></div>' +
      '<div class="gm-md-ozet-row gm-md-ozet-odenen"><span>Ödenen</span><span id="odenen-toplam">0.00 ₺</span></div>' +
      '<div id="puan-odenen-satir" class="gm-md-ozet-row hidden" style="display:none;color:#7c3aed">' +
      '<span>Gazi QR (Puan)</span>' +
      '<span style="display:flex;align-items:center;gap:0.45rem">' +
      '<span id="puan-odenen-toplam">0.00 ₺</span>' +
      '<button type="button" id="btn-gazi-qr-iade" class="gazi-qr-iade-btn hidden" title="Puan ödemesini müşteriye iade et">' +
      '<i class="fa-solid fa-rotate-left"></i> İade</button></span></div>' +
      '<p id="puan-kazanim-notu" class="hidden" style="margin:0;font-size:10px;font-weight:600;color:var(--text-muted);line-height:1.35">Puan kazanımı yalnızca nakit/kart ödemesi üzerinden hesaplanır.</p>' +
      '<div class="gm-md-ozet-row gm-md-ozet-kalan"><span>Kalan</span><span id="kalan-toplam">0.00 ₺</span></div>' +
      '</div></div>' +
      '<div class="cart-footer-bottom">' +
      '<div class="cart-total-row"><span class="label">TOPLAM TUTAR</span><span id="genel-toplam">0.00 ₺</span></div>' +
      '<button type="button" id="canli-acilis-btn" class="hidden">Canlı Müzik Açılış Ekle</button>' +
      '<div id="cart-pay-actions" class="cart-pay-actions">' +
      '<button type="button" id="btn-gazi-qr" class="btn-pay btn-pay-full"><i class="fa-solid fa-qrcode"></i> GAZİ QR</button>' +
      '<button type="button" id="btn-odeme-al" class="btn-pay btn-pay-manual"><i class="fa-solid fa-cash-register"></i> ÖDEME AL</button>' +
      '</div>' +
      '<button type="button" id="btn-hesap-kapat" class="btn-pay btn-pay-close hidden gm-md-kapat-btn">HESABI KAPAT</button>' +
      '<button type="button" id="btn-garson-kapat" class="btn-garson-kapat hidden">Kapat</button>' +
      '</div></div>' +
      '</div></div></section>' +
      '<section class="urun-side">' +
      '<div class="urun-header-bar">' +
      '<div class="breadcrumb"><i class="fa-solid fa-utensils"></i> <span class="bc-sep">/</span> <b id="gm-md-kat-label">Tümü</b> <span class="bc-count" id="gm-md-urun-count">0</span></div>' +
      '<div class="search-wrap"><i class="fa-solid fa-magnifying-glass search-icon"></i>' +
      '<input type="search" id="urunAra" placeholder="Ürün ara…" autocomplete="off"></div>' +
      '</div>' +
      '<div class="urun-scroll"><div id="urun-grid"></div></div>' +
      '</section>' +
      '<aside class="category-sidebar">' +
      '<div class="cat-title">MENÜLER</div>' +
      '<div id="urun-kategori-bar"></div>' +
      '</aside>' +
      '</div>';

    el.querySelector('#btn-odeme-al').addEventListener('click', onPay);
    el.querySelector('#btn-hesap-kapat').addEventListener('click', onClose);
    var garsonKapatBtn = el.querySelector('#btn-garson-kapat');
    if (garsonKapatBtn) {
      garsonKapatBtn.addEventListener('click', function () {
        confirmLeaveDraft(function () {
          maybeLockGarsonAfterSend();
        });
      });
    }
    el.querySelector('#btn-gazi-qr').addEventListener('click', onGaziQr);
    var puanIadeBtn = el.querySelector('#btn-gazi-qr-iade');
    if (puanIadeBtn) puanIadeBtn.addEventListener('click', function () {
      gaziQrPuanIade('');
    });
    el.querySelector('#gm-md-yeni').addEventListener('click', function () {
      confirmLeaveDraft(function () {
        window.GmRouter.navigate('/masalar');
      });
    });
    var backBtn = el.querySelector('.back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', function (e) {
        e.preventDefault();
        confirmLeaveDraft(function () {
          window.GmRouter.navigate('/masalar');
        });
      });
    }
    var taslakGonderBtn = el.querySelector('#btn-taslak-gonder');
    if (taslakGonderBtn) {
      taslakGonderBtn.addEventListener('click', sendDraft);
    }
    var taslakList = el.querySelector('#adisyon-taslak-listesi');
    if (taslakList) {
      taslakList.addEventListener('click', onDraftListClick);
    }
    el.querySelector('#gm-md-ikram').addEventListener('click', onIkram);
    el.querySelector('#gm-md-iade').addEventListener('click', onIade);
    el.querySelector('#gm-md-bol').addEventListener('click', onBol);
    el.querySelector('#gm-md-iskonto').addEventListener('click', function () {
      onMasaEkstra('indirim');
    });
    el.querySelector('#gm-md-servis').addEventListener('click', function () {
      onMasaEkstra('servis');
    });
    var bahsisBtn = el.querySelector('#gm-md-bahsis');
    if (bahsisBtn) {
      bahsisBtn.addEventListener('click', function () {
        onMasaEkstra('bahsis');
      });
    }
    el.querySelector('#gm-md-yazdir').addEventListener('click', onYazdir);
    el.querySelector('#gm-md-gecmis').addEventListener('click', onGecmis);
    el.querySelector('#gm-md-not').addEventListener('click', onNot);
    var secHepsi = el.querySelector('#gm-md-sec-hepsi');
    if (secHepsi) secHepsi.addEventListener('click', function () { selectAllOpenKalemler(el); });
    var secYok = el.querySelector('#gm-md-sec-yok');
    if (secYok) secYok.addEventListener('click', function () { clearKalemSelection(el); });
    var canliBtn = el.querySelector('#canli-acilis-btn');
    if (canliBtn) canliBtn.addEventListener('click', canliAcilisToggle);
    var ozetToggle = el.querySelector('#gm-md-ozet-toggle');
    if (ozetToggle) {
      ozetToggle.addEventListener('click', function () {
        var wrap = el.querySelector('#adisyon-ozet-wrap');
        var lab = el.querySelector('#adisyon-ozet-toggle-label');
        if (!wrap) return;
        wrap.classList.toggle('is-collapsed');
        var collapsed = wrap.classList.contains('is-collapsed');
        ozetToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        if (lab) lab.textContent = collapsed ? 'Detayları göster' : 'Detayları gizle';
      });
    }
    el.querySelector('#gm-md-iptal').addEventListener('click', function () {
      confirmLeaveDraft(function () {
        if (!window.Swal) {
          window.GmRouter.navigate('/masalar');
          return;
        }
        Swal.fire({
          icon: 'warning',
          title: 'Adisyonu kapat?',
          text: 'Masalar listesine dönülür. Açık adisyon silinmez.',
          showCancelButton: true,
          confirmButtonColor: '#ef4444',
          cancelButtonColor: '#94a3b8',
          confirmButtonText: 'Evet, geri dön',
          cancelButtonText: 'Vazgeç',
        }).then(function (r) {
          if (r.isConfirmed) window.GmRouter.navigate('/masalar');
        });
      });
    });
    el.querySelector('#urunAra').addEventListener('input', function (e) {
      state.q = String(e.target.value || '').toLowerCase();
      if (state._urunAraTimer) clearTimeout(state._urunAraTimer);
      state._urunAraTimer = setTimeout(function () {
        state._urunAraTimer = null;
        if (!state.destroyed) renderProducts(el);
      }, 180);
    });
    var personelSel = el.querySelector('#secili_personel_id');
    if (personelSel) {
      personelSel.addEventListener('change', function () {
        var id = Number(personelSel.value) || 0;
        state.personelId = id;
        var opt = personelSel.options[personelSel.selectedIndex];
        state.personelAd = opt ? String(opt.textContent || '').trim() : '';
        try {
          sessionStorage.setItem('gm_md_personel_id', String(id));
        } catch (eStor) {
          /* ignore */
        }
      });
    }
    bindAdisyonDragDrop(el);
    applyMasaDetayAccess(el);
  }

  /** Ürün kartını adisyon paneline sürükle-bırak */
  function bindAdisyonDragDrop(el) {
    var zone = el.querySelector('#adisyon-zone');
    if (!zone || zone.dataset.gmDragBound === '1') return;
    zone.dataset.gmDragBound = '1';
    var dragDepth = 0;

    function clearDragOver() {
      dragDepth = 0;
      zone.classList.remove('drag-over-zone');
    }

    zone.addEventListener('dragenter', function (e) {
      e.preventDefault();
      dragDepth += 1;
      zone.classList.add('drag-over-zone');
    });
    zone.addEventListener('dragover', function (e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      zone.classList.add('drag-over-zone');
    });
    zone.addEventListener('dragleave', function () {
      dragDepth -= 1;
      if (dragDepth <= 0) clearDragOver();
    });
    zone.addEventListener('drop', function (e) {
      e.preventDefault();
      clearDragOver();
      var id = 0;
      var tip = 'urun';
      var rawJson = '';
      try {
        rawJson = e.dataTransfer.getData('application/gazimenu-product') || '';
      } catch (eGet) {
        rawJson = '';
      }
      if (rawJson) {
        try {
          var parsed = JSON.parse(rawJson);
          id = Number(parsed.id) || 0;
          tip = parsed.tip || 'urun';
        } catch (eParse) {
          id = 0;
        }
      }
      if (!id) {
        var raw = e.dataTransfer.getData('text/plain') || '';
        var parts = raw.split('|');
        id = Number(parts[0]) || 0;
        tip = parts[1] || 'urun';
      }
      if (!id) return;
      var kart =
        el.querySelector('.urun-kart[data-id="' + id + '"][data-tip="' + tip + '"]') ||
        el.querySelector('.urun-kart[data-id="' + id + '"]');
      if (kart && kart.getAttribute('data-disabled') === '1') return;
      addProduct(id, tip, kart);
    });
  }

  function selectedPersonelId() {
    var sel = document.getElementById('secili_personel_id');
    if (sel && sel.value) {
      var id = Number(sel.value) || 0;
      if (id > 0) return id;
    }
    return Number(state.personelId) || 0;
  }

  function applyPersonelPayload(payload) {
    var pid = selectedPersonelId();
    if (pid > 0) payload.personel_id = pid;
    return payload;
  }

  function mutfakFisMeta(extra) {
    var ad = String(state.personelAd || '').trim();
    var meta = {
      isletme: bootCacheIsletmeAdi() || window.GM_ISLETME_ADI || '',
      masa: state.masaAdi || 'Masa #' + state.masaId,
      garson: ad,
      personel_isim: ad,
    };
    if (extra && typeof extra === 'object') {
      Object.keys(extra).forEach(function (k) {
        meta[k] = extra[k];
      });
    }
    return meta;
  }

  function renderPersonelRow(el) {
    var row = el.querySelector('#gm-md-personel-row');
    if (!row) return;

    var list = Array.isArray(state.personeller) ? state.personeller.slice() : [];
    var selfId = Number(state.personelId) || 0;
    var selfAd = state.personelAd || 'Personel';

    if (!list.length && selfId > 0) {
      list = [{ id: selfId, ad_soyad: selfAd }];
    }

    if (!list.length) {
      row.innerHTML =
        '<div class="personel-row-locked"><i class="fa-solid fa-user"></i><span>Garson seçilmedi</span>' +
        '<input type="hidden" id="secili_personel_id" value="0"></div>';
      return;
    }

    var stored = 0;
    try {
      stored = Number(sessionStorage.getItem('gm_md_personel_id') || 0) || 0;
    } catch (eS) {
      stored = 0;
    }
    var selected = stored > 0 ? stored : selfId;
    if (selected > 0 && !list.some(function (p) { return Number(p.id) === selected; })) {
      list.unshift({ id: selected, ad_soyad: selfAd || ('#' + selected) });
    }
    if (!(selected > 0)) selected = Number(list[0].id) || 0;

    var opts = list
      .map(function (p) {
        var id = Number(p.id) || 0;
        return (
          '<option value="' +
          esc(id) +
          '"' +
          (id === selected ? ' selected' : '') +
          '>' +
          esc(p.ad_soyad || ('#' + id)) +
          '</option>'
        );
      })
      .join('');

    row.innerHTML =
      '<span class="personel-row-label">GARSON:</span>' +
      '<select id="secili_personel_id" aria-label="Garson seçimi">' +
      opts +
      '</select>';

    state.personelId = selected;
    var found = list.find(function (p) {
      return Number(p.id) === selected;
    });
    state.personelAd = found ? String(found.ad_soyad || '') : selfAd;

    var sel = row.querySelector('#secili_personel_id');
    if (sel) {
      sel.addEventListener('change', function () {
        var id = Number(sel.value) || 0;
        state.personelId = id;
        var o = sel.options[sel.selectedIndex];
        state.personelAd = o ? String(o.textContent || '').trim() : '';
        try {
          sessionStorage.setItem('gm_md_personel_id', String(id));
        } catch (e2) {
          /* ignore */
        }
      });
    }
  }

  function renderKats(el) {
    var box = el.querySelector('#urun-kategori-bar');
    if (!box) return;
    var html =
      '<button type="button" class="cat-btn' +
      (state.katFilter === 'tumu' ? ' active-cat' : '') +
      '" data-ukat="tumu">TÜMÜ</button>';
    state.kategoriler.forEach(function (k) {
      var id = String(k.id);
      html +=
        '<button type="button" class="cat-btn' +
        (state.katFilter === id ? ' active-cat' : '') +
        '" data-ukat="' +
        esc(id) +
        '">' +
        esc(k.kategori_adi || 'Kategori') +
        '</button>';
    });
    box.innerHTML = html;
    box.querySelectorAll('[data-ukat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.katFilter = btn.getAttribute('data-ukat') || 'tumu';
        var lab = el.querySelector('#gm-md-kat-label');
        if (lab) lab.textContent = btn.textContent || 'Tümü';
        renderKats(el);
        renderProducts(el);
      });
    });
  }

  function productCardHtml(u, tip) {
    var isNar = tip === 'nargile';
    var id = Number(u.id);
    var ad = isNar ? u.nargile_adi : u.urun_adi;
    var normalFiyat = Number(u.fiyat) || 0;
    var etkinlikFiyat = etkinlikFiyatFor(id, tip);
    var fiyat = etkinlikFiyat != null ? etkinlikFiyat : normalFiyat;
    var gorsel = u.gorsel || '';
    var img = urunImgUrl(gorsel);
    var resimsiz = img ? '0' : '1';
    var stokta = Number(u.sinirsiz_stok) === 1 || u.stokta_mi == null || Number(u.stokta_mi) !== 0;
    // Stok adedi varken bayrak pasif kaldıysa yine satışa açık göster
    if (!stokta && Number(u.sinirsiz_stok) !== 1 && Number(u.stok) > 0) {
      stokta = true;
    }
    var vary =
      !isNar && state.varyasyonIds.indexOf(id) >= 0 ? '1' : '0';
    var html =
      '<div class="urun-kart' +
      (vary === '1' ? ' has-variation' : '') +
      (stokta ? '' : ' is-off') +
      '" data-id="' +
      esc(id) +
      '" data-tip="' +
      tip +
      '" data-kat="' +
      esc(u.kategori_id || '') +
      '" data-ad="' +
      esc(String(ad || '').toLowerCase()) +
      '" data-varyasyon="' +
      vary +
      '" data-fiyat="' +
      esc(fiyat.toFixed(2)) +
      '" data-resimsiz="' +
      resimsiz +
      '"' +
      (stokta ? '' : ' data-disabled="1"') +
      (stokta ? ' draggable="true"' : '') +
      '>' +
      '<div class="urun-kart-img-wrap"' +
      (img ? ' data-img="' + esc(img) + '"' : '') +
      '>';
    // Placeholder yalnız resimsiz kartlarda — görselli kartta ekstra DOM/gradient yok
    if (!img) {
      html +=
        '<div class="urun-kart-placeholder" aria-hidden="true"><div class="gm-ph-wordmark"><span class="gm-ph-icon">gm</span><span class="gm-ph-text">gazimenu</span></div></div>';
    }
    if (isNar) {
      html += '<span class="urun-kart-tag urun-kart-tag--nargile">Nargile</span>';
    }
    if (vary === '1') {
      html +=
        '<span class="urun-kart-varbadge" title="Seçenekli"><i class="fa-solid fa-sliders"></i> Seçenekli</span>';
    }
    html +=
      '</div><div class="urun-kart-body"><h4 class="urun-kart-name">' +
      esc(ad) +
      '</h4><div class="urun-kart-price-row">';
    if (etkinlikFiyat != null && Math.abs(etkinlikFiyat - normalFiyat) > 0.009) {
      html +=
        '<span class="urun-kart-price urun-kart-price--old">' +
        fmtTl(normalFiyat) +
        ' <span class="tl">₺</span></span>' +
        '<span class="urun-kart-price urun-kart-price--accent">' +
        fmtTl(etkinlikFiyat) +
        ' <span class="tl">₺</span></span>';
    } else {
      html +=
        '<span class="urun-kart-price">' +
        fmtTl(fiyat) +
        ' <span class="tl">₺</span></span>';
    }
    html += '</div></div></div>';
    return html;
  }

  function etkinlikFiyatFor(id, tip) {
    var map = tip === 'nargile' ? state.etkinlikFiyatNargile : state.etkinlikFiyatUrun;
    if (!map || typeof map !== 'object') return null;
    var key = String(id);
    if (map[key] == null && map[id] == null) return null;
    var v = Number(map[key] != null ? map[key] : map[id]);
    return isFinite(v) ? v : null;
  }

  function canliAcilisButonGuncelle() {
    var btn = document.getElementById('canli-acilis-btn');
    if (!btn) return;
    var d = state.canliAcilisDurum || {};
    if (!d.aktif) {
      btn.classList.add('hidden');
      return;
    }
    btn.classList.remove('hidden');
    var ucret = Number(d.ucret) || 0;
    if (d.eklendi) {
      btn.textContent = 'Canlı Müzik Açılış Kaldır (₺' + ucret.toFixed(2) + ')';
      btn.classList.remove('is-add');
      btn.classList.add('is-remove');
    } else {
      btn.textContent = 'Canlı Müzik Açılış Ekle (₺' + ucret.toFixed(2) + ')';
      btn.classList.remove('is-remove');
      btn.classList.add('is-add');
    }
  }

  function etkinlikBannerGuncelle(ad) {
    var el = document.getElementById('gm-md-etkinlik-banner');
    var durum = document.getElementById('masa-durum');
    ad = String(ad || '').trim();
    if (!el) return;
    if (!ad) {
      el.classList.add('hidden');
      el.innerHTML = '';
      if (durum && durum.getAttribute('data-etkinlik') === '1') {
        durum.removeAttribute('data-etkinlik');
      }
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML =
      '<i class="fa-solid fa-music"></i> <strong>' +
      esc(ad) +
      '</strong> — etkinlik tarifesi aktif';
    if (durum) {
      durum.setAttribute('data-etkinlik', '1');
      durum.innerHTML =
        '<span style="color:#7c3aed;font-weight:800"><i class="fa-solid fa-music"></i> ' +
        esc(ad) +
        '</span>';
    }
  }

  function canliAcilisToggle() {
    var d = state.canliAcilisDurum || {};
    if (!d.aktif || !state.masaId) return;
    var karar = d.eklendi ? 'atma' : 'ekle';
    var payload = {
      islem: 'etkinlik_acilis_karar',
      masa_id: state.masaId,
      karar: karar,
    };
    applyPersonelPayload(payload);
    backgroundSiparis(payload, {
      reload: true,
      queuedToast: true,
      queuedMsg: 'Açılış kararı kaydedildi — internet gelince aktarılacak',
      failMsg: 'Açılış işlemi başarısız',
      onOk: function () {
        loadAdisyon(appRoot(), { silent: true });
      },
    });
  }

  function etkinlikCatalogFingerprint(res) {
    if (!res || typeof res !== 'object') return '';
    function mapFp(obj) {
      if (!obj || typeof obj !== 'object') return '';
      var keys = Object.keys(obj).sort();
      var parts = [];
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        parts.push(k + ':' + String(Number(obj[k]) || 0));
      }
      return parts.join(',');
    }
    return (
      String(res.aktif_etkinlik || '') +
      '|' +
      String(res.acilis_ucreti || 0) +
      '|' +
      String(!!res.acilis_satiri_var) +
      '|' +
      mapFp(res.etkinlik_fiyat_urun) +
      '|' +
      mapFp(res.etkinlik_fiyat_nargile)
    );
  }

  function patchProductCardPrices(el) {
    el = el || appRoot();
    var box = el.querySelector('#urun-grid');
    if (!box) return;
    var cards = box.querySelectorAll('.urun-kart[data-id]');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var id = Number(card.getAttribute('data-id')) || 0;
      var tip = card.getAttribute('data-tip') || 'urun';
      var item = null;
      if (tip === 'nargile') {
        for (var n = 0; n < state.nargileler.length; n++) {
          if (Number(state.nargileler[n].id) === id) {
            item = state.nargileler[n];
            break;
          }
        }
      } else {
        for (var u = 0; u < state.urunler.length; u++) {
          if (Number(state.urunler[u].id) === id) {
            item = state.urunler[u];
            break;
          }
        }
      }
      if (!item) continue;
      var normalFiyat = Number(item.fiyat) || 0;
      var etkinlikFiyat = etkinlikFiyatFor(id, tip);
      var fiyat = etkinlikFiyat != null ? etkinlikFiyat : normalFiyat;
      card.setAttribute('data-fiyat', fiyat.toFixed(2));
      var row = card.querySelector('.urun-kart-price-row');
      if (!row) continue;
      if (etkinlikFiyat != null && Math.abs(etkinlikFiyat - normalFiyat) > 0.009) {
        row.innerHTML =
          '<span class="urun-kart-price urun-kart-price--old">' +
          fmtTl(normalFiyat) +
          ' <span class="tl">₺</span></span>' +
          '<span class="urun-kart-price urun-kart-price--accent">' +
          fmtTl(etkinlikFiyat) +
          ' <span class="tl">₺</span></span>';
      } else {
        row.innerHTML =
          '<span class="urun-kart-price">' + fmtTl(fiyat) + ' <span class="tl">₺</span></span>';
      }
    }
  }

  function patchProductCardStock(el) {
    el = el || appRoot();
    var box = el.querySelector('#urun-grid');
    if (!box) return;
    var byId = {};
    state.urunler.forEach(function (u) {
      if (u) byId['u' + u.id] = u;
    });
    state.nargileler.forEach(function (n) {
      if (n) byId['n' + n.id] = n;
    });
    var cards = box.querySelectorAll('.urun-kart[data-id]');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var id = Number(card.getAttribute('data-id')) || 0;
      var tip = card.getAttribute('data-tip') || 'urun';
      var item = byId[(tip === 'nargile' ? 'n' : 'u') + id];
      if (!item) continue;
      var stokta =
        Number(item.sinirsiz_stok) === 1 || item.stokta_mi == null || Number(item.stokta_mi) !== 0;
      if (!stokta && Number(item.sinirsiz_stok) !== 1 && Number(item.stok) > 0) stokta = true;
      if (stokta) {
        card.classList.remove('is-off');
        card.removeAttribute('data-disabled');
        card.setAttribute('draggable', 'true');
      } else {
        card.classList.add('is-off');
        card.setAttribute('data-disabled', '1');
        card.removeAttribute('draggable');
      }
      var normalFiyat = Number(item.fiyat) || 0;
      var etkinlikFiyat = etkinlikFiyatFor(id, tip);
      var fiyat = etkinlikFiyat != null ? etkinlikFiyat : normalFiyat;
      card.setAttribute('data-fiyat', fiyat.toFixed(2));
      var row = card.querySelector('.urun-kart-price-row');
      if (!row) continue;
      if (etkinlikFiyat != null && Math.abs(etkinlikFiyat - normalFiyat) > 0.009) {
        row.innerHTML =
          '<span class="urun-kart-price urun-kart-price--old">' +
          fmtTl(normalFiyat) +
          ' <span class="tl">₺</span></span>' +
          '<span class="urun-kart-price urun-kart-price--accent">' +
          fmtTl(etkinlikFiyat) +
          ' <span class="tl">₺</span></span>';
      } else {
        row.innerHTML =
          '<span class="urun-kart-price">' + fmtTl(fiyat) + ' <span class="tl">₺</span></span>';
      }
    }
  }

  function handleEtkinlikFromListele(res) {
    if (!res || typeof res !== 'object') return;
    var ad = String(res.aktif_etkinlik || '').trim();
    var ucret = parseFloat(res.acilis_ucreti) || 0;
    var fp = etkinlikCatalogFingerprint(res);
    var sameFp = !!(fp && fp === state._etkinlikFp);
    state.canliAcilisDurum = {
      aktif: !!ad && ucret > 0,
      eklendi: !!res.acilis_satiri_var,
      ucret: ucret,
      ad: ad,
    };
    state.etkinlikFiyatUrun =
      res.etkinlik_fiyat_urun && typeof res.etkinlik_fiyat_urun === 'object'
        ? res.etkinlik_fiyat_urun
        : {};
    state.etkinlikFiyatNargile =
      res.etkinlik_fiyat_nargile && typeof res.etkinlik_fiyat_nargile === 'object'
        ? res.etkinlik_fiyat_nargile
        : {};
    state._etkinlikFp = fp;
    etkinlikBannerGuncelle(ad);
    canliAcilisButonGuncelle();
    // Fiyat değiştiyse kartları yerinde güncelle — img decode fırtınası yok
    if (!sameFp) {
      try {
        var grid = appRoot().querySelector('#urun-grid');
        if (grid && grid.querySelector('.urun-kart')) {
          patchProductCardPrices(appRoot());
        } else {
          renderProducts(appRoot());
        }
      } catch (eR) {
        /* ignore */
      }
    }

    // Açılış ücreti masa detaydaki butondan isteğe bağlı eklenir.
    // Masaya sadece bakmak adisyon açmasın / ₺0,00 dolu göstermesin.
    if (res.acilis_karar_gerekli && !state.destroyed) {
      canliAcilisButonGuncelle();
    }
  }

  function hydrateProductImages(box) {
    if (!box || state.destroyed) return;
    var wraps = box.querySelectorAll('.urun-kart-img-wrap[data-img]:not([data-gm-img-obs])');
    if (!wraps.length) return;

    function arm(wrap) {
      var s = wrap.getAttribute('data-img');
      if (!s || wrap.querySelector('img.urun-kart-img')) {
        wrap.removeAttribute('data-img');
        wrap.removeAttribute('data-gm-img-obs');
        return;
      }
      wrap.removeAttribute('data-img');
      wrap.removeAttribute('data-gm-img-obs');
      var img = document.createElement('img');
      img.className = 'urun-kart-img';
      img.width = 96;
      img.height = 96;
      img.alt = '';
      img.decoding = 'async';
      // IO zaten lazy — native lazy çift planlama yapmasın
      img.loading = 'eager';
      img.setAttribute('fetchpriority', 'low');
      img.onerror = function () {
        img.onerror = null;
        var k = wrap.closest('.urun-kart');
        if (k) k.setAttribute('data-resimsiz', '1');
      };
      wrap.insertBefore(img, wrap.firstChild);
      img.src = s;
    }

    if (typeof IntersectionObserver !== 'function') {
      for (var i = 0; i < wraps.length; i++) arm(wraps[i]);
      return;
    }

    if (!state._imgObs) {
      var root = box.closest('.urun-scroll') || null;
      var pending = [];
      var inFlight = 0;
      var MAX = 2;

      function pump() {
        while (inFlight < MAX && pending.length) {
          var wrap = pending.shift();
          if (!wrap || !wrap.isConnected) continue;
          inFlight += 1;
          var done = false;
          function finish() {
            if (done) return;
            done = true;
            inFlight -= 1;
            pump();
          }
          var existing = wrap.querySelector('img.urun-kart-img');
          if (existing) {
            finish();
            continue;
          }
          arm(wrap);
          var img = wrap.querySelector('img.urun-kart-img');
          if (!img) {
            finish();
            continue;
          }
          img.addEventListener('load', finish, { once: true });
          img.addEventListener('error', finish, { once: true });
          if (img.complete) finish();
        }
      }

      state._imgObs = new IntersectionObserver(
        function (entries) {
          for (var i = 0; i < entries.length; i++) {
            var en = entries[i];
            if (!en.isIntersecting) continue;
            state._imgObs.unobserve(en.target);
            pending.push(en.target);
          }
          pump();
        },
        { root: root, rootMargin: '48px 0px', threshold: 0.01 }
      );
    }

    for (var j = 0; j < wraps.length; j++) {
      wraps[j].setAttribute('data-gm-img-obs', '1');
      state._imgObs.observe(wraps[j]);
    }
  }

  function renderProducts(el) {
    var box = el.querySelector('#urun-grid');
    var countEl = el.querySelector('#gm-md-urun-count');
    var scroll = el.querySelector('.urun-scroll');
    if (!box) return;
    var list = [];
    state.urunler.forEach(function (u) {
      if (state.katFilter !== 'tumu' && String(u.kategori_id) !== String(state.katFilter)) return;
      if (state.q && String(u.urun_adi || '').toLowerCase().indexOf(state.q) === -1) return;
      list.push({ tip: 'urun', item: u });
    });
    state.nargileler.forEach(function (n) {
      if (state.katFilter !== 'tumu' && String(n.kategori_id) !== String(state.katFilter)) return;
      if (state.q && String(n.nargile_adi || '').toLowerCase().indexOf(state.q) === -1) return;
      list.push({ tip: 'nargile', item: n });
    });
    if (countEl) countEl.textContent = String(list.length);
    if (!list.length) {
      box.innerHTML =
        '<div class="urun-grid-empty"><i class="fa-solid fa-magnifying-glass"></i><p>Filtreyle eşleşen ürün yok</p></div>';
      return;
    }

    // Sanal pencere: önce ~24 kart (kiosk decode yükü)
    var WINDOW = 24;
    var CHUNK = 12;
    var gen = (state._urunRenderGen = (state._urunRenderGen || 0) + 1);
    state._urunList = list;
    state._urunPainted = 0;
    if (state._imgObs) {
      try {
        state._imgObs.disconnect();
      } catch (eObs) {
        /* ignore */
      }
      state._imgObs = null;
    }
    box.innerHTML = '';

    function paintMore(limit) {
      if (state.destroyed || gen !== state._urunRenderGen) return;
      var full = state._urunList || list;
      var start = state._urunPainted || 0;
      if (start >= full.length) return;
      if (state._urunPainting) return;
      state._urunPainting = true;
      var endTarget = Math.min(start + (limit || CHUNK), full.length);
      var i = start;
      function paintChunk() {
        if (state.destroyed || gen !== state._urunRenderGen) {
          state._urunPainting = false;
          return;
        }
        var end = Math.min(i + CHUNK, endTarget);
        var html = '';
        for (; i < end; i++) {
          html += productCardHtml(full[i].item, full[i].tip);
        }
        if (html) box.insertAdjacentHTML('beforeend', html);
        state._urunPainted = i;
        if (i < endTarget) {
          window.setTimeout(paintChunk, 24);
        } else {
          state._urunPainting = false;
          bindProductGrid(box);
          var hydrate = function () {
            if (state.destroyed || gen !== state._urunRenderGen) return;
            hydrateProductImages(box);
          };
          if (typeof requestIdleCallback === 'function') {
            requestIdleCallback(hydrate, { timeout: 1500 });
          } else {
            window.setTimeout(hydrate, 120);
          }
        }
      }
      paintChunk();
    }

    state._paintMoreUrun = paintMore;
    paintMore(WINDOW);

    if (scroll && scroll.dataset.gmUrunScrollBound !== '1') {
      scroll.dataset.gmUrunScrollBound = '1';
      scroll.addEventListener(
        'scroll',
        function () {
          if (state.destroyed) return;
          if (!state._urunList || state._urunPainted >= state._urunList.length) return;
          if (scroll.scrollTop + scroll.clientHeight < scroll.scrollHeight - 240) return;
          if (typeof state._paintMoreUrun === 'function') state._paintMoreUrun(CHUNK);
        },
        { passive: true }
      );
    }
  }

  function canTekSeferlikFiyat() {
    try {
      if (window.GmAccess && typeof window.GmAccess.canUserAdmin === 'function') {
        return !!window.GmAccess.canUserAdmin();
      }
      if (window.GmAccess && typeof window.GmAccess.roleBucket === 'function') {
        return window.GmAccess.roleBucket() === 'admin';
      }
    } catch (eCan) {
      /* ignore */
    }
    return false;
  }

  var KALEM_NOT_ACIL = 'Aciliyetli';
  var KALEM_NOT_SERVIS = ['Yemekten önce', 'Yemekle birlikte', 'Yemekten sonra'];

  function kalemNotParse(raw) {
    var s = String(raw || '').trim();
    var acil = /\[Aciliyetli\]/i.test(s);
    var servis = '';
    KALEM_NOT_SERVIS.forEach(function (t) {
      if (new RegExp('\\[' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\]', 'i').test(s)) {
        servis = t;
      }
    });
    var free = s
      .replace(/\[Aciliyetli\]/gi, '')
      .replace(/\[Yemekten önce\]/gi, '')
      .replace(/\[Yemekle birlikte\]/gi, '')
      .replace(/\[Yemekten sonra\]/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    return { acil: acil, servis: servis, free: free };
  }

  function kalemNotCompose(parts) {
    var out = [];
    if (parts && parts.acil) out.push('[' + KALEM_NOT_ACIL + ']');
    if (parts && parts.servis) out.push('[' + parts.servis + ']');
    if (parts && parts.free) out.push(String(parts.free).trim());
    return out.join(' ').trim();
  }

  function kalemNotModalHtml(mevcut) {
    var p = kalemNotParse(mevcut);
    var servisBtns = KALEM_NOT_SERVIS.map(function (t) {
      var on = p.servis === t;
      return (
        '<button type="button" class="gm-kalem-not-chip' +
        (on ? ' is-on' : '') +
        '" data-servis="' +
        esc(t) +
        '">' +
        esc(t) +
        '</button>'
      );
    }).join('');
    return (
      '<div class="gm-kalem-not-modal text-left" style="text-align:left">' +
      '<div class="gm-kalem-not-row" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px">' +
      servisBtns +
      '<button type="button" class="gm-kalem-not-chip gm-kalem-not-acil' +
      (p.acil ? ' is-on' : '') +
      '" data-acil="1" title="Acil"><i class="fa-solid fa-bolt"></i> Acil</button>' +
      '</div>' +
      '<label style="display:block;font-size:12px;font-weight:700;color:#475569;margin-bottom:4px">Ekstra not</label>' +
      '<input id="gm_kalem_not_free" type="text" class="swal2-input" style="margin:0;width:100%" placeholder="Örn: az pişmiş, soğansız…" value="' +
      esc(p.free) +
      '">' +
      '<p style="font-size:11px;color:#94a3b8;margin:8px 0 0">Servis / acil seçimleri fişte not olarak çıkar; ekstra notla birlikte yazılır.</p>' +
      '</div>'
    );
  }

  function bindKalemNotModal(popup, initial) {
    var stateNot = kalemNotParse(initial);
    function paint() {
      popup.querySelectorAll('[data-servis]').forEach(function (btn) {
        btn.classList.toggle('is-on', btn.getAttribute('data-servis') === stateNot.servis);
      });
      var acilBtn = popup.querySelector('[data-acil]');
      if (acilBtn) acilBtn.classList.toggle('is-on', !!stateNot.acil);
    }
    popup.querySelectorAll('[data-servis]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = btn.getAttribute('data-servis') || '';
        stateNot.servis = stateNot.servis === t ? '' : t;
        paint();
      });
    });
    var acilBtn = popup.querySelector('[data-acil]');
    if (acilBtn) {
      acilBtn.addEventListener('click', function () {
        stateNot.acil = !stateNot.acil;
        paint();
      });
    }
    return function read() {
      var freeEl = document.getElementById('gm_kalem_not_free');
      stateNot.free = freeEl ? String(freeEl.value || '').trim() : stateNot.free;
      return kalemNotCompose(stateNot);
    };
  }

  function siparisSekliSecHtml() {
    var html =
      '<div class="flex flex-col gap-2 mt-1 text-left" style="display:flex;flex-direction:column;gap:8px;margin-top:4px;text-align:left">' +
      '<button type="button" class="siparis-sekli-btn" data-mod="fiyat">' +
      '<i class="fa-solid fa-turkish-lira-sign"></i>' +
      '<div><strong>Fiyat giriniz</strong><span>Ürün miktarını fiyat ile oranlayın</span></div></button>' +
      '<button type="button" class="siparis-sekli-btn" data-mod="miktar">' +
      '<i class="fa-solid fa-hashtag"></i>' +
      '<div><strong>Miktar giriniz</strong><span>İstediğiniz miktarda ürün ekleyin</span></div></button>';
    if (canTekSeferlikFiyat()) {
      html +=
        '<button type="button" class="siparis-sekli-btn" data-mod="tek_fiyat">' +
        '<i class="fa-solid fa-tag"></i>' +
        '<div><strong>Tek seferlik fiyat</strong><span>Ürün fiyatını tek seferlik değiştirin</span></div></button>';
    }
    html += '</div>';
    return html;
  }

  function siparisSekliDegerAl(mod, urunAdi, birimFiyat) {
    var ayar = {
      fiyat: {
        title: 'Fiyat giriniz',
        text: 'Toplam tutarı girin; miktar birim fiyata göre hesaplanır.',
        label: 'Toplam tutar (₺)',
        placeholder: birimFiyat > 0 ? birimFiyat.toFixed(2) : '0.00',
      },
      miktar: {
        title: 'Miktar giriniz',
        text: 'Eklemek istediğiniz miktarı girin.',
        label: 'Miktar',
        placeholder: '1',
      },
      tek_fiyat: {
        title: 'Tek seferlik fiyat',
        text: 'Bu sipariş satırı için birim fiyatı girin.',
        label: 'Birim fiyat (₺)',
        placeholder: birimFiyat > 0 ? birimFiyat.toFixed(2) : '0.00',
      },
    }[mod];
    if (!ayar || !window.Swal) return Promise.resolve(null);
    return Swal.fire({
      title: ayar.title,
      html:
        '<p class="text-sm text-slate-500 mb-3" style="font-size:13px;color:#64748b;margin-bottom:12px">' +
        esc(ayar.text) +
        '</p><p class="text-xs font-bold text-slate-600 mb-1" style="font-size:12px;font-weight:700;color:#475569;margin-bottom:4px">' +
        esc(urunAdi || 'Ürün') +
        '</p><input id="siparis_sekli_deger" type="number" min="0.01" step="0.01" inputmode="decimal" class="swal2-input w-full" placeholder="' +
        esc(ayar.placeholder) +
        '">',
      showCancelButton: true,
      confirmButtonText: 'Ekle',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#1976d2',
      focusConfirm: false,
      preConfirm: function () {
        var el = document.getElementById('siparis_sekli_deger');
        var val = parseFloat(el && el.value ? el.value : '0');
        if (!isFinite(val) || val <= 0) {
          Swal.showValidationMessage('Geçerli bir değer girin.');
          return false;
        }
        return val;
      },
    }).then(function (result) {
      return result.isConfirmed && isFinite(result.value) ? result.value : null;
    });
  }

  function siparisSekliSec(id, kart) {
    if (!window.Swal) return;
    var urunAdi = kart ? ((kart.querySelector('.urun-kart-name') || {}).textContent || '').trim() : '';
    var birimFiyat = kart ? parseFloat(kart.getAttribute('data-fiyat') || '0') : 0;
    Swal.fire({
      title: 'Sipariş şeklini seçin',
      html: siparisSekliSecHtml(),
      width: 420,
      showConfirmButton: false,
      showCancelButton: true,
      cancelButtonText: 'Vazgeç',
      didOpen: function () {
        var popup = Swal.getPopup();
        if (!popup) return;
        popup.querySelectorAll('.siparis-sekli-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var mod = btn.getAttribute('data-mod');
            Swal.close();
            siparisSekliDegerAl(mod, urunAdi, birimFiyat).then(function (deger) {
              if (deger === null) return;
              addProduct(id, 'urun', kart, { ekle_modu: mod, girilen_deger: deger });
            });
          });
        });
      },
    });
  }

  function bindProductGrid(box) {
    if (!box) return;
    // renderProducts her seferinde innerHTML yeniler ama box üzerindeki
    // dinleyiciler kalır — tekrar bağlama = tek tıkta N ürün eklenir
    if (box.dataset.gmProductBound === '1') return;
    box.dataset.gmProductBound = '1';

    var longPressTimer = null;
    var longPressKart = null;
    var longPressHandled = false;
    var LONG_MS = 500;
    var lastAddAt = 0;
    var lastAddKey = '';

    function kartBulUrun(el) {
      return el && el.closest ? el.closest('.urun-kart[data-tip="urun"]') : null;
    }
    function kartBulAny(el) {
      return el && el.closest ? el.closest('.urun-kart') : null;
    }
    function longPressTemizle() {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
      if (longPressKart) longPressKart.classList.remove('long-press-armed');
      longPressKart = null;
    }
    function longPressBaslat(kart) {
      if (!kart || kart.getAttribute('data-disabled') === '1') return;
      longPressTemizle();
      longPressKart = kart;
      kart.classList.add('long-press-armed');
      longPressTimer = setTimeout(function () {
        longPressHandled = true;
        longPressTimer = null;
        kart.classList.remove('long-press-armed');
        kart.classList.add('long-press-fired');
        try {
          if (navigator.vibrate) navigator.vibrate(40);
        } catch (eV) {
          /* ignore */
        }
        var id = parseInt(kart.getAttribute('data-id'), 10);
        siparisSekliSec(id, kart);
        setTimeout(function () {
          kart.classList.remove('long-press-fired');
        }, 400);
      }, LONG_MS);
    }

    box.addEventListener('click', function (e) {
      var kart = kartBulAny(e.target);
      if (!kart || kart.getAttribute('data-disabled') === '1') return;
      if (longPressHandled) {
        longPressHandled = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      var tip = kart.getAttribute('data-tip') || 'urun';
      var id = Number(kart.getAttribute('data-id'));
      var key = tip + ':' + id;
      var now = Date.now();
      // Çift tık / touch+click çiftleme koruması
      if (key === lastAddKey && now - lastAddAt < 350) return;
      lastAddKey = key;
      lastAddAt = now;
      addProduct(id, tip, kart);
    });

    box.addEventListener(
      'touchstart',
      function (e) {
        var kart = kartBulUrun(e.target);
        if (!kart) return;
        longPressHandled = false;
        longPressBaslat(kart);
      },
      { passive: true }
    );
    box.addEventListener('touchmove', longPressTemizle, { passive: true });
    box.addEventListener('touchend', longPressTemizle, { passive: true });
    box.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      var kart = kartBulUrun(e.target);
      if (!kart) return;
      longPressHandled = false;
      longPressBaslat(kart);
    });
    box.addEventListener('mouseup', longPressTemizle);
    box.addEventListener('mouseleave', longPressTemizle);

    box.addEventListener('dragstart', function (e) {
      var kart = kartBulAny(e.target);
      if (!kart || kart.getAttribute('data-disabled') === '1') {
        e.preventDefault();
        return;
      }
      longPressTemizle();
      var id = kart.getAttribute('data-id') || '';
      var tip = kart.getAttribute('data-tip') || 'urun';
      if (!id) {
        e.preventDefault();
        return;
      }
      try {
        e.dataTransfer.setData('application/gazimenu-product', JSON.stringify({ id: id, tip: tip }));
        e.dataTransfer.setData('text/plain', id + '|' + tip);
        e.dataTransfer.effectAllowed = 'copy';
      } catch (eDt) {
        /* ignore */
      }
      kart.classList.add('is-dragging');
    });
    box.addEventListener('dragend', function (e) {
      var kart = kartBulAny(e.target);
      if (kart) kart.classList.remove('is-dragging');
      longPressTemizle();
    });
  }

  function selectedIds() {
    return Object.keys(state.selected).filter(function (id) {
      return state.selected[id];
    });
  }

  function selectAllOpenKalemler(el) {
    var kalemler = (state.adisyon && state.adisyon.kalemler) || [];
    kalemler.forEach(function (k) {
      if (!k || k.iade || String(k.durum) === 'odendi') return;
      if (String(k.ekstra_tip || 'normal') !== 'normal') return;
      if (kalemNetAdet(k) <= 0.0001) return;
      state.selected[String(k.id)] = true;
    });
    renderAdisyon(el || appRoot() || document);
  }

  function clearKalemSelection(el) {
    state.selected = {};
    renderAdisyon(el || appRoot() || document);
  }

  function syncSecimActionButtons(root) {
    var el = root && root.querySelector ? root : document;
    var n = selectedIds().length;
    var iadeBtn = el.querySelector('#gm-md-iade');
    if (iadeBtn) iadeBtn.classList.toggle('has-secim', n > 0);
    var ikramBtn = el.querySelector('#gm-md-ikram');
    if (ikramBtn) {
      ikramBtn.classList.toggle('has-secim', n > 0);
      ikramBtn.title =
        n > 0
          ? 'Seçili ' + n + ' ürüne ikram (%100)'
          : 'İkram — ürün seçiliyse sadece ona, değilse tüm masaya';
    }
  }

  function bindAdisyonHtml(el, box) {
    box.querySelectorAll('[onclick]').forEach(function (n) {
      var oc = String(n.getAttribute('onclick') || '');
      var m = oc.match(/urunSil\(\s*(\d+)/);
      if (m && n.classList.contains('adisyon-ekstra-sil')) {
        n.setAttribute('data-sil-id', m[1]);
      }
      m = oc.match(/odemeKalemHizli\(\s*(\d+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
      if (m && n.classList.contains('adisyon-kalem-btn--ode')) {
        n.setAttribute('data-ode-id', m[1]);
        n.setAttribute('data-ode-adet', m[2]);
        n.setAttribute('data-ode-tutar', m[3]);
      }
      m = oc.match(/odemeGeriAl\(\s*(\d+)/);
      if (m && n.classList.contains('adisyon-kalem-btn--ghost')) {
        n.setAttribute('data-geri-id', m[1]);
      }
      n.removeAttribute('onclick');
    });

    var longPressTimer = null;
    var longPressWrap = null;
    var longPressHandled = false;
    var LONG_MS = 480;

    function wrapBul(t) {
      return t && t.closest ? t.closest('.adisyon-kalem-wrap.adisyon-kalem-secilebilir') : null;
    }
    function longPressTemizle() {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
      if (longPressWrap) longPressWrap.classList.remove('long-press-armed');
      longPressWrap = null;
    }
    function longPressBaslat(wrap) {
      if (!wrap) return;
      longPressTemizle();
      longPressWrap = wrap;
      wrap.classList.add('long-press-armed');
      longPressTimer = setTimeout(function () {
        longPressHandled = true;
        longPressTimer = null;
        wrap.classList.remove('long-press-armed');
        wrap.classList.add('long-press-fired');
        try {
          if (navigator.vibrate) navigator.vibrate(35);
        } catch (eV) {
          /* ignore */
        }
        openKalemAksiyon(wrap);
        setTimeout(function () {
          wrap.classList.remove('long-press-fired');
        }, 400);
      }, LONG_MS);
    }

    // Yeniden bağlarken eski listener birikmesin — tek seferlik flag
    if (!box.dataset.gmAdisyonBound) {
      box.dataset.gmAdisyonBound = '1';
      box.addEventListener('click', function (e) {
        if (e.target.closest('button')) return;
        var wrap = wrapBul(e.target);
        if (!wrap || !box.contains(wrap)) return;
        if (longPressHandled) {
          longPressHandled = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        var sid = String(wrap.getAttribute('data-siparis-id') || '');
        if (!sid) return;
        wrap.classList.toggle('adisyon-secili');
        state.selected[sid] = wrap.classList.contains('adisyon-secili');
        state.lastKalemId = Number(sid) || 0;
        state.lastKalemAd =
          (wrap.getAttribute('data-ad') ||
            ((wrap.querySelector('.adisyon-kalem-ad') || {}).textContent || '').trim()) ||
          '';
        if (state.selectedDraftKey) {
          state.selectedDraftKey = '';
          renderDraft();
        }
        syncSecimActionButtons(el);
      });

      box.addEventListener(
        'touchstart',
        function (e) {
          if (e.target.closest('button')) return;
          var wrap = wrapBul(e.target);
          if (!wrap) return;
          longPressHandled = false;
          longPressBaslat(wrap);
        },
        { passive: true }
      );
      box.addEventListener('touchmove', longPressTemizle, { passive: true });
      box.addEventListener('touchend', longPressTemizle, { passive: true });
      box.addEventListener('mousedown', function (e) {
        if (e.button !== 0 || e.target.closest('button')) return;
        var wrap = wrapBul(e.target);
        if (!wrap) return;
        longPressHandled = false;
        longPressBaslat(wrap);
      });
      box.addEventListener('mouseup', longPressTemizle);
      box.addEventListener('mouseleave', longPressTemizle);
      box.addEventListener('contextmenu', function (e) {
        var wrap = wrapBul(e.target);
        if (!wrap || e.target.closest('button')) return;
        e.preventDefault();
        openKalemAksiyon(wrap);
      });
    }

    // Seçim durumunu senkronla
    box.querySelectorAll('.adisyon-kalem-secilebilir').forEach(function (wrap) {
      var sid = String(wrap.getAttribute('data-siparis-id') || '');
      wrap.classList.toggle('adisyon-secili', !!state.selected[sid]);
    });

    box.querySelectorAll('.adisyon-kalem-btn--ode').forEach(function (btn) {
      if (!accessCan('odeme')) {
        btn.classList.add('gm-access-hide');
        return;
      }
      if (btn.dataset.gmBound) return;
      btn.dataset.gmBound = '1';
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var wrap = btn.closest('[data-siparis-id]');
        var id = Number(btn.getAttribute('data-ode-id') || (wrap && wrap.getAttribute('data-siparis-id')) || 0);
        var adet = Number(
          btn.getAttribute('data-ode-adet') ||
            (wrap && (wrap.getAttribute('data-adet') || wrap.getAttribute('data-iade-kalan'))) ||
            1
        );
        var tutar = Number(btn.getAttribute('data-ode-tutar') || 0);
        if (!tutar && wrap) {
          var fiyat = Number(wrap.getAttribute('data-fiyat') || 0);
          tutar = fiyat * adet;
          var tutarEl = wrap.querySelector('.adisyon-kalem-tutar');
          if (tutarEl) {
            var t = String(tutarEl.textContent || '').replace(/[^\d,.-]/g, '');
            if (t.indexOf(',') >= 0) tutar = parseFloat(t.replace(/\./g, '').replace(',', '.')) || tutar;
            else tutar = parseFloat(t) || tutar;
          }
        }
        if (id) odemeKalem(id, adet, tutar);
      });
    });
    box.querySelectorAll('.adisyon-kalem-btn--ghost').forEach(function (btn) {
      if (btn.dataset.gmBound) return;
      btn.dataset.gmBound = '1';
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var wrap = btn.closest('[data-siparis-id]');
        var id = Number(btn.getAttribute('data-geri-id') || (wrap && wrap.getAttribute('data-siparis-id')) || 0);
        if (id) odemeGeriAl(id);
      });
    });
    box.querySelectorAll('.adisyon-ekstra-sil').forEach(function (btn) {
      if (btn.dataset.gmBound) return;
      btn.dataset.gmBound = '1';
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var id = btn.getAttribute('data-sil-id') || '';
        var tip = btn.getAttribute('data-ekstra-tip') || '';
        if (id) ekstraSil(id, tip);
      });
    });
  }

  function openKalemAksiyon(wrap) {
    if (!wrap || !window.Swal) return;
    var id = Number(wrap.getAttribute('data-siparis-id') || 0);
    if (!id) return;
    var ad =
      wrap.getAttribute('data-ad') ||
      ((wrap.querySelector('.adisyon-kalem-ad') || {}).textContent || '').trim() ||
      'Ürün';
    var adet = Number(wrap.getAttribute('data-adet') || wrap.getAttribute('data-iade-kalan') || 1) || 1;
    state.lastKalemId = id;
    state.lastKalemAd = ad;
    state.selected[String(id)] = true;
    wrap.classList.add('adisyon-secili');
    syncSecimActionButtons(document);

    Swal.fire({
      title: ad,
      html:
        '<p class="text-xs text-slate-500 mb-3" style="font-size:12px;color:#64748b;margin:0 0 12px">Adet: <b>' +
        esc(String(adet)) +
        '</b></p>' +
        '<div class="gm-kalem-aksiyon" style="display:flex;flex-direction:column;gap:8px;text-align:left">' +
        '<button type="button" class="siparis-sekli-btn" data-act="arti"><i class="fa-solid fa-plus"></i><div><strong>Adet artır</strong><span>+1 ekle</span></div></button>' +
        '<button type="button" class="siparis-sekli-btn" data-act="eksi"><i class="fa-solid fa-minus"></i><div><strong>Adet azalt</strong><span>1 azalt veya sil</span></div></button>' +
        '<button type="button" class="siparis-sekli-btn" data-act="not"><i class="fa-solid fa-note-sticky"></i><div><strong>Not yaz</strong><span>Kaleme not ekle</span></div></button>' +
        '<button type="button" class="siparis-sekli-btn" data-act="sil" style="border-color:#fecdd3"><i class="fa-solid fa-trash" style="color:#e11d48"></i><div><strong style="color:#e11d48">Tümünü sil</strong><span>Bu kalemi kaldır</span></div></button>' +
        '</div>',
      width: 420,
      showConfirmButton: false,
      showCancelButton: true,
      cancelButtonText: 'Kapat',
      didOpen: function () {
        var popup = Swal.getPopup();
        if (!popup) return;
        popup.querySelectorAll('[data-act]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var act = btn.getAttribute('data-act');
            Swal.close();
            if (act === 'arti') adetArtir(id);
            else if (act === 'eksi') urunSil(id, 'tek');
            else if (act === 'not') openKalemNot(id);
            else if (act === 'sil') urunSil(id, 'hepsi');
          });
        });
      },
    });
  }

  function cloneAdisyon(ad) {
    try {
      var c =
        typeof structuredClone === 'function'
          ? structuredClone(ad || { kalemler: [] })
          : JSON.parse(JSON.stringify(ad || { kalemler: [] }));
      try {
        delete c._gmFp;
      } catch (e0) {
        /* ignore */
      }
      return c;
    } catch (e) {
      try {
        return JSON.parse(JSON.stringify(ad || { kalemler: [] }));
      } catch (e2) {
        return { kalemler: [] };
      }
    }
  }

  function persistAdisyonLocal(ad) {
    state.adisyon = ad || emptyLocalAdisyon();
    try {
      delete state.adisyon._gmFp;
    } catch (eFp) {
      /* ignore */
    }
    try {
      api().saveAdisyonSnapshot(state.masaId, state.adisyon);
      api().syncBoardFromAdisyon(state.masaId, state.adisyon);
    } catch (e) {
      /* ignore */
    }
    try {
      state._adisyonFp = api().adisyonFingerprint(state.adisyon || {});
    } catch (eFp2) {
      state._adisyonFp = '';
    }
    renderAdisyon(appRoot());
  }

  function emptyLocalAdisyon() {
    return api().emptyAdisyonPayload
      ? api().emptyAdisyonPayload()
      : {
          kalemler: [],
          ara_toplam: '0.00',
          servis_ucreti: '0.00',
          genel_indirim: '0.00',
          kalan_tutar: '0.00',
          toplam: '0.00',
          odenen_tutar: '0.00',
          _from_offline: true,
        };
  }

  function responseOk(res) {
    if (!res) return false;
    if (res.durum === 'tamam' || res.ok === true) return true;
    // Sunucu kaydetti ama JSON bozuk / eski cevap — eklenen_adet varsa başarı say
    if (Number(res.eklenen_adet) > 0) return true;
    var raw = String(res.raw != null ? res.raw : '')
      .trim()
      .toLowerCase();
    return raw === 'ok' || raw.indexOf('tamam') >= 0;
  }

  /** Ayarlar > Mutfak yazdırma: local | agent */
  function kitchenPrintMode() {
    if (api().readKitchenPrintMode) return api().readKitchenPrintMode();
    var boot =
      (window.GM_DESKTOP_BOOTSTRAP && window.GM_DESKTOP_BOOTSTRAP.settings) ||
      window.GM_DESKTOP_SETTINGS ||
      {};
    var m = String(boot.kitchenPrintMode || 'local').toLowerCase();
    return m === 'agent' || m === 'ajan' || m === 'mutfak' ? 'agent' : 'local';
  }

  function prefersLocalKitchenPrint() {
    return kitchenPrintMode() !== 'agent';
  }

  function prefersAgentKitchenPrint() {
    return kitchenPrintMode() === 'agent';
  }

  /** Yerel değişikliği göster → ağı arka planda işle (UI beklemesin). */
  function backgroundSiparis(payload, opts) {
    opts = opts || {};
    payload = payload || {};
    if (api().ensureClientOpId) api().ensureClientOpId(payload);

    function queueOffline() {
      try {
        if (api().markPanelUnreachable) api().markPanelUnreachable();
      } catch (eM) {
        /* ignore */
      }
      try {
        return api()
          .enqueueMutation({ path: '/islem/siparis-islem.php', fields: payload })
          .then(function () {
            try {
              api().flushOutbox();
            } catch (eF2) {
              /* ignore */
            }
            if (opts.queuedToast !== false) {
              toast(opts.queuedMsg || 'Yerelde kaydedildi — internet gelince aktarılacak', 'info');
            }
            if (typeof opts.onQueued === 'function') opts.onQueued();
            return { durum: 'queued', offline: true };
          });
      } catch (eQ) {
        if (opts.rollback) persistAdisyonLocal(opts.rollback);
        toast(opts.failMsg || 'Bağlantı hatası', 'error');
        return Promise.resolve(null);
      }
    }

    // Gün içi: bağlantı yoksa hiç sunucuyu bekleme
    if ((api().isPanelLikelyOffline && api().isPanelLikelyOffline()) || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      return queueOffline();
    }

    return api()
      .postForm('/islem/siparis-islem.php', payload, { timeoutMs: 5000 })
      .then(function (res) {
        if (res && (res.durum === 'pin_iste' || res.durum === 'pin_hatali')) {
          if (typeof opts.onPin === 'function') {
            opts.onPin(res);
          } else if (opts.rollback) {
            // Varsayılan: optimistic'i geri al + PIN iste
            persistAdisyonLocal(opts.rollback);
            pinYanitIsle(res, {
              title: 'Yetki PIN',
              text: (res && res.mesaj) || 'İşlem için PIN giriniz',
              onConfirm: function (girilenPin) {
                payload.pin = girilenPin;
                backgroundSiparis(payload, opts);
              },
              onCancel: function () {
                if (typeof opts.onPinCancel === 'function') opts.onPinCancel();
              },
            });
          } else if (res.durum === 'pin_hatali') {
            toast((res && res.mesaj) || 'PIN hatalı.', 'error');
          }
          return res;
        }
        if (responseOk(res) || (res && res.siparis_id)) {
          if (opts.reload !== false) loadAdisyon(appRoot(), { silent: true });
          try {
            api().flushOutbox();
          } catch (eF) {
            /* ignore */
          }
          if (typeof opts.onOk === 'function') opts.onOk(res);
          return res;
        }
        // Yavaş / yarım cevap, bozulmuş HTML — iş kuralı değil: offline kuyruk
        if (api().looksLikeTransientNetworkFail && api().looksLikeTransientNetworkFail(res, null)) {
          return queueOffline();
        }
        if (typeof opts.onFail === 'function') opts.onFail(res);
        else if (opts.rollback) {
          persistAdisyonLocal(opts.rollback);
          toast((res && res.mesaj) || opts.failMsg || 'İşlem başarısız', 'error');
        }
        return res;
      })
      .catch(function (err) {
        return queueOffline();
      });
  }

  function localAdetArtir(siparisId) {
    var ad = cloneAdisyon(state.adisyon);
    var hit = false;
    (ad.kalemler || []).forEach(function (k) {
      if (Number(k.id) !== Number(siparisId)) return;
      if (String(k.durum) === 'odendi' || k.iade) return;
      k.adet = Math.round(((Number(k.adet) || 0) + 1) * 1000) / 1000;
      hit = true;
    });
    if (!hit) return null;
    ad._from_offline = true;
    return api().recomputeAdisyonTotals(ad);
  }

  function localAdetAzalt(siparisId, hepsi) {
    var ad = cloneAdisyon(state.adisyon);
    var next = [];
    var hit = false;
    (ad.kalemler || []).forEach(function (k) {
      if (Number(k.id) !== Number(siparisId)) {
        next.push(k);
        return;
      }
      if (String(k.durum) === 'odendi' || k.iade) {
        next.push(k);
        return;
      }
      hit = true;
      if (hepsi) return;
      var a = Math.round(((Number(k.adet) || 0) - 1) * 1000) / 1000;
      if (a > 0.0001) {
        k.adet = a;
        next.push(k);
      }
    });
    if (!hit) return null;
    ad.kalemler = next;
    ad._from_offline = true;
    return api().recomputeAdisyonTotals(ad);
  }

  function adetArtir(siparisId) {
    if (!siparisId) return;
    if (state._adetBusy) return;
    state._adetBusy = true;
    var rollback = cloneAdisyon(state.adisyon);
    var next = localAdetArtir(siparisId);
    if (!next) {
      state._adetBusy = false;
      return;
    }
    persistAdisyonLocal(next);
    var payload = { islem: 'guncelle', s_id: siparisId, masa_id: state.masaId };
    applyPersonelPayload(payload);
    function clearAdetBusy() {
      state._adetBusy = false;
    }
    function adetPinYanit(res) {
      persistAdisyonLocal(rollback);
      pinYanitIsle(res, {
        title: 'Yetki PIN',
        text: (res && res.mesaj) || 'Adet için PIN giriniz',
        onConfirm: function (girilenPin) {
          payload.pin = girilenPin;
          var next2 = localAdetArtir(siparisId);
          if (next2) persistAdisyonLocal(next2);
          backgroundSiparis(payload, {
            rollback: rollback,
            failMsg: 'Adet artırılamadı',
            onOk: clearAdetBusy,
            onFail: clearAdetBusy,
            onQueued: clearAdetBusy,
            onPinCancel: clearAdetBusy,
            onPin: adetPinYanit,
          });
        },
        onCancel: clearAdetBusy,
      });
    }
    backgroundSiparis(payload, {
      rollback: rollback,
      failMsg: 'Adet artırılamadı',
      queuedMsg: 'Adet yerelde arttı — internet gelince aktarılacak',
      onOk: clearAdetBusy,
      onFail: clearAdetBusy,
      onQueued: clearAdetBusy,
      onPinCancel: clearAdetBusy,
      onPin: adetPinYanit,
    });
  }

  function urunSil(siparisId, silmeTipi, pin, onaylandi) {
    if (!siparisId) return;
    silmeTipi = silmeTipi || 'tek';
    if (!onaylandi && !pin) {
      if (!window.Swal) return;
      Swal.fire({
        title: 'Emin misiniz?',
        text:
          silmeTipi === 'hepsi'
            ? 'Bu kalemin tamamını silmek istediğinize emin misiniz?'
            : 'Ürünü silmek veya adedi azaltmak istediğinize emin misiniz?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Evet, sil',
        cancelButtonText: 'Vazgeç',
        confirmButtonColor: '#e11d48',
      }).then(function (r) {
        if (r.isConfirmed) urunSil(siparisId, silmeTipi, '', true);
      });
      return;
    }

    var rollback = cloneAdisyon(state.adisyon);
    var next = localAdetAzalt(siparisId, silmeTipi === 'hepsi');
    if (next) {
      delete state.selected[String(siparisId)];
      persistAdisyonLocal(next);
      toast(silmeTipi === 'hepsi' ? 'Kalem silindi' : 'Adet güncellendi', 'success');
    }

    var payload = {
      islem: 'sil',
      s_id: siparisId,
      silme_tipi: silmeTipi,
      masa_id: state.masaId,
    };
    if (pin) payload.pin = pin;
    applyPersonelPayload(payload);
    backgroundSiparis(payload, {
      rollback: rollback,
      failMsg: 'Silinemedi',
      queuedMsg: 'Yerelde silindi — internet gelince aktarılacak',
      onPin: function (res) {
        persistAdisyonLocal(rollback);
        pinYanitIsle(res, {
          title: 'Yetki PIN',
          text: 'Silme için PIN giriniz',
          onConfirm: function (girilenPin) {
            urunSil(siparisId, silmeTipi, girilenPin, true);
          },
        });
      },
    });
  }

  function openKalemNot(siparisId) {
    if (!window.Swal) return;
    var sid = Number(siparisId || state.lastKalemId || 0);
    if (!sid) {
      toast('Not için adisyondan ürün seçin', 'info');
      return;
    }
    var mevcut = '';
    (state.adisyon && state.adisyon.kalemler ? state.adisyon.kalemler : []).forEach(function (k) {
      if (Number(k.id) === sid) {
        mevcut = String(k.kalem_notu || k.not || '');
      }
    });
    var readNot = null;
    Swal.fire({
      title: 'Kalem notu',
      html: kalemNotModalHtml(mevcut),
      showCancelButton: true,
      confirmButtonText: 'Kaydet',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#1976d2',
      didOpen: function () {
        var popup = Swal.getPopup();
        if (popup) readNot = bindKalemNotModal(popup, mevcut);
      },
      preConfirm: function () {
        return readNot ? readNot() : '';
      },
    }).then(function (r) {
      if (!r.isConfirmed) return;
      var notTxt = String(r.value || '').trim();
      if (!notTxt) {
        toast('Not veya servis/acil seçin', 'info');
        return;
      }
      var rollback = cloneAdisyon(state.adisyon);
      var ad = cloneAdisyon(state.adisyon);
      (ad.kalemler || []).forEach(function (k) {
        if (Number(k.id) === sid) {
          k.kalem_notu = notTxt;
          k.not = notTxt;
        }
      });
      ad._from_offline = true;
      persistAdisyonLocal(ad);
      toast('Not kaydedildi', 'success');
      var payload = {
        islem: 'kalem_notu_kaydet',
        siparis_id: sid,
        not: notTxt,
        masa_id: state.masaId,
      };
      var printedNotLocal = false;
      if (shouldUseYerelYazdir() && api().buildLocalMutfakJobsFromDraft) {
        var kalem = null;
        (ad.kalemler || []).forEach(function (k) {
          if (Number(k.id) === sid) kalem = k;
        });
        var notDraft = [
          {
            tip: kalem && kalem.nargile_id ? 'nargile' : 'urun',
            id: kalem ? Number(kalem.urun_id || kalem.nargile_id || kalem.id) || 0 : 0,
            ad: kalem
              ? String(kalem.urun_adi || kalem.ad || kalem.nargile_adi || 'Ürün')
              : 'Ürün',
            adet: kalem ? Number(kalem.net_adet != null ? kalem.net_adet : kalem.adet) || 1 : 1,
            fiyat: 0,
            kategori_id: kalem ? Number(kalem.kategori_id) || 0 : 0,
            varyasyon_ozet: kalem ? String(kalem.varyasyon_ozet || '') : '',
            not: notTxt,
          },
        ];
        var notJobs = api().buildLocalMutfakJobsFromDraft(notDraft, mutfakFisMeta({
          masa: (state.masaAdi || 'Masa #' + state.masaId) + ' — NOT EKLENDI',
        }));
        if (notJobs && notJobs.length) {
          printedNotLocal = true;
          printYerelJobs(notJobs, '').catch(function (e) {
            toast('Yazıcı: ' + String((e && e.message) || e || 'hata'), 'error');
          });
        }
      }
      if (shouldUseYerelYazdir()) payload.yerel_yazdir = 1;
      if (printedNotLocal) payload.yerel_basildi = 1;
      applyPersonelPayload(payload);
      backgroundSiparis(payload, {
        reload: false,
        rollback: rollback,
        queuedToast: true,
        queuedMsg: 'Not yerelde kaydedildi — internet gelince aktarılacak',
        failMsg: 'Not kaydedilemedi',
        onOk: function (res) {
          if (!printedNotLocal) {
            printYerelJobsFromResponse(res, res && res.mutfak_mesaj).catch(function (e) {
              if (shouldUseYerelYazdir()) {
                toast('Yazıcı: ' + String((e && e.message) || e || 'hata'), 'error');
              }
            });
          }
          if (prefersAgentKitchenPrint() && res && res.kuyruk_ids && res.kuyruk_ids.length) {
            toast(res.mutfak_mesaj || 'Not mutfağa iletildi', 'success');
          }
        },
      });
    });
  }

  function iadeKartHtml(k) {
    var hamAdet = Number(k.adet) || 0;
    var adet = kalemNetAdet(k);
    if (adet <= 0.0001) adet = hamAdet || Number(k.iade_adet) || 1;
    var adetStr = String(Math.round(adet * 1000) / 1000);
    var sebep = iadeSebepEtiket(k);
    var meta = kalemMetaHtml(k, kalemIsPending(k));
    return (
      '<div class="adisyon-iade" data-siparis-id="' +
      esc(String(k.id || '')) +
      '">' +
      '<div class="adisyon-iade-row">' +
      '<div class="adisyon-iade-main">' +
      '<span class="adisyon-iade-badge">İade</span>' +
      '<span class="adisyon-kalem-ad adisyon-kalem-ad--iade">' +
      esc(k.urun_adi || 'Ürün') +
      '</span>' +
      (sebep ? '<span class="adisyon-iade-sebep">' + esc(sebep) + '</span>' : '') +
      '</div>' +
      '<span class="adisyon-iade-adet">' +
      esc(adetStr) +
      '</span>' +
      '</div>' +
      (meta ? '<div class="adisyon-iade-meta">' + meta + '</div>' : '') +
      '</div>'
    );
  }

  function kalemKartHtml(k) {
    var sid = String(k.id);
    var odendiMi = String(k.durum) === 'odendi';
    var hamAdet = Number(k.adet) || 0;
    var adet = kalemNetAdet(k);
    var iadeAdet = Number(k.iade_adet) || 0;
    var fullyIade = !odendiMi && adet <= 0.0001 && iadeAdet > 0.0001;
    if (!odendiMi && adet <= 0.0001 && iadeAdet <= 0.0001) {
      return '';
    }
    var gosterAdet = fullyIade ? iadeAdet || hamAdet : adet;
    var fiyat = Number(k.fiyat) || 0;
    var indirim = Number(k.indirim_tutar) || 0;
    if (hamAdet > 0 && adet < hamAdet && indirim > 0) {
      indirim = Math.round(indirim * (adet / hamAdet) * 100) / 100;
    }
    var satirNet = fullyIade ? 0 : Math.max(0, fiyat * adet - indirim);
    var sel = !!state.selected[sid];
    var pending = kalemIsPending(k);
    var adetStr = String(gosterAdet);
    if (Math.abs(gosterAdet - Math.round(gosterAdet)) > 0.0001) {
      adetStr = String(Math.round(gosterAdet * 1000) / 1000);
    }
    var qtyLine = esc(adetStr) + ' × ' + fmtTl(fiyat) + ' ₺';
    var isHediye =
      k.hediye === true ||
      k.hediye === 1 ||
      k.hediye === '1' ||
      String(k.kupon_kod || '')
        .toUpperCase()
        .indexOf('HEDIYE') >= 0 ||
      String(k.kupon_kod || '')
        .toUpperCase()
        .indexOf('HEDİYE') >= 0;
    if (isHediye && !odendiMi && !fullyIade) {
      satirNet = 0;
    }
    var tutarHtml = isHediye
      ? '<span class="adisyon-kalem-tutar adisyon-kalem-tutar--hediye">Hediye</span>'
      : '<span class="adisyon-kalem-tutar' +
        (fullyIade ? ' adisyon-kalem-tutar--iade' : '') +
        '">' +
        fmtTl(satirNet) +
        ' ₺</span>';
    var durumHtml = '';
    if (fullyIade) {
      durumHtml = '<span class="adisyon-kalem-badge adisyon-kalem-badge--iade">İade</span>';
    } else if (odendiMi) {
      durumHtml = '<span class="adisyon-kalem-badge adisyon-kalem-badge--odendi">Ödendi</span>';
    } else {
      var md = String(k.mutfak_durum || '').toLowerCase();
      if (md === 'gonderildi') {
        durumHtml = '<span class="adisyon-kalem-badge adisyon-kalem-badge--gonderildi">Gönderildi</span>';
      } else if (md === 'hazirlaniyor') {
        durumHtml = '<span class="adisyon-kalem-badge adisyon-kalem-badge--hazirlaniyor">Hazırlanıyor</span>';
      }
    }
    var actionHtml = '';
    if (fullyIade) {
      actionHtml = '';
    } else if (odendiMi) {
      var geriLeader = k.odeme_geri_leader == null ? true : !!k.odeme_geri_leader;
      var geriAdet = Number(k.odeme_geri_adet) || 1;
      if (geriLeader) {
        var geriLbl = geriAdet > 1 ? 'Ödemeyi geri al (' + geriAdet + ')' : 'Geri al';
        actionHtml =
          '<button type="button" class="adisyon-kalem-btn adisyon-kalem-btn--ghost" data-geri-id="' +
          esc(sid) +
          '">' +
          esc(geriLbl) +
          '</button>';
      } else if (geriAdet > 1) {
        actionHtml =
          '<span class="adisyon-kalem-chip adisyon-kalem-chip--emerald" style="font-size:10px;font-weight:800">Aynı ödeme</span>';
      }
    } else if (!pending && Number(sid) > 0 && !isHediye) {
      actionHtml =
        '<button type="button" class="adisyon-kalem-btn adisyon-kalem-btn--ode" data-ode-id="' +
        esc(sid) +
        '" data-ode-adet="' +
        esc(adet) +
        '" data-ode-tutar="' +
        esc(satirNet.toFixed(2)) +
        '">Öde</button>';
    }
    var chips = '';
    if (k.kaynak_masa_adi) {
      chips +=
        '<span class="adisyon-kalem-chip adisyon-kalem-chip--violet">' +
        esc(k.kaynak_masa_adi) +
        '</span>';
    }
    if (isHediye) {
      chips += '<span class="adisyon-kalem-chip adisyon-kalem-chip--pink">Hediye</span>';
    }
    if (iadeAdet > 0.0001) {
      var sebep = iadeSebepEtiket(k);
      chips +=
        '<span class="adisyon-kalem-chip adisyon-kalem-chip--rose">İade ' +
        esc(String(Math.round(iadeAdet * 1000) / 1000)) +
        (sebep ? ' · ' + esc(sebep) : '') +
        '</span>';
    }
    if (!fullyIade && indirim > 0.009) {
      chips +=
        '<span class="adisyon-kalem-chip adisyon-kalem-chip--rose">İndirim −' +
        fmtTl(indirim) +
        ' ₺</span>';
    }
    if (pending) {
      chips += '<span class="adisyon-kalem-chip adisyon-kalem-chip--violet">Sıraya alındı</span>';
    }
    var mfAd = String(k.mutfak_personel_isim || '').trim();
    var mfDurum = String(k.mutfak_durum || '').toLowerCase();
    if (!fullyIade && !odendiMi && mfAd && (mfDurum === 'gonderildi' || mfDurum === 'hazirlaniyor')) {
      chips +=
        '<span class="adisyon-kalem-chip ' +
        (mfDurum === 'gonderildi' ? 'adisyon-kalem-chip--emerald' : 'adisyon-kalem-chip--amber') +
        '"><i class="fa-solid fa-kitchen-set"></i> ' +
        esc(mfAd) +
        (mfDurum === 'gonderildi' ? ' gönderdi' : ' hazırlıyor') +
        '</span>';
    }
    var extraParts = '';
    if (k.varyasyon_ozet) {
      extraParts += '<span class="adisyon-kalem-varyasyon">' + esc(k.varyasyon_ozet) + '</span>';
    }
    if (k.kalem_notu || k.not) {
      extraParts += '<span class="adisyon-kalem-not">' + esc(k.kalem_notu || k.not) + '</span>';
    }
    var extraHtml = '';
    if (extraParts || chips) {
      extraHtml = '<div class="adisyon-kalem-extra">';
      if (extraParts) extraHtml += '<div class="adisyon-kalem-extra-text">' + extraParts + '</div>';
      if (chips) extraHtml += '<div class="adisyon-kalem-chips">' + chips + '</div>';
      extraHtml += '</div>';
    }
    var metaHtml = kalemMetaHtml(k, pending);
    var iadeKalan = fullyIade ? 0 : adet;
    var secilebilir = !odendiMi && !fullyIade && iadeKalan > 0.0001;

    return (
      '<div class="adisyon-kalem-wrap w-full' +
      (secilebilir ? ' adisyon-kalem-secilebilir' : '') +
      (sel && secilebilir ? ' adisyon-secili' : '') +
      (fullyIade ? ' is-iade' : '') +
      '" data-siparis-id="' +
      esc(sid) +
      '" data-ad="' +
      esc(k.urun_adi) +
      '" data-adet="' +
      esc(adet) +
      '" data-iade-kalan="' +
      esc(iadeKalan) +
      '" data-fiyat="' +
      esc(fiyat) +
      '"><div class="adisyon-kalem' +
      (odendiMi ? ' is-odendi' : '') +
      (fullyIade ? ' is-iade' : '') +
      '"><div class="adisyon-kalem-row"><div class="adisyon-kalem-body"><div class="adisyon-kalem-head"><span class="adisyon-kalem-ad">' +
      esc(k.urun_adi || 'Ürün') +
      '</span>' +
      durumHtml +
      '</div><div class="adisyon-kalem-qty"><i class="fa-solid fa-basket-shopping" aria-hidden="true"></i><span>' +
      qtyLine +
      '</span></div>' +
      metaHtml +
      '</div><div class="adisyon-kalem-side">' +
      tutarHtml +
      actionHtml +
      '</div></div>' +
      extraHtml +
      '</div></div>'
    );
  }

  function ekstraKartHtml(k) {
    var tip = String(k.ekstra_tip || '');
    if (tip !== 'servis' && tip !== 'indirim' && tip !== 'bahsis') return '';
    if (k.iade || String(k.durum) === 'odendi') return '';
    var tutar = Math.abs(Number(k.fiyat) || Number(k.indirim_tutar) || 0);
    if (tutar <= 0.009) return '';
    var sid = String(k.id || '');
    var label = tip === 'servis' ? 'Servis' : tip === 'bahsis' ? 'Bahşiş' : String(k.urun_adi || 'İndirim');
    var eksi = tip === 'indirim';
    return (
      '<div class="adisyon-ekstra" data-siparis-id="' +
      esc(sid) +
      '" data-ekstra-tip="' +
      esc(tip) +
      '">' +
      '<span class="adisyon-ekstra-label">' +
      esc(label) +
      '</span>' +
      '<span class="adisyon-ekstra-tutar ' +
      (eksi ? 'adisyon-ekstra-tutar--eksi' : 'adisyon-ekstra-tutar--arti') +
      '">' +
      (eksi ? '−' : '+') +
      fmtTl(tutar) +
      ' ₺</span>' +
      '<button type="button" class="adisyon-ekstra-sil" data-sil-id="' +
      esc(sid) +
      '" data-ekstra-tip="' +
      esc(tip) +
      '" title="Kaldır"><i class="fa-solid fa-xmark"></i></button>' +
      '</div>'
    );
  }

  function ekstraSil(siparisId, tipHint) {
    var sid = String(siparisId || '');
    if (!sid) return;
    var rollback = cloneAdisyon(state.adisyon);
    var tipKey = tipHint || '';
    var ad = cloneAdisyon(state.adisyon);
    ad.kalemler = (ad.kalemler || []).filter(function (k) {
      if (String(k.id) !== sid) return true;
      tipKey = String(k.ekstra_tip || tipKey || '');
      return false;
    });
    ad = api().recomputeAdisyonTotals(ad);
    ad._from_offline = true;
    persistAdisyonLocal(ad);
    toast(
      tipKey === 'servis' ? 'Servis kaldırıldı' : tipKey === 'bahsis' ? 'Bahşiş kaldırıldı' : 'İndirim kaldırıldı',
      'success'
    );
    if (sid.indexOf('local_ekstra_') === 0) {
      // Henüz sunucu id'si yok — tip'i sıfırlayarak temizle
      if (tipKey === 'servis' || tipKey === 'indirim' || tipKey === 'bahsis') {
        var payload0 = {
          islem: 'masa_ekstra',
          tip: tipKey,
          tutar: 0,
          birim: 'TL',
          masa_id: state.masaId,
        };
        applyPersonelPayload(payload0);
        backgroundSiparis(payload0, {
          rollback: rollback,
          queuedToast: true,
          queuedMsg: 'Kaldırma yerelde — internet gelince aktarılacak',
          failMsg: 'Kaldırılamadı',
        });
      }
      return;
    }
    urunSil(Number(sid) || sid, 'hepsi', '', true);
  }

  function renderAdisyon(el) {
    var box = el.querySelector('#adisyon-listesi');
    if (!box) return;
    var ad = state.adisyon || {};
    var durum = el.querySelector('#masa-durum');
    var kalan = Number(ad.kalan_tutar != null ? ad.kalan_tutar : ad.toplam) || 0;
    var openCount = (ad.kalemler || []).filter(function (k) {
      if (k.iade || String(k.durum) === 'odendi' || String(k.ekstra_tip || 'normal') !== 'normal') {
        return false;
      }
      return kalemNetAdet(k) > 0.0001;
    }).length;
    var odenenNHeader = Number(ad.odenen_tutar) || 0;
    var paidCount = (ad.kalemler || []).filter(function (k) {
      return k && !k.iade && String(k.durum) === 'odendi' && String(k.ekstra_tip || 'normal') === 'normal';
    }).length;
    if (durum) {
      var dolu = openCount > 0 || kalan > 0.009 || paidCount > 0 || odenenNHeader > 0.009;
      durum.textContent = dolu ? 'DOLU' : 'BOŞ';
      durum.className = 'header-status ' + (dolu ? 'text-rose-500' : 'text-emerald-500');
    }
    syncSecimActionButtons(el);

    var useKalemler = Array.isArray(ad.kalemler) && ad.kalemler.length > 0;
    if (useKalemler) {
      var kalemler = ad.kalemler;
      var open = [];
      var odendi = [];
      var ekstralar = [];
      var iadeler = [];
      var iadeSebepByKey = {};
      kalemler.forEach(function (k) {
        if (!k || !k.iade) return;
        var key = String(k.urun_id || 0) + ':' + String(k.nargile_id || 0);
        var et = iadeSebepEtiket(k);
        if (et) iadeSebepByKey[key] = et;
        if (k.urun_adi) iadeSebepByKey['ad:' + String(k.urun_adi)] = et;
      });
      kalemler.forEach(function (k) {
        if (k.iade || String(k.ekstra_tip || '') === 'iade') {
          iadeler.push(k);
          return;
        }
        var ekstra = String(k.ekstra_tip || 'normal');
        if (ekstra === 'servis' || ekstra === 'indirim' || ekstra === 'bahsis') {
          if (String(k.durum) !== 'odendi') ekstralar.push(k);
          return;
        }
        var net = kalemNetAdet(k);
        var iadeAdet = Number(k.iade_adet) || 0;
        if (iadeAdet > 0.0001 && !k.iade_sebep) {
          var key = String(k.urun_id || 0) + ':' + String(k.nargile_id || 0);
          k.iade_sebep = iadeSebepByKey[key] || iadeSebepByKey['ad:' + String(k.urun_adi || '')] || '';
        }
        if (String(k.durum) === 'odendi') odendi.push(k);
        else if (net > 0.0001 || iadeAdet > 0.0001) open.push(k);
        else if ((Number(k.adet) || 0) > 0.0001) odendi.push(k);
      });
      var gosterIade = iadeler.filter(function (row) {
        var uid = Number(row.urun_id) || 0;
        var nid = Number(row.nargile_id) || 0;
        var adAd = String(row.urun_adi || '');
        return !open.some(function (o) {
          if (!(Number(o.iade_adet) > 0.0001)) return false;
          if (uid && Number(o.urun_id) === uid) return true;
          if (nid && Number(o.nargile_id) === nid) return true;
          return !uid && !nid && String(o.urun_adi || '') === adAd;
        });
      });
      if (!open.length && !odendi.length && !ekstralar.length && !gosterIade.length) {
        box.innerHTML = '<div class="adisyon-empty">Hesap boş</div>';
      } else {
        box.innerHTML =
          open.map(kalemKartHtml).join('') +
          gosterIade.map(iadeKartHtml).join('') +
          ekstralar.map(ekstraKartHtml).join('') +
          (odendi.length
            ? '<div class="adisyon-odenen-ayirici" style="margin:12px 0 8px;font-size:11px;font-weight:800;color:#059669;text-transform:uppercase;letter-spacing:.04em">Ödenen</div>' +
              odendi.map(kalemKartHtml).join('')
            : '');
        bindAdisyonHtml(el, box);
      }
    } else {
      box.innerHTML = '<div class="adisyon-empty">Hesap boş</div>';
    }

    var ara = el.querySelector('#ara-toplam');
    var srv = el.querySelector('#servis-ucreti');
    var bhs = el.querySelector('#bahsis-ucreti');
    var ind = el.querySelector('#genel-indirim');
    var odenen = el.querySelector('#odenen-toplam');
    var kalanEl = el.querySelector('#kalan-toplam');
    var toplamEl = el.querySelector('#genel-toplam');
    var araN = Number(ad.ara_toplam) || 0;
    var srvN = Number(ad.servis_ucreti) || 0;
    var bhsN = Number(ad.bahsis_ucreti) || 0;
    var indN = Number(ad.genel_indirim) || 0;
    var odenenN = Number(ad.odenen_tutar) || 0;
    var kalanN = Number(ad.kalan_tutar != null ? ad.kalan_tutar : ad.toplam) || 0;
    var acikN = Number(ad.acik_toplam != null ? ad.acik_toplam : araN + srvN + bhsN - indN) || 0;
    if (ara) ara.textContent = fmtTl(araN) + ' ₺';
    if (srv) srv.textContent = fmtTl(srvN) + ' ₺';
    if (bhs) bhs.textContent = fmtTl(bhsN) + ' ₺';
    if (ind) ind.textContent = fmtTl(indN) + ' ₺';
    if (odenen) odenen.textContent = fmtTl(odenenN) + ' ₺';
    if (kalanEl) kalanEl.textContent = fmtTl(kalanN) + ' ₺';
    if (toplamEl) toplamEl.textContent = fmtTl(kalanN > 0.009 ? kalanN : acikN) + ' ₺';
    updatePuanOdenen(ad);
    renderSonIslem(el, ad);
    renderZamanliFis(el, ad);

    var payActions = el.querySelector('#cart-pay-actions');
    var kapatBtn = el.querySelector('#btn-hesap-kapat');
    if (kalanN <= 0.009 && (openCount > 0 || odenenN > 0.009 || acikN <= 0.009)) {
      if (payActions) payActions.classList.add('hidden');
      if (kapatBtn) kapatBtn.classList.remove('hidden');
    } else {
      if (payActions) payActions.classList.remove('hidden');
      if (kapatBtn) kapatBtn.classList.add('hidden');
    }
    applyMasaDetayAccess(el);
    syncMusteriEkran();
  }

  function catalogStructureFingerprint(boot) {
    var parts = [];
    (Array.isArray(boot && boot.urunler) ? boot.urunler : []).forEach(function (u) {
      if (u) parts.push('u' + u.id);
    });
    (Array.isArray(boot && boot.nargileler) ? boot.nargileler : []).forEach(function (n) {
      if (n) parts.push('n' + n.id);
    });
    return parts.join('|');
  }

  function catalogStockFingerprint(boot) {
    var list = Array.isArray(boot && boot.urunler) ? boot.urunler : [];
    var parts = [];
    list.forEach(function (u) {
      if (!u) return;
      parts.push(
        String(u.id) +
          ':' +
          String(u.stokta_mi == null ? 1 : u.stokta_mi) +
          ':' +
          String(u.stok == null ? '' : u.stok) +
          ':' +
          String(u.fiyat == null ? '' : u.fiyat)
      );
    });
    var nar = Array.isArray(boot && boot.nargileler) ? boot.nargileler : [];
    nar.forEach(function (n) {
      if (!n) return;
      parts.push('n' + String(n.id) + ':' + String(n.stokta_mi == null ? 1 : n.stokta_mi));
    });
    return parts.join('|');
  }

  function bootAvansFlagRaw(boot) {
    if (!boot || typeof boot !== 'object') return undefined;
    var okc = boot.okc && typeof boot.okc === 'object' ? boot.okc : {};
    var cands = [
      boot.okc_avans_odeme_aktif,
      boot.avans_odeme_aktif,
      okc.avans_odeme_aktif,
      okc.okc_avans_odeme_aktif,
    ];
    for (var i = 0; i < cands.length; i++) {
      var v = cands[i];
      if (v === true || v === 1 || v === '1') return true;
      if (v === false || v === 0 || v === '0') return false;
    }
    return undefined;
  }

  function bootOkcAvansAktif(boot) {
    var flag = bootAvansFlagRaw(boot);
    if (flag === true) return true;
    if (flag === false) return false;
    var marka = String((boot && boot.okc_marka) || window.GM_OKC_MARKA || '').toLowerCase();
    return marka === 'pavo';
  }

  function applyCatalogBoot(el, boot) {
    if (state.destroyed || !boot || !boot.ok) return false;
    var structFp = catalogStructureFingerprint(boot);
    var stockFp = catalogStockFingerprint(boot);
    var sameStruct = structFp === state._catalogStructFp;
    var sameStock = stockFp === state._catalogFp;
    if (boot.csrf) api().setCsrf(boot.csrf);
    state.slug = boot.isletme_subdomain_slug || 'default';
    state.urunler = Array.isArray(boot.urunler) ? boot.urunler : [];
    state.nargileler = Array.isArray(boot.nargileler) ? boot.nargileler : [];
    state.kategoriler = Array.isArray(boot.urun_kategorileri) ? boot.urun_kategorileri : [];
    state.varyasyonIds = Array.isArray(boot.urun_varyasyon_urun_ids)
      ? boot.urun_varyasyon_urun_ids.map(Number)
      : [];
    state.varyasyonGruplari = boot.urun_varyasyon_gruplari || {};
    state.personelId = Number(boot.kullanici_id || boot.personel_id) || 0;
    state.personelAd = String(boot.kullanici_adi || '') || 'Personel';
    state.kullaniciRol = String(boot.kullanici_rol || boot.rol || '');
    if (window.GmAccess && typeof window.GmAccess.applyMeta === 'function') {
      window.GmAccess.applyMeta(boot);
      applyMasaDetayAccess(el);
    }
    state.personeller = Array.isArray(boot.personeller) ? boot.personeller : [];
    if (Array.isArray(boot.odeme_yontemleri) && boot.odeme_yontemleri.length) {
      state.odemeYontemleri = boot.odeme_yontemleri;
    }
    state.odemeParcaliAktif = !!boot.odeme_parcali_aktif;
    state.okcAvansOdemeAktif = bootOkcAvansAktif(boot);
    if (boot.self_servis_masa_id != null) {
      window.GM_SELF_SERVIS_MASA_ID = Number(boot.self_servis_masa_id) || 0;
    }
    if (boot.self_servis_isim_aktif != null) {
      window.GM_SELF_SERVIS_ISIM_AKTIF = !!boot.self_servis_isim_aktif;
    }
    if (boot.self_servis_sira_aktif != null) {
      window.GM_SELF_SERVIS_SIRA_AKTIF = !!boot.self_servis_sira_aktif;
    }
    if (boot.okc_connection_type != null) {
      window.GM_OKC_CONNECTION_TYPE = String(boot.okc_connection_type || '');
    }
    if (boot.okc_marka != null) {
      window.GM_OKC_MARKA = String(boot.okc_marka || '').toLowerCase();
      window.GM_OKC_BRAND = window.GM_OKC_MARKA;
    }
    // Yerel yaml: açık Cloud ise panel WIRE etiketini ezme — ama yaml WIRE ise Cloud'a zorlama
    try {
      if (window.GmHost && typeof window.GmHost.getOkcCihaz === 'function') {
        window.GmHost.getOkcCihaz({ localOnly: true })
          .then(function (r) {
            var c = r && r.cihaz ? r.cihaz : null;
            if (!c) return;
            if (c.marka || c.brand) {
              window.GM_OKC_MARKA = String(c.marka || c.brand || '')
                .toLowerCase()
                .trim();
              window.GM_OKC_BRAND = window.GM_OKC_MARKA;
            }
            var ct = String(c.connection_type || c.baglanti_tipi || '')
              .toUpperCase()
              .replace(/[-\s]/g, '_');
            var yamlWire =
              (ct.indexOf('WIRE') >= 0 ||
                ct.indexOf('HUB') >= 0 ||
                ct.indexOf('USB') >= 0 ||
                ct.indexOf('KABLOLU') >= 0 ||
                (ct.indexOf('KABLO') >= 0 && ct.indexOf('KABLOSUZ') < 0)) &&
              ct.indexOf('KABLOSUZ') < 0;
            if (yamlWire) {
              window.GM_OKC_CONNECTION_TYPE = ct.indexOf('WIRE') >= 0 ? ct : 'WIRE';
              return;
            }
            var hasCloudCred =
              !!(c.client_id || c.cloud_client_id) &&
              !!(c.client_secret_set || c.client_secret || c.cloud_client_secret);
            if (
              ct.indexOf('TOKEN_CLOUD') >= 0 ||
              ct.indexOf('TOKEN_API') >= 0 ||
              ct.indexOf('KABLOSUZ') >= 0 ||
              (ct.indexOf('CLOUD') >= 0 && ct.indexOf('UNICLOUD') < 0) ||
              hasCloudCred
            ) {
              window.GM_OKC_CONNECTION_TYPE = ct.indexOf('TOKEN') >= 0 ? ct : 'TOKEN_CLOUD';
            }
          })
          .catch(function () {});
      }
    } catch (_) {
      /* ignore */
    }
    var masa = (boot.masalar || []).find(function (m) {
      return Number(m.id) === Number(state.masaId);
    });
    if (masa) {
      state.masaAdi = masa.masa_adi || '';
      state.masaKat = masa.kat_adi || '';
      state.masaRezerve = !!(masa.rezerve || masa.is_rezerve || String(masa.durum || '') === 'rezerve');
      var title = el.querySelector('#gm-md-masa-adi');
      var kat = el.querySelector('#gm-md-masa-kat');
      if (title) title.textContent = state.masaAdi || 'Masa #' + state.masaId;
      if (kat) {
        kat.textContent = state.masaKat || '';
        kat.style.display = state.masaKat ? '' : 'none';
      }
    }
    state._catalogFp = stockFp;
    state._catalogStructFp = structFp;
    if (sameStruct && sameStock) {
      return false;
    }
    renderPersonelRow(el);
    if (!sameStruct) {
      renderKats(el);
      renderProducts(el);
      return true;
    }
    // Aynı ürün listesi — stok/fiyatı yerinde güncelle (img'leri koru)
    var grid = el.querySelector('#urun-grid');
    if (grid && grid.querySelector('.urun-kart')) {
      patchProductCardStock(el);
    } else {
      renderKats(el);
      renderProducts(el);
    }
    return true;
  }

  function loadCatalog(el, opts) {
    opts = opts || {};
    // Disk/bellek önce; force yalnızca görünürlük / manuel yenilemede
    var force = !!opts.force;
    return api()
      .fetchBootstrap({ force: force, allowStale: !force })
      .then(function (boot) {
        if (state.destroyed) return boot;
        applyCatalogBoot(el, boot);
        return boot;
      });
  }

  function loadAdisyon(el, opts) {
    opts = opts || {};
    var silent = !!opts.silent;
    var remoteOnly = !!opts.remoteOnly;
    function applyAdisyon(data, meta) {
      if (state.destroyed) return;
      var fp = '';
      try {
        fp = api().adisyonFingerprint(data || {});
      } catch (eFp) {
        fp = '';
      }
      var sameFp = !!(fp && fp === state._adisyonFp);
      state.adisyon = data || {};
      var alive = {};
      (data.kalemler || []).forEach(function (k) {
        if (state.selected[String(k.id)]) alive[String(k.id)] = true;
      });
      state.selected = alive;
      if (!sameFp) {
        renderAdisyon(el);
        state._adisyonFp = fp;
      }
      try {
        warmYazdirCache();
      } catch (eW) {
        /* ignore */
      }
      try {
        if (!sameFp) handleEtkinlikFromListele(data || {});
      } catch (eEt) {
        /* ignore */
      }
      if (!silent && meta && meta.offline) {
        toast(meta.toast || 'Çevrimdışı adisyon — klasörden yüklendi', 'info');
      }
    }

    var localFp = '';
    var hadLocal = false;
    var seq = (state._adisyonLoadSeq = (state._adisyonLoadSeq || 0) + 1);

    // Outbox'ta bu masa için bekleyen mutasyon varken sunucu eski adisyonu ezmesin
    function shouldKeepOptimisticLocal(remote) {
      try {
        if (!(api().hasPendingOutboxForMasa && api().hasPendingOutboxForMasa(state.masaId))) {
          return false;
        }
      } catch (ePend) {
        return false;
      }
      var local = state.adisyon || {};
      if (!local || !local._from_offline) return false;
      var remoteFp = api().adisyonFingerprint(remote || {});
      var localFp = api().adisyonFingerprint(local);
      return !!(localFp && remoteFp && localFp !== remoteFp);
    }

    // Canlı yenileme: eski cache ile üzerine yazma — sadece ağ
    if (remoteOnly) {
      return api()
        .postForm('/islem/siparis-islem.php', { islem: 'listele', masa_id: state.masaId })
        .then(function (data) {
          if (state.destroyed || seq !== state._adisyonLoadSeq) return;
          var remote = data || {};
          if (shouldKeepOptimisticLocal(remote)) {
            return;
          }
          var remoteFp = api().adisyonFingerprint(remote);
          var curFp = api().adisyonFingerprint(state.adisyon || {});
          api().saveAdisyonSnapshot(state.masaId, remote);
          try {
            api().syncBoardFromAdisyon(state.masaId, remote);
          } catch (eSb) {
            /* ignore */
          }
          if (remoteFp !== curFp) {
            applyAdisyon(remote, null);
          } else {
            state.adisyon = remote;
            try {
              handleEtkinlikFromListele(remote);
            } catch (eEt2) {
              /* ignore */
            }
          }
        })
        .catch(function () {
          /* sessiz — bir sonraki tick dener */
        });
    }

    // Yerel + ağ paralel: UI anında boyansın, internet arka planda güncellesin
    var paintLocal = api()
      .resolveOfflineAdisyon(state.masaId)
      .then(function (off) {
        if (state.destroyed || seq !== state._adisyonLoadSeq) return null;
        if (off && off.ok && off.listele) {
          hadLocal = true;
          localFp = api().adisyonFingerprint(off.listele);
          applyAdisyon(off.listele, null);
          return off.listele;
        }
        return null;
      })
      .catch(function () {
        return null;
      });

    var paintRemote = api()
      .postForm('/islem/siparis-islem.php', { islem: 'listele', masa_id: state.masaId })
      .then(function (data) {
        if (state.destroyed || seq !== state._adisyonLoadSeq) return;
        var remote = data || {};
        if (shouldKeepOptimisticLocal(remote)) {
          return;
        }
        var remoteFp = api().adisyonFingerprint(remote);
        api().saveAdisyonSnapshot(state.masaId, remote);
        try {
          api().syncBoardFromAdisyon(state.masaId, remote);
        } catch (eSb) {
          /* ignore */
        }
        if (!hadLocal || remoteFp !== localFp) {
          applyAdisyon(remote, null);
        } else {
          state.adisyon = remote;
          try {
            handleEtkinlikFromListele(remote);
          } catch (eEt2) {
            /* ignore */
          }
        }
      })
      .catch(function (err) {
        if (state.destroyed || seq !== state._adisyonLoadSeq) return;
        var online = typeof navigator === 'undefined' || navigator.onLine !== false;
        var toastPrefix = online ? 'Sunucu yanıt vermedi' : 'İnternet yok';
        return paintLocal.then(function () {
          if (hadLocal) {
            if (!silent) toast(toastPrefix + ' — yerel adisyon gösteriliyor', 'info');
            return;
          }
          return api()
            .resolveOfflineAdisyon(state.masaId)
            .then(function (off) {
              if (state.destroyed || seq !== state._adisyonLoadSeq) return;
              if (off && off.ok && off.listele) {
                applyAdisyon(off.listele, {
                  offline: true,
                  toast: toastPrefix + ' — adisyon klasörden yüklendi',
                });
                return;
              }
              applyAdisyon(api().emptyAdisyonPayload(), {
                offline: true,
                toast: toastPrefix + ' — boş adisyon (yerel)',
              });
            })
            .catch(function () {
              if (!silent) {
                toast(
                  'Adisyon alınamadı' + (err && err.status ? ' (' + err.status + ')' : ''),
                  'error'
                );
              }
            });
        });
      });

    return Promise.all([paintLocal, paintRemote.catch(function () {})]).then(function () {
      if (state.destroyed || seq !== state._adisyonLoadSeq) return;
      var acikAdet = parseInt((state.adisyon && state.adisyon.toplam_adet) || 0, 10) || 0;
      var kalan = parseFloat((state.adisyon && state.adisyon.kalan_tutar) || 0) || 0;
      if (acikAdet > 0 || kalan > 0.009) {
        resumeOkcOdemeIfNeeded({ silent: true, pollBekliyor: false });
      }
    });
  }

  function draftKey(tip, id, varyasyonSecimleri, fiyat, ekleModu) {
    var vary = Array.isArray(varyasyonSecimleri) ? varyasyonSecimleri.slice() : [];
    vary.sort(function (a, b) {
      var ga = Number(a.grup_id) - Number(b.grup_id);
      if (ga !== 0) return ga;
      return Number(a.secenek_id) - Number(b.secenek_id);
    });
    return [
      tip || 'urun',
      String(id),
      JSON.stringify(vary),
      Number(fiyat || 0).toFixed(2),
      String(ekleModu || ''),
    ].join('|');
  }

  function draftVaryasyonOzet(urunId, secimler) {
    var gruplar = state.varyasyonGruplari[String(urunId)] || [];
    if (!gruplar.length || !Array.isArray(secimler) || !secimler.length) return '';
    var parts = [];
    secimler.forEach(function (s) {
      var g = gruplar.find(function (x) {
        return Number(x.id) === Number(s.grup_id);
      });
      if (!g) return;
      var sec = (g.secenekler || []).find(function (x) {
        return Number(x.id) === Number(s.secenek_id);
      });
      if (!sec || !sec.ad) return;
      var ad = String(sec.ad);
      var tip = varyasyonOlcumTipiNormalize(sec.olcum_tipi || 'secenek');
      var deger = Number(s.olcum_deger) || 0;
      var birim = String(s.olcum_birim || '').toLowerCase();
      if (tip === 'gram' && deger > 0) {
        var gram = birim === 'kg' ? deger * 1000 : deger;
        ad += ' (' + String(Math.round(gram * 100) / 100).replace(/\.0$/, '') + ' g)';
      } else if (tip === 'litre' && deger > 0) {
        var litre = birim === 'ml' ? deger / 1000 : deger;
        ad += ' (' + String(Math.round(litre * 1000) / 1000) + ' L)';
      } else if (tip === 'adet' && deger > 0) {
        ad += ' (' + String(deger) + ' adet)';
      } else if (tip === 'porsiyon' && deger > 0) {
        ad += ' (' + String(deger) + ' porsiyon)';
      }
      parts.push(ad);
    });
    return parts.join(', ');
  }

  function draftBirimFiyat(urunId, tip, kart, secimler, ozelOpts) {
    var base = 0;
    if (kart) {
      base = parseFloat(kart.getAttribute('data-fiyat') || '0') || 0;
    } else {
      var list = tip === 'nargile' ? state.nargileler : state.urunler;
      var found = (list || []).find(function (u) {
        return Number(u.id) === Number(urunId);
      });
      if (found) base = Number(found.fiyat) || 0;
    }
    if (ozelOpts && ozelOpts.ekle_modu === 'tek_fiyat') {
      return Math.round((Number(ozelOpts.girilen_deger) || base) * 100) / 100;
    }
    var ek = 0;
    if (tip === 'urun' && Array.isArray(secimler) && secimler.length) {
      var gruplar = state.varyasyonGruplari[String(urunId)] || [];
      secimler.forEach(function (s) {
        var g = gruplar.find(function (x) {
          return Number(x.id) === Number(s.grup_id);
        });
        if (!g) return;
        var sec = (g.secenekler || []).find(function (x) {
          return Number(x.id) === Number(s.secenek_id);
        });
        if (!sec) return;
        var olcumTipi = varyasyonOlcumTipiNormalize(sec.olcum_tipi || 'secenek');
        var secEk = parseFloat(sec.ek_fiyat || 0) || 0;
        if (olcumTipi === 'secenek') {
          ek += secEk;
          return;
        }
        var deger = Number(s.olcum_deger) || 0;
        var birim = String(s.olcum_birim || '').toLowerCase();
        var toplam = base;
        if (olcumTipi === 'gram') {
          var gram = birim === 'kg' ? deger * 1000 : deger;
          if (gram <= 0) return;
          if (secEk > 0) {
            toplam = secEk * (gram / 100);
          } else {
            toplam = base * (gram / 1000);
          }
          ek += toplam - base;
        } else if (olcumTipi === 'litre') {
          var litre = birim === 'ml' ? deger / 1000 : deger;
          if (litre <= 0) return;
          toplam = base * litre;
          ek += toplam - base;
        } else if (olcumTipi === 'adet') {
          if (deger <= 0) return;
          toplam = base * deger;
          ek += toplam - base;
        } else if (olcumTipi === 'porsiyon') {
          var ozel = Number(s.olcum_ozel_fiyat) || 0;
          if (ozel <= 0 && secEk > 0) ozel = secEk;
          if (ozel <= 0) return;
          ek += ozel - base;
        }
      });
    }
    return Math.round((base + ek) * 100) / 100;
  }

  function draftAdetFromOpts(ozelOpts, birimFiyat) {
    if (!ozelOpts || !ozelOpts.ekle_modu) return 1;
    var deger = Number(ozelOpts.girilen_deger) || 0;
    if (ozelOpts.ekle_modu === 'miktar') return Math.round(deger * 1000) / 1000;
    if (ozelOpts.ekle_modu === 'fiyat') {
      if (birimFiyat <= 0) return 1;
      return Math.round((deger / birimFiyat) * 1000) / 1000;
    }
    if (ozelOpts.ekle_modu === 'tek_fiyat') return 1;
    return 1;
  }

  function taslakEkle(opts) {
    var tip = opts.tip === 'nargile' ? 'nargile' : 'urun';
    var id = Number(opts.id || 0);
    if (!id) return;
    var secimler = Array.isArray(opts.varyasyon_secimleri) ? opts.varyasyon_secimleri : [];
    var ozelOpts = opts.ozelOpts || null;
    var fiyat = Number(opts.fiyat);
    if (!isFinite(fiyat)) {
      fiyat = draftBirimFiyat(id, tip, opts.kart || null, secimler, ozelOpts);
    }
    var adet = Number(opts.adet);
    if (!isFinite(adet) || adet <= 0) {
      adet = draftAdetFromOpts(ozelOpts, fiyat);
    }
    var ekleModu = (ozelOpts && ozelOpts.ekle_modu) || '';
    var key = draftKey(tip, id, secimler, fiyat, ekleModu === 'tek_fiyat' ? 'tek_fiyat' : '');
    var existing = state.draftItems.find(function (d) {
      return d.key === key;
    });
    var ad =
      opts.ad ||
      (opts.kart
        ? ((opts.kart.querySelector('.urun-kart-name') || {}).textContent || '').trim()
        : '') ||
      'Ürün';
    var kategoriId = Number(opts.kategori_id) || 0;
    if (!kategoriId && opts.kart) {
      kategoriId = Number(opts.kart.getAttribute('data-kat') || 0) || 0;
    }
    if (!kategoriId) {
      var listKat = tip === 'nargile' ? state.nargileler : state.urunler;
      var foundKat = (listKat || []).find(function (u) {
        return Number(u.id) === id;
      });
      if (foundKat) kategoriId = Number(foundKat.kategori_id) || 0;
    }
    if (existing) {
      existing.adet = Math.round((Number(existing.adet) + adet) * 1000) / 1000;
      if (kategoriId && !existing.kategori_id) existing.kategori_id = kategoriId;
      if (ozelOpts && ozelOpts.ekle_modu === 'fiyat' && ozelOpts.girilen_deger) {
        existing.ekle_modu = 'fiyat';
        existing.girilen_deger =
          Math.round(
            ((Number(existing.girilen_deger) || 0) + Number(ozelOpts.girilen_deger)) * 100
          ) / 100;
      } else if (ozelOpts && ozelOpts.ekle_modu === 'miktar') {
        existing.ekle_modu = 'miktar';
        existing.girilen_deger = existing.adet;
      }
    } else {
      state.draftItems.push({
        key: key,
        tip: tip,
        id: id,
        ad: ad,
        adet: adet,
        fiyat: fiyat,
        kategori_id: kategoriId || undefined,
        varyasyon_secimleri: secimler,
        varyasyon_ozet: opts.varyasyon_ozet || draftVaryasyonOzet(id, secimler),
        not: '',
        ekle_modu: ekleModu || undefined,
        girilen_deger: ozelOpts ? ozelOpts.girilen_deger : undefined,
        personel_isim: state.personelAd || '',
        tarih: new Date().toISOString().slice(0, 19).replace('T', ' '),
      });
    }
    state.selectedDraftKey = key;
    state.lastKalemId = 0;
    renderDraft();
  }

  function draftToplam() {
    return state.draftItems.reduce(function (sum, d) {
      return sum + (Number(d.adet) || 0) * (Number(d.fiyat) || 0);
    }, 0);
  }

  /** Taslak değişince mutfak fişlerini arka planda hazırla — Gönder anında basılsın */
  function warmDraftPrintJobs() {
    if (!shouldUseYerelYazdir()) {
      state.draftPrintJobs = [];
      return;
    }
    var items = state.draftItems || [];
    if (!items.length) {
      state.draftPrintJobs = [];
      return;
    }
    if (!api().buildLocalMutfakJobsFromDraft) {
      state.draftPrintJobs = [];
      return;
    }
    try {
      // Varyasyon ozeti eksikse secimlerden yeniden uret — fişe dussun
      var printItems = items.map(function (d) {
        if (!d) return d;
        var ozet = String(d.varyasyon_ozet || '').trim();
        if (!ozet && Array.isArray(d.varyasyon_secimleri) && d.varyasyon_secimleri.length) {
          ozet = draftVaryasyonOzet(d.id, d.varyasyon_secimleri);
        }
        if (ozet && ozet !== d.varyasyon_ozet) {
          return Object.assign({}, d, { varyasyon_ozet: ozet });
        }
        return d;
      });
      state.draftPrintJobs = api().buildLocalMutfakJobsFromDraft(printItems, mutfakFisMeta());
    } catch (e) {
      state.draftPrintJobs = [];
    }
  }

  function renderDraft() {
    var el = appRoot();
    if (!el) return;
    var wrap = el.querySelector('#adisyon-taslak');
    var list = el.querySelector('#adisyon-taslak-listesi');
    var sumEl = el.querySelector('#adisyon-taslak-sum');
    var btn = el.querySelector('#btn-taslak-gonder');
    if (!wrap || !list) return;
    var items = state.draftItems || [];
    var empty = items.length === 0;
    wrap.hidden = empty;
    wrap.classList.toggle('is-empty', empty);
    if (btn) {
      btn.disabled = empty || state.busy;
      btn.classList.toggle('is-busy', !!state.busy);
    }
    if (sumEl) sumEl.textContent = fmtTl(draftToplam()) + ' ₺';
    warmDraftPrintJobs();
    if (empty) {
      list.innerHTML = '';
      return;
    }
    list.innerHTML = items
      .map(function (d) {
        var satir = (Number(d.adet) || 0) * (Number(d.fiyat) || 0);
        var sel = state.selectedDraftKey === d.key;
        return (
          '<div class="adisyon-taslak-item' +
          (sel ? ' is-selected' : '') +
          '" data-draft-key="' +
          esc(d.key) +
          '">' +
          '<div class="adisyon-taslak-item-main">' +
          '<div class="adisyon-taslak-item-info">' +
          '<div class="adisyon-taslak-item-ad">' +
          esc(d.ad) +
          '</div>' +
          (d.varyasyon_ozet
            ? '<div class="adisyon-taslak-item-meta">' + esc(d.varyasyon_ozet) + '</div>'
            : '') +
          (d.personel_isim || d.tarih
            ? '<div class="adisyon-taslak-item-meta">' +
              esc(
                [d.personel_isim, d.tarih ? formatSaat(parseKalemTarih(d.tarih)) : '']
                  .filter(Boolean)
                  .join(' · ')
              ) +
              '</div>'
            : '') +
          (d.not
            ? '<div class="adisyon-taslak-item-not"><i class="fa-solid fa-note-sticky"></i> ' +
              esc(d.not) +
              '</div>'
            : '') +
          '<div class="adisyon-taslak-item-price">' +
          esc(d.adet) +
          ' × ' +
          fmtTl(d.fiyat) +
          ' ₺</div>' +
          '</div>' +
          '<div class="adisyon-taslak-item-side">' +
          '<span class="adisyon-taslak-item-tutar">' +
          fmtTl(satir) +
          ' ₺</span>' +
          '<div class="adisyon-taslak-qty">' +
          '<button type="button" class="adisyon-taslak-qty-btn" data-draft-act="dec" title="Azalt">−</button>' +
          '<span class="adisyon-taslak-qty-val">' +
          esc(d.adet) +
          '</span>' +
          '<button type="button" class="adisyon-taslak-qty-btn" data-draft-act="inc" title="Artır">+</button>' +
          '</div>' +
          '<div class="adisyon-taslak-actions">' +
          '<button type="button" class="adisyon-taslak-act' +
          (kalemNotParse(d.not).servis ? ' is-on' : '') +
          '" data-draft-act="servis" title="Servis zamanı"><i class="fa-solid fa-utensils"></i></button>' +
          '<button type="button" class="adisyon-taslak-act' +
          (kalemNotParse(d.not).acil ? ' is-on is-acil' : '') +
          '" data-draft-act="acil" title="Acil"><i class="fa-solid fa-bolt"></i></button>' +
          '<button type="button" class="adisyon-taslak-act" data-draft-act="not" title="Not"><i class="fa-solid fa-note-sticky"></i></button>' +
          '<button type="button" class="adisyon-taslak-act is-danger" data-draft-act="del" title="Sil"><i class="fa-solid fa-trash"></i></button>' +
          '</div></div></div></div>'
        );
      })
      .join('');
  }

  function draftFind(key) {
    return state.draftItems.find(function (d) {
      return d.key === key;
    });
  }

  function onDraftListClick(e) {
    var btn = e.target.closest('[data-draft-act]');
    var row = e.target.closest('[data-draft-key]');
    if (!row) return;
    var key = row.getAttribute('data-draft-key') || '';
    var item = draftFind(key);
    if (!item) return;
    state.selectedDraftKey = key;
    state.lastKalemId = 0;
    state.selected = {};
    var root = appRoot();
    if (root) {
      root.querySelectorAll('.adisyon-secili').forEach(function (n) {
        n.classList.remove('adisyon-secili');
      });
      syncSecimActionButtons(root);
    }
    if (!btn) {
      renderDraft();
      return;
    }
    var act = btn.getAttribute('data-draft-act');
    if (act === 'inc') {
      item.adet = Math.round((Number(item.adet) + 1) * 1000) / 1000;
      if (item.ekle_modu === 'miktar') item.girilen_deger = item.adet;
      renderDraft();
      return;
    }
    if (act === 'dec') {
      var next = Math.round((Number(item.adet) - 1) * 1000) / 1000;
      if (next <= 0.0001) {
        state.draftItems = state.draftItems.filter(function (d) {
          return d.key !== key;
        });
        if (state.selectedDraftKey === key) state.selectedDraftKey = '';
      } else {
        item.adet = next;
        if (item.ekle_modu === 'miktar') item.girilen_deger = item.adet;
      }
      renderDraft();
      return;
    }
    if (act === 'del') {
      state.draftItems = state.draftItems.filter(function (d) {
        return d.key !== key;
      });
      if (state.selectedDraftKey === key) state.selectedDraftKey = '';
      renderDraft();
      return;
    }
    if (act === 'not') {
      openDraftNot(key);
    }
    if (act === 'servis') {
      draftPickServis(key);
    }
    if (act === 'acil') {
      draftToggleAcil(key);
    }
  }

  function openDraftNot(key) {
    if (!window.Swal) return;
    var item = draftFind(key || state.selectedDraftKey);
    if (!item) {
      toast('Not için önizlemeden ürün seçin', 'info');
      return;
    }
    var mevcut = item.not || '';
    var readNot = null;
    Swal.fire({
      title: 'Kalem notu',
      html: kalemNotModalHtml(mevcut),
      showCancelButton: true,
      showDenyButton: !!(mevcut && String(mevcut).trim()),
      confirmButtonText: 'Kaydet',
      denyButtonText: 'Notu sil',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#1976d2',
      denyButtonColor: '#ef4444',
      didOpen: function () {
        var popup = Swal.getPopup();
        if (popup) readNot = bindKalemNotModal(popup, mevcut);
      },
      preConfirm: function () {
        return readNot ? readNot() : '';
      },
    }).then(function (r) {
      if (r.isDenied) {
        item.not = '';
        renderDraft();
        toast('Not silindi', 'success');
        return;
      }
      if (!r.isConfirmed) return;
      item.not = String(r.value || '').trim();
      renderDraft();
      toast(item.not ? 'Not eklendi' : 'Not temizlendi', 'success');
    });
  }

  function draftToggleAcil(key) {
    var item = draftFind(key);
    if (!item) return;
    var p = kalemNotParse(item.not);
    p.acil = !p.acil;
    item.not = kalemNotCompose(p);
    renderDraft();
    toast(p.acil ? 'Aciliyetli not eklendi' : 'Aciliyet kaldırıldı', 'success');
  }

  function draftPickServis(key) {
    var item = draftFind(key);
    if (!item || !window.Swal) return;
    var p = kalemNotParse(item.not);
    var html =
      '<div class="gm-kalem-not-modal" style="display:flex;flex-direction:column;gap:8px;text-align:left">' +
      KALEM_NOT_SERVIS.map(function (t) {
        return (
          '<button type="button" class="siparis-sekli-btn gm-servis-pick' +
          (p.servis === t ? ' is-on' : '') +
          '" data-servis="' +
          esc(t) +
          '"><i class="fa-solid fa-utensils"></i><div><strong>' +
          esc(t) +
          '</strong><span>Fişe not olarak yazılır</span></div></button>'
        );
      }).join('') +
      '<button type="button" class="siparis-sekli-btn gm-servis-pick" data-servis=""><i class="fa-solid fa-xmark"></i><div><strong>Temizle</strong><span>Servis notunu kaldır</span></div></button>' +
      '</div>';
    Swal.fire({
      title: 'Servis zamanı',
      html: html,
      showConfirmButton: false,
      showCancelButton: true,
      cancelButtonText: 'Vazgeç',
      didOpen: function () {
        var popup = Swal.getPopup();
        if (!popup) return;
        popup.querySelectorAll('.gm-servis-pick').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var t = btn.getAttribute('data-servis') || '';
            p.servis = t;
            item.not = kalemNotCompose(p);
            Swal.close();
            renderDraft();
            toast(t ? t + ' notu eklendi' : 'Servis notu kaldırıldı', 'success');
          });
        });
      },
    });
  }

  function confirmLeaveDraft(done) {
    if (!state.draftItems.length) {
      if (done) done();
      return;
    }
    if (!window.Swal) {
      state.draftItems = [];
      state.selectedDraftKey = '';
      if (done) done();
      return;
    }
    Swal.fire({
      icon: 'warning',
      title: 'Gönderilmemiş ürünler var',
      text: 'İptal edip çıkmak ister misiniz? Önizlemedeki ürünler silinir.',
      showCancelButton: true,
      confirmButtonText: 'İptal et ve çık',
      cancelButtonText: 'Kal',
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#1976d2',
    }).then(function (r) {
      if (!r.isConfirmed) return;
      state.draftItems = [];
      state.selectedDraftKey = '';
      if (done) done();
    });
  }

  function canLocalPrint() {
    return (
      window.GM_GAZISETUP_HOST === true ||
      (window.GmHost && typeof window.GmHost.printLocal === 'function')
    );
  }

  /** Yerel basmayı dene: host var VE ayar local (veya offline kuyruk) */
  function shouldUseYerelYazdir() {
    return canLocalPrint() && prefersLocalKitchenPrint();
  }

  function printYerelJobs(jobs, okMsg) {
    return api()
      .printYerelJobsFromList(jobs, okMsg)
      .then(function () {
        if (okMsg) toast(okMsg, 'success');
      });
  }

  function yerelPrintPayloadGecerli(job) {
    if (api().yerelPrintJobGecerli) return api().yerelPrintJobGecerli(job);
    if (!job) return false;
    if (job.escpos_b64 && String(job.escpos_b64).trim()) return true;
    var metin = typeof job.metin === 'string' ? job.metin : '';
    if (metin.length > 0 && metin.charCodeAt(0) === 0x1b) return true;
    var html = typeof job.html === 'string' ? job.html.trim() : '';
    if (html.length > 40) return true;
    var pj = job.print_job;
    return !!(pj && pj.kind === 'masa_adisyon' && pj.payload && (pj.payload.satirlar || []).length);
  }

  function enrichYerelPrintJob(job) {
    if (api().mergeYerelPrintJobPrefs) return api().mergeYerelPrintJobPrefs(job);
    return job;
  }

  function localPrintJobFromAdisyon() {
    var pj = buildLocalAdisyonPrintJob();
    if (!pj || !(pj.payload && pj.payload.satirlar && pj.payload.satirlar.length)) return null;
    var job = enrichYerelPrintJob({ print_job: pj, prefer_visual: true });
    job.raster_cache_key = 'adisyon:' + state.masaId + ':' + adisyonPrintFingerprint();
    return job;
  }

  function warmPrintRasterJob(job) {
    if (!job || !window.GmHost || typeof window.GmHost.warmPrintRaster !== 'function') return;
    try {
      window.GmHost.warmPrintRaster(job);
    } catch (e) {
      /* ignore */
    }
  }

  /** Yerel basım — sunucu şablonu (escpos_b64 veya html), ajan ile aynı fiş. */
  function printYerelJobsFromResponse(res, okMsg) {
    if (!shouldUseYerelYazdir()) {
      return Promise.resolve();
    }
    if (!res || !Array.isArray(res.yerel_print_jobs) || !res.yerel_print_jobs.length) {
      return Promise.resolve();
    }
    return printYerelJobs(res.yerel_print_jobs, okMsg || res.mutfak_mesaj || res.mesaj || '');
  }

  function zamanliMutfakFisAktif() {
    try {
      var cached = JSON.parse(sessionStorage.getItem('gm_ayarlar_cache') || 'null');
      if (cached && cached.isletme && cached.isletme.zamanli_mutfak_fis_aktif) return true;
    } catch (e) {
      /* ignore */
    }
    return false;
  }

  function masaRezerveMi() {
    if (state.masaRezerve) return true;
    try {
      var m =
        api().peekBoardMasaSync && api().peekBoardMasaSync(state.masaId);
      if (m && (m.rezerve || m.is_rezerve || String(m.durum || '') === 'rezerve')) return true;
    } catch (eBoard) {
      /* ignore */
    }
    return false;
  }

  function mutfakBasimGelecekMi(saat) {
    var s = String(saat || '').trim();
    if (!s) return false;
    var p = s.split(':');
    if (p.length < 2) return false;
    var d = new Date();
    d.setHours(parseInt(p[0], 10) || 0, parseInt(p[1], 10) || 0, 0, 0);
    return d.getTime() > Date.now() + 30000;
  }

  function askZamanliMutfakFis(cb) {
    if (!window.Swal) {
      cb({ saat: '' });
      return;
    }
    Swal.fire({
      title: 'Rezerve masa — fiş saati',
      html:
        '<p style="font-size:13px;color:#64748b;margin:0 0 12px;text-align:left">Mutfak fişi saatini boş bırakırsanız fiş hemen çıkar.</p>' +
        '<label style="display:block;text-align:left;font-size:11px;font-weight:800;color:#64748b;margin-bottom:6px">Mutfak fişi saati (opsiyonel)</label>' +
        '<input id="gm-zf-saat" type="time" class="swal2-input" style="width:100%;margin:0">',
      showCancelButton: true,
      confirmButtonText: 'Gönder',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#1976d2',
      preConfirm: function () {
        var el = document.getElementById('gm-zf-saat');
        return { saat: el && el.value ? String(el.value) : '' };
      },
    }).then(function (r) {
      if (!r.isConfirmed) return;
      cb(r.value || { saat: '' });
    });
  }

  function sendDraft(opts) {
    opts = opts || {};
    if (!state.draftItems.length) return;
    if (zamanliMutfakFisAktif() && masaRezerveMi() && !opts.skipAsk) {
      askZamanliMutfakFis(function (secim) {
        sendDraft({
          skipAsk: true,
          mutfak_basim_at: (secim && secim.saat) || '',
        });
      });
      return;
    }
    var kalemler = state.draftItems.map(function (d) {
      var row = {
        tip: d.tip,
        id: d.id,
        adet: d.adet,
        varyasyon_secimleri: d.varyasyon_secimleri || [],
      };
      if (d.not) row.not = d.not;
      if (d.ekle_modu) {
        row.ekle_modu = d.ekle_modu;
        row.girilen_deger = d.girilen_deger;
      }
      return row;
    });
    var payload = {
      islem: 'taslak_gonder',
      masa_id: state.masaId,
      kalemler: JSON.stringify(kalemler),
    };
    if (opts.mutfak_basim_at) payload.mutfak_basim_at = opts.mutfak_basim_at;
    applyPersonelPayload(payload);
    var draftSnap = state.draftItems.slice();
    var adisyonBefore = cloneAdisyon(state.adisyon);
    var readyJobs =
      shouldUseYerelYazdir() && Array.isArray(state.draftPrintJobs) && state.draftPrintJobs.length
        ? state.draftPrintJobs.slice()
        : [];
    if (shouldUseYerelYazdir() && !readyJobs.length && api().buildLocalMutfakJobsFromDraft) {
      readyJobs = api().buildLocalMutfakJobsFromDraft(draftSnap, mutfakFisMeta());
    }
    var zamanliGelecek = mutfakBasimGelecekMi(opts.mutfak_basim_at);
    var printedLocal = false;
    function basDraftYerel() {
      if (zamanliGelecek) return false;
      if (!shouldUseYerelYazdir()) return false;
      var jobs =
        Array.isArray(readyJobs) && readyJobs.length
          ? readyJobs
          : api().buildLocalMutfakJobsFromDraft
            ? api().buildLocalMutfakJobsFromDraft(draftSnap, mutfakFisMeta())
            : [];
      if (!jobs || !jobs.length) return false;
      printYerelJobs(jobs, '').catch(function (e) {
        toast('Yazıcı: ' + String((e && e.message) || e || 'hata'), 'error');
      });
      return true;
    }
    // Ağ beklemeden hazır fişi bas — offline dahil
    if (basDraftYerel()) {
      printedLocal = true;
      // Sunucu / outbox senkronunda ikinci fiziksel basımı engelle
      payload.yerel_basildi = 1;
    }
    if (shouldUseYerelYazdir()) {
      // yerel_yazdir: ajan kuyruğu yerine yerel job; yerel_basildi varsa job da dönmez
      payload.yerel_yazdir = 1;
    }
    state.draftItems = [];
    state.draftPrintJobs = [];
    state.selectedDraftKey = '';
    // Yerelde hemen — ağ beklenmez
    var merged = api().mergeDraftIntoAdisyon(state.adisyon || {}, draftSnap);
    persistAdisyonLocal(merged);
    renderDraft();
    toast(zamanliGelecek ? 'Adisyona gönderildi — fiş saatinde çıkacak' : 'Adisyona gönderildi', 'success');
    function draftBgOpts() {
      return {
        queuedToast: true,
        queuedMsg: 'Yerelde kaydedildi — internet gelince aktarılacak',
        rollback: adisyonBefore,
        onPin: function (res) {
          persistAdisyonLocal(adisyonBefore);
          state.draftItems = draftSnap;
          state.draftPrintJobs = readyJobs.slice();
          renderDraft();
          pinYanitIsle(res, {
            title: 'Yetki PIN',
            text: (res && res.mesaj) || 'Taslak gönderimi için PIN giriniz',
            onConfirm: function (girilenPin) {
              payload.pin = girilenPin;
              state.draftItems = [];
              state.draftPrintJobs = [];
              state.selectedDraftKey = '';
              var merged2 = api().mergeDraftIntoAdisyon(adisyonBefore || {}, draftSnap);
              persistAdisyonLocal(merged2);
              renderDraft();
              backgroundSiparis(payload, draftBgOpts());
            },
          });
        },
        onOk: function (res) {
          if (res && res.zamanli && res.mutfak_mesaj) {
            toast(String(res.mutfak_mesaj), 'success');
          }
          if (!printedLocal && !zamanliGelecek) {
            var jobs = (res && res.yerel_print_jobs) || [];
            var hasJobs = Array.isArray(jobs) && jobs.length > 0;
            printYerelJobsFromResponse(res, res && res.mutfak_mesaj).catch(function (e) {
              if (shouldUseYerelYazdir()) {
                toast('Yazıcı: ' + String((e && e.message) || e || 'hata'), 'error');
              }
            });
            if (shouldUseYerelYazdir() && !hasJobs && res && res.mutfak_fis === false && res.mutfak_mesaj) {
              toast(String(res.mutfak_mesaj), 'error');
            }
          }
          if (prefersAgentKitchenPrint() && res && res.kuyruk_ids && res.kuyruk_ids.length) {
            toast(res.mutfak_mesaj || 'Mutfak ajanına gönderildi', 'success');
          }
        },
        onFail: function (res) {
          if (res && Number(res.eklenen_adet) > 0) {
            if (typeof loadAdisyon === 'function') loadAdisyon(appRoot(), { silent: true });
            return;
          }
          state.draftItems = draftSnap;
          renderDraft();
          persistAdisyonLocal(adisyonBefore);
          toast((res && res.mesaj) || 'Gönderilemedi', 'error');
        },
        onQueued: function () {
          if (!printedLocal && basDraftYerel()) {
            printedLocal = true;
            if (api().patchOutboxMutationFields && payload.client_operation_id) {
              api().patchOutboxMutationFields(payload.client_operation_id, {
                yerel_basildi: 1,
                yerel_yazdir: 1,
              });
            }
          }
        },
      };
    }
    backgroundSiparis(payload, draftBgOpts());
    maybeLockGarsonAfterSend();
  }

  function maybeLockGarsonAfterSend() {
    var bucket =
      window.GmAccess && typeof window.GmAccess.roleBucket === 'function'
        ? window.GmAccess.roleBucket()
        : '';
    if (bucket !== 'garson') return;
    if (
      window.GMPanelPersonelLock &&
      typeof window.GMPanelPersonelLock.forceAfterOrder === 'function'
    ) {
      window.GMPanelPersonelLock.forceAfterOrder();
    }
  }

  function postEkle(fields) {
    // Geriye uyumluluk: doğrudan ekleme yerine taslağa yaz
    var tip = (fields && fields.tip) === 'nargile' ? 'nargile' : 'urun';
    var id = Number((fields && (fields.urun_id || fields.nargile_id)) || 0);
    var secimler = [];
    if (fields && fields.varyasyon_secimleri) {
      try {
        secimler =
          typeof fields.varyasyon_secimleri === 'string'
            ? JSON.parse(fields.varyasyon_secimleri)
            : fields.varyasyon_secimleri;
      } catch (e) {
        secimler = [];
      }
    }
    var ozelOpts = null;
    if (fields && fields.ekle_modu) {
      ozelOpts = { ekle_modu: fields.ekle_modu, girilen_deger: fields.girilen_deger };
    }
    taslakEkle({
      tip: tip,
      id: id,
      varyasyon_secimleri: Array.isArray(secimler) ? secimler : [],
      ozelOpts: ozelOpts,
      ad: fields && fields.ad,
      fiyat: fields && fields.fiyat,
      varyasyon_ozet: fields && fields.varyasyon_ozet,
    });
  }

  function varyasyonOlcumTipiNormalize(tip) {
    var t = String(tip || '').toLowerCase();
    return ['secenek', 'adet', 'gram', 'litre', 'porsiyon'].indexOf(t) >= 0 ? t : 'secenek';
  }

  function varyasyonModalOlcumAlani(secenek) {
    var tip = varyasyonOlcumTipiNormalize(secenek.olcum_tipi || 'secenek');
    var secenekId = parseInt(secenek.id, 10) || 0;
    if (tip === 'secenek') return '';
    var inner = '';
    if (tip === 'adet') {
      inner =
        '<div class="gm-vary-extra-field"><label>Adet</label>' +
        '<input type="number" min="0.01" step="0.01" value="1" data-olcum-deger="' +
        secenekId +
        '"></div>';
    } else if (tip === 'gram') {
      inner =
        '<div class="gm-vary-extra-field"><label>Miktar</label>' +
        '<input type="number" min="0.01" step="0.01" value="100" data-olcum-deger="' +
        secenekId +
        '"></div>' +
        '<div class="gm-vary-extra-field"><label>Birim</label>' +
        '<select data-olcum-birim="' +
        secenekId +
        '"><option value="g">Gram</option><option value="kg">Kg</option></select></div>';
    } else if (tip === 'litre') {
      inner =
        '<div class="gm-vary-extra-field"><label>Miktar</label>' +
        '<input type="number" min="0.01" step="0.01" value="0.5" data-olcum-deger="' +
        secenekId +
        '"></div>' +
        '<div class="gm-vary-extra-field"><label>Birim</label>' +
        '<select data-olcum-birim="' +
        secenekId +
        '"><option value="l">Litre</option><option value="ml">Ml</option></select></div>';
    } else if (tip === 'porsiyon') {
      var presetToplam = parseFloat(secenek.ek_fiyat || 0) || 0;
      if (presetToplam > 0) {
        return '';
      }
      inner =
        '<div class="gm-vary-extra-field"><label>Porsiyon</label>' +
        '<select data-olcum-deger="' +
        secenekId +
        '"><option value="0.5">0.5</option><option value="1" selected>1</option><option value="1.5">1.5</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5</option></select></div>' +
        '<div class="gm-vary-extra-field"><label>Porsiyon Fiyatı (₺)</label>' +
        '<input type="number" min="0.01" step="0.01" value="" data-olcum-ozel-fiyat="' +
        secenekId +
        '" placeholder="Örn: 70"></div>';
    }
    return (
      '<div class="gm-vary-opt-extra" data-extra-for="' +
      secenekId +
      '"><div class="gm-vary-opt-extra-inputs">' +
      inner +
      '</div></div>'
    );
  }

  function varyasyonModalHtml(gruplar, urunFiyat) {
    urunFiyat = Number(urunFiyat) || 0;
    var html = '<div class="gm-vary-modal"><div class="gm-vary-list">';
    (gruplar || []).forEach(function (grup) {
      var zorunlu = String(grup.zorunlu) === '1';
      var coklu = grup.secim_tipi === 'coklu';
      html +=
        '<div class="gm-vary-group" data-varyasyon-grup="' +
        esc(grup.id) +
        '"><div class="gm-vary-group-head"><div class="gm-vary-group-title">' +
        esc(grup.baslik || '') +
        (zorunlu ? '<span class="gm-vary-required">Zorunlu</span>' : '') +
        '</div><span class="gm-vary-mode">' +
        (coklu ? 'Çoklu seçim' : 'Tekli seçim') +
        '</span></div><div class="gm-vary-options">';
      (grup.secenekler || []).forEach(function (secenek) {
        var inputType = coklu ? 'checkbox' : 'radio';
        var inputName = coklu ? 'varyasyon_' + grup.id + '_' + secenek.id : 'varyasyon_' + grup.id;
        var ek = parseFloat(secenek.ek_fiyat || 0) || 0;
        var olcumTipi = varyasyonOlcumTipiNormalize(secenek.olcum_tipi || 'secenek');
        var olcumEt =
          olcumTipi !== 'secenek'
            ? '<div class="gm-vary-opt-meta"><i class="fa-solid fa-weight-scale"></i> ' +
              olcumTipi.toUpperCase() +
              ' bazlı</div>'
            : '';
        var fiyatTxt = '';
        if (olcumTipi === 'porsiyon' && ek > 0) {
          fiyatTxt = fmtTl(ek) + ' ₺';
        } else if (olcumTipi === 'gram' && ek > 0) {
          fiyatTxt = fmtTl(ek) + ' ₺ / 100g';
        } else if (olcumTipi === 'gram') {
          fiyatTxt = fmtTl(urunFiyat) + ' ₺ / kg';
        } else if (coklu) {
          fiyatTxt = ek > 0 ? '+' + fmtTl(ek) + ' ₺' : 'Ücretsiz';
        } else {
          fiyatTxt = fmtTl(urunFiyat + ek) + ' ₺';
        }
        html +=
          '<label class="gm-vary-opt"><input type="' +
          inputType +
          '" name="' +
          esc(inputName) +
          '" value="' +
          esc(secenek.id) +
          '" data-grup-id="' +
          esc(grup.id) +
          '" data-secenek-id="' +
          esc(secenek.id) +
          '" data-olcum-tipi="' +
          esc(olcumTipi) +
          '"' +
          (olcumTipi === 'porsiyon' && ek > 0
            ? ' data-porsiyon-preset-fiyat="' + esc(ek) + '"'
            : '') +
          '><span class="gm-vary-opt-tick' +
          (coklu ? ' is-checkbox' : '') +
          '"><i class="fa-solid fa-check"></i></span><div class="gm-vary-opt-body"><div class="gm-vary-opt-name">' +
          esc(secenek.ad || '') +
          '</div>' +
          olcumEt +
          '</div><span class="gm-vary-opt-price' +
          (ek === 0 && !coklu && olcumTipi === 'secenek' ? ' is-zero' : '') +
          '">' +
          fiyatTxt +
          '</span></label>';
        html += varyasyonModalOlcumAlani(secenek);
      });
      html += '</div></div>';
    });
    html += '</div></div>';
    return html;
  }

  function varyasyonSecimleriOku(gruplar) {
    var secimler = [];
    (gruplar || []).forEach(function (grup) {
      var nodes = document.querySelectorAll(
        '.gm-vary-group[data-varyasyon-grup="' + grup.id + '"] input:checked'
      );
      nodes.forEach(function (inp) {
        var secenekId = parseInt(inp.getAttribute('data-secenek-id'), 10);
        var olcumTipi = varyasyonOlcumTipiNormalize(inp.getAttribute('data-olcum-tipi') || 'secenek');
        var kayit = {
          grup_id: parseInt(inp.getAttribute('data-grup-id'), 10),
          secenek_id: secenekId,
        };
        if (olcumTipi !== 'secenek') {
          var presetFiyat = parseFloat(inp.getAttribute('data-porsiyon-preset-fiyat') || '0') || 0;
          var degerEl = document.querySelector('[data-olcum-deger="' + secenekId + '"]');
          var birimEl = document.querySelector('[data-olcum-birim="' + secenekId + '"]');
          var ozelFiyatEl = document.querySelector('[data-olcum-ozel-fiyat="' + secenekId + '"]');
          var deger = parseFloat(degerEl && degerEl.value ? degerEl.value : '0');
          if (olcumTipi === 'porsiyon' && presetFiyat > 0) {
            if (!isFinite(deger) || deger <= 0) deger = 1;
            kayit.olcum_deger = deger;
            kayit.olcum_ozel_fiyat = presetFiyat;
            secimler.push(kayit);
            return;
          }
          if (!isFinite(deger) || deger <= 0) {
            throw new Error('Ölçüm miktarı giriniz.');
          }
          kayit.olcum_deger = deger;
          if (birimEl && birimEl.value) {
            kayit.olcum_birim = String(birimEl.value);
          }
          if (olcumTipi === 'porsiyon') {
            var ozelFiyat = parseFloat(ozelFiyatEl && ozelFiyatEl.value ? ozelFiyatEl.value : '0');
            if (!isFinite(ozelFiyat) || ozelFiyat <= 0) {
              throw new Error('Porsiyon için fiyat giriniz.');
            }
            kayit.olcum_ozel_fiyat = ozelFiyat;
          }
        }
        secimler.push(kayit);
      });
    });
    return secimler;
  }

  function openVaryasyon(urunId, kart, ozelOpts) {
    var gruplar = state.varyasyonGruplari[String(urunId)] || [];
    var urunFiyat = kart ? parseFloat(kart.getAttribute('data-fiyat') || '0') : 0;
    var base = { tip: 'urun', urun_id: urunId };
    if (ozelOpts && ozelOpts.ekle_modu) {
      base.ekle_modu = ozelOpts.ekle_modu;
      base.girilen_deger = ozelOpts.girilen_deger;
    }
    if (!gruplar.length) {
      postEkle(base);
      return;
    }
    if (!window.Swal) {
      postEkle(base);
      return;
    }
    Swal.fire({
      title: 'Seçenekler',
      html: varyasyonModalHtml(gruplar, urunFiyat),
      width: 560,
      showCancelButton: true,
      confirmButtonText: 'Önizlemeye Ekle',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#1976d2',
      preConfirm: function () {
        var secimler = [];
        try {
          secimler = varyasyonSecimleriOku(gruplar);
        } catch (err) {
          Swal.showValidationMessage(
            err && err.message ? err.message : 'Varyasyon bilgileri eksik.'
          );
          return false;
        }
        for (var i = 0; i < gruplar.length; i++) {
          var g = gruplar[i];
          if (String(g.zorunlu) === '1') {
            var ok = secimler.some(function (s) {
              return s.grup_id === parseInt(g.id, 10);
            });
            if (!ok) {
              Swal.showValidationMessage('"' + (g.baslik || 'Seçenek') + '" seçimi zorunlu.');
              return false;
            }
          }
        }
        return secimler;
      },
    }).then(function (result) {
      if (!result.isConfirmed || !Array.isArray(result.value)) return;
      var secimler = result.value;
      var ozel = null;
      if (ozelOpts && ozelOpts.ekle_modu) {
        ozel = { ekle_modu: ozelOpts.ekle_modu, girilen_deger: ozelOpts.girilen_deger };
      }
      taslakEkle({
        tip: 'urun',
        id: urunId,
        kart: kart,
        varyasyon_secimleri: secimler,
        varyasyon_ozet: draftVaryasyonOzet(urunId, secimler),
        ozelOpts: ozel,
      });
    });
  }

  function addProduct(urunId, tip, kart, ozelOpts) {
    if (!urunId) return;
    if (tip === 'nargile') {
      taslakEkle({ tip: 'nargile', id: urunId, kart: kart });
      return;
    }
    if (kart && kart.getAttribute('data-varyasyon') === '1') {
      openVaryasyon(urunId, kart, ozelOpts);
      return;
    }
    taslakEkle({
      tip: 'urun',
      id: urunId,
      kart: kart,
      ozelOpts: ozelOpts || null,
    });
  }

  function localAraToplam(ad) {
    var ara = 0;
    (ad.kalemler || []).forEach(function (k) {
      if (String(k.ekstra_tip || 'normal') !== 'normal') return;
      if (String(k.durum) === 'odendi' || k.iade) return;
      ara += Math.max(
        0,
        (Number(k.fiyat) || 0) * kalemNetAdet(k) - (Number(k.indirim_tutar) || 0)
      );
    });
    return ara;
  }

  function localApplyMasaEkstra(tip, tutar, birim) {
    var ad = cloneAdisyon(state.adisyon);
    var ara = localAraToplam(ad);
    var amount = Number(tutar) || 0;
    if (String(birim || 'TL').toUpperCase() === 'YUZDE') {
      amount = Math.min(100, Math.max(0, amount));
      amount = Math.round(ara * (amount / 100) * 100) / 100;
    }
    if (amount <= 0) return null;
    var tipKey = tip === 'servis' ? 'servis' : tip === 'bahsis' ? 'bahsis' : 'indirim';
    ad.kalemler = (ad.kalemler || []).filter(function (k) {
      return !(String(k.ekstra_tip) === tipKey && String(k.durum) !== 'odendi' && !k.iade);
    });
    ad.kalemler.push({
      id: 'local_ekstra_' + tipKey + '_' + Date.now(),
      urun_adi: tipKey === 'servis' ? 'Servis' : tipKey === 'bahsis' ? 'Bahşiş' : amount >= ara - 0.01 ? 'İkram' : 'İndirim',
      adet: 1,
      fiyat: amount,
      ekstra_tip: tipKey,
      durum: 'bekliyor',
      _from_offline: true,
    });
    ad._from_offline = true;
    return api().recomputeAdisyonTotals(ad);
  }

  function localApplyMasaEkstraAdd(tip, tutar) {
    var ad = cloneAdisyon(state.adisyon);
    var amount = Math.round((Number(tutar) || 0) * 100) / 100;
    if (amount <= 0) return null;
    var tipKey = tip === 'servis' ? 'servis' : tip === 'bahsis' ? 'bahsis' : 'indirim';
    var hit = null;
    (ad.kalemler || []).forEach(function (k) {
      if (!k || k.iade || String(k.durum) === 'odendi') return;
      if (String(k.ekstra_tip) === tipKey) hit = k;
    });
    if (hit) {
      hit.fiyat = Math.round(((Number(hit.fiyat) || 0) + amount) * 100) / 100;
    } else {
      ad.kalemler = ad.kalemler || [];
      ad.kalemler.push({
        id: 'local_ekstra_' + tipKey + '_' + Date.now(),
        urun_adi: tipKey === 'servis' ? 'Servis' : tipKey === 'bahsis' ? 'Bahşiş' : 'İndirim',
        adet: 1,
        fiyat: amount,
        ekstra_tip: tipKey,
        durum: 'bekliyor',
        _from_offline: true,
      });
    }
    ad._from_offline = true;
    return api().recomputeAdisyonTotals(ad);
  }

  function applyMasaEkstraOptimistic(tip, tutar, birim) {
    var rollback = cloneAdisyon(state.adisyon);
    var next = localApplyMasaEkstra(tip, tutar, birim);
    if (!next) {
      toast('Tutar girin', 'info');
      return;
    }
    persistAdisyonLocal(next);
    toast(
      tip === 'servis' ? 'Servis uygulandı' : tip === 'bahsis' ? 'Bahşiş uygulandı' : 'İndirim uygulandı',
      'success'
    );
    var payload = {
      islem: 'masa_ekstra',
      tip: tip,
      tutar: tutar,
      birim: birim || 'TL',
      masa_id: state.masaId,
    };
    function masaEkstraPinYanit(res) {
      persistAdisyonLocal(rollback);
      pinYanitIsle(res, {
        title: 'Yetki PIN',
        text: 'İşlem için PIN giriniz',
        onConfirm: function (girilenPin) {
          payload.pin = girilenPin;
          var next2 = localApplyMasaEkstra(tip, tutar, birim);
          if (next2) persistAdisyonLocal(next2);
          backgroundSiparis(payload, {
            rollback: rollback,
            queuedToast: true,
            onPin: masaEkstraPinYanit,
          });
        },
      });
    }
    backgroundSiparis(payload, {
      rollback: rollback,
      queuedToast: true,
      queuedMsg: 'Yerelde uygulandı — internet gelince aktarılacak',
      onPin: masaEkstraPinYanit,
      onFail: function (res) {
        persistAdisyonLocal(rollback);
        toast((res && res.mesaj) || 'Uygulanamadı', 'error');
      },
    });
  }

  function seciliIkramKalemleri() {
    var ids = selectedIds();
    if (!ids.length) return [];
    var out = [];
    (state.adisyon && state.adisyon.kalemler ? state.adisyon.kalemler : []).forEach(function (k) {
      var sid = String(k.id || '');
      if (!state.selected[sid]) return;
      if (k.iade || String(k.durum) === 'odendi') return;
      if (String(k.ekstra_tip || 'normal') !== 'normal') return;
      var ham = Number(k.adet) || 0;
      var adet = kalemNetAdet(k);
      if (adet <= 0.0001) return;
      var fiyat = Number(k.fiyat) || 0;
      var mevcutInd = Number(k.indirim_tutar) || 0;
      if (ham > 0 && adet < ham && mevcutInd > 0) {
        mevcutInd = Math.round(mevcutInd * (adet / ham) * 100) / 100;
      }
      var brut = Math.max(0, fiyat * adet);
      var kalan = Math.max(0, brut - mevcutInd);
      if (kalan <= 0.009) return;
      out.push({
        siparis_id: Number(k.id),
        id: Number(k.id),
        adet: adet,
        ad: String(k.urun_adi || k.ad || 'Ürün'),
        tutar: Math.round(kalan * 100) / 100,
      });
    });
    return out;
  }

  function localApplyKalemIkram(kalemler) {
    var ad = cloneAdisyon(state.adisyon);
    var map = {};
    (kalemler || []).forEach(function (it) {
      map[String(it.siparis_id || it.id)] = true;
    });
    var hit = 0;
    (ad.kalemler || []).forEach(function (k) {
      if (!map[String(k.id)]) return;
      if (k.iade || String(k.durum) === 'odendi') return;
      if (String(k.ekstra_tip || 'normal') !== 'normal') return;
      var adet = Number(k.adet) || 0;
      var fiyat = Number(k.fiyat) || 0;
      var brut = Math.round(Math.max(0, fiyat * adet) * 100) / 100;
      if (brut <= 0.009) return;
      k.indirim_tutar = brut;
      k.oran_yuzde = 100;
      hit += 1;
    });
    if (!hit) return null;
    ad._from_offline = true;
    return api().recomputeAdisyonTotals(ad);
  }

  function applyKalemIkramOptimistic(kalemler) {
    var list = Array.isArray(kalemler) ? kalemler : [];
    if (!list.length) {
      toast('İkram için ürün seçin', 'info');
      return;
    }
    var rollback = cloneAdisyon(state.adisyon);
    var next = localApplyKalemIkram(list);
    if (!next) {
      toast('Seçili ürünlere ikram uygulanamadı', 'info');
      return;
    }
    persistAdisyonLocal(next);
    state.selected = {};
    syncSecimActionButtons(appRoot() || document);
    toast(
      list.length === 1
        ? 'İkram uygulandı: ' + (list[0].ad || 'ürün')
        : list.length + ' ürüne ikram uygulandı',
      'success'
    );
    // Aynı tutarı masa_ekstra ile gönder + kalem kapsamı (sunucu destekliyorsa satır bazlı).
    // kalemler/s_id gönderme: panel onları seçili ödeme sanıp OKC sepetine düşürüyor.
    var toplamTl = 0;
    var idler = [];
    list.forEach(function (it) {
      toplamTl += Number(it.tutar) || 0;
      var sid = Number(it.siparis_id || it.id) || 0;
      if (sid) idler.push(sid);
    });
    toplamTl = Math.round(toplamTl * 100) / 100;
    var payload = {
      islem: 'masa_ekstra',
      tip: 'indirim',
      tutar: toplamTl,
      birim: 'TL',
      masa_id: state.masaId,
      kapsam: 'kalem',
      ikram_modu: '1',
      ikram_siparis_idler: idler.join(','),
      siparis_idler: idler.join(','),
    };
    applyPersonelPayload(payload);
    function kalemIkramPinYanit(res) {
      persistAdisyonLocal(rollback);
      pinYanitIsle(res, {
        title: 'Yetki PIN',
        text: 'İkram için PIN giriniz',
        onConfirm: function (girilenPin) {
          payload.pin = girilenPin;
          var next2 = localApplyKalemIkram(list);
          if (next2) persistAdisyonLocal(next2);
          backgroundSiparis(payload, {
            rollback: rollback,
            queuedToast: true,
            onPin: kalemIkramPinYanit,
            onOk: function () {
              loadAdisyon(appRoot(), { silent: true, remoteOnly: true });
            },
          });
        },
      });
    }
    backgroundSiparis(payload, {
      rollback: rollback,
      queuedToast: true,
      queuedMsg: 'İkram yerelde uygulandı — internet gelince aktarılacak',
      onPin: kalemIkramPinYanit,
      onOk: function () {
        // Sunucu modeli ile hizala (kalem indirim vs ekstra satır)
        loadAdisyon(appRoot(), { silent: true, remoteOnly: true });
      },
      onFail: function (res) {
        persistAdisyonLocal(rollback);
        toast((res && res.mesaj) || 'İkram uygulanamadı', 'error');
      },
    });
  }

  function ekstraHazirRakamlar(tip, birim) {
    if (String(birim || 'TL').toUpperCase() === 'YUZDE') {
      return [5, 10, 15, 20, 25, 50, 100];
    }
    if (tip === 'indirim') return [10, 25, 50, 100, 200, 500];
    return [10, 20, 30, 50, 75, 100];
  }

  function ekstraChipsHtml(tip, birim) {
    var yuzde = String(birim || 'TL').toUpperCase() === 'YUZDE';
    var suffix = yuzde ? '%' : '₺';
    return ekstraHazirRakamlar(tip, birim)
      .map(function (r) {
        return (
          '<button type="button" class="gm-ekstra-chip" data-val="' +
          r +
          '">' +
          r +
          ' ' +
          suffix +
          '</button>'
        );
      })
      .join('');
  }

  function onIkram() {
    if (accessDeny('ikram')) return;
    if (!window.Swal) return;
    var secili = seciliIkramKalemleri();
    if (!secili.length) {
      onMasaEkstra('indirim', { birim: 'YUZDE', tutar: 100 });
      return;
    }
    var text =
      secili.length === 1
        ? '"' + secili[0].ad + '" ürününe %100 ikram uygulanacak.'
        : 'Seçili ' + secili.length + ' ürüne %100 ikram uygulanacak.';
    Swal.fire({
      icon: 'question',
      title: 'İkram (Tam İndirim)',
      text: text,
      showCancelButton: true,
      confirmButtonColor: '#10b981',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: 'Evet, ikram et',
      cancelButtonText: 'Vazgeç',
    }).then(function (r) {
      if (!r.isConfirmed) return;
      applyKalemIkramOptimistic(secili);
    });
  }

  function onMasaEkstra(tip, opts) {
    if (accessDeny(tip === 'servis' || tip === 'bahsis' ? 'servis' : 'indirim')) return;
    if (!window.Swal) return;
    opts = opts || {};
    var title = tip === 'servis' ? 'Servis Ücreti' : tip === 'bahsis' ? 'Bahşiş' : 'Genel İndirim';
    var birim = String(opts.birim || 'TL').toUpperCase() === 'YUZDE' ? 'YUZDE' : 'TL';
    var initialTutar = opts.tutar != null && opts.tutar !== '' ? String(opts.tutar) : '';

    Swal.fire({
      title: '',
      html:
        '<div class="gm-ekstra-modal">' +
        '<div class="gm-ekstra-modal__hero">' +
        '<div class="gm-ekstra-modal__eyebrow">' +
        (tip === 'indirim' ? 'İSKONTO' : tip === 'servis' ? 'SERVİS' : 'BAHŞİŞ') +
        '</div>' +
        '<div class="gm-ekstra-modal__title">' +
        title +
        '</div>' +
        '<div class="gm-ekstra-modal__sub">₺ veya % seçin, tutarı girin veya hazır tutarlardan seçin.</div>' +
        '</div>' +
        '<div class="gm-ekstra-modal__body">' +
        '<div class="gm-ekstra-chips" id="gm-ekstra-chips">' +
        ekstraChipsHtml(tip, birim) +
        '</div>' +
        '<div class="gm-ekstra-input-row">' +
        '<input id="gm-ekstra-tutar" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0" value="' +
        initialTutar.replace(/"/g, '') +
        '"' +
        (birim === 'YUZDE' ? ' max="100"' : '') +
        '>' +
        '<div class="gm-ekstra-birim">' +
        '<button type="button" class="gm-ekstra-birim-btn' +
        (birim === 'TL' ? ' is-active' : '') +
        '" data-birim="TL">₺</button>' +
        '<button type="button" class="gm-ekstra-birim-btn' +
        (birim === 'YUZDE' ? ' is-active' : '') +
        '" data-birim="YUZDE">%</button>' +
        '</div></div>' +
        '<p class="gm-ekstra-hint" id="gm-ekstra-hint">' +
        (birim === 'YUZDE' ? 'Yüzde en fazla %100 olabilir.' : 'Tutarı ₺ olarak girin.') +
        '</p>' +
        '</div></div>',
      width: 420,
      showCancelButton: true,
      confirmButtonText: 'Uygula',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#4f46e5',
      cancelButtonColor: '#94a3b8',
      focusConfirm: false,
      customClass: {
        popup: 'gm-ekstra-swal',
        htmlContainer: 'gm-ekstra-swal-html',
        confirmButton: 'gm-ekstra-swal-confirm',
        cancelButton: 'gm-ekstra-swal-cancel',
      },
      didOpen: function (popup) {
        var inp = popup.querySelector('#gm-ekstra-tutar');
        var chips = popup.querySelector('#gm-ekstra-chips');
        var hint = popup.querySelector('#gm-ekstra-hint');
        function applyBirim(next) {
          birim = next === 'YUZDE' ? 'YUZDE' : 'TL';
          popup.querySelectorAll('.gm-ekstra-birim-btn').forEach(function (b) {
            b.classList.toggle('is-active', b.getAttribute('data-birim') === birim);
          });
          if (chips) chips.innerHTML = ekstraChipsHtml(tip, birim);
          if (inp) {
            if (birim === 'YUZDE') {
              inp.setAttribute('max', '100');
              var v = Number(inp.value);
              if (v > 100) inp.value = '100';
            } else {
              inp.removeAttribute('max');
            }
          }
          if (hint) {
            hint.textContent =
              birim === 'YUZDE' ? 'Yüzde en fazla %100 olabilir.' : 'Tutarı ₺ olarak girin.';
          }
        }
        if (chips) {
          chips.addEventListener('click', function (e) {
            var btn = e.target.closest('[data-val]');
            if (!btn || !inp) return;
            inp.value = btn.getAttribute('data-val') || '';
            inp.focus();
          });
        }
        popup.querySelectorAll('.gm-ekstra-birim-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            applyBirim(btn.getAttribute('data-birim') || 'TL');
          });
        });
        if (inp) {
          inp.addEventListener('input', function () {
            if (birim !== 'YUZDE') return;
            var v = Number(inp.value);
            if (v > 100) inp.value = '100';
            if (v < 0) inp.value = '0';
          });
          setTimeout(function () {
            inp.focus();
            inp.select();
          }, 50);
        }
      },
      preConfirm: function () {
        var popup = Swal.getPopup();
        var inp = popup && popup.querySelector('#gm-ekstra-tutar');
        var tutar = Number(inp && inp.value) || 0;
        if (!(tutar > 0)) {
          Swal.showValidationMessage('Tutar girin');
          return false;
        }
        if (birim === 'YUZDE' && tutar > 100) tutar = 100;
        return { tutar: tutar, birim: birim };
      },
    }).then(function (r) {
      if (!r.isConfirmed || !r.value) return;
      applyMasaEkstraOptimistic(tip, r.value.tutar, r.value.birim);
    });
  }

  function buildIadeSecimFromSelection() {
    state.iadeSecim = {};
    selectedIds().forEach(function (id) {
      var wrap = document.querySelector('.adisyon-kalem-wrap[data-siparis-id="' + id + '"]');
      if (!wrap) return;
      var max = Number(wrap.getAttribute('data-iade-kalan') || wrap.getAttribute('data-adet') || 0);
      if (!(max > 0.0001)) return;
      var ad =
        wrap.getAttribute('data-ad') ||
        ((wrap.querySelector('.adisyon-kalem-ad') && wrap.querySelector('.adisyon-kalem-ad').textContent) ||
          '#' + id);
      state.iadeSecim[id] = {
        siparis_id: Number(id),
        ad: ad,
        adet: 1,
        max: max,
      };
    });
  }

  function kalemIadeModalHtml(seciliSebep) {
    var kalemler = Object.keys(state.iadeSecim).map(function (k) {
      return state.iadeSecim[k];
    });
    var html =
      '<div class="gm-iade-modal">' +
      '<div class="gm-iade-modal__hero">' +
      '<div class="gm-iade-modal__icon" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H12"/></svg>' +
      '</div>' +
      '<div class="gm-iade-modal__eyebrow">Gazi Menü · İade</div>' +
      '<div class="gm-iade-modal__title">Ürün iadesi</div>' +
      '<div class="gm-iade-modal__sub">Sebebi seçin, adedi ayarlayın ve onaylayın</div>' +
      '</div>';
    html +=
      '<div class="gm-iade-modal__section"><p class="gm-iade-modal__label">İade sebebi</p><div class="gm-iade-modal__sebepler">';
    Object.keys(IADE_SEBEPLER).forEach(function (kod) {
      var aktif = seciliSebep === kod ? ' is-active' : '';
      html +=
        '<button type="button" class="iade-sebep-btn' +
        aktif +
        '" data-sebep="' +
        esc(kod) +
        '">' +
        esc(IADE_SEBEPLER[kod]) +
        '</button>';
    });
    html += '</div></div>';
    html +=
      '<div class="gm-iade-modal__section"><p class="gm-iade-modal__label">Ürünler</p><div id="iade-kalem-listesi" class="gm-iade-modal__list">';
    kalemler.forEach(function (k) {
      html +=
        '<div class="iade-kalem-satir" data-iade-sid="' +
        k.siparis_id +
        '"><div class="min-w-0"><div class="iade-kalem-ad">' +
        esc(k.ad) +
        '</div></div><div class="iade-kalem-adet">' +
        '<button type="button" class="iade-adet-btn iade-adet-az" data-sid="' +
        k.siparis_id +
        '">−</button>' +
        '<span class="iade-adet-val" data-sid="' +
        k.siparis_id +
        '">' +
        k.adet +
        '</span>' +
        '<button type="button" class="iade-adet-btn iade-adet-art" data-sid="' +
        k.siparis_id +
        '">+</button></div></div>';
    });
    html += '</div></div>';
    html +=
      '<div class="gm-iade-modal__section"><label class="gm-iade-modal__label" for="iade_aciklama">Açıklama</label>' +
      '<textarea id="iade_aciklama" rows="2" maxlength="500" class="gm-iade-modal__textarea" placeholder="İsteğe bağlı açıklama…"></textarea></div>';
    html += '</div>';
    return html;
  }

  function onIade() {
    if (accessDeny('iade')) return;
    var ids = selectedIds();
    if (!ids.length) {
      if (window.Swal) {
        Swal.fire({
          icon: 'info',
          title: 'İade',
          text: 'İade etmek için adisyondan bir veya daha fazla ürün seçin.',
          confirmButtonColor: '#f43f5e',
        });
      } else toast('İade için adisyondan ürün seçin', 'info');
      return;
    }
    if (isGarsonRole() && adisyonIadeKalanToplam(state.adisyon, {}) <= 1.0001) {
      if (window.Swal) {
        Swal.fire({
          icon: 'warning',
          title: 'Son ürün',
          text: 'Garson masadaki son ürünü iade edemez. En az 1 ürün masada kalmalı.',
          confirmButtonColor: '#f43f5e',
        });
      } else toast('Masada en az 1 ürün kalmalı', 'warning');
      return;
    }
    if (!window.Swal) return;
    buildIadeSecimFromSelection();
    var seciliSebep = '';
    Swal.fire({
      title: '',
      html: kalemIadeModalHtml(''),
      width: 520,
      showCancelButton: true,
      confirmButtonText: 'İadeyi tamamla',
      cancelButtonText: 'Kapat',
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#94a3b8',
      focusConfirm: false,
      customClass: {
        popup: 'gm-iade-swal',
        htmlContainer: 'gm-iade-swal-html',
        confirmButton: 'gm-iade-swal-confirm',
        cancelButton: 'gm-iade-swal-cancel',
      },
      didOpen: function () {
        var popup = Swal.getPopup();
        if (!popup) return;
        popup.querySelectorAll('.iade-sebep-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            seciliSebep = btn.getAttribute('data-sebep') || '';
            popup.querySelectorAll('.iade-sebep-btn').forEach(function (b) {
              b.classList.remove('is-active');
            });
            btn.classList.add('is-active');
          });
        });
        popup.querySelectorAll('.iade-adet-az').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var sid = String(btn.getAttribute('data-sid') || '');
            var item = state.iadeSecim[sid];
            if (!item) return;
            item.adet = Math.max(1, Math.round((item.adet - 1) * 1000) / 1000);
            var el = popup.querySelector('.iade-adet-val[data-sid="' + sid + '"]');
            if (el) el.textContent = String(item.adet);
          });
        });
        popup.querySelectorAll('.iade-adet-art').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var sid = String(btn.getAttribute('data-sid') || '');
            var item = state.iadeSecim[sid];
            if (!item) return;
            item.adet = Math.min(item.max, Math.round((item.adet + 1) * 1000) / 1000);
            var el = popup.querySelector('.iade-adet-val[data-sid="' + sid + '"]');
            if (el) el.textContent = String(item.adet);
          });
        });
      },
      preConfirm: function () {
        if (!seciliSebep) {
          Swal.showValidationMessage('İade sebebini seçin.');
          return false;
        }
        var kalemler = Object.keys(state.iadeSecim).map(function (k) {
          var it = state.iadeSecim[k];
          return { siparis_id: it.siparis_id, adet: it.adet };
        });
        if (garsonIadeMasayiBosaltir(kalemler)) {
          Swal.showValidationMessage('Masada en az 1 ürün kalmalı. Tümünü aynı anda iade edemezsiniz.');
          return false;
        }
        var aciklamaEl = document.getElementById('iade_aciklama');
        return {
          sebep: seciliSebep,
          aciklama: aciklamaEl && aciklamaEl.value ? String(aciklamaEl.value).trim() : '',
          kalemler: kalemler,
        };
      },
    }).then(function (r) {
      if (!r.isConfirmed || !r.value) return;
      var rollback = cloneAdisyon(state.adisyon);
      var ad = cloneAdisyon(state.adisyon);
      var map = {};
      (r.value.kalemler || []).forEach(function (it) {
        map[String(it.siparis_id)] = Number(it.adet) || 0;
      });
      (ad.kalemler || []).forEach(function (k) {
        var want = map[String(k.id)];
        if (!(want > 0)) return;
        if (k.iade) return;
        var ham = Number(k.adet) || 0;
        var prevIade = Number(k.iade_adet) || 0;
        var kalanAdet = Math.max(0, ham - prevIade);
        var iadeAdet = Math.min(kalanAdet, want);
        if (iadeAdet <= 0) return;
        k.iade_adet = Math.round((prevIade + iadeAdet) * 1000) / 1000;
        k.net_adet = Math.round(Math.max(0, ham - k.iade_adet) * 1000) / 1000;
        k.iade_sebep = IADE_SEBEPLER[r.value.sebep] || r.value.sebep || 'İade';
        k.iade_sebep_kod = r.value.sebep || '';
        k.iade_tarih = new Date().toISOString().slice(0, 19).replace('T', ' ');
        k.personel_isim = k.personel_isim || state.personelAd || '';
      });
      ad = api().recomputeAdisyonTotals(ad);
      ad._from_offline = true;
      persistAdisyonLocal(ad);
      state.selected = {};
      state.iadeSecim = {};
      if (window.GmNotify) window.GmNotify.success('İade kaydedildi');
      else toast('İade kaydedildi', 'success');
      var payload = {
        islem: 'kalem_iade',
        masa_id: state.masaId,
        sebep: r.value.sebep,
        aciklama: r.value.aciklama,
        kalemler: JSON.stringify(r.value.kalemler),
      };
      if (shouldUseYerelYazdir()) payload.yerel_yazdir = 1;
      applyPersonelPayload(payload);
      backgroundSiparis(payload, {
        reload: true,
        rollback: rollback,
        queuedToast: true,
        queuedMsg: 'İade yerelde kaydedildi — internet gelince aktarılacak',
        failMsg: 'İade başarısız',
        onOk: function (res) {
          var jobs = (res && res.yerel_print_jobs) || [];
          var hasJobs = Array.isArray(jobs) && jobs.length > 0;
          printYerelJobsFromResponse(res, res && res.mutfak_mesaj).catch(function (e) {
            if (shouldUseYerelYazdir()) {
              toast('Yazıcı: ' + String((e && e.message) || e || 'hata'), 'error');
            }
          });
          if (shouldUseYerelYazdir() && !hasJobs && res && res.mutfak_fis === false && res.mutfak_mesaj) {
            toast(String(res.mutfak_mesaj), 'error');
          }
          if (!shouldUseYerelYazdir() && res && res.kuyruk_ids && res.kuyruk_ids.length) {
            toast(res.mutfak_mesaj || 'İade fişi mutfak kuyruğuna gönderildi', 'success');
          } else if (!shouldUseYerelYazdir() && res && res.mutfak_fis && res.mutfak_mesaj) {
            toast(res.mutfak_mesaj, 'success');
          }
        },
      });
    });
  }

  function onBol() {
    if (accessDeny('bol')) return;
    var kalan = Number((state.adisyon && (state.adisyon.kalan_tutar || state.adisyon.toplam)) || 0);
    if (kalan <= 0.009) {
      toast('Bölünecek tutar yok', 'info');
      return;
    }
    if (!window.Swal) return;
    Swal.fire({
      title: 'Hesabı Böl',
      html:
        '<p>Kalan: <strong>' +
        fmtTl(kalan) +
        ' ₺</strong></p>' +
        '<label style="font-size:12px;font-weight:700">Kişi sayısı</label>' +
        '<input id="gm-bol-kisi" type="number" min="2" max="20" value="2" class="swal2-input">' +
        '<p id="gm-bol-pay" style="margin-top:8px;font-weight:700"></p>',
      showCancelButton: true,
      confirmButtonText: 'Ödeme ekranına geç',
      cancelButtonText: 'Kapat',
      confirmButtonColor: '#1976d2',
      didOpen: function (popup) {
        var inp = popup.querySelector('#gm-bol-kisi');
        var payEl = popup.querySelector('#gm-bol-pay');
        var upd = function () {
          var k = Math.max(2, Number(inp.value) || 2);
          if (Number(inp.value) < 2) inp.value = '2';
          var pay = Math.round((kalan / k) * 100) / 100;
          payEl.textContent = 'Kişi başı ≈ ' + fmtTl(pay) + ' ₺';
        };
        inp.addEventListener('input', upd);
        upd();
      },
      preConfirm: function () {
        var k = Math.max(2, Number(document.getElementById('gm-bol-kisi').value) || 2);
        return Math.round((kalan / k) * 100) / 100;
      },
    }).then(function (r) {
      if (!r.isConfirmed) return;
      selfServisOdemeOnAdimiYap(function (ssEk) {
        openPayModal(r.value, ssEk);
      });
    });
  }

  function buildLocalAdisyonPrintJob() {
    var ad = state.adisyon || {};
    var kalemler = [].concat(Array.isArray(ad.kalemler) ? ad.kalemler : [], Array.isArray(state.draftItems) ? state.draftItems : []);
    var satirlar = [];
    var ara = 0;
    var servis = 0;
    var bahsis = 0;
    var indirim = 0;
    kalemler.forEach(function (k) {
      if (!k) return;
      var tip = String(k.ekstra_tip || k.tip || 'normal');
      if (tip === 'servis') {
        servis += Number(k.fiyat) || 0;
        return;
      }
      if (tip === 'bahsis') {
        bahsis += Number(k.fiyat) || 0;
        return;
      }
      if (tip === 'indirim') {
        indirim += Math.abs(Number(k.fiyat) || 0);
        return;
      }
      if (tip && tip !== 'normal') return;
      if (k.iade || String(k.durum) === 'odendi') return;
      var ham = Number(k.adet) || 1;
      var adet = kalemNetAdet(k);
      if (adet <= 0.0001) return;
      var fiyat = Number(k.fiyat) || 0;
      var ind = Number(k.indirim_tutar) || 0;
      if (ham > 0 && adet < ham && ind > 0) {
        ind = Math.round(ind * (adet / ham) * 100) / 100;
      }
      var tutar = Math.max(0, fiyat * adet - ind);
      if (tutar <= 0.009 && adet < 1) return;
      ara += Math.max(0, fiyat * adet);
      indirim += ind;
      satirlar.push({
        ad: String(k.urun_adi || k.ad || k.nargile_adi || 'Ürün'),
        adet: adet,
        tutar: Math.max(0, fiyat * adet - ind),
        varyasyon_ozet: String(k.varyasyon_ozet || ''),
        opsiyonlar: String(k.kalem_notu || k.not || ''),
      });
    });
    if (!satirlar.length) return null;
    // Ekrandaki özet ile aynı tutarlar (kalemlerden gelen yedek)
    if (ad.ara_toplam != null && ad.ara_toplam !== '') {
      var araUi = Number(ad.ara_toplam);
      if (Number.isFinite(araUi)) ara = araUi;
    }
    if (ad.servis_ucreti != null && ad.servis_ucreti !== '') {
      var srvUi = Number(ad.servis_ucreti);
      if (Number.isFinite(srvUi)) servis = srvUi;
    }
    if (ad.bahsis_ucreti != null && ad.bahsis_ucreti !== '') {
      var bhsUi = Number(ad.bahsis_ucreti);
      if (Number.isFinite(bhsUi)) bahsis = bhsUi;
    }
    if (ad.genel_indirim != null && ad.genel_indirim !== '') {
      var indUi = Number(ad.genel_indirim);
      if (Number.isFinite(indUi)) indirim = indUi;
    }
    var toplam = Math.max(0, ara + servis + bahsis - indirim);
    if (ad.acik_toplam != null && ad.acik_toplam !== '') {
      var acikUi = Number(ad.acik_toplam);
      if (Number.isFinite(acikUi)) toplam = Math.max(0, acikUi);
    }
    var now = new Date();
    var pad = function (n) {
      return (n < 10 ? '0' : '') + n;
    };
    var tarih =
      pad(now.getDate()) +
      '.' +
      pad(now.getMonth() + 1) +
      '.' +
      now.getFullYear() +
      ' ' +
      pad(now.getHours()) +
      ':' +
      pad(now.getMinutes());
    var isletme =
      (bootCacheIsletmeAdi && bootCacheIsletmeAdi()) ||
      window.GM_ISLETME_ADI ||
      'Gazi Menü';
    return {
      v: 1,
      kind: 'masa_adisyon',
      payload: {
        v: 3,
        tip: 'adisyon',
        isletme: isletme,
        masa: state.masaAdi || 'Masa #' + state.masaId,
        tarih: tarih,
        satirlar: satirlar,
        ara_toplam: ara,
        servis: servis,
        bahsis: bahsis,
        indirim: indirim,
        toplam: toplam,
      },
    };
  }

  /** Yazdır: yazıcı ayarı sunucudan, fiş içeriği yerel (toplamlar dahil). */
  function withLocalAdisyonVisual(job) {
    var local = localPrintJobFromAdisyon();
    if (!local || !local.print_job) {
      if (job && typeof job === 'object') {
        job.prefer_visual = true;
        job.pdf_mode = false;
        job.pdf_b64 = '';
      }
      return job;
    }
    var out = Object.assign({}, job || {}, {
      print_job: local.print_job,
      prefer_visual: true,
      pdf_mode: false,
      pdf_b64: '',
      // Native yerel şablon baskın — sunucu ESC/POS / HTML ezmesin
      html: '',
      escpos_b64: '',
      metin: '',
      raster_cache_key: local.raster_cache_key || '',
    });
    return enrichYerelPrintJob(out);
  }

  function bootCacheIsletmeAdi() {
    try {
      var boot = null;
      // bootstrap remember — GmLocalApi içinden okunmaz; DOM / global
      if (window.GM_ISLETME_ADI) return String(window.GM_ISLETME_ADI);
      var el = document.getElementById('kd-isletme');
      if (el && el.textContent) return String(el.textContent).trim();
    } catch (e) {
      /* ignore */
    }
    return '';
  }

  function printPayloadFromRes(res) {
    if (!res) return null;
    var job = {
      print_job: res.print_job || null,
      metin: res.metin || '',
      escpos_b64: res.escpos_b64 || '',
      html: res.html || '',
      // Yazdır: panel fiş ESC/POS/HTML — pdf_mode termal şablonu eziyordu
      pdf_mode: false,
      pdf_b64: '',
      yazici_adi: res.yazici_adi || '',
      win32_printer: res.win32_printer || '',
      yazici_ip: res.yazici_ip || '',
      yazici_port: res.yazici_port || 9100,
      paper_chars: res.paper_chars || 42,
      yazici_id: res.yazici_id || 0,
      prefer_visual: true,
    };
    return enrichYerelPrintJob(job);
  }

  /** Sunucu fiş şablonu (escpos_b64/html) — hesap Yazdır */
  function fetchSunucuYazdirJob() {
    return api()
      .postForm(
        '/islem/siparis-islem.php',
        {
          islem: 'yazdir',
          masa_id: state.masaId,
          yerel_yazdir: 1,
        },
        { timeoutMs: 8000 }
      )
      .then(function (res) {
        if (!res || res.durum !== 'tamam') {
          var err = new Error((res && res.mesaj) || 'yazdırılamadı');
          err.res = res;
          throw err;
        }
        if (api().rememberPrinterPrefs) api().rememberPrinterPrefs(res);
        var job = printPayloadFromRes(res);
        if (!yerelPrintPayloadGecerli(job)) {
          throw new Error('sablon_yok');
        }
        return job;
      });
  }

  function adisyonPrintFingerprint() {
    var ad = state.adisyon || {};
    var parts = [
      String(ad.kalan_tutar || ''),
      String(ad.toplam || ''),
      String(ad.odenen_tutar || ''),
      String(ad.servis_ucreti || ''),
      String(ad.bahsis_ucreti || ''),
      String((ad.kalemler || []).length),
    ];
    (ad.kalemler || []).forEach(function (k) {
      parts.push(
        [
          k.id,
          k.adet,
          k.durum,
          k.fiyat,
          k.indirim_tutar || 0,
          k.urun_adi || k.ad || '',
        ].join(':')
      );
    });
    return parts.join('|');
  }

  /** Adisyon açıkken fiş bitmap'ini arka planda hazırla — Yazdır ≈ anında TCP */
  function warmYazdirCache() {
    if (!shouldUseYerelYazdir() || !state.masaId || state.destroyed) return;
    var ad = state.adisyon || {};
    if (!(ad.kalemler || []).length) return;
    var fp = adisyonPrintFingerprint();
    var localJob = localPrintJobFromAdisyon();
    if (localJob && yerelPrintPayloadGecerli(localJob)) {
      if (!(state.yazdirCache && state.yazdirCache.fp === fp && state.yazdirCache.job)) {
        state.yazdirCache = { fp: fp, job: localJob, at: Date.now() };
      }
      warmPrintRasterJob(localJob);
    }
    // Yazıcı tercihi güncellemesi (opsiyonel, basımı bloklamaz)
    if (api().isPanelLikelyOffline && api().isPanelLikelyOffline()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (state.yazdirCache && state.yazdirCache.warmingPrefs === fp) return;
    state.yazdirCache = Object.assign({}, state.yazdirCache || {}, { warmingPrefs: fp });
    fetchSunucuYazdirJob()
      .then(function (job) {
        if (state.destroyed) return;
        if (adisyonPrintFingerprint() !== fp) return;
        var merged = withLocalAdisyonVisual(job || {});
        state.yazdirCache = { fp: fp, job: merged, at: Date.now() };
        warmPrintRasterJob(merged);
      })
      .catch(function () {
        if (state.yazdirCache && state.yazdirCache.warmingPrefs === fp) {
          delete state.yazdirCache.warmingPrefs;
        }
      });
  }

  function onYazdir() {
    var canLocal = canLocalPrint();
    var useLocal = shouldUseYerelYazdir();

    function printErrMsg(e) {
      if (api().yerelPrintErrorMessage) return api().yerelPrintErrorMessage(e);
      return String((e && e.message) || e || 'hata');
    }

    function bas(payload, okMsg, notifyImmediately) {
      if (notifyImmediately !== false) {
        toast(okMsg || 'Yazıcıya gönderildi', 'success');
      }
      return api()
        .printLocal(payload)
        .catch(function (e) {
          toast('Yazıcı: ' + printErrMsg(e), 'error');
        });
    }

    function tryOfflineLocalPrint() {
      var job = localPrintJobFromAdisyon();
      if (!yerelPrintPayloadGecerli(job)) {
        toast('Yazdırılacak kalem yok', 'error');
        return Promise.reject(new Error('sablon_yok'));
      }
      job = withLocalAdisyonVisual(job);
      return bas(job, 'Yazıcıya gönderildi');
    }

    function isOfflineNow() {
      return (
        (api().isPanelLikelyOffline && api().isPanelLikelyOffline()) ||
        (typeof navigator !== 'undefined' && navigator.onLine === false)
      );
    }

    /** Online: sunucudan gelen veritabanı HTML şablonu ile anında bas */
    function localBasSunucuSablon() {
      var localJob = localPrintJobFromAdisyon();
      if (localJob && yerelPrintPayloadGecerli(localJob)) {
        bas(localJob, 'Yazıcıya gönderildi');
      }

      if (isOfflineNow()) return Promise.resolve();

      return fetchSunucuYazdirJob()
        .then(function (serverJob) {
          if (!serverJob) return;
          var fp = adisyonPrintFingerprint();
          serverJob = withLocalAdisyonVisual(serverJob);
          state.yazdirCache = { fp: fp, job: serverJob, at: Date.now() };
          if (yerelPrintPayloadGecerli(serverJob)) {
            bas(serverJob, 'Yazıcıya gönderildi');
          }
        })
        .catch(function () {
          try {
            if (api().markPanelUnreachable) api().markPanelUnreachable();
          } catch (eM) {
            /* ignore */
          }
        });
    }

    if (!useLocal && canLocal && prefersAgentKitchenPrint()) {
      toast('Mutfak ajanı modu — yerel yazıcıya basılmaz (Ayarlar > Yerel yazdır)', 'info');
    }

    // Yerel: kayıtlı yazıcı + yerel fiş — sunucu beklemeden bas
    if (useLocal) {
      var fp = adisyonPrintFingerprint();
      var cached = state.yazdirCache;
      if (
        cached &&
        cached.fp === fp &&
        cached.job &&
        yerelPrintPayloadGecerli(cached.job)
      ) {
        var cachedJob = withLocalAdisyonVisual(cached.job);
        bas(cachedJob, 'Yazıcıya gönderildi');
        state.yazdirCache = null;
        warmYazdirCache();
        return;
      }

      // Yazıcı IP/adı localStorage + bootstrap'tan; fiş yerel — ağ gecikmesi yok
      tryOfflineLocalPrint().catch(function () {});
      warmYazdirCache();
      return;
    }

    // Ajan modu: kuyruğa al (offline outbox), UI beklemesin
    toast('Mutfak ajanına gönderiliyor…', 'info');
    var yazPayload = { islem: 'yazdir', masa_id: state.masaId };
    if (api().ensureClientOpId) api().ensureClientOpId(yazPayload);
    api()
      .postForm('/islem/siparis-islem.php', yazPayload)
      .then(function (r) {
        toast(
          r && r.durum === 'tamam' ? r.mesaj || 'Yazdırma kuyruğa alındı' : (r && r.mesaj) || 'Yazdırılamadı',
          r && r.durum === 'tamam' ? 'success' : 'error'
        );
      })
      .catch(function () {
        api()
          .enqueueMutation({ path: '/islem/siparis-islem.php', fields: yazPayload })
          .then(function () {
            toast('Yazdırma sıraya alındı — internet gelince ajan basacak', 'info');
            try {
              api().flushOutbox();
            } catch (e) {
              /* ignore */
            }
          });
        if (shouldUseYerelYazdir()) {
          tryOfflineLocalPrint().catch(function () {});
        }
      });
  }

  function seciliOdemeOzeti() {
    var ids = selectedIds();
    if (!ids.length) return null;
    var kalemler = [];
    var tutar = 0;
    var adlar = [];
    (state.adisyon && state.adisyon.kalemler ? state.adisyon.kalemler : []).forEach(function (k) {
      var sid = String(k.id || '');
      if (!state.selected[sid]) return;
      if (k.iade || String(k.durum) === 'odendi') return;
      if (String(k.ekstra_tip || 'normal') !== 'normal') return;
      var ham = Number(k.adet) || 1;
      var adet = kalemNetAdet(k);
      if (adet <= 0.0001) return;
      var fiyat = Number(k.fiyat) || 0;
      var indirim = Number(k.indirim_tutar) || 0;
      if (ham > 0 && adet < ham && indirim > 0) {
        indirim = Math.round(indirim * (adet / ham) * 100) / 100;
      }
      var satirNet = Math.max(0, fiyat * adet - indirim);
      if (satirNet <= 0.009) return;
      kalemler.push({ id: Number(k.id), adet: adet });
      tutar += satirNet;
      adlar.push(String(k.urun_adi || k.ad || 'Ürün'));
    });
    if (!kalemler.length) return null;
    return {
      kalemler: kalemler,
      tutar: Math.round(tutar * 100) / 100,
      adlar: adlar,
    };
  }

  function openPayModal(prefillTutar, ssEk) {
    ssEk = ssEk || {};
    var prefill = Number(prefillTutar);
    if (!isFinite(prefill) || prefill <= 0.009) prefill = null;
    odemeModalPrefillTutar = prefill;
    var tutar = masaKalanTutarOku();
    if (tutar.kalan <= 0.009 && tutar.toplam <= 0.009) {
      if (!window.Swal) return;
      Swal.fire({
        title: 'Ödenecek tutar yok',
        text: 'Hesap zaten ₺0. Adisyon doğrudan kapatılsın mı?',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Evet, Kapat',
        cancelButtonText: 'Vazgeç',
        confirmButtonColor: '#10b981',
      }).then(function (r) {
        if (r.isConfirmed) onClose(true);
      });
      return;
    }
    if (!window.Swal) return;
    state.vkmKapatBusy = false;

    var ad = state.adisyon || {};
    var kalanLocal =
      Number(ad.kalan_tutar != null ? ad.kalan_tutar : ad.toplam) || tutar.kalan || 0;
    var satirlar = (ad.kalemler || []).filter(function (k) {
      return !k.iade && String(k.durum) !== 'odendi' && String(k.ekstra_tip || 'normal') === 'normal';
    });
    if (!satirlar.length && kalanLocal <= 0.009) {
      onClose(true);
      return;
    }

    var secili = seciliOdemeOzeti();
    var odenecek = secili
      ? secili.tutar
      : prefill != null
        ? Math.min(prefill, kalanLocal)
        : kalanLocal;
    // Böl / avans: tutar alanı açık olsun
    var avansMod = !secili && (!!state.okcAvansOdemeAktif || prefill != null);
    var odeBaslik = secili
      ? 'Seçili ürünleri öde (' + secili.kalemler.length + ')'
      : prefill != null
        ? 'Bölünmüş ödeme'
        : avansMod
          ? 'Ödeme al / Avans'
          : 'Hesabı kapat / Ödeme al';
    var odeOzet = secili
      ? '<div style="font-size:12px;color:#64748b;margin-top:6px">' +
        esc(secili.adlar.slice(0, 4).join(', ')) +
        (secili.adlar.length > 4 ? '…' : '') +
        '</div>'
      : prefill != null
        ? '<div style="font-size:12px;color:#64748b;margin-top:6px">Kişi payı önceden dolduruldu — dilerseniz değiştirin.</div>'
        : avansMod
          ? '<div style="font-size:12px;color:#64748b;margin-top:6px">Numpad ile tüm tutarı veya istediğiniz avans tutarını girin.</div>'
          : '<div style="font-size:12px;color:#64748b;margin-top:6px">Tüm kalan hesap. Avans kapalı — ürün seçerek kısmi ödeyin.</div>';

    var defaultTip =
      (state.odemeYontemleri[0] && state.odemeYontemleri[0].kod) || 'nakit';
    // Seçili kalemde parçalı yok; tüm hesapta opsiyonel
    var prevParcali = state.odemeParcaliAktif;
    if (secili) state.odemeParcaliAktif = false;
    var tipHtml = odemeButonlariHtml('odeme-tip-btn', secili ? 2 : 3);
    state.odemeParcaliAktif = prevParcali;

    var numpadHtml = '';
    if (avansMod) {
      numpadHtml =
        '<div>' +
        '<label class="text-xs font-bold mb-1 block" style="font-size:12px;font-weight:700;display:block;margin-bottom:4px">Hızlı tutar</label>' +
        '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px">' +
        '<button type="button" class="hizli-tutar-btn" data-mode="tumu" style="padding:10px;border-radius:12px;border:1px solid #a7f3d0;background:#ecfdf5;color:#047857;font-weight:900;font-size:12px">TÜMÜ</button>' +
        '<button type="button" class="hizli-tutar-btn" data-add="10" style="padding:10px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;color:#475569;font-weight:900;font-size:12px">+10</button>' +
        '<button type="button" class="hizli-tutar-btn" data-add="50" style="padding:10px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;color:#475569;font-weight:900;font-size:12px">+50</button>' +
        '</div>' +
        '<label class="text-xs font-bold mb-1 block" style="font-size:12px;font-weight:700">Ödenecek tutar</label>' +
        '<input type="number" id="swal_odenecek_tutar" min="0" step="0.01" inputmode="decimal" ' +
        'style="width:100%;border:1px solid #e2e8f0;border-radius:12px;padding:14px;font-size:22px;font-weight:900;text-align:center" ' +
        'placeholder="0.00" value="' +
        esc(Number(odenecek).toFixed(2)) +
        '">' +
        '<div id="odeme-numpad" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px">' +
        [1, 2, 3, 4, 5, 6, 7, 8, 9]
          .map(function (n) {
            return (
              '<button type="button" class="pad-key" style="padding:14px;border-radius:12px;border:0;background:#f1f5f9;font-weight:900;font-size:16px">' +
              n +
              '</button>'
            );
          })
          .join('') +
        '<button type="button" class="pad-clear" style="padding:14px;border-radius:12px;border:0;background:#fffbeb;color:#b45309;font-weight:900">Temizle</button>' +
        '<button type="button" class="pad-key" style="padding:14px;border-radius:12px;border:0;background:#f1f5f9;font-weight:900;font-size:16px">0</button>' +
        '<button type="button" class="pad-del" style="padding:14px;border-radius:12px;border:0;background:#fff1f2;color:#be123c;font-weight:900">Sil</button>' +
        '</div></div>';
    }

    Swal.fire({
      title: odeBaslik,
      width: avansMod ? 560 : 520,
      html:
        '<div class="text-left space-y-3" style="text-align:left">' +
        '<div class="bg-slate-50 border rounded-xl p-3 text-sm font-bold" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;font-weight:700;font-size:14px">Kalan: <span style="color:#059669">' +
        formatTL(odenecek) +
        '</span>' +
        odeOzet +
        '</div>' +
        '<div><label class="text-xs font-bold mb-1 block" style="font-size:12px;font-weight:700;display:block;margin-bottom:4px">Ödeme Tipi</label>' +
        tipHtml +
        '<input type="hidden" id="swal_odeme_tipi" value="' +
        esc(defaultTip) +
        '"></div>' +
        '<div id="odeme_aciklama_wrap" class="hidden" style="display:none">' +
        '<label class="text-xs font-bold mb-1 block" style="font-size:12px;font-weight:700">Ödeme Açıklaması</label>' +
        '<input type="text" id="swal_odeme_aciklama" maxlength="240" class="w-full border rounded-xl p-3 text-sm" style="width:100%;border:1px solid #e2e8f0;border-radius:12px;padding:12px" placeholder="Zorunlu açıklama">' +
        '</div>' +
        numpadHtml +
        (!secili
          ? '<div id="parcali_wrap" class="hidden grid grid-cols-2 gap-2" style="display:none;grid-template-columns:repeat(2,1fr);gap:8px">' +
            '<div><label class="text-xs font-bold" style="font-size:12px;font-weight:700">Nakit</label>' +
            '<input type="number" id="parcali_nakit" min="0" step="0.01" class="w-full border rounded-xl p-2 text-sm" style="width:100%;border:1px solid #e2e8f0;border-radius:12px;padding:8px" value="0"></div>' +
            '<div><label class="text-xs font-bold" style="font-size:12px;font-weight:700">Kart</label>' +
            '<input type="number" id="parcali_kart" min="0" step="0.01" class="w-full border rounded-xl p-2 text-sm" style="width:100%;border:1px solid #e2e8f0;border-radius:12px;padding:8px" value="0"></div>' +
            '</div>'
          : '') +
        (gmYerelPavoVarMi() && String(window.GM_OKC_MARKA || '').toLowerCase() !== 'beko'
          ? '<div style="font-size:11px;font-weight:700;color:#4f46e5;margin-top:8px">' +
            (avansMod
              ? 'Pavo: avans Start → nakit/kart ayrı → Finalize (e-faturada birleşir)'
              : 'Pavo: parçalıda nakit ve kart ayrı tahsil edilir, e-arşivde ikisi de görünür') +
            '</div>'
          : String(window.GM_OKC_MARKA || '').toLowerCase() === 'beko'
            ? '<div style="font-size:11px;font-weight:700;color:#4f46e5;margin-top:8px">' +
              (avansMod
                ? 'Beko: her kısmi ödeme Avans (9000); hepsi bitince ürün fişi (nakit/kart dökümü)'
                : 'Beko: parçalı tek seferde → ürün fişi; ayrı ayrı ödemeler → avans + son ürün fişi') +
              '</div>'
            : '') +
        '</div>',
      showCancelButton: true,
      confirmButtonText: 'Ödeme Al',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#4f46e5',
      didOpen: function () {
        var popup = Swal.getPopup();
        var q = function (sel) {
          return popup ? popup.querySelector(sel) : document.querySelector(sel);
        };
        var updateUI = function () {
          var t = (q('#swal_odeme_tipi') && q('#swal_odeme_tipi').value) || 'nakit';
          var parcali = q('#parcali_wrap');
          if (parcali) {
            var showP = t === 'parcali';
            parcali.classList.toggle('hidden', !showP);
            parcali.style.display = showP ? 'grid' : 'none';
          }
          var acWrap = q('#odeme_aciklama_wrap');
          if (acWrap) {
            var showA = odemeAciklamaZorunluMu(t);
            acWrap.classList.toggle('hidden', !showA);
            acWrap.style.display = showA ? '' : 'none';
          }
        };
        if (popup) {
          var vkmNakitTapAt = 0;
          var vkmNakitLastStart = 0;
          var vkmNakitCiftTikBaslat = function (btn) {
            if (state.vkmKapatBusy) {
              toast('VKM işlemi zaten sürüyor', 'info');
              return;
            }
            state.vkmKapatBusy = true;
            btn.style.background = '#facc15';
            btn.style.color = '#713f12';
            btn.style.borderColor = '#ca8a04';
            btn.style.boxShadow =
              '0 0 0 4px rgba(250,204,21,.7), 0 0 22px 6px rgba(250,204,21,.95)';
            window.setTimeout(function () {
              try {
                if (window.Swal && Swal.isVisible && Swal.isVisible()) Swal.close();
              } catch (eClose) {
                /* ignore */
              }
              doVkmNakitKapat();
              try {
                btn.style.boxShadow = '';
              } catch (eGlow) {
                /* ignore */
              }
            }, 280);
          };
          popup.querySelectorAll('.odeme-tip-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
              var tipInp = q('#swal_odeme_tipi');
              var v = this.getAttribute('data-tip') || 'nakit';
              if (tipInp) tipInp.value = v;
              popup.querySelectorAll('.odeme-tip-btn').forEach(function (b) {
                b.style.background = '#fff';
                b.style.color = '#475569';
                b.style.borderColor = '#e2e8f0';
                b.style.boxShadow = '';
                b.classList.remove('bg-indigo-600', 'text-white');
                b.classList.add('bg-white', 'text-slate-600');
              });
              this.style.background = '#4f46e5';
              this.style.color = '#fff';
              this.style.borderColor = '#4f46e5';
              this.classList.add('bg-indigo-600', 'text-white');
              this.classList.remove('bg-white', 'text-slate-600');
              updateUI();
              if (!odemeNakitMi(v)) return;
              var now = Date.now();
              if (now - vkmNakitLastStart < 900) return;
              if (now - vkmNakitTapAt < 480) {
                vkmNakitTapAt = 0;
                vkmNakitLastStart = now;
                vkmNakitCiftTikBaslat(this);
                return;
              }
              vkmNakitTapAt = now;
            });
            btn.addEventListener('dblclick', function (ev) {
              ev.preventDefault();
              ev.stopPropagation();
              var v = this.getAttribute('data-tip') || 'nakit';
              if (!odemeNakitMi(v)) return;
              var now = Date.now();
              if (now - vkmNakitLastStart < 900) return;
              vkmNakitTapAt = 0;
              vkmNakitLastStart = now;
              vkmNakitCiftTikBaslat(this);
            });
          });
          if (avansMod) {
            popup.querySelectorAll('#odeme-numpad .pad-key').forEach(function (btn) {
              btn.addEventListener('click', function () {
                var inp = q('#swal_odenecek_tutar');
                if (!inp) return;
                if (inp.dataset.fresh === '1') {
                  inp.value = '';
                  inp.dataset.fresh = '0';
                }
                inp.value = String(inp.value || '') + String(btn.textContent || '');
              });
            });
            var padClear = popup.querySelector('#odeme-numpad .pad-clear');
            if (padClear) {
              padClear.addEventListener('click', function () {
                var inp = q('#swal_odenecek_tutar');
                if (inp) inp.value = '';
              });
            }
            var padDel = popup.querySelector('#odeme-numpad .pad-del');
            if (padDel) {
              padDel.addEventListener('click', function () {
                var inp = q('#swal_odenecek_tutar');
                if (!inp) return;
                inp.value = String(inp.value || '').slice(0, -1);
              });
            }
            popup.querySelectorAll('.hizli-tutar-btn').forEach(function (btn) {
              btn.addEventListener('click', function () {
                var inp = q('#swal_odenecek_tutar');
                if (!inp) return;
                inp.dataset.fresh = '0';
                if ((this.getAttribute('data-mode') || '') === 'tumu') {
                  inp.value = Number(odenecek).toFixed(2);
                  return;
                }
                var addVal = parseFloat(this.getAttribute('data-add') || '0');
                if (addVal > 0) {
                  var cur = parseTrMoney(inp.value);
                  inp.value = (cur + addVal).toFixed(2);
                }
              });
            });
            var tutInp = q('#swal_odenecek_tutar');
            if (tutInp) tutInp.dataset.fresh = '1';
          }
        }
        updateUI();
      },
      preConfirm: function () {
        var popup = Swal.getPopup();
        var q = function (sel) {
          return popup ? popup.querySelector(sel) : document.querySelector(sel);
        };
        var odeme_tipi = (q('#swal_odeme_tipi') && q('#swal_odeme_tipi').value) || 'nakit';
        var payload = {
          islem: 'odeme_al',
          masa_id: state.masaId,
          odeme_tipi: odeme_tipi,
        };
        if (secili) {
          payload.odeme_modu = 'secili';
          payload.kalemler = JSON.stringify(secili.kalemler);
          payload.tutar = secili.tutar;
        } else if (avansMod) {
          payload.odeme_modu = 'tutar';
          var tutar = parseTrMoney(q('#swal_odenecek_tutar') && q('#swal_odenecek_tutar').value);
          if (tutar <= 0) {
            Swal.showValidationMessage('Geçerli bir tutar girin.');
            return false;
          }
          if (tutar > odenecek + 0.009) {
            tutar = odenecek;
          }
          payload.tutar = Math.round(tutar * 100) / 100;
        } else {
          payload.odeme_modu = 'tumu';
          // Kalan tutarı her zaman yaz — PHP/POS tam sepet (910) sanmasın
          payload.tutar = Math.round(odenecek * 100) / 100;
        }
        if (odeme_tipi === 'parcali') {
          if (secili) {
            Swal.showValidationMessage('Seçili ürünlerde parçalı ödeme yok. Nakit veya kart seçin.');
            return false;
          }
          payload.nakit_tutar = parseTrMoney(q('#parcali_nakit') && q('#parcali_nakit').value);
          payload.kart_tutar = parseTrMoney(q('#parcali_kart') && q('#parcali_kart').value);
          if (payload.nakit_tutar + payload.kart_tutar <= 0) {
            Swal.showValidationMessage('Parçalı ödeme için nakit/kart tutarı girin.');
            return false;
          }
          payload.tutar =
            Math.round((payload.nakit_tutar + payload.kart_tutar) * 100) / 100;
          if (!avansMod && Math.abs(payload.tutar - odenecek) > 0.05) {
            Swal.showValidationMessage('Parçalı toplam kalan tutara eşit olmalı (' + formatTL(odenecek) + ').');
            return false;
          }
          if (avansMod) {
            payload.odeme_modu = 'tutar';
            if (payload.tutar > odenecek + 0.009) {
              Swal.showValidationMessage('Tutar kalan bakiyeden fazla olamaz.');
              return false;
            }
          }
        }
        if (odemeAciklamaZorunluMu(odeme_tipi)) {
          var ac = ((q('#swal_odeme_aciklama') && q('#swal_odeme_aciklama').value) || '').trim();
          if (!ac) {
            Swal.showValidationMessage('Bu ödeme yöntemi için açıklama zorunludur.');
            return false;
          }
          payload.odeme_aciklama = ac;
        }
        if (ssEk && ssEk.self_servis_musteri_adi) {
          payload.self_servis_musteri_adi = ssEk.self_servis_musteri_adi;
        }
        return payload;
      },
    }).then(function (r) {
      if (!r.isConfirmed || !r.value) return;
      doPayPayload(r.value);
    });
  }

  function onPay() {
    if (accessDeny('odeme')) return;
    selfServisOdemeOnAdimiYap(function (ssEk) {
      openPayModal(0, ssEk);
    });
  }

  function vkmModulKapaliYaniti(msg) {
    var t = String(msg || '').toLowerCase();
    return t.indexOf('vkm') !== -1 && (t.indexOf('kapal') !== -1 || t.indexOf('tanımlı') !== -1 || t.indexOf('tanimli') !== -1);
  }

  function vkmModuluYereldeKapat() {
    try {
      if (window.GM_MODULE_STATES && typeof window.GM_MODULE_STATES === 'object') {
        window.GM_MODULE_STATES.vkm = false;
      }
    } catch (eOff) {
      /* ignore */
    }
  }

  /** Öde Al → Nakit çift tık: POS/ÖKC yok, VKM kaydı. Seçili üründe iskonto + VKM; değilse tüm hesap. */
  function doVkmNakitKapat() {
    if (accessDeny('odeme')) {
      state.vkmKapatBusy = false;
      return;
    }
    // ÖKC 1103 / bekleyen satış state.busy'yi kilitli bırakabiliyor; VKM bağımsız.
    state.busy = false;
    var secili = seciliOdemeOzeti();
    var kalan = 0;
    try {
      kalan = Number((masaKalanTutarOku() || {}).kalan) || 0;
    } catch (eK) {
      kalan = 0;
    }
    var finishClose = function () {
      state.pendingKapatYontem = 'vkm';
      state.vkmKapatBusy = false;
      onClose(true);
    };
    if (!secili && kalan <= 0.009) {
      finishClose();
      return;
    }
    if (secili && !(secili.tutar > 0.009)) {
      state.vkmKapatBusy = false;
      toast('Seçili üründe VKM uygulanacak tutar yok', 'info');
      return;
    }
    state.busy = true;
    var payload = {
      islem: 'odeme_al',
      masa_id: state.masaId,
      odeme_tipi: 'nakit',
      okc_atla: 1,
      vkm: 1,
    };
    var rollback = null;
    try {
      if (secili) {
        payload.odeme_modu = 'secili';
        payload.kalemler = JSON.stringify(secili.kalemler);
        payload.tutar = secili.tutar;
        rollback = cloneAdisyon(state.adisyon);
        try {
          var nextIkram = localApplyMasaEkstraAdd('indirim', secili.tutar);
          if (nextIkram) {
            persistAdisyonLocal(nextIkram);
            state.selected = {};
            syncSecimActionButtons(appRoot() || document);
          }
        } catch (eOpt) {
          rollback = null;
        }
      } else {
        payload.odeme_modu = 'tumu';
        payload.tutar = Math.round(kalan * 100) / 100;
      }
      if (typeof applyPersonelPayload === 'function') applyPersonelPayload(payload);
      if (api().ensureClientOpId) api().ensureClientOpId(payload);
    } catch (ePrep) {
      state.busy = false;
      state.vkmKapatBusy = false;
      Swal.fire('Hata', (ePrep && ePrep.message) || 'VKM hazırlanamadı.', 'error');
      return;
    }
    api()
      .postForm('/islem/siparis-islem.php', payload)
      .then(function (odeme) {
        state.busy = false;
        if (!odeme || odeme.durum !== 'tamam') {
          state.vkmKapatBusy = false;
          if (rollback) persistAdisyonLocal(rollback);
          if (vkmModulKapaliYaniti(odeme && odeme.mesaj)) {
            vkmModuluYereldeKapat();
            toast((odeme && odeme.mesaj) || 'VKM bu işletmede kapalı', 'error');
            return;
          }
          Swal.fire('Hata', (odeme && odeme.mesaj) || 'VKM ödeme alınamadı.', 'error');
          return;
        }
        var kalanSon = parseFloat(odeme.kalan_tutar || 0) || 0;
        if (odeme.kapanabilir === true || kalanSon <= 0.009) {
          finishClose();
          return;
        }
        state.vkmKapatBusy = false;
        try {
          loadAdisyon(appRoot(), { silent: true, remoteOnly: true });
        } catch (eL) {
          /* ignore */
        }
        var vkmTutar = Number(odeme.odenen_tutar);
        if (!isFinite(vkmTutar) || vkmTutar <= 0) {
          vkmTutar = secili ? secili.tutar : kalan;
        }
        toast(
          secili
            ? 'İskonto + VKM: ' + formatTL(vkmTutar)
            : 'VKM ödeme alındı',
          'success'
        );
      })
      .catch(function (err) {
        state.busy = false;
        state.vkmKapatBusy = false;
        if (rollback) persistAdisyonLocal(rollback);
        if (vkmModulKapaliYaniti(err && err.message)) {
          vkmModuluYereldeKapat();
          toast((err && err.message) || 'VKM bu işletmede kapalı', 'error');
          return;
        }
        Swal.fire('Hata', (err && err.message) || 'VKM ödeme gönderilemedi.', 'error');
      });
  }

  function gaziQrOdemeAlindiBildir(pr, delta) {
    if (gaziQrOdemeBildirildi) return;
    gaziQrOdemeBildirildi = true;
    gaziQrPollDurdur();
    loadAdisyon(appRoot());

    var kalan = parseFloat(pr.kalan_tutar || 0) || 0;
    var tutarTxt = formatTL(delta);
    var altMesaj =
      kalan <= 0.009
        ? 'Hesap tamamen ödendi. Masayı kapatabilirsiniz.'
        : tutarTxt + ' alındı · Hesapta ' + formatTL(kalan) + ' kaldı.';

    var waitEl = document.getElementById('gaziQrWaitBlock');
    var okEl = document.getElementById('gaziQrSuccessBlock');
    var amtEl = document.getElementById('gaziQrSuccessAmount');
    var subEl = document.getElementById('gaziQrSuccessSub');
    var titleEl = window.Swal && Swal.getTitle ? Swal.getTitle() : null;

    if (waitEl) waitEl.classList.add('is-hiding');
    if (titleEl) titleEl.textContent = 'Ödeme Alındı';

    window.setTimeout(function () {
      if (waitEl) waitEl.style.display = 'none';
      if (amtEl) amtEl.textContent = tutarTxt;
      if (subEl) subEl.textContent = altMesaj;
      if (okEl) okEl.classList.add('is-visible');
      gaziQrSwalButonlariGizle(true);
    }, 480);

    if (gaziQrKapanmaTimer) clearTimeout(gaziQrKapanmaTimer);
    gaziQrKapanmaTimer = window.setTimeout(function () {
      gaziQrOtomatikKapandi = true;
      if (window.Swal && Swal.isVisible && Swal.isVisible()) Swal.close();
    }, 3200);
  }

  function gaziQrPuanIade(pin) {
    var btn = document.getElementById('btn-gazi-qr-iade');
    var puan = btn ? parseInt(btn.dataset.puan || '0', 10) : 0;
    var tutar = btn ? parseFloat(btn.dataset.tutar || '0') : 0;
    var puanTxt = puan > 0 ? puan.toLocaleString('tr-TR') : '';
    var tutarTxt = formatTL(tutar);

    var iadeGonder = function (girilenPin) {
      api()
        .postForm('/islem/siparis-islem.php', {
          islem: 'gazi_qr_puan_iade',
          masa_id: state.masaId,
          pin: girilenPin || '',
        })
        .then(function (res) {
          if (res && res.durum === 'tamam') {
            loadAdisyon(appRoot());
            Swal.fire('Puan İade Edildi', res.mesaj || puanTxt + ' puan müşteriye iade edildi.', 'success');
            return;
          }
          if (pinYanitIsle(res, {
            title: 'Gazi QR Puan İadesi PIN',
            text: 'PIN giriniz',
            onConfirm: function (girilenPin) {
              gaziQrPuanIade(girilenPin);
            },
          })) {
            return;
          }
          Swal.fire('Hata', (res && res.mesaj) || 'Puan iadesi yapılamadı.', 'error');
        })
        .catch(function () {
          Swal.fire('Hata', 'Cevap okunamadı.', 'error');
        });
    };

    if (!window.Swal) return;
    Swal.fire({
      title: 'Gazi QR Puan İadesi',
      html:
        '<p style="font-size:14px;color:#475569;margin:0">Müşteriye <strong>' +
        esc(puanTxt || tutarTxt) +
        '</strong> puan iade edilecek.<br>Adisyondaki puan ödemesi geri alınır; hesap tekrar açık kalır.</p>',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Evet, İade Et',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#7c3aed',
    }).then(function (result) {
      if (!result.isConfirmed) return;
      iadeGonder(pin || '');
    });
  }

  function onGaziQr() {
    if (accessDeny('odeme')) return;
    if (state.busy || !window.Swal) return;
    var tutar = masaKalanTutarOku();
    if (tutar.kalan <= 0.009 && tutar.toplam <= 0.009) {
      onClose(true);
      return;
    }
    state.busy = true;
    api()
      .postForm('/islem/siparis-islem.php', { islem: 'gazi_qr_olustur', masa_id: state.masaId })
      .then(function (res) {
        state.busy = false;
        if (!res || res.durum !== 'tamam') {
          Swal.fire('Hata', (res && res.mesaj) || 'Gazi QR oluşturulamadı.', 'error');
          return;
        }
        gaziQrAktifOturumId = parseInt(res.oturum_id || 0, 10) || 0;
        gaziQrBaslangicOdenen = parseFloat(res.toplam_odenen_tutar || 0) || 0;
        gaziQrOdemeBildirildi = false;
        gaziQrOtomatikKapandi = false;
        var kod = String(res.oturum_kodu || '');
        var payload = String(res.payload || '');
        var kalanTxt = formatTL(res.kalan_tutar || tutar.kalan);

        Swal.fire({
          title: 'Gazi QR — Puan ile Öde',
          width: 420,
          html:
            '<div class="gazi-qr-wrap">' +
            '<div id="gaziQrWaitBlock" class="gazi-qr-wait text-left space-y-3">' +
            '<p class="text-xs font-bold text-slate-500" style="font-size:12px;font-weight:700;color:#64748b">Müşteri profilinden <strong>QR ile Öde</strong> ile kodu okutabilir veya aşağıdaki kodu girebilir.</p>' +
            '<div class="flex justify-center py-2" style="display:flex;justify-content:center;padding:8px 0">' +
            '<canvas id="gaziQrCanvas" width="220" height="220" class="rounded-2xl border border-slate-100 shadow-sm"></canvas>' +
            '</div>' +
            '<div class="text-center" style="text-align:center">' +
            '<p class="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400" style="font-size:10px;font-weight:900;letter-spacing:0.2em;color:#94a3b8;text-transform:uppercase">Ödeme Kodu</p>' +
            '<p class="text-3xl font-black tracking-[0.35em] text-indigo-600 mt-1" style="font-size:28px;font-weight:900;letter-spacing:0.35em;color:#4f46e5;margin-top:4px">' +
            esc(kod) +
            '</p></div>' +
            '<div class="rounded-xl bg-emerald-50 border border-emerald-100 p-3 text-center" style="border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0;padding:12px;text-align:center">' +
            '<p class="text-[10px] font-bold uppercase text-emerald-700" style="font-size:10px;font-weight:700;color:#047857;text-transform:uppercase">Kalan Hesap</p>' +
            '<p id="gaziQrKalanMetin" class="text-xl font-black text-emerald-700" style="font-size:20px;font-weight:900;color:#047857">' +
            kalanTxt +
            '</p></div>' +
            '<p id="gaziQrDurumMetin" class="text-[11px] font-bold text-center text-slate-400" style="font-size:11px;font-weight:700;text-align:center;color:#94a3b8">Müşteri ödemesi bekleniyor…</p>' +
            '</div>' +
            '<div id="gaziQrSuccessBlock" class="gazi-qr-success">' +
            '<div class="gazi-qr-check-ring"><i class="fas fa-check"></i></div>' +
            '<p class="gazi-qr-success-title">Ödeme Alındı!</p>' +
            '<p id="gaziQrSuccessAmount" class="gazi-qr-success-amount">0,00 ₺</p>' +
            '<p id="gaziQrSuccessSub" class="gazi-qr-success-sub"></p>' +
            '</div></div>',
          showCancelButton: true,
          confirmButtonText: 'Yenile',
          cancelButtonText: 'Kapat',
          confirmButtonColor: '#4f46e5',
          didOpen: function () {
            var canvas = document.getElementById('gaziQrCanvas');
            if (canvas && payload && typeof window.QRious !== 'undefined') {
              new window.QRious({ element: canvas, value: payload, size: 220, level: 'H' });
            }
            gaziQrPollDurdur();
            gaziQrPollTimer = setInterval(function () {
              if (!gaziQrAktifOturumId || gaziQrOdemeBildirildi || state.destroyed) return;
              api()
                .postForm('/islem/siparis-islem.php', {
                  islem: 'gazi_qr_durum',
                  masa_id: state.masaId,
                  oturum_id: gaziQrAktifOturumId,
                })
                .then(function (pr) {
                  if (!pr || pr.durum !== 'tamam') return;
                  var el = document.getElementById('gaziQrKalanMetin');
                  var st = document.getElementById('gaziQrDurumMetin');
                  var odenenToplam = parseFloat(pr.toplam_odenen_tutar || 0) || 0;
                  var kalan = parseFloat(pr.kalan_tutar || 0) || 0;
                  if (el) el.textContent = formatTL(kalan);
                  if (st && !gaziQrOdemeBildirildi) {
                    if (kalan <= 0.009 && odenenToplam > gaziQrBaslangicOdenen) {
                      st.textContent = 'Ödeme tamamlandı!';
                      st.style.color = '#059669';
                    } else if (odenenToplam > gaziQrBaslangicOdenen) {
                      st.textContent = 'Ödeme alındı: ' + formatTL(odenenToplam - gaziQrBaslangicOdenen);
                      st.style.color = '#4f46e5';
                    }
                  }
                  if (odenenToplam > gaziQrBaslangicOdenen + 0.009) {
                    gaziQrOdemeAlindiBildir(pr, odenenToplam - gaziQrBaslangicOdenen);
                  }
                })
                .catch(function () {});
            }, 2500);
          },
          willClose: function () {
            gaziQrPollDurdur();
            gaziQrSwalButonlariGizle(false);
          },
        }).then(function (r) {
          if (r.isConfirmed && !gaziQrOtomatikKapandi) onGaziQr();
          gaziQrOtomatikKapandi = false;
          loadAdisyon(appRoot());
        });
      })
      .catch(function () {
        state.busy = false;
        toast('Gazi QR hatası', 'error');
      });
  }

  function localApplyPayment(tutar) {
    var ad = cloneAdisyon(state.adisyon);
    var kalanOnce = Number(ad.kalan_tutar != null ? ad.kalan_tutar : ad.toplam) || 0;
    var pay = Math.min(Math.max(0, Number(tutar) || 0), kalanOnce);
    if (pay <= 0.009) {
      return { ad: ad, pay: 0, kapanabilir: kalanOnce <= 0.009 };
    }
    var full = pay >= kalanOnce - 0.009;
    var left = pay;
    var allocated = 0;
    (ad.kalemler || []).forEach(function (k) {
      if (!full && left <= 0.009) return;
      if (String(k.ekstra_tip || 'normal') !== 'normal') return;
      if (String(k.durum) === 'odendi' || k.iade) return;
      var qty = kalemNetAdet(k);
      if (qty <= 0.0001) return;
      var ham = Number(k.adet) || 0;
      var ind = Number(k.indirim_tutar) || 0;
      if (ham > 0 && qty < ham && ind > 0) {
        ind = Math.round(ind * (qty / ham) * 100) / 100;
      }
      var net = Math.max(0, (Number(k.fiyat) || 0) * qty - ind);
      if (net <= 0.009) return;
      if (full || left >= net - 0.009) {
        k.durum = 'odendi';
        left -= net;
        allocated += net;
      }
    });
    if (full) {
      (ad.kalemler || []).forEach(function (k) {
        if (k.iade) return;
        if (String(k.durum) === 'odendi') return;
        if (kalemNetAdet(k) <= 0.0001) return;
        if (String(k.ekstra_tip || 'normal') === 'normal' || String(k.ekstra_tip) === 'servis' || String(k.ekstra_tip) === 'bahsis') {
          k.durum = 'odendi';
        }
      });
    }
    ad = api().recomputeAdisyonTotals(ad);
    // Satıra oturmayan kısmi tutarı optimistic yazma — kalan/satır desync olmasın
    if (!full && Math.abs(allocated - pay) > 0.05) {
      return { ad: null, pay: pay, kapanabilir: false, skipOptimistic: true };
    }
    ad._from_offline = true;
    return { ad: ad, pay: pay, kapanabilir: (Number(ad.kalan_tutar) || 0) <= 0.009 };
  }

  function localApplyKalemOdeme(satirId, satirAdet) {
    var ad = cloneAdisyon(state.adisyon);
    var hit = null;
    (ad.kalemler || []).forEach(function (k) {
      if (Number(k.id) === Number(satirId)) hit = k;
    });
    if (!hit || String(hit.durum) === 'odendi' || hit.iade) return null;
    var maxAdet = kalemNetAdet(hit) || Number(hit.adet) || 1;
    var adet = Math.min(maxAdet, Math.max(0.01, Number(satirAdet) || maxAdet));
    var indirimToplam = Number(hit.indirim_tutar) || 0;
    var birimNet = Math.max(0, (Number(hit.fiyat) || 0) - indirimToplam / maxAdet);
    var oran = adet / maxAdet;
    var paidIndirim = Math.round(indirimToplam * oran * 100) / 100;
    var remainIndirim = Math.round((indirimToplam - paidIndirim) * 100) / 100;
    if (adet >= maxAdet - 0.001) {
      hit.durum = 'odendi';
    } else {
      hit.adet = Math.round((maxAdet - adet) * 100) / 100;
      hit.indirim_tutar = remainIndirim;
      ad.kalemler.push({
        id: 'local_paid_' + satirId + '_' + Date.now(),
        urun_adi: hit.urun_adi || hit.ad || 'Ürün',
        adet: adet,
        fiyat: hit.fiyat,
        indirim_tutar: paidIndirim,
        ekstra_tip: 'normal',
        durum: 'odendi',
        _from_offline: true,
      });
    }
    ad = api().recomputeAdisyonTotals(ad);
    ad._from_offline = true;
    return { ad: ad, pay: birimNet * adet, kapanabilir: (Number(ad.kalan_tutar) || 0) <= 0.009 };
  }

  function gmYerelPavoVarMi() {
    return !!(
      window.GmHost &&
      window.GmHost.isHost &&
      typeof window.GmHost.pavoSale === 'function'
    );
  }

  function pavoFisKalemToplami(fis) {
    fis = fis || {};
    var items = Array.isArray(fis.items) ? fis.items : [];
    var sum = 0;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || typeof it !== 'object') continue;
      var v = parseFloat(
        it.TotalPriceAmount || it.GrossPriceAmount || it.total || it.tutar || it.amount || 0
      );
      if (Number.isFinite(v) && v > 0) sum += v;
    }
    sum = Math.round(sum * 100) / 100;
    if (sum > 0.009) return sum;
    return Math.round((parseFloat(fis.total_price || fis.gross_price || fis.TotalPrice || 0) || 0) * 100) / 100;
  }

  function okcFisIskontoOku(fis) {
    fis = fis || {};
    var keys = ['indirim', 'discount_amount', 'iskonto', 'document_discount'];
    for (var i = 0; i < keys.length; i++) {
      var n = Number(fis[keys[i]]);
      if (Number.isFinite(n) && n > 0.009) return Math.round(n * 100) / 100;
    }
    return 0;
  }

  function okcFisIskontoYaz(fis, tutar) {
    var amt = Math.round((Number(tutar) || 0) * 100) / 100;
    if (!(amt > 0.009)) return fis;
    fis.indirim = amt;
    fis.discount_amount = amt;
    fis.iskonto = amt;
    fis.AddedAdjustments = [{ Type: 1, Amount: amt, Percentage: 0, Note: 'İNDİRİM' }];
    fis.added_adjustments = fis.AddedAdjustments;
    return fis;
  }

  function adisyonOkcKalemVeIskonto(ad, kalemIds) {
    ad = ad || {};
    var filter = !!(kalemIds && typeof kalemIds === 'object' && Object.keys(kalemIds).length);
    var items = [];
    var indirim = 0;
    (ad.kalemler || []).forEach(function (k) {
      if (!k || k.iade || String(k.durum) === 'odendi') return;
      var tip = String(k.ekstra_tip || 'normal');
      var id = String(k.id || '');
      if (tip === 'indirim') {
        if (filter) return;
        indirim += Math.abs(Number(k.fiyat) || 0);
        return;
      }
      if (filter && !kalemIds[id]) return;
      var maxAdet = kalemNetAdet(k) || Number(k.adet) || 1;
      var adet = filter ? Math.min(maxAdet, kalemIds[id] || maxAdet) : maxAdet;
      adet = Math.max(0.01, adet);
      var fiyat = Number(k.fiyat) || 0;
      if (!(fiyat > 0)) return;
      var line = Math.round(fiyat * adet * 100) / 100;
      var lineInd = Number(k.indirim_tutar) || 0;
      if (maxAdet > 0 && adet < maxAdet && lineInd > 0) {
        lineInd = Math.round(lineInd * (adet / maxAdet) * 100) / 100;
      }
      indirim += lineInd;
      var name = String(k.urun_adi || k.ad || 'Urun').slice(0, 80);
      items.push({
        Name: name,
        name: name,
        IsGeneric: true,
        ItemQuantity: adet,
        quantity: adet,
        UnitPriceAmount: Math.round(fiyat * 100) / 100,
        unit_price: Math.round(fiyat * 100) / 100,
        GrossPriceAmount: line,
        TotalPriceAmount: line,
        total: line,
        adet: adet,
        fiyat: fiyat,
      });
    });
    return { items: items, indirim: Math.round(indirim * 100) / 100 };
  }

  function pavoOncekiLsKey() {
    var aid = String((state.adisyon && state.adisyon.adisyon_id) || '');
    return 'gm_pavo_tahsilat_' + String(state.masaId || '') + '_' + aid;
  }

  function pavoOncekiTahsilatOku() {
    var fromLs = { nakit: 0, kart: 0 };
    try {
      var raw = localStorage.getItem(pavoOncekiLsKey());
      var o = raw ? JSON.parse(raw) : null;
      if (o && typeof o === 'object') {
        fromLs = {
          nakit: Math.round((parseFloat(o.nakit) || 0) * 100) / 100,
          kart: Math.round((parseFloat(o.kart) || 0) * 100) / 100,
        };
      }
    } catch (_) {
      /* ignore */
    }
    var ad = state.adisyon || {};
    var odenen = Math.round((Number(ad.odenen_tutar) || 0) * 100) / 100;
    if (!(odenen > 0.009)) {
      var toplam = Number(ad.toplam) || 0;
      var kalan = Number(ad.kalan_tutar != null ? ad.kalan_tutar : ad.toplam) || 0;
      odenen = Math.round((toplam - kalan) * 100) / 100;
    }
    var lsToplam = Math.round((fromLs.nakit + fromLs.kart) * 100) / 100;
    if (odenen > lsToplam + 0.05) {
      // Adisyonda ödenmiş ama localStorage eksik: farkı nakit say (ExternalPayments tipi)
      fromLs.nakit = Math.round((fromLs.nakit + (odenen - lsToplam)) * 100) / 100;
    }
    return fromLs;
  }

  function pavoOncekiTahsilatEkle(payload) {
    payload = payload || {};
    var cur = pavoOncekiTahsilatOku();
    var nakit = parseFloat(payload.nakit_tutar || 0) || 0;
    var kart = parseFloat(payload.kart_tutar || 0) || 0;
    var tip = String(payload.odeme_tipi || '').toLowerCase();
    var tutar = 0;
    try {
      tutar = odemePayloadTutari(payload) || 0;
    } catch (_) {
      tutar = parseFloat(payload.tutar || 0) || 0;
    }
    if (nakit > 0.009 || kart > 0.009) {
      cur.nakit += nakit;
      cur.kart += kart;
    } else if (tip === 'kredi_karti' || tip === 'kart' || tip === 'card') {
      cur.kart += tutar;
    } else if (tip === 'parcali' || tip === 'partial') {
      cur.nakit += tutar;
    } else {
      cur.nakit += tutar;
    }
    cur.nakit = Math.round(cur.nakit * 100) / 100;
    cur.kart = Math.round(cur.kart * 100) / 100;
    try {
      localStorage.setItem(pavoOncekiLsKey(), JSON.stringify(cur));
    } catch (_) {
      /* ignore */
    }
  }

  function pavoOncekiTahsilatTemizle() {
    try {
      localStorage.removeItem(pavoOncekiLsKey());
    } catch (_) {
      /* ignore */
    }
  }

  function pavoNihaiMusteriParty() {
    return {
      CustomerType: 1,
      FirstName: 'Nihai',
      FamilyName: 'Tüketici',
      TaxNumber: '11111111111',
      Country: 'Türkiye',
      City: 'Istanbul',
      District: 'Merkez',
      Neighborhood: 'Merkez',
      Address: 'Türkiye',
    };
  }

  /** 12000+ form ile aynı panel formatı — PHP/POS aynı yolu kullanır. */
  function pavoNihaiCustomerPartyPayload() {
    return {
      mukellef_tipi: 'gercek',
      tc: '11111111111',
      ad: 'Nihai',
      soyad: 'Tüketici',
      il: 'Istanbul',
      ilce: 'Merkez',
    };
  }

  function pavoFisMusteriTemizle(fis, payload) {
    fis = fis || {};
    delete fis.CustomerParty;
    delete fis.customer_party;
    var raw = payload && payload.customer_party;
    if (raw) {
      try {
        var party = typeof raw === 'string' ? JSON.parse(raw) : raw;
        var first = String((party && (party.ad || party.FirstName)) || '').trim();
        var last = String((party && (party.soyad || party.FamilyName)) || '').trim();
        var company = String((party && (party.unvan || party.CompanyName)) || '').trim();
        var tax = String((party && (party.tc || party.vkn || party.TaxNumber)) || '').replace(/\D/g, '');
        var dummyTax = !tax || tax === '11111111111' || /^1{10,11}$/.test(tax);
        var nihai =
          first.toLowerCase() === 'nihai' &&
          (last.toLowerCase() === 'tüketici' || last.toLowerCase() === 'tuketici');
        if (!nihai && ((first && last) || (company && tax.length >= 10 && !dummyTax))) {
          fis.CustomerParty = party;
          fis.customer_party = raw;
          return fis;
        }
      } catch (_) {
        /* ignore */
      }
    }
    // Nihai tüketici — POS ad/soyad sormasın, 11111111111 ile kessin
    fis.CustomerParty = pavoNihaiMusteriParty();
    return fis;
  }

  function pavoKismiAvansMi(payload, odeme, fis) {
    payload = payload || {};
    odeme = odeme || {};
    fis = fis || odeme.fis || {};
    var mod = String(payload.odeme_modu || fis.panel_odeme_modu || '').toLowerCase();
    // Secili urun odemesi asla avans degil — mini sepet retail
    if (mod === 'secili' || fis.pavo_kalem_retail === true) return false;
    var flow = String(fis.pavo_flow || fis.pavo_sale_flow || '').toLowerCase();
    if (flow === 'advance_sale' || flow === 'advance' || parseInt(fis.main_document_type, 10) === 7) {
      return true;
    }
    if (fis.pavo_advance === true || fis.is_advance === true) return true;
    var nakit = parseFloat(payload.nakit_tutar || 0) || 0;
    var kart = parseFloat(payload.kart_tutar || 0) || 0;
    var tip = String(payload.odeme_tipi || fis.odeme_yontemi || '').toLowerCase();
    var paid = 0;
    try {
      paid = odemePayloadTutari(payload) || 0;
    } catch (_) {
      paid = parseFloat(payload.tutar || 0) || 0;
    }
    var kalan = Number(
      (state.adisyon && (state.adisyon.kalan_tutar != null ? state.adisyon.kalan_tutar : state.adisyon.toplam)) || 0
    ) || 0;
    var itemGross = pavoFisKalemToplami(fis);
    var itemNet = Math.max(0, Math.round((itemGross - okcFisIskontoOku(fis)) * 100) / 100);
    var onceki = pavoOncekiTahsilatOku();
    var oncekiToplam = Math.round(((onceki.nakit || 0) + (onceki.kart || 0)) * 100) / 100;

    // Onceki tutar avansi varsa kalan (son 1 TL dahil) yine avans
    if (oncekiToplam > 0.009 && paid > 0.009) {
      return true;
    }

    if ((tip === 'parcali' || tip === 'partial') && nakit > 0.009 && kart > 0.009) {
      var parcaliToplam = Math.round((nakit + kart) * 100) / 100;
      if (kalan > 0.009 && parcaliToplam + 0.05 >= kalan) return false;
      if (itemNet > 0.009 && parcaliToplam + 0.05 >= itemNet) return false;
    }
    if (!(paid > 0.009)) return false;
    if (kalan > 0.009 && paid + 0.05 < kalan) return true;
    if (itemNet > 0.009 && paid + 0.05 < itemNet) return true;
    return false;
  }

  function pavoFisAvansaCek(fis, payload) {
    fis = Object.assign({}, fis || {});
    payload = payload || {};
    var tutar = 0;
    try {
      tutar = odemePayloadTutari(payload) || 0;
    } catch (_) {
      tutar = 0;
    }
    if (!(tutar > 0.009)) {
      tutar = parseFloat(fis.total_price || fis.gross_price || 0) || 0;
    }
    tutar = Math.round(tutar * 100) / 100;
    if (!(tutar > 0.009)) return fis;
    var nakit = parseFloat(payload.nakit_tutar || 0) || 0;
    var kart = parseFloat(payload.kart_tutar || 0) || 0;
    var tip = String(payload.odeme_tipi || fis.odeme_yontemi || 'nakit').toLowerCase();
    fis.pavo_flow = 'advance_sale';
    fis.pavo_sale_flow = 'advance_sale';
    fis.sale_reason = String(fis.sale_reason || '').trim() || 'Avans Odeme';
    fis.pavo_collect_amount = tutar;
    fis.total_price = tutar;
    fis.gross_price = tutar;
    fis.TotalPrice = tutar;
    fis.GrossPrice = tutar;
    fis.items = [];
    fis.external_payments = [];
    fis.pavo_kalem_retail = false;
    // PHP'den gelen stale tam tutar alanlarını sil
    delete fis.main_document_type;
    delete fis.pavo_method;
    pavoFisMusteriTemizle(fis, payload);
    if (tip === 'parcali' && nakit + kart > 0.009) {
      fis.odeme_yontemi = 'parcali';
      fis.pavo_parcali_odeme = true;
      fis.pavo_collect_card_amount = kart;
      fis.pavo_collect_cash_amount = nakit;
      fis.nakit_tutar = nakit;
      fis.kart_tutar = kart;
      fis.payments = [];
      if (nakit > 0.009) fis.payments.push({ Mediator: 1, Amount: Math.round(nakit * 100) / 100 });
      if (kart > 0.009) fis.payments.push({ Mediator: 2, Amount: Math.round(kart * 100) / 100 });
      fis.force_card = false;
    } else if (tip === 'kredi_karti' || tip === 'kart' || tip === 'card') {
      fis.odeme_yontemi = 'kredi_karti';
      fis.force_card = true;
      fis.nakit_tutar = 0;
      fis.kart_tutar = tutar;
      fis.pavo_collect_card_amount = tutar;
      fis.pavo_collect_cash_amount = 0;
      fis.payments = [{ Mediator: 2, Amount: tutar }];
    } else {
      fis.odeme_yontemi = 'nakit';
      fis.force_card = false;
      fis.nakit_tutar = tutar;
      fis.kart_tutar = 0;
      fis.pavo_collect_cash_amount = tutar;
      fis.pavo_collect_card_amount = 0;
      fis.payments = [{ Mediator: 1, Amount: tutar }];
    }
    return fis;
  }

  /** Secili urun(ler): avans degil — sadece o kalemlerle normal satis. */
  function pavoFisSeciliRetailHazirla(fis, payload) {
    fis = Object.assign({}, fis || {});
    payload = payload || {};
    var paid = 0;
    try {
      paid = odemePayloadTutari(payload) || 0;
    } catch (_) {
      paid = parseFloat(payload.tutar || 0) || 0;
    }
    paid = Math.round(paid * 100) / 100;
    var kalemIds = {};
    var ad = state.adisyon || {};
    try {
      var kals =
        typeof payload.kalemler === 'string' ? JSON.parse(payload.kalemler) : payload.kalemler;
      if (Array.isArray(kals)) {
        kals.forEach(function (row) {
          if (row && row.id) kalemIds[String(row.id)] = Math.max(0.01, Number(row.adet) || 0);
        });
      }
    } catch (_) {
      /* ignore */
    }
    var packed = adisyonOkcKalemVeIskonto(ad, kalemIds);
    var items = packed.items;
    var indirim = packed.indirim;
    if (!items.length && Array.isArray(fis.items) && fis.items.length) {
      items = fis.items;
      if (!(indirim > 0.009)) indirim = okcFisIskontoOku(fis);
    }
    var itemGross = items.reduce(function (s, it) {
      return s + (parseFloat(it.TotalPriceAmount || it.total || 0) || 0);
    }, 0);
    itemGross = Math.round(itemGross * 100) / 100;
    if (!(paid > 0.009)) {
      paid = Math.round(Math.max(0, itemGross - indirim) * 100) / 100;
    }
    fis.pavo_flow = 'retail';
    fis.pavo_sale_flow = 'retail';
    fis.pavo_kalem_retail = true;
    fis.panel_odeme_modu = 'secili';
    fis.pavo_collect_amount = paid;
    fis.total_price = paid;
    fis.TotalPrice = paid;
    fis.gross_price = itemGross > 0.009 ? itemGross : paid;
    fis.GrossPrice = fis.gross_price;
    fis.items = items;
    fis.external_payments = [];
    delete fis.pavo_advance;
    if (parseInt(fis.main_document_type, 10) === 7) delete fis.main_document_type;
    okcFisIskontoYaz(fis, indirim);
    pavoFisMusteriTemizle(fis, payload);
    var tip = String(payload.odeme_tipi || 'nakit').toLowerCase();
    if (tip === 'kredi_karti' || tip === 'kart' || tip === 'card') {
      fis.odeme_yontemi = 'kredi_karti';
      fis.force_card = true;
      fis.payments = [{ Mediator: 2, Amount: paid }];
    } else {
      fis.odeme_yontemi = 'nakit';
      fis.force_card = false;
      fis.payments = [{ Mediator: 1, Amount: paid }];
    }
    return fis;
  }

  function pavoFisParcaliOdemeleriYaz(fis, payload) {
    fis = Object.assign({}, fis || {});
    payload = payload || {};
    var nakit = parseFloat(payload.nakit_tutar || fis.nakit_tutar || 0) || 0;
    var kart = parseFloat(payload.kart_tutar || fis.kart_tutar || 0) || 0;
    var tip = String(payload.odeme_tipi || fis.odeme_yontemi || '').toLowerCase();
    if (!(tip === 'parcali' || tip === 'partial') && !(nakit > 0.009 && kart > 0.009)) {
      return fis;
    }
    if (!(nakit > 0.009 && kart > 0.009)) return fis;
    nakit = Math.round(nakit * 100) / 100;
    kart = Math.round(kart * 100) / 100;
    fis.odeme_yontemi = 'parcali';
    fis.pavo_parcali_odeme = true;
    fis.pavo_parcali_tam_kapanis = true;
    fis.pavo_flow = 'split_sale';
    fis.pavo_sale_flow = 'split_sale';
    fis.pavo_method = 'StartSaleWithItems';
    fis.force_card = false;
    fis.nakit_tutar = nakit;
    fis.kart_tutar = kart;
    fis.pavo_collect_card_amount = kart;
    fis.pavo_collect_cash_amount = nakit;
    fis.pavo_collect_amount = Math.round((nakit + kart) * 100) / 100;
    fis.payments = [
      { Mediator: 1, Amount: nakit },
      { Mediator: 2, Amount: kart },
    ];
    return fis;
  }

  function pavoSaleUiHint(payload, odeme, fis) {
    payload = payload || {};
    odeme = odeme || {};
    fis = fis || odeme.fis || {};
    var onceki = pavoOncekiTahsilatOku();
    var oncekiToplam = Math.round(((onceki.nakit || 0) + (onceki.kart || 0)) * 100) / 100;
    var paid = 0;
    try {
      paid = odemePayloadTutari(payload) || 0;
    } catch (_) {
      paid = parseFloat(payload.tutar || 0) || 0;
    }
    return {
      tutar: Math.round(paid * 100) / 100,
      nakit_tutar: parseFloat(payload.nakit_tutar || 0) || 0,
      kart_tutar: parseFloat(payload.kart_tutar || 0) || 0,
      odeme_tipi: String(payload.odeme_tipi || fis.odeme_yontemi || '').toLowerCase(),
      odeme_modu: String(payload.odeme_modu || fis.panel_odeme_modu || '').toLowerCase(),
      onceki_tahsilat: oncekiToplam,
      force_advance: !!pavoKismiAvansMi(payload, odeme, fis) || oncekiToplam > 0.009,
    };
  }

  function pavoSaleFisHazirla(fis, payload, odeme) {
    fis = fis && typeof fis === 'object' ? Object.assign({}, fis) : {};
    payload = payload || {};
    var mod = String(payload.odeme_modu || '').toLowerCase();
    // Secili urun: mini sepet retail (avans/onceki yok)
    if (mod === 'secili' || fis.pavo_kalem_retail === true) {
      return pavoFisSeciliRetailHazirla(fis, payload);
    }
    var paid = 0;
    try {
      paid = odemePayloadTutari(payload) || 0;
    } catch (_) {
      paid = parseFloat(payload.tutar || 0) || 0;
    }
    paid = Math.round(paid * 100) / 100;
    if (paid > 0.009) fis.pavo_collect_amount = paid;
    pavoFisMusteriTemizle(fis, payload);

    var oncekiErken = pavoOncekiTahsilatOku();
    var oncekiErkenToplam = Math.round(((oncekiErken.nakit || 0) + (oncekiErken.kart || 0)) * 100) / 100;
    fis.pavo_prior_paid = oncekiErkenToplam;
    var itemGross = pavoFisKalemToplami(fis);
    var itemNet = Math.max(0, Math.round((itemGross - okcFisIskontoOku(fis)) * 100) / 100);

    // Onceki avans VEYA tahsil < sepet kalemi → her zaman avans (son 1 TL dahil)
    if (oncekiErkenToplam > 0.009 && paid > 0.009) {
      return pavoFisAvansaCek(fis, payload);
    }
    if (pavoKismiAvansMi(payload, odeme, fis)) {
      return pavoFisAvansaCek(fis, payload);
    }
    if (paid > 0.009 && itemNet > 0.009 && paid + 0.05 < itemNet) {
      return pavoFisAvansaCek(fis, payload);
    }

    fis = pavoFisParcaliOdemeleriYaz(fis, payload);
    var nakitP = parseFloat(payload.nakit_tutar || 0) || 0;
    var kartP = parseFloat(payload.kart_tutar || 0) || 0;
    var parcaliBuSefer = nakitP > 0.009 && kartP > 0.009;
    if (!parcaliBuSefer && paid > 0.009) {
      var tipKalan = String(payload.odeme_tipi || fis.odeme_yontemi || 'nakit').toLowerCase();
      if (tipKalan === 'kredi_karti' || tipKalan === 'kart' || tipKalan === 'card') {
        fis.odeme_yontemi = 'kredi_karti';
        fis.force_card = true;
        fis.payments = [{ Mediator: 2, Amount: paid }];
      } else {
        fis.odeme_yontemi = 'nakit';
        fis.force_card = false;
        fis.payments = [{ Mediator: 1, Amount: paid }];
      }
    }
    // Son guvenlik: kalem toplami tahsilattan buyukse POS tam tutar ister
    itemGross = pavoFisKalemToplami(fis);
    if (paid > 0.009 && itemGross > 0.009 && paid + 0.05 < itemGross) {
      return pavoFisAvansaCek(fis, payload);
    }
    if (paid > 0.009) {
      fis.pavo_collect_amount = paid;
      fis.total_price = paid;
      fis.gross_price = paid;
      fis.TotalPrice = paid;
      fis.GrossPrice = paid;
      // Kalemler total ile uyusmuyorsa temizle (generic satır ajanda oluşur)
      if (itemGross > 0.009 && Math.abs(itemGross - paid) > 0.05) {
        fis.items = [];
        fis.pavo_flow = 'advance_sale';
        fis.pavo_sale_flow = 'advance_sale';
      }
    }
    pavoFisMusteriTemizle(fis, payload);
    return fis;
  }

  /** Aktif OKC marka etiketi (Beko / Pavo / …) — UI metinleri için. */
  function okcMarkaEtiket() {
    var m = String(window.GM_OKC_MARKA || window.GM_OKC_BRAND || '')
      .toLowerCase()
      .trim();
    if (m === 'beko') return 'Beko';
    if (m === 'pavo') return 'Pavo';
    if (m === 'hugin') return 'Hugin';
    if (m === 'pax') return 'PAX';
    if (m === 'inpos' || m === 'paygo') return 'InPOS';
    if (m) return m.charAt(0).toUpperCase() + m.slice(1);
    return 'OKC';
  }

  function okcMarkaBekleMesaj(tip) {
    var et = okcMarkaEtiket();
    if (tip === 'nakit') return et + ' cihazına gönderiliyor, yanıt bekleniyor…';
    if (tip === 'parcali') return 'Parçalı/avans ödeme ' + et + '’ya gönderiliyor…';
    return 'İşlem başlatılıyor…';
  }

  var PAVO_ODEME_BEKLE_MS = 30000;
  var PAVO_IPTAL_MSG = 'İptal edildi.';
  var PAVO_TEKRAR_MSG = 'Satışın ödeme seçim ekranına tekrardan gönderebilirsiniz.';

  /** Beko Wire/Cloud — UI durum sorgusu uzun surebilir (POS onayi) */
  function gmBekoWireAktifMi() {
    var m = String(window.GM_OKC_MARKA || window.GM_OKC_BRAND || '')
      .toLowerCase()
      .trim();
    if (m !== 'beko') return false;
    if (typeof cihazCloudMu === 'function' && cihazCloudMu()) return false;
    var ct = String(window.GM_OKC_CONNECTION_TYPE || '')
      .toUpperCase()
      .trim();
    return ct.indexOf('CLOUD') < 0 && ct.indexOf('TOKEN') < 0;
  }

  function gmBekoAktifMi() {
    return (
      String(window.GM_OKC_MARKA || window.GM_OKC_BRAND || '')
        .toLowerCase()
        .trim() === 'beko'
    );
  }

  function gmBekoCloudAktifMi() {
    if (!gmBekoAktifMi()) return false;
    if (typeof cihazCloudMu === 'function' && cihazCloudMu()) return true;
    var ct = String(window.GM_OKC_CONNECTION_TYPE || '')
      .toUpperCase()
      .replace(/[-\s]/g, '_');
    return (
      ct.indexOf('TOKEN_CLOUD') >= 0 ||
      ct.indexOf('TOKEN_API') >= 0 ||
      ct.indexOf('KABLOSUZ') >= 0 ||
      (ct.indexOf('CLOUD') >= 0 && ct.indexOf('UNICLOUD') < 0)
    );
  }

  /** Panel bazen Cloud odeme surerken eski Wire hatasini donebilir — POS'a sepet dusmusken UI'yi kesme. */
  function gmBekoStaleWireHatasiMi(mesaj) {
    return /Wire cihazi bagli|Hub\/Token X Connect|Beko Wire|fiscal bilgiler hazir degil/i.test(
      String(mesaj || '')
    );
  }

  function okcBeklePollMs() {
    return gmBekoAktifMi() ? 250 : 400;
  }

  /** Panel fis vermezse adisyondan Beko Cloud fis kur (test sepeti / yerel satis). */
  function gmBekoFisHazirla(odeme, payload) {
    odeme = odeme || {};
    payload = payload || {};
    var ad = state.adisyon || {};
    var tip = String(payload.odeme_tipi || odeme.odeme_tipi || 'nakit')
      .toLowerCase()
      .trim();
    var kart = /kredi|kart|pos/.test(tip);
    var parcali = tip === 'parcali' || /parcal/.test(tip);
    var kalanAd = Number(ad.kalan_tutar != null ? ad.kalan_tutar : ad.toplam) || 0;
    var adisyonToplam = Number(ad.toplam != null ? ad.toplam : kalanAd) || 0;
    var kalemBrut = 0;
    (Array.isArray(ad.kalemler) ? ad.kalemler : []).forEach(function (k) {
      if (!k) return;
      var d = String(k.durum || '').toLowerCase();
      if (d === 'iptal' || d === 'iade') return;
      var adet = Math.max(1, parseInt(k.adet, 10) || 1);
      var fiyat = Number(k.fiyat != null ? k.fiyat : k.birim_fiyat != null ? k.birim_fiyat : 0);
      if (fiyat > 0) kalemBrut += fiyat * adet;
    });
    kalemBrut = Math.round(kalemBrut * 100) / 100;
    // Onceki tahsilat: sadece adisyon toplam − kalan (kalemBrut sismaninca tek çekimi avansa düşürme)
    var oncekiOdenen = Math.max(0, Math.round((adisyonToplam - kalanAd) * 100) / 100);
    var hasPriorPartial = oncekiOdenen > 0.05;
    var brut = Math.max(adisyonToplam, kalanAd);
    if (kalemBrut > brut + 0.05 && hasPriorPartial) {
      brut = Math.max(brut, kalemBrut);
    }
    var tutar = 0;
    try {
      tutar = okcPosGosterilecekTutar(payload, odeme);
    } catch (_) {
      tutar = 0;
    }
    if (!(tutar > 0.009)) {
      tutar = Number(ad.kalan_tutar != null ? ad.kalan_tutar : ad.toplam) || 0;
    }
    var kapanisHedefi = kalanAd > 0.009 ? kalanAd : brut;
    var isPartialThisPay = kapanisHedefi > 0.009 && tutar + 0.05 < kapanisHedefi;
    var isFullSingle =
      !parcali && !hasPriorPartial && !isPartialThisPay && tutar + 0.05 >= kapanisHedefi;

    function bekoAvansFis(amount) {
      return {
        marka: 'beko',
        kaynak: 'yerel_program',
        beko_advance: true,
        beko_document_type: 9000,
        documentType: 9000,
        tax_free_amount: amount,
        beko_tax_free_amount: amount,
        beko_queue_product_after: !!(
          (oncekiOdenen > 0.05 && amount + 0.05 >= kalanAd) ||
          (brut > 0.009 && oncekiOdenen + amount + 0.05 >= brut)
        ),
        odeme_tipi: tip || (kart ? 'kredi_karti' : 'nakit'),
        odeme_yontemi: tip || (kart ? 'kredi_karti' : 'nakit'),
        adisyon_id: String(ad.adisyon_id || ''),
        masa_id: state.masaId,
        masa_adi: String(state.masaAdi || ''),
        order_no: 'GM-L-A-' + String(ad.adisyon_id || state.masaId || '') + '-' + Date.now(),
        total_price: amount,
        gross_price: amount,
        customer_name: 'Nihai Tüketici',
        customer_tax_id: '11111111111',
        items: [],
        _beko_desktop_sale: true,
        payments: [
          {
            method: kart ? 'kart' : 'nakit',
            amount: amount,
            payment_type_id: kart ? 2 : 1,
          },
        ],
      };
    }

    var fis = odeme.fis;
    if (fis && typeof fis === 'object') {
      // Panel yanlis avans bayragi: tek cekim → urun fisi kalsin
      if (
        (fis.beko_advance || Number(fis.beko_document_type || fis.documentType) === 9000) &&
        !isFullSingle &&
        (hasPriorPartial || isPartialThisPay)
      ) {
        return fis;
      }
      if (fis.beko_final_product_sale || fis.beko_payments_prepaid) {
        return fis;
      }
      var totFis = Number(fis.total_price || fis.gross_price || 0) || tutar;
      if (!parcali && totFis > 0.009 && (hasPriorPartial || totFis + 0.05 < kapanisHedefi)) {
        return bekoAvansFis(totFis);
      }
      var hasItems = Array.isArray(fis.items) && fis.items.length > 0;
      if (hasItems || totFis > 0.009) return fis;
    }
    if (!(tutar > 0.009)) return null;
    // Kismi veya onceki parcadan kalan → Avans (9000). Tek cekim → asagida urun fisi.
    if (!parcali && !isFullSingle && (hasPriorPartial || isPartialThisPay)) {
      return bekoAvansFis(tutar);
    }
    var packed = adisyonOkcKalemVeIskonto(ad);
    var items = packed.items;
    if (!items.length) {
      items.push({
        name: String(state.masaAdi || ad.adisyon_id || 'Adisyon').slice(0, 64),
        quantity: 1,
        unit_price: tutar,
        total: tutar,
      });
    }
    var itemGross = items.reduce(function (s, it) {
      return s + (Number(it.total) || 0);
    }, 0);
    itemGross = Math.round(itemGross * 100) / 100;
    var payments = [];
    if (parcali && payload && (Number(payload.nakit_tutar) > 0 || Number(payload.kart_tutar) > 0)) {
      if (Number(payload.nakit_tutar) > 0.009) {
        payments.push({ method: 'nakit', amount: Number(payload.nakit_tutar), payment_type_id: 1 });
      }
      if (Number(payload.kart_tutar) > 0.009) {
        payments.push({ method: 'kart', amount: Number(payload.kart_tutar), payment_type_id: 2 });
      }
    }
    if (!payments.length) {
      payments.push({
        method: kart ? 'kart' : 'nakit',
        amount: tutar,
        payment_type_id: kart ? 2 : 1,
      });
    }
    var outFis = {
      marka: 'beko',
      kaynak: 'yerel_program',
      odeme_tipi: tip || (kart ? 'kredi_karti' : 'nakit'),
      odeme_yontemi: tip || (kart ? 'kredi_karti' : 'nakit'),
      beko_keep_payment_amount: !!(parcali || (tutar + 0.05 < itemGross)),
      adisyon_id: String(ad.adisyon_id || ''),
      masa_id: state.masaId,
      masa_adi: String(state.masaAdi || ''),
      order_no: 'GM-L-' + String(ad.adisyon_id || state.masaId || '') + '-' + Date.now(),
      total_price: tutar,
      gross_price: itemGross > 0.009 ? itemGross : tutar,
      items: items,
      _beko_desktop_sale: true,
      payments: payments,
    };
    okcFisIskontoYaz(outFis, packed.indirim);
    return outFis;
  }

  function okcPayUi() {
    return window.GmOkcPayUi || null;
  }

  function showOkcPayWaiting(opts) {
    var ui = okcPayUi();
    if (ui && typeof ui.showWaiting === 'function') {
      return ui.showWaiting(opts || {});
    }
    return Swal.fire({
      title: (opts && opts.title) || 'Ödeme',
      html: '<div style="font-size:13px;font-weight:600;color:#475569">' + esc((opts && opts.sub) || 'Bekleniyor…') + '</div>',
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      showCancelButton: false,
      didOpen: function () {
        if (Swal.showLoading) Swal.showLoading();
      },
    });
  }

  function updateOkcPayWaiting(sub) {
    var ui = okcPayUi();
    if (ui && typeof ui.updateSub === 'function') {
      ui.updateSub(ui.friendlyWaitSub ? ui.friendlyWaitSub(sub) : sub);
      return;
    }
    try {
      var htmlEl = Swal.getHtmlContainer && Swal.getHtmlContainer();
      if (htmlEl) {
        var node = htmlEl.querySelector('#gm-okc-pay-sub') || htmlEl;
        if (node) node.textContent = String(sub || '');
      }
    } catch (_) {}
  }

  function showOkcPaySuccess(opts) {
    var ui = okcPayUi();
    if (ui && typeof ui.showSuccess === 'function') {
      return ui.showSuccess(opts || {});
    }
    return Swal.fire({
      icon: 'success',
      title: (opts && opts.title) || 'Ödeme başarılı',
      text: (opts && opts.sub) || '',
      timer: 2200,
      showConfirmButton: false,
    });
  }

  function showOkcPayCancel(opts) {
    var ui = okcPayUi();
    if (ui && typeof ui.showCancel === 'function') {
      return ui.showCancel(opts || {});
    }
    return Swal.fire({
      icon: 'info',
      title: (opts && opts.title) || 'Ödeme iptal edildi',
      text: (opts && opts.sub) || PAVO_IPTAL_MSG,
      timer: 2000,
      showConfirmButton: false,
    });
  }

  function okcPayAmountHtml(tutar) {
    var n = parseFloat(tutar);
    if (!Number.isFinite(n) || n <= 0) return '';
    return esc(formatTL(n));
  }

  function pavoOdemeMesajDuzenle(mesaj) {
    mesaj = String(mesaj || '');
    if (/\b30\b|devam eden satis|alreadyProcessing|zaten bekleyen/i.test(mesaj)) {
      return PAVO_TEKRAR_MSG;
    }
    if (/zaman asimi|timeout|yanit vermedi|yanıt vermedi|İptal edildi/i.test(mesaj)) {
      return PAVO_IPTAL_MSG;
    }
    return mesaj;
  }

  var okcReconcileBusy = false;
  var OKC_YEREL_LS_PREFIX = 'gm_okc_yerel_v1_';

  function okcYerelLsKey() {
    return OKC_YEREL_LS_PREFIX + String(state.masaId || 0);
  }

  function okcYerelPendingSave(data) {
    try {
      localStorage.setItem(okcYerelLsKey(), JSON.stringify(data || {}));
    } catch (eLs) {
      /* ignore */
    }
  }

  function okcYerelPendingLoad() {
    try {
      var raw = localStorage.getItem(okcYerelLsKey());
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (eLs) {
      return null;
    }
  }

  function okcYerelPendingClear() {
    try {
      localStorage.removeItem(okcYerelLsKey());
    } catch (eLs) {
      /* ignore */
    }
  }

  function pavoYerelSonucBasariliMi(sonuc) {
    if (!sonuc || typeof sonuc !== 'object') return false;
    if (sonuc.error) return false;
    var phase = String(sonuc.phase || sonuc.card_payment_phase || '').toLowerCase();
    if (['iptal', 'basarisiz', 'pos_iptal', 'pos_basarisiz'].indexOf(phase) >= 0) return false;

    function pavoDataNodes(src) {
      var nodes = [];
      function push(node) {
        if (!node || typeof node !== 'object') return;
        if (node.Data && typeof node.Data === 'object') {
          nodes.push(node.Data);
          return;
        }
        if (
          node.StatusId != null ||
          node.AddedPayments ||
          node.RemainingPaymentAmount != null
        ) {
          nodes.push(node);
        }
      }
      if (src.card_payment && src.card_payment.data) push(src.card_payment.data);
      ['initiate', 'restaurant', 'advance', 'start_advance', 'start_sale', 'add_payment', 'finalize', 'last_probe', 'card_payment', 'response'].forEach(
        function (k) {
          push(src[k]);
        }
      );
      push(src.Data);
      push(src);
      return nodes;
    }

    function remainingOf(data) {
      if (!data || data.RemainingPaymentAmount == null) return null;
      var v = parseFloat(data.RemainingPaymentAmount);
      return isFinite(v) ? v : null;
    }

    function dataTamamMi(data) {
      if (!data || typeof data !== 'object') return false;
      var st = parseInt(data.StatusId, 10);
      // 5 DocumentCreated, 6 Completed, 18 Signed, 20 DocumentApproved
      if (st === 5 || st === 6 || st === 18 || st === 20) return true;
      var rem = remainingOf(data);
      // Kismi odeme: Remaining > 0 iken basari sayma
      if (rem !== null && rem > 0.009) return false;
      var payments = Array.isArray(data.AddedPayments) ? data.AddedPayments : [];
      var hasOk = payments.some(function (p) {
        var ps = parseInt(p && p.StatusId, 10);
        return ps === 2 || ps === 10;
      });
      if (hasOk && (rem === null || rem <= 0.009)) return true;
      if (rem !== null && rem <= 0.009) {
        if (
          payments.length === 0 ||
          payments.every(function (p) {
            var ps = parseInt(p && p.StatusId, 10);
            return ps === 2 || ps === 10;
          })
        ) {
          return true;
        }
      }
      if (data.IsCompleted === true || data.Completed === true) {
        return rem === null || rem <= 0.009;
      }
      return false;
    }

    var nodes = pavoDataNodes(sonuc);
    for (var i = 0; i < nodes.length; i++) {
      if (dataTamamMi(nodes[i])) return true;
    }

    if (phase === 'tamam' || phase === 'pos_tamam') return true;
    if (sonuc.flow === 'advance_sale' || sonuc.flow === 'split_sale' || sonuc.advance_via) {
      if (sonuc.card_pending) return false;
      if (sonuc.finalize && sonuc.finalize.HasError === false) return true;
      if (sonuc.advance && sonuc.advance.HasError === false) return true;
      return false;
    }
    if (sonuc.card_payment && sonuc.card_payment.ok) {
      // card_payment.ok + Remaining>0 → henuz bitmedi
      if (!nodes.length) return true;
      for (var j = 0; j < nodes.length; j++) {
        var rem2 = remainingOf(nodes[j]);
        if (rem2 === null || rem2 <= 0.009) return true;
        if (parseInt(nodes[j].StatusId, 10) === 6) return true;
      }
      return false;
    }
    // sale_number tek basina basari degil (kismi / acik satis)
    return false;
  }

  function pavoSonucOdenenTutar(sonuc) {
    if (!sonuc || typeof sonuc !== 'object') return null;
    function nodesOf(src) {
      var nodes = [];
      function push(node) {
        if (!node || typeof node !== 'object') return;
        if (node.Data && typeof node.Data === 'object') {
          nodes.push(node.Data);
          return;
        }
        if (node.StatusId != null || node.AddedPayments || node.RemainingPaymentAmount != null) {
          nodes.push(node);
        }
      }
      if (src.card_payment && src.card_payment.data) push(src.card_payment.data);
      ['initiate', 'restaurant', 'advance', 'start_advance', 'start_sale', 'add_payment', 'finalize', 'last_probe', 'card_payment', 'response'].forEach(
        function (k) {
          push(src[k]);
        }
      );
      push(src.Data);
      push(src);
      return nodes;
    }
    function paidOf(data) {
      if (!data || typeof data !== 'object') return null;
      var payments = Array.isArray(data.AddedPayments) ? data.AddedPayments : [];
      var sum = 0;
      var hasOk = false;
      payments.forEach(function (p) {
        var ps = parseInt(p && p.StatusId, 10);
        if (ps === 2 || ps === 10) {
          hasOk = true;
          sum += parseFloat(p.PaymentAmount != null ? p.PaymentAmount : p.Amount) || 0;
        }
      });
      if (hasOk && sum > 0.009) return Math.round(sum * 100) / 100;
      var rem = data.RemainingPaymentAmount != null ? parseFloat(data.RemainingPaymentAmount) : null;
      var gross =
        parseFloat(
          data.GrossPrice != null
            ? data.GrossPrice
            : data.TotalPrice != null
              ? data.TotalPrice
              : data.GrossPriceAmount != null
                ? data.GrossPriceAmount
                : data.TotalPriceAmount
        ) || 0;
      if (rem != null && isFinite(rem) && gross > 0.009) {
        var fromGross = Math.round((gross - Math.max(0, rem)) * 100) / 100;
        if (fromGross > 0.009) return fromGross;
      }
      if (parseInt(data.StatusId, 10) === 6 || [5, 18, 20].indexOf(parseInt(data.StatusId, 10)) >= 0) {
        if (gross > 0.009) return Math.round(gross * 100) / 100;
      }
      return null;
    }
    var all = nodesOf(sonuc);
    var completed = [];
    var other = [];
    all.forEach(function (d) {
      var st = parseInt(d.StatusId, 10);
      var rem = d.RemainingPaymentAmount != null ? parseFloat(d.RemainingPaymentAmount) : null;
      if (st === 5 || st === 6 || st === 18 || st === 20 || (rem != null && isFinite(rem) && rem <= 0.009)) completed.push(d);
      else other.push(d);
    });
    var pool = completed.length ? completed : other;
    var cands = [];
    pool.forEach(function (d) {
      var p = paidOf(d);
      if (p != null && p > 0.009) cands.push(p);
    });
    if (!cands.length) return null;
    return Math.min.apply(null, cands);
  }

  function okcYerelTamamGonder(pending, sonuc, opts) {
    opts = opts || {};
    var basePayload = Object.assign({}, pending.payload || {});
    var fisMeta = pending.fis || {};
    var paid = pavoSonucOdenenTutar(sonuc);
    var mod = String(basePayload.odeme_modu || 'tumu').toLowerCase();
    // Fis meta: urun bazli / secili odeme — tumu'ye dusmesin
    var panelMod = String(fisMeta.panel_odeme_modu || '').toLowerCase();
    if (fisMeta.pavo_kalem_retail || panelMod === 'secili') {
      mod = 'secili';
      basePayload.odeme_modu = 'secili';
      if (!basePayload.kalemler || basePayload.kalemler === '[]') {
        if (fisMeta.panel_kalemler) {
          basePayload.kalemler =
            typeof fisMeta.panel_kalemler === 'string'
              ? fisMeta.panel_kalemler
              : JSON.stringify(fisMeta.panel_kalemler);
        } else if (Array.isArray(fisMeta.pavo_siparis_ids) && fisMeta.pavo_siparis_ids.length) {
          basePayload.kalemler = JSON.stringify(
            fisMeta.pavo_siparis_ids
              .map(function (id) {
                return { id: Number(id) || 0 };
              })
              .filter(function (r) {
                return r.id > 0;
              })
          );
        }
      }
      // Onceki urun odemesi sonrasi genel odeme: retail bayragi var, kalem listesi yok
      // → «en az bir kalem sec» hatasi yerine tutar/tumu ile kapat
      if (!basePayload.kalemler || basePayload.kalemler === '[]') {
        var paidFallback = paid != null && paid > 0.009 ? paid : 0;
        var tutFallback =
          paidFallback ||
          parseFloat(fisMeta.total_price != null ? fisMeta.total_price : fisMeta.gross_price) ||
          parseFloat(basePayload.tutar) ||
          0;
        if (tutFallback > 0.009) {
          basePayload.odeme_modu = 'tutar';
          basePayload.tutar = Math.round(tutFallback * 100) / 100;
          mod = 'tutar';
        } else {
          basePayload.odeme_modu = 'tumu';
          mod = 'tumu';
        }
      }
    }
    var expected = 0;
    try {
      if (typeof odemePayloadTutari === 'function') expected = odemePayloadTutari(basePayload) || 0;
    } catch (eExp) {
      expected = parseFloat(basePayload.tutar) || 0;
    }
    var kalan = 0;
    try {
      kalan = Number((state.adisyon && state.adisyon.kalan_tutar) || 0) || 0;
    } catch (eKal) {
      /* ignore */
    }
    var fisTutar =
      parseFloat(fisMeta.total_price != null ? fisMeta.total_price : fisMeta.gross_price) || 0;
    // Cihazda kismi tahsilat: tumu ile tum kalemleri kapatma
    if (paid != null && paid > 0.009 && mod !== 'secili') {
      var ref = Math.max(expected, kalan, fisTutar);
      if (ref > 0.009 && paid + 0.05 < ref) {
        basePayload.odeme_modu = 'tutar';
        basePayload.tutar = paid;
        mod = 'tutar';
      }
    }
    // Kati: odenen < kalan → asla tumu
    if (mod === 'tumu' && paid != null && paid > 0.009 && kalan > 0.009 && paid + 0.05 < kalan) {
      if (basePayload.kalemler && basePayload.kalemler !== '[]') {
        basePayload.odeme_modu = 'secili';
      } else {
        basePayload.odeme_modu = 'tutar';
      }
      basePayload.tutar = paid;
      mod = basePayload.odeme_modu;
    }
    if (fisTutar > 0.009 && kalan > 0.009 && fisTutar + 0.05 < kalan && mod === 'tumu') {
      if (basePayload.kalemler && basePayload.kalemler !== '[]') {
        basePayload.odeme_modu = 'secili';
      } else {
        basePayload.odeme_modu = 'tutar';
        basePayload.tutar = paid != null && paid > 0.009 ? paid : fisTutar;
      }
      mod = basePayload.odeme_modu;
    }
    if (mod === 'secili' && paid != null && paid > 0.009) {
      basePayload.tutar = paid;
    }
    var nextPayload = Object.assign({}, basePayload, {
      okc_yerel_direkt: 1,
      okc_yerel_tamam: 1,
      okc_yerel_sonuc: JSON.stringify(sonuc || {}),
      okc_yerel_fis: JSON.stringify(pending.fis || {}),
    });
    if (pending.parcali_okc_asama) {
      nextPayload.parcali_okc_asama = pending.parcali_okc_asama;
    }
    if (pending.bekleyen_kuyruk_id) {
      nextPayload.okc_bekleyen_kuyruk_id = pending.bekleyen_kuyruk_id;
    }
    return api()
      .postForm('/islem/siparis-islem.php', nextPayload)
      .then(function (resp) {
        if (resp && resp.durum === 'tamam') {
          okcYerelPendingClear();
          if (!opts.silent) toast('Ödeme kaydı tamamlandı', 'success');
          loadAdisyon(appRoot(), { silent: true });
          return resp;
        }
        return null;
      });
  }

  function resumeOkcYerelOdemeIfNeeded(opts) {
    opts = opts || {};
    if (!gmYerelPavoVarMi()) return Promise.resolve(false);
    var pending = okcYerelPendingLoad();
    if (!pending || !pending.payload) return Promise.resolve(false);
    var adisyonId = String((state.adisyon && state.adisyon.adisyon_id) || '');
    if (pending.adisyon_id && adisyonId && pending.adisyon_id !== adisyonId) {
      return Promise.resolve(false);
    }
    if (pending.sonuc_ok && pending.sonuc) {
      return okcYerelTamamGonder(pending, pending.sonuc, opts).catch(function () {
        return false;
      });
    }
    var fis = pending.fis || {};
    var orderNo = String(fis.order_no || fis.OrderNo || '').trim();
    if (!pending.cihaz || !orderNo) return Promise.resolve(false);
    var queryFis = Object.assign({}, fis, { pavo_method: 'getsaleresult' });
    return window.GmHost.pavoSale({
      fis: queryFis,
      cihaz: pending.cihaz,
      marka: pending.marka || 'pavo',
    })
      .then(function (saleRes) {
        var sonuc = (saleRes && saleRes.sonuc) || saleRes || {};
        if (!pavoYerelSonucBasariliMi(sonuc)) return false;
        okcYerelPendingSave(
          Object.assign({}, pending, {
            sonuc_ok: true,
            sonuc: sonuc,
          })
        );
        return okcYerelTamamGonder(pending, sonuc, opts);
      })
      .catch(function () {
        return false;
      });
  }

  function resumeOkcReconcilePoll(mesaj) {
    if (!window.Swal || state.destroyed) return;
    var pollAborted = false;
    var startedAt = Date.now();
    var pending = okcYerelPendingLoad();
    var pendingPayload = (pending && pending.payload) || null;
    showOkcPayWaiting(
      okcPayWaitingOpts(pendingPayload, pending && pending.fis ? { fis: pending.fis } : null, mesaj)
    );
    var poll = function () {
      if (state.destroyed || pollAborted) {
        try {
          Swal.close();
        } catch (eC) {
          /* ignore */
        }
        return;
      }
      if (Date.now() - startedAt > PAVO_ODEME_BEKLE_MS) {
        pollAborted = true;
        Swal.close();
        return;
      }
      api()
        .postForm('/islem/okc-pavo-islem.php', {
          islem: 'okc_odeme_reconcile',
          masa_id: state.masaId,
        })
        .then(function (r) {
          if (pollAborted) return;
          if (r && r.durum === 'tamam') {
            pollAborted = true;
            Swal.close();
            toast('Ödeme kaydı tamamlandı', 'success');
            loadAdisyon(appRoot());
            return;
          }
          if (r && r.durum === 'bekliyor') {
            setTimeout(poll, 400);
            return;
          }
          pollAborted = true;
          Swal.close();
        })
        .catch(function () {
          if (!pollAborted) setTimeout(poll, 600);
        });
    };
    setTimeout(poll, 50);
  }

  function resumeOkcOdemeIfNeeded(opts) {
    opts = opts || {};
    if (state.destroyed || okcReconcileBusy || !state.masaId) return Promise.resolve();
    okcReconcileBusy = true;
    var adisyonId = '';
    try {
      adisyonId = String((state.adisyon && state.adisyon.adisyon_id) || '');
    } catch (eAd) {
      /* ignore */
    }
    return resumeOkcYerelOdemeIfNeeded(opts)
      .then(function (handled) {
        if (handled) {
          okcReconcileBusy = false;
          return;
        }
        return api()
          .postForm('/islem/okc-pavo-islem.php', {
            islem: 'okc_odeme_reconcile',
            masa_id: state.masaId,
            adisyon_id: adisyonId,
          })
          .then(function (r) {
            okcReconcileBusy = false;
            if (!r || r.durum === 'yok' || r.durum === 'zaten_odendi') return;
            if (r.durum === 'tamam') {
              okcYerelPendingClear();
              if (!opts.silent) toast('Ödeme kaydı tamamlandı', 'success');
              loadAdisyon(appRoot(), { silent: true });
              return;
            }
            if (r.durum === 'bekliyor' && opts.pollBekliyor !== false) {
              resumeOkcReconcilePoll(r.mesaj || okcMarkaEtiket() + ' ödemesi bekleniyor…');
            }
          });
      })
      .catch(function () {
        okcReconcileBusy = false;
      });
  }

  /** UniCloud / Token Cloud / Beko kablosuz */
  function cihazCloudMu(cihaz) {
    var ct = String(
      (cihaz && (cihaz.connection_type || cihaz.connectionType)) ||
        window.GM_OKC_CONNECTION_TYPE ||
        ''
    )
      .toUpperCase()
      .replace(/[-\s]/g, '_');
    if (ct === 'UNICLOUD' || ct === 'UNI_CLOUD' || ct === 'CLOUD') return true;
    if (ct.indexOf('TOKEN_CLOUD') >= 0 || ct.indexOf('TOKEN_API') >= 0) return true;
    if (ct.indexOf('KABLOSUZ') >= 0) return true;
    if (ct.indexOf('CLOUD') >= 0 && ct.indexOf('UNICLOUD') < 0) return true;
    return false;
  }

  function gmYerelPavoRestKullanMi(cihaz) {
    // Yalnızca yerel REST / REST_AGENT — UniCloud CreateLink panelden gider
    var marka = String(
      (cihaz && (cihaz.marka || cihaz.brand)) ||
        window.GM_OKC_MARKA ||
        window.GM_OKC_BRAND ||
        ''
    )
      .toLowerCase()
      .trim();
    if (marka === 'beko') return false;
    if (cihazCloudMu(cihaz)) return false;
    return gmYerelPavoVarMi();
  }

  function sleepMs(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function pavoSonucSlipYaziyorMu(saleRes) {
    var msg = '';
    if (saleRes) {
      msg = String(
        saleRes.error ||
          (saleRes.sonuc &&
            (saleRes.sonuc.error ||
              saleRes.sonuc.card_payment_message ||
              saleRes.sonuc.mesaj ||
              saleRes.sonuc.Message)) ||
          ''
      );
    }
    return (
      /\b90\b/.test(msg) ||
      /receiptPrintingProcess/i.test(msg) ||
      /slip yazma/i.test(msg) ||
      /yazma işlemi devam/i.test(msg) ||
      /yazma islemi devam/i.test(msg)
    );
  }

  /** Hata 90: POS slip basarken yeni satis yok — bitene kadar yerel tekrar dene. */
  function gmPavoSaleSlipRetry(args, tries) {
    tries = tries || 0;
    var fis = args && args.fis ? args.fis : null;
    var isCard =
      !!fis &&
      (fis.force_card === true ||
        fis.force_card === 1 ||
        fis.force_card === '1' ||
        String(fis.payment_type || '').toUpperCase() === 'CARD');
    return window.GmHost.pavoSale(args).then(function (saleRes) {
      if (saleRes && saleRes.ok) return saleRes;
      // Kartta basarili satis + slip sirasinda yanlis 90 retry = ikinci nakit/kart fis
      // Sadece gercekten baslamamis 90 icin nakit/kart oncesi tekrar dene
      if (!pavoSonucSlipYaziyorMu(saleRes) || tries >= (isCard ? 6 : 10)) return saleRes;
      try {
        var htmlEl = Swal.getHtmlContainer && Swal.getHtmlContainer();
        if (htmlEl) {
          htmlEl.innerHTML =
            '<div style="font-size:13px;font-weight:600;color:#475569;line-height:1.45">' +
            'POS fiş basıyor, bitince ödeme tekrar gönderiliyor… (' +
            (tries + 1) +
            '/' +
            (isCard ? '6' : '10') +
            ')</div>';
        }
      } catch (eUi) {}
      return sleepMs(Math.min(10000, 2000 + tries * 800)).then(function () {
        return gmPavoSaleSlipRetry(args, tries + 1);
      });
    });
  }

  /** Pavo CustomerParty eşiği (işletme talebi: 12.000 TL üzeri). */
  var PAVO_MUSTERI_LIMIT_TL = 12000;

  function odemePayloadTutari(payload) {
    if (!payload) return 0;
    var nakit = parseFloat(payload.nakit_tutar || 0) || 0;
    var kart = parseFloat(payload.kart_tutar || 0) || 0;
    if (nakit > 0 || kart > 0) return Math.round((nakit + kart) * 100) / 100;
    var t = parseFloat(payload.tutar || 0) || 0;
    if (t > 0) return Math.round(t * 100) / 100;

    // Seçili / kalem ödemesi: POS'a giden tutar = seçilen satırlar (kalan toplam değil)
    var mod = String(payload.odeme_modu || '').toLowerCase();
    if (mod === 'secili' && payload.kalemler) {
      try {
        var kals =
          typeof payload.kalemler === 'string' ? JSON.parse(payload.kalemler) : payload.kalemler;
        if (Array.isArray(kals) && kals.length) {
          var ad = state.adisyon || {};
          var map = {};
          (ad.kalemler || []).forEach(function (k) {
            if (!k || k.iade || String(k.durum) === 'odendi') return;
            map[String(k.id)] = k;
          });
          var sum = 0;
          kals.forEach(function (row) {
            if (!row) return;
            var k = map[String(row.id)];
            if (!k) return;
            var maxAdet = kalemNetAdet(k) || Number(k.adet) || 1;
            var adet = Math.min(maxAdet, Math.max(0.01, Number(row.adet) || maxAdet));
            var fiyat = Number(k.fiyat) || 0;
            var indirim = Number(k.indirim_tutar) || 0;
            var birimNet = Math.max(0, fiyat - (maxAdet > 0 ? indirim / maxAdet : 0));
            sum += birimNet * adet;
          });
          if (sum > 0.009) return Math.round(sum * 100) / 100;
        }
      } catch (eSec) {
        /* ignore */
      }
    }

    // Tümü / tutarsız: kalan bakiye
    if (mod === 'tumu' || mod === '' || mod === 'tutar') {
      var ad2 = state.adisyon || {};
      return Math.round((Number(ad2.kalan_tutar != null ? ad2.kalan_tutar : ad2.toplam) || 0) * 100) / 100;
    }
    return 0;
  }

  /** Animasyonda gösterilecek tutar: POS'a giden tutar (kalem/seçili), adisyon toplamı değil. */
  function okcPosGosterilecekTutar(payload, odeme) {
    payload = payload || {};
    odeme = odeme || {};
    var fis0 = odeme.fis;
    if (fis0 && typeof fis0 === 'object') {
      var tagged = parseFloat(fis0.pavo_collect_amount || 0) || 0;
      if (tagged > 0.009) return Math.round(tagged * 100) / 100;
      var flow0 = String(fis0.pavo_flow || fis0.pavo_sale_flow || '').toLowerCase();
      if (flow0 === 'advance_sale' || flow0 === 'advance') {
        var adv = parseFloat(fis0.total_price || fis0.gross_price || 0) || 0;
        if (adv > 0.009) return Math.round(adv * 100) / 100;
      }
    }
    var nkP = parseFloat(payload.nakit_tutar || 0) || 0;
    var ktP = parseFloat(payload.kart_tutar || 0) || 0;
    if (nkP > 0.009 || ktP > 0.009) return Math.round((nkP + ktP) * 100) / 100;
    var pt = parseFloat(payload.tutar);
    if (Number.isFinite(pt) && pt > 0.009) return Math.round(pt * 100) / 100;
    var candidates = [
      odeme.odenecek_tutar,
      odeme.pos_tutar,
    ];
    var i;
    for (i = 0; i < candidates.length; i++) {
      var n = parseFloat(candidates[i]);
      if (Number.isFinite(n) && n > 0.009) return Math.round(n * 100) / 100;
    }
    var fromPayload = odemePayloadTutari(payload);
    if (fromPayload > 0.009) return fromPayload;
    var nk = parseFloat(odeme.nakit_tutar || 0) || 0;
    var kt = parseFloat(odeme.kart_tutar || 0) || 0;
    if (nk > 0.009 || kt > 0.009) return Math.round((nk + kt) * 100) / 100;
    var fis = odeme.fis;
    if (fis && typeof fis === 'object') {
      var ft = parseFloat(fis.total_price || fis.gross_price || fis.TotalPrice || 0) || 0;
      if (ft > 0.009) return Math.round(ft * 100) / 100;
    }
    var odenen = parseFloat(odeme.odenen_tutar || odeme.tutar || 0) || 0;
    if (odenen > 0.009) return Math.round(odenen * 100) / 100;
    return 0;
  }

  function okcPayTipKod(payload, odeme) {
    payload = payload || {};
    odeme = odeme || {};
    var tip = String(
      payload.odeme_tipi || odeme.odeme_tipi || odeme.odeme_yontemi || ''
    ).toLowerCase();
    if (tip === 'parcali' || tip === 'partial') return 'parcali';
    if (
      tip === 'nakit' ||
      tip === 'cash' ||
      !!odeme.okc_nakit_tam ||
      !!odeme.okc_nakit_kismi ||
      /nakit/i.test(String(odeme.mesaj || ''))
    ) {
      // Parçalıda kart da varsa kart sayma
      var kt = parseFloat(payload.kart_tutar || odeme.kart_tutar || 0) || 0;
      if (kt > 0.009 && (tip === 'parcali' || tip === '')) return tip === 'parcali' ? 'parcali' : 'kart';
      if (tip === 'nakit' || tip === 'cash' || !!odeme.okc_nakit_tam || !!odeme.okc_nakit_kismi) {
        return 'nakit';
      }
    }
    if (tip === 'kredi_karti' || tip === 'kart' || tip === 'card') return 'kart';
    if (parseFloat(payload.nakit_tutar || 0) > 0.009 && !(parseFloat(payload.kart_tutar || 0) > 0.009)) {
      return 'nakit';
    }
    return tip || 'kart';
  }

  /** Bekleme overlay başlık / tutar / mode. */
  function okcPayWaitingOpts(payload, odeme, mesaj) {
    payload = payload || {};
    odeme = odeme || {};
    var tip = okcPayTipKod(payload, odeme);
    var tutar = okcPosGosterilecekTutar(payload, odeme);
    var ui = okcPayUi();
    var subRaw = mesaj != null ? mesaj : odeme.mesaj;
    var sub;
    if (tip === 'nakit') {
      sub =
        (ui && ui.friendlyWaitSub && ui.friendlyWaitSub(subRaw || 'nakit')) ||
        'Cihazda nakit işlemi onaylanıyor';
    } else {
      sub =
        (ui && ui.friendlyWaitSub && ui.friendlyWaitSub(subRaw)) ||
        'Ödeme cihazında onay bekleniyor';
    }
    var title =
      tip === 'nakit' ? 'Nakit ödeme' : tip === 'parcali' ? 'Parçalı ödeme' : 'Kart ödemesi';
    var mode = tip === 'nakit' ? 'cash' : tip === 'parcali' ? 'parcali' : 'card';
    return {
      mode: mode,
      payType: tip,
      title: title,
      brand:
        tip === 'nakit'
          ? 'Gazi Menü · Nakit'
          : 'Gazi Menü · ' + okcMarkaEtiket(),
      sub: sub,
      amountHtml: okcPayAmountHtml(tutar),
    };
  }

  function okcPaySuccessOpts(payload, odeme, extra) {
    extra = extra || {};
    var tip = okcPayTipKod(payload, odeme);
    var mode = tip === 'nakit' ? 'cash' : tip === 'parcali' ? 'parcali' : 'card';
    return Object.assign(
      {
        mode: mode,
        payType: tip,
        amountHtml: okcPayAmountHtml(okcPosGosterilecekTutar(payload, odeme)),
      },
      extra
    );
  }

  function pavoCustomerPartyFormu(payload) {
    return new Promise(function (resolve, reject) {
      if (!window.Swal) {
        reject(new Error('Form açılamadı'));
        return;
      }
      var tutarTxt = formatTL(odemePayloadTutari(payload));
      Swal.fire({
        title: 'Mükellef Bilgisi',
        html:
          '<div style="text-align:left;font-size:13px;line-height:1.45;color:#334155">' +
          '<p style="margin:0 0 10px;font-weight:600">Tutar ' +
          tutarTxt +
          ' ₺ — Pavo’ya göndermeden önce mükellef bilgisini doldurun.</p>' +
          '<label style="display:block;font-weight:700;margin-bottom:4px">Mükellef tipi</label>' +
          '<select id="pavo_mukellef_tipi" class="swal2-input" style="margin:0 0 10px;width:100%">' +
          '<option value="gercek">Gerçek kişi</option>' +
          '<option value="tuzel">Tüzel kişi</option>' +
          '<option value="kamu">Kamu</option>' +
          '</select>' +
          '<div id="pavo_alan_gercek">' +
          '<input id="pavo_tc" class="swal2-input" placeholder="TC Kimlik No" maxlength="11" style="margin:6px 0;width:100%">' +
          '<input id="pavo_ad" class="swal2-input" placeholder="Ad" style="margin:6px 0;width:100%">' +
          '<input id="pavo_soyad" class="swal2-input" placeholder="Soyad" style="margin:6px 0;width:100%">' +
          '</div>' +
          '<div id="pavo_alan_tuzel" style="display:none">' +
          '<input id="pavo_vkn" class="swal2-input" placeholder="VKN (10 hane)" maxlength="10" style="margin:6px 0;width:100%">' +
          '<input id="pavo_unvan" class="swal2-input" placeholder="Ünvan / Kurum adı" style="margin:6px 0;width:100%">' +
          '<input id="pavo_vd" class="swal2-input" placeholder="Vergi dairesi" style="margin:6px 0;width:100%">' +
          '<input id="pavo_il" class="swal2-input" placeholder="İl" style="margin:6px 0;width:100%">' +
          '<input id="pavo_ilce" class="swal2-input" placeholder="İlçe" style="margin:6px 0;width:100%">' +
          '</div>' +
          '</div>',
        focusConfirm: false,
        showCancelButton: true,
        confirmButtonText: 'Devam',
        cancelButtonText: 'Vazgeç',
        didOpen: function (popup) {
          var tipEl = popup.querySelector('#pavo_mukellef_tipi');
          var gercek = popup.querySelector('#pavo_alan_gercek');
          var tuzel = popup.querySelector('#pavo_alan_tuzel');
          function sync() {
            var tip = (tipEl && tipEl.value) || 'gercek';
            var isGercek = tip === 'gercek';
            if (gercek) gercek.style.display = isGercek ? '' : 'none';
            if (tuzel) tuzel.style.display = isGercek ? 'none' : '';
          }
          if (tipEl) tipEl.addEventListener('change', sync);
          sync();
        },
        preConfirm: function () {
          var popup = Swal.getPopup();
          var q = function (id) {
            return popup ? popup.querySelector(id) : null;
          };
          var tip = ((q('#pavo_mukellef_tipi') && q('#pavo_mukellef_tipi').value) || 'gercek').trim();
          var digits = function (v) {
            return String(v || '').replace(/\D+/g, '');
          };
          var party = { mukellef_tipi: tip };
          if (tip === 'gercek') {
            party.tc = digits(q('#pavo_tc') && q('#pavo_tc').value);
            party.ad = ((q('#pavo_ad') && q('#pavo_ad').value) || '').trim();
            party.soyad = ((q('#pavo_soyad') && q('#pavo_soyad').value) || '').trim();
            if (party.tc.length !== 11) {
              Swal.showValidationMessage('Geçerli 11 haneli TC girin.');
              return false;
            }
            if (!party.ad || !party.soyad) {
              Swal.showValidationMessage('Ad ve soyad zorunlu.');
              return false;
            }
          } else {
            party.vkn = digits(q('#pavo_vkn') && q('#pavo_vkn').value);
            party.unvan = ((q('#pavo_unvan') && q('#pavo_unvan').value) || '').trim();
            party.vergi_dairesi = ((q('#pavo_vd') && q('#pavo_vd').value) || '').trim();
            party.il = ((q('#pavo_il') && q('#pavo_il').value) || '').trim();
            party.ilce = ((q('#pavo_ilce') && q('#pavo_ilce').value) || '').trim();
            if (party.vkn.length !== 10) {
              Swal.showValidationMessage('Geçerli 10 haneli VKN girin.');
              return false;
            }
            if (!party.unvan || !party.vergi_dairesi || !party.il || !party.ilce) {
              Swal.showValidationMessage('Ünvan, vergi dairesi, il ve ilçe zorunlu.');
              return false;
            }
          }
          return party;
        },
      }).then(function (r) {
        if (!r.isConfirmed || !r.value) {
          reject(new Error('cancelled'));
          return;
        }
        resolve(r.value);
      });
    });
  }

  function ensurePavoCustomerParty(payload) {
    // Beko / Pavo disi: CustomerParty formu yok
    var marka = String(window.GM_OKC_MARKA || window.GM_OKC_BRAND || '')
      .toLowerCase()
      .trim();
    if (marka && marka !== 'pavo') {
      return Promise.resolve(payload);
    }
    if (payload && (payload.okc_yerel_tamam || payload.okc_kuyruk_id)) {
      return Promise.resolve(payload);
    }
    // Zaten gerçek mükellef (12k+ form) varsa dokunma
    if (payload && payload.customer_party) {
      try {
        var existing =
          typeof payload.customer_party === 'string'
            ? JSON.parse(payload.customer_party)
            : payload.customer_party;
        var tax = String((existing && (existing.tc || existing.vkn || existing.TaxNumber)) || '').replace(
          /\D/g,
          ''
        );
        var ad = String((existing && (existing.ad || existing.FirstName)) || '').trim();
        var soyad = String((existing && (existing.soyad || existing.FamilyName)) || '').trim();
        var nihai =
          ad.toLowerCase() === 'nihai' &&
          (soyad.toLowerCase() === 'tüketici' || soyad.toLowerCase() === 'tuketici');
        var dummy = !tax || tax === '11111111111' || /^1{10,11}$/.test(tax);
        if (!nihai && tax.length >= 10 && (ad || existing.unvan)) {
          return Promise.resolve(payload);
        }
        if (nihai && dummy) {
          // Nihai zaten var — yine de standart forma çek
          payload.customer_party = JSON.stringify(pavoNihaiCustomerPartyPayload());
          return Promise.resolve(payload);
        }
      } catch (_) {
        /* asagi dus */
      }
    }

    var tutar = odemePayloadTutari(payload);
    // 12000+ : kullanicidan gercek mukellef al (mevcut form)
    if (tutar >= PAVO_MUSTERI_LIMIT_TL - 0.001) {
      var kalan = Number(
        (state.adisyon && (state.adisyon.kalan_tutar != null ? state.adisyon.kalan_tutar : state.adisyon.toplam)) ||
          0
      ) || 0;
      var tip = String((payload && payload.odeme_tipi) || '').toLowerCase();
      var mod = String((payload && payload.odeme_modu) || '').toLowerCase();
      var kismi =
        tip === 'parcali' ||
        tip === 'partial' ||
        mod === 'secili' ||
        mod === 'tutar' ||
        (kalan > 0.009 && tutar + 0.05 < kalan);
      if (!kismi) {
        return pavoCustomerPartyFormu(payload).then(function (party) {
          payload.customer_party = JSON.stringify(party);
          return payload;
        });
      }
    }

    // Her Pavo ödemesi: 12k formuyla aynı JSON — Nihai / Tüketici / 11111111111
    payload.customer_party = JSON.stringify(pavoNihaiCustomerPartyPayload());
    return Promise.resolve(payload);
  }

  /** UniCloud CreateLink için panel payload — yerel REST yok. */
  function pavoUniCloudPayloadHazirla(payload) {
    payload = payload || {};
    var paid = 0;
    try {
      paid = odemePayloadTutari(payload) || 0;
    } catch (_) {
      paid = parseFloat(payload.tutar || 0) || 0;
    }
    paid = Math.round(paid * 100) / 100;
    if (paid > 0.009) payload.tutar = paid;

    if (!payload.customer_party) {
      payload.customer_party = JSON.stringify(pavoNihaiCustomerPartyPayload());
    }

    var onceki = pavoOncekiTahsilatOku();
    var oncekiToplam = Math.round(((onceki.nakit || 0) + (onceki.kart || 0)) * 100) / 100;
    var kalan =
      Number(
        (state.adisyon &&
          (state.adisyon.kalan_tutar != null ? state.adisyon.kalan_tutar : state.adisyon.toplam)) ||
          0
      ) || 0;
    var mod = String(payload.odeme_modu || '').toLowerCase();
    var tip = String(payload.odeme_tipi || '').toLowerCase();
    var kismi =
      mod === 'tutar' ||
      mod === 'secili' ||
      oncekiToplam > 0.009 ||
      (kalan > 0.009 && paid > 0.009 && paid + 0.05 < kalan) ||
      !!pavoKismiAvansMi(payload, {}, {});

    payload.pavo_collect_amount = paid;
    payload.onceki_tahsilat = oncekiToplam;
    payload.pavo_prior_paid = oncekiToplam;
    if (kismi && mod !== 'secili') {
      payload.odeme_modu = payload.odeme_modu || 'tutar';
      payload.pavo_advance = 1;
      payload.is_advance = 1;
      payload.pavo_flow = 'advance_sale';
      payload.pavo_sale_flow = 'advance_sale';
      // UniCloud IntegrationSaleType=2 (AdvanceSale)
      payload.pavo_integration_sale_type = 2;
      payload.sale_reason = 'Avans Odeme';
    }
    if (tip === 'kredi_karti' || tip === 'kart' || tip === 'card') {
      payload.force_card = 1;
    }
    return payload;
  }

  function doPayPayload(payload) {
    payload = payload || {};
    if (selfServisIsimGerekli() && !String(payload.self_servis_musteri_adi || '').trim()) {
      selfServisOdemeOnAdimiYap(function (ssEk) {
        if (ssEk && ssEk.self_servis_musteri_adi) {
          payload.self_servis_musteri_adi = ssEk.self_servis_musteri_adi;
        }
        doPayPayload(payload);
      });
      return;
    }
    if (state.busy) return;
    ensurePavoCustomerParty(payload)
      .then(function (ready) {
        doPayPayloadAfterCustomer(ready);
      })
      .catch(function (err) {
        if (err && String(err.message || err) === 'cancelled') return;
        Swal.fire('Hata', (err && err.message) || 'Mükellef bilgisi alınamadı.', 'error');
      });
  }

  function doPayPayloadAfterCustomer(payload) {
    if (state.busy) return;
    var tip = String((payload && payload.odeme_tipi) || 'nakit');
    var rollback = cloneAdisyon(state.adisyon);
    var applied = null;

    // Pavo/OKC bağlı PC: cihaz onayı şart — beklemeli akış
    // UniCloud/Cloud: nakit da CreateLink — optimistic kapatma yasak (yanlış "Hesap kapatıldı")
    // Yoğun saat / offline: nakit-kart (yerel Pavo yok, cloud değil) → yerelde uygula, API arka planda
    // Beko Wire: asla optimistic — sepet Hub/POS'a gitmeden hesap kapanmasın
    var markaNow = String(window.GM_OKC_MARKA || window.GM_OKC_BRAND || '')
      .toLowerCase()
      .trim();
    var bekoWireAktif =
      markaNow === 'beko' &&
      !cihazCloudMu() &&
      (String(window.GM_OKC_CONNECTION_TYPE || '')
        .toUpperCase()
        .indexOf('CLOUD') < 0);
    var bekoCloudAktif =
      markaNow === 'beko' &&
      (cihazCloudMu() ||
        String(window.GM_OKC_CONNECTION_TYPE || '')
          .toUpperCase()
          .replace(/[-\s]/g, '_')
          .indexOf('CLOUD') >= 0 ||
        String(window.GM_OKC_CONNECTION_TYPE || '')
          .toUpperCase()
          .indexOf('TOKEN_API') >= 0);

    // UniCloud: yerel REST satışı YOK — panel CreateLink. Tutar + customer_party payload'da.
    pavoUniCloudPayloadHazirla(payload);

    var canOptimistic =
      !payload._forceOnline &&
      !gmYerelPavoRestKullanMi() &&
      !cihazCloudMu() &&
      !bekoWireAktif &&
      !bekoCloudAktif &&
      !payload.okc_yerel_tamam &&
      !payload.okc_kuyruk_id &&
      !payload.okc_yerel_direkt &&
      tip !== 'gazi_qr';

    if (api().ensureClientOpId) api().ensureClientOpId(payload);

    // Yerel REST yalnızca REST/REST_AGENT — UniCloud CreateLink panelden
    // Beko Wire/Cloud: Pavo yerel satisi yok — kuyruk + Hub
    if (bekoWireAktif || bekoCloudAktif) {
      if (payload.okc_yerel_direkt) delete payload.okc_yerel_direkt;
      canOptimistic = false;
    } else if (gmYerelPavoRestKullanMi()) {
      payload.okc_yerel_direkt = 1;
      canOptimistic = false;
    } else if (payload.okc_yerel_direkt) {
      delete payload.okc_yerel_direkt;
    }

    if (canOptimistic) {
      var payTutar = odemePayloadTutari(payload);
      if (payload.odeme_modu === 'secili' && payload.kalemler) {
        try {
          var kals = typeof payload.kalemler === 'string' ? JSON.parse(payload.kalemler) : payload.kalemler;
          if (Array.isArray(kals) && kals.length) {
            var paySum = 0;
            var lastAd = null;
            kals.forEach(function (row) {
              if (!row) return;
              var one = localApplyKalemOdeme(row.id, row.adet);
              if (one) {
                paySum += one.pay || 0;
                lastAd = one.ad;
                state.adisyon = one.ad;
              }
            });
            if (lastAd) {
              applied = {
                ad: lastAd,
                pay: paySum,
                kapanabilir: (Number(lastAd.kalan_tutar) || 0) <= 0.009,
              };
            }
          }
        } catch (eK) {
          applied = null;
        }
      }
      if (!applied) applied = localApplyPayment(payTutar);
      var skipOpt = !!(applied && applied.skipOptimistic);
      if (skipOpt) {
        applied = null;
      }
      if (applied && applied.ad && applied.pay > 0.009) {
        persistAdisyonLocal(applied.ad);
        state.busy = false;
        toast(
          applied.kapanabilir ? 'Ödeme alındı' : 'Ödeme kaydedildi',
          'success'
        );
        if (applied.kapanabilir) {
          onClose(true);
        }
      } else if (skipOpt) {
        // Satıra oturmayan kısmi: erken unlock yok — çift ödeme riski
        state.busy = true;
        toast('Ödeme sunucuya gönderiliyor…', 'info');
      }
      // Arka planda API; başarısızsa outbox
      api()
        .postForm('/islem/siparis-islem.php', payload)
        .then(function (odeme) {
          if (!odeme) {
            if (skipOpt) state.busy = false;
            return;
          }
          if (skipOpt && odeme.durum === 'tamam') {
            state.busy = false;
            toast(
              odeme.kapanabilir ? 'Ödeme alındı' : 'Ödeme kaydedildi',
              'success'
            );
            if (typeof loadAdisyon === 'function') {
              loadAdisyon(appRoot(), { silent: true, remoteOnly: true });
            }
            if (odeme.kapanabilir) onClose(true);
            return;
          }
          if (skipOpt && odeme.durum === 'hata') {
            state.busy = false;
            toast((odeme && odeme.mesaj) || 'Ödeme alınamadı', 'error');
            return;
          }
          if (odeme.durum === 'okc_yerel' || odeme.durum === 'okc_bekle' || odeme.durum === 'okc_pairing') {
            // Sunucu OKC istiyor — yerel rollback, cihaz akışına düş
            persistAdisyonLocal(rollback);
            if (typeof loadAdisyon === 'function') loadAdisyon(appRoot(), { silent: true });
            state.busy = false;
            // Optimistic kapatma yapılmışsa masalar sayfasındayız; geri gelip Pavo bekle
            try {
              if (window.GmRouter && String(window.location.hash || '').indexOf('masa') < 0) {
                window.GmRouter.navigate('/masa/' + String(state.masaId || ''));
              }
            } catch (eNav) {
              /* ignore */
            }
            doPayPayloadAfterCustomer(
              Object.assign({}, payload, { _forceOnline: 1 })
            );
            return;
          }
          if (odeme.durum === 'tamam') {
            try {
              api().flushOutbox();
            } catch (eF) {
              /* ignore */
            }
            if (odeme.self_servis_sira) {
              selfServisOdemeSonrasiSiraModal(odeme, function () {});
            } else if (!applied || !applied.kapanabilir) {
              loadAdisyon(appRoot(), { silent: true });
            }
            return;
          }
          // İş kuralı hatası → geri al
          persistAdisyonLocal(rollback);
          if (typeof loadAdisyon === 'function') loadAdisyon(appRoot(), { silent: true });
          toast((odeme && odeme.mesaj) || 'Ödeme sunucuda reddedildi', 'error');
        })
        .catch(function () {
          if (skipOpt) {
            try {
              api().enqueueMutation({ path: '/islem/siparis-islem.php', fields: payload });
              api().flushOutbox();
              state.busy = false;
              toast('Yerelde alındı — internet gelince aktarılacak', 'info');
              if (typeof loadAdisyon === 'function') {
                loadAdisyon(appRoot(), { silent: true, remoteOnly: true });
              }
            } catch (eQSkip) {
              state.busy = false;
              toast('Ödeme kaydedilemedi', 'error');
            }
            return;
          }
          try {
            api().enqueueMutation({ path: '/islem/siparis-islem.php', fields: payload });
            api().flushOutbox();
            toast('Yerelde alındı — internet gelince aktarılacak', 'info');
          } catch (eQ) {
            persistAdisyonLocal(rollback);
            toast('Ödeme kaydedilemedi', 'error');
          }
        });
      return;
    }

    state.busy = true;
    Swal.fire({
      title:
        tip === 'nakit'
          ? 'Nakit ödeme'
          : tip === 'kredi_karti'
            ? 'Kart ödeme'
            : tip === 'parcali'
              ? 'Parçalı ödeme'
              : 'Ödeme',
      html:
        '<div style="font-size:13px;font-weight:600;color:#475569;line-height:1.45">' +
        (tip === 'nakit' || tip === 'parcali' || tip === 'kredi_karti'
          ? okcMarkaBekleMesaj(tip)
          : 'İşlem başlatılıyor…') +
        '</div>',
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      didOpen: function () {
        if (Swal.showLoading) Swal.showLoading();
      },
    });

    function finishPayUi(odeme) {
      okcYerelPendingClear();
      if (odeme && odeme.durum === 'tamam') {
        try {
          pavoOncekiTahsilatEkle(payload);
        } catch (_) {
          /* ignore */
        }
      }
      if (odeme && (odeme.kapanabilir || Number(odeme.kalan_tutar) <= 0.009)) {
        pavoOncekiTahsilatTemizle();
      }
      return loadAdisyon(appRoot(), { silent: true })
        .catch(function () {
          /* adisyon yenileme hatası ödemeyi bozmaz */
        })
        .then(function () {
          if (!odeme || odeme.durum !== 'tamam') return;
          // Optimistic yolda zaten toast/kapatma yapıldı
          if (applied) return;
          var sonra = function () {
            if (odeme.kapanabilir) {
              onClose(true);
              showOkcPaySuccess(
                okcPaySuccessOpts(payload, odeme, {
                  title: 'Ödeme başarılı',
                  sub: odemeSonucMetni(odeme),
                })
              );
            } else {
              showOkcPaySuccess(
                okcPaySuccessOpts(payload, odeme, {
                  title: 'Ödeme alındı',
                  sub: odemeSonucMetni(odeme) + ' · Kalan: ' + formatTL(odeme.kalan_tutar) + ' ₺',
                })
              );
            }
          };
          selfServisOdemeSonrasiSiraModal(odeme, sonra);
        });
    }

    function isPavoPairingResp(r) {
      if (!r || typeof r !== 'object') return false;
      if (r.durum === 'okc_pairing' || r.okc === 'pairing' || r.okc_pairing || r.pairing_needed) {
        return true;
      }
      var msg = String(r.mesaj || r.message || '');
      return /eslesme kodunu|eşleşme kodunu/i.test(msg);
    }

    function extractPairingCode(r) {
      if (!r || typeof r !== 'object') return '';
      var code = String(r.pairing_code || '').trim();
      if (code) return code;
      var msg = String(r.mesaj || r.message || '');
      var m = msg.match(/(?:eslesme|eşleşme) kodunu girin(?:iz)?:\s*(\S+)/i);
      return m ? String(m[1] || '').trim() : '';
    }

    function handleOdemeResp(odeme) {
      if (!odeme) {
        state.busy = false;
        if (applied) persistAdisyonLocal(rollback);
        loadAdisyon(appRoot(), { silent: true });
        Swal.fire('Hata', 'Ödeme cevabı alınamadı.', 'error');
        return;
      }
      if (odeme.durum === 'okc_yerel') {
        if (applied) persistAdisyonLocal(rollback);
        applied = null;
        // Beko: panel WIRE sandigi icin okc_yerel + Wire cihaz doner.
        // Ajan kuyruguna is YAZMAYABILIR (yerel PC satisi bekler) — sadece okc_bekle'ye cevirmek
        // POS'a hicbir sey gondermeden sonsuz bekletir.
        // Cozum: yerel yaml TOKEN_CLOUD cihazini kullanip GmHost.pavoSale (test sepeti yolu).
        if (gmBekoAktifMi()) {
          state.busy = true;
          showOkcPayWaiting(
            Object.assign(okcPayWaitingOpts(payload, odeme), {
              sub: 'POS’a gönderiliyor…',
            })
          );
          if (!gmYerelPavoVarMi()) {
            state.busy = false;
            Swal.close();
            Swal.fire('Hata', 'Beko satışı yalnızca Gazi Menü programında çalışır.', 'error');
            return;
          }
          var bekoYerelKuyruk =
            Number(odeme.kuyruk_id || odeme.bekleyen_kuyruk_id || 0) || 0;
          var resolveBekoCihaz = Promise.resolve(odeme.cihaz || null);
          if (window.GmHost && typeof window.GmHost.getOkcCihaz === 'function') {
            resolveBekoCihaz = window.GmHost
              .getOkcCihaz({ localOnly: true })
              .then(function (r) {
                var localC = r && r.cihaz ? r.cihaz : null;
                if (!localC) return odeme.cihaz || null;
                var ct = String(localC.connection_type || '')
                  .toUpperCase()
                  .replace(/[-\s]/g, '_');
                var yamlWire =
                  (ct.indexOf('WIRE') >= 0 ||
                    ct.indexOf('HUB') >= 0 ||
                    ct.indexOf('USB') >= 0 ||
                    ct.indexOf('KABLOLU') >= 0 ||
                    (ct.indexOf('KABLO') >= 0 && ct.indexOf('KABLOSUZ') < 0)) &&
                  ct.indexOf('KABLOSUZ') < 0;
                if (yamlWire) {
                  window.GM_OKC_CONNECTION_TYPE = ct.indexOf('WIRE') >= 0 ? ct : 'WIRE';
                  return Object.assign({}, localC, {
                    connection_type: 'WIRE',
                    marka: 'beko',
                    bridge_url: localC.bridge_url || 'http://127.0.0.1:18787',
                  });
                }
                var cloudish =
                  ct.indexOf('TOKEN_CLOUD') >= 0 ||
                  ct.indexOf('TOKEN_API') >= 0 ||
                  ct.indexOf('KABLOSUZ') >= 0 ||
                  (ct.indexOf('CLOUD') >= 0 && ct.indexOf('UNICLOUD') < 0) ||
                  !!(localC.client_id || localC.cloud_client_id);
                if (cloudish) {
                  window.GM_OKC_CONNECTION_TYPE = 'TOKEN_CLOUD';
                  return Object.assign({}, localC, {
                    connection_type: 'TOKEN_CLOUD',
                    marka: 'beko',
                  });
                }
                return Object.assign({}, localC, { marka: 'beko' });
              })
              .catch(function () {
                return odeme.cihaz || null;
              });
          }
          resolveBekoCihaz.then(function (cihazForSale) {
            okcYerelPendingSave({
              masa_id: state.masaId,
              adisyon_id: String((state.adisyon && state.adisyon.adisyon_id) || ''),
              payload: Object.assign({}, payload),
              fis: gmBekoFisHazirla(odeme, payload) || odeme.fis || {},
              cihaz: cihazForSale,
              marka: 'beko',
              bekleyen_kuyruk_id: bekoYerelKuyruk,
              parcali_okc_asama: odeme.parcali_okc_asama || '',
              started_at: Date.now(),
              sonuc_ok: false,
            });
            var offProgressBeko = null;
            try {
              if (window.GmHost && typeof window.GmHost.onPavoSaleProgress === 'function') {
                offProgressBeko = window.GmHost.onPavoSaleProgress(function (detail) {
                  var msg =
                    (detail && detail.card_payment_message) ||
                    'Ödeme cihazında onay bekleniyor';
                  updateOkcPayWaiting(msg);
                });
              }
            } catch (_) {
              offProgressBeko = null;
            }
            var bekoYerelFis = gmBekoFisHazirla(odeme, payload) || odeme.fis || {};
            return gmPavoSaleSlipRetry({
              fis: bekoYerelFis,
              cihaz: cihazForSale,
              marka: 'beko',
            }).then(function (saleRes) {
              if (typeof offProgressBeko === 'function') {
                try {
                  offProgressBeko();
                } catch (_) {
                  /* ignore */
                }
              }
              
              var sonucLive = (saleRes && saleRes.sonuc) || {};
              if (saleRes && saleRes.ok) {
                okcYerelPendingSave({
                  masa_id: state.masaId,
                  adisyon_id: String((state.adisyon && state.adisyon.adisyon_id) || ''),
                  payload: Object.assign({}, payload),
                  fis: odeme.fis || {},
                  cihaz: cihazForSale,
                  marka: 'beko',
                  bekleyen_kuyruk_id: bekoYerelKuyruk,
                  parcali_okc_asama: odeme.parcali_okc_asama || '',
                  started_at: Date.now(),
                  sonuc_ok: true,
                  sonuc: sonucLive,
                });
                return okcYerelTamamGonder(
                  {
                    payload: Object.assign({}, payload),
                    fis: odeme.fis || {},
                    bekleyen_kuyruk_id: bekoYerelKuyruk,
                    parcali_okc_asama: odeme.parcali_okc_asama || '',
                  },
                  sonucLive,
                  { silent: true }
                ).then(function (resp) {
                  state.busy = false;
                  if (!resp) {
                    try {
                      Swal.close();
                    } catch (_) {
                      /* ignore */
                    }
                    Swal.fire('Hata', 'Ödeme kaydı tamamlanamadı. Masa ekranını yenileyin.', 'error');
                    loadAdisyon(appRoot());
                    return;
                  }
                  finishPayUi(resp);
                });
              }
              // Yerel Wire hatasi + bekleyen kuyruk varsa ajana dusmeyi dene
              var errLocal = String((saleRes && saleRes.error) || '');
              if (bekoYerelKuyruk > 0 && gmBekoStaleWireHatasiMi(errLocal)) {
                
                okcYerelPendingClear();
                odeme.durum = 'okc_bekle';
                odeme.kuyruk_id = bekoYerelKuyruk;
                return handleOdemeResp(odeme);
              }
              okcYerelPendingClear();
              var nextPayload = Object.assign({}, payload, {
                okc_yerel_direkt: 1,
                okc_yerel_tamam: 1,
                okc_yerel_sonuc: JSON.stringify({
                  error: errLocal || 'Beko ödemesi başarısız.',
                  phase: 'iptal',
                }),
                okc_yerel_fis: JSON.stringify(odeme.fis || {}),
              });
              if (bekoYerelKuyruk) nextPayload.okc_bekleyen_kuyruk_id = bekoYerelKuyruk;
              if (odeme.parcali_okc_asama) {
                nextPayload.parcali_okc_asama = odeme.parcali_okc_asama;
              }
              return api()
                .postForm('/islem/siparis-islem.php', nextPayload)
                .then(function (resp) {
                  handleOdemeResp(resp);
                });
            });
          }).catch(function (err) {
            okcYerelPendingClear();
            state.busy = false;
            Swal.close();
            loadAdisyon(appRoot());
            var errMsg = pavoOdemeMesajDuzenle((err && err.message) || 'Beko yerel satışı başarısız.');
            
            if (/İptal edildi|iptal|vazgec|zaman asimi|timeout/i.test(errMsg)) {
              showOkcPayCancel({ title: 'Ödeme iptal edildi', sub: errMsg || PAVO_IPTAL_MSG });
            } else {
              Swal.fire('Hata', errMsg, 'error');
            }
          });
          return;
        }
        // UniCloud yanlislikla yerel paket donerse POS IP'ye gitme — cloud bekle akisi
        if (cihazCloudMu(odeme.cihaz)) {
          state.busy = false;
          return api()
            .postForm('/islem/siparis-islem.php', Object.assign({}, payload, { _forceOnline: 1 }))
            .then(function (resp) {
              handleOdemeResp(resp);
            });
        }
        if (!gmYerelPavoVarMi()) {
          state.busy = false;
          Swal.close();
          Swal.fire('Hata', 'Yerel ' + okcMarkaEtiket() + ' satışı yalnızca Gazi Menü programında çalışır.', 'error');
          return;
        }
        state.busy = true;
        odeme.fis = pavoSaleFisHazirla(odeme.fis, payload, odeme);
        showOkcPayWaiting(
          Object.assign(okcPayWaitingOpts(payload, odeme), {
            sub: 'Ödeme cihazına iletiliyor',
          })
        );
        okcYerelPendingSave({
          masa_id: state.masaId,
          adisyon_id: String((state.adisyon && state.adisyon.adisyon_id) || ''),
          payload: Object.assign({}, payload),
          fis: odeme.fis || {},
          cihaz: odeme.cihaz || null,
          marka: odeme.marka || 'pavo',
          bekleyen_kuyruk_id: Number(odeme.bekleyen_kuyruk_id || 0) || 0,
          parcali_okc_asama: odeme.parcali_okc_asama || '',
          started_at: Date.now(),
          sonuc_ok: false,
        });
        var offProgress = null;
        try {
          if (window.GmHost && typeof window.GmHost.onPavoSaleProgress === 'function') {
            offProgress = window.GmHost.onPavoSaleProgress(function (detail) {
              var phase = String((detail && (detail.card_payment_phase || detail.phase)) || '');
              var msg =
                (detail && detail.card_payment_message) ||
                (phase === 'tamam'
                  ? 'Ödeme tamamlandı, kayıt ediliyor…'
                  : phase === 'finalize_askida'
                    ? 'Satış sonlandırılıyor…'
                    : 'Cihazda işlem onaylanıyor…');
              updateOkcPayWaiting(msg);
            });
          }
        } catch (eProg) {
          offProgress = null;
        }
        gmPavoSaleSlipRetry({
          fis: odeme.fis,
          cihaz: odeme.cihaz,
          marka: odeme.marka || 'pavo',
          ui: pavoSaleUiHint(payload, odeme, odeme.fis),
        })
          .then(function (saleRes) {
            if (typeof offProgress === 'function') {
              try {
                offProgress();
              } catch (eOff) {
                /* ignore */
              }
            }
            var sonucLive = (saleRes && saleRes.sonuc) || {};
            if (saleRes && saleRes.ok) {
              pavoOncekiTahsilatEkle(payload);
              okcYerelPendingSave({
                masa_id: state.masaId,
                adisyon_id: String((state.adisyon && state.adisyon.adisyon_id) || ''),
                payload: Object.assign({}, payload),
                fis: odeme.fis || {},
                cihaz: odeme.cihaz || null,
                marka: odeme.marka || 'pavo',
                bekleyen_kuyruk_id: Number(odeme.bekleyen_kuyruk_id || 0) || 0,
                parcali_okc_asama: odeme.parcali_okc_asama || '',
                started_at: Date.now(),
                sonuc_ok: true,
                sonuc: sonucLive,
              });
              return okcYerelTamamGonder(
                {
                  payload: Object.assign({}, payload),
                  fis: odeme.fis || {},
                  bekleyen_kuyruk_id: Number(odeme.bekleyen_kuyruk_id || 0) || 0,
                  parcali_okc_asama: odeme.parcali_okc_asama || '',
                },
                sonucLive,
                { silent: true }
              ).then(function (resp) {
                state.busy = false;
                if (!resp) {
                  try {
                    Swal.close();
                  } catch (eSw) {
                    /* ignore */
                  }
                  Swal.fire('Hata', 'Ödeme kaydı tamamlanamadı. Masa ekranını yenileyin.', 'error');
                  loadAdisyon(appRoot());
                  return;
                }
                finishPayUi(resp);
              });
            }
            okcYerelPendingClear();
            var nextPayload = Object.assign({}, payload, {
              okc_yerel_direkt: 1,
              okc_yerel_tamam: 1,
              okc_yerel_sonuc: JSON.stringify({
                error: (saleRes && saleRes.error) || 'Pavo ödemesi iptal edildi.',
                phase: 'iptal',
              }),
              okc_yerel_fis: JSON.stringify(odeme.fis || {}),
            });
            if (odeme.bekleyen_kuyruk_id) {
              nextPayload.okc_bekleyen_kuyruk_id = odeme.bekleyen_kuyruk_id;
            }
            if (odeme.parcali_okc_asama) {
              nextPayload.parcali_okc_asama = odeme.parcali_okc_asama;
            }
            return api()
              .postForm('/islem/siparis-islem.php', nextPayload)
              .then(function (resp) {
                handleOdemeResp(resp);
              });
          })
          .catch(function (err) {
            if (typeof offProgress === 'function') {
              try {
                offProgress();
              } catch (eOff2) {
                /* ignore */
              }
            }
            okcYerelPendingClear();
            state.busy = false;
            Swal.close();
            loadAdisyon(appRoot());
            var errMsg = pavoOdemeMesajDuzenle((err && err.message) || 'Pavo yerel satışı başarısız.');
            var iptalMi = /İptal edildi|iptal|vazgec|zaman asimi|timeout/i.test(errMsg);
            if (iptalMi) {
              showOkcPayCancel({ title: 'Ödeme iptal edildi', sub: errMsg || PAVO_IPTAL_MSG });
            } else {
              Swal.fire('Hata', errMsg, 'error');
            }
          });
        return;
      }
      if (odeme.durum === 'okc_pairing' || isPavoPairingResp(odeme)) {
        if (applied) persistAdisyonLocal(rollback);
        applied = null;
        state.busy = true;
        var pairCode = extractPairingCode(odeme);
        var pairHtml =
          '<div style="font-size:12px;color:#64748b;margin-bottom:10px">' +
          okcMarkaEtiket() +
          ' cihazında bu kodu onaylayın.</div>';
        if (pairCode) {
          pairHtml +=
            '<div style="font-size:40px;font-weight:800;letter-spacing:8px;color:#0f172a;margin:14px 0 6px">' +
            esc(pairCode) +
            '</div>';
        }
        pairHtml +=
          '<div style="font-size:12px;color:#94a3b8;margin-top:8px">Onay bekleniyor…</div>';
        Swal.fire({
          icon: 'question',
          title: 'Eşleşme kodunu giriniz',
          html: pairHtml,
          allowOutsideClick: false,
          allowEscapeKey: true,
          showConfirmButton: false,
          showCancelButton: true,
          cancelButtonText: 'Vazgeç',
          didOpen: function () {
            if (Swal.showLoading) Swal.showLoading();
          },
        }).then(function (r) {
          if (r && r.dismiss === Swal.DismissReason.cancel) {
            pairAbort = true;
            state.busy = false;
            loadAdisyon(appRoot());
          }
        });
        var pairTries = 0;
        var pairAbort = false;
        var pollPair = function () {
          if (state.destroyed || pairAbort) {
            state.busy = false;
            return;
          }
          pairTries++;
          api()
            .postForm('/islem/okc-pavo-islem.php', { islem: 'pavo_pairing_durum' })
            .then(function (resp) {
              var st = String((resp && (resp.status || resp.durum)) || '');
              if (st === 'success' || st === 'ok' || (resp && resp.ok === true)) {
                return Swal.fire({
                  icon: 'success',
                  title: 'Tamam',
                  text: 'Eşleştirme onaylandı. Ödeme devam ediyor…',
                  timer: 1400,
                  showConfirmButton: true,
                  confirmButtonText: 'OK',
                }).then(function () {
                  Swal.fire({
                    html:
                      (okcPayUi() &&
                        okcPayUi().waitingHtml(okcPayWaitingOpts(payload, odeme))) ||
                      '<div>Ödeme devam ediyor…</div>',
                    title: '',
                    background: 'transparent',
                    allowOutsideClick: false,
                    allowEscapeKey: false,
                    showConfirmButton: false,
                    showCancelButton: false,
                    customClass: {
                      container: 'gm-okc-pay-container',
                      popup: 'gm-okc-pay-popup',
                    },
                  });
                  return api()
                    .postForm('/islem/siparis-islem.php', payload)
                    .then(function (resp2) {
                      handleOdemeResp(resp2);
                    });
                });
              }
              if (st === 'rejected' || st === 'cancelled' || (resp && resp.rejected === true)) {
                state.busy = false;
                Swal.close();
                loadAdisyon(appRoot());
                Swal.fire({
                  icon: 'info',
                  title: 'Eşleştirme bitti',
                  text: (resp && (resp.message || resp.mesaj)) || 'Eşleştirme reddedildi veya süre doldu.',
                  confirmButtonText: 'OK',
                });
                return;
              }
              // status=error (CSRF/ağ) → dialogu kapatma, beklemeye devam
              if (st === 'error') {
                if (pairTries < 90) {
                  setTimeout(pollPair, 1200);
                  return;
                }
                state.busy = false;
                Swal.close();
                loadAdisyon(appRoot());
                Swal.fire({
                  icon: 'error',
                  title: 'Eşleştirme durumu alınamadı',
                  text: (resp && (resp.message || resp.mesaj)) || 'Lütfen tekrar deneyin.',
                  confirmButtonText: 'OK',
                });
                return;
              }
              var nextCode = extractPairingCode(resp) || pairCode;
              if (nextCode && nextCode !== pairCode) {
                pairCode = nextCode;
              }
              try {
                var htmlEl = Swal.getHtmlContainer && Swal.getHtmlContainer();
                if (htmlEl) {
                  var h =
                    '<div style="font-size:12px;color:#64748b;margin-bottom:10px">' +
                    esc(okcMarkaEtiket()) +
                    ' cihazında bu kodu onaylayın.</div>';
                  if (pairCode) {
                    h +=
                      '<div style="font-size:40px;font-weight:800;letter-spacing:8px;color:#0f172a;margin:14px 0 6px">' +
                      esc(pairCode) +
                      '</div>';
                  }
                  h +=
                    '<div style="font-size:12px;color:#94a3b8;margin-top:8px">Onay bekleniyor…</div>';
                  htmlEl.innerHTML = h;
                }
              } catch (_) {}
              if (pairTries < 90) {
                setTimeout(pollPair, 1000);
                return;
              }
              state.busy = false;
              Swal.close();
              loadAdisyon(appRoot());
              Swal.fire({
                icon: 'info',
                title: 'Eşleştirme bekleniyor',
                text: 'Cihazda kodu onaylayıp ödemeyi tekrar deneyin.',
                confirmButtonText: 'OK',
              });
            })
            .catch(function () {
              if (pairTries < 90) {
                setTimeout(pollPair, 1200);
                return;
              }
              state.busy = false;
              Swal.close();
              loadAdisyon(appRoot());
              toast('Eşleştirme durumu alınamadı', 'error');
            });
        };
        setTimeout(pollPair, 800);
        return;
      }
      if (odeme.durum === 'okc_bekle') {
        // Optimistic uygulanmışsa geri al — cihaz onayı şart
        if (applied) persistAdisyonLocal(rollback);
        applied = null;
        // Beko Cloud: panel çoğu zaman okc_bekle + fis'siz doner. Fis yoksa adisyondan kur;
        // kuramazsak ajan poll'a dus (eski "fis olusmadi" hatasi yok).
        var bekoFisBekle =
          gmBekoAktifMi() && gmBekoCloudAktifMi() ? gmBekoFisHazirla(odeme, payload) : null;
        if (gmBekoAktifMi() && gmBekoCloudAktifMi() && bekoFisBekle) {
          odeme.fis = bekoFisBekle;
          var bekleKid = Number(odeme.kuyruk_id || odeme.bekleyen_kuyruk_id || 0) || 0;
          state.busy = true;
          showOkcPayWaiting(
            Object.assign(okcPayWaitingOpts(payload, odeme, odeme.mesaj), {
              sub: 'POS’a gönderiliyor…',
            })
          );
          if (!gmYerelPavoVarMi()) {
            state.busy = false;
            Swal.close();
            Swal.fire('Hata', 'Beko satışı yalnızca Gazi Menü programında çalışır.', 'error');
            return;
          }
          // Once kuyrugu iptal et (ajan ayni anda sale_send yapmasin), sonra yerel sepet
          var cancelAgentJob =
            bekleKid > 0
              ? api()
                  .postForm('/islem/okc-pavo-islem.php', {
                    islem: 'okc_kuyruk_vazgec',
                    kuyruk_id: bekleKid,
                  })
                  .catch(function () {
                    return null;
                  })
              : Promise.resolve(null);
          // Kisa bekle — ajan lease yarisi icin
          cancelAgentJob = cancelAgentJob.then(function () {
            return new Promise(function (r) {
              setTimeout(r, 400);
            });
          });
          cancelAgentJob.then(function () {
            var resolveC =
              window.GmHost && typeof window.GmHost.getOkcCihaz === 'function'
                ? window.GmHost.getOkcCihaz({ localOnly: true }).then(function (r) {
                    var localC = r && r.cihaz ? r.cihaz : null;
                    var ct = String((localC && (localC.connection_type || localC.baglanti_tipi)) || '')
                      .toUpperCase()
                      .replace(/[-\s]/g, '_');
                    var yamlWire =
                      localC &&
                      (ct.indexOf('WIRE') >= 0 ||
                        ct.indexOf('HUB') >= 0 ||
                        ct.indexOf('USB') >= 0 ||
                        ct.indexOf('KABLOLU') >= 0 ||
                        (ct.indexOf('KABLO') >= 0 && ct.indexOf('KABLOSUZ') < 0)) &&
                      ct.indexOf('KABLOSUZ') < 0;
                    if (yamlWire) {
                      window.GM_OKC_CONNECTION_TYPE = 'WIRE';
                      return Object.assign({}, localC, {
                        connection_type: 'WIRE',
                        marka: 'beko',
                        bridge_url: localC.bridge_url || 'http://127.0.0.1:18787',
                      });
                    }
                    if (
                      localC &&
                      (localC.client_id ||
                        localC.cloud_client_id ||
                        /CLOUD|TOKEN|KABLOSUZ/i.test(String(localC.connection_type || '')))
                    ) {
                      window.GM_OKC_CONNECTION_TYPE = 'TOKEN_CLOUD';
                      return Object.assign({}, localC, {
                        connection_type: 'TOKEN_CLOUD',
                        marka: 'beko',
                      });
                    }
                    return Object.assign({}, localC || odeme.cihaz || {}, { marka: 'beko' });
                  })
                : Promise.resolve(
                    Object.assign({}, odeme.cihaz || {}, {
                      connection_type:
                        /WIRE|KABLOLU|HUB/i.test(
                          String((odeme.cihaz && odeme.cihaz.connection_type) || '')
                        )
                          ? 'WIRE'
                          : 'TOKEN_CLOUD',
                      marka: 'beko',
                    })
                  );
            return resolveC.then(function (cihazForSale) {
              var offP = null;
              try {
                if (window.GmHost && typeof window.GmHost.onPavoSaleProgress === 'function') {
                  offP = window.GmHost.onPavoSaleProgress(function (detail) {
                    updateOkcPayWaiting(
                      (detail && detail.card_payment_message) || 'Ödeme cihazında onay bekleniyor'
                    );
                  });
                }
              } catch (_) {
                offP = null;
              }
              return gmPavoSaleSlipRetry({
                fis: bekoFisBekle,
                cihaz: cihazForSale,
                marka: 'beko',
              }).then(function (saleRes) {
                if (typeof offP === 'function') {
                  try {
                    offP();
                  } catch (_) {
                    /* ignore */
                  }
                }
                if (saleRes && saleRes.ok) {
                  return okcYerelTamamGonder(
                    {
                      payload: Object.assign({}, payload),
                      fis: bekoFisBekle,
                      bekleyen_kuyruk_id: 0,
                      parcali_okc_asama: odeme.parcali_okc_asama || '',
                    },
                    (saleRes && saleRes.sonuc) || {},
                    { silent: true }
                  ).then(function (resp) {
                    state.busy = false;
                    if (!resp) {
                      Swal.fire(
                        'Hata',
                        'Ödeme POS’ta alındı ama kayıt tamamlanamadı. Masayı yenileyin.',
                        'error'
                      );
                      loadAdisyon(appRoot());
                      return;
                    }
                    finishPayUi(resp);
                  });
                }
                state.busy = false;
                Swal.close();
                loadAdisyon(appRoot());
                var errMsg = pavoOdemeMesajDuzenle(
                  (saleRes && saleRes.error) || 'Beko ödeme başarısız.'
                );
                if (/iptal|vazgec|timeout|zaman/i.test(errMsg)) {
                  showOkcPayCancel({ title: 'Ödeme iptal edildi', sub: errMsg });
                } else {
                  Swal.fire('Hata', errMsg, 'error');
                }
              });
            });
          }).catch(function (err) {
            state.busy = false;
            Swal.close();
            loadAdisyon(appRoot());
            Swal.fire('Hata', (err && err.message) || 'Beko ödeme başarısız.', 'error');
          });
          return;
        }

        state.busy = true;
        var kuyrukId = Number(odeme.kuyruk_id || 0) || 0;
        var pollAborted = false;
        var pollStartedAt = Date.now();
        showOkcPayWaiting(okcPayWaitingOpts(payload, odeme, odeme.mesaj));
        var tries = 0;
        var poll = function () {
          if (state.destroyed || pollAborted) {
            state.busy = false;
            return;
          }
          if (Date.now() - pollStartedAt > PAVO_ODEME_BEKLE_MS) {
            pollAborted = true;
            state.busy = false;
            if (kuyrukId > 0) {
              api()
                .postForm('/islem/okc-pavo-islem.php', {
                  islem: 'okc_kuyruk_vazgec',
                  kuyruk_id: kuyrukId,
                })
                .catch(function () {})
                .then(function () {
                  loadAdisyon(appRoot());
                  showOkcPayCancel({ title: 'Ödeme iptal edildi', sub: PAVO_IPTAL_MSG });
                });
              return;
            }
            loadAdisyon(appRoot());
            showOkcPayCancel({ title: 'Ödeme iptal edildi', sub: PAVO_IPTAL_MSG });
            return;
          }
          tries++;
          var nextPayload = Object.assign({}, payload, {
            okc_kuyruk_id: kuyrukId,
          });
          if (odeme.parcali_okc_asama) {
            nextPayload.parcali_okc_asama = odeme.parcali_okc_asama;
          }
          api()
            .postForm('/islem/siparis-islem.php', nextPayload)
            .then(function (resp) {
              if (pollAborted) return;
              if (resp && resp.durum === 'okc_bekle') {
                kuyrukId = Number(resp.kuyruk_id || kuyrukId) || kuyrukId;
                if (resp.parcali_okc_asama) odeme.parcali_okc_asama = resp.parcali_okc_asama;
                var bekleMesaj = String(resp.mesaj || '');
                // Beko: "sira numarasi" vb. bekleme metinleri yanlis iptal sayilmasin
                var iptalPoll = gmBekoAktifMi()
                  ? /iptal edildi|odeme iptal|vazgec|vazgeç|abandon/i.test(bekleMesaj)
                  : /iptal|vazgec|vazgeç|abandon|sira numarasi|işlem sırası/i.test(bekleMesaj);
                if (iptalPoll) {
                  state.busy = false;
                  loadAdisyon(appRoot());
                  showOkcPayCancel({
                    title: 'Ödeme iptal edildi',
                    sub: pavoOdemeMesajDuzenle(bekleMesaj),
                  });
                  return;
                }
                updateOkcPayWaiting(bekleMesaj);
                // Beko Wire/Cloud: POS onayi uzun surebilir; tries limiti UI'yi erken kesmesin
                var maxTries = gmBekoAktifMi() ? 4000 : 120;
                if (tries < maxTries) {
                  setTimeout(poll, okcBeklePollMs());
                  return;
                }
                state.busy = false;
                loadAdisyon(appRoot());
                showOkcPayCancel({ title: 'Ödeme iptal edildi', sub: PAVO_IPTAL_MSG });
                return;
              }
              // Cloud odeme surerken panelin dondugu eski Wire hatasini yut — POS'ta islem acik olabilir
              if (
                gmBekoAktifMi() &&
                resp &&
                resp.durum !== 'tamam' &&
                gmBekoStaleWireHatasiMi(resp.mesaj)
              ) {
                updateOkcPayWaiting('POS’ta ödeme bekleniyor…');
                setTimeout(poll, okcBeklePollMs());
                return;
              }
              state.busy = false;
              if (!resp || resp.durum !== 'tamam') {
                loadAdisyon(appRoot());
                var iptalMi =
                  resp &&
                  /iptal|vazgec|vazgeç|abandon/i.test(String(resp.mesaj || ''));
                if (iptalMi) {
                  showOkcPayCancel({
                    title: 'Ödeme iptal edildi',
                    sub: pavoOdemeMesajDuzenle((resp && resp.mesaj) || PAVO_IPTAL_MSG),
                  });
                } else if (resp && resp.okc === 'ajan_yok') {
                  Swal.fire('OKC Ajan', pavoOdemeMesajDuzenle((resp && resp.mesaj) || 'Ödeme alınamadı.'), 'error');
                } else {
                  Swal.fire('Hata', pavoOdemeMesajDuzenle((resp && resp.mesaj) || 'Ödeme alınamadı.'), 'error');
                }
                return;
              }
              finishPayUi(resp);
            })
            .catch(function (err) {
              if (pollAborted) return;
              var maxTriesCatch = gmBekoAktifMi() ? 4000 : 120;
              if (tries < maxTriesCatch) {
                setTimeout(poll, okcBeklePollMs());
                return;
              }
              state.busy = false;
              Swal.close();
              loadAdisyon(appRoot());
              toast(
                'Ödeme durumu belirsiz' + (err && err.status ? ' (' + err.status + ')' : ''),
                'error'
              );
            });
        };
        setTimeout(poll, 50);
        return;
      }
      state.busy = false;
      if (odeme.durum !== 'tamam') {
        if (isPavoPairingResp(odeme)) {
          odeme.durum = 'okc_pairing';
          return handleOdemeResp(odeme);
        }
        // Beko: panel Wire hatasi + kuyruk_id verdiyse bekleme akisina gir (POS'a sepet gitmis olabilir)
        if (
          gmBekoAktifMi() &&
          gmBekoStaleWireHatasiMi(odeme.mesaj) &&
          Number(odeme.kuyruk_id || 0) > 0
        ) {
          odeme.durum = 'okc_bekle';
          return handleOdemeResp(odeme);
        }
        if (applied) persistAdisyonLocal(rollback);
        loadAdisyon(appRoot(), { silent: true });
        var iptalFinal = /iptal|İptal edildi|zaten bekleyen|\b30\b/i.test(String(odeme.mesaj || ''));
        if (iptalFinal) {
          showOkcPayCancel({
            title: 'Ödeme iptal edildi',
            sub: pavoOdemeMesajDuzenle(odeme.mesaj || PAVO_IPTAL_MSG),
          });
        } else {
          Swal.fire(
            odeme.okc === 'ajan_yok' ? 'OKC Ajan' : 'Hata',
            pavoOdemeMesajDuzenle(odeme.mesaj || 'Ödeme alınamadı.'),
            'error'
          );
        }
        return;
      }
      Swal.close();
      finishPayUi(odeme);
    }

    api()
      .postForm('/islem/siparis-islem.php', payload)
      .then(handleOdemeResp)
      .catch(function (err) {
        state.busy = false;
        Swal.close();
        if (applied) {
          try {
            api().enqueueMutation({ path: '/islem/siparis-islem.php', fields: payload });
            toast('Yerelde alındı — internet gelince aktarılacak', 'info');
          } catch (eQ) {
            persistAdisyonLocal(rollback);
            Swal.fire('Hata', 'Ödeme kaydedilemedi. Adisyonu kontrol edin.', 'error');
          }
          return;
        }
        loadAdisyon(appRoot()).then(function () {
          var ad = state.adisyon || {};
          var kalan = Number(ad.kalan_tutar != null ? ad.kalan_tutar : ad.toplam) || 0;
          if (kalan <= 0.009 && (Number(ad.odenen_tutar) || 0) > 0.009) {
            Swal.fire({
              icon: 'success',
              title: 'Ödeme alındı',
              text: 'Bağlantı cevabı gecikti ama hesap ödenmiş görünüyor.',
              timer: 2400,
              showConfirmButton: false,
            });
            onClose(true);
            return;
          }
          Swal.fire(
            'Hata',
            'Ödeme tamamlanamadı' + (err && err.status ? ' (HTTP ' + err.status + ')' : '') + '. Adisyonu kontrol edin.',
            'error'
          );
        });
      });
  }

  function doPay(tip, mod, tutar) {
    var payload = {
      islem: 'odeme_al',
      masa_id: state.masaId,
      odeme_tipi: tip || 'nakit',
      odeme_modu: mod || 'tumu',
    };
    if (mod === 'tutar') payload.tutar = tutar;
    doPayPayload(payload);
  }

  function odemeKalem(satirId, satirAdet, satirNetTutar) {
    if (parseFloat(satirNetTutar || 0) <= 0.009) {
      toast('Bu kalem ücretsiz / hediye', 'info');
      return;
    }
    if (!window.Swal) return;
    selfServisOdemeOnAdimiYap(function (ssEk) {
      Swal.fire({
        title: 'Ürün Bazlı Ödeme',
        html:
          (ssEk && ssEk.self_servis_musteri_adi
            ? '<div style="font-size:13px;font-weight:700;color:#4f46e5;margin-bottom:8px">Müşteri: ' +
              esc(ssEk.self_servis_musteri_adi) +
              '</div>'
            : '') +
          '<div class="bg-emerald-50 border border-emerald-100 rounded-xl p-3 text-sm font-black text-emerald-700">Ödenecek: ' +
          fmtTl(satirNetTutar) +
          ' ₺</div>' +
          (gmYerelPavoVarMi() && String(window.GM_OKC_MARKA || '').toLowerCase() !== 'beko'
            ? '<div style="font-size:11px;font-weight:700;color:#4f46e5;margin-top:8px;text-align:center">Pavo’ya normal adisyon olarak gider</div>'
            : String(window.GM_OKC_MARKA || '').toLowerCase() === 'beko'
              ? '<div style="font-size:11px;font-weight:700;color:#4f46e5;margin-top:8px;text-align:center">Beko POS’a fiş olarak gider</div>'
              : '') +
          '<div style="display:flex;gap:8px;justify-content:center;margin-top:12px">' +
          '<button type="button" class="swal2-confirm swal2-styled" data-pay="nakit">Nakit</button>' +
          '<button type="button" class="swal2-confirm swal2-styled" data-pay="kredi_karti">Kart</button>' +
          '</div>',
        showConfirmButton: false,
        showCancelButton: true,
        cancelButtonText: 'Vazgeç',
        didOpen: function (popup) {
          popup.querySelectorAll('[data-pay]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              Swal.close();
              var tip = btn.getAttribute('data-pay') || 'nakit';
              var payload = {
                islem: 'odeme_al',
                masa_id: state.masaId,
                odeme_modu: 'secili',
                odeme_tipi: tip,
                tutar: Math.round((parseFloat(satirNetTutar) || 0) * 100) / 100,
                kalemler: JSON.stringify([{ id: satirId, adet: satirAdet }]),
              };
              if (ssEk && ssEk.self_servis_musteri_adi) {
                payload.self_servis_musteri_adi = ssEk.self_servis_musteri_adi;
              }
              doPayPayload(payload);
            });
          });
        },
      });
    });
  }

  function odemeIadePayTypeNormalize(tip) {
    var t = String(tip || '')
      .toLowerCase()
      .trim();
    if (t === 'nakit' || t === 'cash' || t === 'nakit_odeme') return 'nakit';
    if (
      t === 'kredi_karti' ||
      t === 'kart' ||
      t === 'card' ||
      t === 'credit_card' ||
      t === 'pos'
    ) {
      return 'kredi_karti';
    }
    if (t === 'parcali' || t === 'partial' || t === 'split') return 'parcali';
    return t;
  }

  function odemeGeriAl(siparisID, pin, onSuccess, payType) {
    var payload = { islem: 'odeme_geri_al', s_id: siparisID };
    if (pin) payload.pin = pin;
    var tip = odemeIadePayTypeNormalize(payType);
    var nakitIade = tip === 'nakit';
    var kartIade = tip === 'kredi_karti';
    var ct = String(window.GM_OKC_CONNECTION_TYPE || '')
      .toUpperCase()
      .replace(/[-\s]/g, '_');
    var markaOkc = String(window.GM_OKC_MARKA || window.GM_OKC_BRAND || '')
      .toLowerCase()
      .trim();
    var bekoCloudBekle =
      markaOkc === 'beko' &&
      (ct.indexOf('CLOUD') >= 0 ||
        ct.indexOf('TOKEN_API') >= 0 ||
        ct.indexOf('KABLOSUZ') >= 0);
    var bekoWireBekle =
      markaOkc === 'beko' &&
      !bekoCloudBekle &&
      (ct === 'WIRE' ||
        ct.indexOf('WIRE') >= 0 ||
        ct.indexOf('HUB') >= 0 ||
        ct === '' ||
        ct === 'KABLO' ||
        ct === 'KABLOLU');
    var pavoBekle =
      markaOkc !== 'beko' &&
      (ct === 'REST' || ct === 'REST_AGENT' || ct === 'UNICLOUD' || ct === 'UNI_CLOUD' || ct === 'CLOUD');
    if (pavoBekle || bekoWireBekle || bekoCloudBekle) {
      showOkcPayWaiting({
        mode: 'refund',
        payType: tip || undefined,
        title: nakitIade ? 'Nakit iadesi' : kartIade ? 'Kart iadesi' : 'Ödeme iadesi',
        sub: bekoCloudBekle
          ? 'Token Cloud sepeti iptal ediliyor'
          : bekoWireBekle
          ? 'POS cihazında fiş iptali onaylanıyor'
          : nakitIade
            ? 'Cihazda nakit iadesi onaylanıyor'
            : 'Cihazda iade onaylanıyor',
        brand: bekoWireBekle || bekoCloudBekle
          ? 'Gazi Menü · Beko İade'
          : nakitIade
            ? 'Gazi Menü · Nakit İade'
            : 'Gazi Menü · İade',
      });
    }
    var pollVoid = function (kuyrukId, tries) {
      tries = tries || 0;
      if (tries > 90) {
        showOkcPayCancel({
          mode: 'refund',
          title: 'İade alınamadı',
          sub: 'POS iptal zaman aşımı',
          timer: 2600,
        });
        return;
      }
      api()
        .postForm('/islem/siparis-islem.php', {
          islem: 'odeme_geri_al',
          s_id: siparisID,
          okc_kuyruk_id: kuyrukId,
          pin: pin || undefined,
        })
        .then(function (res2) {
          if (res2 && res2.durum === 'okc_bekle') {
            updateOkcPayWaiting(res2.mesaj || 'POS fiş iptali bekleniyor…');
            setTimeout(function () {
              pollVoid(Number(res2.kuyruk_id || kuyrukId) || kuyrukId, tries + 1);
            }, gmBekoWireAktifMi() ? 150 : 500);
            return;
          }
          if (res2 && res2.durum === 'tamam') {
            okcYerelPendingClear();
            var adet = Number(res2.geri_alinan_adet || 0) || 0;
            var okText = (res2 && res2.mesaj) || 'Tutar hesaba iade edildi';
            if (adet > 1 && !/kalem birlikte/i.test(okText)) {
              okText = 'Aynı ödemeye bağlı ' + adet + ' kalem birlikte iade edildi';
            }
            showOkcPaySuccess({
              mode: 'refund',
              payType: tip || undefined,
              title: 'İade tamamlandı',
              sub: okText,
              brand: 'POS iade onaylandı',
              timer: 2400,
            });
            if (typeof onSuccess === 'function') onSuccess(res2);
            else loadAdisyon(appRoot());
            return;
          }
          showOkcPayCancel({
            mode: 'refund',
            title: 'İade alınamadı',
            sub: (res2 && res2.mesaj) || 'POS iptali tamamlanamadı',
            timer: 2600,
          });
        })
        .catch(function () {
          showOkcPayCancel({
            mode: 'refund',
            title: 'İade alınamadı',
            sub: 'Bağlantı hatası',
            timer: 2600,
          });
        });
    };
    api()
      .postForm('/islem/siparis-islem.php', payload)
      .then(function (res) {
        if (pinYanitIsle(res, {
          title: 'Ödeme Geri Alma PIN',
          text: 'PIN giriniz',
          onConfirm: function (girilenPin) {
            odemeGeriAl(siparisID, girilenPin, onSuccess, tip || payType);
          },
        })) {
          return;
        }
        if (res && res.durum === 'okc_bekle' && Number(res.kuyruk_id || 0) > 0) {
          updateOkcPayWaiting(res.mesaj || 'POS fiş iptali bekleniyor…');
          pollVoid(Number(res.kuyruk_id), 0);
          return;
        }
        if (res && res.durum === 'tamam') {
          okcYerelPendingClear();
          var adet = Number(res.geri_alinan_adet || 0) || 0;
          var okText = (res && res.mesaj) || 'Tutar hesaba iade edildi';
          if (adet > 1 && !/kalem birlikte/i.test(okText)) {
            okText = 'Aynı ödemeye bağlı ' + adet + ' kalem birlikte iade edildi';
          }
          var tipOk = odemeIadePayTypeNormalize(
            (res && (res.odeme_yontemi || res.odeme_tipi || res.payType)) || tip || payType
          );
          var nakitOk = tipOk === 'nakit';
          showOkcPaySuccess({
            mode: 'refund',
            payType: tipOk || undefined,
            title: 'İade tamamlandı',
            sub: okText,
            brand: nakitOk ? 'Nakit iade onaylandı' : 'İade onaylandı',
            timer: 2400,
          });
          if (typeof onSuccess === 'function') {
            onSuccess(res);
          } else {
            loadAdisyon(appRoot());
          }
        } else if (res && res.okc_pairing) {
          Swal.fire({
            icon: 'warning',
            title: okcMarkaEtiket() + ' eşleştirme gerekli',
            text: (res && res.mesaj) || 'Geri alınamadı',
            confirmButtonText: 'OK',
          });
        } else {
          showOkcPayCancel({
            mode: 'refund',
            title: 'İade alınamadı',
            sub: (res && res.mesaj) || 'İşlem tamamlanamadı',
            timer: 2600,
          });
        }
      })
      .catch(function () {
        showOkcPayCancel({
          mode: 'refund',
          title: 'İade alınamadı',
          sub: 'Bağlantı hatası. Tekrar deneyin.',
          timer: 2600,
        });
      });
  }

  function onNot() {
    if (state.selectedDraftKey && draftFind(state.selectedDraftKey)) {
      openDraftNot(state.selectedDraftKey);
      return;
    }
    var ids = selectedIds();
    var sid = Number(ids[0] || state.lastKalemId || 0);
    if (!sid) {
      toast('Not için önizleme veya adisyondan ürün seçin', 'info');
      return;
    }
    openKalemNot(sid);
  }

  function masaGecmisParaFmt(n) {
    return (parseFloat(n || 0) || 0).toFixed(2).replace('.', ',') + ' ₺';
  }

  function masaGecmisAdisyonDetayHtml(ad) {
    var html = '<div class="masa-gecmis-detay">';
    html += '<div class="masa-gecmis-kart-meta mb-2">';
    if (ad.acilis_saat) html += '<span>Açılış ' + esc(ad.acilis_saat) + '</span>';
    if (ad.sure_dakika > 0) html += '<span>· ' + esc(ad.sure_dakika) + ' dk</span>';
    html +=
      '<span class="masa-gecmis-badge"><i class="fa-solid fa-wallet"></i> ' +
      esc(ad.odeme_etiket || '') +
      '</span>';
    html += '</div>';
    if (Array.isArray(ad.odeme_satirlar) && ad.odeme_satirlar.length > 1) {
      html += '<div class="flex flex-wrap gap-1 mb-2">';
      ad.odeme_satirlar.forEach(function (os) {
        if (!os || !os.tutar) return;
        html +=
          '<span class="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">' +
          esc(os.etiket || os.yontem || 'Ödeme') +
          ': ' +
          masaGecmisParaFmt(os.tutar) +
          '</span>';
      });
      html += '</div>';
    }
    html +=
      '<table class="masa-gecmis-tablo"><thead><tr><th>Ürün</th><th style="text-align:center">Adet</th><th style="text-align:right">Tutar</th><th></th></tr></thead><tbody>';
    (ad.kalemler || []).forEach(function (k) {
      var iadeSatir = k.iade_mi === true || k.ekstra_tip === 'iade';
      var tutarCls = iadeSatir ? ' text-rose-600' : '';
      html +=
        '<tr><td><div class="font-bold text-slate-800' +
        (iadeSatir ? ' text-rose-700' : '') +
        '">' +
        esc(k.ad || '') +
        '</div>';
      if (k.varyasyon) {
        html += '<div class="text-[10px] text-slate-500">' + esc(k.varyasyon) + '</div>';
      }
      if (k.not) {
        html +=
          '<div class="text-[10px] text-amber-700 font-bold"><i class="fa-solid fa-note-sticky"></i> ' +
          esc(k.not) +
          '</div>';
      }
      if (k.kupon_kod) {
        html += '<div class="text-[10px] text-emerald-700">' + esc(k.kupon_kod) + '</div>';
      }
      html +=
        '</td><td style="text-align:center;font-weight:700;">' +
        esc(String(k.adet)) +
        '</td>';
      html +=
        '<td style="text-align:right;font-weight:800;" class="' +
        tutarCls +
        '">' +
        (iadeSatir && parseFloat(k.tutar || 0) < 0 ? '-' : '') +
        masaGecmisParaFmt(Math.abs(parseFloat(k.tutar || 0) || 0)) +
        '</td>';
      html += '<td style="text-align:right;white-space:nowrap;">';
      if (k.iade_edilebilir && window.GmAccess && window.GmAccess.can('odeme')) {
        html +=
          '<button type="button" class="masa-gecmis-iade-btn text-[10px] font-black text-rose-600 bg-rose-50 border border-rose-100 px-2 py-1 rounded-lg hover:bg-rose-500 hover:text-white transition" data-sid="' +
          esc(String(k.id)) +
          '" data-odeme="' +
          esc(String(ad.odeme_yontemi || '')) +
          '" title="' +
          esc(okcMarkaEtiket()) +
          ' iade"><i class="fa-solid fa-rotate-left"></i> İade</button>';
      }
      html += '</td></tr>';
    });
    html += '</tbody></table>';
    html +=
      '<div class="mt-3 pt-2 border-t border-slate-200 space-y-1 text-[11px] font-bold text-slate-600">';
    html +=
      '<div class="flex justify-between"><span>Ara toplam</span><span>' +
      masaGecmisParaFmt(ad.toplam_tutar) +
      '</span></div>';
    if (parseFloat(ad.toplam_indirim || 0) > 0) {
      html +=
        '<div class="flex justify-between text-rose-600"><span>İndirim</span><span>-' +
        masaGecmisParaFmt(ad.toplam_indirim) +
        '</span></div>';
    }
    html +=
      '<div class="flex justify-between text-sm font-black text-slate-900 pt-1"><span>Net</span><span>' +
      masaGecmisParaFmt(ad.net_tutar) +
      '</span></div>';
    html += '</div>';
    if (ad.geri_getirilebilir !== false) {
      html +=
        '<button type="button" class="masa-gecmis-geri-getir-btn" data-gecmis-id="' +
        esc(String(ad.id || '')) +
        '"><i class="fa-solid fa-rotate-left"></i> Adisyonu geri getir</button>';
    }
    html += '</div>';
    return html;
  }

  function masaGecmisListeHtml(data) {
    var adisyonlar = Array.isArray(data.adisyonlar) ? data.adisyonlar : [];
    if (adisyonlar.length === 0) {
      return (
        '<div class="masa-gecmis-bos"><i class="fa-regular fa-folder-open text-2xl mb-2 block"></i>' +
        'Bu iş gününde bu masa için kapanmış adisyon yok.</div>'
      );
    }
    var html = '<div class="masa-gecmis-wrap">';
    html +=
      '<div class="masa-gecmis-ozet"><span>' +
      adisyonlar.length +
      ' adisyon</span><span>' +
      masaGecmisParaFmt((data.ozet && data.ozet.toplam_net) || 0) +
      '</span></div>';
    adisyonlar.forEach(function (ad) {
      html += '<details class="masa-gecmis-kart">';
      html += '<summary>';
      html += '<div class="masa-gecmis-kart-head"><div>';
      html +=
        '<div class="masa-gecmis-kart-id">#' +
        esc(ad.id) +
        ' · ' +
        esc(ad.kapanis_saat || '') +
        '</div>';
      html += '<div class="masa-gecmis-kart-meta">';
      html += '<span>' + esc(ad.kalem_sayisi || 0) + ' kalem</span>';
      if (ad.sure_dakika > 0) html += '<span>· ' + esc(ad.sure_dakika) + ' dk</span>';
      html +=
        '<span class="masa-gecmis-badge">' + esc(ad.odeme_etiket || '') + '</span>';
      html += '</div></div>';
      html +=
        '<div class="masa-gecmis-kart-tutar">' +
        masaGecmisParaFmt(ad.net_tutar) +
        '</div>';
      html += '</div></summary>';
      html += masaGecmisAdisyonDetayHtml(ad);
      html += '</details>';
    });
    html += '</div>';
    return html;
  }

  function masaGecmisDonemEtiket(data) {
    if (data && data.is_gunu && data.is_gunu.label) return String(data.is_gunu.label);
    return 'Bu iş günü';
  }

  function masaGecmisModalHtml(data) {
    var etiket = masaGecmisDonemEtiket(data);
    var basBit = '';
    if (data && data.is_gunu && data.is_gunu.bas) {
      var bas = String(data.is_gunu.bas).replace('T', ' ').slice(0, 16);
      var bit = data.is_gunu.bit ? String(data.is_gunu.bit).replace('T', ' ').slice(0, 16) : '';
      basBit =
        '<p class="text-[11px] font-bold text-slate-500 mb-2">' +
        esc(etiket) +
        (bas ? ' · ' + esc(bas) + (bit ? ' – ' + esc(bit) : '') : '') +
        '</p>';
    } else if (data && data.mesaj) {
      basBit = '<p class="text-[11px] font-bold text-slate-500 mb-2">' + esc(data.mesaj) + '</p>';
    }
    return basBit + masaGecmisListeHtml(data);
  }

  function masaGecmisModalYenile() {
    api()
      .postForm('/islem/siparis-islem.php', {
        islem: 'masa_gecmis_listele',
        masa_id: state.masaId,
      })
      .then(function (data) {
        if (!data || data.durum === 'hata' || !window.Swal || !Swal.getHtmlContainer) return;
        var masaAd = data.masa_adi || state.masaAdi || 'Masa #' + state.masaId;
        Swal.update({
          title: masaAd + ' · ' + masaGecmisDonemEtiket(data),
          html: masaGecmisModalHtml(data),
        });
        masaGecmisIadeTikBagla();
        masaGecmisGeriGetirTikBagla();
      })
      .catch(function () {});
  }

  /** Swal içinden yeni Swal açınca aynı tıklama onay kutusunu hemen kapatır. */
  function swalAfterCurrentClick(ev, openFn) {
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
    }
    setTimeout(openFn, 80);
  }

  function masaGecmisIadeTikBagla() {
    if (window._gmMasaGecmisIadeDocBound2) return;
    window._gmMasaGecmisIadeDocBound2 = true;
    document.addEventListener(
      'click',
      function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('.masa-gecmis-iade-btn') : null;
      if (!btn || !btn.closest('.swal2-html-container')) return;
      var sid = Number(btn.getAttribute('data-sid') || 0);
      var payType = btn.getAttribute('data-odeme') || '';
      if (!sid || !window.Swal) return;
      if (accessDeny('odeme')) return;
      swalAfterCurrentClick(ev, function () {
        Swal.fire({
          title: 'Ödeme iadesi',
          text:
            'Bu kalem ' +
            okcMarkaEtiket() +
            ' üzerinden iptal edilip adisyona iade olarak işlenecek.',
          icon: 'warning',
          showCancelButton: true,
          confirmButtonText: 'İade al',
          cancelButtonText: 'Vazgeç',
          confirmButtonColor: '#e11d48',
          allowOutsideClick: false,
        }).then(function (r) {
          if (!r.isConfirmed) {
            onGecmis();
            return;
          }
          odemeGeriAl(sid, null, function () {
            masaGecmisModalYenile();
          }, payType);
        });
      });
      },
      true
    );
  }

  function masaGecmisGeriGetirTikBagla() {
    if (window._gmMasaGecmisGeriDocBound3) return;
    window._gmMasaGecmisGeriDocBound3 = true;
    document.addEventListener(
      'click',
      function (ev) {
        var btn =
          ev.target && ev.target.closest ? ev.target.closest('.masa-gecmis-geri-getir-btn') : null;
        if (!btn || !btn.closest('.swal2-container')) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
        var gecmisId = Number(btn.getAttribute('data-gecmis-id') || 0);
        if (!gecmisId) return;
        if (btn.getAttribute('data-busy') === '1') return;
        if (btn.getAttribute('data-ok') !== '1') {
          btn.setAttribute('data-ok', '1');
          btn.innerHTML = '<i class="fa-solid fa-check"></i> Onayla — geri getir';
          btn.style.background = '#4338ca';
          btn.style.color = '#fff';
          return;
        }
        btn.setAttribute('data-busy', '1');
        adisyonGeriGetir(gecmisId);
      },
      true
    );
  }

  function adisyonGeriGetirYukleniyor() {
    if (!window.Swal || !Swal.getHtmlContainer) return;
    try {
      Swal.update({
        title: 'Adisyon geri getiriliyor',
        html:
          '<div class="masa-gecmis-bos"><i class="fa-solid fa-circle-notch fa-spin text-indigo-500 text-2xl mb-2"></i><br>Yükleniyor…</div>',
      });
    } catch (_) {
      /* popup yoksa yoksay */
    }
  }

  function adisyonGeriGetir(gecmisId, pin) {
    adisyonGeriGetirYukleniyor();
    var fields = {
      islem: 'gecmis_adisyon_geri_getir',
      gecmis_id: gecmisId,
    };
    if (pin) fields.pin = pin;
    api()
      .postForm('/islem/siparis-islem.php', fields)
      .then(function (res) {
        if (
          pinYanitIsle(res, {
            title: 'Adisyonu geri getir',
            text: 'PIN giriniz',
            onConfirm: function (girilenPin) {
              adisyonGeriGetir(gecmisId, girilenPin);
            },
            onCancel: function () {
              onGecmis();
            },
          })
        ) {
          return;
        }
        if (res && res.durum === 'tamam') {
          if (window.Swal) Swal.close();
          toast((res && res.mesaj) || 'Adisyon geri getirildi', 'success');
          try {
            if (api().saveAdisyonSnapshot) {
              api().saveAdisyonSnapshot(
                state.masaId,
                api().emptyAdisyonPayload ? api().emptyAdisyonPayload() : { kalemler: [] }
              );
            }
          } catch (eSnap) {
            /* ignore */
          }
          loadAdisyon(appRoot(), { remoteOnly: true });
          try {
            if (api().fetchBootstrap) api().fetchBootstrap();
          } catch (eBoot) {
            /* ignore */
          }
          return;
        }
        var hata = (res && res.mesaj) || 'Adisyon geri getirilemedi';
        toast(hata, 'error');
        if (window.Swal && Swal.getHtmlContainer && Swal.getHtmlContainer()) {
          try {
            Swal.update({
              title: 'Geri getirilemedi',
              html:
                '<div class="masa-gecmis-bos text-rose-600">' +
                esc(hata) +
                '</div>',
            });
            return;
          } catch (_) {
            /* popup yoksa geçmişi aç */
          }
        }
        onGecmis();
      })
      .catch(function () {
        toast('Adisyon geri getirilemedi', 'error');
        onGecmis();
      });
  }

  function onGecmis() {
    if (!window.Swal) {
      toast('Geçmiş açılamadı', 'error');
      return;
    }
    Swal.fire({
      title: 'İş günü geçmişi',
      html:
        '<div class="masa-gecmis-bos"><i class="fa-solid fa-circle-notch fa-spin text-indigo-500 text-2xl mb-2"></i><br>Yükleniyor…</div>',
      width: 520,
      showConfirmButton: false,
      showCancelButton: true,
      cancelButtonText: 'Kapat',
      customClass: { popup: 'rounded-2xl' },
    });
    api()
      .postForm('/islem/siparis-islem.php', {
        islem: 'masa_gecmis_listele',
        masa_id: state.masaId,
      })
      .then(function (data) {
        if (!data || data.durum === 'hata') {
          Swal.update({
            html:
              '<div class="masa-gecmis-bos text-rose-600">' +
              esc((data && data.mesaj) || 'Geçmiş yüklenemedi.') +
              '</div>',
          });
          return;
        }
        var masaAd = data.masa_adi || state.masaAdi || 'Masa #' + state.masaId;
        Swal.update({
          title: masaAd + ' · ' + masaGecmisDonemEtiket(data),
          html: masaGecmisModalHtml(data),
        });
        masaGecmisIadeTikBagla();
        masaGecmisGeriGetirTikBagla();
      })
      .catch(function () {
        Swal.update({
          html: '<div class="masa-gecmis-bos text-rose-600">Geçmiş alınamadı</div>',
        });
      });
  }

  function onClose(otomatik) {
    if (accessDeny('odeme')) return;
    var run = function () {
      var prevAd = cloneAdisyon(state.adisyon);
      var mid = state.masaId;
      var payload = {
        islem: 'kapat',
        masa_id: mid,
        odeme_yontemi: state.pendingKapatYontem || 'nakit',
      };
      if (state.pendingKapatYontem === 'vkm') {
        payload.okc_atla = 1;
        payload.vkm = 1;
      }
      state.pendingKapatYontem = '';
      try {
        persistAdisyonLocal(api().emptyAdisyonPayload ? api().emptyAdisyonPayload() : emptyLocalAdisyon());
        api().syncBoardFromAdisyon(mid, state.adisyon);
        if (api().markBoardLocalClear) api().markBoardLocalClear(mid);
      } catch (e) {
        /* ignore */
      }
      toast('Hesap kapatıldı', 'success');
      try {
        sessionStorage.removeItem('gm_acilis_karar_m' + String(mid || ''));
      } catch (eClearAcilis) { /* ignore */ }
      state.acilisKararBuOturumdaAlindi = false;
      window.GmRouter.navigate('/masalar');
      backgroundSiparis(payload, {
        reload: false,
        queuedToast: true,
        queuedMsg: 'Kapatma yerelde — internet gelince aktarılacak',
        rollback: prevAd,
        onFail: function (res) {
          try {
            if (prevAd) {
              api().saveAdisyonSnapshot(mid, prevAd);
              api().syncBoardFromAdisyon(mid, prevAd);
            }
          } catch (eRest) {
            /* ignore */
          }
          toast((res && res.mesaj) || 'Sunucu kapatmayı reddetti — masayı kontrol edin', 'error');
        },
      });
    };
    if (otomatik === true) {
      run();
      return;
    }
    if (!window.Swal) return;
    Swal.fire({
      title: 'Hesabı kapat?',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Kapat',
      cancelButtonText: 'Vazgeç',
      confirmButtonColor: '#10b981',
    }).then(function (r) {
      if (r.isConfirmed) run();
    });
  }

  window.GmPages = window.GmPages || {};
  window.GmPages.masaDetay = {
    name: 'masa-detay',
    path: '/masa/:id',
    mount: function (el, params) {
      state.destroyed = false;
      state.masaId = Number(params.id) || 0;
      state.pendingKapatYontem = '';
      state.vkmKapatBusy = false;
      state.masaRezerve = false;
      try {
        var bm0 = api().peekBoardMasaSync && api().peekBoardMasaSync(state.masaId);
        if (bm0 && (bm0.rezerve || bm0.is_rezerve || String(bm0.durum || '') === 'rezerve')) {
          state.masaRezerve = true;
        }
      } catch (eRez) {
        /* ignore */
      }
      state.katFilter = 'tumu';
      state.q = '';
      state.adisyon = null;
      state.selected = {};
      state.iadeSecim = {};
      state.draftItems = [];
      state.selectedDraftKey = '';
      state.slug = 'default';
      state._catalogFp = '';
      state._catalogStructFp = '';
      state.etkinlikBilgiGosterildi = false;
      state.canliAcilisDurum = { aktif: false, eklendi: false, ucret: 0, ad: '' };
      state.acilisKararSwalAcik = false;
      state.acilisKararBuOturumdaAlindi = false;
      try {
        state.acilisKararBuOturumdaAlindi =
          sessionStorage.getItem('gm_acilis_karar_m' + String(state.masaId || '')) === '1';
      } catch (eSsM) { /* ignore */ }
      state.etkinlikFiyatUrun = {};
      state.etkinlikFiyatNargile = {};
      state._etkinlikFp = '';
      document.body.classList.add('gm-pro-masa-detay-body', 'gm-route-fullscreen');
      document.body.classList.remove('gm-route-dashboard', 'gm-pro-hizli-body', 'gm-pro-masalar-body');

      // Senkron cache: ağ beklemeden ilk frame'de adisyon boyansın
      try {
        var peek =
          typeof api().peekAdisyonSync === 'function'
            ? api().peekAdisyonSync(state.masaId)
            : null;
        if (peek && peek.listele) {
          state.adisyon = peek.listele;
        } else if (typeof api().peekBoardMasaSync === 'function') {
          var bm = api().peekBoardMasaSync(state.masaId);
          var boardBusy =
            bm &&
            (String(bm.durum || '') === 'dolu' ||
              (Number(bm.adisyon_adet) || 0) > 0 ||
              (Number(bm.masa_toplam) || 0) > 0.009);
          if (bm && !boardBusy) {
            state.adisyon = api().emptyAdisyonPayload();
          }
        }
      } catch (ePeek) {
        /* ignore */
      }

      renderShell(el);
      var title = el.querySelector('#gm-md-masa-adi');
      if (title) title.textContent = 'Masa #' + state.masaId;
      if (state.adisyon) {
        try {
          renderAdisyon(el);
        } catch (ePaint) {
          /* ignore */
        }
      }
      state._onOutboxFlushed = function () {
        if (state.destroyed) return;
        loadAdisyon(el);
      };
      state._onBootstrapUpdated = function (ev) {
        if (state.destroyed) return;
        // Yazarken / arama odakliyken katalog rebuild yok
        try {
          var ae = document.activeElement;
          if (ae && (ae.matches('input,textarea,select') || ae.isContentEditable)) return;
          if (document.querySelector('.swal2-container,.gm-okc-pay-container')) return;
        } catch (eG) {
          /* ignore */
        }
        var boot = ev && ev.detail && ev.detail.boot;
        if (boot && boot.ok) applyCatalogBoot(el, boot);
      };
      state._onAdisyonUpdated = function (ev) {
        if (state.destroyed) return;
        var d = ev && ev.detail;
        if (!d || Number(d.masa_id) !== Number(state.masaId)) return;
        if (d.listele) {
          var fpLocal = api().adisyonFingerprint(state.adisyon || {});
          var fpNew = api().adisyonFingerprint(d.listele);
          if (fpLocal !== fpNew) {
            state.adisyon = d.listele;
            var alive = {};
            (d.listele.kalemler || []).forEach(function (k) {
              if (state.selected[String(k.id)]) alive[String(k.id)] = true;
            });
            state.selected = alive;
            renderAdisyon(el);
            state._adisyonFp = fpNew;
            try {
              handleEtkinlikFromListele(d.listele);
            } catch (eEt) {
              /* ignore */
            }
          } else {
            state.adisyon = d.listele;
            state._adisyonFp = fpNew;
          }
        } else {
          loadAdisyon(el, { silent: true, remoteOnly: true });
        }
      };
      state._onLiveUpdated = function (ev) {
        if (state.destroyed) return;
        var r = ev && ev.detail;
        if (!r || !r.changed) return;
        // LAN aktarım/sipariş zaten gm-adisyon-updated ile basıldı.
        // PHP 500ms'te hâlâ eski olabilir; geri basmasın.
        if (r.source === 'lan_hub' || r.source === 'lan_garson') return;
        // Asıl anlık yol: api warmAdisyon → gm-adisyon-updated
        // Yedek: 80ms içinde gelmezse zorla çek
        var token = (state._liveWaitToken = (state._liveWaitToken || 0) + 1);
        var fp0 = state._adisyonFp || '';
        window.setTimeout(function () {
          if (state.destroyed || token !== state._liveWaitToken) return;
          if (state._adisyonFp && state._adisyonFp !== fp0) return;
          loadAdisyon(el, { silent: true, remoteOnly: true });
        }, 80);
      };
      state._onCatalogVisibility = function () {
        if (state.destroyed) return;
        if (document.hidden) return;
        try {
          var ae = document.activeElement;
          if (ae && (ae.matches('input,textarea,select') || ae.isContentEditable)) return;
          if (document.querySelector('.swal2-container,.gm-okc-pay-container')) return;
        } catch (eVis) {
          /* ignore */
        }
        // Sekmeye dönüş: SWR (force değil) — çift ağ yüklemesi kasmasın
        loadCatalog(el, { force: false }).catch(function () {});
        loadAdisyon(el, { silent: true, remoteOnly: true });
      };
      window.addEventListener('gm-outbox-flushed', state._onOutboxFlushed);
      window.addEventListener('gm-bootstrap-updated', state._onBootstrapUpdated);
      state._onAccessUpdated = function () {
        if (state.destroyed) return;
        applyMasaDetayAccess(el);
      };
      window.addEventListener('gm-access-updated', state._onAccessUpdated);
      window.addEventListener('gm-adisyon-updated', state._onAdisyonUpdated);
      window.addEventListener('gm-live-updated', state._onLiveUpdated);
      state._onMutfakZamanli = function () {
        if (state.destroyed) return;
        loadAdisyon(el, { silent: true, remoteOnly: true });
      };
      window.addEventListener('gm-mutfak-zamanli-basildi', state._onMutfakZamanli);
      document.addEventListener('visibilitychange', state._onCatalogVisibility);
      window.addEventListener('focus', state._onCatalogVisibility);
      if (state._catalogTimer) clearInterval(state._catalogTimer);
      state._catalogTimer = setInterval(function () {
        if (state.destroyed || document.hidden) return;
        try {
          var ae2 = document.activeElement;
          if (ae2 && (ae2.matches('input,textarea,select') || ae2.isContentEditable)) return;
        } catch (eT) {
          /* ignore */
        }
        api()
          .fetchBootstrap({ force: false, allowStale: true })
          .then(function (boot) {
            if (!state.destroyed) applyCatalogBoot(el, boot);
          })
          .catch(function () {});
      }, 60000);
      // Yedek poll — WS açıkken yok; kapalıyken (longpoll yedek) 25sn
      if (state._adisyonLiveTimer) clearInterval(state._adisyonLiveTimer);
      state._adisyonLiveTimer = setInterval(function () {
        if (state.destroyed || document.hidden) return;
        try {
          if (api().isPanelLivePipelineRunning && api().isPanelLivePipelineRunning()) return;
        } catch (eWs) {
          /* ignore */
        }
        loadAdisyon(el, { silent: true, remoteOnly: true });
      }, 25000);
      startKalemMetaTick();
      Promise.all([loadCatalog(el, { force: false }), loadAdisyon(el)]).then(function () {
        if (!state.destroyed) {
          ekranPinBaslat();
          resumeOkcOdemeIfNeeded();
        }
      });
    },
    unmount: function () {
      state.destroyed = true;
      if (state._imgObs) {
        try {
          state._imgObs.disconnect();
        } catch (eImg) {
          /* ignore */
        }
        state._imgObs = null;
      }
      ekranPinDurdur();
      if (musteriEkranTimer) {
        clearTimeout(musteriEkranTimer);
        musteriEkranTimer = null;
      }
      if (api().pushMusteriEkranIdle) {
        api().pushMusteriEkranIdle();
      } else if (api().sendEkranSinyal) {
        api().sendEkranSinyal('ana_ekran', 0);
      }
      if (state._onOutboxFlushed) {
        window.removeEventListener('gm-outbox-flushed', state._onOutboxFlushed);
        state._onOutboxFlushed = null;
      }
      if (state._onBootstrapUpdated) {
        window.removeEventListener('gm-bootstrap-updated', state._onBootstrapUpdated);
        state._onBootstrapUpdated = null;
      }
      if (state._onAccessUpdated) {
        window.removeEventListener('gm-access-updated', state._onAccessUpdated);
        state._onAccessUpdated = null;
      }
      if (state._onAdisyonUpdated) {
        window.removeEventListener('gm-adisyon-updated', state._onAdisyonUpdated);
        state._onAdisyonUpdated = null;
      }
      if (state._onLiveUpdated) {
        window.removeEventListener('gm-live-updated', state._onLiveUpdated);
        state._onLiveUpdated = null;
      }
      if (state._onMutfakZamanli) {
        window.removeEventListener('gm-mutfak-zamanli-basildi', state._onMutfakZamanli);
        state._onMutfakZamanli = null;
      }
      if (state._onCatalogVisibility) {
        document.removeEventListener('visibilitychange', state._onCatalogVisibility);
        window.removeEventListener('focus', state._onCatalogVisibility);
        state._onCatalogVisibility = null;
      }
      if (state._catalogTimer) {
        clearInterval(state._catalogTimer);
        state._catalogTimer = null;
      }
      if (state._adisyonLiveTimer) {
        clearInterval(state._adisyonLiveTimer);
        state._adisyonLiveTimer = null;
      }
      stopKalemMetaTick();
      gaziQrPollDurdur();
      document.body.classList.remove('gm-pro-masa-detay-body', 'gm-route-fullscreen');
    },
  };
})(window);
