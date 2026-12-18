import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {posix} from 'node:path';
import {isRendererAsset} from '../desktop/renderer-assets.mjs';

// Walk local dependencies from both HTML entry points, including literal dynamic
// imports and worker URL references. Vendor internals are separately provisioned.
test('every renderer entry and its local dependency graph are allowed by the Electron protocol',async()=>{
 const pending=['index.html','pdf-window.html'],seen=new Set();
 while(pending.length){
  const asset=pending.pop();if(seen.has(asset))continue;seen.add(asset);
  assert.ok(isRendererAsset(asset),asset+' is blocked by the desktop protocol');
  if(asset.startsWith('vendor/'))continue;
  const source=await readFile(new URL('../'+asset,import.meta.url),'utf8');
  const refs=asset.endsWith('.html')?[...source.matchAll(/\b(?:src|href)="([^"]+)"/g)].map(m=>m[1]):
    asset.endsWith('.js')?[...source.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\bnew\s+URL\(\s*)['"](\.\/[^'"\n]+)['"]/g)].map(m=>m[1]):[];
  for(const ref of refs){
   if(ref.startsWith('#')||ref.includes(':')||ref.endsWith('/'))continue;
   const resolved=posix.normalize(posix.join(posix.dirname(asset),ref));
   pending.push(resolved);
  }
 }
 assert.ok(seen.has('plate-identity.js'),'shared identity must be reached from the library');
});
test('renderer protocol continues to reject arbitrary sources and traversal',()=>{
 for(const value of ['desktop/main.mjs','library/workspace.mjs','package.json','../index.html','vendor/pdfjs/../../package.json','vendor/pdfjs//pdf.mjs','/index.html','index.html?x','index.html\\..'])assert.equal(isRendererAsset(value),false,value);
 assert.equal(isRendererAsset('plate-identity.js'),true);
});
