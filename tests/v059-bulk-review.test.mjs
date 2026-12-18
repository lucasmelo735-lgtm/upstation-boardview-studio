import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openLibrary} from '../desktop/library.mjs';
import {bulkReviewProposal} from '../library/bulk-review.mjs';
import {identityHints,summarizeIdentityHints} from '../desktop/import-identity.mjs';
import {filterSuggestedModels} from '../plate-identity.js';
import {zipFixture} from './archive-fixtures.mjs';
import {syntheticBoard,syntheticPdf} from './fixtures.mjs';
const rows=[
 {id:'b',name:'EDM010.bdv',path:'/fixture/edm010.bdv',kind:'boardview',sha256:'a'.repeat(64),indexed:true},
 {id:'p',name:'EDM-010.pdf',path:'/fixture/edm010.pdf',kind:'schematic',sha256:'b'.repeat(64),indexed:true}
];
const textFor=()=> 'Sony PlayStation 5 EDM-010 R1 GND SWITCH CONTROL';
test('mass proposals require native text evidence, a unique pair, parsed files, and manual confirmation',()=>{
 const proposed=bulkReviewProposal('EDM010',rows,{textFor,refsFor:()=>['R1','R2']});
 assert.equal(proposed.status,'candidate');assert.equal(proposed.identity.boardCode,'EDM-010');assert.equal(proposed.requiresConfirmation,true);assert.deepEqual(proposed.matchingReferences,['R1']);
 assert.equal(bulkReviewProposal('EDM010',rows).status,'review');
 assert.equal(bulkReviewProposal('EDM010',rows,{textFor,total:51}).status,'review');
 assert.equal(bulkReviewProposal('EDM010',[...rows,{...rows[0],sha256:'c'.repeat(64)}],{textFor}).status,'review');
 assert.equal(bulkReviewProposal('EDM010',[{...rows[0],indexed:false},rows[1]],{textFor}).status,'review');
 assert.equal(bulkReviewProposal('EDM010',[{...rows[0],identityStatus:'confirmed'},rows[1]],{textFor}).status,'review');
 assert.equal(bulkReviewProposal('EDM010',rows,{textFor:()=> 'EDM010 EDM020'}).status,'conflict');
 assert.equal(bulkReviewProposal('EDM010',rows,{textFor:()=> 'EDM010 Xbox One'}).status,'conflict');
 assert.equal(bulkReviewProposal('EDM010',rows,{textFor:()=> 'EDM010 PS4'}).status,'conflict');
 assert.equal(bulkReviewProposal('EDM010',rows,{textFor:()=> 'EDM010 PlayStation 4'}).status,'conflict');
 assert.equal(bulkReviewProposal('EDM010',rows,{textFor,hasConflictingHash:()=>true}).status,'conflict');
 assert.equal(bulkReviewProposal('EDM010',[{...rows[0],revision:'A'},{...rows[1],revision:'B'}],{textFor}).status,'conflict');
});
test('generic schematic switch is not a console model; incompatible automatic suggestions withheld',()=>{
 const hints=identityHints({name:'Microsoft Xbox Series S.pdf',text:'HIGH SIDE SWITCH CONTROL SWITCH NODE'});
 assert.deepEqual(hints.models,['XBOX SERIES S']);
 assert.equal(summarizeIdentityHints([{hints}]).model,'XBOX SERIES S');
 assert.equal(filterSuggestedModels('XBOX SERIES S; SWITCH; PS5','Microsoft'),'XBOX SERIES S');
 assert.equal(identityHints({name:'LA-K454P.pdf'}).codes[0].code,'LAK454P');
 const conflict=summarizeIdentityHints([{hints:identityHints({name:'Xbox One.pdf'})},{hints:identityHints({name:'Nintendo Switch.bdv'})}]);
 assert.match(conflict.warning,/conflitantes/);assert.equal(conflict.manufacturer,'NINTENDO');assert.equal(conflict.model,'SWITCH');
});
test('catalog proposals paginate, plan without changes, reject stale selections and copy only approved exact hashes',async t=>{
 const base=await realpath(await mkdtemp(join(tmpdir(),'upstation-bulk-'))),root=join(base,'materials');
 await mkdir(join(root,'EDM-010'),{recursive:true});await writeFile(join(root,'EDM-010','Boardview.bdv'),syntheticBoard);await writeFile(join(root,'manual.pdf'),syntheticPdf());
 await writeFile(join(root,'unknown.bdv'),Buffer.from(syntheticBoard.toString().replace('Part R1','Part R2')));
 const loadPdf=async()=>({numPages:1,getPage:async()=>({getTextContent:async()=>({items:[{str:textFor()}]}),cleanup(){}}),async destroy(){}});
 const api=openLibrary(join(base,'index.sqlite'),{getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf});
 t.after(async()=>{api.close();await rm(base,{recursive:true,force:true});});
 await api.scan();const r=api.bulkProposals();
 assert.equal(r.total,1);assert.equal(r.unknown,1);const candidate=r.groups[0];assert.equal(candidate.status,'candidate');
 assert.equal(api.bulkProposals(0,'EDM010').total,1);
 const select={code:candidate.code,documents:candidate.documents.map(({id,sha256})=>({id,sha256}))};
 await assert.rejects(api.prepareBulk([{...select,documents:select.documents.slice(0,1)}],root),/Proposta alterada/);
 await writeFile(join(root,'EDM020.bdv'),syntheticBoard);await api.scan();
 assert.equal(api.bulkProposal('EDM010').status,'conflict');await assert.rejects(api.prepareBulk([select],root),/revisão individual/);
 await rm(join(root,'EDM020.bdv'));await api.scan();assert.equal(api.bulkProposal('EDM010').status,'candidate');
 const prepared=await api.prepareBulk([select],root);assert.equal(prepared.length,1);
 assert.deepEqual((await readdir(root)).sort(),['EDM-010','manual.pdf','unknown.bdv'].sort());
 const {entries,identity,plan}=prepared[0];
 await mkdir(plan.folder,{recursive:true});await writeFile(join(plan.folder,'Identificacao.json'),JSON.stringify({...identity,boardCode:'EDM-020',documents:[]}));
 await assert.rejects(api.prepareBulk([select],root),/Conflito na pasta de destino.*EDM-020.*EDM-010/);
 await rm(plan.folder,{recursive:true});
 await api.copyBatch(entries,identity,root,plan);assert.equal(api.searchPlates('EDM010').total,1);
 assert.equal(api.bulkProposals().total,0);assert.equal(api.bulkProposals().unknown,1);
 assert.deepEqual(await readFile(join(root,'EDM-010','Boardview.bdv')),syntheticBoard);
 assert.deepEqual(await readFile(join(root,'manual.pdf')),syntheticPdf());
});

