import {mkdir,copyFile,cp} from 'node:fs/promises';
await mkdir('vendor/pdfjs',{recursive:true});
for(const f of ['pdf.mjs','pdf.worker.mjs'])await copyFile('node_modules/pdfjs-dist/build/'+f,'vendor/pdfjs/'+f);
await copyFile('node_modules/pdfjs-dist/LICENSE','vendor/pdfjs/LICENSE');
for(const d of ['cmaps','standard_fonts'])await cp('node_modules/pdfjs-dist/'+d,'vendor/pdfjs/'+d,{recursive:true});
for(const f of ['pdf_viewer.mjs','pdf_viewer.css'])await copyFile('node_modules/pdfjs-dist/web/'+f,'vendor/pdfjs/'+f);
await cp('node_modules/pdfjs-dist/web/images','vendor/pdfjs/images',{recursive:true});

// PDF.js 4.10.38: cancel deferred native text extraction on document detach.
// The upstream loop consults this._pdfDocument in later microtasks; switching
// tabs mid-find can otherwise dereference null or write text into another PDF.
// Fail closed if the pinned upstream source changes; do not silently skip it.
const {readFile,writeFile}=await import('node:fs/promises');
const viewerPath='vendor/pdfjs/pdf_viewer.mjs';
let viewer=await readFile(viewerPath,'utf8');
function replaceOnce(from,to){
 if(viewer.split(from).length!==2)throw Error('PDF.js cancellation patch needs review (expected pinned 4.10.38 source)');
 viewer=viewer.replace(from,to);
}
replaceOnce('    let deferred = Promise.resolve();\n    const textOptions = {','    const extraction = this._extractTextPromises;\n    const pdfDocument = this._pdfDocument;\n    let deferred = Promise.resolve();\n    const textOptions = {');
replaceOnce('        return this._pdfDocument.getPage(i + 1).then(pdfPage => pdfPage.getTextContent(textOptions)).then(textContent => {','        if (this._extractTextPromises !== extraction) { resolve(); return; }\n        return pdfDocument.getPage(i + 1).then(pdfPage => pdfPage.getTextContent(textOptions)).then(textContent => {\n          if (this._extractTextPromises !== extraction) { resolve(); return; }');
replaceOnce('          console.error(`Unable to get text content for page ${i + 1}`, reason);','          if (this._extractTextPromises !== extraction) { resolve(); return; }\n          console.error(`Unable to get text content for page ${i + 1}`, reason);');
replaceOnce('        this._extractTextPromises[i].then(() => {\n          this._pendingFindMatches.delete(i);','        const extraction = this._extractTextPromises;\n        extraction[i].then(() => {\n          if (this._extractTextPromises !== extraction) return;\n          this._pendingFindMatches.delete(i);');
// Native selected-match event: fires only when PDF.js really scrolls to a
// selected occurrence, not when a page's text layer happens to be rerendered.
replaceOnce('    scrollIntoView(element, spot, true);\n  }\n  #reset() {',
 '    scrollIntoView(element, spot, true);\n    this._eventBus.dispatch("upstationfindtarget", { source: this, element, pageIndex, matchIndex });\n  }\n  #reset() {');
await writeFile(viewerPath,viewer);
