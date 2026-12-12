'use strict';

const net = require('net');
const { toGmp3Sale } = require('./sale-utils');

const TIMEOUT_MS = 25000;

function tcpSendJson(host, port, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload) + '\n';
    const socket = new net.Socket();
    let data = '';
    let settled = false;
    const done = (err, result) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch (_) {
        /* ignore */
      }
      if (err) reject(err);
      else resolve(result);
    };
    socket.setTimeout(TIMEOUT_MS);
    socket.on('timeout', () => done(new Error('GMP3 TCP zaman asimi')));
    socket.on('error', (e) => done(e));
    socket.on('data', (chunk) => {
      data += chunk.toString('utf8');
    });
    socket.on('close', () => {
      let parsed = { raw: data };
      try {
        parsed = data ? JSON.parse(data.trim()) : {};
      } catch (_) {
        /* raw response */
      }
      if (parsed && (parsed.ok === false || parsed.success === false || parsed.error)) {
        done(new Error(String(parsed.message || parsed.error || 'GMP3 satis basarisiz')));
        return;
      }
      done(null, { ok: true, response: parsed });
    });
    socket.connect(port, host, () => {
      socket.write(body, 'utf8');
    });
  });
}

class Gmp3TcpClient {
  constructor(cihaz, stateDir, brand) {
    this.cihaz = cihaz || {};
    this.stateDir = stateDir;
    this.brand = String(brand || 'inpos').toLowerCase();
  }

  getStateForSync() {
    return {};
  }

  hostPort() {
    const host = String(this.cihaz.cihaz_ip || '').trim();
    const port = parseInt(this.cihaz.cihaz_port, 10) || 59000;
    if (!host) throw new Error(`${this.brand}: cihaz IP yapilandirilmamis`);
    return { host, port };
  }

  async executeSale(fis) {
    const { host, port } = this.hostPort();
    const payload = toGmp3Sale(fis, this.cihaz);
    const result = await tcpSendJson(host, port, payload);
    return { ok: true, brand: this.brand, ...result };
  }

  async executePairingOnly() {
    return { ok: true, pairing: 'not_required' };
  }
}

module.exports = { Gmp3TcpClient, tcpSendJson };
