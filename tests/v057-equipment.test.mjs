import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,rm,realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { openLibrary } from '../desktop/library.mjs';
import { catalogEquipmentKey,normalizeBoardQuery } from '../library/equipment-search.mjs';
import { syntheticBoard } from './fixtures.mjs';
const identity={status:'confirmed',identityStatus:'confirmed',category:'Consoles',manufacturer:'Synthetic',boardCode:'EDM-010',revision:'1',model:'PS5 FAT',evidence:['fixture']};
test('query normalization is distinct from confirmed identity',()=>{
 assert.equal(normalizeBoardQuery('EDM-010'),'edm010');
 assert.notEqual(catalogEquipmentKey(identity,'A'),catalogEquipmentKey({...identity,revision:'2'},'A'));
 assert.notEqual(catalogEquipmentKey({...identity,revision:'Revisão não informada'},'A'),catalogEquipmentKey({...identity,revision:'Revisão não informada'},'B'));
 assert.equal(catalogEquipmentKey({...identity,identityStatus:'unconfirmed'},'A'),null);
});
test('library groups confirmed documents before pagination, preserves revisions and original copies',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'upstation-groups-')));
 const lib=openLibrary(join(root,'index.sqlite'),{getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf:async()=>{throw Error('not used');}});
 t.after(async()=>{lib.close();await rm(root,{recursive:true,force:true});});
 const digest=createHash('sha256').update(syntheticBoard).digest('hex');
 for(const [folder,rev] of [['one','1'],['another','1'],['other','2']]){
  const dir=join(root,folder);await mkdir(dir);await writeFile(join(dir,'board.bdv'),syntheticBoard);
  await writeFile(join(dir,'Identificacao.json'),JSON.stringify({...identity,revision:rev,documents:[{name:'board.bdv',kind:'boardview',sha256:digest}]}));
 }
 await writeFile(join(root,'EDM-010-candidate.bdv'),syntheticBoard);
 await lib.scan();
 const result=lib.searchPlates('edm010');assert.equal(result.total,3);
 assert.equal(result.groups.filter(g=>g.revision==='1').length,2);
 assert.ok(result.groups.every(g=>g.documents.length===1));
 assert.equal(result.groups.find(g=>g.revision==='2').documents.length,1);
 assert.equal(lib.searchPlates('PS5 FAT').total,3);
 assert.equal(lib.searchPlates('EDM010',30).groups.length,0);
 assert.ok(lib.search('candidate').some(r=>r.identityStatus==='unconfirmed'));
});

test('legacy virtual links remain intact but cannot open or group across folders',async t=>{
 const {readFile}=await import('node:fs/promises');
 const {randomUUID}=await import('node:crypto');
 const {saveLinks,confirmedIdentity}=await import('../library/virtual-equipment.mjs');
 const {syntheticPdf}=await import('./fixtures.mjs');
 const base=await realpath(await mkdtemp(join(tmpdir(),'upstation-links-')));
 const source=join(base,'source'),profile=join(base,'profile'),boardFolder=join(source,'boards'),pdfFolder=join(source,'pdfs');
 for(const dir of [source,profile,boardFolder,pdfFolder])await mkdir(dir);
 const board=join(boardFolder,'board.bdv'),pdf=join(pdfFolder,'manual.pdf');
 const pdfBytes=syntheticPdf();await writeFile(board,syntheticBoard);await writeFile(pdf,pdfBytes);
 const db=join(profile,'catalog.sqlite'),sidecar=join(profile,'equipment-links.json'),params={getSources:()=>[{id:'fixture',path:source,type:'personal'}],saveSources:async()=>{},loadPdf:async()=>{throw Error('not needed');}};
 let api=openLibrary(db,params);t.after(async()=>{api?.close();await rm(base,{recursive:true,force:true});});
 await api.scan();
 const docs=api.search(''),explicit=confirmedIdentity({...identity,evidence:'Fixture: operator confirmed markings'});
 const links=docs.map(row=>({id:randomUUID(),path:row.path,name:row.name,source:row.source,kind:row.kind,sha256:row.sha256,...explicit}));
 api.close();api=null;await saveLinks(sidecar,links);const before=await readFile(sidecar,'utf8');
 api=openLibrary(db,params);await api.scan();
 assert.equal(api.searchPlates('').total,0);assert.equal(api.reviewQueue().total,2);
 await assert.rejects(api.linkEquipment(docs,explicit),/desativados/);
 await assert.rejects(api.readEquipment(links[0].id,true),/fora do catálogo/);
 const selection=docs.map(({id,sha256})=>({id,sha256}));
 const batch=await api.inspectCatalogBatch(selection);
 assert.match(batch.warning,/vínculo antigo/);
 const confirmed={layout:3,status:'confirmed',category:'Videogame',manufacturer:'Synthetic',family:'PlayStation 5',boardCode:'EDM-010',revision:'1',evidence:['fixture']};
 const plan=await api.planBatch(batch.entries,confirmed,source);
 await api.copyBatch(batch.entries,confirmed,source,plan);
 const group=api.searchPlates('PS5').groups[0];assert.equal(group.documents.length,2);assert.equal(group.folder,join(source,'Videogame','Synthetic','PlayStation 5','EDM-010'));
 assert.equal(api.searchPlates('').total,1);assert.ok(!api.reviewQueue().rows.some(r=>r.path===board||r.path===pdf));
 assert.equal(await readFile(sidecar,'utf8'),before);assert.deepEqual(await readFile(board),syntheticBoard);assert.deepEqual(await readFile(pdf),pdfBytes);
 api.close();api=null;for(const filename of [db,db+'-wal',db+'-shm'])await rm(filename,{force:true});
 api=openLibrary(db,params);await api.scan();assert.equal(api.searchPlates('').total,1);
 assert.equal(await readFile(sidecar,'utf8'),before);
});
