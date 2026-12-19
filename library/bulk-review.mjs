// Pure proposal logic: no filesystem writes, no identity auto-confirmation.
import { identityHints } from '../desktop/import-identity.mjs';
import { consoleModelManufacturer,plateIdentity,taxonomy } from './plate-identity.mjs';
const normalized=s=>String(s||'').toUpperCase().replace(/[-_ ]/g,'');
const knownCode=code=>{
 if(/^EDM\d{3}$/.test(code))return {category:'Videogame',manufacturer:'Sony',family:'PlayStation 5',boardCode:'EDM-'+code.slice(-3)};
 if(/^(HEG|HAC|HDH)CPU\d{2}$/.test(code))return {category:'Videogame',manufacturer:'Nintendo',family:'Switch',boardCode:code.slice(0,3)+'-CPU-'+code.slice(-2)};
 const ps3=/^(COK|SEM|DIA|VER|DYN|SUR|JTP|JSD|KTE|KTL|MSX|MPX|NPX|PPX)(\d{3})$/.exec(code);
 const ps4=/^(SAB|SAE|SAC|SAD|SAF|SAA|NVA|NVB|NVC|NVG)(\d{3})$/.exec(code);
 if(ps3||ps4){const m=ps3||ps4;return {category:'Videogame',manufacturer:'Sony',family:ps3?'PlayStation 3':'PlayStation 4',boardCode:m[1]+'-'+m[2]};}
 const xbox=/^(CORONA|TRINITY|JASPER|FALCON|ZEPHYR|XENON|WINCHESTER)(?:V|REV)([1-6])$/.exec(code);
 if(xbox)return {category:'Videogame',manufacturer:'Microsoft',family:'Xbox 360',boardCode:xbox[1]+' V'+xbox[2]};
 return null; // notebook ODM codes alone cannot establish a retail manufacturer
};
// Require an explicit notebook family and maker in native PDF text, not ODM inference.
function notebookIdentity(key,rows,textFor){
 if(!/^(?:LA[A-Z0-9]{4,8}|DA0[A-Z0-9]{5,12}|NM[A-Z]\d{3,4}|820\d{4,5}[A-Z]?)$/.test(key))return null;
 const candidates=[];
 for(const row of rows.filter(r=>r.kind==='schematic')){
  const text=textFor(row.id),h=identityHints({text});
  if(!h.codes.some(c=>c.code===key&&c.evidence.includes('document')))continue;
  if(h.manufacturers.length!==1)continue;
  const manufacturer=Object.keys(taxonomy.Notebook).find(v=>v.toUpperCase()===h.manufacturers[0]);
  if(!manufacturer)continue;
  const families=taxonomy.Notebook[manufacturer].filter(v=>h.models.some(m=>m.toUpperCase().startsWith(v.toUpperCase()+' ')||m.toUpperCase()===v.toUpperCase()));
  if(families.length===1)candidates.push({category:'Notebook',manufacturer,family:families[0],boardCode:key});
 }
 return candidates.length&&candidates.every(v=>JSON.stringify(v)===JSON.stringify(candidates[0]))?candidates[0]:null;
}
function xboxIdentity(key,rows,textFor){
 if(!/^X\d{9}$/.test(key))return null;
 const models=new Set();
 for(const row of rows.filter(r=>r.kind==='schematic')){
  const h=identityHints({text:textFor(row.id)});
  if(!h.codes.some(c=>c.code===key&&c.evidence.includes('document')))continue;
  for(const model of h.models.filter(m=>/^XBOX (?:ONE(?: [SX])?|SERIES [SX])$/.test(m)))models.add(model);
 }
 if(models.size!==1)return null;
 const model=[...models][0];
 return {category:'Videogame',manufacturer:'Microsoft',family:model.startsWith('XBOX ONE')?'Xbox One':'Xbox Series',boardCode:key.slice(0,-3)+'-'+key.slice(-3),model};
}
function extendedConsoleIdentity(key,rows,textFor){
 const variants=[
  [/^GH(\d{3})$/,'Sony','PlayStation 2',/\b(?:PS2|PlayStation[ -]?2)\b/i],
  [/^(RVL)CPU(\d{2})$/,'Nintendo','Wii',/\b(?:Nintendo[ -])?Wii\b(?![ -]U)/i],
  [/^(WUP)CPU(\d{2})$/,'Nintendo','Wii U',/\bWii[ -]U\b/i],
  [/^(NTR|USG|TWL)CPU(\d{2})$/,'Nintendo','Nintendo DS',/\bNintendo[ -]DS(?:i|[ -]Lite)?\b/i],
  [/^(CTR|SPR|FTR|KTR|RED)CPU(\d{2})$/,'Nintendo','Nintendo 3DS',/\bNintendo[ -]3DS\b/i]
 ];
 for(const [pattern,manufacturer,family,model] of variants){
  const m=pattern.exec(key);if(!m)continue;
  if(!rows.some(r=>r.kind==='schematic'&&model.test(textFor(r.id))&&identityHints({text:textFor(r.id)}).codes.some(c=>c.code===key&&c.evidence.includes('document'))))return null;
  return {category:'Videogame',manufacturer,family,boardCode:manufacturer==='Sony'?'GH-'+m[1]:m[1]+'-CPU-'+m[2]};
 }
 return null;
}
const nintendoFamily=model=>{const m=model.toUpperCase().replace(/^NINTENDO[ -]/,'');return /^SWITCH\b/.test(m)?'Switch':/^WII[ -]U\b/.test(m)?'Wii U':/^WII\b/.test(m)?'Wii':/^3DS\b/.test(m)?'Nintendo 3DS':/^DS(?:I|[ -]LITE)?\b/.test(m)?'Nintendo DS':null;};
export function bulkReviewProposal(code,rows,{total=rows.length,textFor=()=>'',refsFor=()=>[],hasConflictingHash=()=>false}={}){
 const key=normalized(code),docs=rows.map(({id,sha256,name,path,kind,size,revision,identityStatus,indexed})=>({id,sha256,name,path,kind,size,revision,identityStatus,indexed}));
 const result={code:key,documents:docs,total,status:'review',reasons:[],identity:null,requiresConfirmation:true,matchingReferences:[]};
 const note=v=>result.reasons.push(v);
 if(total>rows.length||rows.length>50){note('Mais de 50 documentos; revisar variantes separadamente.');return result;}
 const identity=knownCode(key)||extendedConsoleIdentity(key,rows,textFor)||notebookIdentity(key,rows,textFor)||xboxIdentity(key,rows,textFor);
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
  if(identity?.manufacturer==='Sony'&&[...hints.models,...pathHints.models].some(m=>{const v=/^(?:PS|PlayStation\s*)([2345])(?:\b|$)/i.exec(m);return v&&identity.family!=='PlayStation '+v[1];}))conflict=true;
  if(identity?.manufacturer==='Nintendo'&&[...hints.models,...pathHints.models].map(nintendoFamily).filter(Boolean).some(f=>f!==identity.family))conflict=true;
  if(identity?.model&&identity.manufacturer==='Microsoft'&&[...hints.models,...pathHints.models].some(m=>/^XBOX (?:360|ONE|SERIES)/.test(m)&&m!==identity.model))conflict=true;
  if(identity?.family==='Xbox 360'&&[...hints.models,...pathHints.models].some(m=>/^Xbox\s+(?:One|Series)/i.test(m)))conflict=true;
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
