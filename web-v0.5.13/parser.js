// XZZ reader: JS adaptation of OpenBoardView's MIT XZZPCBFile parser,
// with original copper and via extraction using BoardRipper's documented layout.
// Coordinates preserved in mils; do not imply unknown physical stack order.
import {decryptXzz} from './des.js';
const SCALE=10000, decoder=new TextDecoder('gb18030'),utf=new TextDecoder('utf-8',{fatal:true});
function str(b){try{return utf.decode(b).replace(/\0/g,'');}catch{return decoder.decode(b).replace(/\0/g,'');}}
function reader(b){const d=new DataView(b.buffer,b.byteOffset,b.byteLength);return {u:o=>d.getUint32(o,true),i:o=>d.getInt32(o,true),s:(o,n)=>{if(n<0||o+n>b.length)throw Error('Texto fora do bloco');return str(b.subarray(o,o+n));}};}
function bound(arr){let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;for(const p of arr){minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);}return {minX,maxX,minY,maxY};}
function pin(b,ref,id){const {u,i,s}=reader(b);let n=u(20),o=24+n;if(o+36>b.length)throw Error('Pad incompleto');return {id,ref,pin:s(24,n),x:i(4)/SCALE,y:i(8)/SCALE,drill:u(12)/SCALE,angle:u(16)/SCALE,w:u(o)/SCALE,h:u(o+4)/SCALE,shape:b[o+8],net:u(o+32)};}
export function parseXzz(input){
 const b=new Uint8Array(input).slice();if(b.length<68||b.length>100*1024*1024)throw Error('Arquivo inválido ou maior que 100 MB');
 if(b[16]){const k=b[16];for(let j=0;j<b.length;j++){if(b[j]===118&&str(b.subarray(j,j+11))==='v6v6555v6v6')break;b[j]^=k;}}
 if(str(b.subarray(0,6))!=='XZZPCB')throw Error('Formato não suportado: nesta versão, abra XZZPCB (.pcb).');
 const {u,i,s}=reader(b),start=u(32)+32,netStart=u(40)+32,end=start+4+u(start),netEnd=netStart+4+u(netStart);
 if(end>b.length||netEnd>b.length||start<64||end>netStart)throw Error('Offsets inválidos');
 const nets=new Map(),parts=[],pins=[],traces=[],vias=[],outline=[],silk=[],warnings=[];
 for(let p=netStart+4;p<netEnd;){let size=u(p),id=u(p+4);if(size<8||p+size>netEnd)throw Error('Tabela de NETs inválida');nets.set(id,s(p+8,size-8));p+=size;}
 let id=0;
 for(let p=start+4;p<end;){if(p+5>end)throw Error('Cabeçalho incompleto');let t=b[p],size=u(p+1),o=p+5;if(o+size>end)throw Error('Bloco truncado');let a=b.subarray(o,o+size);p=o+size;let r=reader(a);
  if(t===5&&size>=28){const l=r.u(0),q={layer:l,x:r.i(4)/SCALE,y:r.i(8)/SCALE,x2:r.i(12)/SCALE,y2:r.i(16)/SCALE,width:r.u(20)/SCALE,net:r.u(24)};if(l===28)outline.push(q);else if(l>=1&&l<=16)traces.push(q);else if(l===17||l===18)silk.push(q);}
  else if(t===1&&size>=24){let l=r.u(0),cx=r.i(4)/SCALE,cy=r.i(8)/SCALE,rad=r.i(12)/SCALE,a0=r.i(16)/SCALE,a1=r.i(20)/SCALE;if(a1<a0)a1+=360;let n=Math.min(144,Math.max(2,Math.ceil((a1-a0)/5))),last;for(let j=0;j<=n;j++){let th=(a0+(a1-a0)*j/n)*Math.PI/180,pt={x:cx+rad*Math.cos(th),y:cy+rad*Math.sin(th)};if(last){let q={...last,x2:pt.x,y2:pt.y,layer:l,width:size>=28?r.u(24)/SCALE:0,net:size>=32?r.u(28):0};if(l===28)outline.push(q);else if(l>=1&&l<=16)traces.push(q);else if(l===17||l===18)silk.push(q);}last=pt;}}
  else if(t===2&&size>=28){vias.push({id:'v'+vias.length,x:r.i(0)/SCALE,y:r.i(4)/SCALE,w:r.u(8)/SCALE,drill:r.u(12)/SCALE,from:r.u(16),to:r.u(20),net:r.u(24)});}
  else if(t===7){let d=decryptXzz(a),rd=reader(d),lim=rd.u(0)+4,k=26+rd.u(22);if(lim>d.length||k+5>lim||d[k]!==6)throw Error('Componente inválido: chave ou variante não suportada');let ref=rd.s(k+35,rd.u(k+31));let part={ref,x:rd.i(8)/SCALE,y:rd.i(12)/SCALE,pins:[],bodySegments:[]};k+=5+rd.u(k+1);while(k<lim){if(k+5>lim){if(d.subarray(k,lim).every(x=>x===0))break;throw Error('Sub-bloco truncado');}let st=d[k],sz=rd.u(k+1),q=k+5;if(q+sz>lim)throw Error('Tamanho de sub-bloco inválido');if(st===9){let pp=pin(d.subarray(q,q+sz),ref,'p'+id++);pins.push(pp);part.pins.push(pp);}else if(st===5&&sz>=28){let m=reader(d.subarray(q,q+sz));part.bodySegments.push({layer:m.u(0),x:m.i(4)/SCALE,y:m.i(8)/SCALE,x2:m.i(12)/SCALE,y2:m.i(16)/SCALE,width:m.u(20)/SCALE,net:0});}k=q+sz;}if(part.pins.length){part.x=part.pins.reduce((s,p)=>s+p.x,0)/part.pins.length;part.y=part.pins.reduce((s,p)=>s+p.y,0)/part.pins.length;}parts.push(part);}
  else if(t===9){let pp=pin(a,'TP','p'+id++);pp.ref='TP:'+pp.pin;pins.push(pp);parts.push({ref:pp.ref,x:pp.x,y:pp.y,pins:[pp]});}
 }
 if(!pins.length&&!traces.length)throw Error('Não foram encontrados pinos ou trilhas');
 const all=outline.length?outline.flatMap(q=>[{x:q.x,y:q.y},{x:q.x2,y:q.y2}]):pins.length?pins:traces.flatMap(q=>[{x:q.x,y:q.y},{x:q.x2,y:q.y2}]);
 const bounds=bound(all),layers=[...new Set(traces.map(q=>q.layer))].sort((a,b)=>a-b);
 // Detect separated exported faces from external copper bounding boxes only.
 const external=l=>traces.filter(q=>q.layer===l).flatMap(q=>[{x:q.x,y:q.y},{x:q.x2,y:q.y2}]);
 let top=bound(external(1)),bottom=bound(external(16)),split=null;
 for(const axis of ['X','Y']){if(top['max'+axis]<bottom['min'+axis]||bottom['max'+axis]<top['min'+axis]){let topLow=top['max'+axis]<bottom['min'+axis];let cut=topLow?(top['max'+axis]+bottom['min'+axis])/2:(bottom['max'+axis]+top['min'+axis])/2;if(Number.isFinite(cut)){split={axis:axis.toLowerCase(),cut,topLow};break;}}}
 if(!split)warnings.push('Faces não separáveis automaticamente; use vista integral e confirme a orientação.');
 for(const p of pins)p.side=split?((p[split.axis]<split.cut)===split.topLow?'TOP':'BOTTOM'):'indefinido';
 return {format:'XZZPCB',nets,parts,pins,traces,vias,outline,silk,bounds,layers,split,warnings};
}

