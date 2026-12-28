import {readdir,readFile,realpath,lstat} from 'node:fs/promises';
import {join,dirname,relative} from 'node:path';
import {createHash} from 'node:crypto';
const technical=/^(?:Sequencia_Start|Medicoes_Referencia|Historico_Reparos|Mapeamento|Diagnostico_CI|Correcoes_BoardView|Conhecimento_Tecnico|Metodos_Diagnostico|Perfis_Consumo)(?:[-_][a-z0-9-]+)?\.json$/i;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
async function verified(path,boardHash){
 if(relative(path,await realpath(path))!=='')throw Error('Arquivo redirecionado');
 const info=await lstat(path);if(!info.isFile()||info.size>2*1024*1024)throw Error('Registro inválido');
 const bytes=await readFile(path);if(bytes.length>2*1024*1024)throw Error('Registro acima do limite');
 const value=JSON.parse(bytes.toString('utf8'));
 if(value.board?.sha256!==boardHash)throw Error('Hash de placa divergente');
 return digest(bytes);
}
// Dry-run only. Copy only recognized adjacent records with exact board hash.
// Profile backups and arbitrary JSON are never migrated by this routine.
export async function planTechnicalCopies(entries,folder){
 const copies=[],warnings=[],occupied=new Map(),seen=new Set();
 try{
  if(relative(folder,await realpath(folder))!=='')throw Error('Destino redirecionado');
  for(const name of await readdir(folder))occupied.set(name.toLowerCase(),name);
 }catch(e){if(e.code!=='ENOENT')throw e;}
 for(const entry of entries.filter(e=>e.kind==='boardview')){
  const dir=dirname(entry.path);
  if(relative(dir,folder)==='')continue;
  let names;
  try{if(relative(dir,await realpath(dir))!=='')throw Error('Origem redirecionada');names=await readdir(dir);}
  catch(e){warnings.push('Registros não lidos em '+dir+': '+e.message);continue;}
  for(const name of names.filter(n=>technical.test(n)).sort()){
   const source=join(dir,name);let sha256;
   try{sha256=await verified(source,entry.sha256);}catch(e){warnings.push(name+': '+e.message);continue;}
   if(seen.has(sha256))continue;
   seen.add(sha256);
   let dest=name,attempt=0,skip=false;
   while(occupied.has(dest.toLowerCase())){
    const existing=join(folder,occupied.get(dest.toLowerCase()));
    try{if(await verified(existing,entry.sha256)===sha256){skip=true;break;}}catch{}
    dest=name.replace(/\.json$/i,'')+'-'+sha256.slice(0,12)+(attempt?'-'+attempt:'')+'.json';attempt++;
   }
   if(skip)continue;
   occupied.set(dest.toLowerCase(),dest);
   copies.push({source,destination:join(folder,dest),sha256,boardSha256:entry.sha256,action:'copy-only',requiresApproval:true});
   if(copies.length>500)throw Error('Divida a importação: mais de 500 registros técnicos');
  }
 }
 return {technicalCopies:copies,technicalWarnings:warnings.slice(0,100)};
}
