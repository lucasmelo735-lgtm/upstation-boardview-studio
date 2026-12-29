// Only UI preferences, never document bytes or technical records.
const storageKey='upstation-equipment-workspaces-v1';
const sha=/^[a-f0-9]{64}$/;
const objectPair=v=>v&&Object.keys(v).every(k=>['board','pdf','confirmedAt','boardRevision','pdfRevision','source'].includes(k))&&typeof v.board==='string'&&typeof v.pdf==='string'&&sha.test(v.board)&&sha.test(v.pdf)&&Number.isFinite(v.confirmedAt)&&v.confirmedAt>0&&['boardRevision','pdfRevision'].every(k=>v[k]===undefined||typeof v[k]==='string'&&v[k].length<=500)&&(v.source===undefined||v.source==='manual');
export function readPreferences(storage){
 try{
  const rows=JSON.parse(storage.getItem(storageKey)||'[]');
  return new Map(Array.isArray(rows)?rows.filter(r=>Array.isArray(r)&&typeof r[0]==='string'&&r[1]&&typeof r[1]==='object').slice(0,2000):[]);
 }catch{return new Map();}
}
export function savePreference(storage,key,patch){
 const map=readPreferences(storage),next={...map.get(key),...patch};
 map.set(key,next);
 const rows=[...map].sort((a,b)=>Number(!!b[1].favorite)-Number(!!a[1].favorite)||(b[1].opened||0)-(a[1].opened||0)).slice(0,2000);
 storage.setItem(storageKey,JSON.stringify(rows));
 return next;
}
export function preferenceKeys(storage,filter){
 if(filter==='all')return null;
 return [...readPreferences(storage)].filter(([,v])=>filter==='favorites'?v.favorite:filter==='recent'&&v.opened>0).sort((a,b)=>(b[1].opened||0)-(a[1].opened||0)).map(([k])=>k);
}
export function verifiedPdfState(state,hash){
 if(!state||typeof hash!=='string'||!sha.test(hash)||state.hash!==hash)return null;
 const number=(v,min,max,fallback)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
 return {hash,page:Math.trunc(number(state.page,1,1000000,1)),scale:number(state.scale,.1,10,1.25),
  rotation:[0,90,180,270].includes(state.rotation)?state.rotation:0,
  fit:['page-width','page-height','page-fit','auto','page-actual','1'].includes(state.fit)?state.fit:'',
  scroll:state.scroll?{top:number(state.scroll.top,0,1e9,0),left:number(state.scroll.left,0,1e9,0)}:null,
  query:typeof state.query==='string'?state.query.slice(0,512):'',whole:state.whole===true,caseSensitive:state.caseSensitive===true};
}

// View layout belongs to the exact document pair, never merely a board name.
export function verifiedWorkspaceLayout(value,board,pdf){
 if(!value||value.board!==(board||null)||value.pdf!==(pdf||null)||(!board&&!pdf)||board&&(typeof board!=='string'||!sha.test(board))||pdf&&(typeof pdf!=='string'||!sha.test(pdf)))return null;
 const modes=board&&pdf?['board','both','pdf']:board?['board']:['pdf'];
 return {board:board||null,pdf:pdf||null,mode:modes.includes(value.mode)?value.mode:modes.includes('both')?'both':modes[0],
  split:Number.isFinite(value.split)?Math.min(80,Math.max(20,value.split)):50,panels:value.panels!==false};
}
const activeKey='upstation-active-equipment-v1';
export function verifiedActiveEquipment(value){
 if(!value||typeof value.key!=='string'||!value.key||value.key.length>2500||!value.board&&!value.pdf)return null;
 if(value.board!==null&&(typeof value.board!=='string'||!sha.test(value.board))||value.pdf!==null&&(typeof value.pdf!=='string'||!sha.test(value.pdf))||value.contextBoard!==''&&(typeof value.contextBoard!=='string'||!sha.test(value.contextBoard))||value.board&&value.contextBoard!==value.board)return null;
 return {key:value.key,board:value.board,pdf:value.pdf,contextBoard:value.contextBoard};
}
export function readActiveEquipment(storage){try{return verifiedActiveEquipment(JSON.parse(storage.getItem(activeKey)||'null'));}catch{return null;}}
export function writeActiveEquipment(storage,value){const valid=verifiedActiveEquipment(value);if(valid)storage.setItem(activeKey,JSON.stringify(valid));else storage.removeItem(activeKey);}

