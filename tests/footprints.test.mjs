import test from 'node:test';
import assert from 'node:assert/strict';
import {componentGeometry,explicitFirstPin,polygonContains} from '../footprints.js';
import {parseBoard} from '../formats.js';
import {syntheticBoard,syntheticPackageBoard} from './fixtures.mjs';
const pad=(x,y,pin,w=12,h=6,angle=0)=>({x,y,pin:String(pin),w,h,angle});
test('use exact closed outline or declared bounds before estimating',()=>{
 const lines=[{x:0,y:0,x2:50,y2:0},{x:50,y:0,x2:50,y2:20},{x:50,y:20,x2:0,y2:20},{x:0,y:20,x2:0,y2:0}];
 const p={pins:[pad(10,10,1),pad(40,10,2)],bodySegments:lines,bodyBounds:{minX:-10,minY:-10,maxX:60,maxY:30}};
 let g=componentGeometry(p);assert.equal(g.source,'file');assert.deepEqual(g.lines,lines);assert.equal(g.polygon.length,4);assert.ok(polygonContains(g.polygon,{x:25,y:10}));
 g=componentGeometry({...p,bodySegments:lines.slice(0,3)});assert.equal(g.source,'file');assert.equal(g.polygon,null);
 g=componentGeometry({...p,bodySegments:[]});assert.equal(g.source,'file-bounds');assert.deepEqual(g.bounds,p.bodyBounds);
});
test('two opposite terminals yield an oriented approximate body without changing pads',()=>{
 const p={pins:[pad(0,0,1,10,8,45),pad(40,40,2,10,8,45)]};
 const before=JSON.stringify(p),g=componentGeometry(p);
 assert.equal(g.source,'estimated');assert.equal(g.polygon.length,4);
 assert.ok(polygonContains(g.polygon,{x:20,y:20}));assert.ok(!polygonContains(g.polygon,{x:0,y:0}));
 assert.ok(Math.abs((g.polygon[1].y-g.polygon[0].y)-(g.polygon[1].x-g.polygon[0].x))<1e-6);
 assert.equal(JSON.stringify(p),before);assert.equal(componentGeometry({pins:[p.pins[0]]}),null);
});
test('QFP-style perimeter pad placement produces a central body with exposed leads',()=>{
 const b=parseBoard(syntheticPackageBoard,'package.bdv'),p=b.parts.find(p=>p.ref==='U6'),g=componentGeometry(p);
 assert.equal(g.source,'estimated');assert.ok(polygonContains(g.polygon,{x:500,y:500}));assert.ok(p.pins.every(p=>!polygonContains(g.polygon,p)));
 assert.equal(explicitFirstPin(p).pin,'1');assert.equal(explicitFirstPin({...p,pins:p.pins.map(p=>({...p,pinNumberKnown:false}))}),null);
 assert.ok(p.pins.every(p=>p.pinNumberKnown));
});
test('center/array pads remain represented on body, unknown numbering never marks first pad',()=>{
 const p={pins:[]};for(const x of [0,20,40])for(const y of [0,20,40])p.pins.push(pad(x,y,p.pins.length+1,5,5));
 const g=componentGeometry(p);assert.ok(polygonContains(g.polygon,{x:20,y:20}));
 assert.equal(explicitFirstPin({pins:[{...p.pins[0],pinNumberKnown:false},...p.pins.slice(1)]}),null);
 assert.equal(explicitFirstPin({pins:[{...p.pins[0],pin:'A1'},...p.pins.slice(1)]}).pin,'A1');
 const bdv=parseBoard(syntheticBoard,'test.bdv');assert.equal(componentGeometry(bdv.parts[0]).source,'estimated');
});

test('estimated three-pad opposing rows keep pads exposed and preserve the drawing axis',()=>{
 const pins=[{x:0,y:0,w:.3,h:.3},{x:2,y:0,w:.3,h:.3},{x:1,y:1.4,w:.3,h:.3}];
 const g=componentGeometry({pins});
 assert.equal(g.source,'estimated');
 assert.ok(g.polygon.every(p=>p.y>0&&p.y<1.4));
 assert.ok(Math.abs(g.polygon[0].y-g.polygon[1].y)<1e-9);
});
