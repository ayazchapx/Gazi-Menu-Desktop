'use strict';

const fs = require('fs');
const path = require('path');

const TIP_DEFS = [
  {
    id: 'masa_adisyon',
    label: 'Hesap / Adisyon',
    short: 'Adisyon',
    desc: 'Masadan Yazdır — fiyatlı hesap fişi',
  },
  {
    id: 'mutfak',
    label: 'Mutfak (sipariş)',
    short: 'Mutfak',
    desc: 'Mutfağa gönder — fiyatsız, büyük adet',
  },
  {
    id: 'mutfak_line',
    label: 'Mutfak (tek kalem)',
    short: 'Tek kalem',
    desc: 'Satır satır mutfak fişi',
  },
  {
    id: 'paket',
    label: 'Paket fişi',
    short: 'Paket',
    desc: 'Paket / kurye teslim fişi',
  },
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

function defaultBlocksForTip(tip) {
  const t = String(tip || 'masa_adisyon');
  if (t === 'mutfak' || t === 'mutfak_line') {
    return [
      {
        id: 'header',
        type: 'text',
        name: 'İşletme adı',
        visible: true,
        align: 'center',
        border: 'none',
        text: '{{isletme}}',
        fontSize: 14,
        bold: true,
      },
      {
        id: 'badge',
        type: 'text',
        name: 'Masa rozeti',
        visible: true,
        align: 'center',
        border: 'square',
        text: 'MASA: {{masa}}',
        fontSize: 15,
        bold: true,
      },
      {
        id: 'date',
        type: 'text',
        name: 'Tarih / saat',
        visible: true,
        align: 'center',
        border: 'none',
        text: '{{tarih}}',
        fontSize: 11,
        bold: false,
      },
      {
        id: 'garson',
        type: 'text',
        name: 'Garson',
        visible: true,
        align: 'center',
        border: 'none',
        text: 'GARSON: {{garson}}',
        fontSize: 12,
        bold: true,
      },
      {
        id: uid('div'),
        type: 'divider',
        name: 'Ayırıcı',
        visible: true,
        style: 'dashed',
      },
      {
        id: 'items',
        type: 'items',
        name: 'Ürünler',
        visible: true,
        align: 'left',
        border: 'none',
        show_price: false,
        big_qty: true,
        bold: true,
        fontSize: 14,
      },
      footerBlock(),
    ];
  }
  if (t === 'paket') {
    return [
      {
        id: 'header',
        type: 'text',
        name: 'İşletme adı',
        visible: true,
        align: 'center',
        border: 'none',
        text: '{{isletme}}',
        fontSize: 16,
        bold: true,
      },
      {
        id: 'badge',
        type: 'text',
        name: 'Paket başlık',
        visible: true,
        align: 'center',
        border: 'square',
        text: 'PAKET SİPARİŞ',
        fontSize: 14,
        bold: true,
      },
      {
        id: 'date',
        type: 'text',
        name: 'Tarih / saat',
        visible: true,
        align: 'center',
        border: 'none',
        text: '{{tarih}}',
        fontSize: 11,
      },
      {
        id: 'musteri',
        type: 'text',
        name: 'Müşteri',
        visible: true,
        align: 'left',
        border: 'none',
        text: '{{musteri}}',
        fontSize: 13,
        bold: true,
      },
      {
        id: 'telefon',
        type: 'text',
        name: 'Telefon',
        visible: true,
        align: 'left',
        border: 'none',
        text: 'Tel: {{telefon}}',
        fontSize: 12,
      },
      {
        id: 'adres',
        type: 'text',
        name: 'Adres',
        visible: true,
        align: 'left',
        border: 'none',
        text: '{{adres}}',
        fontSize: 12,
      },
      {
        id: 'odeme',
        type: 'text',
        name: 'Ödeme',
        visible: true,
        align: 'left',
        border: 'none',
        text: '{{odeme_yontemi}}',
        fontSize: 12,
      },
      {
        id: uid('div'),
        type: 'divider',
        name: 'Ayırıcı',
        visible: true,
        style: 'dashed',
      },
      {
        id: 'items',
        type: 'items',
        name: 'Ürün tablosu',
        visible: true,
        align: 'left',
        border: 'none',
        show_price: true,
        big_qty: false,
        fontSize: 13,
        bold: true,
      },
      {
        id: 'totals',
        type: 'totals',
        name: 'Toplamlar',
        visible: true,
        align: 'right',
        border: 'none',
        show_ara: true,
        show_servis: false,
        show_indirim: true,
      },
      {
        id: uid('note'),
        type: 'text',
        name: 'Fiş notu',
        visible: true,
        align: 'center',
        border: 'none',
        text: 'Afiyet olsun!',
        fontSize: 11,
      },
      footerBlock(),
    ];
  }
  // masa_adisyon
  return [
    {
      id: 'header',
      type: 'text',
      name: 'İşletme adı',
      visible: true,
      align: 'center',
      border: 'none',
      text: '{{isletme}}',
      fontSize: 16,
      bold: true,
    },
    {
      id: 'date',
      type: 'text',
      name: 'Tarih / saat',
      visible: true,
      align: 'center',
      border: 'none',
      text: '{{tarih}}',
      fontSize: 11,
    },
    {
      id: 'badge',
      type: 'text',
      name: 'Masa rozeti',
      visible: true,
      align: 'center',
      border: 'square',
      text: 'MASA: {{masa}}',
      fontSize: 13,
      bold: true,
    },
    {
      id: 'items',
      type: 'items',
      name: 'Ürün tablosu',
      visible: true,
      align: 'left',
      border: 'none',
      show_price: true,
      big_qty: false,
      fontSize: 13,
      bold: true,
    },
    {
      id: 'totals',
      type: 'totals',
      name: 'Toplamlar',
      visible: true,
      align: 'right',
      border: 'none',
      show_ara: true,
      show_servis: true,
      show_indirim: true,
    },
    {
      id: uid('note'),
      type: 'text',
      name: 'Fiş notu',
      visible: true,
      align: 'center',
      border: 'none',
      text: 'Bizi tercih ettiğiniz için teşekkür ederiz!',
      fontSize: 11,
    },
    footerBlock(),
  ];
}

function blockTypeOf(b) {
  if (!b || typeof b !== 'object') return 'text';
  if (b.type) return String(b.type);
  if (b.id === 'items') return 'items';
  if (b.id === 'totals') return 'totals';
  if (b.id === 'footer') return 'footer';
  if (b.id === 'divider' || String(b.id).indexOf('div') === 0) return 'divider';
  if (b.id === 'spacer' || String(b.id).indexOf('spc') === 0) return 'spacer';
  return 'text';
}

function normalizeBlock(b) {
  if (!b || typeof b !== 'object') return null;
  const out = Object.assign({}, b);
  out.type = blockTypeOf(out);
  if (!out.id) out.id = uid(out.type);
  if (out.visible == null) out.visible = true;
  if (out.type === 'footer') {
    out.mandatory = true;
    out.visible = true;
    out.minFontSize = out.minFontSize != null ? Number(out.minFontSize) : 14;
    if (!(Number(out.fontSize) >= out.minFontSize)) out.fontSize = out.minFontSize;
  }
  if (out.type === 'items') {
    if (out.show_price == null) out.show_price = true;
    if (out.big_qty == null) out.big_qty = false;
  }
  if (out.type === 'divider' && !out.style) out.style = 'dashed';
  if (out.type === 'spacer' && out.height == null) out.height = 10;
  if (!out.name) {
    if (out.type === 'text') out.name = 'Metin';
    else if (out.type === 'divider') out.name = 'Ayırıcı';
    else if (out.type === 'spacer') out.name = 'Boşluk';
    else out.name = out.type;
  }
  return out;
}

function blocksHaveGarsonPlaceholder(blocks) {
  return (Array.isArray(blocks) ? blocks : []).some((b) =>
    /\{\{\s*(garson|personel)\s*\}\}/i.test(String((b && b.text) || ''))
  );
}

function ensureMutfakGarsonBlock(blocks, tip) {
  const t = String(tip || '');
  if (t !== 'mutfak' && t !== 'mutfak_line') return blocks;
  const list = Array.isArray(blocks) ? blocks.slice() : [];
  if (blocksHaveGarsonPlaceholder(list)) return list;
  const garsonBlock = normalizeBlock({
    id: 'garson',
    type: 'text',
    name: 'Garson',
    visible: true,
    align: 'center',
    border: 'none',
    text: 'GARSON: {{garson}}',
    fontSize: 12,
    bold: true,
  });
  const dateIdx = list.findIndex(
    (b) => b && (b.id === 'date' || /\{\{\s*tarih\s*\}\}/i.test(String(b.text || '')))
  );
  const itemsIdx = list.findIndex((b) => b && (b.id === 'items' || b.type === 'items'));
  let at = dateIdx >= 0 ? dateIdx + 1 : itemsIdx;
  if (at < 0) at = Math.max(0, list.length - 1);
  list.splice(at, 0, garsonBlock);
  return list;
}

function normalizeBlocks(blocks, tip) {
  if (!Array.isArray(blocks) || !blocks.length) {
    return defaultBlocksForTip(tip).map(normalizeBlock);
  }
  let out = blocks.map(normalizeBlock).filter(Boolean);
  if (!out.some((b) => b.type === 'footer' || b.id === 'footer')) {
    out.push(footerBlock());
  }
  out = ensureMutfakGarsonBlock(out, tip);
  return out;
}

function defaultStore() {
  const by_tip = {};
  TIP_DEFS.forEach((t) => {
    by_tip[t.id] = {
      sablon_adi: t.label,
      blocks: defaultBlocksForTip(t.id),
      updated_at: null,
    };
  });
  return {
    v: 2,
    active_tip: 'masa_adisyon',
    by_tip,
    updated_at: null,
  };
}

function migrateRawToStore(raw) {
  if (!raw || typeof raw !== 'object') return defaultStore();
  if (raw.v >= 2 && raw.by_tip && typeof raw.by_tip === 'object') {
    const store = defaultStore();
    store.active_tip = String(raw.active_tip || 'masa_adisyon');
    store.updated_at = raw.updated_at || null;
    TIP_DEFS.forEach((t) => {
      const src = raw.by_tip[t.id];
      if (src && Array.isArray(src.blocks) && src.blocks.length) {
        store.by_tip[t.id] = {
          sablon_adi: String(src.sablon_adi || t.label),
          blocks: normalizeBlocks(src.blocks, t.id),
          updated_at: src.updated_at || null,
        };
      }
    });
    return store;
  }
  // v1 tek şablon → adisyon (+ mutfak kopyası isteğe bağlı default)
  const store = defaultStore();
  if (Array.isArray(raw.blocks) && raw.blocks.length) {
    const tip = String(raw.fis_tipi || 'masa_adisyon');
    const key = TIP_DEFS.some((t) => t.id === tip) ? tip : 'masa_adisyon';
    store.by_tip[key] = {
      sablon_adi: String(raw.sablon_adi || 'Yerel şablon'),
      blocks: normalizeBlocks(raw.blocks, key),
      updated_at: raw.updated_at || null,
    };
    store.active_tip = key;
    store.updated_at = raw.updated_at || null;
  }
  return store;
}

function resolveDataRoot() {
  const env = String(process.env.GM_DATA_ROOT || '').trim();
  if (env) return env;
  const install = String(process.env.GM_INSTALL_ROOT || '').trim();
  if (install) return path.join(install, 'data');
  return path.join('C:\\Program Files\\GaziMenu', 'data');
}

function sablonFilePath(dataRoot) {
  const root = dataRoot || resolveDataRoot();
  return path.join(root, 'offline', 'fis-sablon.json');
}

function loadStore(dataRoot) {
  const file = sablonFilePath(dataRoot);
  try {
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return migrateRawToStore(raw);
  } catch (_) {
    return null;
  }
}

/** Geriye uyum: tek tip şablon nesnesi */
function loadSablon(dataRoot, tip) {
  const store = loadStore(dataRoot);
  if (!store) return null;
  const t = String(tip || store.active_tip || 'masa_adisyon');
  const row = store.by_tip && store.by_tip[t];
  if (!row || !Array.isArray(row.blocks)) return null;
  return {
    v: 2,
    fis_tipi: t,
    sablon_adi: row.sablon_adi,
    blocks: normalizeBlocks(row.blocks, t),
    updated_at: row.updated_at || store.updated_at || null,
    store,
  };
}

function saveStore(store, dataRoot) {
  const file = sablonFilePath(dataRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const normalized = migrateRawToStore(store);
  normalized.v = 2;
  normalized.updated_at = new Date().toISOString();
  TIP_DEFS.forEach((t) => {
    const row = normalized.by_tip[t.id];
    if (row) {
      row.blocks = normalizeBlocks(row.blocks, t.id);
      row.updated_at = normalized.updated_at;
    }
  });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(normalized, null, 2), 'utf8');
  fs.renameSync(tmp, file);
  return { ok: true, path: file, saved_at: normalized.updated_at, sablon: normalized, store: normalized };
}

/** UI/IPC: tek tip veya tüm store kaydı */
function saveSablon(data, dataRoot) {
  if (data && data.by_tip) {
    return saveStore(data, dataRoot);
  }
  const tip = String((data && data.fis_tipi) || (data && data.active_tip) || 'masa_adisyon');
  const store = loadStore(dataRoot) || defaultStore();
  store.active_tip = tip;
  store.by_tip[tip] = {
    sablon_adi: String((data && data.sablon_adi) || (TIP_DEFS.find((x) => x.id === tip) || {}).label || tip),
    blocks: normalizeBlocks(data && data.blocks, tip),
    updated_at: new Date().toISOString(),
  };
  return saveStore(store, dataRoot);
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(n) {
  const v = parseFloat(n);
  if (!Number.isFinite(v)) return '0,00';
  return v.toFixed(2).replace('.', ',');
}

function applyPlaceholders(text, ctx) {
  const c = ctx && typeof ctx === 'object' ? ctx : {};
  return String(text == null ? '' : text)
    .replace(/\{\{\s*isletme\s*\}\}/gi, c.isletme || '')
    .replace(/\{\{\s*masa\s*\}\}/gi, c.masa || '-')
    .replace(/\{\{\s*tarih\s*\}\}/gi, c.tarih || '')
    .replace(/\{\{\s*musteri\s*\}\}/gi, c.musteri || '')
    .replace(/\{\{\s*musteri_adi\s*\}\}/gi, c.musteri || '')
    .replace(/\{\{\s*telefon\s*\}\}/gi, c.telefon || '')
    .replace(/\{\{\s*tel\s*\}\}/gi, c.telefon || '')
    .replace(/\{\{\s*adres\s*\}\}/gi, c.adres || '')
    .replace(/\{\{\s*odeme_yontemi\s*\}\}/gi, c.odeme_yontemi || '')
    .replace(/\{\{\s*odeme\s*\}\}/gi, c.odeme_yontemi || '')
    .replace(/\{\{\s*fis_no\s*\}\}/gi, c.fis_no || '')
    .replace(/\{\{\s*urun\s*\}\}/gi, c.urun || '')
    .replace(/\{\{\s*adet\s*\}\}/gi, c.adet != null ? String(c.adet) : '')
    .replace(/\{\{\s*not\s*\}\}/gi, c.not || '')
    .replace(/\{\{\s*iade_sebep\s*\}\}/gi, c.iade_sebep || '')
    .replace(/\{\{\s*garson\s*\}\}/gi, c.garson || '')
    .replace(/\{\{\s*personel\s*\}\}/gi, c.garson || c.personel || '');
}

function garsonFromPayload(p) {
  if (!p || typeof p !== 'object') return '';
  const keys = ['garson', 'garson_adi', 'personel_isim', 'personel_ad', 'mutfak_personel_isim'];
  for (let i = 0; i < keys.length; i++) {
    const v = String(p[keys[i]] || '').trim();
    if (v) return v;
  }
  const satirlar = Array.isArray(p.satirlar) ? p.satirlar : [];
  for (let j = 0; j < satirlar.length; j++) {
    const sl = satirlar[j];
    if (!sl || typeof sl !== 'object') continue;
    const v = String(
      sl.personel_isim || sl.garson || sl.mutfak_personel_isim || sl.ilk_ekleyen_isim || ''
    ).trim();
    if (v) return v;
  }
  return '';
}

function blockStyle(b) {
  const align = b.align === 'left' || b.align === 'right' ? b.align : 'center';
  let css = `text-align:${align};`;
  if (b.border === 'square') css += 'border:2px solid #000;padding:6px;margin:6px 0;';
  else if (b.border === 'rounded') css += 'border:2px solid #000;border-radius:14px;padding:6px 10px;margin:6px 0;';
  const fsNum = parseInt(b.fontSize, 10);
  if (Number.isFinite(fsNum) && fsNum >= 8 && fsNum <= 48) {
    css += `font-size:${fsNum}px !important;line-height:1.25;`;
  }
  if (b.bold) css += 'font-weight:900 !important;';
  if (b.uppercase) css += 'text-transform:uppercase;';
  return css;
}

function sizeClass(b) {
  // Explicit fontSize (px) varken em çarpan sınıfları (gm-fs-lg/xl) puntoyu bozar
  const fsNum = parseInt(b && b.fontSize, 10) || 0;
  if (fsNum >= 8) return '';
  return '';
}

function dataFsAttr(b) {
  const fsNum = parseInt(b && b.fontSize, 10);
  if (Number.isFinite(fsNum) && fsNum >= 8) return ` data-gm-fs="${fsNum}"`;
  return '';
}

function footerHtml() {
  return (
    '<div class="fis-footer">'
    + '<div class="fis-brand">'
    + '<div class="fis-marka">gazimenü</div>'
    + '<div class="fis-marka-by">by gazidijital</div>'
    + '</div>'
    + '</div>'
  );
}

function tipFromPayload(payload, kindHint) {
  const kind = String(kindHint || '').toLowerCase();
  if (kind === 'mutfak_line') return 'mutfak_line';
  if (kind === 'mutfak_self_servis' || kind === 'mutfak') return 'mutfak';
  if (kind === 'paket_receipt' || kind === 'paket') return 'paket';
  const p = payload && typeof payload === 'object' ? payload : {};
  const tip = String(p.tip || '').toLowerCase();
  if (
    tip === 'mutfak' ||
    tip === 'not' ||
    tip === 'iade' ||
    p.iade === true ||
    p.iade === 1 ||
    p.iade === '1' ||
    p.gizle_fiyat === 1 ||
    p.gizle_fiyat === true ||
    p.gizle_fiyat === '1'
  ) {
    return 'mutfak';
  }
  return 'masa_adisyon';
}

function firstNonEmpty() {
  for (let i = 0; i < arguments.length; i++) {
    const v = String(arguments[i] == null ? '' : arguments[i]).trim();
    if (v) return v;
  }
  return '';
}

function fmtPaketTarih(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return s;
  const pad = (n) => String(n).padStart(2, '0');
  return (
    pad(d.getDate()) +
    '.' +
    pad(d.getMonth() + 1) +
    '.' +
    d.getFullYear() +
    ' ' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes())
  );
}

/**
 * PrintJob v1 paket_receipt payload'ı şablon değişkenlerine düzler.
 * Sunucu { siparis, urunler } yollar; masaüstü şablon {{musteri}} {{telefon}} {{adres}} bekler.
 */
function flattenPaketReceiptPayload(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const sip = p.siparis && typeof p.siparis === 'object' ? p.siparis : {};
  const out = { ...p };
  const musteri = firstNonEmpty(out.musteri, out.musteri_adi, out.ad_soyad, sip.ad_soyad, sip.musteri_adi);
  const telefon = firstNonEmpty(out.telefon, out.tel, sip.telefon, sip.tel);
  const adres = firstNonEmpty(
    out.adres,
    [sip.mahalle, sip.tam_adres || sip.adres, sip.adres_tarifi].filter(Boolean).join(' ').trim(),
    sip.tam_adres,
    sip.adres
  );
  out.musteri = musteri;
  out.musteri_adi = musteri;
  out.ad_soyad = musteri || out.ad_soyad || '';
  out.telefon = telefon;
  out.tel = telefon;
  out.adres = adres;
  out.isletme = firstNonEmpty(out.isletme, out.isletme_adi, sip.isletme_adi);
  out.isletme_adi = out.isletme;
  out.tarih = firstNonEmpty(out.tarih, fmtPaketTarih(sip.siparis_tarihi), sip.tarih);
  out.odeme_yontemi = firstNonEmpty(out.odeme_yontemi, sip.odeme_yontemi);
  out.odeme = out.odeme_yontemi;
  out.fis_no = firstNonEmpty(out.fis_no, sip.id, out.paket_siparis_id);
  out.not = firstNonEmpty(out.not, sip.musteri_notu);
  if (out.ara_toplam == null || out.ara_toplam === '') {
    out.ara_toplam = sip.tutar_urunler != null ? sip.tutar_urunler : out.ara_toplam;
  }
  if (out.servis == null || out.servis === '') {
    out.servis = sip.tutar_kurye != null ? sip.tutar_kurye : out.servis;
  }
  if (out.indirim == null || out.indirim === '') {
    out.indirim = sip.tutar_indirim != null ? sip.tutar_indirim : out.indirim;
  }
  if (out.toplam == null || out.toplam === '') {
    out.toplam = sip.tutar_toplam != null ? sip.tutar_toplam : out.toplam;
  }
  const satirVar = Array.isArray(out.satirlar) && out.satirlar.length > 0;
  if (!satirVar && Array.isArray(out.urunler)) {
    out.satirlar = out.urunler.map((u) => {
      if (!u || typeof u !== 'object') return u;
      return {
        ad: u.ad || u.urun_adi || u.urun_ad || '',
        urun_adi: u.urun_adi || u.ad || '',
        adet: u.adet != null ? u.adet : u.miktar || 1,
        tutar: u.tutar != null ? u.tutar : u.toplam_fiyat,
        opsiyonlar: u.opsiyonlar || '',
        varyasyon_ozet: u.varyasyon_ozet || '',
        not: u.not || u.kalem_notu || '',
      };
    });
  }
  return out;
}

/**
 * Blok şablonundan fiş gövdesi (fis-wrap içi).
 */
function renderBlocksInner(blocks, payload, opts) {
  const p = flattenPaketReceiptPayload(payload && typeof payload === 'object' ? payload : {});
  const tip = String((opts && opts.tip) || tipFromPayload(p, opts && opts.kind) || 'masa_adisyon');
  const list = normalizeBlocks(blocks, tip);

  let satirlar = Array.isArray(p.satirlar) ? p.satirlar : [];
  if (!satirlar.length && (p.urun_adi || p.ad)) {
    satirlar = [
      {
        ad: p.urun_adi || p.ad,
        adet: p.adet || 1,
        tutar: p.tutar,
        varyasyon_ozet: p.varyasyon_ozet,
        not: p.not || p.kalem_notu || p.opsiyonlar,
      },
    ];
  }

  const mutfakMod = tip === 'mutfak' || tip === 'mutfak_line' || tip === 'iade' || !!p.iade || String(p.tip || '').toLowerCase() === 'iade';
  const iadeMod =
    tip === 'iade' ||
    String(p.tip || '').toLowerCase() === 'iade' ||
    p.iade === true ||
    p.iade === 1 ||
    p.iade === '1';
  const ctx = {
    isletme: String(p.isletme || p.isletme_adi || ''),
    masa: String(p.masa || p.masa_adi || '-'),
    tarih: String(p.tarih || ''),
    musteri: String(p.musteri || p.ad_soyad || p.musteri_adi || ''),
    telefon: String(p.telefon || p.tel || ''),
    adres: String(p.adres || ''),
    odeme_yontemi: String(p.odeme_yontemi || p.odeme || ''),
    fis_no: String(p.fis_no || p.paket_siparis_id || ''),
    urun: String(p.urun_adi || p.ad || ''),
    adet: p.adet != null ? p.adet : '',
    not: String(p.not || p.kalem_notu || ''),
    iade_sebep: String(p.iade_sebep || p.sebep || ''),
    garson: garsonFromPayload(p),
    personel: garsonFromPayload(p),
  };

  let html = '';
  list.forEach((b) => {
    if (!b.visible && !b.mandatory) return;
    const type = blockTypeOf(b);
    const style = blockStyle(b);
    const sz = sizeClass(b);
    const dfs = dataFsAttr(b);

    if (type === 'divider') {
      const st = b.style === 'solid' ? 'solid' : b.style === 'double' ? 'double' : 'dashed';
      const h = st === 'double' ? '3px' : '1px';
      html += `<div style="border-top:${h} ${st} #000;margin:8px 0;"></div>`;
      return;
    }
    if (type === 'spacer') {
      const h = Math.max(4, Math.min(40, parseInt(b.height, 10) || 10));
      html += `<div style="height:${h}px;line-height:${h}px;font-size:1px;">&nbsp;</div>`;
      return;
    }
    if (type === 'footer') {
      html += footerHtml();
      return;
    }
    if (type === 'text') {
      const raw = String(b.text || '');
      if (/\{\{\s*(garson|personel)\s*\}\}/i.test(raw) && !ctx.garson) {
        return;
      }
      if (/\{\{\s*(telefon|tel)\s*\}\}/i.test(raw) && !ctx.telefon) {
        return;
      }
      if (/\{\{\s*adres\s*\}\}/i.test(raw) && !ctx.adres) {
        return;
      }
      if (/\{\{\s*(musteri|musteri_adi)\s*\}\}/i.test(raw) && !ctx.musteri) {
        return;
      }
      if (/\{\{\s*(odeme_yontemi|odeme)\s*\}\}/i.test(raw) && !ctx.odeme_yontemi) {
        return;
      }
      const t = applyPlaceholders(raw, ctx).trim();
      if (t) {
        html += `<div class="gm-fis-line${sz}" style="${style}margin:2px 0;"${dfs}>${esc(t)}</div>`;
      }
      return;
    }
    if (type === 'totals') {
      if (mutfakMod) return;
      const showAra = b.show_ara !== false;
      const showServis = b.show_servis !== false;
      const showIndirim = b.show_indirim !== false;
      let rows = '';
      if (showAra) {
        rows += `<tr><td class="lbl">Ara Toplam</td><td class="val">${fmtMoney(p.ara_toplam)} ₺</td></tr>`;
      }
      if (showServis) {
        rows += `<tr><td class="lbl">Servis (+)</td><td class="val">${fmtMoney(p.servis)} ₺</td></tr>`;
      }
      const bahsisAmt = Number(p.bahsis) || 0;
      if (bahsisAmt > 0.009) {
        rows += `<tr><td class="lbl">Bahşiş (+)</td><td class="val">${fmtMoney(p.bahsis)} ₺</td></tr>`;
      }
      if (showIndirim) {
        rows += `<tr><td class="lbl">İndirim (−)</td><td class="val">${fmtMoney(p.indirim)} ₺</td></tr>`;
      }
      rows +=
        `<tr class="total"><td class="lbl">TOPLAM TUTAR</td><td class="val">${fmtMoney(
          p.toplam != null ? p.toplam : p.ara_toplam
        )} ₺</td></tr>`;
      html +=
        `<div class="fs-blok${sz}" style="${style}"${dfs}><table class="fs-sum"><tbody>${rows}</tbody></table></div>`
        + '<div style="height:12px;line-height:12px;font-size:1px;color:#000;">.</div>';
      return;
    }
    if (type === 'items') {
      const showPrice = b.show_price !== false && !mutfakMod;
      const bigQty = b.big_qty === true || mutfakMod;
      if (!satirlar.length) return;

      if (!showPrice) {
        let items = '';
        satirlar.forEach((sl, i) => {
          if (!sl || typeof sl !== 'object') return;
          const ad = esc(sl.ad || sl.urun_adi || sl.nargile_adi || 'Ürün');
          const adet = parseFloat(sl.adet) || 1;
          if (adet <= 0) return;
          const vary = String(sl.varyasyon_ozet || sl.varyasyon || '').trim();
          const ops = String(sl.opsiyonlar || sl.not || sl.kalem_notu || '').trim();
          if (i > 0) items += '<hr>';
          items +=
            `<div class="fis-mutfak-urun gm-fis-line${sz}" style="${style}"${dfs}>${ad}</div>`
            + (vary
              ? `<div style="font-size:1.05em;font-weight:800;margin-top:4px;text-align:center;">${esc(vary)}</div>`
              : '')
            + (ops
              ? `<div style="font-size:1.15em;font-weight:900;margin-top:4px;">*** NOT: ${esc(ops)} ***</div>`
              : '')
            + (bigQty
              ? `<div class="fis-mutfak-adet gm-fs-xl" data-gm-fs="28">× ${adet}</div>`
              : `<div style="text-align:center;font-weight:800;"${dfs}>× ${adet}</div>`);
        });
        if (items) html += `<div>${items}</div>`;
        return;
      }

      let rows = '';
      satirlar.forEach((sl) => {
        if (!sl || typeof sl !== 'object') return;
        const ad = esc(sl.ad || sl.urun_adi || sl.nargile_adi || 'Ürün');
        const adet = parseFloat(sl.adet) || 1;
        if (adet <= 0) return;
        const tutar = fmtMoney(sl.tutar != null ? sl.tutar : 0);
        const vary = String(sl.varyasyon_ozet || sl.varyasyon || '').trim();
        const ops = String(sl.opsiyonlar || sl.not || sl.kalem_notu || '').trim();
        let extra = '';
        if (vary) extra += `<br><span style="font-size:1.05em;font-weight:800;">${esc(vary)}</span>`;
        if (ops) extra += `<br><span style="font-size:1.1em;font-weight:900;">*** NOT: ${esc(ops)} ***</span>`;
        rows +=
          `<tr><td class="c" style="font-weight:800;">${adet}</td>`
          + `<td style="font-weight:700;">${ad}${extra}</td>`
          + `<td class="r" style="font-weight:800;">${tutar} ₺</td></tr>`;
      });
      if (rows) {
        html +=
          `<div class="gm-fis-line${sz}" style="${style}"${dfs}><table class="ft" style="font-size:inherit;"><thead><tr>`
          + '<th class="c">AD</th><th>ÜRÜN</th><th class="r">FİYAT</th></tr></thead><tbody>'
          + rows
          + '</tbody></table></div>';
      }
    }
  });

  if (iadeMod) {
    const sebep = esc(String(p.iade_sebep || p.sebep || ''));
    html =
      '<div class="fis-badge" style="display:block;text-align:center;font-weight:900;font-size:20px;'
      + 'border:3px solid #000;padding:6px 12px;margin:4px 0 10px;letter-spacing:2px;">İADE</div>'
      + (sebep
        ? '<div style="text-align:center;font-weight:800;margin:0 0 8px;">' + sebep + '</div>'
        : '')
      + html;
  }

  return html;
}

function resolveTipSablon(sablonOpt, tip) {
  if (!sablonOpt) return null;
  if (Array.isArray(sablonOpt.blocks)) return sablonOpt;
  if (sablonOpt.by_tip && sablonOpt.by_tip[tip]) {
    return {
      fis_tipi: tip,
      blocks: sablonOpt.by_tip[tip].blocks,
      sablon_adi: sablonOpt.by_tip[tip].sablon_adi,
    };
  }
  return null;
}

module.exports = {
  TIP_DEFS,
  DEFAULT_BLOCKS: defaultBlocksForTip('masa_adisyon'),
  defaultBlocksForTip,
  defaultSablon: () => {
    const store = defaultStore();
    const tip = 'masa_adisyon';
    return {
      v: 2,
      fis_tipi: tip,
      sablon_adi: store.by_tip[tip].sablon_adi,
      blocks: store.by_tip[tip].blocks,
      updated_at: null,
      store,
    };
  },
  defaultStore,
  migrateRawToStore,
  normalizeBlocks,
  normalizeBlock,
  blockTypeOf,
  uid,
  loadSablon,
  loadStore,
  saveSablon,
  saveStore,
  sablonFilePath,
  resolveDataRoot,
  renderBlocksInner,
  flattenPaketReceiptPayload,
  applyPlaceholders,
  garsonFromPayload,
  tipFromPayload,
  resolveTipSablon,
  footerBlock,
};
