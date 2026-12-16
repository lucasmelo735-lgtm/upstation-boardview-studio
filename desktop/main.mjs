import { app, BrowserWindow, dialog, ipcMain, protocol, session } from 'electron';
import { Worker } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { openRecords } from './records.mjs';
import { extname, join } from 'node:path';

const origin = 'upstation://studio';
const home = origin + '/index.html';
protocol.registerSchemesAsPrivileged([{
  scheme: 'upstation', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
}]);

let window;
let library;
let nextCall = 0;
const pending = new Map();
const bundled = new Set(['index.html', 'app.js', 'formats.js', 'parser.js', 'des.js', 'worker.js', 'ui-dialog.js',
  'pdf-reader.js', 'library-ui.js', 'style.css', 'pdf-reader.css', 'library-ui.css']);
const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8' };
const policy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data:; worker-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function libraryCall(method, ...args) {
  return new Promise((resolve, reject) => {
    const id = ++nextCall;
    if (!library) return reject(Error('Biblioteca indisponível'));
    pending.set(id, { resolve, reject });
    library.postMessage({ id, method, args });
  });
}

function handle(name, action) {
  ipcMain.handle('library:' + name, (event, ...args) => {
    if (event.sender !== window?.webContents || event.senderFrame?.url !== home ||
        event.senderFrame !== event.sender.mainFrame) throw Error('Origem inválida');
    return action(...args);
  });
}

function createWindow() {
  window = new BrowserWindow({
    width: 1440, height: 920, minWidth: 740, minHeight: 560, autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  window.on('close', () => { window.webContents.session.flushStorageData(); });
  window.on('closed', () => { window = null; });
  void window.loadURL(home);
}

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_, reply) => reply({ cancel: true }));
  session.defaultSession.setPermissionRequestHandler((_, permission, reply) => reply(permission === 'clipboard-sanitized-write' || permission === 'clipboard-read'));
  session.defaultSession.setPermissionCheckHandler((_, permission, requestingOrigin) =>
    requestingOrigin === origin && ['clipboard-sanitized-write', 'clipboard-read'].includes(permission));
  protocol.handle('upstation', async request => {
    try {
      const url = new URL(request.url);
      const asset = decodeURIComponent(url.pathname.slice(1));
      if (url.host !== 'studio' || request.method !== 'GET' || asset.split('/').some(part => !part || part === '..' || part === '.') ||
          !/^[a-zA-Z0-9_./-]+$/.test(asset) ||
          !(bundled.has(asset) || /^vendor\/(?:pdfjs|boardloupe)\//.test(asset))) return new Response(null, { status: 404 });
      const bytes = await readFile(join(app.getAppPath(), asset));
      return new Response(bytes, { headers: {
        'Content-Type': mime[extname(asset)] ?? 'application/octet-stream',
        'Content-Security-Policy': policy,
        'X-Content-Type-Options': 'nosniff',
      } });
    } catch {
      return new Response(null, { status: 404 });
    }
  });

  library = new Worker(new URL('./library-worker.mjs', import.meta.url), { workerData: app.getPath('userData') });
  library.on('message', ({ id, result, error }) => {
    const request = pending.get(id);
    pending.delete(id);
    if (error) request?.reject(Error(error));
    else request?.resolve(result);
  });
  library.on('error', error => {
    library = null;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
    console.error(error);
  });
  const records = openRecords(app.getPath('userData'));
  handle('readRecord', records.read);
  handle('writeRecord', records.write);
  handle('list', () => libraryCall('listSources'));
  handle('folders', async type => {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'Adicionar pastas ao catálogo', properties: ['openDirectory', 'multiSelections'],
    });
    return canceled ? [] : libraryCall('addSources', filePaths, type);
  });
  handle('scan', () => libraryCall('scan'));
  handle('search', query => {
    if (typeof query !== 'string') throw Error('Consulta inválida');
    return libraryCall('search', query);
  });
  handle('open', (id, page) => {
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) ||
        (page !== null && (!Number.isSafeInteger(page) || page < 1))) throw Error('Documento inválido');
    return libraryCall('readDocument', id, page);
  });
  handle('organize', async (id, fields) => {
    const keys = ['manufacturer', 'model', 'boardCode', 'revision', 'evidence'];
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) ||
        !keys.every(key => typeof fields?.[key] === 'string' && fields[key].trim() && fields[key].length <= 500)) {
      throw Error('Preencha a identificação e a evidência');
    }
    const identity = Object.fromEntries(keys.map(key => [key, fields[key].trim()]));
    identity.evidence = [identity.evidence];
    identity.status = 'confirmed';
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'Pasta de destino da biblioteca UPStation', properties: ['openDirectory', 'createDirectory'],
    });
    if (canceled) return null;
    const item = await libraryCall('planCopy', id, identity, filePaths[0]);
    const { response } = await dialog.showMessageBox(window, {
      type: 'question', title: 'Confirmar organização', message: 'Copiar material para a biblioteca?',
      detail: item.source + '\n→ ' + item.destination, buttons: ['Cancelar', 'Copiar'], defaultId: 0, cancelId: 0,
    });
    if (response !== 1) return null;
    return libraryCall('copyDocument', id, identity, item.root, item);
  });
  createWindow();
});
app.on('second-instance', () => { if (window?.isMinimized()) window.restore(); window?.focus(); });
app.on('window-all-closed', () => app.quit());
