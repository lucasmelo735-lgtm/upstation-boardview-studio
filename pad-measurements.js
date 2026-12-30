// Display only measured or explicitly authored, exact-pad reference values.
// Nothing is propagated across NETs. Conditions and provenance stay attached.
export const measurementTypes=['Tensão','Modo diodo','Resistência','Frequência','Continuidade','Observação'];
const unitTypes={V:'Tensão',mV:'Tensão',Ω:'Resistência',kΩ:'Resistência',MΩ:'Resistência',Hz:'Frequência',kHz:'Frequência',MHz:'Frequência'};
const numeric='[+−-]?(?:[0-9]+(?:[.,][0-9]+)?)';
const single=new RegExp('^(≈|~)?\\s*('+numeric+')\\s*(mV|V|MΩ|kΩ|Ω|MHz|kHz|Hz)(?:\\s*(?:\\([^()]+\\)|[a-zÀ-ÿ][^\\n]*))?$','u');
const range=new RegExp('^(≈|~)?\\s*('+numeric+')\\s*(mV|V|MΩ|kΩ|Ω|MHz|kHz|Hz)?\\s*(–|—|→|a)\\s*('+numeric+')\\s*(mV|V|MΩ|kΩ|Ω|MHz|kHz|Hz)(?:\\s*(?:\\([^()]+\\)|[a-zÀ-ÿ][^\\n]*))?$','u');
const norm=s=>s.replace(/\./g,',').replace(/-/g,'−');
export function numericReference(value,explicitType){
 const v=String(value??'').trim();
 if(!v||/\n|\b(?:confirmar|incerto|divergência)\b/i.test(v))return null;
 if(explicitType==='Modo diodo'&&new RegExp('^'+numeric+'$','u').test(v))return {type:explicitType,label:norm(v)};
 if(explicitType==='Modo diodo'&&/^(OL|OPEN|∞)$/i.test(v))return {type:explicitType,label:v.toUpperCase()};
 const r=v.match(range);
 if(r&&(!r[3]||r[3]===r[6])&&!/[0-9]/.test(v.slice(v.lastIndexOf(r[6])+r[6].length))){
  const type=explicitType==='Modo diodo'&&unitTypes[r[6]]==='Tensão'?'Modo diodo':unitTypes[r[6]];
  if(explicitType&&explicitType!==type)return null;
  return {type,label:(r[1]?'≈':'')+norm(r[2])+(r[4]==='→'?'→':'–')+norm(r[5])+' '+r[6]};
 }
 const m=v.match(single);if(!m)return null;
 // Reject prose containing other numerical quantities outside the parsed magnitude.
 const rest=v.slice(v.indexOf(m[3],v.indexOf(m[2])+m[2].length)+m[3].length);
 if(/[0-9]/.test(rest))return null;
 const type=explicitType==='Modo diodo'&&unitTypes[m[3]]==='Tensão'?'Modo diodo':unitTypes[m[3]];
 if(explicitType&&explicitType!==type)return null;
 return {type,label:(m[1]?'≈':'')+norm(m[2])+' '+m[3]};
}
// A phase is never guessed from voltage magnitude or a CI name.
export function measurementPhase(condition,explicit,route){
 if(['standby','post-standby','permanent'].includes(explicit))return explicit;
 const c=String(condition||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(/\b(?:permanente|always.on|ambas as fases|standby e pos[- ]standby)\b/.test(c))return 'permanent';
 if(/\b(?:pos[- ]standby|post[- ]standby|apos (?:o )?(?:power|start|boot)|ligado|s0)\b/.test(c))return 'post-standby';
 if(/\b(?:standby|espera|antes (?:do )?(?:power|start|boot)|s5)\b/.test(c))return 'standby';
 if(route==='standby'||route==='post-standby')return route;
 return 'unknown';
}
export function matchesMeasurementPhase(row,phase){
 return !phase||phase==='all'||row.type!=='Tensão'||row.phase===phase||row.phase==='permanent';
}
export function methodMeasurementRows(methods){
 const out=[];
 for(const m of methods)for(const s of m.steps){
  if(s.target?.kind!=='pad'||!s.condition||!['documented','validated'].includes(s.status)||!s.evidence?.length)continue;
  const parsed=numericReference(s.reference,s.measurementType);
  if(parsed)out.push({...parsed,pointId:s.target.id,kind:'reference',condition:s.condition,phase:measurementPhase(s.condition,s.phase,m.kind==='start'&&m.routes?.length===1?m.routes[0]:undefined),full:s.reference,source:m.title+' · '+s.signal,evidence:s.evidence});
 }
 return out;
}
export function savedMeasurementRows(rows){
 const latest=new Map();
 for(const m of rows){
  if(!m.pointId||!m.condition||!measurementTypes.includes(m.type))continue;
  const value=String(m.value??'').trim(),unit=String(m.unit??'').trim(),kind=m.kind==='reference'?'reference':'observed';
  if(!value)continue;
  const label=unit&&unit!=='—'?value+' '+unit:value;
  const parsed=numericReference(label,m.type);
  const compact=parsed?.label||(label.length<=22&&(/^(?:OL|OPEN|∞|SEM CONTINUIDADE|CONTINUIDADE|CURTO)$/i.test(value)||kind==='observed'&&['Continuidade','Observação'].includes(m.type))?label:null);
  if(!compact)continue;
  const key=JSON.stringify([m.pointId,kind,m.type,m.condition,m.repairPhase||'']);
  latest.delete(key);latest.set(key,{pointId:String(m.pointId),kind,type:m.type,condition:m.condition,phase:measurementPhase(m.condition,m.phase),label:compact,full:label,source:m.source||'Registro local',evidence:[]});
 }
 return [...latest.values()];
}
// Show only readings that agree for the requested condition, or across conditions
// when "available" is selected. Observations never override reference values.
export function selectPadMeasurements(rows,{type='Tensão',source='reference',condition='all',phase='all',showConflicts=false}={}){
 const groups=new Map();
 for(const r of rows){
  if(r.type!==type&&type!=='all'||source!=='all'&&r.kind!==source||condition!=='all'&&r.condition!==condition)continue;
  if(!matchesMeasurementPhase({...r,phase:r.phase||measurementPhase(r.condition)},phase))continue;
  const key=r.pointId;let g=groups.get(key);if(!g)groups.set(key,g=[]);g.push(r);
 }
 const result=new Map(),conflicts=new Set();
 for(const [id,g] of groups){
  const refs=g.filter(r=>r.kind==='reference'),candidates=refs.length?refs:g;
  if(new Set(candidates.map(r=>r.type+'|'+r.label)).size!==1){conflicts.add(id);if(showConflicts)result.set(id,{...candidates[0],label:'≠',full:'Valores divergentes',conditions:[...new Set(candidates.map(r=>r.condition))],records:candidates,conflict:true});continue;}
  result.set(id,{...candidates[0],conditions:[...new Set(candidates.map(r=>r.condition))],records:candidates});
 }
 return {rows:result,conflicts};
}
// Fit text inside the pad's long axis. Rotating with the pad and hiding at
// low zoom is preferable to oversized badges extending onto neighboring pads.
export function padMeasurementLayout(width,height,textRatio,{min=8,max=25,circular=false}={}){
 if(!(width>0&&height>0&&textRatio>0))return null;
 const vertical=height>width*1.18,long=vertical?height:width,short=vertical?width:height;
 const usable=circular?.66:.91, font=Math.floor(Math.min(max,short*(circular?.55:.75),long*usable/textRatio));
 if(font<min)return null;
 return {font,vertical,width,height};
}
