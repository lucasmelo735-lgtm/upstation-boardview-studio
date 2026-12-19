// Local-only generic tool for Codex and terminal use. Plan and approve are
// deliberately separate invocations; the approval binds exact document hashes.
import {realpath,stat,lstat,readFile,writeFile,open} from 'node:fs/promises';
import {join,relative,isAbsolute,dirname,basename} from 'node:path';
import {createHash} from 'node:crypto';
import {openLibrary} from '../desktop/library.mjs';
import {planDigest,sameApprovedDestinations} from '../library/organization-queue.mjs';
const [mode,sourceArg,destArg,workArg,...args]=process.argv.slice(2);
const within=(a,b)=>{const r=relative(a,b);return !r||!isAbsolute(r)&&!/^\.\.(?:[\\/]|$)/.test(r);};
const hash=v=>createHash('sha256').update(v).digest('hex');
const usage='Uso: node scripts/catalog-organize.mjs plan|apply|resume|status <acervo> <biblioteca> <trabalho> [plan: página inicial, páginas (1–10), files|archives|both; apply: nome-do-plano.json SHA256]';
async function safeLocalFile(path,allowMissing=false){
 try{const info=await lstat(path);if(!info.isFile()||info.nlink!==1||relative(path,await realpath(path))!=='')throw Error('Arquivo de trabalho inválido ou redirecionado: '+basename(path));}
 catch(e){if(!allowMissing||e.code!=='ENOENT')throw e;}
}
async function main(){
 if(!['plan','apply','resume','status'].includes(mode)||!sourceArg||!destArg||!workArg)throw Error(usage);
 const [source,destination,work]=await Promise.all([sourceArg,destArg,workArg].map(p=>realpath(p)));
 for(const p of [source,destination,work])if(!(await stat(p)).isDirectory())throw Error('Informe pastas existentes');
 if(within(work,source)||within(source,work)||within(work,destination)||within(destination,work))throw Error('Pasta de trabalho deve ser separada do acervo e da biblioteca');
 if(source!==destination&&(within(source,destination)||within(destination,source)))throw Error('Fontes e destino devem ser iguais para adesão, ou totalmente separados');
 const sources=source===destination?[{id:hash(source),path:source,type:'personal'}]:[{id:hash(source),path:source,type:'incoming'},{id:hash(destination),path:destination,type:'personal'}];
 const key=hash(JSON.stringify([source,destination])).slice(0,16),db=join(work,'catalog-organize-'+key+'.sqlite');
 for(const p of [db,db+'-wal',db+'-shm',db+'.organization.sqlite',db+'.organization.sqlite-wal',db+'.organization.sqlite-shm'])await safeLocalFile(p,true);
 // Exclusive lock prevents two invocations using one work directory. Dead
 // owners can be recovered; a live owner is never displaced.
 const lockPath=db+'.lock';let lock;
 for(let attempt=0;attempt<2;attempt++){
  try{lock=await open(lockPath,'wx',0o600);await lock.writeFile(String(process.pid));break;}
  catch(e){if(e.code!=='EEXIST')throw e;await safeLocalFile(lockPath);const pid=Number(await readFile(lockPath,'utf8'));if(!Number.isSafeInteger(pid)||pid<=0)throw Error('Lock inválido; revise a pasta de trabalho');
   try{process.kill(pid,0);throw Error('Outra sessão está trabalhando neste acervo');}catch(e){if(e.code!=='ESRCH')throw e;}
   const {unlink}=await import('node:fs/promises');await unlink(lockPath);
  }
 }
 if(!lock)throw Error('Não foi possível obter lock da catalogação');
 let api,interrupted=false,stop;
 try{
  api=openLibrary(db,{getSources:()=>structuredClone(sources),saveSources:async()=>{},async loadPdf(data){
   const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
   const assets=folder=>join(import.meta.dirname,'..','vendor','pdfjs',folder)+'/';
   const task=getDocument({data,isEvalSupported:false,enableXfa:false,useSystemFonts:false,cMapUrl:assets('cmaps'),cMapPacked:true,standardFontDataUrl:assets('standard_fonts')});
   try{return await task.promise;}catch(e){await task.destroy();throw e;}
  }});
  stop=()=>{interrupted=true;api.cancelScan();api.cancelArchiveAnalysis();api.cancelOrganization();};process.on('SIGINT',stop);
  if(mode==='status'){if(args.length)throw Error(usage);console.log(JSON.stringify(api.organizationQueue(destination,0),null,2));return;}
  if(mode==='plan'){
   const start=Number(args[0]??0),pages=Number(args[1]??1),scope=args[2]??'both';
   if(args.length>3||!Number.isSafeInteger(start)||start<0||start>1000000||!Number.isSafeInteger(pages)||pages<1||pages>10||!['files','archives','both'].includes(scope))throw Error(usage);
   console.log('Atualizando inventário local, sem alterar documentos...');
   const scan=await api.scan();if(interrupted)throw Error('Interrompido; o cache permite retomar.');
   const jobs=[],review=[],folders=new Map(),conflicting=new Set();
   const add=job=>{if(folders.has(job.plan.folder)&&!sameApprovedDestinations(folders.get(job.plan.folder).plan,job.plan)){conflicting.add(job.plan.folder);review.push({code:job.code,reason:'Mais de uma proposta para o mesmo destino: revise juntas.'});}else folders.set(job.plan.folder,job);jobs.push(job);};
   for(let page=start;page<start+pages&&!interrupted;page++){
    if(scope!=='archives'){
     const data=api.bulkProposals(page*20);
     for(const group of data.groups){if(interrupted)break;
      if(group.status!=='candidate'){review.push({code:group.code,reasons:group.reasons,documents:group.documents});continue;}
      try{const [job]=await api.prepareBulk([{code:group.code,documents:group.documents.map(({id,sha256})=>({id,sha256}))}],destination);add(job);}
      catch(e){review.push({code:group.code,reason:e.message});}
     }
     if(data.unknown)review.push({page,unknownDocuments:data.unknown,reason:'Documentos sem código exigem revisão manual.'});
    }
    if(scope!=='files'){
     const data=api.listCatalogArchives(page*50);
     for(const row of data.rows){if(interrupted)break;if(!row.available){review.push({archive:row.path,reason:'Indisponível'});continue;}
      try{
       const proposals=await api.archiveProposals(row.id);
       if(proposals.unknown||proposals.warnings.length)review.push({archive:row.path,unknown:proposals.unknown,warnings:proposals.warnings});
       for(const group of proposals.groups){
        if(group.status==='consolidated')continue;
        if(group.status!=='candidate'){review.push({archive:row.path,code:group.code,reasons:group.reasons});continue;}
        try{const [job]=await api.prepareArchiveQueue([{id:row.id,code:group.code,documents:group.documents.map(({id,sha256})=>({id,sha256}))}],destination);add(job);}
        catch(e){review.push({archive:row.path,code:group.code,reason:e.message});}
       }
      }catch(e){review.push({archive:row.path,reason:e.message});}
     }
    }
   }
   // Refuse cross-code identical bytes even when two different archives were
   // analysed independently. No implicit winner or merge.
   const hashOwners=new Map(),bad=new Set();
   for(const job of jobs)for(const d of [...job.plan.proposed,...job.plan.existingDuplicates]){
    const h=d.kind+':'+d.sha256,old=hashOwners.get(h);if(old&&old.code!==job.code){bad.add(old);bad.add(job);}else hashOwners.set(h,job);
   }
   for(const job of bad)review.push({code:job.code,reason:'SHA-256 compartilhado por códigos diferentes no plano.'});
   for(const folder of conflicting)review.push({folder,reason:'Destino múltiplo; nenhuma das propostas concorrentes será aplicada.'});
   const approvedCandidates=jobs.filter(j=>!bad.has(j)&&!conflicting.has(j.plan.folder));
   const report={schema:1,mode:'review-only',source,destination,scope,start,pages,interrupted,scan:{hashed:scan.hashed,reused:scan.reused,errors:scan.errors,indexErrors:scan.indexErrors},jobs:approvedCandidates,review};
   const name='plan-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json',serialized=JSON.stringify(report,null,2);
   await writeFile(join(work,name),serialized,{flag:'wx',mode:0o600});
   console.log(JSON.stringify({plan:name,sha256:hash(serialized),candidates:approvedCandidates.length,review:review.length,interrupted},null,2));return;
  }
  if(mode==='apply'){
   if(args.length!==2||basename(args[0])!==args[0]||!/^plan-[\w-]+\.json$/.test(args[0])||!/^[a-f0-9]{64}$/.test(args[1]))throw Error('Informe o nome do relatório e seu SHA-256 aprovado; '+usage);
   const path=join(work,args[0]);await safeLocalFile(path);
   if((await stat(path)).size>128*1024*1024)throw Error('Plano excede o limite; gere lotes menores');
   const raw=await readFile(path,'utf8');if(hash(raw)!==args[1])throw Error('SHA do relatório não corresponde à aprovação');
   const report=JSON.parse(raw);
   if(report.schema!==1||report.mode!=='review-only'||report.source!==source||report.destination!==destination||report.interrupted||!Array.isArray(report.jobs)||report.jobs.length>2000)throw Error('Relatório inválido ou interrompido');
   // Reconstruct every plan from current catalogue IDs; do not accept arbitrary
   // paths or identities from the approval document. Any stale plan is refused.
   await api.scan();if(interrupted)throw Error('Aprovação interrompida; nenhuma nova tarefa adicionada');
   const prepared=[];
   for(const job of report.jobs){
    if(interrupted)throw Error('Aprovação interrompida; nenhuma nova tarefa adicionada');
    let fresh;
    if(job.kind==='files')[fresh]=await api.prepareBulk([job.selection],destination);
    else if(job.kind==='archive')[fresh]=await api.prepareArchiveQueue([{id:job.archiveId,code:job.code,documents:job.verified.documents.map(({id,sha256})=>({id,sha256}))}],destination);
    else throw Error('Tipo de plano inválido');
    if(planDigest(fresh)!==planDigest(job))throw Error('Plano alterado: '+job.code+'; gere e aprove outro relatório.');
    prepared.push(fresh);
   }
   if(!prepared.length){console.log('Nenhuma proposta elegível.');return;}
   for(let i=0;i<prepared.length;i+=100)api.enqueueOrganization(destination,prepared.slice(i,i+100));
   console.log(prepared.length+' plano(s) salvo(s) na fila persistente. Iniciando execução...');
  }else if(args.length)throw Error(usage);
  // Existing queued jobs previously have individual explicit approval.
  while(!interrupted){const item=await api.runOrganizationItem(destination);if(!item)break;console.log(JSON.stringify({id:item.id,code:item.code,state:item.state,error:item.error}));if(item.state!=='done'){process.exitCode=2;break;}}
  console.log(JSON.stringify(api.organizationQueue(destination,0).counts));if(interrupted)process.exitCode=130;
 }finally{
  if(stop)process.removeListener('SIGINT',stop);api?.close();await lock.close();const {unlink}=await import('node:fs/promises');await unlink(lockPath);
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
