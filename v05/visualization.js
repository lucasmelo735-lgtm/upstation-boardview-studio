// Presentation only: never infer a copper route or electrical relationship.
export const boardColors=Object.freeze({
 selected:'#ffe078',net:'#b8ed8b',component:'#e8b36b',
 normal:'#bcbeb5',neutral:'#73776e',via:'#92978b',neutralVia:'#555b52',
 measured:'#43dbab',pending:'#ed9e59',logical:'#b8ed8b',background:'#424242',surface:'#292e28',body:'#717969',bodyActive:'#838b75',reference:'#e8b36b',
});
export function pointRole(point,{selected,net,part}){
 if(selected&&point.id!=null&&selected.id===point.id)return 'selected';
 if(net!=null&&net!==0&&point.net===net)return 'net';
 // A component search is not a net selection. Never illuminate the entire
 // package merely because the selected pad belongs to it.
 if(!selected&&net==null&&part!=null&&point.ref===part)return 'component';
 return 'neutral';
}
export function pointTone(point,selection,{measured=false,pending=false,via=false,colors=boardColors}={}){
 const role=pointRole(point,selection),active=Boolean(selection.selected||selection.net!=null||selection.part!=null);
 if(role!=='neutral')return {role,color:colors[role]};
 if(active)return {role,color:via?colors.neutralVia:colors.neutral};
 return {role:pending?'pending':measured?'measured':'normal',color:pending?colors.pending:measured?colors.measured:via?colors.via:colors.normal};
}
export function showLogical(mode,segmentCount,net){
 return net!=null&&net!==0&&(mode==='constellation'||mode==='netweb'||mode==='always'||mode==='auto'&&segmentCount===0);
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
