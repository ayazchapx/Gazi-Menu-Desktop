'use strict';

const os = require('os');

/**
 * Mağaza PC'nin LAN IPv4 adresini seçer (Wi‑Fi / Ethernet).
 * Loopback, link-local (169.254), docker/vEthernet mümkün olduğunca elenir.
 */
function listLanCandidates() {
  const ifaces = os.networkInterfaces();
  const out = [];
  for (const [name, list] of Object.entries(ifaces || {})) {
    if (!Array.isArray(list)) continue;
    const lower = String(name).toLowerCase();
    const skipName =
      /docker|vethernet|vmware|virtualbox|hyper-v|wsl|loopback|bluetooth|teredo|isatap/i.test(lower);
    for (const row of list) {
      if (!row || row.family !== 'IPv4' && row.family !== 4) continue;
      if (row.internal) continue;
      const ip = String(row.address || '').trim();
      if (!ip || ip.startsWith('127.') || ip.startsWith('169.254.')) continue;
      const score =
        (skipName ? 0 : 100) +
        (/wi-?fi|wlan|wireless|ethernet|eth|en0|en1|lan/i.test(lower) ? 20 : 0) +
        (ip.startsWith('192.168.') ? 10 : ip.startsWith('10.') ? 8 : ip.startsWith('172.') ? 5 : 0);
      out.push({ name, ip, score });
    }
  }
  out.sort((a, b) => b.score - a.score || a.ip.localeCompare(b.ip));
  return out;
}

function detectLanIp(preferred = '') {
  const pref = String(preferred || '').trim();
  const candidates = listLanCandidates();
  if (pref && pref !== '0.0.0.0' && !pref.startsWith('127.')) {
    if (candidates.some((c) => c.ip === pref)) return pref;
    // Ayarlarda elle girilmiş geçerli private IP — arayüzde yoksa da kullan
    if (isPrivateLanIp(pref)) return pref;
  }
  return candidates[0]?.ip || '';
}

function isPrivateLanIp(ip) {
  const s = String(ip || '').trim();
  if (!s) return false;
  if (s.startsWith('10.')) return true;
  if (s.startsWith('192.168.')) return true;
  const m = /^172\.(\d+)\./.exec(s);
  if (m) {
    const n = parseInt(m[1], 10);
    return n >= 16 && n <= 31;
  }
  return false;
}

module.exports = {
  listLanCandidates,
  detectLanIp,
  isPrivateLanIp,
};
