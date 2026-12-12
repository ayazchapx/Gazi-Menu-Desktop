'use strict';

const { timingSafeEqualStr, verifyStoredPassword } = require('./password-verify');

const DEFAULT_STAFF_CACHE_MAX_AGE_HOURS = 48;

function staffCacheMaxAgeMs(cfg) {
  const raw =
    cfg &&
    (cfg.staff_cache_max_age_hours ||
      (cfg.lan && cfg.lan.staff_cache_max_age_hours));
  const hours = Number(raw);
  const n = Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_STAFF_CACHE_MAX_AGE_HOURS;
  return Math.min(n, 168) * 3600 * 1000;
}

function isStaffCacheExpired(cache, cfg, nowMs) {
  if (!cache || typeof cache !== 'object') return true;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const expRaw = cache.expires_at_iso || cache.expires_at;
  if (expRaw != null && expRaw !== '') {
    const expMs =
      typeof expRaw === 'number'
        ? (expRaw < 1e12 ? expRaw * 1000 : expRaw)
        : Date.parse(String(expRaw));
    if (Number.isFinite(expMs) && now > expMs) return true;
  }
  if (!cache.saved_at) return false;
  const saved = Date.parse(String(cache.saved_at));
  if (!Number.isFinite(saved)) return false;
  return now - saved > staffCacheMaxAgeMs(cfg);
}

function foldLogin(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i');
}

function findStaffUser(cache, login) {
  const want = foldLogin(login);
  if (!want || !cache || !Array.isArray(cache.users)) return null;
  for (const row of cache.users) {
    if (!row || typeof row !== 'object') continue;
    const names = [row.kullanici_adi, row.email];
    if (names.some((n) => foldLogin(n) === want)) return row;
  }
  return null;
}

function sessionFromStaff(row, cache, login) {
  const meta = cache && typeof cache === 'object' ? cache : {};
  const adSoyad = String(
    (row && (row.ad_soyad || row.kullanici_adi)) || login || ''
  ).trim();
  return {
    kullanici_id: Number((row && (row.id || row.kullanici_id)) || 0),
    kullanici_adi: String((row && row.kullanici_adi) || login || ''),
    ad_soyad: adSoyad,
    rol: String((row && row.rol) || 'kasiyer'),
    bigel_erisim: String((row && row.bigel_erisim) || ''),
    isletme_id: Number((row && row.isletme_id) || meta.isletme_id || 0),
    isletme_adi: String((row && row.isletme_adi) || meta.isletme_adi || ''),
    vkm_granted: Number((row && row.vkm_granted) || meta.vkm_granted || 0),
    vkm_enabled: Number((row && row.vkm_enabled) || meta.vkm_enabled || 0),
  };
}

/**
 * Eşleşmiş cihaz: personel cache (panel hash) veya config.yaml panel_login.
 */
function loginStaff({ store, cfg, kullaniciAdi, sifre }) {
  const login = String(kullaniciAdi || '').trim();
  const password = String(sifre || '');
  if (!login || !password) {
    return { ok: false, error: 'eksik', mesaj: 'Kullanıcı adı ve şifre gerekli' };
  }

  const cache = store && typeof store.getStaffCache === 'function' ? store.getStaffCache() : null;
  const row = findStaffUser(cache, login);

  const yaml = cfg && cfg.panel_login && typeof cfg.panel_login === 'object' ? cfg.panel_login : {};
  const yamlUser = String(yaml.kullanici_adi || '').trim();
  const yamlPass = String(yaml.sifre || '');
  const yamlMatch =
    yamlUser !== '' &&
    yamlPass !== '' &&
    timingSafeEqualStr(foldLogin(login), foldLogin(yamlUser)) &&
    timingSafeEqualStr(password, yamlPass);

  if (row && Number(row.durum) === 0) {
    return { ok: false, error: 'hesap_pasif', mesaj: 'Hesabınız pasif.' };
  }

  const cacheExpired = !!(row && isStaffCacheExpired(cache, cfg));
  const hashOk = !!(row && verifyStoredPassword(password, row.sifre));
  const killSwitch = !!(cfg && (cfg.offline_staff_auth === false || (cfg.lan && cfg.lan.offline_staff_auth === false)));

  let verified = false;
  if (hashOk && !cacheExpired && !killSwitch) verified = true;
  if (yamlMatch) verified = true;

  if (!verified) {
    if (hashOk && cacheExpired && !yamlMatch) {
      return {
        ok: false,
        error: 'cache_expired',
        mesaj:
          'Personel önbelleği süresi doldu. Kasayı internete bağlayıp tekrar deneyin.',
      };
    }
    if (hashOk && killSwitch && !yamlMatch) {
      return {
        ok: false,
        error: 'offline_disabled',
        mesaj: 'Çevrimdışı personel girişi bu kasada kapatılmış.',
      };
    }
    const hasCache = !!(cache && Array.isArray(cache.users) && cache.users.length);
    if (!hasCache && !yamlUser) {
      return {
        ok: false,
        error: 'no_staff_cache',
        mesaj:
          'Bu kasa henüz personel listesini indirmemiş. Kasayı bir kez internete bağlayın.',
      };
    }
    return { ok: false, error: 'invalid_credentials', mesaj: 'Kullanıcı adı veya şifre hatalı' };
  }

  const user = sessionFromStaff(
    row || {
      kullanici_adi: yamlUser || login,
      ad_soyad: yamlUser || login,
      rol: 'kasiyer',
    },
    cache,
    login
  );

  const via = hashOk && !cacheExpired && !killSwitch && verifyStoredPassword(password, row && row.sifre) ? 'cache' : 'yaml';
  return { ok: true, user, via };
}

module.exports = {
  loginStaff,
  findStaffUser,
  foldLogin,
  isStaffCacheExpired,
  staffCacheMaxAgeMs,
  DEFAULT_STAFF_CACHE_MAX_AGE_HOURS,
};
