import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';
import {parseBoard} from '../formats.js';
import {encodeBdv} from '../vendor/boardloupe/formats/asc.js';
const bdv='<<format.asc>>\r\n0 0\r\n1 0\r\n1 1\r\n0 1\r\n<<pins.asc>>\r\nPart R1 (T)\r\n1 A 0.2 0.3 1 VCC 1\r\n2 B 0.3 0.3 1 GND 2\r\n';
for(const bytes of [Buffer.from(bdv),encodeBdv(Buffer.from(bdv))]){
 const b=parseBoard(bytes,'test.bdv');assert.equal(b.pins.length,2);assert.equal(b.pins[0].ref,'R1');assert.equal(b.nets.get(b.pins[0].net),'VCC');assert.equal(b.pins[0].side,'TOP');assert.equal(b.traces.length,0);
}
assert.throws(()=>parseBoard(Buffer.alloc(100),'bad.cad'));
console.log('PASS: plain and encoded BDV, pad/net/side and unsupported file');
if(process.argv[2]){
 const dir=process.argv[2];const examples=[
 ['glasgow-format1.bvr',0],['glasgow-kicad-boardview.brd',0],['glasgow-kicad-boardview.bvr',0],['glasgow-kicad10.cad',4715],['glasgow-panel.cad',0],['glasgow-rc6-testkey.fz',0],['glasgow-testlink.brd',0],['glasgow-zlib.fz',0],['glasgow.bv',0],['glasgow.tvw',4760]
 ];
 for(const [name,tracks] of examples){const data=fs.readFileSync(path.join(dir,name));const key=name.includes('rc6')?JSON.parse(fs.readFileSync(path.join(dir,'test-keys.json'))).keys[0].key:'';if(key)assert.throws(()=>parseBoard(data,name),/criptografado/);const b=parseBoard(data,name,key);assert(b.pins.length>1000);assert.equal(b.traces.length,tracks);assert(b.pins.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&(!p.net||b.nets.has(p.net))));assert(b.traces.every(t=>b.layers.includes(t.layer)));assert.equal(b.pins.length,new Set(b.pins.map(p=>p.id)).size);console.log('PASS',name,b.pins.length+' pads',b.traces.length+' segmentos',b.vias.length+' vias');}
}
