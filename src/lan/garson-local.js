'use strict';

const crypto = require('crypto');

function asInt(v, def = 0) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : def;
}

function asNum(v, def = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

function parseKalemler(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const p = JSON.parse(raw);
      return Array.isArray(p) ? p : [];
    } catch (_) {
      return [];
    }
  }
  return [];
}

function masaIdOf(row) {
  return asInt(row && (row.id || row.masa_id));
}

function transferMasaOccupancy(masalar, fromId, toId) {
  if (!Array.isArray(masalar) || fromId <= 0 || toId <= 0) return masalar;
  const from = masalar.find((m) => masaIdOf(m) === fromId);
  if (!from) return masalar;
  const adet = asInt(from.adisyon_adet);
  const tutar = asNum(from.masa_toplam);
  if (adet <= 0 && tutar <= 0.009) return masalar;
  return masalar.map((m) => {
    const id = masaIdOf(m);
    if (id === fromId) {
      return Object.assign({}, m, {
        adisyon_adet: 0,
        masa_toplam: 0,
        durum: m.durum === 'dolu' ? 'bos' : m.durum,
      });
    }
    if (id === toId) {
      const nextAdet = asInt(m.adisyon_adet) + adet;
      const nextTutar = asNum(m.masa_toplam) + tutar;
      return Object.assign({}, m, {
        adisyon_adet: nextAdet,
        masa_toplam: Math.round(nextTutar * 100) / 100,
        durum: nextAdet > 0 || nextTutar > 0.009 ? 'dolu' : m.durum,
      });
    }
    return m;
  });
}

function bumpMasaTotals(masalar, masaId, adetDelta, tutarDelta) {
  if (!Array.isArray(masalar) || masaId <= 0) return masalar;
  return masalar.map((m) => {
    if (masaIdOf(m) !== masaId) return m;
    const adet = Math.max(0, asInt(m.adisyon_adet) + adetDelta);
    const tutar = Math.max(0, asNum(m.masa_toplam) + tutarDelta);
    return Object.assign({}, m, {
      adisyon_adet: adet,
      masa_toplam: Math.round(tutar * 100) / 100,
      durum: adet > 0 ? m.durum || 'dolu' : m.durum === 'dolu' ? 'bos' : m.durum,
    });
  });
}

function kalemAd(k) {
  return String((k && (k.ad || k.urun_adi || k.nargile_adi || k.normal_ad)) || 'Ürün');
}

function kalemRowsFromDraft(masaId, kalemler) {
  const now = Date.now();
  return kalemler
    .map((k, i) => {
      const adet = asNum(k && k.adet, 1) || 1;
      const fiyat = asNum(k && k.fiyat);
      const urunId = asInt(k && (k.urun_id || k.nargile_id || k.id));
      return {
        id: -(now + i),
        masa_id: masaId,
        adet,
        net_adet: adet,
        fiyat,
        urun_adi: kalemAd(k),
        urun_id: urunId,
        kalem_notu: String((k && (k.not || k.kalem_notu)) || ''),
        not: String((k && (k.not || k.kalem_notu)) || ''),
        durum: 'hazirlaniyor',
        mutfak_durum: 'bekliyor',
        _lan_local: true,
      };
    })
    .filter((k) => k.adet > 0);
}

function siparisIslem(op) {
  return String(op.siparis_islem || op.cek_islem || op.islem_detay || '').trim();
}

function topIslem(op) {
  return String(op.islem || '').trim().toLowerCase();
}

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

/**
 * LAN hub üzerinde anında uygula; bulut senkronu arka planda.
 * @returns {{ response: object, relay: object|null, broadcast: object|null, masa_id?: number }}
 */
