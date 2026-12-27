import test from 'node:test';
import assert from 'node:assert/strict';
import {pointRole,pointTone,boardColors,logicalConnections,showLogical,groundDisplayName} from '../visualization.js';
const p27={id:'p27',ref:'UE1',pin:'27',net:12,x:20,y:30,side:'TOP'};
const p28={id:'p28',ref:'UE1',pin:'28',net:13,x:23,y:30,side:'TOP'};
const rf5={id:'p90',ref:'RF5',pin:'2',net:12,x:40,y:20,side:'TOP'};
const jfan={id:'p91',ref:'JFAN1',pin:'3',net:12,x:50,y:50,side:'BOTTOM'};
test('selection highlights only selected pad and matching net, not all pads on component',()=>{
 const s={selected:p27,net:12,part:'UE1'};
 assert.equal(pointRole(p27,s),'selected');
 assert.equal(pointRole(p28,s),'neutral');
 assert.equal(pointRole(rf5,s),'net');
 assert.equal(pointTone(p28,s,{measured:true,pending:true}).color,boardColors.neutral);
 assert.notEqual(pointTone(p27,s).color,pointTone(rf5,s).color);
});
test('component search and no-net pad selection do not impersonate electrical connectivity',()=>{
 assert.equal(pointRole(p28,{selected:null,net:null,part:'UE1'}),'normal');
 assert.equal(pointTone(p28,{selected:null,net:null,part:'UE1'}).color,boardColors.normal);
 const isolated={...p27,net:0};
 assert.equal(pointRole(isolated,{selected:isolated,net:null,part:'UE1'}),'selected');
 assert.equal(pointRole(p28,{selected:isolated,net:null,part:'UE1'}),'neutral');
});
test('logical links are only confirmed net members and respect hidden faces',()=>{
 const pads=[p27,p28,rf5,jfan];
 assert.deepEqual(logicalConnections(pads,{net:12,selected:p27,visible:p=>p.side==='TOP'}).links,[{from:p27,to:rf5}]);
 assert.deepEqual(logicalConnections(pads,{net:12,selected:p27}).links.map(l=>l.to),[rf5,jfan]);
 assert.equal(logicalConnections(pads,{net:0,selected:p27}).links.length,0);
 assert.equal(logicalConnections(pads,{net:12,selected:p27,mode:'netweb'}).omitted,0);
 assert.equal(showLogical('auto',0,12),true);
 assert.equal(showLogical('auto',10,12),false);
 assert.equal(showLogical('always',10,12),true);
 assert.equal(showLogical('off',0,12),false);
});

test('Netweb and Constellation draw every visible NET member beyond the former limits',()=>{
 const pads=Array.from({length:1025},(_,i)=>({id:'large'+i,net:12,x:i,y:i%13,side:'TOP'}));
 const other={id:'unrelated',net:13,x:12,y:2,side:'TOP'},hidden={id:'hidden',net:12,x:0,y:200,side:'BOTTOM'};
 const members=[...pads,other,hidden],visible=p=>p.side==='TOP';
 for(const mode of ['netweb','constellation','auto']){
  const {links,count,omitted}=logicalConnections(members,{net:12,selected:pads[500],visible,mode});
  assert.equal(count,1025);assert.equal(links.length,1024);assert.equal(omitted,0);
  assert.equal(new Set(links.flatMap(l=>[l.from.id,l.to.id])).size,1025);
  assert.ok(links.every(l=>l.from.net===12&&l.to.net===12&&visible(l.from)&&visible(l.to)));
  if(mode==='netweb')assert.ok(links.every(l=>l.from===pads[500]));
 }
 assert.equal(showLogical('netweb',123,12),true);
 assert.equal(showLogical('constellation',123,12),true);
 assert.equal(showLogical('off',0,12),false);
});
test('presentation palette is optional and preserves electrical selection roles',()=>{
 const colors={...boardColors,net:'#123456'};
 assert.equal(pointTone(rf5,{net:12},{colors}).color,'#123456');
 assert.equal(pointRole(rf5,{net:12}),'net');
 assert.notEqual(boardColors.net,colors.net);
});

test('copper controls reach full opacity without changing highlight role or native width',async()=>{
 const {traceOpacity,visualTraceWidth}=await import('../visualization.js');
 assert.equal(traceOpacity(1),1);
 assert.equal(traceOpacity(1,true,.24),.24);
 assert.equal(traceOpacity(1,true,1),1);
 assert.equal(traceOpacity(0),0);
 assert.equal(visualTraceWidth(2,3,false,.5),6);
 assert.equal(visualTraceWidth(2,3,true,1),6);
 assert.ok(visualTraceWidth(2,3,false,1)>6);
});

test('related nets navigate only actual distinct pad memberships; designators are candidates',async()=>{
 const {relatedNetCandidates}=await import('../visualization.js');
 const pin=(id,net)=>({id,net});
 assert.deepEqual(relatedNetCandidates([
  {ref:'R17',pins:[pin('p1',1),pin('p2',2)]},
  {ref:'R18',pins:[pin('p3',1),pin('p4',1)]},
  {ref:'C19',pins:[pin('p5',1),pin('p6',3)]},
  {ref:'R20',pins:[pin('p7',1),pin('p8',0)]}
 ],1),[{ref:'R17',net:2,pointId:'p2'}]);
});


test('ground labels suppress logical lines in every mode without merging distinct NETs',()=>{
 for(const label of ['GND','gnd','AGND','DGND','PGND','GND_1','GROUND','VSS','VSS_A','CHASSISGND']){
  assert.ok(groundDisplayName(label),label);
  for(const mode of ['netweb','constellation','auto','always','off'])assert.equal(showLogical(mode,0,12,label),false,label+' '+mode);
 }
 for(const label of ['GND_SENSE_EN','GNDLESS','VCC','VSSENSE','NET12','']) {
  assert.equal(groundDisplayName(label),false,label);
  assert.equal(showLogical('constellation',0,12,label),true);
 }
 assert.equal(pointRole(p27,{net:12}),'net');
 assert.equal(pointRole(p28,{net:12}),'neutral');
});

 test('NC labels highlight pads without logical lines in all modes',()=>{
 for(const label of ['NC','nc',' N/C ','N.C.','N.C','NO_CONNECT','NO CONNECT','NOT_CONNECTED','NO-CONNECTED']){
  for(const mode of ['netweb','constellation','auto','always','off'])assert.equal(showLogical(mode,0,12,label),false,label+' '+mode);
 }
 for(const label of ['NC_ENABLE','SYNC','NC1','NC_RESET','VCC'])assert.equal(showLogical('always',0,12,label),true,label);
 assert.equal(pointRole(p27,{net:12}),'net');
 assert.equal(pointRole(p28,{net:12}),'neutral');
});
