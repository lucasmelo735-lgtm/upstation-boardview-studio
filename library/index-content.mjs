import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
export async function indexDocument(entry,{parseBoard,loadPdf}) {
 const bytes=await readFile(entry.path);
 if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('Source changed; rescan first');
 const records=[];
 if(entry.kind==='boardview'){
 const b=await parseBoard(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),entry.name);
 for(const p of b.parts)records.push({kind:'component',text:p.ref});
 for(const [,n] of b.nets)records.push({kind:'net',text:n});
 }else if(entry.kind==='schematic'){
 const doc=await loadPdf(new Uint8Array(bytes));
 try{for(let page=1;page<=doc.numPages;page++){const p=await doc.getPage(page);const t=await p.getTextContent();records.push({kind:'pdf-text',page,text:t.items.map(i=>i.str||'').join(' ')});}}finally{await doc.destroy();}
 }
 return records.map(r=>({...r,sha256:entry.sha256,path:entry.path}));
}
export function searchContent(records,query,limit=200){const q=query.trim().toLowerCase();return q?records.filter(r=>r.text.toLowerCase().includes(q)).slice(0,limit):[];}
