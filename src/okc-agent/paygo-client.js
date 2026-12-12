'use strict';

const { Gmp3TcpClient } = require('./gmp3-tcp-client');

class PaygoClient extends Gmp3TcpClient {
  constructor(cihaz, stateDir) {
    super(cihaz, stateDir, 'paygo');
  }
}

module.exports = { PaygoClient };
