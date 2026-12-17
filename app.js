import {componentGeometry,explicitFirstPin,polygonContains} from './footprints.js';
import {boardColors,pointTone,showLogical,logicalConnections} from './visualization.js';
import { askText } from './ui-dialog.js';
import {worldToScreen,screenToWorld,fitScale,anchoredZoom,screenBounds,buildSpatialIndex,lineBounds,pointBounds} from './navigation.js';
const $=id=>document.getElementById(id), canvas=$('board'),ctx=canvas.getContext('2d'),vp=$('viewport');
let visualColors={...boardColors};
const palette=['#efaa52','#d379bd','#37cfbf','#5da0ec','#c8bd5d','#9f86e9','#f488c5','#9ad76b','#dda866','#70afe0','#8bd5ba','#d0a9ef','#b8c778','#9a9cea','#61b0ac','#f07b65'];
let board=null,name='',fingerprint='',selected=null,net=null,part=null,side='all',enabled=new Set(),measures=[],requests=[],zoom=1,cx=0,cy=0,angle=0,mirror=1,dpr=1,W=1,H=1,frame=0,worker=null,loadSeq=0;
const status=t=>$('status').textContent=t, color=l=>palette[(l-1)%16], netName=id=>id?board.nets.get(id)||'NET #'+id:'Sem NET';
function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function btn(text,fn,cls){const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;}
let saveTimer; function schedule(){if(typeof queueNavigation==='function')queueNavigation();clearTimeout(saveTimer);saveTimer=setTimeout(persist,350);if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});}
function resize(){let r=vp.getBoundingClientRect();if(r.width<2||r.height<2)return;const oldFit=fitZoom;dpr=Math.min(devicePixelRatio||1,2);W=r.width;H=r.height;canvas.width=Math.max(1,Math.round(W*dpr));canvas.height=Math.max(1,Math.round(H*dpr));if(board){updateFitScale();if(Math.abs(zoom/oldFit-1)<.0001)zoom=fitZoom;}schedule();}
new ResizeObserver(resize).observe(vp);
function face(p){if(board?.aligned)return p.side||'indefinido';if(!board?.split)return 'indefinido';const s=board.split;return (p[s.axis]<s.cut)===s.topLow?'TOP':'BOTTOM';}
function visible(p){return side==='all'||(board.aligned?['AMBOS','indefinido',side].includes(face(p)):!board.split||face(p)===side);}
function visibleLine(p){return visible({x:(p.x+p.x2)/2,y:(p.y+p.y2)/2,side:p.side||board.layerSides?.[p.layer]});}
const camera=()=>({cx,cy,zoom,angle,mirror,W,H});
let spatial=null,fitZoom=1,logicalCache=null;
function toScreen(p){return worldToScreen(p,camera());}
function fromScreen(x,y){return screenToWorld(x,y,camera());}
function viewBounds(){
 const b={...board.bounds};
 if(side!=='all'&&board.split){const s=board.split,low=(side==='TOP')===s.topLow,ax=s.axis.toUpperCase();b[(low?'max':'min')+ax]=s.cut;}
 return b;
}
function updateFitScale(){if(board&&W>1&&H>1)fitZoom=fitScale(viewBounds(),dualFace()?W/2:W,H,angle);}
function updateZoomLabel(){
 const label=$('zoom-level');if(label)label.textContent=board?Math.round(zoom/fitZoom*100)+'%':'—';
 $('board').setAttribute('aria-label','Boardview interativo'+(board?' · '+side+' · zoom '+Math.round(zoom/fitZoom*100)+'%':''));
}
function zoomAt(factor,x=W/2,y=H/2){
 if(!board||W<2||H<2)return;
 updateFitScale();
 const half=W/2,dual=dualFace();const next=anchoredZoom(dual?{...camera(),W:half}:camera(),factor,dual?(x>=half?x-half:x):x,y,fitZoom*.15,fitZoom*512);
 ({zoom,cx,cy}=next);schedule();
}
function fit(){
 if(!board||W<2||H<2)return;
 const b=viewBounds();cx=(b.minX+b.maxX)/2;cy=(b.minY+b.maxY)/2;updateFitScale();zoom=fitZoom;schedule();
}
function buildIndexes(){
 const b=board.bounds,byLayer=new Map(),padsByNet=new Map(),traceCountByNet=new Map(),geometries=new Map(board.parts.map(p=>[p,componentGeometry(p)]));
 logicalCache=null;
 for(const p of board.pins){let list=padsByNet.get(p.net);if(!list)padsByNet.set(p.net,list=[]);list.push(p);}
 for(const t of board.traces){traceCountByNet.set(t.net,(traceCountByNet.get(t.net)||0)+1);let list=byLayer.get(t.layer);if(!list)byLayer.set(t.layer,list=[]);list.push(t);}
 spatial={
  padsByNet,traceCountByNet,geometries,
  traces:new Map([...byLayer].map(([l,list])=>[l,buildSpatialIndex(list,b,lineBounds)])),
  outline:buildSpatialIndex(board.outline,b,lineBounds),silk:buildSpatialIndex(board.silk,b,lineBounds),
  pins:buildSpatialIndex(board.pins,b),vias:buildSpatialIndex(board.vias,b),parts:buildSpatialIndex(board.parts,b,p=>geometries.get(p)?.bounds||pointBounds(p)),
 };
}
function focusGeometry(points,fallback,minPixels=18){
 if(!board)return;
 const list=points.length?points:[fallback];let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 for(const p of list){const rx=(p.w||0)/2,ry=(p.h||p.w||0)/2;minX=Math.min(minX,p.x-rx);maxX=Math.max(maxX,p.x+rx);minY=Math.min(minY,p.y-ry);maxY=Math.max(maxY,p.y+ry);}
 cx=(minX+maxX)/2;cy=(minY+maxY)/2;updateFitScale();
 const span=Math.max(maxX-minX,maxY-minY);
 const target=span>0?(list.length>1?fitScale({minX,maxX,minY,maxY},W,H,angle,.45):Math.max(fitZoom*3,minPixels/span)):fitZoom*8;
 zoom=Math.min(fitZoom*512,list.length>1?Math.max(fitZoom,target):Math.max(zoom,target));
}
function segmentSet(items,stroke,width,alpha=1){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.globalAlpha=alpha;ctx.beginPath();for(const q of items){if(!visibleLine(q))continue;let a=toScreen(q),b=toScreen({x:q.x2,y:q.y2});ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);}ctx.stroke();ctx.globalAlpha=1;}
function viaEnabled(v){return v.from==null?(enabled.size>0||!board.layers.length):[...enabled].some(l=>l>=v.from&&l<=v.to);}
const netPads=()=>spatial?.padsByNet.get(net)||[];
const netTraceCount=()=>spatial?.traceCountByNet.get(net)||0;
function currentLinks(){
 const mode=$('link-mode').value;
 if(!$('pads').checked||!showLogical(mode,netTraceCount(),net))return {links:[],omitted:0};
 const key=JSON.stringify([net,selected?.id,side,mode]);
 if(logicalCache?.key!==key)logicalCache={key,value:logicalConnections(netPads(),{net,selected,visible,mode})};
 return logicalCache.value;
}
function screenBox(points){let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const p of points){const s=toScreen(p);minX=Math.min(minX,s.x);minY=Math.min(minY,s.y);maxX=Math.max(maxX,s.x);maxY=Math.max(maxY,s.y);}return {w:maxX-minX,h:maxY-minY};}
function shapePath(polygon){ctx.beginPath();for(let i=0;i<polygon.length;i++){const p=toScreen(polygon[i]);if(i)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y);}ctx.closePath();}
function geomBox(g){const b=g.bounds;return [{x:b.minX,y:b.minY},{x:b.maxX,y:b.minY},{x:b.maxX,y:b.maxY},{x:b.minX,y:b.maxY}];}
function drawBodies(parts){
 if(!$('bodies').checked)return;
 for(const p of parts){
  if(!visible(p))continue;const g=spatial.geometries.get(p);if(!g)continue;
  const box=screenBox(geomBox(g));if(box.w<3&&box.h<3)continue;
  const active=part===p.ref,estimated=g.source==='estimated';
  ctx.save();ctx.globalAlpha=active||net===null&&part===null?1:intensity.bodies;ctx.lineWidth=active?1.35:.85;ctx.strokeStyle=active?'#d3c69b':estimated?'#929789':'#a3a598';
  if(g.polygon){shapePath(g.polygon);ctx.fillStyle=active?visualColors.bodyActive:visualColors.body;ctx.fill();ctx.stroke();}
  if(g.lines){ctx.beginPath();for(const l of g.lines){const a=toScreen(l),b=toScreen({x:l.x2,y:l.y2});ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);}ctx.stroke();}
  if(g.outline){ctx.setLineDash([3,3]);ctx.strokeStyle=active?'#b8b9a7':'#929789';ctx.lineWidth=.8;shapePath(g.outline);ctx.stroke();}
  ctx.restore();
 }
}
function drawComponentLabels(parts,dim){
 for(const p of parts){
  if(!visible(p))continue;
  const g=spatial.geometries.get(p);if(!g)continue;
  const poly=g.polygon||g.outline||geomBox(g), center=toScreen(g.center);
  if(center.x<0||center.y<0||center.x>W||center.y>H)continue;
  const pts=poly.map(toScreen);let longest=0,rotation=0;
  for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length],d=Math.hypot(b.x-a.x,b.y-a.y);if(d>longest){longest=d;rotation=Math.atan2(b.y-a.y,b.x-a.x);}}
  if(rotation>Math.PI/2)rotation-=Math.PI;if(rotation< -Math.PI/2)rotation+=Math.PI;
  const c=Math.cos(rotation),sn=Math.sin(rotation),xs=pts.map(q=>(q.x-center.x)*c+(q.y-center.y)*sn),ys=pts.map(q=>-(q.x-center.x)*sn+(q.y-center.y)*c);
  const w=2*Math.min(Math.max(...xs),-Math.min(...xs)),h=2*Math.min(Math.max(...ys),-Math.min(...ys));
  if(w<=0||h<=0)continue;
  ctx.save();ctx.font='600 10px system-ui';const ratio=ctx.measureText(p.ref).width/10;
  const size=Math.floor(Math.min(38,h*.65,w*.85/Math.max(.1,ratio)));
  if(size<7){ctx.restore();continue;}
  shapePath(poly);ctx.clip();ctx.translate(center.x,center.y);ctx.rotate(rotation);
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 '+size+'px system-ui';
  const active=part===p.ref,hi=active||net!==null&&p.pins.some(q=>q.net===net);
  ctx.fillStyle=active?visualColors.selected:visualColors.reference;ctx.globalAlpha=dim&&!hi?.65:.92;ctx.fillText(p.ref,0,0);ctx.restore();
 }
}
function drawPadNumbers(viewport){
 if(!$('pads').checked||!$('pin-numbers').checked)return;
 ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
 for(const p of spatial.pins.query(viewport)){
  if(!visible(p)||p.pin==null)continue;
  const label=String(p.pin),w=(p.w||0)*zoom,h=(p.h||p.w||0)*zoom;
  const active=selected&&p.id===selected.id;
  const size=Math.min(14,Math.min(w,h)*.65,Math.max(w,h)/(Math.max(1,label.length)*.72));
  if(size<8&&!active)continue;
  const pos=toScreen(p);ctx.font='600 '+Math.max(9,Math.floor(size))+'px system-ui';
  ctx.fillStyle='#20241e';
  if(size<8){ctx.lineWidth=3;ctx.strokeStyle='#ffe078';ctx.strokeText(label,pos.x,pos.y-10);ctx.fillText(label,pos.x,pos.y-10);}
  else{ctx.save();ctx.translate(pos.x,pos.y);if(h>w*1.4)ctx.rotate(Math.PI/2);ctx.fillText(label,0,0);ctx.restore();}
 }
 ctx.restore();
}
function drawPinMarkers(parts){
 if(!$('bodies').checked||!$('pin-one').checked||!$('pads').checked)return;
 ctx.save();ctx.font='600 9px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#dce7ef';
 for(const p of parts){
  if(!visible(p))continue;const g=spatial.geometries.get(p),pin=explicitFirstPin(p);if(!g||!pin||!visible(pin))continue;
  const box=screenBox(geomBox(g));if(Math.min(box.w,box.h)<35||Math.min(pin.w||0,pin.h||0)*zoom<3)continue;
  const s=toScreen(pin),c=toScreen(g.center),dx=c.x-s.x,dy=c.y-s.y,d=Math.hypot(dx,dy);if(d<8)continue;
  const offset=Math.min(d*.65,Math.max(6,Math.max(pin.w,pin.h)*zoom/2+5));
  ctx.fillText(String(pin.pin),s.x+dx/d*offset,s.y+dy/d*offset);
 }
 ctx.restore();
}
let surfaceBoard=null,surfaceLoops=[];
function boardSurfaceLoops(){
 if(surfaceBoard===board)return surfaceLoops;
 surfaceBoard=board;surfaceLoops=[];
 const adj=new Map(),key=(x,y)=>JSON.stringify([x,y]);
 for(const e of board.outline||[]){
  if(![e.x,e.y,e.x2,e.y2].every(Number.isFinite))continue;
  const a=key(e.x,e.y),b=key(e.x2,e.y2);if(a===b)continue;
  for(const [u,v] of [[a,b],[b,a]]){if(!adj.has(u))adj.set(u,new Set());adj.get(u).add(v);}
 }
 const visited=new Set();
 for(const start of adj.keys()){
  if(visited.has(start))continue;
  const queue=[start];visited.add(start);
  for(let i=0;i<queue.length;i++)for(const n of adj.get(queue[i]))if(!visited.has(n)){visited.add(n);queue.push(n);}
  if(queue.length<3||queue.some(k=>adj.get(k).size!==2))continue;
  const loop=[];let prev=null,cur=start;
  do{const [x,y]=JSON.parse(cur);loop.push({x,y});const next=[...adj.get(cur)].find(n=>n!==prev);prev=cur;cur=next;}while(cur!==start&&cur&&loop.length<=queue.length);
  if(cur===start&&loop.length===queue.length)surfaceLoops.push(loop);
 }
 return surfaceLoops;
}
function dualFace(){return board?.aligned&&!board.split&&side==='all'&&board.pins.some(p=>p.side==='TOP')&&board.pins.some(p=>p.side==='BOTTOM');}
function inFacePanel(faceName,fn){const originalSide=side,originalW=W;side=faceName;W=originalW/2;try{return fn();}finally{side=originalSide;W=originalW;}}
function draw(){
 if(!dualFace())return drawSingle();
 const full=W;
 for(const [i,f] of ['TOP','BOTTOM'].entries()){
  ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.beginPath();ctx.rect(i*full/2,0,full/2,H);ctx.clip();
  inFacePanel(f,()=>drawSingle(i*full/2));ctx.restore();
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle=visualColors.reference;ctx.font='600 12px system-ui';ctx.textAlign='left';ctx.fillText(f,i*full/2+10,18);
 }
 ctx.fillStyle='#888';ctx.fillRect(full/2,0,1,H);updateZoomLabel();
}
function drawSingle(offset=0){ctx.setTransform(dpr,0,0,dpr,offset*dpr,0);ctx.fillStyle=visualColors.background;ctx.fillRect(0,0,W,H);if(!board||!spatial)return;updateZoomLabel();
 const viewport=screenBounds(camera(),48),selection={selected,net,part},dim=Boolean(selected||net!==null||part!==null),parts=spatial.parts.query(viewport);
 ctx.fillStyle=visualColors.surface;
 ctx.beginPath();
 for(const loop of boardSurfaceLoops()){
  if(side!=='all'&&board.split&&!loop.every(visible))continue;
  for(let i=0;i<loop.length;i++){const p=toScreen(loop[i]);if(i)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y);}
  ctx.closePath();
 }
 ctx.fill('evenodd');
 drawBodies(parts);
 segmentSet(spatial.outline.query(viewport),'#a3a598',1.2,.9);
 if($('silk').checked)segmentSet(spatial.silk.query(viewport),'#536e70',.75,.55);
 const highlights=new Map();
 for(const l of enabled){
  const widths=new Map();
  for(const t of spatial.traces.get(l)?.query(viewport)||[]){
   if(!visibleLine(t))continue;
   const hi=net!==null&&t.net===net,table=hi?highlights:widths;
   const width=Math.max(hi?1.7:.45,Math.min(40,Math.round(t.width*zoom*2)/2));let list=table.get(width);if(!list)table.set(width,list=[]);list.push(t);
  }
  for(const [w,list] of widths)segmentSet(list,dim?visualColors.neutral:color(l),w,(dim?.24:.46)*intensity.traces);
 }
 for(const [w,list] of highlights)segmentSet(list,visualColors.net,w,1);
 const {links}=currentLinks();
 if(links.length){ctx.save();ctx.setLineDash([6,5]);ctx.strokeStyle=visualColors.logical;ctx.globalAlpha=(links.length>5?.57:.83)*intensity.logical;ctx.lineWidth=links.length>5?1.15:1.5;ctx.beginPath();for(const {from,to} of links){const a=toScreen(from),b=toScreen(to);ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);}ctx.stroke();ctx.restore();}
 if($('vias').checked){for(const v of spatial.vias.query(viewport)){if(!visible(v)||!viaEnabled(v))continue;const p=toScreen(v),r=Math.max(1.1,v.w*zoom/2),tone=pointTone(v,selection,{via:true,colors:visualColors});ctx.strokeStyle=tone.color;ctx.lineWidth=tone.role==='selected'?2:tone.role==='net'?1.5:.7;ctx.beginPath();ctx.arc(p.x,p.y,r,0,2*Math.PI);ctx.stroke();if(tone.role==='selected'){ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.beginPath();ctx.arc(p.x,p.y,r+1.5,0,2*Math.PI);ctx.stroke();}}}
 const measured=new Set(measures.map(m=>m.pointId)),pending=new Set(requests.map(r=>r.pointId)),pendingNets=new Set(requests.filter(r=>r.netId!=null).map(r=>r.netId));
 const isPending=p=>pending.has(p.id)||pendingNets.has(p.net);
 if($('pads').checked){
  const groups=[[],[],[]];
  for(const p of spatial.pins.query(viewport)){if(!visible(p))continue;const tone=pointTone(p,selection,{measured:measured.has(p.id),pending:isPending(p),colors:visualColors});groups[tone.role==='selected'?2:tone.role==='net'||tone.role==='component'?1:0].push({p,tone});}
  for(const group of groups)for(const {p,tone} of group){const s=toScreen(p),w=Math.max(1.5,p.w*zoom),h=Math.max(1.5,p.h*zoom);ctx.save();ctx.translate(s.x,s.y);ctx.rotate((angle-(p.angle||0)*mirror)*Math.PI/180);ctx.fillStyle=tone.color;ctx.beginPath();if(p.shape===1)ctx.ellipse(0,0,w/2,h/2,0,0,2*Math.PI);else ctx.rect(-w/2,-h/2,w,h);ctx.fill();if(tone.role==='selected'||tone.role==='pending'){ctx.strokeStyle=tone.role==='selected'?'#ffffff':visualColors.pending;ctx.lineWidth=1;ctx.stroke();}ctx.restore();}
 }
 if($('labels').checked)drawComponentLabels(parts,dim);
 drawPinMarkers(parts);
 drawPadNumbers(viewport);drawExtraHighlights(viewport);drawTechnicalMarkers();drawNoteIndicators(parts);
}
function pointLabel(p){return p.ref?p.ref+(aliasFor('components',p.ref)?' ('+aliasFor('components',p.ref)+')':'')+' · pino '+p.pin:p.from==null?'Via (camadas não informadas)':'Via '+p.from+' → '+p.to;}
function hit(x,y){if(dualFace()){const half=W/2;return inFacePanel(x<half?'TOP':'BOTTOM',()=>hitSingle(x<half?x:x-half,y));}return hitSingle(x,y);}
function hitSingle(x,y){
 if(!board||!spatial)return null;
 const q=fromScreen(x,y),r=8/zoom,box={minX:q.x-r,maxX:q.x+r,minY:q.y-r,maxY:q.y+r};
 function points(list,via=false){
  let best=null,score=Infinity;
  for(const p of list){
   if(!visible(p)||via&&!viaEnabled(p))continue;
   const s=toScreen(p),dx=x-s.x,dy=y-s.y,a=(angle-(p.angle||0)*mirror)*Math.PI/180;
   const px=dx*Math.cos(a)+dy*Math.sin(a),py=-dx*Math.sin(a)+dy*Math.cos(a);
   const hw=Math.max(.75,(p.w||0)*zoom/2),hh=Math.max(.75,(p.h||p.w||0)*zoom/2);
   const inside=via||p.shape===1?(px/(hw+3))**2+(py/(hh+3))**2<=1:Math.abs(px)<=hw+3&&Math.abs(py)<=hh+3;
   if(!inside)continue;
   const d=Math.hypot(dx,dy);if(d<score){best=p;score=d;}
  }
  return best;
 }
 const pad=$('pads').checked&&points(spatial.pins.query(box));
 if(pad)return pad;
 const via=$('vias').checked&&points(spatial.vias.query(box),true);
 if(via)return via;
 let dist=Infinity,trace=null;
 for(const l of enabled)for(const t of spatial.traces.get(l)?.query(box)||[]){
  if(!visibleLine(t))continue;
  const dx=t.x2-t.x,dy=t.y2-t.y,k=Math.max(0,Math.min(1,((q.x-t.x)*dx+(q.y-t.y)*dy)/(dx*dx+dy*dy||1))),dd=Math.hypot(q.x-t.x-dx*k,q.y-t.y-dy*k);
  if(dd<=Math.max(4/zoom,(t.width||0)/2+2/zoom)&&dd<dist){dist=dd;trace=t;}
 }
 if(trace)return trace;
 if($('bodies').checked){
  let hitPart=null,minArea=Infinity;
  for(const p of spatial.parts.query(box)){const g=spatial.geometries.get(p);if(!g||!visible(p))continue;
   const poly=g.polygon||geomBox(g),b=g.bounds,area=(b.maxX-b.minX)*(b.maxY-b.minY);
   if(area>0&&area<minArea&&polygonContains(poly,q)){hitPart=p;minArea=area;}
  }
  if(hitPart)return {kind:'component',component:hitPart};
 }
 return null;
}
function focusPoint(p){
 if((board.split||board.aligned)&&side!=='all'&&!visible(p))setSide(face(p),false);
 focusGeometry([p],p,25);selectPoint(p);
}
function selectPoint(p){selected=p.id?p:null;net=p.net||null;part=p.ref||null;renderSelection();schedule();}
function selectNet(id){selected=null;part=null;net=id;renderSelection();schedule();}
function selectPart(p,focus=true){selected=null;net=null;part=p.ref;if((board.split||board.aligned)&&side!=='all'&&!visible(p))setSide(face(p),false);if(focus)focusGeometry(p.pins||[],p,65);renderSelection();schedule();}
function fitNet(){
 const points=netPads().filter(visible);
 if(!points.length)return;
 focusGeometry(points,points[0],25);
 schedule();
}
function technicalNotes(){try{const a=JSON.parse(localStorage.getItem('upstation-notes:'+fingerprint)||'[]');return Array.isArray(a)?a:[];}catch{return [];}}
function injectionDefaults(){try{return JSON.parse(localStorage.getItem('upstation-injection:'+fingerprint)||'{}')||{};}catch{return {};}}
function renderInjectionDefaults(container){if(!board||!fingerprint)return;const hash=fingerprint,defaults=injectionDefaults(),key=net===null?null:netName(net),panel=el('details');panel.append(el('summary','Preferências de injeção'));
 for(const [label,target,value] of [['Padrão da placa (V)',null,defaults.board],...(key===null?[]:[['Padrão da NET (V)',key,defaults.nets?.[key]]])]){const row=el('label',label),input=el('input');input.inputMode='decimal';input.placeholder='Não definido';input.value=value??'';row.append(input,btn('Salvar',()=>{if(hash!==fingerprint)return;const raw=input.value.trim(),v=Number(raw.replace(',','.'));if(raw&&!Number.isFinite(v)){status('Tensão inválida');return;}const d=injectionDefaults();d.nets={...d.nets};if(target===null){if(raw)d.board=v;else delete d.board;}else if(raw)Object.defineProperty(d.nets,target,{value:v,enumerable:true,writable:true,configurable:true});else delete d.nets[target];try{localStorage.setItem('upstation-injection:'+hash,JSON.stringify(d));status('Preferência salva; nenhuma tensão é aplicada automaticamente.');}catch(e){status(e.message);}}));panel.append(row);}
 container.append(panel);}
