import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,unlink,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scanLibrary,searchCatalog} from '../library/catalog.mjs';
test('catalog detects duplicates, changes and removals without modifying originals',async()=>{const dir=await realpath(await mkdtemp(join(tmpdir(),'upstation-')));try{const roots=[{id:'course',path:dir}];await writeFile(join(dir,'A.pdf'),'sample');await writeFile(join(dir,'B.pcb'),'sample');const first=await scanLibrary(roots);assert.equal(first.files.length,2);assert.equal(first.duplicates.length,1);assert.equal(searchCatalog(first.files,'a.pdf').length,1);await writeFile(join(dir,'A.pdf'),'changed');await unlink(join(dir,'B.pcb'));const second=await scanLibrary(roots,first.files);assert.equal(second.files[0].change,'modified');assert.equal(second.removed.length,1);assert.equal(second.duplicates.length,0);}finally{await rm(dir,{recursive:true,force:true});}});
test('unavailable source is not treated as deleted',async()=>{const dir=await realpath(await mkdtemp(join(tmpdir(),'upstation-')));await writeFile(join(dir,'A.pdf'),'sample');const roots=[{id:'course',path:dir}];const first=await scanLibrary(roots);await rm(dir,{recursive:true});const second=await scanLibrary(roots,first.files);assert.equal(second.removed.length,0);assert.equal(second.errors.length,1);});

test('incremental scans reuse unchanged hashes, force recomputes and ignore quarantine',async t=>{
 const {mkdir}=await import('node:fs/promises');
 const {hashFile}=await import('../library/duplicates.mjs');
 const dir=await realpath(await mkdtemp(join(tmpdir(),'upstation-')));t.after(()=>rm(dir,{recursive:true,force:true}));
 const roots=[{id:'personal',path:dir}];await writeFile(join(dir,'A.pdf'),'original');
 await mkdir(join(dir,'.upstation-quarantine'));await writeFile(join(dir,'.upstation-quarantine','payload'),'original');
 let reads=0;const hash=async p=>{reads++;return hashFile(p);};
 const first=await scanLibrary(roots,[],{hashFile:hash});assert.equal(reads,1);assert.equal(first.files.length,1);
 const second=await scanLibrary(roots,first.files,{hashFile:hash});assert.equal(reads,1);assert.equal(second.reused,1);
 await scanLibrary(roots,second.files,{hashFile:hash,force:true});assert.equal(reads,2);
 await writeFile(join(dir,'A.pdf'),'modified');const next=await scanLibrary(roots,second.files,{hashFile:hash});assert.equal(next.files[0].change,'modified');assert.equal(reads,3);
});

test('inventory cancellation aborts without removals and resumes with verified cached hashes',async t=>{
 const dir=await realpath(await mkdtemp(join(tmpdir(),'upstation-scan-')));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 for(const name of ['a.pdf','b.pdf','c.pdf'])await writeFile(join(dir,name),name);
 const root=[{id:'personal',path:dir}];const stored=new Map(),controller=new AbortController();
 const cache={get:(p,s)=>stored.get(p)?.stamp===s?stored.get(p).hash:null,put:(p,stamp,hash)=>{stored.set(p,{stamp,hash});controller.abort();}};
 await assert.rejects(scanLibrary(root,[],{signal:controller.signal,hashCache:cache}),{name:'AbortError'});
 assert.equal(stored.size,1);
 const resumed=await scanLibrary(root,[],{hashCache:cache});
 assert.equal(resumed.reused,1);assert.equal(resumed.hashed,2);assert.equal(resumed.files.length,3);
 const forced=await scanLibrary(root,resumed.files,{force:true,hashCache:cache});
 assert.equal(forced.hashed,3);
 const changed=[...stored.keys()][0];await writeFile(changed,'modified contents');
 const next=await scanLibrary(root,resumed.files,{hashCache:cache});
 assert.equal(next.hashed,1);assert.equal(next.files.find(f=>f.path===changed).change,'modified');
});
