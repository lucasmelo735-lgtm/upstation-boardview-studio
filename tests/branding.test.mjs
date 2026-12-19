import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('v0.5.10 branding assets use a square transparent PNG and multi-resolution Windows icon',async()=>{
 const root=new URL('../',import.meta.url),read=path=>readFile(new URL(path,root));
 const [png,ico,vector,manifest,lock]=await Promise.all(['assets/icon.png','assets/icon.ico','assets/icon.svg','package.json','package-lock.json'].map(read));
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(png.readUInt32BE(16),256);
 assert.equal(png.readUInt32BE(20),256);
 assert.equal(png[25],6,'RGBA PNG with transparent corners');
 assert.equal(ico.readUInt16LE(0),0);assert.equal(ico.readUInt16LE(2),1);
 const count=ico.readUInt16LE(4),sizes=new Set();
 for(let i=0;i<count;i++){
  const base=6+i*16,w=ico[base]||256,h=ico[base+1]||256,size=ico.readUInt32LE(base+8),offset=ico.readUInt32LE(base+12);
  assert.equal(w,h);assert.ok(offset>=6+16*count&&offset+size<=ico.length);assert.equal(ico.subarray(offset,offset+8).toString('hex'),'89504e470d0a1a0a');sizes.add(w);
  assert.equal(ico.readUInt32BE(offset+16),w);assert.equal(ico.readUInt32BE(offset+20),h);
 }
 for(const size of [16,20,24,32,40,48,64,128,256])assert.ok(sizes.has(size),'Missing '+size+'px ICO frame');
 assert.match(vector.toString(),/monograma UP/);
 const pkg=JSON.parse(manifest),locked=JSON.parse(lock);
 assert.equal(pkg.version,'0.5.10');assert.equal(locked.version,pkg.version);assert.equal(locked.packages[''].version,pkg.version);
});
