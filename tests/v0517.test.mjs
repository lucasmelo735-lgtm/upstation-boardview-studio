import test from 'node:test';
import assert from 'node:assert/strict';
import {numericReference,methodMeasurementRows,savedMeasurementRows,selectPadMeasurements,padMeasurementLayout} from '../pad-measurements.js';
import {emptyTechnical,missingRouteUpdates,restoreMissingRoutes} from '../technical-knowledge.js';
const hash='a'.repeat(64),ev={status:'documented',evidence:['synthetic']};
const s=(id,reference,condition='Standby',more={})=>({id:'s'+id,signal:'VIN',instruction:'Test',reference,condition,target:{kind:'pad',id:'p'+id},...ev,...more});
test('only authored numerical exact-pad values, no inferred values, no prose or guessed diode',()=>{
 const steps=[s(1,'≈4,14 V (ex.)'),s(2,'≈1,75–1,8 V'),s(3,'Negociação PD'),s(4,'1,2 V',undefined,{status:'inferred'}),s(5,'1,8 V',undefined,{target:{kind:'net',id:'1'}}),s(6,'15 V (PD) / 0 V sem USB'),s(7,'≈1,449 MHz (ex.)'),s(8,'470 Ω'),s(9,'0,425 V','Desligado',{measurementType:'Modo diodo'})];
 const rows=methodMeasurementRows([{title:'Circuit',steps}]);
 assert.deepEqual(rows.map(r=>[r.pointId,r.type,r.label]),[['p1','Tensão','≈4,14 V'],['p2','Tensão','≈1,75–1,8 V'],['p7','Frequência','≈1,449 MHz'],['p8','Resistência','470 Ω'],['p9','Modo diodo','0,425 V']]);
 assert.equal(numericReference('1,8 V (2 other pins)'),null);
 assert.equal(numericReference('3,3 V', 'Resistência'),null);
});
test('condition conflicts suppressed; source and type independent; same value deduplicated',()=>{
 const rows=methodMeasurementRows([{title:'Circuit',steps:[s(1,'3,3 V'),s(1,'0 V','Desligado'),s(2,'1,8 V'),s(2,'1,8 V','Ligado')]}]);
 rows.push(...savedMeasurementRows([{pointId:'p2',condition:'Standby',kind:'observed',type:'Tensão',value:'1.7',unit:'V'},{pointId:'p1',condition:'Desligado',kind:'reference',type:'Modo diodo',value:'0.42',unit:'V'}]));
 assert.deepEqual([...selectPadMeasurements(rows).rows.keys()],['p2']);
 assert.ok(selectPadMeasurements(rows).conflicts.has('p1'));
 assert.equal(selectPadMeasurements(rows,{condition:'Standby'}).rows.get('p1').label,'3,3 V');
 assert.equal(selectPadMeasurements(rows,{source:'all',condition:'Standby'}).rows.get('p2').label,'1,8 V');
 assert.equal(selectPadMeasurements(rows,{source:'observed',condition:'Standby'}).rows.get('p2').label,'1,7 V');
 assert.equal(selectPadMeasurements(rows,{type:'Modo diodo'}).rows.get('p1').label,'0,42 V');
});
test('measurement text uses pad aspect and size, never extends beyond pad',()=>{
 assert.equal(padMeasurementLayout(10,12,3),null);
 const vertical=padMeasurementLayout(22,78,3);assert.ok(vertical.vertical);assert.ok(vertical.font*3<=78*.91);assert.ok(vertical.font<=22*.75);
 const wide=padMeasurementLayout(100,25,3);assert.ok(!wide.vertical);assert.ok(wide.font*3<=100*.91);
 assert.ok(padMeasurementLayout(160,80,3).font<=25);
});
test('recover only explicitly authored missing routes on same ID/version without editing local steps',()=>{
 const local={id:'a',version:2,kind:'symptom',title:'Local edit',steps:[s(1,'3,3 V')]};
 const old={...emptyTechnical(hash),methods:[local]};
 const incoming={...emptyTechnical(hash),methods:[{...local,title:'Incoming',routes:['dock'],steps:[s(1,'1,8 V')]}]};
 assert.equal(missingRouteUpdates(old,incoming,hash).length,1);
 const updated=restoreMissingRoutes(old,incoming,hash).data.methods[0];
 assert.deepEqual(updated.steps,local.steps);assert.equal(updated.title,local.title);assert.deepEqual(updated.routes,['dock']);assert.equal(updated.version,3);
 assert.equal(missingRouteUpdates({...old,methods:[{...local,routes:['other']}]},incoming,hash).length,0);
 assert.equal(missingRouteUpdates(old,{...incoming,methods:[{...incoming.methods[0],version:1}]},hash).length,0);
 assert.throws(()=>missingRouteUpdates(old,{...incoming,board:{sha256:'b'.repeat(64)}},hash));
});

import {fixedInspectorWidth} from '../navigation.js';
test('fixed inspector clamps width without exceeding half the available window',()=>{assert.equal(fixedInspectorWidth(320,1440),320);assert.equal(fixedInspectorWidth(150,1440),260);assert.equal(fixedInspectorWidth(900,1440),720);assert.equal(fixedInspectorWidth(600,400),200);assert.equal(fixedInspectorWidth(NaN,1440),320);});
