import {consoleModelManufacturer,filterSuggestedModels} from '../plate-identity.js';
// Conservative identity hints, never an electrical equivalence assertion.
const patterns = [
  /\bLA[-_ ]?(?=[A-Z0-9]{0,7}\d)[A-Z0-9]{4,8}\b/gi,
  /\bDA0[A-Z0-9]{5,12}\b/gi,
  /\bNM[-_ ]?[A-Z]\d{3,4}\b/gi,
  /\b(?:HEG|HAC|HDH)[-_ ]?CPU[-_ ]?\d{2}\b/gi,
  /\bEDM[-_ ]?\d{3}\b/gi,
  /\bGH[-_ ]\d{3}\b/gi,
  /\b(?:RVL|WUP|NTR|USG|TWL|CTR|SPR|FTR|KTR|RED)[-_ ]?CPU[-_ ]?\d{2}\b/gi,
  /\b(?:COK|SEM|DIA|VER|DYN|SUR|JTP|JSD|KTE|KTL|MSX|MPX|NPX|PPX|SAB|SAE|SAC|SAD|SAF|SAA|NVA|NVB|NVC|NVG)[-_ ]\d{3}\b/gi,
  /\b(?:Corona|Trinity|Jasper|Falcon|Zephyr|Xenon|Winchester)[-_ ](?:V[1-6]|REV[ _-]?[1-6])\b/gi,
  /\bX\d{6}-\d{3}\b/gi,
  /\b820[-_ ]?\d{4,5}[A-Z]?\b/gi
];
export function identityHints({name='',text='' }={}) {
  const sources=[['filename',name.replace(/_/g,' ')],['document',text]];
  const codes=new Map(), revisions=new Set(), manufacturers=new Set(), models=new Set();
  for(const [source,value] of sources){
    for(const m of value.matchAll(/\b(Dell|Lenovo|HP|Asus|Acer|Samsung|Apple|Nintendo|Sony|Microsoft|Avell)\b/gi))manufacturers.add(m[1].toUpperCase());
    for(const m of value.matchAll(/\b(?:Switch(?:[ -](?:OLED|Lite))?|(?:PS|PlayStation[ -]?)[2345](?:[ -](?:SLIM|FAT|PRO))?|Xbox[ -](?:360|One|Series)(?:[ -][SX])?|Nintendo[ -](?:Wii(?:[ -]U)?|3DS|DS(?:i|[ -]Lite)?)|Wii(?:[ -]U)?|(?:NP|XPS|Inspiron|Latitude|ThinkPad|IdeaPad)[ -]?[A-Z0-9-]{3,15})\b/gi)){if(source==='document'&&/^Switch\b/i.test(m[0])&&!/\bNintendo\s+Switch\b/i.test(value))continue;models.add(m[0].toUpperCase());}
    for(const pattern of patterns) for(const match of value.matchAll(pattern)){
      const code=match[0].toUpperCase().replace(/[-_ ]/g,'');
      if(!codes.has(code))codes.set(code,new Set());
      codes.get(code).add(source);
    }
    for(const m of value.matchAll(/\brev(?:ision)?[. _:-]*([0-9]+(?:\.[0-9]+)?[A-Z]?)/gi))revisions.add(m[1].toUpperCase());
  }
  return {codes:[...codes].map(([code,evidence])=>({code,evidence:[...evidence]})),revisions:[...revisions],manufacturers:[...manufacturers],models:[...models]};
}
export function proposeAssociation(pdf,board){
  const a=identityHints(pdf),b=identityHints(board);
  const common=a.codes.filter(x=>b.codes.some(y=>y.code===x.code));
  const conflict=a.revisions.length>1||b.revisions.length>1||
    (a.revisions.length&&b.revisions.length&&a.revisions[0]!==b.revisions[0]);
  const candidate=common.length===1&&a.codes.length===1&&b.codes.length===1&&!conflict;
  return {status:candidate?'candidate':'review',boardCode:candidate?common[0].code:null,
    revision:!conflict?(a.revisions[0]||b.revisions[0]||null):null,
    evidence:{pdf:a,board:b},requiresConfirmation:true};
}


export function summarizeIdentityHints(entries){
 const codes=[...new Set(entries.flatMap(e=>e.hints.codes.map(c=>c.code)))],revisions=[...new Set(entries.flatMap(e=>e.hints.revisions))];
 const brands=[...new Set(entries.flatMap(e=>e.hints.manufacturers))],models=[...new Set(entries.flatMap(e=>e.hints.models))];
 const implied=[...new Set(models.map(consoleModelManufacturer).filter(Boolean).map(v=>v.toUpperCase()))];
 const manufacturer=brands.length===1?brands[0]:!brands.length&&implied.length===1?implied[0]:'';
 const model=manufacturer?filterSuggestedModels(models.join('; '),manufacturer):implied.length>1?'':models.join('; ');
 const warning=codes.length>1||revisions.length>1||brands.length>1||implied.some(v=>manufacturer&&v!==manufacturer)||implied.length>1?'Sugestões conflitantes: confira fabricante, código, revisão e modelos antes de copiar.':'';
 return {manufacturer,model,boardCode:codes.length===1?codes[0]:'',revision:revisions.length===1?revisions[0]:'',warning};
}
