'use strict';

/**
 * Headed Electron smoke: opens a real BrowserWindow, loads panel-ui,
 * paints an abonelik fixture, checks computed contrast, then exits.
 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'tests', '_out');
const htmlFile = path.join(root, 'panel-ui', 'index.html');

app.setPath('userData', path.join(os.tmpdir(), 'gm-electron-smoke'));
app.commandLine.appendSwitch('disable-http-cache');

function fail(msg) {
  process.stdout.write('GM_ELECTRON_SMOKE ' + JSON.stringify({ ok: false, error: String(msg) }) + '\n');
  app.exit(1);
}

app.whenReady().then(async () => {
  if (!fs.existsSync(htmlFile)) {
    fail('panel-ui/index.html yok');
    return;
  }

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: true,
    backgroundColor: '#0a1f3f',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  try {
    await win.loadFile(htmlFile);
    await new Promise((r) => setTimeout(r, 400));

    const result = await win.webContents.executeJavaScript(
      `(() => {
        document.documentElement.classList.add('gm-kiosk-otologin-nav');
        document.documentElement.setAttribute('data-kiosk-theme', 'pro');
        document.body.className = 'gm-pro-abonelik-body gm-route-fullscreen gm-pro-light-shell';
        document.body.innerHTML =
          '<div class="gm-pro-abonelik">' +
          '<header class="gm-pro-ay-header"><span class="gm-pro-ay-brand">GAZİ<span>MENU</span></span></header>' +
          '<div class="gm-pro-page-body p-8">' +
          '<article class="bg-white rounded-2xl border p-5">' +
          '<h2>Paket seçenekleri</h2>' +
          '<p class="text-slate-600" id="gm-smoke-muted">Aylık fiyat</p>' +
          '<button type="button" class="bg-slate-900 text-white" id="gm-smoke-btn">Bu pakete geç</button>' +
          '<p class="text-white" id="gm-smoke-stray">Kart içi text-white</p>' +
          '</article>' +
          '<div class="rounded-[28px] p-5 text-white" id="gm-smoke-grad" style="background:linear-gradient(135deg,#4f46e5,#7c3aed);margin-top:16px">Ödül</div>' +
          '</div></div>';
        const rgb = (el) => (el ? getComputedStyle(el).color : '');
        const bg = (el) => (el ? getComputedStyle(el).backgroundColor : '');
        const sheets = [...document.styleSheets].map((s) => String(s.href || ''));
        return {
          title: document.title,
          visibleCss: sheets.some((h) => h.includes('pro-abonelik')),
          bodyClass: document.body.className,
          h2: rgb(document.querySelector('h2')),
          muted: rgb(document.getElementById('gm-smoke-muted')),
          btn: rgb(document.getElementById('gm-smoke-btn')),
          btnBg: bg(document.getElementById('gm-smoke-btn')),
          stray: rgb(document.getElementById('gm-smoke-stray')),
          grad: rgb(document.getElementById('gm-smoke-grad')),
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
        };
      })()`,
      true
    );

    fs.mkdirSync(outDir, { recursive: true });
    const png = await win.webContents.capturePage();
    const shot = path.join(outDir, 'electron-abonelik.png');
    fs.writeFileSync(shot, png.toPNG());

    const payload = {
      ok: true,
      visible: win.isVisible(),
      shot: path.relative(root, shot).replace(/\\/g, '/'),
      ...result,
    };
    process.stdout.write('GM_ELECTRON_SMOKE ' + JSON.stringify(payload) + '\n');
    app.exit(0);
  } catch (e) {
    fail(e && e.message ? e.message : e);
  }
});

app.on('window-all-closed', () => {
  /* smoke exits explicitly */
});
