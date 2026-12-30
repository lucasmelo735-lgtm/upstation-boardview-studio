import { parentPort, workerData } from 'node:worker_threads';
import { join } from 'node:path';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { openLibrary } from './library.mjs';

const config = join(workerData, 'sources.json');
let sources = [];
try {
  sources = JSON.parse(await readFile(config, 'utf8'));
  if (!Array.isArray(sources)) throw Error('Configuração de fontes inválida');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const activeConfig=join(workerData,'active-library.json');
let activePath,lastActivePath;
try{const saved=JSON.parse(await readFile(activeConfig,'utf8'));activePath=saved.path||null;lastActivePath=activePath||saved.lastPath||(sources.length===1?sources[0].path:null);}catch(e){if(e.code!=='ENOENT')throw e;activePath=sources.length===1?sources[0].path:null;lastActivePath=activePath;}
const evidenceConfig=join(workerData,'evidence-library.json');
let evidenceRoot=null;
try{evidenceRoot=JSON.parse(await readFile(evidenceConfig,'utf8')).path||null;}catch(e){if(e.code!=='ENOENT')console.warn('Pasta de fichas técnicas:',e.message);}
let saving = Promise.resolve();
const api = openLibrary(join(workerData, 'catalog.sqlite'), {
  getEvidenceRoot:()=>evidenceRoot,
  getSources: () => structuredClone(sources.filter(root=>root.path===activePath)),
  saveSources(roots) {
    saving = saving.catch(() => {}).then(async () => {
      sources = [...sources.filter(old=>!roots.some(root=>root.path===old.path)),...roots];
      await writeFile(config + '.tmp', JSON.stringify(sources,null,2), {mode:0o600});await rename(config+'.tmp',config);
    });
    return saving;
  },
  async loadPdf(data) {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const asset = folder => join(import.meta.dirname, '..', 'vendor', 'pdfjs', folder) + '/';
    const task = getDocument({
      data, isEvalSupported: false, enableXfa: false, useSystemFonts: false,
      cMapUrl: asset('cmaps'), cMapPacked: true, standardFontDataUrl: asset('standard_fonts'),
    });
    try { return await task.promise; }
    catch (error) { await task.destroy(); throw error; }
  },
});

parentPort.on('message', async ({ id, method, args }) => {
  try {
    let result;
    if(method==='libraryConfiguration')result={activePath,lastActivePath,evidenceRoot,legacy:sources.map(s=>s.path)};
    else if(method==='setEvidenceRoot'){
      const path=args[0];let next=null;
      if(path!==null){const {realpath,stat}=await import('node:fs/promises');next=await realpath(path);if(!(await stat(next)).isDirectory())throw Error('Pasta inválida');}
      await writeFile(evidenceConfig+'.tmp',JSON.stringify({path:next}),{mode:0o600});await rename(evidenceConfig+'.tmp',evidenceConfig);evidenceRoot=next;result={evidenceRoot};
    }
    else if(method==='setActiveLibrary'||method==='reconnectLibrary'){
      if(api.isBusy())throw Error('Aguarde ou cancele a operação da biblioteca antes de trocar a pasta.');
      if(method==='reconnectLibrary'&&(activePath||!lastActivePath||!sources.some(s=>s.path===lastActivePath)))throw Error('Não há última biblioteca disponível para reconectar.');
      const path=method==='reconnectLibrary'?lastActivePath:args[0];let next=null;
      if(path!==null){const {realpath,stat}=await import('node:fs/promises');const resolved=await realpath(path);if(!(await stat(resolved)).isDirectory())throw Error('Pasta inválida');
        if(method==='reconnectLibrary'&&resolved!==lastActivePath)throw Error('A pasta anterior mudou; selecione a biblioteca novamente.');
        if(api.isBusy())throw Error('Aguarde ou cancele a operação da biblioteca antes de trocar a pasta.');
        if(!sources.some(s=>s.path===resolved))await api.addSources([resolved],'personal');
        if(api.isBusy())throw Error('Aguarde ou cancele a operação da biblioteca antes de trocar a pasta.');next=resolved;
      }
      const last=next||activePath||lastActivePath||null;
      await writeFile(activeConfig+'.tmp',JSON.stringify({path:next,lastPath:last}),{mode:0o600});await rename(activeConfig+'.tmp',activeConfig);
      activePath=next;lastActivePath=last;result={activePath,lastActivePath};
    }else if(method==='inspectOpenedDocument'||method==='inspectOpenedDocuments'){
      if(!activePath)result=null;
      else{
       const inspection=await api.inspectBatch(method==='inspectOpenedDocument'?[args[0]]:args[0]);
       const known=await Promise.all(inspection.entries.map(async entry=>api.isCatalogExcluded(entry.path,entry.sha256)||await api.hasActiveHash(entry.sha256)));
       result={...inspection,alreadyCataloged:known.every(Boolean),activePath};
      }
    }else if(method==='search'&&!activePath)result=[];
    else result=await api[method](...args);
    // readDocument and readEquipment both create owned Uint8Arrays. Transfer
    // their backing buffers instead of cloning large documents into the main process.
    const buffers=[...new Set([result?.bytes,result?.board?.bytes,result?.pdf?.bytes].filter(bytes=>bytes instanceof Uint8Array).map(bytes=>bytes.buffer))];
    parentPort.postMessage({ id, result },buffers);
  } catch (error) {
    parentPort.postMessage({ id, error: error.message });
  }
});
