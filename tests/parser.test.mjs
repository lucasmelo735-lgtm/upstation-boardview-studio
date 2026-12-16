import assert from 'node:assert/strict';
import {parseXzz} from '../parser.js';
import {desBlock} from '../des.js';
import fs from 'node:fs';
const key=0x133457799bbcdff1n,msg=0x0123456789abcdefn,enc=0x85e813540f0ab405n;
assert.equal(desBlock(msg,key,false),enc);
assert.equal(desBlock(enc,key),msg);
const u=(n)=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const block=(t,b)=>Buffer.concat([Buffer.from([t]),u(b.length),b]);
const values=a=>Buffer.concat(a.map(u));
const net=Buffer.concat([u(12),u(1),Buffer.from('VCC1')]);
const trace=(l,x1,y1,x2,y2)=>block(5,values([l,x1,y1,x2,y2,40000,1]));
const via=block(2,values([100000,200000,30000,10000,1,16,1,0]));
const pinName=Buffer.from('1'),partName=Buffer.from('R1');
const pad=Buffer.concat([values([1,100000,200000,0,0,pinName.length]),pinName,...Array.from({length:3},()=>Buffer.concat([values([30000,20000]),Buffer.from([2])])),Buffer.alloc(5),u(1)]);
const label=block(6,Buffer.concat([Buffer.alloc(26),u(partName.length),partName]));
let plain=Buffer.concat([Buffer.alloc(26),label,block(9,pad),trace(17,90000,190000,150000,190000)]);plain.writeUInt32LE(plain.length-4,0);
let crypt=Buffer.from(plain);for(let i=0;i+8<=crypt.length;i+=8)crypt.writeBigUInt64BE(desBlock(crypt.readBigUInt64BE(i),0xdcfc12ac00000000n,false),i);
const stream=Buffer.concat([trace(1,100000,200000,200000,200000),trace(16,600000,200000,700000,200000),via,block(7,crypt)]);
const head=Buffer.alloc(64);head.write('XZZPCB V1.0');head.writeUInt32LE(32,32);head.writeUInt32LE(64+4+stream.length+4-32,40);
const file=Buffer.concat([head,u(stream.length),stream,u(0),u(net.length),net]);
let b=parseXzz(file);assert.equal(b.parts.length,1);assert.equal(b.parts[0].ref,'R1');assert.equal(b.parts[0].bodySegments.length,1);assert.equal(b.parts[0].bodySegments[0].x,9);assert.equal(b.pins[0].pin,'1');assert.equal(b.pins[0].net,1);assert.equal(b.nets.get(1),'VCC1');assert.equal(b.traces.length,2);assert.equal(b.vias.length,1);assert.equal(b.pins[0].side,'TOP');assert.throws(()=>parseXzz(file.subarray(0,100)));assert.throws(()=>parseXzz(Buffer.alloc(100)));
console.log('PASS: DES known-answer, synthetic encrypted pad, trace/via/net, face separation, malformed file rejection');
if(process.argv[2]){let b=parseXzz(fs.readFileSync(process.argv[2]));assert(b.parts.length&&b.pins.length&&b.nets.size);assert.equal(b.pins.filter(p=>p.net&&!b.nets.has(p.net)).length,0);console.log('Private fixture:',{parts:b.parts.length,pads:b.pins.length,nets:b.nets.size,traces:b.traces.length,vias:b.vias.length,layers:b.layers.length,split:b.split});}

