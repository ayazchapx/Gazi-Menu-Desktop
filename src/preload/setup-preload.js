'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gaziMenu', {
  getSetupInfo: () => ipcRenderer.invoke('get-setup-info'),
  getDisplayInfo: () => ipcRenderer.invoke('get-display-info'),
  runSetup: (payload) => ipcRenderer.invoke('run-setup', payload),
  requestSmsCode: (payload) => ipcRenderer.invoke('setup-request-sms', payload),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (payload) => ipcRenderer.invoke('save-settings', payload),
  closeWindow: () => ipcRenderer.invoke('close-window'),
  openSetupWizard: () => ipcRenderer.invoke('open-setup-wizard'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  onProgress: (cb) => {
    ipcRenderer.on('setup-progress', (_e, data) => cb(data));
  },
  onError: (cb) => {
    ipcRenderer.on('setup-error', (_e, msg) => cb(msg));
  },
});
