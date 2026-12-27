import test from 'node:test';
import assert from 'node:assert/strict';
import {componentColorKind,componentBodyColor,componentBodyColors,measurementOverlayRows} from '../visualization.js';

test('v0.5.13 body colors are restricted to recognized reference conventions',()=>{
 for(const [ref,kind] of [['C304','capacitor'],['PC4202','capacitor'],['PR4418','resistor'],['R1807','resistor'],['PL7502','inductor'],['IC3501','ic'],['PU4201','ic'],['PQ4407','transistor'],['PD4203','diode'],['PF1','fuse']]){
  assert.equal(componentColorKind(ref),kind);
  assert.equal(componentBodyColor(ref,'#151a1e',true),componentBodyColors[kind]);
  assert.equal(componentBodyColor(ref,'#151a1e',false),'#151a1e');
 }
 for(const ref of ['N6502','RN1806','NET12','PCIE-1','',null])assert.equal(componentBodyColor(ref,'#151a1e',true),'#151a1e');
});

test('v0.5.13 overlays keep measured and reference values separate and select latest per condition',()=>{
 const rows=[
  {pointId:'R1.1',type:'Tensão',kind:'observed',condition:'Standby',value:2},
  {pointId:'R1.1',type:'Tensão',kind:'reference',condition:'Standby',value:3.3},
  {pointId:'R1.1',type:'Resistência',kind:'observed',condition:'Desligado',value:10},
  {pointId:'R1.1',type:'Tensão',kind:'observed',condition:'Standby',value:3},
 ];
 assert.deepEqual(measurementOverlayRows(rows,'Tensão','all').map(m=>m.value),[3,3.3]);
 assert.deepEqual(measurementOverlayRows(rows,'Tensão','reference').map(m=>m.value),[3.3]);
 assert.deepEqual(measurementOverlayRows(rows,'Resistência','observed').map(m=>m.value),[10]);
});

import {mkdtemp,mkdir,writeFile,readFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {openLibrary} from '../desktop/library.mjs';
import {syntheticBoard,syntheticPdf} from './fixtures.mjs';
test('v0.5.13 selected candidate pair returns verified manifest-backed destination and retains alternatives/origins',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'upstation-v0513-')));
 const folder=join(root,'Notebook','Acer','Nitro','LA-K181P'),candidate=join(folder,'Candidatos');
 await mkdir(candidate,{recursive:true});const pdf=syntheticPdf(),alt=syntheticPdf('R2 VCC GND');
 const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
 const files=[['board.bdv',syntheticBoard,'boardview'],['schematic.pdf',pdf,'esquema'],['alternative.pdf',alt,'esquema']];
 for(const [name,bytes] of files)await writeFile(join(candidate,name),bytes);
 await writeFile(join(folder,'Documentos_Candidatos.json'),JSON.stringify({schemaVersion:1,category:'Notebook',groupKey:'LAK181P',displayCode:'LA-K181P',manufacturerFolder:'Acer',modelFolder:'Nitro',candidateDocuments:files.map(([name,bytes,kind])=>({path:'Candidatos/'+name,sizeBytes:bytes.length,sha256:hash(bytes),originalName:name,kinds:[kind],revisions:['1.0']}))}));
 let roots=[{id:'fixture',path:root,type:'personal'}];
 const api=openLibrary(join(root,'catalog.sqlite'),{getSources:()=>structuredClone(roots),saveSources:async r=>{roots=r;},loadPdf:async()=>({numPages:1,getPage:async()=>({getTextContent:async()=>({items:[{str:'fixture'}]}),cleanup(){}}),destroy:async()=>{}})});
 t.after(async()=>{api.close();await rm(root,{recursive:true,force:true});});
 await api.scan();
 const group=api.searchPlates('LA-K181P').groups[0];
 const selected=group.documents.filter(d=>[hash(syntheticBoard),hash(pdf)].includes(d.sha256)).map(({id,sha256})=>({id,sha256}));
 assert.equal(selected.length,2);
 const inspected=await api.inspectCatalogBatch(selected);
 const identity={layout:3,status:'confirmed',category:'Notebook',manufacturer:'Acer',family:'Nitro',boardCode:'LA-K181P',revision:'1.0',evidence:['fixture manual']};
 const plan=await api.planBatch(inspected.entries,identity,root);
 const result=await api.copyBatch(inspected.entries,identity,root,plan);
 assert.equal(result.verifiedDestination.folder,folder);
 assert.deepEqual(result.verifiedDestination.documents.map(d=>d.sha256).sort(),[hash(syntheticBoard),hash(pdf)].sort());
 assert.deepEqual(await readFile(join(folder,'Boardview.bdv')),syntheticBoard);
 assert.deepEqual(await readFile(join(folder,'Esquema.pdf')),pdf);
 assert.deepEqual(await readFile(join(candidate,'alternative.pdf')),alt);
 assert.deepEqual(await readFile(join(candidate,'board.bdv')),syntheticBoard);
 assert.equal(api.searchPlates('LA-K181P').total,1);
});

test('v0.5.14 graphical navigation preserves candidate/confirmed exact documents and returns original plate keys',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'upstation-v0514-')));
 let api;
 t.after(async()=>{try{api?.close();}finally{await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}});
 const bytes=syntheticPdf(),hash=createHash('sha256').update(bytes).digest('hex');
 for(const [manufacturer,model,code] of [['Sony','PS5 FAT','EDM-010'],['PlayStation','PlayStation 5 Fat','EDM-020']]){
  const folder=join(root,'Videogame',manufacturer,model,code);await mkdir(folder,{recursive:true});await writeFile(join(folder,'Esquema.pdf'),bytes);
  await writeFile(join(folder,'Documentos_Candidatos.json'),JSON.stringify({schemaVersion:1,category:'Videogame',groupKey:code.replace('-',''),displayCode:code,manufacturerFolder:manufacturer,modelFolder:model,candidateDocuments:[{path:'Esquema.pdf',sizeBytes:bytes.length,sha256:hash,originalName:code+'.pdf',kinds:['esquema'],revisions:['A']}]}));
 }
 api=openLibrary(join(root,'catalog.sqlite'),{getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf:async()=>({numPages:1,getPage:async()=>({getTextContent:async()=>({items:[{str:'fixture'}]}),cleanup(){}}),destroy:async()=>{}})});
 await api.scan();
 const all=api.searchPlates('').groups;
 assert.equal(all.length,2);
 const result=api.searchPlates('',0,null,['Videogame','Sony','PlayStation 5 Fat'],'all',{},true);
 assert.deepEqual(result.groups.map(g=>g.key).sort(),all.map(g=>g.key).sort());
 assert.deepEqual(api.browsePlateFolders(['Videogame','Sony'],0,'','all',true).folders,[{name:'PlayStation 5 Fat',count:2}]);
 assert.equal(api.searchPlates('',0,null,['Videogame','Sony','PlayStation 5 Fat'],'boardview',{},true).total,0);
 assert.ok(result.groups.every(g=>g.documents.every(d=>d.sha256===hash&&d.identityStatus!=='confirmed')));
});