test('archive inventory is separate, paginated, hash-verified on inspection and leaves originals untouched',async t=>{
 const base=await realpath(await mkdtemp(join(tmpdir(),'upstation-archive-catalog-'))),root=join(base,'materials');await mkdir(root);
 const archive=join(root,'EDM-010.zip'),bytes=zipFixture([{name:'EDM-010/board.bdv',bytes:syntheticBoard},{name:'EDM-010/schematic.pdf',bytes:syntheticPdf()},{name:'../outside.pdf',bytes:syntheticPdf()}]);
 await writeFile(archive,bytes);await writeFile(join(root,'firmware.bin'),Buffer.from('not indexed'));
 const config={getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf:async()=>{throw Error('not used');}};
 let api=openLibrary(join(base,'archive.sqlite'),config);t.after(async()=>{api.close();await rm(base,{recursive:true,force:true});});
 await api.scan();assert.equal(api.search('').length,0);assert.equal(api.searchPlates('').total,0);
 const row=api.listCatalogArchives(0,'edm010').rows[0]||api.listCatalogArchives().rows[0];assert.equal(row.name,'EDM-010.zip');assert.equal(row.available,true);
 const list=await api.inspectCatalogArchive(row.id);assert.equal(list.entries.length,2);assert.equal(list.skipped,1);assert.match(list.archiveSha256,/^[a-f0-9]{64}$/);
 assert.deepEqual(await readFile(archive),bytes);assert.equal((await readdir(root)).length,2);
 api.close();api=openLibrary(join(base,'archive.sqlite'),config);assert.equal(api.listCatalogArchives().rows[0].id,row.id);
 await writeFile(archive,Buffer.concat([bytes,Buffer.from('changed')]));
 await assert.rejects(api.inspectCatalogArchive(row.id),/alterado/);
 await rm(archive);await api.scan();assert.equal(api.listCatalogArchives().rows[0].available,false);
 await assert.rejects(api.inspectCatalogArchive(row.id),/fora do catálogo/);
});
test('generic local review command writes a valid report only outside the source',async t=>{
 const {execFile}=await import('node:child_process'),{promisify}=await import('node:util'),exec=promisify(execFile);
 const base=await realpath(await mkdtemp(join(tmpdir(),'upstation-review-cli-'))),source=join(base,'materials'),work=join(base,'work');
 await mkdir(source);await mkdir(work);await writeFile(join(source,'EDM010.bdv'),syntheticBoard);await writeFile(join(source,'EDM010.pdf'),syntheticPdf('EDM-010 Sony PS5 R1'));
 t.after(()=>rm(base,{recursive:true,force:true}));
 const script=new URL('../scripts/catalog-review.mjs',import.meta.url);const {fileURLToPath}=await import('node:url');
 await assert.rejects(exec(process.execPath,[fileURLToPath(script),source,source]),/sem sobreposição/);
 await exec(process.execPath,[fileURLToPath(script),source,work,'0','1']);
 const report=(await readdir(work)).find(x=>x.endsWith('.json'));assert.ok(report);
 const data=JSON.parse(await readFile(join(work,report),'utf8'));assert.equal(data.mode,'review-only');assert.equal(data.groups.length,1);assert.equal(data.groups[0].status,'candidate');assert.equal(data.groups[0].requiresConfirmation,true);
 assert.deepEqual((await readdir(source)).sort(),['EDM010.bdv','EDM010.pdf']);assert.deepEqual(await readFile(join(source,'EDM010.bdv')),syntheticBoard);
});

