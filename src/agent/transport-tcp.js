'use strict';

const net = require('net');

/** Persistent TCP Socket Pool — Her adisyonda TCP handshake bekleme (0ms bağlantı) */
const _socketPool = new Map(); // key: "host:port" -> { sock, ready }

function getPooledSocket(host, port, timeoutMs) {
  const key = `${host}:${port}`;
  const existing = _socketPool.get(key);

  if (existing && existing.sock && !existing.sock.destroyed && existing.ready) {
    return Promise.resolve(existing.sock);
  }

  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host, port, timeout: timeoutMs }, () => {
      _socketPool.set(key, { sock, ready: true });
      resolve(sock);
    });

    sock.setKeepAlive(true, 15000);
    sock.setTimeout(timeoutMs);

    sock.on('error', (err) => {
      _socketPool.delete(key);
      sock.destroy();
      reject(err);
    });

    sock.on('timeout', () => {
      _socketPool.delete(key);
      sock.destroy();
      reject(new Error(`TCP connection timeout to ${host}:${port}`));
    });

    sock.on('close', () => {
      _socketPool.delete(key);
    });
  });
}

function sendRaw(host, port, data, timeoutSec = 12) {
  return new Promise((resolve, reject) => {
    if (!host || !data) return reject(new Error('host ve data gerekli'));
    const p = Number(port);
    if (!p || p <= 0 || p > 65535) return reject(new Error('gecersiz port'));

    const timeoutMs = (timeoutSec || 12) * 1000;
    const buf = Buffer.from(data);

    getPooledSocket(host, p, timeoutMs)
      .then((sock) => {
        sock.write(buf, (err) => {
          if (err) {
            _socketPool.delete(`${host}:${p}`);
            sock.destroy();
            return reject(err);
          }
          resolve();
        });
      })
      .catch((err) => {
        // Havuzdaki soket koptuysa tek seferlik direkt bağlantı dene
        const fallbackSock = net.createConnection({ host, port: p, timeout: timeoutMs }, () => {
          fallbackSock.write(buf, (eWrite) => {
            if (eWrite) {
              fallbackSock.destroy();
              return reject(eWrite);
            }
            fallbackSock.end();
          });
        });

        fallbackSock.setTimeout(timeoutMs);
        fallbackSock.on('error', (e) => { fallbackSock.destroy(); reject(e); });
        fallbackSock.on('timeout', () => { fallbackSock.destroy(); reject(new Error(`TCP timeout to ${host}:${p}`)); });
        fallbackSock.on('close', () => resolve());
      });
  });
}

function parseHostPort(ip, port, override) {
  const h = String(ip || '').trim();
  let p = Number(port) || 9100;
  const [oh, op] = override;
  if (h) return [h, p];
  const ohTrim = String(oh || '').trim();
  if (ohTrim) return [ohTrim, Number(op) || 9100];
  return ['', 0];
}

module.exports = { sendRaw, parseHostPort };
