// Durable explicit links belong to the profile, not the indexed source folders.
import {readFileSync,statSync} from 'node:fs';
import {writeFile,rename,unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {isAbsolute} from 'node:path';
import {plateIdentity} from './plate-identity.mjs';
import {catalogEquipmentKey} from './equipment-search.mjs';
export const uuid=/^[a-f0-9-]{36}$/;
const hash=/^[a-f0-9]{64}$/;
const limit=16*1024*1024;
const fields=['category','manufacturer','boardCode','revision','model','evidence'];
export function confirmedIdentity(input){
 if(input?.layout===2||input?.family!==undefined){
  const identity=plateIdentity(input);
  const evidence=input.evidence??'Identificação confirmada manualmente pelo técnico';
  if(typeof evidence!=='string'||!evidence.trim()||evidence.length>500)throw Error('Evidência inválida');
  return {...identity,evidence,identityStatus:'confirmed',equipmentKey:catalogEquipmentKey({...identity,identityStatus:'confirmed'},'')};
 }

 if(!input||!fields.every(k=>typeof input[k]==='string'&&input[k].length<=500&&(k==='model'||input[k].trim())))throw Error('Preencha a identidade e a evidência da associação');
 const identity=Object.fromEntries(fields.map(k=>[k,input[k].trim()]));
 const key=catalogEquipmentKey({...identity,identityStatus:'confirmed'},'');
 if(!key||JSON.parse(key)[0]==='folder')throw Error('Informe fabricante e revisão confirmados antes de associar arquivos de pastas diferentes');
 return {...identity,equipmentKey:key,identityStatus:'confirmed'};
}
function valid(row){
 if(!row||!uuid.test(row.id)||typeof row.source!=='string'||!row.source||!isAbsolute(row.path||'')||typeof row.name!=='string'||!['boardview','schematic'].includes(row.kind)||!hash.test(row.sha256))throw Error('Vínculo inválido');
 const identity=confirmedIdentity(row);
 if(identity.equipmentKey!==row.equipmentKey)throw Error('Identidade de vínculo divergente');
 return {...row,...identity,virtual:true};
}
export function loadLinks(path){
 try{
  if(statSync(path).size>limit)throw Error('Arquivo de vínculos acima do limite');
  const data=JSON.parse(readFileSync(path,'utf8'));
  if(data.version!==1||!Array.isArray(data.links)||data.links.length>10000)throw Error('Formato de vínculos inválido');
  const rows=data.links.map(valid);
  if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('IDs de vínculo duplicados');
  return rows;
 }catch(e){if(e.code==='ENOENT')return [];throw e;}
}
export async function saveLinks(path,links){
 const rows=links.map(valid),data=JSON.stringify({version:1,links:rows},null,2);
 if(rows.length>10000||Buffer.byteLength(data)>limit)throw Error('Limite do catálogo de vínculos atingido');
 const tmp=path+'.'+randomUUID()+'.tmp';
 try{await writeFile(tmp,data,{flag:'wx',mode:0o600});await rename(tmp,path);}
 finally{await unlink(tmp).catch(()=>{});}
}
