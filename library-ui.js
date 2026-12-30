import {graphicAsset,graphicCredits} from './library-graphics.js';
import {schematicEvidence} from './schematic-evidence.js';
import {taxonomy,categoryName,plateIdentity,isPhysicalLayout,filterSuggestedModels} from './plate-identity.js';
import { boardStartup,openFile,importEquipmentRecords,activeBoardHash,closeBoardByHash,hasBoardTab } from './app.js';
import { readPreferences,savePreference,preferenceKeys,migrateWorkspacePreference,migrateFolderPreferences,verifiedWorkspaceLayout,readActiveEquipment,writeActiveEquipment } from './workspace-preferences.js';
import { forgetPdfAssociation,pdfStartup,openPdf,showEquipmentMode,restoreEquipmentPdf,captureEquipmentPdf,captureEquipmentLayout,restoreEquipmentLayout,closePdfByHash,finishEquipmentClose,hasPdfTab } from './pdf-reader.js';

const panel = document.createElement('section');
panel.hidden = true;
panel.id = 'library-panel';
panel.innerHTML = `<header><strong>Biblioteca local</strong><button data-action="close">Fechar</button></header>
<p data-role="status" role="status"></p>
<div><p data-role="library-location">Nenhuma pasta configurada</p>
<div class="library-actions"><button data-action="import">Importar material técnico</button><details><summary>Gerenciar acervo</summary><button data-action="folder">Selecionar / alterar pasta da biblioteca</button><button data-action="disable">Desativar biblioteca</button><button data-action="audit">Organizar acervo</button><button data-action="scan">Atualizar catálogo</button><button data-action="rehash">Revalidar SHA-256</button><button data-action="removed">Itens removidos do catálogo</button><button data-action="quarantine">Quarentena</button>
</details></div><div data-role="import-drop" tabindex="0" style="padding:16px;border:1px dashed currentColor">Arraste esquemas e boardviews do mesmo equipamento aqui (desktop)</div><div class="library-search"><input data-role="query" placeholder="Pesquisar placa ou modelo (ex.: EDM010)" aria-label="Pesquisar biblioteca"><select data-role="scope" aria-label="Tipo de pesquisa"><option value="plates">Placas</option><option value="favorites">Favoritos</option><option value="recent">Recentes</option><option value="files">Arquivos e conteúdo</option></select></div><div data-role="browse" hidden><nav data-role="breadcrumbs" aria-label="Caminho da biblioteca" hidden></nav><details data-role="folder-tree" open><summary>Navegar por pastas</summary><div data-role="folder-children" aria-live="polite"></div></details></div><div data-role="link-tools" hidden><button data-action="organize-selected" class="primary">Organizar selecionados (0)</button><button data-action="clear-links">Limpar seleção</button></div></div>
<details><summary>Acervo existente e alterações</summary><div data-role="sources"></div><div data-role="changes"></div></details>
<div class="row library-mass-actions"><button data-action="bulk-review">Organização em massa</button><button data-action="archives">Compactados</button><button data-action="archive-mass">Analisar compactados em massa</button><button data-action="organization-queue">Fila de organização</button><button data-action="review">Fila de revisão</button></div><div data-role="review" hidden></div><div data-role="results"></div><div data-role="pagination" class="library-pagination"></div>`;
document.body.append(panel);
const toggle = document.createElement('button');
toggle.textContent = 'Biblioteca';
document.querySelector('header').append(toggle);
const get = role => panel.querySelector('[data-role="' + role + '"]');
const action = role => panel.querySelector('[data-action="' + role + '"]');
const api = window.upstationLibrary;
const management=panel.querySelector('.library-actions details');
management.className='library-management';
const sourcesDetails=panel.querySelector(':scope > details'),massActions=panel.querySelector('.library-mass-actions');
management.append(get('library-location'),sourcesDetails,massActions);
// The unified file opener and native drag/drop remain available outside management.
get('import-drop').removeAttribute('tabindex');
const toolbar=panel.querySelector('.library-search');panel.querySelector('header').after(toolbar);
const actions=panel.querySelector('.library-actions');panel.querySelector('header').insertBefore(actions,action('close'));
const filters=document.createElement('div');filters.className='library-document-filters';filters.setAttribute('role','group');filters.setAttribute('aria-label','Filtrar documentos');
let documentType='all';
for(const [value,label] of [['all','Todos'],['boardview','Com BV'],['schematic','Com esquema'],['both','Com ambos']]){
 const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.documentType=value;b.setAttribute('aria-pressed',String(value==='all'));filters.append(b);
 b.onclick=()=>{documentType=value;for(const c of filters.children)c.setAttribute('aria-pressed',String(c===b));plateOffset=folderOffset=0;void search();};
}
toolbar.after(filters);
const graphicSwitch=document.createElement('button');graphicSwitch.type='button';graphicSwitch.id='library-view-mode';
let graphicPreference=localStorage.getItem('upstation-library-view'),graphicView=graphicPreference!=='compact';
function updateGraphicView(){panel.classList.toggle('graphic-library',graphicView);graphicSwitch.textContent=graphicView?'Lista compacta':'Grade gráfica';graphicSwitch.setAttribute('aria-pressed',String(graphicView));}
graphicSwitch.onclick=()=>{graphicView=!graphicView;graphicPreference=graphicView?'graphic':'compact';try{localStorage.setItem('upstation-library-view',graphicPreference);}catch{}updateGraphicView();void search();};
const creditsButton=itemButton('Créditos das imagens',()=>{const d=document.createElement('dialog');d.className='library-credits';d.append(line('Imagens locais para identificação visual. As marcas pertencem aos respectivos proprietários.'),line('Logos: Simple Icons, CC0-1.0 · '+graphicCredits.logoSource));for(const p of graphicCredits.photos)d.append(line(p.title+' — '+p.author+' · '+p.license+' · '+p.changes),line(p.source+' · '+p.licenseUrl));d.append(itemButton('Fechar',()=>d.close()));panel.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();});
management.append(creditsButton);
graphicSwitch.disabled=!api?.browsePlateFolders;
const formatControls=document.createElement('div');formatControls.className='library-view-controls';formatControls.append(graphicSwitch);
filters.after(formatControls);updateGraphicView();
// A stable catalog navigation rail and document pane. No physical folder changes.
const scopeControl=get('scope'),scopeTabs=document.createElement('nav');scopeTabs.className='library-scope-tabs';scopeTabs.setAttribute('aria-label','Seções da biblioteca');
for(const [value,label] of [['plates','Pastas'],['favorites','Favoritos'],['recent','Recentes'],['files','Arquivos']]){
 const b=itemButton(label,()=>{scopeControl.value=value;scopeControl.dispatchEvent(new Event('change'));});b.dataset.scope=value;b.setAttribute('aria-pressed',String(value==='plates'));scopeTabs.append(b);
}
scopeControl.hidden=true;toolbar.append(scopeTabs);
const layout=document.createElement('div');layout.className='library-catalog-layout';
const navigation=document.createElement('aside');navigation.className='library-navigation-pane';navigation.setAttribute('aria-label','Categorias e pastas');
const collection=document.createElement('section');collection.className='library-collection-pane';collection.setAttribute('aria-label','Placas e documentos');
const catalogTitle=document.createElement('h2');catalogTitle.textContent='Placas';catalogTitle.className='library-collection-title';
navigation.append(get('browse'));collection.append(catalogTitle,get('link-tools'),get('results'),get('pagination'));layout.append(navigation,collection);panel.append(layout);
panel.classList.add('library-workspace-v2');
const globalScopeLabel=document.createElement('label'),searchHere=document.createElement('input');searchHere.type='checkbox';searchHere.setAttribute('aria-label','Pesquisar somente nesta pasta');globalScopeLabel.className='library-search-here';globalScopeLabel.append(searchHere,document.createTextNode(' Somente nesta pasta'));globalScopeLabel.hidden=true;formatControls.append(globalScopeLabel);
searchHere.onchange=()=>{if(!searchHere.checked&&get('query').value.trim())folderBranch=[];plateOffset=folderOffset=0;void search();};
const advanced=document.createElement('details');advanced.className='library-advanced';
advanced.innerHTML='<summary>Mais filtros</summary><div class="row"><label>Categoria <input data-facet="category" maxlength="120"></label><label>Marca <input data-facet="manufacturer" maxlength="120"></label><label>Modelo <input data-facet="model" maxlength="120"></label><label>Revisão <input data-facet="revision" maxlength="120"></label><button type="button">Limpar</button></div>';
formatControls.append(advanced);
const managementBody=document.createElement('div');managementBody.className='library-management-body';
const organizeMenu=document.createElement('details');organizeMenu.className='library-organize-menu';const organizeSummary=document.createElement('summary');organizeSummary.textContent='Organizar acervo';organizeMenu.append(organizeSummary);
action('audit').textContent='Auditar duplicatas';organizeMenu.append(action('audit'),massActions);
const advancedMenu=document.createElement('details');advancedMenu.className='library-settings-menu';const advancedSummary=document.createElement('summary');advancedSummary.textContent='Configurações avançadas';advancedMenu.append(advancedSummary,action('rehash'),action('removed'),action('quarantine'),sourcesDetails,creditsButton,action('disable'));
const reconnectButton=itemButton('Reconectar última biblioteca',async()=>{try{await api.reconnectLibrary();await refresh();}catch(e){status(e.message);}});reconnectButton.hidden=true;
managementBody.append(get('library-location'),reconnectButton,action('folder'),action('scan'),organizeMenu,advancedMenu);
management.append(managementBody);

const currentFacets=()=>Object.fromEntries([...advanced.querySelectorAll('[data-facet]')].map(x=>[x.dataset.facet,x.value.trim()]));
let facetTimer;
advanced.addEventListener('input',()=>{clearTimeout(facetTimer);facetTimer=setTimeout(()=>{plateOffset=folderOffset=0;void search();},200);});
advanced.querySelector('button').onclick=()=>{for(const x of advanced.querySelectorAll('input'))x.value='';plateOffset=folderOffset=0;void search();};


