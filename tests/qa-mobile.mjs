/**
 * Mobil sürüm / OTA dumanı (cihaz gerekmez).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSuite } from './_harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const t = createSuite('mobil');

const pubspec = fs.readFileSync(path.join(root, 'mobile/pubspec.yaml'), 'utf8');
const ver = pubspec.match(/^version:\s*([0-9.]+)\+(\d+)/m);
t.section('Kaynak sürüm');
t.assert('pubspec version okundu', !!(ver && ver[1] && ver[2]));
t.equal('name 1.1.5', ver && ver[1], '1.1.5');
t.equal('build 21', ver && ver[2], '21');

const login = fs.readFileSync(path.join(root, 'mobile/lib/screens/login_screen.dart'), 'utf8');
t.section('Giriş / ayarlar QR');
t.assert('login QR butonu yok', !/QR okut \(LAN/.test(login) && !/openQrOkut/.test(login));
const settings = fs.readFileSync(path.join(root, 'mobile/lib/screens/settings_screen.dart'), 'utf8');
t.assert('ayarlarda QR okut var', /title: const Text\('QR okut'\)/.test(settings));
t.assert('OTA kontrolü ayarlarda', /Güncellemeleri kontrol et/.test(settings));

t.section('Canlı OTA manifest');
const res = await fetch('https://gazimenu.com.tr/setupyeni/GaziMenu-mobil-latest.json');
const raw = await res.text();
let json = null;
try {
  json = JSON.parse(raw);
} catch {
  json = null;
}
t.assert('manifest 200 JSON', res.status === 200 && !!json, raw.slice(0, 180));
t.assert(
  'manifest en az 1.1.5+21',
  !!(json && String(json.version) === '1.1.5' && Number(json.version_code) >= 21),
  JSON.stringify(json)
);
t.assert(
  'APK URL dolu',
  !!(json && String(json.apk_download_url || '').includes('GaziMenu-mobil-latest.apk'))
);
t.assert('sha256 dolu', !!(json && String(json.apk_sha256 || '').length >= 32));

const summary = t.summary();
process.exit(summary.fail ? 1 : 0);
