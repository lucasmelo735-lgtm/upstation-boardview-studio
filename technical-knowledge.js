// Portable authored knowledge. Never modifies decoded geometry or electrical topology.
export const technicalSchema='upstation-technical/v1';
export const emptyTechnical=hash=>({schema:technicalSchema,board:{sha256:hash},corrections:[],methods:[],repairs:[],profiles:[],removed:[]});
const fail=m=>{throw Error(m);};
const text=(v,n=5000)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
const optional=(v,n)=>v===undefined||v===''||text(v,n);
const id=v=>text(v,200);
const list=(v,n)=>Array.isArray(v)&&v.length<=n;
const evidence=v=>list(v,30)&&v.every(s=>text(s));
const states=['inferred','documented','repair-observed','validated'];
const validEvidence=x=>states.includes(x.status)&&evidence(x.evidence)&&(x.status==='inferred'||x.evidence.length>0);
const keys=['corrections','methods','repairs','profiles'];
// Legacy route labels are a compatibility dictionary only. No route is rendered unless it belongs to an imported method.
export const diagnosticRoutes=Object.freeze([
 ['standby','Não liga','START · Standby'],['post-standby','Liga e desliga','START · Pós-standby'],
 ['backlight','Imagem no fundo','Backlight'],['no-image','Liga sem imagem','Imagem'],
 ['charging','Não carrega','Carga'],['dock','Sem imagem na dock','Dock / vídeo externo'],
 ['blue-screen','Tela azul','Tela azul'],['orange-screen','Tela laranja','Tela laranja'],
 ['touch','Touch sem resposta','Touch'],['storage','Falha de armazenamento','Armazenamento'],
 ['other','Outros','Outros']
]);
export function methodsForRoute(methods,route){return methods.filter(m=>m.routes?.includes(route));}
// New lists are authored by the methods themselves. No predefined categories appear.
export function orderedMethods(methods){
 return methods.map((method,index)=>({method,index})).sort((a,b)=>(a.method.order??Number.MAX_SAFE_INTEGER)-(b.method.order??Number.MAX_SAFE_INTEGER)||a.index-b.index).map(x=>x.method);
}
export function diagnosticCatalog(methods){
 const root=[],legacy=new Map();
 const leaf=(method,title=method.title)=>({type:'method',title,method});
 function group(children,title){
  let node=children.find(x=>x.type==='group'&&x.title===title);
  if(!node){node={type:'group',title,children:[]};children.push(node);}
  return node.children;
 }
 for(const method of orderedMethods(methods)){
  if(method.diagnosis!==undefined){
   if(method.diagnosis===false)continue;
   const d=method.diagnosis;let children=root;
   if(d.category)children=group(children,d.category.trim());
   if(d.subcategory)children=group(children,d.subcategory.trim());
   children.push(leaf(method,d.title?.trim()||method.title));continue;
  }
  const routes=method.routes||[];
  if(!routes.length){if(method.kind==='symptom')root.push(leaf(method));continue;}
  for(const route of routes){
   // "Outros" was a catch-all in older imports: expose each actual title instead.
   if(route==='other'){root.push(leaf(method));continue;}
   const label=diagnosticRoutes.find(([id])=>id===route)?.[1];if(!label)continue;
   let node=legacy.get(route);if(!node){node={type:'legacy',title:label,children:[]};legacy.set(route,node);root.push(node);}
   node.children.push(leaf(method));
  }
 }
 return root.map(n=>n.type==='legacy'?(n.children.length===1?leaf(n.children[0].method,n.title):{type:'group',title:n.title,children:n.children}):n);
}
// Move one method globally, preserving all IDs, steps and other data. Version only
// records whose explicit order changes so JSON exports remain incremental.
export function moveDiagnosticMethod(methods,id,delta){
 if(![-1,1].includes(delta))return methods;
 const sorted=orderedMethods(methods),index=sorted.findIndex(m=>m.id===id),to=index+delta;
 if(index<0||to<0||to>=sorted.length)return methods;
 const a=sorted[index],b=sorted[to];
 const unique=value=>Number.isSafeInteger(value)&&sorted.filter(m=>m.order===value).length===1;
 let orders;
 if(unique(a.order)&&unique(b.order)&&a.order!==b.order)orders=new Map([[a.id,b.order],[b.id,a.order]]);
 else{[sorted[index],sorted[to]]=[sorted[to],sorted[index]];orders=new Map(sorted.map((m,i)=>[m.id,(i+1)*10]));}
 return methods.map(m=>!orders.has(m.id)||m.order===orders.get(m.id)?m:{...m,order:orders.get(m.id),version:m.version+1,localEdit:true});
}
// Legacy content remains readable, but only authored short references can become pad overlays.
export function stepDisplay(step,describe=()=>null){
 const short=(s,n)=>typeof s==='string'&&s.length<=n&& !/[\r\n]/.test(s)?s.trim():'';
 return {signal:step.signal||short(step.instruction,54)||describe(step.target)?.signal||'Etapa técnica',
 reference:step.reference||short(step.expected,48)||'Consultar detalhes',
 condition:short(step.condition,70),uncertain:step.status==='inferred'||step.status==='repair-observed'};
}
export function overlayReferences(method,step){
 if(!method||!step||!step.condition)return [];
 const byPad=new Map(),ambiguous=new Set();
 for(const s of method.steps){
  if(s.target?.kind!=='pad'||!s.reference||s.condition!==step.condition||!['documented','validated'].includes(s.status))continue;
  const k=s.target.id,prior=byPad.get(k);
  if(prior&&prior.reference!==s.reference){ambiguous.add(k);continue;}byPad.set(k,s);
 }
 return [...byPad.values()].filter(s=>!ambiguous.has(s.target.id));
}
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
function checkTarget(target,board){
 if(!object(target)||!['component','net','pad'].includes(target.kind)||!id(target.id))fail('Alvo inválido');
 if(!board)return;
 const found=target.kind==='pad'?board.pins.filter(p=>String(p.id)===target.id):target.kind==='component'?board.parts.filter(p=>p.ref===target.id):[...board.nets].filter(([k])=>String(k)===target.id);
 if(found.length!==1)fail('Alvo não existe ou é ambíguo: '+target.id);
}
function versioned(x){if(!object(x)||!id(x.id)||!Number.isSafeInteger(x.version)||x.version<1)fail('ID ou versão inválida');}
function checkMethod(x,board){
 versioned(x);
 if(!text(x.title,200)||!['start','circuit','symptom'].includes(x.kind)||!optional(x.symptom)||!optional(x.partNumber,200)||!optional(x.platform,200)||!optional(x.circuit,200)||!list(x.steps,300)||!x.steps.length)fail('Método inválido');
 if(x.routes!==undefined&&(!list(x.routes,diagnosticRoutes.length)||new Set(x.routes).size!==x.routes.length||!x.routes.every(r=>diagnosticRoutes.some(([id])=>id===r))))fail('Sintoma de acesso inválido');
 if(x.order!==undefined&&(!Number.isSafeInteger(x.order)||x.order<0||x.order>1000000000))fail('Ordem do roteiro inválida (inteiro de 0 a 1000000000)');
 if(x.diagnosis!==undefined){
  const d=x.diagnosis;
  if(d===false){if(x.kind==='symptom')fail('Um roteiro de defeito precisa permanecer visível');}
  else{
   if(!object(d)||!Object.keys(d).every(k=>['title','category','subcategory'].includes(k))||!['title','category','subcategory'].every(k=>optional(d[k],200))||d.subcategory?.trim()&&!d.category?.trim())fail('Organização do diagnóstico inválida (subcategoria exige categoria)');
  }
 }

 const ids=new Set();
 for(const s of x.steps){if(!object(s)||!id(s.id)||ids.has(s.id)||!text(s.instruction)||!optional(s.expected)||!optional(s.condition)||!optional(s.signal,120)||!optional(s.reference,100)||!validEvidence(s))fail('Etapa inválida ou repetida');ids.add(s.id);if(s.target)checkTarget(s.target,board);}
 const positions=new Map(x.steps.map((s,i)=>[s.id,i]));
 for(const [i,s] of x.steps.entries())for(const k of ['onCorrect','onIncorrect'])if(s[k]!==undefined&&s[k]!==''&&s[k]!=='end'&&(!positions.has(s[k])||positions.get(s[k])<=i))fail('Desvio precisa apontar para etapa posterior ou fim');
}
export function validateTechnical(input,hash,board){
 if(!object(input)||input.schema!==technicalSchema||!(/^[a-f0-9]{64}$/.test(hash))||input.board?.sha256!==hash)fail('Registro de outra placa ou formato desconhecido (SHA-256)');
 const out=emptyTechnical(hash);
 for(const k of keys){const seq=input[k]??[];if(!list(seq,1500))fail('Lista inválida: '+k);const seen=new Set();for(const x of seq){versioned(x);if(seen.has(x.id))fail('ID repetido: '+x.id);seen.add(x.id);
  if(k==='corrections'){checkTarget(x.target,board);if(!validEvidence(x)||!['name','number','value','partNumber','function','datasheet'].every(f=>optional(x[f],500))||!['name','number','value','partNumber','function','datasheet'].some(f=>text(x[f],500)))fail('Correção sem dados ou evidência');if(x.number&&x.target.kind!=='pad'||x.name&&x.target.kind==='pad'||x.datasheet&&!/^https?:\/\//i.test(x.datasheet)&&!/^[-\w .]+\.pdf$/i.test(x.datasheet))fail('Correção incompatível com o alvo');}
  if(k==='methods')checkMethod(x,board);
  if(k==='repairs'){if(!text(x.title,200)||!text(x.symptom)||!optional(x.cause)||!optional(x.solution)||!optional(x.before)||!optional(x.after)||!validEvidence(x))fail('Reparo inválido');if(x.target)checkTarget(x.target,board);}
  if(k==='profiles'){if(!text(x.title,200)||!list(x.stages,100)||!x.stages.length)fail('Perfil inválido');for(const s of x.stages){if(!object(s)||!text(s.label,200)||!text(s.condition)||!['stable','momentary'].includes(s.mode)||!['reference','observed'].includes(s.kind)||typeof s.mA!=='number'||!Number.isFinite(s.mA)||s.mA<0||s.mA>1e6||s.seconds!==undefined&&(!Number.isFinite(s.seconds)||s.seconds<0)||!validEvidence(s)||s.kind==='reference'&&!['documented','validated'].includes(s.status))fail('Estágio de consumo inválido');}}
  out[k].push(structuredClone(x));
 }}
 if(!list(input.removed??[],3000))fail("Histórico de remoção inválido");
 for(const r of input.removed??[]){versioned(r);if(!keys.includes(r.section))fail("Tipo de remoção inválido");out.removed.push(structuredClone(r));}
 const targets=new Set();for(const c of out.corrections){const t=c.target.kind+':'+c.target.id;if(targets.has(t))fail('Mais de uma correção para '+t);targets.add(t);}
 // Do not make corrected labels unique by mutating or reassigning pad IDs; ambiguous searches stay ambiguous.
 return out;
}
export function mergeTechnical(current,incoming,hash,board,{replace=false,preserveLocal=false,applyRemovals=false}={}){
 const base=validateTechnical(current,hash,board),next=validateTechnical(incoming,hash,board),conflicts=[],added=[],updated=[],removed=[];
 for(const k of keys)for(const x of next[k]){
  if(base.removed.some(r=>r.section===k&&r.id===x.id&&r.version>=x.version)){conflicts.push(k+': '+(x.title||x.target.id)+' (removido localmente)');continue;}
  const i=base[k].findIndex(a=>a.id===x.id||k==='corrections'&&a.target.kind===x.target.kind&&a.target.id===x.target.id);
  if(i<0){base[k].push(x);added.push(k+': '+(x.title||x.target.id));continue;}
  const old=base[k][i];if(JSON.stringify(old)===JSON.stringify(x))continue;
  if(replace&&(!preserveLocal||!old.localEdit)&&x.id===old.id&&x.version>old.version){base[k][i]=x;updated.push(k+': '+(x.title||x.target.id));}
  else conflicts.push(k+': '+(x.title||x.target.id));
 }
 if(applyRemovals)for(const r of next.removed.filter(x=>x.section==='methods')){
  const existing=base.methods.find(m=>m.id===r.id),prior=base.removed.find(x=>x.section==='methods'&&x.id===r.id);
  if(existing&&(existing.version>r.version||preserveLocal&&existing.localEdit)){conflicts.push('methods: '+existing.title+' (remoção não aplicada)');continue;}
  if(!existing&&prior?.version>=r.version)continue;
  if(existing)base.methods=base.methods.filter(m=>m.id!==r.id);
  base.removed=base.removed.filter(x=>x.section!=='methods'||x.id!==r.id);
  base.removed.push({...r,version:Math.max(r.version,prior?.version||0)});
  removed.push('methods: '+(existing?.title||r.id));
 }
 return {data:validateTechnical(base,hash,board),added,updated,removed,conflicts};
}
// Preview the complete equipment folder before applying any technical changes.
// Invalid files are isolated and no local state is changed during this pass.
export function previewTechnicalBatch(current,records,hash,board,{replace=true}={}){
 let data=current;const added=[],updated=[],removed=[],conflicts=[],valid=[],invalid=[];
 for(const rec of records){
  try{
   const incoming=validateTechnical(rec.data,hash,board);
   const next=mergeTechnical(data,incoming,hash,board,{replace,preserveLocal:true,applyRemovals:replace});
   data=next.data;valid.push(rec);for(const [dest,key] of [[added,'added'],[updated,'updated'],[removed,'removed'],[conflicts,'conflicts']])dest.push(...next[key].map(message=>rec.name+': '+message));
  }catch(e){invalid.push(rec.name+': '+e.message);}
 }
 return {data,added,updated,removed,conflicts,valid,invalid};
}
// Manual import can explicitly recover routing on same-version records that
// were previously imported without routes. Keep every local step and result.
export function missingRouteUpdates(current,incoming,hash,board){
 const base=validateTechnical(current,hash,board),doc=validateTechnical(incoming,hash,board),byId=new Map(doc.methods.map(m=>[m.id,m]));
 return base.methods.flatMap(m=>{const next=byId.get(m.id);return m.diagnosis===undefined&&next?.diagnosis===undefined&&!m.routes?.length&&next?.routes?.length&&next.version===m.version&&next.kind===m.kind?[{id:m.id,title:m.title,routes:[...next.routes]}]:[];});
}
export function restoreMissingRoutes(current,incoming,hash,board){
 const updates=missingRouteUpdates(current,incoming,hash,board),base=validateTechnical(current,hash,board),byId=new Map(updates.map(r=>[r.id,r.routes]));
 base.methods=base.methods.map(m=>byId.has(m.id)?{...m,routes:byId.get(m.id),version:m.version+1}:m);
 return {data:validateTechnical(base,hash,board),updates};
}
export function correctionIndex(data,enabled=true){const result={components:Object.create(null),nets:Object.create(null),pads:Object.create(null),details:new Map()};if(enabled)for(const c of data.corrections){result.details.set(c.target.kind+':'+c.target.id,c);if(c.target.kind==='component'&&c.name)result.components[c.target.id]=c.name;if(c.target.kind==='net'&&c.name)result.nets[c.target.id]=c.name;if(c.target.kind==='pad'&&c.number)result.pads[c.target.id]=c.number;}return result;}
export function nextStep(method,stepId,result){const i=method.steps.findIndex(s=>s.id===stepId);if(i<0)return null;const step=method.steps[i],branch=result==='correct'?step.onCorrect:result==='incorrect'?step.onIncorrect:'';return branch==='end'?null:branch||method.steps[i+1]?.id||null;}
export function compatibleMethods(documents,query){const q=String(query||'').trim().toLowerCase();if(!q)return [];return documents.flatMap(d=>d.methods.filter(m=>[m.partNumber,m.platform,m.circuit].some(v=>v?.toLowerCase()===q)).map(m=>({method:m,hash:d.board.sha256})));}
// Reuse instructions only. All geometry targets and prior branches/results must be reviewed on destination.
export function adaptMethod(method,newId){const {diagnosis,order,localEdit,...copy}=structuredClone(method);return {...copy,id:newId,version:1,routes:[],title:method.title+' (adaptar)',steps:method.steps.map(({target,...s})=>({...s,status:'inferred',evidence:[...s.evidence,'Adaptado de outro equipamento; confirmar localmente.']}))};}

// Snapshot the displayed reference, not just the mutable method ID, for case reports.
export function diagnosticSnapshot(method,describe=()=>null){
 return {title:method.title,steps:method.steps.map(s=>{const d=stepDisplay(s,describe);return {id:s.id,signal:d.signal,reference:d.reference,point:describe(s.target)?.point||s.target?.id||'',condition:s.condition||'',uncertain:d.uncertain};})};
}
export function formatDiagnosticSection(snapshot,results={},includeUnconfirmed=false){
 const lines=[];
 for(const s of Array.isArray(snapshot?.steps)?snapshot.steps:[]){
  const r=results[s.id];if(!r||!['correct','incorrect'].includes(r.result)&&!(includeUnconfirmed&&String(r.value??'').trim()))continue;
  const values=[s.signal,s.point,s.reference?'Esperado: '+(s.uncertain?'? ':'')+s.reference:'',s.condition?'Condição: '+s.condition:'',r.result==='correct'?'CORRETO':r.result==='incorrect'?'INCORRETO':'NÃO CONFERIDO',r.value?'Medido: '+r.value:'',r.notes?'Obs.: '+r.notes:''].filter(Boolean);
  lines.push(values.join(' | '));
 }
 return lines.length?[snapshot.title,...lines].join('\n'):'';
}

// All routes share the same board-scoped case ID. Historical versions that
// were superseded by an identical-step migration are deliberately counted once.
export function diagnosticSessionEntries(activity,caseId,methods=[],describe=()=>null){
 const entries=[];
 for(const [key,a] of Object.entries(activity||{})){
  let ids;try{ids=JSON.parse(key);}catch{continue;}
  if(!Array.isArray(ids)||ids.length!==3||ids[0]!==caseId||!a||a.methodId!==ids[1]||a.version!==ids[2])continue;
  if(Number.isSafeInteger(a.supersededBy)&&Object.hasOwn(activity,JSON.stringify([caseId,a.methodId,a.supersededBy])))continue;
  const m=methods.find(m=>m.id===a.methodId&&m.version===a.version);
  const snapshot=Array.isArray(a.snapshot?.steps)?a.snapshot:(m?diagnosticSnapshot(m,describe):{title:'Sequência '+a.methodId,steps:Object.keys(a.results||{}).map(id=>({id,signal:id}))});
  entries.push({snapshot:m?snapshot:{...snapshot,title:snapshot.title+' (v'+a.version+' · histórico)'},results:a.results||{}});
 }
 return entries;
}
export function diagnosticSessionSections(activity,caseId,methods=[],describe=()=>null){
 return diagnosticSessionEntries(activity,caseId,methods,describe).flatMap(({snapshot,results})=>{
  const report=formatDiagnosticSection(snapshot,results,true);
  return report?[{report,count:snapshot.steps.filter(s=>['correct','incorrect'].includes(results[s.id]?.result)).length}]:[];
 });
}
// A case outcome is a technician's recorded result, never inferred from tests.
export function repairOutcomeLabel(record){
 if(record?.resolution==='resolved')return 'Resolvido';
 if(record?.resolution==='unresolved')return 'Não resolvido';
 return record?.closed?'Encerrado (sem classificação)':'Em análise';
}
export function updateRepairOutcome(record,resolution,outcome){
 if(!record||!['pending','resolved','unresolved'].includes(resolution)||typeof outcome!=='string'||outcome.length>20000)throw Error('Desfecho inválido');
 return {...record,resolution,closed:resolution!=='pending',outcome:outcome.trim()};
}
export function formatDiagnosticSession(activity,caseId,methods,describe,measurements=[],caseRecord,boardName=''){
 const sections=diagnosticSessionSections(activity,caseId,methods,describe);
 const observations=measurements.filter(m=>m.kind!=='reference'&&(m.caseId||'avulso')===caseId);
 if(!sections.length&&!observations.length&&!caseRecord?.outcome&&!caseRecord?.closed)return '';
 const title=[caseRecord?.serviceOrder?'OS '+caseRecord.serviceOrder:caseRecord?.title||'Análise avulsa',boardName].filter(Boolean).join(' — ');
 const lines=[title,...(caseRecord?.serviceOrder&&caseRecord.title?[caseRecord.title]:[]),...sections.flatMap(s=>['',s.report])];
 if(observations.length)lines.push('','Medições registradas:',...observations.map(m=>[m.repairPhase==='after'?'Depois':m.repairPhase==='before'?'Antes':'',[m.ref,m.pin].filter(Boolean).join('.'),m.net,m.type,[m.value,m.unit].filter(v=>v!==undefined&&v!==null&&v!=='').join(' '),m.condition,m.notes?'Obs.: '+m.notes:''].filter(Boolean).join(' | ')));
 if(caseRecord&&(caseRecord.closed||caseRecord.outcome))lines.push('','Desfecho: '+repairOutcomeLabel(caseRecord),...(caseRecord.outcome?[caseRecord.outcome]:[]));
 return lines.join('\n');
}

// Object member order does not change the meaning of JSON.
function canonical(value){
 if(Array.isArray(value))return value.map(canonical);
 if(object(value))return Object.fromEntries(Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>[k,canonical(value[k])]));
 return value;
}
export function sameDiagnosticSteps(before,after){return JSON.stringify(canonical(before.steps))===JSON.stringify(canonical(after.steps));}
// Save snapshots for removed/replaced methods. If only their list metadata changed,
// copy results to the new version without altering the previous record or its keys.
export function migrateDiagnosticActivity(activity,before,after,describe=()=>null){
 const result=structuredClone(activity),previous=new Map(before.map(m=>[m.id,m])),current=new Map(after.map(m=>[m.id,m]));
 let changed=false;
 for(const [key,state] of Object.entries(activity)){
  let ids;try{ids=JSON.parse(key);}catch{continue;}
  if(!Array.isArray(ids)||ids.length!==3||ids[1]!==state.methodId||ids[2]!==state.version)continue;
  const old=previous.get(state.methodId),next=current.get(state.methodId);if(!old||old.version!==state.version)continue;
  if(next&&next.version===old.version)continue;
  if(!result[key].snapshot){result[key].snapshot=diagnosticSnapshot(old,describe);changed=true;}
  if(!next||next.version<=old.version||!sameDiagnosticSteps(old,next))continue;
  const dest=JSON.stringify([ids[0],next.id,next.version]);
  if(Object.hasOwn(result,dest))continue;
  const {supersededBy,...prior}=structuredClone(result[key]);
  result[dest]={...prior,version:next.version,snapshot:diagnosticSnapshot(next,describe)};
  result[key].supersededBy=next.version;changed=true;
 }
 return {activity:result,changed};
}
