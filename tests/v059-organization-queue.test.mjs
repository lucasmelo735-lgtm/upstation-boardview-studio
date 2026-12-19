import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,stat,rm,realpath,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {openLibrary} from '../desktop/library.mjs';
import {zipFixture,rar5,rar4} from './archive-fixtures.mjs';
import {syntheticBoard,syntheticPdf} from './fixtures.mjs';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
const exec=promisify(execFile),hash=b=>createHash('sha256').update(b).digest('hex');
const makeBoard=n=>Buffer.from(syntheticBoard.toString().replace('Part R1','Part R'+n));
const makePdf=code=>syntheticPdf(code+' Sony PS5 R1');
const folder=(root,code)=>join(root,'Videogame','Sony','PlayStation 5',code);
const select=group=>({code:group.code,documents:group.documents.map(({id,sha256})=>({id,sha256}))});
async function fixture(t){
 const base=await realpath(await mkdtemp(join(tmpdir(),'upstation-queue-'))),root=join(base,'materials'),db=join(base,'catalog.sqlite');await mkdir(root);
 const config={archiveExecutable:process.env.UPSTATION_TEST_7ZIP||null,getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf:async data=>getDocument({data,isEvalSupported:false,useSystemFonts:false,standardFontDataUrl:join(import.meta.dirname,'..','vendor','pdfjs','standard_fonts')+'/'}).promise};
 let api=openLibrary(db,config);
 t.after(async()=>{api.close();await rm(base,{recursive:true,force:true});});
 return {base,root,db,get api(){return api;},reopen(){api.close();api=openLibrary(db,config);return api;}};
}
async function addPair(root,code,n,adopt=false){
 const p=adopt?folder(root,code):root;await mkdir(p,{recursive:true});
 const board=join(p,adopt?'original.bdv':code+'.bdv'),pdf=join(p,adopt?'original.pdf':code+'.pdf');
 await writeFile(board,makeBoard(n));await writeFile(pdf,makePdf(code));return {board,pdf};
}
test('persistent approved queue adopts existing canonical folder without duplicating bytes and resumes after restart',async t=>{
 const f=await fixture(t),one=await addPair(f.root,'EDM-010',1,true),two=await addPair(f.root,'EDM-020',2);
 await f.api.scan();
 const proposals=f.api.bulkProposals().groups;
 assert.equal(proposals.length,2);assert.ok(proposals.every(g=>g.status==='candidate'));
 const plans=await f.api.prepareBulk(proposals.map(select),f.root);
 const adoption=plans.find(p=>p.code==='EDM010');
 assert.equal(adoption.plan.proposed.length,0);assert.equal(adoption.plan.existingDuplicates.length,2);
 assert.deepEqual((await readdir(folder(f.root,'EDM-010'))).sort(),['original.bdv','original.pdf']);
 const ids=f.api.enqueueOrganization(f.root,plans);
 assert.equal(f.api.organizationQueue(f.root).counts.pending,2);
 // Approval alone must not create a manifest.
 await assert.rejects(stat(join(folder(f.root,'EDM-010'),'Identificacao.json')),e=>e.code==='ENOENT');
 const api=f.reopen();const first=await api.runOrganizationItem(f.root,ids[0]);assert.equal(first.state,'done',first.error);
 assert.equal(first.result.copied.length,0);
 const again=f.reopen();assert.equal(again.organizationQueue(f.root).counts.pending,1);const second=await again.runOrganizationItem(f.root,ids[1]);assert.equal(second.state,'done',second.error);
 assert.equal(again.organizationQueue(f.root).counts.done,2);
 assert.equal(again.searchPlates('EDM010').total,1);assert.equal(again.searchPlates('EDM020').total,1);
 assert.deepEqual(await readFile(one.board),makeBoard(1));assert.deepEqual(await readFile(two.board),makeBoard(2));
 assert.deepEqual((await readdir(folder(f.root,'EDM-010'))).sort(),['Identificacao.json','original.bdv','original.pdf']);
});
test('stale approved plan blocks, never overwrites, and pending job can be removed without deleting files',async t=>{
 const f=await fixture(t),a=await addPair(f.root,'EDM-010',1),b=await addPair(f.root,'EDM-020',2);
 await f.api.scan();const plans=await f.api.prepareBulk(f.api.bulkProposals().groups.map(select),f.root);
 const ids=f.api.enqueueOrganization(f.root,plans);
 await writeFile(a.board,makeBoard(3));
 const result=await f.api.runOrganizationItem(f.root,ids[0]);assert.equal(result.state,'blocked');assert.match(result.error,/Origem|alterada/);
 assert.equal(f.api.organizationQueue(f.root).counts.pending,1);
 await assert.rejects(stat(folder(f.root,'EDM-010')),e=>e.code==='ENOENT');
 assert.equal(f.api.dismissOrganization(f.root,ids[1]),true);
 assert.deepEqual(await readFile(b.board),makeBoard(2));assert.equal(f.api.organizationQueue(f.root).counts.cancelled,1);
});
test('archive proposals verify multiple plates and preserve original containers, reuse exact entries after restart',async t=>{
 const f=await fixture(t),data=zipFixture([
  {name:'EDM-010/board.bdv',bytes:makeBoard(1)},{name:'EDM-010/schematic.pdf',bytes:makePdf('EDM-010')},
  {name:'EDM-020/board.bdv',bytes:makeBoard(2)},{name:'EDM-020/schematic.pdf',bytes:makePdf('EDM-020')},
  {name:'BIOS.bin',bytes:Buffer.from('not a technical document')}
 ]);
 const zip=join(f.root,'material.zip');await writeFile(zip,data);await f.api.scan();
 const [entry]=f.api.listCatalogArchives().rows,proposal=await f.api.archiveProposals(entry.id);
 assert.equal(proposal.groups.length,2);assert.ok(proposal.groups.every(g=>g.status==='candidate'),JSON.stringify(proposal.groups.map(g=>({code:g.code,status:g.status,reasons:g.reasons}))));
 assert.equal((await f.api.archiveProposals(entry.id)).groups.length,2);
 const selection=proposal.groups.map(g=>({id:entry.id,...select(g)}));
 const plans=await f.api.prepareArchiveQueue(selection,f.root);
 const ids=f.api.enqueueOrganization(f.root,plans);
 await assert.rejects(stat(folder(f.root,'EDM-010')),e=>e.code==='ENOENT');
 const result=await f.api.runOrganizationItem(f.root,ids[0]);assert.equal(result.state,'done',result.error);
 const again=f.reopen(),result2=await again.runOrganizationItem(f.root,ids[1]);assert.equal(result2.state,'done',result2.error);
 assert.deepEqual(await readFile(zip),data);
 for(const code of ['EDM-010','EDM-020']){
  const files=await readdir(folder(f.root,code));assert.equal(files.length,3);
  const m=JSON.parse(await readFile(join(folder(f.root,code),'Identificacao.json'),'utf8'));
  assert.ok(m.documents.every(d=>d.archiveOrigins.length===1&&d.archiveOrigins[0].archiveSha256===hash(data)));
 }
 const consolidated=await again.archiveProposals(entry.id);assert.ok(consolidated.groups.every(g=>g.status==='consolidated'));
});
test('archive proposals reject ambiguous entries, conflicting code hashes and changed source after approval',async t=>{
 const f=await fixture(t),zip=join(f.root,'material.zip');
 const bytes=zipFixture([{name:'EDM-010/board.bdv',bytes:makeBoard(1)},{name:'EDM-010/schematic.pdf',bytes:makePdf('EDM-010')}]);
 await writeFile(zip,bytes);
 await writeFile(join(f.root,'ambiguous.zip'),zipFixture([{name:'EDM-010/board.bdv',bytes:makeBoard(1)},{name:'EDM-010/schematic.pdf',bytes:makePdf('EDM-010')},{name:'unknown.pdf',bytes:syntheticPdf('Unknown')}]));
 await writeFile(join(f.root,'conflict.zip'),zipFixture([{name:'EDM-010/board.bdv',bytes:makeBoard(1)},{name:'EDM-010/schematic.pdf',bytes:makePdf('EDM-010')},{name:'EDM-020/board.bdv',bytes:makeBoard(1)},{name:'EDM-020/schematic.pdf',bytes:makePdf('EDM-020')}]));
 await f.api.scan();const rows=f.api.listCatalogArchives().rows;
 for(const name of ['ambiguous.zip','conflict.zip']){
  const p=await f.api.archiveProposals(rows.find(r=>r.name===name).id);assert.ok(p.groups.every(g=>g.status!=='candidate'));
 }
 const id=rows.find(r=>r.name==='material.zip').id,p=await f.api.archiveProposals(id);
 const plans=await f.api.prepareArchiveQueue(p.groups.map(g=>({id,...select(g)})),f.root);
 const [job]=f.api.enqueueOrganization(f.root,plans);await writeFile(zip,Buffer.concat([bytes,Buffer.from('changed')]));
 const result=await f.api.runOrganizationItem(f.root,job);assert.equal(result.state,'blocked');assert.match(result.error,/alterado/);
 await assert.rejects(stat(folder(f.root,'EDM-010')),e=>e.code==='ENOENT');
});
test('CLI plans without writing source, refuses wrong digest and applies only exact approved report',async t=>{
 const f=await fixture(t),source=join(f.base,'source'),work=join(f.base,'work');await mkdir(source);await mkdir(work);
 const pair=await addPair(source,'EDM-010',1);
 const script=new URL('../scripts/catalog-organize.mjs',import.meta.url),{fileURLToPath}=await import('node:url');
 const call=(mode,...args)=>exec(process.execPath,[fileURLToPath(script),mode,source,f.root,work,...args]);
 const plan=await call('plan','0','1','files');const name=(await readdir(work)).find(n=>/^plan-.*\.json$/.test(n)),raw=await readFile(join(work,name));
 assert.equal(JSON.parse(raw).jobs.length,1,plan.stdout);assert.deepEqual(await readdir(f.root),[]);
 await assert.rejects(call('apply',name,'0'.repeat(64)),/SHA do relatório/);
 await call('apply',name,hash(raw));
 assert.deepEqual(await readFile(join(folder(f.root,'EDM-010'),'Boardview.bdv')),makeBoard(1));assert.deepEqual(await readFile(pair.board),makeBoard(1));
 assert.match((await call('status')).stdout,/"done": 1/);
 assert.match((await call('resume')).stdout,/"done":1/);
});

