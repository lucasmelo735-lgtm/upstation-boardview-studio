import {pdfWheelFactor,fixedInspectorWidth} from './navigation.js';
import {archiveLimit,nativeArchiveLimit,archiveOutputLimit,openingLimit,maxDocuments,isTechnicalDocument,isArchive,documentLimit,validateArchiveSelection,MiB} from './archive-utils.js';
import { verifiedPdfState } from './workspace-preferences.js';
import { askText } from './ui-dialog.js';
const standalone=document.body.dataset.pdfWindow==='true';
if(standalone)window.opener=null;
const boardAPI=standalone?null:await import('./app.js');
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('upstation-pdf-workspace-v2:'+new URL('./',location.href).pathname):null;
const windowId=standalone?new URLSearchParams(location.search).get('id'):null;
let remoteBoard={hash:'',term:''};
const boardPdfSearchTerm=()=>standalone?remoteBoard.term:boardAPI.boardPdfSearchTerm();
const activeBoardHash=()=>standalone?remoteBoard.hash:boardAPI.activeBoardHash();
const exactBoardTarget=(term,activate=false)=>standalone?false:boardAPI.exactBoardTarget(term,activate);
const main=document.querySelector('main');
// Local PDF reader. PDF.js distribution must be installed by the desktop build.
const $=id=>document.getElementById(id);
const tabs=[];let renderQueue=Promise.resolve(),pdfWriteQueue=Promise.resolve(),pdfPendingSave=null,pdfWriteBusy=false;let active=null, generation=0, pdfjs, viewer, eventBus, linkService, findController, readerReady, viewReady=false;
const boardPdfChoices=new Map();let previousBoard='',restoringPdfs=false,layoutInitialized=false,layoutTimer;
const root=document.createElement('section');root.id='pdf-panel';root.hidden=true;
root.innerHTML=`<div id="pdf-chrome">
<div class="pdf-tabstrip">
<label class="file pdf-icon pdf-open-file" title="Abrir PDF" aria-label="Abrir PDF">＋<input type="file" accept=".pdf,application/pdf" multiple id="pdf-files" aria-label="Abrir PDF"></label>
<div id="pdf-tabs" aria-label="Documentos PDF abertos"></div>
<button id="pdf-tools-toggle" class="pdf-icon" title="Ocultar ferramentas do PDF" aria-label="Ocultar ferramentas do PDF">▴</button>
<button id="pdf-close" class="pdf-icon" title="Fechar esquema atual" aria-label="Fechar esquema atual">×</button>
</div>
<div class="pdf-tools pdf-primary">
<div class="pdf-nav-group"><button id="pdf-prev" class="pdf-icon" title="Página anterior" aria-label="Página anterior">‹</button><input id="pdf-page" type="number" min="1" value="1" aria-label="Página"><span id="pdf-count"></span><button id="pdf-next" class="pdf-icon" title="Próxima página" aria-label="Próxima página">›</button></div>
<div class="pdf-nav-group pdf-zoom-group"><button id="pdf-minus" class="pdf-icon" title="Reduzir zoom" aria-label="Reduzir zoom">−</button><span id="pdf-zoom">—</span><button id="pdf-plus" class="pdf-icon" title="Aumentar zoom" aria-label="Aumentar zoom">+</button></div>
<div class="pdf-primary-actions"><button id="pdf-search-toggle" class="pdf-icon pdf-search-icon" title="Buscar no PDF (Ctrl+F)" aria-label="Buscar no PDF" aria-expanded="false"><span aria-hidden="true"></span></button></div>
</div>
</div>
<button id="pdf-show-tools" class="pdf-icon" title="Restaurar ferramentas do PDF" aria-label="Restaurar ferramentas do PDF" hidden>▾</button>
<div id="pdf-searchbar" class="pdf-tools pdf-search-tools" hidden>
<input id="pdf-query" placeholder="Buscar texto (Ctrl+F)" aria-label="Buscar texto no PDF"><button id="pdf-find" title="Buscar" aria-label="Executar busca no PDF">⌕</button>
<span id="pdf-match-term" hidden></span><button id="pdf-find-prev" class="pdf-icon" title="Ocorrência anterior (Shift+F3)" aria-label="Ocorrência anterior">‹</button>
<button id="pdf-occurrences" title="Lista de páginas encontradas" aria-label="Lista de páginas encontradas" aria-expanded="false"><span id="pdf-find-count"></span></button>
<button id="pdf-find-next" class="pdf-icon" title="Próxima ocorrência (F3)" aria-label="Próxima ocorrência">›</button><div id="pdf-results"></div>
<button id="pdf-search-close" class="pdf-icon" title="Recolher pesquisa" aria-label="Recolher pesquisa">×</button></div>
<div id="pdf-occurrence-popover" hidden></div>
<div id="pdf-status" role="status" class="pdf-quiet"></div>
<div id="pdf-reader-body"><aside id="pdf-sidebar" hidden></aside><div id="pdf-view-host"><div id="pdf-scroll" tabindex="0" aria-label="Leitor de PDF"><div id="pdf-pages" class="pdfViewer"></div></div><div id="pdf-empty">Arraste um esquema PDF aqui ou clique em Abrir PDF.</div></div></div>
<div id="pdf-menu-staging" hidden>
<label for="pdf-fit">Ajuste de zoom</label><select id="pdf-fit" aria-label="Zoom"><option value="">Zoom manual</option><option value="page-width">Ajustar largura</option><option value="page-fit">Página inteira</option><option value="1">100%</option></select>
<button id="pdf-hand" aria-pressed="false" title="Ferramenta mão (Espaço temporariamente)">Mão</button><button id="pdf-rotate" title="Girar 90°">Girar 90°</button>
<button id="pdf-region" aria-pressed="false" title="Selecionar área de uma página para capturar">Capturar região</button><button id="pdf-copy-image" disabled>Copiar imagem</button><button id="pdf-save-image">Salvar PNG</button><button id="pdf-full">Tela cheia</button><button id="pdf-detach" title="Abrir cópia em janela independente">Nova janela</button><button id="pdf-hide" title="Ocultar, mantendo o documento aberto">Ocultar leitor PDF</button>
<label><input type="checkbox" id="pdf-whole">Palavra inteira</label><label><input type="checkbox" id="pdf-case">Maiúsc./minúsc.</label>
<button id="pdf-outline">Sumário</button><button id="pdf-thumbs">Páginas</button><button id="pdf-dark" aria-pressed="false">Papel escuro</button><button id="pdf-return" title="Restaurar página, zoom e posição de antes da pesquisa" disabled>Voltar ao ponto antes da busca</button>
<button id="pdf-back" title="Voltar à página anterior">Página anterior no histórico</button><button id="pdf-forward" title="Avançar na navegação">Próxima página no histórico</button>
</div>`;
const pdfTools=document.createElement('details');pdfTools.className='pdf-extra-tools';
const pdfToolsSummary=document.createElement('summary');pdfToolsSummary.textContent='⋯';pdfToolsSummary.title='Ferramentas do PDF';pdfToolsSummary.setAttribute('aria-label','Ferramentas do PDF');pdfTools.append(pdfToolsSummary);
const pdfToolsBody=document.createElement('div');pdfToolsBody.className='pdf-extra-tools-body';pdfToolsBody.setAttribute('popover','manual');
const menuSections=[['Visualização',['pdf-fit','pdf-hand','pdf-rotate','pdf-dark','pdf-full','pdf-hide']],['Navegação',['pdf-return','pdf-back','pdf-forward','pdf-outline','pdf-thumbs']],['Pesquisa',['pdf-whole','pdf-case']],['Documento',['pdf-detach','pdf-region','pdf-copy-image','pdf-save-image']]];
const pdfMenuGroups=new Map();
for(const [name,ids] of menuSections){const section=document.createElement('section'),title=document.createElement('h3');title.textContent=name;section.append(title);pdfMenuGroups.set(name,section);for(const id of ids){const node=root.querySelector('#'+id);section.append(node.matches('input[type=checkbox]')?node.closest('label'):node);}pdfToolsBody.append(section);}
root.querySelector('#pdf-menu-staging').remove();
pdfToolsBody.addEventListener('click',e=>{if(e.target.closest('button')&&!['pdf-copy-image','pdf-save-image'].includes(e.target.id))pdfTools.open=false;});
pdfTools.append(pdfToolsBody);root.querySelector('.pdf-tabstrip').insertBefore(pdfTools,root.querySelector('#pdf-tools-toggle'));
function positionCompactPdfTools(){
 if(!pdfTools.open){if(pdfToolsBody.matches(':popover-open'))pdfToolsBody.hidePopover();return;}
 if(!pdfToolsBody.matches(':popover-open'))pdfToolsBody.showPopover();
 const r=pdfToolsSummary.getBoundingClientRect();
 pdfToolsBody.style.left=Math.max(6,Math.min(r.right-pdfToolsBody.offsetWidth,innerWidth-pdfToolsBody.offsetWidth-6))+'px';
 pdfToolsBody.style.top=Math.max(6,Math.min(r.bottom+4,innerHeight-pdfToolsBody.offsetHeight-6))+'px';
}
pdfTools.addEventListener('toggle',positionCompactPdfTools);
window.addEventListener('resize',positionCompactPdfTools);
document.addEventListener('pointerdown',e=>{if(!pdfTools.contains(e.target))pdfTools.open=false;});
document.addEventListener('keydown',e=>{if(e.key==='Escape')pdfTools.open=false;});
main.append(root);
let cleanMode=localStorage.getItem(standalone?'upstation-pdf-clean-window':'upstation-pdf-clean')==='true',searchMode='closed';
function setSearchMode(mode,focus=false){
 searchMode=mode;
 const bar=$('pdf-searchbar'),compact=mode==='compact';
 bar.hidden=mode==='closed';bar.classList.toggle('pdf-compact-search',compact);
 $('pdf-match-term').hidden=!compact;$('pdf-match-term').textContent=$('pdf-query').value;
 $('pdf-query').hidden=compact;$('pdf-find').hidden=compact;
 $('pdf-search-toggle').setAttribute('aria-expanded',String(mode!=='closed'));
 const ret=$('pdf-return-inline');
 if(ret){if(cleanMode&&mode!=='closed')$('pdf-search-close').before(ret);else $('pdf-search-toggle').before(ret);}
 if(mode==='closed'){closeOccurrenceList();}
 if(focus){$('pdf-query').focus();$('pdf-query').select();}
}
function setCleanMode(on,persist=true){
 cleanMode=!!on;root.classList.toggle('pdf-clean',cleanMode);$('pdf-chrome').hidden=cleanMode;$('pdf-show-tools').hidden=!cleanMode;
 if(cleanMode){pdfTools.open=false;positionCompactPdfTools();$('pdf-sidebar').hidden=true;stopThumbs();if(typeof notesPanel!=='undefined')notesPanel.hidden=true;setSearchMode('closed');}
 else if(searchMode==='compact')setSearchMode('full');
 if(persist)localStorage.setItem(standalone?'upstation-pdf-clean-window':'upstation-pdf-clean',String(cleanMode));
 if(viewReady&&viewer)requestAnimationFrame(()=>{if(viewReady&&active?.fit)viewer.currentScaleValue=active.fit;viewer.update();});
}
$('pdf-tools-toggle').onclick=()=>{setCleanMode(true);$('pdf-show-tools').focus({preventScroll:true});};
$('pdf-show-tools').onclick=()=>{setCleanMode(false);$('pdf-tools-toggle').focus({preventScroll:true});};
$('pdf-search-toggle').onclick=()=>searchMode==='closed'?setSearchMode('full',true):setSearchMode('closed');
$('pdf-search-close').onclick=()=>{setSearchMode('closed');$('pdf-scroll').focus({preventScroll:true});};

