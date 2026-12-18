// Only UI preferences, never document bytes or technical records.
const storageKey='upstation-equipment-workspaces-v1';
const sha=/^[a-f0-9]{64}$/;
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
 if(!state||!sha.test(hash||'')||state.hash!==hash)return null;
 const number=(v,min,max,fallback)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
 return {hash,page:Math.trunc(number(state.page,1,1000000,1)),scale:number(state.scale,.1,10,1.25),
  rotation:[0,90,180,270].includes(state.rotation)?state.rotation:0,
  fit:['page-width','page-height','page-fit','auto','page-actual','1'].includes(state.fit)?state.fit:'',
  scroll:state.scroll?{top:number(state.scroll.top,0,1e9,0),left:number(state.scroll.left,0,1e9,0)}:null,
  query:typeof state.query==='string'?state.query.slice(0,512):'',whole:state.whole===true,caseSensitive:state.caseSensitive===true};
}
