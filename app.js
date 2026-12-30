import {buildRepairJournal,searchRepairJournal,journalReadingText,journalCaseText} from './repair-journal.js';
import {measurementTypes,methodMeasurementRows,savedMeasurementRows,selectPadMeasurements,padMeasurementLayout,numericReference,measurementPhase} from './pad-measurements.js';
import {emptyTechnical,validateTechnical,mergeTechnical,previewTechnicalBatch,correctionIndex,technicalSchema,missingRouteUpdates,restoreMissingRoutes,diagnosticSnapshot,formatDiagnosticSection,diagnosticSessionSections,formatDiagnosticSession,repairOutcomeLabel,updateRepairOutcome,migrateDiagnosticActivity} from './technical-knowledge.js';
import {mountTechnical} from './technical-ui.js';
import {routeId,routeTitle,stepState,setStepState,routeGroups,importRoutes} from './route-state.js';
import {closedOutlineLoops} from './board-surface.js';
import { getAttachments, saveAttachment, deleteAttachment, saveDownload, createTechnicalBackup, readTechnicalBackup, restoreTechnicalBackup, measurementsForCase, mergeRepairCaseRecords, validateLocalRecovery } from './technical-store.js';
import { openComparison } from './comparison.js';
import {componentGeometry,explicitFirstPin,polygonContains,firstPinTriangle} from './footprints.js';
import {boardColors,legacyBoardColors,componentBodyColors,componentBodyColor,largePadOpacity,pointTone,showLogical,logicalConnections,traceOpacity,visualTraceWidth,relatedNetCandidates,groundDisplayName,noConnectDisplayName,referenceFontSize,pulseStyle,pulseAllowed} from './visualization.js';
import { askText } from './ui-dialog.js';
import {worldToScreen,screenToWorld,fitScale,anchoredZoom,screenBounds,buildSpatialIndex,lineBounds,pointBounds,buildBoardSearch,pointListWindow,defaultBottomMirror,faceMirror,nextFace,padHitScore} from './navigation.js';
let activeDiagnosticOverlay=null;
const $=id=>document.getElementById(id), canvas=$('board'),ctx=canvas.getContext('2d'),vp=$('viewport');
let visualColors={...boardColors};
let componentColorsEnabled=localStorage.getItem('upstation-bv:component-colors')!=='false';
let componentColors={...componentBodyColors};
try{const saved=JSON.parse(localStorage.getItem('upstation-bv:component-palette')||'{}');for(const key of Object.keys(componentColors))if(/^#[0-9a-f]{6}$/i.test(saved[key]))componentColors[key]=saved[key];}catch{}
const palette=['#efaa52','#d379bd','#37cfbf','#5da0ec','#c8bd5d','#9f86e9','#f488c5','#9ad76b','#dda866','#70afe0','#8bd5ba','#d0a9ef','#b8c778','#9a9cea','#61b0ac','#f07b65'];
let board=null,name='',fingerprint='',selected=null,net=null,part=null,side='all',enabled=new Set(),measures=[],requests=[],zoom=1,cx=0,cy=0,angle=0,mirror=1,dpr=1,W=1,H=1,frame=0,worker=null,loadSeq=0;
let statusTimer;export const status=t=>{const node=$('status');node.textContent=t;node.hidden=!t;clearTimeout(statusTimer);statusTimer=setTimeout(()=>{node.hidden=true;},6500);}, color=l=>layerColors.get(layerKey(l))||palette[((Number(l)-1)%16+16)%16]||palette[0], netName=id=>id?board.nets.get(id)||'NET #'+id:'Sem NET';
const layerColors=new Map();
try{for(const [k,v] of Object.entries(JSON.parse(localStorage.getItem('upstation-layer-colors')||'{}')))if(/^#[a-f0-9]{6}$/i.test(v))layerColors.set(k,v);}catch{}
const layerKey=l=>JSON.stringify([board?.format||'',l,board?.layerNames?.[l]||'']);
function saveLayerColors(){try{localStorage.setItem('upstation-layer-colors',JSON.stringify(Object.fromEntries(layerColors)));}catch{}}
function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function btn(text,fn,cls){const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;}
let saveTimer;
function renderFrame(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});}
function schedule(){
 if(typeof queueNavigation==='function')queueNavigation();
 renderFrame();
 if(!fingerprint||recoveryInProgress)return;
 clearTimeout(saveTimer);
 // Navigation and resizing never cause disk writes in technical-only mode
 // unless the technical snapshot actually changed.
 saveTimer=setTimeout(()=>persist(),350);
}
function resize(){
 const r=vp.getBoundingClientRect();if(r.width<2||r.height<2)return;
 const nextDpr=Math.min(devicePixelRatio||1,2,Math.sqrt(16777216/(r.width*r.height)));
 const width=Math.max(1,Math.round(r.width*nextDpr)),height=Math.max(1,Math.round(r.height*nextDpr));
 if(W===r.width&&H===r.height&&dpr===nextDpr&&canvas.width===width&&canvas.height===height)return;
 const oldFit=fitZoom;W=r.width;H=r.height;dpr=nextDpr;
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
 if(board){updateFitScale();if(Math.abs(zoom/oldFit-1)<.0001)zoom=fitZoom;}
 renderFrame();
}
new ResizeObserver(resize).observe(vp);
function face(p){if(board?.aligned)return p.side||'indefinido';if(!board?.split)return 'indefinido';const s=board.split;return (p[s.axis]<s.cut)===s.topLow?'TOP':'BOTTOM';}
function visible(p){return side==='all'||(board.aligned?['AMBOS','indefinido',side].includes(face(p)):!board.split||face(p)===side);}
function visibleLine(p){return visible({x:(p.x+p.x2)/2,y:(p.y+p.y2)/2,side:p.side||board.layerSides?.[p.layer]});}
let autoBottomMirror=true;
const effectiveMirror=(faceName=side)=>faceMirror(mirror,faceName,autoBottomMirror);
const camera=()=>({cx,cy,zoom,angle,mirror:effectiveMirror(),W,H});
function updateMirrorControls(){
 $('mirror').setAttribute('aria-pressed',String(effectiveMirror()===-1));
 $('auto-bottom-mirror').checked=autoBottomMirror;
}
function readOrientation(){
 autoBottomMirror=defaultBottomMirror(board);mirror=1;
 try{const p=JSON.parse(localStorage.getItem('upstation-face-orientation:'+fingerprint));if(typeof p?.auto==='boolean')autoBottomMirror=p.auto;if(p?.base===-1||p?.base===1)mirror=p.base;}catch{}
 updateMirrorControls();
}
function saveOrientation(){if(fingerprint)try{localStorage.setItem('upstation-face-orientation:'+fingerprint,JSON.stringify({auto:autoBottomMirror,base:mirror}));}catch{}}
$('auto-bottom-mirror').onchange=()=>{autoBottomMirror=$('auto-bottom-mirror').checked;saveOrientation();updateMirrorControls();schedule();};
$('auto-bottom-mirror').title='Inverter BOTTOM em coordenadas alinhadas; desligue se o formato já estiver espelhado.';

let spatial=null,fitZoom=1,logicalCache=null,boardSearchIndex=null,searchAliases=null;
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
 const half=W/2,dual=dualFace();const next=anchoredZoom(dual?{...camera(),W:half,mirror:effectiveMirror(x>=half?'BOTTOM':'TOP')}:camera(),factor,dual?(x>=half?x-half:x):x,y,fitZoom*.15,fitZoom*512);
 ({zoom,cx,cy}=next);schedule();
}
function fit(){
 if(!board||W<2||H<2)return;
 const b=viewBounds();cx=(b.minX+b.maxX)/2;cy=(b.minY+b.maxY)/2;updateFitScale();zoom=fitZoom;schedule();
}
function buildIndexes(){
 const b=board.bounds,byLayer=new Map(),padsByNet=new Map(),traceCountByNet=new Map(),geometries=new Map(board.parts.map(p=>[p,componentGeometry(p)])),geometryByPad=new Map(),pinCounts=new Map();for(const [p,g] of geometries){pinCounts.set(p.ref,p.pins.length);for(const pin of p.pins)geometryByPad.set(pin.id,g);}
 logicalCache=null;
 for(const p of board.pins){let list=padsByNet.get(p.net);if(!list)padsByNet.set(p.net,list=[]);list.push(p);}
 for(const t of board.traces){traceCountByNet.set(t.net,(traceCountByNet.get(t.net)||0)+1);let list=byLayer.get(t.layer);if(!list)byLayer.set(t.layer,list=[]);list.push(t);}
 spatial={
  padsByNet,traceCountByNet,geometries,geometryByPad,pinCounts,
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
 if(!$('pads').checked||!showLogical(mode,netTraceCount(),net,net!==null?netName(net):''))return {links:[],omitted:0};
 const key=JSON.stringify([net,selected?.id,side,mode]);
 if(logicalCache?.key!==key)logicalCache={key,value:logicalConnections(netPads(),{net,selected,visible,mode})};
 return logicalCache.value;
}
function screenBox(points){let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const p of points){const s=toScreen(p);minX=Math.min(minX,s.x);minY=Math.min(minY,s.y);maxX=Math.max(maxX,s.x);maxY=Math.max(maxY,s.y);}return {w:maxX-minX,h:maxY-minY};}
function shapePath(polygon){ctx.beginPath();for(let i=0;i<polygon.length;i++){const p=toScreen(polygon[i]);if(i)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y);}ctx.closePath();}
function geomBox(g){const b=g.bounds;return [{x:b.minX,y:b.minY},{x:b.maxX,y:b.minY},{x:b.maxX,y:b.maxY},{x:b.minX,y:b.maxY}];}
let isolateCircuit=false,componentFilter='';
function circuitNets(){return new Set(part?board.parts.filter(p=>p.ref===part).flatMap(p=>p.pins.map(q=>q.net)).filter(n=>n!=null&&board.nets.has(n)):net!==null?[net]:[]);}
function circuitActive(){return isolateCircuit&&board&&(part!==null||net!==null);}
function circuitPoint(p){return !circuitActive()||p.ref===part&&part!==null||circuitNetsCache.has(p.net);}
let circuitNetsCache=new Set();
function componentShown(p){return (!componentFilter||p.ref.toUpperCase().startsWith(componentFilter))&&(!circuitActive()||p.ref===part||p.pins.some(q=>circuitNetsCache.has(q.net)));}
function drawBodies(parts){
 if(!$('bodies').checked)return;
 for(const p of parts){
  if(!visible(p)||!componentShown(p))continue;const g=spatial.geometries.get(p);if(!g)continue;
  const box=screenBox(geomBox(g));if(box.w<3&&box.h<3)continue;
  const active=part===p.ref,estimated=g.source==='estimated';
  ctx.save();ctx.globalAlpha=active||net===null&&part===null?1:intensity.bodies;ctx.lineWidth=active?1.85:1;ctx.strokeStyle=active?visualColors.selected:estimated?'#626b6b':'#838b84';
  if(g.polygon){shapePath(g.polygon);ctx.fillStyle=componentBodyColor(p.ref,visualColors.body,componentColorsEnabled,componentColors);const alpha=ctx.globalAlpha;ctx.globalAlpha=alpha*intensity.bodyOpacity;ctx.fill();ctx.globalAlpha=alpha;ctx.stroke();}
  if(g.lines){ctx.beginPath();for(const l of g.lines){const a=toScreen(l),b=toScreen({x:l.x2,y:l.y2});ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);}ctx.stroke();}
  if(g.outline&&(active||Math.min(box.w,box.h)>=24)){ctx.setLineDash([3,3]);ctx.strokeStyle=active?visualColors.selected:'#687371';ctx.lineWidth=active?1.5:.65;shapePath(g.outline);ctx.stroke();}
  ctx.restore();
 }
}
function drawComponentLabels(parts,dim){
 const occupied=new Map(),labels=[];
 // Selected reference gets first claim; only inactive pad labels yield.
 const ordered=part===null?parts:[...parts.filter(p=>p.ref===part),...parts.filter(p=>p.ref!==part)];
 const cells=box=>{const out=[];for(let x=Math.floor(box.left/16);x<=Math.floor(box.right/16);x++)for(let y=Math.floor(box.top/16);y<=Math.floor(box.bottom/16);y++)out.push(x+','+y);return out;};
 const intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
 for(const p of ordered){
  if(!visible(p)||!componentShown(p))continue;const g=spatial.geometries.get(p);if(!g)continue;
  const poly=g.polygon||g.outline||geomBox(g),center=toScreen(g.center),pts=poly.map(toScreen),active=part===p.ref;
  if(center.x<0||center.y<0||center.x>W||center.y>H)continue;
  if(Math.max(screenBox(poly).w,screenBox(poly).h)<8&&!active)continue;
  let longest=0,rotation=0;
  for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length],d=Math.hypot(b.x-a.x,b.y-a.y);if(d>longest){longest=d;rotation=Math.atan2(b.y-a.y,b.x-a.x);}}
  if(rotation>Math.PI/2)rotation-=Math.PI;if(rotation< -Math.PI/2)rotation+=Math.PI;
  ctx.save();ctx.font='600 10px system-ui';const ratio=ctx.measureText(displayRef(p.ref)).width/10;
  const choices=[0,rotation,rotation+Math.PI/2].map(a=>{while(a>Math.PI/2)a-=Math.PI;while(a< -Math.PI/2)a+=Math.PI;
   const c=Math.cos(a),sn=Math.sin(a),xs=pts.map(q=>(q.x-center.x)*c+(q.y-center.y)*sn),ys=pts.map(q=>-(q.x-center.x)*sn+(q.y-center.y)*c);
   const w=2*Math.min(Math.max(...xs),-Math.min(...xs)),h=2*Math.min(Math.max(...ys),-Math.min(...ys));
   return {a,c,sn,w,h,size:referenceFontSize(w,h,ratio,intensity.textSize)};
  }).sort((a,b)=>b.size-a.size-(Math.abs(b.a)-Math.abs(a.a))*.7);
  let placed=null;
  for(const v of choices){
   if(v.size<6)continue;const textW=ratio*v.size,textH=v.size*1.12,halfX=(Math.abs(v.c)*textW+Math.abs(v.sn)*textH)/2,halfY=(Math.abs(v.sn)*textW+Math.abs(v.c)*textH)/2;
   const positions=[center,...[-.16,.16,-.28,.28].map(a=>({x:center.x-v.sn*v.h*a,y:center.y+v.c*v.h*a}))];
   // Keep the explicitly selected pad's number and location clear.
   const selectedPos=selected&&selected.ref===p.ref?toScreen(selected):null;
   for(const pos of positions){const box={left:pos.x-halfX-1,right:pos.x+halfX+1,top:pos.y-halfY-1,bottom:pos.y+halfY+1};
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>({x:pos.x+v.c*x*textW/2-v.sn*y*textH/2,y:pos.y+v.sn*x*textW/2+v.c*y*textH/2}));
    if(!corners.every(q=>polygonContains(pts,q))||selectedPos&&intersects(box,{left:selectedPos.x-6,right:selectedPos.x+6,top:selectedPos.y-6,bottom:selectedPos.y+6})||cells(box).some(k=>(occupied.get(k)||[]).some(b=>intersects(box,b))))continue;
    placed={...v,pos,box};break;
   }if(placed)break;
  }
  if(!placed&&active){const size=10,pos={x:center.x,y:Math.max(8,Math.min(...pts.map(q=>q.y))-8)},half=ratio*size/2;placed={a:0,size,pos,box:{left:pos.x-half,right:pos.x+half,top:pos.y-6,bottom:pos.y+6}};}
  if(!placed){ctx.restore();continue;}
  for(const k of cells(placed.box)){if(!occupied.has(k))occupied.set(k,[]);occupied.get(k).push(placed.box);}labels.push(placed.box);
  ctx.translate(placed.pos.x,placed.pos.y);ctx.rotate(placed.a);ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 '+placed.size+'px system-ui';
  const hi=active||net!==null&&p.pins.some(q=>q.net===net);
  ctx.globalAlpha=dim&&!hi?.65:1;ctx.strokeStyle='#151a1e';ctx.lineWidth=Math.max(1.5,placed.size*.19);ctx.lineJoin='round';ctx.strokeText(displayRef(p.ref),0,0);ctx.fillStyle=active?visualColors.selected:visualColors.reference;ctx.fillText(displayRef(p.ref),0,0);ctx.restore();
 }
 return {occupied,intersects};
}
function drawPadNumbers(viewport,referenceLabels,measurementPads=new Set()){
 if(!$('pads').checked||!$('pin-numbers').checked)return;
 ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
 for(const p of spatial.pins.query(viewport)){
  if(!visible(p)||p.pin==null||measurementPads.has(String(p.id)))continue;
  const label=String(displayPin(p)),w=(p.w||0)*zoom,h=(p.h||p.w||0)*zoom;
  const active=selected&&p.id===selected.id;
  const size=Math.min(14*intensity.textSize*2,Math.min(w,h)*.65,Math.max(w,h)/(Math.max(1,label.length)*.72));
  if(size<8&&!active)continue;
  const pos=toScreen(p);
  if(!active&&referenceLabels){const box={left:pos.x-7,right:pos.x+7,top:pos.y-7,bottom:pos.y+7};let collision=false;for(let x=Math.floor(box.left/16);x<=Math.floor(box.right/16);x++)for(let y=Math.floor(box.top/16);y<=Math.floor(box.bottom/16);y++)if((referenceLabels.occupied.get(x+','+y)||[]).some(b=>referenceLabels.intersects(box,b)))collision=true;if(collision)continue;}
  ctx.font='600 '+Math.max(9,Math.floor(size))+'px system-ui';
  ctx.fillStyle=largePadOpacity(p,spatial.geometryByPad.get(p.id),active?'selected':'normal',netName(p.net),spatial.pinCounts.get(p.ref))<1?'#c9d0d4':'#20241e';
  if(size<8){ctx.lineWidth=3;ctx.strokeStyle='#ffe078';ctx.strokeText(label,pos.x,pos.y-10);ctx.fillText(label,pos.x,pos.y-10);}
  else{ctx.save();ctx.translate(pos.x,pos.y);if(h>w*1.4)ctx.rotate(Math.PI/2);ctx.fillText(label,0,0);ctx.restore();}
 }
 ctx.restore();
}
function drawPinMarkers(parts){
 if(!$('bodies').checked||!$('pin-one').checked||!$('pads').checked)return;
 for(const p of parts){
  if(!visible(p)||!componentShown(p))continue;const g=spatial.geometries.get(p),corrected=p.pins.some(q=>Object.hasOwn(technicalIndex.pads,String(q.id))),first=corrected?p.pins.filter(q=>['1','A1'].includes(String(displayPin(q)).toUpperCase())):[],pin=corrected?(first.length===1?first[0]:null):explicitFirstPin(p);
  if(!g||!pin||!visible(pin))continue;
  const triangle=firstPinTriangle(g.outline||g.polygon,pin);if(!triangle||Math.min(screenBox(triangle).w,screenBox(triangle).h)<3)continue;
  ctx.save();ctx.fillStyle=part===p.ref?visualColors.selected:'#d4b184';shapePath(triangle);ctx.fill();ctx.restore();
 }
}
let surfaceBoard=null,surfaceLoops=[];
function boardSurfaceLoops(){if(surfaceBoard!==board){surfaceBoard=board;surfaceLoops=closedOutlineLoops(board.outline);}return surfaceLoops;}
function dualFace(){return board?.aligned&&!board.split&&side==='all'&&board.pins.some(p=>p.side==='TOP')&&board.pins.some(p=>p.side==='BOTTOM');}
function inFacePanel(faceName,fn){const originalSide=side,originalW=W;side=faceName;W=originalW/2;try{return fn();}finally{side=originalSide;W=originalW;}}
let rulerMode=false,rulerPoints=[],rulerHash='',loupeMode=false,loupePosition=null;
function rulerClick(pos){
 if(!board)return;
 if(rulerHash!==fingerprint||rulerPoints.length===2){rulerPoints=[];rulerHash=fingerprint;}
 const panel=dualFace()?(pos.x<W/2?'TOP':'BOTTOM'):side;
 const p=dualFace()?inFacePanel(panel,()=>fromScreen(pos.x%(W/2),pos.y)):fromScreen(pos.x,pos.y);
 if(rulerPoints.length&&rulerPoints[0].panel!==panel)rulerPoints=[];
 rulerPoints.push({...p,panel});schedule();
}
function drawRuler(){
 if(!rulerMode||rulerHash!==fingerprint||!rulerPoints.length||rulerPoints[0].panel!==side)return;
 const a=toScreen(rulerPoints[0]),b=rulerPoints[1]?toScreen(rulerPoints[1]):a;
 ctx.save();ctx.strokeStyle='#ffcf57';ctx.fillStyle='#ffcf57';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
 for(const p of [a,b]){ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fill();}
 if(rulerPoints.length===2){const d=Math.hypot(rulerPoints[1].x-rulerPoints[0].x,rulerPoints[1].y-rulerPoints[0].y),u=String(board.unit||'').toLowerCase(),label=u==='mil'? (d*.0254).toFixed(3)+' mm':u==='mm'?d.toFixed(3)+' mm':d.toFixed(2)+' unid. do arquivo';ctx.font='bold 13px system-ui';ctx.textAlign='center';const x=(a.x+b.x)/2,y=(a.y+b.y)/2-12;ctx.lineWidth=4;ctx.strokeStyle='#202020';ctx.strokeText(label,x,y);ctx.fillText(label,x,y);}
 ctx.restore();
}
let loupeScratch;
function drawLoupe(){
 if(!loupeMode||!loupePosition||!board)return;
 const {x,y}=loupePosition,r=65;if(x<0||y<0||x>W||y>H)return;
 const scratch=loupeScratch||(loupeScratch=document.createElement('canvas'));const size=Math.round(130*dpr);if(scratch.width!==size||scratch.height!==size){scratch.width=size;scratch.height=size;}
 const sc=scratch.getContext('2d');sc.clearRect(0,0,scratch.width,scratch.height);sc.drawImage(canvas,(x-r/2)*dpr,(y-r/2)*dpr,r*dpr,r*dpr,0,0,scratch.width,scratch.height);
 const lx=Math.max(r,Math.min(W-r,x+85)),ly=Math.max(r,Math.min(H-r,y-85));
 ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.beginPath();ctx.arc(lx,ly,r,0,Math.PI*2);ctx.clip();ctx.drawImage(scratch,lx-r,ly-r,r*2,r*2);ctx.restore();ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.strokeStyle='#ffcf57';ctx.lineWidth=2;ctx.beginPath();ctx.arc(lx,ly,r,0,Math.PI*2);ctx.stroke();ctx.restore();
}
function draw(){
 if(!dualFace()){drawSingle();drawLoupe();drawMiniMap();return;}
 const full=W;
 for(const [i,f] of ['TOP','BOTTOM'].entries()){
  ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.beginPath();ctx.rect(i*full/2,0,full/2,H);ctx.clip();
  inFacePanel(f,()=>drawSingle(i*full/2));ctx.restore();
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle=visualColors.reference;ctx.font='600 12px system-ui';ctx.textAlign='left';ctx.fillText(f,i*full/2+10,18);
 }
 ctx.fillStyle='#888';ctx.fillRect(full/2,0,1,H);updateZoomLabel();drawLoupe();drawMiniMap();
}
function drawSingle(offset=0){ctx.setTransform(dpr,0,0,dpr,offset*dpr,0);ctx.fillStyle=visualColors.background;ctx.fillRect(0,0,W,H);if(!board||!spatial)return;updateZoomLabel();
 circuitNetsCache=circuitActive()?circuitNets():new Set();
 const viewport=screenBounds(camera(),48),selection={selected,net,part},dim=Boolean(selected||net!==null||part!==null),parts=spatial.parts.query(viewport);
 ctx.fillStyle=visualColors.surface;
 ctx.beginPath();
 for(const loop of boardSurfaceLoops()){
  if(side!=='all'&&board.split&&!loop.every(visible))continue;
  for(let i=0;i<loop.length;i++){const p=toScreen(loop[i]);if(i)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y);}
  ctx.closePath();
 }
 ctx.fill('evenodd');
 segmentSet(spatial.outline.query(viewport),'#a3a598',1.2,.9);
 if($('silk').checked)segmentSet(spatial.silk.query(viewport),'#536e70',.75,.55);
 const highlights=new Map();
 for(const l of enabled){
  const widths=new Map();
  for(const t of spatial.traces.get(l)?.query(viewport)||[]){
   if(!visibleLine(t)||!circuitPoint(t))continue;
   const hi=(circuitActive()?circuitNetsCache.has(t.net):net!==null&&t.net===net)&&!groundDisplayName(netName(t.net))&&!noConnectDisplayName(netName(t.net)),table=hi?highlights:widths;
   const width=visualTraceWidth(t.width,zoom,hi,intensity.thickness);let list=table.get(width);if(!list)table.set(width,list=[]);list.push(t);
  }
  for(const [w,list] of widths)segmentSet(list,dim?visualColors.neutral:(layerColorMode?color(l):visualColors.inactiveTrace),w,traceOpacity(intensity.traces,dim,intensity.dimTraces));
 }
 drawBodies(parts);
 for(const [w,list] of highlights)segmentSet(list,visualColors.net,w,1);
 const {links}=currentLinks();
 if(links.length){ctx.save();ctx.setLineDash([6,5]);ctx.strokeStyle=visualColors.logical;ctx.globalAlpha=(links.length>5?.57:.83)*intensity.logical;ctx.lineWidth=links.length>5?1.15:1.5;ctx.beginPath();for(const {from,to} of links){const a=toScreen(from),b=toScreen(to);ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);}ctx.stroke();ctx.restore();}
 if($('vias').checked){for(const v of spatial.vias.query(viewport)){if(!visible(v)||!viaEnabled(v)||!circuitPoint(v))continue;const p=toScreen(v),r=Math.max(.9,v.w*zoom/2),tone=pointTone(v,selection,{via:true,colors:visualColors});ctx.strokeStyle=tone.color;ctx.lineWidth=tone.role==='selected'?2:tone.role==='net'?1.5:1;ctx.beginPath();ctx.arc(p.x,p.y,r,0,2*Math.PI);ctx.stroke();if(tone.role==='selected'){ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.beginPath();ctx.arc(p.x,p.y,r+1.5,0,2*Math.PI);ctx.stroke();}}}
 const measured=new Set(visibleMeasurements().map(m=>m.pointId)),pending=new Set(activeRequests().filter(r=>!r.completed).map(r=>r.pointId)),pendingNets=new Set(activeRequests().filter(r=>!r.completed&&r.netId!=null).map(r=>r.netId));
 const isPending=p=>pending.has(p.id)||pendingNets.has(p.net);
 if($('pads').checked){
  const groups=[[],[],[]];
  for(const p of spatial.pins.query(viewport)){if(!visible(p)||!circuitPoint(p))continue;const tone=pointTone(p,selection,{measured:measured.has(p.id),pending:isPending(p),colors:visualColors});groups[tone.role==='selected'?2:tone.role==='net'||tone.role==='component'?1:0].push({p,tone});}
  for(const group of groups)for(const {p,tone} of group){const s=toScreen(p),w=Math.max(1.5,p.w*zoom),h=Math.max(1.5,p.h*zoom);ctx.save();ctx.translate(s.x,s.y);ctx.rotate((angle-(p.angle||0)*effectiveMirror())*Math.PI/180);ctx.fillStyle=tone.color;ctx.globalAlpha=largePadOpacity(p,spatial.geometryByPad.get(p.id),tone.role,netName(p.net),spatial.pinCounts.get(p.ref));ctx.beginPath();if(p.shape===1)ctx.ellipse(0,0,w/2,h/2,0,0,2*Math.PI);else ctx.rect(-w/2,-h/2,w,h);ctx.fill();if(ctx.globalAlpha<1){ctx.globalAlpha=.75;ctx.strokeStyle=tone.color;ctx.lineWidth=.8;ctx.stroke();ctx.globalAlpha=1;}if(tone.role==='selected'||tone.role==='pending'){ctx.strokeStyle=tone.role==='selected'?'#ffffff':visualColors.pending;ctx.lineWidth=1;ctx.stroke();}ctx.restore();}
 }
 const referenceLabels=$('labels').checked?drawComponentLabels(parts,dim):null;
 drawPinMarkers(parts);
 const measurementPads=drawMeasurementOverlay(viewport);drawPadNumbers(viewport,referenceLabels,measurementPads);drawExtraHighlights(viewport);drawTechnicalMarkers();drawNoteIndicators(parts);drawRuler();
}
function pointLabel(p){return p.ref?p.ref+(displayRef(p.ref)!==p.ref?' → '+displayRef(p.ref):aliasFor('components',p.ref)?' ('+aliasFor('components',p.ref)+')':'')+' · pino '+displayPin(p)+(String(displayPin(p))!==String(p.pin)?' (original '+p.pin+')':''):p.from==null?'Via (camadas não informadas)':'Via '+p.from+' → '+p.to;}
function hit(x,y){if(dualFace()){const half=W/2;return inFacePanel(x<half?'TOP':'BOTTOM',()=>hitSingle(x<half?x:x-half,y));}return hitSingle(x,y);}
function hitSingle(x,y){
 if(!board||!spatial)return null;
 circuitNetsCache=circuitNets();
 const q=fromScreen(x,y),r=8/zoom,box={minX:q.x-r,maxX:q.x+r,minY:q.y-r,maxY:q.y+r};
 function points(list,via=false){
  let best=null,score=Infinity,exact=false;
  for(const p of list){
   if(!visible(p)||!circuitPoint(p)||via&&!viaEnabled(p))continue;
   const s=toScreen(p),dx=x-s.x,dy=y-s.y,a=angle-(p.angle||0)*effectiveMirror();
   const hw=Math.max(.75,(p.w||0)*zoom/2),hh=Math.max(.75,(p.h||p.w||0)*zoom/2);
   const hit=padHitScore(dx,dy,a,hw,hh,via||p.shape===1);
   if(hit&&(hit.exact&&!exact||hit.exact===exact&&hit.distance<score)){best=p;score=hit.distance;exact=hit.exact;}
  }
  return best;
 }
 const pad=$('pads').checked&&points(spatial.pins.query(box));
 if(pad)return pad;
 const via=$('vias').checked&&points(spatial.vias.query(box),true);
 if(via)return via;
 let dist=Infinity,trace=null;
 for(const l of enabled)for(const t of spatial.traces.get(l)?.query(box)||[]){
  if(!visibleLine(t)||!circuitPoint(t))continue;
  const dx=t.x2-t.x,dy=t.y2-t.y,k=Math.max(0,Math.min(1,((q.x-t.x)*dx+(q.y-t.y)*dy)/(dx*dx+dy*dy||1))),dd=Math.hypot(q.x-t.x-dx*k,q.y-t.y-dy*k);
  if(dd<=Math.max(4/zoom,(t.width||0)/2+2/zoom)&&dd<dist){dist=dd;trace=t;}
 }
 if(trace)return trace;
 if($('bodies').checked){
  let hitPart=null,minArea=Infinity;
  for(const p of spatial.parts.query(box)){const g=spatial.geometries.get(p);if(!g||!visible(p)||!componentShown(p))continue;
   const poly=g.polygon||geomBox(g),b=g.bounds,area=(b.maxX-b.minX)*(b.maxY-b.minY);
   if(area>0&&area<minArea&&polygonContains(poly,q)){hitPart=p;minArea=area;}
  }
  if(hitPart)return {kind:'component',component:hitPart};
 }
 return null;
}
function focusPoint(p){
 recordNavigation();
 if((board.split||board.aligned)&&side!=='all'&&!visible(p))setSide(face(p),false);
 focusGeometry([p],p,25);selectPoint(p,true);
}
function selectPoint(p,alreadyRecorded=false){if(!alreadyRecorded)recordNavigation();if((board.split||board.aligned)&&side!=='all'&&!visible(p)&&['TOP','BOTTOM'].includes(face(p)))setSide(face(p));selected=p.id?p:null;net=p.net||null;part=p.ref||null;renderSelection();recordNavigation();startLocationPulse();notifySelection();schedule();}
function selectNet(id){recordNavigation();selected=null;part=null;net=id;renderSelection();recordNavigation();startLocationPulse();notifySelection();schedule();}
function selectPart(p,focus=true){recordNavigation();selected=null;net=null;part=p.ref;if((board.split||board.aligned)&&side!=='all'&&!visible(p))setSide(face(p),false);if(focus)focusGeometry(p.pins||[],p,65);renderSelection();recordNavigation();startLocationPulse();notifySelection();schedule();}
// Temporary selection halo drawn on a separate canvas; never schedules board
// rendering, persistence, or artificial connections during an animation.
const pulseCanvas=el('canvas');pulseCanvas.id='location-pulse';pulseCanvas.setAttribute('aria-hidden','true');vp.append(pulseCanvas);
const pulseCtx=pulseCanvas.getContext('2d');
let pulseFrame=0,pulse=null,pulseEnabled=localStorage.getItem('upstation-location-pulse')==='true';
let pulseStrength=.55;try{const n=Number(localStorage.getItem('upstation-location-pulse-strength')??'.55');if(Number.isFinite(n))pulseStrength=Math.max(0,Math.min(1,n));}catch{}
function stopLocationPulse(){if(pulseFrame)cancelAnimationFrame(pulseFrame);pulseFrame=0;pulse=null;pulseCtx.setTransform(1,0,0,1,0,0);pulseCtx.clearRect(0,0,pulseCanvas.width,pulseCanvas.height);pulseCanvas.hidden=true;}
pulseCanvas.hidden=true;
function startLocationPulse(){
 stopLocationPulse();
 if(!pulseEnabled||matchMedia('(prefers-reduced-motion: reduce)').matches||!board||!spatial||net!==null&&!pulseAllowed(netName(net)))return;
 const component=part!==null?board.parts.find(p=>p.ref===part):null;
 if(!component&&net===null&&!selected)return;
 pulse={board,start:performance.now(),component,point:selected,net};pulseCanvas.hidden=false;
 pulseFrame=requestAnimationFrame(paintLocationPulse);
}
function paintLocationPulse(now){
 pulseFrame=0;if(!pulse||pulse.board!==board||!pulseEnabled||now-pulse.start>=720){stopLocationPulse();return;}
 if(pulseCanvas.width!==canvas.width||pulseCanvas.height!==canvas.height){pulseCanvas.width=canvas.width;pulseCanvas.height=canvas.height;}
 const pc=pulseCtx;pc.setTransform(1,0,0,1,0,0);pc.clearRect(0,0,pulseCanvas.width,pulseCanvas.height);
 const alpha=pulseStyle(60,(now-pulse.start)/720,pulseStrength).alpha;
 function facePulse(offset){
  pc.save();pc.setTransform(dpr,0,0,dpr,offset*dpr,0);pc.beginPath();pc.rect(0,0,W,H);pc.clip();pc.lineJoin='round';pc.lineCap='round';pc.globalAlpha=alpha;
  const component=pulse.component,g=component&&spatial.geometries.get(component);
  if(g&&visible(component)){const poly=g.outline||g.polygon||geomBox(g),box=screenBox(poly);pc.strokeStyle=visualColors.selected;pc.lineWidth=pulseStyle(Math.max(box.w,box.h),(now-pulse.start)/720,pulseStrength).width;pc.beginPath();poly.forEach((q,i)=>{const a=toScreen(q);if(i)pc.lineTo(a.x,a.y);else pc.moveTo(a.x,a.y);});pc.closePath();pc.stroke();}
  // Only actual visible copper segments, never logical dashed connections.
  if(pulse.net!==null){const viewport=screenBounds(camera(),32);pc.strokeStyle=visualColors.net;pc.lineWidth=4;pc.beginPath();let count=0;for(const layer of enabled){for(const t of spatial.traces.get(layer)?.query(viewport)||[]){if(count>=3000)break;if(t.net!==pulse.net||!visibleLine(t))continue;const a=toScreen(t),b=toScreen({x:t.x2,y:t.y2});pc.moveTo(a.x,a.y);pc.lineTo(b.x,b.y);count++;}}pc.stroke();}
  if(!g&&pulse.point&&visible(pulse.point)){const a=toScreen(pulse.point);pc.strokeStyle=visualColors.selected;pc.lineWidth=3;pc.beginPath();pc.arc(a.x,a.y,Math.max(4,Math.max(pulse.point.w||0,pulse.point.h||0)*zoom/2+2),0,Math.PI*2);pc.stroke();}
  pc.restore();
 }
 if(dualFace()){const half=W/2;inFacePanel('TOP',()=>facePulse(0));inFacePanel('BOTTOM',()=>facePulse(half));}else facePulse(0);
 pulseFrame=requestAnimationFrame(paintLocationPulse);
}
function notifySelection(){window.dispatchEvent(new CustomEvent('upstation-board-selection',{detail:{hash:fingerprint,term:selected?.ref||part||(net!==null?netName(net):''),ground:net!==null&&groundDisplayName(netName(net))}}));}
function fitNet(){
 const points=netPads().filter(visible);
 if(!points.length)return;
 focusGeometry(points,points[0],25);
 schedule();
}
function technicalNotes(){try{const a=JSON.parse(localStorage.getItem('upstation-notes:'+fingerprint)||'[]');return Array.isArray(a)?a:[];}catch{return [];}}
function injectionDefaults(){try{return JSON.parse(localStorage.getItem('upstation-injection:'+fingerprint)||'{}')||{};}catch{return {};}}
function renderInjectionDefaults(container){if(!board||!fingerprint)return;const hash=fingerprint,defaults=injectionDefaults(),key=net===null?null:netName(net),panel=el('details');panel.append(el('summary','Preferências de injeção'));
 for(const [label,target,value] of [['Padrão da placa (V)',null,defaults.board],...(key===null?[]:[['Padrão da NET (V)',key,defaults.nets?.[key]]])]){const row=el('label',label),input=el('input');input.inputMode='decimal';input.placeholder='Não definido';input.value=value??'';row.append(input,btn('Salvar',()=>{if(hash!==fingerprint)return;const raw=input.value.trim(),v=Number(raw.replace(',','.'));if(raw&&!Number.isFinite(v)){status('Tensão inválida');return;}const d=injectionDefaults();d.nets={...d.nets};if(target===null){if(raw)d.board=v;else delete d.board;}else if(raw)Object.defineProperty(d.nets,target,{value:v,enumerable:true,writable:true,configurable:true});else delete d.nets[target];try{localStorage.setItem('upstation-injection:'+hash,JSON.stringify(d));schedule();status('Preferência salva; nenhuma tensão é aplicada automaticamente.');}catch(e){status(e.message);}}));panel.append(row);}
 container.append(panel);}
