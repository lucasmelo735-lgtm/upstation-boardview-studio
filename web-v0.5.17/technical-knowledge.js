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
// Routing is authored, not inferred from a symptom or a component's name.
export const diagnosticRoutes=Object.freeze([
 ['standby','Não liga','START · Standby'],['post-standby','Liga e desliga','START · Pós-standby'],
 ['backlight','Imagem no fundo','Backlight'],['no-image','Liga sem imagem','Imagem'],
 ['charging','Não carrega','Carga'],['dock','Sem imagem na dock','Dock / vídeo externo'],
 ['blue-screen','Tela azul','Tela azul'],['orange-screen','Tela laranja','Tela laranja'],
 ['touch','Touch sem resposta','Touch'],['storage','Falha de armazenamento','Armazenamento'],
 ['other','Outros','Outros']
]);
export function methodsForRoute(methods,route){return methods.filter(m=>m.routes?.includes(route));}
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
export function mergeTechnical(current,incoming,hash,board,{replace=false}={}){
 const base=validateTechnical(current,hash,board),next=validateTechnical(incoming,hash,board),conflicts=[],added=[],updated=[];
 for(const k of keys)for(const x of next[k]){
  if(base.removed.some(r=>r.section===k&&r.id===x.id&&r.version>=x.version)){conflicts.push(k+': '+(x.title||x.target.id)+' (removido localmente)');continue;}
  const i=base[k].findIndex(a=>a.id===x.id||k==='corrections'&&a.target.kind===x.target.kind&&a.target.id===x.target.id);
  if(i<0){base[k].push(x);added.push(k+': '+(x.title||x.target.id));continue;}
  const old=base[k][i];if(JSON.stringify(old)===JSON.stringify(x))continue;
  if(replace&&x.id===old.id&&x.version>old.version){base[k][i]=x;updated.push(k+': '+(x.title||x.target.id));}
  else conflicts.push(k+': '+(x.title||x.target.id));
 }
 return {data:validateTechnical(base,hash,board),added,updated,conflicts};
}
// Manual import can explicitly recover routing on same-version records that
// were previously imported without routes. Keep every local step and result.
export function missingRouteUpdates(current,incoming,hash,board){
 const base=validateTechnical(current,hash,board),doc=validateTechnical(incoming,hash,board),byId=new Map(doc.methods.map(m=>[m.id,m]));
 return base.methods.flatMap(m=>{const next=byId.get(m.id);return !m.routes?.length&&next?.routes?.length&&next.version===m.version&&next.kind===m.kind?[{id:m.id,title:m.title,routes:[...next.routes]}]:[];});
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
export function adaptMethod(method,newId){return {...structuredClone(method),id:newId,version:1,routes:[],title:method.title+' (adaptar)',steps:method.steps.map(({target,...s})=>({...s,status:'inferred',evidence:[...s.evidence,'Adaptado de outro equipamento; confirmar localmente.']}))};}
