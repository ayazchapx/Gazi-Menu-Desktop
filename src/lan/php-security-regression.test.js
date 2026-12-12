'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../../_ssh_edit');

test('PHP secret policy dosyasi redact fonksiyonunu icerir', () => {
  const php = fs.readFileSync(path.join(root, 'settings-secret-policy.php'), 'utf8');
  assert.match(php, /function gmSettingsRedactPayload/);
  assert.match(php, /api_secret_key/);
  assert.match(php, /iptal_pin/);
});

test('ayarlar-json GET redact cagirir', () => {
  const src = fs.readFileSync(path.join(root, 'ayarlar-json.php'), 'utf8');
  assert.match(src, /gmSettingsRedactPayload/);
});

test('API key first-user impersonation kaldirildi', () => {
  const tel = fs.readFileSync(path.join(root, 'telsiparis_kaydet.php'), 'utf8');
  const paket = fs.readFileSync(path.join(root, 'paket_siparis_ekle.php'), 'utf8');
  assert.doesNotMatch(tel, /ORDER BY id ASC LIMIT 1/);
  assert.doesNotMatch(paket, /ORDER BY id ASC LIMIT 1/);
  assert.match(tel, /gm_api_key_actor|gmApiKeyActorSessionKur/);
  assert.match(paket, /gm_api_key_actor|gmApiKeyActorSessionKur/);
});

