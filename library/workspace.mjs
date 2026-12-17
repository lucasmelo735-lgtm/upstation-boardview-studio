import {readFile,readdir,realpath,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,join,relative,basename} from 'node:path';
const manifestName=/^Identificacao(?:-complemento-[a-f0-9]{16})?\.json$/i;
const technicalName=/^(?:Sequencia_Start|Medicoes_Referencia|Historico_Reparos|Mapeamento|Diagnostico_CI)(?:[-_][a-z0-9-]+)?\.json$/i;
const sha=/^[a-f0-9]{64}$/;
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
export async function readEquipment(entry){
 if(!kinds.has(entry.kind))throw Error('Documento inválido');
 const folder=dirname(entry.path);
 if(relative(folder,await realpath(folder))!=='')throw Error('Pasta redirecionada');
 const names=await readdir(folder);
 if(!names.some(n=>n.toLowerCase()==='identificacao.json'))return null;
 const warnings=[],docs=new Map();
 let identity;
 for(const name of names.filter(n=>manifestName.test(n)).sort((a,b)=>Number(b.toLowerCase()==='identificacao.json')-Number(a.toLowerCase()==='identificacao.json'))){
  const m=JSON.parse(await localBytes(join(folder,name),2*1024*1024));
  if(m.status!=='confirmed'||!Array.isArray(m.evidence)||!m.evidence.length||!m.evidence.every(v=>typeof v==='string'&&v.trim())||!Array.isArray(m.documents))throw Error('Identificação não confirmada: '+name);
  const fields=['category','manufacturer','boardCode','revision'];
  if(!fields.every(k=>typeof m[k]==='string'&&m[k].trim()))throw Error('Identificação incompleta');
  if(identity&&fields.some(k=>identity[k]!==m[k]))throw Error('Identificações conflitantes');
  const models=[...new Set([...(identity?.models||[]),...(Array.isArray(m.models)?m.models:[]),...(typeof m.model==='string'?m.model.split(';'):[])].filter(v=>typeof v==='string').map(v=>v.trim()).filter(Boolean))];
  identity={...Object.fromEntries(fields.map(k=>[k,m[k]])),models,model:models.join('; ')};
  for(const d of m.documents){
   if(typeof d.name!=='string'||d.name!==basename(d.name)||/[\\/:]/.test(d.name)||!kinds.has(d.kind)||!sha.test(d.sha256))throw Error('Documento inválido no manifesto');
   const key=d.name.toLowerCase(),prior=docs.get(key);
   if(prior&&(prior.sha256!==d.sha256||prior.kind!==d.kind))throw Error('Documentos conflitantes');
   docs.set(key,d);
  }
 }
 const selected=docs.get(entry.name.toLowerCase());
 if(!selected||selected.sha256!==entry.sha256||selected.kind!==entry.kind)return null;
 const modelFile='Modelos_Compativeis.json';
 if(names.includes(modelFile)){
  const override=JSON.parse(await localBytes(join(folder,modelFile),2*1024*1024));
  if(!['category','manufacturer','boardCode','revision'].every(k=>override[k]===identity[k])||!Array.isArray(override.models)||override.models.some(v=>typeof v!=='string'||!v.trim()||v.length>500))throw Error('Lista de modelos inválida');
  identity.models=[...new Set(override.models)];identity.model=identity.models.join('; ');
 }
 const boards=[...docs.values()].filter(d=>d.kind==='boardview'),pdfs=[...docs.values()].filter(d=>d.kind==='schematic');
 const board=entry.kind==='boardview'?selected:boards.length===1?boards[0]:null;
 const pdf=entry.kind==='schematic'?selected:pdfs.length===1?pdfs[0]:null;
 if(!board)warnings.push('Selecione o boardview exato; há zero ou múltiplas placas associadas.');
 if(!pdf)warnings.push('Selecione o esquema exato; há zero ou múltiplos PDFs associados.');
 async function verified(d){
  if(!d)return null;
  const bytes=await localBytes(join(folder,d.name),maxBytes);
  if(digest(bytes)!==d.sha256)throw Error('Documento alterado: '+d.name);
  return {name:d.name,kind:d.kind,bytes:Uint8Array.from(bytes),sha256:d.sha256};
 }
 const records=[];
 if(board)for(const name of names.filter(n=>technicalName.test(n))){
  try{
   const data=JSON.parse(await localBytes(join(folder,name),2*1024*1024));
   if(data.board?.sha256!==board.sha256)throw Error('Vínculo SHA-256 diferente');
   records.push({name,data});
  }catch(e){warnings.push(name+': '+e.message);}
 }
 return {identity,board:await verified(board),pdf:await verified(pdf),records,warnings};
}