let sequence = 0,plateOffset=0,folderOffset=0,folderBranch=[],activeLibraryPath=null;
const branchKey='upstation-library-last-folder';
function readLastBranch(){try{const saved=JSON.parse(localStorage.getItem(branchKey)||'null');if(saved?.library===activeLibraryPath&&Array.isArray(saved.branch)&&saved.branch.length<=3&&saved.branch.every(v=>typeof v==='string'&&v.length<=200))return saved.branch;}catch{}return [];}
function rememberBranch(){try{localStorage.setItem(branchKey,JSON.stringify({library:activeLibraryPath,branch:folderBranch}));}catch{}}
const evidenceLocation=api?.selectEvidenceRoot?line('Fichas técnicas: pasta adicional não configurada'):null;
const friendlyError=message=>String(message||'').replace(/^Error invoking remote method '[^']+':\s*/i,'').replace(/^Error:\s*/i,'');
const status = message => { get('status').textContent = friendlyError(message); };
function line(text) {
  const p = document.createElement('p');
  p.textContent = text;
  return p;
}
async function refresh() {
  if (!api) { status('Biblioteca de pastas disponível na versão desktop.'); return; }
  try {
    const roots = await api.listSources();
    const config=await api.configuration();if(evidenceLocation)evidenceLocation.textContent=config.evidenceRoot?'Fichas técnicas: '+config.evidenceRoot:'Fichas técnicas: pasta adicional não configurada';if(activeLibraryPath!==config.activePath){activeLibraryPath=config.activePath;folderBranch=readLastBranch();folderOffset=plateOffset=0;}action('disable').disabled=!config.activePath;reconnectButton.hidden=!!config.activePath||!config.lastActivePath||!api.reconnectLibrary;for(const key of ['import','scan','rehash','audit','bulk-review','archives','archive-mass','organization-queue'])action(key).disabled=!config.activePath;
    get('sources').replaceChildren(...config.legacy.map(path => line(path)));get('library-location').textContent=config.activePath|| (roots.length?'Biblioteca desconectada. Arquivos e catálogo preservados.':'Nenhuma pasta configurada.');
    await search();
  } catch (error) { status(error.message); }
}
function itemButton(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b;}
const folderLabels=['Não classificados','Fabricante não informado','Modelo não identificado'];
function setFolderBranch(next){
 folderBranch=next;rememberBranch();if(folderBranch.length&&get('query').value.trim())searchHere.checked=true;if(!folderBranch.length)searchHere.checked=false;plateOffset=folderOffset=0;get('folder-children').replaceChildren(line('Carregando…'));void search();
}
function renderBreadcrumbs(){
 const nav=get('breadcrumbs');nav.replaceChildren();nav.hidden=!folderBranch.length;
 globalScopeLabel.hidden=!folderBranch.length;if(!folderBranch.length)return;
 nav.append(itemButton('Todas as placas',()=>setFolderBranch([])));
 folderBranch.forEach((value,index)=>{
  const divider=document.createElement('span');divider.textContent='/';divider.setAttribute('aria-hidden','true');
  const b=itemButton(value||folderLabels[index],()=>setFolderBranch(folderBranch.slice(0,index+1)));
  if(index===folderBranch.length-1)b.setAttribute('aria-current','location');
  nav.append(divider,b);
 });
}
function graphicFallback(kind){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 64 48');svg.setAttribute('class','library-folder-art glyph');svg.setAttribute('aria-hidden','true');
 const paths={game:'M16 15 Q7 15 5 32 Q5 40 14 35 L23 28 H41 L50 35 Q59 40 59 32 Q57 15 48 15 Z M17 19 V28 M12 24 H22 M45 22 H46 M51 27 H52',laptop:'M13 7 H51 V34 H13 Z M13 34 L5 40 H59 L51 34',screen:'M8 7 H56 V35 H8 Z M32 35 V42 M22 42 H42',tower:'M19 4 H45 V44 H19 Z M24 12 H40 M24 18 H40 M32 36 H33',folder:'M5 12 H25 L30 18 H59 V41 H5 Z',plate:'M9 6 H55 V42 H9 Z M21 15 H43 V33 H21 Z M14 11 H17 M47 37 H50 M26 10 V15 M38 10 V15 M26 33 V38 M38 33 V38'};
 const path=document.createElementNS(ns,'path');path.setAttribute('d',paths[kind]||paths.folder);path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','2.3');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');svg.append(path);return svg;
}
function renderFolderChildren(result){
 const box=get('folder-children');box.replaceChildren();
 get('folder-tree').classList.toggle('library-leaf',folderBranch.length===3);if(folderBranch.length===3)return;
 for(const child of result.folders){
  const name=child.name||folderLabels[folderBranch.length];
  const b=itemButton(name+' ('+child.count+')',()=>setFolderBranch([...folderBranch,child.name]));
  b.className='library-folder';
  if(graphicView){const visual=graphicAsset(folderBranch,child.name),nameSpan=document.createElement('span'),count=document.createElement('small');nameSpan.className='library-folder-name';nameSpan.textContent=name;count.textContent=child.count+' placa'+(child.count===1?'':'s');
   b.replaceChildren();b.setAttribute('aria-label',name+' ('+child.count+')');
   if(visual.src){const img=document.createElement('img');img.src=visual.src;img.alt='';img.loading='lazy';img.decoding='async';img.className='library-folder-art '+visual.kind;img.onerror=()=>{img.replaceWith(graphicFallback(visual.glyph));};b.append(img);}else b.append(graphicFallback(visual.glyph));
   b.append(nameSpan,count);
  }box.append(b);
 }
 if(!result.total)box.append(line('Nenhuma pasta corresponde à pesquisa.'));
 if(result.total>50){
  const previous=itemButton('Pastas anteriores',()=>{folderOffset=Math.max(0,folderOffset-50);void search();}),next=itemButton('Mais pastas',()=>{folderOffset+=50;void search();});
  previous.disabled=folderOffset===0;next.disabled=folderOffset+50>=result.total;
  box.append(previous,next);
 }
}
get('folder-tree').addEventListener('toggle',()=>{if(get('folder-tree').open&&!get('browse').hidden)void search();});
// Keep confirmations in the same renderer, with cancellation as the default.
function confirmLibrary(title,message,acceptLabel){
 const d=document.createElement('dialog'),heading=document.createElement('h2'),detail=document.createElement('p'),row=document.createElement('div');
 heading.textContent=title;heading.id='library-confirm-title';detail.textContent=message;
 d.className='library-confirm';d.setAttribute('aria-labelledby',heading.id);
 row.className='row';const cancel=itemButton('Cancelar',()=>d.close('cancel')),accept=itemButton(acceptLabel,()=>d.close('accept'));
 row.append(cancel,accept);d.append(heading,detail,row);panel.append(d);
 return new Promise(resolve=>{d.addEventListener('close',()=>{const accepted=d.returnValue==='accept';d.remove();resolve(accepted);},{once:true});d.showModal();cancel.focus();});
}
function removalButton(row,scope='document'){
 const b=itemButton(scope==='folder'?'Remover equipamento do catálogo':'Remover do catálogo',async()=>{
  if(!await confirmLibrary('Remover do catálogo?',scope==='folder'?'Ocultar os documentos desta pasta da biblioteca? Arquivos originais e registros serão preservados. Você poderá restaurar o equipamento.':'Remover este documento apenas do catálogo? O arquivo original será preservado e você poderá restaurá-lo.','Remover do catálogo'))return;
  b.disabled=true;try{await api.excludeCatalog(row.id,row.sha256,scope);selectedLinks.delete(row.id);plateOffset=0;await search();if(!get('review').hidden)await renderReview();status('Removido do catálogo. Arquivos preservados.');}catch(e){status(e.message);b.disabled=false;}
 });return b;
}
action('removed').disabled=!api?.listExclusions;
action('removed').onclick=async()=>{
 const d=document.createElement('dialog'),heading=document.createElement('h2');heading.textContent='Itens removidos do catálogo';const list=document.createElement('div');list.className='catalog-removed-list';
 const error=line('');error.setAttribute('role','alert');
 async function render(){try{const rows=await api.listExclusions();list.replaceChildren();if(!rows.length)list.append(line('Nenhum item removido desta biblioteca.'));for(const row of rows){const item=document.createElement('div');const b=itemButton('Restaurar',async()=>{b.disabled=true;try{await api.restoreCatalog(row.id);await render();await search();if(!get('review').hidden)await renderReview();}catch(e){error.textContent=e.message;b.disabled=false;}});item.append(line((row.scope==='folder'?'Equipamento · ':'Documento · ')+row.path),b);list.append(item);}}catch(e){error.textContent=e.message;}}
 d.append(heading,list,error,itemButton('Fechar',()=>d.close()));panel.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();await render();
};
const displayName=d=>d.candidate?.titles?.[0]||d.name;
const availableDoc=d=>d.change!=='unavailable'&&!(d.kind==='boardview'&&d.indexError);
function distinctDocs(rows,kind){const unique=new Map();for(const d of rows){if(d.kind!==kind||kind==='schematic'&&d.candidate?.staticBoard)continue;const prior=unique.get(d.sha256);if(!prior||prior.change==='unavailable'&&d.change!=='unavailable'||prior.virtual&&!d.virtual&&d.change!=='unavailable'||prior.candidate&&!d.candidate&&availableDoc(d))unique.set(d.sha256,d);}return [...unique.values()];}
function preferredDocs(group){try{migrateWorkspacePreference(localStorage,group.legacyKey,group.key,group.documents);if(!group.identityConflict&&!readPreferences(localStorage).has(group.key)){const legacy=(group.legacyKeys||[]).filter(key=>key!==group.key&&readPreferences(localStorage).has(key));if(legacy.length===1)migrateWorkspacePreference(localStorage,legacy[0],group.key,group.documents);}return {...JSON.parse(localStorage.getItem('upstation-equipment-preference:'+group.key)||'{}'),...readPreferences(localStorage).get(group.key)};}catch{return {};}}
let openingPlate=false,activeWorkspace=null,pendingWorkspace=readActiveEquipment(localStorage);
const closedContextKeys=new Set();
function saveWorkspace(key,patch){try{return savePreference(localStorage,key,patch);}catch(error){status('Preferência não salva: '+error.message);}}
function setActiveWorkspace(value){activeWorkspace=value;pendingWorkspace=null;try{writeActiveEquipment(localStorage,value);}catch{}closeEquipmentButton.hidden=!value;}
const closeEquipmentButton=itemButton('Fechar equipamento',async()=>{
 const context=activeWorkspace;if(!context||openingPlate)return;
 captureEquipmentPdf();saveCurrentLayout(captureEquipmentLayout());openingPlate=true;closeEquipmentButton.disabled=true;
 try{const shared=sharedDocuments(context);closedContextKeys.add(context.key);setActiveWorkspace(null);if(context.pdf&&!shared.pdf)await closePdfByHash(context.pdf);if(context.board&&!shared.board)await closeBoardByHash(context.board);finishEquipmentClose();}
 catch(e){status(e.message);}finally{openingPlate=false;closeEquipmentButton.disabled=false;}
});
closeEquipmentButton.hidden=true;closeEquipmentButton.title='Fechar os documentos deste equipamento; preservar registros e outras abas';toggle.after(closeEquipmentButton);
function matchingContext(context,state){return context&&state.board===context.contextBoard&&(!context.pdf||state.pdf===context.pdf);}
function rememberedContext(state){
 const candidates=[];
 for(const [key,pref] of readPreferences(localStorage)){
  if(closedContextKeys.has(key))continue;
  const board=pref.board||null,pdf=pref.pdf||null;
  if(!board||state.board!==board||pdf&&state.pdf!==pdf||!hasBoardTab(board)||pdf&&!hasPdfTab(pdf))continue;
  if(!verifiedWorkspaceLayout(pref.layout,board,pdf))continue;
  candidates.push({key,board,pdf,contextBoard:board});
 }
 return candidates.length===1?candidates[0]:null;
}
function sharedDocuments(context){
 const other=[...readPreferences(localStorage)].filter(([key,pref])=>key!==context.key&&pref.board&&pref.pdf&&hasBoardTab(pref.board)&&hasPdfTab(pref.pdf));
 return {board:other.some(([,p])=>p.board===context.board&&p.pdf!==context.pdf),pdf:other.some(([,p])=>p.pdf===context.pdf&&p.board!==context.board)};
}
function saveCurrentLayout(state){
 if(!activeWorkspace||!matchingContext(activeWorkspace,state))return;
 const {board,pdf,key}=activeWorkspace,layout=verifiedWorkspaceLayout({...state,board,pdf},board,pdf);
 if(layout&&JSON.stringify(readPreferences(localStorage).get(key)?.layout)!==JSON.stringify(layout))saveWorkspace(key,{layout});
}
window.addEventListener('upstation-equipment-layout',e=>{
 if(openingPlate)return;const state=e.detail;
 // Reattach a previously confirmed equipment only after both exact documents
 // have been recovered. Never use name or a matching code as evidence.
 if(activeWorkspace&&!matchingContext(activeWorkspace,state))setActiveWorkspace(null);
 if(!activeWorkspace){
  const context=matchingContext(pendingWorkspace,state)?pendingWorkspace:rememberedContext(state);
  if(context){const layout=verifiedWorkspaceLayout(readPreferences(localStorage).get(context.key)?.layout,context.board,context.pdf);setActiveWorkspace(context);if(layout){restoreEquipmentLayout(layout);return;}}
 }
 saveCurrentLayout(state);
});
window.addEventListener('upstation-pdf-workspace',e=>{
 if(openingPlate||!activeWorkspace)return;
 const {board,state}=e.detail;
 if(state?.hash===activeWorkspace.pdf&&activeWorkspace.contextBoard===board){const previous=readPreferences(localStorage).get(activeWorkspace.key)?.pdfState;if(JSON.stringify(previous)!==JSON.stringify(state))saveWorkspace(activeWorkspace.key,{pdfState:state});}
});
window.addEventListener('pagehide',()=>{if(!openingPlate){captureEquipmentPdf();saveCurrentLayout(captureEquipmentLayout());}});
// The four physical path fields are selected in order; custom values remain possible.
function identityForm(form,batch){
 form.classList.add('plate-identity-form');
 const model=filterSuggestedModels(batch.model,batch.manufacturer).toUpperCase(),code=(batch.boardCode||'').toUpperCase();
 let family=batch.family||'',brand=batch.manufacturer||'',category=batch.category||'';
 const ps=model.match(/\b(?:PS|PLAYSTATION\s*)([2345])\b/),xbox=model.match(/\bXBOX[ -](360|ONE|SERIES)\b/);
 if(!family||family==='PlayStation'||family==='Xbox'){
  if(ps||/^EDM[-_ ]?\d{3}$/.test(code))family='PlayStation '+(ps?.[1]||'5');
  else if(xbox)family='Xbox '+({'360':'360',ONE:'One',SERIES:'Series'}[xbox[1]]);
  else if(/\bSWITCH\b/.test(model)||/^(?:HEG|HAC|HDH)-?CPU/.test(code))family='Switch';
 }
 if(!brand)brand=family.startsWith('PlayStation')?'Sony':family.startsWith('Xbox')?'Microsoft':family==='Switch'?'Nintendo':'';
 if(!category){if(['sony','microsoft','nintendo','sega'].includes(brand.toLowerCase())||/^(PlayStation|Xbox|Switch)/.test(family))category='Videogame';else if(Object.keys(taxonomy.Notebook).some(v=>v.toLowerCase()===brand.toLowerCase()))category='Notebook';}
 try{if(category)category=categoryName(category);}catch{}
 const inputs={},lists={};
 function add(parent,name,label,value,required=false,options=[]){
  const field=document.createElement('label'),input=document.createElement('input');
  input.name=name;input.value=value||'';input.required=required;input.maxLength=required?100:name==='model'?25000:500;
  field.append(label,input);parent.append(field);inputs[name]=input;
  if(required&&name!=='boardCode'){const list=document.createElement('datalist');list.id='plate-'+name+'-'+Math.random().toString(36).slice(2);lists[name]=list;for(const v of options)list.append(new Option(v));input.setAttribute('list',list.id);parent.append(list);}
 }
 const canonical=(s,options)=>options.find(v=>v.toLowerCase()===String(s).trim().toLowerCase())||String(s||'').trim();
 add(form,'category','Categoria',category,true,Object.keys(taxonomy));
 const brands=()=>{const c=canonical(inputs.category.value,Object.keys(taxonomy));return Object.hasOwn(taxonomy,c)?taxonomy[c]:{};};
 add(form,'manufacturer','Fabricante',canonical(brand,Object.keys(brands())),true,Object.keys(brands()));
 const families=()=>{const b=brands(),m=canonical(inputs.manufacturer.value,Object.keys(b));return Object.hasOwn(b,m)?b[m]:[];};
 add(form,'family','Família / modelo do equipamento',canonical(family,families()),true,families());
 add(form,'boardCode','Código da placa',/^EDM[-_ ]?\d{3}$/.test(code)?'EDM-'+code.slice(-3):batch.boardCode,true);
 const preview=line('');preview.className='plate-destination';form.append(preview);
 const update=()=>{lists.manufacturer.replaceChildren(...Object.keys(brands()).map(v=>new Option(v)));lists.family.replaceChildren(...families().map(v=>new Option(v)));const raw=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]));let parts;try{const p=plateIdentity({...raw,layout:3});parts=[p.category,p.manufacturer,p.family,p.boardCode];}catch{parts=[raw.category||'Categoria',raw.manufacturer||'Fabricante',raw.family||'Família / modelo',raw.boardCode||'Código da placa'];}preview.textContent='Biblioteca / '+parts.join(' / ');};
 for(const k of ['category','manufacturer','family','boardCode'])inputs[k].addEventListener('input',update);update();
 const optional=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Informações complementares (opcionais)';optional.append(summary);
 add(optional,'model','Modelos compatíveis (separados por ponto e vírgula)',batch.entries?.some(e=>e.confirmed)?batch.model:filterSuggestedModels(batch.model,brand));
 let manualModels=false;inputs.model.addEventListener('input',()=>{manualModels=true;});inputs.manufacturer.addEventListener('input',()=>{if(!manualModels&&!batch.entries?.some(e=>e.confirmed))inputs.model.value=filterSuggestedModels(batch.model,inputs.manufacturer.value);});
 add(optional,'revision','Revisão',batch.revision);
 add(optional,'observations','Observações e termos de pesquisa',batch.observations);
 form.append(optional);
 return inputs;
}
const selectedLinks=new Map();
function updateLinkTools(){
 get('link-tools').hidden=!api?.inspectCatalogBatch||get('scope').value!=='files';
 action('organize-selected').textContent='Organizar selecionados ('+selectedLinks.size+')';action('organize-selected').disabled=!api?.inspectCatalogBatch||!selectedLinks.size||selectedLinks.size>50;
 action('clear-links').disabled=!selectedLinks.size;
}
action('clear-links').onclick=()=>{selectedLinks.clear();void search();};
action('organize-selected').onclick=async()=>{
 const selected=[...selectedLinks.values()].map(r=>({id:r.id,sha256:r.sha256}));if(!selected.length)return;
 try{action('organize-selected').disabled=true;status('Analisando documentos selecionados…');await importBatch(await api.inspectCatalogBatch(selected));}
 catch(e){status(e.message);}finally{updateLinkTools();}
};
function compatibleDocs(board,pdf){return !board||!pdf||!board.revision||!pdf.revision||board.revision===pdf.revision||board.revision==='Revisão não informada'||pdf.revision==='Revisão não informada';}
async function openPlate(group,boardDoc,pdfDoc){
 if(openingPlate)return;captureEquipmentPdf();saveCurrentLayout(captureEquipmentLayout());openingPlate=true;const pref=preferredDocs(group);try{
 if(boardDoc&&pdfDoc&&boardDoc.path.slice(0,boardDoc.path.length-boardDoc.name.length)!==pdfDoc.path.slice(0,pdfDoc.path.length-pdfDoc.name.length))throw Error('Documentos em pastas diferentes. Organize na mesma pasta.');
 const warnings=[];let hash=null,pdfOpened=false,identity=null;
 const matchesGroup=identity=>identity&&(isPhysicalLayout(group.layout)?identity.layout===group.layout&&['manufacturer','family','boardCode',...(group.layout===3?['category']:[])].every(k=>identity[k]===group[k]):['category','manufacturer','boardCode','revision'].every(k=>identity[k]===group[k]));
 if(boardDoc)try{
  const workspace=await api.openEquipment(boardDoc.id,true);if(!workspace?.board||workspace.board.sha256!==boardDoc.sha256||!matchesGroup(workspace.identity)||(workspace.board.revision||'')!==(boardDoc.revision||''))throw Error('Identificação ou arquivo alterado');
  const opened=await openFile(new File([workspace.board.bytes],workspace.board.name),'',true);
  if(opened!==boardDoc.sha256)throw Error('Não foi possível abrir o boardview confirmado');
  hash=opened;identity=workspace.identity;warnings.push(...workspace.warnings);warnings.push(...importEquipmentRecords(hash,workspace.records).warnings);
 }catch(e){warnings.push('Boardview: '+e.message);}
 if(pdfDoc)try{
  const workspace=await api.openEquipment(pdfDoc.id,true),doc=workspace?.pdf;
  if(!doc||doc.sha256!==pdfDoc.sha256||!matchesGroup(workspace.identity)||(doc.revision||'')!==(pdfDoc.revision||''))throw Error('Identificação ou arquivo alterado');
  if(identity&&!compatibleDocs(boardDoc,pdfDoc))throw Error('Revisões divergentes: escolha documentos compatíveis.');
  await openPdf(new File([doc.bytes],doc.name),null,false,1.25,false);pdfOpened=true;await restoreEquipmentPdf(pref.pdfState,doc.sha256);warnings.push(...workspace.warnings);
 }catch(e){warnings.push('Esquema: '+e.message);}
 if(hash||pdfOpened){
  showEquipmentMode(hash&&pdfOpened?'both':hash?'board':'pdf',hash&&pdfOpened?hash:false);
  const context={key:group.key,contextBoard:activeBoardHash(),board:hash||null,pdf:pdfOpened?pdfDoc.sha256:null};
  const layout=verifiedWorkspaceLayout(pref.layout,context.board,context.pdf);
  if(layout)restoreEquipmentLayout(layout);
  closedContextKeys.delete(group.key);setActiveWorkspace(context);
  saveWorkspace(group.key,{board:context.board,pdf:context.pdf,opened:Date.now(),pdfState:pref.pdf===context.pdf?pref.pdfState:null,layout:verifiedWorkspaceLayout({...captureEquipmentLayout(),board:context.board,pdf:context.pdf},context.board,context.pdf)});
  panel.hidden=true;
 }
 if(!boardDoc)warnings.push('Boardview indisponível.');
 if(!pdfDoc)warnings.push('Esquema indisponível.');
 if(warnings.length){status(warnings.join(' · '));document.getElementById('status').textContent=warnings.join(' · ');}
 }finally{openingPlate=false;}
}
// Candidate choice opens exact bytes, not a fabricated confirmed manifest.
async function openCandidatePlate(group,boardDoc,pdfDoc,confirmed=false){
 if(openingPlate)return;openingPlate=true;const pref=preferredDocs(group);
 try{
  captureEquipmentPdf();saveCurrentLayout(captureEquipmentLayout());
  let hash=null,pdfOpened=false;const warnings=[];
  if(boardDoc)try{
   if(boardDoc.identityStatus==='confirmed'){
    const w=await api.openEquipment(boardDoc.id,true);
    if(w.board?.sha256!==boardDoc.sha256)throw Error('Boardview alterado');
    hash=await openFile(new File([w.board.bytes],w.board.name),'',true);
    if(hash!==boardDoc.sha256)throw Error('Não foi possível abrir o boardview');
    warnings.push(...w.warnings,...importEquipmentRecords(hash,w.records).warnings);
   }else{
    const d=await api.openDocument(boardDoc.id);
    if(d.sha256!==boardDoc.sha256)throw Error('Boardview alterado');
    hash=await openFile(new File([d.bytes],d.name),'',true);
    if(hash!==boardDoc.sha256)throw Error('Não foi possível abrir o boardview');
    if(api.candidateRecords&&boardDoc.candidate)try{const w=await api.candidateRecords(boardDoc.id,hash);if(w.sha256===hash)warnings.push(...w.warnings,...importEquipmentRecords(hash,w.records).warnings);}catch(e){warnings.push('Registros técnicos: '+e.message);}
   }
  }catch(e){hash=null;warnings.push('Boardview: '+e.message);}
  if(pdfDoc)try{
   const d=await api.openDocument(pdfDoc.id);
   if(d.sha256!==pdfDoc.sha256)throw Error('PDF alterado');
   await openPdf(new File([d.bytes],d.name),null,false,1.25,false);pdfOpened=true;
   await restoreEquipmentPdf(pref.pdfState,d.sha256);
  }catch(e){warnings.push('PDF: '+e.message);}
  if(hash||pdfOpened){
   showEquipmentMode(hash&&pdfOpened?'both':hash?'board':'pdf',confirmed&&hash&&pdfOpened?hash:false);
   if(hash&&pdfOpened&&!confirmed)warnings.push('Documentos abertos para comparação; compatibilidade não confirmada.');
   const context={key:group.key,contextBoard:activeBoardHash(),board:hash,pdf:pdfOpened?pdfDoc.sha256:null};
   const layout=verifiedWorkspaceLayout(pref.layout,context.board,context.pdf);if(layout)restoreEquipmentLayout(layout);setActiveWorkspace(context);closedContextKeys.delete(group.key);
   const pair=confirmed&&hash&&pdfOpened?{board:hash,pdf:pdfDoc.sha256,confirmedAt:Date.now(),boardRevision:boardDoc.revision||'',pdfRevision:pdfDoc.revision||'',source:'manual'}:null;
   const pairs=pair?[pair,...(pref.confirmedPairs||[]).filter(v=>v.board!==pair.board||v.pdf!==pair.pdf)].slice(0,50):pref.confirmedPairs||[];
   saveWorkspace(group.key,{board:context.board,pdf:context.pdf,opened:Date.now(),confirmedPair:pair||pref.confirmedPair||null,confirmedPairs:pairs,pdfState:pref.pdf===context.pdf?pref.pdfState:null,layout:verifiedWorkspaceLayout({...captureEquipmentLayout(),board:context.board,pdf:context.pdf},context.board,context.pdf)});
   panel.hidden=true;
  }
  if(warnings.length){status(warnings.join(' · '));document.getElementById('status').textContent=warnings.join(' · ');}
 }finally{openingPlate=false;}
}
function choosePlate(group,force=false){
 const boards=distinctDocs(group.documents,'boardview').filter(availableDoc),pdfs=distinctDocs(group.documents,'schematic').filter(availableDoc),pref=preferredDocs(group);
 if(group.candidateGroup)return chooseCandidatePlate(group,force,boards,pdfs,pref);
 const board=boards.find(d=>d.sha256===pref.board)||(boards.length===1?boards[0]:null),pdf=pdfs.find(d=>d.sha256===pref.pdf)||(pdfs.length===1?pdfs[0]:null);
 if(!force&&compatibleDocs(board,pdf)&&(board||boards.length===0)&&(pdf||pdfs.length===0))return openPlate(group,board,pdf);
 const d=document.createElement('dialog'),title=document.createElement('h2');title.textContent=group.boardCode+' · escolher documentos';d.append(title);
 function picker(label,rows,selected){const l=document.createElement('label'),select=document.createElement('select');l.textContent=label;select.add(new Option(rows.length?'Não abrir':'Indisponível',''));for(const r of rows)select.add(new Option(r.name+(r.revision?' · rev. '+r.revision:'')+' · '+r.path,r.id));select.value=selected?.id||'';l.append(select);d.append(l);return select;}
 const bv=picker('Boardview',boards,board),pdfSelect=picker('Esquema',pdfs,compatibleDocs(board,pdf)?pdf:null);const warning=line('');warning.setAttribute('role','alert');d.append(warning);
 d.append(itemButton('Abrir',async()=>{const b=boards.find(r=>r.id===bv.value),p=pdfs.find(r=>r.id===pdfSelect.value);if(!b&&!p)return;if(!compatibleDocs(b,p)){warning.textContent='Revisões divergentes. Escolha documentos compatíveis ou abra apenas um.';return;}d.close();await openPlate(group,b,p);}),itemButton('Cancelar',()=>d.close()));panel.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
}
async function organizeConfirmedPair(group,board,pdf){
 if(!api.inspectCatalogBatch||!board||!pdf||!compatibleDocs(board,pdf)||pdf.candidate?.staticBoard)throw Error('Selecione um par de documentos compatíveis.');
 // Inspect the exact selected hashes before planning; the same planner validates
 // origin, destination and manifest again after native confirmation.
 const inspected=await api.inspectCatalogBatch([board,pdf].map(({id,sha256})=>({id,sha256})));
 const revision=[board.revision,pdf.revision].find(v=>v&&v!=='Revisão não informada')||'';
 const result=await importBatch(inspected,{...group,revision});
 if(!result)return;
 const destination=result.verifiedDestination;
 const b=destination?.documents.find(d=>d.kind==='boardview'&&d.sha256===board.sha256&&availableDoc(d));
 const p=destination?.documents.find(d=>d.kind==='schematic'&&d.sha256===pdf.sha256&&availableDoc(d));
 if(!b||!p||!compatibleDocs(b,p))throw Error('Cópia realizada, mas o par não foi confirmado no catálogo. Confira a pasta e atualize o catálogo.');
 // Keep the exact selected hashes, not filename guesses. No alternative is deleted.
 const next={...destination.identity,key:destination.key,folder:destination.folder,documents:destination.documents};
 const pair={board:b.sha256,pdf:p.sha256,boardRevision:b.revision||'',pdfRevision:p.revision||'',confirmedAt:Date.now(),source:'manual'};
 const prior=preferredDocs(next);
 saveWorkspace(next.key,{board:pair.board,pdf:pair.pdf,confirmedPair:pair,confirmedPairs:[pair,...(prior.confirmedPairs||[]).filter(v=>v.board!==pair.board||v.pdf!==pair.pdf)].slice(0,50),opened:Date.now()});
 await openPlate(next,b,p);
}
function chooseCandidatePlate(group,force,boards,pdfs,pref){
 const pair=pref.confirmedPair,b=boards.find(d=>d.sha256===pair?.board),p=pdfs.find(d=>d.sha256===pair?.pdf);
 if(!force&&b&&p&&compatibleDocs(b,p)&&(pair.boardRevision??'')===(b.revision||'')&&(pair.pdfRevision??'')===(p.revision||''))return openCandidatePlate(group,b,p,true);
 if(!force&&!group.identityConflict&&boards.length===1&&!pdfs.length&&!group.documents.some(d=>d.candidate?.staticBoard))return openCandidatePlate(group,boards[0],null);
 if(!force&&pdfs.length===1&&!boards.length&&!group.documents.some(d=>d.candidate?.staticBoard))return openCandidatePlate(group,null,pdfs[0]);
 const d=document.createElement('dialog'),title=document.createElement('h2');title.textContent=group.boardCode+' · escolher documentos';d.append(title,line('Compare as revisões. O mesmo código não garante compatibilidade elétrica.'));
 const staticPdfs=group.documents.filter(r=>r.candidate?.staticBoard&&availableDoc(r));
 function picker(label,rows,selected){const l=document.createElement('label'),select=document.createElement('select');l.textContent=label;select.setAttribute('aria-label',label);select.add(new Option('Não abrir',''));for(const r of rows)select.add(new Option(displayName(r)+(r.revision?' · rev. '+r.revision:'')+(r.candidate?' · candidato':' · confirmado'),r.id));select.value=selected?.id||'';l.append(select);d.append(l);return select;}
 const bv=picker('Boardview',boards,b||boards.find(x=>x.sha256===pref.board)||(boards.length===1?boards[0]:null));
 const pdf=picker('Esquema ou visualização PDF',[...pdfs,...staticPdfs],p||pdfs.find(x=>x.sha256===pref.pdf)||(pdfs.length===1?pdfs[0]:null));
 const check=document.createElement('input');check.type='checkbox';const label=document.createElement('label');label.className='candidate-confirm';label.append(check,' Confirmei a compatibilidade elétrica deste par; lembrar para os próximos acessos.');d.append(label);
 const warning=line('');warning.setAttribute('role','alert');d.append(warning);
 const organize=itemButton('Confirmar e organizar',async()=>{
  const board=boards.find(r=>r.id===bv.value),scheme=pdfs.find(r=>r.id===pdf.value);
  if(!check.checked||!board||!scheme||!compatibleDocs(board,scheme))return;
  d.close();try{await organizeConfirmedPair(group,board,scheme);}catch(e){status(e.message);}
 });organize.className='primary';
 const updateOrganize=()=>{organize.disabled=!api.inspectCatalogBatch||!check.checked||check.disabled;};
 const update=()=>{check.checked=false;const board=boards.find(r=>r.id===bv.value),scheme=pdfs.find(r=>r.id===pdf.value);check.disabled=!board||!scheme||!compatibleDocs(board,scheme);warning.textContent=board&&scheme&&!compatibleDocs(board,scheme)?'Revisões divergentes: confira a placa antes de confirmar.':'';updateOrganize();};bv.onchange=pdf.onchange=update;check.onchange=updateOrganize;update();
 d.append(organize,line('Confirmar e organizar: reúne o par selecionado no destino após revisão. As alternativas e os originais são preservados.'));
 d.append(itemButton('Abrir',async()=>{const board=boards.find(r=>r.id===bv.value),scheme=[...pdfs,...staticPdfs].find(r=>r.id===pdf.value);if(!board&&!scheme){warning.textContent='Escolha pelo menos um documento.';return;}const known=(pref.confirmedPairs||[]).some(v=>v.board===board?.sha256&&v.pdf===scheme?.sha256&&(v.boardRevision||'')===(board?.revision||'')&&(v.pdfRevision||'')===(scheme?.revision||''));const remember=(check.checked||known)&&!check.disabled;if(remember&&!compatibleDocs(board,scheme)){warning.textContent='Não é possível memorizar revisões divergentes. Abra para comparar.';return;}d.close();await openCandidatePlate(group,board,scheme,remember);}),...(pair?[itemButton('Esquecer associação',()=>{saveWorkspace(group.key,{confirmedPair:null,confirmedPairs:(pref.confirmedPairs||[]).filter(v=>v.board!==pair.board||v.pdf!==pair.pdf)});forgetPdfAssociation(pair.pdf,pair.board);d.close();void search();})]:[]),itemButton('Cancelar',()=>d.close()));
 panel.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
}
function editModelsButton(id,models){
 return itemButton('Editar modelos',()=>{
  const d=document.createElement('dialog'),form=document.createElement('form'),input=document.createElement('input'),heading=document.createElement('h2'),error=line('');
  heading.textContent='Modelos compatíveis';input.placeholder='Modelos separados por ponto e vírgula';input.value=models||'';input.maxLength=25000;input.setAttribute('aria-label','Modelos compatíveis');error.setAttribute('role','alert');
  const save=document.createElement('button');save.textContent='Salvar';const cancel=itemButton('Cancelar',()=>d.close());
  form.append(heading,line('Deixe vazio para remover todos.'),input,error,cancel,save);d.append(form);panel.append(d);
  d.addEventListener('close',()=>d.remove(),{once:true});
  form.onsubmit=async e=>{e.preventDefault();save.disabled=cancel.disabled=true;try{await api.addCompatibleModels(id,input.value.split(';').map(v=>v.trim()).filter(Boolean));d.close();await search();}catch(e){error.textContent=e.message;}finally{save.disabled=cancel.disabled=false;}};
  d.showModal();input.focus();
 });
}
async function viewSchematicEvidence(row){
 const d=document.createElement('dialog'),title=document.createElement('h2'),body=document.createElement('div'),input=document.createElement('input'),feedback=line('Consultando referências…');
 title.textContent='Referências do esquema';input.type='file';input.accept='.json';input.setAttribute('aria-label','Selecionar ficha de referências JSON');input.disabled=true;
 function render(fichas){body.replaceChildren();if(!fichas.length){body.append(line('Nenhuma ficha correspondente ao SHA-256 deste PDF na pasta. Escolha uma ficha JSON do acervo de triagem.'));return;}
 for(const ficha of fichas){const section=document.createElement('section');section.append(line(ficha.title||displayName(row)));
 for(const v of ficha.voltage)section.append(line(v.label+' · '+v.expected+' · pág. '+v.page+(v.states?' · '+v.states:'')+(v.source?' — '+v.source:'')));
 for(const v of ficha.explicitOrder)if(v.excerpt)section.append(line('Trecho documental · pág. '+v.page+' · '+v.excerpt));
 for(const v of ficha.pages)section.append(line('Pág. '+v.page+' · '+[v.markers,v.transitions].filter(Boolean).join(' · ')));
 body.append(section);}
 }
 input.onchange=async()=>{try{const f=input.files[0];if(!f||f.size>8*1024*1024)throw Error('Ficha ausente ou acima de 8 MB');const values=schematicEvidence(JSON.parse(await f.text()),row.sha256);if(!values.length)throw Error('Ficha não corresponde ao SHA-256 do esquema');render(values);feedback.textContent='Ficha correspondente ao PDF.';}catch(e){feedback.textContent=e.message;}};
 d.append(title,line(displayName(row)),line('Evidência documental; não é uma sequência validada nem um vínculo de geometria com o boardview.'),feedback,body,input,itemButton('Abrir esquema',async()=>{d.close();try{const doc=await api.openDocument(row.id);if(doc.sha256!==row.sha256)throw Error('Esquema alterado');await openPdf(new File([doc.bytes],doc.name),null,false,1.25,false);panel.hidden=true;}catch(e){status(e.message);}}),itemButton('Fechar',()=>d.close()));
 panel.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
 try{const fichas=await api.readSchematicEvidence(row.id,row.sha256);if(d.open){render(fichas);feedback.textContent='';input.disabled=false;}}catch(e){feedback.textContent=e.message;}
}
function renderPlates(result,seq){
 const box=get('results');box.replaceChildren();get('pagination').replaceChildren();
 for(const group of result.groups){
  const item=document.createElement('article');item.className='equipment-card';
  const title=document.createElement('strong');title.textContent=[group.boardCode,group.revision].filter(Boolean).join(' · ');
  // Use only existing licensed assets, and only for an exact known console family.
  const visual=graphicView?graphicAsset([group.category||'',group.manufacturer||''],group.family||''):null;
  if(visual?.kind==='photo'&&visual.src){const img=document.createElement('img');img.className='equipment-photo';img.src=visual.src;img.alt='';img.loading='lazy';img.decoding='async';img.onerror=()=>img.remove();item.append(img);}

  const info=line([...new Set([group.manufacturer,group.family,...group.models].filter(Boolean))].join(' · '));info.className='muted';info.title=[group.category,group.folder||''].filter(Boolean).join(' · ');
  const boards=distinctDocs(group.documents,'boardview'),pdfs=distinctDocs(group.documents,'schematic');
  const readable=boards.filter(availableDoc).length,staticCount=group.documents.filter(d=>d.candidate?.staticBoard).length;
  const badges=document.createElement('p');badges.className='equipment-docs';
  const addBadge=(label,kind)=>{const span=document.createElement('span');span.textContent=label;span.className='equipment-badge '+kind;badges.append(span);};
  addBadge(readable?readable+' boardview(s)':'Sem BV legível',readable?boards.some(d=>availableDoc(d)&&d.identityStatus==='confirmed'&&!d.candidate)?'available':'candidate':'missing');
  const pdfCount=pdfs.filter(availableDoc).length;addBadge(pdfCount?pdfCount+' esquema(s)':'Sem esquema',pdfCount?pdfs.some(d=>availableDoc(d)&&d.identityStatus==='confirmed'&&!d.candidate)?'available':'candidate':'missing');
  if(staticCount)addBadge(staticCount+' visualização(ões) PDF','candidate');
  if(group.candidateGroup||group.documents.some(d=>d.candidate))addBadge('Candidatos para revisão','candidate');
  if(group.identityConflict)addBadge('Identidades divergentes','candidate');

  const detail=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Detalhes e documentos';detail.append(summary);
  const displayed=group.documents.filter(d=>!d.candidate||!group.documents.some(v=>v.kind===d.kind&&v.sha256===d.sha256&&v.identityStatus==='confirmed'&&availableDoc(v)));
  const preferred=preferredDocs(group);
  for(const row of displayed){const l=line(displayName(row)+(row.revision?' · rev. '+row.revision:'')+(row.candidate?' · candidato':'')+((row.kind==='boardview'&&preferred.board===row.sha256||row.kind==='schematic'&&preferred.pdf===row.sha256)&&preferred.confirmedPair?' · par escolhido':'')+(row.indexError?' · falha de leitura':'')+(row.candidate?.staticBoard?' · PDF estático':'')+(row.virtual?' · vínculo local':'')+(row.change==='unavailable'?' · indisponível':''));l.title=[row.path,...(row.candidate?.origins||[]).map(o=>o.archive+' / '+o.entry)].join('\n');
   if(group.candidateGroup&&row.change!=='unavailable')l.append(' ',itemButton('Abrir',()=>openCandidatePlate(group,row.kind==='boardview'?row:null,row.kind==='schematic'?row:null)));
   if(api.readSchematicEvidence&&row.kind==='schematic'&&!row.candidate?.staticBoard&&row.change!=='unavailable')l.append(' ',itemButton('Referências',()=>viewSchematicEvidence(row)));
   if(api.excludeCatalog&&row.change!=='unavailable')l.append(' ',removalButton(row));
   detail.append(l);
  }
  detail.append(itemButton('Escolher documentos',()=>choosePlate(group,true)));
  // The presence of a start sequence is checked only on request, with the
  // exact board hash; never presume a candidate PDF/board pair is compatible.
  const technicalBoard=boards.find(d=>availableDoc(d)&&d.sha256===preferred.board)||(boards.filter(availableDoc).length===1?boards.find(availableDoc):null);
  if(technicalBoard&&(api.equipmentRecordsByHash||api.candidateRecords)){
   const feedback=line('');const inspect=itemButton('Verificar dados técnicos',async()=>{
    inspect.disabled=true;feedback.textContent='Conferindo SHA-256…';
    try{const record=technicalBoard.candidate&&api.candidateRecords?await api.candidateRecords(technicalBoard.id,technicalBoard.sha256):await api.equipmentRecordsByHash(technicalBoard.sha256);
     if(record?.sha256!==technicalBoard.sha256){feedback.textContent='Registros não localizados de forma inequívoca.';return;}
     const kinds=record.records.filter(r=>r.data?.board?.sha256===technicalBoard.sha256);
     const start=kinds.some(r=>(/^Sequencia_Start/i.test(r.name)&&Array.isArray(r.data.requests)&&r.data.requests.length)||r.data.kind==='start-sequence'||r.data.methods?.some(m=>m.kind==='start'));
     if(start&&!badges.querySelector('[data-start]')){addBadge('Start vinculado por SHA','available');badges.lastChild.dataset.start='true';}
     feedback.textContent=(kinds.length?kinds.map(r=>r.name).join(' · '):'Nenhum JSON vinculado encontrado.')+(record.warnings?.length?' · '+record.warnings.length+' aviso(s)':'');
    }catch(e){feedback.textContent=friendlyError(e.message);}finally{inspect.disabled=false;}
   });detail.append(inspect,feedback);
  }
  const available=group.documents.find(d=>d.identityStatus==='confirmed'&&d.change!=='unavailable');
  const folderDoc=available||group.documents.find(d=>d.candidate&&d.change!=='unavailable');
  if(api.openEquipmentFolder&&folderDoc)detail.append(itemButton('Abrir pasta',async()=>{try{await api.openEquipmentFolder(folderDoc.id,folderDoc.sha256);}catch(e){status(e.message);}}));
  if(api.addCompatibleModels&&available)detail.append(editModelsButton(available.id,group.models.join('; ')));
  if(!group.candidateGroup&&api.inspectCatalogBatch&&available&&group.documents.length<=50&&group.documents.every(d=>d.change!=='unavailable')){
   const organize=itemButton('Organizar pasta completa',async()=>{organize.disabled=true;try{await importBatch(await api.inspectCatalogBatch(group.documents.map(({id,sha256})=>({id,sha256})),true));}catch(e){status(e.message);}finally{organize.disabled=false;}});
   detail.append(organize);
  }
  if(api.excludeCatalog&&available)detail.append(removalButton(available,'folder'));
  const primary=itemButton('Abrir equipamento',async()=>{primary.disabled=true;try{await choosePlate(group);}catch(e){status(e.message);}finally{primary.disabled=false;}});primary.disabled=!group.documents.some(availableDoc);primary.className='primary';
  const fav=itemButton(preferred.favorite?'★':'☆',()=>{saveWorkspace(group.key,{favorite:!preferred.favorite});void search();});fav.className='equipment-favorite';fav.title=fav.textContent==='★'?'Remover dos favoritos':'Adicionar aos favoritos';fav.setAttribute('aria-label',fav.title);fav.setAttribute('aria-pressed',String(fav.textContent==='★'));
  item.ondblclick=e=>{if(!primary.disabled&&!e.target.closest('button,summary,details,a,input'))primary.click();};
  item.tabIndex=0;item.setAttribute('aria-label','Equipamento '+title.textContent);item.onkeydown=e=>{if(e.target===item&&e.key==='Enter'){e.preventDefault();primary.click();}if(e.target===item&&(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')){e.preventDefault();detail.open=!detail.open;detail.querySelector('summary').focus();}};
  item.oncontextmenu=e=>{if(e.target.closest('input,textarea,select'))return;e.preventDefault();detail.open=true;detail.querySelector('summary').focus();};
  item.append(title,fav,info,badges,primary,detail);box.append(item);
 }
 if(!result.groups.length)box.append(line(get('scope').value==='favorites'?'Nenhum favorito nesta busca.':get('scope').value==='recent'?'Nenhum equipamento recente nesta busca.':'Nenhuma placa corresponde à busca e aos filtros.'));
 const previous=itemButton('Anterior',()=>{plateOffset=Math.max(0,plateOffset-30);void search();}),next=itemButton('Próxima',()=>{plateOffset+=30;void search();});previous.disabled=plateOffset===0;next.disabled=plateOffset+30>=result.total;
 if(result.total>30)get('pagination').append(previous,line((plateOffset+1)+'–'+Math.min(plateOffset+30,result.total)+' de '+result.total),next);
 status(result.total+' placas encontradas'+(result.linkError?' · '+result.linkError:''));
}
async function search() {
  if (!api) return;
  const seq = ++sequence;
  try {
    updateLinkTools();
    const scope=get('scope').value,query=get('query').value.trim().slice(0,240);
    if(!graphicPreference){graphicView=!/notebook/i.test(folderBranch[0]||'');updateGraphicView();}
    scopeTabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scope===scope)));
    catalogTitle.textContent=scope==='favorites'?'Favoritos':scope==='recent'?'Recentes':scope==='files'?'Arquivos':query?'Resultados da pesquisa':folderBranch.at(-1)||'Placas';

    const facets=currentFacets(),filtered=Object.values(facets).some(Boolean);
    get('browse').hidden=scope!=='plates'||!api.browsePlateFolders||filtered;filters.hidden=advanced.hidden=scope==='files';
    if(api.searchPlates&&scope!=='files'){
     const branch=scope==='plates'&&!filtered?folderBranch:[],keys=preferenceKeys(localStorage,scope==='plates'?'all':scope);
     renderBreadcrumbs();
     get('query').placeholder=branch.length&&searchHere.checked?'Pesquisar nesta pasta':'Pesquisar fabricante, modelo ou placa';
     const result=await api.searchPlates(query,plateOffset,keys,branch,documentType,facets,true);
     if(seq!==sequence)return;
     if(plateOffset>=result.total&&plateOffset>0){plateOffset=Math.max(0,Math.floor((result.total-1)/30)*30);void search();return;}
     renderPlates(result,seq);
     if(!get('browse').hidden&&get('folder-tree').open){
      const folders=await api.browsePlateFolders(branch,folderOffset,query,documentType,true);
      if(seq!==sequence||!get('folder-tree').open)return;
      if(folderOffset>=folders.total&&folderOffset>0){folderOffset=Math.max(0,Math.floor((folders.total-1)/50)*50);void search();return;}
      renderFolderChildren(folders);
     }
     return;
    }
    get('pagination').replaceChildren();
    const rows = await api.search(get('query').value.trim());
    if (seq !== sequence) return;
    const box = get('results');
    box.replaceChildren();
    for (const row of rows) {
      if(row.kind==='binary')continue;
      const item = document.createElement('div');
      const label = document.createElement('span');
      label.textContent = [row.name, 
        row.boardCode, row.family, row.revision, row.model, row.identityStatus==='confirmed'?'Confirmado':'A confirmar', row.page ? 'Pág. ' + row.page : '',
        row.match, row.change === 'unavailable' ? 'Indisponível' : ''].filter(Boolean).join(' · ');
      label.title = row.indexError || row.path;
      item.append(label);
      if (row.change !== 'unavailable') {
        if (['schematic', 'boardview'].includes(row.kind)) {
          if(api.inspectCatalogBatch){
           const check=document.createElement('input');check.type='checkbox';check.className='link-checkbox';check.setAttribute('aria-label','Selecionar '+row.name+' para organizar');check.checked=selectedLinks.has(row.id);
           check.onchange=()=>{if(check.checked){if(selectedLinks.size>=100){check.checked=false;status('Selecione até 100 documentos.');return;}selectedLinks.set(row.id,row);}else selectedLinks.delete(row.id);for(const other of box.querySelectorAll('.link-checkbox'))if(other.dataset.id===row.id)other.checked=check.checked;updateLinkTools();};check.dataset.id=row.id;item.prepend(check);
          }
          const open = document.createElement('button');
          open.textContent = 'Abrir';
          open.onclick = async () => {
            try {
              const doc = await api.openDocument(row.id, row.page ?? null);
              const file = new File([doc.bytes], doc.name);
              if (doc.kind === 'schematic') await openPdf(file, doc.page,false,1.25,false);
              else if(!await openFile(file,'',true))throw Error('Não foi possível abrir a placa');
              panel.hidden = true;
            } catch (error) { status(error.message); }
          };
          item.append(open,previewButton(row));
          if(api.excludeCatalog)item.append(removalButton(row));
          if(api.addCompatibleModels&&row.identityStatus==='confirmed')item.append(editModelsButton(row.id,row.model));
          if(api.openEquipment&&row.identityStatus==='confirmed'){
           const equipment=document.createElement('button');
           equipment.textContent='Abrir equipamento';
           equipment.onclick=async()=>{
            equipment.disabled=true;
            try{
             const workspace=await api.openEquipment(row.id);
             if(!workspace)throw Error('Sem identificação confirmada para este documento. Use Abrir.');
             const warnings=[...workspace.warnings];
             if(workspace.board){
              const hash=await openFile(new File([workspace.board.bytes],workspace.board.name),'',true);
              if(hash!==workspace.board.sha256)throw Error('Não foi possível abrir a placa confirmada');
              const imported=importEquipmentRecords(hash,workspace.records);
              warnings.push(...imported.warnings);
             }
             if(workspace.pdf)await openPdf(new File([workspace.pdf.bytes],workspace.pdf.name),row.kind==='schematic'?row.page:null,false,1.25,false);
             showEquipmentMode(workspace.board&&workspace.pdf?'both':workspace.board?'board':'pdf',workspace.board?.sha256??false);
             panel.hidden=true;
             if(warnings.length)alert(warnings.join('\n'));
            }catch(error){status(error.message);}finally{equipment.disabled=false;}
           };
           item.append(equipment);
          }
        }
        if(api.inspectCatalogDocument&&row.identityStatus!=='confirmed'){
          const copy = document.createElement('button');
          copy.textContent = 'Catalogar';
          copy.onclick = async () => {
            copy.disabled=true;
            try{await importBatch(await api.inspectCatalogDocument(row.id));}
            catch(error){status(error.message);}finally{copy.disabled=false;}
          };
          item.append(copy);
        }
      }
      box.append(item);
    }
    status(rows.length === 200 ? 'Primeiros 200 resultados. Refine a busca.' : rows.length + ' resultados');
  } catch (error) { if (seq === sequence) status(error.message); }
}
toggle.onclick = () => { panel.hidden = !panel.hidden; if (!panel.hidden) void refresh(); };
action('close').onclick = () => { panel.hidden = true; };
action('disable').disabled=!api;action('disable').onclick=async()=>{if(!await confirmLibrary('Desativar biblioteca?','A pasta, os arquivos, o catálogo e as medições serão preservados. Você poderá reconectar a última biblioteca.','Desativar biblioteca'))return;try{await api.disableLibrary();selectedLinks.clear();await refresh();status('Biblioteca desconectada. Seus dados foram preservados.');}catch(e){status(e.message);}};
action('folder').onclick = async () => {
  try { selectedLinks.clear();await api.addSource('personal'); await refresh(); }
  catch (error) { status(error.message); }
};
async function previewDocument(row){
 const dialog=document.createElement('dialog'),title=line(row.name),close=document.createElement('button'),surface=document.createElement('canvas'),info=line('Carregando pré-visualização…');
 close.textContent='Fechar';close.onclick=()=>dialog.close();surface.style.maxWidth='100%';surface.style.height='auto';dialog.style.maxWidth='90vw';dialog.append(title,close,info,surface);panel.append(dialog);
 let task,worker,renderTask,rejectWorker,closed=false;
 dialog.addEventListener('close',()=>{closed=true;renderTask?.cancel();worker?.terminate();rejectWorker?.(Error('Prévia encerrada'));if(task)void task.destroy().catch(()=>{});surface.width=surface.height=0;dialog.remove();},{once:true});
 dialog.showModal();
 try{
 if(row.size>64*1024*1024)throw Error('Prévia limitada a 64 MB. Use Abrir para o documento completo.');
 const doc=await api.openDocument(row.id,row.page??null);if(closed)return;
 if(doc.kind==='schematic'){
 const lib=await import('./vendor/pdfjs/pdf.mjs');if(closed)return;lib.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;
 task=lib.getDocument({data:new Uint8Array(doc.bytes),isEvalSupported:false,enableXfa:false,cMapUrl:new URL('./vendor/pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',import.meta.url).href});
 const pdf=await task.promise;if(closed)return;const page=await pdf.getPage(Math.max(1,Math.min(pdf.numPages,doc.page||1)));if(closed)return;
 const v=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.min(900/v.width,650/v.height,2)});surface.width=Math.ceil(viewport.width);surface.height=Math.ceil(viewport.height);renderTask=page.render({canvasContext:surface.getContext('2d'),viewport});await renderTask.promise;renderTask=null;if(!closed)info.textContent='Página '+page.pageNumber+' de '+pdf.numPages;
 }else{
 worker=new Worker('worker.js',{type:'module'});const bytes=new Uint8Array(doc.bytes);
 const board=await new Promise((resolve,reject)=>{rejectWorker=reject;worker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data.board);worker.onerror=e=>reject(Error(e.message));worker.postMessage({bytes,name:doc.name},[bytes.buffer]);});worker.terminate();worker=null;rejectWorker=null;if(closed)return;
 const b=board.bounds,w=b.maxX-b.minX,h=b.maxY-b.minY;if(!(w>0&&h>0))throw Error('Geometria indisponível');
 const scale=Math.min(860/w,560/h);surface.width=Math.ceil(w*scale)+24;surface.height=Math.ceil(h*scale)+24;const ctx=surface.getContext('2d');ctx.fillStyle='#292e28';ctx.fillRect(0,0,surface.width,surface.height);ctx.fillStyle='#d6c18a';
 for(const p of board.pins||[]){const x=12+(p.x-b.minX)*scale,y=12+(b.maxY-p.y)*scale;ctx.fillRect(x,y,Math.max(1,Math.min(6,(p.w||1)*scale)),Math.max(1,Math.min(6,(p.h||1)*scale)));}
 info.textContent='Prévia dos pads · '+(board.parts?.length||0)+' componentes · '+(board.pins?.length||0)+' pads';
 }
 }catch(e){if(!closed)info.textContent=e.message;}finally{worker?.terminate();worker=null;rejectWorker=null;if(task){await task.destroy().catch(()=>{});task=null;}}
}
function previewButton(row){const b=document.createElement('button');b.textContent='Pré-visualizar';b.onclick=()=>void previewDocument(row);return b;}
action('archives').disabled=!api?.listCatalogArchives;
action('archives').onclick=()=>{
 const d=document.createElement('dialog'),title=document.createElement('h2'),list=document.createElement('div'),pager=document.createElement('div'),query=document.createElement('input'),notice=line('');
 d.className='legacy-review-dialog';title.textContent='Compactados do acervo';list.className='legacy-candidates';pager.className='library-pagination';query.placeholder='Pesquisar compactados';query.setAttribute('aria-label','Pesquisar compactados');query.maxLength=240;
 let offset=0,busy=false,closed=false;
 const close=itemButton('Fechar',()=>d.close());
 async function render(){
  busy=true;query.disabled=close.disabled=true;list.replaceChildren(line('Carregando…'));pager.replaceChildren();
  try{
   const result=await api.listCatalogArchives(offset,query.value);if(closed)return;list.replaceChildren();notice.textContent=result.total+' compactado(s) inventariado(s)';
   for(const row of result.rows){
    const item=document.createElement('details'),summary=document.createElement('summary'),contents=document.createElement('div');summary.textContent=row.name+' · '+(row.size/1048576).toFixed(1)+' MiB'+(row.available?'':' · Indisponível');item.append(summary,line(row.path));const inspect=itemButton('Listar material técnico',async()=>{
     inspect.disabled=true;contents.replaceChildren(line('Lendo o diretório do compactado…'));
     try{const data=await api.inspectCatalogArchive(row.id);contents.replaceChildren(line(data.entries.length+' documento(s) · '+data.skipped+' outra(s) entrada(s) ignorada(s)'));
      const selected=new Map(),selectionNotice=line('Nenhum documento selecionado'),checks=[];
      const updateSelection=()=>{const size=[...selected.values()].reduce((n,e)=>n+e.size,0);selectionNotice.textContent=selected.size+' selecionado(s) · '+(size/1048576).toFixed(2)+' MiB'+(selected.size>100||size>256*1048576?' · Limite excedido':'');};
      for(const entry of data.entries){
       const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.disabled=!!entry.disabled;
       check.addEventListener('change',()=>{if(check.checked)selected.set(entry.id,entry);else selected.delete(entry.id);updateSelection();contents.querySelector('[data-archive-verification]')?.replaceChildren();});
       label.append(check,document.createTextNode(' '+entry.path+' · '+(entry.size/1048576).toFixed(2)+' MiB'+(entry.disabled?' · '+entry.disabled:'')));const item=document.createElement('div');item.append(label);contents.append(item);checks.push({check,entry});
      }
      const verification=document.createElement('div'),verify=itemButton('Verificar documentos selecionados',async()=>{
       const ids=[...selected.keys()],size=[...selected.values()].reduce((n,e)=>n+e.size,0);
       if(busy||!ids.length||ids.length>100||size>256*1048576)return;
       busy=true;verify.disabled=inspect.disabled=close.disabled=query.disabled=clear.disabled=true;
       for(const {check} of checks)check.disabled=true;
       verification.textContent='Extraindo e verificando integridade…';
       try{
        const selection={archiveSha256:data.archiveSha256,ids};
        const result=ids.length<=50&&api.inspectArchiveBatch?await api.inspectArchiveBatch(row.id,selection):await api.inspectCatalogArchive(row.id,selection);
        if(!closed){
         verification.replaceChildren(line(result.documents.length+' documento(s) verificado(s). Nenhum arquivo copiado para o acervo.'));
         const hints=result.identityHints||{},suggestion=[hints.manufacturer,hints.model,hints.boardCode,hints.revision?'Rev. '+hints.revision:''].filter(Boolean).join(' / ');
         verification.append(line('Identificação preliminar (nomes, caminhos e texto nativo disponível): '+(suggestion||'Revisão manual necessária')));
         if(hints.warning)verification.append(line(hints.warning));
         const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Integridade e procedência';details.append(summary,line('SHA-256 do compactado: '+result.archiveSha256));
         for(const doc of result.documents){
          details.append(line(doc.entryPath+' · SHA-256: '+doc.sha256));
          for(const code of doc.hints?.codes||[])details.append(line(code.code+' · '+code.evidence.map(e=>e==='document'?'Texto do esquema':'Nome ou caminho').join(' + ')));
          if(doc.warning)details.append(line(doc.warning));
         }
         verification.append(details);
         if(result.batchId){
          const organize=itemButton('Organizar documentos verificados',()=>{
           if(busy)return;
           // Existing identity form includes the destination review and a second
           // explicit confirmation; nothing has been copied at this point.
           d.close();void importBatch(result);
          });
          verification.append(line('Selecione esta opção somente se todos os documentos pertencem à mesma placa.'),organize);
         }else if(ids.length>50)verification.append(line('Para organizar, selecione até 50 documentos de uma mesma placa.'));

        }
       }catch(e){verification.textContent=friendlyError(e.message);}
       finally{busy=false;verify.disabled=inspect.disabled=close.disabled=query.disabled=clear.disabled=false;for(const {check,entry} of checks)check.disabled=!!entry.disabled;}
      }),clear=itemButton('Limpar seleção',()=>{for(const {check} of checks)check.checked=false;selected.clear();updateSelection();verification.textContent='';});
      verification.dataset.archiveVerification='';contents.append(selectionNotice,clear,verify,verification);
     }catch(e){contents.replaceChildren(line(friendlyError(e.message)));}finally{inspect.disabled=false;}
    });inspect.disabled=!row.available;item.append(inspect,contents);list.append(item);
   }
   if(!result.total)list.append(line('Nenhum compactado inventariado. Execute Atualizar catálogo.'));
   const prev=itemButton('Anterior',()=>{offset-=50;void render();}),next=itemButton('Próxima',()=>{offset+=50;void render();});prev.disabled=offset===0;next.disabled=offset+50>=result.total;pager.append(prev,next);
  }catch(e){notice.textContent=friendlyError(e.message);}finally{busy=false;query.disabled=close.disabled=false;}
 }
 query.addEventListener('change',()=>{offset=0;void render();});d.append(title,line('Inventário sem copiar nem vincular automaticamente. Verifique as entradas e organize apenas documentos da mesma placa.'),query,notice,list,pager,close);
 panel.append(d);d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});d.addEventListener('close',()=>{closed=true;d.remove();},{once:true});d.showModal();void render();
};
// Batch analysis is intentionally read-only until the operator explicitly
// reviews exact identities/documents and approves destinations.
action('archive-mass').disabled=!api?.archiveProposals;
action('archive-mass').onclick=()=>{
 const d=document.createElement('dialog'),title=document.createElement('h2'),list=document.createElement('div'),results=document.createElement('div'),pager=document.createElement('div'),query=document.createElement('input'),notice=line('');
 d.className='legacy-review-dialog';list.className=results.className='legacy-candidates';pager.className='library-pagination';
 title.textContent='Compactados em massa';query.placeholder='Pesquisar compactados';query.setAttribute('aria-label','Filtrar compactados em massa');query.maxLength=240;
 let selectedArchives=new Map(),selectedGroups=new Map(),offset=0,busy=false,analyzing=false,stopRequested=false;
 const close=itemButton('Fechar',()=>d.close()),stop=itemButton('Parar análise',async()=>{stopRequested=true;stop.disabled=true;await api.cancelArchiveAnalysis();});
 const enqueue=itemButton('Aprovar e adicionar à fila (0)',async()=>{
  if(busy||!selectedGroups.size)return;busy=true;update();
  try{const ids=await api.enqueueArchives([...selectedGroups.values()]);if(ids){notice.textContent=ids.length+' plano(s) aprovado(s) e salvo(s) na fila. Nenhuma cópia executada.';selectedGroups.clear();for(const c of results.querySelectorAll('input'))c.checked=false;}else notice.textContent='Confirmação cancelada.';}
  catch(e){notice.textContent=friendlyError(e.message);}finally{busy=false;update();}
 });
 const analyze=itemButton('Analisar selecionados (0)',async()=>{
  if(busy||!selectedArchives.size)return;busy=true;analyzing=true;stopRequested=false;selectedGroups.clear();results.replaceChildren();update();
  const archives=[...selectedArchives.values()];let count=0;
  try{
   for(const row of archives){
    if(stopRequested)break;
    notice.textContent='Analisando '+(count+1)+' de '+archives.length+' · '+row.name;
    const section=document.createElement('details'),summary=document.createElement('summary');summary.textContent=row.name;section.append(summary);section.open=true;results.append(section);
    try{
     const data=await api.archiveProposals(row.id);
     section.append(line(data.groups.length+' grupo(s) · '+data.unknown+' documento(s) sem classificação'));
     for(const warning of data.warnings)section.append(line(warning));
     for(const group of data.groups){
      const item=document.createElement('div'),heading=document.createElement('strong');
      heading.textContent=group.code+' · '+({candidate:'Proposta para aprovação',review:'Revisão individual',conflict:'Conflito',consolidated:'Já consolidado'}[group.status]);item.append(heading);
      if(group.identity)item.append(line([group.identity.category,group.identity.manufacturer,group.identity.family,group.identity.boardCode].join(' / ')));
      for(const doc of group.documents)item.append(line(doc.entryPath+' · SHA-256: '+doc.sha256));
      for(const reason of group.reasons)item.append(line(reason));
      if(group.status==='candidate'){
       const ck=document.createElement('input'),label=document.createElement('label'),key=data.id+':'+group.code;ck.type='checkbox';ck.setAttribute('aria-label','Aprovar compactado '+row.name+' '+group.code);
       ck.onchange=()=>{if(ck.checked&&selectedGroups.size>=50){ck.checked=false;notice.textContent='Até 50 placas por aprovação; adicione as primeiras à fila.';return;}if(ck.checked)selectedGroups.set(key,{id:data.id,code:group.code,documents:group.documents.map(({id,sha256})=>({id,sha256}))});else selectedGroups.delete(key);update();};
       label.append(ck,document.createTextNode(' Conferi esta identidade e os documentos'));item.append(label);
      }
      section.append(item);
     }
    }catch(e){section.append(line(friendlyError(e.message)));}
    count++;
   }
   notice.textContent=(stopRequested?'Análise interrompida: ':'Análise concluída: ')+count+' de '+archives.length+' compactado(s). Revise as propostas.';
  }finally{analyzing=false;busy=false;update();}
 });
 function update(){
  query.disabled=close.disabled=busy;stop.hidden=!analyzing;stop.disabled=stopRequested;
  analyze.disabled=busy||!selectedArchives.size;analyze.textContent='Analisar selecionados ('+selectedArchives.size+')';
  enqueue.disabled=busy||!selectedGroups.size;enqueue.textContent='Aprovar e adicionar à fila ('+selectedGroups.size+')';
  for(const x of [...list.querySelectorAll('input'),...results.querySelectorAll('input')])x.disabled=busy||x.dataset.unavailable==='true';
  for(const x of pager.querySelectorAll('button'))x.disabled=busy||x.dataset.boundary==='true';
 }
 async function render(){
  busy=true;update();list.replaceChildren(line('Carregando…'));pager.replaceChildren();
  try{
   const data=await api.listCatalogArchives(offset,query.value);list.replaceChildren();notice.textContent=data.total+' compactado(s) no catálogo';
   for(const row of data.rows){
    const label=document.createElement('label'),ck=document.createElement('input');ck.type='checkbox';ck.checked=selectedArchives.has(row.id);ck.dataset.unavailable=String(!row.available);
    ck.onchange=()=>{if(ck.checked&&selectedArchives.size>=50){ck.checked=false;notice.textContent='Até 50 compactados por rodada de análise.';return;}if(ck.checked)selectedArchives.set(row.id,row);else selectedArchives.delete(row.id);update();};
    label.append(ck,document.createTextNode(' '+row.name+' · '+(row.size/1048576).toFixed(2)+' MiB'+(row.available?'':' · Indisponível')));const item=document.createElement('div');item.append(label,line(row.path));list.append(item);
   }
   const prev=itemButton('Anterior',()=>{offset=Math.max(0,offset-50);void render();}),next=itemButton('Próxima',()=>{offset+=50;void render();});prev.dataset.boundary=String(offset===0);next.dataset.boundary=String(offset+50>=data.total);pager.append(prev,next);
  }catch(e){notice.textContent=friendlyError(e.message);}finally{busy=false;update();}
 }
 query.onchange=()=>{offset=0;void render();};
 d.append(title,line('Selecione compactados de várias páginas. A análise não grava documentos; reveja e aprove cada agrupamento para a fila persistente.'),query,list,pager,analyze,stop,notice,results,enqueue,close);
 panel.append(d);d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();void render();
};
action('organization-queue').disabled=!api?.organizationQueue;
action('organization-queue').onclick=()=>{
 const d=document.createElement('dialog'),title=document.createElement('h2'),list=document.createElement('div'),pager=document.createElement('div'),notice=line('');
 title.textContent='Fila de organização';d.className='legacy-review-dialog';list.className='legacy-candidates';pager.className='library-pagination';
 let busy=false,running=false,offset=0,stopRequested=false;
 const close=itemButton('Fechar',()=>d.close()),stop=itemButton('Pausar em ponto seguro',async()=>{stopRequested=true;stop.disabled=true;await api.cancelBulk();notice.textContent='Parada solicitada; aguardando etapa segura.';});
 const run=itemButton('Executar / retomar fila',async()=>{
  if(busy)return;busy=running=true;stopRequested=false;update();
  const timer=setInterval(async()=>{try{const p=await api.bulkStatus();if(p&&running&&!stopRequested)notice.textContent=p.completed+' de '+p.total+' concluídas · '+(p.current||'Verificando');}catch{}},500);
  try{const result=await api.runOrganization();await refresh();await render();notice.textContent=result.completed+' placa(s) organizada(s)'+(result.stopped?' · Parada em '+result.stopped:'')+(result.error?' · '+friendlyError(result.error):'');}
  catch(e){notice.textContent=friendlyError(e.message);}finally{clearInterval(timer);busy=running=false;update();}
 });
 let pending=0;
 function update(){close.disabled=busy;run.disabled=busy||!pending;stop.hidden=!running;stop.disabled=stopRequested;for(const b of [...list.querySelectorAll('button'),...pager.querySelectorAll('button')])b.disabled=busy||b.dataset.boundary==='true';}
 async function render(){
  try{
   const data=await api.organizationQueue(offset);pending=data.counts.pending||0;
   notice.textContent=pending+' pendente(s) · '+(data.counts.done||0)+' concluída(s) · '+(data.counts.blocked||0)+' bloqueada(s) · '+(data.counts.running||0)+' em execução';
   list.replaceChildren();pager.replaceChildren();
   for(const job of data.rows){
    const item=document.createElement('div');item.append(line(job.code+' · '+({pending:'Pendente',running:'Executando',done:'Concluída',blocked:'Revisão necessária',cancelled:'Retirada'}[job.state])+' · '+(job.kind==='archive'?'Compactado':'Arquivos/pasta')),line(job.folder),line(job.copies+' cópia(s) prevista(s), '+job.reuse+' arquivo(s) existente(s)'));
    if(job.error)item.append(line(friendlyError(job.error)));
    if(job.result?.indexWarnings?.length)item.append(line('Avisos: '+job.result.indexWarnings.join('; ')));
    if(['pending','blocked'].includes(job.state))item.append(itemButton('Retirar da fila',async()=>{if(busy)return;busy=true;update();try{await api.dismissOrganization(job.id);await render();}catch(e){notice.textContent=friendlyError(e.message);}finally{busy=false;update();}}));
    list.append(item);
   }
   const prev=itemButton('Anterior',()=>{offset=Math.max(0,offset-50);void render();}),next=itemButton('Próxima',()=>{offset+=50;void render();});prev.dataset.boundary=String(!offset);next.dataset.boundary=String(offset+50>=data.total);pager.append(prev,next);
  }catch(e){notice.textContent=friendlyError(e.message);}finally{update();}
 }
 d.append(title,line('Planos aprovados persistem após fechar o Studio. Cada plano é revalidado; conflitos exigem nova revisão. Retirar da fila não apaga documentos.'),notice,list,pager,run,stop,close);
 panel.append(d);d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();void render();
};
// Proposals are a bounded view of the indexed catalog, never an automatic link.
action('bulk-review').disabled=!api?.bulkProposals;
action('bulk-review').onclick=()=>{
 const d=document.createElement('dialog'),title=document.createElement('h2'),list=document.createElement('div'),pager=document.createElement('div'),notice=line(''),filter=document.createElement('input'),selected=new Map();
 title.textContent='Organização em massa';d.className='legacy-review-dialog';list.className='legacy-candidates';pager.className='library-pagination';
 filter.placeholder='Filtrar pelo código ou modelo';filter.setAttribute('aria-label','Filtrar propostas');filter.maxLength=240;
 let offset=0,busy=false,closed=false,applying=false,stopRequested=false;
 const stop=itemButton('Parar após a placa atual',async()=>{stopRequested=true;stop.disabled=true;await api.cancelBulk();notice.textContent='Parada solicitada; aguardando etapa segura.';}),close=itemButton('Fechar',()=>d.close()),apply=itemButton('Revisar e copiar (0)',()=>execute(false)),queue=itemButton('Aprovar e enfileirar (0)',()=>execute(true));
  async function execute(queueOnly){
  if(busy||!selected.size)return;busy=true;applying=true;stopRequested=false;update();notice.textContent='Verificando hashes e destinos…';
  const progress=setInterval(async()=>{try{const p=await api.bulkStatus();if(!applying||stopRequested||!p)return;notice.textContent=p.phase==='copying'?p.completed+' / '+p.total+' organizadas · '+p.current:p.phase==='confirmation'?'Aguardando confirmação do plano…':'Verificando hashes e destinos…';}catch{}},500);
  try{
   const result=await api.organizeBulk([...selected.values()],queueOnly);
   if(!result){notice.textContent='Organização cancelada. Nenhuma cópia realizada.';return;}
   const message=result.queued!==undefined?result.queued+' plano(s) salvo(s) na fila.':result.completed.length+' placa(s) organizada(s)'+(result.stopped?' · '+(result.cancelled?'Pausado antes de ':'Interrompido em ')+result.stopped+(result.error?': '+friendlyError(result.error):''):'')+(result.warnings?.length?' · Avisos: '+result.warnings.join('; '):'');
   selected.clear();offset=0;await refresh();await render();notice.textContent=message;status(message);
  }catch(e){notice.textContent=friendlyError(e.message);}finally{clearInterval(progress);applying=false;busy=false;update();}
 }
 function update(){stop.hidden=!applying;stop.disabled=stopRequested;apply.textContent='Revisar e copiar ('+selected.size+')';apply.disabled=busy||!selected.size;queue.disabled=busy||!selected.size;queue.textContent='Aprovar e enfileirar ('+selected.size+')';close.disabled=busy;filter.disabled=busy;for(const b of pager.querySelectorAll('button'))b.disabled=busy||b.dataset.boundary==='true';for(const el of list.querySelectorAll('input,button'))el.disabled=busy;}
 async function render(){
  busy=true;update();list.replaceChildren(line('Carregando propostas…'));pager.replaceChildren();
  try{
   const result=await api.bulkProposals(offset,filter.value);if(closed)return;list.replaceChildren();
   notice.textContent=result.total+' grupo(s) por código · '+result.unknown+' documento(s) sem código (Fila de revisão)';
   for(const group of result.groups){
    const card=document.createElement('details'),summary=document.createElement('summary'),label=group.status==='candidate'?'Proposta para aprovação':group.status==='conflict'?'Conflito':'Revisão individual';
    summary.textContent=group.code+' · '+label+' · '+group.total+' arquivo(s)';card.append(summary);
    if(group.identity)card.append(line([group.identity.category,group.identity.manufacturer,group.identity.family,group.identity.boardCode].join(' / ')));
    for(const reason of group.reasons)card.append(line(reason));
    if(group.matchingReferences.length)card.append(line('Referências coincidentes (não comprovam identidade): '+group.matchingReferences.join(', ')));
    for(const doc of group.documents){const item=document.createElement('div');item.append(line(doc.name+' · '+doc.kind+' · '+doc.sha256.slice(0,12)),line(doc.path),previewButton(doc));card.append(item);}
    if(group.status==='candidate'){
     const lab=document.createElement('label'),ck=document.createElement('input');ck.type='checkbox';ck.checked=selected.has(group.code);ck.setAttribute('aria-label','Aprovar proposta '+group.code);
     ck.onchange=()=>{if(ck.checked){if(selected.size>=50){ck.checked=false;notice.textContent='Selecione até 50 placas por aprovação.';return;}selected.set(group.code,{code:group.code,documents:group.documents.map(({id,sha256})=>({id,sha256}))});}else selected.delete(group.code);update();};lab.append(ck,document.createTextNode(' Conferi a identidade e os documentos'));card.append(lab);
    }
    card.append(itemButton('Revisar individualmente',()=>{d.close();void reviewCandidates({boardCode:group.code});}));list.append(card);
   }
   if(!result.groups.length)list.append(line('Nenhuma proposta nesta pesquisa. Atualize o catálogo ou consulte a fila de revisão.'));
   const prev=itemButton('Anterior',()=>{offset=Math.max(0,offset-20);void render();}),next=itemButton('Próxima',()=>{offset+=20;void render();});prev.dataset.boundary=String(!offset);next.dataset.boundary=String(offset+20>=result.total);pager.append(prev,next);
  }catch(e){notice.textContent=friendlyError(e.message);}finally{busy=false;update();}
 }
 filter.addEventListener('change',()=>{selected.clear();offset=0;void render();});filter.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();filter.blur();}});
 d.append(title,line('Abra cada proposta e confira os documentos antes de marcar. Somente cópias são criadas ou arquivos existentes adotados. Até 50 placas por aprovação; a fila persiste após fechar o Studio.'),filter,notice,list,pager,apply,queue,stop,close);
 panel.append(d);d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});d.addEventListener('close',()=>{closed=true;d.remove();},{once:true});d.showModal();void render();
};
let reviewOffset=0,reviewQuery='',reviewSequence=0,reviewTimer;
async function reviewCandidates(seed){
 const d=document.createElement('dialog'),heading=document.createElement('h2'),notice=line('Mesmo código é apenas uma pista. Confira fabricante, família e revisão de cada documento antes de selecionar.'),list=document.createElement('div'),pager=document.createElement('div'),error=line(''),selected=new Map();
 d.className='legacy-review-dialog';heading.textContent='Revisar candidatos · '+seed.boardCode;error.setAttribute('role','alert');list.className='legacy-candidates';pager.className='library-pagination';
 let offset=0,total=0,busy=false,closed=false;
 const advance=itemButton('Revisar destino',async()=>{
  if(busy||!selected.size)return;
  busy=true;advance.disabled=true;cancel.disabled=true;error.textContent='';
  try{const result=await api.inspectCatalogBatch([...selected.values()].map(r=>({id:r.id,sha256:r.sha256})));d.close();await importBatch(result);await renderReview();}
  catch(e){error.textContent=e.message;status(e.message);}finally{busy=false;advance.disabled=!selected.size;cancel.disabled=false;}
 }),cancel=itemButton('Cancelar',()=>d.close());
 function update(){const revisions=new Set([...selected.values()].map(r=>(r.revision||'').trim().toLowerCase()).filter(r=>r&&!/não informad/.test(r)));const conflict=revisions.size>1;advance.textContent='Revisar destino ('+selected.size+')';advance.disabled=busy||!selected.size||conflict;error.textContent=conflict?'Revisões diferentes: organize uma variante por vez, na mesma pasta da placa.':'';}
 async function show(){
  busy=true;update();list.replaceChildren(line('Carregando…'));pager.replaceChildren();
  try{
   const data=await api.reviewCandidates(seed.boardCode,offset);if(closed)return;total=data.total;list.replaceChildren();
   for(const row of data.rows){
    const item=document.createElement('div'),label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=selected.has(row.id);
    check.setAttribute('aria-label','Selecionar '+row.name);
    const text=document.createElement('span');text.textContent=[row.name,row.kind==='boardview'?'Boardview':'PDF',row.revision?'rev. '+row.revision:'revisão não informada',row.identityStatus==='confirmed'?[row.manufacturer,row.family,row.layout===3?'Confirmado':'Legado'].filter(Boolean).join(' / '):'A confirmar'].join(' · ');
    check.onchange=()=>{if(check.checked){if(selected.size>=50){check.checked=false;error.textContent='Selecione até 50 documentos.';return;}selected.set(row.id,row);}else selected.delete(row.id);update();};label.append(check,text);const path=line(row.path);path.className='muted';item.append(label,path,previewButton(row));list.append(item);
   }
   const previous=itemButton('Anterior',()=>{offset-=50;void show();}),next=itemButton('Próxima',()=>{offset+=50;void show();});previous.disabled=offset===0;next.disabled=offset+50>=total;
   pager.append(previous,line(total?(offset+1)+'–'+Math.min(offset+50,total)+' de '+total:'Nenhum candidato disponível'),next);
  }catch(e){error.textContent=e.message;}finally{busy=false;update();}
 }
 d.append(heading,notice,list,pager,error,advance,cancel);panel.append(d);d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});d.addEventListener('close',()=>{closed=true;d.remove();},{once:true});d.showModal();void show();
}
async function renderReview(){
 const box=get('review');box.hidden=false;const seq=++reviewSequence;
 if(!box.querySelector('[data-review-list]')){
  const query=document.createElement('input');query.placeholder='Filtrar fila por placa, modelo ou arquivo';query.setAttribute('aria-label','Pesquisar fila de revisão');query.value=reviewQuery;
  query.oninput=()=>{reviewQuery=query.value.slice(0,240);reviewOffset=0;reviewSequence++;clearTimeout(reviewTimer);reviewTimer=setTimeout(renderReview,200);};
  const list=document.createElement('div');list.dataset.reviewList='';box.append(query,list);
 }
 const list=box.querySelector('[data-review-list]');
 try{
 const data=await api.reviewQueue(reviewOffset,reviewQuery);if(seq!==reviewSequence||box.hidden)return;
 if(reviewOffset&&reviewOffset>=data.total){reviewOffset=Math.max(0,Math.floor((data.total-1)/100)*100);void renderReview();return;}
 list.replaceChildren(line('Pendências: '+data.total));
 for(const row of data.rows){
 const item=document.createElement('div');item.append(line([row.name,row.identityStatus!=='confirmed'?'Identificação pendente':row.layout!==3?'Estrutura legada':'',!row.indexed?'Conteúdo não indexado':'',row.change==='unavailable'?'Indisponível':'',row.indexError].filter(Boolean).join(' · ')));
 const preview=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Detalhes do documento';preview.append(summary,line(row.path),line([row.manufacturer,row.family,row.boardCode,row.revision,row.model].filter(Boolean).join(' · ')||'Identificação não confirmada'));item.append(preview);
 if(row.change!=='unavailable'){
  item.append(previewButton(row));
  if(api.excludeCatalog)item.append(removalButton(row));
  if(row.boardCode&&api.reviewCandidates)item.append(itemButton('Ver candidatos',()=>reviewCandidates(row)));
  if(row.identityStatus!=='confirmed'||row.layout!==3){const b=itemButton('Revisar identificação',async()=>{b.disabled=true;try{await importBatch(await api.inspectCatalogDocument(row.id));await renderReview();}catch(e){status(e.message);}finally{b.disabled=false;}});item.append(b);}
 }
 list.append(item);
 }
 for(const [label,delta,disabled] of [['Anterior',-100,reviewOffset===0],['Próxima',100,reviewOffset+100>=data.total]]){const b=itemButton(label,()=>{reviewOffset+=delta;void renderReview();});b.disabled=disabled;list.append(b);}
 }catch(e){if(seq===reviewSequence)status(e.message);}
}
action('review').disabled=!api?.reviewQueue;action('review').onclick=()=>{if(!get('review').hidden){get('review').hidden=true;reviewSequence++;clearTimeout(reviewTimer);return;}reviewOffset=0;void renderReview();};
const scanControls=document.createElement('div');scanControls.className='library-scan-controls';scanControls.hidden=true;get('status').after(scanControls);
const scanPause=document.createElement('button'),scanCancel=document.createElement('button');
scanPause.textContent='Pausar';scanCancel.textContent='Cancelar indexação';scanControls.append(scanPause,scanCancel);
let scanPaused=false,scanRunningUI=false;
scanPause.onclick=async()=>{try{scanPaused=await api.pauseScan(!scanPaused);scanPause.textContent=scanPaused?'Retomar':'Pausar';}catch(e){status(e.message);}};
scanCancel.onclick=async()=>{try{scanCancel.disabled=scanPause.disabled=true;if(await api.cancelScan())status('Cancelando · preservando progresso concluído…');}catch(e){status(e.message);scanCancel.disabled=scanPause.disabled=false;}};
async function scan(force=false) {
  if(scanRunningUI)return;
  scanRunningUI=true;
  let progress,finished=false;
  try {
    action('scan').disabled = action('rehash').disabled = action('folder').disabled = action('disable').disabled = true;
    status('Atualizando catálogo local…');
    if(api.pauseScan&&api.scanStatus){
      scanControls.hidden=false;scanPaused=false;scanPause.textContent='Pausar';scanPause.disabled=scanCancel.disabled=false;scanCancel.hidden=!api.cancelScan;
      progress=setInterval(async()=>{try{const p=await api.scanStatus();if(finished||p.phase==='idle')return;scanPaused=p.paused;scanPause.textContent=p.paused?'Retomar':'Pausar';if(p.cancelling)scanCancel.disabled=scanPause.disabled=true;status((p.cancelling?'Cancelando · ':p.paused?'Pausado · ':'')+(p.phase==='inventory'?'Varredura':'Indexação')+' · '+p.processed+(p.total?' / '+p.total:''));}catch{}},500);
    }
    const report = await api.scan(force);
    finished=true;clearInterval(progress);
    if(report.cancelled){
      await refresh();status('Indexação cancelada. Progresso concluído preservado; Atualizar catálogo retoma o trabalho.');
      return;
    }
    get('changes').replaceChildren(
      line(`${report.reused} hashes reaproveitados · ${report.hashed} calculados · ${report.added} novos · ${report.modified} alterados · ${report.removed} removidos · ${report.unavailable} indisponíveis · ${report.indexErrors} erros de indexação · ${report.errors} erros de leitura`),
      ...report.changes.map(file => line(file.change + ' · ' + file.path)),
      ...report.duplicateGroups.slice(0, 100).map(group => line('Duplicado · ' + group.paths.join(' · '))),
    );
    await refresh();
  } catch (error) { status(error.message); }
  finally { finished=true;clearInterval(progress);scanRunningUI=false;scanControls.hidden=true;action('folder').disabled=false;try{const config=await api.configuration();for(const key of ['scan','rehash','disable'])action(key).disabled=!config.activePath;}catch{} }
};
action('scan').onclick=()=>scan();
action('rehash').onclick=async()=>{if(await confirmLibrary('Revalidar SHA-256?','Ler novamente todos os arquivos pode levar horas em grandes acervos.','Revalidar'))void scan(true);};
action('folder').disabled = action('scan').disabled = action('rehash').disabled = !api;
let timer;
get('query').oninput = () => { if(get('query').value.trim()&&!searchHere.checked)folderBranch=[];else if(!get('query').value.trim()&&!searchHere.checked)folderBranch=readLastBranch();plateOffset=folderOffset=0;sequence++;clearTimeout(timer); timer = setTimeout(search, 200); };
get('scope').onchange=()=>{plateOffset=folderOffset=0;folderBranch=get('scope').value==='plates'&&!get('query').value.trim()?readLastBranch():[];searchHere.checked=false;globalScopeLabel.hidden=true;get('query').placeholder=get('scope').value!=='files'?'Pesquisar placa ou modelo (ex.: EDM010)':'Arquivo, componente, NET ou texto';void search();};