function technicalMarkers(){try{const a=JSON.parse(localStorage.getItem('upstation-markers:'+fingerprint)||'[]');return Array.isArray(a)?a:[];}catch{return [];}}
function renderMarkerTools(container){if(!board||!fingerprint)return;const hash=fingerprint,panel=el('details'),markers=technicalMarkers();panel.append(el('summary','Marcadores técnicos ('+markers.length+')'));
 const toggle=el('input');toggle.type='checkbox';toggle.checked=localStorage.getItem('upstation-markers-visible')!=='false';const label=el('label','Mostrar na placa ');label.append(toggle);panel.append(label);toggle.onchange=()=>{localStorage.setItem('upstation-markers-visible',String(toggle.checked));schedule();};
 function save(list){if(hash!==fingerprint)return;try{localStorage.setItem('upstation-markers:'+hash,JSON.stringify(list));renderSelection();schedule();}catch(e){status(e.message);}}
 if(selected){const target=selected.id,kind=el('select'),custom=el('input');for(const k of ['UART TX','UART RX','POST OUT','CLK','RESET','Injeção','Outro'])kind.add(new Option(k));custom.placeholder='Nome / observação opcional';panel.append(kind,custom,btn('Adicionar marcador',()=>save([...technicalMarkers(),{id:crypto.randomUUID(),pointId:target,kind:kind.value,label:custom.value.trim()}])));}
 for(const m of markers){const row=el('div',undefined,'measurement');row.append(btn(m.kind+(m.label?' · '+m.label:''),()=>{const p=locate(m.pointId);if(p)focusPoint(p);}),btn('Excluir',()=>save(technicalMarkers().filter(x=>x.id!==m.id))));panel.append(row);}container.append(panel);}
