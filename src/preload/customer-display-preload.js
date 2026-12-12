'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * 2. monitör — yazdırma / panel / LAN IPC yok.
 */
contextBridge.exposeInMainWorld('GmHost', {
  isHost: true,
  isCustomerDisplay: true,
  getCustomerDisplay: () => ipcRenderer.invoke('gm-customer-display-get'),
  onCustomerDisplay: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_e, detail) => {
      try {
        handler(detail || {});
      } catch (_) {
        /* ignore */
      }
    };
    ipcRenderer.on('gm-customer-display', listener);
    return () => {
      try {
        ipcRenderer.removeListener('gm-customer-display', listener);
      } catch (_) {
        /* ignore */
      }
    };
  },
  onCustomerDisplayConfig: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_e, detail) => {
      try {
        handler(detail || {});
      } catch (_) {
        /* ignore */
      }
    };
    ipcRenderer.on('gm-customer-display-config', listener);
    return () => {
      try {
        ipcRenderer.removeListener('gm-customer-display-config', listener);
      } catch (_) {
        /* ignore */
      }
    };
  },
});
