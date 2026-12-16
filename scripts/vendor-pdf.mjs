import {mkdir,copyFile,cp} from 'node:fs/promises';
await mkdir('vendor/pdfjs',{recursive:true});
for(const f of ['pdf.mjs','pdf.worker.mjs'])await copyFile('node_modules/pdfjs-dist/build/'+f,'vendor/pdfjs/'+f);
await copyFile('node_modules/pdfjs-dist/LICENSE','vendor/pdfjs/LICENSE');
for(const d of ['cmaps','standard_fonts','wasm'])await cp('node_modules/pdfjs-dist/'+d,'vendor/pdfjs/'+d,{recursive:true});