function applyGarsonLocal(store, op, nextRev) {
  const body = op && typeof op === 'object' ? op : {};
  const kind = topIslem(body);
  const boot = store && typeof store.getOfflineBootstrap === 'function' ? store.getOfflineBootstrap() : null;
  const rev = typeof nextRev === 'function' ? nextRev() : Date.now();

  if (kind === 'live_rev' || kind === 'rev') {
    return {
      response: { status: 'ok', durum: 'tamam', rev, source: 'lan' },
      relay: null,
      broadcast: null,
    };
  }

  if (kind === 'bootstrap') {
    if (!boot) {
      return {
        response: { status: 'error', durum: 'hata', mesaj: 'LAN önbelleği yok. Kasada paneli bir kez açın.' },
        relay: null,
        broadcast: null,
      };
    }
    return {
      response: { status: 'ok', durum: 'tamam', bootstrap: boot, source: 'lan', rev },
      relay: null,
      broadcast: null,
    };
  }

  if (!boot) {
    const relay = buildRelay(body) || listeleRelay(body);
    const sub = siparisIslem(body);
    return {
      response: {
        status: 'ok',
        durum: 'tamam',
        queued: true,
        source: 'lan',
        mesaj: 'Kasa kuyruğuna alındı',
        ...(sub === 'listele' ? { kalemler: [] } : {}),
      },
      relay,
      broadcast: sub === 'listele' ? null : { type: 'siparis', source: 'lan_garson', changed: true },
    };
  }

  const clone = JSON.parse(JSON.stringify(boot));
  if (clone.ok !== true) clone.ok = true;
  if (!Array.isArray(clone.masalar)) clone.masalar = [];
  if (!Array.isArray(clone.siparisler_masa)) clone.siparisler_masa = [];
  if (!Array.isArray(clone.bekleyen_musteri_siparisler)) clone.bekleyen_musteri_siparisler = [];

  if (kind === 'siparis' || kind === 'adisyon') {
    const sub = siparisIslem(body) || (kind === 'adisyon' ? 'listele' : '');
    const masaId = asInt(body.masa_id);

    if (sub === 'listele') {
      const kalemler = clone.siparisler_masa.filter(
        (k) => asInt(k.masa_id) === masaId && String(k.durum || '') !== 'odendi' && asNum(k.adet) > 0
      );
      return {
        response: { status: 'ok', durum: 'tamam', kalemler, source: 'lan', rev },
        relay: kalemler.length ? null : listeleRelay(body),
        broadcast: null,
        masa_id: masaId,
      };
    }

    if (sub === 'mutfak_tahta') {
      const by = {};
      let acik = 0;
      for (const k of clone.siparisler_masa) {
        const durum = String(k.durum || '').toLowerCase();
        if (durum === 'odendi' || durum.indexOf('iptal') >= 0) continue;
        if (asNum(k.adet) <= 0) continue;
        const mid = asInt(k.masa_id);
        if (mid <= 0) continue;
        const md = String(k.mutfak_durum || 'bekliyor').toLowerCase() || 'bekliyor';
        if (md !== 'gonderildi') acik += 1;
        if (!by[mid]) {
          const masa = (clone.masalar || []).find((m) => masaIdOf(m) === mid) || {};
          by[mid] = {
            masa_id: mid,
            masa_adi: masa.masa_adi || masa.ad || ('Masa ' + mid),
            kat_adi: masa.kat_adi || '',
            kalemler: [],
          };
        }
        by[mid].kalemler.push(k);
      }
      return {
        response: {
          status: 'ok',
          durum: 'tamam',
          ok: true,
          masalar: Object.keys(by).map((id) => by[id]),
          acik_kalem: acik,
          source: 'lan',
          rev,
        },
        relay: null,
        broadcast: null,
      };
    }

    if (sub === 'taslak_gonder' || sub === 'hizli_toplu_ekle' || sub === 'ekle') {
      const rows = kalemRowsFromDraft(masaId, parseKalemler(body.kalemler));
      if (sub === 'ekle' && !rows.length) {
        rows.push(
          ...kalemRowsFromDraft(masaId, [
            {
              urun_id: body.urun_id,
              adet: body.adet || 1,
              fiyat: body.fiyat,
              ad: body.urun_adi,
            },
          ])
        );
      }
      clone.siparisler_masa = clone.siparisler_masa.concat(rows);
      const adetSum = rows.reduce((s, k) => s + asNum(k.adet), 0);
      const tutarSum = rows.reduce((s, k) => s + asNum(k.fiyat) * asNum(k.adet), 0);
      clone.masalar = bumpMasaTotals(clone.masalar, masaId, adetSum, tutarSum);
      clone.panel_live_rev = rev;
      persist(store, clone);
      const masaKalemler = clone.siparisler_masa.filter(
        (k) => asInt(k.masa_id) === masaId && String(k.durum || '') !== 'odendi' && asNum(k.adet) > 0
      );
      return {
        response: {
          status: 'ok',
          durum: 'tamam',
          eklenen_adet: rows.length,
          kalemler: masaKalemler,
          source: 'lan',
          rev,
        },
        relay: buildRelay(body),
        broadcast: { type: 'siparis', source: 'lan_garson', masa_id: masaId, changed: true, rev },
        masa_id: masaId,
      };
    }

    if (sub === 'kalem_notu_kaydet') {
      const siparisId = asInt(body.siparis_id);
      const notTxt = String(body.not || body.kalem_notu || '');
      clone.siparisler_masa = clone.siparisler_masa.map((k) => {
        if (asInt(k.id) !== siparisId) return k;
        return Object.assign({}, k, { kalem_notu: notTxt, not: notTxt });
      });
      clone.panel_live_rev = rev;
      persist(store, clone);
      return {
        response: { status: 'ok', durum: 'tamam', source: 'lan', rev },
        relay: buildRelay(body),
        broadcast: { type: 'siparis', source: 'lan_garson', masa_id: masaId, changed: true, rev },
        masa_id: masaId,
      };
    }

    if (sub === 'mutfak_durum') {
      const siparisId = asInt(body.siparis_id || body.id);
      const md = String(body.mutfak_durum || body.durum || '').toLowerCase();
      const izinli = { bekliyor: 1, hazirlaniyor: 1, gonderildi: 1 };
      if (!siparisId || !izinli[md]) {
        return {
          response: { status: 'error', durum: 'hata', mesaj: 'Siparis veya durum gecersiz' },
          relay: null,
          broadcast: null,
        };
      }
      let hitMasa = masaId;
      clone.siparisler_masa = clone.siparisler_masa.map((k) => {
        if (asInt(k.id) !== siparisId) return k;
        hitMasa = asInt(k.masa_id) || masaId;
        return Object.assign({}, k, {
          mutfak_durum: md,
          mutfak_personel_isim: String(body.personel_isim || k.mutfak_personel_isim || ''),
        });
      });
      clone.panel_live_rev = rev;
      persist(store, clone);
      return {
        response: { status: 'ok', durum: 'tamam', source: 'lan', rev, guncellenen: 1 },
        relay: buildRelay(body),
        broadcast: { type: 'siparis', source: 'lan_garson', masa_id: hitMasa || undefined, changed: true, rev },
        masa_id: hitMasa,
      };
    }
  }

  if (kind === 'siparis_cek') {
    const sub = siparisIslem(body) || String(body.islem || '');
    const id = asInt(body.id);
    const masaId = asInt(body.masa_id);
    const bekleyen = clone.bekleyen_musteri_siparisler;
    let removed = [];
    if (sub === 'onayla' || sub === 'iptal') {
      removed = bekleyen.filter((x) => asInt(x.id) === id);
      if (!removed.length) {
        return {
          response: {
            status: 'error',
            durum: 'hata',
            mesaj: 'Sipariş bulunamadı veya zaten işlenmiş.',
          },
          relay: null,
          broadcast: null,
        };
      }
      clone.bekleyen_musteri_siparisler = bekleyen.filter((x) => asInt(x.id) !== id);
    } else if (sub === 'onayla_masa' || sub === 'iptal_masa') {
      removed = bekleyen.filter((x) => asInt(x.masa_id) === masaId);
      if (!removed.length) {
        return {
          response: {
            status: 'error',
            durum: 'hata',
            mesaj: 'Bu masada bekleyen sipariş yok.',
          },
          relay: null,
          broadcast: null,
        };
      }
      clone.bekleyen_musteri_siparisler = bekleyen.filter((x) => asInt(x.masa_id) !== masaId);
    }
    if ((sub === 'onayla' || sub === 'onayla_masa') && removed.length) {
      const add = removed.map((x, i) => ({
        id: -(Date.now() + i),
        masa_id: asInt(x.masa_id),
        adet: asNum(x.adet, 1),
        net_adet: asNum(x.adet, 1),
        fiyat: asNum(x.fiyat),
        urun_adi: kalemAd(x),
        urun_id: asInt(x.urun_id),
        durum: 'hazirlaniyor',
        _lan_local: true,
      }));
      clone.siparisler_masa = clone.siparisler_masa.concat(add);
      for (const row of add) {
        clone.masalar = bumpMasaTotals(
          clone.masalar,
          asInt(row.masa_id),
          asNum(row.adet),
          asNum(row.fiyat) * asNum(row.adet)
        );
      }
    }
    clone.panel_live_rev = rev;
    persist(store, clone);
    const mid = masaId || (removed[0] && asInt(removed[0].masa_id)) || 0;
    return {
      response: { status: 'ok', durum: 'ok', source: 'lan', rev },
      relay: buildRelay(body),
      broadcast: { type: 'siparis', source: 'lan_garson', masa_id: mid || undefined, changed: true, rev },
      masa_id: mid,
    };
  }

  if (kind === 'masa_tasi') {
    if (!roleCanHesapAktar(body.rol || body.kullanici_rol)) {
      return {
        response: {
          status: 'error',
          durum: 'hata',
          mesaj: 'Hesap aktarmayı yalnızca kasiyer ve yönetici yapabilir.',
        },
        relay: null,
        broadcast: null,
      };
    }
    const kaynak = asInt(body.kaynak_id);
    const hedef = asInt(body.hedef_id);
    const moving = clone.siparisler_masa.filter((k) => asInt(k.masa_id) === kaynak);
    const rest = clone.siparisler_masa.filter((k) => asInt(k.masa_id) !== kaynak);
    const moved = moving.map((k) => Object.assign({}, k, { masa_id: hedef }));
    clone.siparisler_masa = rest.concat(moved);
    if (moving.length) {
      const adetSum = moving.reduce((s, k) => s + asNum(k.adet || k.net_adet), 0);
      const tutarSum = moving.reduce((s, k) => s + asNum(k.fiyat) * asNum(k.adet || k.net_adet), 0);
      clone.masalar = bumpMasaTotals(clone.masalar, kaynak, -adetSum, -tutarSum);
      clone.masalar = bumpMasaTotals(clone.masalar, hedef, adetSum, tutarSum);
    } else {
      clone.masalar = transferMasaOccupancy(clone.masalar, kaynak, hedef);
    }
    clone.panel_live_rev = rev;
    persist(store, clone);
    const km = (clone.masalar || []).find((m) => masaIdOf(m) === kaynak) || {};
    const hm = (clone.masalar || []).find((m) => masaIdOf(m) === hedef) || {};
    return {
      response: { status: 'ok', durum: 'tamam', source: 'lan', rev },
      relay: buildRelay(body),
      broadcast: {
        type: 'masa_guncelle',
        source: 'lan_garson',
        changed: true,
        rev,
        masa_id: hedef,
        kaynak_id: kaynak,
        hedef_id: hedef,
        kaynak_adisyon_adet: asInt(km.adisyon_adet),
        hedef_adisyon_adet: asInt(hm.adisyon_adet),
        kaynak_masa_toplam: asNum(km.masa_toplam),
        hedef_masa_toplam: asNum(hm.masa_toplam),
      },
    };
  }

  return {
    response: { status: 'error', durum: 'hata', mesaj: 'bilinmeyen_islem' },
    relay: null,
    broadcast: null,
  };
}

