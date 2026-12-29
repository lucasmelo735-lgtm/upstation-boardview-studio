// Presentation only: never infer a copper route or electrical relationship.
export const legacyBoardColors=Object.freeze({
 selected:'#ffe078',net:'#b8ed8b',component:'#e8b36b',
 normal:'#bcbeb5',neutral:'#73776e',via:'#92978b',neutralVia:'#555b52',
 measured:'#43dbab',pending:'#ed9e59',logical:'#b8ed8b',background:'#424242',surface:'#292e28',body:'#717969',bodyActive:'#838b75',reference:'#e8b36b',
});
export const boardColors=Object.freeze({...legacyBoardColors,background:'#292e34',surface:'#292e34',body:'#151a1e',bodyActive:'#151a1e',normal:'#a6b1bd',neutral:'#737e87',via:'#82919c',neutralVia:'#515e68',reference:'#e5c88d',inactiveTrace:'#55616d'});
// Only visual opacity: preserve the actual pad shape and hit area.
export function largePadOpacity(pad,geometry,tone,netLabel,pinCount=0){
 if(!geometry||(!groundDisplayName(netLabel)&&pinCount<5)||!['normal','neutral'].includes(tone))return 1;
 const b=geometry.bounds,area=(b.maxX-b.minX)*(b.maxY-b.minY);
 return area>0&&(pad.w||0)*(pad.h||0)/area>=.12?.25:1;
}
export function pointRole(point,{selected,net,part}){
 if(selected&&point.id!=null&&selected.id===point.id)return 'selected';
 if(net!=null&&net!==0&&point.net===net)return 'net';
 // A component search is not a net selection. Never illuminate the entire
 // package merely because the selected pad belongs to it.
 if(!selected&&net==null&&part!=null&&point.ref===part)return 'normal';
 return 'neutral';
}
export function pointTone(point,selection,{measured=false,pending=false,via=false,colors=boardColors}={}){
 const role=pointRole(point,selection),active=Boolean(selection.selected||selection.net!=null||selection.part!=null);
 if(role==='normal')return {role:pending?'pending':measured?'measured':'normal',color:pending?colors.pending:measured?colors.measured:via?colors.via:colors.normal};
 if(role!=='neutral')return {role,color:colors[role]};
 if(active)return {role,color:via?colors.neutralVia:colors.neutral};
 return {role:pending?'pending':measured?'measured':'normal',color:pending?colors.pending:measured?colors.measured:via?colors.via:colors.normal};
}
// Name-based presentation preference only; never merge nets or classify electrical function.
export function groundDisplayName(name){
 const label=String(name??'').trim().toUpperCase();
 return /^(?:(?:A|D|P|S|CHASSIS|EARTH)?GND|GROUND|VSS)(?:[_.-](?:[0-9]+|[A-D]|ANALOG|DIGITAL|POWER|CHASSIS|EARTH)|[0-9]+)*$/.test(label);
}
export function noConnectDisplayName(name){
 const label=String(name??'').trim().toUpperCase();
 return /^(?:NC|N\/C|N\.C\.?|NO[ _-]?CONNECT(?:ED)?|NOT[ _-]?CONNECTED)$/.test(label);
}
export function showLogical(mode,segmentCount,net,netLabel=''){
 return !groundDisplayName(netLabel)&&!noConnectDisplayName(netLabel)&&net!=null&&net!==0&&(mode==='constellation'||mode==='netweb'||mode==='always'||mode==='auto'&&segmentCount===0);
}
// Straight dashed links indicate known common NET membership, not wire geometry.
// The selected point is an anchor when visible, otherwise deterministic first pad.
// Hidden-face pads are excluded by the view predicate; list navigation can reveal them.
export function logicalConnections(pads,{net,selected,visible=()=>true,mode='netweb'}={}){
 if(net==null||net===0)return {links:[],count:0,omitted:0};
 const members=pads.filter(p=>p.net===net&&visible(p)&&Number.isFinite(p.x)&&Number.isFinite(p.y));
 const anchor=selected&&selected.net===net&&visible(selected)&&Number.isFinite(selected.x)&&Number.isFinite(selected.y)?selected:members[0];
 if(!anchor)return {links:[],count:members.length,omitted:0};
 const targets=members.filter(p=>p.id!==anchor.id&&(p.x!==anchor.x||p.y!==anchor.y));
 if(mode==='constellation'){
  // Spatially ordered chain: every distinct position is represented; not a physical route.
  const points=[anchor,...targets].sort((a,b)=>a.x-b.x||a.y-b.y);
  return {links:points.slice(1).map((to,i)=>({from:points[i],to})),count:members.length,omitted:0};
 }
 return {links:targets.map(p=>({from:anchor,to:p})),count:members.length,omitted:0};
}

