import test from 'node:test';
import assert from 'node:assert/strict';
import {readPreferences,savePreference,preferenceKeys,verifiedPdfState} from '../workspace-preferences.js';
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
