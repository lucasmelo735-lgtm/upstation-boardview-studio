import {validateTechnical} from './technical-knowledge.js';
import {workspaceStorageKey,validWorkspacePreferences} from './workspace-preferences.js';
// Local technical attachments and portable backup. No executable or firmware formats.
const hashPattern=/^[a-f0-9]{64}$/;
const maxFile=12*1024*1024,maxAttachments=64*1024*1024,maxBackup=100*1024*1024;
const extensionTypes={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',pdf:'application/pdf',txt:'text/plain',json:'application/json'};
const kindFor=name=>{const value=String(name),ext=value.split('.').at(-1).toLowerCase();if(!value.includes('.'))return undefined;return Object.hasOwn(extensionTypes,ext)?extensionTypes[ext]:undefined;};
const isText=(s,max=20000)=>typeof s==='string'&&s.length<=max;
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const arr=(x,check)=>Array.isArray(x)&&x.length<=100000&&x.every(check);
const id=x=>isText(x,200)&&x.length>0;
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
function database(){return new Promise((resolve,reject)=>{const q=indexedDB.open('upstation-technical-attachments',1);q.onupgradeneeded=()=>{const s=q.result.createObjectStore('attachments',{keyPath:'id'});s.createIndex('board','boardHash');};q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
async function tx(mode,operation){const db=await database();try{return await new Promise((resolve,reject)=>{const t=db.transaction('attachments',mode),r=operation(t.objectStore('attachments'));t.oncomplete=()=>resolve(r.result);t.onabort=t.onerror=()=>reject(t.error||Error('Falha no armazenamento'));});}finally{db.close();}}
export function getAttachments(boardHash){return tx('readonly',s=>boardHash?s.index('board').getAll(boardHash):s.getAll());}
export function deleteAttachment(id){return tx('readwrite',s=>s.delete(id));}
async function validateBytes(name,bytes){
 const type=kindFor(name);if(!type||bytes.length>maxFile||!bytes.length)throw Error('Anexo inválido ou acima de 12 MB.');
 const starts=(...values)=>values.every((v,i)=>bytes[i]===v);
 if(type==='image/png'&&!starts(137,80,78,71,13,10,26,10)||type==='image/jpeg'&&!starts(255,216,255)||type==='image/webp'&&!(starts(82,73,70,70)&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')||type==='application/pdf'&&!starts(37,80,68,70,45))throw Error('Conteúdo do anexo não corresponde à extensão.');
 if(type==='text/plain'||type==='application/json'){const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);if(text.includes('\0'))throw Error('Arquivo de texto inválido');if(type==='application/json')JSON.parse(text);}
 return type;
}
export async function saveAttachment(boardHash,file,caption,target=''){
 if(!hashPattern.test(boardHash)||!isText(file.name,255)||!isText(caption,2000)||!isText(target,300)||file.size>maxFile)throw Error('Anexo inválido.');
 const bytes=new Uint8Array(await file.arrayBuffer()),type=await validateBytes(file.name,bytes),hash=await sha(bytes);
 const records=await getAttachments();if(records.some(a=>a.boardHash===boardHash&&a.hash===hash&&a.target===target))throw Error('Este arquivo já está anexado a este ponto.');
 if(records.reduce((n,a)=>n+a.blob.size,0)+bytes.length>maxAttachments)throw Error('Limite local de 64 MB de anexos. Exporte um backup e remova itens que não sejam mais necessários.');
 const record={id:crypto.randomUUID(),boardHash,hash,name:file.name,type,caption,target,created:new Date().toISOString(),blob:new Blob([bytes],{type})};
 await tx('readwrite',s=>s.add(record));return record;
}
export function saveDownload(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
const recordKey=/^upstation-(bv|notes|markers|injection|knowledge|repair-history|repair-cases|repair-session|favorites|technical|technical-activity|alias|highlights|pdf-notes|pdf-links):([a-f0-9]{64})$/;
const preferenceKeys=new Set([workspaceStorageKey,'upstation-bv:colors','upstation-bv:intensity','upstation-hover-visible','upstation-markers-visible','upstation-note-indicators','upstation-board-panels','upstation-reader-split','upstation-view','upstation-multi-links','upstation-save-mode']);
const textFields=(x,fields)=>object(x)&&fields.every(k=>isText(x[k]));
const optionalText=(x,fields)=>fields.every(k=>x[k]===undefined||isText(x[k]));
const validMeasurement=m=>object(m)&&id(m.id)&&id(m.pointId)&&textFields(m,['ref','type','unit','condition'])&&(isText(m.pin)||Number.isFinite(m.pin))&&(isText(m.value)||Number.isFinite(m.value))&&optionalText(m,['notes','source','time'])&&(!m.kind||['observed','reference'].includes(m.kind));
const validRepairCase=x=>object(x)&&id(x.id)&&isText(x.title)&&typeof x.closed==='boolean'&&optionalText(x,['serviceOrder','created','outcome','model','symptom','errorCode','cause','correction','result']);
export function measurementsForCase(measurements,caseId=''){
 return measurements.filter(m=>m.kind==='reference'||(caseId?m.caseId===caseId:!m.caseId));
}
export function mergeRepairCaseRecords(current,incoming,measurements){
 const supplied=incoming===undefined?[]:incoming;
 if(!arr(current,validRepairCase)||!arr(supplied,validRepairCase)||supplied.length>10000)throw Error('Casos de reparo inválidos');
 const result=new Map(current.map(c=>[c.id,c]));
 if(result.size!==current.length||new Set(supplied.map(c=>c.id)).size!==supplied.length)throw Error('Identificador de caso duplicado');
 // Compare known identity marker; preserve local edits and refuse ambiguous ownership.
 const canonical=c=>JSON.stringify(Object.entries(c).sort(([a],[b])=>a.localeCompare(b)));
 for(const c of supplied){
  const prior=result.get(c.id);
  if(prior&&canonical(prior)!==canonical(c))throw Error('Conflito no caso de reparo '+c.id+'; ajuste o registro antes de importar');
  if(!prior)result.set(c.id,c);
 }
 for(const m of measurements){
  if(m.caseId!==undefined&&m.caseId!==null&&m.caseId!==''){
   if(!id(m.caseId)||!result.has(m.caseId)||m.kind==='reference'||!['before','after'].includes(m.repairPhase))throw Error('Medição vinculada a caso ausente ou inválido; importe também os dados do caso');
  }
 }
 return [...result.values()];
}
const validRequest=r=>object(r)&&isText(r.instruction)&&r.instruction.trim()&&(id(r.pointId)||id(r.net))&&optionalText(r,['id','condition','measurementType','result','stage'])&&(r.completed===undefined||typeof r.completed==='boolean');
const validNote=n=>object(n)&&id(n.id)&&isText(n.text)&&['components','nets'].includes(n.kind)&&id(n.target);
const validMarker=n=>object(n)&&id(n.id)&&id(n.pointId)&&id(n.kind)&&optionalText(n,['label','text','color','created']);
const statuses=new Set(['inferred','documented','repair-observed','validated']);
const validKnowledge=(v,hash)=>object(v)&&v.version===1&&v.board?.sha256===hash&&id(v.title)&&['start-sequence','reference-measurements','repair-history','ic-diagnostic'].includes(v.kind)&&arr(v.entries,e=>object(e)&&isText(e.instruction)&&statuses.has(e.status)&&arr(e.evidence,s=>isText(s))&&(e.status==='inferred'||e.evidence.length>0)&&optionalText(e,['reference','net','condition','stage','expected','observed']));
function safeRecord(key,v){
 const m=recordKey.exec(key);
 if(!m){if(!preferenceKeys.has(key))return false;if(key===workspaceStorageKey)return validWorkspacePreferences(v);if(key==='upstation-bv:colors')return object(v)&&Object.values(v).every(c=>typeof c==='string'&&/^#[a-f0-9]{6}$/i.test(c));if(key==='upstation-bv:intensity')return object(v)&&Object.values(v).every(n=>Number.isFinite(n)&&n>=0&&n<=1);if(key==='upstation-reader-split')return Number.isFinite(v)&&v>=20&&v<=80;if(key==='upstation-save-mode')return ['technical','complete','manual'].includes(v);if(key==='upstation-view')return ['board','pdf','both'].includes(v);return typeof v==='boolean';}
 const [,kind,hash]=m;
 switch(kind){
  case 'bv':return object(v)&&arr(v.measures||[],validMeasurement)&&arr(v.requests||[],validRequest)&&optionalText(v,['symptom'])&&(!v.view||object(v.view)&&Number.isFinite(v.view.zoom)&&v.view.zoom>0&&Number.isFinite(v.view.cx)&&Number.isFinite(v.view.cy)&&(!v.view.enabled||arr(v.view.enabled,x=>Number.isFinite(x)||isText(x,200))));
  case 'notes':return arr(v,validNote);
  case 'markers':return arr(v,validMarker);
  case 'technical':try{validateTechnical(v,hash);return true;}catch{return false;}
  case 'technical-activity':return object(v)&&Object.keys(v).length<=3000&&Object.values(v).every(a=>object(a)&&object(a.results)&&id(a.methodId)&&Number.isSafeInteger(a.version)&&a.version>0&&(a.step===null||id(a.step))&&Object.keys(a.results).length<=300&&Object.values(a.results).every(r=>object(r)&&['correct','incorrect','skipped'].includes(r.result)&&isText(r.value,5000)&&isText(r.notes,20000)));
  case 'knowledge':return arr(v,x=>validKnowledge(x,hash));
  case 'repair-history':return arr(v,x=>object(x));
  case 'repair-cases':return arr(v,validRepairCase)&&new Set(v.map(x=>x.id)).size===v.length;
  case 'repair-session':return object(v)&&(v.id===''||id(v.id))&&['before','after'].includes(v.phase);
  case 'favorites':return arr(v,x=>object(x)&&(x.kind==='component'?id(x.ref):x.kind==='net'&&(Number.isFinite(x.id)||id(x.id))));
  case 'alias':return object(v)&&['components','nets'].every(k=>v[k]===undefined||object(v[k])&&Object.values(v[k]).every(x=>isText(x,200)));
  case 'injection':return object(v)&&(v.board===undefined||v.board===null||Number.isFinite(v.board))&&(v.nets===undefined||object(v.nets)&&Object.values(v.nets).every(x=>Number.isFinite(x)));
  case 'highlights':return arr(v,x=>Array.isArray(x)&&x.length===2&&(Number.isFinite(x[0])||isText(x[0],200))&&/^#[0-9a-f]{6}$/i.test(x[1]));
  case 'pdf-links':return arr(v,x=>typeof x==='string'&&hashPattern.test(x));
  case 'pdf-notes':return arr(v,x=>object(x)&&id(x.id)&&Number.isInteger(x.page)&&x.page>=1&&isText(x.text));
  default:return false;
 }
}
// Validate a proposed local snapshot before any storage mutation.
export function validateLocalRecovery(hash,type,value,session,cases,active){
 if(!hashPattern.test(hash)||value?.board?.sha256!==hash)throw Error('Backup de outra placa');
 let key,data;
 if(type==='measurements'||type==='diagnostic'){
  key='upstation-bv:'+hash;
  data=type==='measurements'?{...session,measures:value.measurements}:{...session,requests:value.requests,symptom:value.symptom};
  if(type==='measurements'&&!Array.isArray(value.measurements)||type==='diagnostic'&&!Array.isArray(value.requests))throw Error('Backup incompleto');
 }else if(type==='mapping'){key='upstation-alias:'+hash;data=value;}
 else{key='upstation-'+type+':'+hash;data=value.data;}
 if(!safeRecord(key,data))throw Error('Conteúdo do backup inválido');
 const nextCases=type==='repair-cases'?data:cases,nextSession=key==='upstation-bv:'+hash?data:session,nextActive=type==='repair-session'?data:active;
 mergeRepairCaseRecords(nextCases,[],nextSession.measures||[]);
 if(nextActive?.id&&!nextCases.some(c=>c.id===nextActive.id))throw Error('Caso ativo ausente no backup');
 return {key,data};
}
function fromStorage(key,raw){return key==='upstation-view'?raw:JSON.parse(raw);}
function toStorage(key,value){return key==='upstation-view'?value:JSON.stringify(value);}
function base64(bytes){let out='';for(let i=0;i<bytes.length;i+=32768)out+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(out);}
function decode64(v){if(typeof v!=='string'||v.length>Math.ceil(maxFile/3)*4)throw Error('Anexo de backup acima do limite');return Uint8Array.from(atob(v),c=>c.charCodeAt(0));}
export async function createTechnicalBackup(storage=localStorage){
 const records=[],skipped=[];
 for(let i=0;i<storage.length;i++){const key=storage.key(i);if(!recordKey.test(key)&&!preferenceKeys.has(key))continue;try{const value=fromStorage(key,storage.getItem(key));if(!safeRecord(key,value))throw Error('Formato inválido');records.push({key,value});}catch{skipped.push(key);}}
 const attachments=[];for(const {blob,...a} of await getAttachments())attachments.push({...a,data:base64(new Uint8Array(await blob.arrayBuffer()))});
 return {schema:'upstation-technical-backup/v1',created:new Date().toISOString(),records,attachments,skipped};
}
export function validateBackupRecords(data){
 if(data?.schema!=='upstation-technical-backup/v1'||!Array.isArray(data.records)||!Array.isArray(data.attachments)||data.records.length>50000||data.attachments.length>10000)throw Error('Backup incompatível.');
 const keys=new Set();
 for(const r of data.records){if(!object(r)||typeof r.key!=='string'||keys.has(r.key)||!safeRecord(r.key,r.value))throw Error('Registro de backup inválido: '+String(r?.key||'?'));keys.add(r.key);}
 return data.records;
}
export async function readTechnicalBackup(file){
 if(file.size>maxBackup)throw Error('Backup acima de 100 MB.');
 const data=JSON.parse(await file.text());validateBackupRecords(data);
 let size=0;const ids=new Set(),attachments=[];
 for(const a of data.attachments){
  if(!object(a)||!id(a.id)||ids.has(a.id)||!hashPattern.test(a.boardHash)||!hashPattern.test(a.hash)||!isText(a.name,255)||!isText(a.caption,2000)||!isText(a.target,300)||!isText(a.created,100))throw Error('Anexo de backup inválido');
  ids.add(a.id);const bytes=decode64(a.data);size+=bytes.length;if(size>maxAttachments)throw Error('Backup excede o limite de anexos.');
  const type=await validateBytes(a.name,bytes);if(await sha(bytes)!==a.hash)throw Error('Hash de anexo divergente: '+a.name);
  attachments.push({id:a.id,boardHash:a.boardHash,hash:a.hash,name:a.name,type,caption:a.caption,target:a.target,created:a.created,blob:new Blob([bytes],{type})});
 }
 return {records:data.records,attachments};
}
// Fill absent records only. Conflicting records stay untouched, including changed technical evidence.
export async function restoreTechnicalBackup(data,storage=localStorage){
 const existing=await getAttachments(),ids=new Set(existing.map(a=>a.id)),conflicts=[],added=[],duplicates=[];let bytes=existing.reduce((n,a)=>n+a.blob.size,0);
 for(const r of data.records){const old=storage.getItem(r.key),value=toStorage(r.key,r.value);if(old!==null){(old===value?duplicates:conflicts).push(r.key);continue;}added.push(r);}
 const newAttachments=[];for(const a of data.attachments){if(ids.has(a.id)){conflicts.push('Anexo: '+a.name);continue;}if(existing.some(b=>b.boardHash===a.boardHash&&b.hash===a.hash&&b.target===a.target)){duplicates.push('Anexo: '+a.name);continue;}bytes+=a.blob.size;if(bytes>maxAttachments)throw Error('O backup excede o espaço permitido para anexos. Nenhum registro foi restaurado.');newAttachments.push(a);}
 const written=[];try{
  for(const r of added){if(storage.getItem(r.key)!==null){conflicts.push(r.key);continue;}storage.setItem(r.key,toStorage(r.key,r.value));written.push(r.key);}
  if(newAttachments.length)await tx('readwrite',s=>{let r;for(const a of newAttachments)r=s.add(a);return r;});
 }catch(e){for(const key of written)storage.removeItem(key);throw e;}
 return {added:written.length+newAttachments.length,duplicates,conflicts};
}
