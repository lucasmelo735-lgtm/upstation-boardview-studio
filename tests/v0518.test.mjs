import test from 'node:test';
import assert from 'node:assert/strict';
import {measurementPhase,selectPadMeasurements} from '../pad-measurements.js';
import {diagnosticSnapshot,formatDiagnosticSection,mergeTechnical,emptyTechnical} from '../technical-knowledge.js';
test('separate standby and post-standby, explicit permanent signals and visible conflicts',()=>{
 const row=(id,label,condition)=>({pointId:id,label,condition,kind:'reference',type:'Tensão'});
 const rows=[row('a','0 V','Standby'),row('a','3,3 V','Pós-standby'),row('b','1,8 V','Permanente'),row('c','5 V','Bateria'),row('a','0,1 V','Standby, USB')];
 const stand=selectPadMeasurements(rows,{phase:'standby',showConflicts:true});
 assert.equal(stand.rows.get('a').label,'≠');
 assert.equal(stand.rows.get('b').label,'1,8 V');
 assert.equal(stand.rows.has('c'),false);
 assert.equal(selectPadMeasurements(rows,{phase:'post-standby'}).rows.get('a').label,'3,3 V');
 assert.equal(selectPadMeasurements(rows,{condition:'Bateria'}).rows.get('c').label,'5 V');
 assert.equal(measurementPhase('Pós standby'),'post-standby');
 assert.equal(measurementPhase('Bateria'),'unknown');
});
test('copy section ignores pending steps and preserves measured values and notes regardless of verdict',()=>{
 const method={title:'START · Standby',steps:[{id:'1',signal:'VIN',reference:'19 V'},{id:'2',signal:'EN',reference:'3,3 V'},{id:'3',signal:'PG',reference:'3,3 V'}]};
 const snapshot=diagnosticSnapshot(method,()=>null);
 const value=formatDiagnosticSection(snapshot,{'1':{result:'correct',value:'18,9 V',notes:'estável'},'2':{result:'incorrect',value:'0 V',notes:'ausente'},'3':{result:'skipped',value:'0 V'}});
 assert.match(value,/VIN.*CORRETO.*18,9 V.*estável/);
 assert.match(value,/EN.*INCORRETO.*0 V.*ausente/);
 assert.doesNotMatch(value,/PG/);
 assert.equal(formatDiagnosticSection(snapshot,{}),'');
});
test('automatic updates preserve explicit local edits and allow new versions only when authorized',()=>{
 const hash='a'.repeat(64),method={id:'m',version:1,title:'M',kind:'start',steps:[{id:'s',instruction:'X',status:'inferred',evidence:[]}]};
 const local={...emptyTechnical(hash),methods:[{...method,localEdit:true}]},incoming={...emptyTechnical(hash),methods:[{...method,version:2,title:'New'}]};
 assert.equal(mergeTechnical(local,incoming,hash,undefined,{replace:true,preserveLocal:true}).data.methods[0].version,1);
 assert.equal(mergeTechnical({...local,methods:[method]},incoming,hash,undefined,{replace:true,preserveLocal:true}).data.methods[0].version,2);
});

