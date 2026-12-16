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

test('technical folders, unregistered keeper and hardlink aliases are protected',async t=>{
 const f=await fixture(t);
 const {link,unlink}=await import('node:fs/promises');
 await writeFile(join(f.root,'Identificacao.json'),'{}');
 await assert.rejects(quarantineDuplicate(f,f.sources),/registros técnicos/);
 await unlink(join(f.root,'Identificacao.json'));
 const external=await realpath(await mkdtemp(join(tmpdir(),'upstation-external-')));
 t.after(()=>rm(external,{recursive:true,force:true}));
 const keep=join(external,'b.pdf');await writeFile(keep,'sample');
 await assert.rejects(quarantineDuplicate({...f,keep},f.sources),/autorizada/);
 await unlink(f.keep);await link(f.path,f.keep);
 await assert.rejects(quarantineDuplicate(f,f.sources),/hardlink/);
 assert.equal(await readFile(f.path,'utf8'),'sample');
});
test('list quarantine is independent of an audit; overlapping protected destination refuses restore',async t=>{
 const {listQuarantine}=await import('../library/quarantine.mjs');
 const f=await fixture(t),folder=join(f.root,'protected');
 await mkdir(folder);const path=join(folder,'a.pdf');await writeFile(path,'sample');
 const record=await quarantineDuplicate({...f,path},f.sources);
 assert.equal((await listQuarantine(f.sources))[0].id,record.id);
 await assert.rejects(restoreDuplicate(f.root,record.id,[...f.sources,{path:folder,type:'course'}]),/protegido/);
 await restoreDuplicate(f.root,record.id,f.sources);
 assert.equal((await listQuarantine(f.sources)).length,0);
});