action('import').disabled=!api?.inspectBatch;
async function importBatch(inspected=null,preferredGroup=null){
 const button=action('import');button.disabled=true;
 try{
  status('Analisando documentos…');
  const batch=inspected??await api.inspectBatch();if(!batch){status('Importação cancelada');return;}
  const dialog=document.createElement('dialog'),form=document.createElement('form');
  const title=document.createElement('h2');title.textContent=batch.completeFolder?'Organizar pasta completa':'Identificar placa';form.append(title);
  const list=document.createElement('details'),summary=document.createElement('summary');summary.textContent=batch.entries.length+' documento(s) selecionado(s)';list.append(summary,...batch.entries.map(entry=>line(entry.name+(entry.confirmedRevision?' · rev. '+entry.confirmedRevision:'')+(entry.warning?' · '+entry.warning:''))));form.append(list);
  if(batch.warning)form.append(line(batch.warning));
  const inputs=identityForm(form,batch);
  if(preferredGroup&&!preferredGroup.identityConflict){
   for(const key of ['category','manufacturer','family','boardCode','revision'])if(preferredGroup[key]&&(preferredGroup.documents.some(d=>d.identityStatus==='confirmed')||!inputs[key].value)){
    inputs[key].value=preferredGroup[key];inputs[key].dispatchEvent(new Event('input'));
   }
   form.append(line('Confirme o destino e a revisão do par escolhido. Os nomes e as fichas são apenas sugestões de identificação.'));
  }
  if(batch.completeFolder&&batch.entries.every(e=>e.confirmed?.layout===3)){
   inputs.revision.readOnly=true;
   form.append(line('Corrija a identificação somente se todos os documentos pertencem à mesma placa. A revisão permanece protegida. A pasta original e seus registros serão preservados; confira a nova antes de ocultar a antiga.'));
  }
  form.append(line('Os documentos serão copiados para a pasta da placa. Os arquivos originais permanecem intactos.'));
  const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancelar';cancel.onclick=()=>dialog.close();
  const submit=document.createElement('button');submit.textContent='Revisar destino';const errorLine=line('');errorLine.setAttribute('role','alert');form.append(errorLine,cancel,submit);
  let finish;const finished=new Promise(resolve=>finish=resolve);let submitting=false;
  form.onsubmit=async e=>{e.preventDefault();if(submitting)return;submitting=true;submit.disabled=true;cancel.disabled=true;const fields=Object.fromEntries(new FormData(form));button.disabled=true;let result;
   try{if(activeWorkspace){captureEquipmentPdf();saveCurrentLayout(captureEquipmentLayout());}result=await api.organizeBatch(fields,batch.batchId);if(result){
    try{
     const migrated=migrateFolderPreferences(localStorage,result.workspaceMigration);
     if(migrated&&activeWorkspace?.key===migrated.source){const pointer=readActiveEquipment(localStorage);if(pointer?.key===migrated.key)setActiveWorkspace(pointer);}
     if(migrated&&pendingWorkspace?.key===migrated.source)pendingWorkspace=readActiveEquipment(localStorage);
    }catch(e){console.warn('Preferências preservadas na origem:',e.message);}
    selectedLinks.clear();get('scope').value='plates';get('query').value=fields.boardCode;folderBranch=[];plateOffset=folderOffset=0;await refresh();}const migrationWarnings=result?[...(result.indexWarnings||[]),...(result.technicalWarnings||[])]:[];status(result?result.copied.length+' cópias · '+(result.existingDuplicates.length+result.duplicates.length)+' duplicados no destino · '+(result.catalogDuplicates?.length||0)+' em outras pastas · '+result.folder+(result.reorganizedFrom?' · Origem mantida no catálogo; confira a nova pasta antes de ocultá-la.':'')+(migrationWarnings.length?' · Avisos: '+migrationWarnings.join('; '):''):'Importação cancelada');}
   catch(error){status(error.message);errorLine.textContent=friendlyError(error.message);submitting=false;submit.disabled=cancel.disabled=false;return;}
   dialog.close();finish(result);
  };
  dialog.append(form);panel.append(dialog);dialog.addEventListener('cancel',e=>{if(submitting)e.preventDefault();});dialog.addEventListener('close',()=>{dialog.remove();if(!submitting)finish();},{once:true});dialog.showModal();return await finished;
 }catch(error){status(error.message);}finally{button.disabled=false;}
}
action('import').onclick=()=>importBatch();
let openedQueue=Promise.resolve();
window.addEventListener('upstation-document-opened',e=>{
 const file=e.detail;
 if(!api?.inspectOpenedDocument||!(file instanceof File))return;
 openedQueue=openedQueue.catch(()=>{}).then(async()=>{
  const config=await api.configuration();if(!config.activePath)return;
  const batch=await api.inspectOpenedDocument(file);if(!batch)return;
  panel.hidden=false;
  await importBatch(batch);

 }).catch(error=>{console.warn('Catalogação local:',error.message);status(error.message);});
});
window.addEventListener('upstation-documents-opened',e=>{
 const files=Array.isArray(e.detail)?e.detail.filter(f=>f instanceof File):[];
 if(!files.length||!api?.inspectOpenedDocuments)return;
 openedQueue=openedQueue.catch(()=>{}).then(async()=>{
  const config=await api.configuration();if(!config.activePath)return;
  const batch=await api.inspectOpenedDocuments(files);if(!batch)return;
  panel.hidden=false;await importBatch(batch);
 }).catch(error=>{console.warn('Catalogação em lote:',error.message);status(error.message);});
});
get('import-drop').hidden=true;
window.addEventListener('upstation-import-ready',e=>{
 try{void importBatch(JSON.parse(e.detail));}catch(error){status(error.message);}
});
window.addEventListener('upstation-import-error',e=>status(String(e.detail)));

