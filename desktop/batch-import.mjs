import {realpath,stat,readFile,writeFile,readdir} from 'node:fs/promises';
import {basename,extname,dirname,relative,isAbsolute,join} from 'node:path';
import {createHash} from 'node:crypto';
import {identityHints,proposeAssociation} from './import-identity.mjs';
import {planBatchImport,copyPlannedFile} from '../library/organize.mjs';
import {indexDocument} from '../library/index-content.mjs';
import {parseBoard} from '../formats.js';
const extensions=new Set(['.cad','.brd','.pcb','.bv','.bvr','.bdv','.fz','.tvw','.cae']);
export async function inspectBatch(paths,loadPdf){
 if(!Array.isArray(paths)||!paths.length||paths.length>50)throw Error('Selecione até 50 documentos do mesmo equipamento');
 const entries=[];
 for(const input of paths){
  const path=await realpath(input),name=basename(path),ext=extname(name).toLowerCase(),info=await stat(path);
  if(!info.isFile()||info.size>100*1024*1024||!(ext==='.pdf'||extensions.has(ext)))throw Error('Arquivo inválido: '+name);
  const kind=ext==='.pdf'?'schematic':'boardview',sha256=createHash('sha256').update(await readFile(path)).digest('hex');
  const entry={path,name,kind,sha256};
  let text='',warning='';
  try{const records=await indexDocument(entry,{parseBoard,loadPdf});text=records.filter(x=>x.kind==='pdf-text').map(x=>x.text).join(' ').slice(0,2000000);}
  catch(e){warning=e.message;}
  entries.push({...entry,hints:identityHints({name,text}),warning});
 }
 const codes=[...new Set(entries.flatMap(e=>e.hints.codes.map(c=>c.code)))],revisions=[...new Set(entries.flatMap(e=>e.hints.revisions))];
 const manufacturers=[...new Set(entries.flatMap(e=>e.hints.manufacturers))],models=[...new Set(entries.flatMap(e=>e.hints.models))];
 return {entries,manufacturer:manufacturers.length===1?manufacturers[0]:'',model:models.join('; '),boardCode:codes.length===1?codes[0]:'',revision:revisions.length===1?revisions[0]:'',warning:codes.length>1||revisions.length>1||manufacturers.length>1?'Identificações conflitantes: revise antes de copiar.':''};
}
export async function executeBatch(plan,root){
 const canonical=await realpath(root);
 if(relative(root,canonical)!=='')throw Error('Destino alterado');
 const manifest=join(plan.folder,'Identificacao.json');
 // Existing manifest must never be overwritten.
 const exists=async p=>{try{await stat(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}};
 for(const item of plan.proposed)if(await exists(item.destination))throw Error('Destino já existe: '+item.destination);
 let prior=null;
 if(await exists(manifest)){
  if(relative(manifest,await realpath(manifest))!=='')throw Error('Identificação redirecionada');
  prior=JSON.parse(await readFile(manifest,'utf8'));
  for(const key of ['category','manufacturer','boardCode','revision'])
   if(prior[key]!==plan.identity[key])throw Error('Identificação existente incompatível: '+key);
  if(!Array.isArray(prior.documents))throw Error('Identificação existente inválida');
 }
 const priorDocs=new Map(),priorModels=new Set();
 const collectModels=m=>{for(const v of [...(Array.isArray(m.models)?m.models:[]),...(typeof m.model==='string'?m.model.split(';'):[])])if(typeof v==='string'&&v.trim())priorModels.add(v.trim());};
 if(prior){
  const files=await readdir(plan.folder);
  for(const name of files.filter(n=>/^Identificacao(?:-complemento-[a-f0-9]{16})?\.json$/i.test(n))){
   const path=join(plan.folder,name);
   if(relative(path,await realpath(path))!=='')throw Error('Identificação redirecionada');
   const m=JSON.parse(await readFile(path,'utf8'));
   if(m.status!=='confirmed'||!Array.isArray(m.documents)||['category','manufacturer','boardCode','revision'].some(k=>m[k]!==plan.identity[k]))throw Error('Identificação existente incompatível');
   collectModels(m);
   for(const d of m.documents){
    const key=d.name?.toLowerCase(),existing=priorDocs.get(key);
    if(existing&&existing.sha256!==d.sha256)throw Error('Identificação conflitante');
    priorDocs.set(key,d);
   }
  }
 }
 const copied=[];
 try{
  for(const item of plan.proposed){await copyPlannedFile(item,canonical);copied.push(item.destination);}
  const docs=[...plan.proposed,...(plan.existingDuplicates||[]).map(x=>({...x,destination:x.existing}))].map(x=>({name:basename(x.destination),kind:x.kind,sha256:x.sha256,source:x.source}));
  let added=0;
  for(const d of docs){
   const prior=priorDocs.get(d.name.toLowerCase());
   if(prior&&(prior.sha256!==d.sha256||prior.kind!==d.kind))throw Error('Documento existente incompatível');
   if(!prior){priorDocs.set(d.name.toLowerCase(),d);added++;}
  }
  const previousCount=priorModels.size;collectModels(plan.identity);
  if(added||prior&&priorModels.size>previousCount){
   const record={...prior,...plan.identity,evidence:[...new Set([...(prior?.evidence??[]),...plan.identity.evidence])],models:[...priorModels],model:[...priorModels].join('; '),documents:[...priorDocs.values()]};
   if(prior){
    // Preserve the original manifest; supplemental records are immutable.
    const suffix=createHash('sha256').update(JSON.stringify(record)).digest('hex').slice(0,16);
    await writeFile(join(plan.folder,'Identificacao-complemento-'+suffix+'.json'),JSON.stringify(record,null,2),{flag:'wx'});
   }else await writeFile(manifest,JSON.stringify(record,null,2),{flag:'wx'});
  }
 }catch(e){throw Error(e.message+'; cópias concluídas: '+copied.join(', '));}
 return {folder:plan.folder,copied,duplicates:plan.duplicates};
}

