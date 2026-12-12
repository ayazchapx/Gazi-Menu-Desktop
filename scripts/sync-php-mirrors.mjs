/**
 * PHP ayna kopyalarini tek kaynaktan esitler.
 * Kanonik: _ssh_edit/mobil_garson.php → mobile/server/mobil_garson.php
 */
import { copyFileSync, mkdirSync, readFileSync, existsSync } from 'fs';
import { createHash } from 'crypto';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const pairs = [
  {
    from: resolve(root, '_ssh_edit/mobil_garson.php'),
    to: resolve(root, 'mobile/server/mobil_garson.php'),
  },
];

function sha256(p) {
  return createHash('sha256').update(readFileSync(p)).digest('hex');
}

let changed = 0;
for (const { from, to } of pairs) {
  if (!existsSync(from)) {
    console.error('Kanonic dosya yok:', from);
    process.exit(1);
  }
  mkdirSync(dirname(to), { recursive: true });
  const before = existsSync(to) ? sha256(to) : '';
  copyFileSync(from, to);
  const after = sha256(to);
  if (before !== after) {
    changed += 1;
    console.log('Guncellendi:', to);
  } else {
    console.log('Ayni:', to);
  }
}

console.log(`PHP ayna senkron tamam (${changed} dosya degisti).`);
