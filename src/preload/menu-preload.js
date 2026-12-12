'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * SameSite=Lax oturum çerezi gm-ui:// kaynaklı fetch’te gitmez.
 * Panel API istekleri Electron session üzerinden yapılır.
 */
contextBridge.exposeInMainWorld('GmHost', {
  panelFetch: (payload) => ipcRenderer.invoke('gm-panel-fetch', payload),
  isHost: true,
  /** true = panel-ui gm-media:// yerel önbellek kullanabilir */
  mediaCache: true,
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (payload) => ipcRenderer.invoke('save-settings', payload),
  openSetupWizard: () => ipcRenderer.invoke('open-setup-wizard'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  prefetchMedia: (urls) => ipcRenderer.invoke('gm-prefetch-media', urls),
  warmPrintRaster: (job) => ipcRenderer.invoke('gm-warm-print-raster', job),
  /** data/offline — bootstrap / masalar board / outbox */
  offlineSnapshotGet: (key) => ipcRenderer.invoke('gm-offline-snapshot-get', key),
  offlineSnapshotSet: (key, data) =>
    ipcRenderer.invoke('gm-offline-snapshot-set', { key, data }),
  /** Mutfak yazıcısına anında bas (ajan/kuyruk yok) */
  printLocal: (job) => ipcRenderer.invoke('gm-print-local', job),
  /** Pavo POS IP'ye doğrudan satış (fis kuyruğu yok — aynı LAN) */
  pavoSale: (payload) => ipcRenderer.invoke('gm-pavo-sale', payload),
  pavoSaleAbort: () => ipcRenderer.invoke('gm-pavo-sale-abort'),
  /** POS odeme ilerleme (GetSaleResult / LastProcessedSale) */
  onPavoSaleProgress: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_e, detail) => {
      try {
        handler(detail || {});
      } catch (_) {
        /* ignore */
      }
    };
    ipcRenderer.on('gm-pavo-sale-progress', listener);
    return () => {
      try {
        ipcRenderer.removeListener('gm-pavo-sale-progress', listener);
      } catch (_) {
        /* ignore */
      }
    };
  },
  /** Dashboard: UI + setup güncellemesi kontrol / uygula */
  checkUpdates: (opts) => ipcRenderer.invoke('gm-check-updates', opts || {}),
  listPrinters: () => ipcRenderer.invoke('gm-list-printers'),
  servicesStatus: () => ipcRenderer.invoke('gm-services-status'),
  restartService: (name) => ipcRenderer.invoke('gm-restart-service', name),
  lanPairStart: () => ipcRenderer.invoke('gm-lan-pair-start'),
  lanPairStatus: () => ipcRenderer.invoke('gm-lan-pair-status'),
  lanPairCancel: () => ipcRenderer.invoke('gm-lan-pair-cancel'),
  allowGeolocationOnce: () => ipcRenderer.invoke('gm-geo-allow-once'),
  lanDevices: () => ipcRenderer.invoke('gm-lan-devices'),
  lanDeviceRevoke: (id) => ipcRenderer.invoke('gm-lan-device-revoke', id),
  lanBroadcast: (type, extra) =>
    ipcRenderer.invoke('gm-lan-broadcast', Object.assign({ type: type }, extra && typeof extra === 'object' ? extra : {})),
  onLanHubEvent: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_e, detail) => {
      try {
        handler(detail || {});
      } catch (_) {
        /* ignore */
      }
    };
    ipcRenderer.on('gm-lan-hub-event', listener);
    return () => {
      try {
        ipcRenderer.removeListener('gm-lan-hub-event', listener);
      } catch (_) {
        /* ignore */
      }
    };
  },
  /** Yerel müşteri ekranı (2. monitör) */
  pushCustomerDisplay: (payload) => ipcRenderer.invoke('gm-customer-display-push', payload || {}),
  getCustomerDisplay: () => ipcRenderer.invoke('gm-customer-display-get'),
  pickCustomerDisplayVideo: () => ipcRenderer.invoke('gm-customer-display-pick-video'),
  clearCustomerDisplayVideo: () => ipcRenderer.invoke('gm-customer-display-clear-video'),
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
  /** Beko Token X Connect Wire Hub (IntegrationHub localhost) */
  restartBekoWireHub: () => ipcRenderer.invoke('gm-beko-wire-hub-restart'),
  bekoWireHubStatus: () => ipcRenderer.invoke('gm-beko-wire-hub-status'),
  /** Personel PIN geçişi — uygulama kapanınca da kalsın */
  personelOverrideGet: () => ipcRenderer.sendSync('gm-personel-override-get'),
  personelOverrideSet: (data) => ipcRenderer.sendSync('gm-personel-override-set', data || {}),
  getOkcCihaz: (opts) => ipcRenderer.invoke('gm-okc-cihaz-get', opts || {}),
  syncOkcFromPanel: () => ipcRenderer.invoke('gm-okc-sync-from-panel'),
  saveOkcCihaz: (payload) => ipcRenderer.invoke('gm-okc-cihaz-save', payload),
  testBekoCloud: (payload) => ipcRenderer.invoke('gm-beko-cloud-test', payload || {}),
  /** 3D / Paynkolay hosted form — ayrı pencerede (gm-ui CSP yok) */
  openPaymentHtml: (html) => ipcRenderer.invoke('gm-open-payment-html', html),
  onPaymentClosed: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_e, detail) => {
      try {
        handler(detail || {});
      } catch (_) {
        /* ignore */
      }
    };
    ipcRenderer.on('gm-payment-closed', listener);
    return () => {
      try {
        ipcRenderer.removeListener('gm-payment-closed', listener);
      } catch (_) {
        /* ignore */
      }
    };
  },
});
