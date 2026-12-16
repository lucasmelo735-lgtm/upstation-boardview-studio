import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,realpath,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {quarantineDuplicate,restoreDuplicate} from '../library/quarantine.mjs';
const sha256=createHash('sha256').update('sample').digest('hex');
async function fixture(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'upstation-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const path=join(root,'a.pdf'),keep=join(root,'b.pdf');
 await writeFile(path,'sample');await writeFile(keep,'sample');
 return {root,path,keep,sha256,sources:[{path:root,type:'personal'}]};
}
test('quarantine and restore preserve both copies',async t=>{
 const f=await fixture(t),record=await quarantineDuplicate(f,f.sources);
 await assert.rejects(readFile(f.path),{code:'ENOENT'});
 assert.equal(await readFile(f.keep,'utf8'),'sample');
 await restoreDuplicate(f.root,record.id,f.sources);
 assert.equal(await readFile(f.path,'utf8'),'sample');
});
test('protected source and wrong hash cannot remove files',async t=>{
 const f=await fixture(t);
 await assert.rejects(quarantineDuplicate(f,[{path:f.root,type:'course'}]));
 await assert.rejects(quarantineDuplicate({...f,sha256:'0'.repeat(64)},f.sources));
 assert.equal(await readFile(f.path,'utf8'),'sample');
});
test('restore refuses to overwrite a new file',async t=>{
 const f=await fixture(t),record=await quarantineDuplicate(f,f.sources);
 await writeFile(f.path,'new');
 await assert.rejects(restoreDuplicate(f.root,record.id,f.sources));
 assert.equal(await readFile(f.path,'utf8'),'new');
 assert.equal(await readFile(join(f.root,'.upstation-quarantine',record.id,'payload'),'utf8'),'sample');
});
