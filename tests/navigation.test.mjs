import test from 'node:test';
import assert from 'node:assert/strict';
import {worldToScreen,screenToWorld,anchoredZoom,fitScale,screenBounds,buildSpatialIndex,lineBounds} from '../navigation.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7, a+' != '+b);
test('camera roundtrip and cursor-anchored zoom survive every orientation',()=>{
 for(const angle of [0,90,180,270])for(const mirror of [-1,1]){
  const camera={cx:52000,cy:53000,zoom:.13,angle,mirror,W:900,H:600};
  const world={x:51859.5,y:54269},screen=worldToScreen(world,camera),back=screenToWorld(screen.x,screen.y,camera);
  near(back.x,world.x);near(back.y,world.y);
  const next=anchoredZoom(camera,3,screen.x,screen.y,.001,100),after=worldToScreen(world,{...camera,...next});
  near(after.x,screen.x);near(after.y,screen.y);
  const bounds=screenBounds(camera,30);assert.ok(bounds.minX<bounds.maxX&&bounds.minY<bounds.maxY);
 }
});
test('fit and zoom limits scale with native units, not hard-coded mils',()=>{
 const a=fitScale({minX:0,maxX:100,minY:0,maxY:200},800,500);
 const b=fitScale({minX:0,maxX:100000000,minY:0,maxY:200000000},800,500);
 near(a,b*1000000);
 const c={cx:0,cy:0,zoom:b,angle:0,mirror:1,W:800,H:500};assert.equal(anchoredZoom(c,1e10,400,250,b*.1,b*100).zoom,b*100);
});
test('spatial index returns crossing segments, long and outside objects and no duplicates',()=>{
 const lines=[{x:1,y:1,x2:98,y2:98},{x:50,y:49,x2:51,y2:50},{x:1,y:1,x2:2,y2:2},{x:-5,y:40,x2:5,y2:40}];
 const idx=buildSpatialIndex(lines,{minX:0,maxX:100,minY:0,maxY:100},lineBounds);
 const ans=idx.query({minX:48,maxX:52,minY:48,maxY:52});
 assert.deepEqual(new Set(ans),new Set(lines.slice(0,2)));assert.equal(ans.length,2);
 assert.ok(idx.query({minX:-6,maxX:-1,minY:39,maxY:41}).includes(lines[3]));
});
