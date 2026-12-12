'use strict';

const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

function findMt() {
  const r = spawnSync('where.exe', ['mt.exe'], { encoding: 'utf8', windowsHide: true });
  if (r.status === 0) {
    const line = String(r.stdout || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)[0];
    if (line) return line;
  }
  const kits = 'C:\\Program Files (x86)\\Windows Kits\\10\\bin';
  if (!fs.existsSync(kits)) return null;
  const vers = fs
    .readdirSync(kits)
    .filter((d) => /^\d+\./.test(d))
    .sort()
    .reverse();
  for (const ver of vers) {
    const p = path.join(kits, ver, 'x64', 'mt.exe');
    if (fs.existsSync(p)) return p;
  }
  return null;
}

module.exports = async function afterPack(context) {
  if (process.platform !== 'win32') return;

  const { rcedit } = await import('rcedit');

  const productName = String(
    (context.packager && context.packager.appInfo && context.packager.appInfo.productName) ||
      'Gazi Menü'
  );
  const version = String(
    (context.packager && context.packager.appInfo && context.packager.appInfo.version) || ''
  );
  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const iconPath = path.join(context.packager.projectDir, 'assets', 'favicon.ico');
  const manifestPath = path.join(context.packager.projectDir, 'assets', 'app.manifest');

  // signAndEditExecutable:false olduğu için VersionInfo "Electron" kalıyor — buradan yaz
  await rcedit(exePath, {
    icon: iconPath,
    'version-string': {
      FileDescription: productName,
      ProductName: productName,
      CompanyName: productName,
      InternalName: 'GaziMenu',
      OriginalFilename: exeName,
      LegalCopyright: `Copyright © ${productName}`,
    },
    'file-version': version || undefined,
    'product-version': version || undefined,
  });
  console.log('GaziMenu EXE ikon + isim guncellendi:', exePath, productName);

  // Sparse package identity — EXE application.manifest (msix publisher/packageName/applicationId)
  const mt = findMt();
  if (mt && fs.existsSync(manifestPath)) {
    try {
      spawnSync(
        mt,
        ['-nologo', '-manifest', manifestPath, `-outputresource:${exePath};#1`],
        { stdio: 'inherit', windowsHide: true }
      );
      console.log('GaziMenu EXE msix identity manifest gomuldu');
    } catch (e) {
      console.warn('mt.exe manifest gomme atlandi:', e && e.message ? e.message : e);
    }
  } else {
    console.warn('mt.exe veya app.manifest yok — identity manifest atlandi');
  }
};
