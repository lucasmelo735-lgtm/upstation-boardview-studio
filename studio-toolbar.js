// Keep original controls/listeners; organize the actual workstation without clones.
import {activeBoardHash} from './app.js';
import {openTechnicalFiles} from './pdf-reader.js';
import './library-ui.js';
import './technical-search.js';
import './resistor-ui.js';
const header=document.querySelector('body>header'),children=[...header.children];
const byText=text=>children.find(el=>el.textContent.trim()===text);
const group=(name,cls='')=>{const e=document.createElement('div');e.className='studio-group '+cls;if(name)e.setAttribute('aria-label',name);return e;};
const append=(el,...nodes)=>el.append(...nodes.filter(Boolean));
const brand=header.querySelector('.brand'),file=header.querySelector('label.file:has(#file)'),library=byText('Biblioteca'),pdf=byText('Esquemas PDF'),view=header.querySelector('select[aria-label="Área de trabalho"]'),panels=byText('Painéis da placa'),inspector=header.querySelector('#inspector-mode'),filename=header.querySelector('#filename')?.parentElement;
const gear=header.querySelector('#board-settings'),settings=document.getElementById('board-options'),measure=header.querySelector('#measure-layer'),diagnosis=header.querySelector('#studio-diagnostic');
const top=group('Comandos principais','studio-primary-row'),docs=group('Documentos','studio-documents'),work=group('Área de trabalho','studio-view'),tools=group('Ferramentas','studio-actions');
const fileInput=file.querySelector('input');file.firstChild.textContent='Abrir arquivo';fileInput.accept='.pdf,.pcb,.brd,.bvr,.bv,.cad,.bdv,.fz,.tvw,.cae,.gr,.f2b,.zip,.rar,.7z';fileInput.multiple=true;fileInput.setAttribute('aria-label','Abrir arquivo');
fileInput.onchange=()=>{const files=[...fileInput.files];fileInput.value='';if(files.length)void openTechnicalFiles(files);};
append(docs,file,library);if(pdf){pdf.hidden=true;pdf.setAttribute('aria-hidden','true');}
const modes=document.createElement('div');modes.id='studio-workspace-modes';modes.setAttribute('role','group');modes.setAttribute('aria-label','Modo de visualização');
for(const option of view.options){const b=document.createElement('button');b.type='button';b.dataset.workspaceMode=option.value;b.textContent=option.textContent;b.setAttribute('aria-pressed',String(view.value===option.value));b.onclick=()=>{view.value=option.value;view.dispatchEvent(new Event('change'));};modes.append(b);}
view.classList.add('studio-mode-select');view.tabIndex=-1;view.setAttribute('aria-hidden','true');append(work,view,modes);
// A single settings entry; original panel and preferences remain intact.
gear.textContent='⚙';gear.title='Configurações';gear.setAttribute('aria-label','Configurações');gear.classList.add('studio-icon-button');
settings.querySelector('h2').textContent='Configurações';settings.setAttribute('aria-label','Configurações');
const settingsGroup=(label,...nodes)=>{const g=document.createElement('section');g.className='studio-settings-group';const h=document.createElement('h3');h.textContent=label;g.append(h);append(g,...nodes);return g;};
const visual=settings.querySelector('.section:not(.menu-heading):not(.stats)');
const appearance=byText('Aparência'),shortcuts=byText('Atalhos'),technical=document.getElementById('technical-manage-button');
const label=document.createElement('label');label.textContent='Painel lateral';if(inspector)label.append(inspector);
const stats=settings.querySelector('#stats'),save=settings.querySelector('.save-controls');
visual?.before(settingsGroup('Interface',appearance,label,shortcuts));
if(visual){const title=document.createElement('h3');title.textContent='Camadas e visualização';visual.prepend(title);}
const statsDetails=document.createElement('details');const statsSummary=document.createElement('summary');statsSummary.textContent='Informações da placa';statsDetails.append(statsSummary);append(statsDetails,stats);
visual?.before(settingsGroup('Dados locais',technical,save,statsDetails));
// Show control for hiding the inspector without navigating settings.
if(panels){panels.textContent='Painel';panels.setAttribute('aria-label','Painéis da placa');panels.title='Mostrar ou recolher painel (Alt+I)';}
const panelChoice=document.createElement('details');panelChoice.id='studio-panel-choice';const panelSummary=document.createElement('summary');panelSummary.textContent='▾';panelSummary.title='Modo do painel lateral';panelSummary.setAttribute('aria-label','Opções do painel lateral');panelChoice.append(panelSummary);
const panelMenu=document.createElement('div');panelMenu.className='studio-popover';
function refreshPanelChoice(){const mode=inspector.value;for(const b of panelMenu.children)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));panelChoice.hidden=panels.hidden;}
for(const [mode,caption] of [['fixed','Fixo'],['floating','Flutuante'],['collapsed','Oculto']]){
 const b=document.createElement('button');b.type='button';b.dataset.mode=mode;b.textContent=caption;b.onclick=()=>{inspector.value=mode;inspector.dispatchEvent(new Event('change'));panelChoice.open=false;};panelMenu.append(b);
}
panelChoice.append(panelMenu);append(work,panels,panelChoice);refreshPanelChoice();window.addEventListener('upstation-inspector-mode',refreshPanelChoice);window.addEventListener('upstation-workspace-mode',refreshPanelChoice);
const more=document.createElement('details');more.id='studio-more';const summary=document.createElement('summary');summary.textContent='⋯';summary.setAttribute('aria-label','Mais ferramentas');more.append(summary);
const menu=document.createElement('div');menu.className='studio-popover studio-more-menu';
for(const text of ['Recentes','Pesquisa técnica','Calculadora','Desfazer','Refazer','Fechar equipamento'])append(menu,byText(text));
const archive=children.find(e=>e.classList.contains('archive-open'));if(archive){archive.hidden=true;archive.setAttribute('aria-hidden','true');menu.append(archive);}
for(const [key,text] of [['notes','Notas e marcadores'],['repairs','Histórico de reparos']]){
 const b=document.createElement('button');b.type='button';b.textContent=text;b.dataset.inspectorSection=key;
 b.onclick=()=>{if(view.value==='pdf'){view.value='both';view.dispatchEvent(new Event('change'));}window.dispatchEvent(new CustomEvent('upstation-inspector-section',{detail:key}));};menu.append(b);
}
const closeBoard=header.querySelector('#close-board')||filename?.querySelector('#close-board');
if(closeBoard){closeBoard.textContent='Fechar boardview';menu.append(closeBoard);}
more.append(menu);append(tools,more,gear);
append(top,brand,docs,work,tools);
const status=group('Estado do documento','studio-status');
append(status,filename,header.querySelector('#save-indicator'),header.querySelector('.privacy'));
if(filename)filename.classList.add('studio-filename');
header.classList.add('studio-header');header.prepend(top,status);
for(const el of children)if(el.parentElement===header&&el!==top&&el!==status)menu.append(el);
// Primary bench controls are together; navigation tools are below the canvas.
const toolbar=document.querySelector('.workspace>.toolbar'),search=toolbar.querySelector('.board-search'),faces=toolbar.querySelector('.seg'),camera=toolbar.querySelector('.row');
const bench=group('Leitura e diagnóstico','studio-bench');
append(bench,measure,diagnosis);search.after(bench);faces.classList.add('studio-faces');
if(camera){camera.classList.add('studio-camera');document.getElementById('viewport').after(camera);
 const controls=camera.querySelector('.board-tools-menu');
 if(controls){controls.querySelector('summary').textContent='Ferramentas';}
 const fit=document.getElementById('fit');fit.textContent='⛶';fit.setAttribute('aria-label','Ajustar à tela');
 const mirror=document.getElementById('mirror');mirror.textContent='⇋';mirror.setAttribute('aria-label','Espelhar horizontalmente');
 const clear=document.getElementById('clear');clear.textContent='×';clear.title='Limpar seleção';clear.setAttribute('aria-label','Limpar seleção');
}
// Order tabs by actual bench use; notes and repair history are available only from Mais.
const tabs=document.querySelector('.inspector-tabs');for(const key of ['diagnostic','pads','nets','measurements','notes','repairs'])tabs.append(document.getElementById('tab-'+key));
document.getElementById('tab-pads').textContent='Pinos';
document.getElementById('tab-nets').textContent='Redes';
const closeMenus=except=>{for(const d of [more,panelChoice,document.getElementById('measure-layer-options')])if(d&&d!==except)d.open=false;};
document.addEventListener('pointerdown',e=>{for(const d of [more,panelChoice,document.getElementById('measure-layer-options')])if(d?.open&&!d.contains(e.target))d.open=false;});
for(const d of [more,panelChoice,document.getElementById('measure-layer-options')])d?.addEventListener('toggle',()=>{if(d.open)closeMenus(d);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){for(const d of [more,panelChoice,document.getElementById('measure-layer-options')])if(d?.open){d.open=false;d.querySelector('summary')?.focus();}}});
menu.addEventListener('click',e=>{if(e.target.closest('button,label'))more.open=false;});

function updateDocActions(){const hasBoard=!!activeBoardHash();for(const b of menu.querySelectorAll('[data-inspector-section]'))b.disabled=!hasBoard;}
window.addEventListener('upstation-board-ready',updateDocActions);
window.addEventListener('upstation-board-closed',updateDocActions);
updateDocActions();