function drawTechnicalMarkers(){if(localStorage.getItem('upstation-markers-visible')==='false')return;ctx.save();ctx.font='11px system-ui';ctx.textAlign='left';for(const m of technicalMarkers()){const p=locate(m.pointId);if(!p||!visible(p))continue;const q=toScreen(p);if(q.x<0||q.x>W||q.y<0||q.y>H)continue;ctx.strokeStyle='#ff5252';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(q.x,q.y,6,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#ff7777';ctx.fillText(m.kind,q.x+8,q.y-7);}ctx.restore();}
function renderContinuityTools(container){if(!selected||net===null)return;const origin=selected,panel=el('details');panel.append(el('summary','Continuidade · pontos alternativos'));panel.append(el('small','Mesma NET no arquivo; não comprova continuidade elétrica. Distâncias geométricas na mesma face.'));
 const points=netPads().filter(p=>p.id!==origin.id&&face(p)===face(origin)).map(p=>({p,d:Math.hypot(p.x-origin.x,p.y-origin.y)})).sort((a,b)=>a.d-b.d);
 for(const {p,d} of points)panel.append(btn(pointLabel(p)+' · '+d.toFixed(2)+' '+(board.unit||'mil'),()=>focusPoint(p),'point'));
 const other=netPads().filter(p=>p.id!==origin.id&&face(p)!==face(origin));if(other.length){panel.append(el('small','Outras faces (sem estimativa de distância)'));for(const p of other)panel.append(btn(pointLabel(p)+' · '+face(p),()=>focusPoint(p),'point'));}
 container.append(panel);}
function hoverDescription(p){const component=p.kind==='component',ref=component?p.component.ref:p.ref,n=component?null:p.net,parts=[component?ref+' · '+p.component.pins.length+' pinos':(p.id?pointLabel(p):'Trilha · camada '+p.layer),component?face(p.component):face(p)];if(n!=null)parts.push(netName(n));const notes=technicalNotes().filter(t=>t.kind==='components'&&t.target===ref||n!=null&&t.kind==='nets'&&t.target===netName(n));const readings=measures.filter(m=>component?m.ref===ref:m.pointId===p.id).slice(-3);for(const m of readings)parts.push((m.kind==='reference'?'Ref. ':'')+m.type+': '+m.value+' '+m.unit);if(notes.length)parts.push(notes[0].text.slice(0,160));return parts.join(' | ');}
const highlightedNets=new Map(),highlightPalette=['#ff6464','#54d9ff','#e9d65b','#c695ff','#6ee7a0','#ffab55'];let highlightHash='';
function activeHighlights(){if(highlightHash!==fingerprint){highlightedNets.clear();highlightHash=fingerprint;}return highlightedNets;}
function renderMultiNet(container){if(!board)return;const map=activeHighlights(),panel=el('details');panel.append(el('summary','NETs destacadas ('+map.size+')'));if(net!==null){const id=net;panel.append(btn('Adicionar NET atual',()=>{if(!map.has(id))map.set(id,highlightPalette[map.size%highlightPalette.length]);renderSelection();schedule();}));}for(const [id,color] of map){const row=el('div',undefined,'row'),picker=el('input');picker.type='color';picker.value=color;picker.oninput=()=>{map.set(id,picker.value);schedule();};row.append(picker,btn(netName(id),()=>selectNet(id)),btn('×',()=>{map.delete(id);renderSelection();schedule();}));panel.append(row);}if(map.size)panel.append(btn('Limpar destaques',()=>{map.clear();renderSelection();schedule();}));container.append(panel);}
function drawExtraHighlights(viewport){const map=activeHighlights();if(!map.size)return;ctx.save();for(const p of spatial.pins.query(viewport)){if(!visible(p)||!map.has(p.net))continue;const q=toScreen(p);ctx.strokeStyle=map.get(p.net);ctx.lineWidth=2;ctx.beginPath();ctx.arc(q.x,q.y,Math.max(3,Math.max(p.w||0,p.h||0)*zoom/2+2),0,Math.PI*2);ctx.stroke();}for(const l of enabled){const groups=new Map();for(const t of spatial.traces.get(l)?.query(viewport)||[]){if(!visibleLine(t)||!map.has(t.net))continue;const color=map.get(t.net);if(!groups.has(color))groups.set(color,[]);groups.get(color).push(t);}for(const [color,list] of groups)segmentSet(list,color,2,1);}ctx.restore();}
function renderNotesIndex(container){if(!board||!fingerprint)return;const hash=fingerprint,panel=el('details'),query=el('input'),results=el('div');panel.append(el('summary','Pesquisar anotações'),query,results);query.placeholder='Referência, NET ou texto';function refresh(){results.replaceChildren();const q=query.value.toLowerCase();for(const n of technicalNotes().filter(n=>(n.target+' '+n.text).toLowerCase().includes(q)))results.append(btn(n.target+' · '+n.text,()=>exactBoardTarget(n.target,true),'point'));}query.oninput=refresh;refresh();
 const file=el('input');file.type='file';file.accept='.json';file.onchange=async()=>{try{const d=JSON.parse(await file.files[0].text());if(hash!==fingerprint||d.board?.sha256!==hash)throw Error('Registro de outra placa');if(!Array.isArray(d.technicalNotes))throw Error('Anotações ausentes');const existing=technicalNotes(),ids=new Set(existing.map(n=>n.id));for(const n of d.technicalNotes){if(!n||typeof n.id!=='string'||typeof n.text!=='string'||!n.text.trim()||!['components','nets'].includes(n.kind)||!(n.kind==='components'?board.parts.some(p=>p.ref===n.target):[...board.nets.values()].includes(n.target)))throw Error('Anotação inválida');if(!ids.has(n.id)){existing.push(n);ids.add(n.id);}}localStorage.setItem('upstation-notes:'+hash,JSON.stringify(existing));renderSelection();schedule();}catch(e){status(e.message);}finally{file.value='';}};const label=el('label','Importar anotações JSON');label.append(file);panel.append(label);
 const toggle=el('input');toggle.type='checkbox';toggle.checked=localStorage.getItem('upstation-note-indicators')!=='false';const l=el('label','Mostrar indicadores ');l.append(toggle);panel.append(l);toggle.onchange=()=>{localStorage.setItem('upstation-note-indicators',String(toggle.checked));schedule();};container.append(panel);}
function drawNoteIndicators(parts){if(localStorage.getItem('upstation-note-indicators')==='false')return;const refs=new Set(technicalNotes().filter(n=>n.kind==='components').map(n=>n.target));if(!refs.size)return;ctx.save();ctx.fillStyle='#f3c75d';for(const p of parts){if(!visible(p)||!refs.has(p.ref))continue;const g=spatial.geometries.get(p);if(!g)continue;const q=toScreen({x:g.bounds.maxX,y:g.bounds.maxY});ctx.beginPath();ctx.arc(q.x,q.y,3,0,Math.PI*2);ctx.fill();}ctx.restore();}
function renderTargetTools(container){
 if(!board||!fingerprint)return;
 const targets=[];if(part)targets.push(['components',part]);if(net!==null)targets.push(['nets',netName(net)]);
 for(const [kind,key] of targets){
 const panel=el('details');panel.append(el('summary',(kind==='nets'?'NET: ':'Componente: ')+key+' · notas e alias'));
 const hash=fingerprint,storage='upstation-notes:'+hash;
 const alias=el('input');alias.value=aliasFor(kind,key);alias.placeholder='Alias opcional';
 panel.append(alias,btn('Salvar alias',()=>{if(hash!==fingerprint)return;const next={components:{...aliases.components},nets:{...aliases.nets}};const value=alias.value.trim();if(value.length>200){status('Alias acima de 200 caracteres');return;}if(value)Object.defineProperty(next[kind],key,{value,enumerable:true,configurable:true,writable:true});else delete next[kind][key];try{localStorage.setItem('upstation-alias:'+hash,JSON.stringify(next));aliases=next;backupRecord('mapping',next);renderSelection();schedule();}catch(e){status(e.message);}}));
 function saveNotes(list){if(hash!==fingerprint)return;try{localStorage.setItem(storage,JSON.stringify(list));renderSelection();}catch(e){status(e.message);}}
 const notes=technicalNotes().filter(n=>n.kind===kind&&n.target===key);
 for(const n of notes){const row=el('div',undefined,'measurement'),field=el('textarea');field.value=n.text;row.append(field,btn('Salvar edição',()=>{if(field.value.trim())saveNotes(technicalNotes().map(x=>x.id===n.id?{...x,text:field.value.trim(),updated:new Date().toISOString()}:x));}),btn('Excluir',()=>{if(confirm('Excluir esta anotação?'))saveNotes(technicalNotes().filter(x=>x.id!==n.id));}));panel.append(row);}
 const input=el('textarea');input.placeholder='Nova anotação opcional';panel.append(input,btn('Adicionar nota',()=>{if(input.value.trim())saveNotes([...technicalNotes(),{id:crypto.randomUUID(),kind,target:key,text:input.value.trim(),created:new Date().toISOString()}]);}));
 container.append(panel);
 }
}
function renderSelection(){let s=$('selection'),pts=$('netpoints');s.replaceChildren();pts.replaceChildren();$('save').disabled=!selected;
 const note=$('logical-note');note.hidden=true;note.textContent='';
 if(selected)s.append(el('strong',pointLabel(selected)),el('div',netName(selected.net),'tag'),el('small',face(selected)+' · '+selected.x.toFixed(2)+', '+selected.y.toFixed(2)+' '+(board.unit||'mil')));
 else if(net!==null)s.append(el('strong',netName(net)+(aliasFor('nets',netName(net))?' · '+aliasFor('nets',netName(net)):'')));
 else if(part)s.append(el('strong',part));else s.append(el('div','Clique em um componente, pad, via ou trilha.','muted'));
 if(part){const owner=board.parts.find(p=>p.ref===part&&(!selected||p.pins.includes(selected))),g=spatial?.geometries.get(owner);if(g)s.append(el('small',g.source==='estimated'?' · Corpo aproximado pelos pads':g.source==='file-bounds'?' · Limites fornecidos pelo arquivo':' · Contorno fornecido pelo arquivo','body-source'));}
 renderTargetTools(s);renderInjectionDefaults(s);renderMarkerTools(s);renderContinuityTools(s);renderMultiNet(s);renderNotesIndex(s);
 let p=net!==null?netPads():part&&!selected?board.pins.filter(p=>p.ref===part):selected?.ref?[selected]:[];
 if(net!==null){
  const count=netTraceCount(),visibleCount=p.filter(visible).length,links=currentLinks();
  note.hidden=false;
  note.textContent=(count?count+' segmentos de cobre extraídos nesta NET.':'Sem trilhas físicas extraídas nesta NET.')+(links.links.length?' '+($('link-mode').value==='constellation'?'Constellation':'Netweb')+' · '+links.links.length+' ligações. Linhas tracejadas = ligação lógica, não trilha física.':'');
  if(board.aligned||board.split){const faces=el('div',undefined,'row');for(const faceName of ['TOP','BOTTOM']){const points=p.filter(q=>face(q)===faceName);const b=btn(faceName+' ('+points.length+')',()=>{setSide(faceName);fitNet();});b.disabled=!points.length;faces.append(b);}pts.append(faces);}
  if(visibleCount){const b=btn('Enquadrar NET',fitNet,'net-fit');b.id='fit-net';pts.append(b);}
  pts.append(el('small',p.length+' pads · '+visibleCount+' nesta vista'+(p.length-visibleCount?' · '+(p.length-visibleCount)+' fora da vista':''),'muted'));
 }
 if(p.length){const sorted=[...p].sort((a,b)=>Number(b.id===selected?.id)-Number(a.id===selected?.id)||Number(visible(b))-Number(visible(a)));if(net===null)pts.append(el('small',p.length+' pads na seleção','muted'));for(const a of sorted){let b=btn(pointLabel(a),()=>focusPoint(a),'point '+(a.id===selected?.id?'point-selected':!visible(a)?'point-other-face':net!==null?'point-net':''));b.append(el('small',netName(a.net)+' · '+face(a)+(!visible(a)?' · outra face':'')));pts.append(b);}}
}
function setSide(s,reset=false){
 if(!['all','TOP','BOTTOM'].includes(s))return;
 const previous=side;side=s;
 document.querySelectorAll('[data-side]').forEach(b=>{b.classList.toggle('active',b.dataset.side===s);b.setAttribute('aria-pressed',String(b.dataset.side===s));});
 if(board){
  // Aligned faces share coordinates. Separate panels use a translated center when switching halves.
  if(!reset&&board.split&&previous!==s&&previous!=='all'&&s!=='all'){
   const {axis,cut,topLow}=board.split,low=(previous==='TOP')===topLow,ax=axis.toUpperCase(),b=board.bounds;
   const oldCenter=low?(b['min'+ax]+cut)/2:(cut+b['max'+ax])/2,newCenter=low?(cut+b['max'+ax])/2:(b['min'+ax]+cut)/2;
   if(axis==='x')cx+=newCenter-oldCenter;else cy+=newCenter-oldCenter;
  }
  if(!reset&&selected&&!visible(selected))selected=null;
  renderSelection();
  if(reset)fit();else{updateFitScale();schedule();}
 }
 if(s!=='all'&&!board?.split&&!board?.aligned)status('Faces não identificadas automaticamente');
}
document.querySelectorAll('[data-side]').forEach(b=>b.onclick=()=>setSide(b.dataset.side));
$('fit').onclick=fit;
const fullscreenButton=btn('Tela cheia',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.querySelector('.workspace').requestFullscreen();}catch(e){status('Tela cheia indisponível: '+e.message);}});
fullscreenButton.id='board-fullscreen';$('fit').after(fullscreenButton);
document.addEventListener('fullscreenchange',()=>{fullscreenButton.textContent=document.fullscreenElement?'Sair da tela cheia':'Tela cheia';resize();});

$('zoom-out').onclick=()=>zoomAt(1/1.3);
$('zoom-in').onclick=()=>zoomAt(1.3);
$('rotate').onclick=()=>{angle=(angle+90)%360;updateFitScale();schedule();};
$('mirror').onclick=()=>{mirror*=-1;$('mirror').setAttribute('aria-pressed',String(mirror===-1));schedule();};
function clearSelection(){selected=null;net=null;part=null;if(board)renderSelection();schedule();}
$('clear').onclick=clearSelection;
let navigation=[],navIndex=-1,navTimer,navApplying=false,navHash='';
const navBack=btn('←',()=>navigateHistory(-1)),navForward=btn('→',()=>navigateHistory(1));
navBack.title='Voltar na navegação';navForward.title='Avançar na navegação';navBack.disabled=navForward.disabled=true;$('fit').before(navBack,navForward);
function navButtons(){navBack.disabled=navIndex<=0;navForward.disabled=navIndex<0||navIndex>=navigation.length-1;}
function queueNavigation(){clearTimeout(navTimer);if(navApplying)return;navTimer=setTimeout(recordNavigation,450);}
function recordNavigation(){if(navHash!==fingerprint){navHash=fingerprint;navigation=[];navIndex=-1;}if(!board){navButtons();return;}const state={cx,cy,zoom,angle,mirror,side,net,part,pointId:selected?.id};if(JSON.stringify(navigation[navIndex])===JSON.stringify(state))return;navigation.splice(navIndex+1);navigation.push(state);if(navigation.length>100)navigation.shift();navIndex=navigation.length-1;navButtons();}
function navigateHistory(delta){clearTimeout(navTimer);const target=navIndex+delta;if(!board||navHash!==fingerprint||target<0||target>=navigation.length)return;navApplying=true;try{const v=navigation[target];navIndex=target;setSide(v.side);({cx,cy,zoom,angle,mirror,net,part}=v);selected=locate(v.pointId)||null;$('mirror').setAttribute('aria-pressed',String(mirror===-1));updateFitScale();renderSelection();schedule();navButtons();}finally{navApplying=false;}}
let drag=null,hoverFrame=0,hoverPos=null;
const touches=new Map();let pinch=null;
function touchPair(){const [a,b]=touches.values();return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};}
canvas.style.touchAction='none';
canvas.addEventListener('pointerdown',e=>{
 if(e.pointerType!=='touch'||!board)return;
 touches.set(e.pointerId,pointerXY(e));
 if(touches.size>=2){e.preventDefault();e.stopImmediatePropagation();drag=null;canvas.classList.remove('panning');canvas.setPointerCapture(e.pointerId);pinch=touchPair();hideHover();}
},true);
canvas.addEventListener('pointermove',e=>{
 if(!touches.has(e.pointerId))return;
 touches.set(e.pointerId,pointerXY(e));
 if(!pinch||touches.size<2)return;
 e.preventDefault();e.stopImmediatePropagation();
 const next=touchPair(),anchor=fromScreen(pinch.x,pinch.y);
 if(pinch.d>0&&next.d>0){zoomAt(next.d/pinch.d,pinch.x,pinch.y);const at=fromScreen(next.x,next.y);cx+=anchor.x-at.x;cy+=anchor.y-at.y;schedule();}
 pinch=next;
},true);
function endTouch(e){
 if(!touches.has(e.pointerId))return;
 const wasPinch=!!pinch;touches.delete(e.pointerId);
 if(wasPinch){e.stopImmediatePropagation();drag=null;if(touches.size>=2)pinch=touchPair();else if(!touches.size)pinch=null;}
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,endTouch,true);
window.addEventListener('blur',()=>{touches.clear();pinch=null;});

