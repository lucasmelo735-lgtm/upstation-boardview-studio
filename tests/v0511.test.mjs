import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeResistor,calculateResistors,parseNumber,formatResistance} from '../resistors.js';
import {faceMirror,defaultBottomMirror,nextFace,worldToScreen,screenToWorld,padHitScore,pdfWheelFactor} from '../navigation.js';
import {candidateTitleKey,projectCandidateGroups,matchCandidateGroup,documentFilter} from '../library/candidate-catalog.mjs';
test('resistor calculator decodes SMD EIA-96, 3/4 digit, decimal and jumper; rejects invalid values',()=>{
 for(const [code,value] of [['75B',5900],['1004',1000000],['4R7',4.7],['R005',.005],['01A',100],['01Y',1],['01G',1e8],['000',0],['472',4700]])assert.equal(decodeResistor(code).ohms,value,code);
 for(const code of ['00B','97B','abcd','0xFF',''])assert.equal(decodeResistor(code),null,code);
 assert.ok(Number.isNaN(parseNumber('0xFF')));
 assert.equal(formatResistance(1000000),'1 MΩ');
 assert.ok(Math.abs(calculateResistors('divider','5','7,5','1')-5/8.5)<1e-12);
 assert.equal(calculateResistors('feedback','0,8','4','1'),4);
 for(const [r1,r2] of [['1','0'],['-1','1'],['','1'],['1','Infinity']])assert.equal(calculateResistors('divider',5,r1,r2),null);
});
test('face mirror is reversible and per-face, split formats opt in; true pad hits beat halos',()=>{
 assert.equal(defaultBottomMirror({aligned:true}),true);assert.equal(defaultBottomMirror({aligned:true,split:{}}),false);
 for(const base of [-1,1]){assert.equal(faceMirror(base,'TOP',true),base);assert.equal(faceMirror(base,'BOTTOM',true),-base);assert.equal(faceMirror(base,'BOTTOM',false),base);}
 assert.equal(nextFace(nextFace('TOP')),'TOP');
 const p={x:12,y:7},camera={cx:5,cy:6,zoom:3,angle:90,mirror:-1,W:800,H:600};
 const pos=worldToScreen(p,camera),back=screenToWorld(pos.x,pos.y,camera);
 assert.ok(Math.hypot(p.x-back.x,p.y-back.y)<1e-9);
 assert.equal(padHitScore(0,0,0,4,2,false).exact,true);assert.equal(padHitScore(5,0,0,4,2,false).exact,false);assert.equal(padHitScore(20,0,0,4,2,false),null);
});
test('PDF wheel zoom normalizes device units and clamps bursts',()=>{
 assert.equal(pdfWheelFactor(3,1),pdfWheelFactor(48,0));
 assert.equal(pdfWheelFactor(-5000),pdfWheelFactor(-160));
 assert.ok(pdfWheelFactor(-100)>1&&pdfWheelFactor(-100)<1.2);
 assert.ok(pdfWheelFactor(100)<1&&pdfWheelFactor(100)>.8);
});
test('title grouping is local and never asserts electrical identity, retains old key for singleton',()=>{
 const row=(title,sha,folder,kind)=>({path:folder+'/'+title,name:title,category:'Notebook',manufacturer:'Dell',family:'Inspiron 15',kind,sha256:sha.repeat(64),candidate:{folder,code:'',titles:[title],revisions:['1.0']}});
 const pdf=row('Inspiron 3521 esquema rev 1.0.pdf','a','/a','schematic'),bv=row('Inspiron 3521 boardview rev 2.0.bdv.bdv','b','/a','boardview'),other=row('Inspiron 3521 esquema.pdf','c','/b','schematic');
 assert.equal(candidateTitleKey(pdf.name),candidateTitleKey(bv.name));
 const groups=projectCandidateGroups([pdf,bv,other]);assert.equal(groups.length,2);
 const group=groups.find(g=>g.documents.length===2);assert.ok(group.candidateGroup);assert.ok(group.documents.every(d=>!d.identityStatus));assert.ok(documentFilter(group,'both'));
 assert.equal(groups.find(g=>g.documents.length===1).key,JSON.stringify(['candidate',JSON.stringify(['title','notebook',other.sha256])]));
 assert.equal(matchCandidateGroup(group,'inspiron 3521',[],{manufacturer:'Dell',revision:'1.0'}),true);
 assert.equal(matchCandidateGroup(group,'inspiron 3521',[],{manufacturer:'HP'}),false);
});