action('audit').disabled=!api?.auditCollection;
action('audit').onclick=async()=>{
 const button=action('audit');button.disabled=true;
 const pause=document.createElement('button');pause.textContent='Pausar';button.after(pause);
 let paused=false;pause.onclick=async()=>{try{paused=await api.pauseAudit(!paused);pause.textContent=paused?'Retomar':'Pausar';}catch(e){status(e.message);}};
 const progress=setInterval(async()=>{try{const p=await api.auditStatus();status((p.paused?'Pausado · ':'')+({inventory:'Inventário',partial:'Hash parcial',full:'SHA-256',idle:'Finalizando'}[p.phase]||p.phase)+' · '+p.processed+' etapas processadas');}catch{}},750);
 try{
  status('Verificando duplicados no acervo. Nenhum arquivo será alterado.');
  const report=await api.auditCollection();
  const dialog=document.createElement('dialog');
  dialog.append(line(report.scanned+' arquivos · '+report.groups.length+' grupos · '+(report.recoverableBytes/1e9).toFixed(2)+' GB de duplicatas pessoais potencialmente recuperáveis (estimativa lógica) · '+report.errors.length+' erros'));
  const results=document.createElement('div');results.style.maxHeight='55vh';results.style.overflow='auto';
  const filter=document.createElement('input');filter.placeholder='Filtrar caminho ou SHA-256';
  const previous=document.createElement('button'),next=document.createElement('button'),pageInfo=document.createElement('span');
  previous.textContent='Anterior';next.textContent='Próxima';
  let page=0;const pageSize=60;
  function renderGroups(){
   results.replaceChildren();
   const q=filter.value.trim().toLowerCase(),groups=q?report.groups.filter(g=>g.sha256.includes(q)||g.files.some(f=>f.path.toLowerCase().includes(q))):report.groups;
   const pages=Math.max(1,Math.ceil(groups.length/pageSize));page=Math.min(page,pages-1);pageInfo.textContent=' '+(page+1)+' / '+pages+' · '+groups.length+' grupos ';
   previous.disabled=page===0;next.disabled=page===pages-1;
  for(const group of groups.slice(page*pageSize,(page+1)*pageSize)){const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent=group.files.length+' cópias · '+group.files[0].path;details.append(summary,...group.files.map(f=>line(f.source+' · '+f.path)));const keep=document.createElement('select');keep.setAttribute('aria-label','Cópia a preservar');
 for(const f of group.files)keep.add(new Option(f.path,f.path));
 details.append(line('Preservar:'),keep);
 for(const f of group.files.filter(f=>f.source==='personal')){
 const move=document.createElement('button');move.textContent='Quarentena: '+f.path;
 move.disabled=f.nlink!==1;move.title='Apenas cópias independentes de fontes pessoais; pastas técnicas são protegidas';
 move.onclick=async()=>{try{if(f.path===keep.value)throw Error('Escolha outra cópia para preservar');const result=await api.quarantineDuplicate(group.sha256,f.path,keep.value);if(result){dialog.close();status('Arquivo preservado na quarentena. Nenhum espaço foi liberado. Atualize a análise.');}}catch(e){alert(e.message);}};
 details.append(move);
 }
 results.append(details);}
  }
  filter.oninput=()=>{page=0;renderGroups();};previous.onclick=()=>{page--;renderGroups();};next.onclick=()=>{page++;renderGroups();};
  dialog.append(filter,previous,pageInfo,next);renderGroups();
  dialog.append(results);const close=document.createElement('button');close.textContent='Fechar';close.onclick=()=>dialog.close();dialog.append(close);panel.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();status('Varredura concluída. Nenhum arquivo alterado.');
 }catch(error){status(error.message);}finally{button.disabled=false;clearInterval(progress);pause.remove();}
};

