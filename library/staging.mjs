// Private staging belongs to a catalogue profile, not to the user's acervo.
// Remove only marked, canonical staging directories of a dead process.
import {mkdir,mkdtemp,lstat,realpath,readdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join,relative,basename} from 'node:path';
const alive=pid=>{try{process.kill(pid,0);return true;}catch(e){return e.code!=='ESRCH';}};
export function createStageAllocator(root){
 let ready;
 async function setup(){
  await mkdir(root,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
  if(!(await lstat(root)).isDirectory()||relative(root,await realpath(root))!=='')throw Error('Pasta temporária redirecionada');
  for(const entry of await readdir(root,{withFileTypes:true})){
   if(!entry.isDirectory()||!/^stage-[a-zA-Z0-9]{6}$/.test(entry.name))continue;
   const dir=join(root,entry.name),marker=join(dir,'owner.json');
   try{
    if(relative(dir,await realpath(dir))!==''||!(await lstat(marker)).isFile()||relative(marker,await realpath(marker))!==''||(await lstat(marker)).size>1024)continue;
    const data=JSON.parse(await readFile(marker,'utf8'));
    if(data.schema===1&&data.id===entry.name&&Number.isSafeInteger(data.pid)&&data.pid>0&&!alive(data.pid))await rm(dir,{recursive:true,force:true,maxRetries:2,retryDelay:100});
   }catch{/* A corrupt or inaccessible marker is never an authorization to delete. */}
  }
 }
 return async()=>{
  await (ready??=setup());
  if(relative(root,await realpath(root))!=='')throw Error('Pasta temporária redirecionada');
  const dir=await mkdtemp(join(root,'stage-'));
  try{await writeFile(join(dir,'owner.json'),JSON.stringify({schema:1,id:basename(dir),pid:process.pid}),{flag:'wx',mode:0o600});return dir;}
  catch(e){await rm(dir,{recursive:true,force:true});throw e;}
 };
}