function persist(store, boot) {
  try {
    store.putOfflineBootstrap(boot);
  } catch (e) {
    console.error('[GaziMenu LAN] bootstrap yazilamadi:', e && e.message ? e.message : e);
  }
}

function listeleRelay(op) {
  const masaId = asInt(op && op.masa_id);
  if (masaId <= 0) return null;
  const sub = siparisIslem(op);
  if (sub !== 'listele' && topIslem(op) !== 'adisyon') return null;
  return {
    path: '/islem/siparis-islem.php',
    fields: { islem: 'listele', masa_id: masaId },
  };
}

function patchMasaKalemler(store, masaId, kalemler) {
  const id = asInt(masaId);
  if (!store || id <= 0 || !Array.isArray(kalemler)) return;
  const boot = store.getOfflineBootstrap();
  if (!boot) return;
  const clone = JSON.parse(JSON.stringify(boot));
  clone.ok = true;
  if (!Array.isArray(clone.siparisler_masa)) clone.siparisler_masa = [];
  const others = clone.siparisler_masa.filter((k) => asInt(k.masa_id) !== id);
  const rows = kalemler.map((k) => Object.assign({}, k, { masa_id: id }));
  clone.siparisler_masa = others.concat(rows);
  const adetSum = rows.reduce((s, k) => {
    if (k.iade || String(k.durum || '') === 'odendi') return s;
    if (String(k.ekstra_tip || 'normal') !== 'normal') return s;
    return s + asNum(k.net_adet != null && k.net_adet !== '' ? k.net_adet : k.adet);
  }, 0);
  const tutarSum = rows.reduce((s, k) => {
    if (k.iade || String(k.durum || '') === 'odendi') return s;
    if (String(k.ekstra_tip || 'normal') !== 'normal') return s;
    const adet = asNum(k.net_adet != null && k.net_adet !== '' ? k.net_adet : k.adet);
    const ind = asNum(k.indirim_tutar);
    return s + Math.max(0, asNum(k.fiyat) * adet - ind);
  }, 0);
  clone.masalar = (clone.masalar || []).map((m) => {
    if (masaIdOf(m) !== id) return m;
    return Object.assign({}, m, {
      adisyon_adet: Math.round(adetSum),
      masa_toplam: Math.round(tutarSum * 100) / 100,
      durum: adetSum > 0 ? m.durum || 'dolu' : m.durum,
    });
  });
  persist(store, clone);
}