action('quarantine').disabled=!api?.listQuarantine;
action('quarantine').onclick=async()=>{
 try{
  const records=await api.listQuarantine(),dialog=document.createElement('dialog');
  dialog.append(line('Quarentena reversível. Não libera espaço em disco.'));
  if(!records.length)dialog.append(line('Nenhum arquivo em quarentena.'));
  for(const record of records){
   const row=document.createElement('div'),restore=document.createElement('button');
   row.append(line(record.path),line('Preservado: '+record.keep));
   restore.textContent='Restaurar';
   restore.onclick=async()=>{restore.disabled=true;try{const path=await api.restoreDuplicate(record.root,record.id);if(path){row.remove();status('Restaurado: '+path);}}catch(e){alert(e.message);}finally{restore.disabled=false;}};
   row.append(restore);dialog.append(row);
  }
  const close=document.createElement('button');close.textContent='Fechar';close.onclick=()=>dialog.close();dialog.append(close);panel.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
 }catch(e){status(e.message);}
};

let recoveredHash=null,recoverySequence=0;
window.addEventListener('upstation-board-ready',async()=>{
 const hash=activeBoardHash();
 if(!hash||hash===recoveredHash||!api?.equipmentRecordsByHash)return;
 recoveredHash=hash;const seq=++recoverySequence;
 try{
  const workspace=await api.equipmentRecordsByHash(hash);
  if(seq!==recoverySequence||activeBoardHash()!==hash||!workspace||workspace.sha256!==hash)return;
  const result=importEquipmentRecords(hash,workspace.records);
  const warnings=[...workspace.warnings,...result.warnings];status(result.imported+' registros técnicos recuperados'+(warnings.length?' · '+warnings.join('; '):''));
 }catch(error){console.warn('Recuperação técnica:',error.message);}
});

