const panel=document.createElement('section');panel.hidden=true;panel.id='library-panel';
panel.innerHTML='<header><strong>Biblioteca local</strong><button data-action="close">Fechar</button></header><p data-role="status"></p><div><button data-action="folder">Adicionar pasta</button><button data-action="scan">Atualizar catálogo</button><input data-role="query" placeholder="Modelo, placa, componente ou NET"></div><div data-role="sources"></div><div data-role="results"></div>';
document.body.append(panel);
const toggle=document.createElement('button');toggle.textContent='Biblioteca';document.querySelector('header').append(toggle);
const get=r=>panel.querySelector('[data-role="'+r+'"]'), action=r=>panel.querySelector('[data-action="'+r+'"]');
const bridge=()=>window.upstationLibrary;
let sequence=0;
function status(s){get('status').textContent=s;}
async function refresh(){const api=bridge();if(!api){status('Biblioteca de pastas disponível na versão desktop.');return;}try{const roots=await api.listSources();get('sources').replaceChildren(...roots.map(r=>{const p=document.createElement('p');p.textContent=r.path;return p;}));await search();}catch(e){status(e.message);}}
async function search(){const api=bridge();if(!api)return;const seq=++sequence;try{const rows=await api.search(get('query').value.trim());if(seq!==sequence)return;const box=get('results');box.replaceChildren();for(const r of rows){const line=document.createElement('div'),label=document.createElement('span'),open=document.createElement('button');label.textContent=[r.name,r.boardCode,r.revision,r.page?'Pág. '+r.page:'',r.path].filter(Boolean).join(' · ');open.textContent='Abrir';open.onclick=async()=>{try{await api.openDocument(r.id,r.page||null);}catch(e){status(e.message);}};line.append(label,open);box.append(line);}status(rows.length+' resultados');}catch(e){status(e.message);}}
toggle.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden)refresh();};action('close').onclick=()=>panel.hidden=true;
action('folder').onclick=async()=>{try{if(!bridge())throw Error('Disponível na versão desktop');await bridge().addSource();await refresh();}catch(e){status(e.message);}};
action('scan').onclick=async()=>{try{if(!bridge())throw Error('Disponível na versão desktop');action('scan').disabled=true;status('Atualizando catálogo local…');await bridge().scan();await refresh();}catch(e){status(e.message);}finally{action('scan').disabled=false;}};
let timer;get('query').oninput=()=>{clearTimeout(timer);timer=setTimeout(search,250);};