function technicalMarkers(){try{const a=JSON.parse(localStorage.getItem('upstation-markers:'+fingerprint)||'[]');return Array.isArray(a)?a:[];}catch{return [];}}
const recordEdits=new Map();
function editStacks(){if(!recordEdits.has(fingerprint))recordEdits.set(fingerprint,{undo:[],redo:[]});return recordEdits.get(fingerprint);}
function rememberEdit(kind,before,after){if(!fingerprint||JSON.stringify(before)===JSON.stringify(after))return;const stack=editStacks();stack.undo.push({kind,before:structuredClone(before),after:structuredClone(after)});if(stack.undo.length>50)stack.undo.shift();stack.redo.length=0;}
function replayEdit(redo=false){if(!board||!fingerprint)return;const stack=editStacks(),source=redo?stack.redo:stack.undo,target=redo?stack.undo:stack.redo,edit=source.at(-1);if(!edit)return;const expected=redo?edit.before:edit.after,next=redo?edit.after:edit.before,current=edit.kind==='measurements'?measures:edit.kind==='requests'?requests:edit.kind==='notes'?technicalNotes():technicalMarkers();if(JSON.stringify(current)!==JSON.stringify(expected)){status('Registro alterado posteriormente; operação não aplicada.');return;}try{if(edit.kind==='measurements')measures=structuredClone(next);else if(edit.kind==='requests')requests=structuredClone(next);else localStorage.setItem('upstation-'+edit.kind+':'+fingerprint,JSON.stringify(next));source.pop();target.push(edit);persist();renderSelection();history();schedule();status(redo?'Alteração refeita':'Alteração desfeita');}catch(e){status(e.message);}}
document.addEventListener('keydown',e=>{if(!board||!(e.ctrlKey||e.metaKey)||e.altKey||e.target.closest?.('input,textarea,select,[contenteditable],dialog'))return;const k=e.key.toLowerCase();if(k==='z'||k==='y'){e.preventDefault();replayEdit(k==='y'||e.shiftKey);}});
function renderMarkerTools(container){if(!board||!fingerprint)return;const hash=fingerprint,panel=el('details'),markers=technicalMarkers();panel.append(el('summary','Marcadores técnicos ('+markers.length+')'));
 const toggle=el('input');toggle.type='checkbox';toggle.checked=localStorage.getItem('upstation-markers-visible')!=='false';const label=el('label','Mostrar na placa ');label.append(toggle);panel.append(label);toggle.onchange=()=>{localStorage.setItem('upstation-markers-visible',String(toggle.checked));schedule();};
 function save(list){if(hash!==fingerprint)return;try{const before=technicalMarkers();localStorage.setItem('upstation-markers:'+hash,JSON.stringify(list));rememberEdit('markers',before,list);renderSelection();schedule();}catch(e){status(e.message);}}
 if(selected){const target=selected.id,kind=el('select'),custom=el('input');for(const k of ['UART TX','UART RX','POST OUT','CLK','RESET','Injeção','Outro'])kind.add(new Option(k));custom.placeholder='Nome / observação opcional';panel.append(kind,custom,btn('Adicionar marcador',()=>save([...technicalMarkers(),{id:crypto.randomUUID(),pointId:target,kind:kind.value,label:custom.value.trim()}])));}
 for(const m of markers){const row=el('div',undefined,'measurement');row.append(btn(m.kind+(m.label?' · '+m.label:''),()=>{const p=locate(m.pointId);if(p)focusPoint(p);}),btn('Excluir',()=>save(technicalMarkers().filter(x=>x.id!==m.id))));panel.append(row);}container.append(panel);}
