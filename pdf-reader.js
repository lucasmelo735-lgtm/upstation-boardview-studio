import { askText } from './ui-dialog.js';
import { boardSearchTerm,exactBoardTarget,activeBoardHash } from './app.js';
// Local PDF reader. PDF.js distribution must be installed by the desktop build.
const $=id=>document.getElementById(id);
const tabs=[];let active=null, generation=0, task=null, pdfjs;
const boardPdfChoices=new Map();let previousBoard='',restoringPdfs=false;
const root=document.createElement('section');root.id='pdf-panel';root.hidden=true;
root.innerHTML='<div class="pdf-tools"><input type="file" accept=".pdf" multiple id="pdf-files"><button id="pdf-prev">‹</button><input id="pdf-page" type="number" min="1" value="1"><span id="pdf-count"></span><button id="pdf-next">›</button><button id="pdf-minus">−</button><button id="pdf-plus">+</button><input id="pdf-query" placeholder="Componente ou NET"><button id="pdf-find">Buscar</button><button id="pdf-close">Ocultar</button></div><div id="pdf-tabs"></div><div id="pdf-status" role="status"></div><div id="pdf-results"></div><div id="pdf-scroll"><div id="pdf-sheet"><canvas id="pdf-canvas"></canvas><div id="pdf-links"></div></div></div>';
document.querySelector('main').append(root);
const toggle=document.createElement('button');toggle.textContent='Esquemas PDF';document.querySelector('header').append(toggle);
const main=document.querySelector('main');
const view=document.createElement('select');
view.setAttribute('aria-label','Área de trabalho');
for(const [value,label] of [['board','Boardview'],['pdf','PDF'],['both','Boardview + PDF']])view.add(new Option(label,value));
toggle.after(view);
const panels=document.createElement('button');
panels.textContent='Painéis da placa';
view.after(panels);
function showBoardPanels(show){
 main.classList.toggle('board-panels-hidden',!show);
 panels.setAttribute('aria-pressed',String(show));
 localStorage.setItem('upstation-board-panels',String(show));
}
showBoardPanels(localStorage.getItem('upstation-board-panels')!=='false');
panels.onclick=()=>showBoardPanels(main.classList.contains('board-panels-hidden'));
function setMode(mode){
 view.value=mode;root.hidden=mode==='board';panels.hidden=mode==='pdf';$('board-settings').hidden=mode==='pdf';if(mode==='pdf'){$('board-options').hidden=true;$('board-settings').setAttribute('aria-expanded','false');}
 main.classList.toggle('pdf-open',mode==='both');
 main.classList.toggle('pdf-only',mode==='pdf');
 localStorage.setItem('upstation-view',mode);
}
const divider=document.createElement('div');divider.id='reader-divider';divider.tabIndex=0;divider.setAttribute('role','separator');divider.setAttribute('aria-label','Ajustar divisão entre leitores');main.append(divider);
let split=50;try{const n=Number(localStorage.getItem('upstation-reader-split'));if(n>=20&&n<=80)split=n;}catch{}
function applySplit(){main.style.setProperty('--reader-board',split+'fr');main.style.setProperty('--reader-pdf',(100-split)+'fr');divider.setAttribute('aria-valuenow',String(Math.round(split)));divider.setAttribute('aria-valuemin','20');divider.setAttribute('aria-valuemax','80');divider.setAttribute('aria-orientation',innerWidth<=650?'horizontal':'vertical');try{localStorage.setItem('upstation-reader-split',String(split));}catch{}}
function moveDivider(e){const b=main.getBoundingClientRect(),vertical=innerWidth<=650;const available=vertical?b.height-(main.classList.contains('board-panels-hidden')?0:main.querySelector('.right').offsetHeight):b.width-(innerWidth>1100&&!main.classList.contains('board-panels-hidden')?main.querySelector('.right').offsetWidth:0);if(available>0)split=Math.max(20,Math.min(80,100*(vertical?e.clientY-b.top:e.clientX-b.left)/available));applySplit();}
divider.onpointerdown=e=>{divider.setPointerCapture(e.pointerId);moveDivider(e);};divider.onpointermove=e=>{if(divider.hasPointerCapture(e.pointerId))moveDivider(e);};divider.onkeydown=e=>{if(['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].includes(e.key)){e.preventDefault();split=Math.max(20,Math.min(80,split+(['ArrowLeft','ArrowUp'].includes(e.key)?-5:5)));applySplit();}};window.addEventListener('resize',applySplit);applySplit();
const initialMode=localStorage.getItem('upstation-view');
setMode(['board','pdf','both'].includes(initialMode)?initialMode:'board');
view.onchange=()=>{setMode(view.value);savePdfState();};
toggle.onclick=()=>{setMode(root.hidden?'both':'board');savePdfState();};
$('pdf-close').onclick=()=>toggle.click();
const status=t=>$('pdf-status').textContent=t;
async function engine(){if(!pdfjs){pdfjs=await import('./vendor/pdfjs/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;}return pdfjs;}
function tabbar(){const box=$('pdf-tabs');box.replaceChildren();for(const t of tabs){const b=document.createElement('button');b.textContent=t.name;b.classList.toggle('active',t===active);b.onclick=()=>{active=t;tabbar();render();savePdfState();};const x=document.createElement('button');x.textContent='×';x.title='Fechar '+t.name;x.onclick=async()=>{const i=tabs.indexOf(t);tabs.splice(i,1);if(active===t){active=tabs[Math.max(0,i-1)]||null;await render();}await t.doc.destroy();tabbar();savePdfState();};box.append(b,x);}}

const linked=(t,hash)=>Boolean(hash&&t?.associations?.includes(hash));
function addAssociation(t,hash){if(hash){t.associations=[...new Set([...(t.associations||[]),hash])];boardPdfChoices.set(hash,t.hash);}}
let pageWords=[];
async function showPdfLinks(p,v,seq){
 try{
  const text=await p.getTextContent();
  if(seq!==generation)return;
  const lib=await engine();if(seq!==generation)return;
  pageWords=text.items.filter(x=>typeof x.str==='string'&&x.str.trim()&&Array.isArray(x.transform)).map(x=>{
   const tr=lib.Util.transform(v.transform,x.transform),h=Math.hypot(tr[2],tr[3]);
   return {term:x.str.trim(),x:tr[4],y:tr[5]-h,w:x.width*v.scale,h,angle:Math.atan2(tr[1],tr[0])};
  });
  renderPdfLinks();
 }catch(e){if(seq===generation)console.warn('Referências PDF:',e.message);}
}
function renderPdfLinks(){
 const links=$('pdf-links');links.replaceChildren();
 updateAssociation();if(!linked(active,activeBoardHash()))return;
 // Only text items that exactly and uniquely match a known reference or alias.
 for(const item of pageWords){
  if(!exactBoardTarget(item.term)||!Number.isFinite(item.w)||item.w<=0||item.h<=0)continue;
  const b=document.createElement('button');
  b.className='pdf-reference-link';b.title='Localizar texto correspondente: '+item.term;
  b.setAttribute('aria-label',b.title);
  Object.assign(b.style,{left:item.x+'px',top:item.y+'px',width:item.w+'px',height:item.h+'px',transform:'rotate('+item.angle+'rad)'});
  b.onclick=()=>{if(exactBoardTarget(item.term,true)){setMode('both');status(active.name+' · Texto correspondente: '+item.term);}};
  links.append(b);
 }
}
window.addEventListener('upstation-board-ready',()=>{
 const hash=activeBoardHash();
 if(hash!==previousBoard){
  if(linked(active,previousBoard))boardPdfChoices.set(previousBoard,active.hash);
  previousBoard=hash;
  if(hash&&!restoringPdfs){
   const preferred=tabs.find(t=>t.hash===boardPdfChoices.get(hash)&&linked(t,hash))||tabs.find(t=>linked(t,hash));
   if(preferred){active=preferred;tabbar();render();savePdfState();}
  }
 }
 renderPdfLinks();
});
const associateButton=document.createElement('button');associateButton.textContent='Vincular PDF à placa';$('pdf-close').before(associateButton);
const associationLabel=document.createElement('small');associationLabel.id='pdf-association';$('pdf-status').after(associationLabel);
function updateAssociation(){const hash=activeBoardHash(),isLinked=linked(active,hash);associateButton.disabled=!active||!hash;associateButton.textContent=isLinked?'Desvincular PDF':'Vincular PDF à placa';for(const b of $('pdf-results').querySelectorAll('[data-board-locate]'))b.disabled=!isLinked;associationLabel.textContent=!active?'':isLinked?'PDF vinculado à placa atual':active.associations?.length?'PDF associado a outra placa; vínculo atual ausente':'PDF independente; vincule à placa para navegação cruzada.';}
associateButton.onclick=()=>{const hash=activeBoardHash();if(!active||!hash)return;if(linked(active,hash)){active.associations=active.associations.filter(h=>h!==hash);if(boardPdfChoices.get(hash)===active.hash)boardPdfChoices.delete(hash);}else addAssociation(active,hash);renderPdfLinks();savePdfState();};

async function render(){const seq=++generation;const previous=task;if(previous){previous.cancel();try{await previous.promise;}catch{}}if(seq!==generation)return;const t=active,c=$('pdf-canvas');pageWords=[];$('pdf-links').replaceChildren();$('pdf-results').replaceChildren();if(!t){c.width=c.height=0;updateAssociation();return;}try{const p=await t.doc.getPage(t.page);if(seq!==generation)return;const v=p.getViewport({scale:t.scale});const ratio=Math.min(devicePixelRatio||1,2);c.width=Math.ceil(v.width*ratio);c.height=Math.ceil(v.height*ratio);c.style.width=v.width+'px';c.style.height=v.height+'px';$('pdf-sheet').style.width=v.width+'px';$('pdf-sheet').style.height=v.height+'px';$('pdf-page').value=t.page;$('pdf-count').textContent='/ '+t.doc.numPages;task=p.render({canvasContext:c.getContext('2d'),viewport:v,transform:[ratio,0,0,ratio,0,0]});await task.promise;if(seq===generation){status(t.name);showNotes();await showPdfLinks(p,v,seq);}}catch(e){if(seq===generation&&e.name!=='RenderingCancelledException')status(e.message);}}
export async function openPdf(file, targetPage = null, restoring = false, scale = 1.25) {
 if(file.size>100*1024*1024)throw Error('PDF acima de 100 MB');
 if(!restoring&&root.hidden)setMode('both');
 status('Abrindo '+file.name);
 const data=new Uint8Array(await file.arrayBuffer());
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
 const existing=tabs.find(tab=>tab.hash===hash);
 if(existing){active=existing;if(targetPage)page(targetPage);tabbar();await render();if(!restoring)savePdfState();return;}
 const lib=await engine();
 const loading=lib.getDocument({data,isEvalSupported:false,enableXfa:false,cMapUrl:new URL('./vendor/pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',import.meta.url).href});
 let doc;
 try{doc=await loading.promise;}catch(error){await loading.destroy();throw error;}
 active={name:file.name,file,doc,page:Math.max(1,Math.min(doc.numPages,targetPage||1)),scale,hash,associations:[]};
 try{const links=JSON.parse(localStorage.getItem('upstation-pdf-links:'+hash)||'[]');if(Array.isArray(links))active.associations=links.filter(h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h));}catch{}
 restoreNotes(active);tabs.push(active);tabbar();
 if(!restoring)savePdfState();
 await render();
 if(!restoring)window.dispatchEvent(new CustomEvent('upstation-document-opened',{detail:file}));
}
$('pdf-files').onchange=async e=>{
 const files=[...e.target.files];e.target.value='';
 for(const file of files){try{await openPdf(file);}catch(error){status('PDF: '+error.message);}}
};
function pdfDB(){return new Promise((resolve,reject)=>{
 const req=indexedDB.open('upstation-pdf',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('session');
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});}
function savePdfState(){
 if(restoringPdfs)return;
 for(const t of tabs)try{localStorage.setItem('upstation-pdf-links:'+t.hash,JSON.stringify(t.associations||[]));}catch{}
 const saved={mode:view.value,active:active?.hash,boardChoices:[...boardPdfChoices],tabs:tabs.map(({file,page,scale,associations})=>({file,page,scale,associations}))};
 pdfDB().then(db=>{
  const tx=db.transaction('session','readwrite');tx.objectStore('session').put(saved,'tabs');
  tx.oncomplete=()=>db.close();
  tx.onabort=()=>{db.close();status('Falha ao salvar a sessão PDF');};
 }).catch(error=>status(error.message));
}
async function restorePdfs(){
 const db=await pdfDB();
 const saved=await new Promise((resolve,reject)=>{
  const req=db.transaction('session').objectStore('session').get('tabs');
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 }).finally(()=>db.close());
 if(!saved||tabs.length)return;
 if(!initialMode&&['pdf','both'].includes(saved.mode))setMode(saved.mode);
 restoringPdfs=true;
 for(const pair of saved.boardChoices||[])if(Array.isArray(pair)&&pair.length===2)boardPdfChoices.set(...pair);
 for(const tab of saved.tabs){
  try{await openPdf(tab.file,tab.page,true,tab.scale);if(active&&active.name===tab.file.name&&!localStorage.getItem('upstation-pdf-links:'+active.hash))active.associations=(Array.isArray(tab.associations)?tab.associations:typeof tab.association==='string'?[tab.association]:[]).filter(h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h));}catch(error){status(error.message);}
 }
 restoringPdfs=false;
 const hash=activeBoardHash();active=tabs.find(t=>t.hash===boardPdfChoices.get(hash)&&linked(t,hash))||tabs.find(t=>hash&&linked(t,hash))||tabs.find(tab=>tab.hash===saved.active)||active;tabbar();await render();
}
export function showEquipmentMode(mode,association){
 if(active&&mode!=='board'&&association)addAssociation(active,association);
 setMode(mode);renderPdfLinks();savePdfState();
}
function page(n){if(active&&Number.isFinite(n)){active.page=Math.max(1,Math.min(active.doc.numPages,Math.trunc(n)));render();savePdfState();}}
$('pdf-prev').onclick=()=>page(active?.page-1);$('pdf-next').onclick=()=>page(active?.page+1);$('pdf-page').onchange=e=>page(Number(e.target.value));
function zoom(f){if(active){active.scale=Math.max(.25,Math.min(4,active.scale*f));render();savePdfState();}}
$('pdf-minus').onclick=()=>zoom(.8);$('pdf-plus').onclick=()=>zoom(1.25);
let searchSeq=0;$('pdf-find').onclick=async()=>{const t=active,q=$('pdf-query').value.trim().toLowerCase(),seq=++searchSeq,box=$('pdf-results');box.replaceChildren();if(!t||!q)return;try{let hits=0;for(let i=1;i<=t.doc.numPages;i++){if(seq!==searchSeq||active!==t)return;const p=await t.doc.getPage(i),text=await p.getTextContent();const joined=text.items.map(x=>x.str||'').join(' ');const at=joined.toLowerCase().indexOf(q);if(at>=0){hits++;const b=document.createElement('button');b.textContent='Pág. '+i+' · '+joined.slice(Math.max(0,at-35),at+q.length+45);b.onclick=()=>page(i);const locate=document.createElement('button');locate.textContent='Buscar no boardview';locate.dataset.boardLocate='true';locate.disabled=!linked(t,activeBoardHash());locate.title=locate.disabled?'Vincule o PDF à placa atual antes de localizar.':'';locate.onclick=()=>{if(active!==t||!linked(t,activeBoardHash()))return;if(view.value==='pdf')setMode('both');showBoardPanels(true);const input=$('search');input.value=q;input.dispatchEvent(new Event('input'));};box.append(b,locate);}status('Busca '+i+'/'+t.doc.numPages+' · '+hits+' páginas');}}catch(e){status(e.message);}};
$('pdf-query').onkeydown=e=>{if(e.key==='Enter')$('pdf-find').click();};

const fromBoard=document.createElement('button');fromBoard.textContent='Buscar seleção do boardview';fromBoard.onclick=()=>{const q=boardSearchTerm();if(q){$('pdf-query').value=q;$('pdf-find').click();}else status('Digite uma referência ou NET na busca do boardview.');};$('pdf-find').after(fromBoard);

const notesPanel=document.createElement('div');notesPanel.id='pdf-notes';notesPanel.hidden=true;
const notesToggle=document.createElement('button');notesToggle.textContent='Marcadores / notas';$('pdf-close').before(notesToggle);root.insertBefore(notesPanel,$('pdf-scroll'));
notesToggle.onclick=()=>{notesPanel.hidden=!notesPanel.hidden;showNotes();};
function restoreNotes(t){try{t.notes=JSON.parse(localStorage.getItem('upstation-pdf-notes:'+t.hash)||'[]');if(!Array.isArray(t.notes))t.notes=[];}catch{t.notes=[];}}
function saveNotes(t){try{localStorage.setItem('upstation-pdf-notes:'+t.hash,JSON.stringify(t.notes));}catch(e){status('Falha ao salvar notas: '+e.message);}}
function showNotes(){notesPanel.replaceChildren();const t=active;if(!t||notesPanel.hidden)return;const add=document.createElement('button');add.textContent='Adicionar marcador / nota nesta página';add.onclick=async()=>{const label=await askText('Nota da página '+t.page,'');if(label===null)return;t.notes.push({id:crypto.randomUUID(),page:t.page,text:label.trim()||'Marcador'});saveNotes(t);showNotes();};notesPanel.append(add);for(const n of t.notes){const line=document.createElement('div'),go=document.createElement('button'),del=document.createElement('button');go.textContent='Pág. '+n.page+' · '+n.text;go.onclick=()=>page(n.page);del.textContent='×';del.title='Excluir nota';del.onclick=()=>{if(confirm('Excluir esta nota?')){t.notes=t.notes.filter(x=>x.id!==n.id);saveNotes(t);showNotes();}};line.append(go,del);notesPanel.append(line);}}

export async function searchOpenPdfs(term,signal,onResult){
 const query=term.toLowerCase().trim();if(!query)return;
 const openTabs=[...tabs];let hits=0;
 for(const t of openTabs){
  if(signal.aborted)return;
  for(const n of t.notes||[]){if(signal.aborted)return;if(n.text.toLowerCase().includes(query))onResult({label:t.name+' · nota pág. '+n.page+' · '+n.text,open:()=>openPdfResult(t,n.page)});}
  for(let i=1;i<=t.doc.numPages;i++){
   if(signal.aborted||!tabs.includes(t))break;
   const p=await t.doc.getPage(i),text=(await p.getTextContent()).items.map(x=>x.str||'').join(' '),at=text.toLowerCase().indexOf(query);
   if(at>=0){onResult({label:t.name+' · pág. '+i+' · '+text.slice(Math.max(0,at-30),at+query.length+45),open:()=>openPdfResult(t,i)});if(++hits>=200)return;}
  }
 }
}
function openPdfResult(t,p){if(!tabs.includes(t))return;active=t;setMode(activeBoardHash()?'both':'pdf');tabbar();page(p);}
restorePdfs().catch(error=>status('Falha ao restaurar PDFs: '+error.message));

