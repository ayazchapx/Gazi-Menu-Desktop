'use strict';

/**
 * Canlı güncelleme pinlerini kontrol et. Hiçbir dosya yazmaz.
 */
const https = require('https');
const { connect, exec, SY } = require('./lib-setupyeni-upload.cjs');

function fetchText(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'GaziMenu-UpdateCheck/1.0' } }, (res) => {
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      })
      .on('error', reject);
  });
}

function head(url) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method: 'HEAD', headers: { 'User-Agent': 'GaziMenu-UpdateCheck/1.0' } }, (res) => {
      res.resume();
      resolve({ status: res.statusCode || 0, length: res.headers['content-length'] || '', type: res.headers['content-type'] || '' });
    });
    req.on('error', reject);
    req.end();
  });
}

(async () => {
  const ui = await fetchText('https://gazimenu.com.tr/setupyeni/GaziMenu-ui-latest.json');
  const mobil = await fetchText('https://gazimenu.com.tr/setupyeni/GaziMenu-mobil-latest.json');
  const setup = await head('https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-latest.exe');
  const guncelle = await head('https://gazimenu.com.tr/setupyeni/GaziMenu-guncelle.exe');
  const apk = await head('https://gazimenu.com.tr/setupyeni/GaziMenu-mobil-latest.apk');
  const zip = await head('https://gazimenu.com.tr/setupyeni/GaziMenu-ui-latest.zip');

  console.log('ui-latest.json', ui.status, ui.body.trim());
  console.log('mobil-latest.json', mobil.status, mobil.body.trim());
  console.log('Setup-latest.exe', setup);
  console.log('guncelle.exe', guncelle);
  console.log('mobil-latest.apk', apk);
  console.log('ui-latest.zip', zip);

  const c = await connect();
  try {
    const r = await exec(
      c,
      [
        `SY=${SY}`,
        'echo ===PINS===',
        'ls -lah "$SY/GaziMenu-guncelle.exe" "$SY/GaziMenu-Setup-latest.exe" "$SY/GaziMenu-ui-latest.json" "$SY/GaziMenu-ui-latest.zip" "$SY/GaziMenu-mobil-latest.json" "$SY/GaziMenu-mobil-latest.apk"',
        'echo ===LATEST_LINK===',
        'readlink -f "$SY/GaziMenu-Setup-latest.exe" || readlink "$SY/GaziMenu-Setup-latest.exe"',
        'echo ===PKG===',
        'python3 -c "import json; print(json.load(open(\\"/var/www/vhosts/gazimenu.com.tr/gazisetup/package.json\\",encoding=\\"utf-8\\")).get(\\"version\\"))"',
      ].join('\n')
    );
    process.stdout.write(r.out || '');
    if (r.code) process.exit(r.code);
  } finally {
    c.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