// References are usable with any inspector tab, including no active diagnostic.
let measurementCatalogCache=null,measurementViewCache=null;
const overlayPrefs=()=>({enabled:localStorage.getItem('upstation-measurement-overlay')!=='false',type:localStorage.getItem('upstation-overlay-type-v2')||'Tensão',source:localStorage.getItem('upstation-overlay-source-v2')||'reference',condition:localStorage.getItem('upstation-overlay-condition-v3:'+fingerprint)||'all',phase:localStorage.getItem('upstation-overlay-phase')||'standby',showConflicts:true});
function measurementCatalog(){
 if(!board||!fingerprint)return [];
 const legacyRaw=localStorage.getItem('upstation-knowledge:'+fingerprint)||'[]',caseId=currentRepairCase()?.id||'';
 if(measurementCatalogCache?.data===technicalData&&measurementCatalogCache.measures===measures&&measurementCatalogCache.measureCount===measures.length&&measurementCatalogCache.caseId===caseId&&measurementCatalogCache.legacyRaw===legacyRaw&&measurementCatalogCache.hash===fingerprint)return measurementCatalogCache.rows;
 const rows=[...methodMeasurementRows(technicalData.methods),...savedMeasurementRows(visibleMeasurements())];
 // Legacy reference documents: exact original pad only, confirmed by SHA and
 // unique reference. Never choose one pad on a multi-pad component or NET.
 try{for(const d of JSON.parse(legacyRaw)){if(d.kind!=='reference-measurements')continue;validateKnowledge(d);for(const e of d.entries){if(!e.condition||!e.reference||!['documented','validated'].includes(e.status))continue;const ids=board.pins.filter(p=>p.ref+'.'+p.pin===e.reference);if(ids.length!==1)continue;const parsed=numericReference(e.expected,e.measurementType);if(parsed)rows.push({...parsed,kind:'reference',pointId:String(ids[0].id),condition:e.condition,phase:measurementPhase(e.condition,e.phase),full:e.expected,source:d.title,evidence:e.evidence});}}}catch{}
 measurementCatalogCache={data:technicalData,measures,measureCount:measures.length,caseId,legacyRaw,hash:fingerprint,rows};measurementViewCache=null;return rows;
}
function activePadMeasurements(){
 const prefs=overlayPrefs(),rows=measurementCatalog(),key=JSON.stringify(prefs);
 if(measurementViewCache?.catalog===rows&&measurementViewCache.key===key)return measurementViewCache.result;
 const result=prefs.enabled?selectPadMeasurements(rows,{...prefs,phase:prefs.condition==='all'?prefs.phase:'all'}):{rows:new Map(),conflicts:new Set()};measurementViewCache={catalog:rows,key,result};return result;
}
function drawMeasurementOverlay(viewport){
 const drawn=new Set();if(!$('pads').checked)return drawn;
 const rows=activePadMeasurements().rows;if(!rows.size)return drawn;
 ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 100px system-ui';
 for(const p of spatial.pins.query(viewport)){
  const id=String(p.id),r=rows.get(id);if(!r||!visible(p)||!circuitPoint(p))continue;
  // Pad dimensions and actual screen transform; never extend outside geometry.
  const q=toScreen(p),w=(p.w||0)*zoom,h=(p.h||p.w||0)*zoom;
  if(q.x<0||q.x>W||q.y<0||q.y>H)continue;
  ctx.font='600 100px system-ui';const layout=padMeasurementLayout(w,h,ctx.measureText(r.label).width/100,{max:Math.round(14+16*intensity.textSize),circular:p.shape===1});
  if(!layout)continue;
  const active=selected?.id===p.id,step=activeDiagnosticOverlay?.step,diag=step?.target?.kind==='pad'&&step.target.id===id&&$('tab-diagnostic').getAttribute('aria-selected')==='true';
  ctx.save();ctx.translate(q.x,q.y);ctx.rotate((angle-(p.angle||0)*effectiveMirror())*Math.PI/180);
  const inset=Math.max(.8,Math.min(w,h)*.055),bw=w-inset*2,bh=h-inset*2;
  ctx.beginPath();if(p.shape===1)ctx.ellipse(0,0,bw/2,bh/2,0,0,2*Math.PI);else ctx.rect(-bw/2,-bh/2,bw,bh);
  ctx.fillStyle=r.conflict?'#5c4030':r.kind==='reference'?'#18343c':'#45381f';ctx.fill();
  ctx.strokeStyle=active||diag?'#b8ed8b':r.kind==='reference'?'#649ea9':'#bfa26c';ctx.lineWidth=active||diag?1.7:.8;ctx.stroke();ctx.clip();
  let rotation=(angle-(p.angle||0)*effectiveMirror())+(layout.vertical?-90:0);
  if(layout.vertical)ctx.rotate(-Math.PI/2);
  rotation=((rotation+180)%360+360)%360-180;if(rotation>90||rotation< -90)ctx.rotate(Math.PI);
  ctx.font='600 '+layout.font+'px system-ui';ctx.fillStyle=r.kind==='reference'?'#d5f0f2':'#ffe4a2';ctx.fillText(r.label,0,0);
  ctx.restore();drawn.add(id);
 }
 ctx.restore();return drawn;
}
function drawTechnicalMarkers(){if(localStorage.getItem('upstation-markers-visible')==='false')return;ctx.save();ctx.font='11px system-ui';ctx.textAlign='left';for(const m of technicalMarkers()){const p=locate(m.pointId);if(!p||!visible(p))continue;const q=toScreen(p);if(q.x<0||q.x>W||q.y<0||q.y>H)continue;ctx.strokeStyle='#ff5252';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(q.x,q.y,6,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#ff7777';ctx.fillText(m.kind,q.x+8,q.y-7);}ctx.restore();}
function renderContinuityTools(container){if(!selected||net===null)return;const origin=selected,panel=el('details');panel.append(el('summary','Continuidade · pontos alternativos'));panel.append(el('small','Mesma NET no arquivo; não comprova continuidade elétrica. Distâncias geométricas na mesma face.'));
 const points=netPads().filter(p=>p.id!==origin.id&&face(p)===face(origin)).map(p=>({p,d:Math.hypot(p.x-origin.x,p.y-origin.y)})).sort((a,b)=>a.d-b.d);
 for(const {p,d} of points)panel.append(btn(pointLabel(p)+' · '+d.toFixed(2)+' '+(board.unit||'unid. do arquivo'),()=>focusPoint(p),'point'));
 const other=netPads().filter(p=>p.id!==origin.id&&face(p)!==face(origin));if(other.length){panel.append(el('small','Outras faces (sem estimativa de distância)'));for(const p of other)panel.append(btn(pointLabel(p)+' · '+face(p),()=>focusPoint(p),'point'));}
 container.append(panel);}
function hoverDescription(p){const component=p.kind==='component',ref=component?p.component.ref:p.ref,n=component?null:p.net,parts=[component?ref+' · '+p.component.pins.length+' pinos':(p.id?pointLabel(p):'Trilha · camada '+p.layer),component?face(p.component):face(p)];if(n!=null)parts.push(netName(n));const notes=technicalNotes().filter(t=>t.kind==='components'&&t.target===ref||n!=null&&t.kind==='nets'&&t.target===netName(n));const readings=visibleMeasurements().filter(m=>component?m.ref===ref:m.pointId===p.id).slice(-3);for(const m of readings)parts.push((m.kind==='reference'?'Ref. ':'')+m.type+': '+m.value+' '+m.unit);if(!component&&p.id!=null){const r=activePadMeasurements().rows.get(String(p.id));if(r){if(r.conflict)parts.push('Referências divergentes: '+r.records.map(v=>v.label+' ('+v.condition+' · '+v.source+')').join('; '));else parts.push((r.kind==='reference'?'Ref. ':'Med. ')+r.full+' · '+r.conditions.join(' / ')+' · '+r.source);}}if(notes.length)parts.push(notes[0].text.slice(0,160));return parts.join(' | ');}
const highlightedNets=new Map(),highlightPalette=['#ff6464','#54d9ff','#e9d65b','#c695ff','#6ee7a0','#ffab55'];let highlightHash='';
function activeHighlights(){if(highlightHash!==fingerprint){highlightedNets.clear();highlightHash=fingerprint;try{for(const [id,c] of JSON.parse(localStorage.getItem('upstation-highlights:'+fingerprint)||'[]'))if(board?.nets.has(id)&&/^#[0-9a-f]{6}$/i.test(c))highlightedNets.set(id,c);}catch{}}return highlightedNets;}
function renderMultiNet(container){
 if(!board)return;const map=activeHighlights(),panel=el('details');panel.append(el('summary','NETs destacadas ('+map.size+')'));
 const add=id=>{if(board.nets.has(id)&&!map.has(id))map.set(id,highlightPalette[map.size%highlightPalette.length]);};
 if(net!==null){const id=net;panel.append(btn('Adicionar NET atual',()=>{add(id);renderSelection();schedule();}));}
 if(part){
  const owner=board.parts.find(p=>p.ref===part&&(!selected||p.pins.includes(selected)));
  const ids=[...new Set((owner?.pins||[]).map(p=>p.net).filter(n=>n!=null&&n!==0&&board.nets.has(n)))];
  if(ids.length){panel.append(btn('Destacar NETs de '+part+' ('+ids.length+')',()=>{for(const id of ids)add(id);renderSelection();schedule();}));panel.append(el('small','Somente NETs registradas nos pads do componente; não implica ligação entre NETs.'));}
 }
 for(const [id,color] of map){const row=el('div',undefined,'row'),picker=el('input');picker.type='color';picker.value=color;picker.oninput=()=>{map.set(id,picker.value);schedule();};row.append(picker,btn(netName(id),()=>selectNet(id)),btn('×',()=>{map.delete(id);renderSelection();schedule();}));panel.append(row);}
 if(map.size){const check=el('input');check.type='checkbox';check.checked=localStorage.getItem('upstation-multi-links')==='true';const l=el('label','Ligações lógicas das NETs destacadas');l.className='check';l.prepend(check);check.onchange=()=>{localStorage.setItem('upstation-multi-links',String(check.checked));schedule();};panel.append(l);panel.append(btn('Limpar destaques',()=>{map.clear();renderSelection();schedule();}));}
 container.append(panel);
}
function drawExtraHighlights(viewport){const map=activeHighlights();if(!map.size)return;ctx.save();for(const p of ($('pads').checked?spatial.pins.query(viewport):[]).concat($('vias').checked?spatial.vias.query(viewport).filter(viaEnabled):[])){if(!visible(p)||!map.has(p.net))continue;const q=toScreen(p);ctx.strokeStyle=map.get(p.net);ctx.lineWidth=2;ctx.beginPath();ctx.arc(q.x,q.y,Math.max(3,Math.max(p.w||0,p.h||0)*zoom/2+2),0,Math.PI*2);ctx.stroke();}for(const l of enabled){const groups=new Map();for(const t of spatial.traces.get(l)?.query(viewport)||[]){if(!visibleLine(t)||!map.has(t.net))continue;const color=map.get(t.net);if(!groups.has(color))groups.set(color,[]);groups.get(color).push(t);}for(const [color,list] of groups)segmentSet(list,color,2,1);}
 if(localStorage.getItem('upstation-multi-links')==='true'){ctx.setLineDash([5,4]);for(const [id,c] of map){const {links}=logicalConnections(spatial.padsByNet.get(id)||[],{net:id,visible});ctx.strokeStyle=c;ctx.lineWidth=1;ctx.globalAlpha=.75;ctx.beginPath();for(const {from,to} of links){const a=toScreen(from),b=toScreen(to);ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);}ctx.stroke();}ctx.setLineDash([]);}ctx.restore();}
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
 function saveNotes(list){if(hash!==fingerprint)return;try{const before=technicalNotes();localStorage.setItem(storage,JSON.stringify(list));rememberEdit('notes',before,list);renderSelection();schedule();}catch(e){status(e.message);}}
 const notes=technicalNotes().filter(n=>n.kind===kind&&n.target===key);
 for(const n of notes){const row=el('div',undefined,'measurement'),field=el('textarea');field.value=n.text;row.append(field,btn('Salvar edição',()=>{if(field.value.trim())saveNotes(technicalNotes().map(x=>x.id===n.id?{...x,text:field.value.trim(),updated:new Date().toISOString()}:x));}),btn('Excluir',()=>{if(confirm('Excluir esta anotação?'))saveNotes(technicalNotes().filter(x=>x.id!==n.id));}));panel.append(row);}
 const input=el('textarea');input.placeholder='Nova anotação opcional';panel.append(input,btn('Adicionar nota',()=>{if(input.value.trim())saveNotes([...technicalNotes(),{id:crypto.randomUUID(),kind,target:key,text:input.value.trim(),created:new Date().toISOString()}]);}));
 container.append(panel);
 }
}
function boardFavorites(){try{const a=JSON.parse(localStorage.getItem('upstation-favorites:'+fingerprint)||'[]');return Array.isArray(a)?a:[];}catch{return [];}}
function renderFavorites(container){
 if(!board||!fingerprint)return;
 const hash=fingerprint,panel=el('details'),items=boardFavorites();
 panel.append(el('summary','Favoritos ('+items.length+')'));
 const target=part?{kind:'component',ref:part}:net!==null?{kind:'net',id:net}:null;
 const key=x=>JSON.stringify(x);
 const save=next=>{if(hash!==fingerprint)return;try{localStorage.setItem('upstation-favorites:'+hash,JSON.stringify(next));backupRecord('favorites',{data:next});renderSelection();history();}catch(e){status(e.message);}};
 if(target&&!items.some(x=>key(x)===key(target)))panel.append(btn('Adicionar seleção',()=>save([...items,target])));
 for(const item of items){
  const row=el('div',undefined,'row');
  const p=item.kind==='component'?board.parts.find(p=>p.ref===item.ref):null;
  const valid=item.kind==='component'?!!p:board.nets.has(item.id);
  const go=btn(item.kind==='component'?item.ref:netName(item.id),()=>{if(hash!==fingerprint)return;if(p)selectPart(p);else if(board.nets.has(item.id)){selectNet(item.id);fitNet();}});
  go.disabled=!valid;row.append(go,btn('×',()=>save(items.filter(x=>key(x)!==key(item)))));panel.append(row);
 }
 container.append(panel);
}
const inspectorTabs=[...document.querySelectorAll('.inspector-tabs [role=tab]')];
const secondaryInspectorTabs=new Set(['notes','repairs']);
const inspectorRoot=document.querySelector('main>.right');

function showInspector(key,{focus=false}={}){
 if(!inspectorTabs.some(b=>b.id==='tab-'+key))return;
 inspectorRoot.dataset.inspectorView=key;
 for(const b of inspectorTabs){
  const k=b.id.slice(4),active=k===key;b.hidden=secondaryInspectorTabs.has(k)&&!active;
  b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;$(b.getAttribute('aria-controls')).hidden=!active;if(active&&focus)b.focus();
 }
 const pointList=$(key==='pads'?'component-pads':key==='nets'?'netpoints':'selection')?.querySelector('.inspector-point-list');pointList?.dispatchEvent(new Event('upstation-list-visible'));
 try{localStorage.setItem('upstation-inspector-tab',key);}catch{}
 if(board&&fingerprint)schedule();
}
for(const b of inspectorTabs){
 b.hidden=secondaryInspectorTabs.has(b.id.slice(4));
 b.onclick=()=>showInspector(b.id.slice(4));
 b.onkeydown=e=>{const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(step||e.key==='Home'||e.key==='End'){
  e.preventDefault();const visibleTabs=[...document.querySelectorAll('.inspector-tabs [role=tab]')].filter(t=>!t.hidden),i=visibleTabs.indexOf(b);
  const next=e.key==='Home'?0:e.key==='End'?visibleTabs.length-1:(i+step+visibleTabs.length)%visibleTabs.length;showInspector(visibleTabs[next].id.slice(4),{focus:true});
 }};
}
window.addEventListener('upstation-inspector-section',e=>{if(board&&fingerprint){window.dispatchEvent(new Event('upstation-show-inspector'));showInspector(e.detail,{focus:true});}});
try{const saved=localStorage.getItem('upstation-inspector-tab');if(inspectorTabs.some(b=>b.id==='tab-'+saved))showInspector(saved);}catch{}
function renderSelection(){let s=$('selection'),pts=$('netpoints'),cp=$('component-pads'),padTools=$('pad-tools'),netTools=$('net-tools'),noteTools=$('note-tools');for(const target of [s,pts,cp,padTools,netTools,noteTools])target.replaceChildren();$('save').disabled=!selected;
 const note=$('logical-note');note.hidden=true;note.textContent='';
 if(selected){
 const title=el('strong',pointLabel(selected)),detail=face(selected)+' · '+selected.x.toFixed(2)+', '+selected.y.toFixed(2)+' '+(board.unit||'unid. do arquivo');title.title=detail;
 s.append(title,el('div',displayNet(selected.net)+' · '+face(selected),'tag'));
 }
 else if(net!==null)s.append(el('strong',displayNet(net)+(aliasFor('nets',netName(net))?' · '+aliasFor('nets',netName(net)):'')));
 else if(part)s.append(el('strong',displayRef(part)));else s.append(el('div','Clique em um componente, pad, via ou trilha.','muted'));
 if(part){const owner=board.parts.find(p=>p.ref===part&&(!selected||p.pins.includes(selected))),g=spatial?.geometries.get(owner);if(g)s.append(el('small',g.source==='estimated'?' · Corpo aproximado pelos pads':g.source==='file-bounds'?' · Limites fornecidos pelo arquivo':' · Contorno fornecido pelo arquivo','body-source'));}
 if(selected)s.append(btn('Medir',()=>{showInspector('measurements');window.dispatchEvent(new Event('upstation-show-inspector'));$('value').focus();},'quick-measure')); renderTargetTools(noteTools);renderCorrectionDetails(noteTools);renderMarkerTools(noteTools);renderNotesIndex(noteTools);
 renderInjectionDefaults(padTools);renderFavorites(padTools);renderContinuityTools(netTools);renderRelatedNets(netTools);renderMultiNet(netTools);
 for(const tools of [padTools,netTools])if(tools.children.length){const extras=el('details',undefined,'inspector-extra');extras.append(el('summary','Ferramentas avançadas'),...tools.childNodes);tools.append(extras);}
 if(part){const owner=board.parts.find(p=>p.ref===part&&(!selected||p.pins.includes(selected)));const pins=owner?.pins||[];cp.append(el('small',pins.length+' pads do componente','muted'));appendPointList(cp,pins,false);}else cp.append(el('small',selected?'Via selecionada. Consulte NETs para outros pontos.':'Selecione um componente ou pad.','muted'));
 if(!net&&part)pts.append(el('small','Selecione um pad para consultar a NET.','muted'));
 let p=net!==null?netPads():part&&!selected?board.pins.filter(p=>p.ref===part):selected?.ref?[selected]:[];
 if(net!==null){
  const count=netTraceCount(),visibleCount=p.filter(visible).length,links=currentLinks();
  note.hidden=false;
  note.textContent=(count?count+' segmentos de cobre extraídos nesta NET.':'Sem trilhas físicas extraídas nesta NET.')+(groundDisplayName(netName(net))?' Ligações lógicas ocultas para terra.':noConnectDisplayName(netName(net))?' Ligações lógicas ocultas para NC.':'')+(links.links.length?' '+($('link-mode').value==='constellation'?'Constellation':'Netweb')+' · '+links.links.length+' ligações. Linhas tracejadas = ligação lógica, não trilha física.':'');
  if(board.aligned||board.split){const faces=el('div',undefined,'row');for(const faceName of ['TOP','BOTTOM']){const points=p.filter(q=>face(q)===faceName);const b=btn(faceName+' ('+points.length+')',()=>{setSide(faceName);fitNet();});b.disabled=!points.length;faces.append(b);}pts.append(faces);}
  if(p.length){const nav=el('div',undefined,'row');const move=step=>{const points=netPads();if(!points.length)return;const index=points.findIndex(q=>q.id===selected?.id);const q=points[index<0?(step>0?0:points.length-1):(index+step+points.length)%points.length];focusPoint(q);};nav.append(btn('Pad anterior',()=>move(-1)),btn('Próximo pad',()=>move(1)));pts.append(nav);}
  if(visibleCount){const b=btn('Enquadrar NET',fitNet,'net-fit');b.id='fit-net';pts.append(b);}
  pts.append(el('small',p.length+' pads · '+visibleCount+' nesta vista'+(p.length-visibleCount?' · '+(p.length-visibleCount)+' fora da vista':''),'muted'));
 }
 if(net!==null&&p.length)appendPointList(pts,p,true);
 if(measurementFilter==='selection'){measurementLimit=50;history();}
}
function renderRelatedNets(container){
 if(net===null)return;
 const candidates=relatedNetCandidates(board.parts,net);
 if(!candidates.length)return;
 const panel=el('details');panel.append(el('summary','NETs por componentes ('+candidates.length+')'),el('small','Candidatos pelo designador e pads do arquivo. Não comprovam continuidade, valor ou tipo do componente.'));
 let shown=0;const list=el('div');function more(){const end=Math.min(shown+100,candidates.length);for(const item of candidates.slice(shown,end)){const button=btn(item.ref+' · '+netName(item.net),()=>{const p=locate(item.pointId);if(p)focusPoint(p);else selectNet(item.net);},'point');button.title='NET diferente · confira no esquema';list.append(button);}shown=end;next.hidden=shown>=candidates.length;}const next=btn('Mostrar mais',more);panel.append(list,next);more();
 container.append(panel);
}
// Only store small view state, not references to closed board data.
const pointListStates=new Map();
function appendPointList(container,points,isNet){
 const key=JSON.stringify([fingerprint,isNet?'net':'component',isNet?net:part]);
 const state=pointListStates.get(key)||{query:'',scroll:0};pointListStates.delete(key);pointListStates.set(key,state);
 while(pointListStates.size>64)pointListStates.delete(pointListStates.keys().next().value);
 const visibleRows=[],otherRows=[];
 for(const a of points)(visible(a)?visibleRows:otherRows).push(a);
 const ordered=visibleRows.concat(otherRows);
 const list=el('div',undefined,'inspector-point-list'),content=el('div',undefined,'point-list-content'),filter=el('input'),summary=el('div',undefined,'point-list-summary');
 const rowHeight=30,maxHeight=360;let rows=ordered,start=-1,end=-1;
 list.setAttribute('role','group');list.setAttribute('aria-label',isNet?'Pontos da NET':'Pads do componente');
 filter.placeholder='Filtrar pontos';filter.maxLength=240;filter.value=state.query;filter.setAttribute('aria-label',isNet?'Filtrar pads da NET':'Filtrar pads do componente');
 function draw(){
  const range=pointListWindow(rows.length,list.scrollTop,maxHeight,rowHeight);
  if(range.start===start&&range.end===end)return;
  start=range.start;end=range.end;content.replaceChildren();
  for(let i=start;i<end;i++){
   const a=rows[i],active=a.id===selected?.id,shown=visible(a),label=pointLabel(a),netLabel=displayNet(a.net),sideLabel=face(a);
   const b=btn('',()=>{const keyboard=b.matches(':focus-visible');focusPoint(a);if(keyboard)container.querySelector('.compact-point.point-selected')?.focus({preventScroll:true});},'point compact-point '+(active?'point-selected ':!shown?'point-other-face ':isNet?'point-net ':''));
   b.style.top=(i*rowHeight)+'px';b.dataset.index=String(i);b.title=label+' · '+netLabel+' · '+sideLabel+(!shown?' · outra face':'');b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(active));
   b.append(el('span',a.ref?(isNet?displayRef(a.ref)+'.'+displayPin(a):String(displayPin(a))):'Via','point-ref'),el('span',netLabel,'point-net-name'),el('span',sideLabel==='indefinido'?'—':sideLabel,'point-face'));content.append(b);
  }
  if(!rows.length)content.append(el('small','Nenhum ponto encontrado','muted'));
 }
 function apply(restore=false){
  const q=state.query.trim().toLowerCase();
  rows=q?ordered.filter(a=>(pointLabel(a)+' '+netName(a.net)+' '+face(a)).toLowerCase().includes(q)):ordered;
  summary.textContent=q?rows.length+' / '+points.length+' pontos':'';
  summary.hidden=!q;
  const height=Math.max(28,rows.length*rowHeight);
  list.style.height=Math.min(height,maxHeight)+'px';content.style.height=height+'px';
  start=end=-1;
  if(restore){
   const i=rows.findIndex(a=>a.id===selected?.id),view=Math.min(maxHeight,list.clientHeight||Math.max(30,innerHeight*.46));
   if(i>=0){const y=i*rowHeight;if(y<state.scroll)state.scroll=y;else if(y+rowHeight>state.scroll+view)state.scroll=y+rowHeight-view;}
  }
  list.scrollTop=restore?state.scroll:0;draw();
 }
 list.addEventListener('scroll',()=>{if(!list.clientHeight)return;state.scroll=list.scrollTop;draw();},{passive:true});
 list.addEventListener('keydown',e=>{
  const index=Number(e.target.dataset.index);if(!Number.isInteger(index))return;
  const next=e.key==='ArrowDown'?index+1:e.key==='ArrowUp'?index-1:e.key==='Home'?0:e.key==='End'?rows.length-1:null;
  if(next===null)return;e.preventDefault();const n=Math.max(0,Math.min(rows.length-1,next));
  if(n*rowHeight<list.scrollTop)list.scrollTop=n*rowHeight;
  else if((n+1)*rowHeight>list.scrollTop+list.clientHeight)list.scrollTop=(n+1)*rowHeight-list.clientHeight;
  state.scroll=list.scrollTop;draw();content.querySelector('[data-index="'+n+'"]')?.focus({preventScroll:true});
 });
 if(points.length>12||state.query){container.append(filter,summary);filter.oninput=()=>{state.query=filter.value.slice(0,240);state.scroll=0;apply();};}
 list.append(content);container.append(list);apply(true);
 // Hidden tabs have no layout; restore their stored offset when opened.
 list.addEventListener('upstation-list-visible',()=>{list.scrollTop=state.scroll;start=end=-1;draw();});
}

function setSide(s,reset=false){
 if(!['all','TOP','BOTTOM'].includes(s))return;
 const previous=side;side=s;updateMirrorControls();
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
const isolateButton=btn('Isolar circuito',()=>{isolateCircuit=!isolateCircuit;isolateButton.setAttribute('aria-pressed',String(isolateCircuit));isolateButton.classList.toggle('active',isolateCircuit);schedule();});
isolateButton.setAttribute('aria-pressed','false');isolateButton.title='Exibe somente pads e cobre das NETs da seleção; não infere conexões.';
const filterInput=el('input');filterInput.placeholder='Prefixo: R, C, U…';filterInput.setAttribute('aria-label','Filtrar corpos e referências por prefixo');filterInput.style.maxWidth='130px';filterInput.oninput=()=>{componentFilter=filterInput.value.trim().toUpperCase();schedule();};
$('fit').after(isolateButton,filterInput);
const rulerButton=btn('Régua',()=>{rulerMode=!rulerMode;rulerPoints=[];rulerButton.setAttribute('aria-pressed',String(rulerMode));rulerButton.classList.toggle('active',rulerMode);status(rulerMode?'Régua: clique em dois pontos da mesma face.':'Régua desativada');schedule();});
const loupeButton=btn('Lupa',()=>{loupeMode=!loupeMode;loupePosition=null;loupeButton.setAttribute('aria-pressed',String(loupeMode));loupeButton.classList.toggle('active',loupeMode);schedule();});
for(const b of [rulerButton,loupeButton])b.setAttribute('aria-pressed','false');
$('fit').after(rulerButton,loupeButton);
canvas.addEventListener('pointermove',e=>{if(loupeMode){loupePosition=pointerXY(e);if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});}});
canvas.addEventListener('pointerleave',()=>{if(loupeMode){loupePosition=null;schedule();}});
const fullscreenButton=btn('Tela cheia',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.querySelector('.workspace').requestFullscreen();}catch(e){status('Tela cheia indisponível: '+e.message);}});
fullscreenButton.id='board-fullscreen';$('fit').after(fullscreenButton);
const toolsMenu=el('details');toolsMenu.className='board-tools-menu';toolsMenu.append(el('summary','Ferramentas'));const toolsBody=el('div',undefined,'board-tools-body');$('rotate').before(toolsMenu);toolsBody.append(rulerButton,loupeButton,isolateButton,filterInput,fullscreenButton);toolsMenu.append(toolsBody);document.addEventListener('pointerdown',e=>{if(!toolsMenu.contains(e.target))toolsMenu.open=false;});document.addEventListener('keydown',e=>{if(e.key==='Escape')toolsMenu.open=false;});
document.addEventListener('fullscreenchange',()=>{fullscreenButton.textContent=document.fullscreenElement?'Sair da tela cheia':'Tela cheia';resize();});

$('zoom-out').onclick=()=>zoomAt(1/1.3);
$('zoom-in').onclick=()=>zoomAt(1.3);
$('rotate').onclick=()=>{angle=(angle+90)%360;updateFitScale();schedule();};
$('mirror').onclick=()=>{mirror*=-1;saveOrientation();updateMirrorControls();schedule();};
function clearSelection(){stopLocationPulse();selected=null;net=null;part=null;if(board){renderSelection();notifySelection();}schedule();}
$('clear').onclick=clearSelection;
let navigation=[],navIndex=-1,navTimer,navApplying=false,navHash='';
const navBack=btn('←',()=>navigateHistory(-1)),navForward=btn('→',()=>navigateHistory(1));
navBack.id='nav-back';navForward.id='nav-forward';navBack.title='Voltar na navegação';navForward.title='Avançar na navegação';navBack.setAttribute('aria-label',navBack.title);navForward.setAttribute('aria-label',navForward.title);navBack.disabled=navForward.disabled=true;$('fit').before(navBack,navForward);
function navButtons(){navBack.disabled=navIndex<=0;navForward.disabled=navIndex<0||navIndex>=navigation.length-1;}
function queueNavigation(){clearTimeout(navTimer);if(navApplying)return;navTimer=setTimeout(recordNavigation,450);}
function recordNavigation(){if(navApplying)return;if(navHash!==fingerprint){navHash=fingerprint;navigation=[];navIndex=-1;}if(!board){navButtons();return;}const state={cx,cy,zoom,angle,mirror,side,net,part,pointId:selected?.id};if(JSON.stringify(navigation[navIndex])===JSON.stringify(state))return;navigation.splice(navIndex+1);navigation.push(state);if(navigation.length>100)navigation.shift();navIndex=navigation.length-1;navButtons();}
function navigateHistory(delta){clearTimeout(navTimer);const target=navIndex+delta;if(!board||navHash!==fingerprint||target<0||target>=navigation.length)return;navApplying=true;try{const v=navigation[target];navIndex=target;setSide(v.side);({cx,cy,zoom,angle,mirror,net,part}=v);selected=locate(v.pointId)||null;updateMirrorControls();updateFitScale();renderSelection();schedule();navButtons();}finally{navApplying=false;}}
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
function pdfTargetForHit(target){
 return target?.kind==='component'?target.component.ref:target?.ref||(target?.net!=null?netName(target.net):'');
}
function showTargetInPdf(term){
 if(term&&fingerprint)window.dispatchEvent(new CustomEvent('upstation-show-in-pdf',{detail:{hash:fingerprint,term}}));
}
function finishDrag(e,cancel=false){
 if(!drag||e.pointerId!==drag.id)return;
 const d=drag;drag=null;canvas.classList.remove('panning');
 if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
 if(!cancel&&!d.moved&&d.button===0&&!d.panOnly){const p=pointerXY(e);if(rulerMode){rulerClick(p);return;}const hitPoint=hit(p.x,p.y);if(hitPoint?.kind==='component')selectPart(hitPoint.component,false);else if(hitPoint)selectPoint(hitPoint);if(hitPoint&&(e.ctrlKey||e.metaKey))showTargetInPdf(pdfTargetForHit(hitPoint));}
}

const contextMenu=el('div',undefined,'board-context');contextMenu.id='board-context';contextMenu.hidden=true;document.body.append(contextMenu);
function dismissContext(restore=false){contextMenu.hidden=true;if(restore)canvas.focus({preventScroll:true});}
function showContext(e,targetOverride=null){if(!board)return;const pos=pointerXY(e),target=targetOverride||hit(pos.x,pos.y);if(!target)return;contextMenu.replaceChildren();const ref=target.kind==='component'?target.component.ref:target.ref,term=pdfTargetForHit(target);
 function action(label,fn){const b=btn(label,()=>{dismissContext();fn();});b.setAttribute('role','menuitem');contextMenu.append(b);}
 const choose=()=>{if(target.kind==='component')selectPart(target.component,false);else selectPoint(target);};
 const inspect=(section)=>{choose();window.dispatchEvent(new Event('upstation-show-inspector'));showInspector(section,{focus:true});};
 function copyText(value){navigator.clipboard.writeText(value).catch(()=>status('Não foi possível copiar.'));}
 if(target.id)action('Registrar medição',()=>{inspect('measurements');$('value').focus();});
 if(ref)action('Pinos do componente',()=>inspect('pads'));
 if(target.net!=null)action('Pontos da rede',()=>inspect('nets'));
 if(term)action('Mostrar no PDF',()=>showTargetInPdf(term));
 if(ref&&target.net!=null&&netName(target.net)!==term)action('Mostrar NET no PDF',()=>showTargetInPdf(netName(target.net)));
 action('Notas do ponto',()=>inspect('notes'));
 if(ref)action('Copiar referência',()=>copyText(ref));if(target.net!=null)action('Copiar NET',()=>copyText(netName(target.net)));
 if(!contextMenu.children.length)return;contextMenu.hidden=false;contextMenu.setAttribute('role','menu');contextMenu.setAttribute('aria-label','Ações da seleção');
 contextMenu.style.left=Math.max(0,Math.min(innerWidth-contextMenu.offsetWidth,e.clientX))+'px';contextMenu.style.top=Math.max(0,Math.min(innerHeight-contextMenu.offsetHeight,e.clientY))+'px';contextMenu.firstElementChild?.focus();
}
canvas.addEventListener('contextmenu',e=>{e.preventDefault();if(!drag?.moved)showContext(e);});
document.addEventListener('pointerdown',e=>{if(!contextMenu.contains(e.target))dismissContext();});
contextMenu.addEventListener('keydown',e=>{
 const items=[...contextMenu.querySelectorAll('button')],idx=items.indexOf(document.activeElement);
 if(e.key==='Escape'||e.key==='Tab'){if(e.key==='Escape')e.preventDefault();dismissContext(true);return;}
 if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();items[e.key==='Home'?0:e.key==='End'?items.length-1:(idx+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus();}
});
let longPressTimer;
canvas.addEventListener('pointerdown',e=>{clearTimeout(longPressTimer);if(e.pointerType==='touch'&&touches.size===1)longPressTimer=setTimeout(()=>{if(drag&&!drag.moved&&!pinch){drag.moved=true;showContext(e);}},550);});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>clearTimeout(longPressTimer));
canvas.addEventListener('pointermove',()=>{if(drag?.moved||pinch)clearTimeout(longPressTimer);});

canvas.addEventListener('pointerdown',e=>{
 if(!board||drag||![0,1,2].includes(e.button))return;
 e.preventDefault();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
 const p=pointerXY(e);drag={id:e.pointerId,...p,cx,cy,button:e.button,panOnly:e.button!==0,mirror:effectiveMirror(dualFace()?(p.x>=W/2?'BOTTOM':'TOP'):side),moved:false};
 hideHover();if(drag.panOnly)canvas.classList.add('panning');
});
canvas.addEventListener('pointermove',e=>{
 const p=pointerXY(e);
 if(drag){
  if(e.pointerId!==drag.id)return;
  const dx=p.x-drag.x,dy=p.y-drag.y;
  if(!drag.moved&&Math.hypot(dx,dy)<4)return;
  drag.moved=true;canvas.classList.add('panning');
  const a=angle*Math.PI/180;cx=drag.cx-(Math.cos(a)*dx+Math.sin(a)*dy)*drag.mirror/zoom;cy=drag.cy+(-Math.sin(a)*dx+Math.cos(a)*dy)/zoom;schedule();return;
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
 if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){
  const target=selected||(part?{kind:'component',component:board.parts.find(p=>p.ref===part)}:null);
  if(target&&(target.kind!=='component'||target.component)){e.preventDefault();const r=canvas.getBoundingClientRect();showContext({clientX:r.left+r.width/2,clientY:r.top+r.height/2},target);}return;
 }
 const key=e.key.toLowerCase();
 if(key===' '){if(!e.repeat&&!drag)setSide(nextFace(side));e.preventDefault();return;}
 const fn={f:fit,r:()=> $('rotate').click(),m:()=> $('mirror').click(),escape:clearSelection,'+':()=>zoomAt(1.3),'=':()=>zoomAt(1.3),'-':()=>zoomAt(1/1.3),'1':()=>setSide('TOP'),'2':()=>setSide('BOTTOM'),'0':()=>setSide('all')}[key];
 if(fn){e.preventDefault();fn();return;}
 if(['arrowleft','arrowright','arrowup','arrowdown'].includes(key)){e.preventDefault();const dx=key==='arrowleft'?-60:key==='arrowright'?60:0,dy=key==='arrowup'?-60:key==='arrowdown'?60:0,p=fromScreen(W/2+dx,H/2+dy);cx=p.x;cy=p.y;schedule();}
});
window.addEventListener('blur',()=>{if(drag){drag=null;canvas.classList.remove('panning');}});
function layers(){
 const box=$('layers');box.replaceChildren();$('copper-options').hidden=!board.traces.length;$('copper-options').querySelector('summary').textContent=board.format==='XZZPCB'&&board.layers.some(l=>l>1&&l<16)?'Camadas de cobre / internas':'Camadas de cobre';
 for(const l of board.layers){const row=el('div',undefined,'layer-row'),lab=el('label',undefined,'check'),c=el('input');c.type='checkbox';c.checked=enabled.has(l);c.onchange=()=>{if(c.checked)enabled.add(l);else enabled.delete(l);schedule();};
 const label=board.layerNames?.[l]||(board.format==='XZZPCB'&&l===1?'1 · TOP':board.format==='XZZPCB'&&l===16?'16 · BOTTOM':'Camada '+l);
 const picker=el('input');picker.type='color';picker.value=color(l);picker.setAttribute('aria-label','Cor · '+label);picker.oninput=()=>{layerColors.set(layerKey(l),picker.value);saveLayerColors();schedule();};
 lab.append(c,document.createTextNode(label));const solo=btn('Só',()=>{enabled=new Set([l]);layers();schedule();});solo.title='Isolar '+label;row.append(lab,picker,solo);box.append(row);
 }
}
$('allLayers').onclick=()=>{if(board){enabled=new Set(board.layers);layers();schedule();}};$('noLayers').onclick=()=>{if(board){enabled.clear();layers();schedule();}};for(const id of ['vias','labels','silk'])$(id).onchange=schedule;
for(const id of ['bodies','pin-one','pin-numbers']){const key='upstation-bv:'+id;try{const saved=localStorage.getItem(key);if(saved!==null)$(id).checked=saved==='true';}catch{}$(id).onchange=()=>{try{localStorage.setItem(key,String($(id).checked));}catch{}schedule();};}
for(const id of ['pads','link-mode'])$(id).onchange=()=>{if(board)renderSelection();schedule();};
try{const saved=localStorage.getItem('upstation-bv:link-mode');if(['auto','always','netweb','constellation','off'].includes(saved))$('link-mode').value=saved==='always'?'netweb':saved;}catch{}
$('link-mode').addEventListener('change',()=>{try{localStorage.setItem('upstation-bv:link-mode',$('link-mode').value);}catch{}});
function searchIndex(){if(!boardSearchIndex||searchAliases!==aliases){boardSearchIndex=buildBoardSearch(board,technicalSearchAliases());searchAliases=aliases;}return boardSearchIndex;}
function activateSearchRow(r){if(r.kind==='net'){
 selectNet(r.item);const points=netPads();if(!points.some(visible)){const point=points.find(p=>['TOP','BOTTOM'].includes(face(p)));if(point)setSide(face(point),false);}fitNet();
 }else if(r.kind==='component')selectPart(r.item);else focusPoint(r.item);}
