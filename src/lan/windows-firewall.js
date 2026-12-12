'use strict';

const { spawn } = require('child_process');

const RULE_NAME = 'GaziMenu LAN Hub';

function runNetsh(args, timeoutMs = 12000) {
  return new Promise((resolve) => {
    const child = spawn('netsh', args, { windowsHide: true });
    let out = '';
    const t = setTimeout(() => {
      try {
        child.kill();
      } catch (_) {
        /* ignore */
      }
      resolve({ code: -1, out: 'timeout' });
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      out += String(d);
    });
    child.stderr.on('data', (d) => {
      out += String(d);
    });
    child.on('error', (e) => {
      clearTimeout(t);
      resolve({ code: -1, out: String(e && e.message ? e.message : e) });
    });
    child.on('close', (code) => {
      clearTimeout(t);
      resolve({ code: code == null ? -1 : code, out: String(out || '').trim() });
    });
  });
}

/**
 * Inbound TCP yalnız Private (ev/iş) profili. Public/otel kapalı kalır.
 * Yönetici hakkı yoksa sessizce atlanır; NSIS kurulumu kuralı yazar.
 */
async function ensureLanHubFirewallRule({ port, exePath } = {}) {
  if (process.platform !== 'win32') {
    return { ok: true, skipped: true, reason: 'not_win32' };
  }
  const localPort = String(Math.max(1, Math.min(65535, parseInt(port, 10) || 8787)));
  await runNetsh(['advfirewall', 'firewall', 'delete', 'rule', `name=${RULE_NAME}`]);
  const addArgs = [
    'advfirewall',
    'firewall',
    'add',
    'rule',
    `name=${RULE_NAME}`,
    'dir=in',
    'action=allow',
    'protocol=TCP',
    `localport=${localPort}`,
    'profile=private',
    'enable=yes',
  ];
  const exe = String(exePath || '').trim();
  if (exe) addArgs.push(`program=${exe}`);
  const add = await runNetsh(addArgs);
  if (add.code !== 0) {
    return {
      ok: false,
      reason: 'no_admin_or_netsh',
      detail: add.out || String(add.code),
      port: localPort,
    };
  }
  return { ok: true, port: localPort, program: exe || '' };
}

module.exports = { ensureLanHubFirewallRule, RULE_NAME };
