import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openRecords} from '../desktop/records.mjs';
import {validateBackupRecords,measurementsForCase,mergeRepairCaseRecords} from '../technical-store.js';
const hash='a'.repeat(64);
const record=(kind,value)=>({key:'upstation-'+kind+':'+hash,value});
const backup=(...records)=>({schema:'upstation-technical-backup/v1',records,attachments:[]});
const repair={id:'case-1',title:'Sem imagem',closed:false,serviceOrder:'00123',cause:'Falha identificada',result:'Teste concluído'};
test('accept repair cases, active phase and favorites',()=>{
 const data=backup(record('repair-cases',[repair]),record('repair-session',{id:repair.id,phase:'after'}),record('favorites',[{kind:'component',ref:'U1'},{kind:'net',id:91}]));
 assert.deepEqual(validateBackupRecords(data),data.records);
});
test('accept optional OS and no active case',()=>{
 const data=backup(record('repair-cases',[{id:'case-2',title:'Teste',closed:true}]),record('repair-session',{id:'',phase:'before'}));
 assert.deepEqual(validateBackupRecords(data),data.records);
});
test('reject invalid repair and favorite records',()=>{
 for(const r of [record('repair-cases',[{...repair,closed:'false'}]),record('repair-cases',[{...repair,serviceOrder:123}]),record('repair-session',{id:'case-1',phase:'unknown'}),record('favorites',[{kind:'unknown',id:91}]),record('favorites',[{kind:'component'}])])assert.throws(()=>validateBackupRecords(backup(r)),/Registro de backup inválido/);
});
test('reject duplicate backup keys',()=>{
 const r=record('repair-cases',[repair]);assert.throws(()=>validateBackupRecords(backup(r,r)),/Registro de backup inválido/);
});

test('case visibility includes shared reference records, never another repair case',()=>{
 const reference={kind:'reference',value:'3.3'},legacy={value:'1.2'},first={kind:'observed',caseId:'one',value:'0'},second={kind:'observed',caseId:'two',value:'1'};
 const all=[reference,legacy,first,second];
 assert.deepEqual(measurementsForCase(all,'one'),[reference,first]);
 assert.deepEqual(measurementsForCase(all,'two'),[reference,second]);
 assert.deepEqual(measurementsForCase(all),[reference,legacy]);
});
test('session import preserves repair case identity and rejects orphaned measurements',()=>{
 const reading={kind:'observed',caseId:repair.id,repairPhase:'before'};
 assert.deepEqual(mergeRepairCaseRecords([], [repair], [reading]),[repair]);
 assert.deepEqual(mergeRepairCaseRecords([repair], undefined, [reading]),[repair]);
 assert.throws(()=>mergeRepairCaseRecords([], undefined, [reading]),/caso ausente/);
 assert.throws(()=>mergeRepairCaseRecords([repair], [{...repair,title:'other'}], [reading]),/Conflito/);
 assert.throws(()=>mergeRepairCaseRecords([], [repair,repair], []),/duplicado/);
 assert.throws(()=>mergeRepairCaseRecords([], null, []),/inválidos/);
 assert.throws(()=>mergeRepairCaseRecords([], [repair], [{...reading,repairPhase:'unknown'}]),/caso ausente/);
 assert.throws(()=>mergeRepairCaseRecords([], [repair], [{...reading,kind:'reference'}]),/caso ausente/);
});
test('desktop saves repair cases, active session and favorites without a configured library',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'upstation-repair-records-'));
 try{
  const records=openRecords(dir);
  for(const [type,data] of [['repair-cases',[repair]],['repair-session',{id:repair.id,phase:'after'}],['favorites',[{kind:'net',id:91}]]]){
   const value={board:{sha256:hash},data};
   await records.write(hash,type,JSON.stringify(value));
   assert.deepEqual(await openRecords(dir).read(hash,type),value);
  }
  await assert.rejects(records.write(hash,'../outside',JSON.stringify({board:{sha256:hash}})),/inválido/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('technical backup preserves only valid hash-bound equipment preferences',()=>{
 const board='a'.repeat(64),pdf='b'.repeat(64),key='upstation-equipment-workspaces-v1',layout={board,pdf,mode:'board',split:64,panels:false};
 const row={key,value:[['equipment',{board,pdf,layout,favorite:true,opened:10}]]};
 assert.deepEqual(validateBackupRecords(backup(row)),[row]);
 assert.throws(()=>validateBackupRecords(backup({key,value:[['equipment',{board,pdf,layout:{...layout,split:99}}]]})),/Registro de backup inválido/);
});