function renderBoardSearch(offset=0){
 const box=$('results'),q=$('search').value.trim();
 if(!offset)box.replaceChildren();else box.querySelector('[data-more-search]')?.remove();
 box.hidden=!board||!q;if(!board||!q)return;
 const result=searchIndex().search(q,offset,100);
 for(const r of result.rows){
  const title=r.kind==='pad'?pointLabel(r.item):r.name+(r.alias?' · '+r.alias:''),type=r.kind==='net'?'NET':r.kind==='component'?r.item.pins.length+' pinos · '+face(r.item):netName(r.item.net);
  const b=btn(title,()=>{activateSearchRow(r);box.hidden=true;},'result');b.append(el('small',type));box.append(b);
 }
 if(result.total>offset+result.rows.length){const more=btn('Mostrar mais ('+(result.total-offset-result.rows.length)+')',()=>renderBoardSearch(offset+result.rows.length));more.dataset.moreSearch='';box.append(more);}
 if(!result.total)box.append(el('small','Nenhum resultado','muted'));
}
$('search').oninput=()=>renderBoardSearch();
document.addEventListener('keydown',e=>{
 if(e.key!=='/'||e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented||document.querySelector('dialog[open]')||e.target.closest?.('input,textarea,select,[contenteditable=true]')||!$('search').getClientRects().length)return;
 e.preventDefault();$('search').focus();$('search').select();
});
$('search').addEventListener('keydown',e=>{const results=[...$('results').querySelectorAll('button')];if(e.key==='Enter'&&results.length){e.preventDefault();(results.find(b=>b.classList.contains('keyboard-active'))||results[0]).click();}if(['ArrowDown','ArrowUp'].includes(e.key)&&results.length){e.preventDefault();const old=results.findIndex(b=>b.classList.contains('keyboard-active')),i=old<0?(e.key==='ArrowDown'?0:results.length-1):(old+(e.key==='ArrowDown'?1:-1)+results.length)%results.length;results.forEach((b,n)=>b.classList.toggle('keyboard-active',n===i));results[i].scrollIntoView({block:'nearest'});}if(e.key==='Escape')$('results').hidden=true;});
$('search').addEventListener('focus',()=>{if($('search').value.trim()&&$('results').children.length)$('results').hidden=false;});
const settings=$('board-options'),settingsButton=$('board-settings');
function openSettings(open){settings.hidden=!open;settingsButton.setAttribute('aria-expanded',String(open));if(open)settings.scrollTop=0;}
settingsButton.onclick=()=>openSettings(settings.hidden);
$('close-settings').onclick=()=>{openSettings(false);settingsButton.focus();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!settings.hidden){openSettings(false);settingsButton.focus();}});
document.addEventListener('pointerdown',e=>{if(!settings.hidden&&!settings.contains(e.target)&&!settingsButton.contains(e.target))openSettings(false);if(!$('results').hidden&&!$('results').contains(e.target)&&e.target!==$('search'))$('results').hidden=true;});
let layerColorMode=localStorage.getItem('upstation-bv:layer-color-mode')==='true';
const colorFields={inactiveTrace:'Trilhas inativas',background:'Fundo',surface:'Superfície PCB',body:'Corpo dos componentes',normal:'Pads',net:'NET destacada',selected:'Pad selecionado',reference:'Referências',logical:'Ligações lógicas'};
const intensity={traces:1,dimTraces:.24,thickness:.5,logical:1,bodies:1,bodyOpacity:.85,textSize:.5};try{const saved=JSON.parse(localStorage.getItem('upstation-bv:intensity')||'{}');for(const k of Object.keys(intensity))if(Number.isFinite(saved[k]))intensity[k]=Math.max(0,Math.min(1,saved[k]));}catch{}
for(const [k,label] of Object.entries({traces:'Intensidade do cobre',dimTraces:'Cobre atenuado na seleção',thickness:'Espessura visual',logical:'Intensidade das ligações lógicas',bodies:'Intensidade dos componentes não selecionados',bodyOpacity:'Opacidade do corpo dos componentes',textSize:'Tamanho dos textos'})){const row=el('label',label),input=el('input');input.type='range';input.min='0';input.max='1';input.step=k==='bodyOpacity'?'.01':'.05';input.value=intensity[k];input.dataset.intensity=k;input.setAttribute('aria-label',label);const value=el('output',Math.round(intensity[k]*100)+'%');input.oninput=()=>{intensity[k]=Number(input.value);value.textContent=Math.round(intensity[k]*100)+'%';if(k==='bodyOpacity')fullTrace.setAttribute('aria-pressed',String(intensity.bodyOpacity===0));try{localStorage.setItem('upstation-bv:intensity',JSON.stringify(intensity));}catch{}schedule();};row.append(input,value);(['traces','dimTraces','thickness'].includes(k)?$('copper-controls'):$('board-colors')).append(row);}
$('copper-controls').append(btn('Restaurar cobre',()=>{intensity.traces=1;intensity.dimTraces=.24;intensity.thickness=.5;for(const input of $('copper-controls').querySelectorAll('input[type=range]'))input.value=intensity[input.dataset.intensity];if(board){for(const l of board.layers)layerColors.delete(layerKey(l));layers();}saveLayerColors();try{localStorage.setItem('upstation-bv:intensity',JSON.stringify(intensity));}catch{}schedule();}));
const pulseLabel=el('label','Brilho de localização (uma pulsação) '),pulseToggle=el('input');pulseToggle.type='checkbox';pulseToggle.checked=pulseEnabled;pulseToggle.id='location-pulse-enabled';pulseLabel.append(pulseToggle);$('board-colors').append(pulseLabel);
pulseToggle.onchange=()=>{pulseEnabled=pulseToggle.checked;try{localStorage.setItem('upstation-location-pulse',String(pulseEnabled));}catch{}if(!pulseEnabled)stopLocationPulse();};
const pulseStrengthLabel=el('label','Intensidade do brilho'),pulseStrengthInput=el('input');pulseStrengthInput.type='range';pulseStrengthInput.min='0';pulseStrengthInput.max='1';pulseStrengthInput.step='.05';pulseStrengthInput.value=pulseStrength;pulseStrengthInput.setAttribute('aria-label','Intensidade do brilho');pulseStrengthLabel.append(pulseStrengthInput);$('board-colors').append(pulseStrengthLabel);pulseStrengthInput.oninput=()=>{pulseStrength=Number(pulseStrengthInput.value);try{localStorage.setItem('upstation-location-pulse-strength',String(pulseStrength));}catch{}};
const colorInputs=new Map();
const componentPalette=el('details');componentPalette.append(el('summary','Cores por tipo de componente'));
const componentToggle=el('input');componentToggle.type='checkbox';componentToggle.checked=componentColorsEnabled;const componentLabel=el('label','Colorir corpos por tipo ');componentLabel.append(componentToggle);componentPalette.append(componentLabel);
componentToggle.onchange=()=>{componentColorsEnabled=componentToggle.checked;localStorage.setItem('upstation-bv:component-colors',String(componentColorsEnabled));schedule();};
for(const [key,label] of Object.entries({capacitor:'Capacitores',resistor:'Resistores',inductor:'Indutores',ic:'Circuitos integrados',diode:'Diodos',transistor:'Transistores',fuse:'Fusíveis'})){
 const row=el('label',label),input=el('input');input.type='color';input.value=componentColors[key];input.setAttribute('aria-label','Cor: '+label);input.dataset.componentColor=key;input.oninput=()=>{componentColors[key]=input.value;localStorage.setItem('upstation-bv:component-palette',JSON.stringify(componentColors));schedule();};row.append(input);componentPalette.append(row);
}
componentPalette.append(btn('Restaurar cores por tipo',()=>{componentColors={...componentBodyColors};componentColorsEnabled=true;componentToggle.checked=true;componentToggle.dispatchEvent(new Event('change'));for(const input of componentPalette.querySelectorAll('[data-component-color]'))input.value=componentColors[input.dataset.componentColor];localStorage.setItem('upstation-bv:component-palette',JSON.stringify(componentColors));schedule();}));
$('board-colors').append(componentPalette);
try{const saved=JSON.parse(localStorage.getItem('upstation-bv:colors')||'{}');for(const key of Object.keys(colorFields))if(typeof saved?.[key]==='string'&&/^#[0-9a-f]{6}$/i.test(saved[key]))visualColors[key]=saved[key];if(Object.keys(colorFields).filter(k=>k!=='inactiveTrace').every(k=>saved[k]===legacyBoardColors[k]))visualColors={...boardColors};}catch{}
function applyColors(){for(const [key,input] of colorInputs){input.value=visualColors[key];document.documentElement.style.setProperty('--bv-'+key,visualColors[key]);}try{localStorage.setItem('upstation-bv:colors',JSON.stringify(Object.fromEntries(Object.keys(colorFields).map(k=>[k,visualColors[k]]))));}catch{}schedule();}
for(const [key,label] of Object.entries(colorFields)){const row=el('label',label),input=el('input');input.type='color';input.id='color-'+key;input.setAttribute('aria-label',label);input.oninput=()=>{visualColors[key]=input.value;applyColors();};row.append(input);$('board-colors').append(row);colorInputs.set(key,input);}
$('reset-colors').onclick=()=>{visualColors={...boardColors};intensity.bodyOpacity=.85;intensity.textSize=.5;layerColorMode=false;layerToggle.checked=false;localStorage.setItem('upstation-bv:layer-color-mode','false');for(const input of $('board-colors').querySelectorAll('[data-intensity]')){input.value=intensity[input.dataset.intensity];input.dispatchEvent(new Event('input'));}applyColors();};
const presetBar=el('div',undefined,'row'),presetLabel=el('label','Estilos de aparência'),presets=el('select');
presets.setAttribute('aria-label','Estilo da placa');
const appearancePresets={
 'bancada':{...boardColors},
 'cinza':{...boardColors,...legacyBoardColors},
 'claro':{...boardColors,background:'#e8e9e5',surface:'#bcc3b7',body:'#657265',normal:'#f5f2df',net:'#16753a',selected:'#cc311e',reference:'#482400',logical:'#1e8747'},
 'escuro':{...boardColors,background:'#11171c',surface:'#232a2e',body:'#444e51',normal:'#c5cacc',net:'#44e6b0',selected:'#ffbc54',reference:'#edb963',logical:'#44e6b0'},
 'contraste':{...boardColors,background:'#06080a',surface:'#181c20',body:'#606668',normal:'#eeeeee',net:'#00ffaa',selected:'#ffdd00',reference:'#ffffff',logical:'#00ffaa'}
};
for(const [key,label] of [['','Personalizado'],['bancada','Bancada'],['cinza','Cinza técnico anterior'],['claro','Claro'],['escuro','Escuro'],['contraste','Alto contraste']])presets.add(new Option(label,key));
presets.onchange=()=>{if(presets.value){visualColors={...appearancePresets[presets.value]};layerColorMode=presets.value==='cinza';layerToggle.checked=layerColorMode;localStorage.setItem('upstation-bv:layer-color-mode',String(layerColorMode));applyColors();}};
const matchPreset=()=>Object.keys(appearancePresets).find(k=>Object.keys(colorFields).every(field=>appearancePresets[k][field]===visualColors[field]))||'';
presets.value=matchPreset();presetLabel.append(presets);presetBar.append(presetLabel);$('board-colors').prepend(presetBar);
for(const input of colorInputs.values())input.addEventListener('input',()=>{presets.value=matchPreset();});
$('reset-colors').addEventListener('click',()=>presets.value='bancada');

const miniMap=el('canvas');miniMap.id='board-minimap';miniMap.width=180;miniMap.height=108;miniMap.hidden=true;miniMap.setAttribute('aria-label','Minimapa da placa; clique para centralizar');vp.append(miniMap);
const miniToggle=el('input');miniToggle.type='checkbox';miniToggle.checked=localStorage.getItem('upstation-bv:minimap')==='true';const miniLabel=el('label','Minimapa ');miniLabel.className='check';miniLabel.append(miniToggle);$('bodies').parentElement.after(miniLabel);
let miniCache=null;
function miniCamera(){const b=viewBounds(),w=miniMap.width,h=miniMap.height;return {cx:(b.minX+b.maxX)/2,cy:(b.minY+b.maxY)/2,zoom:fitScale(b,w,h,angle),angle,mirror:effectiveMirror(),W:w,H:h};}
function drawMiniMap(){
 miniMap.hidden=!board||!miniToggle.checked||dualFace();if(miniMap.hidden)return;
 const cam=miniCamera(),key=JSON.stringify([fingerprint,side,angle,effectiveMirror()]);
 if(miniCache?.key!==key){const image=document.createElement('canvas');image.width=miniMap.width;image.height=miniMap.height;const c=image.getContext('2d');c.fillStyle='#171b20';c.fillRect(0,0,image.width,image.height);c.strokeStyle='#7b8792';c.beginPath();for(const l of board.outline){if(!visibleLine(l))continue;const a=worldToScreen(l,cam),b=worldToScreen({x:l.x2,y:l.y2},cam);c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);}c.stroke();c.fillStyle='#9daab4';for(const p of board.pins){if(!visible(p))continue;const q=worldToScreen(p,cam);c.fillRect(q.x,q.y,1,1);}miniCache={key,image};}
 const c=miniMap.getContext('2d');c.drawImage(miniCache.image,0,0);c.strokeStyle='#b9ec83';c.lineWidth=1.5;c.beginPath();
 for(const [i,p] of [[0,0],[W,0],[W,H],[0,H]].entries()){const q=worldToScreen(fromScreen(...p),cam);if(i)c.lineTo(q.x,q.y);else c.moveTo(q.x,q.y);}c.closePath();c.stroke();
}
 miniToggle.onchange=()=>{localStorage.setItem('upstation-bv:minimap',String(miniToggle.checked));renderFrame();};
 miniMap.onclick=e=>{if(!board||dualFace())return;const r=miniMap.getBoundingClientRect(),q=screenToWorld((e.clientX-r.left)*miniMap.width/r.width,(e.clientY-r.top)*miniMap.height/r.height,miniCamera());cx=q.x;cy=q.y;schedule();};
const layerToggle=el('input');layerToggle.type='checkbox';layerToggle.checked=layerColorMode;
const layerLabel=el('label','Cores por camada ');layerLabel.className='check';layerLabel.append(layerToggle);$('copper-controls').append(layerLabel);
layerToggle.onchange=()=>{layerColorMode=layerToggle.checked;localStorage.setItem('upstation-bv:layer-color-mode',String(layerColorMode));schedule();};
const fullTrace=btn('Trilhas sob componentes',()=>{const input=$('board-colors').querySelector('[data-intensity=bodyOpacity]');if(intensity.bodyOpacity>0){lastBodyOpacity=intensity.bodyOpacity;input.value=0;}else input.value=lastBodyOpacity;input.dispatchEvent(new Event('input'));fullTrace.setAttribute('aria-pressed',String(intensity.bodyOpacity===0));});
let lastBodyOpacity=.85;fullTrace.setAttribute('aria-pressed',String(intensity.bodyOpacity===0));$('bodies').parentElement.after(fullTrace);
const appearanceDialog=el('dialog'),appearancePanel=document.querySelector('.color-options');
appearanceDialog.setAttribute('aria-label','Aparência da placa');
const appearanceTitle=el('h2','Aparência da placa');
appearancePanel.open=true;appearancePanel.querySelector('summary').hidden=true;
appearanceDialog.append(appearanceTitle,appearancePanel,btn('Fechar',()=>appearanceDialog.close()));
document.body.append(appearanceDialog);
const appearanceButton=btn('Aparência',()=>{openSettings(false);appearanceDialog.showModal();});
appearanceButton.title='Configurar cores da placa e do fundo';
settingsButton.after(appearanceButton);
const shortcutsButton=btn('Atalhos',()=>{
 const dialog=el('dialog');dialog.append(el('h2','Atalhos do Studio'));
 for(const [key,label] of [['/','Pesquisar na placa'],['Shift+F10','Ações da seleção'],['Alt+I','Mostrar ou recolher painel'],['F','Enquadrar placa'],['R','Girar'],['M','Espelhar'],['0 / 1 / 2','Ambas as faces / TOP / BOTTOM'],['+ / −','Zoom'],['Setas','Deslocar placa'],['Espaço (placa)','Alternar TOP / BOTTOM'],['Espaço (PDF)','Manter pressionado para mover'],['Esc','Limpar seleção'],['Ctrl+clique','Mostrar no PDF'],['Ctrl+F (PDF)','Buscar texto'],['F3 / Shift+F3 (PDF)','Próximo / anterior resultado']]){const row=el('p');row.append(el('strong',key),document.createTextNode(' — '+label));dialog.append(row);}
 dialog.append(btn('Fechar',()=>dialog.close()));document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
});appearanceButton.after(shortcutsButton);
shortcutsButton.after(btn('Desfazer',()=>replayEdit()),btn('Refazer',()=>replayEdit(true)));

for(const [key,palette] of Object.entries({surface:['#292e28','#181818','#eeeeee','#205d3c','#244d78','#78282b'],background:['#424242','#181818','#777777','#dddddd','#ffffff']})){
 const input=colorInputs.get(key),row=el('div');row.style.cssText='display:flex;gap:6px;flex-wrap:wrap;margin:6px 0';
 for(const color of palette){const swatch=btn('',()=>{visualColors[key]=color;applyColors();});swatch.title=color;swatch.setAttribute('aria-label',colorFields[key]+' '+color);swatch.style.cssText='background:'+color+';width:28px;height:28px;border:1px solid #888';row.append(swatch);}
 input.parentElement.after(row);
}

const saveIndicator=el('small','Sem alterações','muted');saveIndicator.setAttribute('role','status');saveIndicator.id='save-indicator';shortcutsButton.after(saveIndicator);
let pendingWrites=0,saveFailed=false,saveScheduled=false,recoveryInProgress=false;
const failedRecords=new Set(),pendingRecordWrites=new Set();
const saveModes=['technical','complete','manual'];
let saveMode='technical';try{const mode=localStorage.getItem('upstation-save-mode');if(saveModes.includes(mode))saveMode=mode;}catch{}
const manualSessions=new Map();
function sessionSnapshot(hash){return manualSessions.get(hash)||localStorage.getItem('upstation-bv:'+hash)||'{}';}
const saveControls=el('details',undefined,'save-controls'),saveMenu=el('summary','Salvamento'),modeLabel=el('label','Modo de salvamento '),saveSelect=el('select');
saveControls.append(saveMenu);saveSelect.setAttribute('aria-label','Modo de salvamento');
for(const [v,label] of [['technical','Automático: dados técnicos'],['complete','Automático: sessão completa'],['manual','Manual: sessão']]){const option=el('option',label);option.value=v;saveSelect.append(option);}saveSelect.value=saveMode;
modeLabel.append(saveSelect);saveControls.append(modeLabel,el('small','No modo manual, medições e roteiro aguardam Ctrl+S. Notas, anexos e associações salvas explicitamente continuam protegidos.'),btn('Salvar sessão agora (Ctrl+S)',()=>saveAllSessions()));
saveSelect.onchange=()=>{if(manualSessions.size&&saveSelect.value!=='manual')saveAllSessions();saveMode=saveSelect.value;localStorage.setItem('upstation-save-mode',saveMode);updateSaveIndicator();};
settings.append(saveControls);
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='s'){e.preventDefault();saveAllSessions();}});
window.addEventListener('beforeunload',e=>{if(saveMode==='manual'){persist();if(manualSessions.size){e.preventDefault();e.returnValue='';}}});
function saveAllSessions(){
 clearTimeout(saveTimer);
 try{
  for(const [hash,value] of manualSessions){
   localStorage.setItem('upstation-bv:'+hash,value);
   const x=JSON.parse(value),api=window.upstationLibrary;
   if(api&&hash!==fingerprint){for(const [type,fields] of [['measurements',{measurements:x.measures}],['diagnostic',{requests:x.requests,symptom:x.symptom}]])api.writeRecord(hash,type,JSON.stringify({board:{sha256:hash,name:x.name},...fields})).catch(e=>{saveFailed=true;status('Falha ao salvar registro técnico: '+e.message);updateSaveIndicator();});}
   manualSessions.delete(hash);
  }
  persist(true);window.dispatchEvent(new Event('upstation-save-session'));if(!saveFailed)status('Sessão salva localmente.');
 }catch(e){saveFailed=true;status(e.message);updateSaveIndicator();}
}

