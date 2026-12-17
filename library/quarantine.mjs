import {realpath,lstat,stat,mkdir,link,unlink,writeFile,readFile,readdir,rename} from 'node:fs/promises';
import {join,relative,isAbsolute,dirname,extname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {hashFile} from './duplicates.mjs';
import {documentKind} from './catalog.mjs';
const marker='.upstation-quarantine';
const inside=(root,path)=>{const r=relative(root,path);return r!==''&&!isAbsolute(r)&&!/^\.\.(?:[\\/]|$)/.test(r);};
const quarantinePath=p=>p.split(/[\\/]/).some(x=>x.toLowerCase()===marker);
const canonical=async p=>{if(!isAbsolute(p)||relative(p,await realpath(p))!=='')throw Error('Caminho redirecionado');return p;};
const protectedPath=(p,sources)=>sources.some(s=>s.type!=='personal'&&inside(resolve(s.path),p));
async function authorized(p,sources,personalOnly=false){
 await canonical(p);
 const matches=sources.filter(s=>inside(resolve(s.path),p));
 if(!matches.length||(personalOnly&&protectedPath(p,sources)))throw Error('Fonte protegida ou não autorizada');
 for(const s of matches)await canonical(resolve(s.path));
 return matches.sort((a,b)=>b.path.length-a.path.length)[0].path;
}
async function noTechnicalRecords(path,root){
 if(extname(path).toLowerCase()==='.json')throw Error('Registros JSON protegidos');
 // A confirmed equipment folder may reference any document in its subtree.
 for(let folder=dirname(path);folder===root||inside(root,folder);folder=dirname(folder)){
  if((await readdir(folder)).some(n=>/\.json$/i.test(n)))throw Error('Pasta com registros técnicos: não mover automaticamente');
  if(folder===root)break;
 }
}
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const stable=(a,b)=>same(a,b)&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
async function verify(path,sha){
 const a=await lstat(await canonical(path));
 if(!a.isFile()||await hashFile(path)!==sha||!stable(a,await lstat(path)))throw Error('Arquivo alterado ou duplicidade não confirmada');
 return a;
}
export async function quarantineDuplicate({path,keep,sha256},sources){
 if(path===keep||! /^[a-f0-9]{64}$/.test(sha256)||quarantinePath(path)||quarantinePath(keep))throw Error('Seleção inválida');
 if(!documentKind(path)||documentKind(path)!==documentKind(keep))throw Error('A quarentena aceita somente esquemas ou boardviews do mesmo tipo');
 const root=await authorized(path,sources,true);
 await authorized(keep,sources);
 await noTechnicalRecords(path,root);
 const a=await verify(path,sha256),b=await verify(keep,sha256);
 if(a.size!==b.size||same(a,b)||a.nlink!==1||b.nlink!==1)throw Error('Cópias não independentes (hardlink)');
 const base=join(root,marker);
 await mkdir(base,{recursive:true});
 await canonical(base);
 const id=randomUUID(),folder=join(base,id);
 await mkdir(folder);
 const stored=join(folder,'payload'),record={version:1,id,path,keep,sha256,createdAt:new Date().toISOString()};
 // Write recovery metadata first; rename within the same volume never copies/deletes bytes.
 const recordPath=join(folder,'record.json');
 await writeFile(recordPath,JSON.stringify(record),{flag:'wx'});
 await noTechnicalRecords(path,root);
 await authorized(path,sources,true);
 await authorized(keep,sources);
 if(!stable(a,await lstat(path))||!stable(b,await lstat(keep)))throw Error('Arquivo alterado; nenhuma remoção realizada');
 await rename(path,stored);
 // In case of external mutation, retain the payload and recovery record, never delete it.
 if(await hashFile(stored)!==sha256||await hashFile(keep)!==sha256)throw Error('Mudança concorrente: arquivo preservado na quarentena; confira o registro');
 return record;
}
async function getRecord(root,id,sources){
 if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Identificador inválido');
 root=resolve(root);
 if(!sources.some(s=>s.type==='personal'&&relative(s.path,root)===''))throw Error('Raiz não autorizada');
 const folder=join(root,marker,id),stored=join(folder,'payload'),rp=join(folder,'record.json');
 await authorized(stored,sources,true);await canonical(rp);
 if((await stat(rp)).size>65536)throw Error('Registro inválido');
 const record=JSON.parse(await readFile(rp,'utf8'));
 if(record.id!==id||typeof record.path!=='string'||!inside(root,record.path)||quarantinePath(record.path)||!/^[a-f0-9]{64}$/.test(record.sha256))throw Error('Registro inválido');
 return {record,stored,root};
}
export async function listQuarantine(sources){
 const entries=[];
 for(const source of sources.filter(s=>s.type==='personal')){
  const root=resolve(source.path),base=join(root,marker);
  try{
   await canonical(base);
   for(const entry of await readdir(base,{withFileTypes:true})){
    if(!entry.isDirectory())continue;
    try{const {record,stored}=await getRecord(root,entry.name,sources);if((await lstat(stored)).isFile())entries.push({...record,root});}catch{}
   }
  }catch(e){if(e.code!=='ENOENT')console.warn('Quarantine:',e.message);}
 }
 return entries;
}
export async function restoreDuplicate(root,id,sources){
 const {record,stored}=await getRecord(root,id,sources);
 await canonical(dirname(record.path));
 if(protectedPath(record.path,sources))throw Error('Destino protegido');
 await verify(stored,record.sha256);
 // Exclusive hardlink refuses overwrite; unlink only the verified quarantine name.
 await link(stored,record.path);
 if(await hashFile(record.path)!==record.sha256)throw Error('Cópia alterada; ambas preservadas');
 await unlink(stored);
 return record.path;
}
