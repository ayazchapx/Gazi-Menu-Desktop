/**
 * Windows-friendly publish of panel-ui → release/GaziMenu-ui-latest.{zip,json}
 * Mirrors scripts/publish-ui-update.sh (rev = sha256 of sorted path+sha256sum lines).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');
const VERSION = require(path.join(ROOT, 'package.json')).version;
const UI_SRC = path.join(ROOT, 'panel-ui');
const OUT_DIR = path.join(ROOT, 'release');
const ZIP_LATEST = path.join(OUT_DIR, 'GaziMenu-ui-latest.zip');
const META = path.join(OUT_DIR, 'GaziMenu-ui-latest.json');

function walkFiles(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function treeRev(root) {
  const files = walkFiles(root)
    .map((f) => {
      const rel = path.relative(root, f).split(path.sep).join('/');
      return { rel: './' + rel, hash: sha256File(f) };
    })
    .sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  const lines = files.map((f) => `${f.hash}  ${f.rel}`).join('\n') + (files.length ? '\n' : '');
  return crypto.createHash('sha256').update(lines, 'utf8').digest('hex');
}

function stampIndex(idxPath, rev12) {
  if (!fs.existsSync(idxPath)) return;
  let text = fs.readFileSync(idxPath, 'utf8');
  text = text.replace(/(?:href|src)="([^"]+\.(?:css|js))"/g, (m, url) => {
    if (/^(https?:|\/\/|data:)/i.test(url)) return m;
    const base = url.split('?', 1)[0];
    return m.replace(url, `${base}?v=${rev12}`);
  });
  fs.writeFileSync(idxPath, text, 'utf8');
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-ui-'));
const uiTmp = path.join(tmp, 'panel-ui');
fs.cpSync(UI_SRC, uiTmp, { recursive: true });

const revTmp = treeRev(uiTmp);
stampIndex(path.join(uiTmp, 'index.html'), revTmp.slice(0, 12));
const rev = treeRev(uiTmp);

const stagingZipDir = path.join(tmp, 'ziproot');
fs.mkdirSync(stagingZipDir);
fs.cpSync(uiTmp, path.join(stagingZipDir, 'panel-ui'), { recursive: true });

if (fs.existsSync(ZIP_LATEST)) fs.unlinkSync(ZIP_LATEST);

// Prefer tar (Windows 10+) for deterministic zip; fallback to PowerShell Compress-Archive
try {
  execFileSync('tar', ['-a', '-cf', ZIP_LATEST, '-C', stagingZipDir, 'panel-ui'], { stdio: 'inherit' });
} catch {
  const psZip = path.join(tmp, 'panel-ui.zip');
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${path.join(stagingZipDir, 'panel-ui').replace(/'/g, "''")}' -DestinationPath '${psZip.replace(/'/g, "''")}' -Force`,
    ],
    { stdio: 'inherit' }
  );
  fs.copyFileSync(psZip, ZIP_LATEST);
}

const sha = sha256File(ZIP_LATEST);
const meta = {
  version: VERSION,
  ui_rev: rev,
  ui_sha256: sha,
  ui_download_url: 'https://gazimenu.com.tr/setupyeni/GaziMenu-ui-latest.zip',
  published_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
};
fs.writeFileSync(META, JSON.stringify(meta, null, 2) + '\n', 'utf8');
fs.rmSync(tmp, { recursive: true, force: true });
console.log('UI published locally:');
console.log(' ', ZIP_LATEST);
console.log('  version=%s rev=%s sha=%s', VERSION, rev.slice(0, 12), sha.slice(0, 12));
