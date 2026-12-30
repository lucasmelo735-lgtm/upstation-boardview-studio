import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRepairJournal,searchRepairJournal,journalCaseText} from '../repair-journal.js';
import {diagnosticSnapshot,migrateDiagnosticActivity} from '../technical-knowledge.js';
import {openRecords} from '../desktop/records.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const A='a'.repeat(64),B='b'.repeat(64);
const method={id:'boot',version:1,title:'START',steps:[{id:'clock',signal:'MMC_CLK',reference:'25 MHz',target:{id:'C123.1'}},{id:'other',signal:'OTHER_CLK',reference:'25 MHz'},{id:'voltage',signal:'VCC',reference:'1,8 V'}]};
const mk=(caseId,clock,other='25 MHz',voltage='1,8 V')=>({[JSON.stringify([caseId,method.id,1])]:{methodId:method.id,version:1,snapshot:diagnosticSnapshot(method),step:'clock',results:{clock:{result:'correct',value:clock,notes:'Clock presente'},other:{result:'correct',value:other},voltage:{result:'incorrect',value:voltage}}}});
const entries=buildRepairJournal({hash:A,name:'Placa A',cases:[
 {id:'ok',serviceOrder:'001',title:'Não inicia',created:'2026-12-29',closed:true,resolution:'resolved',outcome:'Reballing da memória NAND'},
 {id:'nominal',serviceOrder:'002',title:'Referência apenas',closed:true,resolution:'unresolved',outcome:'Sem solução'},
 {id:'wrong',serviceOrder:'003',title:'Clock diferente',closed:false},
 {id:'large',serviceOrder:'004',title:'Clock alto',closed:false}],
 activity:{...mk('ok','25 MHz'),...mk('nominal',''),...mk('wrong','0 MHz'),...mk('large','125 MHz')},methods:[method],
 measurements:[{kind:'reference',caseId:'nominal',ref:'C123',pin:1,net:'MMC_CLK',value:25,unit:'MHz'},{kind:'observed',caseId:'wrong',ref:'R321',pin:2,net:'PG',value:'1,8',unit:'V',notes:'Ripple'}]});
test('frequency query normalizes separator and spacing and matches only real reading of the same signal',()=>{
 for(const q of ['MMC_CLK 25MHz','MMC-CLK 25 MHz','mmc_clk 25,0 MHz']){
  const hits=searchRepairJournal(entries,q);assert.deepEqual(hits.map(h=>h.entry.case.id),['ok']);assert.equal(hits[0].matches[0].signal,'MMC_CLK');
 }
 assert.deepEqual(searchRepairJournal(entries,'MMC_CLK 125 MHz').map(h=>h.entry.case.id),['large']);
 assert.deepEqual(searchRepairJournal(entries,'MMC_CLK 0 MHz').map(h=>h.entry.case.id),['wrong']);
 assert.deepEqual(searchRepairJournal(entries,'MMC_CLK 26 MHz'),[]);
 assert.equal(searchRepairJournal(entries,'25 MHz').length,4); // other clock actually measured on each case
 assert.deepEqual(searchRepairJournal(entries,'PG 1.8V').map(h=>h.entry.case.id),['wrong']);
});
test('case search includes final summary, OS, component, notes and actual recorded readings; reports keep expected separate',()=>{
 assert.deepEqual(searchRepairJournal(entries,'reballing NAND').map(h=>h.entry.case.id),['ok']);
 assert.deepEqual(searchRepairJournal(entries,'OS 001').map(h=>h.entry.case.id),['ok']);
 assert.equal(searchRepairJournal(entries,'Ripple')[0].entry.case.id,'wrong');
 const text=journalCaseText(searchRepairJournal(entries,'MMC_CLK 25 MHz')[0].entry);assert.match(text,/Esperado: 25 MHz.*Medido: 25 MHz/);assert.match(text,/Reballing da memória NAND/);
 const nominal=journalCaseText(entries.find(x=>x.case.id==='nominal'));assert.doesNotMatch(nominal,/MMC_CLK.*Medido: 25 MHz/);
 const other=buildRepairJournal({hash:B,name:'Placa B',cases:[{id:'ok',serviceOrder:'001',title:'Outra placa',closed:true,resolution:'unresolved',outcome:'Falha interna'}],activity:mk('ok','25 MHz'),methods:[method]});
 assert.deepEqual(new Set(searchRepairJournal([...entries,...other],'MMC_CLK 25MHz').map(h=>h.entry.hash)),new Set([A,B]));
 assert.match(journalCaseText(other[0]),/Falha interna/);assert.doesNotMatch(journalCaseText(other[0]),/Reballing/);
});
test('migrated duplicate results appear once, obsolete snapshots remain searchable without current definitions',()=>{
 const old=mk('ok','25 MHz'),next={...method,version:2,title:'START revisto'};
 const migrated=migrateDiagnosticActivity(old,[method],[next]).activity;
 const entries=buildRepairJournal({hash:A,cases:[{id:'ok',title:'Teste'}],activity:migrated,methods:[next]});
 assert.equal(searchRepairJournal(entries,'MMC_CLK 25MHz')[0].matches.length,1);
 const archived=buildRepairJournal({hash:A,cases:[{id:'ok',title:'Teste'}],activity:old,methods:[]});
 assert.equal(searchRepairJournal(archived,'MMC_CLK 25MHz').length,1);
 assert.match(journalCaseText(archived[0]),/histórico/);
});
test('desktop journal enumerates only local case-bearing board hashes and reads without modifying records',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'upstation-history-'));try{
  const store=openRecords(dir);assert.deepEqual(await store.listRepairBoards(),[]);
  const payload={board:{sha256:A,name:'Placa A'},data:[{id:'ok',closed:true,resolution:'resolved',outcome:'C654 substituído'}]};
  await store.write(A,'repair-cases',JSON.stringify(payload));
  await store.write(B,'technical',JSON.stringify({board:{sha256:B},data:{methods:[]}}));
  assert.deepEqual(await store.listRepairBoards(),[A]);
  const read=await store.readRepairJournal(A);assert.deepEqual(read['repair-cases'],payload);assert.equal(read.technical,undefined);
  assert.deepEqual(await store.listBackups(A,'repair-cases'),[]);assert.deepEqual(await store.readRepairJournal(B),{technical:{board:{sha256:B},data:{methods:[]}}});
  await assert.rejects(store.readRepairJournal('../outside'));
 }finally{await rm(dir,{recursive:true,force:true});}
});
