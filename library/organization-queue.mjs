// Durable local work log. Only the trusted caller may enqueue a previously
// reviewed plan; the executor must revalidate the complete plan before writing.
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';

export function planDigest(value){return createHash('sha256').update(JSON.stringify(value)).digest('hex');}
export function openOrganizationQueue(path){
 const db=new DatabaseSync(path);
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS organization_jobs(
 id TEXT PRIMARY KEY, root TEXT NOT NULL, digest TEXT NOT NULL, job TEXT NOT NULL,
 state TEXT NOT NULL, owner INTEGER, created INTEGER NOT NULL, updated INTEGER NOT NULL,
 result TEXT, error TEXT);
 CREATE INDEX IF NOT EXISTS organization_root_state ON organization_jobs(root,state,created,id);
 CREATE UNIQUE INDEX IF NOT EXISTS organization_active_digest ON organization_jobs(root,digest)
 WHERE state IN ('pending','running','done');`);
 const get=db.prepare('SELECT * FROM organization_jobs WHERE id=? AND root=?');
 const summary=r=>{const j=JSON.parse(r.job);return {id:r.id,code:j.code,kind:j.kind,folder:j.plan.folder,state:r.state,created:r.created,updated:r.updated,error:r.error,result:r.result?JSON.parse(r.result):null,copies:j.plan.proposed.length,reuse:j.plan.existingDuplicates.length};};
 const live=pid=>{try{process.kill(pid,0);return true;}catch(e){return e.code!=='ESRCH';}};
 function recover(root){
  for(const row of db.prepare("SELECT id,owner FROM organization_jobs WHERE root=? AND state='running'").all(root)){
   if(row.owner&&live(row.owner))continue;
   db.prepare("UPDATE organization_jobs SET state='pending',owner=NULL,updated=?,error=? WHERE id=? AND state='running' AND owner IS ?").run(Date.now(),'Interrompido; o plano será revalidado antes de retomar.',row.id,row.owner);
  }
 }
 return {
  enqueue(root,jobs){
   if(!Array.isArray(jobs)||!jobs.length||jobs.length>100)throw Error('Selecione até 100 propostas por aprovação');
   const ids=[];db.exec('BEGIN IMMEDIATE');
   try{
    for(const job of jobs){
     if(!['files','archive'].includes(job.kind)||job.plan?.root!==root||typeof job.code!=='string')throw Error('Plano de organização inválido');
     const data=JSON.stringify(job);if(Buffer.byteLength(data)>4*1024*1024)throw Error('Plano acima do limite');
     const digest=planDigest(job),prior=db.prepare("SELECT id FROM organization_jobs WHERE root=? AND digest=? AND state IN ('pending','running','done')").get(root,digest);
     if(prior){ids.push(prior.id);continue;}
     const id=randomUUID(),now=Date.now();
     db.prepare("INSERT INTO organization_jobs VALUES(?,?,?,?, 'pending',NULL,?,?,NULL,NULL)").run(id,root,digest,data,now,now);ids.push(id);
    }
    db.exec('COMMIT');return ids;
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  list(root,offset=0){
   if(!Number.isSafeInteger(offset)||offset<0)throw Error('Página inválida');
   recover(root);
   const counts={pending:0,running:0,done:0,blocked:0,cancelled:0};
   for(const row of db.prepare('SELECT state,count(*) AS n FROM organization_jobs WHERE root=? GROUP BY state').all(root))counts[row.state]=row.n;
   const rows=db.prepare("SELECT * FROM organization_jobs WHERE root=? ORDER BY CASE state WHEN 'running' THEN 0 WHEN 'pending' THEN 1 WHEN 'blocked' THEN 2 ELSE 3 END,created,id LIMIT 50 OFFSET ?").all(root,offset).map(summary);
   return {counts,rows,total:Object.values(counts).reduce((a,b)=>a+b,0)};
  },
  claim(root,id=null){
   recover(root);db.exec('BEGIN IMMEDIATE');
   try{
    // One executor per destination, even when another process uses this DB.
    if(db.prepare("SELECT 1 FROM organization_jobs WHERE root=? AND state='running'").get(root))throw Error('Já existe uma organização em execução');
    const row=id?get.get(id,root):db.prepare("SELECT * FROM organization_jobs WHERE root=? AND state='pending' ORDER BY created,id LIMIT 1").get(root);
    if(!row||row.state!=='pending'){db.exec('COMMIT');return null;}
    db.prepare("UPDATE organization_jobs SET state='running',owner=?,updated=?,error=NULL WHERE id=?").run(process.pid,Date.now(),row.id);
    db.exec('COMMIT');return {id:row.id,job:JSON.parse(row.job)};
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  finish(root,id,state,result=null,error=null){
   if(!['done','blocked','pending'].includes(state))throw Error('Estado inválido');
   const changed=db.prepare("UPDATE organization_jobs SET state=?,owner=NULL,updated=?,result=?,error=? WHERE id=? AND root=? AND state='running' AND owner=?").run(state,Date.now(),result?JSON.stringify(result):null,error,id,root,process.pid);
   if(changed.changes!==1)throw Error('Operação não está em execução');
   return summary(get.get(id,root));
  },
  dismiss(root,id){
   const changed=db.prepare("UPDATE organization_jobs SET state='cancelled',owner=NULL,updated=? WHERE id=? AND root=? AND state IN ('pending','blocked')").run(Date.now(),id,root);
   return changed.changes===1;
  },
  close(){db.close();}
 };
}

// Resumption may avoid an already approved copy only when the exact approved
// destination now contains the exact bytes. No new path, document, identity,
// technical record or copy operation can be introduced by this relaxation.
const docKey=(d,path)=>JSON.stringify([path,d.kind,d.sha256,d.source,[...(d.sources||[d.source])].sort(),d.revision||'',d.archiveOrigins||[]]);
export function sameApprovedDestinations(a,b){
 const {evidence:ae,...ai}=a.identity,{evidence:be,...bi}=b.identity;
 if(JSON.stringify(ai)!==JSON.stringify(bi)||a.folder!==b.folder||a.root!==b.root)return false;
 // Different archive/file origins may contribute the exact same bytes.
 const physical=p=>[...p.proposed.map(d=>[d.destination,d.kind,d.sha256,d.revision||'']),...p.existingDuplicates.map(d=>[d.existing,d.kind,d.sha256,d.revision||''])].map(v=>JSON.stringify(v)).sort();
 return JSON.stringify(physical(a))===JSON.stringify(physical(b));
}
export function verifiedReuseOfApprovedPlan(approved,actual){
 const {proposed:ap,existingDuplicates:ad,catalogDuplicates:ac,...ar}=approved;
 const {proposed:bp,existingDuplicates:bd,catalogDuplicates:bc,...br}=actual;
 if(JSON.stringify(ar)!==JSON.stringify(br))return false;
 const keys=(p,d)=>[...p.map(v=>docKey(v,v.destination)),...d.map(v=>docKey(v,v.existing))].sort();
 if(JSON.stringify(keys(ap,ad))!==JSON.stringify(keys(bp,bd)))return false;
 const approvedCopies=new Set(ap.map(v=>docKey(v,v.destination)));
 return bp.every(v=>approvedCopies.has(docKey(v,v.destination)));
}
