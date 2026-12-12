/**
 * Perf crawl — donanım hızlandırması KAPALI.
 * Her SPA route'a gir/çık, mount süresi + bellek + long-task ölç.
 *
 * Kullanım: node scripts/perf-page-crawl.cjs
 * Çıktı: logs/perf-crawl-YYYYMMDD-HHMMSS.json + .md
 */
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const electronBin = require('electron');
const outDir = path.join(root, 'logs');
fs.mkdirSync(outDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outJson = path.join(outDir, `perf-crawl-${stamp}.json`);
const outMd = path.join(outDir, `perf-crawl-${stamp}.md`);
const runner = path.join(__dirname, 'perf-page-crawl-runner.cjs');

function pickMasaRoute() {
  try {
    const boardPath = path.join(
      process.env.APPDATA || '',
      'GaziMenu',
      'data',
      'offline',
      'masalar-board.json'
    );
    const o = JSON.parse(fs.readFileSync(boardPath, 'utf8'));
    const masalar = (o.board && o.board.masalar) || o.masalar || [];
    const first = Array.isArray(masalar) ? masalar[0] : null;
    const id = first && (first.id || first.masa_id);
    if (id != null) return '/masa/' + String(id);
  } catch (_) {}
  return '/masa/1';
}

const ROUTES = [
  '/dashboard',
  '/masalar',
  pickMasaRoute(),
  '/siparisler',
  '/hizli-siparis',
  '/paket-siparis',
  '/garson',
  '/hesap',
  '/istek-parcalar',
  '/ayarlar',
  '/ayarlar?sekme=program',
  '/ayarlar?sekme=okc',
  '/urunler',
  '/kategoriler',
  '/katlar',
  '/kullanicilar',
  '/yazicilar',
  '/raporlar',
  '/gecmis-adisyonlar',
  '/is-gunu',
  '/cariler',
  '/musteriler',
  '/destek',
  '/nargile-siparisler',
  '/anons',
  '/wiki',
  '/market',
  '/paket',
];

console.log('Perf crawl (HW accel OFF)');
console.log('Routes:', ROUTES.length);
console.log('Out:', outJson);

const child = spawn(electronBin, [runner], {
  cwd: root,
  env: Object.assign({}, process.env, {
    ELECTRON_DISABLE_SECURITY_WARNINGS: '1',
    GM_PERF_ROOT: root,
    GM_PERF_OUT_JSON: outJson,
    GM_PERF_OUT_MD: outMd,
    GM_PERF_ROUTES: JSON.stringify(ROUTES),
  }),
  stdio: ['ignore', 'pipe', 'pipe'],
});

child.stdout.on('data', (d) => process.stdout.write(d));
child.stderr.on('data', (d) => process.stderr.write(d));
child.on('exit', (code) => {
  console.log('exit', code);
  if (fs.existsSync(outMd)) {
    console.log('\n--- REPORT ---\n');
    console.log(fs.readFileSync(outMd, 'utf8'));
  }
  process.exit(code || 0);
});
