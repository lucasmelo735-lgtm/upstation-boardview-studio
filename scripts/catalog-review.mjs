// Generic local-only review utility. No copying, renaming, manifest writing or
// network access; a separate user-selected working folder stores derived data.
import {realpath,stat,lstat,open} from 'node:fs/promises';
import {join,relative,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import {openLibrary} from '../desktop/library.mjs';
const [sourceArg,workArg,...options]=process.argv.slice(2);
const within=(a,b)=>{const rel=relative(a,b);return !rel||!isAbsolute(rel)&&!/^\.\.(?:[\\/]|$)/.test(rel);};
async function main(){
 if(!sourceArg||!workArg||options.length>2)throw Error('Uso: node scripts/catalog-review.mjs <pasta do acervo> <pasta de trabalho existente e separada> [página inicial] [quantidade de páginas]');
 const source=await realpath(sourceArg),work=await realpath(workArg);
 if(!(await stat(source)).isDirectory()||!(await stat(work)).isDirectory()||within(source,work)||within(work,source))throw Error('Escolha pastas existentes, distintas e sem sobreposição.');
 const start=Number(options[0]??0),pages=Number(options[1]??5);
 if(!Number.isSafeInteger(start)||start<0||start>1000000||!Number.isSafeInteger(pages)||pages<1||pages>50)throw Error('Página inicial inválida ou quantidade fora de 1–50.');
 const hash=createHash('sha256').update(source).digest('hex'),db=join(work,'catalog-review-'+hash.slice(0,16)+'.sqlite'),report=join(work,'catalog-review-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json');
 for(const p of [db,db+'-wal',db+'-shm'])try{const info=await lstat(p);if(!info.isFile()||info.nlink!==1||relative(p,await realpath(p))!=='')throw Error('Cache de revisão inválido ou redirecionado');}catch(e){if(e.code!=='ENOENT')throw e;}
 const api=openLibrary(db,{
  getSources:()=>[{id:hash,path:source,type:'personal'}],saveSources:async()=>{},
  async loadPdf(data){
   const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
   const task=getDocument({data,isEvalSupported:false,enableXfa:false,useSystemFonts:false,cMapUrl:join(import.meta.dirname,'..','vendor','pdfjs','cmaps')+'/',cMapPacked:true,standardFontDataUrl:join(import.meta.dirname,'..','vendor','pdfjs','standard_fonts')+'/'});
   try{return await task.promise;}catch(e){await task.destroy();throw e;}
  }
 });
 let interrupted=false;
 const stop=()=>{interrupted=true;api.cancelScan();};
 process.once('SIGINT',stop);
 try{
  await api.scan();
  if(interrupted)throw Error('Varredura cancelada; cache de hashes preservado para retomar.');
  const first=api.bulkProposals(start*20),archives=api.listCatalogArchives(),file=await open(report,'wx',0o600);
  try{
   await file.writeFile(JSON.stringify({schema:1,mode:'review-only',requiresHumanConfirmation:true,totalGroups:first.total,unknownDocuments:first.unknown,totalArchives:archives.total,firstPage:start},null,2).slice(0,-2)+',\n  "groups": [\n');
   let count=0;
   for(let i=0;i<pages&&!interrupted;i++){
    const data=i===0?first:api.bulkProposals((start+i)*20);
    if(!data.groups.length)break;
    for(const group of data.groups){await file.writeFile((count++?',\n':'')+JSON.stringify(group));}
   }
   await file.writeFile('\n  ],\n  "interrupted": '+interrupted+'\n}\n');
   console.log(count+' propostas no relatório local. Nenhum original alterado. '+(interrupted?'Relatório parcial. ':'')+'Arquivo: '+report);
  }finally{await file.close();}
 }finally{process.removeListener('SIGINT',stop);api.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
