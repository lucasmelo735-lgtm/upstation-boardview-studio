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

// Search only extracted identifiers and explicit aliases. Keep a reusable
// normalized index, rank exact matches first, and allocate at most a page of rows.
export function buildBoardSearch(board,aliases={}){
 const rows=[],exact=new Map();
 const lower=v=>String(v??'').toLowerCase();
 const add=(kind,item,name,alias='')=>{
  const raw=lower(name),other=lower(alias),row={kind,item,name,alias,raw,other,hay:raw+' '+other};
  rows.push(row);
  for(const key of new Set([raw,other].filter(Boolean))){let values=exact.get(key);if(!values)exact.set(key,values=[]);values.push(row);}
 };
 for(const [id,name] of board.nets)add('net',id,name,aliases.netsById?.[String(id)]||aliases.nets?.[name]);
 for(const part of board.parts)add('component',part,part.ref,aliases.components?.[part.ref]);
 const pins=[];
 let pinReady=false;
 function preparePins(){if(pinReady)return;pinReady=true;for(const pin of board.pins){const key=lower(pin.ref+'.'+pin.pin),alt=lower((aliases.components?.[pin.ref]||pin.ref)+'.'+(aliases.pads?.[String(pin.id)]||pin.pin)),row={kind:'pad',item:pin,name:key,alias:alt===key?'':alt,raw:key,other:alt===key?'':alt,hay:key+' '+alt};pins.push(row);for(const k of new Set([key,alt])){let values=exact.get(k);if(!values)exact.set(k,values=[]);values.push(row);}}}
 function exactMatches(term){const q=lower(term).trim();if(q.includes('.'))preparePins();return exact.get(q)||[];}
 function search(term,offset=0,limit=100){
  const q=lower(term).trim();if(!q)return {total:0,rows:[]};
  if(q.includes('.'))preparePins();
  const groups=[[],[],[]],counts=[0,0,0],budget=offset+limit;
  const visit=row=>{const rank=row.raw===q||row.other===q?0:row.raw.startsWith(q)||row.other.startsWith(q)?1:row.hay.includes(q)?2:-1;if(rank<0)return;counts[rank]++;if(groups[rank].length<budget)groups[rank].push(row);};
  for(const r of rows)visit(r);if(q.includes('.'))for(const r of pins)visit(r);
  return {total:counts.reduce((a,b)=>a+b,0),rows:groups.flat().slice(offset,offset+limit)};
 }
 return {search,exactMatches};
}

// Fixed-height inspector rows: mount only the visible window with small overscan.
export function pointListWindow(count,scrollTop,viewportHeight,rowHeight=30,overscan=3){
 const start=Math.max(0,Math.min(count,Math.floor(scrollTop/rowHeight)-overscan));
 const end=Math.max(start,Math.min(count,Math.ceil((scrollTop+viewportHeight)/rowHeight)+overscan));
 return {start,end};
}

// Aligned faces use a common coordinate system. Split layouts may already
// store an inverted BOTTOM, so default to native orientation; the user can override.
export function defaultBottomMirror(board){return Boolean(board?.aligned&&!board?.split);}
export function faceMirror(base,side,auto){return (base===-1?-1:1)*(side==='BOTTOM'&&auto?-1:1);}
export function nextFace(side){return side==='BOTTOM'?'TOP':side==='TOP'?'BOTTOM':'TOP';}
export function padHitScore(dx,dy,rotation,hw,hh,ellipse,tolerance=3){
 const a=rotation*Math.PI/180,x=dx*Math.cos(a)+dy*Math.sin(a),y=-dx*Math.sin(a)+dy*Math.cos(a);
 const inside=(w,h)=>ellipse?(x/w)**2+(y/h)**2<=1:Math.abs(x)<=w&&Math.abs(y)<=h;
 if(!inside(hw+tolerance,hh+tolerance))return null;
 // A true hit always wins against the tolerance halo of a neighboring pad.
 return {exact:inside(hw,hh),distance:Math.hypot(dx,dy)};
}
export function pdfWheelFactor(deltaY,deltaMode=0,viewportHeight=800){
 const pixels=Number(deltaY)*(deltaMode===1?16:deltaMode===2?Math.max(1,viewportHeight):1);
 return Number.isFinite(pixels)?Math.exp(-Math.max(-160,Math.min(160,pixels))*.00135):1;
}

// Keep the user's preferred width when the window becomes temporarily smaller.
export function fixedInspectorWidth(preferred,available){
 const max=Math.max(1,Math.floor(available/2)),min=Math.min(260,max);
 return Math.max(min,Math.min(max,Number.isFinite(preferred)&&preferred>0?Math.round(preferred):320));
}