function pointerXY(e){const rect=canvas.getBoundingClientRect();return {x:e.clientX-rect.left,y:e.clientY-rect.top};}
function hideHover(){$('hover').hidden=true;hoverPos=null;}
function finishDrag(e,cancel=false){
 if(!drag||e.pointerId!==drag.id)return;
 const d=drag;drag=null;canvas.classList.remove('panning');
 if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
 if(!cancel&&!d.moved&&d.button===0&&!d.panOnly){const p=pointerXY(e),hitPoint=hit(p.x,p.y);if(hitPoint?.kind==='component')selectPart(hitPoint.component,false);else if(hitPoint)selectPoint(hitPoint);}
}
let spacePan=false;
const contextMenu=el('div',undefined,'board-context');contextMenu.id='board-context';contextMenu.hidden=true;Object.assign(contextMenu.style,{position:'fixed',zIndex:'1000',padding:'6px',background:'#17232b',border:'1px solid #60717c',borderRadius:'6px',maxWidth:'220px'});document.body.append(contextMenu);
function dismissContext(){contextMenu.hidden=true;}
function showContext(e){if(!board)return;const pos=pointerXY(e),target=hit(pos.x,pos.y);if(!target)return;contextMenu.replaceChildren();const ref=target.kind==='component'?target.component.ref:target.ref,term=target.kind==='component'?ref:target.net!=null?netName(target.net):ref;
 function action(label,fn){const b=btn(label,()=>{dismissContext();fn();});b.style.display='block';b.style.width='100%';contextMenu.append(b);}
 function copyText(value){navigator.clipboard.writeText(value).catch(()=>status('Não foi possível copiar.'));}
 if(ref)action('Copiar referência',()=>copyText(ref));if(target.net!=null)action('Copiar NET',()=>copyText(netName(target.net)));
 if(term)action('Buscar no esquema PDF',()=>{const q=$('pdf-query');if(q){if($('pdf-panel').hidden)document.querySelector('header button')?.focus();const view=document.querySelector('select[aria-label="Área de trabalho"]');if(view&&view.value==='board'){view.value='both';view.dispatchEvent(new Event('change'));}q.value=term;$('pdf-find').click();}});
 if(target.id)action('Registrar medição',()=>{selectPoint(target);const main=document.querySelector('main');if(main.classList.contains('board-panels-hidden'))document.querySelector('button[aria-pressed="false"]')?.focus();$('value').focus();});
 if(!contextMenu.children.length)return;contextMenu.hidden=false;contextMenu.style.left=Math.max(0,Math.min(innerWidth-contextMenu.offsetWidth,e.clientX))+'px';contextMenu.style.top=Math.max(0,Math.min(innerHeight-contextMenu.offsetHeight,e.clientY))+'px';
}
canvas.addEventListener('contextmenu',e=>{e.preventDefault();if(!drag?.moved)showContext(e);});
document.addEventListener('pointerdown',e=>{if(!contextMenu.contains(e.target))dismissContext();});document.addEventListener('keydown',e=>{if(e.key==='Escape')dismissContext();});
let longPressTimer;
canvas.addEventListener('pointerdown',e=>{clearTimeout(longPressTimer);if(e.pointerType==='touch'&&touches.size===1)longPressTimer=setTimeout(()=>{if(drag&&!drag.moved&&!pinch){drag.moved=true;showContext(e);}},550);});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>clearTimeout(longPressTimer));
canvas.addEventListener('pointermove',()=>{if(drag?.moved||pinch)clearTimeout(longPressTimer);});

