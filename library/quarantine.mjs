import {realpath,stat,mkdir,link,unlink,writeFile,readFile} from 'node:fs/promises';
import {join,relative,isAbsolute,dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {hashFile} from './duplicates.mjs';
const inside=(root,path)=>{const r=relative(root,path);return r!==''&&!isAbsolute(r)&&!/^\.\.(?:[\\/]|$)/.test(r);};
async function personal(path,sources){
 const canonical=await realpath(path);
 if(relative(path,canonical)!=='')throw Error('Caminho redirecionado');
 const roots=await Promise.all(sources.map(async s=>({...s,path:await realpath(s.path)})));
 const matches=roots.filter(s=>inside(s.path,path));
 if(!matches.length||matches.some(s=>s.type!=='personal'))throw Error('Fonte protegida');
 return matches.sort((a,b)=>b.path.length-a.path.length)[0].path;
}
export async function quarantineDuplicate({path,keep,sha256},sources){
 if(path===keep||! /^[a-f0-9]{64}$/.test(sha256))throw Error('Seleção inválida');
 const root=await personal(path,sources);
 if(relative(keep,await realpath(keep))!=='')throw Error('Cópia preservada redirecionada');
 const a=await stat(path),b=await stat(keep);
 if(!a.isFile()||!b.isFile()||a.size!==b.size||await hashFile(path)!==sha256||await hashFile(keep)!==sha256)throw Error('Duplicidade não confirmada');
 const base=join(root,'.upstation-quarantine');
 await mkdir(base,{recursive:true});
 if(relative(base,await realpath(base))!=='')throw Error('Quarentena redirecionada');
 const id=randomUUID(),folder=join(base,id);
 await mkdir(folder);
 const stored=join(folder,'payload'),record={id,path,keep,sha256};
 await writeFile(join(folder,'record.json'),JSON.stringify(record),{flag:'wx'});
 await link(path,stored);
 if(await hashFile(stored)!==sha256||await hashFile(keep)!==sha256)throw Error('Arquivo alterado; nenhuma remoção realizada');
 await unlink(path);
 return record;
}
export async function restoreDuplicate(root,id,sources){
 if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Identificador inválido');
 const folder=join(root,'.upstation-quarantine',id),stored=join(folder,'payload');
 await personal(stored,sources);
 const record=JSON.parse(await readFile(join(folder,'record.json'),'utf8'));
 if(!inside(root,record.path)||relative(dirname(record.path),await realpath(dirname(record.path)))!=='')throw Error('Destino inválido');
 await personal(stored,sources);
 if(sources.some(s=>s.type!=='personal'&&inside(s.path,record.path)))throw Error('Destino protegido');
 if(await hashFile(stored)!==record.sha256)throw Error('Cópia alterada');
 await link(stored,record.path);
 await unlink(stored);
 return record.path;
}
