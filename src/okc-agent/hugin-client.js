'use strict';

const { HttpBridgeClient } = require('./http-bridge-client');
const { toHuginSale } = require('./sale-utils');

class HuginClient extends HttpBridgeClient {
  constructor(cihaz, stateDir) {
    super(cihaz, { stateDir, brand: 'hugin', salePath: '/sale' });
  }

  async executeSale(fis) {
    const payload = toHuginSale(fis, this.cihaz);
    return super.postSale(payload);
  }
}

module.exports = { HuginClient };
