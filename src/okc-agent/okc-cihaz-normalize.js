'use strict';

/** Panel `okc_entegrasyon_json` / kuyruk `job.cihaz` → düz cihaz kaydı. */

const SKIP_OKC_CIHAZ_KEYS = new Set([
  'cihaz',
  'pavo_adisyon_sales',
  'pavo_adisyon_advance_sales',
  'pavo_yedek',
  'fiscal_sections_json',
  'admin_not',
  'access_token',
  'refresh_token',
  'access_token_expires_at',
]);

const OKC_CIHAZ_ALIASES = {
  application_resource: 'x_application_resource',
  api_mode: 'api_ortam',
  sepet_modu: 'basket_mode',
  baglanti_tipi: 'connection_type',
};

function coerceObject(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return null;
    try {
      const parsed = JSON.parse(s);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_) {
      return null;
    }
  }
  return typeof raw === 'object' ? raw : null;
}

function unwrapCihaz(raw) {
  const obj = coerceObject(raw);
  if (!obj) return {};
  if (obj.cihaz && typeof obj.cihaz === 'object' && !Array.isArray(obj.cihaz)) {
    const nested = coerceObject(obj.cihaz) || obj.cihaz;
    return { marka: obj.marka, ...nested };
  }
  return { ...obj };
}

function flattenOkcCihaz(raw, opts = {}) {
  const src = unwrapCihaz(raw);
  const out = {};
  for (const [k, v] of Object.entries(src)) {
    if (SKIP_OKC_CIHAZ_KEYS.has(k)) continue;
    if (v === undefined || v === null) continue;
    if (typeof v === 'object') continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    const key = OKC_CIHAZ_ALIASES[k] || k;
    out[key] = v;
  }
  if (out.api_base_url && !out.cloud_api_base) out.cloud_api_base = out.api_base_url;
  if (out.x_application_resource && !out.cloud_app_resource) {
    out.cloud_app_resource = out.x_application_resource;
  }
  if (opts.promote === false) return out;
  return maybePromoteTokenCloud(out);
}

function extractOkcCihazFromSync(data) {
  if (!data || typeof data !== 'object') return null;
  const config = data.config && typeof data.config === 'object' ? data.config : {};
  const candidates = [
    data.okc_cihaz,
    data.okc_entegrasyon,
    data.okc_entegrasyon_json,
    data.okc,
    config.okc_cihaz,
    config.okc_entegrasyon,
    config.okc,
  ];
  for (const c of candidates) {
    const obj = coerceObject(c);
    if (!obj) continue;
    if (obj.cihaz || obj.connection_type || obj.baglanti_tipi || obj.client_id || obj.terminal_id || obj.marka) {
      return obj;
    }
  }
  return null;
}

function connectionTypeKey(cihaz) {
  return String((cihaz && (cihaz.connection_type || cihaz.baglanti_tipi)) || '')
    .toUpperCase()
    .replace(/[- ]/g, '_');
}

function isBekoCloudCihaz(cihaz) {
  const ct = connectionTypeKey(cihaz);
  if (!ct) return false;
  if (ct.includes('UNICLOUD') || ct.includes('UNI_CLOUD')) return false;
  return (
    ct === 'CLOUD' ||
    ct.includes('TOKEN_CLOUD') ||
    ct.includes('TOKEN_API') ||
    ct.includes('KABLOSUZ') ||
    (ct.includes('CLOUD') && !ct.includes('UNICLOUD'))
  );
}

/** client-id + (Token API veya AV/AT terminal) → Cloud zorunlu, WIRE etiketine bakma. */
function hasTokenCloudCredentials(cihaz) {
  if (!cihaz || typeof cihaz !== 'object') return false;
  const marka = String(cihaz.marka || '').toLowerCase();
  if (marka && marka !== 'beko') return false;
  const id = String(cihaz.client_id || cihaz.cloud_client_id || '').trim();
  if (!id) return false;
  const api = String(cihaz.cloud_api_base || cihaz.api_base_url || '').toLowerCase();
  const term = String(cihaz.terminal_id || '').toUpperCase();
  return /tokeninc\.com|devtokeninc\.com/.test(api) || /^A[VT]/.test(term);
}

function isExplicitWireType(cihaz) {
  const ct = connectionTypeKey(cihaz);
  if (!ct) return false;
  // KABLOSUZ = cloud; KABLOLU / WIRE / HUB = kablolu
  if (ct.includes('KABLOSUZ')) return false;
  return (
    ct === 'WIRE' ||
    ct === 'WIRED' ||
    ct.includes('WIRE') ||
    ct.includes('USB') ||
    ct.includes('HUB') ||
    ct.includes('KABLOLU') ||
    ct.includes('KABLO')
  );
}

/**
 * Panel form Cloud doldurup connection_type'ı WIRE bırakabiliyor.
 * Token client-id + Token API kökü varsa Cloud kabul et —
 * AMA kullanıcı açıkça Kablolu/WIRE seçtiyse asla Cloud'a çevirme.
 */
function maybePromoteTokenCloud(cihaz) {
  const out = cihaz && typeof cihaz === 'object' ? cihaz : {};
  const marka = String(out.marka || '').toLowerCase();
  if (marka && marka !== 'beko') return out;
  if (isBekoCloudCihaz(out)) return out;
  // Açık WIRE seçimi Cloud kimliklerinden daha güçlü
  if (isExplicitWireType(out)) return out;
  if (hasTokenCloudCredentials(out)) {
    out.connection_type = 'TOKEN_CLOUD';
  }
  return out;
}

