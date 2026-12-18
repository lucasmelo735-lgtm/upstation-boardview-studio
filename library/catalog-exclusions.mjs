// User intent, not a derived index. Exclusions survive catalogue rebuilds.
import {readFileSync,statSync} from 'node:fs';
import {writeFile,rename,unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {isAbsolute,dirname} from 'node:path';
const max=16*1024*1024,hash=/^[a-f0-9]{64}$/,uuid=/^[a-f0-9-]{36}$/;
function validate(rows){
 if(!Array.isArray(rows)||rows.length>20000||new Set(rows.map(r=>r?.id)).size!==rows.length)throw Error('Exclusões inválidas');
 for(const r of rows)if(!r||!uuid.test(r.id)||!['document','folder'].includes(r.scope)||typeof r.path!=='string'||r.path.length>32768||!isAbsolute(r.path)||r.scope==='document'&&!hash.test(r.sha256)||r.scope==='folder'&&r.sha256!==null)throw Error('Exclusão inválida');
 return rows;
}
export function loadExclusions(path){
 try{if(statSync(path).size>max)throw Error('Arquivo acima do limite');const data=JSON.parse(readFileSync(path,'utf8'));if(data.version!==1)throw Error('Versão inválida');return validate(data.entries);}
 catch(e){if(e.code==='ENOENT')return [];throw Error('Exclusões da biblioteca preservadas; não foi possível ler: '+e.message);}
}
export async function saveExclusions(path,rows){
 const bytes=JSON.stringify({version:1,entries:validate(rows)},null,2);
 if(Buffer.byteLength(bytes)>max)throw Error('Limite de exclusões atingido');
 const tmp=path+'.'+randomUUID()+'.tmp';
 try{await writeFile(tmp,bytes,{flag:'wx',mode:0o600});await rename(tmp,path);}
 finally{await unlink(tmp).catch(()=>{});}
}
export function isExcluded(rows,path,sha256){return rows.some(r=>r.scope==='folder'?dirname(path)===r.path:path===r.path&&sha256===r.sha256);}
