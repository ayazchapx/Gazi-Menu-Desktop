'use strict';

function asInt(v, def = 0) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : def;
}

function asNum(v, def = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

function isPlaceholderPrinterName(name) {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  if (!n) return true;
  return (
    n === 'yerel yazici' ||
    n === 'yerel yazıcı' ||
    n === 'mutfak yazicisi' ||
    n === 'mutfak yazıcısı' ||
    n === 'yazici' ||
    n === 'yazıcı'
  );
}

function pickName(...cands) {
  for (const c of cands) {
    const v = String(c || '').trim();
    if (v && !isPlaceholderPrinterName(v)) return v;
  }
  return '';
}

function listYazicilar(boot) {
  if (Array.isArray(boot && boot.mutfak_yazicilar) && boot.mutfak_yazicilar.length) {
    return boot.mutfak_yazicilar;
  }
  if (Array.isArray(boot && boot.yazicilar) && boot.yazicilar.length) {
    return boot.yazicilar;
  }
  return [];
}

function mapIds(raw) {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr.map((x) => asInt(x)).filter((x) => x > 0);
}

function urunOf(boot, urunId) {
  const id = asInt(urunId);
  if (id <= 0 || !boot || !Array.isArray(boot.urunler)) return null;
  return boot.urunler.find((u) => asInt(u && (u.id || u.urun_id)) === id) || null;
}

function resolveYaziciIdsForUrun(boot, urunId, kategoriId) {
  const list = listYazicilar(boot);
  const umap = (boot && boot.urun_yazici_map) || {};
  const kmap = (boot && boot.kategori_yazici_map) || {};
  let ids = [];
  const uid = asInt(urunId);
  const kid = asInt(kategoriId);
  if (uid > 0) {
    ids = mapIds(umap[String(uid)] != null ? umap[String(uid)] : umap[uid]);
  }
  if (!ids.length && kid > 0) {
    ids = mapIds(kmap[String(kid)] != null ? kmap[String(kid)] : kmap[kid]);
  }
  if (!ids.length) {
    const aid = asInt(boot && boot.adisyon_yazici_id);
    if (aid > 0) ids = [aid];
    else {
      const auto = list.find((y) => y && y.otomatik_yazdir);
      if (auto && asInt(auto.id) > 0) ids = [asInt(auto.id)];
      else if (list[0] && asInt(list[0].id) > 0) ids = [asInt(list[0].id)];
    }
  }
  const autoOnly = ids.filter((id) => {
    const y = list.find((yy) => asInt(yy && yy.id) === id);
    return !!(y && y.otomatik_yazdir);
  });
  return autoOnly.length ? autoOnly : ids.length ? ids : [0];
}

function yaziciPrefs(boot, yaziciId) {
  const list = listYazicilar(boot);
  const yid = asInt(yaziciId) || asInt(boot && boot.adisyon_yazici_id);
  const pick =
    (yid > 0 && list.find((y) => asInt(y && y.id) === yid)) ||
    list.find((y) => y && y.otomatik_yazdir) ||
    list[0] ||
    {};
  const yaziciAdi = pickName(pick.yazici_adi);
  const win32 = pickName(pick.win32_printer, pick.win32_printer_ad, yaziciAdi);
  const ip = String(pick.yazici_ip || pick.ip_adresi || pick.yazici_ip_adresi || '').trim();
  return {
    yazici_id: asInt(pick.id) || yid,
    yazici_adi: yaziciAdi,
    win32_printer: win32,
    yazici_ip: ip,
    yazici_port: asInt(pick.yazici_port || pick.port, 9100) || 9100,
    paper_chars: asInt(pick.paper_chars, 42) || 42,
  };
}

function formatLocalFisTarih(d) {
  d = d || new Date();
  const pad = (n) => (n < 10 ? '0' : '') + n;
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

function draftVaryasyonMetni(d) {
  if (!d) return '';
  const ozet = String(d.varyasyon_ozet || d.varyasyon || '').trim();
  if (ozet) return ozet;
  const secs = d.varyasyon_secimleri;
  if (!Array.isArray(secs) || !secs.length) return '';
  return secs
    .map((s) =>
      String((s && (s.ad || s.secenek_ad || s.secenek || s.name || s.baslik)) || '').trim()
    )
    .filter(Boolean)
    .join(', ');
}

function kalemUrunId(d) {
  return asInt(d && (d.urun_id || d.nargile_id || d.id));
}

function kalemKategoriId(boot, d) {
  const fromItem = asInt(d && d.kategori_id);
  if (fromItem > 0) return fromItem;
  const u = urunOf(boot, kalemUrunId(d));
  return asInt(u && (u.kategori_id || u.kat_id || u.kategoriId));
}

/**
 * Masaüstü POS ile aynı: taslak kalemlerinden yerel mutfak fiş job'ları.
 */
function buildLocalMutfakJobsFromDraft(boot, draftItems, meta) {
  meta = meta || {};
  boot = boot && typeof boot === 'object' ? boot : {};
  const byY = {};
  (Array.isArray(draftItems) ? draftItems : []).forEach((d) => {
    if (!d) return;
    const tip = d.tip === 'nargile' ? 'nargile' : 'urun';
    const urunId = kalemUrunId(d);
    const kid = kalemKategoriId(boot, d);
    let yids =
      tip === 'urun' ? resolveYaziciIdsForUrun(boot, urunId, kid) : resolveYaziciIdsForUrun(boot, 0, kid);
    if (!yids.length) yids = [0];
    const ad = String(d.ad || d.urun_adi || d.nargile_adi || 'Ürün');
    const adet = asNum(d.adet, 1) || 1;
    if (adet <= 0) return;
    const varOzet = draftVaryasyonMetni(d);
    const notTxt = String(d.not || d.kalem_notu || '').trim();
    const satir = { ad, adet: Math.max(1, Math.round(adet)) };
    if (varOzet) {
      satir.varyasyon_ozet = varOzet;
      satir.varyasyon = varOzet;
    }
    if (notTxt) satir.opsiyonlar = notTxt;
    yids.forEach((yid) => {
      const key = String(asInt(yid) || 0);
      if (!byY[key]) byY[key] = { yazici_id: asInt(yid) || 0, satirlar: [] };
      byY[key].satirlar.push(satir);
    });
  });

  const tarih = meta.tarih || formatLocalFisTarih();
  const jobs = [];
  Object.keys(byY).forEach((key) => {
    const g = byY[key];
    if (!g.satirlar.length) return;
    const prefs = yaziciPrefs(boot, g.yazici_id);
    const job = {
      yazici_id: prefs.yazici_id || g.yazici_id,
      yazici_adi: prefs.yazici_adi,
      win32_printer: prefs.win32_printer,
      yazici_ip: prefs.yazici_ip,
      yazici_port: prefs.yazici_port,
      paper_chars: prefs.paper_chars,
      prefer_visual: true,
      use_raster: true,
      native_sablon: true,
      print_job: {
        v: 1,
        kind: 'masa_adisyon',
        payload: {
          v: 3,
          tip: 'mutfak',
          gizle_fiyat: 1,
          isletme: meta.isletme || boot.isletme_adi || boot.isletme || '',
          masa: meta.masa || '',
          tarih,
          garson: String(meta.garson || meta.personel_isim || meta.personel_ad || '').trim(),
          personel_isim: String(meta.personel_isim || meta.garson || meta.personel_ad || '').trim(),
          satirlar: g.satirlar,
        },
      },
    };
    if (job.print_job.payload.satirlar.length) jobs.push(job);
  });
  return jobs;
}

function jobsToQueueRows(jobs) {
  return (Array.isArray(jobs) ? jobs : []).map((job) => ({
    source: 'lan_garson_local',
    prefer_visual: true,
    use_raster: true,
    native_sablon: true,
    print_job: job.print_job || null,
    metin: job.metin || '',
    escpos_b64: job.escpos_b64 || '',
    html: job.html || '',
    yazici_adi: job.yazici_adi || '',
    yazici_ip: job.yazici_ip || '',
    yazici_port: job.yazici_port || 9100,
    win32_printer: job.win32_printer || job.yazici_adi || '',
    paper_chars: job.paper_chars || 42,
    cloud_ack: false,
  }));
}

module.exports = {
  buildLocalMutfakJobsFromDraft,
  jobsToQueueRows,
};
