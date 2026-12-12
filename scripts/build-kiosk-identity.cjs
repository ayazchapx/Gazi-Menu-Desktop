'use strict';

/**
 * Sparse MSIX identity paketi üretir + self-signed imzalar.
 * Setup bunu ExternalLocation=$INSTDIR ile kaydeder → Windows Kiosk listesinde GaziMenu.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const idDir = path.join(root, 'assets', 'kiosk-identity');
const outDir = path.join(idDir, 'out');
const stageDir = path.join(outDir, 'stage');
const certDir = path.join(idDir, 'certs');
const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

function semverToQuad(v) {
  const parts = String(v || '1.0.0')
    .replace(/[^0-9.]/g, '.')
    .split('.')
    .filter(Boolean)
    .map((n) => parseInt(n, 10) || 0);
  while (parts.length < 4) parts.push(0);
  return parts.slice(0, 4).join('.');
}

function peMachine(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(64);
    fs.readSync(fd, buf, 0, 64, 0);
    const peOff = buf.readUInt32LE(0x3c);
    const peBuf = Buffer.alloc(6);
    fs.readSync(fd, peBuf, 0, 6, peOff);
    fs.closeSync(fd);
    return peBuf.readUInt16LE(4);
  } catch (_) {
    return 0;
  }
}

const IMAGE_FILE_MACHINE_AMD64 = 0x8664;

function findTool(names) {
  const candidates = [];
  for (const n of names) {
    const r = spawnSync('where.exe', [n], { encoding: 'utf8', windowsHide: true });
    if (r.status === 0) {
      const line = String(r.stdout || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)[0];
      if (line) candidates.push(line);
    }
  }
  const searchRoots = [
    path.join(root, 'tools', 'windows-sdk-bin'),
    'C:\\Program Files (x86)\\Windows Kits\\10\\bin',
  ];
  for (const kits of searchRoots) {
    if (!fs.existsSync(kits)) continue;
    const stack = [kits];
    while (stack.length) {
      const dir = stack.pop();
      let ents = [];
      try {
        ents = fs.readdirSync(dir, { withFileTypes: true });
      } catch (_) {
        continue;
      }
      for (const ent of ents) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) stack.push(p);
        else if (names.some((n) => ent.name.toLowerCase() === n.toLowerCase())) candidates.push(p);
      }
    }
  }
  // x64 PE tercih
  for (const p of candidates) {
    if (p.toLowerCase().includes(`${path.sep}x64${path.sep}`) && peMachine(p) === IMAGE_FILE_MACHINE_AMD64) {
      return p;
    }
  }
  for (const p of candidates) {
    if (peMachine(p) === IMAGE_FILE_MACHINE_AMD64) return p;
  }
  return null;
}

function ensureSdkTools() {
  let makeappx = findTool(['makeappx.exe']);
  let signtool = findTool(['signtool.exe']);
  if (makeappx && signtool) return { makeappx, signtool };

  const toolsRoot = path.join(root, 'tools', 'windows-sdk-bin');
  const nupkgDir = path.join(root, 'tools', 'sdk-nupkg');
  ensureDir(toolsRoot);
  ensureDir(nupkgDir);

  console.log('kiosk-identity: NuGet BuildTools indiriliyor...');
  const nupkg = path.join(nupkgDir, 'sdk-buildtools.nupkg');
  const zip = path.join(nupkgDir, 'sdk-buildtools.zip');
  // Sabit surum — makeappx/signtool icerir
  const url =
    'https://api.nuget.org/v3-flatcontainer/microsoft.windows.sdk.buildtools/10.0.26100.1742/microsoft.windows.sdk.buildtools.10.0.26100.1742.nupkg';
  try {
    if (!fs.existsSync(nupkg) || fs.statSync(nupkg).size < 1000) {
      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          `Invoke-WebRequest -Uri '${url}' -OutFile '${nupkg.replace(/'/g, "''")}' -UseBasicParsing`,
        ],
        { stdio: 'inherit', windowsHide: true }
      );
    }
  } catch (e) {
    console.warn('kiosk-identity: NuGet indirme basarisiz', e && e.message ? e.message : e);
    return { makeappx: null, signtool: null };
  }

  const extractDir = path.join(nupkgDir, 'extracted');
  rimraf(extractDir);
  ensureDir(extractDir);
  fs.copyFileSync(nupkg, zip);
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
    ],
    { stdio: 'inherit', windowsHide: true }
  );

  // NuGet icinde bin/.../x64/makeappx.exe ara (x64 tercih)
  function walkFind(dir, file, depth = 0, preferPathPart = '') {
    if (depth > 12 || !fs.existsSync(dir)) return null;
    let found = null;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isFile() && ent.name.toLowerCase() === file.toLowerCase()) {
        if (preferPathPart && p.toLowerCase().includes(preferPathPart.toLowerCase())) return p;
        if (!found) found = p;
      }
      if (ent.isDirectory()) {
        const f = walkFind(p, file, depth + 1, preferPathPart);
        if (f && preferPathPart && f.toLowerCase().includes(preferPathPart.toLowerCase())) return f;
        if (f && !found) found = f;
      }
    }
    return found;
  }
  makeappx = walkFind(extractDir, 'makeappx.exe', 0, `${path.sep}x64${path.sep}`);
  signtool = walkFind(extractDir, 'signtool.exe', 0, `${path.sep}x64${path.sep}`);
  if (makeappx) {
    ensureDir(path.join(toolsRoot, 'x64'));
    const binDir = path.dirname(makeappx);
    for (const f of fs.readdirSync(binDir)) {
      const src = path.join(binDir, f);
      if (fs.statSync(src).isFile()) {
        fs.copyFileSync(src, path.join(toolsRoot, 'x64', f));
      }
    }
    makeappx = path.join(toolsRoot, 'x64', 'makeappx.exe');
  }
  if (signtool) {
    ensureDir(path.join(toolsRoot, 'x64'));
    const binDir = path.dirname(signtool);
    for (const f of fs.readdirSync(binDir)) {
      const src = path.join(binDir, f);
      if (fs.statSync(src).isFile()) {
        const dest = path.join(toolsRoot, 'x64', f);
        if (!fs.existsSync(dest)) fs.copyFileSync(src, dest);
      }
    }
    signtool = path.join(toolsRoot, 'x64', 'signtool.exe');
  }
  return { makeappx, signtool };
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function rimraf(p) {
  fs.rmSync(p, { recursive: true, force: true });
}

function main() {
  if (process.platform !== 'win32') {
    console.log('kiosk-identity: sadece Windows');
    return;
  }

  const version = semverToQuad(pkgJson.version);
  const { makeappx, signtool } = ensureSdkTools();
  if (!makeappx || !signtool) {
    console.warn(
      'kiosk-identity: makeappx/signtool yok. Paket atlandi — Kiosk listesi icin Windows SDK veya NuGet erisimi gerekir.'
    );
    return;
  }

  ensureDir(outDir);
  ensureDir(certDir);
  rimraf(stageDir);
  ensureDir(stageDir);
  ensureDir(path.join(stageDir, 'Assets'));

  // Manifest
  let manifest = fs.readFileSync(path.join(idDir, 'AppxManifest.xml.template'), 'utf8');
  manifest = manifest.replace(/__VERSION__/g, version);
  fs.writeFileSync(path.join(stageDir, 'AppxManifest.xml'), manifest, 'utf8');

  // Assets
  const assetsSrc = path.join(idDir, 'Assets');
  for (const f of fs.readdirSync(assetsSrc)) {
    fs.copyFileSync(path.join(assetsSrc, f), path.join(stageDir, 'Assets', f));
  }

  // Self-signed cert (CN=GaziMenu) — Publisher ile ayni olmali
  const pfx = path.join(certDir, 'GaziMenu-Identity.pfx');
  const cer = path.join(certDir, 'GaziMenu-Identity.cer');
  const pfxPass = 'GaziMenuIdentity!';
  if (!fs.existsSync(pfx)) {
    console.log('kiosk-identity: self-signed sertifika olusturuluyor...');
    const ps = `
$ErrorActionPreference='Stop'
$cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=GaziMenu' -KeyUsage DigitalSignature -FriendlyName 'GaziMenu Identity' -CertStoreLocation 'Cert:\\CurrentUser\\My' -NotAfter (Get-Date).AddYears(10)
$pwd = ConvertTo-SecureString -String '${pfxPass}' -Force -AsPlainText
Export-PfxCertificate -Cert $cert -FilePath '${pfx.replace(/'/g, "''")}' -Password $pwd | Out-Null
Export-Certificate -Cert $cert -FilePath '${cer.replace(/'/g, "''")}' -Type CERT | Out-Null
`;
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], {
      stdio: 'inherit',
      windowsHide: true,
    });
  }

  const msix = path.join(outDir, 'GaziMenu.Identity.msix');
  if (fs.existsSync(msix)) fs.unlinkSync(msix);

  console.log('kiosk-identity: makeappx...');
  execFileSync(makeappx, ['pack', '/d', stageDir, '/p', msix, '/nv'], {
    stdio: 'inherit',
    windowsHide: true,
    cwd: path.dirname(makeappx),
    env: { ...process.env, PATH: path.dirname(makeappx) + path.delimiter + (process.env.PATH || '') },
  });

  console.log('kiosk-identity: signtool...');
  execFileSync(
    signtool,
    ['sign', '/fd', 'SHA256', '/f', pfx, '/p', pfxPass, '/td', 'SHA256', msix],
    {
      stdio: 'inherit',
      windowsHide: true,
      cwd: path.dirname(signtool),
      env: { ...process.env, PATH: path.dirname(signtool) + path.delimiter + (process.env.PATH || '') },
    }
  );

  // Setup'in kolay bulmasi icin assets/kiosk-identity kokune de kopyala
  fs.copyFileSync(msix, path.join(idDir, 'GaziMenu.Identity.msix'));
  if (fs.existsSync(cer)) {
    fs.copyFileSync(cer, path.join(idDir, 'GaziMenu-Identity.cer'));
  }

  console.log('kiosk-identity hazir:', msix, 'v' + version);
}

main();
