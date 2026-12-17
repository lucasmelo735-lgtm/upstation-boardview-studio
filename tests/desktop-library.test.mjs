import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rename, rm, readdir, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLibrary } from '../desktop/library.mjs';
import { syntheticBoard, syntheticPdf } from './fixtures.mjs';

test('SQLite indexes local documents and retains unavailable sources, verified copies and provenance', async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'upstation-library-')));
  const source = join(dir, 'course');
  const output = join(dir, 'organized');
  const db = join(dir, 'catalog.sqlite');
  let sources = [];
  const options = {
    getSources: () => structuredClone(sources),
    saveSources: roots => { sources = roots; },
    loadPdf: async data => {
      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      return getDocument({
        data, isEvalSupported: false,
        standardFontDataUrl: join(import.meta.dirname, '../vendor/pdfjs/standard_fonts') + '/',
      }).promise;
    },
  };
  let api;
  try {
    await mkdir(source);
    await mkdir(output);
    const board = join(source, 'PS5 EDM-044 REV 1.bdv');
    await writeFile(board, syntheticBoard);
    await writeFile(join(source, 'schematic.pdf'), syntheticPdf());
    await writeFile(join(source, 'possible.rom'), 'synthetic');
    await writeFile(join(source, 'possible-copy.bin'), 'synthetic');
    api = openLibrary(db, options);
    await api.addSources([source], 'course');
    const first = await api.scan();
    assert.equal(first.added, 2);
    assert.equal(first.indexErrors, 0);
    assert.equal(first.duplicates, 0);
    assert.equal(api.search('binary').length, 0);
    assert.equal(await readFile(join(source, 'possible.rom'),'utf8'),'synthetic');
    assert.equal(await readFile(join(source, 'possible-copy.bin'),'utf8'),'synthetic');
    const rows = api.search('VCC');
    assert.deepEqual(rows.map(row => row.matchKind).sort(), ['net', 'pdf-text']);
    assert.deepEqual(api.search('VC').filter(row=>row.matchKind).map(row=>row.matchKind).sort(), ['net','pdf-text']);
    assert.equal(api.search('VCC OR GND').filter(row=>row.matchKind).length,0);
    const pcb = rows.find(row => row.matchKind === 'net');
    assert.equal(pcb.boardCode, 'EDM-044');
    assert.equal(pcb.revision, '1');
    assert.deepEqual(Buffer.from((await api.readDocument(pcb.id, null)).bytes), syntheticBoard);
    const identity = { status: 'confirmed', manufacturer: 'Synthetic', model: 'Test', boardCode: 'EDM-044', revision: '1', evidence: ['fixture'] };
    const plan = await api.planCopy(pcb.id, identity, output);
    assert.deepEqual(await readdir(output), []);
    const dest = await api.copyDocument(pcb.id, identity, output, plan);
    assert.deepEqual(await readFile(dest), syntheticBoard);
    assert.deepEqual(await readFile(board), syntheticBoard);
    await assert.rejects(api.copyDocument(pcb.id, identity, output, plan), { code: 'EEXIST' });
    const folder = join(output, 'Synthetic', 'EDM-044', '1');
    const json = (await readdir(folder)).find(name => name.endsWith('.json'));
    assert.equal(JSON.parse(await readFile(join(folder, json))).sources[0].sha256, pcb.sha256);
    await rename(source, source + '-temporarily-offline');
    assert.equal((await api.scan()).unavailable, 2);
    assert.equal((await api.scan()).removed, 0);
    api.close();
    api = openLibrary(db, options);
    assert.equal(api.search('EDM-044')[0].change, 'unavailable');
    await rename(source + '-temporarily-offline', source);
    await api.scan();
    await writeFile(board, Buffer.concat([syntheticBoard, Buffer.from('\r\n')]));
    await assert.rejects(api.readDocument(pcb.id, null), /alterado/);
    assert.equal((await api.scan()).modified, 1);
    assert.equal(api.search('EDM-044')[0].id, pcb.id);
  } finally {
    api?.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('technical JSON is independent of the index and scoped to the board hash', async () => {
  const { openRecords } = await import('../desktop/records.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'upstation-records-'));
  try {
    const records = openRecords(dir);
    const hash = 'a'.repeat(64);
    const value = { board: { sha256: hash }, measurements: [{ pointId: 'p0', value: '3.3' }] };
    await records.write(hash, 'measurements', JSON.stringify(value));
    assert.deepEqual(await openRecords(dir).read(hash, 'measurements'), value);
    assert.equal(await records.read(hash, 'mapping'), null);
    await assert.rejects(records.read('../workspace', 'mapping'), /inválido/);
    await assert.rejects(records.write('b'.repeat(64), 'measurements', JSON.stringify(value)), /inválido/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});


test('batch import registers only copied documents immediately, reports identical read-only source', async t=>{
 const dir=await realpath(await mkdtemp(join(tmpdir(),'upstation-batch-')));t.after(()=>rm(dir,{recursive:true,force:true}));
 const course=join(dir,'course'),output=join(dir,'output');await mkdir(course);await mkdir(output);
 const path=join(course,'synthetic.bdv');await writeFile(path,syntheticBoard);
 let sources=[];
 const api=openLibrary(join(dir,'catalog.sqlite'),{getSources:()=>structuredClone(sources),saveSources:roots=>{sources=roots;},loadPdf:()=>{throw Error('not used');}});
 try{
  await api.addSources([course],'course');await api.scan();
  const inspected=await api.inspectBatch([path]);
  const identity={status:'confirmed',category:'Notebooks',manufacturer:'Synthetic',model:'Test',boardCode:'LA-1234P',revision:'1',evidence:['fixture']};
  const plan=await api.planBatch(inspected.entries,identity,output);
  assert.equal(plan.catalogDuplicates.length,1);
  const copied=await api.copyBatch(inspected.entries,identity,plan.root,plan);
  assert.equal(copied.copied.length,1);assert.deepEqual(copied.indexWarnings,[]);
  const row=api.search('Boardview.bdv').find(x=>x.path===copied.copied[0]);
  assert.ok(row);assert.equal((await api.readEquipment(row.id)).board.sha256,row.sha256);
 }finally{api.close();}
});

test('manual catalog confirmation, model changes, later import and portable records survive index rebuild', async t=>{
 const dir=await realpath(await mkdtemp(join(tmpdir(),'upstation-v055-integration-')));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const output=join(dir,'library'),incoming=join(dir,'incoming');await mkdir(output);await mkdir(incoming);
 const raw=join(output,'unidentified.bdv'),pdf=join(incoming,'schematic.pdf');
 await writeFile(raw,syntheticBoard);await writeFile(pdf,syntheticPdf());
 const firmware=join(output,'firmware.bin'),copy=join(output,'firmware-copy.rom');await writeFile(firmware,'untouched');await writeFile(copy,'untouched');
 let sources=[];
 const options={getSources:()=>structuredClone(sources),saveSources:roots=>{sources=roots;},loadPdf:async data=>{
   const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
   return getDocument({data,isEvalSupported:false,standardFontDataUrl:join(import.meta.dirname,'../vendor/pdfjs/standard_fonts')+'/'}).promise;
 }};
 const db=join(dir,'index.sqlite');
 let api=openLibrary(db,options);
 try{
  await api.addSources([output],'personal');await api.scan();
  const row=api.search('unidentified.bdv')[0];assert.ok(row);
  assert.equal(row.identityStatus,'unconfirmed');assert.equal(await api.hasActiveHash(row.sha256),false);
  const {entries}=await api.inspectCatalogDocument(row.id);
  const identity={status:'confirmed',category:'Notebooks',boardCode:'TEST-55',model:'Old model',evidence:['Manual']};
  const plan=await api.planBatch(entries,identity,output);
  assert.equal(plan.catalogDuplicates.length,1);
  const imported=await api.copyBatch(entries,identity,output,plan);
  assert.equal(imported.copied.length,1);assert.deepEqual(imported.indexWarnings,[]);
  assert.equal(await api.hasActiveHash(row.sha256),true);
  const board=api.search('Boardview.bdv').find(x=>x.identityStatus==='confirmed');assert.ok(board);
  const oldManifest=await readFile(join(imported.folder,'Identificacao.json'),'utf8');
  assert.deepEqual(await api.addCompatibleModels(board.id,['First / variant','Second']),['First / variant','Second']);
  assert.equal(api.search('Old model').length,0);
  assert.deepEqual((await api.readEquipment(board.id)).identity.models,['First / variant','Second']);
  assert.deepEqual(await api.addCompatibleModels(board.id,[]),[]);
  assert.deepEqual((await api.readEquipment(board.id)).identity.models,[]);
  const pdfEntries=(await api.inspectBatch([pdf])).entries;
  const nextIdentity={...identity,model:'New model'};
  const nextPlan=await api.planBatch(pdfEntries,nextIdentity,output);
  assert.equal(nextPlan.folder,plan.folder);
  const next=await api.copyBatch(pdfEntries,nextIdentity,output,nextPlan);
  assert.equal(next.copied.length,1);assert.deepEqual(next.indexWarnings,[]);
  const equipment=await api.readEquipment(board.id);
  assert.deepEqual(equipment.identity.models,['New model']);
  assert.ok(equipment.board&&equipment.pdf);
  assert.equal(api.search('New model').filter(x=>x.identityStatus==='confirmed').length,2);
  assert.equal(api.search('Old model').length,0);
  const value={board:{sha256:board.sha256},measurements:[{pointId:'p0',value:'3.3'}]};
  assert.equal(await api.mirrorRecord(board.sha256,'measurements',JSON.stringify(value)),true);
  assert.deepEqual(await api.readMirroredRecord(board.sha256,'measurements'),value);
  const audit=await api.auditCollection();
  assert.equal(audit.scanned,3);
  assert.equal(audit.groups.some(g=>g.files.some(f=>[firmware,copy].includes(f.path))),false);
  await assert.rejects(api.quarantineDuplicate({path:firmware,keep:copy,sha256:'0'.repeat(64)}),/somente esquemas/);
  assert.equal(await readFile(firmware,'utf8'),'untouched');
  assert.equal(await readFile(copy,'utf8'),'untouched');
  assert.deepEqual(await readFile(raw),syntheticBoard);
  assert.deepEqual(await readFile(pdf),syntheticPdf());
  assert.equal(await readFile(join(imported.folder,'Identificacao.json'),'utf8'),oldManifest);
  api.close();api=openLibrary(join(dir,'rebuilt.sqlite'),options);
  await api.scan();
  assert.equal(api.search('New model').filter(x=>x.identityStatus==='confirmed').length,2);
  assert.equal(api.search('Old model').length,0);
  assert.deepEqual(await api.readMirroredRecord(board.sha256,'measurements'),value);
 }finally{api.close();}
});
