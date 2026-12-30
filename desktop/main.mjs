import { app, BrowserWindow, dialog, ipcMain, protocol, session, screen, shell } from 'electron';
import { Worker } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { isRendererAsset } from './renderer-assets.mjs';
import { createArchiveService } from './archives.mjs';
import { shellFileArguments,readShellFile } from './shell-open.mjs';
import { openRecords } from './records.mjs';
import { extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

const origin = 'upstation://studio';
const home = origin + '/index.html';
protocol.registerSchemesAsPrivileged([{
  scheme: 'upstation', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
}]);

let window;
const shellQueue=[];
function enqueueShell(argv,cwd){
 for(const path of shellFileArguments(argv,cwd,{development:!app.isPackaged}))if(!shellQueue.includes(path)&&shellQueue.length<24)shellQueue.push(path);
 if(window&&!window.isDestroyed())window.webContents.send('library:shellFilesPending');
}

let library;
let nextCall = 0;
const archives=createArchiveService();
let archiveQuit=false;
const pending = new Map();
const mime = { '.png': 'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8' };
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

// Keep detached PDF windows reachable after monitor removal or work-area changes.
function recoverWindowBounds(){
 for(const win of BrowserWindow.getAllWindows()){
  if(win.isDestroyed()||win.isMinimized()||win.isMaximized()||win.isFullScreen())continue;
  const b=win.getBounds(),area=screen.getDisplayMatching(b).workArea;
  const width=Math.min(b.width,area.width),height=Math.min(b.height,area.height);
  const x=Math.max(area.x,Math.min(b.x,area.x+area.width-width));
  const y=Math.max(area.y,Math.min(b.y,area.y+area.height-height));
  if(x!==b.x||y!==b.y||width!==b.width||height!==b.height)win.setBounds({x,y,width,height});
 }
}
function createWindow() {
  window = new BrowserWindow({
    icon: join(import.meta.dirname, '..', 'assets', 'icon.png'),
    width: 1440, height: 920, minWidth: 740, minHeight: 560, autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
    },
  });
  window.webContents.setWindowOpenHandler(({url,features}) => {
    try {
      const target=new URL(url);
      const id=target.searchParams.get('id')||'';
      if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)||
         url!==origin+'/pdf-window.html?id='+id)return {action:'deny'};
      const options=new Map((features||'').split(',').map(part=>part.split('=')));
      const number=(key,fallback)=>{const raw=options.get(key);if(raw==null||raw.trim()==='')return fallback;const n=Number(raw);return Number.isFinite(n)?Math.round(n):fallback;};
      const x=number('left',number('x',null)),y=number('top',number('y',null));
      const display=x!==null&&y!==null?screen.getDisplayNearestPoint({x,y}):screen.getDisplayMatching(window.getBounds());
      const area=display.workArea;
      const width=Math.max(440,Math.min(area.width,number('width',1100))),height=Math.max(420,Math.min(area.height,number('height',840)));
      const position=x!==null&&y!==null?{x:Math.max(area.x,Math.min(area.x+area.width-width,x)),y:Math.max(area.y,Math.min(area.y+area.height-height,y))}:{};
      return {action:'allow',outlivesOpener:true,overrideBrowserWindowOptions:{width,height,...position,minWidth:440,minHeight:420,autoHideMenuBar:true,icon:join(import.meta.dirname,'..','assets','icon.png'),webPreferences:{preload:join(import.meta.dirname,'pdf-preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,webSecurity:true}}};
    } catch (error) {console.error('PDF window creation rejected:',error.message);return {action:'deny'};}
  });
  window.webContents.on('did-create-window',(child,details)=>{
    child.on('restore',recoverWindowBounds);
    child.on('unmaximize',recoverWindowBounds);
    child.on('leave-full-screen',recoverWindowBounds);
    child.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    // Permit only the initial, already validated PDF destination; block subsequent navigation.
    const initialURL=details.url;
    let initialNavigation=true;
    child.webContents.on('will-navigate',(event,url)=>{
      if(!initialNavigation||url!==initialURL)event.preventDefault();
    });
    child.webContents.once('did-finish-load',()=>{initialNavigation=false;});
    child.webContents.on('will-redirect',event=>event.preventDefault());
    child.webContents.on('did-fail-load',(_event,code,description,url,isMainFrame)=>{
      if(isMainFrame)console.error('Detached PDF load failed:',code,description,url);
    });
    child.webContents.on('will-attach-webview',event=>event.preventDefault());
    child.on('close',()=>child.webContents.session.flushStorageData());
  });
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  window.on('restore',recoverWindowBounds);
  window.on('unmaximize',recoverWindowBounds);
  window.on('leave-full-screen',recoverWindowBounds);
  window.on('close', () => { window.webContents.session.flushStorageData(); });
  window.webContents.on('will-prevent-unload',event=>{
    const response=dialog.showMessageBoxSync(window,{type:'warning',message:'Há alterações de sessão não salvas. Fechar mesmo assim?',buttons:['Continuar no Studio','Fechar sem salvar'],defaultId:0,cancelId:0});
    if(response===1)event.preventDefault();
  });
  window.on('closed', () => { window = null; });
  void window.loadURL(home);
}

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  enqueueShell(process.argv,process.cwd());
  handle('takeShellFile',async()=>{const path=shellQueue.shift();if(!path)return null;try{return await readShellFile(path);}catch(e){return {error:e.message};}});
  handle('openDataFolder',async()=>{const err=await shell.openPath(app.getPath('userData'));if(err)throw Error(err);return true;});
  screen.on('display-removed',recoverWindowBounds);
  screen.on('display-metrics-changed',recoverWindowBounds);
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_, reply) => reply({ cancel: true }));
  session.defaultSession.setPermissionRequestHandler((_, permission, reply) => reply(permission === 'clipboard-sanitized-write' || permission === 'clipboard-read'));
  session.defaultSession.setPermissionCheckHandler((_, permission, requestingOrigin) =>
    requestingOrigin === origin && ['clipboard-sanitized-write', 'clipboard-read'].includes(permission));
  protocol.handle('upstation', async request => {
    try {
      const url = new URL(request.url);
      const asset = decodeURIComponent(url.pathname.slice(1));
      if (url.host !== 'studio' || request.method !== 'GET' || !isRendererAsset(asset)) return new Response(null, { status: 404 });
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
  handle('listRepairBoards',()=>records.listRepairBoards());
  handle('readRepairJournal',hash=>records.readRepairJournal(hash));
  handle('listRecordBackups',(hash,type)=>records.listBackups(hash,type));
  handle('readRecord',async(hash,type)=>{
    const local=await records.read(hash,type);
    if(local!==null)return local;
    const config=await libraryCall('libraryConfiguration');
    if(!config.activePath)return null;
    const mirrored=await libraryCall('readMirroredRecord',hash,type);
    if(mirrored){
      const existing=await records.read(hash,type);
      if(existing!==null)return existing;
      await records.write(hash,type,JSON.stringify(mirrored,null,2));
    }
    return mirrored;
  });
  const mirrorPending=new Map();
  handle('writeRecord',async(hash,type,value)=>{
    await records.write(hash,type,value);
    const key=hash+':'+type;
    const task=(mirrorPending.get(key)||Promise.resolve()).catch(()=>{}).then(async()=>{
      const config=await libraryCall('libraryConfiguration');
      if(config.activePath)await libraryCall('mirrorRecord',hash,type,value);
    });
    mirrorPending.set(key,task);
    try{await task;}finally{if(mirrorPending.get(key)===task)mirrorPending.delete(key);}
  });
  handle('inspectArchive',(bytes,name)=>archives.inspect(bytes,name));
  handle('readArchive',(id,entry)=>{if(typeof id!=='string'||!Number.isSafeInteger(entry)||entry<0)throw Error('Seleção inválida');return archives.read(id,entry);});
  handle('closeArchive',id=>{if(id!==null&&typeof id!=='string')throw Error('Sessão inválida');return archives.close(id);});
  handle('list', () => libraryCall('listSources'));
  handle('configuration',()=>libraryCall('libraryConfiguration'));
  handle('selectEvidenceRoot',async()=>{const {canceled,filePaths}=await dialog.showOpenDialog(window,{title:'Selecionar pasta de fichas técnicas (Candidatos_UPStation)',properties:['openDirectory']});return canceled?null:libraryCall('setEvidenceRoot',filePaths[0]);});
  handle('disableEvidenceRoot',()=>libraryCall('setEvidenceRoot',null));
  handle('disable',()=>{if(organizing||inspecting)throw Error('Aguarde a operação de organização');return libraryCall('setActiveLibrary',null);});
  handle('reconnect',()=>{if(organizing||inspecting)throw Error('Aguarde a operação de organização');return libraryCall('reconnectLibrary');});
  handle('folders', async type => {
    if(organizing||inspecting)throw Error('Aguarde a operação de organização');
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'Selecionar pasta da biblioteca', properties: ['openDirectory','createDirectory'],
    });
    return canceled ? null : libraryCall('setActiveLibrary',filePaths[0]);
  });
  handle('auditStatus',()=>libraryCall('auditStatus'));
  handle('pauseAudit',paused=>libraryCall('pauseAudit',paused===true));
  let audit=null;
  handle('auditCollection', async()=>{audit=await libraryCall('auditCollection');return audit;});
  handle('quarantineDuplicate', async (hash,path,keep)=>{
    const group=audit?.groups.find(g=>g.sha256===hash);
    if(!group||path===keep||!group.files.some(f=>f.path===path&&f.source==='personal')||!group.files.some(f=>f.path===keep))throw Error('Seleção fora da análise');
    const answer=await dialog.showMessageBox(window,{type:'warning',message:'Mover duplicado para quarentena?',detail:path+'\nPreservar: '+keep+'\nA operação é reversível e não libera espaço em disco.',buttons:['Cancelar','Mover'],defaultId:0,cancelId:0});
    if(answer.response!==1)return null;
    const result=await libraryCall('quarantineDuplicate',{path,keep,sha256:hash});audit=null;return result;
  });
  handle('listQuarantine',()=>libraryCall('listQuarantine'));
  handle('restoreDuplicate',async(root,id)=>{
    const records=await libraryCall('listQuarantine');
    const record=records.find(r=>r.root===root&&r.id===id);
    if(!record)throw Error('Registro fora da quarentena');
    const answer=await dialog.showMessageBox(window,{type:'question',message:'Restaurar arquivo sem sobrescrever o destino?',detail:record.path,buttons:['Cancelar','Restaurar'],defaultId:0,cancelId:0});
    if(answer.response!==1)return null;
    return libraryCall('restoreDuplicate',root,id);
  });
  handle('scanStatus',()=>libraryCall('scanStatus'));
  handle('pauseScan',paused=>libraryCall('pauseScan',paused===true));
  handle('cancelScan',()=>libraryCall('cancelScan'));
  handle('scan', force => {if(organizing||inspecting)throw Error('Aguarde a operação de organização');return libraryCall('scan',force===true);});
  handle('reviewQueue',(offset,query='')=>{if(!Number.isSafeInteger(offset)||offset<0||typeof query!=='string'||query.length>240)throw Error('Consulta inválida');return libraryCall('reviewQueue',offset,query);});
  handle('reviewCandidates',(code,offset=0)=>{if(typeof code!=='string'||code.length>100||!Number.isSafeInteger(offset)||offset<0)throw Error('Consulta inválida');return libraryCall('reviewCandidates',code,offset);});
  handle('listCatalogArchives',(offset,query='')=>{if(!Number.isSafeInteger(offset)||offset<0||typeof query!=='string'||query.length>240)throw Error('Consulta inválida');return libraryCall('listCatalogArchives',offset,query);});
  handle('inspectCatalogArchive',(id,selection=null)=>{if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Compactado inválido');if(selection!==null&&(!selection||typeof selection.archiveSha256!=='string'||!/^[a-f0-9]{64}$/.test(selection.archiveSha256)||!Array.isArray(selection.ids)||selection.ids.length<1||selection.ids.length>100||selection.ids.some(v=>!Number.isSafeInteger(v)||v<0)||new Set(selection.ids).size!==selection.ids.length))throw Error('Seleção de compactado inválida');return libraryCall('inspectCatalogArchive',id,selection);});
  handle('bulkProposals',(offset,query='')=>{if(!Number.isSafeInteger(offset)||offset<0||typeof query!=='string'||query.length>240)throw Error('Consulta inválida');return libraryCall('bulkProposals',offset,query);});
  handle('searchPlates',(query,offset,keys=null,branch=[],documentType='all',facets={},graphical=false)=>{if(typeof query!=='string'||!Number.isSafeInteger(offset)||offset<0)throw Error('Consulta inválida');return libraryCall('searchPlates',query,offset,keys,branch,documentType,facets,graphical===true);});
  handle('browsePlateFolders',(branch,offset,query,documentType='all',graphical=false)=>libraryCall('browsePlateFolders',branch,offset,query,documentType,graphical===true));
  handle('readSchematicEvidence',(id,hash)=>libraryCall('readSchematicEvidence',id,hash));
  handle('openEquipmentFolder',async(id,sha256)=>{
    const folder=await libraryCall('equipmentFolder',id,sha256);
    const error=await shell.openPath(folder);if(error)throw Error(error);return true;
  });
  handle('listExclusions',()=>libraryCall('listExclusions'));
  handle('excludeCatalog',(id,sha256,scope)=>{if(typeof id!=='string'||! /^[a-f0-9-]{36}$/.test(id)||typeof sha256!=='string'||! /^[a-f0-9]{64}$/.test(sha256)||!['document','folder'].includes(scope))throw Error('Seleção inválida');return libraryCall('excludeCatalog',id,sha256,scope);});
  handle('restoreCatalog',id=>{if(typeof id!=='string'||! /^[a-f0-9-]{36}$/.test(id))throw Error('Exclusão inválida');return libraryCall('restoreCatalog',id);});
  handle('linkEquipment',(ids,identity)=>libraryCall('linkEquipment',ids,identity));
  handle('unlinkEquipment',id=>{if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Vínculo inválido');return libraryCall('unlinkEquipment',id);});
  handle('search', query => {
    if (typeof query !== 'string') throw Error('Consulta inválida');
    return libraryCall('search', query);
  });
  handle('open', (id, page) => {
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) ||
        (page !== null && (!Number.isSafeInteger(page) || page < 1))) throw Error('Documento inválido');
    return libraryCall('readDocument', id, page);
  });
  handle('addCompatibleModels',(id,models)=>{
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Documento inválido');
    return libraryCall('addCompatibleModels',id,models);
  });
  handle('candidateRecords',(id,hash)=>{if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Documento inválido');return libraryCall('readCandidateRecords',id,hash);});
  handle('equipmentRecordsByHash',hash=>{
    if(typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))throw Error('SHA-256 inválido');
    return libraryCall('readEquipmentRecordsByHash',hash);
  });
  handle('equipmentByHash', hash=>{
    if(typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))throw Error('SHA-256 inválido');
    return libraryCall('readEquipmentByHash',hash);
  });
  handle('equipment', (id,selectedOnly=false)=>{
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Documento inválido');
    return libraryCall('readEquipment',id,selectedOnly===true);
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
  let batch=null,inspecting=false,organizing=false,bulkProgress=null,bulkCancel=false;
  async function inspect(paths){
    const inspected=await libraryCall('inspectBatch',paths);
    batch={id:randomUUID(),entries:inspected.entries};
    return {...inspected,batchId:batch.id};
  }
  handle('inspectOpenedDocument',async path=>{
    if(typeof path!=='string'||!path||path.length>32768)throw Error('Documento inválido');
    const config=await libraryCall('libraryConfiguration');
    if(!config.activePath)return null;
    if(inspecting||organizing)return null;
    inspecting=true;
    try{
      const result=await libraryCall('inspectOpenedDocument',path);
      if(!result||result.alreadyCataloged)return null;
      batch={id:randomUUID(),entries:result.entries,activePath:config.activePath};
      return {...result,batchId:batch.id};
    }finally{inspecting=false;}
  });
  handle('inspectOpenedDocuments',async paths=>{
    if(!Array.isArray(paths)||!paths.length||paths.length>50||paths.some(p=>typeof p!=='string'||!p||p.length>32768))throw Error('Lote inválido (até 50 documentos)');
    const config=await libraryCall('libraryConfiguration');if(!config.activePath)return null;
    if(inspecting||organizing)throw Error('Importação em andamento');
    inspecting=true;batch=null;
    try{
      const result=await libraryCall('inspectOpenedDocuments',[...new Set(paths)]);
      if(!result||result.alreadyCataloged)return null;
      batch={id:randomUUID(),entries:result.entries,activePath:config.activePath};
      return {...result,batchId:batch.id};
    }finally{inspecting=false;}
  });
  handle('inspectCatalogDocument',async id=>{
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Documento inválido');
    if(inspecting||organizing)throw Error('Importação em andamento');
    inspecting=true;batch=null;
    try{
      const config=await libraryCall('libraryConfiguration');
      if(!config.activePath)throw Error('Configure a pasta da biblioteca primeiro');
      const result=await libraryCall('inspectCatalogDocument',id);
      batch={id:randomUUID(),entries:result.entries,activePath:config.activePath};
      return {...result,batchId:batch.id};
    }finally{inspecting=false;}
  });
  handle('inspectCatalogBatch',async (selection,completeFolder=false)=>{
    if(inspecting||organizing)throw Error('Importação em andamento');
    inspecting=true;batch=null;
    try{
      const config=await libraryCall('libraryConfiguration');
      if(!config.activePath)throw Error('Configure a pasta da biblioteca primeiro');
      const result=await libraryCall('inspectCatalogBatch',selection);
      batch={id:randomUUID(),entries:result.entries,activePath:config.activePath,completeFolder:completeFolder===true};
      return {...result,batchId:batch.id,completeFolder:batch.completeFolder};
    }finally{inspecting=false;}
  });
  handle('inspectBatch', async () => {
    if(inspecting||organizing)throw Error('Importação em andamento');
    inspecting=true;batch=null;
    try{
      const selection=await dialog.showOpenDialog(window,{title:'Importar documentos do mesmo equipamento',properties:['openFile','multiSelections'],filters:[{name:'Material técnico',extensions:['pdf','cad','brd','pcb','bv','bvr','bdv','fz','tvw','cae']}]});
      return selection.canceled?null:await inspect(selection.filePaths);
    }finally{inspecting=false;}
  });
  handle('inspectDroppedBatch', async paths => {
    if(inspecting||organizing)throw Error('Importação em andamento');
    if(!Array.isArray(paths)||!paths.length||paths.length>50||paths.some(p=>typeof p!=='string'||p.length>32768))throw Error('Lote inválido');
    inspecting=true;batch=null;
    try{return await inspect(paths);}finally{inspecting=false;}
  });
  handle('bulkStatus',()=>bulkProgress);
  handle('cancelBulk',async()=>{if(!bulkProgress)return false;bulkCancel=true;await libraryCall('cancelOrganization');return true;});
  handle('organizeBulk',async (selections,queueOnly=false)=>{
    if(inspecting||organizing)throw Error('Importação em andamento');
    if(!Array.isArray(selections)||!selections.length||selections.length>50||selections.some(s=>typeof s?.code!=='string'||!/^[a-z0-9]{1,100}$/i.test(s.code)||!Array.isArray(s.documents)||!s.documents.length||s.documents.length>50||s.documents.some(d=>typeof d?.id!=='string'||!/^[a-f0-9-]{36}$/.test(d.id)||typeof d.sha256!=='string'||!/^[a-f0-9]{64}$/.test(d.sha256))))throw Error('Selecione até 50 propostas distintas e verificadas');
    organizing=true;batch=null;bulkCancel=false;bulkProgress={phase:'planning',completed:0,total:selections.length};
    try{
      const config=await libraryCall('libraryConfiguration');
      if(!config.activePath)throw Error('Configure a pasta da biblioteca primeiro');
      const prepared=await libraryCall('prepareBulk',selections,config.activePath);
      if(bulkCancel)return null;bulkProgress.phase='confirmation';
      const detail=prepared.map(({code,plan})=>[code+' — '+plan.folder,...plan.proposed.map(p=>p.source+' → '+p.destination),...plan.existingDuplicates.map(p=>'Já existe: '+p.existing),...(plan.technicalCopies||[]).map(p=>'Registro: '+p.source+' → '+p.destination),...(plan.technicalWarnings||[]).map(w=>'Aviso: '+w)].join('\n')).join('\n\n');
      const answer=await dialog.showMessageBox(window,{type:'question',title:'Confirmar organização em massa',message:'Confirme visualmente as '+prepared.length+' identidades e a compatibilidade dos documentos. O acervo original não será alterado.',detail,buttons:['Cancelar','Confirmar cópias'],defaultId:0,cancelId:0});
      if(answer.response!==1||bulkCancel)return null;
      const ids=await libraryCall('enqueueOrganization',config.activePath,prepared);
      if(queueOnly===true)return {queued:ids.length,completed:[],warnings:[]};
      bulkProgress.phase='copying';
      const completed=[],warnings=[];
      for(const [i,{code}] of prepared.entries()){
        if(bulkCancel)return {completed,warnings,stopped:code,cancelled:true};
        bulkProgress.current=code;
        try{
          if((await libraryCall('libraryConfiguration')).activePath!==config.activePath)throw Error('Pasta da biblioteca alterada');
          const item=await libraryCall('runOrganizationItem',config.activePath,ids[i]);
          if(!item||item.state!=='done')return {completed,warnings,stopped:code,cancelled:item?.state==='pending',error:item?.error||'Consulte a fila persistente'};
          const result=item.result;
          completed.push({code,folder:result.folder,copies:result.copied.length,duplicates:result.existingDuplicates.length+result.duplicates.length});
          bulkProgress.completed=completed.length;
          warnings.push(...(result.indexWarnings||[]),...(result.technicalWarnings||[]));
        }catch(e){return {completed,warnings,stopped:code,error:e.message};}
      }
      return {completed,warnings};
    }finally{organizing=false;bulkProgress=null;bulkCancel=false;}
  });
  // The renderer only supplies catalogue IDs and SHA-256 selections. Plans
  // are reconstructed in the worker, then approved through a native dialog.
  handle('archiveProposals',async(id,force=false)=>{
    if(inspecting||organizing||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Compactado inválido ou biblioteca ocupada');
    inspecting=true;batch=null;try{return await libraryCall('archiveProposals',id,force===true);}finally{inspecting=false;}
  });
  handle('cancelArchiveAnalysis',()=>libraryCall('cancelArchiveAnalysis'));
  handle('organizationQueue',async(offset=0)=>{
    const {activePath}=await libraryCall('libraryConfiguration');return activePath?libraryCall('organizationQueue',activePath,offset):{counts:{},rows:[],total:0};
  });
  handle('dismissOrganization',async(id)=>{
    if(organizing||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Operação inválida');
    const {activePath}=await libraryCall('libraryConfiguration');
    const answer=await dialog.showMessageBox(window,{type:'question',message:'Retirar plano da fila? Nenhum arquivo existente será apagado.',buttons:['Cancelar','Retirar'],defaultId:0,cancelId:0});
    return answer.response===1&&libraryCall('dismissOrganization',activePath,id);
  });
  handle('enqueueArchives',async selections=>{
    if(inspecting||organizing||!Array.isArray(selections)||!selections.length||selections.length>50||selections.some(s=>typeof s?.id!=='string'||!/^[a-f0-9-]{36}$/.test(s.id)||typeof s.code!=='string'||!/^[a-z0-9]{1,100}$/i.test(s.code)||!Array.isArray(s.documents)||s.documents.length>50||s.documents.some(d=>!Number.isSafeInteger(d.id)||d.id<0||typeof d.sha256!=='string'||!/^[a-f0-9]{64}$/.test(d.sha256))))throw Error('Seleção inválida');
    organizing=true;batch=null;
    try{
      const {activePath}=await libraryCall('libraryConfiguration');
      if(!activePath)throw Error('Configure a biblioteca');
      const prepared=await libraryCall('prepareArchiveQueue',selections,activePath);
      const detail=prepared.map(({code,plan})=>[code+' — '+plan.folder,...plan.proposed.map(p=>p.source+' → '+p.destination),...plan.existingDuplicates.map(p=>'Já existe: '+p.existing)].join('\n')).join('\n\n');
      const answer=await dialog.showMessageBox(window,{type:'question',title:'Confirmar fila de compactados',message:'Revisou a identidade e os documentos das '+prepared.length+' placas? Os originais permanecem intactos.',detail,buttons:['Cancelar','Aprovar planos'],defaultId:0,cancelId:0});
      if(answer.response!==1)return null;
      if((await libraryCall('libraryConfiguration')).activePath!==activePath)throw Error('Biblioteca alterada; revise novamente');
      return libraryCall('enqueueOrganization',activePath,prepared);
    }finally{organizing=false;}
  });
  handle('runOrganization',async()=>{
    if(inspecting||organizing)throw Error('Biblioteca ocupada');
    organizing=true;bulkCancel=false;bulkProgress={phase:'copying',completed:0,total:0};
    let completed=0;
    try{
      const {activePath}=await libraryCall('libraryConfiguration');
      if(!activePath)throw Error('Configure a biblioteca');
      const queue=await libraryCall('organizationQueue',activePath,0);bulkProgress.total=queue.counts.pending;
      while(!bulkCancel){
        if((await libraryCall('libraryConfiguration')).activePath!==activePath)throw Error('Biblioteca alterada');
        const item=await libraryCall('runOrganizationItem',activePath);
        if(!item)break;
        if(item.state!=='done')return {completed,stopped:item.code,error:item.error,cancelled:item.state==='pending'};
        completed++;bulkProgress.completed=completed;bulkProgress.current=item.code;
      }
      return {completed,cancelled:bulkCancel};
    }finally{organizing=false;bulkProgress=null;bulkCancel=false;}
  });
  handle('inspectArchiveBatch',async(id,selection)=>{
    if(inspecting||organizing)throw Error('Importação em andamento');
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||!selection||typeof selection.archiveSha256!=='string'||!/^[a-f0-9]{64}$/.test(selection.archiveSha256)||!Array.isArray(selection.ids)||selection.ids.length<1||selection.ids.length>50||selection.ids.some(v=>!Number.isSafeInteger(v)||v<0)||new Set(selection.ids).size!==selection.ids.length)throw Error('Selecione até 50 documentos da mesma placa');
    inspecting=true;batch=null;
    try{
      const config=await libraryCall('libraryConfiguration');
      if(!config.activePath)throw Error('Configure a pasta da biblioteca primeiro');
      const verified=await libraryCall('inspectCatalogArchive',id,selection);
      batch={id:randomUUID(),activePath:config.activePath,archive:{id,selection,verified},entries:verified.documents};
      return {...verified.identityHints,...verified,entries:verified.documents,batchId:batch.id};
    }finally{inspecting=false;}
  });
  handle('organizeBatch', async (fields,batchId) => {
    if(inspecting||organizing||!batch||batch.id!==batchId)throw Error('Lote alterado; selecione novamente os documentos');
    organizing=true;
    const entries=batch.entries,originalRoot=batch.activePath,allowFolderCorrection=batch.completeFolder===true,archive=batch.archive;
    try{
    const keys=['manufacturer','family','boardCode','category','model','revision','observations'];
    if(!keys.every(k=>fields?.[k]==null||typeof fields[k]==='string'&&fields[k].length<=(k==='model'?25000:500))||!['category','manufacturer','family','boardCode'].every(k=>fields?.[k]?.trim()))throw Error('Informe categoria, fabricante, família/modelo e código da placa');
    const identity=Object.fromEntries(keys.map(k=>[k,(fields[k]||'').trim()]));
    identity.layout=3;
    identity.models=[...new Set(identity.model.split(/[;\n]/).map(v=>v.trim()).filter(Boolean))];
    identity.model=identity.models.join('; ');
    identity.evidence=['Identificação confirmada manualmente pelo técnico'];identity.status='confirmed';
    const config=await libraryCall('libraryConfiguration');
    if(!config.activePath)throw Error('Configure a pasta da biblioteca primeiro');
    if(originalRoot&&originalRoot!==config.activePath)throw Error('Pasta da biblioteca alterada; abra o documento novamente');
    const plan=archive?await libraryCall('planArchiveBatch',archive.id,archive.verified,identity,config.activePath):await libraryCall('planBatch',entries,identity,config.activePath,allowFolderCorrection);
    const detail=[...(plan.reorganizedFrom?['Reorganização por cópia. A pasta original permanece disponível no catálogo: '+plan.reorganizedFrom]:[]),...plan.proposed.map(p=>p.source+' → '+p.destination),...(plan.technicalCopies||[]).map(p=>'Registro técnico: '+p.source+' → '+p.destination),...(plan.technicalWarnings||[]).map(v=>'Registro preservado na origem: '+v),...plan.existingDuplicates.map(p=>'Já existe no destino: '+p.existing),...plan.catalogDuplicates.map(p=>'Cópia idêntica em outra pasta: '+p.existing),...plan.duplicates.map(p=>'Duplicado no lote: '+p)].join('\n');
    const answer=await dialog.showMessageBox(window,{type:'question',title:'Confirmar importação',message:plan.proposed.length+' novas cópias em '+plan.folder,detail,buttons:['Cancelar','Confirmar'],defaultId:0,cancelId:0});
    if(answer.response!==1){batch=null;return null;}
    if((await libraryCall('libraryConfiguration')).activePath!==config.activePath)throw Error('Pasta da biblioteca alterada; confirme novamente');
    const result=archive?await libraryCall('copyArchiveBatch',archive.id,archive.selection,archive.verified,identity,plan.root,plan):await libraryCall('copyBatch',entries,identity,plan.root,plan,allowFolderCorrection);batch=null;return result;
    }finally{organizing=false;}
  });
  createWindow();
});
app.on('second-instance', (_event,argv,cwd) => { enqueueShell(argv,cwd);if(!window){if(app.isReady())createWindow();return;} if (window.isMinimized()) window.restore(); window.focus(); });
app.on('window-all-closed', () => app.quit());
app.on('before-quit',event=>{
 if(archiveQuit)return;
 event.preventDefault();archiveQuit=true;
 archives.close(null).catch(error=>console.warn('Limpeza temporária:',error.message)).finally(()=>app.quit());
});

