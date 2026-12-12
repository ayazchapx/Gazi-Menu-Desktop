/**
 * Zod benzeri şema — POS SPA istek gövdesi.
 * Çıktı kaçışı GmEsc; burası gönderilen alanları sınırlar.
 */
(function (window) {
  'use strict';

  function isBlockedKey(k) {
    return k === '__proto__' || k === 'constructor' || k === 'prototype';
  }

  function stripControl(s) {
    return String(s == null ? '' : s)
      .replace(/\0/g, '')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  }

  function sanitizeRecord(fields, opts) {
    opts = opts || {};
    var maxKey = opts.maxKeyLen || 80;
    var maxStr = opts.maxStrLen || 20000;
    var maxKeys = opts.maxKeys || 80;
    var out = {};
    var keys = Object.keys(fields || {});
    var n = 0;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!k || k.length > maxKey || isBlockedKey(k)) continue;
      if (n >= maxKeys) break;
      var v = fields[k];
      if (v === undefined || v === null) continue;
      if (typeof v === 'string') {
        v = stripControl(v);
        if (v.length > maxStr) v = v.slice(0, maxStr);
      } else if (typeof v === 'number') {
        if (!isFinite(v)) continue;
      } else if (typeof v === 'boolean') {
        /* ok */
      } else if (Array.isArray(v)) {
        v = v.slice(0, 200).map(function (item) {
          if (typeof item === 'string') {
            item = stripControl(item);
            return item.length > maxStr ? item.slice(0, maxStr) : item;
          }
          return item;
        });
      } else if (typeof v === 'object') {
        v = JSON.stringify(v).slice(0, maxStr);
      }
      out[k] = v;
      n += 1;
    }
    return out;
  }

  function parse(input, schema) {
    var data = {};
    var errors = {};
    Object.keys(schema || {}).forEach(function (key) {
      var rule = schema[key] || {};
      var type = rule.type || 'string';
      var raw = input ? input[key] : undefined;
      if (type === 'int') {
        var n = Number(raw);
        if (raw === '' || raw == null) {
          if (rule.required) errors[key] = 'Zorunlu';
          data[key] = rule.default != null ? rule.default : 0;
          return;
        }
        if (!isFinite(n) || Math.floor(n) !== n) {
          errors[key] = 'Sayı';
          data[key] = 0;
          return;
        }
        if (rule.min != null && n < rule.min) errors[key] = 'Küçük';
        if (rule.max != null && n > rule.max) errors[key] = 'Büyük';
        data[key] = n;
        return;
      }
      var s = stripControl(String(raw == null ? '' : raw)).trim();
      var max = rule.max != null ? rule.max : 2000;
      if (s.length > max) s = s.slice(0, max);
      if (rule.required && !s) errors[key] = 'Zorunlu';
      if (type === 'email' && s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) errors[key] = 'E-posta';
      data[key] = s;
    });
    var first = '';
    Object.keys(errors).some(function (k) {
      first = errors[k];
      return true;
    });
    return { ok: Object.keys(errors).length === 0, data: data, errors: errors, first: first };
  }

  window.GmSchema = { parse: parse, sanitizeRecord: sanitizeRecord, stripControl: stripControl };
})(window);