export const workspaceStorageKey=storageKey;
export function validWorkspacePreferences(rows){
 if(!Array.isArray(rows)||rows.length>2000)return false;
 const keys=new Set();
 return rows.every(row=>{
  if(!Array.isArray(row)||row.length!==2||typeof row[0]!=='string'||!row[0]||row[0].length>2500||keys.has(row[0]))return false;
  keys.add(row[0]);const v=row[1];
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!['favorite','opened','board','pdf','pdfState','layout','confirmedPair','confirmedPairs'].includes(k)))return false;
  if(v.favorite!==undefined&&typeof v.favorite!=='boolean'||v.opened!==undefined&&(!Number.isFinite(v.opened)||v.opened<0))return false;
  for(const k of ['board','pdf'])if(v[k]!==undefined&&v[k]!==null&&(typeof v[k]!=='string'||!sha.test(v[k])))return false;
  if(v.confirmedPairs!==undefined&&(!Array.isArray(v.confirmedPairs)||v.confirmedPairs.length>50||v.confirmedPairs.some(p=>!objectPair(p))))return false;
  if(v.confirmedPair!==undefined&&v.confirmedPair!==null&&(!objectPair(v.confirmedPair)))return false;
  if(v.pdfState!=null){
   const safe=verifiedPdfState(v.pdfState,v.pdf);
   if(!safe||Object.keys(v.pdfState).some(k=>!Object.hasOwn(safe,k))||Object.keys(safe).some(k=>JSON.stringify(safe[k])!==JSON.stringify(v.pdfState[k])))return false;
  }
  if(v.layout!=null){
   const safe=verifiedWorkspaceLayout(v.layout,v.board,v.pdf);
   if(!safe||Object.keys(v.layout).length!==Object.keys(safe).length||Object.keys(safe).some(k=>safe[k]!==v.layout[k]))return false;
  }
  return true;
 });
}

// Migrate a pre-v0.5.8 key only if the catalogue resolved exactly one folder and
// saved documents still match. Ambiguous history is retained untouched.
export function migrateWorkspacePreference(storage,legacyKey,key,documents){
 if(!legacyKey||legacyKey===key)return false;
 const map=readPreferences(storage),prior=map.get(legacyKey);
 if(!prior||['board','pdf'].some(k=>prior[k]&&!documents.some(d=>d.kind===(k==='board'?'boardview':'schematic')&&d.sha256===prior[k]&&d.change!=='unavailable')))return false;
 map.set(key,{...prior,...map.get(key)});map.delete(legacyKey);
 storage.setItem(storageKey,JSON.stringify([...map]));return true;
}

// Explicit full-folder migration: do not combine two different sessions or
// replace an existing destination preference. Keep origin history intact.
export function migrateFolderPreferences(storage,migration){
 if(!migration||typeof migration.key!=='string'||!Array.isArray(migration.sources)||!Array.isArray(migration.documents))return null;
 const map=readPreferences(storage),matches=v=>['board','pdf'].every(k=>!v[k]||migration.documents.some(d=>d.kind===(k==='board'?'boardview':'schematic')&&d.sha256===v[k]));
 if(map.has(migration.key))return null;
 const candidates=[...new Set(migration.sources)].filter(k=>k!==migration.key&&map.has(k));
 if(candidates.length!==1)return null;
 const source=candidates[0],prior=map.get(source);
 if(!validWorkspacePreferences([[source,prior]])||!matches(prior)||map.size>=2000)return null;
 // A copy is reversible; leave source preference available if original returns.
 map.set(migration.key,{...prior});
 storage.setItem(storageKey,JSON.stringify([...map]));
 const pointer=readActiveEquipment(storage);
 if(pointer?.key===source&&matches(pointer))writeActiveEquipment(storage,{...pointer,key:migration.key});
 return {source,key:migration.key};
}
