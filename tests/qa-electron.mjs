/**
 * Electron penceresi duman testi — gerçek BrowserWindow açılır.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSuite } from './_harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const t = createSuite('electron-pencere');

function lum(cssColor) {
  const m = String(cssColor || '').match(/(\d+(?:\.\d+)?)/g);
  if (!m || m.length < 3) return -1;
  const r = Number(m[0]);
  const g = Number(m[1]);
  const b = Number(m[2]);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function runSmoke() {
  return new Promise((resolve, reject) => {
    const electronCli = path.join(root, 'node_modules', 'electron', 'cli.js');
    const main = path.join(root, 'tests', 'electron-smoke-main.cjs');
    if (!fs.existsSync(electronCli)) {
      reject(new Error('electron paketi yok: ' + electronCli));
      return;
    }
    const child = spawn(process.execPath, [electronCli, main], {
      cwd: root,
      env: {
        ...process.env,
        ELECTRON_ENABLE_LOGGING: '1',
      },
      windowsHide: false,
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      reject(new Error('zaman aşımı (45s). stderr=' + err.slice(0, 400)));
    }, 45000);
    child.stdout.on('data', (d) => {
      out += d.toString('utf8');
    });
    child.stderr.on('data', (d) => {
      err += d.toString('utf8');
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const line = out
        .split(/\r?\n/)
        .map((x) => x.trim())
        .find((x) => x.startsWith('GM_ELECTRON_SMOKE '));
      if (!line) {
        reject(
          new Error(
            'pencere çıktısı yok (code=' +
              code +
              '). stderr=' +
              err.slice(-600) +
              ' stdout=' +
              out.slice(-400)
          )
        );
        return;
      }
      try {
        resolve(JSON.parse(line.slice('GM_ELECTRON_SMOKE '.length)));
      } catch (e) {
        reject(e);
      }
    });
  });
}

t.section('Electron penceresi');
const smoke = await runSmoke();
t.assert('smoke JSON ok', !!(smoke && smoke.ok), smoke && smoke.error);
t.assert('pencere görünür', smoke.visible === true);
t.assert('panel-ui yüklendi', /Gazi Menü|GaziMenu/i.test(String(smoke.title || '')));
t.assert('pro-abonelik.css bağlandı', smoke.visibleCss === true);
t.assert(
  'ekran boyutu gerçek',
  Number(smoke.innerWidth) >= 800 && Number(smoke.innerHeight) >= 500,
  `w=${smoke.innerWidth} h=${smoke.innerHeight}`
);

t.section('Abonelik kontrast (computed style)');
t.assert(
  'h2 koyu (beyaz kart)',
  lum(smoke.h2) >= 0 && lum(smoke.h2) < 80,
  smoke.h2
);
t.assert(
  'kart içi text-white kaybolmadı (inherit/koyu)',
  lum(smoke.stray) >= 0 && lum(smoke.stray) < 80,
  smoke.stray
);
t.assert(
  'koyu buton yazısı açık',
  lum(smoke.btn) > 200,
  smoke.btn
);
t.assert(
  'gradient kart yazısı açık',
  lum(smoke.grad) > 200,
  smoke.grad
);

const shot = smoke.shot && path.join(root, smoke.shot);
t.assert('ekran görüntüsü yazıldı', !!(shot && fs.existsSync(shot) && fs.statSync(shot).size > 1000), smoke.shot);

const summary = t.summary();
process.exit(summary.fail ? 1 : 0);
