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

test('board search prioritizes exact references, retains ambiguous aliases and paginates',async()=>{
 const {buildBoardSearch}=await import('../navigation.js');
 const board={nets:new Map([[1,'VCC'],[2,'VCC_AUX']]),parts:Array.from({length:220},(_,i)=>({ref:'R'+(i+1)})),pins:[{ref:'R12',pin:1},{ref:'R12',pin:2}]};
 const index=buildBoardSearch(board,{components:{R2:'VCC',R12:'Power'}});
 assert.equal(index.exactMatches('VCC').length,2);
 assert.equal(index.search('r12').rows[0].item.ref,'R12');
 assert.equal(index.search(' power ').rows[0].item.ref,'R12');
 assert.equal(index.exactMatches('R12.1')[0].item.pin,1);
 const first=index.search('r',0,100),next=index.search('r',100,100);
 assert.equal(first.total,220);assert.equal(first.rows.length,100);assert.equal(next.rows.length,100);
 assert.equal(new Set([...first.rows,...next.rows].map(r=>r.item.ref)).size,200);
});

test('pad inspector limits mounted rows and reaches the last pad',async()=>{
 const {pointListWindow}=await import('../navigation.js');
 assert.deepEqual(pointListWindow(10000,0,360),{start:0,end:15});
 assert.deepEqual(pointListWindow(10000,3000,360),{start:97,end:115});
 assert.deepEqual(pointListWindow(10000,299640,360),{start:9985,end:10000});
 assert.deepEqual(pointListWindow(0,0,360),{start:0,end:0});
 assert.deepEqual(pointListWindow(3,0,360),{start:0,end:3});
});