const toggle=document.createElement('button');toggle.textContent='Esquemas PDF';document.querySelector('header').append(toggle);toggle.hidden=standalone;
const view=document.createElement('select');
view.setAttribute('aria-label','Área de trabalho');
for(const [value,label] of [['board','Placa'],['both','Dividido'],['pdf','Esquema']])view.add(new Option(label,value));
toggle.after(view);
const panels=document.createElement('button');
panels.textContent='Painéis da placa';
view.after(panels);
// One inspector DOM, three presentation modes. Technical state stays intact.
const inspector=main.querySelector('.right');
const inspectorModeKey='upstation-inspector-mode',inspectorRectKey='upstation-inspector-float',fixedWidthKey='upstation-inspector-fixed-width';
let inspectorMode='fixed',lastExpanded='fixed',floatRect={x:null,y:10,w:295,h:440,opacity:1};
try{const saved=JSON.parse(localStorage.getItem(inspectorRectKey)||'{}');for(const k of Object.keys(floatRect))if(Number.isFinite(saved[k]))floatRect[k]=saved[k];const last=localStorage.getItem('upstation-inspector-expanded');if(last==='floating')lastExpanded=last;}catch{}
const inspectorControl=document.createElement('select');inspectorControl.id='inspector-mode';inspectorControl.setAttribute('aria-label','Modo do painel da placa');
for(const [value,label] of [['fixed','Fixo'],['floating','Flutuante'],['collapsed','Recolhido']])inspectorControl.add(new Option(label,value));
panels.after(inspectorControl);inspectorControl.hidden=standalone;
const fixedResize=document.createElement('div');fixedResize.id='inspector-fixed-resize';fixedResize.tabIndex=0;fixedResize.setAttribute('role','separator');fixedResize.setAttribute('aria-label','Ajustar largura do painel');fixedResize.setAttribute('aria-orientation','vertical');fixedResize.title='Arraste para ajustar a largura; clique duplo restaura o padrão';
let preferredFixedWidth=320;try{const n=Number(localStorage.getItem(fixedWidthKey));if(n>=260&&n<=10000)preferredFixedWidth=n;}catch{}
function applyFixedWidth(){
 if(!inspector||standalone)return;
 const wide=innerWidth>650&&(!main.classList.contains('pdf-open')||innerWidth>1100);
 const available=main.clientWidth||innerWidth,width=fixedInspectorWidth(preferredFixedWidth,available);
 main.style.setProperty('--inspector-fixed-width',width+'px');
 fixedResize.hidden=!(wide&&inspectorMode==='fixed'&&!main.classList.contains('pdf-only'));
 fixedResize.setAttribute('aria-valuemin',String(Math.min(260,Math.floor(available/2))));fixedResize.setAttribute('aria-valuemax',String(Math.floor(available/2)));fixedResize.setAttribute('aria-valuenow',String(width));
}
function setFixedWidth(n,save=true){preferredFixedWidth=fixedInspectorWidth(n,main.clientWidth||innerWidth);applyFixedWidth();if(save)try{localStorage.setItem(fixedWidthKey,String(preferredFixedWidth));}catch{}}
let fixedGesture=null;
fixedResize.addEventListener('pointerdown',e=>{if(e.button!==0||fixedResize.hidden)return;e.preventDefault();fixedGesture={x:e.clientX,w:inspector.getBoundingClientRect().width};fixedResize.setPointerCapture(e.pointerId);});
fixedResize.addEventListener('pointermove',e=>{if(fixedGesture&&fixedResize.hasPointerCapture(e.pointerId))setFixedWidth(fixedGesture.w+fixedGesture.x-e.clientX,false);});
for(const event of ['pointerup','pointercancel','lostpointercapture'])fixedResize.addEventListener(event,()=>{if(fixedGesture){fixedGesture=null;setFixedWidth(preferredFixedWidth);}});
fixedResize.addEventListener('dblclick',()=>{preferredFixedWidth=320;applyFixedWidth();try{localStorage.setItem(fixedWidthKey,'320');}catch{}});
fixedResize.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const cur=inspector.getBoundingClientRect().width;setFixedWidth(e.key==='Home'?260:e.key==='End'?main.clientWidth/2:cur+(e.key==='ArrowLeft'?16:-16));});
const rail=document.createElement('div');rail.id='inspector-rail';rail.hidden=true;rail.setAttribute('aria-label','Atalhos do painel recolhido');
const dragbar=document.createElement('div');dragbar.className='inspector-float-bar';
const dragHandle=document.createElement('button');dragHandle.type='button';dragHandle.textContent='Mover painel';dragHandle.title='Arraste ou use as setas do teclado';
const floatReset=document.createElement('button');floatReset.type='button';floatReset.textContent='Restaurar posição';
const opacity=document.createElement('input');opacity.type='range';opacity.min='.4';opacity.max='1';opacity.step='.05';opacity.value=String(floatRect.opacity);opacity.title='Opacidade do painel flutuante';opacity.setAttribute('aria-label','Opacidade do painel flutuante');
const resizeHandle=document.createElement('button');resizeHandle.type='button';resizeHandle.className='inspector-resize';resizeHandle.textContent='↘';resizeHandle.setAttribute('aria-label','Redimensionar painel flutuante');resizeHandle.title='Arraste ou use as setas do teclado';
function saveFloat(){try{localStorage.setItem(inspectorRectKey,JSON.stringify(floatRect));}catch{}}
function clampFloat(){
 if(!inspector||inspectorMode!=='floating')return;
 const b=main.getBoundingClientRect();if(b.width<2||b.height<2)return;
 const maxW=Math.max(1,b.width-8),maxH=Math.max(1,b.height-8);
 const w=Math.min(maxW,Math.max(Math.min(220,maxW),floatRect.w)),h=Math.min(maxH,Math.max(Math.min(170,maxH),floatRect.h));
 const x=Math.max(4,Math.min(b.width-w-4,floatRect.x??b.width-w-12)),y=Math.max(4,Math.min(b.height-h-4,floatRect.y));
 inspector.style.setProperty('--inspector-x',x+'px');inspector.style.setProperty('--inspector-y',y+'px');inspector.style.setProperty('--inspector-w',w+'px');inspector.style.setProperty('--inspector-h',h+'px');inspector.style.setProperty('--inspector-opacity',Math.max(.4,Math.min(1,floatRect.opacity)));
 return {x,y,w,h};
}
function installFloatGesture(handle,resize){
 let gesture=null;
 handle.addEventListener('pointerdown',e=>{if(inspectorMode!=='floating'||e.button!==0)return;const r=clampFloat();if(!r)return;gesture={...r,px:e.clientX,py:e.clientY};handle.setPointerCapture(e.pointerId);e.preventDefault();});
 handle.addEventListener('pointermove',e=>{if(!gesture||!handle.hasPointerCapture(e.pointerId))return;const dx=e.clientX-gesture.px,dy=e.clientY-gesture.py;Object.assign(floatRect,resize?{w:gesture.w+dx,h:gesture.h+dy}:{x:gesture.x+dx,y:gesture.y+dy});clampFloat();});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(event,()=>{if(gesture){const r=clampFloat();if(r)Object.assign(floatRect,r);gesture=null;saveFloat();}});
 handle.addEventListener('keydown',e=>{const delta={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[e.key];if(!delta||inspectorMode!=='floating')return;e.preventDefault();const r=clampFloat();if(!r)return;Object.assign(floatRect,resize?{w:r.w+delta[0],h:r.h+delta[1]}:{x:r.x+delta[0],y:r.y+delta[1]});Object.assign(floatRect,clampFloat()||{});saveFloat();});
}
function setInspectorMode(mode){
 if(standalone||!inspector)return;
 inspectorMode=['fixed','floating','collapsed'].includes(mode)?mode:'fixed';if(inspectorMode!=='collapsed')lastExpanded=inspectorMode;
 main.classList.toggle('board-panels-hidden',inspectorMode==='collapsed');
 main.classList.toggle('board-panels-floating',inspectorMode==='floating');
 panels.setAttribute('aria-pressed',String(inspectorMode!=='collapsed'));inspectorControl.value=inspectorMode;
 rail.hidden=inspectorMode!=='collapsed';dragbar.hidden=resizeHandle.hidden=inspectorMode!=='floating';
 if(inspectorMode==='floating')clampFloat();applyFixedWidth();
 window.dispatchEvent(new CustomEvent('upstation-inspector-mode',{detail:inspectorMode}));
 try{localStorage.setItem(inspectorModeKey,inspectorMode);localStorage.setItem('upstation-inspector-expanded',lastExpanded);localStorage.setItem('upstation-board-panels',String(inspectorMode!=='collapsed'));}catch{}
 queueEquipmentLayout();
}
function showBoardPanels(show){if(standalone)return;setInspectorMode(show?(inspectorMode==='collapsed'?lastExpanded:inspectorMode):'collapsed');}
if(inspector){
 const minimize=document.createElement('button');minimize.type='button';minimize.textContent='−';minimize.title='Recolher painel';minimize.setAttribute('aria-label','Recolher painel flutuante');minimize.onclick=()=>setInspectorMode('collapsed');
 dragbar.append(dragHandle,floatReset,opacity,minimize);inspector.prepend(dragbar);inspector.append(resizeHandle);main.append(fixedResize);
 for(const bar of [dragbar,inspector.querySelector('.inspector-header'),inspector.querySelector('.inspector-tabs')])bar?.addEventListener('dblclick',e=>{if(!e.target.closest('button,input,select,textarea'))setInspectorMode(inspectorMode==='floating'?'fixed':'floating');});
 for(const [key,short,label] of [['pads','P','Pads'],['nets','N','NETs'],['measurements','V','Medições'],['diagnostic','D','Diagnóstico']]){
  const b=document.createElement('button');b.type='button';b.textContent=short;b.title=label;b.setAttribute('aria-label','Exibir painel: '+label);
  b.onclick=()=>{showBoardPanels(true);document.getElementById('tab-'+key)?.click();};rail.append(b);
 }
 main.querySelector('#viewport')?.append(rail);
 installFloatGesture(dragHandle,false);installFloatGesture(resizeHandle,true);
 floatReset.onclick=()=>{floatRect={x:null,y:10,w:295,h:440,opacity:1};opacity.value='1';clampFloat();saveFloat();};
 opacity.oninput=()=>{floatRect.opacity=Number(opacity.value);clampFloat();saveFloat();};
 new ResizeObserver(()=>{clampFloat();applyFixedWidth();}).observe(main);
 inspectorControl.onchange=()=>setInspectorMode(inspectorControl.value);
 window.addEventListener('upstation-show-inspector',()=>showBoardPanels(true));
 window.addEventListener('keydown',e=>{if(e.altKey&&e.key.toLowerCase()==='i'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();showBoardPanels(inspectorMode==='collapsed');}});
 setInspectorMode(localStorage.getItem(inspectorModeKey)||(localStorage.getItem('upstation-board-panels')==='false'||innerWidth<=650?'collapsed':'fixed'));
}
view.hidden=standalone;
panels.onclick=()=>showBoardPanels(inspectorMode==='collapsed');
function setMode(mode){
 if(layoutInitialized&&mode==='board'&&!root.hidden)snapshot();
 if(standalone)mode='pdf';view.value=mode;for(const b of document.querySelectorAll('[data-workspace-mode]'))b.setAttribute('aria-pressed',String(b.dataset.workspaceMode===mode));root.hidden=mode==='board';panels.hidden=standalone||mode==='pdf';inspectorControl.hidden=standalone||mode==='pdf';if(!standalone){for(const id of ['measure-layer','studio-diagnostic']){const control=$(id);if(control)control.hidden=mode==='pdf';}$('board-settings').hidden=false;}
 main.classList.toggle('pdf-open',mode==='both');
 main.classList.toggle('pdf-only',mode==='pdf');applyFixedWidth();window.dispatchEvent(new Event('upstation-workspace-mode'));
 if(!standalone)localStorage.setItem('upstation-view',mode);if(!root.hidden&&viewer)requestAnimationFrame(()=>{if(viewReady&&active?.fit)viewer.currentScaleValue=active.fit;viewer.update();});queueEquipmentLayout();
}
const divider=document.createElement('div');divider.id='reader-divider';divider.tabIndex=0;divider.setAttribute('role','separator');divider.setAttribute('aria-label','Ajustar divisão entre leitores');main.append(divider);
let split=50;try{const n=Number(localStorage.getItem('upstation-reader-split'));if(n>=20&&n<=80)split=n;}catch{}
function applySplit(){main.style.setProperty('--reader-board',split+'fr');main.style.setProperty('--reader-pdf',(100-split)+'fr');divider.setAttribute('aria-valuenow',String(Math.round(split)));divider.setAttribute('aria-valuemin','20');divider.setAttribute('aria-valuemax','80');divider.setAttribute('aria-orientation',innerWidth<=650?'horizontal':'vertical');try{localStorage.setItem('upstation-reader-split',String(split));}catch{}queueEquipmentLayout();}
function moveDivider(e){const b=main.getBoundingClientRect(),vertical=innerWidth<=650;const available=vertical?b.height-((main.classList.contains('board-panels-hidden')||main.classList.contains('board-panels-floating'))?0:main.querySelector('.right').offsetHeight):b.width-(innerWidth>1100&&!main.classList.contains('board-panels-hidden')&&!main.classList.contains('board-panels-floating')?main.querySelector('.right').offsetWidth:0);if(available>0)split=Math.max(20,Math.min(80,100*(vertical?e.clientY-b.top:e.clientX-b.left)/available));applySplit();}
divider.onpointerdown=e=>{divider.setPointerCapture(e.pointerId);moveDivider(e);};divider.onpointermove=e=>{if(divider.hasPointerCapture(e.pointerId))moveDivider(e);};divider.onkeydown=e=>{if(['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].includes(e.key)){e.preventDefault();split=Math.max(20,Math.min(80,split+(['ArrowLeft','ArrowUp'].includes(e.key)?-5:5)));applySplit();}};window.addEventListener('resize',applySplit);applySplit();layoutInitialized=true;
const initialMode=standalone?'pdf':localStorage.getItem('upstation-view');
setMode(['board','pdf','both'].includes(initialMode)?initialMode:'board');
view.onchange=()=>{setMode(view.value);savePdfState();};
toggle.onclick=()=>{setMode(root.hidden?'both':'board');savePdfState();};
$('pdf-close').onclick=async()=>{if(!standalone){await closePdfTabs(active?[active]:[]);return;}discardWindowSession=true;clearTimeout(saveTimer);try{pdfPendingSave=null;await pdfWriteQueue;await dbDelete(stateKey);await dbDelete('return:'+windowId);forgetWindow(windowId);}catch(e){discardWindowSession=false;status(e.message);return;}window.close();};
$('pdf-hide').onclick=()=>{setMode('board');savePdfState();};$('pdf-hide').hidden=standalone;
if(standalone){$('pdf-close').title='Fechar janela';$('pdf-close').setAttribute('aria-label','Fechar janela');$('pdf-detach').textContent='Reunir ao Studio';}
const status=t=>{const item=$('pdf-status');item.textContent=t;item.classList.toggle('pdf-quiet',t===active?.name||t==='Nenhum PDF aberto'||!t);if(root.hidden&&!standalone)$('status').textContent=t;};
async function engine(){
 if(!pdfjs){pdfjs=await import('./vendor/pdfjs/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;}
 return pdfjs;
}
async function reader(){
 if(!readerReady)readerReady=(async()=>{
  const lib=await engine();globalThis.pdfjsLib=lib;
  const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./vendor/pdfjs/pdf_viewer.css',import.meta.url).href;document.head.append(css);
  await new Promise((resolve,reject)=>{css.onload=resolve;css.onerror=()=>reject(Error('CSS do leitor PDF indisponível'));});
  const ui=await import('./vendor/pdfjs/pdf_viewer.mjs');
  eventBus=new ui.EventBus();linkService=new ui.PDFLinkService({eventBus});linkService.externalLinkEnabled=false;
  findController=new ui.PDFFindController({eventBus,linkService});
  viewer=new ui.PDFViewer({container:$('pdf-scroll'),viewer:$('pdf-pages'),eventBus,linkService,findController,annotationMode:lib.AnnotationMode.ENABLE,annotationEditorMode:lib.AnnotationEditorType.DISABLE,imageResourcesPath:new URL('./vendor/pdfjs/images/',import.meta.url).href,maxCanvasPixels:16*1024*1024,enablePermissions:true});
  linkService.setViewer(viewer);
  eventBus.on('pagesinit',()=>{if(!active||viewer.pdfDocument!==active.doc)return;const t=active,savedScroll=t.scroll;viewer.pagesRotation=t.rotation||0;viewer.currentScaleValue=(!root.hidden&&t.fit)||String(t.scale||1.25);viewer.currentPageNumber=t.page;viewReady=true;t.scale=viewer.currentScale;requestAnimationFrame(()=>{if(active!==t)return;if(savedScroll&&savedScroll.top>=0){$('pdf-scroll').scrollTop=savedScroll.top;$('pdf-scroll').scrollLeft=savedScroll.left||0;}viewer.update();if(t.pendingFind){t.pendingFind=false;dispatchFind();}});updateControls();if(t.query)$('pdf-query').value=t.query;});
  eventBus.on('pagechanging',({pageNumber})=>{if(viewReady&&active){rememberPage(pageNumber);active.page=pageNumber;updateControls();showNotes();queueSave();}});
  eventBus.on('scalechanging',()=>{if(viewReady&&active){active.scale=viewer.currentScale;updateControls();queueSave();}});
  eventBus.on('updateviewarea',()=>{if(viewReady&&active){active.scroll={top:$('pdf-scroll').scrollTop,left:$('pdf-scroll').scrollLeft};queueSave();}});
  eventBus.on('pagerendered',({pageNumber})=>drawHighlights(pageNumber));
  eventBus.on('textlayerrendered',({pageNumber})=>drawHighlights(pageNumber));
  // The pinned PDF.js hook identifies the exact selected text range, rather
  // than guessing its position from the page or a component name.
  eventBus.on('upstationfindtarget',({source,element,pageIndex,matchIndex})=>{
   const t=active,seq=generation,findSeq=searchSeq;
   requestAnimationFrame(()=>{
    if(!viewReady||root.hidden||active!==t||generation!==seq||searchSeq!==findSeq||source!==findController||findController.state?.query!==t.query||findController.selected.pageIdx!==pageIndex||findController.selected.matchIdx!==matchIndex||!element.isConnected)return;
    const target=element.matches('.highlight.selected')?element:element.querySelector('.highlight.selected');
    if(!target)return;
    const box=target.getBoundingClientRect(),area=scroll.getBoundingClientRect();
    if(!box.width||!box.height||!area.width||!area.height)return;
    scroll.scrollLeft+=box.left+box.width/2-(area.left+scroll.clientLeft+scroll.clientWidth/2);
    scroll.scrollTop+=box.top+box.height/2-(area.top+scroll.clientTop+scroll.clientHeight/2);target.classList.add('pdf-match-arrival');
   });
  });
  eventBus.on('updatefindmatchescount',({matchesCount})=>{if(!viewReady)return;$('pdf-find-count').textContent=matchesCount.total?matchesCount.current+' / '+matchesCount.total:'0';refreshOccurrenceList();});
  eventBus.on('updatefindcontrolstate',({state,matchesCount})=>{if(state===1)$('pdf-find-count').textContent='Sem resultados';else if(matchesCount?.total)$('pdf-find-count').textContent=matchesCount.current+' / '+matchesCount.total;});
  return viewer;
 })();
 try{return await readerReady;}catch(error){readerReady=null;throw error;}
}
function snapshot(force=false){
 if(active&&viewReady&&viewer?.pdfDocument===active.doc&&!root.hidden){
  active.page=viewer.currentPageNumber;active.scale=viewer.currentScale;active.rotation=viewer.pagesRotation;active.scroll={top:$('pdf-scroll').scrollTop,left:$('pdf-scroll').scrollLeft};
  if(!standalone&&!restoringPdfs&&(force===true||localStorage.getItem('upstation-save-mode')==='complete'))window.dispatchEvent(new CustomEvent('upstation-pdf-workspace',{detail:{board:activeBoardHash(),state:verifiedPdfState(active,active.hash)}}));
 }
}
export async function restoreEquipmentPdf(state,hash){
 const saved=verifiedPdfState(state,hash);
 if(!active||active.hash!==hash||!saved)return false;
 await renderQueue; if(!active?.doc||active.hash!==hash)return false;
 Object.assign(active,saved,{page:Math.min(saved.page,active.numPages)});
 await render();savePdfState();return true;
}
export function captureEquipmentPdf(){snapshot();}
export function captureEquipmentLayout(){return {board:activeBoardHash(),pdf:active?.hash||null,mode:view.value,split,panels:!main.classList.contains('board-panels-hidden')};}
function queueEquipmentLayout(){
 if(standalone||!layoutInitialized||restoringPdfs)return;
 clearTimeout(layoutTimer);layoutTimer=setTimeout(()=>window.dispatchEvent(new CustomEvent('upstation-equipment-layout',{detail:captureEquipmentLayout()})),120);
}
export function restoreEquipmentLayout(layout){if(standalone||!layout)return;split=layout.split;applySplit();showBoardPanels(layout.panels);setMode(layout.mode);savePdfState();}
export function hasPdfTab(hash){return tabs.some(t=>t.hash===hash);}
export async function closePdfByHash(hash){const t=tabs.find(tab=>tab.hash===hash);if(!t)return false;await closePdfTabs([t]);return true;}
export function finishEquipmentClose(){setMode(activeBoardHash()?'board':active?'pdf':'board');savePdfState();}

window.addEventListener('pagehide',()=>snapshot());
function switchTab(t){snapshot();active=t;tabbar();void render();savePdfState();}
let closingPdf=false;
async function closePdfTabs(targets){
 if(closingPdf||!targets.length)return;
 closingPdf=true;
 try{
  snapshot();const old=active,idx=tabs.indexOf(old);
  for(const t of targets){const i=tabs.indexOf(t);if(i>=0)tabs.splice(i,1);}
  if(!tabs.includes(old)){active=tabs[Math.max(0,Math.min(idx-1,tabs.length-1))]||null;await render();}
  if(!active&&!standalone)setMode('board');
  tabbar();updateControls();clearTimeout(saveTimer);savePdfState();
  const destroyed=await Promise.allSettled(targets.map(t=>releasePdf(t)));
  if(destroyed.some(r=>r.status==='rejected'))status('Um recurso PDF não pôde ser liberado completamente.');
 }finally{closingPdf=false;}
}
function tabbar(){
 const box=$('pdf-tabs');box.replaceChildren();
 for(const t of tabs){
  const group=document.createElement('div');group.className='pdf-tab';group.classList.toggle('active',t===active);
  const b=document.createElement('button');b.textContent=t.name;b.title=t.name;b.setAttribute('aria-pressed',String(t===active));b.onclick=()=>switchTab(t);
  const x=document.createElement('button');x.textContent='×';x.title='Fechar '+t.name;x.setAttribute('aria-label',x.title);x.onclick=()=>void closePdfTabs([t]);
  group.append(b,x);box.append(group);
 }
 if(!standalone&&tabs.length>1){const all=document.createElement('button');all.textContent='Fechar todos';all.onclick=()=>void closePdfTabs([...tabs]);box.append(all);}
 const current=box.querySelector('.pdf-tab.active');if(current)box.scrollLeft=current.offsetLeft-box.offsetLeft;
}
$('pdf-tabs').addEventListener('wheel',e=>{const box=$('pdf-tabs');if(box.scrollWidth>box.clientWidth&&e.deltaY){e.preventDefault();box.scrollLeft+=e.deltaY;}},{passive:false});
const linked=(t,hash)=>Boolean(hash&&t?.associations?.includes(hash));
function addAssociation(t,hash){if(hash){t.associations=[...new Set([...(t.associations||[]),hash])];boardPdfChoices.set(hash,t.hash);persistAssociation(t);}}
export function forgetPdfAssociation(pdf,board){
 const t=tabs.find(t=>t.hash===pdf);
 if(t){t.associations=t.associations.filter(h=>h!==board);persistAssociation(t);}
 else try{const links=JSON.parse(localStorage.getItem('upstation-pdf-links:'+pdf)||'[]');localStorage.setItem('upstation-pdf-links:'+pdf,JSON.stringify(links.filter(h=>h!==board)));}catch{}
 if(boardPdfChoices.get(board)===pdf)boardPdfChoices.delete(board);renderPdfLinks();savePdfState();
}
function persistAssociation(t){try{localStorage.setItem('upstation-pdf-links:'+t.hash,JSON.stringify(t.associations||[]));}catch{}}
function renderPdfLinks(){updateAssociation();}
window.addEventListener('upstation-board-ready',()=>{
 const hash=activeBoardHash();
 if(hash!==previousBoard){
  if(linked(active,previousBoard))boardPdfChoices.set(previousBoard,active.hash);
  previousBoard=hash;
  if(hash&&!restoringPdfs){
   const preferred=tabs.find(t=>t.hash===boardPdfChoices.get(hash)&&linked(t,hash))||tabs.find(t=>linked(t,hash));
   if(preferred&&preferred!==active)switchTab(preferred);
  }
 }
 renderPdfLinks();queueEquipmentLayout();if(!standalone)channel?.postMessage({type:'board',hash:activeBoardHash(),term:boardPdfSearchTerm()});
});
const associateButton=document.createElement('button');associateButton.id='pdf-associate';associateButton.textContent='Vincular PDF à placa';pdfMenuGroups.get('Documento').prepend(associateButton);
if(!standalone)$('pdf-close').disabled=true;
const associationLabel=document.createElement('small');associationLabel.id='pdf-association';associationLabel.className='pdf-quiet';$('pdf-status').after(associationLabel);
function updateAssociation(){const hash=activeBoardHash(),isLinked=linked(active,hash);associateButton.disabled=!active||!hash;associateButton.textContent=isLinked?'Desvincular PDF':'Vincular PDF à placa';for(const b of $('pdf-results').querySelectorAll('[data-board-locate]'))b.disabled=!isLinked;associationLabel.textContent=!active?'':isLinked?'PDF vinculado à placa atual':active.associations?.length?'PDF associado a outra placa; vínculo atual ausente' :'PDF independente; vincule à placa para navegação cruzada.';associateButton.title=associationLabel.textContent;root.dataset.linked=String(isLinked);}
associateButton.onclick=()=>{const hash=activeBoardHash();if(!active||!hash)return;if(linked(active,hash)){active.associations=active.associations.filter(h=>h!==hash);if(boardPdfChoices.get(hash)===active.hash)boardPdfChoices.delete(hash);}else addAssociation(active,hash);persistAssociation(active);renderPdfLinks();savePdfState();};

function updateControls(){
 const t=active;if(!standalone)$('pdf-close').disabled=!t;$('pdf-page').value=t?.page||1;$('pdf-count').textContent=t?.numPages?'/ '+t.numPages:'';$('pdf-zoom').textContent=t?Math.round(t.scale*100)+'%':'—';$('pdf-fit').value=t?.fit||'';$('pdf-empty').hidden=!!t;$('pdf-detach').disabled=!t;$('pdf-back').disabled=!t||!(t.historyIndex>0);$('pdf-forward').disabled=!t||!((t.historyIndex??0)<(t.history?.length||0)-1);$('pdf-return').disabled=!t?.lookupHistory?.length;if($('pdf-return-inline'))$('pdf-return-inline').disabled=$('pdf-return').disabled;
}
async function releasePdf(t){const doc=t.doc;t.doc=null;if(doc)await doc.destroy();}
async function createPdfDocument(data){
 const lib=await engine();
 const loading=lib.getDocument({data,isEvalSupported:false,enableXfa:false,useSystemFonts:true,cMapUrl:new URL('./vendor/pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',import.meta.url).href});
 try{return await loading.promise;}catch(error){await loading.destroy();throw error;}
}
async function ensurePdf(t){if(!t.doc){t.doc=await createPdfDocument(new Uint8Array(await t.file.arrayBuffer()));t.numPages=t.doc.numPages;t.page=Math.max(1,Math.min(t.numPages,t.page));}return t.doc;}
function render(){
 const seq=++generation,t=active;setSearchMode('closed');viewReady=false;resetCapture();stopThumbs();++searchSeq;$('pdf-results').replaceChildren();$('pdf-find-count').textContent='';$('pdf-query').value=t?.query||'';$('pdf-whole').checked=!!t?.whole;$('pdf-case').checked=!!t?.caseSensitive;updateAssociation();updateControls();showNotes();
 const work=renderQueue.catch(()=>{}).then(async()=>{
  if(seq!==generation)return;
  try{
   // Detach viewer before destroying any PDF.js worker/transport.
   viewer?.setDocument(null);linkService?.setDocument(null);$('pdf-sidebar').replaceChildren();
   await Promise.allSettled(tabs.filter(x=>x!==t).map(releasePdf));
   if(seq!==generation)return;
   if(!t){status('Nenhum PDF aberto');return;}
   if(!t.doc)status('Carregando '+t.name);
   await ensurePdf(t);
   if(seq!==generation||active!==t||!tabs.includes(t)){if(active!==t||!tabs.includes(t))await releasePdf(t);return;}
   await reader();if(seq!==generation)return;
   linkService.setDocument(t.doc);viewer.setDocument(t.doc);updateControls();status(t.name);
   if(!$('pdf-sidebar').hidden)void (sidebarMode==='thumbs'?renderThumbnails():renderOutline());
   if(standalone)document.title=t.name+' · UPStation BoardView Studio';
  }catch(e){if(seq===generation)status('PDF: '+e.message);}
 });
 renderQueue=work;return work;
}
let openQueue=Promise.resolve();
export function openPdf(file,targetPage=null,restoring=false,scale=1.25,catalog=true){
 if(restoring)return loadPdf(file,targetPage,restoring,scale);
 const work=openQueue.then(()=>startup).then(()=>loadPdf(file,targetPage,restoring,scale,catalog));
 openQueue=work.catch(()=>{});return work;
}
async function loadPdf(file, targetPage = null, restoring = false, scale = 1.25, catalog=true,expectedHash=null) {
 if(file.size>256*1024*1024)throw Error('PDF acima de 256 MB; use uma versão dividida do arquivo.');
 if(!restoring&&root.hidden)setMode(activeBoardHash()?'both':'pdf');
 snapshot();
 status('Abrindo '+file.name);
 const data=new Uint8Array(await file.arrayBuffer());
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
 if(expectedHash!==null&&hash!==expectedHash)throw Error('PDF em cache não corresponde ao hash da sessão.');
 const existing=tabs.find(tab=>tab.hash===hash);
 if(existing){active=existing;if(targetPage){existing.page=Math.max(1,Math.min(existing.numPages||targetPage,targetPage));existing.scroll=null;}tabbar();if(!restoring){await render();if(active!==existing||!existing.doc)throw Error('PDF não pôde ser reaberto');savePdfState();}return;}
 const doc=await createPdfDocument(data);
 active={name:file.name,file,doc,numPages:doc.numPages,rotation:0,fit:'',query:'',page:Math.max(1,Math.min(doc.numPages,targetPage||1)),scale,hash,associations:[]};
 try{const links=JSON.parse(localStorage.getItem('upstation-pdf-links:'+hash)||'[]');if(Array.isArray(links))active.associations=links.filter(h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h));}catch{}
 restoreNotes(active);tabs.push(active);tabbar();
 if(!restoring){savePdfState();await render();}
 if(!restoring&&!standalone&&catalog)window.dispatchEvent(new CustomEvent('upstation-document-opened',{detail:file}));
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
const stateKey=standalone?'window:'+windowId:'tabs';
let saveTimer;
function queueSave(){clearTimeout(saveTimer);saveTimer=setTimeout(savePdfState,350);}
window.addEventListener('upstation-save-session',()=>savePdfState(true));
if(standalone)window.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();savePdfState(true);}});
function serialise(t){const {file,page,scale,rotation,fit,scroll,associations,query,hash,whole,caseSensitive,numPages}=t;return {file,page,scale,rotation,fit,scroll,associations,query,hash,whole,caseSensitive,numPages};}
async function dbGet(key){const db=await pdfDB();return new Promise((resolve,reject)=>{const req=db.transaction('session').objectStore('session').get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);}).finally(()=>db.close());}
async function dbPut(key,value){const db=await pdfDB();return new Promise((resolve,reject)=>{const tx=db.transaction('session','readwrite');tx.objectStore('session').put(value,key);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);}).finally(()=>db.close());}
async function dbDelete(key){const db=await pdfDB();return new Promise((resolve,reject)=>{const tx=db.transaction('session','readwrite');tx.objectStore('session').delete(key);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);}).finally(()=>db.close());}
const pdfCacheNotice=document.createElement('small');pdfCacheNotice.id='pdf-cache-notice';pdfCacheNotice.hidden=true;$('pdf-status').after(pdfCacheNotice);
function cacheablePdfTabs(list,preferred){
 const ranked=[...list].sort((a,b)=>Number(b===preferred)-Number(a===preferred)),keep=new Set();let bytes=0;
 for(const t of ranked){if(keep.size>=12||bytes+t.file.size>512*MiB)continue;keep.add(t);bytes+=t.file.size;}
 return list.filter(t=>keep.has(t));
}
const savedPdfViews=new Map();let lastPdfStateSignature='';
function savePdfState(force=false){
 if(restoringPdfs||(standalone&&discardWindowSession))return;
 snapshot(force===true);
 const cached=cacheablePdfTabs(tabs,active),omitted=tabs.length-cached.length;
 pdfCacheNotice.hidden=!omitted;pdfCacheNotice.textContent=omitted?omitted+' PDF(s) permanecem abertos, mas fora da recuperação automática (12 abas / 512 MiB).':'';
 const full=force===true||localStorage.getItem('upstation-save-mode')==='complete';
 const savedTabs=cached.map(t=>{
  const raw=serialise(t);
  if(full){const {file,associations,...state}=raw;savedPdfViews.set(t.hash,state);return raw;}
  const saved=savedPdfViews.get(t.hash)||{page:1,scale:1.25,rotation:0,fit:'',scroll:null,query:'',whole:false,caseSensitive:false};
  return {...raw,...saved,file:raw.file,hash:raw.hash,associations:raw.associations,numPages:raw.numPages};
 });
 const next={mode:view.value,active:active?.hash,boardChoices:[...boardPdfChoices].slice(-2000),tabs:savedTabs};
 const signature=JSON.stringify({...next,tabs:next.tabs.map(({file,...rest})=>rest)});
 if(signature===lastPdfStateSignature)return;
 lastPdfStateSignature=signature;pdfPendingSave=next;
 if(!pdfWriteBusy){
  pdfWriteBusy=true;pdfWriteQueue=(async()=>{try{while(pdfPendingSave){const saved=pdfPendingSave;pdfPendingSave=null;await dbPut(stateKey,saved);}}catch(error){lastPdfStateSignature='';status('Falha ao salvar sessão PDF: '+error.message);}finally{pdfWriteBusy=false;}})();
 }
 queueEquipmentLayout();
}
async function restorePdfs(){
 let saved=await dbGet(stateKey);
 if(standalone&&!saved){for(let i=0;i<50&&!saved;i++){await new Promise(r=>setTimeout(r,100));saved=await dbGet(stateKey);}}
 if(!saved||tabs.length){if(standalone)status('Não foi possível carregar o PDF da janela principal.');return;}
 if(!initialMode&&['pdf','both'].includes(saved.mode))setMode(saved.mode);
 restoringPdfs=true;
 const isHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 for(const pair of Array.isArray(saved.boardChoices)?saved.boardChoices.slice(0,2000):[])if(Array.isArray(pair)&&pair.length===2&&pair.every(isHash))boardPdfChoices.set(...pair);
 const entries=(Array.isArray(saved.tabs)?saved.tabs:[]).filter(t=>t?.file instanceof File&&t.file.size<=256*MiB&&verifiedPdfState(t,t?.hash));
 const bounded=cacheablePdfTabs(entries,entries.find(t=>t.hash===saved.active));
 let skipped=entries.length-bounded.length;
 for(const tab of bounded){
  try{
   if(tabs.some(t=>t.hash===tab.hash))continue;
   const state=verifiedPdfState(tab,tab.hash),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await tab.file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
   if(state.hash!==hash){skipped++;continue;}
   const t={name:tab.file.name,file:tab.file,doc:null,numPages:Number.isSafeInteger(tab.numPages)&&tab.numPages>0?tab.numPages:null,...state,associations:[]};
   try{const links=JSON.parse(localStorage.getItem('upstation-pdf-links:'+hash)||'null');t.associations=(Array.isArray(links)?links:Array.isArray(tab.associations)?tab.associations:typeof tab.association==='string'?[tab.association]:[]).filter(isHash);}catch{}
   restoreNotes(t);tabs.push(t);const {file,associations,...savedView}=serialise(t);savedPdfViews.set(t.hash,savedView);
  }catch(error){skipped++;}
 }
 restoringPdfs=false;
 const hash=activeBoardHash();active=tabs.find(t=>t.hash===boardPdfChoices.get(hash)&&linked(t,hash))||tabs.find(t=>hash&&linked(t,hash))||tabs.find(tab=>tab.hash===saved.active)||tabs.at(-1)||null;tabbar();await render();if(skipped)status(skipped+' documento(s) do cache não recuperados; reabra os originais.');queueEquipmentLayout();
}
export function showEquipmentMode(mode,association){
 if(active&&mode!=='board'&&association)addAssociation(active,association);
 setMode(mode);renderPdfLinks();savePdfState();
}
function rememberPage(n){if(!active)return;const t=active;t.history??=[t.page];t.historyIndex??=0;if(historyJump||t.history[t.historyIndex]===n)return;t.history=t.history.slice(0,t.historyIndex+1);t.history.push(n);if(t.history.length>100)t.history.shift();t.historyIndex=t.history.length-1;}
let historyJump=false;
function page(n){if(active?.numPages&&Number.isFinite(n)){n=Math.max(1,Math.min(active.numPages,Math.trunc(n)));rememberPage(n);active.page=n;active.scroll=null;if(viewReady)viewer.currentPageNumber=n;updateControls();showNotes();queueSave();}}
function historyMove(step){const t=active;if(!t?.history)return;const i=t.historyIndex+step;if(i<0||i>=t.history.length)return;historyJump=true;t.historyIndex=i;page(t.history[i]);historyJump=false;updateControls();}
$('pdf-back').onclick=()=>historyMove(-1);$('pdf-forward').onclick=()=>historyMove(1);
$('pdf-prev').onclick=()=>page(active?.page-1);$('pdf-next').onclick=()=>page(active?.page+1);$('pdf-page').onchange=e=>page(Number(e.target.value));$('pdf-page').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();page(Number(e.target.value));$('pdf-scroll').focus();}};
function zoom(f,origin){if(active&&viewReady){active.fit='';viewer.updateScale({scaleFactor:f,origin,drawingDelay:100});updateControls();queueSave();}}
$('pdf-minus').onclick=()=>zoom(.8);$('pdf-plus').onclick=()=>zoom(1.25);
$('pdf-fit').onchange=e=>{if(active&&viewReady&&e.target.value){active.fit=e.target.value;viewer.currentScaleValue=e.target.value;updateControls();queueSave();}};
$('pdf-full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await root.requestFullscreen();}catch(e){status('Tela cheia: '+e.message);}};
$('pdf-rotate').onclick=()=>{if(active&&viewReady){viewer.pagesRotation=(viewer.pagesRotation+90)%360;active.rotation=viewer.pagesRotation;queueSave();}};
const scroll=$('pdf-scroll');
scroll.addEventListener('wheel',e=>{if(e.ctrlKey&&active){e.preventDefault();zoom(pdfWheelFactor(e.deltaY,e.deltaMode,scroll.clientHeight),[e.clientX,e.clientY]);}},{passive:false});
let pinchDistance=0;
function touchDistance(e){return Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);}
scroll.addEventListener('touchstart',e=>{if(e.touches.length===2){pinchDistance=touchDistance(e);e.preventDefault();}},{passive:false});
scroll.addEventListener('touchmove',e=>{if(e.touches.length!==2||!pinchDistance)return;e.preventDefault();const distance=touchDistance(e);if(distance>0){zoom(distance/pinchDistance,[(e.touches[0].clientX+e.touches[1].clientX)/2,(e.touches[0].clientY+e.touches[1].clientY)/2]);pinchDistance=distance;}},{passive:false});
for(const name of ['touchend','touchcancel'])scroll.addEventListener(name,()=>pinchDistance=0);
let hand=false,space=false,drag;
function updateHand(){scroll.classList.toggle('hand-tool',hand||space);$('pdf-hand').setAttribute('aria-pressed',String(hand));}
$('pdf-hand').onclick=()=>{hand=!hand;updateHand();};
scroll.addEventListener('pointerdown',e=>{if(!captureMode&&(e.button===1||e.button===0&&(hand||space))&&active&&e.pointerType==='mouse'){e.preventDefault();drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:scroll.scrollLeft,top:scroll.scrollTop};scroll.setPointerCapture(e.pointerId);}});
scroll.addEventListener('pointerdown',e=>{if(e.button===0&&!e.target.closest('button,input,textarea,select,a')&&!root.contains(document.activeElement))scroll.focus({preventScroll:true});});
scroll.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId){scroll.scrollLeft=drag.left+drag.x-e.clientX;scroll.scrollTop=drag.top+drag.y-e.clientY;}});
for(const name of ['pointerup','pointercancel','lostpointercapture'])scroll.addEventListener(name,()=>drag=null);
// Image export is from the already rendered page, never modifies the source PDF.
let captureMode=false,captureDrag=null,croppedImage=null;
const cropBox=document.createElement('div');cropBox.id='pdf-crop-box';cropBox.hidden=true;root.append(cropBox);
function setCapture(on){captureMode=on;scroll.classList.toggle('capture-tool',on);$('pdf-region').setAttribute('aria-pressed',String(on));if(!on){captureDrag=null;cropBox.hidden=true;}}
function resetCapture(){setCapture(false);croppedImage=null;$('pdf-copy-image').disabled=true;}
$('pdf-region').onclick=()=>{if(viewReady){setCapture(!captureMode);if(captureMode){hand=space=false;updateHand();status('Arraste um retângulo dentro de uma página renderizada.');}}};
function imageBlob(canvas){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Falha ao criar imagem')),'image/png'));}
function exportImage(canvas){return imageBlob(canvas).then(blob=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=(active?.name||'esquema').replace(/\.pdf$/i,'')+'-p'+(active?.page||1)+(croppedImage?'-regiao':'')+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);});}
function cropPoint(e,b){return {x:Math.max(b.left,Math.min(b.right,e.clientX)),y:Math.max(b.top,Math.min(b.bottom,e.clientY))};}
function paintCrop(a,b){Object.assign(cropBox.style,{left:Math.min(a.x,b.x)+'px',top:Math.min(a.y,b.y)+'px',width:Math.abs(a.x-b.x)+'px',height:Math.abs(a.y-b.y)+'px'});cropBox.hidden=false;}
scroll.addEventListener('pointerdown',e=>{if(!captureMode||e.button!==0)return;const canvas=e.target.closest('.page')?.querySelector('.canvasWrapper canvas');if(!canvas||!canvas.width)return;e.preventDefault();e.stopImmediatePropagation();const bounds=canvas.getBoundingClientRect(),start=cropPoint(e,bounds);captureDrag={id:e.pointerId,canvas,bounds,start};scroll.setPointerCapture(e.pointerId);paintCrop(start,start);},true);
scroll.addEventListener('pointermove',e=>{if(captureDrag?.id!==e.pointerId)return;paintCrop(captureDrag.start,cropPoint(e,captureDrag.bounds));});
scroll.addEventListener('pointerup',e=>{const c=captureDrag;if(c?.id!==e.pointerId)return;const end=cropPoint(e,c.bounds),a=c.start,b=c.bounds,sx=c.canvas.width/b.width,sy=c.canvas.height/b.height,x=Math.floor((Math.min(a.x,end.x)-b.left)*sx),y=Math.floor((Math.min(a.y,end.y)-b.top)*sy),w=Math.min(c.canvas.width-x,Math.round(Math.abs(a.x-end.x)*sx)),h=Math.min(c.canvas.height-y,Math.round(Math.abs(a.y-end.y)*sy));setCapture(false);if(w<2||h<2){status('Região muito pequena.');return;}const img=document.createElement('canvas');img.width=w;img.height=h;img.getContext('2d').drawImage(c.canvas,x,y,w,h,0,0,w,h);croppedImage=img;$('pdf-copy-image').disabled=false;status('Região capturada. Use Copiar imagem ou Salvar PNG.');});
scroll.addEventListener('pointercancel',()=>setCapture(false));window.addEventListener('keydown',e=>{if(e.key==='Escape'&&captureMode)setCapture(false);});
$('pdf-copy-image').onclick=async()=>{if(!croppedImage)return;try{await navigator.clipboard.write([new ClipboardItem({'image/png':imageBlob(croppedImage)})]);status('Região copiada.');}catch(e){status('Não foi possível copiar a imagem; use Salvar PNG.');}};
$('pdf-save-image').onclick=async()=>{const canvas=croppedImage||viewer?.getPageView((active?.page||1)-1)?.div.querySelector('.canvasWrapper canvas');if(!canvas){status('Aguarde a página renderizar.');return;}try{await exportImage(canvas);}catch(e){status(e.message);}};
function pdfFocus(){return !root.hidden&&(standalone||view.value==='pdf'||root.contains(document.activeElement)||root.matches(':hover'));}
window.addEventListener('keydown',e=>{if(e.defaultPrevented||!pdfFocus()||document.activeElement?.closest('dialog[open]'))return;const editing=e.target.matches?.('input,textarea,select,[contenteditable]');if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();const q=selectedText();if(q)$('pdf-query').value=q;setSearchMode('full',true);if(q)runFind();}else if(e.key==='F3'){e.preventDefault();if(searchMode==='closed')setSearchMode(cleanMode?'compact':'full');findAgain(e.shiftKey);}else if(e.key==='Escape'&&searchMode!=='closed'&&!captureMode){setSearchMode('closed');scroll.focus({preventScroll:true});}else if(e.altKey&&e.key==='ArrowLeft'&&!editing&&active?.lookupHistory?.length){e.preventDefault();returnLookup();}else if(e.code==='Space'&&!editing&&!e.target.matches?.('button')){e.preventDefault();space=true;updateHand();}});
window.addEventListener('keyup',e=>{if(e.code==='Space'){space=false;updateHand();}});window.addEventListener('blur',()=>{space=false;drag=null;updateHand();});
$('pdf-dark').onclick=()=>{const enabled=root.classList.toggle('pdf-dark');$('pdf-dark').setAttribute('aria-pressed',String(enabled));localStorage.setItem('upstation-pdf-dark',String(enabled));};
if(localStorage.getItem('upstation-pdf-dark')==='true'){root.classList.add('pdf-dark');$('pdf-dark').setAttribute('aria-pressed','true');}
let searchSeq=0;
function rememberLookup(t){
 if(t!==active)return;
 snapshot();const saved=verifiedPdfState(t,t.hash);if(!saved)return;
 const list=t.lookupHistory??=[];
 if(JSON.stringify(list.at(-1))!==JSON.stringify(saved)){list.push(saved);if(list.length>30)list.shift();}
 updateControls();
}
function returnLookup(){
 if(!active?.lookupHistory?.length)return;
 clearTimeout(syncTimer);
 const saved=active.lookupHistory.pop();active.pendingFind=false;Object.assign(active,saved);
 // Reopening the same in-memory PDF resets native search selection without
 // changing the source file. pagesinit restores the exact saved scroll.
 void render();queueSave();
}
$('pdf-return').onclick=returnLookup;
const returnButton=document.createElement('button');returnButton.id='pdf-return-inline';returnButton.className='pdf-icon';returnButton.textContent='↶';returnButton.title='Voltar ao ponto antes da busca';returnButton.setAttribute('aria-label',returnButton.title);returnButton.disabled=true;
$('pdf-search-toggle').before(returnButton);returnButton.onclick=returnLookup;
let occurrenceLimit=100;
function closeOccurrenceList(){$('pdf-occurrence-popover').hidden=true;$('pdf-occurrences').setAttribute('aria-expanded','false');}
function refreshOccurrenceList(){
 const panel=$('pdf-occurrence-popover');if(panel.hidden)return;
 panel.replaceChildren();
 if(!viewReady||!active?.query||findController?.state?.query!==active.query)return;
 const list=findController.pageMatches||[];let shown=0,total=0;
 for(let i=0;i<list.length;i++){
  if(!list[i]?.length)continue;
  total++;
  if(shown>=occurrenceLimit)continue;shown++;
  const button=document.createElement('button');button.textContent='Pág. '+(i+1)+' · '+list[i].length+' ocorrência(s)';
  button.onclick=()=>{closeOccurrenceList();page(i+1);++searchSeq;dispatchFind('upstation-page');};
  panel.append(button);
 }
 if(!total)panel.textContent='Nenhuma página encontrada.';
 if(shown<total){const more=document.createElement('button');more.textContent='Mostrar mais páginas';more.onclick=()=>{occurrenceLimit+=100;refreshOccurrenceList();};panel.append(more);}
}
$('pdf-occurrences').onclick=()=>{
 const panel=$('pdf-occurrence-popover');if(!panel.hidden){closeOccurrenceList();return;}
 occurrenceLimit=100;panel.hidden=false;$('pdf-occurrences').setAttribute('aria-expanded','true');refreshOccurrenceList();
};
document.addEventListener('pointerdown',e=>{if(!$('pdf-occurrence-popover').contains(e.target)&&!$('pdf-occurrences').contains(e.target))closeOccurrenceList();});

