import {readFile,readdir,realpath,lstat,writeFile} from 'node:fs/promises';
import {dirname,join,relative,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';

export const mirrorTypes=Object.freeze(['measurements','mapping','diagnostic','notes','markers','injection','knowledge','repair-history','highlights','repair-cases','repair-session','favorites','technical','technical-activity']);
const hashPattern=/^[a-f0-9]{64}$/;
const receiptName=/^Migracao_Registros_UPStation-[a-f0-9]{64}\.json$/;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export const mirrorPath=(folder,hash,type)=>join(folder,'Registros_UPStation',hash,type+'.json');

export async function readMirror(path,hash){
 if(relative(path,await realpath(path))!==''||!(await lstat(path)).isFile())throw Error('Registro redirecionado ou inválido');
 const limit=16*1024*1024;
 if((await lstat(path)).size>limit)throw Error('Registro acima do limite');
 const bytes=await readFile(path);if(bytes.length>limit)throw Error('Registro acima do limite');
 const value=JSON.parse(bytes.toString('utf8'));
 if(value.board?.sha256!==hash)throw Error('Hash divergente');
 return {value,sha256:digest(bytes)};
}
async function optionalMirror(path,hash){try{return await readMirror(path,hash);}catch(e){if(e.code==='ENOENT')return null;throw e;}}

// Only mirrors attached to explicitly selected, confirmed boards can migrate.
// Conflicts remain untouched; never choose a record by date or filename.
export async function planMirrorMigration(entries,folder){
 const byHash=new Map(),technicalCopies=[],mirrorReceipts=[],technicalWarnings=[];
 for(const entry of entries.filter(e=>e.kind==='boardview'&&e.confirmed&&hashPattern.test(e.sha256))){
  const source=dirname(entry.path);if(relative(source,folder)==='')continue;
  if(!byHash.has(entry.sha256))byHash.set(entry.sha256,new Set());
  byHash.get(entry.sha256).add(source);
 }
 for(const [boardSha256,dirs] of byHash)for(const type of mirrorTypes){
  const destination=mirrorPath(folder,boardSha256,type),sources=[];let existing;
  try{
   existing=await optionalMirror(destination,boardSha256);
   for(const dir of [...dirs].sort()){
    const source=mirrorPath(dir,boardSha256,type),record=await optionalMirror(source,boardSha256);
    if(record)sources.push({source,sha256:record.sha256,boardSha256,type});
   }
   if(!sources.length)continue;
   if(new Set([...sources.map(r=>r.sha256),...(existing?[existing.sha256]:[])]).size!==1)throw Error('Versões divergentes; revise manualmente');
   if(!existing)technicalCopies.push({...sources[0],destination,action:'copy-only',requiresApproval:true});
   mirrorReceipts.push(...sources);
  }catch(e){technicalWarnings.push('Espelho '+type+' · '+boardSha256.slice(0,12)+': '+e.message);}
 }
 if(technicalCopies.length>500||mirrorReceipts.length>600)throw Error('Divida a importação: muitos registros espelhados');
 return {technicalCopies,mirrorReceipts,technicalWarnings};
}

// Receipt is immutable and written only after all copied (or identical existing)
// mirrors were validated again. It records exactly the preserved origin bytes.
export async function writeMirrorReceipt(folder,receipts=[]){
 if(!receipts.length)return;
 if(relative(folder,await realpath(folder))!=='')throw Error('Destino redirecionado');
 for(const r of receipts){
  if((await readMirror(r.source,r.boardSha256)).sha256!==r.sha256||
     (await readMirror(mirrorPath(folder,r.boardSha256,r.type),r.boardSha256)).sha256!==r.sha256)throw Error('Espelho alterado durante a migração');
 }
 const bytes=JSON.stringify({version:1,records:receipts},null,2),path=join(folder,'Migracao_Registros_UPStation-'+digest(bytes)+'.json');
 try{await writeFile(path,bytes,{flag:'wx'});}
 catch(e){if(e.code!=='EEXIST'||relative(path,await realpath(path))!==''||(await lstat(path)).size!==Buffer.byteLength(bytes)||await readFile(path,'utf8')!==bytes)throw e;}
}
export async function readMirrorReceipts(folder,hash,type){
 const result=[];
 for(const name of (await readdir(folder)).filter(n=>receiptName.test(n)).sort().slice(0,500)){
  try{
   const path=join(folder,name);
   if(relative(path,await realpath(path))!==''||!(await lstat(path)).isFile()||(await lstat(path)).size>4*1024*1024)continue;
   const bytes=await readFile(path);if(name!=='Migracao_Registros_UPStation-'+digest(bytes)+'.json')continue;
   const receipt=JSON.parse(bytes.toString('utf8'));
   if(receipt.version!==1||!Array.isArray(receipt.records)||receipt.records.length>600)continue;
   for(const r of receipt.records)if(r.boardSha256===hash&&r.type===type&&typeof r.source==='string'&&isAbsolute(r.source)&&hashPattern.test(r.sha256))result.push(r);
  }catch{} // An invalid receipt never suppresses a source.
 }
 return result;
}
