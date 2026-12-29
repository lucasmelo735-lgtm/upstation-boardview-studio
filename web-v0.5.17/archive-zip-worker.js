import {inspectZip,publicZipEntries,extractZipEntries} from './archive-zip.js';
let session;
self.onmessage=async ({data})=>{
 try{
  if(data?.type==='inspect'){
   session=inspectZip(await data.file.arrayBuffer());
   self.postMessage({type:'list',entries:publicZipEntries(session.entries),skipped:session.skipped});
  }else if(data?.type==='extract'&&session){
   const docs=await extractZipEntries(session,data.ids);
   self.postMessage({type:'files',docs},docs.map(d=>d.bytes.buffer));session=null;
  }else throw Error('Operação de compactado inválida');
 }catch(e){session=null;self.postMessage({type:'error',message:e.message});}
};
