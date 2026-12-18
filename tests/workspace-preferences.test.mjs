import test from 'node:test';
import assert from 'node:assert/strict';
import {readPreferences,savePreference,preferenceKeys,verifiedPdfState,verifiedWorkspaceLayout,verifiedActiveEquipment,validWorkspacePreferences,readActiveEquipment,writeActiveEquipment} from '../workspace-preferences.js';
test('favorites and recent equipment persist independently and filter by recency',()=>{
 const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 savePreference(storage,'one',{favorite:true,opened:30,board:'a'.repeat(64)});
 savePreference(storage,'two',{opened:40});
 savePreference(storage,'one',{pdf:'b'.repeat(64)});
 assert.equal(readPreferences(storage).get('one').favorite,true);
 assert.deepEqual(preferenceKeys(storage,'recent'),['two','one']);
 assert.deepEqual(preferenceKeys(storage,'favorites'),['one']);
 assert.equal(preferenceKeys(storage,'all'),null);
});
test('restore PDF view only for its exact hash and limit malformed saved values',()=>{
 const hash='a'.repeat(64);
 const state={hash,page:5,scale:1.5,rotation:90,fit:'page-width',scroll:{top:120,left:40},query:'R1',whole:true,caseSensitive:false};
 assert.deepEqual(verifiedPdfState(state,hash),state);
 assert.equal(verifiedPdfState(state,'b'.repeat(64)),null);
 assert.deepEqual(verifiedPdfState({...state,page:-9,scale:99,rotation:45,fit:'invalid',scroll:{top:-5,left:Infinity}},hash),{...state,page:1,scale:10,rotation:0,fit:'',scroll:{top:0,left:0}});
});

test('workspace layout and active context are bound to exact document hashes',()=>{
 const board='a'.repeat(64),pdf='b'.repeat(64),layout={board,pdf,mode:'board',split:66,panels:false};
 assert.deepEqual(verifiedWorkspaceLayout(layout,board,pdf),layout);
 assert.equal(verifiedWorkspaceLayout(layout,board,'c'.repeat(64)),null);
 assert.deepEqual(verifiedWorkspaceLayout({...layout,mode:'invalid',split:500},board,pdf),{...layout,mode:'both',split:80});
 const pointer={key:'equipment',board,pdf,contextBoard:board};
 assert.deepEqual(verifiedActiveEquipment(pointer),pointer);
 assert.equal(verifiedActiveEquipment({...pointer,contextBoard:pdf}),null);
 assert.equal(verifiedActiveEquipment({...pointer,board:[board]}),null);
 const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 writeActiveEquipment(storage,pointer);assert.deepEqual(readActiveEquipment(storage),pointer);
 writeActiveEquipment(storage,null);assert.equal(readActiveEquipment(storage),null);
 assert.equal(validWorkspacePreferences([['equipment',{board,pdf,layout,favorite:true,opened:30}]]),true);
 assert.equal(validWorkspacePreferences([['equipment',{board,pdf,layout:{...layout,pdf:board}}]]),false);
 assert.equal(validWorkspacePreferences([['equipment',{}],['equipment',{}]]),false);
});

test('legacy workspace preferences migrate only for the explicitly resolved folder and exact hashes',async()=>{
 const {migrateWorkspacePreference}=await import('../workspace-preferences.js');
 const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},hash='a'.repeat(64);
 savePreference(storage,'legacy',{favorite:true,opened:9,board:hash});
 assert.equal(migrateWorkspacePreference(storage,'legacy','folder',[]),false);
 assert.ok(readPreferences(storage).has('legacy'));
 assert.equal(migrateWorkspacePreference(storage,'legacy','folder',[{kind:'boardview',sha256:hash}]),true);
 assert.equal(readPreferences(storage).get('folder').favorite,true);
 assert.deepEqual(preferenceKeys(storage,'favorites'),['folder']);
});

test('explicit complete-folder migration copies exact view preferences and pointer without overwriting history',async()=>{
 const {migrateFolderPreferences}=await import('../workspace-preferences.js');
 const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const board='a'.repeat(64),pdf='b'.repeat(64),layout={board,pdf,mode:'both',split:66,panels:false},source='old-folder',key='new-folder';
 savePreference(storage,source,{board,pdf,layout,favorite:true,opened:30});writeActiveEquipment(storage,{key:source,board,pdf,contextBoard:board});
 const migration={key,sources:[source],documents:[{kind:'boardview',sha256:board},{kind:'schematic',sha256:pdf}]};
 assert.equal(migrateFolderPreferences(storage,{...migration,documents:migration.documents.slice(0,1)}),null);
 savePreference(storage,'ambiguous',{favorite:true});assert.equal(migrateFolderPreferences(storage,{...migration,sources:[source,'ambiguous']}),null);
 assert.deepEqual(migrateFolderPreferences(storage,migration),{source,key});
 assert.deepEqual(readPreferences(storage).get(key),readPreferences(storage).get(source));
 assert.equal(readActiveEquipment(storage).key,key);
 savePreference(storage,key,{favorite:false});assert.equal(migrateFolderPreferences(storage,migration),null);assert.equal(readPreferences(storage).get(key).favorite,false);
});
