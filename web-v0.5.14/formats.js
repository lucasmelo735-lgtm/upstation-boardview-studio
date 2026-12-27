import {parseXzz} from './parser.js';
import {makeSniff} from './vendor/boardloupe/formats/common.js';
import {brdFormat} from './vendor/boardloupe/formats/brd.js';
import {brd2Format} from './vendor/boardloupe/formats/brd2.js';
import {bvFormat} from './vendor/boardloupe/formats/bv.js';
import {bvr1Format,bvr3Format} from './vendor/boardloupe/formats/bvr.js';
import {cadPanelFormat} from './vendor/boardloupe/formats/cad.js';
import {gencadFormat} from './vendor/boardloupe/formats/gencad.js';
import {fzFormat,caeFormat,parseKey44} from './vendor/boardloupe/formats/fz.js';
import {tvwFormat} from './vendor/boardloupe/formats/tvw.js';
import {bdvFormat} from './vendor/boardloupe/formats/asc.js';
import {allegroFormat} from './vendor/boardloupe/formats/allegro.js';
import {toptestFormat} from './vendor/boardloupe/formats/toptest.js';
const formats=[gencadFormat,cadPanelFormat,brdFormat,brd2Format,bvr3Format,bvr1Format,bvFormat,bdvFormat,tvwFormat,fzFormat,caeFormat,allegroFormat,toptestFormat];
const sideName=s=>['indefinido','TOP','BOTTOM','AMBOS'][s]||'indefinido';
function adapt(m){
 const scale=m.units.toMm==null?1:m.units.toMm/.0254,known=m.units.toMm!=null,coord=x=>x*scale;
 const nets=new Map(m.nets.name.map((n,i)=>[i+1,n])),net=n=>n<0?0:n+1;
 const parts=Array.from({length:m.parts.count},(_,i)=>({ref:m.parts.name[i],x:coord(m.parts.x[i]),y:coord(m.parts.y[i]),side:sideName(m.parts.side[i]),pins:[]}));
 const pins=Array.from({length:m.pins.count},(_,i)=>{
   const p=m.pins,owner=parts[p.part[i]],w=coord(p.w[i]),h=coord(p.h[i]);
   const pin={id:'p'+i,ref:owner?.ref||'TESTPOINT',pin:p.number[i]||p.name[i]||String(i+1),pinNumberKnown:Boolean(p.number[i]||p.name[i]),x:coord(p.x[i]),y:coord(p.y[i]),w:w||5,h:h||w||5,shape:p.shape[i]===1||p.shape[i]===0?1:2,angle:Number.isFinite(p.rot[i])?p.rot[i]:0,net:net(p.net[i]),side:sideName(p.side[i]),testpoint:!owner,padSizeKnown:p.w[i]>0&&p.h[i]>0};owner?.pins.push(pin);return pin;
 });
 const layersRaw=[...m.layers];for(const l of new Set(m.traces.layer))if(!layersRaw.some(x=>x.id===l))layersRaw.push({id:l,name:'Camada '+l,kind:'other'});
 const layerById=new Map(layersRaw.map((l,i)=>[l.id,i+1])),layerNames=Object.fromEntries(layersRaw.map((l,i)=>[i+1,l.name])),layerSides=Object.fromEntries(layersRaw.map((l,i)=>[i+1,l.kind==='top'?'TOP':l.kind==='bottom'?'BOTTOM':'AMBOS']));
 const traces=Array.from({length:m.traces.count},(_,i)=>{let j=i*4,t=m.traces;return {layer:layerById.get(t.layer[i]),x:coord(t.segs[j]),y:coord(t.segs[j+1]),x2:coord(t.segs[j+2]),y2:coord(t.segs[j+3]),width:coord(t.width[i]),net:net(t.net[i])};});
 const vias=Array.from({length:m.vias.count},(_,i)=>({id:'v'+i,x:coord(m.vias.x[i]),y:coord(m.vias.y[i]),w:coord(m.vias.d[i])||5,drill:null,from:null,to:null,net:net(m.vias.net[i]),side:'indefinido'}));
 const segs=(a,side)=>{let r=[];for(let j=0;j<a.length;j+=4)r.push({x:coord(a[j]),y:coord(a[j+1]),x2:coord(a[j+2]),y2:coord(a[j+3]),side});return r;};
 const outline=segs(m.outline.segs,'AMBOS'),silk=[];
 for(let i=0;i<parts.length;i++){
  const p=parts[i];p.bodySegments=segs(m.parts.bodySegs.subarray(m.parts.bodyStart[i]*4,m.parts.bodyStart[i+1]*4),p.side);
  if(m.parts.bboxFromFile[i]){const j=i*4,b=m.parts.bbox;p.bodyBounds={minX:coord(b[j]),minY:coord(b[j+1]),maxX:coord(b[j+2]),maxY:coord(b[j+3])};}
 }
 const bounds=Object.fromEntries(Object.entries(m.bounds).map(([k,v])=>[k,coord(v)]));
 if(!pins.length&&!vias.length&&!traces.length)throw Error('Arquivo sem pads, vias ou trilhas legíveis.');
 const warnings=[m.source.formatName+' · '+(traces.length?'Trilhas físicas disponíveis':'Sem trilhas físicas extraídas (apenas dados disponíveis no arquivo)')+(known?'':' · unidades nativas desconhecidas')];
 if(m.outline.source==='derived')warnings.push('Contorno aproximado; não veio do arquivo.');
 for(const d of m.diagnostics)if(d.level==='warning'||d.level==='error')warnings.push(d.message);
 return {format:m.source.formatName,nets,parts,pins,traces,vias,outline,silk,bounds,layers:[...layerById.values()],layerNames,layerSides,split:null,aligned:true,coordinateSystem:known?'BoardView native coordinates converted to mils'+(m.units.assumed?' (unit convention; not declared)':''):'Native coordinates; physical unit unknown',unit:known?'mil':'nativo',warnings};
}
export function parseBoard(bytes,name='',keyText=''){
 bytes=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
 if(new TextDecoder().decode(bytes.subarray(0,6))==='XZZPCB')return parseXzz(bytes);
 const file={name,bytes},sniff=makeSniff(file),candidates=formats.map(f=>({f,d:f.detect(sniff,file)})).filter(x=>x.d).sort((a,b)=>b.d.confidence-a.d.confidence);
 const key=keyText?parseKey44(keyText):null;
 if(keyText&&!key)throw Error('Chave inválida: informe 44 palavras hexadecimais de 32 bits.');
 const errors=[];
 for(const {f,d} of candidates){
   try{return adapt(f.parse({file,siblings:[],options:{maxDecompressedBytes:128*1024*1024,fzKey:key,caeKey:key},detection:d,progress:()=>{}}));}
   catch(e){if(e.code==='key-required'||/44-word key/.test(e.message)){const err=Error('Arquivo '+f.id.toUpperCase()+' criptografado: precisa da chave RC6 (44 palavras) autorizada.');err.code='key-required';throw err;}errors.push(f.id+': '+e.message);}
 }
 throw Error('Formato ou variante não reconhecida'+(errors.length?' — '+errors.slice(0,3).join(' | '):'. Envie um exemplo para análise.'));
}

