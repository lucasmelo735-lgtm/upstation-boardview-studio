import {crc32} from '../archive-utils.js';
import {deflateRawSync} from 'node:zlib';
// Small synthetic uncompressed RAR4/RAR5 fixtures, no third-party data.
function rar4Header(type,flags,body){
 const header=Buffer.alloc(7+body.length);header[2]=type;header.writeUInt16LE(flags,3);header.writeUInt16LE(header.length,5);body.copy(header,7);header.writeUInt16LE(crc32(header.subarray(2))&0xffff);return header;
}
export function rar4(entries){
 const out=[Buffer.from([0x52,0x61,0x72,0x21,0x1a,0x07,0x00]),rar4Header(0x73,0,Buffer.alloc(6))];
 for(const {name,bytes} of entries){
  const n=Buffer.from(name),data=Buffer.from(bytes),body=Buffer.alloc(25+n.length);
  body.writeUInt32LE(data.length,0);body.writeUInt32LE(data.length,4);body[8]=2;body.writeUInt32LE(crc32(data),9);
  body[17]=20;body[18]=0x30;body.writeUInt16LE(n.length,19);body.writeUInt32LE(0x20,21);n.copy(body,25);
  out.push(rar4Header(0x74,0x8000,body),data);
 }
 return Buffer.concat([...out,rar4Header(0x7b,0,Buffer.alloc(0))]);
}
function vint(value){const bytes=[];while(value>=128){bytes.push((value&127)|128);value=Math.floor(value/128);}bytes.push(value);return Buffer.from(bytes);}
function rar5Header(body){const payload=Buffer.concat([vint(body.length),body]),crc=Buffer.alloc(4);crc.writeUInt32LE(crc32(payload));return Buffer.concat([crc,payload]);}
export function rar5(entries){
 const out=[Buffer.from([0x52,0x61,0x72,0x21,0x1a,0x07,0x01,0x00]),rar5Header(Buffer.from([1,0,0]))];
 for(const {name,bytes} of entries){
  const n=Buffer.from(name),data=Buffer.from(bytes),crc=Buffer.alloc(4);crc.writeUInt32LE(crc32(data));
  const body=Buffer.concat([Buffer.from([2,2]),vint(data.length),Buffer.from([4]),vint(data.length),Buffer.from([0x20]),crc,Buffer.from([0,0]),vint(n.length),n]);
  out.push(rar5Header(body),data);
 }
 return Buffer.concat([...out,rar5Header(Buffer.from([5,0,0]))]);
}
export function zipFixture(entries){
 const local=[],central=[];let offset=0;
 for(const {name,bytes,method=0,corrupt=false,attrs=0,flags=0,declaredSize} of entries){
  const n=Buffer.from(name),data=Buffer.from(bytes),packed=method===8?deflateRawSync(data):data,crc=crc32(data)^(corrupt?1:0),size=declaredSize??data.length;
  const l=Buffer.alloc(30),c=Buffer.alloc(46);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(flags,6);l.writeUInt16LE(method,8);l.writeUInt32LE(crc>>>0,14);l.writeUInt32LE(packed.length,18);l.writeUInt32LE(size,22);l.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(0x314,4);c.writeUInt16LE(20,6);c.writeUInt16LE(flags,8);c.writeUInt16LE(method,10);c.writeUInt32LE(crc>>>0,16);c.writeUInt32LE(packed.length,20);c.writeUInt32LE(size,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(attrs>>>0,38);c.writeUInt32LE(offset,42);
  local.push(l,n,packed);central.push(c,n);offset+=l.length+n.length+packed.length;
 }
 const entriesBuffer=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(entriesBuffer.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,entriesBuffer,end]);
}
