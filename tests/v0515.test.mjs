import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,realpath,mkdir,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {emptyTechnical,validateTechnical,mergeTechnical,correctionIndex,nextStep,compatibleMethods,adaptMethod} from '../technical-knowledge.js';
import {buildBoardSearch} from '../navigation.js';
import {readTechnicalRecords} from '../library/workspace.mjs';
import {isRendererAsset} from '../desktop/renderer-assets.mjs';
import {openRecords} from '../desktop/records.mjs';
const hash='a'.repeat(64),other='b'.repeat(64);
const pin={id:'p1',ref:'R1',pin:'1',x:10,y:20,net:3},board={pins:[pin],parts:[{ref:'R1',pins:[pin]}],nets:new Map([[3,'NET3']])};
const ev={status:'documented',evidence:['Synthetic fixture']};
const method={id:'m1',version:1,title:'Test startup',kind:'start',partNumber:'SYNTH123',steps:[{id:'s1',instruction:'Test',target:{kind:'pad',id:'p1'},onIncorrect:'end',...ev},{id:'s2',instruction:'Next',...ev}]};
const data={...emptyTechnical(hash),methods:[method],corrections:[{id:'a',version:1,target:{kind:'component',id:'R1'},name:'R100',...ev},{id:'b',version:1,target:{kind:'pad',id:'p1'},number:'4',...ev},{id:'c',version:1,target:{kind:'net',id:'3'},name:'SUPPLY',...ev}]};
test('technical overlays bind exact SHA and immutable decoded component, NET and pad identity',()=>{
 const before=structuredClone(board);const d=validateTechnical(data,hash,board);const index=correctionIndex(d);
 assert.deepEqual(board,before);assert.equal(index.components.R1,'R100');assert.equal(index.pads.p1,'4');assert.equal(index.nets[3],'SUPPLY');assert.equal(correctionIndex(d,false).pads.p1,undefined);
 const search=buildBoardSearch(board,{components:index.components,pads:index.pads,netsById:index.nets});
 for(const term of ['R1.1','R100.4'])assert.equal(search.exactMatches(term)[0].item,pin);
 assert.equal(search.exactMatches('SUPPLY')[0].item,3);assert.equal(search.exactMatches('NET3')[0].item,3);
 assert.throws(()=>validateTechnical(d,other,board),/SHA/);
 assert.throws(()=>validateTechnical({...d,corrections:[{...d.corrections[0],target:{kind:'pad',id:'missing'}}]},hash,board),/Alvo/);
});
test('automatic import never replaces local versions, explicit approved updates and tombstones',()=>{
 const newer=structuredClone(data);newer.methods[0].version=2;newer.methods[0].title='New';
 let merged=mergeTechnical(data,newer,hash,board);assert.equal(merged.data.methods[0].title,method.title);assert.equal(merged.conflicts.length,1);
 merged=mergeTechnical(data,newer,hash,board,{replace:true});assert.equal(merged.data.methods[0].title,'New');
 const removed={...data,methods:[],removed:[{section:'methods',id:'m1',version:1}]};assert.equal(mergeTechnical(removed,data,hash,board).data.methods.length,0);
});
test('priority and conditional branches, reuse strips target and downgrades validation',()=>{
 assert.equal(nextStep(method,'s1','correct'),'s2');assert.equal(nextStep(method,'s1','incorrect'),null);
 assert.throws(()=>validateTechnical({...data,methods:[{...method,steps:[method.steps[0],{...method.steps[1],onCorrect:'s1'}]}]},hash,board),/posterior/);
 assert.equal(compatibleMethods([data],'synth123').length,1);assert.equal(compatibleMethods([data],'synth').length,0);
 const copy=adaptMethod(method,'m2');assert.equal(copy.steps[0].target,undefined);assert.equal(copy.steps[0].status,'inferred');assert.equal(method.steps[0].target.id,'p1');
});
test('manual consumption stage distinguishes references from observed and rejects unsupported reference',()=>{
 const stage={label:'Standby',condition:'Synthetic',mode:'stable',kind:'observed',mA:10,status:'inferred',evidence:[]};
 const profile={id:'p',version:1,title:'Manual',stages:[stage]};
 assert.equal(validateTechnical({...data,profiles:[profile]},hash,board).profiles[0].stages[0].mA,10);
 assert.throws(()=>validateTechnical({...data,profiles:[{...profile,stages:[{...stage,kind:'reference'}]}]},hash,board),/consumo/);
});
test('adjacent JSON recognition and Windows backup types remain SHA gated',async t=>{
 const dir=await realpath(await mkdtemp(join(tmpdir(),'upstation-v515-')));t.after(()=>rm(dir,{recursive:true,force:true}));
 await writeFile(join(dir,'Correcoes_BoardView.json'),JSON.stringify(data));await writeFile(join(dir,'Metodos_Diagnostico.json'),JSON.stringify({...data,board:{sha256:other}}));
 const warnings=[];const docs=await readTechnicalRecords(dir,hash,warnings);assert.equal(docs.length,1);assert.equal(warnings.length,1);
 const records=openRecords(dir);await records.write(hash,'technical',JSON.stringify({board:{sha256:hash},data}));assert.deepEqual((await records.read(hash,'technical')).data,data);
 assert.equal(isRendererAsset('technical-knowledge.js'),true);assert.equal(isRendererAsset('technical-ui.js'),true);
});

test('adjacent JSON reader rejects a redirected folder even when its records have the correct SHA',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'upstation-v515-redirect-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const original=join(root,'original'),redirected=join(root,'redirected');
 await mkdir(original);
 await writeFile(join(original,'Correcoes_BoardView.json'),JSON.stringify(data));
 // Junctions work without symlink privileges on Windows; POSIX uses a symlink.
 await symlink(original,redirected,process.platform==='win32'?'junction':'dir');
 await assert.rejects(readTechnicalRecords(redirected,hash),/Pasta redirecionada/);
 assert.equal((await readTechnicalRecords(original,hash)).length,1);
});
