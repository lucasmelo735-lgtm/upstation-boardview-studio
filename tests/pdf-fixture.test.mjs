import test from 'node:test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {multipagePdf} from './fixtures.mjs';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
test('multi-page PDF fixture parses offline with selectable page text',async()=>{
 const task=getDocument({data:new Uint8Array(multipagePdf()),isEvalSupported:false,useSystemFonts:false,standardFontDataUrl:fileURLToPath(new URL('../node_modules/pdfjs-dist/standard_fonts/',import.meta.url))});
 const doc=await task.promise;
 try{
  assert.equal(doc.numPages,3);
  for(let i=1;i<=3;i++){
   const page=await doc.getPage(i),content=await page.getTextContent();
   assert.match(content.items.map(x=>x.str||'').join(' '),new RegExp('R1 VCC GND PAGE '+i));
  }
 }finally{await doc.destroy();}
});
