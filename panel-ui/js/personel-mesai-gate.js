/**
 * Personel mesai — QR giriş zorunluluğu (modül açıksa).
 * Gün sonu / iş günü kapısı ile aynı yerde çağrılır.
 */
(function (window) {
  'use strict';

  function api() {
    return window.GmLocalApi;
  }

  function toast(msg) {
    if (window.Swal) {
      return window.Swal.fire({
        title: 'Lütfen önce giriş yapın',
        text: msg || 'İş yeri QR kodunu okutmadan işlem yapılamaz.',
        icon: 'warning',
        confirmButtonText: 'Tamam',
        confirmButtonColor: '#4f46e5',
      }).then(function () {
        return false;
      });
    }
    if (window.GmNotify) window.GmNotify.toast(msg || 'Lütfen önce giriş yapın', 'warning');
    else if (window.alert) window.alert(msg || 'Lütfen önce giriş yapın');
    return Promise.resolve(false);
  }

  function ensureCheckedIn() {
    var a = api();
    if (!a || typeof a.postForm !== 'function') return Promise.resolve(true);
    return a
      .postForm('/islem/personel-mesai-islem.php', { islem: 'durum' }, { timeoutMs: 8000 })
      .then(function (d) {
        if (!d || d.ok === false || d.durum === 'hata') return true;
        var aktif = d.aktif === true || d.aktif === 1 || d.aktif === '1';
        if (!aktif) return true;
        if (!d.yazma_engel) return true;
        return toast(d.yazma_engel);
      })
      .catch(function () {
        return true;
      });
  }

  window.GmPersonelMesai = {
    ensureCheckedIn: ensureCheckedIn,
  };
})(window);