test('mobil session rolunu JWT degil DB den alir', () => {
  const src = fs.readFileSync(path.join(root, 'mobil_garson.php'), 'utf8');
  assert.match(src, /gmPersonelOturumKimliginiDbdenYukle/);
  assert.match(src, /function mobilGarsonApplySession\(PDO \$db/);
});

test('personel aktif kontrolu catch fail-closed', () => {
  const src = fs.readFileSync(path.join(root, 'personel-oturum-helper.php'), 'utf8');
  const fn = src.slice(src.indexOf('function gmPersonelHesapAktifMi'), src.indexOf('function gmPersonelOturumKimliginiDbdenYukle'));
  assert.match(fn, /return false;/);
  assert.doesNotMatch(fn, /return true;/);
});

test('siparis LAN flag yetki vermez ve CSRF var', () => {
  const src = fs.readFileSync(path.join(root, 'siparis-islem.php'), 'utf8');
  assert.doesNotMatch(src, /\$__gm_from_waiter/);
  assert.match(src, /gmCsrfEnforceForSessionMutation/);
});

test('telsiparis API key first-user impersonation kaldirildi', () => {
  const src = fs.readFileSync(path.join(root, 'telsiparis.php'), 'utf8');
  assert.doesNotMatch(src, /kullanicilar WHERE isletme_id = \? AND durum = 1 ORDER BY id ASC LIMIT 1/);
  assert.match(src, /gmApiKeyActorSessionKur/);
});

test('kart secret forget POS cikislarinda cagirilir', () => {
  const teklif = fs.readFileSync(path.join(root, 'teklif-odeme-islem.php'), 'utf8');
  const market = fs.readFileSync(path.join(root, 'bayi-market-pos-islem.php'), 'utf8');
  const saha = fs.readFileSync(path.join(root, 'bayi-saha-api-rest.php'), 'utf8');
  assert.match(teklif, /gmForgetCardSecrets/);
  assert.match(market, /gmForgetCardSecrets/);
  assert.match(saha, /gmForgetCardSecrets/);
});

test('ayarlar HTML secret policy yukler', () => {
  const src = fs.readFileSync(path.join(root, 'ayarlar.php'), 'utf8');
  assert.match(src, /gmSettingsCanExposeSecrets/);
});

test('remember-me cookie sifre gondermez', () => {
  const src = fs.readFileSync(path.join(root, 'AuthService.php'), 'utf8');
  assert.match(src, /gmGirisFormHatirlaKaydet\(self::FORM_REMEMBER_COOKIE, \$username, '', self::REMEMBER_TTL\)/);
  const live = fs.readFileSync(path.join(root, 'AuthService-live.php'), 'utf8');
  assert.match(live, /gmGirisFormHatirlaKaydet\(self::FORM_REMEMBER_COOKIE, \$username, '', self::REMEMBER_TTL\)/);
  assert.doesNotMatch(live, /gmGirisFormHatirlaKaydet\(self::FORM_REMEMBER_COOKIE, \$username, \$password/);
});

test('staff cache API key ile hash dokmez', () => {
  const src = fs.readFileSync(path.join(root, 'desktop_kurulum.php'), 'utf8');
  assert.match(src, /function gmDesktopKurulumStaffCacheYetkili/);
  assert.match(src, /staff_cache_forbidden/);
  const claim = fs.readFileSync(path.join(root, 'param-pos-client.php'), 'utf8');
  const fn = claim.slice(claim.indexOf('function gmParamOdemeCallbackClaim'), claim.indexOf('function gmParamOdemeCallbackComplete'));
  assert.match(fn, /INSERT IGNORE/);
  assert.doesNotMatch(fn, /return \$durum !== 'completed'/);
});

test('odeme provider client POST ile spoof edilemez', () => {
  const teklif = fs.readFileSync(path.join(root, 'teklif-odeme-islem.php'), 'utf8');
  const market = fs.readFileSync(path.join(root, 'bayi-market-pos-islem.php'), 'utf8');
  assert.doesNotMatch(teklif, /\$_POST\['provider'\]/);
  assert.doesNotMatch(market, /\$_POST\['provider'\]/);
});

test('Tasker venue secret header tercih eder ve redirect token tasimaz', () => {
  const actor = fs.readFileSync(path.join(root, 'api-key-actor.php'), 'utf8');
  assert.match(actor, /function gmVenueApiSecretFromRequest/);
  assert.doesNotMatch(actor, /\$_GET\['token'\]/);
  assert.doesNotMatch(actor, /\$_GET\['api_key'\]/);
  const kaydet = fs.readFileSync(path.join(root, 'telsiparis_kaydet.php'), 'utf8');
  assert.doesNotMatch(kaydet, /'token' => \$token/);
  const idx = fs.readFileSync(path.join(root, 'panel-index.php'), 'utf8');
  assert.match(idx, /gm_api_key_actor/);
});

test('mesai QR PIN query tasimaz', () => {
  const src = fs.readFileSync(path.join(root, 'personel-mesai-helper.php'), 'utf8');
  const fn = src.slice(src.indexOf('function gmPersonelMesaiQrPayload'), src.indexOf('function gmPersonelMesaiQrTemizle'));
  assert.doesNotMatch(fn, /pin=/);
});

test('auth_version helper kara liste tutmaz ve jti oturum kaydeder', () => {
  const src = fs.readFileSync(path.join(root, 'auth-version-helper.php'), 'utf8');
  assert.match(src, /function gmAuthVersionArtir/);
  assert.match(src, /function gmAuthImzaOturumKaydet/);
  assert.match(src, /kullanici_imza_oturumlari/);
  assert.match(src, /token_hash/);
  assert.match(src, /FROM_UNIXTIME/);
  assert.doesNotMatch(src, /jwt_blacklist/);
  assert.match(src, /gmAuthImzaPayloadAv/);
});

test('password/disable/logout-all remember tokenlarini siler', () => {
  const src = fs.readFileSync(path.join(root, 'auth-version-helper.php'), 'utf8');
  assert.match(src, /function gmAuthRememberTokensIptal/);
  assert.match(src, /kullanici_beni_hatirla_tokenlari/);
  assert.match(src, /password', 'pasif_sil', 'logout_all'/);
});

test('mobil token pasif kontrolu payload ve auth_version kullanir', () => {
  const helper = fs.readFileSync(path.join(root, 'personel-oturum-helper.php'), 'utf8');
  assert.match(helper, /function gmPersonelMobilTokenPasifIseKes\(PDO \$db, int \$isletmeId, int \$kullaniciId, array \$payload = \[\]\)/);
  assert.match(helper, /gmAuthImzaTokenRevokeEdildiMi/);
  assert.match(helper, /gmAuthVersionArtir\(\$db, \$kullaniciId, 'pasif_sil'\)/);
});

test('mobil_garson logout ve jti claim uretir', () => {
  const src = fs.readFileSync(path.join(root, 'mobil_garson.php'), 'utf8');
  assert.match(src, /gmPersonelMobilTokenPasifIseKes\(\$db, \$isletmeId, \$kullaniciId, \$payload\)/);
  assert.match(src, /\$islem === 'logout'/);
  assert.match(src, /\$islem === 'logout_all'/);
  assert.match(src, /'jti' => \$jti/);
  assert.match(src, /'av' => \$av/);
  assert.match(src, /gmAuthImzaOturumKaydet/);
});

test('web AuthService oturuma auth_version yazar', () => {
  const src = fs.readFileSync(path.join(root, 'AuthService.php'), 'utf8');
  assert.match(src, /\$_SESSION\['auth_version'\] = gmAuthVersionOku/);
  const live = fs.readFileSync(path.join(root, 'AuthService-live.php'), 'utf8');
  assert.match(live, /\$_SESSION\['auth_version'\] = gmAuthVersionOku/);
});

test('kullanici kaydet password/role/pin auth_version artirir', () => {
  const src = fs.readFileSync(path.join(root, 'kullanici-islem.php'), 'utf8');
  assert.match(src, /gmAuthVersionArtir\(\$db, \$id, \$securityNeden\)/);
  assert.match(src, /\$securityNeden = 'password'/);
  assert.match(src, /\$securityNeden = 'role'/);
});

test('cron guard Bearer ve previous secret kabul eder, query key reddeder', () => {
  const src = fs.readFileSync(path.join(root, 'gm-cron-guard.php'), 'utf8');
  assert.match(src, /GM_CRON_SECRET_PREVIOUS/);
  assert.match(src, /Bearer /);
  assert.match(src, /HTTP_X_CRON_KEY/);
  assert.doesNotMatch(src, /\$_GET\['key'\]/);
});

test('web cikis hepsi=1 logout-all yapar tek cikis version bump yapmaz', () => {
  const src = fs.readFileSync(path.join(root, 'cikis.php'), 'utf8');
  assert.match(src, /gmAuthVersionArtir\(\$db, \$kullaniciId, 'logout_all'\)/);
  assert.match(src, /\$hepsi/);
});

test('print-agent oturum tablosu waiter auth_version kullanmaz', () => {
  const src = fs.readFileSync(path.join(root, 'print-agent-session-helper.php'), 'utf8');
  assert.match(src, /print_agent_oturumlari/);
  assert.match(src, /function gmPrintAuthIssueForVenue/);
  assert.match(src, /function gmPrintAuthRevokeAll/);
  assert.match(src, /token_hash/);
  assert.doesNotMatch(src, /gmAuthVersionArtir/);
  assert.doesNotMatch(src, /kullanicilar\.auth_version/);
  const ttl = fs.readFileSync(
    path.join(__dirname, '../../_r6_ops/r9/panel__app__includes__signed-access-token.php'),
    'utf8'
  );
  assert.match(ttl, /'2592000'/);
  assert.doesNotMatch(ttl, /gm_env_string\('GM_MUTFAK_AJAN_TOKEN_TTL_SEC', '315360000'\)/);
});

test('Tasker HTML href token tasimaz', () => {
  const src = fs.readFileSync(path.join(root, 'paket_siparis_ekle.php'), 'utf8');
  assert.doesNotMatch(src, /href="[^"]*&token=/);
  assert.doesNotMatch(src, /\+ '&token=' \+ encodeURIComponent\(token\)/);
  assert.match(src, /X-GM-Api-Key/);
  assert.doesNotMatch(src, /\$token\s+=\s+isset\(\$_GET\['token'\]\)/);
  assert.match(src, /http_response_code\(403\)/);
});

test('paket siparis ekle panel oturumu ile calisir', () => {
  const tel = fs.readFileSync(path.join(root, 'telsiparis.php'), 'utf8');
  assert.match(tel, /gmVenueResolveFromRequest/);
  const actor = fs.readFileSync(path.join(root, 'api-key-actor.php'), 'utf8');
  assert.match(actor, /function gmVenueResolveFromRequest/);
  const guard = fs.readFileSync(path.join(root, 'permission-guard.php'), 'utf8');
  assert.match(guard, /paket_siparis_ekle\.php/);
  const paket = fs.readFileSync(path.join(root, 'paket_siparis_ekle.php'), 'utf8');
  assert.match(paket, /\/panel\/islem\/telsiparis\.php/);
  assert.doesNotMatch(paket, /Sistemsel Hata!/);
});

test('staff cache payload suresi ve API key yasağı duruyor', () => {
  const src = fs.readFileSync(path.join(root, 'desktop_kurulum.php'), 'utf8');
  assert.match(src, /max_age_hours/);
  assert.match(src, /expires_at_iso/);
  assert.match(src, /staff_cache_forbidden/);
});

test('CSRF http Origin Electron sayilmaz', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../../_r6_ops/r9/panel__app__includes__csrf-guard.php'),
    'utf8'
  );
  assert.match(src, /Normal tarayıcı http\(s\) origin/);
  assert.match(src, /in_array\(\$oScheme, \['http', 'https'\], true\)/);
});

test('paket fisi kuyrugu paket_fis sablonu ve duz payload kullanir', () => {
  const kuyruk = fs.readFileSync(path.join(root, 'mutfak-kuyruk.php'), 'utf8');
  assert.match(kuyruk, /fisSablonTermalUret\(\$db, \$isletme_id, 'paket_fis'/);
  assert.match(kuyruk, /'telefon' => \(string\) \(\$ctx\['telefon'\]/);
  assert.match(kuyruk, /'adres' => \(string\) \(\$ctx\['adres'\]/);
  const render = fs.readFileSync(path.join(root, 'fis-sablon-render.php'), 'utf8');
  assert.match(render, /'musteri' => \$musteri/);
  assert.doesNotMatch(render, /Teslimat bilgileri ürün listesinin üstüne adisyon/);
});
