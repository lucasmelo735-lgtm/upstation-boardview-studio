// Shared policy for untrusted archive entry names and bounded technical documents.
export const MiB=1024*1024;
export const archiveLimit=256*MiB;
export const nativeArchiveLimit=128*MiB;
// Desktop catalog only: copied to isolated disk staging with streaming SHA.
export const catalogArchiveLimit=4096*MiB;
export const archiveOutputLimit=256*MiB;
export const openingLimit=512*MiB;
export const maxArchiveEntries=2000;
export const maxDocuments=100;
export const isTechnicalDocument=name=>/\.(pdf|pcb|brd|bvr|bv|cad|bdv|fz|tvw|cae)$/i.test(name);
export const isArchive=name=>/\.(zip|rar|7z)$/i.test(name);
export const documentLimit=name=>/\.pdf$/i.test(name)?256*MiB:100*MiB;
export function safeArchivePath(path){
 if(typeof path!=='string'||!path||path.length>1024||/[\x00-\x1f\x7f<>:"|?*]/.test(path)||/^[\\/@-]/.test(path))return null;
 const parts=path.replaceAll('\\','/').split('/');
 if(parts.length>24||parts.some(p=>!p||p==='.'||p==='..'||p.length>255||/[. ]$/.test(p)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)))return null;
 return parts.join('/');
}
const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
export function crc32(data){let crc=0xffffffff;for(const byte of data)crc=(crc>>>8)^table[(crc^byte)&255];return (crc^0xffffffff)>>>0;}
export function archiveFormat(bytes,name){
 const match=signature=>signature.every((b,i)=>bytes[i]===b);
 if(/\.rar$/i.test(name)){
  if(match([0x52,0x61,0x72,0x21,0x1a,0x07,0x01,0x00]))return 'Rar5';
  if(match([0x52,0x61,0x72,0x21,0x1a,0x07,0x00]))return 'Rar';
 }
 if(/\.7z$/i.test(name)&&match([0x37,0x7a,0xbc,0xaf,0x27,0x1c]))return '7z';
 if(/\.zip$/i.test(name)&&(match([0x50,0x4b,0x03,0x04])||match([0x50,0x4b,0x05,0x06])))return 'zip';
 throw Error('Assinatura do arquivo compactado inválida ou formato não suportado');
}
export function validateArchiveSelection(entries,ids,budget=archiveOutputLimit){
 if(!Array.isArray(ids)||!ids.length||ids.length>maxDocuments||new Set(ids).size!==ids.length)throw Error('Seleção de documentos inválida');
 const docs=ids.map(id=>entries.find(e=>e.id===id));
 if(docs.some(d=>!d||d.disabled))throw Error('Documento indisponível ou seleção inválida');
 const total=docs.reduce((n,d)=>n+d.size,0);
 if(total>budget||total>archiveOutputLimit)throw Error('Limite de extração excedido (256 MiB por compactado)');
 return docs;
}
