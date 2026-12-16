import test from 'node:test';
import assert from 'node:assert/strict';
import {pointRole,pointTone,boardColors,logicalConnections,showLogical} from '../visualization.js';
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
 assert.equal(pointRole(p28,{selected:null,net:null,part:'UE1'}),'component');
 const isolated={...p27,net:0};
 assert.equal(pointRole(isolated,{selected:isolated,net:null,part:'UE1'}),'selected');
 assert.equal(pointRole(p28,{selected:isolated,net:null,part:'UE1'}),'neutral');
});
test('logical links are only confirmed net members and respect hidden faces',()=>{
 const pads=[p27,p28,rf5,jfan];
 assert.deepEqual(logicalConnections(pads,{net:12,selected:p27,visible:p=>p.side==='TOP'}).links,[{from:p27,to:rf5}]);
 assert.deepEqual(logicalConnections(pads,{net:12,selected:p27}).links.map(l=>l.to),[rf5,jfan]);
 assert.equal(logicalConnections(pads,{net:0,selected:p27}).links.length,0);
 assert.equal(logicalConnections(pads,{net:12,selected:p27,limit:1}).omitted,1);
 assert.equal(showLogical('auto',0,12),true);
 assert.equal(showLogical('auto',10,12),false);
 assert.equal(showLogical('always',10,12),true);
 assert.equal(showLogical('off',0,12),false);
});
