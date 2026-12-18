// Pure proposal logic: no filesystem writes, no identity auto-confirmation.
import { identityHints } from '../desktop/import-identity.mjs';
import { consoleModelManufacturer,plateIdentity } from './plate-identity.mjs';
const normalized=s=>String(s||'').toUpperCase().replace(/[-_ ]/g,'');
const knownCode=code=>{
 if(/^EDM\d{3}$/.test(code))return {category:'Videogame',manufacturer:'Sony',family:'PlayStation 5',boardCode:'EDM-'+code.slice(-3)};
 if(/^(HEG|HAC|HDH)CPU\d{2}$/.test(code))return {category:'Videogame',manufacturer:'Nintendo',family:'Switch',boardCode:code.slice(0,3)+'-CPU-'+code.slice(-2)};
 return null; // other families need explicit identification, not guesswork
};
export function bulkReviewProposal(code,rows,{total=rows.length,textFor=()=>'',refsFor=()=>[],hasConflictingHash=()=>false}={}){
 const key=normalized(code),docs=rows.map(({id,sha256,name,path,kind,size,revision,identityStatus,indexed})=>({id,sha256,name,path,kind,size,revision,identityStatus,indexed}));
 const result={code:key,documents:docs,total,status:'review',reasons:[],identity:null,requiresConfirmation:true,matchingReferences:[]};
 const note=v=>result.reasons.push(v);
 if(total>rows.length||rows.length>50){note('Mais de 50 documentos; revisar variantes separadamente.');return result;}
 const identity=knownCode(key);
 if(!identity)note('Fabricante ou família necessita identificação manual.');
 const hashes={boardview:new Set(),schematic:new Set()},revisionSet=new Set();
 let pdfEvidence=false,conflict=false,incomplete=false;
 const textTokens=new Set();
 for(const row of rows){
  if(!hashes[row.kind]){conflict=true;continue;}
  hashes[row.kind].add(row.sha256);
  if(hasConflictingHash(row,key)){conflict=true;note('Mesmo SHA-256 associado a outro código no catálogo; revisão obrigatória.');}
  if(row.identityStatus==='confirmed'){incomplete=true;note('Já existe documento identificado; revisar consolidação manual.');}
  if(!row.indexed||row.change==='unavailable'||row.indexError)incomplete=true;
  const text=row.kind==='schematic'?textFor(row.id):'';
  const hints=identityHints({name:row.name,text});
  const pathHints=identityHints({name:row.path.split(/[\\/]/).slice(-2).join(' ')});
  // Paths and names are only hints; contradictory data must not be merged.
  if([...hints.codes,...pathHints.codes].some(c=>c.code!==key))conflict=true;
  if(identity?.manufacturer==='Sony'&&[...hints.models,...pathHints.models].some(m=>/^(?:PS|PlayStation\s*)[234](?:\b|$)/i.test(m)))conflict=true;
  if(identity&&[...hints.manufacturers,...pathHints.manufacturers,...hints.models.map(consoleModelManufacturer),...pathHints.models.map(consoleModelManufacturer)].filter(Boolean).some(m=>m.toLowerCase()!==identity.manufacturer.toLowerCase()))conflict=true;
  for(const rev of [row.revision,...hints.revisions,...pathHints.revisions])if(rev)revisionSet.add(rev.toUpperCase());
  if(row.kind==='schematic'){
   if(hints.codes.some(c=>c.code===key&&c.evidence.includes('document')))pdfEvidence=true;
   for(const word of text.toUpperCase().match(/[A-Z]+[0-9]+[A-Z0-9]*/g)||[])textTokens.add(word);
  }
  if(!hints.codes.some(c=>c.code===key)&&!pathHints.codes.some(c=>c.code===key))incomplete=true;
 }
 if(revisionSet.size>1){conflict=true;note('Revisões divergentes.');}
 if(conflict){result.status='conflict';note('Há sinais de códigos, fabricantes, modelos ou revisões diferentes.');return result;}
 if(hashes.boardview.size!==1||hashes.schematic.size!==1)note('Ausência de par único ou múltiplas versões por hash.');
 if(incomplete)note('Indexação incompleta, evidência insuficiente ou identificação anterior.');
 if(!pdfEvidence)note('Código não localizado no texto nativo das páginas iniciais do PDF.');
 for(const row of rows.filter(r=>r.kind==='boardview').slice(0,1))result.matchingReferences=[...new Set(refsFor(row.id).filter(v=>textTokens.has(String(v).toUpperCase())))].slice(0,12);
 result.reasons=[...new Set(result.reasons)];
 if(identity&&hashes.boardview.size===1&&hashes.schematic.size===1&&!incomplete&&pdfEvidence){
  result.status='candidate';
  result.identity=plateIdentity({...identity,layout:3,revision:[...revisionSet][0]||''});
  note('Código concordante entre os documentos e localizado no texto do PDF; confirme visualmente a identidade. Não prova equivalência.');
 }
 return result;
}
