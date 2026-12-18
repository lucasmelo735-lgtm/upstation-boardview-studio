import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,rm,realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { openLibrary } from '../desktop/library.mjs';
import { catalogEquipmentKey,normalizeBoardQuery } from '../library/equipment-search.mjs';
import { syntheticBoard } from './fixtures.mjs';
const identity={status:'confirmed',identityStatus:'confirmed',category:'Consoles',manufacturer:'Synthetic',boardCode:'EDM-010',revision:'1',model:'PS5 FAT',evidence:['fixture']};
test('query normalization is distinct from confirmed identity',()=>{
 assert.equal(normalizeBoardQuery('EDM-010'),'edm010');
 assert.notEqual(catalogEquipmentKey(identity,'A'),catalogEquipmentKey({...identity,revision:'2'},'A'));
 assert.notEqual(catalogEquipmentKey({...identity,revision:'Revisão não informada'},'A'),catalogEquipmentKey({...identity,revision:'Revisão não informada'},'B'));
 assert.equal(catalogEquipmentKey({...identity,identityStatus:'unconfirmed'},'A'),null);
});
test('library groups confirmed documents before pagination, preserves revisions and original copies',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'upstation-groups-')));
 const lib=openLibrary(join(root,'index.sqlite'),{getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf:async()=>{throw Error('not used');}});
 t.after(async()=>{lib.close();await rm(root,{recursive:true,force:true});});
 const digest=createHash('sha256').update(syntheticBoard).digest('hex');
 for(const [folder,rev] of [['one','1'],['another','1'],['other','2']]){
  const dir=join(root,folder);await mkdir(dir);await writeFile(join(dir,'board.bdv'),syntheticBoard);
  await writeFile(join(dir,'Identificacao.json'),JSON.stringify({...identity,revision:rev,documents:[{name:'board.bdv',kind:'boardview',sha256:digest}]}));
 }
 await writeFile(join(root,'EDM-010-candidate.bdv'),syntheticBoard);
 await lib.scan();
 const result=lib.searchPlates('edm010');assert.equal(result.total,2);
 assert.equal(result.groups.find(g=>g.revision==='1').documents.length,2);
 assert.equal(result.groups.find(g=>g.revision==='2').documents.length,1);
 assert.equal(lib.searchPlates('PS5 FAT').total,2);
 assert.equal(lib.searchPlates('EDM010',30).groups.length,0);
 assert.ok(lib.search('candidate').some(r=>r.identityStatus==='unconfirmed'));
});