test('legacy console proposals require exact code and reject cross-generation evidence',()=>{
 for(const [code,label,family,brand,wrong] of [
  ['KTE001','KTE-001','PlayStation 3','Sony','PS4'],
  ['SAB001','SAB-001','PlayStation 4','Sony','PS5'],
  ['CORONAV2','Corona V2','Xbox 360','Microsoft','Xbox One']
 ]){
  const pair=rows.map(r=>({...r,name:label+(r.kind==='boardview'?'.bdv':'.pdf'),path:'/fixture/'+label+(r.kind==='boardview'?'.bdv':'.pdf')}));
  const result=bulkReviewProposal(code,pair,{textFor:()=>brand+' '+family+' '+label});
  assert.equal(result.status,'candidate',code);
  assert.equal(result.identity.family,family);
  assert.equal(result.requiresConfirmation,true);
  assert.equal(bulkReviewProposal(code,pair,{textFor:()=>label+' '+wrong}).status,'conflict');
  assert.equal(bulkReviewProposal(code,pair).status,'review');
 }
 const notebook=rows.map(r=>({...r,name:'LA-K454P.'+(r.kind==='boardview'?'bdv':'pdf'),path:'/fixture/LA-K454P.'+(r.kind==='boardview'?'bdv':'pdf')}));
 assert.equal(bulkReviewProposal('LAK454P',notebook,{textFor:()=> 'LA-K454P'}).status,'review');
});

test('notebook proposals require explicit native PDF maker and matching family',()=>{
 const pair=rows.map(r=>({...r,name:'LA-K454P.'+(r.kind==='boardview'?'bdv':'pdf'),path:'/fixture/LA-K454P.'+(r.kind==='boardview'?'bdv':'pdf')}));
 const propose=text=>bulkReviewProposal('LAK454P',pair,{textFor:()=>text});
 const good=propose('LA-K454P Dell Inspiron 5500');
 assert.equal(good.status,'candidate');assert.equal(good.identity.category,'Notebook');assert.equal(good.identity.manufacturer,'Dell');assert.equal(good.identity.family,'Inspiron');
 for(const text of ['LA-K454P','LA-K454P Dell','LA-K454P Dell ThinkPad T480','LA-K454P Dell Lenovo Inspiron 5500','Dell Inspiron 5500'])assert.notEqual(propose(text).status,'candidate',text);
 assert.equal(bulkReviewProposal('LAK454P',[{...pair[0],name:'Lenovo LA-K454P.bdv'},pair[1]],{textFor:()=> 'LA-K454P Dell Inspiron 5500'}).status,'conflict');
});
