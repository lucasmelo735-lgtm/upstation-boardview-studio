// A confirmed three-level physical destination. Optional metadata is never a path.
export const plateFields=['manufacturer','family','boardCode'];
const invalid=/[<>:"/\\|?*\x00-\x1f]|^\.{1,2}$|[. ]$|^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const unknown=/^(?:desconhecid[oa]|não informad[oa]|sem (?:fabricante|família|código)|(?:fabricante|família|código) não informad[oa]|unknown|unspecified)$/i;
export function plateSegment(value){
 if(typeof value!=='string'||!value.trim()||value.trim().length>100||invalid.test(value.trim())||unknown.test(value.trim()))throw Error('Informe fabricante, família e código válidos');
 return value.trim();
}
const manufacturers=['Sony','Microsoft','Nintendo','Dell','Lenovo','HP','Asus','Acer','Samsung','Apple','Avell'];
const families=['PlayStation','Xbox','Switch','Inspiron','Latitude','ThinkPad','IdeaPad','XPS','MacBook','Pavilion','Aspire','VivoBook','ROG'];
function canonical(value,known){const s=plateSegment(value);return known.find(v=>v.toLowerCase()===s.toLowerCase())||s;}
export function plateIdentity(input){
 const manufacturer=canonical(input?.manufacturer,manufacturers),family=canonical(input?.family,families);
 const raw=plateSegment(input?.boardCode),boardCode=/^EDM[-_ ]?\d{3}$/i.test(raw)?'EDM-'+raw.slice(-3):raw;
 const optional=k=>{const v=input[k]??'';if(typeof v!=='string'||v.length>500)throw Error('Metadado inválido: '+k);return v.trim();};
 const model=input.model??'';if(typeof model!=='string'||model.length>25000)throw Error('Modelos inválidos');
 const models=[...new Set([...(Array.isArray(input.models)?input.models:[]),...model.split(/[;\n]/)].map(v=>{if(typeof v!=='string'||v.length>500)throw Error('Modelo inválido');return v.trim();}).filter(Boolean))];
 if(models.length>50)throw Error('Até 50 modelos compatíveis');
 return {layout:2,manufacturer,family,boardCode,category:optional('category'),revision:optional('revision'),observations:optional('observations'),models,model:models.join('; ')};
}
export function plateKey(input){const p=plateIdentity(Object.fromEntries(plateFields.map(k=>[k,input[k]])));return JSON.stringify(['plate',...plateFields.map(k=>p[k])]);}
export function samePlate(a,b){return a?.layout===2&&b?.layout===2&&plateFields.every(k=>a[k]===b[k]);}
export function compatibleRevisions(a,b){return !a||!b||a===b||a==='Revisão não informada'||b==='Revisão não informada';}
