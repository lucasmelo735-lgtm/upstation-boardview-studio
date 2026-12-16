import {readdir,stat,realpath} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {hashFile} from './duplicates.mjs';
export async function auditCollection(sources){
 const sizes=new Map(),seen=new Set(),errors=[],groups=[];
 async function walk(dir,source){
  let entries;try{entries=await readdir(dir,{withFileTypes:true});}catch(e){errors.push({path:dir,error:e.message});return;}
  for(const entry of entries){
   const path=join(dir,entry.name);
   if(entry.isSymbolicLink()||entry.name==='.upstation-quarantine')continue;
   try{
    if(relative(path,await realpath(path))!=='')continue;
    if(entry.isDirectory()){await walk(path,source);continue;}
    if(!entry.isFile()||seen.has(path))continue;
    seen.add(path);const info=await stat(path);
    if(!info.size)continue;
    const files=sizes.get(info.size)||[];
    files.push({path,size:info.size,mtimeMs:info.mtimeMs,source:source.type});sizes.set(info.size,files);
   }catch(e){errors.push({path,error:e.message});}
  }
 }
 for(const source of sources)await walk(await realpath(source.path).catch(()=>source.path),source);
 let recoverableBytes=0;
 for(const files of sizes.values()){
  if(files.length<2)continue;
  const hashes=new Map();
  for(const file of files){
   try{
    const sha256=await hashFile(file.path),after=await stat(file.path);
    if(after.size!==file.size||after.mtimeMs!==file.mtimeMs)throw Error('Arquivo alterado durante leitura');
    const matches=hashes.get(sha256)||[];matches.push(file);hashes.set(sha256,matches);
   }catch(e){errors.push({path:file.path,error:e.message});}
  }
  for(const [sha256,matches] of hashes)if(matches.length>1){
   const bytes=matches[0].size*(matches.length-1);recoverableBytes+=bytes;
   groups.push({sha256,files:matches,recoverableBytes:bytes});
  }
 }
 return {scanned:seen.size,groups,recoverableBytes,errors};
}