function mergeOkcCihazLocalRemote(local, remoteRaw) {
  const localC = local && typeof local === 'object' ? { ...local } : {};
  // promote:false — remote tipini koru (Wire seçimi Cloud kimlikleriyle TOKEN_CLOUD olmasın)
  const remote = flattenOkcCihaz(remoteRaw, { promote: false });
  const out = { ...localC };
  Object.keys(remote).forEach((k) => {
    if (k === 'connection_type' || k === 'baglanti_tipi') return;
    out[k] = remote[k];
  });
  // Bu PC'de kaydedilen kablolu/kablosuz, panel WIRE iskeletini ezmesin
  if (isBekoCloudCihaz(localC) || (isExplicitWireType(localC) && !isStrippedBekoWireSnapshot(localC))) {
    out.connection_type = localC.connection_type || localC.baglanti_tipi;
  } else if (isExplicitWireType(remote) && !isStrippedBekoWireSnapshot(remote)) {
    out.connection_type = remote.connection_type || remote.baglanti_tipi || 'WIRE';
  } else {
    const remoteCloud = isBekoCloudCihaz(remote) || hasTokenCloudCredentials(remote);
    const localCloud = isBekoCloudCihaz(localC) || hasTokenCloudCredentials(localC);
    if (localCloud && !remoteCloud) {
      out.connection_type = localC.connection_type || 'TOKEN_CLOUD';
    } else if (remoteCloud || isBekoCloudCihaz(remote)) {
      out.connection_type = remote.connection_type || 'TOKEN_CLOUD';
    } else if (localC.connection_type) {
      out.connection_type = localC.connection_type;
    } else if (remote.connection_type) {
      out.connection_type = remote.connection_type;
    }
  }
  return maybePromoteTokenCloud(out);
}

function scoreCihaz(cihaz) {
  if (!cihaz || typeof cihaz !== 'object') return 0;
  let n = 0;
  [
    'client_id',
    'client_secret',
    'cloud_client_id',
    'terminal_id',
    'branch_id',
    'merchant_id',
    'api_base_url',
    'cloud_api_base',
    'pavo_ip',
    'serial_no',
    'connection_type',
    'basket_mode',
    'bridge_url',
    'x_application_resource',
  ].forEach((k) => {
    if (cihaz[k] != null && String(cihaz[k]).trim() !== '') n += 1;
  });
  return n;
}

function isStrippedBekoWireSnapshot(cihaz) {
  if (!cihaz || typeof cihaz !== 'object') return false;
  if (!isExplicitWireType(cihaz)) return false;
  const id = String(cihaz.client_id || cihaz.cloud_client_id || '').trim();
  return !id;
}

/**
 * Panel/DB kaydı birincil. Kuyruk ve yaml yalnızca boş alan doldurur.
 * PHP desktop_sync bazen client_id olmadan WIRE iskeleti döner — bunu tip olarak kullanma.
 * Cloud kimlikleri varsa connection_type her zaman TOKEN_CLOUD.
 */
function mergeLivePreferred(live, job, yaml) {
  const L = flattenOkcCihaz(live || {});
  const J = flattenOkcCihaz(job || {});
  const Y = flattenOkcCihaz(yaml || {});
  const liveScore = scoreCihaz(L);
  const jobScore = scoreCihaz(J);
  const yamlScore = scoreCihaz(Y);
  const liveStripped = isStrippedBekoWireSnapshot(L);
  const anyCloud =
    isBekoCloudCihaz(L) ||
    isBekoCloudCihaz(J) ||
    isBekoCloudCihaz(Y) ||
    hasTokenCloudCredentials(L) ||
    hasTokenCloudCredentials(J) ||
    hasTokenCloudCredentials(Y);

  let merged;
  if (liveScore >= 4 && !liveStripped && !isStrippedBekoWireSnapshot(L)) {
    merged = { ...Y, ...J, ...L };
  } else {
    merged = { ...Y, ...J };
    Object.keys(L).forEach((k) => {
      if (k === 'connection_type' || k === 'baglanti_tipi') return;
      if (L[k] != null && String(L[k]).trim() !== '') merged[k] = L[k];
    });
  }

  // Kullanıcının yaml'deki son seçimi (kablosuz/kablolu) panel WIRE'ını ezmesin
  if (isBekoCloudCihaz(Y) || (isExplicitWireType(Y) && !isStrippedBekoWireSnapshot(Y))) {
    merged.connection_type = Y.connection_type || Y.baglanti_tipi;
  } else if (isBekoCloudCihaz(J) || (isExplicitWireType(J) && !isStrippedBekoWireSnapshot(J))) {
    merged.connection_type = J.connection_type || J.baglanti_tipi;
  } else if (isExplicitWireType(L) && !liveStripped) {
    merged.connection_type = L.connection_type || L.baglanti_tipi || 'WIRE';
  } else if (anyCloud || hasTokenCloudCredentials(merged)) {
    merged.connection_type = 'TOKEN_CLOUD';
  } else if (yamlScore > jobScore && Y.connection_type) {
    merged.connection_type = Y.connection_type;
  } else if (J.connection_type && !isStrippedBekoWireSnapshot(J)) {
    merged.connection_type = J.connection_type;
  } else if (Y.connection_type) {
    merged.connection_type = Y.connection_type;
  } else if (L.connection_type && !liveStripped) {
    merged.connection_type = L.connection_type;
  }
  return maybePromoteTokenCloud(merged);
}

module.exports = {
  SKIP_OKC_CIHAZ_KEYS,
  flattenOkcCihaz,
  extractOkcCihazFromSync,
  isBekoCloudCihaz,
  hasTokenCloudCredentials,
  isExplicitWireType,
  maybePromoteTokenCloud,
  mergeOkcCihazLocalRemote,
  mergeLivePreferred,
  scoreCihaz,
  isStrippedBekoWireSnapshot,
  coerceObject,
};

