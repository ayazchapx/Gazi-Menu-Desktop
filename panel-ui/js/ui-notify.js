/**
 * Ortak bildirim — toast’ta siyah perde yok; onay diyalogları hafif.
 */
(function (window) {
  'use strict';

  function hasSwal() {
    return !!(window.Swal && typeof window.Swal.fire === 'function');
  }

  function mapIcon(icon) {
    var i = String(icon || 'info');
    if (i === 'red' || i === 'err' || i === 'error') return 'error';
    if (i === 'ok' || i === 'green') return 'success';
    if (i === 'warn') return 'warning';
    return i;
  }

  /**
   * Kısa bildirim — arka plan karartılmaz, ekran kilitlenmez.
   */
  function toast(msg, icon, opts) {
    opts = opts || {};
    if (!hasSwal()) return Promise.resolve();
    return window.Swal.fire(
      Object.assign(
        {
          toast: true,
          position: opts.position || 'top-end',
          icon: mapIcon(icon),
          title: String(msg || ''),
          showConfirmButton: false,
          timer: opts.timer != null ? opts.timer : 2200,
          timerProgressBar: true,
          backdrop: false,
          allowOutsideClick: true,
          allowEscapeKey: true,
          stopKeydownPropagation: false,
          heightAuto: false,
          customClass: {
            popup: 'gm-notify-toast',
            container: 'gm-notify-toast-wrap',
          },
        },
        opts.extra || {}
      )
    );
  }

  /** Onay / form — hafif perde, profesyonel popup */
  function dialog(opts) {
    opts = opts || {};
    if (!hasSwal()) return Promise.resolve({ isConfirmed: false });
    var custom = opts.customClass || {};
    return window.Swal.fire(
      Object.assign(
        {
          heightAuto: false,
          backdrop: true,
          customClass: Object.assign(
            {
              popup: 'gm-notify-dialog',
              container: 'gm-notify-dialog-wrap',
              confirmButton: 'gm-notify-confirm',
              cancelButton: 'gm-notify-cancel',
            },
            custom
          ),
          buttonsStyling: true,
        },
        opts
      )
    );
  }

  window.GmNotify = {
    toast: toast,
    dialog: dialog,
    success: function (msg, opts) {
      return toast(msg, 'success', opts);
    },
    error: function (msg, opts) {
      return toast(msg, 'error', opts);
    },
    info: function (msg, opts) {
      return toast(msg, 'info', opts);
    },
    warning: function (msg, opts) {
      return toast(msg, 'warning', opts);
    },
  };
})(window);
