import {measurementTypes} from './pad-measurements.js';
import {emptyTechnical,validateTechnical,mergeTechnical,nextStep,compatibleMethods,adaptMethod,diagnosticCatalog,orderedMethods,moveDiagnosticMethod,stepDisplay,diagnosticSnapshot} from './technical-knowledge.js';
const uid=()=>crypto.randomUUID(), clone=structuredClone;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
const field=(parent,label,value='',type='text')=>{const l=el('label',label),f=el(type==='textarea'?'textarea':'input');if(type!=='textarea')f.type=type;f.value=value??'';f.setAttribute('aria-label',label);l.append(f);parent.append(l);return f;};
const choice=(parent,label,options,value)=>{const l=el('label',label),s=el('select');s.setAttribute('aria-label',label);for(const [v,t] of options)s.add(new Option(t,v));s.value=value||options[0][0];l.append(s);parent.append(l);return s;};
const stateOptions=[['inferred','Hipótese / a conferir'],['documented','Documentado'],['repair-observed','Observado em reparo'],['validated','Validado em placa funcional']];
function evidenceFields(parent,item){const state=choice(parent,'Evidência',stateOptions,item.status),source=field(parent,'Fonte (separe com ;)',(item.evidence||[]).join('; '));return ()=>({status:state.value,evidence:source.value.split(';').map(s=>s.trim()).filter(Boolean)});}
function dialog(title,build){const d=el('dialog');d.className='technical-dialog';d.setAttribute('aria-label',title);const f=el('form');f.onsubmit=e=>e.preventDefault();f.append(el('h2',title));const error=el('p');error.setAttribute('role','alert');const close=()=>d.close();const save=build(f,close);f.append(error,button('Cancelar',close),button('Salvar',()=>{try{save();close();}catch(e){error.textContent=e.message;}}));d.append(f);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();}
function targetFields(parent,ctx,target){const kind=choice(parent,'Ponto na placa',[['','Sem ponto'],['pad','Pad (ID original ou componente.pino)'],['component','Componente (referência original)'],['net','NET (ID ou nome original)']],target?.kind||'');kind.value=target?.kind||'';const value=field(parent,'Identificador original',target?.id||'');parent.append(button('Usar seleção atual',()=>{const t=ctx.target();if(t){kind.value=t.kind;value.value=t.id;}}));return ()=>kind.value?ctx.resolve(kind.value,value.value.trim()):undefined;}
function download(data,name){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
function read(ctx){return ctx.get();}
function commit(ctx,section,item,previous){const data=clone(read(ctx));if(previous){const i=data[section].findIndex(x=>x.id===previous.id&&x.version===previous.version);if(i<0)throw Error('Registro alterado; reabra a edição');data[section][i]={...item,localEdit:true};}else data[section].push({...item,localEdit:true});ctx.save(data);}
function editCorrection(ctx){const target=ctx.target();if(!target)throw Error('Selecione um componente, pad ou NET.');const previous=ctx.get().corrections.find(x=>x.target.kind===target.kind&&x.target.id===target.id);const x=previous||{id:uid(),version:0,target};dialog('Correção de '+target.id,f=>{f.append(el('p','Apenas apresentação e informação técnica; conexões e coordenadas originais permanecem intactas.'));const fields={};for(const [k,label] of [['name','Nome corrigido'],['number','Número do pad'],['partNumber','Código do componente'],['value','Valor nominal'],['function','Função'],['datasheet','Datasheet (URL ou nome de PDF local)']]){if(k==='number'&&target.kind!=='pad'||k==='name'&&target.kind==='pad')continue;fields[k]=field(f,label,x[k]);}const ev=evidenceFields(f,x);if(previous)f.append(button('Remover correção',()=>{if(confirm('Remover apenas esta correção?')){const d=clone(ctx.get());d.corrections=d.corrections.filter(c=>c.id!==x.id);d.removed.push({section:'corrections',id:x.id,version:x.version});ctx.save(d);f.closest('dialog').close();}}));return ()=>commit(ctx,'corrections',{...x,...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value.trim()])),...ev(),version:x.version+1},previous);});}
function editMethod(ctx,initial={},previous){dialog(previous?'Editar método':'Novo método',f=>{
 const title=field(f,'Nome do diagnóstico',initial.title),kind=choice(f,'Tipo',[['symptom','Defeito / sintoma'],['circuit','Circuito'],['start','Sequência de start']],initial.kind),symptom=field(f,'Sintoma (opcional)',initial.symptom),partNumber=field(f,'Código exato do CI (opcional)',initial.partNumber),platform=field(f,'Plataforma (opcional)',initial.platform),circuit=field(f,'Identificador do circuito (opcional)',initial.circuit);
 const order=field(f,'Ordem de exibição (opcional)',initial.order,'number');order.min='0';order.max='1000000000';order.step='1';
 const layout=el('fieldset');layout.append(el('legend','Organização na aba Defeito'));
 const show=el('input');show.type='checkbox';show.checked=initial.kind==='symptom'||(initial.diagnosis!==undefined?initial.diagnosis!==false:!!initial.routes?.length);
 const showLabel=el('label','Mostrar em Defeito');showLabel.className='route-check';showLabel.prepend(show);layout.append(showLabel);
 const keep=el('input');keep.type='checkbox';keep.checked=initial.diagnosis===undefined&&!!initial.routes?.length;
 const keepLabel=el('label','Manter vínculos de acesso do JSON anterior');keepLabel.className='route-check';keepLabel.prepend(keep);keepLabel.hidden=!initial.routes?.length;layout.append(keepLabel);
 const custom=el('div');const d=typeof initial.diagnosis==='object'?initial.diagnosis:{};
 const label=field(custom,'Nome na aba Defeito (opcional)',d.title),category=field(custom,'Categoria (opcional)',d.category),subcategory=field(custom,'Subcategoria (opcional)',d.subcategory);
 layout.append(custom);f.append(layout);
 const updateLayout=()=>{if(kind.value==='symptom')show.checked=true;show.disabled=kind.value==='symptom';keepLabel.hidden=!initial.routes?.length||!show.checked;custom.hidden=!show.checked||keep.checked;};
 kind.addEventListener('change',updateLayout);show.addEventListener('change',updateLayout);keep.addEventListener('change',updateLayout);updateLayout();
 const rows=[],container=el('div');f.append(container);
 function add(s={}){const row=el('fieldset');const heading=el('legend','Etapa');row.append(heading);const signal=field(row,'Linha / sinal',s.signal),reference=field(row,'Referência curta',s.reference),measurementType=choice(row,'Tipo de referência',[['','Automático pela unidade'],...measurementTypes.map(t=>[t,t])],s.measurementType),instruction=field(row,'Detalhe técnico (opcional)',s.instruction,'textarea'),condition=field(row,'Condição',s.condition),expected=field(row,'Resultado detalhado (opcional)',s.expected),target=targetFields(row,ctx,s.target),ev=evidenceFields(row,s),yes=field(row,'Se correto: número da etapa seguinte ou fim',s.onCorrect==='end'?'fim':initial.steps?.findIndex(a=>a.id===s.onCorrect)>=0?initial.steps.findIndex(a=>a.id===s.onCorrect)+1:''),no=field(row,'Se incorreto: número da etapa seguinte ou fim',s.onIncorrect==='end'?'fim':initial.steps?.findIndex(a=>a.id===s.onIncorrect)>=0?initial.steps.findIndex(a=>a.id===s.onIncorrect)+1:'');const r={row,heading,id:s.id||uid(),original:s,signal,reference,measurementType,instruction,condition,expected,target,ev,yes,no,initialYes:yes.value,initialNo:no.value};rows.push(r);row.append(button('Subir',()=>{const i=rows.indexOf(r);if(i>0){[rows[i-1],rows[i]]=[rows[i],rows[i-1]];container.insertBefore(row,rows[i].row);number();}}),button('Remover etapa',()=>{rows.splice(rows.indexOf(r),1);row.remove();number();}));container.append(row);number();}
 function number(){rows.forEach((r,i)=>r.heading.textContent='Etapa '+(i+1));}
 for(const s of initial.steps||[{}])add(s);f.append(button('Adicionar etapa',()=>add()));
 function branch(r,key,initialKey,fieldKey){const v=r[key].value.trim().toLowerCase();if(!v)return undefined;if(v==='fim')return 'end';
  if(v===r[initialKey]&&r.original[fieldKey]){if(!rows.some(x=>x.id===r.original[fieldKey]))throw Error('A etapa de desvio foi removida; ajuste o destino');return r.original[fieldKey];}
  const dest=rows[Number(v)-1];if(!dest||!/^\d+$/.test(v))throw Error('Número de etapa inválido');return dest.id;
 }
 return ()=>{
  const item={...initial,id:initial.id||uid(),version:(previous?.version||0)+1,title:title.value.trim(),kind:kind.value};
  for(const [k,v] of Object.entries({symptom,partNumber,platform,circuit})){const value=v.value.trim();if(value||Object.hasOwn(initial,k))item[k]=value;}
  if(order.validity.badInput||!order.validity.valid)throw Error('Ordem de exibição inválida');if(order.value.trim()==='')delete item.order;else item.order=Number(order.value);
  if(!show.checked)item.diagnosis=false;
  else if(keep.checked&&initial.routes?.length)delete item.diagnosis;
  else item.diagnosis=Object.fromEntries([['title',label.value.trim()],['category',category.value.trim()],['subcategory',subcategory.value.trim()]].filter(([,v])=>v));
  item.steps=rows.map(r=>{
   const step={...r.original,id:r.id,instruction:r.instruction.value.trim()||r.signal.value.trim(),...r.ev()};
   for(const [k,v] of Object.entries({signal:r.signal,reference:r.reference,condition:r.condition,expected:r.expected})){const value=v.value.trim();if(value||Object.hasOwn(r.original,k))step[k]=value;}
   const type=r.measurementType.value;if(type)step.measurementType=type;else delete step.measurementType;
   const target=r.target();if(target)step.target=target;else delete step.target;
   for(const [key,initialKey,fieldKey] of [['yes','initialYes','onCorrect'],['no','initialNo','onIncorrect']]){const result=branch(r,key,initialKey,fieldKey);if(result!==undefined)step[fieldKey]=result;else delete step[fieldKey];}
   return step;
  });
  commit(ctx,'methods',item,previous);
 };

 });}