/* Recent documents are local, independent of the optional library. */
const recentButton=document.createElement('button');
recentButton.type='button';recentButton.textContent='Recentes';
document.querySelector('header').append(recentButton);
function recentDB(){return new Promise((resolve,reject)=>{
 const req=indexedDB.open('upstation-recent-documents',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('files',{keyPath:'hash'});
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});}
async function recentTransaction(mode,operation){
 const db=await recentDB();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('files',mode),request=operation(tx.objectStore('files'));
  tx.oncomplete=()=>resolve(request.result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
 });}finally{db.close();}
}
let recentQueue=Promise.resolve();
function rememberRecent(file){
 if(!(file instanceof File)||file.size>100*1024*1024)return;
 recentQueue=recentQueue.catch(()=>{}).then(async()=>{
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
  await recentTransaction('readwrite',store=>store.put({hash,file,name:file.name,at:Date.now()}));
  const rows=await recentTransaction('readonly',store=>store.getAll());
  let total=0;for(const [i,row] of rows.sort((a,b)=>b.at-a.at).entries()){
   total+=row.file.size;if(i>=12||total>250*1024*1024)await recentTransaction('readwrite',store=>store.delete(row.hash));
  }
 }).catch(error=>console.warn('Recentes:',error.message));
}
window.addEventListener('upstation-document-opened',e=>rememberRecent(e.detail));
window.addEventListener('upstation-documents-opened',e=>{if(Array.isArray(e.detail))e.detail.forEach(rememberRecent);});
recentButton.onclick=async()=>{
 try{
  const rows=await recentTransaction('readonly',store=>store.getAll());
  const dialog=document.createElement('dialog');dialog.append(line('Arquivos recentes · cópias locais'));
  for(const row of rows.sort((a,b)=>b.at-a.at)){
   const open=document.createElement('button');open.textContent=row.name;
   open.onclick=async()=>{dialog.close();try{const file=new File([row.file],row.name);if(/\.pdf$/i.test(row.name))await openPdf(file);else await openFile(file);}catch(error){status(error.message);}};
   dialog.append(open);
  }
  if(!rows.length)dialog.append(line('Nenhum arquivo recente.'));
  const clear=document.createElement('button');clear.textContent='Limpar recentes';clear.onclick=async()=>{await recentTransaction('readwrite',store=>store.clear());dialog.close();};
  const close=document.createElement('button');close.textContent='Fechar';close.onclick=()=>dialog.close();
  dialog.append(clear,close);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
 }catch(error){status(error.message);}
};

if(api?.takeShellFile){
 let drainingShell=false;
 async function drainShell(){
  if(drainingShell)return;drainingShell=true;
  try{await Promise.all([boardStartup,pdfStartup]);for(let i=0;i<24;i++){const doc=await api.takeShellFile();if(!doc)break;if(doc.error){document.getElementById('status').textContent=doc.error;continue;}try{const file=new File([doc.bytes],doc.name);if(doc.kind==='schematic')await openPdf(file,null,false,1.25,false);else await openFile(file,'',true);}catch(e){document.getElementById('status').textContent=e.message;}}}finally{drainingShell=false;}
 }
 window.addEventListener('upstation-shell-files',()=>void drainShell());void drainShell();
}
if(api?.openDataFolder)advancedMenu.append(itemButton('Abrir pasta de dados do Studio',async()=>{try{await api.openDataFolder();}catch(e){status(e.message);}}));

if(evidenceLocation){advancedMenu.append(evidenceLocation,itemButton('Selecionar pasta de fichas técnicas',async()=>{try{await api.selectEvidenceRoot();await refresh();}catch(e){status(e.message);}}),itemButton('Desativar fichas adicionais',async()=>{try{await api.disableEvidenceRoot();await refresh();}catch(e){status(e.message);}}));}
