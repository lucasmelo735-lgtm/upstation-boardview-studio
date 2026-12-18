import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {openLibrary} from '../desktop/library.mjs';
import {readEquipmentMetadata} from '../library/workspace.mjs';
import {zipFixture} from './archive-fixtures.mjs';
import {syntheticBoard,syntheticPdf} from './fixtures.mjs';
const identity={layout:3,category:'Videogame',manufacturer:'Sony',family:'PlayStation 5',boardCode:'EDM-010',status:'confirmed',evidence:['Confirmação manual no teste']};
const pdf=syntheticPdf('EDM-010 Sony PlayStation 5 R1');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const fixture=(prefix='EDM-010')=>zipFixture([{name:prefix+'/board.bdv',bytes:syntheticBoard},{name:prefix+'/manual.pdf',bytes:pdf,method:8},{name:'BIOS.bin',bytes:Buffer.from('ignored')},{name:'../bad.pdf',bytes:pdf}]);
async function setup(t){
 const base=await realpath(await mkdtemp(join(tmpdir(),'studio-test-archive-'))),root=join(base,'materials');
 await mkdir(root);
 let api;const config={getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf:async data=>{structuredClone(data,{transfer:[data.buffer]});return {numPages:1,getPage:async()=>({getTextContent:async()=>({items:[{str:'EDM-010 Sony PlayStation 5 R1'}]}),cleanup(){}}),destroy(){}};}};
 const reopen=()=>{api?.close();api=openLibrary(join(base,'catalog.sqlite'),config);return api;};
 reopen();t.after(async()=>{api.close();await rm(base,{recursive:true,force:true});});
 return {root,reopen,get api(){return api;}};
}
async function verified(api,name){
 const row=api.listCatalogArchives().rows.find(v=>v.name===name);
 const listed=await api.inspectCatalogArchive(row.id);
 const selection={archiveSha256:listed.archiveSha256,ids:listed.entries.map(e=>e.id)};
 const documents=await api.inspectCatalogArchive(row.id,selection);
 return {id:row.id,selection,documents};
}
test('archive import previews without writing, copies only selected verified documents, and preserves archive provenance across restart and duplicates',async t=>{
 const s=await setup(t),{root}=s,source=join(root,'source.zip'),bytes=fixture();
 await writeFile(source,bytes);await s.api.scan();
 const v=await verified(s.api,'source.zip');
 assert.equal(v.documents.documents.length,2);
 assert.equal(v.documents.documents.find(d=>d.name==='manual.pdf').size,pdf.length);
 const plan=await s.api.planArchiveBatch(v.id,v.documents,identity,root);
 assert.equal(plan.proposed.length,2);assert.deepEqual(await readdir(root),['source.zip']);
 const result=await s.api.copyArchiveBatch(v.id,v.selection,v.documents,identity,root,plan);
 assert.equal(result.copied.length,2);assert.equal(result.indexWarnings.length,0);
 const dest=plan.folder;assert.deepEqual(await readFile(join(dest,'Boardview.bdv')),syntheticBoard);assert.deepEqual(await readFile(join(dest,'Esquema.pdf')),pdf);
 assert.deepEqual(await readFile(source),bytes);assert.equal(s.api.searchPlates('EDM010').total,1);
 const manifest=JSON.parse(await readFile(join(dest,'Identificacao.json'),'utf8'));
 for(const d of manifest.documents){
  assert.equal(d.source,undefined);assert.deepEqual(d.sources,[]);assert.equal(d.archiveOrigins[0].archiveSha256,hash(bytes));assert.equal(d.archiveOrigins[0].archivePath,source);assert.equal(d.archiveOrigins[0].documentSha256,d.sha256);
 }
 const oldManifest=await readFile(join(dest,'Identificacao.json'));
 s.reopen();await s.api.scan();
 const second=join(root,'second.zip'),secondBytes=fixture('other');await writeFile(second,secondBytes);await s.api.scan();
 const w=await verified(s.api,'second.zip'),plan2=await s.api.planArchiveBatch(w.id,w.documents,identity,root);
 assert.equal(plan2.proposed.length,0);assert.equal(plan2.existingDuplicates.length,2);
 await s.api.copyArchiveBatch(w.id,w.selection,w.documents,identity,root,plan2);
 assert.deepEqual(await readFile(join(dest,'Identificacao.json')),oldManifest);
 const meta=await readEquipmentMetadata(dest);for(const doc of meta.docs.values())assert.equal(doc.archiveOrigins.length,2);
 assert.deepEqual(await readFile(second),secondBytes);assert.equal(s.api.searchPlates('EDM-010').total,1);
 const rerun=await s.api.planArchiveBatch(w.id,w.documents,identity,root);
 const before=await readdir(dest);await s.api.copyArchiveBatch(w.id,w.selection,w.documents,identity,root,rerun);assert.deepEqual(await readdir(dest),before);
 await assert.rejects(s.api.planArchiveBatch(w.id,w.documents,{...identity,boardCode:'EDM-020'},root),/SHA-256 já confirmado/);
});
test('archive copy refuses stale selection, changed destination and malformed provenance before copying',async t=>{
 const {api,root}=await setup(t),source=join(root,'source.zip'),bytes=fixture();
 await writeFile(source,bytes);await api.scan();const v=await verified(api,'source.zip');
 const plan=await api.planArchiveBatch(v.id,v.documents,identity,root);
 const malformed=structuredClone(v.documents);malformed.documents[0].provenance.entryPath='../bad.bdv';
 await assert.rejects(api.planArchiveBatch(v.id,malformed,identity,root),/Procedência/);
 await mkdir(plan.folder,{recursive:true});await writeFile(join(plan.folder,'Identificacao.json'),JSON.stringify({...identity,boardCode:'EDM-020',documents:[]}));
 await assert.rejects(api.copyArchiveBatch(v.id,v.selection,v.documents,identity,root,plan),/Conflito na pasta/);
 assert.deepEqual(await readdir(plan.folder),['Identificacao.json']);await rm(plan.folder,{recursive:true});
 await writeFile(source,Buffer.concat([bytes,Buffer.from('changed')]));
 await assert.rejects(api.copyArchiveBatch(v.id,v.selection,v.documents,identity,root,plan),/alterado/);
 assert.equal((await readdir(join(root,'Videogame','Sony','PlayStation 5'))).length,0);
});
test('only selected entries are consolidated and corrupted entry cannot be verified',async t=>{
 const {api,root}=await setup(t),source=join(root,'source.zip');
 const bytes=zipFixture([{name:'a.bdv',bytes:syntheticBoard},{name:'b.pdf',bytes:pdf,corrupt:true}]);await writeFile(source,bytes);await api.scan();
 const row=api.listCatalogArchives().rows[0],listed=await api.inspectCatalogArchive(row.id);
 const selection={archiveSha256:listed.archiveSha256,ids:[listed.entries.find(e=>e.name==='a.bdv').id]};
 await assert.rejects(api.inspectCatalogArchive(row.id,{...selection,ids:listed.entries.map(e=>e.id)}),/CRC/);
 const verified=await api.inspectCatalogArchive(row.id,selection),plan=await api.planArchiveBatch(row.id,verified,identity,root);
 await api.copyArchiveBatch(row.id,selection,verified,identity,root,plan);
 assert.deepEqual((await readdir(plan.folder)).sort(),['Boardview.bdv','Identificacao.json']);
 assert.deepEqual(await readFile(source),bytes);
});
test('copy-only reorganization preserves archived provenance alongside physical source paths',async t=>{
 const {api,root}=await setup(t),source=join(root,'source.zip'),bytes=fixture();
 await writeFile(source,bytes);await api.scan();const v=await verified(api,'source.zip');
 const plan=await api.planArchiveBatch(v.id,v.documents,identity,root);
 await api.copyArchiveBatch(v.id,v.selection,v.documents,identity,root,plan);
 const rows=api.search('').filter(e=>e.identityStatus==='confirmed');
 assert.equal(rows.length,2);
 const inspected=await api.inspectCatalogBatch(rows.map(e=>({id:e.id,sha256:e.sha256})));
 const next={...identity,family:'PlayStation 5 FAT'};
 const migration=await api.planBatch(inspected.entries,next,root,true);
 await api.copyBatch(inspected.entries,next,root,migration,true);
 const meta=await readEquipmentMetadata(migration.folder);
 for(const doc of meta.docs.values()){
  assert.equal(doc.archiveOrigins[0].archivePath,source);
  assert.ok(doc.sources.some(p=>p.startsWith(plan.folder)));
 }
 assert.deepEqual(await readFile(source),bytes);
});
