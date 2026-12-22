// Candidate metadata is a discovery aid, never electrical confirmation.
import {readFile,realpath,stat} from 'node:fs/promises';
import {basename,dirname,join,relative} from 'node:path';
import {normalizeBoardQuery} from './equipment-search.mjs';
const sha=/^[a-f0-9]{64}$/;
const clean=(v,n=500)=>typeof v==='string'?v.trim().slice(0,n):'';
const strings=(v,n=500)=>Array.isArray(v)?v.slice(0,100).map(x=>clean(x,n)).filter(Boolean):[];
export async function readCandidateSheet(folder,cache){
 if(cache?.has(folder))return cache.get(folder);
 const task=(async()=>{
  try{
   const file=join(folder,'Documentos_Candidatos.json');
   if(relative(file,await realpath(file))!==''||(await stat(file)).size>8*1024*1024)return null;
   const sheet=JSON.parse(await readFile(file,'utf8'));
   if(sheet.schemaVersion!==1||!clean(sheet.category)||!Array.isArray(sheet.candidateDocuments)||sheet.candidateDocuments.length>5000)return null;
   const code=clean(sheet.groupKey,100),display=clean(sheet.displayCode,100);
   if(sheet.groupKey!==null&&(!code||normalizeBoardQuery(display)!==normalizeBoardQuery(code)))return null;
   const docs=new Map();
   for(const d of sheet.candidateDocuments){
    if(!d||!sha.test(d.sha256)||!Number.isSafeInteger(d.sizeBytes)||d.sizeBytes<0||typeof d.path!=='string')continue;
    const parts=d.path.split(/[\\/]/);
    // Accept the consolidated root and the older Candidatos/ child. Never
    // accept absolute paths, traversal, nested arbitrary folders, or aliases.
    if(!(parts.length===1||parts.length===2&&parts[0]==='Candidatos')||
       parts.some(p=>!p||p==='.'||p==='..'||/[:\x00-\x1f]/.test(p)))continue;
    const name=parts.join('/');
    if(docs.has(name)){docs.set(name,null);continue;}
    docs.set(name,d);
   }
   return {folder,code,display,category:clean(sheet.category),manufacturer:clean(sheet.manufacturerFolder),family:clean(sheet.modelFolder),aliases:[...strings(sheet.titleForms),...strings(sheet.manufacturerClues),...strings(sheet.modelClues)],docs};
  }catch{return null;}
 })();
 if(cache){if(cache.size>=1024)cache.delete(cache.keys().next().value);cache.set(folder,task);}
 return task;
}
export async function enrichCandidate(entry,cache){
 // Remove stale claims if the sidecar was edited, deleted, or bytes changed.
 const {candidate,...base}=entry;
 const parent=dirname(entry.path);
 if(entry.identityStatus==='confirmed')return base;
 const nested=basename(parent)==='Candidatos',folder=nested?dirname(parent):parent;
 const sheet=await readCandidateSheet(folder,cache),doc=sheet?.docs.get((nested?'Candidatos/':'')+basename(entry.path));
 if(!doc||doc.sha256!==entry.sha256||doc.sizeBytes!==entry.size)return base;
 const kinds=strings(doc.kinds),titles=[...new Set([clean(doc.originalName,2000),...strings(doc.originalNames,2000)].filter(Boolean))];
 const revisions=strings(doc.revisions),staticBoard=entry.kind==='schematic'&&kinds.some(k=>/boardview|visualiza/i.test(k))&&!kinds.some(k=>/esquema|schematic/i.test(k));
 return {...base,category:sheet.category,manufacturer:sheet.manufacturer,family:sheet.family,boardCode:sheet.display||undefined,revision:revisions.length===1?revisions[0]:undefined,
   model:sheet.aliases.join('; '),candidate:{folder:sheet.folder,code:sheet.code,display:sheet.display,titles,revisions,kinds,staticBoard,readerStatus:clean(doc.boardviewReaderStatus),readerFormat:clean(doc.boardviewReaderFormat),origins:Array.isArray(doc.origins)?doc.origins.slice(0,30).map(o=>({archive:clean(o?.archive,2000),entry:clean(o?.entry,2000)})):[]}};
}
const codeKey=d=>d.boardCode&&d.category?JSON.stringify([String(d.category).toLowerCase(),normalizeBoardQuery(d.boardCode)]):null;
const folderKey=d=>JSON.stringify(['folder',dirname(d.path)]);
export function candidateTitleKey(title){
 const t=String(title||'').normalize('NFKC').toLowerCase()
  .replace(/\.(?:pdf|cad|brd|pcb|bv|bvr|bdv|fz|tvw|cae|gr|f2b)(?=\.|$)/g,' ')
  .replace(/\b(?:boardview|board view|schematic|esquema(?: el[eé]trico)?|diagram|diagrama)\b/g,' ')
  .replace(/\b(?:rev(?:ision)?|revis[aã]o)\s*[.:_-]*\s*[a-z0-9]+(?:\.\d+)*\b/g,' ')
  .replace(/[\s_.-]+/g,' ').trim();
 // Titles made of document-type labels, punctuation or generic names are not identities.
 return t.length>=4&&/[a-z0-9]/.test(t)&&! /^(?:documento|placa|notebook|manual|arquivo|outros|unknown|sem codigo)(?: \d+)?$/.test(t)?t:'';
}
export function projectCandidateGroups(rows){
 // Confirmed folders retain their old keys unless multiple distinct folders are
 // represented in a candidate group. No paths or revisions are rewritten.
 const confirmed=new Map(),candidateGroups=new Map();
 for(const d of rows){
  if(d.identityStatus==='confirmed'){
   const k=folderKey(d);if(!confirmed.has(k))confirmed.set(k,[]);confirmed.get(k).push(d);
  }else if(d.candidate){
   const title=candidateTitleKey(d.candidate.titles[0]||d.name);
   const k=d.candidate.code?codeKey(d):JSON.stringify(['title',d.category.toLowerCase(),d.candidate.folder,title||d.sha256]);
   if(!k)continue;if(!candidateGroups.has(k))candidateGroups.set(k,[]);candidateGroups.get(k).push(d);
  }
 }
 const used=new Set(),groups=[],byCode=new Map();
 for(const [key,docs] of confirmed){const k=codeKey(docs[0]);if(!k)continue;if(!byCode.has(k))byCode.set(k,[]);byCode.get(k).push([key,docs]);}
 function group(key,documents,extra={}){
  const first=documents.find(d=>d.identityStatus==='confirmed')||documents[0],models=[...new Set(documents.flatMap(d=>(d.model||'').split(';').map(x=>x.trim()).filter(Boolean)))];
  return {key,folder:first.candidate?.folder||dirname(first.path),category:first.category,manufacturer:first.manufacturer,family:first.family,boardCode:first.boardCode||first.candidate?.titles[0]||first.name,layout:first.layout,revision:first.layout>=2?'':first.revision,models,documents,revisions:[...new Set(documents.flatMap(d=>d.candidate?.revisions||[d.revision]).filter(Boolean))],...extra};
 }
 for(const [k,docs] of candidateGroups){
  const matches=docs[0].candidate.code?(byCode.get(k)||[]):[];
  const oldTitles=docs[0].candidate.code?[]:[...new Set(docs.map(d=>JSON.stringify(['candidate',JSON.stringify(['title',d.category.toLowerCase(),d.sha256])])) )];
  matches.forEach(([key])=>used.add(key));
  groups.push(group(matches.length===1?matches[0][0]:oldTitles.length===1?oldTitles[0]:JSON.stringify(['candidate',k]),[...matches.flatMap(([,v])=>v),...docs],{candidateGroup:true,identityConflict:matches.length>1,legacyKeys:[...matches.map(([key])=>key),...oldTitles]}));
 }
 for(const [key,docs] of confirmed)if(!used.has(key))groups.push(group(key,docs));
 return groups;
}
export function documentAvailable(d){return d.change!=='unavailable'&&!d.indexError;}
export function documentFilter(group,filter='all'){
 const bv=group.documents.some(d=>d.kind==='boardview'&&documentAvailable(d)),pdf=group.documents.some(d=>d.kind==='schematic'&&!d.candidate?.staticBoard&&d.change!=='unavailable');
 return filter==='all'||filter==='boardview'&&bv||filter==='schematic'&&pdf||filter==='both'&&bv&&pdf;
}
export function matchCandidateGroup(group,query,branch=[],facets={}){
 const q=query.toLowerCase(),normal=normalizeBoardQuery(q);
 const pathMatch=d=>(!branch.length||d.change!=='unavailable'&&(!!d.candidate||d.layout===3))&&branch.every((v,i)=>String(d[['category','manufacturer','family'][i]]||'')===v);
 const text=d=>[d.boardCode,d.model,d.manufacturer,d.family,d.observations,d.category,d.revision,d.name,d.path,...(d.candidate?.titles||[]),...(d.candidate?.revisions||[])].join(' ').toLowerCase();
 const terms=q.split(/\s+/).filter(Boolean);
 const facetMatch=d=>Object.entries(facets).every(([field,value])=>{if(!value)return true;const hay=field==='model'?[d.family,d.model]:field==='revision'?[d.revision,...(d.candidate?.revisions||[])]:[d[field]];return hay.some(v=>String(v||'').toLowerCase().includes(value.toLowerCase()));});
 return group.documents.some(d=>pathMatch(d)&&facetMatch(d)&&(!q||text(d).includes(q)||terms.length>1&&terms.every(t=>text(d).includes(t))||normal&&normalizeBoardQuery(d.boardCode).includes(normal)||(/^(ps[2345])$/i.test(q)&&d.family?.toLowerCase()==='playstation '+q.slice(-1))));
}
