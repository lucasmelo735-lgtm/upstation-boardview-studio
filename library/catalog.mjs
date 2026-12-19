import {readdir,stat,realpath} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,extname,resolve,relative} from 'node:path';
const formats={pdf:'schematic',pcb:'boardview',brd:'boardview',bvr:'boardview',bv:'boardview',cad:'boardview',bdv:'boardview',fz:'boardview',tvw:'boardview',cae:'boardview',gr:'boardview',f2b:'boardview',bin:'binary',rom:'binary',fd:'binary',zip:'archive',rar:'archive','7z':'archive'};
export const documentKind=name=>{const kind=formats[extname(name).slice(1).toLowerCase()];return ['schematic','boardview'].includes(kind)?kind:null;};
const stamp=s=>[s.size,s.mtimeMs,s.ctimeMs,s.dev,s.ino];
const unchanged=(a,b)=>stamp(a).every((v,i)=>v===stamp(b)[i]);
async function hash(path,signal){const h=createHash('sha256');for await(const b of createReadStream(path,{signal}))h.update(b);return h.digest('hex');}
export async function scanLibrary(roots,previous=[],{hashFile=hash,force=false,documentOnly=false,checkpoint=async()=>{},signal,hashCache=null,onArchive=null}={}){
 const old=new Map(previous.map(f=>[f.path,f])),files=[],errors=[],seen=new Set(),failed=[];
 let reused=0,hashed=0;
 async function walk(dir,source){
  signal?.throwIfAborted();
  let entries;
  try{if(relative(dir,await realpath(dir))!=='')throw Error('Caminho redirecionado');entries=await readdir(dir,{withFileTypes:true});}
  catch(e){signal?.throwIfAborted();errors.push({path:dir,error:e.code||e.message});failed.push(dir);return;}
  for(const e of entries){
   await checkpoint();signal?.throwIfAborted();
   const path=join(dir,e.name);
   if(e.isSymbolicLink()||e.name.toLowerCase()==='.upstation-quarantine')continue;
   if(e.isDirectory()){await walk(path,source);continue;}
   if(!e.isFile()||seen.has(path))continue;
   if(documentOnly&&!documentKind(e.name)){
    if(onArchive&&formats[extname(e.name).slice(1).toLowerCase()]==='archive'){
     try{const info=await stat(path);if(!info.isFile()||relative(path,await realpath(path))!=='')throw Error('Compactado redirecionado');await onArchive({path,source,name:e.name,size:info.size,mtimeMs:info.mtimeMs,ctimeMs:info.ctimeMs,dev:info.dev,ino:info.ino});}
     catch(e){signal?.throwIfAborted();errors.push({path,error:e.code||e.message});failed.push(path);}
    }
    continue;
   }
   seen.add(path);
   try{
    const a=await stat(path),ext=extname(e.name).slice(1).toLowerCase(),prior=old.get(path);
    const canReuse=!force&&prior&&prior.source===source&&/^[a-f0-9]{64}$/.test(prior.sha256)&&unchanged(a,prior);
    const key=JSON.stringify(stamp(a));
    const cached=!force&&hashCache?.get(path,key);
    let sha256;
    if(canReuse){sha256=prior.sha256;reused++;}
    else if(typeof cached==='string'&&/^[a-f0-9]{64}$/.test(cached)){sha256=cached;reused++;}
    else{sha256=await hashFile(path,signal);hashed++;}
    const b=await stat(path);
    if(!unchanged(a,b)||relative(path,await realpath(path))!=='')throw Error('File changed during scan');
    signal?.throwIfAborted();
    if(!canReuse&&cached!==sha256)hashCache?.put(path,key,sha256);
    files.push({...prior,path,source,name:e.name,kind:formats[ext]||'unknown',size:a.size,mtimeMs:a.mtimeMs,ctimeMs:a.ctimeMs,dev:a.dev,ino:a.ino,sha256,change:!prior?'added':prior.sha256===sha256?'unchanged':'modified'});
   }catch(e){signal?.throwIfAborted();errors.push({path,error:e.code||e.message});failed.push(path);}
  }
 }
 for(const root of roots)await walk(resolve(root.path),root.id);
 signal?.throwIfAborted();
 const removed=previous.filter(f=>!seen.has(f.path)&&!failed.some(p=>f.path===p||f.path.startsWith(p+'/')||f.path.startsWith(p+'\\')));
 const accounted=new Set([...files,...removed].map(f=>f.path));
 const unavailable=previous.filter(f=>!accounted.has(f.path)).map(f=>({...f,change:'unavailable'}));
 const hashes=new Map();for(const f of files){if(!hashes.has(f.sha256))hashes.set(f.sha256,[]);hashes.get(f.sha256).push(f.path);}
 return {files,removed:removed.map(f=>({...f,change:'removed'})),unavailable,errors,reused,hashed,duplicates:[...hashes].filter(([,p])=>p.length>1).map(([sha256,paths])=>({sha256,paths}))};
}
export function searchCatalog(files,query){const q=query.trim().toLowerCase();return q?files.filter(f=>[f.name,f.path,f.kind,f.boardCode,f.model].some(v=>String(v||'').toLowerCase().includes(q))):[];}