function dispatchFind(type='',previous=false){if(!viewReady||!active)return;const q=$('pdf-query').value.trim();eventBus.dispatch('find',{source:root,type,query:q,caseSensitive:$('pdf-case').checked,entireWord:$('pdf-whole').checked,highlightAll:true,findPrevious:previous,matchDiacritics:true});}
function findAgain(previous){if(!active||!viewReady)return;if(active?.query!==$('pdf-query').value.trim()){runFind();return;}clearTimeout(syncTimer);++searchSeq;dispatchFind('again',previous);}
function runFind({external=false}={}){
 clearTimeout(syncTimer);
 const t=active,q=$('pdf-query').value.trim();++searchSeq;
 $('pdf-results').replaceChildren();
 if(!t)return;
 if(q&&(q!==t.query||external))rememberLookup(t);
 t.query=q;t.whole=$('pdf-whole').checked;t.caseSensitive=$('pdf-case').checked;setSearchMode(cleanMode&&external?'compact':'full');$('pdf-find-count').textContent=q?'…':'';closeOccurrenceList();
 // PDF.js already extracts text and counts every occurrence. Do not repeat
 // that expensive pass just to render redundant page-only search results.
 if(q){
  const locate=document.createElement('button');locate.textContent='↗';locate.title='Localizar no boardview';locate.setAttribute('aria-label',locate.title);locate.dataset.boardLocate='true';locate.disabled=!linked(t,activeBoardHash());locate.onclick=()=>locateBoard(q);
  $('pdf-results').append(locate);
 }
 if(viewReady&&t.doc)dispatchFind();
 else t.pendingFind=true;
 queueSave();
}

