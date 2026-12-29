import {closedOutlineLoops} from './board-surface.js';
// Graphics only. Exact per-part contours/bounds take precedence; fallback is an illustration
// from pad placement, not a manufacturer drawing, pinout inference or copper geometry.
const valid=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y);
const rad=a=>a*Math.PI/180;
const finiteBounds=b=>b&&[b.minX,b.minY,b.maxX,b.maxY].every(Number.isFinite)&&b.maxX>b.minX&&b.maxY>b.minY;
function bounds(points){
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const p of points){minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);}
 return {minX,minY,maxX,maxY};
}
const center=b=>({x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2});
const rectangle=b=>[{x:b.minX,y:b.minY},{x:b.maxX,y:b.minY},{x:b.maxX,y:b.maxY},{x:b.minX,y:b.maxY}];
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s.length?s[Math.floor(s.length/2)]:0;};
function hull(points){
 const sorted=[...points].sort((a,b)=>a.x-b.x||a.y-b.y),cross=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
 const half=ps=>{const h=[];for(const p of ps){while(h.length>=2&&cross(h.at(-2),h.at(-1),p)<=0)h.pop();h.push(p);}return h;};
 return [...half(sorted).slice(0,-1),...half(sorted.reverse()).slice(0,-1)];
}
function basis(a){const c=Math.cos(a),s=Math.sin(a);return {local:p=>({x:p.x*c+p.y*s,y:-p.x*s+p.y*c}),world:p=>({x:p.x*c-p.y*s,y:p.x*s+p.y*c})};}
function padExtent(p,a){
 const d=rad(p.angle||0)-a,c=Math.abs(Math.cos(d)),s=Math.abs(Math.sin(d)),w=Math.max(0,p.w||0),h=Math.max(0,p.h||p.w||0);
 return {x:(w*c+h*s)/2,y:(w*s+h*c)/2};
}
// With three pads, a minimum-area rectangle can use a diagonal lead as the
// body axis. Only accept a strongly symmetric opposing 2+1 arrangement.
function opposedTriple(pins){
 if(pins.length!==3)return null;
 const options=[];
 for(let i=0;i<3;i++){
  const a=pins[(i+1)%3],b=pins[(i+2)%3],c=pins[i],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
  if(!length)continue;
  const mx=c.x-(a.x+b.x)/2,my=c.y-(a.y+b.y)/2,along=Math.abs(mx*dx+my*dy)/length,across=Math.abs(my*dx-mx*dy)/length;
  if(along<=length*.12&&across>=length*.4&&across<=length*2.5)options.push({angle:Math.atan2(dy,dx),error:along/length});
 }
 // Equilateral or ambiguous triangles do not identify an opposing row.
 return options.length===1?options[0]:null;
}
function fitOrientation(pins){
 if(pins.length===2)return Math.atan2(pins[1].y-pins[0].y,pins[1].x-pins[0].x);
 const h=hull(pins),angles=[0];for(let i=0;i<h.length;i++){const a=h[i],b=h[(i+1)%h.length];if(a.x!==b.x||a.y!==b.y){let t=Math.atan2(b.y-a.y,b.x-a.x)%(Math.PI/2);if(t<0)t+=Math.PI/2;if(!angles.some(x=>Math.abs(x-t)<.01))angles.push(t);}}
 // Limit evaluation on irregular high-pin-count components, preserve cardinal orientation in ties.
 let best=0,area=Infinity;
 for(const a of angles.slice(0,40)){const {local}=basis(a),b=bounds(h.map(local)),v=(b.maxX-b.minX)*(b.maxY-b.minY);if(v<area*(1-1e-7)){best=a;area=v;}}
 return best;
}
function closedOutline(segs){
 // Only fill a single closed, ordered contour. Open or disjoint lines remain exact, unfilled.
 if(segs.length<3)return null;
 const points=segs.map(s=>({x:s.x,y:s.y}));
 const b=bounds(points),epsilon=Math.max(1e-9,Math.max(b.maxX-b.minX,b.maxY-b.minY)*1e-7);
 for(let i=0;i<segs.length;i++){const s=segs[i],n=segs[(i+1)%segs.length];if(Math.hypot(s.x2-n.x,s.y2-n.y)>epsilon)return null;}
 return finiteBounds(b)?points:null;
}
export function componentGeometry(part){
 const pins=(part.pins||[]).filter(valid);
 const lines=(part.bodySegments||[]).filter(s=>[s.x,s.y,s.x2,s.y2].every(Number.isFinite));
 if(lines.length){
  const b=bounds(lines.flatMap(s=>[{x:s.x,y:s.y},{x:s.x2,y:s.y2}])),ordered=closedOutline(lines),loops=ordered?[]:closedOutlineLoops(lines),polygon=ordered||(loops.length===1&&loops[0].length===lines.length?loops[0]:null);
  return {source:'file',bounds:b,center:center(b),polygon,lines,outline:null};
 }
 if(finiteBounds(part.bodyBounds)){
  const b=part.bodyBounds;return {source:'file-bounds',bounds:b,center:center(b),polygon:rectangle(b),lines:null,outline:null};
 }
 if(pins.length<2)return null;
 const triple=opposedTriple(pins),angle=triple?.angle??fitOrientation(pins),{local,world}=basis(angle),pts=pins.map(local),b=bounds(pts);
 const dx=b.maxX-b.minX,dy=b.maxY-b.minY;
 if(!(dx>0||dy>0))return null;
 const ex=pins.map(p=>padExtent(p,angle)),px=median(ex.map(e=>e.x)),py=median(ex.map(e=>e.y));
 let outer={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
 for(let i=0;i<pts.length;i++){const p=pts[i],e=ex[i];outer.minX=Math.min(outer.minX,p.x-e.x);outer.maxX=Math.max(outer.maxX,p.x+e.x);outer.minY=Math.min(outer.minY,p.y-e.y);outer.maxY=Math.max(outer.maxY,p.y+e.y);}
 const scale=Math.max(dx,dy),padFallback=scale*.025;
 const mx=Math.max(px*.24,padFallback),my=Math.max(py*.24,padFallback);
 outer={minX:outer.minX-mx,maxX:outer.maxX+mx,minY:outer.minY-my,maxY:outer.maxY+my};
 let body={...outer};
 if(pins.length===2){
  // Body between terminals, with no assumed component type or polarity.
  const halfW=Math.max(dx*.15,dx/2-Math.max(ex[0].x,ex[1].x)*.7);
  const halfH=Math.max(py*.78,Math.min(dx*.14,Math.max(py*1.6,dx*.07)));
  const c=center(b);body={minX:c.x-halfW,maxX:c.x+halfW,minY:c.y-halfH,maxY:c.y+halfH};
 }else if(triple&&dx>0&&dy>0){
  const gap=Math.min(dy*.3,Math.max(dy*.14,py*.8));
  body.minY=b.minY+gap;body.maxY=b.maxY-gap;
 }else if(pins.length>=6&&dx>0&&dy>0){
  // Opposing rows of perimeter pads: leave the leads exposed. Arrays with interior
  // pads retain a body behind the pads rather than inventing a package family.
  const tx=Math.max(dx*.045,1e-9),ty=Math.max(dy*.045,1e-9),near=(p,axis,bound,t)=>Math.abs(p[axis]-bound)<=t;
  const onEdge=p=>near(p,'x',b.minX,tx)||near(p,'x',b.maxX,tx)||near(p,'y',b.minY,ty)||near(p,'y',b.maxY,ty);
  const row=(axis,lo,hi,t)=>pts.filter(p=>near(p,axis,lo,t)).length>=Math.max(3,pins.length*.14)&&pts.filter(p=>near(p,axis,hi,t)).length>=Math.max(3,pins.length*.14);
  if(pts.every(onEdge)){
   if(row('x',b.minX,b.maxX,tx)){const gap=Math.min(dx*.27,Math.max(dx*.09,px*.85));body.minX=b.minX+gap;body.maxX=b.maxX-gap;}
   if(row('y',b.minY,b.maxY,ty)){const gap=Math.min(dy*.27,Math.max(dy*.09,py*.85));body.minY=b.minY+gap;body.maxY=b.maxY-gap;}
  }
 }
 const polygon=rectangle(body).map(world),outline=rectangle(outer).map(world);
 return {source:'estimated',bounds:bounds(outline),center:world(center(body)),polygon,outline,lines:null};
}
export function explicitFirstPin(part){
 if((part.pins||[]).length<3)return null;
 const candidates=part.pins.filter(p=>p.pinNumberKnown!==false&&/^(1|A1)$/i.test(String(p.pin).trim()));
 return candidates.length===1?candidates[0]:null;
}
export function polygonContains(poly,p){
 if(!poly||poly.length<3)return false;
 let inside=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;}
 return inside;
}

// Marker lies inside the original polygon; no corner or pad is cut.
export function firstPinTriangle(poly,pin){
 if(!pin||!poly||poly.length!==4)return null;
 const d=v=>Math.hypot(v.x-pin.x,v.y-pin.y),order=poly.map((v,i)=>({i,d:d(v)})).sort((a,b)=>a.d-b.d);
 if(Math.abs(order[0].d-order[1].d)<1e-8)return null;
 const i=order[0].i,a=poly[i],b=poly[(i+1)%4],c=poly[(i+3)%4];
 const ab=Math.hypot(b.x-a.x,b.y-a.y),ac=Math.hypot(c.x-a.x,c.y-a.y),len=Math.min(ab,ac)*.12;
 if(!(len>0))return null;
 return [a,{x:a.x+(b.x-a.x)*len/ab,y:a.y+(b.y-a.y)*len/ab},{x:a.x+(c.x-a.x)*len/ac,y:a.y+(c.y-a.y)*len/ac}];
}
