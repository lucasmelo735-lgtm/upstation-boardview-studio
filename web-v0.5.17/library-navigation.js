// Pure display taxonomy. Never changes a path, manifest, code, revision or pair.
export function normalizedLabel(value){return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
const categories={
 videogame:'Videogame',videogames:'Videogame',console:'Videogame',consoles:'Videogame',
 notebook:'Notebook',notebooks:'Notebook',laptop:'Notebook',laptops:'Notebook',
 monitor:'Monitor',monitores:'Monitor',desktop:'Desktop',computador:'Desktop',computadores:'Desktop',
 tv:'TV',televisao:'TV',televisores:'TV',impressora:'Impressora',impressoras:'Impressora',
};
const manufacturers={sony:'Sony',playstation:'Sony',microsoft:'Microsoft',xbox:'Microsoft',nintendo:'Nintendo',sega:'Sega',dell:'Dell',lenovo:'Lenovo',asus:'Asus',acer:'Acer',samsung:'Samsung',hp:'HP','hewlett packard':'HP',msi:'MSI',lg:'LG',apple:'Apple',toshiba:'Toshiba',avell:'Avell'};
export function canonicalFolderName(value,depth,category=''){
 const raw=String(value??'').trim(),key=normalizedLabel(raw);
 if(!key||/^(sem (codigo|categoria|marca|modelo|fabricante)|nao (classificado|identificado|informado)|desconhecido)$/.test(key))return '';
 if(depth===0)return categories[key]||raw;
 if(depth===1)return manufacturers[key]||raw;
 if(depth===2&&canonicalFolderName(category,0)==='Videogame'){
  const ps=key.match(/^(?:ps\s*|playstation\s*)([1-5])(?:\s+(fat|slim|super slim|superslim|pro|digital|digital edition))?$/);
  if(ps){let variant=ps[2]||'';variant=variant.replace('superslim','super slim').replace('digital edition','digital');const label=variant?variant.split(' ').map(x=>x[0].toUpperCase()+x.slice(1)).join(' '):'';return 'PlayStation '+ps[1]+(label?' '+label:'');}
  const xbox=key.match(/^(?:microsoft )?xbox\s*(360|one|series)?(?:\s*(fat|slim|e|s|x))?$/);
  if(xbox)return 'Xbox'+(xbox[1]?' '+xbox[1][0].toUpperCase()+xbox[1].slice(1):'')+(xbox[2]?' '+(xbox[2].length===1?xbox[2].toUpperCase():xbox[2][0].toUpperCase()+xbox[2].slice(1)):'');
  const sw=key.match(/^(?:nintendo )?switch(?: (oled|lite|v1|v2|2))?$/);
  if(sw)return 'Nintendo Switch'+(sw[1]?' '+({oled:'OLED',lite:'Lite',v1:'V1',v2:'V2','2':'2'}[sw[1]]):'');
 }
 return raw;
}
export function displayBranch(document){return [canonicalFolderName(document.category,0),canonicalFolderName(document.manufacturer,1,document.category),canonicalFolderName(document.family,2,document.category)];}
export function matchesDisplayBranch(group,branch){return group.documents.some(d=>(!branch.length||d.change!=='unavailable'&&(d.candidate||d.identityStatus==='confirmed'||d.layout===3))&&branch.every((name,i)=>displayBranch(d)[i]===name));}
export function displayFolders(groups,branch){
 if(branch.length>=3)return [];
 const counts=new Map();
 for(const g of groups){
  const names=new Set(g.documents.filter(d=>d.change!=='unavailable'&&(d.candidate||d.identityStatus==='confirmed'||d.layout===3)).map(displayBranch).filter(path=>branch.every((name,i)=>path[i]===name)).map(path=>path[branch.length]));
  for(const name of names)counts.set(name,(counts.get(name)||0)+1);
 }
 return [...counts].map(([name,count])=>({name,count})).sort((a,b)=>!a.name?1:!b.name?-1:a.name.localeCompare(b.name,'pt-BR'));
}

// Text search accepts the aliases used in the graphical navigation as well
// as raw metadata. It is discovery-only and never assigns an identity.
export function matchesDisplayQuery(group,query){
 const q=normalizedLabel(query);if(!q)return true;
 const terms=q.split(' ');
 return group.documents.some(d=>{
  const [category,brand,family]=displayBranch(d),shortBrand=category==='Videogame'?(brand==='Sony'?'PlayStation':brand==='Microsoft'?'Xbox':''):'';
  const shortFamily=family.replace(/^PlayStation ([1-5])/i,'PS$1');
  const hay=normalizedLabel([category,brand,shortBrand,family,shortFamily,d.model,d.boardCode,d.revision,d.name,...(d.candidate?.titles||[])].join(' '));
  return terms.every(term=>hay.includes(term));
 });
}
