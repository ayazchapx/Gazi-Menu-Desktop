'use strict';

const iconv = require('iconv-lite');

const ESC = Buffer.from([0x1b]);
const GS = Buffer.from([0x1d]);

/** CP857 Türkçe kodlaması ve HTML entity temizleyici */
function sanitizeText(v) {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/₺/g, ' TL')
    .replace(/&#8378;/g, ' TL')
    .replace(/&#x20ba;/gi, ' TL')
    .replace(/−/g, '-')
    .replace(/–/g, '-')
    .replace(/&mdash;/g, '-')
    .replace(/&ndash;/g, '-')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&bull;/g, '*');
}

function encodeCp857(text) {
  const clean = sanitizeText(text);
  try {
    return iconv.encode(clean, 'cp857');
  } catch (_) {
    return Buffer.from(clean, 'latin1');
  }
}

function dashLine(paperChars, ch = '-') {
  const w = Math.max(16, Math.min(64, paperChars || 42));
  return ch.repeat(w);
}

/**
 * HTML etiketlerini ve CSS yorumlarını temizleyip düz metin döndürür
 */
function stripTags(html) {
  return sanitizeText(
    String(html || '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<[^>]+>/g, '')
  ).trim();
}

/**
 * HTML Fiş Şablonu ➔ Saf ESC/POS Byte Buffer Ayrıştırıcısı (Mükemmel Baskı Kalitesi)
 * @param {string} html 
 * @param {number} [paperChars=42] 
 * @returns {Buffer}
 */
function parseHtmlToEscpos(html, paperChars = 42) {
  const w = Math.max(16, Math.min(64, paperChars || 42));
  const rawHtml = String(html || '').trim();
  if (!rawHtml) return Buffer.alloc(0);

  const chunks = [];

  // 1. ESC/POS Başlatma Komutları
  chunks.push(Buffer.concat([ESC, Buffer.from('@')])); // Yazıcıyı sıfırla (Init)
  chunks.push(Buffer.concat([ESC, Buffer.from('t\r')])); // CP857 Türkçe karakter tablosu (13 / 0x0d)
  chunks.push(Buffer.concat([ESC, Buffer.from('a\x00')])); // Sola hizalama varsayılan

  // Sadece body içeriğini al (varsa)
  let bodyContent = rawHtml;
  const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) {
    bodyContent = bodyMatch[1];
  }

  // <style> ve <script> bloklarını temizle
  bodyContent = bodyContent.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
  bodyContent = bodyContent.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');

  // HTML blok elemanlarına ayır
  const blockRegex = /(<table[^>]*>[\s\S]*?<\/table>|<hr[^>]*>|<div[^>]*>[\s\S]*?<\/div>|<p[^>]*>[\s\S]*?<\/p>|<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>|<br\s*\/?>)/gi;
  
  const blocks = [];
  let lastIndex = 0;
  let match;

  while ((match = blockRegex.exec(bodyContent)) !== null) {
    if (match.index > lastIndex) {
      const textOutside = bodyContent.substring(lastIndex, match.index).trim();
      if (textOutside) blocks.push({ type: 'text', html: textOutside });
    }
    const blockHtml = match[0];
    const tagLower = blockHtml.toLowerCase();
    if (tagLower.startsWith('<table')) {
      blocks.push({ type: 'table', html: blockHtml });
    } else if (tagLower.startsWith('<hr')) {
      blocks.push({ type: 'hr', html: blockHtml });
    } else if (tagLower.startsWith('<br')) {
      blocks.push({ type: 'br', html: blockHtml });
    } else {
      // Eğer container div ise ve içinde alt block etiketleri varsa recurse et
      if (tagLower.startsWith('<div') && /<(div|table|p|h[1-6]|hr)\b/i.test(blockHtml.substring(4))) {
        const innerContent = blockHtml.replace(/^<div[^>]*>/i, '').replace(/<\/div>$/i, '').trim();
        const subBlockRegex = /(<table[^>]*>[\s\S]*?<\/table>|<hr[^>]*>|<div[^>]*>[\s\S]*?<\/div>|<p[^>]*>[\s\S]*?<\/p>|<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>|<br\s*\/?>)/gi;
        let subMatch;
        let subLastIdx = 0;
        while ((subMatch = subBlockRegex.exec(innerContent)) !== null) {
          if (subMatch.index > subLastIdx) {
            const txt = innerContent.substring(subLastIdx, subMatch.index).trim();
            if (txt) blocks.push({ type: 'text', html: txt });
          }
          const sHtml = subMatch[0];
          const sTag = sHtml.toLowerCase();
          if (sTag.startsWith('<table')) blocks.push({ type: 'table', html: sHtml });
          else if (sTag.startsWith('<hr')) blocks.push({ type: 'hr', html: sHtml });
          else if (sTag.startsWith('<br')) blocks.push({ type: 'br', html: sHtml });
          else blocks.push({ type: 'block', html: sHtml });
          subLastIdx = subBlockRegex.lastIndex;
        }
        if (subLastIdx < innerContent.length) {
          const tail = innerContent.substring(subLastIdx).trim();
          if (tail) blocks.push({ type: 'text', html: tail });
        }
      } else {
        blocks.push({ type: 'block', html: blockHtml });
      }
    }
    lastIndex = blockRegex.lastIndex;
  }
  if (lastIndex < bodyContent.length) {
    const tail = bodyContent.substring(lastIndex).trim();
    if (tail) blocks.push({ type: 'text', html: tail });
  }

  for (const block of blocks) {
    if (block.type === 'hr') {
      chunks.push(Buffer.concat([ESC, Buffer.from('a\x00')]));
      chunks.push(Buffer.concat([ESC, Buffer.from([0x21, 0x00])]));
      chunks.push(Buffer.concat([ESC, Buffer.from([0x45, 0x00])]));
      chunks.push(encodeCp857(dashLine(w, '-')));
      chunks.push(Buffer.from('\n'));
    } else if (block.type === 'br') {
      chunks.push(Buffer.from('\n'));
    } else if (block.type === 'table') {
      parseTableBlock(block.html, w, chunks);
    } else {
      parseTextBlock(block.html, w, chunks);
    }
  }

  // Alt Marka Bilgisi — HTML'de zaten footer varsa tekrar basma (çift gazimenü)
  const alreadyHasFooter =
    /fis-footer|fis-marka|gazimen[uü]/i.test(bodyContent) ||
    /by\s*gazidijital/i.test(bodyContent);
  if (!alreadyHasFooter) {
    chunks.push(Buffer.from('\n'));
    chunks.push(Buffer.concat([ESC, Buffer.from('a\x01')])); // Ortala
    chunks.push(Buffer.concat([ESC, Buffer.from([0x45, 0x01])])); // Koyu / Bold
    chunks.push(Buffer.concat([ESC, Buffer.from([0x21, 0x30])])); // Çift genişlik + çift yükseklik
    chunks.push(encodeCp857('gazimenü'));
    chunks.push(Buffer.from('\n'));
    chunks.push(Buffer.concat([ESC, Buffer.from([0x21, 0x00])])); // Normal moda dön
    chunks.push(Buffer.concat([ESC, Buffer.from([0x45, 0x00])]));
    chunks.push(encodeCp857('by gazidijital'));
    chunks.push(Buffer.from('\n'));
  }

  // 4 Satır Boşluk İlerletme (Feed) + Kağıt Kesme (Cut)
  chunks.push(Buffer.concat([ESC, Buffer.from('d\x04')])); // Feed 4 lines
  chunks.push(Buffer.from([0x1d, 0x56, 0x01])); // Partial Cut

  return Buffer.concat(chunks);
}

