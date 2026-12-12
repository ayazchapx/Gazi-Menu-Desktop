import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { createHash } from 'crypto';

const entries = [
  { in: 'src/main/app.js', out: 'dist/main/app.js' },
  { in: 'src/preload/setup-preload.js', out: 'dist/preload/setup-preload.js' },
  { in: 'src/preload/2fa-preload.js', out: 'dist/preload/2fa-preload.js' },
  { in: 'src/preload/menu-preload.js', out: 'dist/preload/menu-preload.js' },
  { in: 'src/preload/customer-display-preload.js', out: 'dist/preload/customer-display-preload.js' },
  { in: 'src/okc-agent/standalone-entry.js', out: 'dist/okc-agent/okc-agent.cjs' },
];

mkdirSync('dist/main', { recursive: true });
mkdirSync('dist/preload', { recursive: true });
mkdirSync('dist/okc-agent', { recursive: true });

for (const { in: input, out: outfile } of entries) {
  mkdirSync(dirname(outfile), { recursive: true });
  await esbuild.build({
    entryPoints: [input],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    minify: true,
    legalComments: 'none',
    sourcemap: false,
    external: ['electron', 'pdf-to-printer'],
    logLevel: 'info',
  });
}

const okcOut = resolve('dist/okc-agent/okc-agent.cjs');
const okcBuf = readFileSync(okcOut);
const okcSha = createHash('sha256').update(okcBuf).digest('hex');
const version = JSON.parse(readFileSync('package.json', 'utf8')).version || '0';
const okcDeployDir = resolve('../httpdocs/tools/okc-agent');
mkdirSync(okcDeployDir, { recursive: true });
copyFileSync(okcOut, resolve(okcDeployDir, 'okc-agent.cjs'));
writeFileSync(
  resolve(okcDeployDir, 'manifest.json'),
  JSON.stringify(
    {
      version,
      bundle_rev: createHash('sha256').update(`okc-agent.cjs:${okcSha}\nversion:${version}`).digest('hex'),
      file: 'okc-agent.cjs',
      sha256: okcSha,
      size: okcBuf.length,
      built_at: new Date().toISOString(),
    },
    null,
    2
  ),
  'utf8'
);

console.log('GaziMenu bundle tamam.');