function updateSaveIndicator(){const next=(saveFailed||failedRecords.size)?'Falha ao salvar':(pendingWrites||recoveryInProgress)?'Salvando…':saveMode==='manual'&&manualSessions.size?'Não salvo':saveMode==='manual'?'Modo manual':'Salvo localmente';if(saveIndicator.textContent!==next)saveIndicator.textContent=next;}
const recorded = new Map();
applyColors();
function backupRecord(type, fields){
 const api=window.upstationLibrary;
 if(!api||!fingerprint||recoveryInProgress)return;
 const hash=fingerprint,key=hash+':'+type,value=JSON.stringify({board:{sha256:hash,name},...fields},null,2);
 if(recorded.get(key)===value)return;
 recorded.set(key,value);
 pendingWrites++;updateSaveIndicator();
 const entry={hash,promise:null};pendingRecordWrites.add(entry);
 entry.promise=Promise.resolve().then(()=>api.writeRecord(hash,type,value)).then(()=>{if(recorded.get(key)===value)failedRecords.delete(key);}).catch(error=>{
  if(recorded.get(key)===value){failedRecords.add(key);recorded.delete(key);}
  status('Falha ao salvar registro técnico: '+error.message);
 }).finally(()=>{pendingRecordWrites.delete(entry);pendingWrites--;updateSaveIndicator();});
}
async function flushRecordWrites(hash){
 while([...pendingRecordWrites].some(entry=>entry.hash===hash)){
  await Promise.all([...pendingRecordWrites].filter(entry=>entry.hash===hash).map(entry=>entry.promise));
 }
 if([...failedRecords].some(key=>key.startsWith(hash+':')))throw Error('Salvamento atual falhou; restauração cancelada.');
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
const optionalRecords={technical:'upstation-technical:','technical-activity':'upstation-technical-activity:','repair-cases':'upstation-repair-cases:',favorites:'upstation-favorites:','repair-session':'upstation-repair-session:',notes:'upstation-notes:',markers:'upstation-markers:',injection:'upstation-injection:',knowledge:'upstation-knowledge:','repair-history':'upstation-repair-history:',highlights:'upstation-highlights:'};
function persist(forceFull=false){
 if(!fingerprint||recoveryInProgress)return;
 saveScheduled=false;saveFailed=false;
 const key='upstation-bv:'+fingerprint;
 const view={zoom,cx,cy,angle,mirror,orientationVersion:1,side,enabled:[...enabled],pointId:selected?.id,net,part,inspector:inspectorTabs.find(b=>b.getAttribute('aria-selected')==='true')?.id.slice(4),routeStage};
 let prior={};try{prior=JSON.parse(sessionSnapshot(fingerprint));}catch{}
 const full=forceFull===true||saveMode==='complete'||saveMode==='manual';
 const value=JSON.stringify({name,measures,requests,symptom:$('symptom').value,...(full?{view}:prior.view?{view:prior.view}:{})});
 if(saveMode==='manual'&&forceFull!==true){
  if(value!==localStorage.getItem(key))manualSessions.set(fingerprint,value);else manualSessions.delete(fingerprint);
  // Explicitly stored notes and other records are never discarded.
  updateSaveIndicator();return;
 }
 try{const key='upstation-highlights:'+fingerprint,value=JSON.stringify([...activeHighlights()]);if(localStorage.getItem(key)!==value)localStorage.setItem(key,value);}catch{saveFailed=true;}
 for(const [type,prefix] of Object.entries(optionalRecords)){
  try{const raw=localStorage.getItem(prefix+fingerprint);if(raw!==null)backupRecord(type,{data:JSON.parse(raw)});}catch(error){saveFailed=true;console.warn('Registro opcional:',error.message);}
 }
 const symptom=$('symptom').value;
 try{if(localStorage.getItem('upstation-alias:'+fingerprint)!==null)backupRecord('mapping',aliases);}catch{saveFailed=true;}
 try{if(localStorage.getItem(key)!==value)localStorage.setItem(key,value);manualSessions.delete(fingerprint);}
 catch{saveFailed=true;status('Armazenamento local indisponível; exporte a sessão.');}
 backupRecord('measurements',{measurements:measures});
 backupRecord('diagnostic',{requests,symptom});
 updateSaveIndicator();
}
const pointIndexes=new WeakMap();
function locate(id){if(id==null||!board)return undefined;let index=pointIndexes.get(board);if(!index){index=new Map();for(const p of [...board.vias,...board.pins])if(p.id!=null)index.set(p.id,p);pointIndexes.set(board,index);}return index.get(id);}
const stages=[['standby','Standby'],['post-standby','Pós-standby'],['start','Start'],['other','Outras condições']];
function requestStage(r){return stages.some(([k])=>k===r.stage)?r.stage:({'Standby':'standby','Pós-standby':'post-standby','Durante start':'start','Ligado':'other'})[r.condition]||'other';}
function normalizeRequest(r){
 if(!r||typeof r.instruction!=='string'||!r.instruction.trim()||r.instruction.length>5000)throw Error('Instrução inválida');
 const details=Object.fromEntries(['condition','measurementType','result'].filter(k=>typeof r[k]==='string').map(k=>[k,r[k].slice(0,5000)]));
 const out={id:typeof r.id==='string'&&r.id?r.id:crypto.randomUUID(),instruction:r.instruction,stage:requestStage(r),completed:stepState(r)!=='pending',status:stepState(r),routeId:routeId(r),routeTitle:routeTitle(r),...details};
 if(typeof r.net==='string'){const matches=[...board.nets].filter(([id,n])=>n===r.net);if(matches.length!==1)throw Error('NET inexistente ou ambígua: '+r.net);const [netId]=matches[0];if(!board.pins.some(p=>p.net===netId)&&!board.vias.some(p=>p.net===netId))throw Error('NET sem pontos de medição');return {...out,netId,net:r.net};}
 if(!locate(r.pointId))throw Error('Ponto inexistente: '+r.pointId);
 return {...out,pointId:r.pointId};
}
function mergeRequests(current,incoming){const key=r=>JSON.stringify([r.pointId??null,r.net??null,r.instruction,routeId(r),requestStage(r),r.condition||'',r.measurementType||'']);const out=[...current],seen=new Set(current.map(key));for(const r of incoming){if(!seen.has(key(r))){out.push(r);seen.add(key(r));}}return out;}
function measurementDelta(m,ref){
 const numeric=v=>typeof v==='number'?v:typeof v==='string'&&/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(v.trim())?Number(v.replace(',','.')):NaN;
 if(m.unit!==ref.unit||m.type!==ref.type||m.condition!==ref.condition||m.pointId!==ref.pointId)return null;
 if(m.type==='Consumo por injeção'&&JSON.stringify(m.injection||{})!==JSON.stringify(ref.injection||{}))return null;
 const x=numeric(m.value),y=numeric(ref.value);return Number.isFinite(x)&&Number.isFinite(y)?Number((x-y).toPrecision(8)):null;
}
let routeStage='standby',activeRoute='legacy',routeFilter='all',routeSingle=false,routeStep=0;
const activeRequests=()=>requests.filter(t=>routeId(t)===activeRoute);
function editRequests(next){rememberEdit('requests',requests,next);requests=next;persist();history();schedule();}
function confirmRoute(message){return new Promise(resolve=>{const d=el('dialog');d.setAttribute('aria-label','Confirmar alteração do roteiro');d.append(el('p',message),btn('Cancelar',()=>d.close('cancel')),btn('Confirmar',()=>d.close('yes')));document.body.append(d);d.addEventListener('close',()=>{resolve(d.returnValue==='yes');d.remove();},{once:true});d.showModal();});}
function routeChoice(){return new Promise(resolve=>{const d=el('dialog');d.setAttribute('aria-label','Importar roteiro');d.append(el('h2','Já existe um roteiro'),el('p','Escolha como importar. As referências e medições permanentes não serão removidas.'));for(const [label,v] of [['Substituir roteiro atual','replace'],['Manter separado','separate'],['Cancelar','cancel']])d.append(btn(label,()=>d.close(v)));document.body.append(d);d.addEventListener('close',()=>{resolve(d.returnValue||'cancel');d.remove();},{once:true});d.showModal();});}
let measurementFilter='all',measurementLimit=50;
const activeRepairCases=new Map();
function repairSessionState(hash=fingerprint){if(activeRepairCases.has(hash))return activeRepairCases.get(hash);try{const value=JSON.parse(localStorage.getItem('upstation-repair-session:'+hash)||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}}
function setRepairSession(id,phase='before'){if(!fingerprint)return;const state={id,phase:phase==='after'?'after':'before'};activeRepairCases.set(fingerprint,state);try{localStorage.setItem('upstation-repair-session:'+fingerprint,JSON.stringify(state));backupRecord('repair-session',{data:state});}catch(e){status('Sessão mantida em memória: '+e.message);}hideHover();schedule();}
function currentRepairPhase(){return repairSessionState().phase==='after'?'after':'before';}
const measureCasePhase=el('select');measureCasePhase.id='measure-case-phase';measureCasePhase.hidden=true;measureCasePhase.setAttribute('aria-label','Fase do caso na medição');measureCasePhase.add(new Option('Antes do reparo','before'));measureCasePhase.add(new Option('Depois do reparo','after'));measureCasePhase.onchange=()=>{const c=currentRepairCase();if(c){setRepairSession(c.id,measureCasePhase.value);history();}};$('measure').prepend(measureCasePhase);
function repairCases(){try{const a=JSON.parse(localStorage.getItem('upstation-repair-cases:'+fingerprint)||'[]');return Array.isArray(a)?a:[];}catch{return [];}}
function currentRepairCase(){return repairCases().find(c=>c.id===repairSessionState().id);}
function visibleMeasurements(){return measurementsForCase(measures,currentRepairCase()?.id||'');}
function saveRepairCases(cases){localStorage.setItem('upstation-repair-cases:'+fingerprint,JSON.stringify(cases));backupRecord('repair-cases',{data:cases});persist();history();}
function activeSessionReport(){const c=currentRepairCase();return formatDiagnosticSession(technicalActivity(),c?.id||'avulso',technicalData.methods,describeTechnicalTarget,measures,c,name);}
function openRepairOutcome(caseId,onSaved=()=>{}){
 const hash=fingerprint,original=board,record=repairCases().find(c=>c.id===caseId);if(!record||!hash)return;
 const d=el('dialog');d.className='technical-dialog diagnostic-outcome-dialog';d.setAttribute('aria-label','Desfecho da sessão');
 const select=el('select');select.setAttribute('aria-label','Resultado da sessão');
 for(const [value,label] of [['pending','Em análise'],['resolved','Resolvido'],['unresolved','Não resolvido']])select.add(new Option(label,value));
 select.value=record.resolution||'pending';
 const note=el('textarea');note.setAttribute('aria-label','Solução / observação');note.placeholder='Ex.: C654 substituído; equipamento aprovado em teste.';note.value=record.outcome||'';note.maxLength=20000;note.rows=5;
 const info=el('small');if(record.closed&&!record.resolution)info.textContent='Caso antigo encerrado sem classificação. Selecione o resultado.';
 const statusLabel=el('label','Resultado');statusLabel.append(select);const noteLabel=el('label','Solução / observação');noteLabel.append(note);
 const save=btn('Salvar desfecho',()=>{
  if(fingerprint!==hash||board!==original){info.textContent='A placa foi alterada. Reabra a sessão.';return;}
  try{const cases=repairCases(),latest=cases.find(c=>c.id===caseId);if(!latest)throw Error('Sessão não encontrada');const updated=updateRepairOutcome(latest,select.value,note.value);saveRepairCases(cases.map(c=>c.id===caseId?updated:c));d.close();onSaved();status('Desfecho salvo.');}catch(e){info.textContent=e.message;}
 });
 d.append(el('h2','Desfecho'+(record.serviceOrder?' — OS '+record.serviceOrder:'')),statusLabel,noteLabel,info,btn('Cancelar',()=>d.close()),save);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
}
// Lookup other boards read-only. Existing renderer data wins over a disk
// snapshot; the search never restores records or opens a board implicitly.
function localHistoryHashes(){
 const hashes=new Set();for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i),m=/^upstation-(?:repair-cases|technical-activity):([a-f0-9]{64})$/.exec(k||'');if(m)hashes.add(m[1]);}return hashes;
}
function readHistoryLocal(key){try{const raw=localStorage.getItem(key);return raw===null?undefined:JSON.parse(raw);}catch{return undefined;}}
function activeRepairJournal(){return buildRepairJournal({hash:fingerprint,name,cases:repairCases(),activity:technicalActivity(),methods:technicalData.methods,measurements:measures,describe:describeTechnicalTarget,includeAvulso:true});}
async function otherRepairJournal(hash){
 const local={cases:readHistoryLocal('upstation-repair-cases:'+hash),activity:readHistoryLocal('upstation-technical-activity:'+hash),technical:readHistoryLocal('upstation-technical:'+hash)};
 let session;try{const raw=manualSessions.get(hash)||localStorage.getItem('upstation-bv:'+hash);if(raw)session=JSON.parse(raw);}catch{}
 const api=window.upstationLibrary,disk=api?.readRepairJournal&&(local.cases===undefined||local.activity===undefined||local.technical===undefined||!session?.name||!Array.isArray(session?.measures))?await api.readRepairJournal(hash):{};
 const tech=local.technical??disk?.technical?.data;
 return buildRepairJournal({hash,name:session?.name||boardTabs.get(hash)?.name||disk?.['repair-cases']?.board?.name||disk?.['technical-activity']?.board?.name||'Placa '+hash.slice(0,12),
  cases:local.cases??disk?.['repair-cases']?.data??[],activity:local.activity??disk?.['technical-activity']?.data??{},
  methods:tech?.board?.sha256===hash&&Array.isArray(tech.methods)?tech.methods:[],measurements:Array.isArray(session?.measures)?session.measures:disk?.measurements?.measurements||[]});
}
function openDiagnosticSessions(){
 const hash=fingerprint,original=board;if(!hash||!original)return;
 const guard=()=>hash===fingerprint&&original===board;
 const dialog=el('dialog');dialog.className='technical-dialog diagnostic-session-picker';dialog.setAttribute('aria-label','Sessões de diagnóstico');
 const heading=el('h2','Sessões de diagnóstico'),list=el('div',undefined,'diagnostic-session-list'),search=el('input');search.placeholder='Pesquisar OS, sinal, valor ou solução';search.setAttribute('aria-label','Pesquisar sessão');search.maxLength=240;
 const info=el('small'),feedback=el('small',undefined,'diagnostic-journal-feedback'),outcomeArea=el('div',undefined,'diagnostic-outcome-area');
 const scope=el('select');scope.setAttribute('aria-label','Escopo do histórico');scope.add(new Option('Nesta placa','board'));scope.add(new Option('Todas as placas','all'));
 const searchRow=el('div',undefined,'diagnostic-journal-search');searchRow.append(search,scope);
 let current=activeRepairJournal(),others=[],allLoaded=false,loading=false,partial=false,limit=80;
 const activate=id=>{if(!guard())return;setRepairSession(id,id===currentRepairCase()?.id?currentRepairPhase():'before');dialog.close();history();refreshMeasurementControls();showInspector('diagnostic');};
 const inspect=entry=>{
  if(!guard())return;
  const d=el('dialog');d.className='technical-dialog diagnostic-case-detail';d.setAttribute('aria-label','Detalhes do caso');
  const caseId=entry.case.id,summary=el('pre',journalCaseText(entry));d.append(el('h2',entry.label),summary);
  if(entry.hash===hash){d.append(btn('Retomar sessão',()=>{if(!guard())return;if(caseId!=='avulso'&&!repairCases().some(c=>c.id===caseId)){status('Sessão não está mais disponível.');d.close();return;}d.close();activate(caseId==='avulso'?'':caseId);}));}
  else d.append(el('small','Consulta de outra placa. Abra o boardview original para retomar a OS. Identidade: '+entry.hash.slice(0,12)));
  d.append(btn('Fechar',()=>d.close()));document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
 };
 async function loadOthers(){
  if(loading||allLoaded)return;loading=true;render();
  const hashes=localHistoryHashes();try{if(window.upstationLibrary?.listRepairBoards)for(const h of await window.upstationLibrary.listRepairBoards())hashes.add(h);}catch{partial=true;}
  hashes.delete(hash);
  const targets=[...hashes].filter(h=>/^[a-f0-9]{64}$/.test(h));const entries=[];
  for(let n=0;n<targets.length;n+=4){
   if(!guard()||!dialog.isConnected)return;
   const group=await Promise.allSettled(targets.slice(n,n+4).map(otherRepairJournal));
   for(const r of group)if(r.status==='fulfilled')entries.push(...r.value);else partial=true;
  }
  if(!guard()||!dialog.isConnected)return;others=entries;allLoaded=true;loading=false;render();
 }
 function reload(){current=activeRepairJournal();render();}
 function render(){
  list.replaceChildren();outcomeArea.replaceChildren();if(!guard())return;
  const selectedCase=currentRepairCase(),active=selectedCase?.id||'avulso';
  if(selectedCase){const resultButton=btn(selectedCase.closed?'Editar desfecho':'Finalizar sessão',()=>openRepairOutcome(selectedCase.id,reload));outcomeArea.append(resultButton,el('small',repairOutcomeLabel(selectedCase)));}
  const searching=!!search.value.trim(),all=scope.value==='all';
  const index=(all?[...current,...others]:current).filter(e=>e.case.id!=='avulso'||e.hash===hash&&active==='avulso'||e.rows.length);
  const hits=searchRepairJournal(index,search.value);
  for(const {entry:e,matches} of hits.slice(0,limit)){
   const c=e.case,id=c.id,isActive=e.hash===hash&&id===active;
   const b=btn('',()=>inspect(e));b.className='diagnostic-session-item';b.setAttribute('aria-pressed',String(isActive));
   b.append(el('strong',e.label+(isActive?' · Atual':'')),el('small',[all?e.name:'',c.serviceOrder?c.title:'',id==='avulso'?'':e.status,e.confirmed+' testes conferidos',e.observed?e.observed+' medições registradas':'',e.created?e.created.slice(0,10):''].filter(Boolean).join(' · ')));
   if(searching&&matches.length){const match=el('small',journalReadingText(matches[0]));match.className='diagnostic-match-preview';b.append(match);}
   if(c.outcome){const note=el('small',c.outcome);note.className='diagnostic-outcome-preview';b.append(note);}list.append(b);
  }
  feedback.textContent=hits.length+' '+(hits.length===1?'sessão':'sessões')+(all&&loading?' · Carregando histórico local…':'')+(all&&partial?' · Algumas placas não puderam ser consultadas.':'');
  if(!list.children.length)list.append(el('small',all&&loading?'Pesquisando outras placas…':'Nenhuma sessão encontrada.'));
  if(hits.length>limit)list.append(btn('Mostrar mais',()=>{limit+=80;render();}));
 }
 const create=btn('＋ Nova sessão',()=>{
  if(!guard())return;
  const form=el('form');form.className='diagnostic-session-form';
  const os=el('input'),title=el('input');os.maxLength=200;title.maxLength=2000;os.placeholder='Número da OS (opcional)';os.setAttribute('aria-label','Número da OS');title.placeholder='Identificação ou sintoma (opcional)';title.setAttribute('aria-label','Identificação ou sintoma');
  const submit=btn('Criar sessão',()=>{
   if(!guard())return;const serviceOrder=os.value.trim(),existing=serviceOrder&&repairCases().find(c=>String(c.serviceOrder||'').trim().toLowerCase()===serviceOrder.toLowerCase());
   if(existing){info.textContent='Esta OS já existe. Selecione-a para continuar.';scope.value='board';search.value=serviceOrder;form.remove();create.hidden=false;render();return;}
   try{const c={id:crypto.randomUUID(),title:title.value.trim()||'Sessão '+new Date().toLocaleString('pt-BR'),serviceOrder,created:new Date().toISOString(),closed:false,outcome:''};saveRepairCases([...repairCases(),c]);activate(c.id);}catch(e){info.textContent=e.message;}
  });form.onsubmit=e=>{e.preventDefault();submit.click();};form.append(os,title,submit,btn('Cancelar',()=>{form.remove();create.hidden=false;info.textContent='';}));create.hidden=true;dialog.insertBefore(form,info);os.focus();
 });search.oninput=()=>{limit=80;render();};scope.onchange=()=>{limit=80;render();if(scope.value==='all')void loadOthers();};
 dialog.append(heading,searchRow,feedback,list,outcomeArea,create,info,btn('Fechar',()=>dialog.close()));document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});render();dialog.showModal();
}
function renderRepairCases(h){
 const cases=repairCases(),hash=fingerprint,active=currentRepairCase(),panel=el('details');panel.open=!!active;
 panel.append(el('summary','Casos de reparo ('+cases.length+')'));
 const picker=el('select');picker.setAttribute('aria-label','Caso de reparo ativo');picker.add(new Option('Sem caso individual',''));
 for(const c of cases)picker.add(new Option((c.serviceOrder?'OS '+c.serviceOrder+' · ':'')+c.title+(c.closed?' · '+repairOutcomeLabel(c):''),c.id));
 picker.value=active?.id||'';picker.onchange=()=>{if(hash!==fingerprint)return;setRepairSession(picker.value);history();refreshMeasurementControls();showInspector('diagnostic');};
 panel.append(picker,btn('Novo caso',async()=>{const title=await askText('Identificação ou sintoma do equipamento','');if(!title?.trim()||hash!==fingerprint)return;const serviceOrder=await askText('Número da ordem de serviço (opcional)','');if(hash!==fingerprint)return;const c={id:crypto.randomUUID(),title:title.trim(),serviceOrder:(serviceOrder||'').trim(),created:new Date().toISOString(),closed:false,outcome:''};setRepairSession(c.id);saveRepairCases([...repairCases(),c]);refreshMeasurementControls();showInspector('diagnostic');}));
 if(active){
 const fields=el('details');fields.append(el('summary','Dados do equipamento e laudo'));
 for(const [key,label] of [['serviceOrder','Número da OS (opcional)'],['model','Modelo'],['symptom','Sintoma'],['errorCode','Código de erro'],['cause','Causa identificada'],['correction','Correção realizada'],['result','Resultado dos testes']]){
  const row=el('label',label),input=el(key==='serviceOrder'||key==='model'||key==='errorCode'?'input':'textarea');input.value=active[key]||'';row.append(input);fields.append(row);
  input.onchange=()=>{if(hash!==fingerprint)return;const next=repairCases().map(c=>c.id===active.id?{...c,[key]:input.value.trim()}:c);try{localStorage.setItem('upstation-repair-cases:'+hash,JSON.stringify(next));persist();}catch(e){status(e.message);}};
 }
 const report=()=>{
  const c=repairCases().find(x=>x.id===active.id);if(!c||hash!==fingerprint)return '';
  const lines=['UPStation Games — Relatório técnico',c.title,...[['Ordem de serviço',c.serviceOrder],['Modelo',c.model],['Sintoma',c.symptom],['Código de erro',c.errorCode],['Causa identificada',c.cause],['Correção realizada',c.correction],['Resultado dos testes',c.result],['Desfecho',repairOutcomeLabel(c)],['Observações',c.outcome]].filter(x=>x[1]).map(x=>x.join(': '))];
  const observations=measures.filter(m=>m.caseId===c.id&&m.kind!=='reference');
  if(observations.length)lines.push('', 'Medições registradas:',...observations.map(m=>[m.repairPhase==='after'?'Depois':'Antes',m.ref+' '+m.pin,m.net,m.type,m.value+' '+m.unit,m.condition,m.injection?.voltageV!=null?'Injeção: '+m.injection.voltageV+' V':'',m.notes].filter(Boolean).join(' · ')));
  const caseActivity=technicalActivity();for(const [key,a] of Object.entries(caseActivity)){let ids;try{ids=JSON.parse(key);}catch{continue;}if(ids?.[0]!==c.id)continue;if(Number.isSafeInteger(a.supersededBy)&&Object.hasOwn(caseActivity,JSON.stringify([ids[0],a.methodId,a.supersededBy])))continue;const m=technicalData.methods.find(m=>m.id===a.methodId&&m.version===a.version);const snapshot=a.snapshot||(m?diagnosticSnapshot(m,describeTechnicalTarget):{title:'Sequência '+a.methodId+' · v'+a.version,steps:Object.keys(a.results).map(id=>({id,signal:id}))});const section=formatDiagnosticSection(snapshot,a.results);if(section)lines.push('',section);}
  return lines.join('\n');
 };
 fields.append(btn('Copiar laudo técnico',async()=>{try{const value=report();if(value){await navigator.clipboard.writeText(value);status('Laudo copiado');}}catch(e){status('Não foi possível copiar: '+e.message);}}),btn('Exportar laudo TXT',()=>{const value=report();if(value)saveDownload(new Blob([value],{type:'text/plain;charset=utf-8'}),'laudo-'+(repairCases().find(c=>c.id===active.id)?.serviceOrder||active.id).replace(/[^a-zA-Z0-9_-]/g,'_')+'.txt');}));
 panel.append(fields);
 const phase=el('select');phase.setAttribute('aria-label','Etapa da medição');phase.add(new Option('Antes do reparo','before'));phase.add(new Option('Depois do reparo','after'));phase.value=currentRepairPhase();phase.onchange=()=>{if(hash===fingerprint){setRepairSession(active.id,phase.value);measureCasePhase.value=phase.value;}};
 panel.append(phase,el('small','Novas medições observadas serão vinculadas a este caso. Referências permanecem independentes.'),btn(active.closed?'Editar desfecho':'Finalizar sessão',()=>openRepairOutcome(active.id)));
 if(active.outcome)panel.append(el('small',active.outcome));
 }
 h.append(panel);
}

