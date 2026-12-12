'use strict';
const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const pass = process.env.GM_SSH_PASS;
const files = JSON.parse(process.env.GM_SSH_FILES || '[]');
const cmd = process.env.GM_SSH_CMD || '';

function connect() {
  return new Promise((resolve, reject) => {
    const c = new Client();
    c.on('ready', () => resolve(c));
    c.on('error', reject);
    c.connect({
      host: '104.247.164.203',
      port: 2232,
      username: 'gazimenussh',
      password: pass,
      readyTimeout: 25000,
    });
  });
}

function exec(c, command) {
  return new Promise((resolve, reject) => {
    c.exec(command, (err, stream) => {
      if (err) return reject(err);
      let out = '';
      let errs = '';
      stream.on('data', (d) => (out += d));
      stream.stderr.on('data', (d) => (errs += d));
      stream.on('close', (code) => resolve({ code: code || 0, out, errs }));
    });
  });
}

(async () => {
  const c = await connect();
  try {
    if (files.length) {
      await new Promise((resolve, reject) => {
        c.sftp((err, sftp) => {
          if (err) return reject(err);
          const run = (i) => {
            if (i >= files.length) {
              sftp.end();
              return resolve();
            }
            const f = files[i];
            sftp.fastPut(f.local, f.remote, (e2) => {
              if (e2) {
                sftp.end();
                return reject(e2);
              }
              console.error('put', f.remote);
              run(i + 1);
            });
          };
          run(0);
        });
      });
    }
    if (cmd) {
      const r = await exec(c, cmd);
      process.stdout.write(r.out);
      if (r.errs) process.stderr.write(r.errs);
      process.exitCode = r.code;
    }
  } finally {
    c.end();
  }
})().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
