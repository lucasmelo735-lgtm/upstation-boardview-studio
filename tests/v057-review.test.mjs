import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {openLibrary} from '../desktop/library.mjs';
import {syntheticBoard,syntheticPdf} from './fixtures.mjs';
test('guided review searches legacy and loose board candidates without implicit association',async t=>{
 const base=await realpath(await mkdtemp(join(tmpdir(),'upstation-review-'))),root=join(base,'materials'),legacy=join(root,'legacy');
 await mkdir(legacy,{recursive:true});
 const board=join(legacy,'fixture.bdv'),pdf=join(root,'Sony_EDM010_manual.pdf'),bytes=syntheticPdf();
 await writeFile(board,syntheticBoard);await writeFile(pdf,bytes);
 await writeFile(join(root,'EDM-011-other.pdf'),bytes);
 const sha256=createHash('sha256').update(syntheticBoard).digest('hex');
 await writeFile(join(legacy,'Identificacao.json'),JSON.stringify({status:'confirmed',category:'Consoles',manufacturer:'Sony',boardCode:'EDM-010',revision:'A',model:'PS5',evidence:['fixture'],documents:[{name:'fixture.bdv',kind:'boardview',sha256}]}));
 const api=openLibrary(join(base,'index.sqlite'),{getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf:async()=>{throw Error('not needed');}});
 t.after(async()=>{api.close();await rm(base,{recursive:true,force:true});});
 await api.scan();
 const queue=api.reviewQueue(0,'EDM010');assert.equal(queue.total,2);
 const candidates=api.reviewCandidates('edm_010');assert.equal(candidates.total,2);
 assert.equal(api.reviewCandidates('EDM01').total,0);
 assert.equal(api.searchPlates('EDM010').groups[0].documents.length,1);
 const batch=await api.inspectCatalogBatch(candidates.rows.map(({id,sha256})=>({id,sha256})));
 const identity={layout:2,status:'confirmed',manufacturer:'Sony',family:'PlayStation',boardCode:'EDM-010',revision:'A',evidence:['fixture']};
 await assert.rejects(api.planBatch(batch.entries,{...identity,boardCode:'EDM-011'},root),/legada confirmada divergente/);
 await assert.rejects(api.planBatch(batch.entries,{...identity,manufacturer:'Nintendo'},root),/legada confirmada divergente/);
 const plan=await api.planBatch(batch.entries,identity,root);
 assert.equal(plan.folder,join(root,'Sony','PlayStation','EDM-010'));
 assert.deepEqual(await readFile(board),syntheticBoard);assert.deepEqual(await readFile(pdf),bytes);
});

test('only explicitly consolidated exact source copies leave review and legacy group, and reappear after changes',async t=>{
 const base=await realpath(await mkdtemp(join(tmpdir(),'upstation-resolved-'))),root=join(base,'materials'),legacy=join(root,'legacy');
 await mkdir(legacy,{recursive:true});
 const a=join(legacy,'EDM010.bdv'),other=join(root,'EDM010-unconfirmed.bdv'),pdf=join(root,'EDM010.pdf');
 const bytes=syntheticPdf(),hash=createHash('sha256').update(syntheticBoard).digest('hex');
 await writeFile(a,syntheticBoard);await writeFile(other,syntheticBoard);await writeFile(pdf,bytes);
 await writeFile(join(legacy,'Identificacao.json'),JSON.stringify({status:'confirmed',category:'Consoles',manufacturer:'Sony',boardCode:'EDM-010',revision:'A',evidence:['fixture'],documents:[{name:'EDM010.bdv',kind:'boardview',sha256:hash}]}));
 const opts={getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf:async()=>{throw Error('fixture no index');}};
 let api=openLibrary(join(base,'index.sqlite'),opts);
 t.after(async()=>{api.close();await rm(base,{recursive:true,force:true});});
 await api.scan();
 const identity={layout:2,status:'confirmed',manufacturer:'Sony',family:'PlayStation',boardCode:'EDM-010',revision:'A',evidence:['fixture']};
 const selected=api.search('').filter(r=>r.path===a||r.path===pdf).map(({id,sha256})=>({id,sha256}));
 const batch=await api.inspectCatalogBatch(selected);const plan=await api.planBatch(batch.entries,identity,root);await api.copyBatch(batch.entries,identity,root,plan);
 assert.equal(api.searchPlates('EDM010').total,1);
 assert.ok(!api.reviewQueue(0,'EDM010').rows.some(r=>r.path===a||r.path===pdf));
 assert.ok(api.reviewQueue(0,'EDM010').rows.some(r=>r.path===other));
 assert.ok(!api.reviewCandidates('EDM010').rows.some(r=>r.path===a||r.path===pdf));
 // A later explicit consolidation of an identical source records its provenance even without a second physical copy.
 const b2=await api.inspectCatalogBatch(api.search('').filter(r=>r.path===other).map(({id,sha256})=>({id,sha256})));
 const plan2=await api.planBatch(b2.entries,identity,root);assert.equal(plan2.proposed.length,0);await api.copyBatch(b2.entries,identity,root,plan2);
 assert.ok(!api.reviewQueue(0,'EDM010').rows.some(r=>r.path===other));
 api.close();api=openLibrary(join(base,'index.sqlite'),opts);await api.scan();
 assert.equal(api.searchPlates('EDM010').total,1);assert.ok(!api.reviewQueue(0,'EDM010').rows.some(r=>r.path===a||r.path===other||r.path===pdf));
 await rm(join(plan.folder,'Boardview.bdv'));await api.scan();
 assert.ok(api.reviewQueue(0,'EDM010').rows.some(r=>r.path===a||r.path===other));
 assert.deepEqual(await readFile(a),syntheticBoard);assert.deepEqual(await readFile(other),syntheticBoard);assert.deepEqual(await readFile(pdf),bytes);
});

