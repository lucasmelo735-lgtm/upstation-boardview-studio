import {archiveLimit,archiveOutputLimit,maxArchiveEntries,safeArchivePath,isTechnicalDocument,documentLimit,crc32,archiveFormat,validateArchiveSelection} from './archive-utils.js';
export function inspectZip(input){
 const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
 if(bytes.length>archiveLimit)throw Error('ZIP acima de 256 MiB');
 archiveFormat(bytes,'archive.zip');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let end=-1;
 for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--){if(v.getUint32(p,true)===0x06054b50&&p+22+v.getUint16(p+20,true)===bytes.length){end=p;break;}}
 if(end<0)throw Error('ZIP inválido');
 const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),start=v.getUint32(end+16,true);
 if(v.getUint16(end+4,true)||v.getUint16(end+6,true)||count!==v.getUint16(end+8,true)||count>maxArchiveEntries||start+size!==end)throw Error('ZIP multipartes, ZIP64 ou diretório inválido');
 let p=start;const entries=[],seen=new Set();let skipped=0;
 for(let n=0;n<count;n++){
  if(p+46>start+size||v.getUint32(p,true)!==0x02014b50)throw Error('Diretório ZIP inválido');
  const version=v.getUint16(p+4,true),flags=v.getUint16(p+8,true),method=v.getUint16(p+10,true),crc=v.getUint32(p+16,true),compressed=v.getUint32(p+20,true),length=v.getUint32(p+24,true),nl=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true),disk=v.getUint16(p+34,true),attributes=v.getUint32(p+38,true),offset=v.getUint32(p+42,true);
  if(p+46+nl+extra+comment>start+size||disk||[compressed,length,offset].includes(0xffffffff))throw Error('Entrada ZIP inválida ou ZIP64');
  const raw=bytes.subarray(p+46,p+46+nl);let path;
  try{path=safeArchivePath(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{path=null;}
  p+=46+nl+extra+comment;
  // Unix symlink/special file or DOS directory/reparse point: never extract.
  const mode=(attributes>>>16)&0xf000;
  if(!path||!isTechnicalDocument(path)||(attributes&0x410)||((version>>>8)===3&&mode&&mode!==0x8000)){skipped++;continue;}
  const key=path.toLowerCase();
  if(seen.has(key))throw Error('Nomes de entrada duplicados ou ambíguos');
  seen.add(key);
  if(offset+30>start||v.getUint32(offset,true)!==0x04034b50||v.getUint16(offset+8,true)!==method||v.getUint16(offset+6,true)!==flags)throw Error('Cabeçalho local ZIP inválido');
  const localLength=v.getUint16(offset+26,true),localExtra=v.getUint16(offset+28,true),begin=offset+30+localLength+localExtra;
  if(begin+compressed>start||localLength!==raw.length||raw.some((b,i)=>b!==bytes[offset+30+i]))throw Error('Dados ou nome ZIP divergentes');
  if(!(flags&8)&&(v.getUint32(offset+14,true)!==crc||v.getUint32(offset+18,true)!==compressed||v.getUint32(offset+22,true)!==length))throw Error('Metadados locais ZIP divergentes');
  const disabled=flags&0x41?'Protegido por senha':![0,8].includes(method)?'Método não suportado':length>documentLimit(path)?'Acima do limite de abertura':null;
  entries.push({id:n,path,name:path.split('/').pop(),size:length,disabled,method,crc,compressed,begin});
 }
 if(p!==start+size)throw Error('Diretório ZIP divergente');
 return {bytes,entries,skipped};
}
export function publicZipEntries(entries){return entries.map(({id,path,name,size,disabled})=>({id,path,name,size,disabled}));}
export async function extractZipEntries(session,ids,signal){
 const docs=validateArchiveSelection(session.entries,ids,archiveOutputLimit),out=[];
 for(const d of docs){
  signal?.throwIfAborted();
  let data=session.bytes.subarray(d.begin,d.begin+d.compressed);
  if(d.method===8){
   const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
   const chunks=[];let actual=0;
   try{while(true){signal?.throwIfAborted();const {done,value}=await reader.read();if(done)break;actual+=value.length;if(actual>d.size)throw Error('Expansão ZIP excedida');chunks.push(value);}}
   finally{await reader.cancel().catch(()=>{});}
   data=new Uint8Array(await new Blob(chunks).arrayBuffer());
  }
  signal?.throwIfAborted();
  if(data.length!==d.size)throw Error('Tamanho ZIP divergente');
  if(crc32(data)!==d.crc)throw Error('Falha de integridade CRC: '+d.name);
  out.push({name:d.name,bytes:data.slice()});
 }
 return out;
}
