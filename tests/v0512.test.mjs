import test from 'node:test';
import assert from 'node:assert/strict';
import {firstPinTriangle,explicitFirstPin} from '../footprints.js';
import {largePadOpacity} from '../visualization.js';
import {routeGroups,stepState,setStepState,importRoutes} from '../route-state.js';
test('orientation triangle uses an actual corner, not a modified footprint',()=>{
 const poly=[{x:0,y:0},{x:20,y:0},{x:20,y:10},{x:0,y:10}];
 assert.deepEqual(firstPinTriangle(poly,{x:19,y:9}),[{x:20,y:10},{x:18.8,y:10},{x:20,y:8.8}]);
 assert.equal(firstPinTriangle(poly,{x:10,y:5}),null);
 assert.equal(explicitFirstPin({pins:[{pin:'1',pinNumberKnown:false},{pin:'2'},{pin:'3'}]}),null);
});
test('large known GND pad only changes visual opacity when inactive',()=>{
 const p={w:8,h:8},g={bounds:{minX:0,minY:0,maxX:16,maxY:16}};
 assert.equal(largePadOpacity(p,g,'normal','GND'),.25);
 assert.equal(largePadOpacity(p,g,'selected','GND'),1);
 assert.equal(largePadOpacity(p,g,'net','GND'),1);
 assert.equal(largePadOpacity(p,g,'normal','VIN'),1);
 assert.deepEqual(p,{w:8,h:8});
});
test('legacy completion is not a verified correct result; groups replace selectively',()=>{
 const prior={instruction:'1',completed:true,routeId:'a',routeTitle:'A'},other={instruction:'2',routeId:'b'};
 assert.equal(stepState(prior),'reviewed');
 assert.equal(setStepState(prior,'incorrect').completed,true);
 assert.equal(setStepState(prior,'pending').completed,false);
 const input=[{instruction:'3',net:'GND'}];
 const keep=importRoutes([prior,other],input,{mode:'separate',active:'a',title:'new',id:'x'});
 assert.equal(routeGroups(keep).length,3);
 const replace=importRoutes([prior,other],input,{mode:'replace',active:'a',title:'new',id:'x'});
 assert.deepEqual(replace[0],other);assert.equal(replace.length,2);
 assert.equal(replace[1].routeTitle,'new');assert.equal(prior.completed,true);
});