$('pdf-find').onclick=runFind;$('pdf-find-next').onclick=()=>findAgain(false);$('pdf-find-prev').onclick=()=>findAgain(true);
$('pdf-query').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(active?.query===$('pdf-query').value.trim())findAgain(e.shiftKey);else runFind();}};
for(const id of ['pdf-whole','pdf-case'])$(id).onchange=runFind;
const fromBoard=document.createElement('button');fromBoard.textContent='Buscar seleção do boardview';fromBoard.onclick=()=>{const q=boardPdfSearchTerm();if(q)showInPdf(activeBoardHash(),q);else status('Selecione uma referência ou NET no boardview.');};pdfMenuGroups.get('Pesquisa').prepend(fromBoard);
// An explicit preference in this version, initially off. The older ambiguous
// icon setting is not carried over automatically. Both PDF windows share it.
const syncKey='upstation-pdf-auto-sync-v059';
const syncButton=document.createElement('button');syncButton.id='pdf-sync';syncButton.setAttribute('aria-label','Sincronização automática');$('pdf-search-toggle').after(syncButton);
const syncMenu=document.createElement('label'),syncCheck=document.createElement('input');syncCheck.type='checkbox';syncCheck.id='pdf-auto-sync';syncMenu.append(syncCheck,document.createTextNode('Sincronização automática placa → PDF'));pdfMenuGroups.get('Pesquisa').prepend(syncMenu);
let syncTimer,suppressSelection=false,autoSync=false;
function setAutoSync(on,persist=false){
 clearTimeout(syncTimer);autoSync=on===true;
 syncButton.textContent=autoSync?'Auto: sim':'Auto: não';
 syncButton.setAttribute('aria-pressed',String(autoSync));syncCheck.checked=autoSync;
 syncButton.title='Sincronização automática '+(autoSync?'ativada':'desativada')+'. Ctrl+clique e Mostrar no PDF funcionam sempre.';
 if(persist){try{localStorage.setItem(syncKey,String(autoSync));}catch{}}
}
setAutoSync(localStorage.getItem(syncKey)==='true');
syncButton.onclick=()=>setAutoSync(!autoSync,true);
syncCheck.onchange=()=>setAutoSync(syncCheck.checked,true);
window.addEventListener('storage',e=>{if(e.key===syncKey||e.key===null)setAutoSync(localStorage.getItem(syncKey)==='true');});
function showInPdf(hash,term){
 clearTimeout(syncTimer);
 if(!hash||hash!==activeBoardHash()||!term?.trim())return;
 const t=linked(active,hash)?active:tabs.find(p=>p.hash===boardPdfChoices.get(hash)&&linked(p,hash))||tabs.find(p=>linked(p,hash));
 if(!t){status('Abra e vincule o esquema correto à placa antes de localizar.');return;}
 if(root.hidden)setMode('both');
 if(t!==active)switchTab(t);
 $('pdf-query').value=term.trim();$('pdf-whole').checked=true;runFind({external:true});
}
function syncToPdf(hash,term,ground=false){
 clearTimeout(syncTimer);if(ground||!autoSync||!linked(active,hash)||!term||root.hidden)return;
 const t=active;syncTimer=setTimeout(()=>{if(active!==t||hash!==activeBoardHash()||!linked(t,hash)||!autoSync||root.hidden)return;showInPdf(hash,term);},200);
}
window.addEventListener('upstation-board-selection',({detail})=>{if(suppressSelection)return;const {hash,term,ground}=detail;syncToPdf(hash,term,ground);channel?.postMessage({type:'selection',hash,term,ground});});
window.addEventListener('upstation-show-in-pdf',({detail})=>showInPdf(detail.hash,detail.term));
function locateExact(q){suppressSelection=true;clearTimeout(syncTimer);try{return exactBoardTarget(q,true);}finally{suppressSelection=false;}}
function locateBoard(q,exact=true){const hash=activeBoardHash();if(!linked(active,hash)||!q?.trim())return;if(standalone){channel?.postMessage({type:'locate',hash,pdfHash:active.hash,q,exact});return;}if(exact&&!locateExact(q)){status('Texto sem correspondência única; confira os resultados da placa.');exact=false;}if(!exact){const input=$('search');input.value=q;input.dispatchEvent(new Event('input'));}setMode('both');showBoardPanels(true);}
function drawHighlights(pageNumber){
 if(!active||!viewer)return;const pageView=viewer.getPageView(pageNumber-1);if(!pageView?.div||!pageView.viewport)return;
 const panel=pageView.div;panel.querySelector('.pdf-user-highlights')?.remove();
 const overlay=document.createElement('div');overlay.className='pdf-user-highlights';
 for(const n of active.notes||[]){if(n.page!==pageNumber||!Array.isArray(n.rects)||!/^#[0-9a-f]{6}$/i.test(n.color||''))continue;
  for(const rect of n.rects){if(!Array.isArray(rect)||rect.length!==4||!rect.every(Number.isFinite))continue;const r=pageView.viewport.convertToViewportRectangle(rect),mark=document.createElement('div');Object.assign(mark.style,{left:Math.min(r[0],r[2])+'px',top:Math.min(r[1],r[3])+'px',width:Math.abs(r[2]-r[0])+'px',height:Math.abs(r[3]-r[1])+'px',background:n.color});overlay.append(mark);}
 }panel.append(overlay);
}
function refreshHighlights(){if(!viewer||!active)return;for(const pageView of viewer.getCachedPageViews())drawHighlights(pageView.id);}
function highlightSelection(color){
 const t=active,s=getSelection(),q=selectedText();if(!viewReady||!t||!q||!s?.rangeCount)return;
 const range=s.getRangeAt(0),rects=[...range.getClientRects()],groups=new Map();
 for(const r of rects){if(!r.width||!r.height)continue;const view=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('.page[data-page-number]');if(!view)continue;const n=Number(view.dataset.pageNumber),pv=viewer.getPageView(n-1);if(!pv?.viewport)continue;const b=view.getBoundingClientRect(),scaleX=pv.viewport.width/view.clientWidth,scaleY=pv.viewport.height/view.clientHeight;const left=Math.max(0,(r.left-b.left-view.clientLeft)*scaleX),top=Math.max(0,(r.top-b.top-view.clientTop)*scaleY),right=Math.min(pv.viewport.width,left+r.width*scaleX),bottom=Math.min(pv.viewport.height,top+r.height*scaleY);if(right<=left||bottom<=top)continue;const a=pv.viewport.convertToPdfPoint(left,top),z=pv.viewport.convertToPdfPoint(right,bottom);if(!groups.has(n))groups.set(n,[]);groups.get(n).push([...a,...z]);}
 if(!groups.size){status('Selecione texto dentro da página visível.');return;}
 restoreNotes(t);for(const [n,rects] of groups)t.notes.push({id:crypto.randomUUID(),page:n,text:q.slice(0,1000),color,rects});saveNotes(t);s.removeAllRanges();refreshHighlights();showNotes();
}
function selectedText(){const sel=getSelection();return sel?.rangeCount&&scroll.contains(sel.anchorNode)&&scroll.contains(sel.focusNode)?sel.toString().trim():'';}
scroll.addEventListener('click',e=>{if((e.ctrlKey||e.metaKey)&&!hand&&!space){const q=selectedText()||e.target.closest('.textLayer span')?.textContent?.trim();if(q&&linked(active,activeBoardHash())){e.preventDefault();locateBoard(q);}}});
const textMenu=document.createElement('div');textMenu.id='pdf-text-menu';textMenu.hidden=true;textMenu.addEventListener('mousedown',e=>e.preventDefault());root.append(textMenu);
scroll.addEventListener('contextmenu',e=>{const q=selectedText();if(!active)return;e.preventDefault();textMenu.replaceChildren();const modeActions=[['Selecionar texto',()=>{hand=false;updateHand();},true],['Modo navegação',()=>{hand=true;updateHand();},true]];for(const [label,fn,enabled] of (q?[['Copiar texto',async()=>{try{await navigator.clipboard.writeText(q);}catch{status('Use Ctrl+C para copiar o texto selecionado.');}},true],['Buscar no PDF',()=>{$('pdf-query').value=q;runFind();},true],['Realçar amarelo',()=>highlightSelection('#ffe05b'),true],['Realçar verde',()=>highlightSelection('#62e993'),true],['Realçar azul',()=>highlightSelection('#57c6ff'),true],['Localizar no boardview',()=>locateBoard(q),linked(active,activeBoardHash())],...modeActions]:modeActions)){const b=document.createElement('button');b.textContent=label;b.disabled=!enabled;b.onclick=()=>{textMenu.hidden=true;fn();};textMenu.append(b);}textMenu.hidden=false;textMenu.style.left=Math.min(e.clientX,innerWidth-textMenu.offsetWidth-5)+'px';textMenu.style.top=Math.min(e.clientY,innerHeight-textMenu.offsetHeight-5)+'px';});
document.addEventListener('pointerdown',e=>{if(!textMenu.contains(e.target))textMenu.hidden=true;});document.addEventListener('keydown',e=>{if(e.key==='Escape')textMenu.hidden=true;});
let sidebarMode='outline',thumbObserver,thumbGeneration=0;
function stopThumbs(){thumbObserver?.disconnect();thumbGeneration++;}
async function renderThumbnails(){
 stopThumbs();const seq=thumbGeneration,t=active,panel=$('pdf-sidebar');panel.replaceChildren();if(!t?.doc)return;
 const label=document.createElement('strong');label.textContent='Páginas';panel.append(label);
 thumbObserver=new IntersectionObserver(async entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;const button=entry.target;thumbObserver?.unobserve(button);if(seq!==thumbGeneration||active!==t)return;try{const p=await t.doc.getPage(Number(button.dataset.page));if(seq!==thumbGeneration||active!==t)return;const base=p.getViewport({scale:1}),v=p.getViewport({scale:Math.min(120/base.width,100/base.height)}),canvas=document.createElement('canvas');canvas.width=Math.ceil(v.width);canvas.height=Math.ceil(v.height);await p.render({canvasContext:canvas.getContext('2d'),viewport:v}).promise;if(seq===thumbGeneration&&active===t){button.prepend(canvas);const rendered=[...panel.querySelectorAll('.pdf-thumbnail canvas')];if(rendered.length>80){for(const old of rendered.filter(c=>c!==canvas).slice(0,rendered.length-80)){const parent=old.parentElement;old.width=old.height=0;old.remove();if(parent)thumbObserver?.observe(parent);}}}else{canvas.width=canvas.height=0;}}catch{}}},{root:panel,rootMargin:'80px'});
 // Cap DOM creation for pathological documents; page field remains available for all pages.
 for(let i=1;i<=Math.min(t.numPages,2000);i++){const b=document.createElement('button');b.className='pdf-thumbnail';b.dataset.page=i;b.textContent='Página '+i;b.onclick=()=>page(i);panel.append(b);thumbObserver.observe(b);}
 if(t.numPages>2000)panel.append('Use o campo de página para navegar além da 2000.');
}
async function renderOutline(){stopThumbs();const panel=$('pdf-sidebar'),t=active;panel.replaceChildren();if(!t?.doc)return;try{const outline=await t.doc.getOutline();if(active!==t)return;const title=document.createElement('strong');title.textContent='Sumário';panel.append(title);function add(items,parent){for(const item of items||[]){const b=document.createElement('button');b.textContent=item.title||'Seção';b.disabled=!item.dest;b.onclick=()=>linkService.goToDestination(item.dest);parent.append(b);if(item.items?.length){const sub=document.createElement('div');sub.className='pdf-outline-level';parent.append(sub);add(item.items,sub);}}}if(outline?.length)add(outline,panel);else{const p=document.createElement('p');p.textContent='Este PDF não possui sumário interno.';panel.append(p);}const jump=document.createElement('label');jump.textContent='Ir para página';const number=document.createElement('input');number.type='number';number.min='1';number.max=t.numPages;number.value=t.page;number.onchange=()=>page(Number(number.value));jump.append(number);panel.append(jump);}catch(e){if(active===t)panel.textContent=e.message;}}
function toggleSidebar(mode){const panel=$('pdf-sidebar');panel.hidden=!panel.hidden&&sidebarMode===mode;sidebarMode=mode;if(panel.hidden){stopThumbs();return;}if(mode==='thumbs')renderThumbnails();else renderOutline();}
$('pdf-outline').onclick=()=>toggleSidebar('outline');$('pdf-thumbs').onclick=()=>toggleSidebar('thumbs');
const notesPanel=document.createElement('div');notesPanel.id='pdf-notes';notesPanel.hidden=true;
const notesToggle=document.createElement('button');notesToggle.id='pdf-notes-toggle';notesToggle.textContent='Marcadores / notas';pdfMenuGroups.get('Documento').append(notesToggle);root.insertBefore(notesPanel,$('pdf-reader-body'));
notesToggle.onclick=()=>{notesPanel.hidden=!notesPanel.hidden;showNotes();};
function restoreNotes(t){try{t.notes=JSON.parse(localStorage.getItem('upstation-pdf-notes:'+t.hash)||'[]');if(!Array.isArray(t.notes))t.notes=[];}catch{t.notes=[];}}
function saveNotes(t){try{localStorage.setItem('upstation-pdf-notes:'+t.hash,JSON.stringify(t.notes));}catch(e){status('Falha ao salvar notas: '+e.message);}}
function showNotes(){notesPanel.replaceChildren();const t=active;if(!t||notesPanel.hidden)return;restoreNotes(t);const add=document.createElement('button');add.textContent='Adicionar marcador / nota nesta página';add.onclick=async()=>{const label=await askText('Nota da página '+t.page,'');if(label===null)return;restoreNotes(t);t.notes.push({id:crypto.randomUUID(),page:t.page,text:label.trim()||'Marcador'});saveNotes(t);showNotes();};notesPanel.append(add);for(const n of t.notes){const line=document.createElement('div'),go=document.createElement('button'),del=document.createElement('button');go.textContent='Pág. '+n.page+' · '+n.text;go.onclick=()=>page(n.page);del.textContent='×';del.title='Excluir nota';del.onclick=()=>{if(confirm('Excluir esta nota?')){restoreNotes(t);t.notes=t.notes.filter(x=>x.id!==n.id);saveNotes(t);refreshHighlights();showNotes();}};line.append(go,del);notesPanel.append(line);}}

