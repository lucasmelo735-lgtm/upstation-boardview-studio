import {realpath,open} from 'node:fs/promises';
import {resolve,extname,basename} from 'node:path';
const boards=new Set(['.pcb','.brd','.bvr','.bv','.cad','.bdv','.fz','.tvw','.cae','.gr','.f2b']);
export function shellFileArguments(argv,cwd,{development=false}={}){
 // Electron development has executable + app entry; packaged has executable only.
 return [...new Set(argv.slice(development?2:1).filter(a=>typeof a==='string'&&!a.startsWith('-')&&!a.includes('\0')&&(boards.has(extname(a).toLowerCase())||extname(a).toLowerCase()==='.pdf')).map(a=>resolve(cwd,a)))].slice(0,24);
}
export async function readShellFile(path){
 const kind=extname(path).toLowerCase()==='.pdf'?'schematic':boards.has(extname(path).toLowerCase())?'boardview':null;
 if(!kind)throw Error('Formato não aceito');
 const limit=(kind==='schematic'?256:100)*1024*1024;
 const canonical=await realpath(path),file=await open(canonical,'r');
 try{
  const before=await file.stat();if(!before.isFile()||before.size<1||before.size>limit)throw Error('Arquivo indisponível ou acima do limite de abertura');
  const bytes=await file.readFile(),after=await file.stat();
  if(bytes.length!==before.size||bytes.length>limit||after.mtimeMs!==before.mtimeMs||after.size!==before.size)throw Error('Arquivo alterado durante a leitura');
  return {name:basename(path),bytes:Uint8Array.from(bytes),kind};
 }finally{await file.close();}
}
