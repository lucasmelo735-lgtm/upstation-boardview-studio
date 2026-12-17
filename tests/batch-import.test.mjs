import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve,basename} from 'node:path';
import {planBatchImport} from '../library/organize.mjs';
const identity={status:'confirmed',evidence:['synthetic'],category:'Notebooks',manufacturer:'Example',model:'Test',boardCode:'LA-1234P',revision:'1.0'};
const entries=[{path:resolve('incoming/a.pdf'),name:'a.pdf',kind:'schematic',sha256:'a'.repeat(64)},{path:resolve('incoming/b.cad'),name:'b.cad',kind:'boardview',sha256:'b'.repeat(64)}];
test('canonical names and duplicate detection',()=>{
 const p=planBatchImport([...entries,entries[0]],identity,resolve('library'));
 assert.deepEqual(p.proposed.map(x=>basename(x.destination)),['Esquema.pdf','Boardview.cad']);
 assert.equal(p.duplicates.length,1);
});
test('reject unconfirmed and unsafe paths',()=>{
 assert.throws(()=>planBatchImport(entries,{...identity,status:'candidate'},resolve('library')));
 assert.throws(()=>planBatchImport(entries,{...identity,boardCode:'..'},resolve('library')));
 assert.throws(()=>planBatchImport(entries,{...identity,revision:'../escape'},resolve('library')));
 assert.throws(()=>planBatchImport([{...entries[0],name:'firmware.bin',kind:'boardview'}],identity,resolve('library')));
 assert.equal(planBatchImport(entries,{...identity,model:'A / B'},resolve('library')).folder,planBatchImport(entries,identity,resolve('library')).folder);
});
