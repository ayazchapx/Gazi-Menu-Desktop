'use strict';

/**
 * setupyeni yayın sözleşmesi — bu isimler silinmez / yeniden adlandırılmaz.
 *
 * Eski kasa (GaziMenu-guncelle.exe):
 *   sabit URL → https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-latest.exe
 * Güncel Electron:
 *   UI → GaziMenu-ui-latest.{json,zip}
 *   tam sürüm → desktop_sync.app (sunucu package.json) + guncelle stub → Setup-latest
 * Mobil:
 *   GaziMenu-mobil-latest.{json,apk}
 */
const path = require('path');
const fs = require('fs');
const { connect, exec, sftp } = require('../_r6_ops/ssh-client');

const SY = '/var/www/vhosts/gazimenu.com.tr/setupyeni';
const NEVER_TOUCH = ['GaziMenu-guncelle.exe'];
const MUST_EXIST = [
  'GaziMenu-guncelle.exe',
  'GaziMenu-Setup-latest.exe',
  'GaziMenu-ui-latest.json',
  'GaziMenu-ui-latest.zip',
  'GaziMenu-mobil-latest.json',
  'GaziMenu-mobil-latest.apk',
];

function assertLocalNotForbidden(remotePath) {
  const base = path.posix.basename(remotePath);
  if (NEVER_TOUCH.includes(base)) {
    throw new Error(`yasak: ${base} silinmez / üzerine yazılmaz`);
  }
}

function unlinkQuiet(s, p) {
  assertLocalNotForbidden(p);
  return new Promise((resolve) => s.unlink(p, () => resolve()));
}

function uploadDirect(s, local, remote) {
  assertLocalNotForbidden(remote);
  return new Promise((resolve, reject) => {
    const size = fs.statSync(local).size;
    console.log(`put ${path.basename(local)} (${(size / 1048576).toFixed(1)} MB)`);
    const rs = fs.createReadStream(local);
    const ws = s.createWriteStream(remote);
    let done = false;
    const fail = (e) => {
      if (done) return;
      done = true;
      reject(e);
    };
    ws.on('error', fail);
    rs.on('error', fail);
    ws.on('close', () => {
      if (done) return;
      done = true;
      resolve();
    });
    rs.pipe(ws);
  });
}

function remoteSize(s, p) {
  return new Promise((resolve) => {
    s.stat(p, (err, st) => resolve(err ? 0 : st.size));
  });
}

async function uploadFile(s, local, remote, { skipIfOk = false } = {}) {
  if (!fs.existsSync(local)) throw new Error('missing ' + local);
  const want = fs.statSync(local).size;
  if (skipIfOk) {
    const have = await remoteSize(s, remote);
    if (have === want) {
      console.log('skip ok', path.basename(remote), want);
      return;
    }
    console.log('remote size', have, 'want', want);
  }
  await unlinkQuiet(s, remote);
  await unlinkQuiet(s, remote + '.partial');
  await uploadDirect(s, local, remote);
  const have = await remoteSize(s, remote);
  if (have !== want) throw new Error(`size mismatch ${remote}: ${have} != ${want}`);
  console.log('ok', path.basename(remote));
}

async function assertStablePins(c, extraCmd = '') {
  const names = MUST_EXIST.map((n) => `"$SY/${n}"`).join(' ');
  const r = await exec(
    c,
    [
      'set -e',
      `SY=${SY}`,
      `for f in ${MUST_EXIST.join(' ')}; do`,
      '  if [ ! -e "$SY/$f" ]; then echo MISSING "$f"; exit 2; fi',
      'done',
      extraCmd,
      `ls -lah ${names}`,
    ].join('\n')
  );
  process.stdout.write(r.out || '');
  if (r.code) throw new Error('stable pin check failed');
}

module.exports = {
  SY,
  NEVER_TOUCH,
  MUST_EXIST,
  connect,
  exec,
  sftp,
  unlinkQuiet,
  uploadDirect,
  remoteSize,
  uploadFile,
  assertStablePins,
};
