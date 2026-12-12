'use strict';

const { PavoClient } = require('./pavo-client');
const { HuginClient } = require('./hugin-client');
const { PaxClient } = require('./pax-client');
const { InposClient } = require('./inpos-client');
const { PaygoClient } = require('./paygo-client');

const SUPPORTED = new Set(['pavo', 'hugin', 'pax', 'inpos', 'paygo', 'beko']);
/** Eski hot-update bundle bu rev'i bilmiyorsa yerel pavo-client kullanılır. */
const PAVO_SPLIT_FLOW_REV = 13;

function createOkcClient(marka, cihaz, stateDir, options = {}) {
  const m = String(marka || 'pavo').toLowerCase();
  if (!SUPPORTED.has(m)) {
    throw new Error(`Desteklenmeyen OKC marka: ${m}`);
  }
  if (m === 'pavo') return new PavoClient(cihaz, stateDir, options);
  if (m === 'hugin') return new HuginClient(cihaz, stateDir);
  if (m === 'pax') return new PaxClient(cihaz, stateDir);
  if (m === 'inpos') return new InposClient(cihaz, stateDir);
  if (m === 'paygo') return new PaygoClient(cihaz, stateDir);
  if (m === 'beko') {
    const { BekoClient } = require('./beko-client');
    return new BekoClient(cihaz, stateDir, options);
  }
  throw new Error(`OKC client olusturulamadi: ${m}`);
}

module.exports = { createOkcClient, SUPPORTED, PAVO_SPLIT_FLOW_REV };
