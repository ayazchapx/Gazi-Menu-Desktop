'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pairOpenPage } = require('./pair-page');

test('pair-open HTML PIN query tasimaz (yeni QR)', () => {
  const html = pairOpenPage(new URLSearchParams('ip=10.0.0.8&port=8787'));
  assert.equal(html.includes('pin='), false);
  assert.match(html, /gazimenu:\/\/lan-pair\?ip=10\.0\.0\.8/);
});

test('pair-open eski pin query varsa deep linke pin koymaz', () => {
  const html = pairOpenPage(new URLSearchParams('ip=10.0.0.8&port=8787&pin=123456'));
  assert.equal(/gazimenu:\/\/lan-pair\?[^"]*pin=/.test(html), false);
});
