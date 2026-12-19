import { app, BrowserWindow, dialog, Menu, protocol, shell } from 'electron';
import { dirname, join, resolve } from 'node:path';
import { createArchive, origin, scheme } from './archive-api.mjs';

protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let window;
let archive;
let quitting = false;
const mac = process.platform === 'darwin';

function showWindow() {
  if (window) {
    if (window.isMinimized()) window.restore();
    window.focus();
    return;
  }
  window = new BrowserWindow({
    title: '探索者アーカイブ',
    width: 1250, height: 890, minWidth: 620, minHeight: 500,
    backgroundColor: '#10171a',
    autoHideMenuBar: true,
    show: false,
    ...(mac ? {} : { icon: join(app.getAppPath(), 'assets', 'app.ico') }),
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  if (!mac) window.setMenu(null);
  window.once('ready-to-show', () => window?.show());
  window.on('closed', () => { window = null; });
  window.webContents.on('will-navigate', (event, legacyUrl) => {
    if ((event.url ?? legacyUrl) !== origin + '/') event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const target = new URL(url);
      if (['https:', 'http:'].includes(target.protocol) && !target.username && !target.password) {
        void shell.openExternal(target.href).catch(() => {});
      }
    } catch { /* Ignore non-URL popup targets. */ }
    return { action: 'deny' };
  });
  window.webContents.on('will-prevent-unload', event => {
    const selection = dialog.showMessageBoxSync(window, {
      type: 'warning',
      message: '未保存の変更があります。',
      detail: '変更を破棄して画面を閉じますか？',
      buttons: ['編集に戻る', '破棄して閉じる'],
      defaultId: 0,
      cancelId: 0,
    });
    if (selection === 1) event.preventDefault();
  });
  void window.loadURL(origin + '/').catch(error => {
    console.error(error);
    dialog.showErrorBox('探索者アーカイブ', 'アプリ画面を開けませんでした。\n' + error.message);
    app.quit();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  if (process.platform === 'win32') app.setAppUserModelId('jp.local.investigator.archive');
  app.on('second-instance', () => { if (archive) showWindow(); });
  app.on('activate', () => { if (archive && !quitting) showWindow(); });
  void app.whenReady().then(() => {
    const home = mac
      ? join(app.getPath('appData'), 'InvestigatorArchive')
      : process.env.PORTABLE_EXECUTABLE_DIR || (app.isPackaged ? dirname(process.execPath) : app.getAppPath());
    archive = createArchive(resolve(process.env.TRPG_DATA_DIR || join(home, 'data')), {
      getDefaultBrowser: () => app.getApplicationInfoForProtocol('https://iachara.com/'),
      openExternal: url => shell.openExternal(url),
    });
    protocol.handle(scheme, archive.handle);
    if (mac) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]));
    showWindow();
  }).catch(error => {
    console.error(error);
    dialog.showErrorBox('探索者アーカイブ', 'アプリを起動できませんでした。\n' + error.message);
    app.quit();
  });
  app.on('window-all-closed', () => { if (!mac) app.quit(); });
  app.on('before-quit', event => {
    if (quitting || !archive) return;
    event.preventDefault();
    quitting = true;
    void archive.close().catch(error => console.error(error.message)).finally(() => app.quit());
  });
}
