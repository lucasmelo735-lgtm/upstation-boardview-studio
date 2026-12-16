import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {realpath,stat,readdir} from 'node:fs/promises';
import {relative,isAbsolute,join,extname,basename,dirname} from 'node:path';
export async function hashFile(path){
 const h=createHash('sha256');for await(const chunk of createReadStream(path))h.update(chunk);return h.digest('hex');
}
export async function reconcileDuplicates(plan,candidates,root){
 const canonical=await realpath(root),existing=new Map(),occupied=new Set(),duplicates=[],proposed=[];
 const inside=p=>{const rel=relative(canonical,p);return rel&&!isAbsolute(rel)&&!/^\.\.(?:[\\/]|$)/.test(rel);};
 async function verify(path,expected){
  try{if(!inside(path)||relative(path,await realpath(path))!==''||!(await stat(path)).isFile())return;
   const hash=await hashFile(path);if(!expected||hash===expected){if(!existing.has(hash))existing.set(hash,path);}
  }catch(e){if(!['ENOENT','ENOTDIR'].includes(e.code))throw e;}
 }
 for(const c of candidates)if(plan.proposed.some(p=>p.sha256===c.sha256))await verify(c.path,c.sha256);
 try{
  if(!inside(plan.folder)||relative(plan.folder,await realpath(plan.folder))!=='')throw Error('Destino redirecionado');
  for(const e of await readdir(plan.folder,{withFileTypes:true})){
   const p=join(plan.folder,e.name);occupied.add(p.toLowerCase());if(e.isFile())await verify(p);
  }
 }catch(e){if(e.code!=='ENOENT')throw e;}
 for(const item of plan.proposed){
  if(existing.has(item.sha256)){duplicates.push({source:item.source,existing:existing.get(item.sha256),sha256:item.sha256});continue;}
  const ext=extname(item.destination),base=basename(item.destination,ext);let destination=item.destination,n=2;
  while(occupied.has(destination.toLowerCase()))destination=join(dirname(item.destination),base+'-'+n+++ext);
  occupied.add(destination.toLowerCase());proposed.push({...item,destination});
 }
 return {...plan,proposed,existingDuplicates:duplicates};
}
