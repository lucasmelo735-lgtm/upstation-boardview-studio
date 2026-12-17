import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scanLibrary} from '../library/catalog.mjs';
import {planBatchImport} from '../library/organize.mjs';
test('document-only scan ignores firmware',async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'upstation-v055-')));
 try{
  await writeFile(join(root,'firmware.bin'),'synthetic');
  await writeFile(join(root,'board.brd'),'synthetic');
  const paths=[];
  const report=await scanLibrary([{id:'local',path:root}],[],{documentOnly:true,hashFile:async p=>{paths.push(p);return 'a'.repeat(64);}});
  assert.deepEqual(paths,[join(root,'board.brd')]);
  assert.equal(report.files.length,1);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('board folder is independent of commercial model',()=>{
 const identity={status:'confirmed',evidence:['manual'],category:'Notebooks',manufacturer:'Maker',boardCode:'TEST-01',revision:'A',model:'Model A'};
 assert.equal(planBatchImport([],identity,tmpdir()).folder,planBatchImport([],{...identity,model:'Model B'},tmpdir()).folder);
 assert.throws(()=>planBatchImport([],{status:'unconfirmed'},tmpdir()));
});

import {readEquipment} from '../library/workspace.mjs';
import {createHash} from 'node:crypto';
test('explicit empty compatible model list overrides legacy manifests',async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'upstation-models-')));
 try{
  const name='Boardview.brd',bytes='synthetic board',sha256=createHash('sha256').update(bytes).digest('hex');
  const identity={category:'Notebooks',manufacturer:'Maker',boardCode:'TEST-01',revision:'A'};
  await writeFile(join(root,name),bytes);
  await writeFile(join(root,'Identificacao.json'),JSON.stringify({...identity,status:'confirmed',evidence:['manual'],model:'Old model',documents:[{name,kind:'boardview',sha256}]}));
  for(const models of [['New model','Second model'],[]]){
   await writeFile(join(root,'Modelos_Compativeis.json'),JSON.stringify({...identity,models}));
   const result=await readEquipment({name,path:join(root,name),kind:'boardview',sha256});
   assert.deepEqual(result.identity.models,models);
   assert.equal(result.identity.model,models.join('; '));
  }
 }finally{await rm(root,{recursive:true,force:true});}
});