let pdfSearchQueue=Promise.resolve();
export function searchOpenPdfs(term,signal,onResult){
 const job=pdfSearchQueue.then(()=>searchPdfs(term,signal,onResult));
 pdfSearchQueue=job.catch(()=>{});return job;
}
async function searchPdfs(term,signal,onResult){
 const query=term.toLowerCase().trim();if(!query)return;
 const openTabs=[...tabs];let hits=0;
 for(const t of openTabs){
  if(signal.aborted)return;
  for(const n of t.notes||[]){if(signal.aborted)return;if(n.text.toLowerCase().includes(query))onResult({label:t.name+' · nota pág. '+n.page+' · '+n.text,open:()=>openPdfResult(t,n.page)});}
  let doc=t===active?t.doc:null,temporary=false;
  try{
   if(signal.aborted||!tabs.includes(t))continue;
   if(!doc){doc=await createPdfDocument(new Uint8Array(await t.file.arrayBuffer()));temporary=true;}
   for(let i=1;i<=doc.numPages;i++){
    if(signal.aborted||!tabs.includes(t)||!temporary&&t.doc!==doc)break;
    const p=await doc.getPage(i),text=(await p.getTextContent()).items.map(x=>x.str||'').join(' '),at=text.toLowerCase().indexOf(query);
    if(temporary)p.cleanup();
    if(signal.aborted)break;
    if(at>=0){onResult({label:t.name+' · pág. '+i+' · '+text.slice(Math.max(0,at-30),at+query.length+45),open:()=>openPdfResult(t,i)});if(++hits>=200)return;}
   }
  }catch(e){if(!signal.aborted&&tabs.includes(t)&&t.doc===doc)throw e;}
  finally{if(temporary)await doc.destroy().catch(()=>{});}
 }
}
function openPdfResult(t,p){if(!tabs.includes(t))return;snapshot();active=t;active.page=p;active.scroll=null;setMode(activeBoardHash()?'both':'pdf');tabbar();render();queueSave();}
// Only the selected entries are decompressed. ZIP runs in an isolated browser worker;
// RAR/7Z uses an optional current local 7-Zip on the desktop.
function archiveProgress(archive,label,work){
 const d=document.createElement('dialog'),message=document.createElement('p'),cancel=document.createElement('button');
 const controller=new AbortController();message.textContent=label+' · '+archive.name;cancel.textContent='Cancelar';cancel.type='button';
 d.append(message,cancel);document.body.append(d);cancel.onclick=()=>controller.abort();d.addEventListener('cancel',e=>{e.preventDefault();controller.abort();});
 d.showModal();
 return Promise.resolve().then(()=>work(controller.signal,message)).finally(()=>{d.close();d.remove();});
}
function zipWorkerSession(file){
 const worker=new Worker(new URL('./archive-zip-worker.js',import.meta.url),{type:'module'});
 let closed=false;
 function close(){closed=true;worker.terminate();}
 function request(data,signal){
  if(closed||signal.aborted)return Promise.reject(Error('Operação cancelada'));
  return new Promise((resolve,reject)=>{
   const abort=()=>{cleanup();close();reject(Error('Operação cancelada'));};
   const timer=setTimeout(()=>{cleanup();close();reject(Error('Tempo limite de decodificação excedido'));},45000);
   function cleanup(){clearTimeout(timer);signal.removeEventListener('abort',abort);worker.onmessage=null;worker.onerror=null;}
   worker.onmessage=e=>{cleanup();if(e.data?.type==='error')reject(Error(e.data.message));else resolve(e.data);};
   worker.onerror=()=>{cleanup();close();reject(Error('Falha no leitor ZIP'));};
   signal.addEventListener('abort',abort,{once:true});worker.postMessage(data);
  });
 }
 return {inspect:signal=>request({type:'inspect',file},signal),extract:(ids,signal)=>request({type:'extract',ids},signal).then(r=>r.docs),close};
}
function nativeArchiveSession(file){
 const api=window.upstationLibrary;let token=null;
 if(!api?.inspectArchive)throw Error('RAR/RAR5 e 7Z disponíveis no desktop com 7-Zip atualizado. Na web, use ZIP.');
 const cancel=()=>void api.closeArchive(token).catch(()=>{});
 return {
  async inspect(signal){
   signal.addEventListener('abort',cancel,{once:true});
   try{const bytes=new Uint8Array(await file.arrayBuffer());if(signal.aborted)throw Error('Operação cancelada');const result=await api.inspectArchive(bytes,file.name);token=result.id;if(signal.aborted)throw Error('Operação cancelada');return result;}
   finally{signal.removeEventListener('abort',cancel);}
  },
  async extract(ids,signal,message){
   const docs=[];signal.addEventListener('abort',cancel,{once:true});
   try{for(const [i,id] of ids.entries()){if(signal.aborted)throw Error('Operação cancelada');message.textContent='Extraindo '+(i+1)+' de '+ids.length+' · '+file.name;docs.push(await api.readArchive(token,id));}if(signal.aborted)throw Error('Operação cancelada');return docs;}
   finally{signal.removeEventListener('abort',cancel);}
  },
  async close(){if(token)await api.closeArchive(token);}
 };
}
function chooseArchiveEntries(file,entries,skipped,budget,countBudget){
 const selectable=entries.filter(e=>!e.disabled);
 if(!selectable.length)throw Error(entries.some(e=>e.disabled?.includes('senha'))?'Compactado protegido por senha; extração criptografada ainda não suportada.':'Nenhum documento técnico seguro e compatível no compactado');
 if(selectable.length===1&&entries.length===1){validateArchiveSelection(entries,[selectable[0].id],budget);if(countBudget<1)throw Error('Limite de documentos excedido');return Promise.resolve([selectable[0].id]);}
 return new Promise(resolve=>{
  const d=document.createElement('dialog'),form=document.createElement('form'),title=document.createElement('h2'),list=document.createElement('div'),summary=document.createElement('p'),open=document.createElement('button'),cancel=document.createElement('button');
  d.className='archive-picker';title.textContent=file.name;list.className='archive-entry-list';open.textContent='Abrir selecionados';cancel.textContent='Cancelar';cancel.type='button';
  const checks=entries.map(e=>{
   const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.disabled=Boolean(e.disabled);check.checked=false;
   const name=document.createElement('span');name.textContent=e.path;name.title=e.path;
   const size=document.createElement('small');size.textContent=e.disabled||((e.size/MiB).toFixed(2)+' MiB');
   label.append(check,name,size);list.append(label);return {check,e};
  });
  // Preselect what fits; the user can freely alter the selection.
  let size=0,count=0;for(const {check,e} of checks)if(!check.disabled&&count<countBudget&&size+e.size<=Math.min(budget,archiveOutputLimit)){check.checked=true;count++;size+=e.size;}
  const selected=()=>checks.filter(x=>x.check.checked).map(x=>x.e.id);
  const update=()=>{const ids=selected(),total=checks.filter(x=>x.check.checked).reduce((n,x)=>n+x.e.size,0);summary.textContent=ids.length+' selecionados · '+(total/MiB).toFixed(2)+' MiB'+(skipped?' · '+skipped+' entradas ignoradas':'');open.disabled=!ids.length||ids.length>countBudget||total>Math.min(budget,archiveOutputLimit);};
  list.addEventListener('change',update);update();let result=[];
  cancel.onclick=()=>d.close();form.onsubmit=e=>{e.preventDefault();if(open.disabled)return;result=selected();d.close();};
  form.append(title,list,summary,cancel,open);d.append(form);document.body.append(d);d.addEventListener('close',()=>{d.remove();resolve(result);},{once:true});d.showModal();
 });
}
async function unpackArchive(file,budget,countBudget){
 const zip=/\.zip$/i.test(file.name);
 if(file.size>(zip?archiveLimit:nativeArchiveLimit))throw Error('Compactado acima do limite de '+(zip?256:128)+' MiB');
 const session=zip?zipWorkerSession(file):nativeArchiveSession(file);
 try{
  const result=await archiveProgress(file,'Lendo conteúdo',signal=>session.inspect(signal));
  const entries=result.entries.filter(e=>!standalone||/\.pdf$/i.test(e.name));
  const ids=await chooseArchiveEntries(file,entries,result.skipped,budget,countBudget);if(!ids.length)return [];
  validateArchiveSelection(entries,ids,budget);
  const docs=await archiveProgress(file,'Extraindo documentos', (signal,message)=>session.extract(ids,signal,message));
  return docs.map(d=>new File([d.bytes],d.name));
 }finally{await session.close();}
}
function chooseDroppedDocuments(files){return new Promise(resolve=>{
 const d=document.createElement('dialog'),form=document.createElement('form');const title=document.createElement('p');title.textContent='Selecione os documentos para abrir';form.append(title);
 const checks=files.map(f=>{const label=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.checked=true;label.style.display='block';label.append(c,f.name);form.append(label);return c;});
 const open=document.createElement('button');open.textContent='Abrir selecionados';const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancelar';cancel.onclick=()=>d.close();form.append(open,cancel);d.append(form);document.body.append(d);let result=[];form.onsubmit=e=>{e.preventDefault();result=files.filter((_,i)=>checks[i].checked);d.close();};d.addEventListener('close',()=>{d.remove();resolve(result);},{once:true});d.showModal();
});}
async function collectDroppedEntries(entries){
 const files=[];let visited=0,total=0;
 async function walk(entry,depth){
 if(++visited>5000||depth>24)throw Error('Limite de leitura de pastas excedido');
 if(entry.isDirectory){const reader=entry.createReader();while(true){const batch=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));if(!batch.length)break;for(const child of batch)await walk(child,depth+1);}return;}
 if(!entry.isFile||!/\.(pdf|pcb|brd|bvr|bv|cad|bdv|fz|tvw|cae|zip|rar|7z)$/i.test(entry.name))return;
 const file=await new Promise((resolve,reject)=>entry.file(resolve,reject));total+=file.size;
 if(files.length>=100||total>512*1024*1024)throw Error('Limite de 100 documentos ou 512 MB por pasta excedido');
 files.push(file);
 }
 for(const entry of entries)await walk(entry,0);return files;
}
// Capture document/compactado drops, except the explicit library batch importer.
let openingDocuments=false;
export async function openTechnicalFiles(files){
 if(openingDocuments){status('Aguarde ou cancele a abertura em andamento.');return;}
 openingDocuments=true;
 try{
  const expanded=files.filter(f=>(isTechnicalDocument(f.name)||!standalone&&/\.(gr|f2b)$/i.test(f.name))&&(!standalone||/\.pdf$/i.test(f.name))),errors=[];
  let total=expanded.reduce((n,f)=>n+f.size,0);
  if(expanded.length>maxDocuments||total>openingLimit||expanded.some(f=>f.size>documentLimit(f.name)))throw Error('Limite de abertura conjunta: 100 documentos ou 512 MiB.');
  let cancelled=false;
  const archives=files.filter(f=>isArchive(f.name));
  for(const archive of archives){
   try{const docs=await unpackArchive(archive,openingLimit-total,maxDocuments-expanded.length);if(!docs.length){cancelled=true;continue;}expanded.push(...docs);total+=docs.reduce((n,f)=>n+f.size,0);}
   catch(e){if(e.message==='Operação cancelada'){cancelled=true;continue;}errors.push(archive.name+': '+e.message);}
  }
  const pdfCount=expanded.filter(f=>/\.pdf$/i.test(f.name)).length;
  // One archive already had its entry selection. Avoid asking twice.
  const selected=files.length>1&&(expanded.length>2||pdfCount>1||expanded.length-pdfCount>1)?await chooseDroppedDocuments(expanded):expanded;
  if(!selected.length&&expanded.length)return;
  const pdfFiles=selected.filter(f=>/\.pdf$/i.test(f.name)),boardFiles=selected.filter(f=>!/(\.pdf)$/i.test(f.name));
  let openedPdf=0,openedBoards=[],openedFiles=[];
  const grouped=!standalone&&selected.length>1;
  if(!standalone)for(const file of boardFiles){try{const hash=await boardAPI.openFile(file,'',false,!grouped);if(hash){openedBoards.push(hash);openedFiles.push(file);}else errors.push(file.name+': não aberto');}catch(error){errors.push(file.name+': '+error.message);}}
  for(const file of pdfFiles){try{await openPdf(file,null,false,1.25,!grouped);openedPdf++;openedFiles.push(file);}catch(error){errors.push(file.name+': '+error.message);}}
  if(!standalone&&openedBoards.length&&!openedPdf&&view.value==='pdf')showEquipmentMode('board',false);
  if(!standalone&&openedPdf&&openedBoards.length){const association=openedPdf===1&&openedBoards.length===1&&confirm('Vincular o esquema e o boardview deste equipamento?')?openedBoards[0]:false;showEquipmentMode('both',association);}
  if(grouped&&openedFiles.length)window.dispatchEvent(new CustomEvent('upstation-documents-opened',{detail:openedFiles}));
  if(errors.length)status('Abertos: '+(openedPdf+openedBoards.length)+' · '+errors.join(' · '));
  else if(!openedPdf&&!openedBoards.length)status(cancelled?'Abertura cancelada.':'Nenhum documento compatível aberto.');
 }catch(e){status(e.message);}finally{openingDocuments=false;}
}
const archivePicker=document.createElement('label');archivePicker.className='file archive-open';archivePicker.textContent='Abrir compactado';
const archiveInput=document.createElement('input');archiveInput.type='file';archiveInput.accept=standalone?'.zip':'.zip,.rar,.7z';archiveInput.multiple=true;archiveInput.setAttribute('aria-label','Abrir compactado');archivePicker.append(archiveInput);
archiveInput.onchange=()=>{const files=[...archiveInput.files];archiveInput.value='';void openTechnicalFiles(files);};
document.querySelector('header').append(archivePicker);
document.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files')&&!e.target.closest?.('[data-role="import-drop"]'))e.preventDefault();},true);
document.addEventListener('drop',e=>{
 if(e.target.closest?.('[data-role="import-drop"]'))return;
 const entries=[...e.dataTransfer?.items||[]].map(item=>item.webkitGetAsEntry?.()).filter(Boolean);
 const dropped=[...e.dataTransfer?.files||[]];if(!dropped.length&&!entries.length)return;
 e.preventDefault();e.stopImmediatePropagation();
 void(async()=>{
  try{const files=entries.some(entry=>entry.isDirectory)?await collectDroppedEntries(entries):dropped;await openTechnicalFiles(files);}
  catch(error){status(error.message);}
 })();
},true);

