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
  handle('auditStatus',()=>libraryCall('auditStatus'));
  handle('pauseAudit',paused=>libraryCall('pauseAudit',paused===true));
  let audit=null;
  handle('auditCollection', async()=>{audit=await libraryCall('auditCollection');return audit;});
  handle('quarantineDuplicate', async (hash,path,keep)=>{
    const group=audit?.groups.find(g=>g.sha256===hash);
    if(!group||path===keep||!group.files.some(f=>f.path===path&&f.source==='personal')||!group.files.some(f=>f.path===keep))throw Error('Seleção fora da análise');
    const answer=await dialog.showMessageBox(window,{type:'warning',message:'Mover duplicado para quarentena?',detail:path+'\nPreservar: '+keep,buttons:['Cancelar','Mover'],defaultId:0,cancelId:0});
    if(answer.response!==1)return null;
    const result=await libraryCall('quarantineDuplicate',{path,keep,sha256:hash});audit=null;return result;
  });
  handle('restoreDuplicate',async()=>{
    const selection=await dialog.showOpenDialog(window,{title:'Selecione record.json da quarentena',properties:['openFile'],filters:[{name:'Registro',extensions:['json']}]});
    if(selection.canceled)return null;
    const parts=selection.filePaths[0].split(/[\\\\/]/);
    if(parts.pop()!=='record.json')throw Error('Registro inválido');
    const id=parts.pop();if(parts.pop()!=='.upstation-quarantine')throw Error('Pasta inválida');
    const root=parts.join(process.platform==='win32'?'\\\\':'/');
    const answer=await dialog.showMessageBox(window,{type:'question',message:'Restaurar arquivo sem sobrescrever o destino?',buttons:['Cancelar','Restaurar'],defaultId:0,cancelId:0});
    if(answer.response!==1)return null;
    return libraryCall('restoreDuplicate',root,id);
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
  let batch = null;
  handle('inspectBatch', async () => {
    batch = null;
    const selection = await dialog.showOpenDialog(window, {
      title: 'Importar documentos do mesmo equipamento',
      properties: ['openFile','multiSelections'],
      filters: [{name:'Material técnico',extensions:['pdf','cad','brd','pcb','bv','bvr','bdv','fz','tvw','cae']}],
    });
    if(selection.canceled)return null;
    const inspected=await libraryCall('inspectBatch',selection.filePaths);
    batch=inspected.entries;
    return inspected;
  });
  handle('inspectDroppedBatch', async paths => {
    batch=null;
    if(!Array.isArray(paths)||!paths.length||paths.length>50||paths.some(p=>typeof p!=='string'||p.length>32768))throw Error('Lote inválido');
    const inspected=await libraryCall('inspectBatch',paths);
    batch=inspected.entries;
    return inspected;
  });
  handle('organizeBatch', async fields => {
    if(!batch)throw Error('Selecione os documentos primeiro');
    const entries=batch; batch=null;
    const keys=['category','manufacturer','model','boardCode','revision','evidence'];
    if(!keys.every(k=>typeof fields?.[k]==='string'&&fields[k].trim()&&fields[k].length<=500))throw Error('Identificação incompleta');
    const identity=Object.fromEntries(keys.map(k=>[k,fields[k].trim()]));
    identity.evidence=[identity.evidence];identity.status='confirmed';
    const selection=await dialog.showOpenDialog(window,{title:'Raiz da biblioteca organizada',properties:['openDirectory','createDirectory']});
    if(selection.canceled)return null;
    const plan=await libraryCall('planBatch',entries,identity,selection.filePaths[0]);
    const detail=[...plan.proposed.map(p=>p.source+' → '+p.destination),...plan.existingDuplicates.map(p=>'Duplicado: '+p.existing),...plan.duplicates.map(p=>'Duplicado no lote: '+p)].join('\n');
    const answer=await dialog.showMessageBox(window,{type:'question',title:'Confirmar importação',message:plan.proposed.length+' novas cópias',detail,buttons:['Cancelar','Confirmar'],defaultId:0,cancelId:0});
    if(answer.response!==1)return null;
    return libraryCall('copyBatch',entries,identity,plan.root,plan);
  });
  createWindow();
});
app.on('second-instance', () => { if (window?.isMinimized()) window.restore(); window?.focus(); });
app.on('window-all-closed', () => app.quit());
