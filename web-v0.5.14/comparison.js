import {closedOutlineLoops} from './board-surface.js';
import { componentGeometry, polygonContains } from './footprints.js';
import { boardColors, logicalConnections } from './visualization.js';
import { worldToScreen, screenToWorld, fitScale, anchoredZoom, screenBounds, buildSpatialIndex, lineBounds, pointBounds } from './navigation.js';
import { askText } from './ui-dialog.js';

const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const button=(text,fn)=>{const b=node('button',text);b.type='button';b.onclick=fn;return b;};
const normalize=x=>String(x??'').trim().toLowerCase();
export function comparisonTarget(board,term){
 const q=normalize(term);
 if(!q)return null;
 const parts=board.parts.filter(p=>normalize(p.ref)===q);
 const pads=board.pins.filter(p=>normalize(p.ref+'.'+p.pin)===q);
 const nets=[...board.nets].filter(([,name])=>normalize(name)===q);
 if(parts.length+pads.length+nets.length!==1)return null;
 if(pads.length)return {kind:'pad',point:pads[0],term: pads[0].ref+'.'+pads[0].pin};
 if(parts.length)return {kind:'part',part:parts[0],term:parts[0].ref};
 return {kind:'net',net:nets[0][0],term:nets[0][1]};
}
function faceOf(b,p){
 if(b.aligned)return p.side||'indefinido';
 if(!b.split)return 'indefinido';
 return (p[b.split.axis]<b.split.cut)===b.split.topLow?'TOP':'BOTTOM';
}
function makePanel(board,name,colors,onSelect,onCamera){
 const root=node('section'),heading=node('h3',name),controls=node('div'),canvas=node('canvas'),info=node('div'),list=node('div');
 root.className='compare-panel';controls.className='compare-controls';list.className='compare-results';
 const side=node('select');side.setAttribute('aria-label','Face de '+name);for(const [v,l] of [['all','Integral'],['TOP','TOP'],['BOTTOM','BOTTOM']])side.add(new Option(l,v));
 side.value=board.aligned&&board.pins.some(p=>p.side==='TOP')?'TOP':'all';
 const copper=node('input');copper.type='checkbox';copper.checked=true;
 const links=node('input');links.type='checkbox';
 const checkbox=(text,input)=>{const l=node('label',text);l.className='check';l.prepend(input);return l;};
 canvas.setAttribute('aria-label','Comparação: '+name);canvas.tabIndex=0;
 const ctx=canvas.getContext('2d'),bounds=board.bounds;
 const loops=closedOutlineLoops(board.outline);
 const shapes=new Map(board.parts.map(p=>[p,componentGeometry(p)]));
 const index={pins:buildSpatialIndex(board.pins,bounds),vias:buildSpatialIndex(board.vias,bounds),parts:buildSpatialIndex(board.parts,bounds,p=>shapes.get(p)?.bounds||pointBounds(p)),traces:buildSpatialIndex(board.traces,bounds,lineBounds),outline:buildSpatialIndex(board.outline,bounds,lineBounds),silk:buildSpatialIndex(board.silk,bounds,lineBounds)};
 const vis=p=>side.value==='all'||['indefinido','AMBOS',side.value].includes(faceOf(board,p));
 const visLine=t=>vis({x:(t.x+t.x2)/2,y:(t.y+t.y2)/2,side:t.side||board.layerSides?.[t.layer]});
 const camera={W:1,H:1,cx:0,cy:0,zoom:1,mirror:1,angle:0};let fit=1,dpr=1,target=null,drag=null,raf=0;
 function viewBounds(){const b={...bounds};if(board.split&&side.value!=='all'){const s=board.split,low=(side.value==='TOP')===s.topLow;b[(low?'max':'min')+s.axis.toUpperCase()]=s.cut;}return b;}
 function fitView(notify=true){const b=viewBounds();fit=fitScale(b,camera.W,camera.H);Object.assign(camera,{cx:(b.minX+b.maxX)/2,cy:(b.minY+b.maxY)/2,zoom:fit});schedule();if(notify)onCamera(panel);}
 function schedule(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;draw();});}
 const screen=p=>worldToScreen(p,camera);
 function lines(items,stroke,width,alpha=1){ctx.strokeStyle=stroke;ctx.globalAlpha=alpha;ctx.lineWidth=width;ctx.beginPath();for(const t of items){if(!visLine(t))continue;const p=screen(t),q=screen({x:t.x2,y:t.y2});ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);}ctx.stroke();ctx.globalAlpha=1;}
 const targetNet=()=>target?.kind==='net'?target.net:target?.kind==='pad'?target.point.net:null;
 const match=p=>target?.kind==='pad'?p.id===target.point.id:target?.kind==='part'?p.ref===target.part.ref:target?.kind==='net'?p.net===target.net:false;
 function draw(){
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle=colors.background;ctx.fillRect(0,0,camera.W,camera.H);
  const region=screenBounds(camera,20);ctx.fillStyle=colors.surface;ctx.beginPath();for(const loop of loops){if(board.split&&side.value!=='all'&&!loop.every(vis))continue;loop.forEach((p,i)=>{const q=screen(p);if(i)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y);});ctx.closePath();}ctx.fill('evenodd');
  for(const p of index.parts.query(region)){if(!vis(p))continue;const g=shapes.get(p);if(!g)continue;ctx.strokeStyle=target?.part===p?colors.selected:colors.reference;ctx.lineWidth=.75;
   if(g.polygon?.length){ctx.beginPath();g.polygon.forEach((point,i)=>{const s=screen(point);if(i)ctx.lineTo(s.x,s.y);else ctx.moveTo(s.x,s.y);});ctx.closePath();ctx.fillStyle=colors.body;ctx.fill();ctx.stroke();}
   if(g.lines)lines(g.lines,colors.reference,.7,.65);
   if(g.outline?.length){ctx.beginPath();g.outline.forEach((point,i)=>{const s=screen(point);if(i)ctx.lineTo(s.x,s.y);else ctx.moveTo(s.x,s.y);});ctx.closePath();ctx.setLineDash([3,3]);ctx.stroke();ctx.setLineDash([]);}
  }
  lines(index.outline.query(region),colors.reference,1.2);lines(index.silk.query(region),colors.neutral,.7,.65);
  const n=targetNet();
  if(copper.checked){const groups=new Map();for(const t of index.traces.query(region)){if(!visLine(t))continue;const key=n!=null&&t.net===n?'selected':t.layer;const g=groups.get(key)||[];g.push(t);groups.set(key,g);}for(const [key,g] of groups)lines(g,key==='selected'?colors.net:['#d39e62','#67a9cf','#6abdb2','#b780d0'][(Number(key)||0)%4],key==='selected'?2:Math.max(.6,Math.min(3,(g[0].width||0)*camera.zoom)),key==='selected'?1:.55);}
  if(links.checked&&n!=null){const result=logicalConnections(board.pins,{net:n,selected:target?.point,visible:vis});ctx.setLineDash([5,4]);lines(result.links.map(({from,to})=>({...from,x2:to.x,y2:to.y,side:from.side})),colors.logical,1,.8);ctx.setLineDash([]);}
  for(const p of index.vias.query(region)){if(!vis(p))continue;const s=screen(p);ctx.strokeStyle=p.net===n&&n!=null?colors.net:colors.via;ctx.beginPath();ctx.arc(s.x,s.y,Math.max(1.2,(p.w||0)*camera.zoom/2),0,Math.PI*2);ctx.stroke();}
  for(const p of index.pins.query(region)){if(!vis(p))continue;const s=screen(p),hi=match(p),w=Math.max(1.6,(p.w||0)*camera.zoom),h=Math.max(1.6,(p.h||p.w||0)*camera.zoom);ctx.save();ctx.translate(s.x,s.y);ctx.rotate(-(p.angle||0)*Math.PI/180);ctx.fillStyle=hi?colors.selected:n!=null&&p.net===n?colors.net:colors.normal;ctx.beginPath();if(p.shape===1)ctx.ellipse(0,0,w/2,h/2,0,0,Math.PI*2);else ctx.rect(-w/2,-h/2,w,h);ctx.fill();ctx.restore();}
  ctx.font='11px system-ui';ctx.textAlign='center';ctx.fillStyle=colors.reference;
  for(const p of index.parts.query(region)){if(!vis(p))continue;const b=shapes.get(p)?.bounds;if(!b||(b.maxX-b.minX)*camera.zoom<ctx.measureText(p.ref).width+3)continue;const s=screen({x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2});ctx.fillText(p.ref,s.x,s.y);}
 }
 function zoomBy(f,x=camera.W/2,y=camera.H/2){Object.assign(camera,anchoredZoom(camera,f,x,y,fit*.15,fit*512));schedule();onCamera(panel);}
 function select(term,focus=true){target=comparisonTarget(board,term);list.replaceChildren();if(!term){info.textContent='Selecione ou pesquise uma referência original.';schedule();return;}
  if(!target){info.textContent='Sem correspondência única: '+term;schedule();return;}
  const members=target.kind==='pad'?[target.point]:target.kind==='part'?target.part.pins:board.pins.filter(p=>p.net===target.net);
  info.textContent=target.term+' · '+members.length+' pad(s) no arquivo';
  const face=members.length?faceOf(board,members[0]):null;if(focus&&members.length&&!members.some(vis)&&['TOP','BOTTOM'].includes(face)){side.value=face;fitView(false);}
  if(focus&&members.length){const p=members.find(vis)||members[0];camera.cx=p.x;camera.cy=p.y;if(target.kind!=='net'){const g=target.kind==='part'?shapes.get(target.part)?.bounds:pointBounds(p);if(g)camera.zoom=Math.max(fit,Math.min(fit*512,fitScale(g,camera.W,camera.H,0,.35)));}schedule();}
  for(const p of members.slice(0,200))list.append(button(p.ref+'.'+p.pin+' · '+(board.nets.get(p.net)||'Sem NET'),()=>onSelect(p.ref+'.'+p.pin)));
  if(members.length>200)list.append(node('small','Lista limitada a 200; todos os pads são renderizados.'));
  schedule();
 }
 const pos=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
 canvas.onwheel=e=>{e.preventDefault();const p=pos(e);zoomBy(Math.exp(-e.deltaY*.0015),p.x,p.y);};
 canvas.onpointerdown=e=>{if(e.button!==0&&e.button!==1)return;canvas.setPointerCapture(e.pointerId);drag={...pos(e),cx:camera.cx,cy:camera.cy,moved:false,id:e.pointerId};};
 canvas.onpointermove=e=>{if(!drag||e.pointerId!==drag.id)return;const p=pos(e),dx=p.x-drag.x,dy=p.y-drag.y;if(Math.hypot(dx,dy)>3)drag.moved=true;if(drag.moved){camera.cx=drag.cx-dx/camera.zoom;camera.cy=drag.cy+dy/camera.zoom;schedule();onCamera(panel);}};
 canvas.onpointerup=e=>{if(!drag||e.pointerId!==drag.id)return;const moved=drag.moved;drag=null;if(moved)return;const p=pos(e),w=screenToWorld(p.x,p.y,camera),r=8/camera.zoom,box={minX:w.x-r,maxX:w.x+r,minY:w.y-r,maxY:w.y+r};let best=null,d=9;for(const pin of index.pins.query(box)){if(!vis(pin))continue;const s=screen(pin),delta=Math.hypot(p.x-s.x,p.y-s.y);if(delta<d){d=delta;best=pin;}}if(best){onSelect(best.ref+'.'+best.pin);return;}for(const part of index.parts.query(box)){const g=shapes.get(part);if(vis(part)&&g?.polygon&&polygonContains(g.polygon,w)){onSelect(part.ref);return;}}};
 canvas.onpointercancel=()=>{drag=null;};canvas.onlostpointercapture=()=>{drag=null;};
 canvas.onkeydown=e=>{if(e.key==='+'||e.key==='='){e.preventDefault();zoomBy(1.25);}else if(e.key==='-'){e.preventDefault();zoomBy(.8);}else if(e.key.toLowerCase()==='f'){e.preventDefault();fitView();}};
 side.onchange=()=>fitView();copper.onchange=links.onchange=schedule;
 controls.append(side,button('−',()=>zoomBy(.8)),button('+',()=>zoomBy(1.25)),button('Ajustar',()=>fitView()),checkbox('Cobre',copper),checkbox('Ligações lógicas',links));
 root.append(heading,controls,canvas,node('small',board.parts.length+' componentes · '+board.traces.length+' segmentos de cobre · '+board.vias.length+' vias'),info,list);
 const observer=new ResizeObserver(()=>{const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;const old=fit,first=camera.W===1;dpr=Math.min(devicePixelRatio||1,2);camera.W=r.width;camera.H=r.height;canvas.width=Math.round(r.width*dpr);canvas.height=Math.round(r.height*dpr);if(first)fitView(false);else{fit=fitScale(viewBounds(),camera.W,camera.H);camera.zoom*=fit/old;schedule();}});
 observer.observe(canvas);
 const panel={root,select,relative(){const b=viewBounds();return {x:(camera.cx-b.minX)/Math.max(1e-12,b.maxX-b.minX),y:(camera.cy-b.minY)/Math.max(1e-12,b.maxY-b.minY),zoom:camera.zoom/fit};},sync(v){const b=viewBounds();Object.assign(camera,{cx:b.minX+v.x*(b.maxX-b.minX),cy:b.minY+v.y*(b.maxY-b.minY),zoom:fit*v.zoom});schedule();},destroy(){observer.disconnect();cancelAnimationFrame(raf);}};
 return panel;
}
export function openComparison({left,leftName,candidates,initialQuery='',colors=boardColors}){
 const dialog=node('dialog'),choice=node('select'),query=node('input'),result=node('div'),sync=node('input'),notice=node('p','Correspondências por texto original não comprovam equivalência elétrica. Linhas tracejadas representam apenas associação lógica de NET.');
 dialog.className='compare-dialog';choice.setAttribute('aria-label','Segunda placa');query.placeholder='Referência, referência.pino ou NET original';query.value=initialQuery;sync.type='checkbox';
 for(const [hash,file] of candidates)choice.add(new Option(file.name,hash));
 const syncLabel=node('label','Sincronizar posição relativa e zoom');syncLabel.className='check';syncLabel.prepend(sync);
 let panels=[],seq=0,cancel=null,closed=false;
 function clear(){for(const p of panels)p.destroy();panels=[];result.replaceChildren();}
 function select(term){query.value=term;for(const p of panels)p.select(term);}
 function changed(panel){if(sync.checked)for(const p of panels)if(p!==panel)p.sync(panel.relative());}
 sync.onchange=()=>{if(sync.checked&&panels.length===2)changed(panels[0]);};
 async function decode(file,key,run){
  const bytes=await file.arrayBuffer();if(closed||run!==seq)return null;
  const worker=new Worker('worker.js',{type:'module'});try{return await new Promise(resolve=>{cancel=()=>resolve(null);worker.onmessage=e=>resolve(e.data);worker.onerror=()=>resolve({error:'Falha no decodificador'});worker.postMessage({bytes,name:file.name,key},[bytes]);});}finally{worker.terminate();if(run===seq)cancel=null;}
 }
 async function load(){
  const run=++seq;cancel?.();clear();result.textContent='Lendo placa…';
  try{const file=candidates.get(choice.value);if(!file)throw Error('Placa indisponível');let data=await decode(file,'',run);
   if(!data||closed||run!==seq)return;
   if(data.code==='key-required'){const key=await askText('Informe a chave autorizada. Ela não será armazenada.');if(!key||closed||run!==seq){if(!closed&&run===seq)result.textContent='Comparação cancelada';return;}data=await decode(file,key,run);}
   if(!data||closed||run!==seq)return;if(data.error)throw Error(data.error);
   const right=data.board;clear();const grid=node('div');grid.className='compare-grid';
   panels=[makePanel(left,leftName,colors,select,changed),makePanel(right,file.name,colors,select,changed)];
   grid.append(...panels.map(p=>p.root));const a=new Set(left.parts.map(p=>p.ref)),b=new Set(right.parts.map(p=>p.ref));
   result.append(grid,node('p','Referências idênticas: '+[...a].filter(r=>b.has(r)).length+' · exclusivas: '+[...a].filter(r=>!b.has(r)).length+' / '+[...b].filter(r=>!a.has(r)).length));
   if(query.value.trim())requestAnimationFrame(()=>requestAnimationFrame(()=>{if(run===seq&&!closed)select(query.value.trim());}));
  }catch(e){if(!closed&&run===seq){clear();result.textContent=e.message;}}
 }
 query.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();select(query.value.trim());}};
 choice.onchange=load;dialog.append(node('h2','Comparar placas'),choice,query,button('Localizar',()=>select(query.value.trim())),syncLabel,notice,button('Fechar',()=>dialog.close()),result);document.body.append(dialog);
 dialog.addEventListener('close',()=>{closed=true;seq++;cancel?.();clear();dialog.remove();},{once:true});dialog.showModal();load();
}
