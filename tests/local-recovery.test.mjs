import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecords } from '../desktop/records.mjs';
import { validateLocalRecovery } from '../technical-store.js';
const hash='a'.repeat(64);
const record=n=>JSON.stringify({board:{sha256:hash},data:[{kind:'component',ref:'R'+n}]});
test('local records retain five previous distinct versions',async()=>{
 const root=await mkdtemp(join(tmpdir(),'upstation-recovery-'));
 try{
  const store=openRecords(root);
  for(let n=0;n<8;n++)await store.write(hash,'favorites',record(n));
  await store.write(hash,'favorites',record(7));
  assert.deepEqual((await store.listBackups(hash,'favorites')).map(x=>x.value.data[0].ref),['R6','R5','R4','R3','R2']);
  assert.equal((await store.read(hash,'favorites')).data[0].ref,'R7');
  await store.write(hash,'favorites',record(4));
  assert.equal((await store.listBackups(hash,'favorites'))[0].value.data[0].ref,'R7');
  await assert.rejects(store.write(hash,'favorites','{}'));
  assert.equal((await store.read(hash,'favorites')).data[0].ref,'R4');
  await writeFile(join(root,'record-backups',hash,'favorites.1.json'),'{broken');
  await assert.rejects(store.listBackups(hash,'favorites'));
 }finally{await rm(root,{recursive:true,force:true});}
});
test('recovery validates identity and active repair case',()=>{
 const session={measures:[],requests:[]};
 const value={board:{sha256:hash},data:[{kind:'component',ref:'R1'}]};
 assert.deepEqual(validateLocalRecovery(hash,'favorites',value,session,[],{}),{key:'upstation-favorites:'+hash,data:value.data});
 assert.throws(()=>validateLocalRecovery('b'.repeat(64),'favorites',value,session,[],{}));
 assert.throws(()=>validateLocalRecovery(hash,'repair-session',{board:{sha256:hash},data:{id:'missing',phase:'before'}},session,[],{}));
 assert.throws(()=>validateLocalRecovery(hash,'measurements',{board:{sha256:hash}},session,[],{}));
});
