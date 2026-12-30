import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,realpath,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Worker} from 'node:worker_threads';
test('disconnect and reconnect the exact last active library after restart, without deleting sources',async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'upstation-reconnect-')));
 const a=join(root,'a'),b=join(root,'b'),data=join(root,'profile');await Promise.all([mkdir(a),mkdir(b),mkdir(data)]);
 let worker,id=0;
 const launch=()=>{worker=new Worker(new URL('../desktop/library-worker.mjs',import.meta.url),{workerData:data});};
 const call=(method,...args)=>new Promise((resolve,reject)=>{const current=++id;const onError=e=>{worker.off('message',onMessage);reject(e);},onMessage=m=>{if(m.id!==current)return;worker.off('message',onMessage);worker.off('error',onError);m.error?reject(Error(m.error)):resolve(m.result);};worker.on('message',onMessage);worker.once('error',onError);worker.postMessage({id:current,method,args});});
 try{
  launch();await call('setActiveLibrary',a);await call('setActiveLibrary',b);await call('setActiveLibrary',null);
  let config=await call('libraryConfiguration');assert.equal(config.activePath,null);assert.equal(config.lastActivePath,b);assert.deepEqual(config.legacy.sort(),[a,b].sort());
  const stored=JSON.parse(await readFile(join(data,'active-library.json'),'utf8'));assert.equal(stored.lastPath,b);
  await worker.terminate();launch();await call('reconnectLibrary');config=await call('libraryConfiguration');assert.equal(config.activePath,b);assert.equal(config.legacy.length,2);
  await call('setActiveLibrary',null);await rm(b,{recursive:true});await assert.rejects(call('reconnectLibrary'));assert.equal((await call('libraryConfiguration')).activePath,null);
 }finally{if(worker)await worker.terminate();await rm(root,{recursive:true,force:true});}
});
