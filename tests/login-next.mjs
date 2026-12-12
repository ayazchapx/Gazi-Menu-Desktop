/** Same rules as panel/app/includes/login-next.php (open-redirect guard). */
export function gmPanelSafeLoginNext(raw) {
  let s = String(raw ?? '').trim();
  if (!s || /[\x00-\x1f]/.test(s)) return '';
  if (/^https?:\/\//i.test(s) || s.startsWith('//')) {
    try {
      const u = new URL(s.startsWith('//') ? 'https:' + s : s);
      s = u.pathname + (u.search || '');
    } catch {
      return '';
    }
  }
  if (!s || s.includes('..') || s.includes('\\')) return '';
  if (s[0] !== '/') {
    if (!/^[A-Za-z0-9._-]+(?:\.php)?(?:\?.*)?$/.test(s)) return '';
    s = '/panel/' + s.replace(/^\/+/, '');
  }
  let path = s;
  let query = '';
  const q = s.indexOf('?');
  if (q >= 0) {
    path = s.slice(0, q);
    query = s.slice(q + 1);
  }
  if (!/^\/panel(?:\/|$)/.test(path)) return '';
  const base = path.split('/').pop().toLowerCase();
  const blocked = new Set([
    'giris', 'giris.php', 'cikis', 'cikis.php',
    'qr-giris', 'qr-giris.php', 'otologin', 'otologin.php',
    'otologin-link', 'otologin-link.php',
  ]);
  if (blocked.has(base)) return '';
  return path + (query ? '?' + query : '');
}

export function gmPanelGirisUrlWithNext(requestUri) {
  const next = gmPanelSafeLoginNext(requestUri);
  if (!next) return '/panel/giris';
  return '/panel/giris?next=' + encodeURIComponent(next);
}