test('one OS copies confirmed results across defects, START and circuits, never another OS or shared references',async()=>{
 const {formatDiagnosticSession,diagnosticSessionSections}=await import('../technical-knowledge.js');
 const method=(id,kind,signal)=>({id,version:1,title:kind,kind,steps:[{id:'s',signal,reference:'3,3 V'},{id:'pending',signal:'NOT_TESTED',reference:'1 V'}]});
 const methods=[method('a','start','VIN'),method('b','circuit','ENABLE'),method('c','symptom','SUS')];
 const k=(c,m)=>JSON.stringify([c,m.id,m.version]),entry=(m,result,value,notes)=>({methodId:m.id,version:m.version,snapshot:diagnosticSnapshot(m),step:'s',results:{s:{result,value,notes}}});
 const a={...Object.fromEntries(methods.map(m=>[k('one',m),entry(m,'correct','3,3 V','estável')])),[k('two',methods[0])]:entry(methods[0],'incorrect','0 V','OTHER_OS')};
 a[k('one',methods[1])].results.s={result:'incorrect',value:'0 V',notes:'ausente'};
 a[k('one',methods[2])].results.pending={result:'skipped',value:'2 V'};
 const report=formatDiagnosticSession(a,'one',methods,()=>null,[{caseId:'one',kind:'observed',ref:'C654',value:'1',unit:'V'},{caseId:'two',kind:'observed',ref:'OTHER_MEAS',value:'2',unit:'V'},{kind:'reference',ref:'REFERENCE_ONLY',value:'3',unit:'V'}],{serviceOrder:'001',title:'Não liga',closed:true,resolution:'resolved',outcome:'Capacitor C654 substituído'},'Synthetic');
 assert.match(report,/OS 001/);assert.match(report,/VIN.*CORRETO.*3,3 V.*estável/);assert.match(report,/ENABLE.*INCORRETO.*0 V.*ausente/);assert.match(report,/SUS.*CORRETO/);assert.match(report,/NOT_TESTED.*NÃO CONFERIDO.*2 V/);
 assert.match(report,/C654/);assert.match(report,/Desfecho: Resolvido/);assert.match(report,/Capacitor C654 substituído/);assert.doesNotMatch(report,/OTHER_OS|OTHER_MEAS|REFERENCE_ONLY/);
 assert.equal(diagnosticSessionSections(a,'one',methods).reduce((n,s)=>n+s.count,0),3);assert.equal(formatDiagnosticSession(a,'new',methods,()=>null),'');
});
test('case outcome remains separate from electrical references and backwards-compatible',async()=>{
 const {updateRepairOutcome,repairOutcomeLabel,formatDiagnosticSession}=await import('../technical-knowledge.js');
 const {validateBackupRecords}=await import('../technical-store.js');
 const old={id:'old',title:'Teste',closed:true,outcome:'antigo'};
 assert.equal(repairOutcomeLabel(old),'Encerrado (sem classificação)');
 const resolved=updateRepairOutcome(old,'resolved','Troca C654');
 assert.equal(resolved.closed,true);assert.equal(repairOutcomeLabel(resolved),'Resolvido');assert.equal(old.outcome,'antigo');
 const reopened=updateRepairOutcome(resolved,'pending',resolved.outcome);
 assert.equal(reopened.closed,false);assert.equal(reopened.outcome,'Troca C654');
 const failed=updateRepairOutcome({...old,id:'failed'},'unresolved','Falha interna na APU');
 assert.match(formatDiagnosticSession({},'failed',[],()=>null,[],failed),/Desfecho: Não resolvido\nFalha interna na APU/);
 const backup={schema:'upstation-technical-backup/v1',records:[{key:'upstation-repair-cases:'+'a'.repeat(64),value:[resolved,failed]}],attachments:[]};
 assert.deepEqual(validateBackupRecords(backup),backup.records);
 assert.throws(()=>validateBackupRecords({...backup,records:[{...backup.records[0],value:[{...resolved,closed:false}]}]}),/Registro de backup inválido/);
});
test('preview several automatic technical files together; decline keeps new records and never mutates the current data',async()=>{
 const {previewTechnicalBatch}=await import('../technical-knowledge.js');
 const hash='a'.repeat(64),method=(id,version=1)=>({id,version,title:id,kind:'symptom',steps:[{id:'s',instruction:'X',status:'inferred',evidence:[]}]});
 const current={...emptyTechnical(hash),methods:[method('original'),{...method('local'),localEdit:true}]};
 const rec=(name,methods,removed=[])=>({name,data:{...emptyTechnical(hash),methods,removed}});
 const files=[rec('first.json',[method('original',2),method('new')]),rec('second.json',[method('local',2)]),{name:'invalid.json',data:{...emptyTechnical('b'.repeat(64))}}];
 const preview=previewTechnicalBatch(current,files,hash);
 assert.equal(preview.updated.length,1);assert.equal(preview.added.length,1);assert.equal(preview.conflicts.length,1);assert.equal(preview.invalid.length,1);
 assert.equal(current.methods[0].version,1);assert.equal(preview.data.methods.find(m=>m.id==='local').version,1);
 const declined=previewTechnicalBatch(current,preview.valid,hash,undefined,{replace:false});
 assert.deepEqual(declined.data.methods.map(m=>[m.id,m.version]),[['original',1],['local',1],['new',1]]);
 const repeated=previewTechnicalBatch(preview.data,[files[0]],hash);assert.equal(repeated.updated.length,0);assert.equal(repeated.added.length,0);
});
