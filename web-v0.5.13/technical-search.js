import {searchTechnicalRecords,openFile} from './app.js';
import {searchOpenPdfs,openPdf} from './pdf-reader.js';
const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
const button=(text,fn)=>{const b=node('button',text);b.type='button';b.onclick=fn;return b;};
const trigger=button('Pesquisa técnica',()=>{
 const dialog=node('dialog'),query=node('input'),feedback=node('p'),results=node('div');dialog.className='technical-dialog';query.placeholder='Referência, NET, defeito, leitura ou texto';
 let controller=null;
 async function search(){
  controller?.abort();const current=controller=new AbortController(),signal=current.signal,q=query.value.trim();results.replaceChildren();
  if(!q){feedback.textContent='Informe um termo de pesquisa.';return;}
  let count=0;feedback.textContent='Pesquisando…';
  const groups=new Map();
  function add(group,result){
   if(signal.aborted)return;
   if(!groups.has(group)){const section=node('section');section.append(node('h3',group));results.append(section);groups.set(group,section);}
   const b=button(result.label,async()=>{dialog.close();try{await result.open();}catch(e){document.getElementById('status').textContent=e.message;}});b.className='point';groups.get(group).append(b);count++;feedback.textContent=count+' resultados · pesquisando…';
  }
  const tasks=[(async()=>{for(const hit of await searchTechnicalRecords(q))add('Placa ativa e registros',hit);})(),searchOpenPdfs(q,signal,hit=>add('PDFs abertos',hit))];
  if(window.upstationLibrary)tasks.push((async()=>{const api=window.upstationLibrary,rows=await api.search(q);for(const r of rows.slice(0,200)){if(!['schematic','boardview'].includes(r.kind)||r.change==='unavailable')continue;add('Biblioteca local',{label:[r.name,r.boardCode,r.page?'Pág. '+r.page:'',r.match].filter(Boolean).join(' · '),open:async()=>{const d=await api.openDocument(r.id,r.page??null),f=new File([d.bytes],d.name);if(d.kind==='schematic')await openPdf(f,d.page);else await openFile(f);}});}})());
  const done=await Promise.allSettled(tasks);if(signal.aborted)return;feedback.textContent=count+' resultados'+(done.some(r=>r.status==='rejected')?' · uma das fontes não pôde ser consultada':'')+'. Resultados extensos são limitados por fonte.';
 }
 query.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search();}};
 dialog.append(node('h2','Pesquisa técnica'),node('p','Placa ativa, registros técnicos, PDFs abertos e biblioteca de pastas (desktop).'),query,button('Pesquisar',search),feedback,results,button('Fechar',()=>dialog.close()));
 document.body.append(dialog);dialog.addEventListener('close',()=>{controller?.abort();dialog.remove();},{once:true});dialog.showModal();query.focus();
});
trigger.id='technical-search';document.querySelector('header').append(trigger);
