'use strict';

/**
 * Masaüstü yayın. Sıra bilinçli:
 *   1) GaziMenu-Setup-{version}.exe yükle
 *   2) UI zip/json yükle
 *   3) GaziMenu-Setup-latest.exe → yeni exe (eski GaziMenu-guncelle.exe bunu indirir)
 *   4) Ancak o zaman sunucu package.json sürümünü yükselt (desktop_sync.app.version)
 *
 * GaziMenu-guncelle.exe silinmez, yeniden adlandırılmaz, üzerine yazılmaz.
 * URL sabit: https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-latest.exe
 */
const fs = require('fs');
const path = require('path');
const { SY, connect, exec, sftp, uploadFile, assertStablePins } = require('./lib-setupyeni-upload.cjs');

const ROOT = path.resolve(__dirname, '..');
const VERSION = require(path.join(ROOT, 'package.json')).version;
const SETUP_LOCAL = path.join(ROOT, 'release', `GaziMenu-Setup-${VERSION}.exe`);

if (!fs.existsSync(SETUP_LOCAL)) {
  throw new Error(
    `Once derle: npm run dist  →  eksik ${SETUP_LOCAL}\n` +
      'Sunucu surumunu setup yokken yukseltme — eski guncelle.exe ayni latest.exe dongusune dusar.'
  );
}

(async () => {
  const c = await connect();
  try {
    const s = await sftp(c);
    await uploadFile(s, SETUP_LOCAL, `${SY}/GaziMenu-Setup-${VERSION}.exe`, { skipIfOk: true });
    await uploadFile(s, path.join(ROOT, 'release', 'GaziMenu-ui-latest.zip'), `${SY}/GaziMenu-ui-latest.zip`);
    await uploadFile(s, path.join(ROOT, 'release', 'GaziMenu-ui-latest.json'), `${SY}/GaziMenu-ui-latest.json`);

    const r = await exec(
      c,
      `
set -e
SY=${SY}
test -f "$SY/GaziMenu-guncelle.exe"
test -f "$SY/GaziMenu-Setup-${VERSION}.exe"
ln -sfn GaziMenu-Setup-${VERSION}.exe "$SY/GaziMenu-Setup-latest.exe"
chmod 644 "$SY/GaziMenu-Setup-${VERSION}.exe" "$SY/GaziMenu-ui-latest.zip" "$SY/GaziMenu-ui-latest.json" || true
python3 - <<'PY'
import json
from pathlib import Path
ver=${JSON.stringify(VERSION)}
for p in [
  '/var/www/vhosts/gazimenu.com.tr/gazisetup/package.json',
  '/var/www/vhosts/gazimenu.com.tr/httpdocs/v14/package.json',
]:
  path=Path(p)
  d=json.loads(path.read_text(encoding='utf-8'))
  old=d.get('version')
  d['version']=ver
  path.write_text(json.dumps(d, ensure_ascii=False, indent=2)+'\\n', encoding='utf-8')
  print(p, old, '->', ver)
yp=Path('/var/www/vhosts/gazimenu.com.tr/httpdocs/panel/app/pages/yazicilar-mutfak.php')
t=yp.read_text(encoding='utf-8')
old='/setupyeni/GaziMenu-2026.06.11-portable.zip'
new=f'/setupyeni/GaziMenu-Setup-{ver}.exe'
if old in t:
  yp.write_text(t.replace(old,new), encoding='utf-8')
  print('patched yazicilar')
elif new in t:
  print('yazicilar already ok')
else:
  print('WARN yazicilar link')
Path('/var/www/vhosts/gazimenu.com.tr/setupyeni/BUILD-WINDOWS.txt').write_text(
f'''GaziMenu Setup — Windows
Setup: GaziMenu-Setup-{ver}.exe
URL: https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-{ver}.exe
URL (latest): https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-latest.exe
UI: https://gazimenu.com.tr/setupyeni/GaziMenu-ui-latest.zip
Surum: {ver}
Guncelle stub: GaziMenu-guncelle.exe (dokunulmadi)
''', encoding='utf-8')
print('build notes ok')
PY
test "$(readlink "$SY/GaziMenu-Setup-latest.exe")" = "GaziMenu-Setup-${VERSION}.exe"
curl -sI "https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-${VERSION}.exe" | head -10
curl -s "https://gazimenu.com.tr/setupyeni/GaziMenu-ui-latest.json"; echo
`
    );
    process.stdout.write(r.out || '');
    if (r.code) throw new Error('desktop finish failed');
    await assertStablePins(c);
    console.log('desktop yayin ok', VERSION);
  } finally {
    c.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
