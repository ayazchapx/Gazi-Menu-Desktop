'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

test('staff cache sync API key denemesi yapmaz', () => {
  const src = fs.readFileSync(path.join(__dirname, 'staff-cache-sync.js'), 'utf8');
  assert.doesNotMatch(src, /api_key: token, islem: 'lan_staff_cache'/);
  assert.match(src, /staff_cache_requires_password/);
});
