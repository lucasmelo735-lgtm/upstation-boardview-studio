import {isAbsolute} from 'node:path';
import {safeArchivePath,isArchive,isTechnicalDocument} from '../archive-utils.js';
const sha=/^[a-f0-9]{64}$/;
export function mergeArchiveOrigins(hash,...groups){
 const result=new Map();
 for(const values of groups){
  if(values==null)continue;
  if(!Array.isArray(values)||values.length>1000)throw Error('Procedência de compactado inválida');
  for(const v of values){
   if(v?.kind!=='archive'||typeof v.archivePath!=='string'||v.archivePath.length>4096||!isAbsolute(v.archivePath)||!isArchive(v.archivePath)||typeof v.archiveSha256!=='string'||!sha.test(v.archiveSha256)||safeArchivePath(v.entryPath)!==v.entryPath||!isTechnicalDocument(v.entryPath)||v.documentSha256!==hash||typeof hash!=='string'||!sha.test(hash))throw Error('Procedência de compactado inválida');
   const origin={kind:'archive',archivePath:v.archivePath,archiveSha256:v.archiveSha256,entryPath:v.entryPath,documentSha256:hash};
   result.set(JSON.stringify(origin),origin);
   if(result.size>1000)throw Error('Limite de procedências excedido');
  }
 }
 return [...result.values()].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
}
