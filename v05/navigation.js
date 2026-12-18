// Camera and viewport index in native board coordinates. No electrical inference.
export function worldToScreen(p,camera){
 const {cx,cy,zoom,angle,mirror,W,H}=camera;
 const x=(p.x-cx)*mirror,y=-(p.y-cy),a=angle*Math.PI/180;
 return {x:W/2+zoom*(Math.cos(a)*x-Math.sin(a)*y),y:H/2+zoom*(Math.sin(a)*x+Math.cos(a)*y)};
}
export function screenToWorld(x,y,camera){
 const {cx,cy,zoom,angle,mirror,W,H}=camera;
 const a=angle*Math.PI/180,dx=(x-W/2)/zoom,dy=(y-H/2)/zoom;
 return {x:cx+(Math.cos(a)*dx+Math.sin(a)*dy)*mirror,y:cy-(-Math.sin(a)*dx+Math.cos(a)*dy)};
}
export function fitScale(bounds,W,H,angle=0,margin=.92){
 const w=Math.max(bounds.maxX-bounds.minX,1e-12),h=Math.max(bounds.maxY-bounds.minY,1e-12);
 const a=angle*Math.PI/180,cos=Math.abs(Math.cos(a)),sin=Math.abs(Math.sin(a));
 return Math.max(Number.MIN_VALUE,Math.min(Math.max(1,W)/(w*cos+h*sin),Math.max(1,H)/(w*sin+h*cos))*margin);
}
export function anchoredZoom(camera,factor,x,y,min,max){
 const before=screenToWorld(x,y,camera),zoom=Math.min(max,Math.max(min,camera.zoom*factor));
 const after=screenToWorld(x,y,{...camera,zoom});
 return {zoom,cx:camera.cx+before.x-after.x,cy:camera.cy+before.y-after.y};
}
export function screenBounds(camera,padding=0){
 const p=[screenToWorld(-padding,-padding,camera),screenToWorld(camera.W+padding,-padding,camera),screenToWorld(-padding,camera.H+padding,camera),screenToWorld(camera.W+padding,camera.H+padding,camera)];
 return {minX:Math.min(...p.map(p=>p.x)),maxX:Math.max(...p.map(p=>p.x)),minY:Math.min(...p.map(p=>p.y)),maxY:Math.max(...p.map(p=>p.y))};
}
export const pointBounds=p=>{const r=Math.hypot(p.w||0,p.h||p.w||0)/2;return {minX:p.x-r,maxX:p.x+r,minY:p.y-r,maxY:p.y+r};};
export const lineBounds=p=>{const r=(p.width||0)/2;return {minX:Math.min(p.x,p.x2)-r,maxX:Math.max(p.x,p.x2)+r,minY:Math.min(p.y,p.y2)-r,maxY:Math.max(p.y,p.y2)+r};};
const intersects=(a,b)=>a.minX<=b.maxX&&a.maxX>=b.minX&&a.minY<=b.maxY&&a.maxY>=b.minY;
// Fixed grid with long/outside geometry handled conservatively; avoids scanning all primitives
// at high magnification. Large spans stored once, not replicated into hundreds of cells.
export function buildSpatialIndex(items,bounds,getBounds=pointBounds){
 const n=Math.max(8,Math.min(64,Math.ceil(Math.sqrt(items.length/20))));
 const sx=Math.max((bounds.maxX-bounds.minX)/n,1e-12),sy=Math.max((bounds.maxY-bounds.minY)/n,1e-12);
 const cells=new Map(),wide=[],boxes=items.map(getBounds);
 const ranges=b=>[Math.max(0,Math.floor((b.minX-bounds.minX)/sx)),Math.min(n-1,Math.floor((b.maxX-bounds.minX)/sx)),Math.max(0,Math.floor((b.minY-bounds.minY)/sy)),Math.min(n-1,Math.floor((b.maxY-bounds.minY)/sy))];
 for(let i=0;i<boxes.length;i++){
  const b=boxes[i],[x0,x1,y0,y1]=ranges(b);
  if(!intersects(b,bounds)||x0>x1||y0>y1||b.minX<bounds.minX||b.maxX>bounds.maxX||b.minY<bounds.minY||b.maxY>bounds.maxY||(x1-x0+1)*(y1-y0+1)>64){wide.push(i);continue;}
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const key=y*n+x;let list=cells.get(key);if(!list)cells.set(key,list=[]);list.push(i);}
 }
 function query(box){
  if(box.minX<=bounds.minX&&box.maxX>=bounds.maxX&&box.minY<=bounds.minY&&box.maxY>=bounds.maxY)return items;
  const [x0,x1,y0,y1]=ranges(box),seen=new Set(wide),result=[];
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)for(const i of cells.get(y*n+x)||[])seen.add(i);
  for(const i of seen)if(intersects(box,boxes[i]))result.push(items[i]);
  return result;
 }
 return {query};
}
