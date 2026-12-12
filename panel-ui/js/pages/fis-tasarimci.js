/**
 * Native fiş şablonu tasarımcısı — çoklu tip (adisyon / mutfak / paket) + serbest bloklar.
 */
(function (window, document) {
  'use strict';

  var LS_KEY = 'gm_fis_sablon_store_v2';

  var TIP_DEFS = [
    { id: 'masa_adisyon', label: 'Hesap / Adisyon', desc: 'Masadan Yazdır — fiyatlı' },
    { id: 'mutfak', label: 'Mutfak (sipariş)', desc: 'Mutfağa gönder — fiyatsız' },
    { id: 'mutfak_line', label: 'Mutfak (tek kalem)', desc: 'Satır satır mutfak' },
    { id: 'paket', label: 'Paket fişi', desc: 'Paket / kurye' },
  ];

  function uid(prefix) {
    return String(prefix || 'b') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function footerBlock() {
    return {
      id: 'footer',
      type: 'footer',
      name: 'Marka alt bilgisi',
      visible: true,
      align: 'center',
      border: 'none',
      text: 'gazimenü',
      fontSize: 14,
      bold: true,
      mandatory: true,
      minFontSize: 14,
    };
  }

  function defaultBlocks(tip) {
    if (tip === 'mutfak' || tip === 'mutfak_line') {
      return [
        { id: 'header', type: 'text', name: 'İşletme adı', visible: true, align: 'center', border: 'none', text: '{{isletme}}', fontSize: 14, bold: true },
        { id: 'badge', type: 'text', name: 'Masa rozeti', visible: true, align: 'center', border: 'square', text: 'MASA: {{masa}}', fontSize: 15, bold: true },
        { id: 'date', type: 'text', name: 'Tarih / saat', visible: true, align: 'center', border: 'none', text: '{{tarih}}', fontSize: 11 },
        { id: 'garson', type: 'text', name: 'Garson', visible: true, align: 'center', border: 'none', text: 'GARSON: {{garson}}', fontSize: 12, bold: true },
        { id: uid('div'), type: 'divider', name: 'Ayırıcı', visible: true, style: 'dashed' },
        { id: 'items', type: 'items', name: 'Ürünler', visible: true, align: 'left', border: 'none', show_price: false, big_qty: true, bold: true, fontSize: 14 },
        footerBlock(),
      ];
    }
    if (tip === 'paket') {
      return [
        { id: 'header', type: 'text', name: 'İşletme adı', visible: true, align: 'center', border: 'none', text: '{{isletme}}', fontSize: 16, bold: true },
        { id: 'badge', type: 'text', name: 'Paket başlık', visible: true, align: 'center', border: 'square', text: 'PAKET SİPARİŞ', fontSize: 14, bold: true },
        { id: 'date', type: 'text', name: 'Tarih', visible: true, align: 'center', border: 'none', text: '{{tarih}}', fontSize: 11 },
        { id: 'musteri', type: 'text', name: 'Müşteri', visible: true, align: 'left', border: 'none', text: '{{musteri}}', fontSize: 13, bold: true },
        { id: 'telefon', type: 'text', name: 'Telefon', visible: true, align: 'left', border: 'none', text: 'Tel: {{telefon}}', fontSize: 12 },
        { id: 'adres', type: 'text', name: 'Adres', visible: true, align: 'left', border: 'none', text: '{{adres}}', fontSize: 12 },
        { id: uid('div'), type: 'divider', name: 'Ayırıcı', visible: true, style: 'dashed' },
        { id: 'items', type: 'items', name: 'Ürünler', visible: true, align: 'left', border: 'none', show_price: true, big_qty: false, bold: true, fontSize: 13 },
        { id: 'totals', type: 'totals', name: 'Toplamlar', visible: true, align: 'right', border: 'none', show_ara: true, show_servis: false, show_indirim: true },
        { id: uid('note'), type: 'text', name: 'Not', visible: true, align: 'center', border: 'none', text: 'Afiyet olsun!', fontSize: 11 },
        footerBlock(),
      ];
    }
    return [
      { id: 'header', type: 'text', name: 'İşletme adı', visible: true, align: 'center', border: 'none', text: '{{isletme}}', fontSize: 16, bold: true },
      { id: 'date', type: 'text', name: 'Tarih / saat', visible: true, align: 'center', border: 'none', text: '{{tarih}}', fontSize: 11 },
      { id: 'badge', type: 'text', name: 'Masa rozeti', visible: true, align: 'center', border: 'square', text: 'MASA: {{masa}}', fontSize: 13, bold: true },
      { id: 'items', type: 'items', name: 'Ürün tablosu', visible: true, align: 'left', border: 'none', show_price: true, big_qty: false, bold: true, fontSize: 13 },
      { id: 'totals', type: 'totals', name: 'Toplamlar', visible: true, align: 'right', border: 'none', show_ara: true, show_servis: true, show_indirim: true },
      { id: uid('note'), type: 'text', name: 'Fiş notu', visible: true, align: 'center', border: 'none', text: 'Bizi tercih ettiğiniz için teşekkür ederiz!', fontSize: 11 },
      footerBlock(),
    ];
  }

  function defaultStore() {
    var by = {};
    TIP_DEFS.forEach(function (t) {
      by[t.id] = { sablon_adi: t.label, blocks: defaultBlocks(t.id), updated_at: null };
    });
    return { v: 2, active_tip: 'masa_adisyon', by_tip: by, updated_at: null };
  }

  var store = defaultStore();
  var draggedIndex = null;
  var saveBusy = false;
  var mountEl = null;

  function tip() {
    return store.active_tip || 'masa_adisyon';
  }

  function blocks() {
    ensureTip(tip());
    return store.by_tip[tip()].blocks;
  }

  function setBlocks(list) {
    ensureTip(tip());
    store.by_tip[tip()].blocks = list;
  }

  function ensureTip(id) {
    if (!store.by_tip[id]) {
      store.by_tip[id] = { sablon_adi: id, blocks: defaultBlocks(id), updated_at: null };
    }
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtMoney(n) {
    var v = parseFloat(n);
    if (!isFinite(v)) return '0,00';
    return v.toFixed(2).replace('.', ',');
  }

  function nowStamp() {
    var d = new Date();
    function p(n) {
      return n < 10 ? '0' + n : String(n);
    }
    return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function applyPh(text, ctx) {
    return String(text == null ? '' : text)
      .replace(/\{\{\s*isletme\s*\}\}/gi, ctx.isletme || '')
      .replace(/\{\{\s*masa\s*\}\}/gi, ctx.masa || '-')
      .replace(/\{\{\s*tarih\s*\}\}/gi, ctx.tarih || '')
      .replace(/\{\{\s*musteri\s*\}\}/gi, ctx.musteri || '')
      .replace(/\{\{\s*telefon\s*\}\}/gi, ctx.telefon || '')
      .replace(/\{\{\s*adres\s*\}\}/gi, ctx.adres || '')
      .replace(/\{\{\s*urun\s*\}\}/gi, ctx.urun || '')
      .replace(/\{\{\s*adet\s*\}\}/gi, ctx.adet != null ? String(ctx.adet) : '')
      .replace(/\{\{\s*not\s*\}\}/gi, ctx.not || '')
      .replace(/\{\{\s*garson\s*\}\}/gi, ctx.garson || '')
      .replace(/\{\{\s*personel\s*\}\}/gi, ctx.garson || ctx.personel || '');
  }

  function isletmeAdi() {
    try {
      if (window.GM_ISLETME_ADI) return String(window.GM_ISLETME_ADI);
      var el = document.getElementById('kd-isletme-adi') || document.getElementById('kd-isletme');
      if (el && el.textContent) return String(el.textContent).trim();
    } catch (e) {}
    return 'Gazi Cafe';
  }

  function samplePayload() {
    var t = tip();
    var base = {
      isletme: isletmeAdi(),
      masa: 'Salon #5',
      tarih: nowStamp(),
      musteri: 'Ayşe Yılmaz',
      telefon: '05xx xxx xx xx',
      adres: 'Örnek Mah. No:12',
      urun: 'Adana Kebap',
      adet: 2,
      not: 'Az acılı',
      garson: 'Mehmet Yıldız',
      personel_isim: 'Mehmet Yıldız',
      satirlar: [
        { adet: 2, ad: 'Adana Kebap', tutar: 320 },
        { adet: 1, ad: 'Künefe', tutar: 120 },
        { adet: 2, ad: 'Ayran', tutar: 50 },
      ],
      ara_toplam: 490,
      servis: 0,
      bahsis: 0,
      indirim: 0,
      toplam: 490,
    };
    if (t === 'mutfak' || t === 'mutfak_line') {
      base.gizle_fiyat = 1;
      base.tip = 'mutfak';
    }
    if (t === 'mutfak_line') {
      base.satirlar = [{ adet: 2, ad: 'Adana Kebap', not: 'Az acılı' }];
    }
    return base;
  }

  function btype(b) {
    return b && b.type ? b.type : b && b.id === 'items' ? 'items' : b && b.id === 'totals' ? 'totals' : b && b.id === 'footer' ? 'footer' : 'text';
  }

  function blockStyle(b) {
    var align = b.align === 'left' || b.align === 'right' ? b.align : 'center';
    var css = 'text-align:' + align + ';';
    if (b.border === 'square') css += 'border:2px solid #000;padding:6px;margin:6px 0;';
    else if (b.border === 'rounded') css += 'border:2px solid #000;border-radius:14px;padding:6px 10px;margin:6px 0;';
    var fs = parseInt(b.fontSize, 10);
    if (isFinite(fs) && fs >= 8 && fs <= 48) {
      // Önizlemede punto net görünsün (termik kağıt ölçeği)
      css += 'font-size:' + fs + 'px !important;line-height:1.25;';
    }
    if (b.bold) css += 'font-weight:900 !important;';
    if (b.uppercase) css += 'text-transform:uppercase;';
    return css;
  }

  function renderPreviewHtml(list, payload) {
    var p = payload || samplePayload();
    var ctx = {
      isletme: p.isletme || '',
      masa: p.masa || '-',
      tarih: p.tarih || '',
      musteri: p.musteri || '',
      telefon: p.telefon || '',
      adres: p.adres || '',
      urun: p.urun || '',
      adet: p.adet,
      not: p.not || '',
      garson: String(p.garson || p.personel_isim || p.personel_ad || ''),
    };
    var t = tip();
    var mutfak = t === 'mutfak' || t === 'mutfak_line';
    var html = '';
    (list || []).forEach(function (b) {
      if (!b.visible && !b.mandatory) return;
      var type = btype(b);
      var style = blockStyle(b);
      if (type === 'divider') {
        var st = b.style === 'solid' ? 'solid' : b.style === 'double' ? 'double' : 'dashed';
        html += '<div style="border-top:' + (st === 'double' ? '3px' : '1px') + ' ' + st + ' #000;margin:8px 0;"></div>';
        return;
      }
      if (type === 'spacer') {
        var h = Math.max(4, Math.min(40, parseInt(b.height, 10) || 10));
        html += '<div style="height:' + h + 'px;"></div>';
        return;
      }
      if (type === 'footer') {
        html +=
          '<div style="border-top:1px dashed #000;margin-top:14px;padding-top:8px;text-align:center;">' +
          '<div style="font-family:Arial,sans-serif;font-size:16px;font-weight:900;">gazimenü</div>' +
          '<div style="font-size:10px;color:#333;">by gazidijital</div></div>';
        return;
      }
      if (type === 'text') {
        if (/\{\{\s*(garson|personel)\s*\}\}/i.test(String(b.text || '')) && !ctx.garson) {
          return;
        }
        var tx = applyPh(b.text || '', ctx).trim();
        if (tx) {
          html +=
            '<div style="' +
            style +
            'margin:2px 0;" data-gm-fs="' +
            escapeHtml(b.fontSize || 12) +
            '">' +
            escapeHtml(tx) +
            '</div>';
        }
        return;
      }
      if (type === 'totals') {
        if (mutfak) return;
        html += '<div style="' + style + 'margin-top:8px;">';
        if (b.show_ara !== false) html += '<div style="display:flex;justify-content:space-between;"><span>Ara Toplam</span><span>' + fmtMoney(p.ara_toplam) + ' ₺</span></div>';
        if (b.show_servis !== false) html += '<div style="display:flex;justify-content:space-between;"><span>Servis (+)</span><span>' + fmtMoney(p.servis) + ' ₺</span></div>';
        if ((Number(p.bahsis) || 0) > 0.009) html += '<div style="display:flex;justify-content:space-between;"><span>Bahşiş (+)</span><span>' + fmtMoney(p.bahsis) + ' ₺</span></div>';
        if (b.show_indirim !== false) html += '<div style="display:flex;justify-content:space-between;"><span>İndirim (−)</span><span>' + fmtMoney(p.indirim) + ' ₺</span></div>';
        html +=
          '<div style="display:flex;justify-content:space-between;font-weight:900;font-size:1.25em;border-top:2px solid #000;padding-top:4px;margin-top:4px;"><span>TOPLAM</span><span>' +
          fmtMoney(p.toplam) +
          ' ₺</span></div></div>';
        return;
      }
      if (type === 'items') {
        var showPrice = b.show_price !== false && !mutfak;
        var bigQty = b.big_qty === true || mutfak;
        var fsItems = parseInt(b.fontSize, 10) || 13;
        if (!showPrice) {
          (p.satirlar || []).forEach(function (item, i) {
            if (i) html += '<hr style="border:none;border-top:1px dashed #000;margin:6px 0;">';
            html +=
              '<div style="' +
              style +
              '" data-gm-fs="' +
              fsItems +
              '">' +
              escapeHtml(item.ad) +
              '</div>';
            html += bigQty
              ? '<div style="text-align:center;font-size:' +
                Math.max(22, fsItems + 8) +
                'px !important;font-weight:900;letter-spacing:2px;">× ' +
                escapeHtml(item.adet) +
                '</div>'
              : '<div style="text-align:center;font-weight:800;font-size:' +
                fsItems +
                'px !important;">× ' +
                escapeHtml(item.adet) +
                '</div>';
          });
          return;
        }
        html +=
          '<div style="' +
          style +
          '" data-gm-fs="' +
          fsItems +
          '"><table style="width:100%;border-collapse:collapse;margin:4px 0;font-size:inherit;">';
        html += '<thead><tr style="border-bottom:1px solid #000;"><th style="text-align:center;">AD</th><th style="text-align:left;">ÜRÜN</th><th style="text-align:right;">FİYAT</th></tr></thead><tbody>';
        (p.satirlar || []).forEach(function (item) {
          html +=
            '<tr><td style="text-align:center;font-weight:700;">' +
            escapeHtml(item.adet) +
            '</td><td style="font-weight:700;">' +
            escapeHtml(item.ad) +
            '</td><td style="text-align:right;font-weight:700;">' +
            fmtMoney(item.tutar) +
            ' ₺</td></tr>';
        });
        html += '</tbody></table></div>';
      }
    });
    return html;
  }

  function toast(msg, ok) {
    if (window.GmNotify) {
      window.GmNotify.toast(msg, ok === false ? 'error' : 'success');
      return;
    }
    if (window.Swal) {
      Swal.fire({ toast: true, position: 'top-end', icon: ok === false ? 'error' : 'success', title: msg, showConfirmButton: false, timer: 2400, backdrop: false });
      return;
    }
    alert(msg);
  }

  function tipMeta(id) {
    for (var i = 0; i < TIP_DEFS.length; i++) if (TIP_DEFS[i].id === id) return TIP_DEFS[i];
    return { id: id, label: id, desc: '' };
  }

  function buildHtml() {
    var meta = tipMeta(tip());
    var html =
      '<div class="gm-fis-root" id="gm-fis-root">' +
      '<header class="gm-pro-ay-header">' +
      '<div class="gm-pro-ay-header-left">' +
      '<a href="#/yazicilar-mutfak" class="gm-pro-ay-back" title="Yazıcılar"><i class="fas fa-chevron-left"></i></a>' +
      '<div class="gm-pro-ay-logo">' +
      (window.GmBrand ? GmBrand.html({ pos: true, subtitle: 'FİŞ ŞABLONLARI' }) : 'gazimenü · FİŞ ŞABLONLARI') +
      '</div></div>' +
      '<div class="gm-pro-ay-header-right">' +
      (window.GmHeaderStatus ? GmHeaderStatus.html() : '') +
      '<button type="button" class="gm-fis-btn gm-fis-btn--ghost" id="gm-fis-reset">Bu tipi sıfırla</button>' +
      '<button type="button" class="gm-fis-btn gm-fis-btn--save" id="gm-fis-save"><i class="fas fa-check"></i> Kaydet</button>' +
      '</div></header>' +
      '<div class="gm-fis-tabs" id="gm-fis-tabs">';

    TIP_DEFS.forEach(function (td) {
      html +=
        '<button type="button" class="gm-fis-tab' +
        (td.id === tip() ? ' is-active' : '') +
        '" data-tip="' +
        td.id +
        '">' +
        escapeHtml(td.label) +
        '</button>';
    });

    html +=
      '</div>' +
      '<div class="gm-fis-scroll" id="gm-fis-scroll">' +
      '<div class="gm-fis-body">' +
      '<div class="gm-fis-panel">' +
      '<h2 id="gm-fis-title">' +
      escapeHtml(meta.label) +
      '</h2>' +
      '<p class="gm-fis-sub" id="gm-fis-desc">' +
      escapeHtml(meta.desc) +
      ' · Sürükle, ekle, sil, punto/kalın ayarla.</p>' +
      '<div class="gm-fis-hint">Alanlar: <code>{{isletme}}</code><code>{{masa}}</code><code>{{tarih}}</code><code>{{garson}}</code><code>{{musteri}}</code><code>{{telefon}}</code><code>{{adres}}</code><code>{{urun}}</code><code>{{adet}}</code><code>{{not}}</code></div>' +
      '<div class="gm-fis-addbar">' +
      '<button type="button" class="gm-fis-add" data-add="text">+ Özel metin</button>' +
      '<button type="button" class="gm-fis-add" data-add="divider">+ Ayırıcı çizgi</button>' +
      '<button type="button" class="gm-fis-add" data-add="spacer">+ Boşluk</button>' +
      '</div>' +
      '<div class="gm-fis-blocks" id="gm-fis-blocks"></div>' +
      '</div>' +
      '<div class="gm-fis-preview-wrap">' +
      '<div class="gm-fis-preview-title">Önizleme · ' +
      escapeHtml(meta.label) +
      '</div>' +
      '<div class="gm-fis-paper" id="gm-fis-preview"></div>' +
      '<div class="gm-fis-status" id="gm-fis-status"></div>' +
      '</div></div></div></div>';

    return html;
  }

  function chip(act, val, label, b, index) {
    var cur = act === 'style' ? b.style : b[act];
    var active = cur === val ? ' active' : '';
    return (
      '<button type="button" class="gm-fis-chip' +
      active +
      '" data-act="' +
      act +
      '" data-val="' +
      val +
      '" data-index="' +
      index +
      '">' +
      label +
      '</button>'
    );
  }

  function buildBlockItemHtml(b, index) {
    var type = btype(b);
    var isMandatory = !!b.mandatory || type === 'footer';
    var html =
      '<div class="gm-fis-block" draggable="true" data-index="' +
      index +
      '">' +
      '<div class="gm-fis-block-top">' +
      '<div class="gm-fis-block-title"><span aria-hidden="true">☰</span> ' +
      escapeHtml(b.name || type) +
      (isMandatory ? ' <span class="gm-fis-badge">ZORUNLU</span>' : '') +
      '</div><div style="display:flex;gap:6px;align-items:center;">';

    if (!isMandatory) {
      html +=
        '<label style="font-size:12px;cursor:pointer;"><input type="checkbox" class="gm-fis-vis" data-index="' +
        index +
        '" ' +
        (b.visible ? 'checked' : '') +
        '> Göster</label>' +
        '<button type="button" class="gm-fis-del" data-del="' +
        index +
        '">Sil</button>';
    } else {
      html += '<span style="font-size:11px;color:#64748b;font-weight:700;">Her zaman açık</span>';
    }

    html += '</div></div><div class="gm-fis-ctrls">';

    if (type === 'text' || type === 'items' || type === 'totals') {
      html +=
        '<div class="gm-fis-grp">Hizalama:' +
        chip('align', 'left', 'Sol', b, index) +
        chip('align', 'center', 'Orta', b, index) +
        chip('align', 'right', 'Sağ', b, index) +
        '</div>' +
        '<div class="gm-fis-grp">Çerçeve:' +
        chip('border', 'none', 'Yok', b, index) +
        chip('border', 'square', 'Kare', b, index) +
        chip('border', 'rounded', 'Yuvarlak', b, index) +
        '</div>';
    }

    if (type === 'text' || type === 'items') {
      html +=
        '<div class="gm-fis-grp">Punto <input class="gm-fis-num gm-fis-fontsize" type="number" min="8" max="48" step="1" data-index="' +
        index +
        '" value="' +
        escapeHtml(b.fontSize || 12) +
        '"><span style="opacity:.7">px</span></div>' +
        '<label class="gm-fis-grp"><input type="checkbox" class="gm-fis-bold" data-index="' +
        index +
        '" ' +
        (b.bold ? 'checked' : '') +
        '> Kalın</label>' +
        '<label class="gm-fis-grp"><input type="checkbox" class="gm-fis-upper" data-index="' +
        index +
        '" ' +
        (b.uppercase ? 'checked' : '') +
        '> BÜYÜK HARF</label>';
    }

    if (type === 'text') {
      html +=
        '</div><input class="gm-fis-input gm-fis-text" data-index="' +
        index +
        '" value="' +
        escapeHtml(b.text || '') +
        '" placeholder="Metin veya {{alan}}">';
    } else if (type === 'items') {
      html +=
        '<label class="gm-fis-grp"><input type="checkbox" class="gm-fis-itemopt" data-field="show_price" data-index="' +
        index +
        '" ' +
        (b.show_price !== false ? 'checked' : '') +
        '> Fiyat göster</label>' +
        '<label class="gm-fis-grp"><input type="checkbox" class="gm-fis-itemopt" data-field="big_qty" data-index="' +
        index +
        '" ' +
        (b.big_qty ? 'checked' : '') +
        '> Büyük adet</label></div>';
    } else if (type === 'totals') {
      html +=
        '<label class="gm-fis-grp"><input type="checkbox" class="gm-fis-tot" data-field="show_ara" data-index="' +
        index +
        '" ' +
        (b.show_ara !== false ? 'checked' : '') +
        '> Ara</label>' +
        '<label class="gm-fis-grp"><input type="checkbox" class="gm-fis-tot" data-field="show_servis" data-index="' +
        index +
        '" ' +
        (b.show_servis !== false ? 'checked' : '') +
        '> Servis</label>' +
        '<label class="gm-fis-grp"><input type="checkbox" class="gm-fis-tot" data-field="show_indirim" data-index="' +
        index +
        '" ' +
        (b.show_indirim !== false ? 'checked' : '') +
        '> İndirim</label></div>';
    } else if (type === 'divider') {
      html +=
        '<div class="gm-fis-grp">Stil:' +
        chip('style', 'dashed', 'Kesik', b, index) +
        chip('style', 'solid', 'Düz', b, index) +
        chip('style', 'double', 'Çift', b, index) +
        '</div></div>';
    } else if (type === 'spacer') {
      html +=
        '<div class="gm-fis-grp">Yükseklik (px) <input class="gm-fis-num gm-fis-height" type="number" min="4" max="40" data-index="' +
        index +
        '" value="' +
        escapeHtml(b.height || 10) +
        '"></div></div>';
    } else {
      html += '</div>';
    }

    html += '</div>';
    return html;
  }

  function setStatus(msg) {
    var el = document.getElementById('gm-fis-status');
    if (el) el.textContent = msg || '';
  }

  function updatePreview() {
    var el = document.getElementById('gm-fis-preview');
    if (el) el.innerHTML = renderPreviewHtml(blocks(), samplePayload());
  }

  function rebuildBlocksUi() {
    var container = document.getElementById('gm-fis-blocks');
    if (!container) return;
    var list = blocks();
    var html = '';
    list.forEach(function (b, i) {
      html += buildBlockItemHtml(b, i);
    });
    container.innerHTML = html;
    bindBlockEvents();
    updatePreview();
  }

  function refreshTipChrome() {
    var meta = tipMeta(tip());
    var title = document.getElementById('gm-fis-title');
    var desc = document.getElementById('gm-fis-desc');
    if (title) title.textContent = meta.label;
    if (desc) desc.textContent = meta.desc + ' · Sürükle, ekle, sil, punto/kalın ayarla.';
    document.querySelectorAll('.gm-fis-tab').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-tip') === tip());
    });
    var prevTitle = document.querySelector('.gm-fis-preview-title');
    if (prevTitle) prevTitle.textContent = 'Önizleme · ' + meta.label;
  }

  function bindBlockEvents() {
    var container = document.getElementById('gm-fis-blocks');
    if (!container) return;
    var list = blocks();

    container.querySelectorAll('.gm-fis-block').forEach(function (item) {
      item.addEventListener('dragstart', function (e) {
        draggedIndex = parseInt(item.getAttribute('data-index'), 10);
        item.classList.add('dragging');
        try {
          e.dataTransfer.effectAllowed = 'move';
        } catch (err) {}
      });
      item.addEventListener('dragend', function () {
        item.classList.remove('dragging');
        draggedIndex = null;
      });
      item.addEventListener('dragover', function (e) {
        e.preventDefault();
      });
      item.addEventListener('drop', function (e) {
        e.preventDefault();
        var targetIndex = parseInt(item.getAttribute('data-index'), 10);
        if (draggedIndex == null || draggedIndex === targetIndex) return;
        var arr = blocks().slice();
        var moved = arr.splice(draggedIndex, 1)[0];
        arr.splice(targetIndex, 0, moved);
        setBlocks(arr);
        rebuildBlocksUi();
      });
    });

    container.onclick = function (e) {
      var del = e.target.closest('[data-del]');
      if (del) {
        var di = parseInt(del.getAttribute('data-del'), 10);
        var arr = blocks().slice();
        if (arr[di] && !arr[di].mandatory && btype(arr[di]) !== 'footer') {
          arr.splice(di, 1);
          setBlocks(arr);
          rebuildBlocksUi();
        }
        return;
      }
      var btn = e.target.closest('.gm-fis-chip');
      if (!btn) return;
      var idx = parseInt(btn.getAttribute('data-index'), 10);
      var act = btn.getAttribute('data-act');
      var val = btn.getAttribute('data-val');
      if (!list[idx]) return;
      list[idx][act] = val;
      rebuildBlocksUi();
    };

    container.onchange = function (e) {
      var t = e.target;
      var i = parseInt(t.getAttribute('data-index'), 10);
      if (!list[i]) return;
      if (t.classList.contains('gm-fis-vis') && !list[i].mandatory) {
        list[i].visible = !!t.checked;
        updatePreview();
      }
      if (t.classList.contains('gm-fis-bold')) {
        list[i].bold = !!t.checked;
        updatePreview();
      }
      if (t.classList.contains('gm-fis-upper')) {
        list[i].uppercase = !!t.checked;
        updatePreview();
      }
      if (t.classList.contains('gm-fis-tot')) {
        list[i][t.getAttribute('data-field')] = !!t.checked;
        updatePreview();
      }
      if (t.classList.contains('gm-fis-itemopt')) {
        list[i][t.getAttribute('data-field')] = !!t.checked;
        updatePreview();
      }
      if (t.classList.contains('gm-fis-fontsize')) {
        list[i].fontSize = Math.max(8, Math.min(48, parseInt(t.value, 10) || 12));
        updatePreview();
      }
      if (t.classList.contains('gm-fis-height')) {
        list[i].height = Math.max(4, Math.min(40, parseInt(t.value, 10) || 10));
        updatePreview();
      }
    };

    container.oninput = function (e) {
      var t = e.target;
      var i = parseInt(t.getAttribute('data-index'), 10);
      if (!list[i]) return;
      if (t.classList.contains('gm-fis-text')) {
        list[i].text = t.value;
        updatePreview();
      }
      if (t.classList.contains('gm-fis-fontsize')) {
        list[i].fontSize = Math.max(8, Math.min(48, parseInt(t.value, 10) || 12));
        updatePreview();
      }
      if (t.classList.contains('gm-fis-height')) {
        list[i].height = Math.max(4, Math.min(40, parseInt(t.value, 10) || 10));
        updatePreview();
      }
    };
  }

  function addBlock(kind) {
    var arr = blocks().slice();
    var footerIdx = arr.findIndex(function (b) {
      return btype(b) === 'footer';
    });
    var insertAt = footerIdx >= 0 ? footerIdx : arr.length;
    var neu;
    if (kind === 'divider') neu = { id: uid('div'), type: 'divider', name: 'Ayırıcı', visible: true, style: 'dashed' };
    else if (kind === 'spacer') neu = { id: uid('spc'), type: 'spacer', name: 'Boşluk', visible: true, height: 12 };
    else neu = { id: uid('txt'), type: 'text', name: 'Özel metin', visible: true, align: 'center', border: 'none', text: '', fontSize: 12, bold: false };
    arr.splice(insertAt, 0, neu);
    setBlocks(arr);
    rebuildBlocksUi();
  }

  function bindChrome() {
    document.getElementById('gm-fis-tabs').onclick = function (e) {
      var btn = e.target.closest('[data-tip]');
      if (!btn) return;
      store.active_tip = btn.getAttribute('data-tip');
      ensureTip(store.active_tip);
      refreshTipChrome();
      rebuildBlocksUi();
      setStatus(tipMeta(tip()).label + ' düzenleniyor');
    };

    document.querySelector('.gm-fis-addbar').onclick = function (e) {
      var btn = e.target.closest('[data-add]');
      if (!btn) return;
      addBlock(btn.getAttribute('data-add'));
    };

    document.getElementById('gm-fis-save').onclick = function () {
      saveTemplate();
    };
    document.getElementById('gm-fis-reset').onclick = function () {
      store.by_tip[tip()] = { sablon_adi: tipMeta(tip()).label, blocks: defaultBlocks(tip()), updated_at: null };
      rebuildBlocksUi();
      setStatus('Bu tip varsayılana alındı — kaydetmeyi unutmayın');
    };
  }

  function persistLocal() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(store));
    } catch (e) {}
  }

  function loadFromLocal() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.by_tip) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function blocksHaveGarson(list) {
    return (list || []).some(function (b) {
      return /\{\{\s*(garson|personel)\s*\}\}/i.test(String((b && b.text) || ''));
    });
  }

  function ensureGarsonBlock(tipId, list) {
    if (tipId !== 'mutfak' && tipId !== 'mutfak_line') return list || [];
    var out = Array.isArray(list) ? list.slice() : [];
    if (blocksHaveGarson(out)) return out;
    var block = {
      id: 'garson',
      type: 'text',
      name: 'Garson',
      visible: true,
      align: 'center',
      border: 'none',
      text: 'GARSON: {{garson}}',
      fontSize: 12,
      bold: true,
    };
    var dateIdx = -1;
    var itemsIdx = -1;
    out.forEach(function (b, i) {
      if (b && (b.id === 'date' || /\{\{\s*tarih\s*\}\}/i.test(String(b.text || '')))) dateIdx = i;
      if (b && (b.id === 'items' || b.type === 'items')) itemsIdx = i;
    });
    var at = dateIdx >= 0 ? dateIdx + 1 : itemsIdx;
    if (at < 0) at = Math.max(0, out.length - 1);
    out.splice(at, 0, block);
    return out;
  }

  function applyStore(next) {
    if (!next || !next.by_tip) return;
    store = defaultStore();
    store.active_tip = next.active_tip || 'masa_adisyon';
    store.updated_at = next.updated_at || null;
    TIP_DEFS.forEach(function (td) {
      var src = next.by_tip[td.id];
      if (src && Array.isArray(src.blocks) && src.blocks.length) {
        store.by_tip[td.id] = {
          sablon_adi: src.sablon_adi || td.label,
          blocks: ensureGarsonBlock(td.id, src.blocks),
          updated_at: src.updated_at || null,
        };
      }
    });
  }

  function loadTemplate() {
    setStatus('Şablonlar yükleniyor…');
    var host = window.GmHost;
    var p =
      host && typeof host.offlineSnapshotGet === 'function'
        ? Promise.resolve(host.offlineSnapshotGet('fis_sablon'))
        : Promise.resolve({ ok: false });

    return p
      .then(function (res) {
        var sablon = res && res.ok ? res.sablon : null;
        if (sablon && sablon.by_tip) {
          applyStore(sablon);
          persistLocal();
          setStatus('Diskten yüklendi');
          return;
        }
        if (sablon && Array.isArray(sablon.blocks)) {
          // v1 migrate
          var tipId = sablon.fis_tipi || 'masa_adisyon';
          store = defaultStore();
          store.active_tip = tipId;
          store.by_tip[tipId] = {
            sablon_adi: sablon.sablon_adi || tipMeta(tipId).label,
            blocks: sablon.blocks,
            updated_at: sablon.updated_at || null,
          };
          persistLocal();
          setStatus('Eski şablon aktarıldı');
          return;
        }
        var local = loadFromLocal();
        if (local) {
          applyStore(local);
          setStatus('Yerel önbellekten yüklendi');
          return;
        }
        store = defaultStore();
        setStatus('Varsayılan şablonlar');
      })
      .catch(function () {
        var local = loadFromLocal();
        if (local) applyStore(local);
        else store = defaultStore();
        setStatus(local ? 'Yerel önbellekten' : 'Varsayılan');
      })
      .then(function () {
        refreshTipChrome();
        rebuildBlocksUi();
      });
  }

  function saveTemplate() {
    if (saveBusy) return;
    TIP_DEFS.forEach(function (td) {
      ensureTip(td.id);
      var arr = store.by_tip[td.id].blocks || [];
      if (!arr.some(function (b) { return btype(b) === 'footer'; })) {
        arr.push(footerBlock());
        store.by_tip[td.id].blocks = arr;
      }
    });

    store.v = 2;
    store.updated_at = new Date().toISOString();
    persistLocal();

    saveBusy = true;
    var saveBtn = document.getElementById('gm-fis-save');
    if (saveBtn) saveBtn.disabled = true;
    setStatus('Kaydediliyor…');

    var host = window.GmHost;
    var diskP =
      host && typeof host.offlineSnapshotSet === 'function'
        ? Promise.resolve(host.offlineSnapshotSet('fis_sablon', { sablon: store }))
        : Promise.resolve({ ok: true, via: 'localStorage' });

    var previewHtml = renderPreviewHtml(blocks(), samplePayload());
    var serverP = Promise.resolve(null);
    if (window.GmLocalApi && typeof window.GmLocalApi.postForm === 'function') {
      serverP = window.GmLocalApi
        .postForm(
          '/islem/fis-sablon-islem.php',
          {
            islem: 'fis_sablon_kaydet',
            tablo: 'isletme_fis_sablonlari',
            fis_tipi: tip(),
            sablon_adi: tipMeta(tip()).label,
            sablon_html: previewHtml,
            html: previewHtml,
            sablon_json: JSON.stringify(store),
            blocks: JSON.stringify(blocks()),
            saved_at: store.updated_at,
          },
          { timeoutMs: 12000 }
        )
        .catch(function (err) {
          return { ok: false, _err: err };
        });
    }

    Promise.all([diskP, serverP])
      .then(function (pair) {
        if (pair[0] && pair[0].ok === false) throw new Error(pair[0].error || 'disk_hatasi');
        var serverRes = pair[1];
        var serverOk = serverRes && (serverRes.ok === true || serverRes.durum === 'tamam' || serverRes.status === 'tamam');
        toast(serverOk ? 'Tüm fiş tipleri kaydedildi (yerel + sunucu)' : 'Yerel kaydedildi');
        setStatus(
          'Kaydedildi · ' +
            tipMeta(tip()).label +
            ' aktif · ' +
            String(store.updated_at).replace('T', ' ').slice(0, 19)
        );
      })
      .catch(function (err) {
        toast('Kayıt uyarısı — tarayıcı hafızasına yazıldı', false);
        setStatus(String((err && err.message) || err));
      })
      .then(function () {
        saveBusy = false;
        if (saveBtn) saveBtn.disabled = false;
      });
  }

  function renderPage(targetEl) {
    mountEl = targetEl;
    if (!mountEl) return;
    mountEl.innerHTML = buildHtml();
    bindChrome();
    loadTemplate();
  }

  window.GmPages = window.GmPages || {};
  function mountFis(el) {
    document.body.classList.add('gm-route-fullscreen', 'gm-pro-fis-body');
    renderPage(el);
  }
  function unmountFis() {
    document.body.classList.remove('gm-route-fullscreen', 'gm-pro-fis-body', 'gm-pro-light-shell');
    mountEl = null;
  }
  window.GmPages.fisTasarimci = {
    name: 'fis-tasarimci',
    path: '/fis-sablonlari',
    mount: mountFis,
    unmount: unmountFis,
  };
  window.GmPages.fisTasarimciAlias = {
    name: 'fis-tasarimci',
    path: '/fis-tasarimci',
    mount: mountFis,
    unmount: unmountFis,
  };
})(window, document);
