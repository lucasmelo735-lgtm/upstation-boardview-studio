import {plateKey} from './plate-identity.mjs';
// Search normalization is not proof of board identity.
export function normalizeBoardQuery(value){return String(value??'').normalize('NFKC').toLowerCase().replace(/[\s_-]+/g,'');}
export function catalogEquipmentKey(entry,folder){
 if(entry.identityStatus!=='confirmed')return null;
 if(entry.layout===3)return JSON.stringify(['folder',folder]);
 if(entry.layout===2)return plateKey(entry);
 const fields=['category','manufacturer','boardCode','revision'].map(k=>String(entry[k]??'').trim());
 // Missing manufacturer/revision must never merge different folders.
 if(fields.every(Boolean)&&!fields.some(v=>/^(?:desconhecid[oa]|não informad[oa]|sem revisão|sem fabricante|fabricante não informado|revisão não informada|unknown|unspecified)$/i.test(v)))return JSON.stringify(fields);
 return JSON.stringify(['folder',folder]);
}