function buildRelay(op) {
  const kind = topIslem(op);
  const given = String(op.client_operation_id || '').trim();
  if (!given) {
    console.error('[GaziMenu LAN] client_operation_id yok; yeni uretildi', {
      islem: topIslem(op),
      siparis_islem: siparisIslem(op),
      masa_id: op && op.masa_id,
    });
  }
  const id = given || crypto.randomUUID();
  if (kind === 'siparis') {
    const sub = siparisIslem(op);
    if (!sub || sub === 'listele') return null;
    const fields = Object.assign({}, op);
    delete fields.islem;
    delete fields.siparis_islem;
    fields.islem = sub;
    fields.client_operation_id = id;
    fields.yerel_yazdir = fields.yerel_yazdir == null ? 1 : fields.yerel_yazdir;
    // yerel_basildi yalnız gerçekten basıldıysa; yoksa PHP kuyruğu atlanır ve fiş geç/ hiç düşmez
    fields.lan_relay = 1;
    if (fields.kalemler && typeof fields.kalemler !== 'string') {
      fields.kalemler = JSON.stringify(fields.kalemler);
    }
    return { path: '/islem/siparis-islem.php', fields };
  }
  if (kind === 'siparis_cek') {
    const sub = siparisIslem(op) || String(op.islem || '');
    const fields = Object.assign({}, op);
    delete fields.siparis_islem;
    delete fields.cek_islem;
    fields.islem = sub;
    fields.client_operation_id = id;
    return { path: '/islem/siparis-cek.php', fields };
  }
  if (kind === 'masa_tasi') {
    return {
      path: '/islem/masa-islem.php',
      fields: {
        islem: 'masa_tasi',
        kaynak_id: op.kaynak_id,
        hedef_id: op.hedef_id,
        client_operation_id: id,
      },
    };
  }
  return null;
}

module.exports = {
  applyGarsonLocal,
  parseKalemler,
  patchMasaKalemler,
};