function editRepair(ctx,initial={},previous){dialog(previous?'Editar conhecimento de reparo':'Registrar reparo',f=>{const inputs={};for(const [k,l] of [['title','Título'],['symptom','Sintoma'],['cause','Causa'],['solution','Solução'],['before','Antes'],['after','Depois']])inputs[k]=field(f,l,initial[k],k==='title'?'text':'textarea');const target=targetFields(f,ctx,initial.target),ev=evidenceFields(f,initial);return ()=>commit(ctx,'repairs',{id:initial.id||uid(),version:(previous?.version||0)+1,...Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()])),target:target(),...ev()},previous);});}
function editProfile(ctx,initial={},previous){dialog('Perfil de consumo manual',f=>{const title=field(f,'Nome do perfil',initial.title),rows=[],container=el('div');f.append(container);function add(s={}){const row=el('fieldset');const label=field(row,'Momento / estágio',s.label),condition=field(row,'Condição',s.condition),mA=field(row,'Consumo aproximado (mA)',s.mA,'number'),seconds=field(row,'Duração aproximada (s; opcional)',s.seconds,'number'),mode=choice(row,'Leitura',[['stable','Estabilizado'],['momentary','Momentâneo']],s.mode),kind=choice(row,'Tipo',[['observed','Observado'],['reference','Referência']],s.kind),ev=evidenceFields(row,s);mA.step=seconds.step='any';const r={row,label,condition,mA,seconds,mode,kind,ev};rows.push(r);row.append(button('Remover estágio',()=>{rows.splice(rows.indexOf(r),1);row.remove();}));container.append(row);}for(const s of initial.stages||[{}])add(s);f.append(button('Adicionar estágio',()=>add()));return ()=>commit(ctx,'profiles',{id:initial.id||uid(),version:(previous?.version||0)+1,title:title.value.trim(),stages:rows.map(r=>({label:r.label.value.trim(),condition:r.condition.value.trim(),mA:r.mA.value===''?NaN:Number(r.mA.value),seconds:r.seconds.value===''?undefined:Number(r.seconds.value),mode:r.mode.value,kind:r.kind.value,...r.ev()}))},previous);});}
function remove(ctx,key,x){if(!confirm('Excluir "'+(x.title||x.id)+'" do conhecimento local?'))return;const d=clone(ctx.get());d[key]=d[key].filter(v=>v.id!==x.id);d.removed.push({section:key,id:x.id,version:x.version});ctx.save(d);}
// A single compact active method. Values remain immutable; only the separate case
// activity record is updated. The list never blocks a technician from jumping steps.
function activityPanel(container,ctx,method,back){
 const key=JSON.stringify([ctx.caseId()||'avulso',method.id,method.version]);
 const state=ctx.activity()[key]||{methodId:method.id,version:method.version,step:method.steps[0].id,results:{}};
 state.snapshot ||= diagnosticSnapshot(method,ctx.describe);
 if(!method.steps.some(s=>s.id===state.step))state.step=method.steps[0].id;
 const save=()=>{const all=ctx.activity();all[key]=state;ctx.saveActivity(all);};
 const h=el('div');h.className='technical-activity';container.append(h);
 const select=(id,record=true)=>{const step=method.steps.find(s=>s.id===id);if(!step)return;state.step=id;if(record)save();render();ctx.showStep(method,step);};
 function render(){
  h.replaceChildren();const step=method.steps.find(s=>s.id===state.step);if(!step)return;
  const i=method.steps.indexOf(step),display=stepDisplay(step,ctx.describe);
  const top=el('div');top.className='diagnostic-heading';const backButton=button('‹',back);backButton.setAttribute('aria-label','Voltar aos diagnósticos');
  top.append(backButton,el('strong',method.title),el('small',(i+1)+' / '+method.steps.length));
  const controls=el('div');controls.className='diagnostic-nav';const prev=button('‹',()=>select(method.steps[i-1]?.id)),next=button('›',()=>select(method.steps[i+1]?.id));prev.setAttribute('aria-label','Etapa anterior');next.setAttribute('aria-label','Próxima etapa');prev.title='Etapa anterior';next.title='Próxima etapa';prev.disabled=i===0;next.disabled=i===method.steps.length-1;controls.append(prev,next);top.append(controls);h.append(top);
  const list=el('div');list.className='diagnostic-steps';list.setAttribute('aria-label','Etapas da sequência');let activeRow;
  for(const s of method.steps){
   const d=stepDisplay(s,ctx.describe),r=state.results[s.id],b=button('',()=>select(s.id));b.className='diagnostic-step';b.setAttribute('aria-current',s.id===step.id?'step':'false');b.dataset.result=r?.result||'';if(d.uncertain)b.dataset.uncertain='true';
   const st=el('span',r?.result==='correct'?'✓':r?.result==='incorrect'?'✗':r?.result==='skipped'?'–':'○');st.className='diagnostic-result';b.append(st,el('span',d.signal),el('span',d.uncertain?'? '+d.reference:d.reference));b.title=d.signal+' · '+d.reference;
   const row=el('div');row.className='diagnostic-row';row.append(b);list.append(row);
   if(s.id!==step.id)continue;
   activeRow=row;row.classList.add('diagnostic-row-active');
   const current=el('div');current.className='diagnostic-current';
   const description=ctx.describe(step.target);if(description?.point)current.append(el('small',description.point));
   if(display.condition)current.append(el('small',display.condition));
   if(display.uncertain)current.append(el('small','A conferir'));
   if(!step.target)current.append(el('small','Ponto não cadastrado'));
   const details=el('details');details.className='diagnostic-source';details.append(el('summary','Valor medido / observação'));
   const value=field(details,'Valor medido',r?.value||''),notes=field(details,'Observação',r?.notes||'','textarea');
   const storeFields=()=>{const prior=state.results[step.id]||{};state.results[step.id]={...prior,result:prior.result||'skipped',value:value.value.trim(),notes:notes.value.trim()};save();};
   value.onchange=notes.onchange=()=>{try{storeFields();}catch(e){ctx.status(e.message);}};
   if(r?.value||r?.notes)details.open=true;
   const marks=el('div');marks.className='diagnostic-marks';
   for(const [result,label] of [['correct','✓ Correto'],['incorrect','✗ Incorreto']]){
    const mark=button(label,()=>{try{state.results[step.id]={...(state.results[step.id]||{}),result,value:value.value.trim(),notes:notes.value.trim()};save();const next=result==='correct'?nextStep(method,step.id,result):null;if(next)select(next);else{render();if(result==='incorrect')h.querySelector('.diagnostic-row-active .diagnostic-source').open=true;}}catch(e){ctx.status(e.message);}});mark.dataset.result=result;mark.setAttribute('aria-pressed',String(r?.result===result));marks.append(mark);
   }current.append(marks,details);
   const source=el('details');source.className='diagnostic-source';source.append(el('summary','Detalhes / fonte'));for(const v of [step.instruction,step.condition,step.expected,stateOptions.find(([v])=>v===step.status)?.[1],...step.evidence])if(v)source.append(el('small',v));if(step.target&&ctx.showSchematic)source.append(button('Localizar no PDF vinculado',()=>ctx.showSchematic(step.target)));current.append(source);
   row.append(current);
  }
  h.append(list);
  if(activeRow)requestAnimationFrame(()=>{if(activeRow.isConnected&&!h.closest('[hidden]'))activeRow.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});});
 }
 select(state.step,false);
}
export function mountTechnical(panel,repairs,management,ctx){
 const manageOpen=management.querySelector('[data-method-manage]')?.open;panel.replaceChildren();repairs.replaceChildren();management.replaceChildren();if(!ctx)return;
 const data=ctx.get(),safe=fn=>()=>{try{fn();}catch(e){ctx.status(e.message);}};
 const home=el('div');home.className='diagnostic-home';const active=el('div');panel.append(home,active);
 const caseButton=button(ctx.caseLabel?.()||'Sessão / OS',()=>ctx.openCases?.());caseButton.className='diagnostic-case';caseButton.title='Abrir ou criar sessão de diagnóstico por OS';const sessionBar=el('div');sessionBar.className='diagnostic-session-bar';const copySession=button('Copiar sessão',async()=>{try{const report=ctx.sessionReport?.();if(!report){ctx.status('Nenhum teste conferido nesta sessão.');return;}await navigator.clipboard.writeText(report);ctx.status('Sessão copiada');}catch(e){ctx.status('Não foi possível copiar: '+e.message);}});copySession.title='Copiar todos os testes realizados nesta sessão';sessionBar.append(caseButton,copySession);panel.prepend(sessionBar);
 function close(){active.replaceChildren();home.hidden=false;ctx.clearStep();render();}
 function openMethod(m){home.hidden=true;active.replaceChildren();activityPanel(active,ctx,m,close);}

 const nav=el('div');nav.className='diagnostic-tabs';const content=el('div');home.append(nav,content);
 let mode='symptoms';const render=()=>{content.replaceChildren();nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  if(mode==='symptoms'){
   const entries=diagnosticCatalog(data.methods);const symptoms=el('div');symptoms.className='diagnostic-symptoms';
   function renderEntries(nodes,parent){for(const node of nodes){
    if(node.type==='method'){const b=button(node.title,()=>openMethod(node.method));b.className='diagnostic-method';b.dataset.methodId=node.method.id;parent.append(b);}
    else{const group=el('details');group.className='diagnostic-group';const label=el('summary',node.title),children=el('div');children.className='diagnostic-group-children';renderEntries(node.children,children);group.append(label,children);parent.append(group);}
   }}
   if(!data.methods.length)content.append(el('small','Nenhum diagnóstico cadastrado nesta placa.'));
   if(entries.length){renderEntries(entries,symptoms);content.append(symptoms);}
   return;
  }
  const input=el('input');input.placeholder=mode==='start'?'Buscar sequência':'Buscar CI ou circuito';input.setAttribute('aria-label','Buscar diagnóstico');content.append(input);const listing=el('div');content.append(listing);const update=()=>{listing.replaceChildren();const q=input.value.trim().toLowerCase(),matches=orderedMethods(data.methods).filter(m=>(mode==='start'?m.kind==='start':m.kind==='circuit')&&[m.title,m.partNumber,m.circuit,m.symptom].some(v=>String(v||'').toLowerCase().includes(q)));if(!matches.length)listing.append(el('small','Nenhum roteiro cadastrado.'));for(const m of matches){const b=button(m.title,()=>openMethod(m));b.className='diagnostic-method';listing.append(b);}};input.oninput=update;update();
 };
 for(const [id,label] of [['symptoms','Defeitos'],['start','START'],['circuits','Circuitos']]){const b=button(label,()=>{mode=id;render();});b.dataset.mode=id;nav.append(b);}render();
 // Administration is deliberately outside the bench panel.
 const original=el('input');original.type='checkbox';original.checked=ctx.corrected();const l=el('label','Exibir nomes e pads corrigidos');l.className='route-check';l.prepend(original);management.append(l);original.onchange=()=>ctx.toggle(original.checked);
 management.append(button('Exportar conhecimento',()=>download(ctx.get(),'Conhecimento_Tecnico.json')));
 if(!ctx.locked()){
  management.append(button('+ Novo método',safe(()=>editMethod(ctx))),button('Corrigir seleção',safe(()=>editCorrection(ctx))),button('Restaurar última alteração',safe(()=>ctx.restore())));
  const list=el('details');list.dataset.methodManage='true';list.open=!!manageOpen;list.append(el('summary','Gerenciar roteiros'));const sorted=orderedMethods(data.methods);
  for(const [i,m] of sorted.entries()){
   const row=el('div');row.className='technical-manage-row';row.dataset.methodId=m.id;
   const move=(delta)=>{const d=clone(ctx.get());d.methods=moveDiagnosticMethod(d.methods,m.id,delta);ctx.save(d);};
   const up=button('↑',safe(()=>move(-1))),down=button('↓',safe(()=>move(1)));up.title='Subir roteiro';down.title='Descer roteiro';up.setAttribute('aria-label','Subir roteiro '+m.title);down.setAttribute('aria-label','Descer roteiro '+m.title);up.disabled=i===0;down.disabled=i===sorted.length-1;
   row.append(el('strong',m.title),up,down,button('Editar',safe(()=>editMethod(ctx,m,m))),button('Duplicar',safe(()=>editMethod(ctx,{...clone(m),id:uid(),version:1,title:m.title+' (cópia)'}))),button('Excluir',safe(()=>remove(ctx,'methods',m))));list.append(row);
  }management.append(list);
  const shared=field(management,'Consultar outro equipamento por código exato'),results=el('div');management.append(button('Consultar',safe(()=>{results.replaceChildren();for(const {method,hash} of compatibleMethods(ctx.shared(),shared.value).filter(x=>x.hash!==ctx.hash)){results.append(el('small',method.title),button('Adaptar manualmente',()=>editMethod(ctx,adaptMethod(method,uid()))));}})),results);
 }
 if(!ctx.locked())repairs.append(button('+ Registrar reparo',()=>editRepair(ctx,ctx.repairDraft())),button('+ Perfil de consumo',()=>editProfile(ctx)));
 for(const [key,items,editor] of [['repairs',data.repairs,editRepair],['profiles',data.profiles,editProfile]])for(const x of items){const d=el('details');d.append(el('summary',x.title));if(!ctx.locked())d.append(button('Editar',()=>editor(ctx,x,x)),button('Excluir',safe(()=>remove(ctx,key,x))));if(key==='repairs'){for(const [label,v] of [['Sintoma',x.symptom],['Causa',x.cause],['Solução',x.solution],['Antes',x.before],['Depois',x.after]])if(v)d.append(el('small',label+': '+v));if(x.target)d.append(button('Localizar na placa',()=>ctx.focus(x.target)));}else for(const s of x.stages)d.append(el('small',s.label+' · ~'+s.mA+' mA · '+s.condition));repairs.append(d);}
}