canvas.addEventListener('pointerdown',e=>{
 if(!board||drag||![0,1,2].includes(e.button))return;
 e.preventDefault();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
 const p=pointerXY(e);drag={id:e.pointerId,...p,cx,cy,button:e.button,panOnly:spacePan||e.button!==0,moved:false};
 hideHover();if(drag.panOnly)canvas.classList.add('panning');
});
canvas.addEventListener('pointermove',e=>{
 const p=pointerXY(e);
 if(drag){
  if(e.pointerId!==drag.id)return;
  const dx=p.x-drag.x,dy=p.y-drag.y;
  if(!drag.moved&&Math.hypot(dx,dy)<4)return;
  drag.moved=true;canvas.classList.add('panning');
  const a=angle*Math.PI/180;cx=drag.cx-(Math.cos(a)*dx+Math.sin(a)*dy)*mirror/zoom;cy=drag.cy+(-Math.sin(a)*dx+Math.cos(a)*dy)/zoom;schedule();return;
 }
 hoverPos=p;if(hoverFrame)return;
 hoverFrame=requestAnimationFrame(()=>{hoverFrame=0;if(!hoverPos||drag)return;const {x,y}=hoverPos,p=hit(x,y),h=$('hover');h.hidden=!p||localStorage.getItem('upstation-hover-visible')==='false';if(p&&!h.hidden){h.textContent=hoverDescription(p);h.style.left=Math.max(0,Math.min(W-200,x+12))+'px';h.style.top=Math.max(0,Math.min(H-40,y+12))+'px';}});
});
canvas.addEventListener('pointerleave',hideHover);
canvas.addEventListener('pointerup',e=>finishDrag(e));
canvas.addEventListener('pointercancel',e=>finishDrag(e,true));
canvas.addEventListener('lostpointercapture',e=>finishDrag(e,true));
canvas.addEventListener('wheel',e=>{
 e.preventDefault();if(!board||drag)return;
 const p=pointerXY(e),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?H:1);
 hideHover();zoomAt(Math.exp(-Math.max(-180,Math.min(180,delta))*.0025),p.x,p.y);
},{passive:false});
canvas.addEventListener('keydown',e=>{
 if(!board)return;
 const key=e.key.toLowerCase();
 if(key===' '){spacePan=true;e.preventDefault();return;}
 const fn={f:fit,r:()=> $('rotate').click(),m:()=> $('mirror').click(),escape:clearSelection,'+':()=>zoomAt(1.3),'=':()=>zoomAt(1.3),'-':()=>zoomAt(1/1.3),'1':()=>setSide('TOP'),'2':()=>setSide('BOTTOM'),'0':()=>setSide('all')}[key];
 if(fn){e.preventDefault();fn();return;}
 if(['arrowleft','arrowright','arrowup','arrowdown'].includes(key)){e.preventDefault();const dx=key==='arrowleft'?-60:key==='arrowright'?60:0,dy=key==='arrowup'?-60:key==='arrowdown'?60:0,p=fromScreen(W/2+dx,H/2+dy);cx=p.x;cy=p.y;schedule();}
});
window.addEventListener('keyup',e=>{if(e.key===' ')spacePan=false;});
window.addEventListener('blur',()=>{spacePan=false;if(drag){drag=null;canvas.classList.remove('panning');}});
function layers(){const box=$('layers');box.replaceChildren();if(!board.layers.length)box.append(el('small','Sem camadas de cobre extraídas','muted'));for(const l of board.layers){let lab=el('label',undefined,'check'),c=el('input');c.type='checkbox';c.checked=enabled.has(l);c.onchange=()=>{if(c.checked)enabled.add(l);else enabled.delete(l);schedule();};let sw=el('span',undefined,'swatch');sw.style.background=color(l);lab.append(c,sw,document.createTextNode(board.layerNames?.[l]||(l===1?'1 · TOP':l===16?'16 · BOTTOM':'Camada '+l)));box.append(lab);}}
$('allLayers').onclick=()=>{if(board){enabled=new Set(board.layers);layers();schedule();}};$('noLayers').onclick=()=>{if(board){enabled.clear();layers();schedule();}};for(const id of ['vias','labels','silk'])$(id).onchange=schedule;
for(const id of ['bodies','pin-one','pin-numbers']){const key='upstation-bv:'+id;try{const saved=localStorage.getItem(key);if(saved!==null)$(id).checked=saved==='true';}catch{}$(id).onchange=()=>{try{localStorage.setItem(key,String($(id).checked));}catch{}schedule();};}
for(const id of ['pads','link-mode'])$(id).onchange=()=>{if(board)renderSelection();schedule();};
try{const saved=localStorage.getItem('upstation-bv:link-mode');if(['auto','always','netweb','constellation','off'].includes(saved))$('link-mode').value=saved==='always'?'netweb':saved;}catch{}
$('link-mode').addEventListener('change',()=>{try{localStorage.setItem('upstation-bv:link-mode',$('link-mode').value);}catch{}});
$('search').oninput=()=>{let box=$('results'),q=$('search').value.trim().toLowerCase();box.replaceChildren();box.hidden=!board||!q;if(!board||!q)return;let rows=[];for(const [id,n] of board.nets)if((n+' '+aliasFor('nets',n)).toLowerCase().includes(q))rows.push({exact:n.toLowerCase()===q,title:n+(aliasFor('nets',n)?' · '+aliasFor('nets',n):''),type:'NET',fn:()=>selectNet(id)});for(const p of board.parts)if((p.ref+' '+aliasFor('components',p.ref)).toLowerCase().includes(q))rows.push({exact:p.ref.toLowerCase()===q,title:p.ref+(aliasFor('components',p.ref)?' · '+aliasFor('components',p.ref):''),type:p.pins.length+' pinos · '+face(p),fn:()=>selectPart(p)});for(const p of board.pins){const key=(p.ref+'.'+p.pin).toLowerCase();if(key===q||q.includes('.')&&key.includes(q))rows.push({exact:key===q,title:pointLabel(p),type:netName(p.net),fn:()=>focusPoint(p)});}rows.sort((a,b)=>Number(b.exact)-Number(a.exact));for(const r of rows.slice(0,100)){let b=btn(r.title,()=>{r.fn();box.hidden=true;},'result');b.append(el('small',r.type));box.append(b);}if(!rows.length)box.append(el('small','Nenhum resultado','muted'));};
$('search').addEventListener('keydown',e=>{if(e.key==='Enter')$('results').querySelector('button')?.click();if(e.key==='Escape')$('results').hidden=true;});
$('search').addEventListener('focus',()=>{if($('search').value.trim()&&$('results').children.length)$('results').hidden=false;});
const settings=$('board-options'),settingsButton=$('board-settings');
function openSettings(open){settings.hidden=!open;settingsButton.setAttribute('aria-expanded',String(open));}
settingsButton.onclick=()=>openSettings(settings.hidden);
$('close-settings').onclick=()=>{openSettings(false);settingsButton.focus();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!settings.hidden){openSettings(false);settingsButton.focus();}});
document.addEventListener('pointerdown',e=>{if(!settings.hidden&&!settings.contains(e.target)&&!settingsButton.contains(e.target))openSettings(false);if(!$('results').hidden&&!$('results').contains(e.target)&&e.target!==$('search'))$('results').hidden=true;});
const colorFields={background:'Fundo',surface:'Superfície PCB',body:'Corpo dos componentes',normal:'Pads',net:'NET destacada',selected:'Pad selecionado',reference:'Referências',logical:'Ligações lógicas'};
const intensity={traces:1,logical:1,bodies:1};try{const saved=JSON.parse(localStorage.getItem('upstation-bv:intensity')||'{}');for(const k of Object.keys(intensity))if(Number.isFinite(saved[k]))intensity[k]=Math.max(0,Math.min(1,saved[k]));}catch{}
for(const [k,label] of Object.entries({traces:'Intensidade das trilhas não selecionadas',logical:'Intensidade das ligações lógicas',bodies:'Intensidade dos componentes não selecionados'})){const row=el('label',label),input=el('input');input.type='range';input.min='0';input.max='1';input.step='.05';input.value=intensity[k];input.setAttribute('aria-label',label);input.oninput=()=>{intensity[k]=Number(input.value);try{localStorage.setItem('upstation-bv:intensity',JSON.stringify(intensity));}catch{}schedule();};row.append(input);$('board-colors').append(row);}
const colorInputs=new Map();
try{const saved=JSON.parse(localStorage.getItem('upstation-bv:colors')||'{}');for(const key of Object.keys(colorFields))if(typeof saved?.[key]==='string'&&/^#[0-9a-f]{6}$/i.test(saved[key]))visualColors[key]=saved[key];}catch{}
function applyColors(){for(const [key,input] of colorInputs){input.value=visualColors[key];document.documentElement.style.setProperty('--bv-'+key,visualColors[key]);}try{localStorage.setItem('upstation-bv:colors',JSON.stringify(Object.fromEntries(Object.keys(colorFields).map(k=>[k,visualColors[k]]))));}catch{}schedule();}
for(const [key,label] of Object.entries(colorFields)){const row=el('label',label),input=el('input');input.type='color';input.id='color-'+key;input.setAttribute('aria-label',label);input.oninput=()=>{visualColors[key]=input.value;applyColors();};row.append(input);$('board-colors').append(row);colorInputs.set(key,input);}
$('reset-colors').onclick=()=>{visualColors={...boardColors};applyColors();};
const appearanceDialog=el('dialog'),appearancePanel=document.querySelector('.color-options');
appearanceDialog.setAttribute('aria-label','Aparência da placa');
const appearanceTitle=el('h2','Aparência da placa');
appearancePanel.open=true;appearancePanel.querySelector('summary').hidden=true;
appearanceDialog.append(appearanceTitle,appearancePanel,btn('Fechar',()=>appearanceDialog.close()));
document.body.append(appearanceDialog);
const appearanceButton=btn('Aparência',()=>{openSettings(false);appearanceDialog.showModal();});
appearanceButton.title='Configurar cores da placa e do fundo';
settingsButton.after(appearanceButton);
for(const [key,palette] of Object.entries({surface:['#292e28','#181818','#eeeeee','#205d3c','#244d78','#78282b'],background:['#424242','#181818','#777777','#dddddd','#ffffff']})){
 const input=colorInputs.get(key),row=el('div');row.style.cssText='display:flex;gap:6px;flex-wrap:wrap;margin:6px 0';
 for(const color of palette){const swatch=btn('',()=>{visualColors[key]=color;applyColors();});swatch.title=color;swatch.setAttribute('aria-label',colorFields[key]+' '+color);swatch.style.cssText='background:'+color+';width:28px;height:28px;border:1px solid #888';row.append(swatch);}
 input.parentElement.after(row);
}

applyColors();
const recorded = new Map();
function backupRecord(type, fields){
 const api=window.upstationLibrary;
 if(!api||!fingerprint)return;
 const hash=fingerprint,key=hash+':'+type,value=JSON.stringify({board:{sha256:hash,name},...fields},null,2);
 if(recorded.get(key)===value)return;
 recorded.set(key,value);
 api.writeRecord(hash,type,value).catch(error=>{
  if(recorded.get(key)===value)recorded.delete(key);
  status('Falha ao salvar registro técnico: '+error.message);
 });
}
async function recoverRecords(hash){
 const api=window.upstationLibrary;
 if(!api)return;
 for(const [type,prefix] of Object.entries(optionalRecords)){
  const key=prefix+hash;
  if(localStorage.getItem(key)!==null)continue;
  try{const record=await api.readRecord(hash,type);if(record?.board?.sha256===hash&&record.data!==undefined&&localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify(record.data));}catch(error){console.warn('Recuperação opcional:',error.message);}
 }
 const sessionKey='upstation-bv:'+hash,mappingKey='upstation-alias:'+hash;
 if(!localStorage.getItem(sessionKey)){
  const [measurement,diagnostic]=await Promise.all([api.readRecord(hash,'measurements'),api.readRecord(hash,'diagnostic')]);
  if((measurement||diagnostic)&&!localStorage.getItem(sessionKey)){
   localStorage.setItem(sessionKey,JSON.stringify({measures:measurement?.measurements,requests:diagnostic?.requests,symptom:diagnostic?.symptom}));
  }
 }
 if(!localStorage.getItem(mappingKey)){
  const map=await api.readRecord(hash,'mapping');
  if(map&&!localStorage.getItem(mappingKey))localStorage.setItem(mappingKey,JSON.stringify(map));
 }
}
const optionalRecords={notes:'upstation-notes:',markers:'upstation-markers:',injection:'upstation-injection:',knowledge:'upstation-knowledge:','repair-history':'upstation-repair-history:'};
function persist(){
 if(!fingerprint)return;
 for(const [type,prefix] of Object.entries(optionalRecords)){
  try{const raw=localStorage.getItem(prefix+fingerprint);if(raw!==null)backupRecord(type,{data:JSON.parse(raw)});}catch(error){console.warn('Registro opcional:',error.message);}
 }
 const symptom=$('symptom').value;
 try{localStorage.setItem('upstation-bv:'+fingerprint,JSON.stringify({measures,requests,symptom,view:{zoom,cx,cy,angle,mirror,side,enabled:[...enabled],pointId:selected?.id,net,part}}));}
 catch{status('Armazenamento local indisponível; exporte a sessão.');}
 backupRecord('measurements',{measurements:measures});
 backupRecord('diagnostic',{requests,symptom});
}
function locate(id){return board.pins.find(p=>p.id===id)||board.vias.find(p=>p.id===id);}
function normalizeRequest(r){if(!r||typeof r.instruction!=='string'||!r.instruction.trim())throw Error('Instrução inválida');const details=Object.fromEntries(['condition','measurementType'].filter(k=>typeof r[k]==='string').map(k=>[k,r[k]]));if(typeof r.net==='string'){const matches=[...board.nets].filter(([id,n])=>n===r.net);if(matches.length!==1)throw Error('NET inexistente ou ambígua: '+r.net);const [netId]=matches[0];if(!board.pins.some(p=>p.net===netId)&&!board.vias.some(p=>p.net===netId))throw Error('NET sem pontos de medição');return {netId,net:r.net,instruction:r.instruction,...details};}if(!locate(r.pointId))throw Error('Ponto inexistente: '+r.pointId);return {pointId:r.pointId,instruction:r.instruction,...details};}
function history(){let h=$('history');h.replaceChildren();h.append(el('h2','Medições ('+measures.length+')'));for(const m of [...measures].reverse()){let item=el('div',undefined,'measurement');item.append(btn(m.ref+' · '+m.pin,()=>{let p=locate(m.pointId);if(p)focusPoint(p);},'point'),btn('×',()=>{measures=measures.filter(a=>a.id!==m.id);persist();history();schedule();}),el('small',(m.kind==='reference'?'Referência · ':'')+m.value+' '+m.unit+(m.injection?.voltageV!=null?' @ '+m.injection.voltageV+' V injetados':'')+' · '+m.type+' · '+m.condition+(m.notes?' · '+m.notes:'')));h.append(item);}let r=$('requests');r.replaceChildren();if(requests.length)r.append(el('h2','Roteiro ('+requests.length+')'));for(const t of requests){let p=locate(t.pointId);if(t.netId!=null&&board.nets.has(t.netId))r.append(btn(netName(t.netId)+' · '+t.instruction,()=>selectNet(t.netId),'point target'));else if(p)r.append(btn(pointLabel(p)+' · '+(t.instruction||'Medir'),()=>focusPoint(p),'point target'));}}
const hoverToggle=el('input');hoverToggle.type='checkbox';hoverToggle.checked=localStorage.getItem('upstation-hover-visible')!=='false';const hoverLabel=el('label','Mostrar informações ao passar o mouse ');hoverLabel.append(hoverToggle);$('labels').parentElement.after(hoverLabel);hoverToggle.onchange=()=>{localStorage.setItem('upstation-hover-visible',String(hoverToggle.checked));hideHover();};
const injectionOption=new Option('Consumo por injeção','Consumo por injeção');$('type').add(injectionOption);$('type').add(new Option('Amplitude'));for(const u of ['A','mA','µA','Vpp'])$('unit').add(new Option(u));
const injectionFields=el('fieldset');injectionFields.hidden=true;injectionFields.append(el('legend','Condições de injeção (opcionais)'));
for(const [id,label] of [['injection-voltage','Tensão aplicada (V)'],['injection-limit','Limite de corrente (A)'],['injection-polarity','Polaridade / referência']]){const l=el('label',label),i=el('input');i.id=id;i.placeholder='Não informado';if(id!=='injection-polarity')i.inputMode='decimal';l.append(i);injectionFields.append(l);}
$('notes').before(injectionFields);
const useInjectionDefault=btn('Usar tensão cadastrada',()=>{const d=injectionDefaults(),v=(net!==null&&Object.hasOwn(d.nets||{},netName(net))?d.nets[netName(net)]:d.board);if(v==null){status('Nenhuma tensão cadastrada');return;}$('injection-voltage').value=v;});useInjectionDefault.type='button';injectionFields.append(useInjectionDefault);
const recordKind=el('select');recordKind.id='measurement-kind';recordKind.add(new Option('Medição realizada','observed'));recordKind.add(new Option('Valor de referência','reference'));const kindLabel=el('label','Registro');kindLabel.append(recordKind);$('measure').prepend(kindLabel);
function injectionData(){const out={};for(const [id,key] of [['injection-voltage','voltageV'],['injection-limit','currentLimitA'],['injection-polarity','polarity']]){const raw=$(id).value.trim();if(!raw)continue;if(key==='polarity'){out[key]=raw;continue;}const n=Number(raw.replace(',','.'));if(!Number.isFinite(n)||key==='currentLimitA'&&n<0)throw Error('Valor de injeção inválido: '+raw);out[key]=n;}return out;}
$('type').onchange=()=>{$('unit').value=({Tensão:'V',Resistência:'Ω','Modo diodo':'V',Frequência:'MHz',Continuidade:'—',Observação:'—',Amplitude:'Vpp','Consumo por injeção':'mA'})[$('type').value];injectionFields.hidden=$('type').value!=='Consumo por injeção';if($('type').value==='Resistência'||$('type').value==='Modo diodo'||$('type').value==='Continuidade')$('condition').value='Desligado / sem energia';};
$('measure').onsubmit=e=>{e.preventDefault();if(!selected||!$('value').value.trim())return;let p=selected,extra={kind:recordKind.value};if($('type').value==='Consumo por injeção'){try{extra.injection=injectionData();}catch(e){status(e.message);return;}}measures.push({...extra,id:crypto.randomUUID(),pointId:p.id,ref:p.ref||'VIA',pin:p.pin||p.id,net:netName(p.net),netId:p.net,side:face(p),xMil:board.unit==='nativo'?null:p.x,yMil:board.unit==='nativo'?null:p.y,...(board.unit==='nativo'?{xNative:p.x,yNative:p.y}:{}),type:$('type').value,value:$('value').value.trim(),unit:$('unit').value,condition:$('condition').value,notes:$('notes').value,time:new Date().toISOString()});if(recordKind.value==='observed')requests=requests.filter(r=>r.netId!=null?r.netId!==p.net:r.pointId!==p.id);$('value').value='';$('notes').value='';persist();history();schedule();status('Medição registrada localmente');};
$('symptom').oninput=persist;
function exportData(){if(!board)throw Error('Abra uma placa primeiro');let ids=new Set(measures.map(m=>m.netId).filter(Boolean));if(net!==null)ids.add(net);return {schema:'upstation-boardview-session/v1',board:{name,sha256:fingerprint,format:board.format,coordinateSystem:board.coordinateSystem||'XZZ exported native mils, side inferred from external copper geometry'},symptom:$('symptom').value,selection:{net:net!==null?netName(net):null,component:part,pointId:selected?.id||null},measurements:measures,technicalNotes:technicalNotes(),technicalMarkers:technicalMarkers(),injectionDefaults:injectionDefaults(),aliases,requests,netContext:[...ids].map(id=>({id,name:netName(id),segments:board.traces.filter(t=>t.net===id).length,vias:board.vias.filter(v=>v.net===id).map(v=>({id:v.id,xMil:board.unit==='nativo'?null:v.x,yMil:board.unit==='nativo'?null:v.y,...(board.unit==='nativo'?{xNative:v.x,yNative:v.y}:{}),from:v.from,to:v.to})),pads:board.pins.filter(p=>p.net===id).map(p=>({pointId:p.id,ref:p.ref,pin:p.pin,side:p.side,xMil:board.unit==='nativo'?null:p.x,yMil:board.unit==='nativo'?null:p.y,...(board.unit==='nativo'?{xNative:p.x,yNative:p.y}:{})}))})),componentContext:part?board.pins.filter(p=>p.ref===part).map(p=>({pointId:p.id,ref:p.ref,pin:p.pin,net:netName(p.net),xMil:board.unit==='nativo'?null:p.x,yMil:board.unit==='nativo'?null:p.y,...(board.unit==='nativo'?{xNative:p.x,yNative:p.y}:{}),side:p.side})):[]};}
$('export').onclick=()=>{try{const data=exportData(),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=el('a');a.href=url;a.download=name.replace(/\.[^.]+$/,'')+'-diagnostico.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}catch(e){status(e.message);}};
function compactContext(data){
 const {board,symptom,selection,measurements,requests,netContext,componentContext}=data;
 const brief=measurements.map(({pointId,ref,pin,net,type,value,unit,condition,notes})=>({pointId,ref,pin,net,type,value,unit,condition,...(notes?{notes}:{})}));
 return {board:{name:board.name,sha256:board.sha256},symptom,selection,measurements:brief,requests,
  nets:netContext.map(({name,pads})=>({name,total:pads.length,examples:pads.slice(0,8).map(({pointId,ref,pin})=>({pointId,ref,pin}))})),
  component:{total:componentContext.length,examples:componentContext.slice(0,24).map(({pointId,ref,pin,net})=>({pointId,ref,pin,net}))}};
}
export function boardSearchTerm(){return selected?.ref?(selected.ref+'.'+selected.pin):net!==null?netName(net):part||$('search').value.trim();}
$('copy').onclick=async()=>{try{let data=exportData();await navigator.clipboard.writeText('Analise o diagnóstico abaixo. Sugira testes usando apenas referências/pinos confirmados nos dados; se faltar informação, solicite a NET ou componente. Para criar um roteiro, retorne JSON com board.sha256 e requests [{net, instruction}] ou [{pointId, instruction}]. Não suponha tensões esperadas sem evidência.\n'+JSON.stringify(compactContext(data)));status('Copiado! Cole na conversa do ChatGPT.');}catch(e){status('Não foi possível copiar; use Exportar JSON.');}};
$('import').onchange=async e=>{try{if(!board)throw Error('Abra a placa primeiro');const activeFingerprint=fingerprint;const d=JSON.parse(await e.target.files[0].text());if(fingerprint!==activeFingerprint)throw Error('A placa mudou durante a importação');if(d.board?.sha256!==fingerprint)throw Error('Roteiro não corresponde ao arquivo aberto (SHA-256).');let next=[];for(const r of d.requests||[]){next.push(normalizeRequest(r));}if(Array.isArray(d.measurements)){for(const m of d.measurements){let p=locate(m.pointId);if(!p||m.netId!==p.net||String(m.ref)!==String(p.ref||'VIA')||String(m.pin)!==String(p.pin||p.id))throw Error('Medição não corresponde ao pad original.');}const merged=new Map(measures.map(m=>[m.id,m]));for(const m of d.measurements){if(typeof m.id!=='string'||!m.id)throw Error('ID de medição inválido');if(!merged.has(m.id))merged.set(m.id,m);}measures=[...merged.values()];}if(Array.isArray(d.requests))requests=next;if(typeof d.symptom==='string')$('symptom').value=d.symptom;persist();history();schedule();status('Roteiro / sessão importado');}catch(err){status(err.message);}finally{e.target.value='';}};
let cancelDecode=null;
const boardTabs=new Map();
let tabSwitching=false;
async function compareBoardTabs(){
 if(!board||boardTabs.size<2){status('Abra duas placas para comparar.');return;}
 const left=board,leftHash=fingerprint,leftName=name;
 const dialog=el('dialog'),choice=el('select'),result=el('div');
 dialog.style.cssText='width:min(1100px,94vw);max-height:90vh;overflow:auto';
 for(const [hash,file] of boardTabs)if(hash!==leftHash){const o=el('option',file.name);o.value=hash;choice.append(o);}
 const query=el('input');query.placeholder='Referência ou NET original (opcional)';
 let decoder=null,closed=false,seq=0;
 async function compare(){
  const run=++seq;decoder?.terminate();result.textContent='Lendo placa de comparação…';
  try{
   const file=boardTabs.get(choice.value);if(!file)throw Error('Aba fechada');
   const bytes=await file.arrayBuffer();if(closed||run!==seq)return;
   const w=decoder=new Worker('worker.js',{type:'module'});
   const data=await new Promise((resolve,reject)=>{w.onmessage=e=>resolve(e.data);w.onerror=()=>reject(Error('Falha no decodificador'));w.postMessage({bytes,name:file.name,key:''},[bytes]);}).finally(()=>w.terminate());
   if(closed||run!==seq)return;if(data.error)throw Error(data.error);
   const right=data.board;result.replaceChildren();
   const columns=el('div');columns.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px';
   const q=query.value.trim().toLowerCase();
   function panel(b,label){
    const box=el('section'),c=el('canvas');c.width=650;c.height=420;c.style.cssText='width:100%;background:#424242';
    const g=c.getContext('2d'),bounds=b.bounds,z=fitScale(bounds,650,420,0),cam={cx:(bounds.minX+bounds.maxX)/2,cy:(bounds.minY+bounds.maxY)/2,zoom:z,angle:0,mirror:1,W:650,H:420};
    const pxy=p=>worldToScreen(p,cam);
    g.fillStyle=visualColors.surface;g.fillRect(0,0,650,420);
    for(const p of b.pins){const v=pxy(p),match=q&&(String(p.ref).toLowerCase()===q||String(b.nets.get(p.net)||'').toLowerCase()===q);g.fillStyle=match?'#ffca55':'#92998e';g.fillRect(v.x-1,v.y-1,match?5:2,match?5:2);}
    box.append(el('h3',label),c,el('p',b.parts.length+' componentes · '+b.pins.length+' pads · '+b.nets.size+' NETs'));
    if(q){const matches=b.pins.filter(p=>String(p.ref).toLowerCase()===q||String(b.nets.get(p.net)||'').toLowerCase()===q);box.append(el('p',matches.length+' pads correspondentes'));for(const p of matches.slice(0,200))box.append(el('div',p.ref+'.'+p.pin+' · '+(b.nets.get(p.net)||'Sem NET')));}
    return box;
   }
   columns.append(panel(left,leftName),panel(right,file.name));result.append(columns);
   const a=new Set(left.parts.map(p=>p.ref)),b=new Set(right.parts.map(p=>p.ref));result.append(el('p','Referências em comum: '+[...a].filter(x=>b.has(x)).length+' · Exclusivas da primeira: '+[...a].filter(x=>!b.has(x)).length+' · Exclusivas da segunda: '+[...b].filter(x=>!a.has(x)).length));
  }catch(e){if(!closed&&run===seq)result.textContent=e.message;}
 }
 dialog.append(el('h2','Comparar placas'),choice,query,btn('Comparar',compare),btn('Fechar',()=>dialog.close()),result);document.body.append(dialog);dialog.addEventListener('close',()=>{closed=true;seq++;decoder?.terminate();dialog.remove();},{once:true});dialog.showModal();compare();
}
function renderBoardTabs(){
 boardTabStrip.replaceChildren();
 for(const [hash,file] of boardTabs){
  const group=el('span');group.style.cssText='display:inline-flex;align-items:center;gap:2px;flex-shrink:0';
  const open=btn(file.name,async()=>{if(hash===fingerprint||tabSwitching)return;tabSwitching=true;try{await openFile(file,'',true);}finally{tabSwitching=false;renderBoardTabs();}});
  open.setAttribute('aria-pressed',String(hash===fingerprint));open.title=file.name;
  const close=btn('×',async()=>{if(tabSwitching)return;if(hash===fingerprint){await closeActiveTab();}else{boardTabs.delete(hash);renderBoardTabs();}});
  close.setAttribute('aria-label','Fechar '+file.name);group.append(open,close);boardTabStrip.append(group);
 }
 if(boardTabs.size>1)boardTabStrip.append(btn('Comparar placas',compareBoardTabs));
 boardTabStrip.hidden=!boardTabs.size;
}
async function closeActiveTab(){
 const hash=fingerprint;boardTabs.delete(hash);
 const next=[...boardTabs.values()].at(-1);
 if(next){tabSwitching=true;try{const result=await openFile(next,'',true);if(!result)await clearActiveBoard();}finally{tabSwitching=false;}}
 else await clearActiveBoard();
 renderBoardTabs();
}
export async function openFile(f,key='',switching=false){
 if(!f)return null;
 if(f.size>100*1024*1024){status('Limite: 100 MB');return null;}
 persist();
 const seq=++loadSeq;
 cancelDecode?.();worker?.terminate();
 $('loading').hidden=false;status('Lendo '+f.name);
 try{
  const bytes=await f.arrayBuffer(),hash=await crypto.subtle.digest('SHA-256',bytes);
  if(seq!==loadSeq)return null;
  const fp=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
  const decoder=worker=new Worker('worker.js',{type:'module'});
  const decoded=await new Promise(resolve=>{
   cancelDecode=()=>resolve(null);
   decoder.onmessage=e=>resolve(e.data);
   decoder.onerror=()=>resolve({error:'Falha ao carregar decodificador local'});
   decoder.postMessage({bytes,name:f.name,key},[bytes]);
  }).finally(()=>decoder.terminate());
  if(seq!==loadSeq)return null;
  cancelDecode=null;$('loading').hidden=true;
  if(!decoded)return null;
  if(decoded.error){
   status(decoded.error);
   if(decoded.code==='key-required'){
    const k=await askText('Arquivo criptografado. Se possuir uma chave RC6 autorizada (44 palavras hexadecimais), informe-a aqui. A chave não será salva.');
    if(k&&seq===loadSeq)return openFile(f,k,switching);
   }
   return null;
  }
  try{await recoverRecords(fp);}catch(error){console.warn(error.message);}
  if(seq!==loadSeq)return null;
  board=decoded.board;buildIndexes();name=f.name;fingerprint=fp;loadAliases();renderKnowledge();if(!key&&!new URLSearchParams(location.search).has('demo'))cacheBoard(f).catch(()=>status('Não foi possível salvar o arquivo para recuperação automática.'));selected=null;net=null;part=null;angle=0;mirror=1;side='all';$('mirror').setAttribute('aria-pressed','false');enabled=new Set(board.layers);measures=[];requests=[];$('symptom').value='';try{let m=JSON.parse(localStorage.getItem('upstation-bv:'+fp)||'{}');measures=m.measures||[];requests=m.requests||[];$('symptom').value=m.symptom||'';}catch{}$('filename').textContent=name;$('empty').hidden=true;$('search').value='';$('results').replaceChildren();$('stats').textContent=board.parts.length+' componentes · '+board.pins.length+' pads · '+board.nets.size+' NETs · '+board.traces.length+' segmentos · '+board.vias.length+' vias';layers();renderSelection();history();setSide(board.aligned&&board.pins.some(p=>p.side==='TOP')?'TOP':'all',true);try{const v=JSON.parse(localStorage.getItem('upstation-bv:'+fp)||'{}').view;if(v&&Number.isFinite(v.zoom)&&v.zoom>0&&Number.isFinite(v.cx)&&Number.isFinite(v.cy)){setSide(['all','TOP','BOTTOM'].includes(v.side)?v.side:'all');zoom=v.zoom;cx=v.cx;cy=v.cy;angle=v.angle||0;mirror=v.mirror===-1?-1:1;$('mirror').setAttribute('aria-pressed',String(mirror===-1));updateFitScale();enabled=new Set((v.enabled||board.layers).filter(l=>board.layers.includes(l)));selected=locate(v.pointId)||null;net=board.nets.has(v.net)?v.net:null;part=board.parts.some(p=>p.ref===v.part)?v.part:null;layers();renderSelection();schedule();}}catch{}status(board.warnings.join(' · ')||'Placa carregada · faces inferidas pela geometria');
 window.dispatchEvent(new Event('upstation-board-ready'));
 boardTabs.set(fp,f);renderBoardTabs();
 if(!switching&&!new URLSearchParams(location.search).has('demo'))window.dispatchEvent(new CustomEvent('upstation-document-opened',{detail:f}));
 return fp;
 }catch(err){if(seq===loadSeq){$('loading').hidden=true;status(err.message);}return null;}
}

$('file').onchange=e=>{openFile(e.target.files[0]);e.target.value='';};vp.ondragover=e=>e.preventDefault();vp.ondrop=e=>{e.preventDefault();openFile(e.dataTransfer.files[0]);};
resize();

// Explicit QA-only demo, generated from the synthetic parser test; not a real board.
if(new URLSearchParams(location.search).get("demo")==="1"){const raw=Uint8Array.from(atob("WFpaUENCIFYxLjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAAAAAAABUBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAO0AAAAFHAAAAAEAAACghgEAQA0DAEANAwBADQMAQJwAAAEAAAAFHAAAABAAAADAJwkAQA0DAGCuCgBADQMAQJwAAAEAAAACIAAAAKCGAQBADQMAMHUAABAnAAABAAAAEAAAAAEAAAAAAAAAB4EAAAAfJl+q2UxqKmqBIp/J7EklaoEin8nsSSVodowmveQmfmqBIp/J7EklaoEin8nsSSVqgSKfyexJJe8gobdLTjiWa+760RlDdkho+M5jw84RlWqBIp/J7Eklinl2EVDRazw8ceAcvjELKVQabmsZCwgKzgqcu/1HCAI5xoOWtrzMfgAAAAAADAAAAAwAAAABAAAAVkNDMQ=="),c=>c.charCodeAt(0));openFile(new File([raw],"synthetic-demo.pcb"));}

window.addEventListener('pagehide',persist);
const pasteButton=btn('Colar roteiro do ChatGPT',async()=>{try{if(!board)throw Error('Abra uma placa primeiro');const raw=await navigator.clipboard.readText();const d=JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''));if(d.board?.sha256!==fingerprint)throw Error('Roteiro de outra placa');if(!Array.isArray(d.requests))throw Error('Roteiro inválido');const next=d.requests.map(normalizeRequest);requests=next;persist();history();schedule();status('Roteiro colado');}catch(e){status(e.message);}});$('import').parentElement.after(pasteButton);

function sessionDB(){return new Promise((resolve,reject)=>{const q=indexedDB.open('upstation-boardview',1);q.onupgradeneeded=()=>q.result.createObjectStore('session');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
async function cacheBoard(file){const db=await sessionDB();try{await new Promise((resolve,reject)=>{const tx=db.transaction('session','readwrite');tx.objectStore('session').put({file,name:file.name},'last');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}}
async function clearCachedBoard(){const db=await sessionDB();try{await new Promise((resolve,reject)=>{const tx=db.transaction('session','readwrite');tx.objectStore('session').delete('last');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}}
async function clearActiveBoard(){
 persist();clearTimeout(saveTimer);++loadSeq;cancelDecode?.();cancelDecode=null;worker?.terminate();worker=null;
 board=null;spatial=null;surfaceBoard=null;surfaceLoops=[];logicalCache=null;fingerprint='';name='';selected=null;net=null;part=null;measures=[];requests=[];enabled.clear();drag=null;touches.clear();pinch=null;
 $('filename').textContent='Nenhuma placa aberta';$('empty').hidden=false;$('loading').hidden=true;$('search').value='';$('results').replaceChildren();$('results').hidden=true;$('layers').replaceChildren();$('stats').textContent='Abra um arquivo de boardview.';$('selection').textContent='Clique em um pad, via ou trilha.';$('netpoints').replaceChildren();$('logical-note').hidden=true;$('history').replaceChildren();$('requests').replaceChildren();$('symptom').value='';$('value').value='';$('notes').value='';$('save').disabled=true;closeBoardButton.hidden=true;renderKnowledge();hideHover();updateZoomLabel();schedule();
 try{await clearCachedBoard();status('Placa fechada');}catch{status('Placa fechada; falha ao limpar recuperação local.');}
}
const closeBoardButton=btn('×',closeActiveTab);
closeBoardButton.id='close-board';closeBoardButton.title='Fechar boardview';closeBoardButton.setAttribute('aria-label','Fechar boardview');closeBoardButton.hidden=true;const filenameGroup=el('span');filenameGroup.style.cssText='display:inline-flex;align-items:center;gap:6px;min-width:0';$('filename').before(filenameGroup);filenameGroup.append($('filename'),closeBoardButton);
const boardTabStrip=el('div');boardTabStrip.setAttribute('aria-label','Placas abertas');boardTabStrip.style.cssText='display:flex;gap:4px;overflow-x:auto;max-width:100%;padding:4px';boardTabStrip.hidden=true;document.querySelector('.workspace').prepend(boardTabStrip);
window.addEventListener('upstation-board-ready',()=>{closeBoardButton.hidden=!board;});
async function restoreBoard(){const db=await sessionDB();try{const saved=await new Promise((resolve,reject)=>{const q=db.transaction('session').objectStore('session').get('last');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});if(saved&&!board&&!loadSeq)openFile(new File([saved.file],saved.name));}finally{db.close();}}
let aliases={components:{},nets:{}};
function loadAliases(){try{aliases=JSON.parse(localStorage.getItem('upstation-alias:'+fingerprint)||'{}')||{};}catch{aliases={};}aliases.components=aliases.components||{};aliases.nets=aliases.nets||{};}
function aliasFor(kind,key){return Object.hasOwn(aliases[kind]||{},key)?aliases[kind][key]:'';}
const mappingInput=el('input');mappingInput.type='file';mappingInput.accept='.json';mappingInput.hidden=true;
const mappingButton=btn('Importar nomes / referências',()=>mappingInput.click());
$('import').parentElement.after(mappingButton,mappingInput);
function importMapping(d,automatic=false){
 if(!board)throw Error('Abra uma placa primeiro');
 if(d.board?.sha256!==fingerprint)throw Error('Mapeamento de outra placa');const next={components:Object.create(null),nets:Object.create(null)};for(const kind of ['components','nets']){if(d[kind]!==undefined&&(!d[kind]||typeof d[kind]!=='object'||Array.isArray(d[kind])))throw Error('Mapa inválido: '+kind);for(const [k,v] of Object.entries(d[kind]||{})){if(typeof v!=='string'||!v.trim()||v.length>200)throw Error('Nome inválido: '+k);if(!(kind==='components'?board.parts.some(p=>p.ref===k):[...board.nets.values()].includes(k)))throw Error('Referência original inexistente: '+k);next[kind][k]=v.trim();}}const storageKey='upstation-alias:'+fingerprint;
 if(automatic&&localStorage.getItem(storageKey)){const previous=JSON.parse(localStorage.getItem(storageKey));for(const kind of ['components','nets'])for(const [k,v] of Object.entries(previous[kind]||{})){if(Object.hasOwn(next[kind],k)&&next[kind][k]!==v)throw Error('Mapeamento local diferente; preserve a edição existente');next[kind][k]=v;}}
 localStorage.setItem(storageKey,JSON.stringify(next));aliases=next;backupRecord('mapping',next);renderSelection();$('search').oninput();schedule();
}
mappingInput.id='mapping-input';
mappingInput.onchange=async()=>{try{const hash=fingerprint;const d=JSON.parse(await mappingInput.files[0].text());if(hash!==fingerprint)throw Error('A placa mudou durante a importação');importMapping(d);status('Mapeamento local importado');}catch(e){status(e.message);}finally{mappingInput.value='';}};

if(!new URLSearchParams(location.search).has('demo'))restoreBoard().catch(()=>status('Não foi possível recuperar o último arquivo local.'));

const knowledgeInput=el('input');knowledgeInput.type='file';knowledgeInput.accept='.json';knowledgeInput.hidden=true;
const knowledgePanel=el('div');const knowledgeButton=btn('Importar conhecimento técnico',()=>knowledgeInput.click());
$('import').parentElement.after(knowledgeButton,knowledgeInput,knowledgePanel);
function validateKnowledge(d){
 if(!board||d?.version!==1||!['start-sequence','reference-measurements','repair-history','ic-diagnostic'].includes(d.kind)||typeof d.title!=='string'||!Array.isArray(d.entries)||d.entries.length>2000)throw Error('Arquivo técnico inválido');
 if(d.board?.sha256!==fingerprint)throw Error('Conhecimento sem vínculo confirmado com esta placa');
 if(d.kind==='ic-diagnostic'&&(typeof d.component!=='string'||!d.component.trim()))throw Error('CI não informado');
 for(const e of d.entries){
 if(typeof e.instruction!=='string'||!e.instruction.trim()||!['inferred','documented','repair-observed','validated'].includes(e.status)||!Array.isArray(e.evidence)||!e.evidence.length||!e.evidence.every(v=>typeof v==='string'&&v.trim()))throw Error('Etapa técnica inválida');
 if(e.reference!==undefined&&(typeof e.reference!=='string'||!(board.parts.some(p=>p.ref===e.reference)||board.pins.some(p=>p.ref+'.'+p.pin===e.reference))))throw Error('Referência não confirmada: '+e.reference);
 if(e.net!==undefined&&(typeof e.net!=='string'||[...board.nets.values()].filter(n=>n===e.net).length!==1))throw Error('NET não confirmada: '+e.net);
 }
 return d;
}
function editKnowledge(existing){
 if(!board||!fingerprint)return;
 const hash=fingerprint,dialog=el('dialog'),form=el('form');form.method='dialog';
 const field=(label,value='')=>{const wrap=el('label',label),input=el('input');input.value=value;wrap.append(input);form.append(wrap);return input;};
 const title=field('Título',existing?.title||'');
 const kind=el('select');for(const [value,label] of [['start-sequence','Sequência de start'],['reference-measurements','Medições de referência'],['repair-history','Histórico de reparos'],['ic-diagnostic','Diagnóstico de CI']]){const o=el('option',label);o.value=value;kind.append(o);}kind.value=existing?.kind||'start-sequence';form.append(kind);
 const component=field('CI (quando aplicável)',existing?.component||'');
 const entries=el('div');form.append(entries);
 const rows=[];
 function add(e={}){
  const row=el('fieldset'),inputs={};
  for(const [key,label] of [['instruction','Instrução / relato'],['reference','Componente ou pad'],['net','NET original'],['condition','Condição'],['expected','Valor esperado'],['observed','Valor observado'],['evidence','Fonte / evidência']]){
   const l=el('label',label),i=el('input');i.value=key==='evidence'?(e.evidence||[]).join('; '):(e[key]||'');l.append(i);row.append(l);inputs[key]=i;
  }
  const state=el('select');for(const v of ['inferred','documented','repair-observed','validated']){const o=el('option',v);o.value=v;state.append(o);}state.value=e.status||'repair-observed';row.append(state);
  const item={row,inputs,state};rows.push(item);row.append(btn('Remover etapa',()=>{rows.splice(rows.indexOf(item),1);row.remove();}));entries.append(row);
 }
 for(const e of existing?.entries||[{}])add(e);
 form.append(btn('Adicionar etapa',()=>add()),btn('Cancelar',()=>dialog.close()),btn('Salvar',()=>{
  try{
   if(hash!==fingerprint)throw Error('Placa alterada');
   const d={version:1,kind:kind.value,title:title.value.trim(),board:{sha256:hash},entries:rows.map(({inputs,state})=>{const e={status:state.value};for(const [k,i] of Object.entries(inputs)){const v=i.value.trim();if(k==='evidence')e.evidence=v.split(';').map(x=>x.trim()).filter(Boolean);else if(v)e[k]=v;}return e;})};
   if(kind.value==='ic-diagnostic')d.component=component.value.trim();
   if(!d.title||!d.entries.length)throw Error('Informe título e pelo menos uma etapa');
   validateKnowledge(d);
   const key='upstation-knowledge:'+hash,docs=JSON.parse(localStorage.getItem(key)||'[]');
   const remaining=docs.filter(v=>!existing||v.kind!==existing.kind||v.title!==existing.title);
   if(remaining.some(v=>v.kind===d.kind&&v.title===d.title))throw Error('Já existe um registro com esse título');
   localStorage.setItem(key,JSON.stringify([...remaining,d]));persist();renderKnowledge();dialog.close();
  }catch(e){status(e.message);}
 }));
 dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}
function renderKnowledge(){
 knowledgePanel.replaceChildren();
 if(!fingerprint)return;
 knowledgePanel.append(btn('Novo registro técnico',()=>editKnowledge()));
 let docs;try{docs=JSON.parse(localStorage.getItem('upstation-knowledge:'+fingerprint)||'[]');}catch{return;}
 for(const d of docs){try{validateKnowledge(d);}catch{continue;}
 const details=el('details');details.append(el('summary',d.title),btn('Editar registro',()=>editKnowledge(d)));
 for(const e of d.entries){const row=el('div',undefined,'measurement');
 row.append(el('small',e.status+' · '+e.instruction+(e.condition?' · '+e.condition:'')+(e.expected?' · Esperado: '+e.expected:'')+(e.observed?' · Observado: '+e.observed:'')),el('small','Fonte: '+e.evidence.join('; ')));
 if(e.reference)row.append(btn(e.reference,()=>{const p=board.parts.find(p=>p.ref===e.reference);if(p)selectPart(p);else status('Localize o pad pela busca: '+e.reference);},'point'));
 if(e.net)row.append(btn(e.net,()=>{const match=[...board.nets].find(([id,n])=>n===e.net);if(match)selectNet(match[0]);},'point'));
 details.append(row);}
 knowledgePanel.append(details);}
}
function importKnowledge(d,automatic=false){
 validateKnowledge(d);
 const key='upstation-knowledge:'+fingerprint,docs=JSON.parse(localStorage.getItem(key)||'[]');
 const prior=docs.find(v=>v.kind===d.kind&&v.title===d.title);
 if(automatic&&prior&&JSON.stringify(prior)!==JSON.stringify(d))throw Error('Registro local diferente; preserve a edição existente');
 localStorage.setItem(key,JSON.stringify([...docs.filter(v=>v.kind!==d.kind||v.title!==d.title),d]));
 renderKnowledge();
}
knowledgeInput.id='knowledge-input';
knowledgeInput.onchange=async()=>{try{const hash=fingerprint;const d=JSON.parse(await knowledgeInput.files[0].text());if(hash!==fingerprint)throw Error('Placa alterada');importKnowledge(d);status('Conhecimento técnico importado');}catch(e){status(e.message);}finally{knowledgeInput.value='';}};
export function importEquipmentRecords(hash,records){
 if(!board||hash!==fingerprint)throw Error('Placa alterada');
 const warnings=[];let imported=0;
 for(const rec of records){try{
  if(rec.data.kind)importKnowledge(rec.data,true);
  else importMapping(rec.data,true);
  imported++;
 }catch(e){warnings.push(rec.name+': '+e.message);}}
 window.dispatchEvent(new Event('upstation-board-ready'));
 return {warnings,imported};
}
export function activeBoardHash(){return fingerprint;}
export function exactBoardTarget(term,activate=false){
 if(!board||typeof term!=='string'||!term.trim())return false;
 const q=term.trim().toLowerCase(),matches=[];
 for(const p of board.parts)if([p.ref,aliasFor('components',p.ref)].some(n=>n.toLowerCase()===q))matches.push(()=>selectPart(p));
 for(const [id,n] of board.nets)if([n,aliasFor('nets',n)].some(x=>x.toLowerCase()===q))matches.push(()=>selectNet(id));
 if(matches.length!==1)return false;
 if(activate)matches[0]();
 return true;
}
