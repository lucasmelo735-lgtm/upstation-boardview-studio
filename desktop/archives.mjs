// Optional local 7-Zip backend. Only fixed trusted installation paths; no shell,
// no arbitrary commands/paths from the renderer, no extracted files on disk.
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm,realpath,lstat} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {nativeArchiveLimit,archiveOutputLimit,openingLimit,maxArchiveEntries,archiveFormat,safeArchivePath,isTechnicalDocument,documentLimit,crc32} from '../archive-utils.js';
const minVersion=[26,6],maxListing=4*1024*1024;
const timeout=45_000,expiry=10*60_000;
const installedMessage='Para abrir RAR/RAR5 e 7Z no desktop, instale o 7-Zip oficial 26.06 ou mais recente (pasta padrão).';
async function installed7Zip(signal){
 const candidates=process.platform==='win32'?[...new Set([process.env.ProgramW6432,process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean).map(p=>join(p,'7-Zip','7z.exe')))]:['/usr/bin/7zz','/usr/bin/7z','/usr/local/bin/7zz','/opt/homebrew/bin/7zz'];
 for(const path of candidates)try{
  if(!(await lstat(path)).isFile()||relative(path,await realpath(path))!=='')continue;
  await requireVersion(path,signal);return path;
 }catch{if(signal?.aborted)throw Error('Operação cancelada');}
 throw Error(installedMessage);
}
async function run(exe,args,{limit=1024*1024,signal,cwd}={}){
 if(signal?.aborted)throw Error('Operação cancelada');
 return new Promise((resolve,reject)=>{
  const child=spawn(exe,args,{shell:false,windowsHide:true,stdio:['ignore','pipe','pipe'],cwd});
  const chunks=[];let length=0,stderrLength=0,reason=null,done=false;
  const stop=message=>{reason??=message;child.kill('SIGKILL');};
  const onAbort=()=>stop('Operação cancelada');
  signal?.addEventListener('abort',onAbort,{once:true});
  const timer=setTimeout(()=>stop('Tempo limite de decodificação excedido'),timeout);
  const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',onAbort);error?reject(error):resolve(value);};
  child.stdout.on('data',data=>{if(reason)return;length+=data.length;if(length>limit){stop('Limite de saída do descompactador excedido');return;}chunks.push(data);});
  child.stderr.on('data',data=>{stderrLength+=data.length;if(stderrLength>maxListing)stop('Saída de erro acima do limite');});
  child.once('error',()=>finish(Error('Não foi possível iniciar o 7-Zip oficial')));
  child.once('close',code=>{const error=reason?Error(reason):code!==0?Error('7-Zip recusou o arquivo: compactado inválido, protegido por senha ou corrompido.'):null;finish(error,error?null:Buffer.concat(chunks,length));});
 });
}
async function requireVersion(exe,signal){
 const text=(await run(exe,['i'],{limit:maxListing,signal})).toString('utf8');
 const m=text.match(/(?:7-Zip|7-Zip \(z\))\s+(\d+)\.(\d+)/i);
 if(!m||Number(m[1])<minVersion[0]||Number(m[1])===minVersion[0]&&Number(m[2])<minVersion[1])throw Error(installedMessage);
}
export function parse7ZipListing(text){
 // -slt -ba yields blank-line-separated records. Reject malformed output,
 // path lines with controls, duplicate keys or ambiguous filenames.
 const blocks=text.replace(/\r\n/g,'\n').replace(/^\n+|\n+$/g,'').split(/\n{2,}/).filter(Boolean);
 if(blocks.length>maxArchiveEntries)throw Error('Mais de 2.000 entradas no compactado');
 const entries=[],seen=new Set();let total=0,skipped=0;
 for(const [id,block] of blocks.entries()){
  const fields=new Map();
  for(const line of block.split('\n')){
   const m=line.match(/^([A-Za-z][A-Za-z0-9 _-]*) = (.*)$/);
   if(!m||fields.has(m[1]))throw Error('Listagem do compactado inválida ou ambígua');
   fields.set(m[1],m[2]);
  }
  const raw=fields.get('Path'),sizeString=fields.get('Size');
  if(raw===undefined)throw Error('Entrada sem caminho na listagem');
  const size=Number(sizeString),directory=fields.get('Folder')==='+'||/^D/i.test(fields.get('Attributes')||'');
  if(!directory&&(!/^\d+$/.test(sizeString||'')||!Number.isSafeInteger(size)||size<0))throw Error('Tamanho de entrada inválido');
  if(!directory)total+=size;
  if(total>openingLimit)throw Error('Compactado declara mais de 512 MiB de conteúdo');
  const path=safeArchivePath(raw),attr=fields.get('Attributes')||'';
  const linked=[...fields].some(([k,v])=>/(?:link|reparse|alternate stream)/i.test(k)&&v&&v!=='-')||/(?:^|\s)l[rwx-]{9}/.test(attr)||/^L/.test(attr);
  if(directory||linked||!path||!isTechnicalDocument(path)){skipped++;continue;}
  const key=path.toLowerCase();
  if(seen.has(key))throw Error('Nomes de entrada duplicados ou ambíguos');
  seen.add(key);
  const digest=fields.get('CRC')||'';
  const disabled=fields.get('Encrypted')!=='-'?'Protegido por senha ou estado desconhecido':size>documentLimit(path)?'Acima do limite de abertura':!/^[A-Fa-f0-9]{8}$/.test(digest)?'CRC não disponível':null;
  entries.push({id,path,name:path.split('/').pop(),raw,size,crc:parseInt(digest,16),disabled});
 }
 return {entries,skipped};
}
export function createArchiveService({executable=null}={}){
 let current=null;
 async function close(token){
  const session=current;if(!session||token&&session.id!==token)return false;
  current=null;clearTimeout(session.timer);session.controller.abort();
  try{await session.task;}catch{}
  if(session.dir)await rm(session.dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  return true;
 }
 function active(token){
  if(!current||current.id!==token)throw Error('Sessão de compactado encerrada');
  return current;
 }
 return {
  async inspect(bytes,name){
   if(current)throw Error('Já existe um arquivo compactado em análise');
   if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>nativeArchiveLimit||typeof name!=='string'||name.length>1024)throw Error('Compactado inválido ou acima de 128 MiB');
   const format=archiveFormat(bytes,name);
   if(!['Rar','Rar5','7z'].includes(format))throw Error('Formato não suportado pelo descompactador desktop');
   const session={id:randomUUID(),controller:new AbortController(),dir:null,entries:[],used:0,read:new Set(),busy:true};
   current=session;session.timer=setTimeout(()=>void close(session.id).catch(()=>{}),expiry);session.timer.unref();
   try{
    session.task=(async()=>{
     const exe=executable||await installed7Zip(session.controller.signal);if(executable)await requireVersion(exe,session.controller.signal);
     if(session.controller.signal.aborted)throw Error('Operação cancelada');
     session.exe=exe;session.format=format;
     session.dir=await mkdtemp(join(tmpdir(),'upstation-archive-'));
     session.path=join(session.dir,'source.'+(format==='7z'?'7z':'rar'));
     await writeFile(session.path,bytes,{flag:'wx',mode:0o600});
     const output=await run(exe,['l','-slt','-ba','-bd','-p-','-sccUTF-8','-t'+format,'--',session.path],{limit:maxListing,signal:session.controller.signal,cwd:session.dir});
     const result=parse7ZipListing(output.toString('utf8'));session.entries=result.entries;
     return {id:session.id,entries:result.entries.map(({id,path,name,size,disabled})=>({id,path,name,size,disabled})),skipped:result.skipped};
    })();
    return await session.task;
   }catch(e){await close(session.id);throw e;}
   finally{session.busy=false;}
  },
  async read(token,id){
   const s=active(token),doc=s.entries.find(e=>e.id===id);
   if(s.busy||!doc||doc.disabled||s.read.has(id)||s.read.size>=100||s.used+doc.size>archiveOutputLimit)throw Error('Seleção inválida ou limite de extração excedido');
   s.busy=true;
   try{
    // -so directs file bytes exclusively to stdout; -spd disables wildcards.
    // Path passed as one literal argument, never an output destination.
    s.task=run(s.exe,['x','-so','-spd','-y','-bd','-bb0','-bso0','-bsp0','-bse2','-p-','-mmt=1','-t'+s.format,'--',s.path,doc.raw],{limit:doc.size,signal:s.controller.signal,cwd:s.dir});
    const bytes=await s.task;
    if(bytes.length!==doc.size||crc32(bytes)!==doc.crc)throw Error('Falha de integridade do arquivo compactado: '+doc.name);
    s.used+=bytes.length;s.read.add(id);
    return {name:doc.name,bytes:Uint8Array.from(bytes)};
   }finally{s.busy=false;}
  },
  close,
 };
}