test('dead owner recovery resumes exact approved plans and recognizes completed manifests after interruption',async t=>{
 const f=await fixture(t);await addPair(f.root,'EDM-010',1);await f.api.scan();
 const plans=await f.api.prepareBulk(f.api.bulkProposals().groups.map(select),f.root);
 const [id]=f.api.enqueueOrganization(f.root,plans);
 // Simulate a process exit after claiming but before recording the result.
 const moduleUrl=new URL('../library/organization-queue.mjs',import.meta.url).href;
 await exec(process.execPath,['--input-type=module','-e','import {openOrganizationQueue} from '+JSON.stringify(moduleUrl)+';const q=openOrganizationQueue(process.argv[1]);q.claim(process.argv[2],process.argv[3]);q.close();',f.db+'.organization.sqlite',f.root,id]);
 // Files + manifest durable, but the queue state was not updated before exit.
 const {entries,identity,plan}=plans[0];await f.api.copyBatch(entries,identity,f.root,plan);
 const api=f.reopen();assert.equal(api.organizationQueue(f.root).counts.pending,1);
 const recovered=await api.runOrganizationItem(f.root,id);assert.equal(recovered.state,'done',recovered.error);assert.equal(recovered.result.recovered,true);
 assert.equal(api.searchPlates('EDM010').total,1);
});
test('profile staging recovers only canonical marked directories belonging to dead owners',async t=>{
 const f=await fixture(t),root=join(f.base,'private-stage');await mkdir(root);
 const {createStageAllocator}=await import('../library/staging.mjs');
 const url=new URL('../library/staging.mjs',import.meta.url).href;
 const child=await exec(process.execPath,['--input-type=module','-e','import {createStageAllocator} from '+JSON.stringify(url)+';console.log(await createStageAllocator(process.argv[1])());',root]);
 const stale=child.stdout.trim();await writeFile(join(stale,'copy.bin'),'temporary');
 const manual=join(root,'stage-manual');await mkdir(manual);await writeFile(join(manual,'keep.txt'),'not owned');
 const own=await createStageAllocator(root)();
 await assert.rejects(stat(stale),e=>e.code==='ENOENT');assert.equal(await readFile(join(manual,'keep.txt'),'utf8'),'not owned');assert.ok((await stat(own)).isDirectory());
});
test('extended console classification requires explicit corroborating native model evidence',async()=>{
 const {bulkReviewProposal}=await import('../library/bulk-review.mjs');
 for(const [code,label,model,family,wrong] of [['GH022','GH-022','Sony PS2','PlayStation 2','Sony PS3'],['RVLCPU01','RVL-CPU-01','Nintendo Wii','Wii','Nintendo Wii U'],['WUPCPU01','WUP-CPU-01','Nintendo Wii U','Wii U','Nintendo Wii'],['NTRCPU01','NTR-CPU-01','Nintendo DS','Nintendo DS','Nintendo 3DS'],['CTRCPU01','CTR-CPU-01','Nintendo 3DS','Nintendo 3DS','Nintendo DS']]){
  const rows=[{id:'b',name:label+'.bdv',path:'/fixture/'+label+'.bdv',kind:'boardview',sha256:'a'.repeat(64),indexed:true},{id:'p',name:label+'.pdf',path:'/fixture/'+label+'.pdf',kind:'schematic',sha256:'b'.repeat(64),indexed:true}];
  assert.equal(bulkReviewProposal(code,rows,{textFor:()=>label}).status,'review');
  assert.equal(bulkReviewProposal(code,rows,{textFor:()=>label+' '+model}).identity?.family,family);
  assert.notEqual(bulkReviewProposal(code,rows,{textFor:()=>label+' '+wrong}).status,'candidate');
 }
});
test('official native large-file staging verifies ZIP, RAR4, RAR5 and 7Z in complete plate workflow',{skip:!process.env.UPSTATION_TEST_7ZIP},async t=>{
 const f=await fixture(t),executable=process.env.UPSTATION_TEST_7ZIP;
 const {createArchiveService}=await import('../desktop/archives.mjs');
 const staging=createArchiveService({executable});
 const material=join(f.base,'native-material');await mkdir(material);
 const entries=[{name:'EDM-010.bdv',bytes:makeBoard(1)},{name:'EDM-010.pdf',bytes:makePdf('EDM-010')}];
 await writeFile(join(material,entries[0].name),entries[0].bytes);await writeFile(join(material,entries[1].name),entries[1].bytes);
 await exec(executable,['a','-t7z','-mx=5','fixture.7z',...entries.map(e=>e.name)],{cwd:material});
 for(const [name,bytes] of [['fixture.zip',zipFixture(entries)],['fixture4.rar',rar4(entries)],['fixture5.rar',rar5(entries)],['fixture.7z',await readFile(join(material,'fixture.7z'))]]){
  const path=join(f.root,name);await writeFile(path,bytes);
  try{const result=await staging.inspectFile(path,name,await stat(path));assert.equal(result.archiveSha256,hash(bytes));assert.equal(result.entries.length,2);
   const doc=result.entries.find(d=>d.name===entries[0].name);assert.deepEqual(Buffer.from((await staging.read(result.id,doc.id)).bytes),entries[0].bytes);
  }finally{await staging.close(null);}
 }
 // Actually exceed the in-memory ZIP limit with a stored, nontechnical
 // sparse filler. The catalogue stages the container on disk, never extracts it.
 const {open}=await import('node:fs/promises'),filler=await open(join(material,'ignored.bin'),'w');
 await filler.truncate(257*1024*1024);await filler.close();
 await exec(executable,['a','-tzip','-mx=0','large.zip',...entries.map(e=>e.name),'ignored.bin'],{cwd:material});
 const {rename}=await import('node:fs/promises');await rename(join(material,'large.zip'),join(f.root,'large.zip'));
 assert.ok((await stat(join(f.root,'large.zip'))).size>256*1024*1024);
 await f.api.scan();
 for(const row of f.api.listCatalogArchives().rows.filter(r=>/\.rar$|\.7z$|large\.zip$/.test(r.name))){
  const p=await f.api.archiveProposals(row.id);assert.equal(p.groups[0].status,'candidate');
  const plans=await f.api.prepareArchiveQueue([{id:row.id,...select(p.groups[0])}],f.root);
  const [id]=f.api.enqueueOrganization(f.root,plans);const result=await f.api.runOrganizationItem(f.root,id);assert.equal(result.state,'done',result.error);
 }
 assert.equal(f.api.searchPlates('EDM010').total,1);
});
test('two approved archives of the same plate reuse the exact approved files and add provenance',async t=>{
 const f=await fixture(t),bytes=zipFixture([{name:'EDM-010/board.bdv',bytes:makeBoard(1)},{name:'EDM-010/schematic.pdf',bytes:makePdf('EDM-010')}]);
 await writeFile(join(f.root,'a.zip'),bytes);await writeFile(join(f.root,'b.zip'),bytes);await f.api.scan();
 const selections=[];
 for(const entry of f.api.listCatalogArchives().rows){const p=await f.api.archiveProposals(entry.id);selections.push({id:entry.id,...select(p.groups[0])});}
 const plans=await f.api.prepareArchiveQueue(selections,f.root);
 const ids=f.api.enqueueOrganization(f.root,plans);
 const first=await f.api.runOrganizationItem(f.root,ids[0]),second=await f.api.runOrganizationItem(f.root,ids[1]);
 assert.equal(first.state,'done',first.error);assert.equal(second.state,'done',second.error);assert.equal(second.result.copied.length,0);
 assert.equal(f.api.searchPlates('EDM010').total,1);assert.equal((await readdir(folder(f.root,'EDM-010'))).filter(n=>/\.(?:bdv|pdf)$/.test(n)).length,2);
 const {readEquipmentMetadata}=await import('../library/workspace.mjs');const metadata=await readEquipmentMetadata(folder(f.root,'EDM-010'));
 assert.ok([...metadata.docs.values()].every(d=>d.archiveOrigins.length===2));
});
