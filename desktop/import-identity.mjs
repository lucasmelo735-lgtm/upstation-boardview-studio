// Conservative identity hints, never an electrical equivalence assertion.
const patterns = [
  /\bLA[-_ ]?\d{4}[A-Z]\b/gi,
  /\bDA0[A-Z0-9]{5,12}\b/gi,
  /\bNM[-_ ]?[A-Z]\d{3,4}\b/gi,
  /\bEDM[-_ ]?\d{3}\b/gi,
  /\b820[-_ ]?\d{4,5}[A-Z]?\b/gi
];
export function identityHints({name='',text='' }={}) {
  const sources=[['filename',name.replace(/_/g,' ')],['document',text]];
  const codes=new Map(), revisions=new Set();
  for(const [source,value] of sources){
    for(const pattern of patterns) for(const match of value.matchAll(pattern)){
      const code=match[0].toUpperCase().replace(/[-_ ]/g,'');
      if(!codes.has(code))codes.set(code,new Set());
      codes.get(code).add(source);
    }
    for(const m of value.matchAll(/\brev(?:ision)?[. _:-]*([0-9]+(?:\.[0-9]+)?[A-Z]?)/gi))revisions.add(m[1].toUpperCase());
  }
  return {codes:[...codes].map(([code,evidence])=>({code,evidence:[...evidence]})),revisions:[...revisions]};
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
