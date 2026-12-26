export const routeId=r=>typeof r.routeId==='string'&&r.routeId.trim()?r.routeId.slice(0,200):'legacy';
export const routeTitle=r=>typeof r.routeTitle==='string'&&r.routeTitle.trim()?r.routeTitle.slice(0,200):'Roteiro atual';
export const stepState=r=>['correct','incorrect','pending','reviewed'].includes(r.status)?r.status:r.completed===true?'reviewed':'pending';
export function setStepState(r,status){return {...r,status,completed:status!=='pending'};}
export function routeGroups(requests){const groups=new Map();for(const r of requests){const id=routeId(r);if(!groups.has(id))groups.set(id,{id,title:routeTitle(r),steps:[]});groups.get(id).steps.push(r);}return [...groups.values()];}
export function importRoutes(current,incoming,{mode='separate',active,title,id}={}){
 if(!incoming.length)return current;
 const base=mode==='replace'?current.filter(r=>routeId(r)!==active):current;
 // Each source group remains separate; each import receives fresh local group identifiers.
 const groups=routeGroups(incoming);
 return [...base,...groups.flatMap((group,i)=>group.steps.map(r=>({...r,routeId:id+'-'+i,routeTitle:group.id==='legacy'?title:group.title})))];
}
