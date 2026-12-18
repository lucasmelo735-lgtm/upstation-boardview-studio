import {readFile,readdir,realpath,lstat,writeFile,rename,unlink} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {dirname,join,relative,basename} from 'node:path';
import {documentKind} from './catalog.mjs';
const manifestName=/^Identificacao(?:-complemento-[a-f0-9]{16})?\.json$/i;
const technicalName=/^(?:Sequencia_Start|Medicoes_Referencia|Historico_Reparos|Mapeamento|Diagnostico_CI)(?:[-_][a-z0-9-]+)?\.json$/i;
const sha=/^[a-f0-9]{64}$/;
export const identityFields=['category','manufacturer','boardCode','revision'];
const kinds=new Set(['schematic','boardview']);
const maxBytes=100*1024*1024;
async function localBytes(path,max){
 if(relative(path,await realpath(path))!==''||!(await lstat(path)).isFile())throw Error('Arquivo redirecionado');
 if((await lstat(path)).size>max)throw Error('Arquivo acima do limite');
 const bytes=await readFile(path);
 if(bytes.length>max)throw Error('Arquivo acima do limite');
 return bytes;
}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function readEquipmentMetadata(folder){
 if(relative(folder,await realpath(folder))!=='')throw Error('Pasta redirecionada');
 const names=await readdir(folder);
 if(!names.some(n=>n.toLowerCase()==='identificacao.json'))return null;
 const docs=new Map();
 let identity,primary;
 for(const name of names.filter(n=>manifestName.test(n)).sort((a,b)=>Number(b.toLowerCase()==='identificacao.json')-Number(a.toLowerCase()==='identificacao.json'))){
  const m=JSON.parse(await localBytes(join(folder,name),2*1024*1024));
  if(m.status!=='confirmed'||!Array.isArray(m.evidence)||!m.evidence.length||!m.evidence.every(v=>typeof v==='string'&&v.trim())||!Array.isArray(m.documents))throw Error('Identificação não confirmada: '+name);
  const fields=identityFields;
  if(name.toLowerCase()==='identificacao.json')primary=m;
  if(!fields.every(k=>typeof m[k]==='string'&&m[k].trim()))throw Error('Identificação incompleta');
  if(identity&&fields.some(k=>identity[k]!==m[k]))throw Error('Identificações conflitantes');
  const models=[...new Set([...(identity?.models||[]),...(Array.isArray(m.models)?m.models:[]),...(typeof m.model==='string'?m.model.split(';'):[])].filter(v=>typeof v==='string').map(v=>v.trim()).filter(Boolean))];
  identity={...Object.fromEntries(fields.map(k=>[k,m[k]])),models,model:models.join('; ')};
  for(const d of m.documents){
   if(typeof d.name!=='string'||d.name!==basename(d.name)||/[\\/:]/.test(d.name)||documentKind(d.name)!==d.kind||!kinds.has(d.kind)||!sha.test(d.sha256))throw Error('Documento inválido no manifesto');
   const key=d.name.toLowerCase(),prior=docs.get(key);
   if(prior&&(prior.sha256!==d.sha256||prior.kind!==d.kind))throw Error('Documentos conflitantes');
   docs.set(key,d);
  }
 }
 const modelFile='Modelos_Compativeis.json';
 const overridden=names.includes(modelFile);
 if(overridden){
  const override=JSON.parse(await localBytes(join(folder,modelFile),2*1024*1024));
  if(!identityFields.every(k=>override[k]===identity[k])||!Array.isArray(override.models)||override.models.some(v=>typeof v!=='string'||!v.trim()||v.length>500))throw Error('Lista de modelos inválida');
  identity.models=[...new Set(override.models.map(v=>v.trim()))];identity.model=identity.models.join('; ');
 }
 return {identity,docs,names,primary,overridden};
}
export function matchesDocument(metadata,entry){
 const d=metadata?.docs.get(entry.name.toLowerCase());
 return d&&d.kind===entry.kind&&d.sha256===entry.sha256?d:null;
}
export async function writeCompatibleModels(folder,metadata,models){
 if(!metadata||!Array.isArray(models)||models.length>50||models.some(v=>typeof v!=='string'||!v.trim()||v.length>500))throw Error('Modelos inválidos');
 if(relative(folder,await realpath(folder))!=='')throw Error('Pasta redirecionada');
 const next=[...new Set(models.map(v=>v.trim()))],updatedAt=new Date().toISOString();
 if(JSON.stringify(metadata.identity.models)===JSON.stringify(next))return next;
 const record={...metadata.identity,models:next,model:next.join('; '),updatedAt};
 const target=join(folder,'Modelos_Compativeis.json'),tmp=target+'.'+randomUUID()+'.tmp';
 const history=join(folder,'Modelos_Historico-'+randomUUID()+'.json');
 await writeFile(history,JSON.stringify({previous:metadata.identity.models,next,updatedAt},null,2),{flag:'wx'});
 try{await writeFile(tmp,JSON.stringify(record,null,2),{flag:'wx'});await rename(tmp,target);}
 catch(e){await unlink(tmp).catch(()=>{});throw e;}
 return next;
}
export async function readEquipment(entry,{selectedOnly=false}={}){
 if(!kinds.has(entry.kind))throw Error('Documento inválido');
 const folder=dirname(entry.path),metadata=await readEquipmentMetadata(folder);
 const selected=matchesDocument(metadata,entry);
 if(!selected)return null;
 const {identity,docs,names}=metadata,warnings=[];
 const boards=[...docs.values()].filter(d=>d.kind==='boardview'),pdfs=[...docs.values()].filter(d=>d.kind==='schematic');
 const board=entry.kind==='boardview'?selected:!selectedOnly&&boards.length===1?boards[0]:null;
 const pdf=entry.kind==='schematic'?selected:!selectedOnly&&pdfs.length===1?pdfs[0]:null;
 if(!board&&!selectedOnly)warnings.push('Selecione o boardview exato; há zero ou múltiplas placas associadas.');
 if(!pdf&&!selectedOnly)warnings.push('Selecione o esquema exato; há zero ou múltiplos PDFs associados.');
 async function verified(d){
  if(!d)return null;
  const bytes=await localBytes(join(folder,d.name),d.kind==='schematic'?256*1024*1024:maxBytes);
  if(digest(bytes)!==d.sha256)throw Error('Documento alterado: '+d.name);
  return {name:d.name,kind:d.kind,bytes:Uint8Array.from(bytes),sha256:d.sha256};
 }
 const records=board?await readTechnicalRecords(folder,board.sha256,warnings,names):[];
 let boardDoc,pdfDoc;
 try{boardDoc=await verified(board);}catch(e){if(entry.kind==='boardview')throw e;warnings.push(e.message);}
 try{pdfDoc=await verified(pdf);}catch(e){if(entry.kind==='schematic')throw e;warnings.push(e.message);}
 return {identity,board:boardDoc||null,pdf:pdfDoc||null,records:boardDoc?records:[],warnings};
}

export async function readTechnicalRecords(folder,hash,warnings=[],names){
 const records=[];
 if(relative(folder,await realpath(folder))!=='')throw Error('Pasta redirecionada');
 for(const name of (names??await readdir(folder)).filter(n=>technicalName.test(n))){
  try{
   const data=JSON.parse(await localBytes(join(folder,name),2*1024*1024));
   if(data.board?.sha256!==hash)throw Error('Vínculo SHA-256 diferente');
   records.push({name,data});
  }catch(e){warnings.push(name+': '+e.message);}
 }
 return records;
}
