// PDF-only evidence. Never turn a text match into board geometry or a start step.
const sha=/^[a-f0-9]{64}$/;
const str=(v,n=2000)=>typeof v==='string'?v.slice(0,n):'';
const page=v=>Number.isInteger(v)&&v>0&&v<=100000?v:null;
export function schematicEvidence(value,hash){
 if(!sha.test(hash)||value?.schemaVersion!==1)return [];
 const rows=Array.isArray(value.schematics)?value.schematics:[value];
 return rows.filter(x=>x?.schemaVersion===1&&x.schematicSha256===hash).slice(0,20).map(x=>({
   schematicSha256:hash,title:str(x.originalName),status:str(x.status,100),
   voltage:(Array.isArray(x.voltage)?x.voltage:[]).filter(v=>v?.status==='documented'&&page(v.page)&&str(v.label)&&str(v.expected)).slice(0,2000).map(v=>({page:v.page,label:str(v.label),expected:str(v.expected),source:str(v.sourceValue),states:Object.entries(v.documentedStates||{}).filter(([k,w])=>typeof w==='string').slice(0,20).map(([k,w])=>str(k,100)+': '+str(w,100)).join(' · ')})),
   explicitOrder:(Array.isArray(x.explicitOrder)?x.explicitOrder:[]).filter(v=>v&&typeof v==='object'&&page(v.page)).slice(0,100).map(v=>({page:v.page,excerpt:str(v.sourceValue||v.text||v.excerpt||v.instruction||v.line),status:str(v.status)})),
   pages:(Array.isArray(x.pageEvidence)?x.pageEvidence:[]).filter(v=>v&&page(v.page)).slice(0,1000).map(v=>({page:v.page,markers:Object.values(v.markers||{}).flat().filter(w=>typeof w==='string').slice(0,30).map(w=>str(w,200)).join(' · '),transitions:(Array.isArray(v.transitions)?v.transitions:[]).filter(w=>typeof w==='string').slice(0,50).map(w=>str(w,200)).join(' · ')}))
 }));
}
