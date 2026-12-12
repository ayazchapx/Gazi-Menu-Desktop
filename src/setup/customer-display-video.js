'use strict';

const fs = require('fs');
const path = require('path');
const { dialog } = require('electron');
const { loadSettings, saveSettings } = require('./settings');

const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.mkv', '.m4v', '.avi']);

function customerDisplayDir(userDataPath) {
  const root =
    path.basename(userDataPath).toLowerCase() === 'data'
      ? userDataPath
      : path.join(userDataPath, 'data');
  return path.join(root, 'customer-display');
}

function clearDirFiles(dir) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    try {
      fs.unlinkSync(path.join(dir, name));
    } catch (_) {
      /* ignore */
    }
  }
}

function resolveVideoPath(userDataPath) {
  const settings = loadSettings(userDataPath);
  const p = String(settings.customerDisplayVideoPath || '').trim();
  if (!p) return '';
  try {
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  } catch (_) {
    /* ignore */
  }
  return '';
}

function getCustomerDisplayVideoMeta(userDataPath) {
  const filePath = resolveVideoPath(userDataPath);
  const settings = loadSettings(userDataPath);
  if (!filePath) {
    return {
      videoUrl: '',
      videoName: '',
      videoPath: '',
    };
  }
  return {
    videoUrl: 'gm-media://local/__gm/customer-video',
    videoName: String(settings.customerDisplayVideoName || path.basename(filePath)),
    videoPath: filePath,
  };
}

async function pickCustomerDisplayVideo(userDataPath, parentWindow) {
  const result = await dialog.showOpenDialog(parentWindow || undefined, {
    title: 'Müşteri ekranı reklam videosu',
    properties: ['openFile'],
    filters: [
      { name: 'Video', extensions: ['mp4', 'webm', 'mov', 'mkv', 'm4v'] },
      { name: 'Tümü', extensions: ['*'] },
    ],
  });
  if (result.canceled || !result.filePaths || !result.filePaths[0]) {
    return { ok: false, cancelled: true };
  }
  const src = result.filePaths[0];
  const ext = path.extname(src).toLowerCase();
  if (!VIDEO_EXTS.has(ext)) {
    return { ok: false, error: 'Desteklenmeyen video formatı (mp4 / webm / mov önerilir)' };
  }
  const dir = customerDisplayDir(userDataPath);
  fs.mkdirSync(dir, { recursive: true });
  clearDirFiles(dir);
  const dest = path.join(dir, 'ad' + ext);
  fs.copyFileSync(src, dest);
  const name = path.basename(src);
  saveSettings(userDataPath, {
    customerDisplayVideoPath: dest,
    customerDisplayVideoName: name,
  });
  return Object.assign({ ok: true }, getCustomerDisplayVideoMeta(userDataPath));
}

function clearCustomerDisplayVideo(userDataPath) {
  const dir = customerDisplayDir(userDataPath);
  clearDirFiles(dir);
  saveSettings(userDataPath, {
    customerDisplayVideoPath: '',
    customerDisplayVideoName: '',
  });
  return { ok: true, videoUrl: '', videoName: '', videoPath: '' };
}

module.exports = {
  getCustomerDisplayVideoMeta,
  pickCustomerDisplayVideo,
  clearCustomerDisplayVideo,
  resolveVideoPath,
};
