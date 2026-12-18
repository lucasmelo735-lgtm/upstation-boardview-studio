import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,mkdir,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {readEquipment} from '../library/workspace.mjs';
import {reconcileDuplicates} from '../library/duplicates.mjs';
import {planBatchImport} from '../library/organize.mjs';
import {executeBatch} from '../desktop/batch-import.mjs';
const sha=v=>createHash('sha256').update(v).digest('hex');
const identity={status:'confirmed',category:'Notebooks',manufacturer:'Synthetic',model:'Test',boardCode:'LA-1234P',revision:'1',evidence:['fixture']};
async function fixture(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'upstation-workspace-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const folder=join(root,'equipment');await mkdir(folder);
 const board={name:'Boardview.cad',path:join(folder,'Boardview.cad'),kind:'boardview',sha256:sha('board')};
 const pdf={name:'Esquema.pdf',path:join(folder,'Esquema.pdf'),kind:'schematic',sha256:sha('pdf')};
 await writeFile(board.path,'board');await writeFile(pdf.path,'pdf');
 const manifest={...identity,documents:[board,pdf]};
 await writeFile(join(folder,'Identificacao.json'),JSON.stringify(manifest));
 return {root,folder,board,pdf,manifest};
}
test('confirmed manifest loads matching documents and rejects stale technical JSON',async t=>{
 const f=await fixture(t);
 await writeFile(join(f.folder,'Sequencia_Start.json'),JSON.stringify({board:{sha256:f.board.sha256}}));
 await writeFile(join(f.folder,'Historico_Reparos.json'),JSON.stringify({board:{sha256:'0'.repeat(64)}}));
 const result=await readEquipment(f.board);
 assert.equal(Buffer.from(result.board.bytes).toString(),'board');
 assert.equal(Buffer.from(result.pdf.bytes).toString(),'pdf');
 assert.equal(result.records.length,1);assert.equal(result.warnings.length,1);
 await writeFile(f.pdf.path,'changed');
 const partial=await readEquipment(f.board);assert.ok(partial.board);assert.equal(partial.pdf,null);assert.ok(partial.warnings.some(v=>v.includes('alterado')));
 await assert.rejects(readEquipment(f.pdf),/alterado/);
});
test('multiple boardviews never automatically select one when opening PDF',async t=>{
 const f=await fixture(t);
 await writeFile(join(f.folder,'Identificacao-complemento-0123456789abcdef.json'),JSON.stringify({...identity,documents:[{...f.board,name:'Boardview-2.cad'}]}));
 const result=await readEquipment(f.pdf);
 assert.equal(result.board,null);assert.match(result.warnings[0],/múltiplas/);
});
test('duplicates outside destination are reported but organized copy is still possible',async t=>{
 const f=await fixture(t),root=join(f.root,'organized');await mkdir(root);
 const plan=planBatchImport([f.pdf],identity,root);
 const reviewed=await reconcileDuplicates(plan,[f.pdf],root,[{path:f.folder,type:'course'}]);
 assert.equal(reviewed.catalogDuplicates.length,1);assert.equal(reviewed.proposed.length,1);
 await executeBatch(reviewed,root);
 const again=await reconcileDuplicates(plan,[f.pdf],root,[{path:f.folder,type:'course'}]);
 assert.equal(again.proposed.length,0);assert.equal(again.existingDuplicates.length,1);
 await executeBatch(again,root);
 const record=JSON.parse(await readFile(join(reviewed.folder,'Identificacao.json'),'utf8'));
 assert.equal(record.documents.length,1);
 assert.equal(await readFile(f.pdf.path,'utf8'),'pdf');
});
