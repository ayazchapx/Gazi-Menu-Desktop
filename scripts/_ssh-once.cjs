'use strict';

const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const pass = process.env.GM_SSH_PASS;
if (!pass) {
  console.error('GM_SSH_PASS missing');
  process.exit(1);
}

const cmd = process.env.GM_SSH_CMD || process.argv[2] || '';
const getPath = process.env.GM_SSH_GET || '';
const putPath = process.env.GM_SSH_PUT || '';
const putLocal = process.env.GM_SSH_PUT_LOCAL || '';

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
      stream.on('data', (d) => {
        out += d;
      });
      stream.stderr.on('data', (d) => {
        errs += d;
      });
      stream.on('close', (code) => {
        resolve({ code: code || 0, out, errs });
      });
    });
  });
}

(async () => {
  const c = await connect();
  try {
    if (getPath) {
      await new Promise((resolve, reject) => {
        c.sftp((err, sftp) => {
          if (err) return reject(err);
          const dest = process.env.GM_SSH_GET_LOCAL || path.basename(getPath);
          sftp.fastGet(getPath, dest, (e2) => {
            sftp.end();
            if (e2) reject(e2);
            else resolve();
          });
        });
      });
      console.error('got', getPath);
    } else if (putPath && putLocal) {
      await new Promise((resolve, reject) => {
        c.sftp((err, sftp) => {
          if (err) return reject(err);
          sftp.fastPut(putLocal, putPath, (e2) => {
            sftp.end();
            if (e2) reject(e2);
            else resolve();
          });
        });
      });
      console.error('put', putPath);
    } else if (cmd) {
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
