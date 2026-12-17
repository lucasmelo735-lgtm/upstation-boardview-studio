import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBackupRecords} from '../technical-store.js';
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
