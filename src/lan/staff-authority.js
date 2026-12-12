'use strict';

function foldRol(rol) {
  return String(rol || '')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

function roleCanHesapAktar(rol) {
  const r = foldRol(rol);
  if (!r) return false;
  if (['admin', 'sahip', 'yonetici', 'mudur', 'kasiyer', 'kasa'].includes(r)) return true;
  return r.indexOf('yonetici') >= 0 || r.indexOf('mudur') >= 0 || r.indexOf('kasiyer') >= 0;
}

function siparisSub(op) {
  return String((op && (op.siparis_islem || op.cek_islem || op.islem_detay)) || '').trim().toLowerCase();
}

function topKind(op) {
  return String((op && op.islem) || '').trim().toLowerCase();
}

const PAYMENT_SUBS = { odeme_al: 1, odeme_geri_al: 1, kapat: 1 };

function staffWriteRequired(kind, sub) {
  if (kind === 'masa_tasi') return true;
  if (kind === 'siparis_cek') return true;
  if (kind === 'siparis' || kind === 'adisyon') {
    if (!sub || sub === 'listele' || sub === 'mutfak_tahta' || sub === 'mutfak_durum') return false;
    return true;
  }
  return false;
}

/** Personel giriş-çıkış modülü kasada kapalıysa LAN siparişi personel bağlamaz. */
function isPersonelMesaiAktifFromStore(store) {
  if (!store) return false;
  if (typeof store.isPersonelMesaiAktif === 'function') {
    try {
      return !!store.isPersonelMesaiAktif();
    } catch (_) {
      return false;
    }
  }
  return false;
}

function hydrateStaff(store, kullaniciId) {
  const id = Number(kullaniciId || 0);
  if (id <= 0 || !store || typeof store.getStaffCache !== 'function') return null;
  const cache = store.getStaffCache();
  const users = cache && Array.isArray(cache.users) ? cache.users : [];
  for (const row of users) {
    if (!row || typeof row !== 'object') continue;
    if (Number(row.id || row.kullanici_id) !== id) continue;
    if (Number(row.durum ?? 1) === 0) return null;
    return {
      kullanici_id: id,
      kullanici_adi: String(row.kullanici_adi || ''),
      ad_soyad: String(row.ad_soyad || row.kullanici_adi || ''),
      rol: String(row.rol || 'garson'),
      bigel_erisim: String(row.bigel_erisim || ''),
    };
  }
  return null;
}

function applyStaffAuthority(op, staff) {
  const next = Object.assign({}, op || {});
  delete next.rol;
  delete next.kullanici_rol;
  if (staff) {
    next.rol = staff.rol;
    next.kullanici_rol = staff.rol;
    if (staff.kullanici_id > 0) {
      next.personel_id = staff.kullanici_id;
      next.personel_isim = staff.ad_soyad || staff.kullanici_adi || '';
    }
  }
  return next;
}

/**
 * Device token kimliği ≠ personel yetkisi.
 * body.rol / kullanici_rol / personel_id authority kaynağı değildir.
 */
function authorizeGarsonOp({ store, op, presented, loopback }) {
  const kind = topKind(op);
  const sub = siparisSub(op);

  if (PAYMENT_SUBS[sub]) {
    return {
      ok: false,
      error: 'odeme_lan_kapali',
      mesaj: 'Ödeme yalnızca kasada yapılır.',
    };
  }

  if (loopback) {
    return {
      ok: true,
      op: applyStaffAuthority(op, { rol: 'kasiyer', kullanici_id: 0, ad_soyad: 'kasa' }),
    };
  }

  let staff = null;
  if (store && typeof store.getBoundStaff === 'function' && presented) {
    const bound = store.getBoundStaff(presented);
    if (bound && Number(bound.kullanici_id) > 0) {
      staff = hydrateStaff(store, bound.kullanici_id);
    }
  }

  if (staffWriteRequired(kind, sub) && !staff) {
    const mesaiOn = isPersonelMesaiAktifFromStore(store);
    if (kind === 'masa_tasi' || mesaiOn) {
      return {
        ok: false,
        error: 'personel_girisi_gerekli',
        mesaj: 'Bu işlem için önce kasa personel girişi yapın.',
      };
    }
  }

  if (kind === 'masa_tasi' && !roleCanHesapAktar(staff && staff.rol)) {
    return {
      ok: false,
      error: 'yetkisiz',
      mesaj: 'Hesap aktarmayı yalnızca kasiyer ve yönetici yapabilir.',
    };
  }

  return { ok: true, op: applyStaffAuthority(op, staff) };
}

module.exports = {
  authorizeGarsonOp,
  roleCanHesapAktar,
  applyStaffAuthority,
  staffWriteRequired,
  hydrateStaff,
  foldRol,
};
