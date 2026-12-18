import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {openLibrary} from '../desktop/library.mjs';
import {syntheticBoard,syntheticPdf} from './fixtures.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
test('lazy folder navigation counts physical equipment, applies filters before paging and honors exclusions',async t=>{
 const base=await realpath(await mkdtemp(join(tmpdir(),'upstation-browse-'))),root=join(base,'materials'),profile=join(base,'profile');
 await mkdir(root);await mkdir(profile);
 async function add(category,manufacturer,family,boardCode,withPdf=false){
  const folder=join(root,category,manufacturer,family,boardCode);await mkdir(folder,{recursive:true});
  await writeFile(join(folder,'Boardview.bdv'),syntheticBoard);
  const docs=[{name:'Boardview.bdv',kind:'boardview',sha256:hash(syntheticBoard)}];
  if(withPdf){const bytes=syntheticPdf();await writeFile(join(folder,'Esquema.pdf'),bytes);docs.push({name:'Esquema.pdf',kind:'schematic',sha256:hash(bytes)});}
  await writeFile(join(folder,'Identificacao.json'),JSON.stringify({layout:3,status:'confirmed',category,manufacturer,family,boardCode,evidence:['fixture'],documents:docs}));
  return folder;
 }
 const sony=await add('Videogame','Sony','PlayStation 5','EDM-010',true);
 await add('Videogame','Microsoft','Xbox 360','Corona V2');
 await Promise.all(Array.from({length:33},(_,i)=>add('Notebook','Dell','Inspiron','FIX-'+String(i).padStart(2,'0'))));
 const legacy=join(root,'legacy');await mkdir(legacy);
 await writeFile(join(legacy,'Boardview.bdv'),syntheticBoard);
 await writeFile(join(legacy,'Identificacao.json'),JSON.stringify({layout:2,status:'confirmed',category:'Videogame',manufacturer:'Sony',family:'PlayStation 5',boardCode:'EDM-OLD',revision:'',evidence:['fixture'],documents:[{name:'Boardview.bdv',kind:'boardview',sha256:hash(syntheticBoard)}]}));
 await writeFile(join(root,'unconfirmed.bdv'),syntheticBoard);
 const api=openLibrary(join(profile,'index.sqlite'),{getSources:()=>[{id:'fixture',path:root,type:'personal'}],saveSources:async()=>{},loadPdf:async()=>{throw Error('fixture');}});
 t.after(async()=>{api.close();await rm(base,{recursive:true,force:true});});
 await api.scan();
 assert.equal(await api.readEquipmentRecordsByHash(hash(syntheticBoard)),null); // ambiguous exact copies
 assert.equal(api.searchPlates('EDM-OLD').total,1);assert.equal(api.searchPlates('EDM-OLD',0,null,['Videogame']).total,0);
 assert.deepEqual(api.browsePlateFolders().folders.map(r=>({...r})),[{name:'Notebook',count:33},{name:'Videogame',count:2}]);
 assert.deepEqual(api.browsePlateFolders(['Videogame']).folders.map(r=>({...r})),[{name:'Microsoft',count:1},{name:'Sony',count:1}]);
 assert.equal(api.browsePlateFolders(['Videogame','Sony']).folders[0].name,'PlayStation 5');
 assert.equal(api.browsePlateFolders(['Videogame'],0,'PS5').folders[0].name,'Sony');
 assert.equal(api.browsePlateFolders(['Videogame','Sony','PlayStation 5']).total,0);
 const all=api.searchPlates('',0,null,['Notebook']);assert.equal(all.total,33);assert.equal(all.groups.length,30);
 assert.equal(api.searchPlates('',30,null,['Notebook']).groups.length,3);
 assert.equal(api.searchPlates('EDM010',0,null,['Notebook']).total,0);
 const result=api.searchPlates('PS5',0,null,['Videogame','Sony']);assert.equal(result.total,1);assert.equal(result.groups[0].documents.length,2);
 const board=result.groups[0].documents.find(d=>d.kind==='boardview');
 assert.equal(await api.equipmentFolder(board.id,board.sha256),sony);
 await assert.rejects(api.equipmentFolder(board.id,'0'.repeat(64)),/indisponível/);
 const loose=api.search('').find(d=>d.name==='unconfirmed.bdv');await assert.rejects(api.equipmentFolder(loose.id,loose.sha256),/indisponível/);
 await api.excludeCatalog(board.id,board.sha256,'folder');
 assert.equal(api.browsePlateFolders(['Videogame']).folders.length,1);
 assert.equal(api.searchPlates('',0,null,['Videogame','Sony']).total,0);
 await assert.rejects(api.equipmentFolder(board.id,board.sha256),/removido/);
 await api.restoreCatalog(api.listExclusions()[0].id);
 assert.equal(api.browsePlateFolders(['Videogame']).folders.length,2);
 assert.throws(()=>api.searchPlates('',0,null,['x','y','z','w']),/inválida/);
 assert.throws(()=>api.browsePlateFolders([{}]),/inválida/);
});