function renderQuickTests(container){
 const hash=fingerprint,panel=el('details');panel.append(el('summary','Pontos de teste rápidos'));
 panel.append(el('small','Atalhos para favoritos e etapas existentes. Nenhuma medição é registrada automaticamente.'));
 const observed=visibleMeasurements().filter(m=>m.kind!=='reference');
 const add=(label,points,go)=>{const row=el('div',undefined,'measurement'),ids=new Set(points.map(p=>p.id)),last=observed.filter(m=>ids.has(m.pointId)).at(-1);const button=btn(label,()=>{if(hash===fingerprint)go();},'point');button.disabled=!points.length;row.append(button,el('small',last?'Última: '+last.value+' '+last.unit+' · '+last.condition+(last.repairPhase==='after'?' · Depois':last.repairPhase==='before'?' · Antes':''):'Sem medição registrada'));panel.append(row);};
 const favorites=boardFavorites();if(favorites.length)panel.append(el('strong','Favoritos'));
 for(const item of favorites){if(item.kind==='component'){const p=board.parts.find(p=>p.ref===item.ref);add(item.ref,p?.pins||[],()=>selectPart(p));}else if(board.nets.has(item.id)){const points=[...board.pins,...board.vias].filter(p=>p.net===item.id);add(netName(item.id),points,()=>{selectNet(item.id);fitNet();});}}
 if(!favorites.length)panel.append(el('small','Adicione favoritos para começar.'));
 container.append(panel);
}
function history(){
 const h=$('history'),allVisible=visibleMeasurements();
 const visibleMeasures=allVisible.filter(m=>measurementFilter==='references'?m.kind==='reference':measurementFilter==='selection'?selected?m.pointId===selected.id:net!==null?m.netId===net:part?m.ref===part:false:true);
 h.replaceChildren();const controls=el('div',undefined,'measurement-toolbar'),filter=el('select');
 filter.setAttribute('aria-label','Filtrar medições');for(const [label,value] of [['Todas','all'],['Seleção atual','selection'],['Referências','references']])filter.add(new Option(label,value));filter.value=measurementFilter;filter.onchange=()=>{measurementFilter=filter.value;measurementLimit=50;history();};
 controls.append(el('strong','Medições ('+visibleMeasures.length+')'),filter);h.append(controls);
 // Bound DOM work without discarding records. Comparisons still consider all
 // compatible records for the same point, type, condition and unit.
 const key=m=>JSON.stringify([m.pointId,m.type,m.condition,m.unit]),referenceIndex=new Map(),beforeIndex=new Map(),beforeKey=m=>JSON.stringify([m.caseId,key(m),m.type==='Consumo por injeção'?JSON.stringify(m.injection||{}):'']);
 for(const m of measures){const k=key(m);if(m.kind==='reference'){let list=referenceIndex.get(k);if(!list)referenceIndex.set(k,list=[]);list.push(m);if(list.length>3)list.shift();}else if(m.caseId&&m.repairPhase==='before'&&measurementDelta(m,m)!==null)beforeIndex.set(beforeKey(m),m);}

 $('repair-cases').replaceChildren();if(board)renderRepairCases($('repair-cases'));
 if(technicalMountedCase!==currentRepairCase()?.id)renderTechnical();
 const phaseField=$('measure-case-phase');phaseField.hidden=!currentRepairCase();phaseField.value=currentRepairPhase();
 for(const m of visibleMeasures.slice(-measurementLimit).reverse()){
  const item=el('div',undefined,'measurement');
  item.append(btn(m.ref+' · '+m.pin,()=>{const p=locate(m.pointId);if(p)focusPoint(p);},'point'),btn('×',()=>{if(!confirm('Excluir esta medição?'))return;const before=measures;measures=measures.filter(a=>a.id!==m.id);rememberEdit('measurements',before,measures);persist();history();schedule();}),el('small',(m.kind==='reference'?'Referência informada · ':'')+m.value+' '+m.unit+(m.injection?.voltageV!=null?' @ '+m.injection.voltageV+' V injetados':'')+' · '+m.type+' · '+m.condition+(m.notes?' · '+m.notes:'')));
  if(m.caseId){item.append(el('small',m.repairPhase==='after'?'Depois do reparo':'Antes do reparo'));if(m.repairPhase==='after'){const prior=beforeIndex.get(beforeKey(m));if(prior&&measurementDelta(m,prior)!==null){const delta=measurementDelta(m,prior);item.append(el('small','Antes: '+prior.value+' '+prior.unit+' · diferença '+(delta>0?'+':'')+delta+' '+m.unit));}}}
  if(m.kind==='reference')item.append(el('small','Fonte: '+(m.source||'não informada')));
  else{const refs=referenceIndex.get(key(m))||[];for(const ref of refs){const delta=measurementDelta(m,ref);if(delta!==null)item.append(el('small','Referência '+ref.value+' '+ref.unit+' · diferença '+(delta>0?'+':'')+delta+' '+m.unit+' · '+(ref.source||'fonte não informada')));}}
  h.append(item);
 }
 if(visibleMeasures.length>measurementLimit)h.append(btn('Mostrar mais ('+(visibleMeasures.length-measurementLimit)+')',()=>{measurementLimit+=50;history();}));
 if(!visibleMeasures.length)h.append(el('small',measurementFilter==='selection'?'Selecione um pad, componente ou NET com medições.':'Nenhuma medição neste filtro.'));
 const r=$('requests');r.replaceChildren();if(!board)return;
 const groups=routeGroups(requests);if(!groups.some(g=>g.id===activeRoute))activeRoute=groups[0]?.id||'legacy';
 const group=activeRequests(),done=group.filter(t=>stepState(t)!=='pending').length;
 r.append(el('h2','Roteiro ('+done+'/'+group.length+')'));
 if(groups.length){const picker=el('select');picker.setAttribute('aria-label','Roteiro ativo');for(const g of groups)picker.add(new Option(g.title,g.id));picker.value=activeRoute;picker.onchange=()=>{activeRoute=picker.value;routeFilter='all';routeStep=0;history();schedule();};r.append(picker);
 const progress=el('progress');progress.max=group.length;progress.value=done;progress.setAttribute('aria-label','Progresso do roteiro');r.append(progress);
 const filter=el('select');filter.setAttribute('aria-label','Filtrar etapas');for(const [v,label] of [['all','Todas'],['pending','Pendentes'],['incorrect','Incorretas'],['correct','Corretas'],['reviewed','Concluídas (legado)']])filter.add(new Option(label,v));filter.value=routeFilter;filter.onchange=()=>{routeFilter=filter.value;routeStep=0;history();};r.append(filter);
 const tools=el('details');tools.append(el('summary','Gerenciar roteiro'),btn('Reiniciar diagnóstico',async()=>{const hash=fingerprint,id=activeRoute;if(await confirmRoute('Reiniciar resultados deste roteiro?')&&hash===fingerprint)editRequests(requests.map(t=>routeId(t)===id?{...setStepState(t,'pending'),result:''}:t));}),btn('Remover roteiro',async()=>{const hash=fingerprint,id=activeRoute;if(await confirmRoute('Remover o roteiro atual? As referências originais e medições serão preservadas.')&&hash===fingerprint)editRequests(requests.filter(t=>routeId(t)!==id));}));r.append(tools);
 }
 if(!group.length)r.append(el('small','Importe um roteiro ou adicione uma etapa.'));
 const filteredSteps=group.filter(t=>routeFilter==='all'||stepState(t)===routeFilter);
 if(group.length){const mode=el('label','Uma etapa por vez '),toggle=el('input');toggle.type='checkbox';toggle.checked=routeSingle;toggle.onchange=()=>{routeSingle=toggle.checked;routeStep=0;history();};mode.append(toggle);r.append(mode);}
 routeStep=Math.max(0,Math.min(routeStep,filteredSteps.length-1));
 if(routeSingle&&filteredSteps.length){const nav=el('div',undefined,'row'),prev=btn('Anterior',()=>{routeStep--;history();}),next=btn('Próxima',()=>{routeStep++;history();});prev.disabled=routeStep===0;next.disabled=routeStep===filteredSteps.length-1;nav.append(prev,el('small',(routeStep+1)+' / '+filteredSteps.length),next);r.append(nav);}
 for(const t of routeSingle?filteredSteps.slice(routeStep,routeStep+1):filteredSteps){
  const p=locate(t.pointId),target=p?pointLabel(p):t.netId!=null&&board.nets.has(t.netId)?netName(t.netId):'Ponto indisponível',row=el('div',undefined,'route-step');
  row.dataset.status=stepState(t);
  const focus=btn(target,()=>{if(p)focusPoint(p);else if(board.nets.has(t.netId)){selectNet(t.netId);fitNet();}},'point target');
  focus.append(el('small',t.instruction));row.append(focus);
  const condition=[t.condition,t.measurementType].filter(Boolean).join(' · ');if(condition)row.append(el('small',condition));
  if(stepState(t)==='reviewed')row.append(el('small','Concluída anteriormente, sem resultado classificado'));
  const actions=el('div',undefined,'route-actions');
  for(const [value,label,symbol] of [['correct','Correto','✓'],['incorrect','Incorreto','✗']]){
   const b=btn(symbol,()=>{editRequests(requests.map(x=>x===t?setStepState(x,stepState(x)===value?'pending':value):x));});b.setAttribute('aria-label',label+' '+t.instruction);b.setAttribute('aria-pressed',String(stepState(t)===value));b.dataset.result=value;actions.append(b);
  }
  const note=btn(t.result?'Observação ✓':'+ Obs.',async()=>{const hash=fingerprint,v=await askText('Resultado observado (opcional)',t.result||'');if(v!==null&&hash===fingerprint&&requests.includes(t))editRequests(requests.map(x=>x===t?{...x,result:v}:x));});actions.append(note);
  if(t.result)row.append(el('small',t.result));row.append(actions);
  const more=el('details');more.append(el('summary','Mais'),btn('Excluir etapa',async()=>{const hash=fingerprint;if(await confirmRoute('Excluir etapa do roteiro?')&&hash===fingerprint)editRequests(requests.filter(x=>x!==t));}),btn('Subir etapa',()=>{const i=requests.indexOf(t),prior=requests.slice(0,i).findLastIndex(x=>routeId(x)===activeRoute);if(prior>=0){const next=[...requests];[next[i],next[prior]]=[next[prior],next[i]];editRequests(next);}}));row.append(more);r.append(row);
 }
 const extra=el('details');extra.append(el('summary','Adicionar etapa'),btn('Adicionar etapa à seleção',async()=>{
 const hash=fingerprint,target=selected?{pointId:selected.id}:net!==null?{net:netName(net)}:null;if(!target){status('Selecione um pad, via ou NET primeiro');return;}
 const instruction=await askText('Instrução da etapa','');if(!instruction?.trim()||hash!==fingerprint)return;try{editRequests([...requests,normalizeRequest({...target,instruction:instruction.trim(),stage:routeStage,routeId:activeRoute,routeTitle:groups.find(g=>g.id===activeRoute)?.title||'Roteiro atual'})]);}catch(e){status(e.message);}
 }));r.append(extra);renderQuickTests(r);
}
const hoverToggle=el('input');hoverToggle.type='checkbox';hoverToggle.checked=localStorage.getItem('upstation-hover-visible')!=='false';const hoverLabel=el('label','Mostrar informações ao passar o mouse ');hoverLabel.append(hoverToggle);$('labels').parentElement.after(hoverLabel);hoverToggle.onchange=()=>{localStorage.setItem('upstation-hover-visible',String(hoverToggle.checked));hideHover();};
const injectionOption=new Option('Consumo por injeção','Consumo por injeção');$('type').add(injectionOption);$('type').add(new Option('Amplitude'));for(const u of ['A','mA','µA','Vpp'])$('unit').add(new Option(u));
const injectionFields=el('fieldset');injectionFields.hidden=true;injectionFields.append(el('legend','Condições de injeção (opcionais)'));
for(const [id,label] of [['injection-voltage','Tensão aplicada (V)'],['injection-limit','Limite de corrente (A)'],['injection-polarity','Polaridade / referência']]){const l=el('label',label),i=el('input');i.id=id;i.placeholder='Não informado';if(id!=='injection-polarity')i.inputMode='decimal';l.append(i);injectionFields.append(l);}
$('notes').before(injectionFields);
const useInjectionDefault=btn('Usar tensão cadastrada',()=>{const d=injectionDefaults(),v=(net!==null&&Object.hasOwn(d.nets||{},netName(net))?d.nets[netName(net)]:d.board);if(v==null){status('Nenhuma tensão cadastrada');return;}$('injection-voltage').value=v;});useInjectionDefault.type='button';injectionFields.append(useInjectionDefault);
const recordKind=el('select');recordKind.id='measurement-kind';recordKind.add(new Option('Medição realizada','observed'));recordKind.add(new Option('Valor de referência','reference'));const kindLabel=el('label','Registro');kindLabel.append(recordKind);$('measure').prepend(kindLabel);const referenceLabel=el('label','Fonte da referência (opcional)'),referenceSource=el('input');referenceSource.placeholder='Placa funcional, documento, etc.';referenceLabel.append(referenceSource);referenceLabel.hidden=true;kindLabel.after(referenceLabel);recordKind.onchange=()=>{referenceLabel.hidden=recordKind.value!=='reference';};
function injectionData(){const out={};for(const [id,key] of [['injection-voltage','voltageV'],['injection-limit','currentLimitA'],['injection-polarity','polarity']]){const raw=$(id).value.trim();if(!raw)continue;if(key==='polarity'){out[key]=raw;continue;}const n=Number(raw.replace(',','.'));if(!Number.isFinite(n)||key==='currentLimitA'&&n<0)throw Error('Valor de injeção inválido: '+raw);out[key]=n;}return out;}
$('type').onchange=()=>{$('unit').value=({Tensão:'V',Resistência:'Ω','Modo diodo':'V',Frequência:'MHz',Continuidade:'—',Observação:'—',Amplitude:'Vpp','Consumo por injeção':'mA'})[$('type').value];injectionFields.hidden=$('type').value!=='Consumo por injeção';if($('type').value==='Resistência'||$('type').value==='Modo diodo'||$('type').value==='Continuidade')$('condition').value='Desligado / sem energia';};
$('measure').onsubmit=e=>{e.preventDefault();if(!selected||!$('value').value.trim())return;let p=selected,extra={kind:recordKind.value,...(recordKind.value==='reference'?{source:referenceSource.value.trim()}: {})};const repair=currentRepairCase();if(recordKind.value==='observed'&&repair){if(repair.closed){status('Reabra o caso antes de registrar medições.');return;}extra.caseId=repair.id;extra.repairPhase=currentRepairPhase();}if(recordKind.value==='reference'&&!confirm('Registrar como referência informada por você? Use apenas uma condição comprovadamente conhecida; medições de placa defeituosa devem ficar como observações.'))return;if($('type').value==='Consumo por injeção'){try{extra.injection=injectionData();}catch(e){status(e.message);return;}}measures.push({...extra,id:crypto.randomUUID(),pointId:p.id,ref:p.ref||'VIA',pin:p.pin||p.id,net:netName(p.net),netId:p.net,side:face(p),xMil:board.unit==='nativo'?null:p.x,yMil:board.unit==='nativo'?null:p.y,...(board.unit==='nativo'?{xNative:p.x,yNative:p.y}:{}),type:$('type').value,value:$('value').value.trim(),unit:$('unit').value,condition:$('condition').value,notes:$('notes').value,time:new Date().toISOString()});referenceSource.value='';$('value').value='';$('notes').value='';persist();history();refreshMeasurementControls();schedule();status('Medição registrada localmente');};
$('symptom').oninput=persist;
function exportData(){if(!board)throw Error('Abra uma placa primeiro');let ids=new Set(measures.map(m=>m.netId).filter(Boolean));if(net!==null)ids.add(net);return {schema:'upstation-boardview-session/v1',board:{name,sha256:fingerprint,format:board.format,coordinateSystem:board.coordinateSystem||(board.unit==='nativo'?'Coordenadas nativas do arquivo':'Coordenadas em mil; faces conforme dados extraídos')},symptom:$('symptom').value,selection:{net:net!==null?netName(net):null,component:part,pointId:selected?.id||null},measurements:measures,repairCases:repairCases(),favorites:boardFavorites(),technicalNotes:technicalNotes(),technicalMarkers:technicalMarkers(),injectionDefaults:injectionDefaults(),aliases,knowledge:JSON.parse(localStorage.getItem('upstation-knowledge:'+fingerprint)||'[]'),highlightedNets:[...activeHighlights()],requests,netContext:[...ids].map(id=>({id,name:netName(id),segments:board.traces.filter(t=>t.net===id).length,vias:board.vias.filter(v=>v.net===id).map(v=>({id:v.id,xMil:board.unit==='nativo'?null:v.x,yMil:board.unit==='nativo'?null:v.y,...(board.unit==='nativo'?{xNative:v.x,yNative:v.y}:{}),from:v.from,to:v.to})),pads:board.pins.filter(p=>p.net===id).map(p=>({pointId:p.id,ref:p.ref,pin:p.pin,side:p.side,xMil:board.unit==='nativo'?null:p.x,yMil:board.unit==='nativo'?null:p.y,...(board.unit==='nativo'?{xNative:p.x,yNative:p.y}:{})}))})),componentContext:part?board.pins.filter(p=>p.ref===part).map(p=>({pointId:p.id,ref:p.ref,pin:p.pin,net:netName(p.net),xMil:board.unit==='nativo'?null:p.x,yMil:board.unit==='nativo'?null:p.y,...(board.unit==='nativo'?{xNative:p.x,yNative:p.y}:{}),side:p.side})):[]};}
$('export').onclick=()=>{try{const data=exportData(),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=el('a');a.href=url;a.download=name.replace(/\.[^.]+$/,'')+'-diagnostico.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}catch(e){status(e.message);}};
export function boardPdfSearchTerm(){return selected?.ref?displayRef(selected.ref):part?displayRef(part):(net!==null?(technicalIndex.nets[String(net)]||netName(net)):$('search').value.trim());}
export function boardSearchTerm(){return selected?.ref?(selected.ref+'.'+selected.pin):net!==null?netName(net):part||$('search').value.trim();}
function importSession(d,mode='separate',title='Roteiro importado'){
 if(!board||d?.board?.sha256!==fingerprint)throw Error('Roteiro não corresponde ao arquivo aberto (SHA-256).');
 const list=(v,check,label)=>{if(v===undefined)return [];if(!Array.isArray(v)||v.length>10000||!v.every(check))throw Error(label+' inválido');return v;};
 const refExists=(kind,key)=>kind==='components'?board.parts.some(p=>p.ref===key):[...board.nets.values()].includes(key);
 const incoming=list(d.measurements,m=>{const p=m&&locate(m.pointId);return p&&typeof m.id==='string'&&m.id&&m.netId===p.net&&String(m.ref)===String(p.ref||'VIA')&&String(m.pin)===String(p.pin||p.id)&&['type','unit','condition'].every(k=>typeof m[k]==='string')&&(typeof m.value==='string'||Number.isFinite(m.value))&&(!m.kind||['observed','reference'].includes(m.kind));},'Medições');
 const mergedCases=mergeRepairCaseRecords(repairCases(),d.repairCases,incoming);
 const incomingFavorites=list(d.favorites,f=>f&&(f.kind==='component'?board.parts.some(p=>p.ref===f.ref):f.kind==='net'&&board.nets.has(f.id)),'Favoritos');
 const next=list(d.requests,r=>r&&typeof r==='object','Roteiro').map(normalizeRequest);
 const notes=list(d.technicalNotes,n=>n&&typeof n.id==='string'&&typeof n.text==='string'&&['components','nets'].includes(n.kind)&&refExists(n.kind,n.target),'Anotações');
 const markers=list(d.technicalMarkers,m=>m&&typeof m.id==='string'&&typeof m.kind==='string'&&locate(m.pointId),'Marcadores');
 const knowledge=list(d.knowledge,k=>{validateKnowledge(k);return true;},'Conhecimento');
 const highlights=list(d.highlightedNets,v=>Array.isArray(v)&&v.length===2&&board.nets.has(v[0])&&typeof v[1]==='string'&&/^#[0-9a-f]{6}$/i.test(v[1]),'Destaques');
 const injection=d.injectionDefaults;if(injection!==undefined&&(!injection||typeof injection!=='object'||Array.isArray(injection)||injection.board!==undefined&&!Number.isFinite(injection.board)||injection.nets!==undefined&&(!injection.nets||typeof injection.nets!=='object'||Array.isArray(injection.nets)||Object.entries(injection.nets).some(([k,v])=>!refExists('nets',k)||!Number.isFinite(v)))))throw Error('Preferências de injeção inválidas');
 let map=d.aliases;if(map!==undefined&&(!map||typeof map!=='object'||Array.isArray(map)||['components','nets'].some(k=>map[k]!==undefined&&(!map[k]||typeof map[k]!=='object'||Array.isArray(map[k])||Object.entries(map[k]).some(([key,v])=>!refExists(k,key)||typeof v!=='string'||!v.trim()||v.length>200)))))throw Error('Aliases inválidos');
 const conflicts=[];
 function merge(existing,incoming,key,label){const result=new Map(existing.map(x=>[key(x),x]));for(const item of incoming){const k=key(item),prior=result.get(k);if(!prior)result.set(k,item);else if(JSON.stringify(prior)!==JSON.stringify(item))conflicts.push(label+': '+k);}return [...result.values()];}
 const localKnowledge=JSON.parse(localStorage.getItem('upstation-knowledge:'+fingerprint)||'[]');if(!Array.isArray(localKnowledge))throw Error('Conhecimento local precisa de revisão antes da importação');
 const saved={notes:merge(technicalNotes(),notes,n=>n.id,'nota'),markers:merge(technicalMarkers(),markers,n=>n.id,'marcador'),knowledge:merge(localKnowledge,knowledge,k=>k.kind+' · '+k.title,'conhecimento')};
 const mergedMeasurements=merge(measures,incoming,m=>m.id,'medição'),mergedRequests=importRoutes(requests,next,{mode,active:activeRoute,title,id:crypto.randomUUID()});
 const defaults=injectionDefaults();if(injection){if(defaults.board===undefined)defaults.board=injection.board;else if(injection.board!==undefined&&defaults.board!==injection.board)conflicts.push('injeção da placa');for(const [k,v] of Object.entries(injection.nets||{}))if(Object.hasOwn(defaults.nets||{},k)&&defaults.nets[k]!==v)conflicts.push('injeção: '+k);defaults.nets={...injection.nets,...defaults.nets};}
 for(const kind of ['components','nets'])for(const [k,v] of Object.entries(map?.[kind]||{}))if(Object.hasOwn(aliases[kind]||{},k)&&aliases[kind][k]!==v)conflicts.push('alias: '+k);
 const newAliases={components:{...map?.components,...aliases.components},nets:{...map?.nets,...aliases.nets}};
 const supplied={notes:d.technicalNotes,markers:d.technicalMarkers,knowledge:d.knowledge};
 const updates=Object.entries(saved).filter(([k])=>supplied[k]!==undefined).map(([k,v])=>[optionalRecords[k]+fingerprint,v]);
 if(d.repairCases!==undefined)updates.push(['upstation-repair-cases:'+fingerprint,mergedCases]);
 if(d.favorites!==undefined){const keys=new Map(boardFavorites().map(f=>[JSON.stringify([f.kind,f.ref??f.id]),f]));for(const f of incomingFavorites)keys.set(JSON.stringify([f.kind,f.ref??f.id]),f);updates.push(['upstation-favorites:'+fingerprint,[...keys.values()]]);}
 if(injection!==undefined)updates.push(['upstation-injection:'+fingerprint,defaults]);
 if(map!==undefined)updates.push(['upstation-alias:'+fingerprint,newAliases]);
 const previous=updates.map(([key])=>[key,localStorage.getItem(key)]);
 try{for(const [key,value] of updates)localStorage.setItem(key,JSON.stringify(value));}catch(error){for(const [key,value] of previous){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}throw error;}
 measures=mergedMeasurements;if(next.length){rememberEdit('requests',requests,mergedRequests);requests=mergedRequests;activeRoute=routeId(requests.at(-1));routeFilter='all';}if(map!==undefined){aliases=newAliases;backupRecord('mapping',newAliases);}
 for(const [id,c] of highlights)if(!activeHighlights().has(id))activeHighlights().set(id,c);
 if(typeof d.symptom==='string'&&!$('symptom').value.trim())$('symptom').value=d.symptom;else if(d.symptom&&d.symptom!==$('symptom').value)conflicts.push('sintoma');
 if(!requests.some(r=>requestStage(r)===routeStage))routeStage=requestStage(requests[0]||{});
 persist();history();renderKnowledge();renderSelection();schedule();status('Roteiro / sessão importado'+(conflicts.length?' · '+conflicts.length+' conflitos mantidos localmente':''));
}
$('import').onchange=async e=>{try{if(!board)throw Error('Abra uma placa primeiro');const hash=fingerprint,file=e.target.files[0];if(!file||file.size>32*1024*1024)throw Error('Sessão acima de 32 MB');const d=JSON.parse(await file.text());if(hash!==fingerprint)throw Error('A placa mudou durante a importação');if(d.schema===technicalSchema){if(file.size>2*1024*1024)throw Error('JSON técnico acima de 2 MB');if(importTechnical(d))status('Conhecimento técnico importado');return;}if(d.kind&&['start-sequence','reference-measurements','repair-history','ic-diagnostic'].includes(d.kind)){importKnowledge(d);status('Conhecimento técnico importado');return;}if(d.components||d.nets){importMapping(d,true);status('Nomes e referências importados');return;}const mode=Array.isArray(d.requests)&&d.requests.length&&requests.length?await routeChoice():'separate';if(mode==='cancel')return;if(hash!==fingerprint)throw Error('A placa mudou durante a importação');importSession(d,mode,file.name.replace(/\.json$/i,''));}catch(err){status(err.message);}finally{e.target.value='';}};
let cancelDecode=null;
const boardTabs=new Map(),encryptedTabs=new Set();
let tabSwitching=false;
function compareBoardTabs(){
 if(!board||boardTabs.size<2){status('Abra duas placas para comparar.');return;}
 openComparison({left:board,leftName:name,candidates:new Map([...boardTabs].filter(([hash])=>hash!==fingerprint)),initialQuery:boardSearchTerm(),colors:{...visualColors}});
}
function renderBoardTabs(){
 boardTabStrip.replaceChildren();
 for(const [hash,file] of boardTabs){
  const group=el('span');group.style.cssText='display:inline-flex;align-items:center;gap:2px;flex-shrink:0';
  const open=btn(file.name,async()=>{if(hash===fingerprint&&board||tabSwitching)return;tabSwitching=true;try{await openFile(file,'',true);}finally{tabSwitching=false;renderBoardTabs();}});
  open.setAttribute('aria-pressed',String(hash===fingerprint));open.title=file.name;
  const close=btn('×',async()=>{if(tabSwitching)return;if(hash===fingerprint){await closeActiveTab();}else{boardTabs.delete(hash);encryptedTabs.delete(hash);renderBoardTabs();queueTabCache();}});
  close.setAttribute('aria-label','Fechar '+file.name);group.append(open,close);boardTabStrip.append(group);
 }
 if(boardTabs.size>1)boardTabStrip.append(btn('Comparar placas',compareBoardTabs));
 boardTabStrip.hidden=!boardTabs.size;
}
async function closeActiveTab(){
 const hash=fingerprint;boardTabs.delete(hash);encryptedTabs.delete(hash);
 const next=[...boardTabs.values()].at(-1);
 if(next){tabSwitching=true;try{const result=await openFile(next,'',true);if(!result)await clearActiveBoard();}finally{tabSwitching=false;}}
 else await clearActiveBoard();
 renderBoardTabs();queueTabCache();
}
export async function closeBoardByHash(hash){
 if(!hash||!boardTabs.has(hash)||tabSwitching)return false;
 if(hash===fingerprint)await closeActiveTab();
 else{boardTabs.delete(hash);encryptedTabs.delete(hash);renderBoardTabs();queueTabCache();}
 return true;
}
export async function openFile(f,key='',switching=false,catalog=true){
 if(!f||recoveryInProgress)return null;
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
  persist();clearTimeout(saveTimer);clearTimeout(navTimer);hideHover();
  board=decoded.board;surfaceBoard=null;surfaceLoops=[];boardSearchIndex=null;searchAliases=null;worker=null;buildIndexes();name=f.name;fingerprint=fp;loadAliases();loadTechnical();renderTechnical();renderLegacyKnowledge();
  $('value').value='';$('notes').value='';referenceSource.value='';recordKind.value='observed';referenceLabel.hidden=true;for(const id of ['injection-voltage','injection-limit','injection-polarity'])$(id).value='';
  routeStage='standby';activeRoute='legacy';routeFilter='all';routeStep=0;measurementFilter='all';measurementLimit=50;selected=null;net=null;part=null;angle=0;side='all';readOrientation();enabled=new Set(board.layers);measures=[];requests=[];$('symptom').value='';try{let m=JSON.parse(sessionSnapshot(fp));measures=Array.isArray(m.measures)?m.measures.filter(x=>{const p=x&&locate(x.pointId);return p&&p.net===x.netId&&String(p.ref||'VIA')===String(x.ref)&&String(p.pin||p.id)===String(x.pin);}):[];requests=Array.isArray(m.requests)?m.requests.flatMap(r=>{try{return [normalizeRequest(r)];}catch{return [];}}):[];if(stages.some(([k])=>k===m.view?.routeStage))routeStage=m.view.routeStage;else if(!requests.some(r=>requestStage(r)===routeStage))routeStage=requestStage(requests[0]||{});if(inspectorTabs.some(b=>b.id==='tab-'+m.view?.inspector))showInspector(m.view.inspector);$('symptom').value=typeof m.symptom==='string'?m.symptom:'';}catch{}$('filename').textContent=name;$('empty').hidden=true;$('search').value='';$('results').replaceChildren();$('stats').textContent=board.parts.length+' componentes · '+board.pins.length+' pads · '+board.nets.size+' NETs · '+board.traces.length+' segmentos · '+board.vias.length+' vias';layers();renderSelection();history();setSide(board.aligned&&board.pins.some(p=>p.side==='TOP')?'TOP':'all',true);try{const v=JSON.parse(sessionSnapshot(fp)).view;if(v&&Number.isFinite(v.zoom)&&v.zoom>0&&Number.isFinite(v.cx)&&Number.isFinite(v.cy)){setSide(['all','TOP','BOTTOM'].includes(v.side)?v.side:'all');zoom=v.zoom;cx=v.cx;cy=v.cy;angle=[0,90,180,270].includes(v.angle)?v.angle:0;if(!localStorage.getItem('upstation-face-orientation:'+fingerprint)){mirror=v.orientationVersion===1?(v.mirror===-1?-1:1):faceMirror(v.mirror,v.side,autoBottomMirror);}updateMirrorControls();updateFitScale();enabled=new Set((Array.isArray(v.enabled)?v.enabled:board.layers).filter(l=>board.layers.includes(l)));selected=locate(v.pointId)||null;net=board.nets.has(v.net)?v.net:null;part=board.parts.some(p=>p.ref===v.part)?v.part:null;if(selected){net=board.nets.has(selected.net)?selected.net:null;part=board.parts.some(p=>p.ref===selected.ref)?selected.ref:null;}layers();renderSelection();schedule();}}catch{}status(board.warnings.join(' · ')||'Placa carregada · faces inferidas pela geometria');
 renderTechnical();window.dispatchEvent(new Event('upstation-board-ready'));
 boardTabs.set(fp,f);if(key)encryptedTabs.add(fp);else encryptedTabs.delete(fp);renderBoardTabs();queueTabCache();
 if(!switching&&catalog&&!new URLSearchParams(location.search).has('demo'))window.dispatchEvent(new CustomEvent('upstation-document-opened',{detail:f}));
 return fp;
 }catch(err){if(seq===loadSeq){$('loading').hidden=true;status(err.message);}return null;}
}

$('file').onchange=e=>{openFile(e.target.files[0]);e.target.value='';};vp.ondragover=e=>e.preventDefault();vp.ondrop=e=>{e.preventDefault();openFile(e.dataTransfer.files[0]);};
resize();

// Explicit QA-only demo, generated from the synthetic parser test; not a real board.
if(new URLSearchParams(location.search).get("demo")==="1"){const raw=Uint8Array.from(atob("WFpaUENCIFYxLjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAAAAAAABUBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAO0AAAAFHAAAAAEAAACghgEAQA0DAEANAwBADQMAQJwAAAEAAAAFHAAAABAAAADAJwkAQA0DAGCuCgBADQMAQJwAAAEAAAACIAAAAKCGAQBADQMAMHUAABAnAAABAAAAEAAAAAEAAAAAAAAAB4EAAAAfJl+q2UxqKmqBIp/J7EklaoEin8nsSSVodowmveQmfmqBIp/J7EklaoEin8nsSSVqgSKfyexJJe8gobdLTjiWa+760RlDdkho+M5jw84RlWqBIp/J7Eklinl2EVDRazw8ceAcvjELKVQabmsZCwgKzgqcu/1HCAI5xoOWtrzMfgAAAAAADAAAAAwAAAABAAAAVkNDMQ=="),c=>c.charCodeAt(0));openFile(new File([raw],"synthetic-demo.pcb"));}

window.addEventListener('pagehide',persist);

function sessionDB(){return new Promise((resolve,reject)=>{const q=indexedDB.open('upstation-boardview',1);q.onupgradeneeded=()=>q.result.createObjectStore('session');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
let tabWrites=Promise.resolve(),pendingTabCache=null,tabCacheWriting=false;
function queueTabCache(){
 if(new URLSearchParams(location.search).has('demo'))return;
 const available=[...boardTabs].filter(([hash])=>!encryptedTabs.has(hash)),ranked=[...available].sort((a,b)=>Number(b[0]===fingerprint)-Number(a[0]===fingerprint)),keep=new Set();let total=0;
 for(const [hash,file] of ranked){if(keep.size>=12||total+file.size>250*1024*1024)continue;keep.add(hash);total+=file.size;}
 const tabs=available.filter(([hash])=>keep.has(hash)).map(([hash,file])=>({hash,file,name:file.name}));
 pendingTabCache={tabs,active:fingerprint};
 if(!tabCacheWriting){tabCacheWriting=true;tabWrites=(async()=>{try{while(pendingTabCache){const saved=pendingTabCache;pendingTabCache=null;const db=await sessionDB();try{await new Promise((resolve,reject)=>{const tx=db.transaction('session','readwrite'),store=tx.objectStore('session');store.put(saved,'tabs');store.delete('last');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}}}catch{status('Não foi possível salvar as abas para recuperação automática.');}finally{tabCacheWriting=false;}})();}
 if(tabs.length<available.length)status('Recuperação automática limitada a 12 placas / 250 MB; todas continuam abertas nesta sessão.');
}
async function clearActiveBoard(){
 persist();clearTimeout(saveTimer);++loadSeq;cancelDecode?.();cancelDecode=null;worker?.terminate();worker=null;
 board=null;spatial=null;boardSearchIndex=null;searchAliases=null;surfaceBoard=null;surfaceLoops=[];logicalCache=null;fingerprint='';name='';loadTechnical();selected=null;net=null;part=null;measures=[];requests=[];enabled.clear();drag=null;touches.clear();pinch=null;
 $('filename').textContent='Nenhuma placa aberta';$('empty').hidden=false;$('loading').hidden=true;$('search').value='';$('results').replaceChildren();$('results').hidden=true;$('layers').replaceChildren();$('stats').textContent='Abra um arquivo de boardview.';$('selection').textContent='Clique em um pad, via ou trilha.';for(const id of ['netpoints','component-pads','pad-tools','net-tools','note-tools','repair-cases'])$(id).replaceChildren();measureCasePhase.hidden=true;$('copper-options').hidden=true;$('logical-note').hidden=true;$('history').replaceChildren();$('requests').replaceChildren();$('symptom').value='';$('value').value='';$('notes').value='';referenceSource.value='';recordKind.value='observed';referenceLabel.hidden=true;for(const id of ['injection-voltage','injection-limit','injection-polarity'])$(id).value='';$('save').disabled=true;closeBoardButton.hidden=true;renderKnowledge();hideHover();updateZoomLabel();schedule();
 window.dispatchEvent(new Event('upstation-board-ready'));queueTabCache();status('Placa fechada');
}
const closeBoardButton=btn('×',closeActiveTab);
closeBoardButton.id='close-board';closeBoardButton.title='Fechar boardview';closeBoardButton.setAttribute('aria-label','Fechar boardview');closeBoardButton.hidden=true;const filenameGroup=el('span');filenameGroup.style.cssText='display:inline-flex;align-items:center;gap:6px;min-width:0';$('filename').before(filenameGroup);filenameGroup.append($('filename'),closeBoardButton);
const boardTabStrip=el('div');boardTabStrip.setAttribute('aria-label','Placas abertas');boardTabStrip.id='board-tabs';boardTabStrip.style.cssText='display:flex;gap:4px;overflow-x:auto;max-width:100%;padding:4px';boardTabStrip.hidden=true;document.querySelector('.workspace').prepend(boardTabStrip);
window.addEventListener('upstation-board-ready',()=>{closeBoardButton.hidden=!board;});
async function restoreBoard(){
 const db=await sessionDB();let saved,legacy;
 try{[saved,legacy]=await Promise.all(['tabs','last'].map(key=>new Promise((resolve,reject)=>{const q=db.transaction('session').objectStore('session').get(key);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);})));}finally{db.close();}
 if(board||loadSeq)return;
 if(!saved){if(legacy?.file)await openFile(new File([legacy.file],legacy.name),'',true);return;}
 const valid=[];let size=0;
 for(const entry of Array.isArray(saved.tabs)?saved.tabs.slice(0,12):[]){
  if(board||loadSeq)return;
  if(!(entry.file instanceof Blob)||entry.file.size>100*1024*1024||size+entry.file.size>250*1024*1024||typeof entry.name!=='string')continue;
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await entry.file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==entry.hash)continue;valid.push([hash,new File([entry.file],entry.name)]);size+=entry.file.size;
 }
 if(board||loadSeq||!valid.length)return;
 for(const [hash,file] of valid)boardTabs.set(hash,file);
 const active=boardTabs.get(saved.active)||valid.at(-1)[1];
 const fp=await openFile(active,'',true);if(!fp){renderBoardTabs();status('Abas recuperadas; selecione uma placa para abri-la.');}
}
let aliases={components:{},nets:{}};
function loadAliases(){try{aliases=JSON.parse(localStorage.getItem('upstation-alias:'+fingerprint)||'{}')||{};}catch{aliases={};}aliases.components=aliases.components||{};aliases.nets=aliases.nets||{};}
function aliasFor(kind,key){return Object.hasOwn(aliases[kind]||{},key)?aliases[kind][key]:'';}
const mappingInput=el('input');mappingInput.type='file';mappingInput.accept='.json';mappingInput.hidden=true;
$('import').parentElement.after(mappingInput);
function importMapping(d,automatic=false){
 if(!board)throw Error('Abra uma placa primeiro');
 if(d.board?.sha256!==fingerprint)throw Error('Mapeamento de outra placa');const next={components:Object.create(null),nets:Object.create(null)};for(const kind of ['components','nets']){if(d[kind]!==undefined&&(!d[kind]||typeof d[kind]!=='object'||Array.isArray(d[kind])))throw Error('Mapa inválido: '+kind);for(const [k,v] of Object.entries(d[kind]||{})){if(typeof v!=='string'||!v.trim()||v.length>200)throw Error('Nome inválido: '+k);if(!(kind==='components'?board.parts.some(p=>p.ref===k):[...board.nets.values()].includes(k)))throw Error('Referência original inexistente: '+k);next[kind][k]=v.trim();}}const storageKey='upstation-alias:'+fingerprint;
 if(automatic&&localStorage.getItem(storageKey)){const previous=JSON.parse(localStorage.getItem(storageKey));for(const kind of ['components','nets'])for(const [k,v] of Object.entries(previous[kind]||{})){if(Object.hasOwn(next[kind],k)&&next[kind][k]!==v)throw Error('Mapeamento local diferente; preserve a edição existente');next[kind][k]=v;}}
 localStorage.setItem(storageKey,JSON.stringify(next));aliases=next;backupRecord('mapping',next);renderSelection();$('search').oninput();schedule();
}
mappingInput.id='mapping-input';
mappingInput.onchange=async()=>{try{const hash=fingerprint;const d=JSON.parse(await mappingInput.files[0].text());if(hash!==fingerprint)throw Error('A placa mudou durante a importação');importMapping(d);status('Mapeamento local importado');}catch(e){status(e.message);}finally{mappingInput.value='';}};

export const boardStartup=new URLSearchParams(location.search).has('demo')?Promise.resolve():restoreBoard().catch(()=>status('Não foi possível recuperar o último arquivo local.'));

// v0.5.15: authored board knowledge is separate from the original decoder and legacy records.
const technicalPanel=el('div',undefined,'technical-panel'),technicalRepairs=el('div',undefined,'technical-panel'),technicalManagement=el('div',undefined,'technical-management');
const technicalSettings=el('dialog');technicalSettings.id='technical-settings';technicalSettings.className='technical-dialog';technicalSettings.setAttribute('aria-label','Gerenciar dados técnicos');
let editableTechnicalHash='';const technicalLock=()=>!fingerprint||editableTechnicalHash!==fingerprint;
const lockInput=el('input');lockInput.type='checkbox';lockInput.checked=true;const lockLabel=el('label','Proteger listagens técnicas contra edição');lockLabel.className='route-check';lockLabel.prepend(lockInput);
lockInput.onchange=()=>{if(!fingerprint){lockInput.checked=true;return;}const hash=fingerprint;if(!lockInput.checked&&!confirm('Habilitar edição do material técnico desta placa?')){lockInput.checked=true;return;}editableTechnicalHash=lockInput.checked?'':hash;renderTechnical();renderLegacyKnowledge();};
const technicalManageButton=btn('Dados técnicos',()=>{openSettings(false);lockInput.checked=technicalLock();technicalSettings.showModal();});technicalManageButton.id='technical-manage-button';technicalManageButton.setAttribute('aria-label','Gerenciar dados técnicos');technicalManageButton.title='Gerenciar dados técnicos';
$('panel-diagnostic').prepend(technicalPanel);settings.append(technicalManageButton);$('panel-repairs').prepend(technicalRepairs);
let technicalData=emptyTechnical(''),technicalIndex=correctionIndex(technicalData),technicalMountedCase;
function loadTechnical(){
 editableTechnicalHash='';technicalData=emptyTechnical(fingerprint);
 if(fingerprint&&board)try{const raw=localStorage.getItem('upstation-technical:'+fingerprint);if(raw)technicalData=validateTechnical(JSON.parse(raw),fingerprint,board);}catch(e){status('Conhecimento local preservado, não carregado: '+e.message);}
 refreshTechnicalIndex();
}
function refreshTechnicalIndex(){technicalIndex=correctionIndex(technicalData,localStorage.getItem('upstation-corrected:'+fingerprint)!=='false');boardSearchIndex=null;}
function displayRef(ref){return technicalIndex.components[ref]||ref;}
function displayPin(p){return technicalIndex.pads[String(p.id)]||p.pin;}
function displayNet(id){const n=netName(id),corrected=technicalIndex.nets[String(id)];return corrected&&corrected!==n?corrected+' ('+n+')':n;}
function technicalSearchAliases(){return {components:{...aliases.components,...technicalIndex.components},nets:aliases.nets,netsById:technicalIndex.nets,pads:technicalIndex.pads};}
function activeTechnicalTarget(){return selected?.ref?{kind:'pad',id:String(selected.id)}:part?{kind:'component',id:part}:net!==null?{kind:'net',id:String(net)}:null;}
function resolveTechnicalTarget(kind,value){
 const matches=kind==='pad'?board.pins.filter(p=>String(p.id)===value||p.ref+'.'+p.pin===value).map(p=>String(p.id)):kind==='component'?board.parts.filter(p=>p.ref===value).map(p=>p.ref):[...board.nets].filter(([id,n])=>String(id)===value||n===value).map(([id])=>String(id));
 if(matches.length!==1)throw Error('Alvo original inexistente ou ambíguo: '+value);
 return {kind,id:matches[0]};
}
function focusTechnicalTarget(t){
 const orient=p=>{const f=face(p);if(['TOP','BOTTOM'].includes(f)&&side!==f)setSide(f,false);};
 if(t.kind==='pad'){const p=board.pins.find(p=>String(p.id)===t.id);if(p){orient(p);recordNavigation();const component=board.parts.find(c=>c.ref===p.ref);if(component?.pins?.length>1)focusGeometry(component.pins,component,65);else{zoom=fitZoom*3;focusGeometry([p],p,36);}cx=p.x;cy=p.y;selectPoint(p,true);}}
 else if(t.kind==='component'){const p=board.parts.find(p=>p.ref===t.id);if(p){orient(p);selectPart(p);}}
 else{const v=[...board.nets.keys()].find(k=>String(k)===t.id);if(v!==undefined){const faces=[...new Set(board.pins.filter(p=>p.net===v).map(face).filter(f=>['TOP','BOTTOM'].includes(f)))];if(faces.length===1)setSide(faces[0],false);else if(faces.length>1)setSide('all',false);selectNet(v);fitNet();}}
}
function technicalTargetPdf(t){
 if(!t||!board)return '';
 if(t.kind==='pad'){const p=board.pins.find(p=>String(p.id)===t.id);return p?pdfTargetForHit(p):'';}
 if(t.kind==='component')return board.parts.some(p=>p.ref===t.id)?t.id:'';
 if(t.kind==='net'){const id=[...board.nets.keys()].find(k=>String(k)===t.id);return id===undefined?'':netName(id);}
 return '';
}
function describeTechnicalTarget(t){
 if(!t||!board)return null;
 if(t.kind==='pad'){const p=board.pins.find(p=>String(p.id)===t.id);if(p)return {signal:technicalIndex.nets[String(p.net)]||netName(p.net),point:displayRef(p.ref)+' · Pino '+displayPin(p)};}
 if(t.kind==='component')return {signal:displayRef(t.id),point:displayRef(t.id)};
 if(t.kind==='net'){const id=[...board.nets.keys()].find(k=>String(k)===t.id);if(id!==undefined)return {signal:technicalIndex.nets[t.id]||netName(id),point:'NET · '+displayNet(id)};}
 return null;
}
function renderCorrectionDetails(container){
 if(!board)return;const targets=[activeTechnicalTarget(),part?{kind:'component',id:part}:null,net!==null?{kind:'net',id:String(net)}:null].filter(Boolean),seen=new Set();
 for(const t of targets){const k=t.kind+':'+t.id;if(seen.has(k))continue;seen.add(k);const c=technicalIndex.details.get(k);if(!c)continue;const d=el('details');d.append(el('summary','Dados corrigidos · '+(c.name||c.number||t.id)));for(const [key,label] of [['partNumber','Código'],['value','Valor'],['function','Função'],['datasheet','Datasheet'],['status','Validação']])if(c[key])d.append(el('small',label+': '+c[key]));d.append(el('small','Fonte: '+c.evidence.join('; ')));container.append(d);}
}
function saveTechnical(d){
 const checked=validateTechnical(d,fingerprint,board);
 const key='upstation-technical:'+fingerprint,raw=localStorage.getItem(key);
 if(raw){try{validateTechnical(JSON.parse(raw),fingerprint,board);}catch{throw Error('Registro existente inválido; exporte uma cópia antes de corrigir.');}}
 const activityKey='upstation-technical-activity:'+fingerprint,activityRaw=localStorage.getItem(activityKey);
 const migration=migrateDiagnosticActivity(technicalActivity(),technicalData.methods,checked.methods,describeTechnicalTarget);
 // If history cannot be preserved (e.g. insufficient storage), do not overwrite the
 // technical record. A failed save leaves the old methods and activities intact.
 try{
  if(migration.changed)localStorage.setItem(activityKey,JSON.stringify(migration.activity));
  if(raw&&raw!==JSON.stringify(checked))localStorage.setItem('upstation-technical-previous:'+fingerprint,raw);
  localStorage.setItem(key,JSON.stringify(checked));
 }catch(e){if(migration.changed){if(activityRaw===null)localStorage.removeItem(activityKey);else localStorage.setItem(activityKey,activityRaw);}throw e;}
 if(migration.changed)backupRecord('technical-activity',{data:migration.activity});
 technicalData=checked;backupRecord('technical',{data:checked});refreshTechnicalIndex();renderTechnical();renderSelection();$('search').oninput();refreshMeasurementControls();schedule();
}
function importTechnical(d){
 const preview=mergeTechnical(technicalData,d,fingerprint,board,{replace:true,applyRemovals:true});
 const routable=missingRouteUpdates(preview.data,d,fingerprint,board);
 if(!confirm('Novos: '+preview.added.length+' · Atualizações: '+preview.updated.length+' · Remoções de roteiros: '+preview.removed.length+' · Conflitos preservados: '+preview.conflicts.length+(preview.removed.length?'\nRemover somente os roteiros listados (resultados preservados):\n'+preview.removed.join('\n'):'')+(routable.length?'\nVínculos de sintomas ausentes recuperáveis: '+routable.length:'')+'\nAplicar?'))return;
 let data=preview.data,restored=[];
 if(routable.length&&confirm('Recuperar somente os vínculos de sintomas dos métodos locais abaixo? As etapas e resultados existentes serão preservados.\n'+routable.map(m=>m.title).join('\n'))){
  const result=restoreMissingRoutes(data,d,fingerprint,board);data=result.data;restored=result.updates;
 }
 if(preview.added.length||preview.updated.length||preview.removed.length||restored.length)saveTechnical(data);
 if(preview.conflicts.length){const message='Registros locais preservados: '+preview.conflicts.join(', ');status(message+(restored.length?' · '+restored.length+' vínculos recuperados.':''));return false;}
 return true;
}
function technicalActivity(){try{return JSON.parse(localStorage.getItem('upstation-technical-activity:'+fingerprint)||'{}');}catch{return {};}}
function renderTechnical(){
 technicalMountedCase=currentRepairCase()?.id;activeDiagnosticOverlay=null;
 lockInput.checked=technicalLock();lockInput.disabled=!board;
 if(!board||!fingerprint){mountTechnical(technicalPanel,technicalRepairs,technicalManagement,null);return;}
 const hash=fingerprint,original=board,guard=()=>{if(fingerprint!==hash||board!==original)throw Error('Placa alterada; abra novamente a operação.');};
 mountTechnical(technicalPanel,technicalRepairs,technicalManagement,{hash,board:original,get:()=>{guard();return technicalData;},save:d=>{guard();if(technicalLock())throw Error('Desbloqueie a edição em Gerenciar dados técnicos.');saveTechnical(d);},locked:technicalLock,importMaterial:()=>technicalManageButton.click(),describe:describeTechnicalTarget,showSchematic:t=>{guard();const term=technicalTargetPdf(t);if(term)showTargetInPdf(term);},showStep:(m,s)=>{guard();activeDiagnosticOverlay={hash,method:m,step:s};if(s.target)focusTechnicalTarget(s.target);else clearSelection();renderFrame();},clearStep:()=>{guard();activeDiagnosticOverlay=null;renderFrame();},activity:()=>{guard();return technicalActivity();},saveActivity:d=>{guard();localStorage.setItem('upstation-technical-activity:'+hash,JSON.stringify(d));backupRecord('technical-activity',{data:d});},caseId:()=>currentRepairCase()?.id,caseLabel:()=>{const c=currentRepairCase();return c?(c.serviceOrder?'OS '+c.serviceOrder:c.title):'Sessão / OS';},openCases:()=>{guard();openDiagnosticSessions();},sessionReport:()=>{guard();return activeSessionReport();},target:()=>{guard();return activeTechnicalTarget();},resolve:(k,v)=>{guard();return resolveTechnicalTarget(k,v);},focus:t=>{guard();focusTechnicalTarget(t);},status,corrected:()=>localStorage.getItem('upstation-corrected:'+hash)!=='false',toggle:on=>{guard();localStorage.setItem('upstation-corrected:'+hash,String(on));refreshTechnicalIndex();renderSelection();$('search').oninput();schedule();},restore:()=>{guard();if(technicalLock())throw Error('Edição protegida');const raw=localStorage.getItem('upstation-technical-previous:'+hash);if(!raw)throw Error('Nenhuma versão anterior disponível');if(confirm('Restaurar a última versão local? O estado atual será mantido como versão anterior.'))saveTechnical(JSON.parse(raw));},shared:()=>{guard();const out=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!/^upstation-technical:[a-f0-9]{64}$/.test(k))continue;try{out.push(validateTechnical(JSON.parse(localStorage.getItem(k)),k.split(':')[1]));}catch{}}return out;},repairDraft:()=>{const c=currentRepairCase();if(!c)return {};const readings=measures.filter(m=>m.caseId===c.id&&m.kind!=='reference'),format=m=>[m.ref+'.'+m.pin,m.net,m.type,m.value,m.unit,m.condition].join(' ');return {title:c.title,symptom:c.symptom||c.title,cause:c.cause,solution:c.correction||c.outcome,before:readings.filter(m=>m.repairPhase!=='after').map(format).join('; '),after:readings.filter(m=>m.repairPhase==='after').map(format).join('; '),status:'repair-observed',evidence:['Caso de bancada '+c.id]};}});
}
const knowledgeInput=el('input');knowledgeInput.type='file';knowledgeInput.accept='.json';knowledgeInput.hidden=true;
const knowledgePanel=el('div');
$('import').parentElement.after(knowledgeInput,knowledgePanel);
function validateKnowledge(d){
 if(!board||d?.version!==1||!['start-sequence','reference-measurements','repair-history','ic-diagnostic'].includes(d.kind)||typeof d.title!=='string'||!Array.isArray(d.entries)||d.entries.length>2000)throw Error('Arquivo técnico inválido');
 if(d.board?.sha256!==fingerprint)throw Error('Conhecimento sem vínculo confirmado com esta placa');
 if(d.kind==='ic-diagnostic'&&(typeof d.component!=='string'||!d.component.trim()))throw Error('CI não informado');
 for(const e of d.entries){
 if(typeof e.instruction!=='string'||!e.instruction.trim()||!['inferred','documented','repair-observed','validated'].includes(e.status)||!Array.isArray(e.evidence)||(e.status!=='inferred'&&!e.evidence.length)||!e.evidence.every(v=>typeof v==='string'&&v.trim()))throw Error('Etapa técnica inválida');
 if(e.reference!==undefined&&(typeof e.reference!=='string'||!(board.parts.some(p=>p.ref===e.reference)||board.pins.some(p=>p.ref+'.'+p.pin===e.reference))))throw Error('Referência não confirmada: '+e.reference);
 if(e.net!==undefined&&(typeof e.net!=='string'||[...board.nets.values()].filter(n=>n===e.net).length!==1))throw Error('NET não confirmada: '+e.net);
 if(e.stage!==undefined&&!stages.some(([k])=>k===e.stage))throw Error('Etapa de alimentação inválida');
 if(e.reference&&e.net){const pads=board.pins.filter(p=>p.ref===e.reference||p.ref+'.'+p.pin===e.reference);if(!pads.some(p=>board.nets.get(p.net)===e.net))throw Error('A referência não pertence à NET informada');}
 }
 return d;
}
function editKnowledge(existing){
 if(!board||!fingerprint||technicalLock())return;
 const hash=fingerprint,dialog=el('dialog'),form=el('form');form.method='dialog';form.onsubmit=e=>e.preventDefault();
 const field=(label,value='')=>{const wrap=el('label',label),input=el('input');input.value=value;wrap.append(input);form.append(wrap);return input;};
 const title=field('Título',existing?.title||'');const caseDate=field('Data do reparo (opcional)',existing?.caseDate||'');caseDate.type='date';const caseSymptom=field('Sintoma do caso (opcional)',existing?.caseSymptom||'');const outcome=field('Resultado do reparo (opcional)',existing?.outcome||'');
 const kind=el('select');for(const [value,label] of [['start-sequence','Sequência de start'],['reference-measurements','Medições de referência'],['repair-history','Histórico de reparos'],['ic-diagnostic','Diagnóstico de CI']]){const o=el('option',label);o.value=value;kind.append(o);}kind.value=existing?.kind||'start-sequence';form.append(kind);
 const component=field('CI (quando aplicável)',existing?.component||'');
 const entries=el('div');form.append(entries);
 const rows=[];
 function add(e={}){
  const row=el('fieldset'),inputs={};
  for(const [key,label] of [['instruction','Instrução / relato'],['reference','Componente ou pad'],['net','NET original'],['condition','Condição'],['expected','Valor esperado'],['observed','Valor observado'],['evidence','Fonte / evidência']]){
   const l=el('label',label),i=el('input');i.value=key==='evidence'?(e.evidence||[]).join('; '):(e[key]||'');l.append(i);row.append(l);inputs[key]=i;
  }
  const state=el('select');for(const [v,label] of [['inferred','Não validado / hipótese'],['documented','Documentado'],['repair-observed','Observado em reparo'],['validated','Validado em placa funcional']]){const o=el('option',label);o.value=v;state.append(o);}state.value=e.status||'inferred';row.append(el('label','Validação técnica'),state);
  const stage=el('select');for(const [value,label] of stages)stage.add(new Option(label,value));stage.value=requestStage(e);
  row.append(el('label','Etapa de alimentação'),stage,btn('Usar seleção atual',()=>{if(selected){inputs.reference.value=selected.ref?selected.ref+'.'+selected.pin:'';inputs.net.value=selected.net?netName(selected.net):'';}else if(part)inputs.reference.value=part;else if(net!==null)inputs.net.value=netName(net);}));
  const item={row,inputs,state,stage};rows.push(item);row.append(btn('Subir etapa',()=>{const i=rows.indexOf(item);if(i>0){[rows[i-1],rows[i]]=[rows[i],rows[i-1]];entries.insertBefore(row,rows[i].row);}}),btn('Remover etapa',()=>{rows.splice(rows.indexOf(item),1);row.remove();}));entries.append(row);
 }
 for(const e of existing?.entries||[{}])add(e);
 const feedback=el('p');form.append(feedback,btn('Adicionar etapa',()=>add()),btn('Cancelar',()=>dialog.close()),btn('Salvar',()=>{
  try{
   if(hash!==fingerprint||technicalLock())throw Error('Placa alterada ou edição protegida');
   const d={version:1,kind:kind.value,title:title.value.trim(),board:{sha256:hash},entries:rows.map(({inputs,state,stage})=>{const e={status:state.value,stage:stage.value};for(const [k,i] of Object.entries(inputs)){const v=i.value.trim();if(k==='evidence')e.evidence=v.split(';').map(x=>x.trim()).filter(Boolean);else if(v)e[k]=v;}return e;})};
   if(kind.value==='ic-diagnostic')d.component=component.value.trim();if(kind.value==='repair-history'){for(const [k,v] of [['caseDate',caseDate.value],['caseSymptom',caseSymptom.value.trim()],['outcome',outcome.value.trim()]])if(v)d[k]=v;}
   if(!d.title||!d.entries.length)throw Error('Informe título e pelo menos uma etapa');
   validateKnowledge(d);
   const key='upstation-knowledge:'+hash,docs=JSON.parse(localStorage.getItem(key)||'[]');
   const remaining=docs.filter(v=>!existing||v.kind!==existing.kind||v.title!==existing.title);
   if(remaining.some(v=>v.kind===d.kind&&v.title===d.title))throw Error('Já existe um registro com esse título');
   localStorage.setItem(key,JSON.stringify([...remaining,d]));persist();renderKnowledge();dialog.close();
  }catch(e){feedback.textContent=e.message;}
 }));
 dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}
function renderKnowledge(){renderTechnical();renderLegacyKnowledge();refreshMeasurementControls();renderFrame();}
function renderLegacyKnowledge(){
 knowledgePanel.replaceChildren();
 if(!fingerprint)return;
 if(!technicalLock())knowledgePanel.append(btn('Novo registro técnico',()=>editKnowledge()));
 let docs;try{docs=JSON.parse(localStorage.getItem('upstation-knowledge:'+fingerprint)||'[]');}catch{return;}
 for(const d of docs){try{validateKnowledge(d);}catch{continue;}
 const details=el('details');details.append(el('summary',d.title));if(!technicalLock())details.append(btn('Editar registro',()=>editKnowledge(d)));details.append(btn('Exportar registro',()=>saveDownload(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}),d.kind+'.json')));
 if(d.kind==='repair-history')details.append(el('small',[d.caseDate,d.caseSymptom,d.outcome].filter(Boolean).join(' · ')));
 if(!technicalLock())details.append(btn('Excluir registro',()=>{if(technicalLock()||!confirm('Excluir este registro técnico local?'))return;const key='upstation-knowledge:'+fingerprint;localStorage.setItem(key,JSON.stringify(docs.filter(x=>x!==d)));persist();renderKnowledge();}));
 for(const e of d.entries){const row=el('div',undefined,'measurement');
 row.append(el('small',({inferred:'Não validado',documented:'Documentado','repair-observed':'Observado em reparo',validated:'Validado'})[e.status]+' · '+stages.find(([k])=>k===requestStage(e))[1]+' · '+e.instruction+(e.condition?' · '+e.condition:'')+(e.expected?' · Esperado: '+e.expected:'')+(e.observed?' · Observado: '+e.observed:'')),el('small','Fonte: '+(e.evidence.join('; ')||'não informada')));
 if(e.reference)row.append(btn(e.reference,()=>{if(!exactBoardTarget(e.reference,true))status('Referência não é única: '+e.reference);},'point'));
 if(e.net)row.append(btn(e.net,()=>{const match=[...board.nets].find(([id,n])=>n===e.net);if(match)selectNet(match[0]);},'point'));
 if(!technicalLock()&&(d.kind==='start-sequence'||d.kind==='ic-diagnostic'))row.append(btn('Adicionar ao roteiro',()=>{try{const pads=board.pins.filter(p=>p.ref+'.'+p.pin===e.reference);const target=pads.length===1?{pointId:pads[0].id}:e.net?{net:e.net}:null;if(!target)throw Error('Etapa sem pad único ou NET; selecione um ponto na placa.');const r=normalizeRequest({...target,instruction:e.instruction,stage:requestStage(e),condition:e.condition,routeId:activeRoute,routeTitle:routeTitle(activeRequests()[0]||{})});requests=mergeRequests(requests,[r]);routeStage=r.stage;persist();history();schedule();status('Etapa adicionada ao roteiro; a validação fica registrada na fonte.');}catch(err){status(err.message);}}));
 details.append(row);}
 knowledgePanel.append(details);}
}
function importKnowledge(d,automatic=false){
 validateKnowledge(d);
 const key='upstation-knowledge:'+fingerprint,docs=JSON.parse(localStorage.getItem(key)||'[]');
 const prior=docs.find(v=>v.kind===d.kind&&v.title===d.title);
 if(prior&&JSON.stringify(prior)!==JSON.stringify(d)&& (automatic||!confirm('Já existe conhecimento com este título. Substituir o registro local?')))throw Error('Registro local preservado');
 localStorage.setItem(key,JSON.stringify([...docs.filter(v=>v.kind!==d.kind||v.title!==d.title),d]));
 persist();renderKnowledge();
}
knowledgeInput.id='knowledge-input';
knowledgeInput.onchange=async()=>{try{const hash=fingerprint;const d=JSON.parse(await knowledgeInput.files[0].text());if(hash!==fingerprint)throw Error('Placa alterada');if(d.schema===technicalSchema){if(importTechnical(d))status('Conhecimento técnico importado');}else{importKnowledge(d);status('Conhecimento técnico importado');}}catch(e){status(e.message);}finally{knowledgeInput.value='';}};
export function importEquipmentRecords(hash,records){
 if(!board||hash!==fingerprint)throw Error('Placa alterada');
 const warnings=[];let imported=0;
 const technical=records.filter(rec=>rec.data?.schema===technicalSchema);
 if(technical.length){
  const proposal=previewTechnicalBatch(technicalData,technical,hash,board);
  warnings.push(...proposal.invalid,...proposal.conflicts);
  let chosen=proposal;
  if(proposal.updated.length||proposal.removed.length){
   const declineKey='upstation-technical-declined:'+hash;
   const signature=JSON.stringify([...proposal.updated,...proposal.removed,...proposal.valid.flatMap(rec=>['corrections','methods','repairs','profiles','removed'].flatMap(k=>(rec.data[k]||[]).map(x=>[rec.name,k,x.id,x.version])))]);let declined=[];
   try{declined=JSON.parse(localStorage.getItem(declineKey)||'[]');if(!Array.isArray(declined))declined=[];}catch{}
   if(declined.includes(signature)||!confirm('Material desta placa: '+proposal.added.length+' novo(s), '+proposal.updated.length+' atualização(ões), '+proposal.removed.length+' remoção(ões). Aplicar atualizações? Edições locais e resultados serão preservados.\n'+[...proposal.updated,...proposal.removed.map(x=>'Remover: '+x)].join('\n'))){
    if(!declined.includes(signature))try{localStorage.setItem(declineKey,JSON.stringify([...declined.slice(-19),signature]));}catch{}
    // Declining changes still imports new, independent records. Do not warn
    // again about the deliberately declined updates.
    chosen=previewTechnicalBatch(technicalData,proposal.valid,hash,board,{replace:false});
   }
  }
  try{if(chosen.added.length||chosen.updated.length||chosen.removed.length)saveTechnical(chosen.data);imported+=chosen.valid.length;}catch(e){warnings.push('Material técnico: '+e.message);}
 }
 for(const rec of records){try{
  if(rec.data?.schema===technicalSchema)continue;
  if(rec.data.kind)importKnowledge(rec.data,true);
  else importMapping(rec.data,true);
  imported++;
 }catch(e){warnings.push(rec.name+': '+e.message);}}
 window.dispatchEvent(new Event('upstation-board-ready'));
 return {warnings,imported};
}
export function activeBoardHash(){return fingerprint;}
export function hasBoardTab(hash){return boardTabs.has(hash);}
export function exactBoardTarget(term,activate=false){
 if(!board||typeof term!=='string'||!term.trim())return false;
 const matches=searchIndex().exactMatches(term);
 if(matches.length!==1)return false;
 if(activate){activateSearchRow(matches[0]);if(matches[0].kind==='net')fitNet();}
 return true;
}

/* Attachments are explicit local copies tied to the active board hash. */
const attachmentButton=btn('Anexos técnicos',openAttachments);
$('panel-notes').append(attachmentButton);
async function openAttachments(){
 if(!board||!fingerprint){status('Abra uma placa primeiro');return;}
 const hash=fingerprint,dialog=el('dialog'),list=el('div'),feedback=el('p'),file=el('input'),caption=el('input'),target=el('input');
 dialog.className='technical-dialog';file.type='file';file.accept='.png,.jpg,.jpeg,.webp,.pdf,.txt,.json';caption.placeholder='Descrição opcional';target.placeholder='Ponto ou NET (opcional)';target.value=boardSearchTerm();
 const label=el('label','Arquivo (até 12 MB)');label.append(file);
 const add=btn('Anexar',async()=>{if(!file.files[0])return;add.disabled=true;try{await saveAttachment(hash,file.files[0],caption.value.trim(),target.value.trim());caption.value='';file.value='';feedback.textContent='Anexo salvo localmente';await refresh();}catch(e){feedback.textContent=e.message;}finally{add.disabled=false;}});
 async function refresh(){const records=await getAttachments(hash);list.replaceChildren();for(const a of records){const row=el('div',undefined,'attachment-row');row.append(el('strong',a.name),el('small',[a.target,a.caption,Math.round(a.blob.size/1024)+' KB'].filter(Boolean).join(' · ')));
  if(a.type.startsWith('image/'))row.append(btn('Visualizar',()=>{const preview=el('dialog'),img=el('img');img.className='attachment-preview';const url=URL.createObjectURL(a.blob);img.src=url;img.alt=a.caption||a.name;preview.append(img,btn('Fechar',()=>preview.close()));document.body.append(preview);preview.addEventListener('close',()=>{URL.revokeObjectURL(url);preview.remove();},{once:true});preview.showModal();}));
  row.append(btn('Salvar cópia',()=>saveDownload(a.blob,a.name)),btn('Excluir',async()=>{if(!confirm('Remover este anexo local? O arquivo original não será alterado.'))return;try{await deleteAttachment(a.id);await refresh();}catch(e){feedback.textContent=e.message;}}));list.append(row);}
  if(!records.length)list.append(el('p','Nenhum anexo para esta placa.','muted'));
 }
 dialog.append(el('h2','Anexos · '+name),el('p','Fotos, capturas de osciloscópio, PDF e registros de texto. BIOS e executáveis não são aceitos.'),label,caption,target,add,feedback,list,btn('Fechar',()=>dialog.close()));
 document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();try{await refresh();}catch(e){feedback.textContent=e.message;}
}
async function previewLocalBackups(){
 if(!fingerprint||!window.upstationLibrary?.listRecordBackups){status('Abra uma placa no aplicativo Windows.');return;}
 const hash=fingerprint,dialog=el('dialog'),type=el('select'),versions=el('select'),preview=el('pre'),feedback=el('p');
 dialog.className='technical-dialog';preview.style.cssText='max-height:45vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere';
 for(const key of ['measurements','diagnostic','mapping',...Object.keys(optionalRecords)]){const option=el('option',key);option.value=key;type.append(option);}
 let snapshots=[],generation=0,busy=false;
 const close=btn('Fechar',()=>{if(!busy)dialog.close();});
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 const download=btn('Salvar cópia desta versão',()=>{const snapshot=snapshots[Number(versions.value)];if(!snapshot)return;saveDownload(new Blob([JSON.stringify(snapshot.value,null,2)],{type:'application/json'}),'backup-'+type.value+'-'+snapshot.version+'.json');});
 const restore=btn('Restaurar esta versão',async()=>{
  const snapshot=snapshots[Number(versions.value)],kind=type.value;
  if(!snapshot||hash!==fingerprint)return;
  busy=true;close.disabled=true;restore.disabled=true;type.disabled=true;versions.disabled=true;
  try{
   clearTimeout(saveTimer);persist();if(saveFailed)throw Error('Salvamento atual falhou; restauração cancelada.');
   recoveryInProgress=true;updateSaveIndicator();
   await flushRecordWrites(hash);
   if(hash!==fingerprint)throw Error('A placa mudou durante a restauração.');
   const session=JSON.parse(localStorage.getItem('upstation-bv:'+hash)||'{}');
   const {key,data}=validateLocalRecovery(hash,kind,snapshot.value,session,repairCases(),repairSessionState());
   if(!confirm('Substituir o registro '+kind+' pela versão selecionada? Uma cópia do estado atual será preservada.'))return;
   const normalizedRequests=kind==='diagnostic'?data.requests.map(normalizeRequest):requests;
   const previous=localStorage.getItem(key);
   const recoveryPrefix='upstation-recovery-safety:'+hash+':'+kind+':';
   const recoveryKey=recoveryPrefix+Date.now()+'-'+crypto.randomUUID();
   const oldCopies=Object.keys(localStorage).filter(k=>k.startsWith(recoveryPrefix)).sort();
   localStorage.setItem(recoveryKey,JSON.stringify({key,previous,created:new Date().toISOString()}));
   try{
    localStorage.setItem(key,JSON.stringify(data));
    await window.upstationLibrary.writeRecord(hash,kind,JSON.stringify(snapshot.value,null,2));
   }catch(e){if(previous===null)localStorage.removeItem(key);else localStorage.setItem(key,previous);recorded.delete(hash+':'+kind);failedRecords.add(hash+':'+kind);throw e;}
   for(const oldKey of oldCopies.slice(0,Math.max(0,oldCopies.length-4)))localStorage.removeItem(oldKey);
   recorded.delete(hash+':'+kind);
   activeRepairCases.delete(hash);recordEdits.delete(hash);
   const next=JSON.parse(localStorage.getItem('upstation-bv:'+hash)||'{}');
   measures=next.measures||[];requests=normalizedRequests;$('symptom').value=next.symptom||'';
   loadAliases();loadTechnical();highlightHash='';renderSelection();history();renderKnowledge();schedule();
   await refresh();feedback.textContent='Versão restaurada. Cópia de segurança anterior preservada.';
  }catch(e){feedback.textContent=e.message;}finally{recoveryInProgress=false;clearTimeout(saveTimer);schedule();busy=false;close.disabled=false;type.disabled=false;versions.disabled=false;restore.disabled=!snapshots.length;}
 });
 const show=()=>{const snapshot=snapshots[Number(versions.value)];preview.textContent=snapshot?JSON.stringify(snapshot.value,null,2).slice(0,100000):'';download.disabled=!snapshot;restore.disabled=!snapshot;};
 const refresh=async()=>{const token=++generation;versions.replaceChildren();snapshots=[];show();feedback.textContent='Consultando versões…';try{const result=await window.upstationLibrary.listRecordBackups(hash,type.value);if(token!==generation||!dialog.open)return;snapshots=result;result.forEach((snapshot,i)=>{const option=el('option','Versão '+snapshot.version+(snapshot.version===1?' (mais recente)':''));option.value=String(i);versions.append(option);});feedback.textContent=result.length?result.length+' versões disponíveis. Prévia limitada a 100 mil caracteres.':'Nenhum backup disponível.';show();}catch(e){if(token===generation)feedback.textContent=e.message;}};
 type.onchange=refresh;versions.onchange=show;
 dialog.append(el('h2','Backups locais da placa'),type,versions,feedback,preview,download,restore,close);document.body.append(dialog);dialog.addEventListener('close',()=>{generation++;dialog.remove();},{once:true});dialog.showModal();await refresh();
}
const backupButton=btn('Backup técnico',()=>{
 const dialog=el('dialog'),feedback=el('p'),input=el('input');input.type='file';input.accept='.json';dialog.className='technical-dialog';
 const exportButton=btn('Exportar backup',async()=>{exportButton.disabled=true;try{saveAllSessions();const backup=await createTechnicalBackup();saveDownload(new Blob([JSON.stringify(backup)],{type:'application/json'}),'UPStation-backup-tecnico-'+new Date().toISOString().slice(0,10)+'.json');feedback.textContent=backup.records.length+' registros, '+backup.attachments.length+' anexos.'+(backup.skipped.length?' Registros fora do formato não incluídos: '+backup.skipped.join(', '):'');}catch(e){feedback.textContent=e.message;}finally{exportButton.disabled=false;}});
 const restore=btn('Restaurar registros ausentes',async()=>{if(!input.files[0])return;restore.disabled=true;try{persist();const backup=await readTechnicalBackup(input.files[0]);if(!confirm('Restaurar '+backup.records.length+' registros e '+backup.attachments.length+' anexos? Registros locais existentes não serão sobrescritos.'))return;const result=await restoreTechnicalBackup(backup);feedback.textContent=result.added+' itens restaurados · '+result.duplicates.length+' iguais · '+result.conflicts.length+' preservados por conflito. Reabra o programa posteriormente para carregar os dados restaurados.';if(result.conflicts.length){const details=el('details');details.append(el('summary','Conflitos preservados'),el('pre',result.conflicts.join('\n')));feedback.after(details);}if(board){activeRepairCases.delete(fingerprint);const session=JSON.parse(localStorage.getItem('upstation-bv:'+fingerprint)||'{}');measures=Array.isArray(session.measures)?session.measures:[];requests=Array.isArray(session.requests)?session.requests.flatMap(r=>{try{return [normalizeRequest(r)];}catch{return [];}}):[];loadAliases();loadTechnical();highlightHash='';renderSelection();history();renderKnowledge();schedule();}}catch(e){feedback.textContent=e.message;}finally{restore.disabled=false;}});
 dialog.append(el('h2','Backup e restauração'),el('p','Inclui medições, roteiros, notas, marcadores, aliases, conhecimento, configurações, vínculos PDF e anexos locais. Os documentos originais, o catálogo SQLite e as cópias recentes não fazem parte deste backup; preserve o acervo separadamente.'),exportButton,...(window.upstationLibrary?.listRecordBackups?[btn('Consultar versões locais',previewLocalBackups)]:[]),input,restore,feedback,btn('Fechar',()=>dialog.close()));document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
});
// The legacy session tools are retained for old files, not mixed into bench diagnostics.
const legacyTools=el('details');legacyTools.append(el('summary','Registros e roteiros anteriores'));
const legacyPanel=$('panel-diagnostic');for(const child of [...legacyPanel.children])if(child!==technicalPanel&&child!==technicalManageButton&&child!==$('import').parentElement)legacyTools.append(child);
const importLabel=$('import').parentElement;importLabel.firstChild.textContent='Importar material técnico';$('import').setAttribute('aria-label','Importar material técnico');
technicalSettings.append(el('h2','Dados técnicos'),lockLabel,importLabel,backupButton,technicalManagement,legacyTools,btn('Fechar',()=>technicalSettings.close()));document.body.append(technicalSettings);
technicalSettings.addEventListener('close',()=>{if(fingerprint&& !technicalLock()){editableTechnicalHash='';renderTechnical();renderLegacyKnowledge();}});
export async function searchTechnicalRecords(term){
 if(!board||!fingerprint)return [];
 const hash=fingerprint,q=term.toLowerCase().trim(),hits=[];
 const add=(category,label,target,pointId)=>{if(label.toLowerCase().includes(q))hits.push({label:category+' · '+label,open:()=>{if(hash!==fingerprint){status('A placa ativa foi alterada');return;}if(pointId){const p=locate(pointId);if(p)focusPoint(p);}else if(target)exactBoardTarget(target,true);}});};
 for(const p of board.parts)add('Componente',p.ref+' '+displayRef(p.ref)+' '+aliasFor('components',p.ref),p.ref);
 for(const [id,n] of board.nets)add('NET',displayNet(id)+' '+aliasFor('nets',n),n);
 for(const p of board.pins)if([p.ref+'.'+p.pin,displayRef(p.ref)+'.'+displayPin(p)].some(v=>v.toLowerCase()===q))add('Pad',p.ref+'.'+p.pin+' '+displayRef(p.ref)+'.'+displayPin(p),null,p.id);
 for(const c of technicalData.corrections){const label=[c.target.id,c.name,c.number,c.partNumber,c.value,c.function,c.datasheet].filter(Boolean).join(' · ');if(label.toLowerCase().includes(q))hits.push({label:'Correção · '+label,open:()=>{if(hash===fingerprint)focusTechnicalTarget(c.target);}});}
 for(const [section,items] of [['diagnostic',technicalData.methods],['repairs',[...technicalData.repairs,...technicalData.profiles]]])for(const item of items)if(JSON.stringify(item).toLowerCase().includes(q))hits.push({label:'Conhecimento · '+item.title,open:()=>{if(hash===fingerprint){showInspector(section);window.dispatchEvent(new Event('upstation-show-inspector'));}}});
 for(const n of technicalNotes())add('Anotação',n.target+' · '+n.text,n.target);
 for(const m of technicalMarkers())add('Marcador',m.kind+' · '+m.label,null,m.pointId);
 for(const m of visibleMeasurements())add('Medição',[m.ref+'.'+m.pin,m.net,m.type,m.value,m.unit,m.condition,m.notes,m.source].filter(Boolean).join(' · '),null,m.pointId);
 for(const r of requests)add('Roteiro',[r.net,r.instruction,r.result,r.condition].filter(Boolean).join(' · '),r.net,r.pointId);
 try{for(const d of JSON.parse(localStorage.getItem('upstation-knowledge:'+hash)||'[]')){validateKnowledge(d);for(const e of d.entries)add('Conhecimento',[d.title,d.caseDate,d.caseSymptom,d.outcome,e.reference,e.net,e.instruction,e.observed,e.expected,...e.evidence].filter(Boolean).join(' · '),e.reference||e.net);}}catch{}
 for(const a of await getAttachments(hash).catch(()=>[]))if([a.name,a.caption,a.target].join(' ').toLowerCase().includes(q))hits.push({label:'Anexo · '+a.name+' · '+a.caption,open:()=>{if(hash===fingerprint)openAttachments();}});
 return hits.slice(0,300);
}

// Persistent display controls are not tied to the diagnostic panel.
const measureLayer=el('div',undefined,'measure-layer');measureLayer.id='measure-layer';
const measureToggle=btn('Medidas',()=>{const on=!overlayPrefs().enabled;localStorage.setItem('upstation-measurement-overlay',String(on));refreshMeasurementControls();renderFrame();});measureToggle.id='measure-layer-toggle';measureToggle.title='Mostrar ou ocultar valores nos pads';
const measureType=el('select');measureType.id='measure-layer-type';measureType.setAttribute('aria-label','Tipo de medição na placa');
for(const value of measurementTypes)measureType.add(new Option(value,value));
const measureOptions=el('details');measureOptions.id='measure-layer-options';const measureSummary=el('summary','▾');measureSummary.title='Condição e origem das medidas';measureSummary.setAttribute('aria-label','Opções das medidas');measureOptions.append(measureSummary);
const measurePhase=el('select');measurePhase.id='measure-layer-phase';measurePhase.setAttribute('aria-label','Fase das medições');for(const [v,t] of [['standby','Standby'],['post-standby','Pós-standby']])measurePhase.add(new Option(t,v));
 const measurePopup=el('div',undefined,'studio-popover');const measureSource=el('select'),measureCondition=el('select'),measureInfo=el('small');
measureSource.id='measure-layer-source';measureCondition.id='measure-layer-condition';
for(const [v,label] of [['reference','Referências'],['observed','Medições realizadas'],['all','Referências e medições']])measureSource.add(new Option(label,v));
for(const [label,field] of [['Origem',measureSource],['Condição específica (avançado)',measureCondition]]){const l=el('label',label);l.append(field);measurePopup.append(l);}
measurePopup.append(measureInfo);measureOptions.append(measurePopup);measureLayer.append(measureToggle,measureType,measurePhase,measureOptions);document.querySelector('body>header').append(measureLayer);
measurePhase.onchange=()=>{localStorage.setItem('upstation-overlay-phase',measurePhase.value);if(fingerprint)localStorage.removeItem('upstation-overlay-condition-v3:'+fingerprint);refreshMeasurementControls();renderFrame();};
measureType.onchange=()=>{localStorage.setItem('upstation-overlay-type-v2',measureType.value);refreshMeasurementControls();renderFrame();};
measureSource.onchange=()=>{localStorage.setItem('upstation-overlay-source-v2',measureSource.value);refreshMeasurementControls();renderFrame();};
measureCondition.onchange=()=>{if(fingerprint)localStorage.setItem('upstation-overlay-condition-v3:'+fingerprint,measureCondition.value);refreshMeasurementControls();renderFrame();};
function refreshMeasurementControls(){
 const prefs=overlayPrefs();measureToggle.setAttribute('aria-pressed',String(prefs.enabled));measureType.value=prefs.type;measureSource.value=prefs.source;measurePhase.value=prefs.phase;measurePhase.hidden=prefs.type!=='Tensão';measurePhase.disabled=!prefs.enabled;
 const catalog=measurementCatalog(),conditions=[...new Set(catalog.filter(r=>(prefs.source==='all'||r.kind===prefs.source)&&r.type===prefs.type).map(r=>r.condition))].sort();
 measureCondition.replaceChildren(new Option('Automática (fase selecionada)','all'),...conditions.map(v=>new Option(v,v)));
 measureCondition.value=conditions.includes(prefs.condition)?prefs.condition:'all';
 if(measureCondition.value!==prefs.condition&&fingerprint)localStorage.removeItem('upstation-overlay-condition-v3:'+fingerprint);
 const {rows,conflicts}=activePadMeasurements();
 const unclassified=prefs.type==='Tensão'&&prefs.condition==='all'?new Set(catalog.filter(r=>(prefs.source==='all'||r.kind===prefs.source)&&r.type===prefs.type&&(r.phase||measurementPhase(r.condition))==='unknown').map(r=>r.pointId)).size:0;
 measureInfo.textContent=!board?'Abra uma placa.':rows.size+' pontos com valores'+(conflicts.size?' · '+conflicts.size+' divergências (≠); veja no cursor ou selecione a condição.':rows.size?' · Aproximações e fontes no cursor.':' · Nenhuma referência cadastrada para este tipo/condição.')+(unclassified?' · '+unclassified+' pontos sem fase definida; consulte pela condição específica.':'');
 measureType.disabled=!prefs.enabled;measurePhase.title=prefs.condition!=='all'?'Condição avançada ativa: '+prefs.condition:'Filtrar referências pela fase documentada';measurePhase.classList.toggle('advanced-condition-active',prefs.condition!=='all');measureLayer.classList.toggle('measurement-disabled',!prefs.enabled);
}
measureOptions.addEventListener('toggle',()=>{if(measureOptions.open)refreshMeasurementControls();});
window.addEventListener('upstation-board-ready',refreshMeasurementControls);
window.addEventListener('upstation-board-closed',refreshMeasurementControls);
const diagnosticShortcut=btn('Diagnóstico',()=>{window.dispatchEvent(new Event('upstation-show-inspector'));showInspector('diagnostic');});diagnosticShortcut.id='studio-diagnostic';document.querySelector('body>header').append(diagnosticShortcut);
refreshMeasurementControls();
