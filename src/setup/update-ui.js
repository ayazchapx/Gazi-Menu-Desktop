'use strict';

const path = require('path');
const fs = require('fs');
const { BrowserWindow, screen } = require('electron');

let updateWin = null;

function resolveLogoPath(appPath) {
  const candidates = [
    path.join(appPath, 'assets', 'favicon.png'),
    path.join(appPath, 'assets', 'favicon.ico'),
    path.join(__dirname, '..', '..', 'assets', 'favicon.png'),
    path.join(__dirname, '..', '..', 'assets', 'favicon.ico'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch (_) {
      /* ignore */
    }
  }
  return '';
}

function resolveUpdateHtml(appPath) {
  const candidates = [
    path.join(appPath, 'renderer', 'update', 'index.html'),
    path.join(__dirname, '..', '..', 'renderer', 'update', 'index.html'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch (_) {
      /* ignore */
    }
  }
  return '';
}

/**
 * Samsung tarzı güncelleme penceresi — CMD / boş ekran yok.
 */
function showUpdateWindow(opts = {}) {
  const { app } = require('electron');
  const appPath = app.getAppPath();
  const html = resolveUpdateHtml(appPath);
  if (!html) {
    console.error('[GaziMenu] update UI html yok');
    return null;
  }

  if (updateWin && !updateWin.isDestroyed()) {
    try {
      updateWin.show();
      updateWin.focus();
    } catch (_) {
      /* ignore */
    }
    setUpdateProgress(opts);
    return updateWin;
  }

  const wa = screen.getPrimaryDisplay().workArea;
  const width = Math.min(420, Math.max(360, wa.width - 80));
  const height = Math.min(460, Math.max(400, Math.floor(wa.height * 0.55)));

  updateWin = new BrowserWindow({
    width,
    height,
    x: Math.round(wa.x + (wa.width - width) / 2),
    y: Math.round(wa.y + (wa.height - height) / 2),
    show: false,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    transparent: false,
    backgroundColor: '#070d18',
    title: 'Gazi Menü Güncelleme',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      devTools: false,
    },
  });

  updateWin.setMenuBarVisibility(false);
  updateWin.once('ready-to-show', () => {
    try {
      updateWin.show();
      updateWin.focus();
    } catch (_) {
      /* ignore */
    }
  });
  updateWin.on('closed', () => {
    updateWin = null;
  });

  const logo = resolveLogoPath(appPath);
  updateWin.loadFile(html).then(() => {
    setUpdateProgress({
      ...opts,
      logo: logo ? 'file:///' + logo.replace(/\\/g, '/') : '',
    });
  }).catch((e) => {
    console.error('[GaziMenu] update UI load:', e.message || e);
  });

  return updateWin;
}

function setUpdateProgress(opts = {}) {
  if (!updateWin || updateWin.isDestroyed()) return;
  const payload = {
    status: opts.status || opts.message || '',
    percent: opts.percent != null ? opts.percent : -1,
    version: opts.version || '',
    logo: opts.logo || '',
  };
  const js = `window.setUpdateUI && window.setUpdateUI(${JSON.stringify(payload)})`;
  updateWin.webContents.executeJavaScript(js, true).catch(() => {});
}

function closeUpdateWindow() {
  if (!updateWin || updateWin.isDestroyed()) {
    updateWin = null;
    return;
  }
  try {
    updateWin.close();
  } catch (_) {
    /* ignore */
  }
  updateWin = null;
}

function getUpdateWindow() {
  return updateWin && !updateWin.isDestroyed() ? updateWin : null;
}

module.exports = {
  showUpdateWindow,
  setUpdateProgress,
  closeUpdateWindow,
  getUpdateWindow,
  resolveLogoPath,
};
