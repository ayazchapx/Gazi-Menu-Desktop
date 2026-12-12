'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { authorizeGarsonOp, applyStaffAuthority } = require('./staff-authority');

function storeWithUsers(users, boundId, mesaiAktif) {
  return {
    getStaffCache: () => ({ users, isletme_id: 1 }),
    getBoundStaff: () => (boundId ? { kullanici_id: boundId } : null),
    isPersonelMesaiAktif: () => mesaiAktif === true,
  };
}

test('body.rol spoof masa_tasi icin yok sayilir', () => {
  const store = storeWithUsers(
    [{ id: 4, kullanici_adi: 'ali', rol: 'garson', durum: 1 }],
    4
  );
  const r = authorizeGarsonOp({
    store,
    presented: 'tok',
    loopback: false,
    op: { islem: 'masa_tasi', rol: 'admin', kullanici_rol: 'kasiyer', kaynak_id: 1, hedef_id: 2 },
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'yetkisiz');
});

test('bagli kasiyer masa_tasi yapabilir; client rolu cache rolune cekilir', () => {
  const store = storeWithUsers(
    [{ id: 9, kullanici_adi: 'kasa', rol: 'kasiyer', durum: 1 }],
    9
  );
  const r = authorizeGarsonOp({
    store,
    presented: 'tok',
    loopback: false,
    op: { islem: 'masa_tasi', rol: 'garson', personel_id: 1 },
  });
  assert.equal(r.ok, true);
  assert.equal(r.op.rol, 'kasiyer');
  assert.equal(r.op.personel_id, 9);
});

test('personel bagli degilse ve mesai aciksa siparis yazma reddedilir', () => {
  const store = storeWithUsers([{ id: 4, rol: 'garson', durum: 1 }], 0, true);
  const r = authorizeGarsonOp({
    store,
    presented: 'tok',
    loopback: false,
    op: { islem: 'siparis', siparis_islem: 'ekle', urun_id: 1 },
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'personel_girisi_gerekli');
});

test('mesai kapaliysa personel bagli olmadan siparis yazilir', () => {
  const store = storeWithUsers([{ id: 4, rol: 'garson', durum: 1 }], 0, false);
  const r = authorizeGarsonOp({
    store,
    presented: 'tok',
    loopback: false,
    op: { islem: 'siparis', siparis_islem: 'ekle', urun_id: 1 },
  });
  assert.equal(r.ok, true);
});

test('listele cihaz token ile okunur', () => {
  const store = storeWithUsers([], 0);
  const r = authorizeGarsonOp({
    store,
    presented: 'tok',
    loopback: false,
    op: { islem: 'siparis', siparis_islem: 'listele', masa_id: 1 },
  });
  assert.equal(r.ok, true);
});

test('LAN odeme_al kapalidir', () => {
  const store = storeWithUsers([{ id: 9, rol: 'kasiyer', durum: 1 }], 9);
  const r = authorizeGarsonOp({
    store,
    presented: 'tok',
    loopback: false,
    op: { islem: 'siparis', siparis_islem: 'odeme_al' },
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'odeme_lan_kapali');
});

test('applyStaffAuthority client rolunu siler', () => {
  const next = applyStaffAuthority({ rol: 'admin', kullanici_rol: 'admin', masa_id: 3 }, {
    rol: 'garson',
    kullanici_id: 4,
    ad_soyad: 'Ali',
  });
  assert.equal(next.rol, 'garson');
  assert.equal(next.kullanici_rol, 'garson');
  assert.equal(next.personel_id, 4);
});

test('pasif personel hydrate edilmez', () => {
  const store = storeWithUsers([{ id: 4, rol: 'kasiyer', durum: 0 }], 4);
  const r = authorizeGarsonOp({
    store,
    presented: 'tok',
    loopback: false,
    op: { islem: 'masa_tasi' },
  });
  assert.equal(r.ok, false);
});
