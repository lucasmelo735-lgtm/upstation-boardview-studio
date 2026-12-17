import {readdir,stat,realpath,open} from 'node:fs/promises';
import {join,relative,isAbsolute,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {hashFile} from './duplicates.mjs';
import {documentKind} from './catalog.mjs';
export async function partialHash(path,size){
 const handle=await open(path,'r');
 try{
  const hash=createHash('sha256'),length=Math.min(size,65536);
  for(const offset of new Set([0,Math.floor((size-length)/2),size-length])){
   const buffer=Buffer.alloc(length);const {bytesRead}=await handle.read(buffer,0,length,offset);
   if(bytesRead!==length)throw Error('Leitura parcial incompleta');
   hash.update(buffer);
  }
  return hash.digest('hex');
 }finally{await handle.close();}
}
export async function auditCollection(sources,cache=null,checkpoint=async()=>{}){
 async function cachedHash(file,kind,compute){
  const stamp=JSON.stringify([file.size,file.mtimeMs,file.ctimeMs,file.ino,file.dev]);
  const prior=cache?.get(file.path,kind,stamp);
  if(prior)return prior;
  const value=await compute(),after=await stat(file.path);
  if(JSON.stringify([after.size,after.mtimeMs,after.ctimeMs,after.ino,after.dev])!==stamp)throw Error('Arquivo alterado durante leitura');
  cache?.put(file.path,kind,stamp,value);return value;
 }
 const sizes=new Map(),seen=new Set(),errors=[],groups=[];
 async function walk(dir,source){
  let entries;try{entries=await readdir(dir,{withFileTypes:true});}catch(e){errors.push({path:dir,error:e.message});return;}
  for(const entry of entries){
   await checkpoint('inventory');
   const path=join(dir,entry.name);
   if(entry.isSymbolicLink()||entry.name.toLowerCase()==='.upstation-quarantine')continue;
   try{
    if(relative(path,await realpath(path))!=='')continue;
    if(entry.isDirectory()){await walk(path,source);continue;}
    if(!entry.isFile()||seen.has(path)||!documentKind(entry.name))continue;
    seen.add(path);const info=await stat(path);
    if(!info.size)continue;
    const files=sizes.get(info.size)||[];
    files.push({path,size:info.size,mtimeMs:info.mtimeMs,ctimeMs:info.ctimeMs,ino:info.ino,dev:info.dev,nlink:info.nlink,source:sources.some(s=>{const r=relative(resolve(s.path),path);return s.type!=='personal'&&r&&!isAbsolute(r)&&!/^\.\.(?:[\\/]|$)/.test(r);})?'protected':source.type});sizes.set(info.size,files);
   }catch(e){errors.push({path,error:e.message});}
  }
 }
 for(const source of sources){const root=resolve(source.path);try{if(relative(root,await realpath(root))!=='')throw Error('Fonte redirecionada');await walk(root,source);}catch(e){errors.push({path:root,error:e.message});}}
 let recoverableBytes=0;
 for(const files of sizes.values()){
  if(files.length<2)continue;
  const partials=new Map(),hashes=new Map();
  for(const file of files){
   try{
    await checkpoint('partial');
    const key=await cachedHash(file,'partial',()=>partialHash(file.path,file.size));
    const matches=partials.get(key)||[];matches.push(file);partials.set(key,matches);
   }catch(e){errors.push({path:file.path,error:e.message});}
  }
  for(const file of [...partials.values()].filter(g=>g.length>1).flat()){
   try{
    await checkpoint('full');
    const sha256=await cachedHash(file,'full',()=>hashFile(file.path)),after=await stat(file.path);
    if(after.size!==file.size||after.mtimeMs!==file.mtimeMs)throw Error('Arquivo alterado durante leitura');
    const matches=hashes.get(sha256)||[];matches.push(file);hashes.set(sha256,matches);
   }catch(e){errors.push({path:file.path,error:e.message});}
  }
  for(const [sha256,matches] of hashes)if(matches.length>1){
   const independent=matches.filter(f=>f.nlink===1);
   const bytes=matches[0].size*Math.max(0,independent.filter(f=>f.source==='personal').length-(independent.some(f=>f.source!=='personal')?0:1));recoverableBytes+=bytes;
   groups.push({sha256,files:matches,recoverableBytes:bytes});
  }
 }
 return {scanned:seen.size,groups,recoverableBytes,errors};
}