// Appearance controls are visual only. The selected NET remains fully opaque.
export function traceOpacity(intensity,dim=false,attenuation=.24){
 const unit=v=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):1;
 return unit(intensity)*(dim?unit(attenuation):1);
}
export function visualTraceWidth(nativeWidth,zoom,highlight=false,thickness=.5){
 const factor=.5+Math.max(0,Math.min(1,Number.isFinite(thickness)?thickness:.5));
 const base=Math.max(highlight?1.7:.45,Math.min(40,Math.round((nativeWidth||0)*zoom*2)/2));
 return highlight?base:Math.max(.35,Math.min(60,base*factor));
}

// Only real two-terminal memberships are used. The designator is merely a
// candidate classification, never evidence of the electrical kind or continuity.
export function relatedNetCandidates(parts,net){
 if(!net)return [];
 const out=[];
 for(const p of parts){
  if(!/^(?:PR|PL|PF|PJ|R|L|F|FB|JMP|JP)\d/i.test(p.ref||'')||p.pins?.length!==2)continue;
  const [a,b]=p.pins;
  if(!a.net||!b.net||a.net===b.net)continue;
  const other=a.net===net?b:b.net===net?a:null;
  if(other)out.push({ref:p.ref,net:other.net,pointId:other.id});
 }
 return out;
}

// Reference conventions are presentation hints only. Unknown labels stay neutral.
export const componentBodyColors=Object.freeze({capacitor:'#98704b',resistor:'#2b2a30',inductor:'#666a70',ic:'#20262c',diode:'#45434d',transistor:'#30383e',fuse:'#75674c'});
export function componentColorKind(reference){
 const match=String(reference??'').trim().toUpperCase().match(/^(PC|PR|PL|PU|PQ|PD|PF|IC|C|R|L|U|Q|D|F)\d+[A-Z0-9_]*$/);
 return match?({PC:'capacitor',C:'capacitor',PR:'resistor',R:'resistor',PL:'inductor',L:'inductor',PU:'ic',IC:'ic',U:'ic',PQ:'transistor',Q:'transistor',PD:'diode',D:'diode',PF:'fuse',F:'fuse'})[match[1]]:null;
}
export function componentBodyColor(reference,fallback,enabled,palette=componentBodyColors){
 return enabled?(palette[componentColorKind(reference)]||fallback):fallback;
}
export function measurementOverlayRows(rows,type='all',source='observed'){
 const latest=new Map();
 for(const m of rows){
  const kind=m.kind==='reference'?'reference':'observed';
  if(source!=='all'&&kind!==source||type!=='all'&&m.type!==type)continue;
  const key=JSON.stringify([m.pointId,kind,m.type,m.condition,m.repairPhase||'']);
  latest.delete(key);latest.set(key,m);
 }
 return [...latest.values()].reverse();
}

// Fit the label to CSS screen pixels, independent of file units and fit zoom.
export function referenceFontSize(width,height,ratio,scale=.5){
 const max=12+Math.max(0,Math.min(1,scale))*24;
 return Math.floor(Math.min(max,height*.78,width*.92/Math.max(.1,ratio)));
}
export function pulseStyle(size,progress,strength=.5){
 const p=Math.max(0,Math.min(1,progress)),alpha=Math.sin(Math.PI*p)*Math.max(0,Math.min(1,strength));
 return {alpha,width:Math.max(2,Math.min(12,12-Math.max(0,size)/18)),active:p<1};
}
export function pulseAllowed(netLabel){return !groundDisplayName(netLabel)&&!noConnectDisplayName(netLabel);}
