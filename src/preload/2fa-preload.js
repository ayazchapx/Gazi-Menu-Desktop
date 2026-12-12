'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gazi2fa', {
  submit: (kod) => ipcRenderer.send('gm-2fa-kod', String(kod || '')),
});