test('layout 2 migrates to layout 3 by exact selected provenance, without resurrecting old documents',async t=>{
 const base=await realpath(await mkdtemp(join(tmpdir(),'upstation-migrate3-'))),root=join(base,'materials'),legacy=join(root,'Sony','PlayStation','EDM-010');
 await mkdir(legacy,{recursive:true});
 const board=join(legacy,'Boardview.bdv'),pdf=join(legacy,'Esquema.pdf'),bytes=syntheticPdf(),hash=createHash('sha256').update(syntheticBoard).digest('hex'),pdfHash=createHash('sha256').update(bytes).digest('hex');
 await writeFile(board,syntheticBoard);await writeFile(pdf,bytes);
 const old={layout:2,status:'confirmed',manufacturer:'Sony',family:'PlayStation',boardCode:'EDM-010',category:'Consoles',model:'PS5 FAT',evidence:['fixture'],documents:[{name:'Boardview.bdv',kind:'boardview',sha256:hash,revision:'A'},{name:'Esquema.pdf',kind:'schematic',sha256:pdfHash,revision:'A'}]};
 await writeFile(join(legacy,'Identificacao.json'),JSON.stringify(old));
 const api=openLibrary(join(base,'catalog.sqlite'),{getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf:async()=>{throw Error('fixture');}});
 t.after(async()=>{api.close();await rm(base,{recursive:true,force:true});});
 await api.scan();const first=api.searchPlates('EDM010').groups[0];assert.ok(first.legacyKey);assert.equal(api.searchPlates('',0,[first.legacyKey]).total,1);
 const selected=first.documents.map(({id,sha256})=>({id,sha256})),batch=await api.inspectCatalogBatch(selected);
 const identity={layout:3,status:'confirmed',category:'Videogame',manufacturer:'Sony',family:'PlayStation 5',boardCode:'EDM-010',model:'PS5 FAT',revision:'A',evidence:['fixture']};
 await assert.rejects(api.planBatch(batch.entries,{...identity,family:'Xbox 360'},root),/Família legada/);
 const plan=await api.planBatch(batch.entries,identity,root);await api.copyBatch(batch.entries,identity,root,plan);
 assert.equal(api.searchPlates('EDM010').total,1);
 assert.ok(!api.reviewQueue().rows.some(r=>r.path===board||r.path===pdf));
 const opened=await api.readEquipmentByHash(hash);assert.equal(opened.identity.layout,3);assert.ok(opened.pdf);
 // Recovery of adjacent records must not depend on reading the schematic or
 // allocating another copy of the board already active in the renderer.
 const record={board:{sha256:hash},steps:[]};
 await writeFile(join(plan.folder,'Sequencia_Start.json'),JSON.stringify(record));
 await writeFile(join(plan.folder,'Medicoes_Referencia.json'),JSON.stringify({board:{sha256:'0'.repeat(64)}}));
 await rm(join(plan.folder,'Esquema.pdf'));
 const records=await api.readEquipmentRecordsByHash(hash);
 assert.deepEqual(records.records,[{name:'Sequencia_Start.json',data:record}]);
 assert.equal(records.sha256,hash);assert.equal(records.warnings.length,1);
 assert.ok(!('board' in records)&&!('pdf' in records));
 await assert.rejects(api.readEquipmentRecordsByHash('invalid'),/SHA-256 inválido/);

 assert.deepEqual(await readFile(board),syntheticBoard);assert.deepEqual(await readFile(pdf),bytes);
 assert.equal(await readFile(join(legacy,'Identificacao.json'),'utf8'),JSON.stringify(old));
});
