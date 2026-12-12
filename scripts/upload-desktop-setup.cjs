/**
 * Upload desktop Setup + UI hot-update to setupyeni/
 * Env: GM_SSH_PASS
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('ssh2');

const pass = process.env.GM_SSH_PASS;
if (!pass) {
  console.error('GM_SSH_PASS gerekli');
  process.exit(1);
}

const ROOT = path.resolve(__dirname, '..');
const VERSION = require(path.join(ROOT, 'package.json')).version; // 2026.8.29a
const SETUP_SYNC = path.join(ROOT, 'release', `GaziMenu-Setup-${VERSION}.exe`);
const SETUP_BUILD = path.join(ROOT, 'release', `GaziMenu-Setup-${String(VERSION).replace(/([0-9])a$/, '$1-a')}.exe`);
const UI_ZIP = path.join(ROOT, 'release', 'GaziMenu-ui-latest.zip');
const UI_META = path.join(ROOT, 'release', 'GaziMenu-ui-latest.json');
const REMOTE_DIR = '/var/www/vhosts/gazimenu.com.tr/setupyeni';
const GAZISETUP_PKG = '/var/www/vhosts/gazimenu.com.tr/gazisetup/package.json';
const V14_PKG = '/var/www/vhosts/gazimenu.com.tr/httpdocs/v14/package.json';
const YAZICILAR = '/var/www/vhosts/gazimenu.com.tr/httpdocs/panel/app/pages/yazicilar-mutfak.php';

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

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
      readyTimeout: 60000,
    });
  });
}

function exec(c, command) {
  return new Promise((resolve, reject) => {
    c.exec(command, (err, stream) => {
      if (err) return reject(err);
      let out = '', errs = '';
      stream.on('data', (d) => { out += d; });
      stream.stderr.on('data', (d) => { errs += d; });
      stream.on('close', (code) => resolve({ code: code || 0, out, errs }));
    });
  });
}

function sftp(c) {
  return new Promise((resolve, reject) => {
    c.sftp((err, s) => (err ? reject(err) : resolve(s)));
  });
}

function upload(s, local, remote) {
  return new Promise((resolve, reject) => {
    const size = fs.statSync(local).size;
    console.log(`upload ${path.basename(local)} → ${remote} (${(size / 1048576).toFixed(1)} MB)`);
    s.fastPut(local, remote + '.partial', { concurrency: 4, chunkSize: 32768 }, (err) => {
      if (err) return reject(err);
      s.rename(remote + '.partial', remote, (err2) => (err2 ? reject(err2) : resolve()));
    });
  });
}

function writeRemote(s, remote, content) {
  return new Promise((resolve, reject) => {
    const ws = s.createWriteStream(remote);
    ws.on('error', reject);
    ws.on('close', resolve);
    ws.end(content);
  });
}

(async () => {
  if (!fs.existsSync(SETUP_SYNC)) throw new Error('Setup yok: ' + SETUP_SYNC);
  if (!fs.existsSync(UI_ZIP) || !fs.existsSync(UI_META)) throw new Error('UI paket yok');

  const setupSha = sha256File(SETUP_SYNC);
  const uiMeta = JSON.parse(fs.readFileSync(UI_META, 'utf8'));
  console.log('local version', VERSION, 'setup sha', setupSha.slice(0, 16));

  const c = await connect();
  try {
    const s = await sftp(c);

    await upload(s, SETUP_SYNC, `${REMOTE_DIR}/GaziMenu-Setup-${VERSION}.exe`);
    await upload(s, UI_ZIP, `${REMOTE_DIR}/GaziMenu-ui-latest.zip`);
    await upload(s, UI_META, `${REMOTE_DIR}/GaziMenu-ui-latest.json`);
    // versioned UI zip skip — disk tight; latest.json yeterli

    // latest symlink / copy for müşteri
    await exec(c, `ln -sfn GaziMenu-Setup-${VERSION}.exe ${REMOTE_DIR}/GaziMenu-Setup-latest.exe`);

    // gazisetup + v14 package.json version
    for (const pkgPath of [GAZISETUP_PKG, V14_PKG]) {
      const r = await exec(c, `python3 - <<'PY'
import json
p=${JSON.stringify(pkgPath)}
with open(p, encoding='utf-8') as f:
    d=json.load(f)
old=d.get('version')
d['version']=${JSON.stringify(VERSION)}
with open(p,'w',encoding='utf-8') as f:
    json.dump(d,f,ensure_ascii=False,indent=2)
    f.write('\\n')
print(p, old, '->', d['version'])
PY`);
      console.log(r.out.trim() || r.errs);
    }

    // Panel "Setup indir" → güncel NSIS
    const patch = await exec(c, `python3 - <<'PY'
from pathlib import Path
p=Path(${JSON.stringify(YAZICILAR)})
t=p.read_text(encoding='utf-8')
old='/setupyeni/GaziMenu-2026.06.11-portable.zip'
new='/setupyeni/GaziMenu-Setup-${VERSION}.exe'
if old in t:
    t=t.replace(old, new)
    p.write_text(t, encoding='utf-8')
    print('patched yazicilar-mutfak.php', old, '->', new)
elif new in t:
    print('already patched')
else:
    # broader replace of setupyeni GaziMenu zip/exe in that button area
    import re
    t2,n=re.subn(r'href="/setupyeni/GaziMenu[^"]+"', 'href="'+new+'"', t, count=3)
    if n:
        p.write_text(t2, encoding='utf-8')
        print('regex patched', n)
    else:
        print('WARN: setup link not found')
PY`);
    console.log(patch.out.trim() || patch.errs);

    // BUILD notes
    const buildTxt = `GaziMenu Setup — Windows build notlari
======================================

Setup: GaziMenu-Setup-${VERSION}.exe
URL: https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-${VERSION}.exe
URL (latest): https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-latest.exe
UI hot-update: https://gazimenu.com.tr/setupyeni/GaziMenu-ui-latest.zip

Surum: ${VERSION}
sha256: ${setupSha}
UI rev: ${uiMeta.ui_rev}
published_at: ${new Date().toISOString()}

Windows'ta (Node 20+, npm):
  cd v14
  npm ci
  npm run dist
→ release\\GaziMenu-Setup-*.exe  (electron-builder adı ile package.json version fark ederse
   GaziMenu-Setup-\${version}.exe olarak kopyalayip setupyeni/ altina yukleyin)
`;
    await writeRemote(s, `${REMOTE_DIR}/BUILD-WINDOWS.txt`, buildTxt);

    // Also drop a copy under panel for legacy bookmarks (optional large) — skip; link via latest

    const verify = await exec(c, `
ls -lah ${REMOTE_DIR}/GaziMenu-Setup-${VERSION}.exe ${REMOTE_DIR}/GaziMenu-Setup-latest.exe ${REMOTE_DIR}/GaziMenu-ui-latest.zip ${REMOTE_DIR}/GaziMenu-ui-latest.json
echo ====PKG====
python3 -c "import json;print('gazisetup',json.load(open('${GAZISETUP_PKG}',encoding='utf-8'))['version']);print('v14',json.load(open('${V14_PKG}',encoding='utf-8'))['version'])"
echo ====HTTP====
curl -sI "https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-${VERSION}.exe" | head -8
curl -sI "https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-latest.exe" | head -8
curl -s "https://gazimenu.com.tr/setupyeni/GaziMenu-ui-latest.json"
echo
grep -n "Setup indir\\|setupyeni/GaziMenu-Setup" ${YAZICILAR} | head -5
`);
    console.log(verify.out || verify.errs);
  } finally {
    c.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
