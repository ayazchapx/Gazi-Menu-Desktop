'use strict';

const { HttpBridgeClient } = require('./http-bridge-client');
const { toPaxSale } = require('./sale-utils');

class PaxClient extends HttpBridgeClient {
  constructor(cihaz, stateDir) {
    super(cihaz, { stateDir, brand: 'pax', salePath: '/api/sale' });
  }

  async executeSale(fis) {
    const payload = toPaxSale(fis, this.cihaz);
    return super.postSale(payload);
  }
}

module.exports = { PaxClient };
