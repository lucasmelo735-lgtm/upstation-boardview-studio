// Synthetic scale regression (no user material, temporary directory removed).
import {mkdtemp,mkdir,writeFile,realpath,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {performance} from 'node:perf_hooks';
import {openLibrary} from '../desktop/library.mjs';
import {syntheticBoard,syntheticPdf} from '../tests/fixtures.mjs';
import {zipFixture} from '../tests/archive-fixtures.mjs';
const n=Number(process.argv[2]??1200);
if(!Number.isSafeInteger(n)||n<100||n>3000)throw Error('Use 100–3000 placas sintéticas');
const base=await realpath(await mkdtemp(join(tmpdir(),'upstation-bench-'))),root=join(base,'materials'),db=join(base,'index.sqlite');
await mkdir(root);
const config={getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf:async data=>({numPages:1,getPage:async()=>({getTextContent:async()=>({items:[{str:Buffer.from(data).toString().match(/Td \(([^)]*)\) Tj/)?.[1]||''}]}),cleanup(){}}),async destroy(){}})};
let api;
const timed=async(fn)=>{const start=performance.now(),value=await fn();return {ms:Math.round(performance.now()-start),value};};
try{
 for(let i=0;i<n;i++){
  const code=['EDM','KTE','SAB'][Math.floor(i/1000)]+'-'+String(i%1000).padStart(3,'0'),board=Buffer.from(syntheticBoard.toString().replace('Part R1','Part R'+(i+1))),pdf=syntheticPdf(code);
  const dir=join(root,'batch-'+Math.floor(i/100));await mkdir(dir,{recursive:true});
  await Promise.all([writeFile(join(dir,code+'.bdv'),board),writeFile(join(dir,code+'.pdf'),pdf),writeFile(join(dir,code+'.zip'),zipFixture([{name:code+'.bdv',bytes:board},{name:code+'.pdf',bytes:pdf}]))]);
 }
 api=openLibrary(db,config);
 const first=await timed(()=>api.scan()),inc=await timed(()=>api.scan());
 const p=await timed(()=>api.bulkProposals()),archives=await timed(()=>api.listCatalogArchives());
 const selections=p.value.groups.filter(g=>g.status==='candidate').map(g=>({code:g.code,documents:g.documents.map(({id,sha256})=>({id,sha256}))}));
 const prepared=await timed(()=>api.prepareBulk(selections,root)),enqueued=await timed(()=>api.enqueueOrganization(root,prepared.value));
 const half=Math.floor(enqueued.value.length/2);
 const run=await timed(async()=>{for(let i=0;i<half;i++){const item=await api.runOrganizationItem(root,enqueued.value[i]);if(item?.state!=='done')throw Error(item?.error||'Erro de fila');}});
 api.close();api=openLibrary(db,config);
 const countsBefore=api.organizationQueue(root).counts;
 const remaining=await timed(async()=>{for(const id of enqueued.value.slice(half)){const item=await api.runOrganizationItem(root,id);if(item?.state!=='done')throw Error(item?.error||'Erro de fila');}});
 console.log(JSON.stringify({synthetic:true,documents:n*2,archives:n,firstMs:first.ms,incrementalMs:inc.ms,hashesReused:inc.value.reused,groups:p.value.total,proposalPageMs:p.ms,archivePageMs:archives.ms,planMs:prepared.ms,queueMs:enqueued.ms,firstHalfMs:run.ms,countsAfterReopen:countsBefore,remainingMs:remaining.ms,final:api.organizationQueue(root).counts,rssMiB:Math.round(process.memoryUsage().rss/1048576)},null,2));
}finally{api?.close();await rm(base,{recursive:true,force:true});}