let discardWindowSession=false;
const children=new Map();
const windowRegistryKey='upstation-pdf-independent-windows';
function savedWindowIds(){try{return JSON.parse(localStorage.getItem(windowRegistryKey)||'[]').filter(id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id));}catch{return [];}}
function registerWindow(id){localStorage.setItem(windowRegistryKey,JSON.stringify([...new Set([...savedWindowIds(),id])]));}
function forgetWindow(id){localStorage.setItem(windowRegistryKey,JSON.stringify(savedWindowIds().filter(x=>x!==id)));localStorage.removeItem('upstation-pdf-bounds:'+id);}
function reopenWindow(id){const url=new URL('./pdf-window.html',location.href);url.searchParams.set('id',id);let bounds={width:1100,height:840};try{const saved=JSON.parse(localStorage.getItem('upstation-pdf-bounds:'+id)||'{}');for(const k of ['width','height','left','top'])if(Number.isInteger(saved[k]))bounds[k]=saved[k];}catch{}const child=window.open(url.href,'pdf-'+id,'popup,'+Object.entries(bounds).map(([k,v])=>k+'='+v).join(','));if(child)children.set(id,child);return child;}
if(!standalone){
 const restoreButton=document.createElement('button');restoreButton.textContent='Restaurar janelas PDF';$('pdf-detach').after(restoreButton);
 restoreButton.onclick=()=>{let count=0;for(const id of savedWindowIds()){const existing=children.get(id);if(existing&&!existing.closed){existing.focus();continue;}if(reopenWindow(id))count++;}status(count+' janelas restauradas. Se necessário, permita pop-ups.');};
}
if(!standalone)setInterval(()=>{for(const [id,child] of children)if(child.closed){children.delete(id);}},15000);
$('pdf-detach').onclick=async()=>{
 if(!active)return;snapshot();
 if(standalone){await dbPut('return:'+windowId,serialise(active));channel?.postMessage({type:'reattach',id:windowId});status('Solicitação enviada ao Studio.');setTimeout(()=>{if(!window.closed)status('Se o Studio estiver fechado, reabra a janela principal e tente novamente.');},4000);return;}
 const id=crypto.randomUUID(),url=new URL('./pdf-window.html',location.href);url.searchParams.set('id',id);
 const payload={mode:'pdf',active:active.hash,tabs:[serialise(active)]};let bounds={width:1100,height:840};try{const last=JSON.parse(localStorage.getItem('upstation-pdf-window-bounds')||'{}');for(const k of ['width','height','left','top'])if(Number.isInteger(last[k]))bounds[k]=last[k];}catch{}
 const child=window.open(url.href,'pdf-'+id,'popup,'+Object.entries(bounds).map(([k,v])=>k+'='+v).join(','));
 if(!child){status('Permita a abertura de janelas para usar o PDF independente.');return;}
 children.set(id,child);try{await dbPut('window:'+id,payload);registerWindow(id);}catch(e){child.close();status(e.message);}
};
channel?.addEventListener('message',async({data:m})=>{
 if(!m||typeof m!=='object')return;
 if(standalone){if(m.type==='selection'&&typeof m.term==='string'&&m.term.length<=512&&m.hash===remoteBoard.hash)syncToPdf(m.hash,m.term,m.ground===true);if(m.type==='board'){remoteBoard={hash:m.hash,term:m.term};updateAssociation();}if(m.type==='reattached'&&m.id===windowId){discardWindowSession=true;clearTimeout(saveTimer);window.close();}return;}
 if(m.type==='board-request')channel.postMessage({type:'board',hash:activeBoardHash(),term:boardPdfSearchTerm()});
 if(m.type==='locate'&&m.hash===activeBoardHash()&&typeof m.q==='string'&&m.q.length<=512){let links=[];try{links=JSON.parse(localStorage.getItem('upstation-pdf-links:'+m.pdfHash)||'[]');}catch{}if(links.includes(m.hash)){if(!m.exact||!locateExact(m.q)){$('search').value=m.q;$('search').dispatchEvent(new Event('input'));}setMode('both');showBoardPanels(true);}}
 if(m.type==='reattach'&&/^[a-f0-9-]{36}$/.test(m.id)){try{const t=await dbGet('return:'+m.id);if(!t?.file)return;await openPdf(t.file,t.page);Object.assign(active,{rotation:t.rotation||0,fit:t.fit||'',scale:t.scale||1.25,scroll:t.scroll||null,query:t.query||'',whole:!!t.whole,caseSensitive:!!t.caseSensitive});await render();queueSave();await dbDelete('return:'+m.id);await dbDelete('window:'+m.id);forgetWindow(m.id);channel.postMessage({type:'reattached',id:m.id});}catch(e){status(e.message);}}
});
window.addEventListener('storage',e=>{if(active&&e.key==='upstation-pdf-links:'+active.hash){try{active.associations=JSON.parse(e.newValue||'[]');}catch{}updateAssociation();}if(active&&e.key==='upstation-pdf-notes:'+active.hash){restoreNotes(active);refreshHighlights();showNotes();}});
if(standalone){channel?.postMessage({type:'board-request'});window.addEventListener('focus',()=>channel?.postMessage({type:'board-request'}));window.addEventListener('beforeunload',()=>{if(discardWindowSession)return;try{const bounds=JSON.stringify({width:outerWidth,height:outerHeight,left:screenX,top:screenY});localStorage.setItem('upstation-pdf-window-bounds',bounds);localStorage.setItem('upstation-pdf-bounds:'+windowId,bounds);savePdfState();}catch{}});}
else window.addEventListener('focus',()=>channel?.postMessage({type:'board',hash:activeBoardHash(),term:boardPdfSearchTerm()}));
setCleanMode(cleanMode,false);
const startup=restorePdfs().catch(error=>status('Falha ao restaurar PDFs: '+error.message));


export {startup as pdfStartup};
