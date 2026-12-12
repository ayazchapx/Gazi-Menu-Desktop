'use strict';

/**
 * Windows mobil yayın — canlı isimler değişmez:
 *   GaziMenu-mobil-latest.apk
 *   GaziMenu-mobil-latest.json
 *   GaziMenu-mobil-{version}.apk  (arşiv kopyası)
 *
 * Masaüstü pinleri (guncelle / Setup-latest / ui-latest) dokunulmaz.
 *
 * Kullanım:
 *   node scripts/publish-mobil-apk-win.cjs [apk] [surum] [version_code] [not]
 * Varsayılan: pubspec.yaml + mobile/build/app/outputs/flutter-apk/app-release.apk
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SY, connect, sftp, exec, uploadFile, assertStablePins } = require('./lib-setupyeni-upload.cjs');

const ROOT = path.resolve(__dirname, '..');
const MOBILE = path.join(ROOT, 'mobile');

function parsePubspec() {
  const text = fs.readFileSync(path.join(MOBILE, 'pubspec.yaml'), 'utf8');
  const m = text.match(/^version:\s*([^\s+]+)\+(\d+)\s*$/m);
  if (!m) throw new Error('pubspec.yaml version satiri okunamadi (1.1.25+41)');
  return { version: m[1], code: Number(m[2]) };
}

const pub = parsePubspec();
const apkSrc = path.resolve(
  process.argv[2] || path.join(MOBILE, 'build', 'app', 'outputs', 'flutter-apk', 'app-release.apk')
);
const versionName = String(process.argv[3] || pub.version);
const versionCode = Number(process.argv[4] || pub.code);
const releaseNotes = String(process.argv[5] || '');

if (!fs.existsSync(apkSrc)) throw new Error('APK yok: ' + apkSrc);
if (!versionName || !Number.isFinite(versionCode) || versionCode < 1) {
  throw new Error('surum / version_code gecersiz');
}

const sha = crypto.createHash('sha256').update(fs.readFileSync(apkSrc)).digest('hex');
const meta = {
  version: versionName,
  version_code: versionCode,
  apk_download_url: 'https://gazimenu.com.tr/setupyeni/GaziMenu-mobil-latest.apk',
  apk_sha256: sha,
  min_version_code: 1,
  release_notes: releaseNotes,
  published_at: new Date().toISOString(),
};
const metaLocal = path.join(MOBILE, 'build', 'GaziMenu-mobil-latest.json');
fs.mkdirSync(path.dirname(metaLocal), { recursive: true });
fs.writeFileSync(metaLocal, JSON.stringify(meta, null, 2) + '\n', 'utf8');

(async () => {
  const c = await connect();
  try {
    const s = await sftp(c);
    await uploadFile(s, apkSrc, `${SY}/GaziMenu-mobil-${versionName}.apk`);
    await uploadFile(s, apkSrc, `${SY}/GaziMenu-mobil-latest.apk`);
    await uploadFile(s, metaLocal, `${SY}/GaziMenu-mobil-latest.json`);
    const chmod = await exec(
      c,
      `chmod 644 "${SY}/GaziMenu-mobil-${versionName}.apk" "${SY}/GaziMenu-mobil-latest.apk" "${SY}/GaziMenu-mobil-latest.json"`
    );
    if (chmod.code) throw new Error(chmod.out || 'chmod failed');
    await assertStablePins(c);
    console.log('mobil yayin ok', versionName, 'code=' + versionCode, 'sha=' + sha.slice(0, 16));
  } finally {
    c.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
