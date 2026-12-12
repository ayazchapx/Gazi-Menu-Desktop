'use strict';

const WebSocket = require('ws');

let tail = Promise.resolve();

function acquireWsHandshake() {
  let release = () => {};
  const slot = new Promise((resolve) => {
    release = resolve;
  });
  const wait = tail;
  tail = wait.then(
    () => slot,
    () => slot
  );
  let released = false;
  return wait.then(() => () => {
    if (released) return;
    released = true;
    release();
  });
}

/**
 * Apache /ws-panel paralel Upgrade'lerde 101 yerine WS frame basabiliyor.
 * Aynı süreçteki yazıcı + OKC el sıkışmasını sıraya koy.
 */
function openWebSocket(url, options, attachHandlers) {
  return acquireWsHandshake().then((unlock) => {
    const ws = new WebSocket(url, options);
    if (typeof attachHandlers === 'function') attachHandlers(ws);
    const rel = () => unlock();
    ws.once('open', rel);
    ws.once('close', rel);
    return ws;
  });
}

function isWsHttpParseError(err) {
  return /Parse Error|Expected HTTP/i.test(String(err || ''));
}

module.exports = { acquireWsHandshake, openWebSocket, isWsHttpParseError };
