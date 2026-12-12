'use strict';

const crypto = require('crypto');

let bcryptCompare = null;
try {
  const bcrypt = require('bcryptjs');
  bcryptCompare = (plain, hash) => {
    const h = String(hash || '');
    const n = h.startsWith('$2y$') ? '$2a$' + h.slice(4) : h;
    return bcrypt.compareSync(String(plain || ''), n);
  };
} catch (_) {
  bcryptCompare = null;
}

function timingSafeEqualStr(a, b) {
  const ha = crypto.createHash('sha256').update(String(a ?? ''), 'utf8').digest();
  const hb = crypto.createHash('sha256').update(String(b ?? ''), 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

function isBcryptHash(stored) {
  return /^\$2[abyxy]\$\d{2}\$/.test(String(stored || ''));
}

function isMd5Hex(stored) {
  return /^[a-f0-9]{32}$/i.test(String(stored || ''));
}

/**
 * Panel `kullanicilar.sifre` (bcrypt / düz metin / eski md5) veya kasa yaml.
 */
function verifyStoredPassword(plain, stored) {
  const password = String(plain || '');
  const hash = String(stored || '');
  if (!password || !hash) return false;
  if (isBcryptHash(hash)) {
    if (!bcryptCompare) return false;
    try {
      return bcryptCompare(password, hash);
    } catch (_) {
      return false;
    }
  }
  if (isMd5Hex(hash)) {
    const got = crypto.createHash('md5').update(password, 'utf8').digest('hex');
    return timingSafeEqualStr(got.toLowerCase(), hash.toLowerCase());
  }
  return timingSafeEqualStr(password, hash);
}

module.exports = {
  timingSafeEqualStr,
  verifyStoredPassword,
  isBcryptHash,
};
