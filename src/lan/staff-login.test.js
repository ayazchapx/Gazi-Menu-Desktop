'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { loginStaff } = require('./staff-login');

test('yaml panel_login ile LAN giriş', () => {
  const store = { getStaffCache: () => null };
  const cfg = { panel_login: { kullanici_adi: 'kasa', sifre: 'gizli123' } };
  const ok = loginStaff({ store, cfg, kullaniciAdi: 'kasa', sifre: 'gizli123' });
  assert.equal(ok.ok, true);
  assert.equal(ok.via, 'yaml');
  assert.equal(ok.user.kullanici_adi, 'kasa');

  const bad = loginStaff({ store, cfg, kullaniciAdi: 'kasa', sifre: 'yanlis' });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'invalid_credentials');
});

test('personel cache bcrypt hash', () => {
  const hash = bcrypt.hashSync('garson-sifre', 8);
  const store = {
    getStaffCache: () => ({
      isletme_id: 9,
      isletme_adi: 'Test',
      users: [
        {
          id: 4,
          kullanici_adi: 'ali',
          email: 'ali@x.com',
          ad_soyad: 'Ali Garson',
          rol: 'garson',
          bigel_erisim: '',
          durum: 1,
          sifre: hash,
        },
      ],
    }),
  };
  const ok = loginStaff({ store, cfg: {}, kullaniciAdi: 'ali', sifre: 'garson-sifre' });
  assert.equal(ok.ok, true);
  assert.equal(ok.user.kullanici_id, 4);
  assert.equal(ok.user.rol, 'garson');
  assert.equal(ok.user.isletme_id, 9);

  const email = loginStaff({ store, cfg: {}, kullaniciAdi: 'ali@x.com', sifre: 'garson-sifre' });
  assert.equal(email.ok, true);
});

test('eksik bilgi', () => {
  const r = loginStaff({ store: { getStaffCache: () => null }, cfg: {}, kullaniciAdi: '', sifre: '' });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'eksik');
});

test('suresi dolmus personel cache reddedilir', () => {
  const hash = bcrypt.hashSync('garson-sifre', 8);
  const store = {
    getStaffCache: () => ({
      saved_at: new Date(Date.now() - 72 * 3600 * 1000).toISOString(),
      isletme_id: 9,
      users: [
        {
          id: 4,
          kullanici_adi: 'ali',
          rol: 'garson',
          durum: 1,
          sifre: hash,
        },
      ],
    }),
  };
  const r = loginStaff({ store, cfg: {}, kullaniciAdi: 'ali', sifre: 'garson-sifre' });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'cache_expired');
});

test('suresi dolmus cache olsa da yaml kasa sahibi girebilir', () => {
  const hash = bcrypt.hashSync('garson-sifre', 8);
  const store = {
    getStaffCache: () => ({
      saved_at: new Date(Date.now() - 72 * 3600 * 1000).toISOString(),
      users: [{ id: 4, kullanici_adi: 'kasa', rol: 'garson', durum: 1, sifre: hash }],
    }),
  };
  const cfg = { panel_login: { kullanici_adi: 'kasa', sifre: 'gizli123' } };
  const r = loginStaff({ store, cfg, kullaniciAdi: 'kasa', sifre: 'gizli123' });
  assert.equal(r.ok, true);
  assert.equal(r.via, 'yaml');
});

test('offline_staff_auth kill-switch cache yolunu kapatir', () => {
  const hash = bcrypt.hashSync('garson-sifre', 8);
  const store = {
    getStaffCache: () => ({
      saved_at: new Date().toISOString(),
      users: [{ id: 4, kullanici_adi: 'ali', rol: 'garson', durum: 1, sifre: hash }],
    }),
  };
  const r = loginStaff({
    store,
    cfg: { offline_staff_auth: false },
    kullaniciAdi: 'ali',
    sifre: 'garson-sifre',
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'offline_disabled');
});

test('cache icindeki pasif kullanici reddedilir', () => {
  const hash = bcrypt.hashSync('garson-sifre', 8);
  const store = {
    getStaffCache: () => ({
      saved_at: new Date().toISOString(),
      users: [{ id: 4, kullanici_adi: 'ali', rol: 'garson', durum: 0, sifre: hash }],
    }),
  };
  const r = loginStaff({ store, cfg: {}, kullaniciAdi: 'ali', sifre: 'garson-sifre' });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'hesap_pasif');
});

test('client rol alani server yetkisi degildir — cache rolunu oldugu gibi tasir', () => {
  const hash = bcrypt.hashSync('x', 8);
  const store = {
    getStaffCache: () => ({
      saved_at: new Date().toISOString(),
      users: [{ id: 4, kullanici_adi: 'ali', rol: 'garson', durum: 1, sifre: hash }],
    }),
  };
  const r = loginStaff({ store, cfg: {}, kullaniciAdi: 'ali', sifre: 'x' });
  assert.equal(r.ok, true);
  assert.equal(r.user.rol, 'garson');
});
