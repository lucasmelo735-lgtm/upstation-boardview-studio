// Layout 3: four required physical levels. Layout 2 remains readable.
export const plateFields=['manufacturer','family','boardCode'];
const invalid=/[<>:"/\\|?*\x00-\x1f]|^\.{1,2}$|[. ]$|^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const unknown=/^(?:desconhecid[oa]|não informad[oa]|sem (?:fabricante|família|código)|(?:fabricante|família|código) não informad[oa]|unknown|unspecified)$/i;
export function plateSegment(value){
 if(typeof value!=='string'||!value.trim()||value.trim().length>100||invalid.test(value.trim())||unknown.test(value.trim()))throw Error('Informe categoria, fabricante, família/modelo e código válidos');
 return value.trim();
}
export const isPhysicalLayout=layout=>layout===2||layout===3;
export const taxonomy={
 'Videogame':{'Sony':['PlayStation','PlayStation 2','PlayStation 3','PlayStation 4','PlayStation 5','PSP','PS Vita'],'Microsoft':['Xbox','Xbox 360','Xbox One','Xbox Series'],'Nintendo':['Switch','Switch 2','Wii','Wii U','GameCube','Nintendo 64','Super Nintendo','Nintendo DS','Nintendo 3DS'],'Sega':['Mega Drive','Saturn','Dreamcast']},
 'Notebook':{'Dell':['Inspiron','Latitude','XPS','Alienware','Vostro'],'Samsung':['Galaxy Book','Notebook'],'Avell':[],'Lenovo':['ThinkPad','IdeaPad','Legion','Yoga'],'HP':['Pavilion','EliteBook','ProBook','Victus'],'Asus':['VivoBook','ROG','TUF','ZenBook'],'Acer':['Aspire','Nitro','Predator'],'Apple':['MacBook','MacBook Air','MacBook Pro'],'MSI':[]},
 'Desktop':{'Dell':[],'HP':[],'Lenovo':[],'Asus':[],'Gigabyte':[],'MSI':[],'ASRock':[]},
 'Monitor':{'Dell':[],'LG':[],'Samsung':[],'Acer':[],'Asus':[],'AOC':[]},
 'Placa de vídeo':{'Asus':[],'Gigabyte':[],'MSI':[],'Sapphire':[],'PowerColor':[],'Zotac':[]},
 'Outros':{}
};
export function categoryName(value){
 const s=plateSegment(value),aliases={'consoles':'Videogame','console':'Videogame','videogames':'Videogame','notebooks':'Notebook'};
 return (Object.hasOwn(aliases,s.toLowerCase())?aliases[s.toLowerCase()]:null)||canonical(s,Object.keys(taxonomy));
}
export function identityPathFields(layout){return layout===3?['category',...plateFields]:plateFields;}
const manufacturers=['Sony','Microsoft','Nintendo','Dell','Lenovo','HP','Asus','Acer','Samsung','Apple','Avell'];
const families=['PlayStation','Xbox','Switch','Inspiron','Latitude','ThinkPad','IdeaPad','XPS','MacBook','Pavilion','Aspire','VivoBook','ROG'];
function canonical(value,known){const s=plateSegment(value);return known.find(v=>v.toLowerCase()===s.toLowerCase())||s;}
export function plateIdentity(input){
 const layout=input?.layout===3?3:2,category=layout===3?categoryName(input?.category):null;
 const brands=Object.hasOwn(taxonomy,category)?taxonomy[category]:{};
 const manufacturer=canonical(input?.manufacturer,[...Object.keys(brands),...manufacturers]),family=canonical(input?.family,[...(Object.hasOwn(brands,manufacturer)?brands[manufacturer]:[]),...families]);
 const raw=plateSegment(input?.boardCode),boardCode=/^EDM[-_ ]?\d{3}$/i.test(raw)?'EDM-'+raw.slice(-3):raw;
 const optional=k=>{const v=input[k]??'';if(typeof v!=='string'||v.length>500)throw Error('Metadado inválido: '+k);return v.trim();};
 const model=input.model??'';if(typeof model!=='string'||model.length>25000)throw Error('Modelos inválidos');
 const models=[...new Set([...(Array.isArray(input.models)?input.models:[]),...model.split(/[;\n]/)].map(v=>{if(typeof v!=='string'||v.length>500)throw Error('Modelo inválido');return v.trim();}).filter(Boolean))];
 if(models.length>50)throw Error('Até 50 modelos compatíveis');
 return {layout,manufacturer,family,boardCode,category:category??optional('category'),revision:optional('revision'),observations:optional('observations'),models,model:models.join('; ')};
}
export function plateKey(input){const p=plateIdentity(Object.fromEntries(plateFields.map(k=>[k,input[k]])));return JSON.stringify(['plate',...plateFields.map(k=>p[k])]);}
export function samePlate(a,b){return isPhysicalLayout(a?.layout)&&a.layout===b?.layout&&identityPathFields(a.layout).every(k=>a[k]===b[k]);}
export function compatibleRevisions(a,b){return !a||!b||a===b||a==='Revisão não informada'||b==='Revisão não informada';}

// Model hints are not confirmed identity. Generic schematic words (SWITCH,
 // PSxx references) are not proof of console compatibility.
export function consoleModelManufacturer(model){
 const v=String(model||'').trim();
 if(/^(?:Nintendo\s+)?(?:Switch|Wii(?:\s+U)?|3DS|DS(?:i|\s+Lite)?)(?:\b|$)/i.test(v))return 'Nintendo';
 if(/^Xbox(?:\b|$)/i.test(v))return 'Microsoft';
 if(/^(?:PS[2345](?:\b|$)|PlayStation(?:\b|$)|PSP(?:\b|$)|PS Vita(?:\b|$))/i.test(v))return 'Sony';
 return '';
}
export function filterSuggestedModels(value,manufacturer){
 const maker=String(manufacturer||'').trim().toLowerCase();
 return [...new Set(String(value||'').split(/[;\n]/).map(v=>v.trim()).filter(Boolean))].filter(v=>!maker||!consoleModelManufacturer(v)||consoleModelManufacturer(v).toLowerCase()===maker).join('; ');
}
