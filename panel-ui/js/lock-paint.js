/**
 * İlk boya: kilit HTML'i açık gelir. PIN sonrası reload'da gizle (CSP inline script yok).
 */
(function () {
  'use strict';
  try {
    if (sessionStorage.getItem('gm-personel-boot-unlocked') !== '1') return;
    var o = document.getElementById('gmPersonelLockOverlay');
    if (o) o.classList.remove('open');
    document.documentElement.classList.remove('gm-personel-lock-active');
  } catch (e) {
    /* ignore */
  }
})();
