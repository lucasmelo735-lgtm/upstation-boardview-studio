import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,unlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scanLibrary,searchCatalog} from '../library/catalog.mjs';
test('catalog detects duplicates, changes and removals without modifying originals',async()=>{const dir=await mkdtemp(join(tmpdir(),'upstation-'));try{const roots=[{id:'course',path:dir}];await writeFile(join(dir,'A.pdf'),'sample');await writeFile(join(dir,'B.pcb'),'sample');const first=await scanLibrary(roots);assert.equal(first.files.length,2);assert.equal(first.duplicates.length,1);assert.equal(searchCatalog(first.files,'a.pdf').length,1);await writeFile(join(dir,'A.pdf'),'changed');await unlink(join(dir,'B.pcb'));const second=await scanLibrary(roots,first.files);assert.equal(second.files[0].change,'modified');assert.equal(second.removed.length,1);assert.equal(second.duplicates.length,0);}finally{await rm(dir,{recursive:true,force:true});}});
test('unavailable source is not treated as deleted',async()=>{const dir=await mkdtemp(join(tmpdir(),'upstation-'));await writeFile(join(dir,'A.pdf'),'sample');const roots=[{id:'course',path:dir}];const first=await scanLibrary(roots);await rm(dir,{recursive:true});const second=await scanLibrary(roots,first.files);assert.equal(second.removed.length,0);assert.equal(second.errors.length,1);});
