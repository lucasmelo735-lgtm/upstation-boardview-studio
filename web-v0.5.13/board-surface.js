/* Fill only closed, non-branching outlines actually extracted from the file. */
export function closedOutlineLoops(outline){
 const loops=[];
 const adj=new Map(),key=(x,y)=>JSON.stringify([x,y]);
 for(const e of outline||[]){
  if(![e.x,e.y,e.x2,e.y2].every(Number.isFinite))continue;
  const a=key(e.x,e.y),b=key(e.x2,e.y2);if(a===b)continue;
  for(const [u,v] of [[a,b],[b,a]]){if(!adj.has(u))adj.set(u,new Set());adj.get(u).add(v);}
 }
 const visited=new Set();
 for(const start of adj.keys()){
  if(visited.has(start))continue;
  const queue=[start];visited.add(start);
  for(let i=0;i<queue.length;i++)for(const n of adj.get(queue[i]))if(!visited.has(n)){visited.add(n);queue.push(n);}
  if(queue.length<3||queue.some(k=>adj.get(k).size!==2))continue;
  const loop=[];let prev=null,cur=start;
  do{const [x,y]=JSON.parse(cur);loop.push({x,y});const next=[...adj.get(cur)].find(n=>n!==prev);prev=cur;cur=next;}while(cur!==start&&cur&&loop.length<=queue.length);
  if(cur===start&&loop.length===queue.length)loops.push(loop);
 }
 return loops;
}
