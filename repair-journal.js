import {diagnosticSessionEntries,formatDiagnosticSection,repairOutcomeLabel} from './technical-knowledge.js';

// Derived, read-only index. The source of truth remains the existing board-scoped
// case records, activity snapshots and measurements. No independent writable DB.
const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 .replace(/(\d),(?=\d)/g,'$1.').replace(/[_\-–—\s]+/g,' ').trim();
const join=parts=>parts.filter(x=>x!==undefined&&x!==null&&x!=='').join(' ');
// Require a real numeric observation, not a nominal reference in a signal name.
// Unit matching is explicit: do not infer a missing unit from the reference.
const numericPattern=()=> /(?<![\p{L}\p{N}_.])([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*(megohms?|milliohms?|kohms?|ohms?|[mMkK]?Ω|[mM][hH][zZ]|[kK][hH][zZ]|[hH][zZ]|[mM][vV]|[uUµμ][vV]|[vV]|[mM][aA]|[uUµμ][aA]|[aA])(?=$|[\s,;:|)/])/gu;
const unitKey=u=>/Ω$/.test(u)?u.replace(/^k/i,'k'):u.toLowerCase().replace(/[µμ]/g,'u');
function readings(s){return [...String(s??'').matchAll(numericPattern())].map(m=>({value:Number(m[1].replace(',','.')),unit:unitKey(m[2])}));}
function parseQuery(q){const numbers=readings(q);const words=String(q??'').replace(numericPattern(),' ').trim().split(/\s+/).filter(Boolean).map(fold).filter(Boolean);return {numbers,words};}
const includes=(text,words)=>words.every(w=>w.includes(' ')?(' '+text+' ').includes(' '+w+' '):text.includes(w));
const verdict=r=>r==='correct'?'Correto':r==='incorrect'?'Incorreto':'Não conferido';

export function buildRepairJournal({hash,name='',cases=[],activity={},methods=[],measurements=[],describe=()=>null,includeAvulso=false}){
 const grouped=new Map(),observations=new Map();
 for(const [key,value] of Object.entries(activity||{})){
  let ids;try{ids=JSON.parse(key);}catch{continue;}if(!Array.isArray(ids)||ids.length!==3||typeof ids[0]!=='string')continue;
  if(!grouped.has(ids[0]))grouped.set(ids[0],{});grouped.get(ids[0])[key]=value;
 }
 for(const m of measurements||[]){
  if(!m||m.kind==='reference')continue;const id=m.caseId||'avulso';
  if(!observations.has(id))observations.set(id,[]);observations.get(id).push(m);
 }
 const records=Array.isArray(cases)?cases.filter(c=>c&&typeof c.id==='string'&&c.id!=='avulso'):[];
 if(includeAvulso||grouped.has('avulso')||observations.has('avulso'))records.push({id:'avulso',title:'Análise avulsa'});
 const indexed=[];
 for(const c of records){
  const sections=diagnosticSessionEntries(grouped.get(c.id)||{},c.id,methods,describe);const rows=[];let confirmed=0;
  for(const {snapshot,results} of sections)for(const s of snapshot.steps){
   const r=results[s.id];if(!r||!['correct','incorrect'].includes(r.result)&&!String(r.value??'').trim()&&!String(r.notes??'').trim())continue;
   if(['correct','incorrect'].includes(r.result))confirmed++;
   rows.push({signal:String(s.signal||s.id),point:s.point||'',route:snapshot.title,condition:s.condition||'',expected:s.reference||'',uncertain:!!s.uncertain,measured:String(r.value??''),notes:String(r.notes??''),verdict:verdict(r.result)});
  }
  for(const m of observations.get(c.id)||[]){
   rows.push({signal:m.net||m.ref||m.pointId||'Medição',point:[m.ref,m.pin].filter(v=>v!==undefined&&v!==null&&v!=='').join('.'),route:'Medições registradas',condition:join([m.condition,m.repairPhase==='after'?'Pós-reparo':m.repairPhase==='before'?'Antes do reparo':'']),expected:'',measured:join([m.value,m.unit]),notes:m.notes||'',verdict:'Registrado',type:m.type||''});
  }
  const label=c.serviceOrder?'OS '+c.serviceOrder:c.title,status=c.id==='avulso'?'Análise avulsa':repairOutcomeLabel(c);
  const meta=fold(join([label,c.title,c.symptom,c.model,c.errorCode,c.cause,c.correction,c.result,c.outcome,status,name,hash]));
  const searchableRows=rows.map(row=>({...row,text:fold(join([row.signal,row.point,row.route,row.condition,row.notes,row.verdict,row.type,row.measured])),identity:fold(join([row.signal,row.point,row.route,row.type])),numbers:readings(row.measured)}));
  indexed.push({hash,name,case:c,label,status,meta,rows:searchableRows,confirmed,observed:(observations.get(c.id)||[]).length,sections,created:c.created||''});
 }
 return indexed;
}
export function searchRepairJournal(index,query){
 const {words,numbers}=parseQuery(query);
 return index.flatMap(entry=>{
  const matches=entry.rows.filter(r=>{
   if(numbers.length)return includes(r.identity,words)&&numbers.every(n=>r.numbers.some(v=>v.value===n.value&&v.unit===n.unit));
   return words.length>0&&includes(r.text+' '+entry.meta,words);
  });
  // A numeric query can only be satisfied by a measured row, not by a different
  // signal, a nominal value or the prose of the conclusion.
  if(numbers.length?!matches.length:!includes(entry.meta,words)&&!matches.length)return [];
  return [{entry,matches}];
 }).sort((a,b)=>String(b.entry.created).localeCompare(String(a.entry.created))||a.entry.label.localeCompare(b.entry.label));
}
export function journalReadingText(row){
 return [row.signal,row.point,row.expected?'Esperado: '+(row.uncertain?'? ':'')+row.expected:'',row.measured?'Medido: '+row.measured:'',row.verdict,row.condition,row.notes?'Obs.: '+row.notes:''].filter(Boolean).join(' | ');
}
export function journalCaseText(entry){
 const c=entry.case,lines=[entry.label+' — '+(entry.name||entry.hash.slice(0,12)),entry.status,c.serviceOrder?c.title:'',c.model?'Modelo: '+c.model:'',c.symptom?'Sintoma: '+c.symptom:'',c.errorCode?'Código de erro: '+c.errorCode:'',c.created?'Data: '+c.created.slice(0,10):''].filter(Boolean);
 for(const {snapshot,results} of entry.sections){
  const report=formatDiagnosticSection(snapshot,results,true);if(report)lines.push('',report);
  for(const s of snapshot.steps){const r=results[s.id];if(r&&!['correct','incorrect'].includes(r.result)&&!String(r.value??'').trim()&&String(r.notes??'').trim())lines.push(s.signal+' | Não conferido | Obs.: '+r.notes);}
 }
 const manual=entry.rows.filter(r=>r.route==='Medições registradas'&&r.verdict==='Registrado');if(manual.length)lines.push('','Medições registradas:',...manual.map(journalReadingText));
 for(const [label,value] of [['Causa',c.cause],['Correção',c.correction],['Resultado dos testes',c.result],['Resumo do caso / solução',c.outcome]])if(value)lines.push('',label+': '+value);
 return lines.join('\n');
}
