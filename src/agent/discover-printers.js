'use strict';

const { listWindowsPrinters } = require('./transport-win32');

async function listLocalPrinters() {
  if (process.platform !== 'win32') return [];
  try {
    const rows = await listWindowsPrinters();
    return rows.map((p) => ({
      display_name: p.name,
      os_id: 'win32:' + p.name,
      varsayilan: !!p.default,
    }));
  } catch (_) {
    return [];
  }
}

module.exports = { listLocalPrinters };
