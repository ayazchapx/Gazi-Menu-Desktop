'use strict';

const { Gmp3TcpClient } = require('./gmp3-tcp-client');

class InposClient extends Gmp3TcpClient {
  constructor(cihaz, stateDir) {
    super(cihaz, stateDir, 'inpos');
  }
}

module.exports = { InposClient };
