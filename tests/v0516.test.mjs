import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyTechnical,validateTechnical,methodsForRoute,stepDisplay,overlayReferences,adaptMethod} from '../technical-knowledge.js';
const hash='a'.repeat(64),ev={status:'documented',evidence:['fixture']};
const step={id:'s1',instruction:'A detailed technical instruction that should not be shown in the short list by default.',signal:'VIN',reference:'3,3 V',condition:'Standby',target:{kind:'pad',id:'p1'},...ev};
const method={id:'m1',version:1,title:'Synthetic start',kind:'start',routes:['standby'],steps:[step]};
test('symptom navigation requires explicit board-specific route and validates compact fields',()=>{
 const data=validateTechnical({...emptyTechnical(hash),methods:[method]},hash);
 assert.deepEqual(methodsForRoute(data.methods,'standby'),[method]);
 assert.deepEqual(methodsForRoute(data.methods,'backlight'),[]);
 assert.deepEqual(methodsForRoute([{...method,routes:undefined,title:'Backlight standby'}],'backlight'),[]);
 assert.deepEqual(stepDisplay(step),{signal:'VIN',reference:'3,3 V',condition:'Standby',uncertain:false});
 assert.equal(stepDisplay({...step,signal:undefined,reference:undefined,expected:'x'.repeat(90)},()=>({signal:'NET1'})).reference,'Consultar detalhes');
 assert.throws(()=>validateTechnical({...data,methods:[{...method,routes:['invalid']}]},hash),/Sintoma/);
 assert.throws(()=>validateTechnical({...data,methods:[{...method,steps:[{...step,reference:'x'.repeat(101)}]}]},hash),/Etapa/);
 assert.deepEqual(adaptMethod(method,'copy').routes,[]);
 assert.equal(adaptMethod(method,'copy').steps[0].target,undefined);
});
test('overlays use exact authored pads, validated/documented values and same explicit condition',()=>{
 const s=(id,props)=>({...step,id,...props});
 const m={...method,steps:[step,s('s2',{target:{kind:'pad',id:'p2'},reference:'1,8 V'}),s('s3',{target:{kind:'pad',id:'p3'},condition:'Ligado'}),s('s4',{target:{kind:'pad',id:'p4'},status:'inferred'}),s('s5',{target:{kind:'net',id:'2'}}),s('s6',{target:{kind:'pad',id:'p2'},reference:'0 V'}),s('s7',{target:{kind:'pad',id:'p7'},status:'repair-observed'})]};
 assert.deepEqual(overlayReferences(m,step).map(s=>s.id),['s1']);
 assert.deepEqual(overlayReferences(m,{...step,condition:''}),[]);
 assert.deepEqual(overlayReferences({...m,steps:[step,s('s8',{target:{kind:'pad',id:'p8'},status:'validated'})]},step).map(s=>s.id),['s1','s8']);
});