/**
 * HTML Tablo Bloğunu ESC/POS Sütunlarına Dönüştürür
 */
function parseTableBlock(tableHtml, paperWidth, chunks) {
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch;

  while ((trMatch = trRegex.exec(tableHtml)) !== null) {
    const trContent = trMatch[1];
    const cellRegex = /<(td|th)[^>]*>([\s\S]*?)<\/\1>/gi;
    const cells = [];
    let cellMatch;

    while ((cellMatch = cellRegex.exec(trContent)) !== null) {
      const tagAttrs = cellMatch[0];
      const cellInner = cellMatch[2];

      let align = 'left';
      if (/class=["'][^"']*\b[cr]\b[^"']*["']/i.test(tagAttrs) || /text-align:\s*(center|right)/i.test(tagAttrs)) {
        if (/class=["'][^"']*\br\b[^"']*["']/i.test(tagAttrs) || /text-align:\s*right/i.test(tagAttrs)) align = 'right';
        else if (/class=["'][^"']*\bc\b[^"']*["']/i.test(tagAttrs) || /text-align:\s*center/i.test(tagAttrs)) align = 'center';
      }

      let isHeader = cellMatch[1].toLowerCase() === 'th';
      let isTotal = /total/i.test(tagAttrs) || /total/i.test(tableHtml);

      cells.push({
        text: stripTags(cellInner),
        align,
        isHeader,
        isTotal
      });
    }

    if (cells.length === 0) continue;

    if (cells.length === 1) {
      renderSingleLine(cells[0].text, cells[0].align, false, false, paperWidth, chunks);
    } else if (cells.length === 2) {
      const valW = Math.min(16, Math.max(10, Math.floor(paperWidth * 0.35)));
      const lblW = paperWidth - valW;

      let lbl = cells[0].text.substring(0, lblW).padEnd(lblW, ' ');
      let val = cells[1].text.padStart(valW, ' ');

      const isTotal = cells[0].isTotal || cells[1].isTotal;

      chunks.push(Buffer.concat([ESC, Buffer.from('a\x00')]));
      if (isTotal) {
        chunks.push(Buffer.concat([ESC, Buffer.from([0x21, 0x10])]));
        chunks.push(Buffer.concat([ESC, Buffer.from([0x45, 0x01])]));
      } else {
        chunks.push(Buffer.concat([ESC, Buffer.from([0x21, 0x00])]));
        chunks.push(Buffer.concat([ESC, Buffer.from([0x45, 0x00])]));
      }

      chunks.push(encodeCp857(lbl + val));
      chunks.push(Buffer.from('\n'));

      if (isTotal) {
        chunks.push(Buffer.concat([ESC, Buffer.from([0x45, 0x00])]));
        chunks.push(Buffer.concat([ESC, Buffer.from([0x21, 0x00])]));
      }
    } else if (cells.length >= 3) {
      const c1W = 4;
      const c3W = 11;
      const c2W = Math.max(10, paperWidth - c1W - c3W);

      let c1 = cells[0].text.substring(0, c1W - 1).padStart(2, ' ').padEnd(c1W, ' ');
      let c3 = cells[2].text.padStart(c3W, ' ');
      let c2Full = cells[1].text;

      let c2 = c2Full.substring(0, c2W).padEnd(c2W, ' ');
      let c2Rest = c2Full.substring(c2W).trim();

      const isHeader = cells[0].isHeader || cells[1].isHeader;

      chunks.push(Buffer.concat([ESC, Buffer.from('a\x00')]));
      if (isHeader) {
        chunks.push(Buffer.concat([ESC, Buffer.from([0x45, 0x01])]));
      } else {
        chunks.push(Buffer.concat([ESC, Buffer.from([0x45, 0x00])]));
      }

      chunks.push(encodeCp857(c1 + c2 + c3));
      chunks.push(Buffer.from('\n'));

      while (c2Rest) {
        let chunk = c2Rest.substring(0, c2W).padEnd(c2W, ' ');
        c2Rest = c2Rest.substring(c2W).trim();
        let indent = ' '.repeat(c1W);
        chunks.push(encodeCp857(indent + chunk));
        chunks.push(Buffer.from('\n'));
      }

      if (isHeader) {
        chunks.push(Buffer.concat([ESC, Buffer.from([0x45, 0x00])]));
      }
    }
  }
}

/**
 * Tek Satır Metin Bloğunu İşler
 */
function parseFontSizePx(html) {
  const s = String(html || '');
  let m = s.match(/data-gm-fs=["'](\d+)/i);
  if (m) return parseInt(m[1], 10) || 0;
  m = s.match(/font-size:\s*(\d+(?:\.\d+)?)\s*px/i);
  if (m) return Math.round(parseFloat(m[1]) || 0);
  return 0;
}

/** px → ESC/POS ESC ! mode (bit4=çift yükseklik, bit5=çift genişlik) */
function sizeModeFromPx(px) {
  const n = Number(px) || 0;
  if (n >= 26) return { mode: 0x30, double: true }; // 2x2
  if (n >= 18) return { mode: 0x10, double: false }; // 2x yükseklik
  return { mode: 0, double: false };
}

function parseTextBlock(blockHtml, paperWidth, chunks) {
  let text = stripTags(blockHtml);
  if (!text) return;

  let align = 'left';
  if (
    /class=["'][^"']*\b(fh|fis-biz|fis-val|fis-badge|fis-mutfak-adet|fis-mutfak-vary)\b[^"']*["']/i.test(
      blockHtml
    ) ||
    /text-align:\s*center/i.test(blockHtml)
  ) {
    align = 'center';
  } else if (/text-align:\s*right/i.test(blockHtml)) {
    align = 'right';
  }

  const fontPx = parseFontSizePx(blockHtml);
  const size = sizeModeFromPx(fontPx);

  let isBold =
    /<b\b|<strong\b|font-weight:\s*(700|800|900|bold)/i.test(blockHtml) ||
    /class=["'][^"']*\b(fis-biz|fis-badge|fis-mutfak-urun|fis-val|fis-mutfak-ops)\b[^"']*["']/i.test(
      blockHtml
    ) ||
    fontPx >= 14;

  let isDouble =
    size.double ||
    /class=["'][^"']*\b(fis-biz|fis-val|fis-mutfak-adet|gm-fs-xl)\b[^"']*["']/i.test(blockHtml) ||
    /<h[1-2]\b/i.test(blockHtml);

  let isDoubleH =
    !isDouble &&
    (size.mode === 0x10 ||
      /class=["'][^"']*\bgm-fs-lg\b[^"']*["']/i.test(blockHtml) ||
      /<h[3-4]\b/i.test(blockHtml));

  let hasSquareBorder = /border:\s*2px|border:\s*1px|border-style:\s*solid/i.test(blockHtml);
  let hasRoundedBorder = /border-radius:/i.test(blockHtml);
  let isVertical = /writing-mode:\s*vertical|rotate\(/i.test(blockHtml);

  if (hasSquareBorder) {
    text = '[ ' + text + ' ]';
  } else if (hasRoundedBorder) {
    text = '( ' + text + ' )';
  }

  if (isVertical) {
    text = text.split('').join('\n');
  }

  renderSingleLine(text, align, isBold, isDouble, paperWidth, chunks, isDoubleH);
}

/**
 * ESC/POS Hizalı Metin Satırı Yazar
 */
function renderSingleLine(text, align, isBold, isDouble, paperWidth, chunks, isDoubleH = false) {
  if (align === 'center') chunks.push(Buffer.concat([ESC, Buffer.from('a\x01')]));
  else if (align === 'right') chunks.push(Buffer.concat([ESC, Buffer.from('a\x02')]));
  else chunks.push(Buffer.concat([ESC, Buffer.from('a\x00')]));

  let mode = 0;
  if (isDouble) mode |= 0x10 | 0x20;
  else if (isDoubleH) mode |= 0x10;

  chunks.push(Buffer.concat([ESC, Buffer.from([0x21, mode])]));
  if (isBold) chunks.push(Buffer.concat([ESC, Buffer.from([0x45, 0x01])]));

  const effectiveWidth = isDouble ? Math.max(12, Math.floor(paperWidth / 2)) : paperWidth;
  let rest = text;

  while (rest) {
    const chunk = rest.slice(0, effectiveWidth);
    rest = rest.slice(effectiveWidth);
    chunks.push(encodeCp857(chunk));
    chunks.push(Buffer.from('\n'));
  }

  // Stilleri sıfırla
  chunks.push(Buffer.concat([ESC, Buffer.from([0x45, 0x00])]));
  chunks.push(Buffer.concat([ESC, Buffer.from([0x21, 0x00])]));
  chunks.push(Buffer.concat([ESC, Buffer.from('a\x00')]));
}

module.exports = {
  parseHtmlToEscpos,
  sanitizeText,
  encodeCp857
};
