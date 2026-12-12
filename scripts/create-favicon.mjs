import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { mkdtempSync, rmSync } from 'fs';
import toIco from 'to-ico';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = join(root, 'assets');
const rendererAssets = join(root, 'renderer', 'assets');

function firstExisting(paths) {
  for (const p of paths) {
    if (existsSync(p)) return p;
  }
  return null;
}

function icoLayerCount(buffer) {
  if (!buffer || buffer.length < 6) return 0;
  if (buffer.readUInt16LE(0) !== 0 || buffer.readUInt16LE(2) !== 1) return 0;
  return buffer.readUInt16LE(4);
}

mkdirSync(assetsDir, { recursive: true });
mkdirSync(rendererAssets, { recursive: true });

const pngSource = firstExisting([
  join(root, 'panel-ui', 'favicon.png'),
  join(root, 'yeniicon.png'),
  join(root, 'favicon.png'),
  join(assetsDir, 'favicon.png'),
]);
if (!pngSource) {
  console.error('favicon.png bulunamadi.');
  process.exit(1);
}

const sizes = [16, 24, 32, 48, 64, 128, 256];
let pngBuffers;

try {
  const sharp = (await import('sharp')).default;
  const sourceBuffer = readFileSync(pngSource);
  // Kaynak JPEG bile olsa gerçek PNG + alpha üret (Electron .png uzantısı ister)
  pngBuffers = await Promise.all(
    sizes.map((size) =>
      sharp(sourceBuffer)
        .ensureAlpha()
        .resize(size, size, {
          fit: 'contain',
          background: { r: 59, g: 36, b: 178, alpha: 1 },
        })
        .png({ compressionLevel: 9, adaptiveFiltering: true })
        .toBuffer()
    )
  );
} catch (e) {
  // CentOS/Node16: sharp yoksa ImageMagick convert
  console.warn('sharp kullanilamadi, convert ile devam:', String(e.message || e).split('\n')[0]);
  const tmp = mkdtempSync(join(tmpdir(), 'gm-ico-'));
  try {
    pngBuffers = [];
    for (const size of sizes) {
      const out = join(tmp, `${size}.png`);
      execFileSync(
        'convert',
        [
          pngSource,
          '-resize',
          `${size}x${size}`,
          '-background',
          'none',
          '-gravity',
          'center',
          '-extent',
          `${size}x${size}`,
          out,
        ],
        { stdio: 'pipe' }
      );
      pngBuffers.push(readFileSync(out));
    }
  } finally {
    try {
      rmSync(tmp, { recursive: true, force: true });
    } catch (_) {
      /* ignore */
    }
  }
}

const ico = await toIco(pngBuffers);
writeFileSync(join(assetsDir, 'favicon.ico'), ico);
writeFileSync(join(assetsDir, 'icon.ico'), ico);
copyFileSync(join(assetsDir, 'favicon.ico'), join(rendererAssets, 'favicon.ico'));

try {
  const sharp = (await import('sharp')).default;
  const png256 = await sharp(readFileSync(pngSource))
    .ensureAlpha()
    .resize(256, 256, {
      fit: 'contain',
      background: { r: 59, g: 36, b: 178, alpha: 1 },
    })
    .png({ compressionLevel: 9 })
    .toBuffer();
  writeFileSync(join(assetsDir, 'favicon.png'), png256);
  // Windows görev çubuğu için ayrıca 32px PNG
  const png32 = await sharp(png256).resize(32, 32).png().toBuffer();
  writeFileSync(join(assetsDir, 'favicon-32.png'), png32);
} catch (_) {
  // PNG kaynak zaten varsa kopyala
  if (pngSource !== join(assetsDir, 'favicon.png')) {
    copyFileSync(pngSource, join(assetsDir, 'favicon.png'));
  }
}
copyFileSync(join(assetsDir, 'favicon.png'), join(rendererAssets, 'favicon.png'));
if (existsSync(join(assetsDir, 'favicon-32.png'))) {
  copyFileSync(join(assetsDir, 'favicon-32.png'), join(rendererAssets, 'favicon-32.png'));
}

console.log(`favicon kaynak: ${pngSource}`);
console.log(
  `assets/favicon.ico + icon.ico hazir (${ico.length} byte, ${icoLayerCount(ico)} katman: ${sizes.join(',')})`
);
