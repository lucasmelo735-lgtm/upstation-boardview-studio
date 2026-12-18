import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,unlink,rm,realpath,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openLibrary} from '../desktop/library.mjs';
import {syntheticBoard} from './fixtures.mjs';

test('cancelled indexing keeps completed documents, never removes unseen rows, resumes after restart',async t=>{
 const dir=await realpath(await mkdtemp(join(tmpdir(),'upstation-resume-')));
 const source=join(dir,'documents'),db=join(dir,'catalog.sqlite');await mkdir(source);
 const old=join(source,'old.bdv');await writeFile(old,syntheticBoard);
 let sources=[],api,loaded=0,destroyed=0,release,secondStarted;
 const entered=new Promise(r=>{secondStarted=r;}),gate=new Promise(r=>{release=r;});
 let blocking=true;
 const options={getSources:()=>structuredClone(sources),saveSources:r=>{sources=r;},loadPdf:async()=>{
  const n=++loaded;
  return {numPages:2,getPage:async page=>({getTextContent:async()=>{if(blocking&&n===2&&page===1){secondStarted();await gate;}return {items:[{str:'Synthetic text'}]};},cleanup(){}}),destroy:async()=>{destroyed++;}};
 }};
 t.after(async()=>{release();api?.close();await rm(dir,{recursive:true,force:true});});
 api=openLibrary(db,options);await api.addSources([source],'personal');await api.scan();
 assert.equal(api.search('old.bdv').length,1);await unlink(old);
 for(const name of ['a.pdf','b.pdf'])await writeFile(join(source,name),name);
 const pending=api.scan();await entered;
 assert.equal(api.scanStatus().phase,'indexing');assert.equal(api.scanStatus().processed,1);
 assert.equal(api.pauseScan(true),true);
 assert.equal(api.cancelScan(),true);assert.equal(api.scanStatus().cancelling,true);release();
 const cancelled=await pending;
 assert.equal(cancelled.cancelled,true);assert.equal(cancelled.processed,1);assert.equal(destroyed,2);
 assert.equal(api.search('old.bdv').length,1);assert.equal(api.search('Synthetic text').length,2);
 assert.equal(api.scanStatus().phase,'idle');
 api.close();api=null;blocking=false;api=openLibrary(db,options);
 const report=await api.scan();
 assert.equal(report.reused,2);assert.equal(report.hashed,0);assert.equal(report.removed,1);
 assert.equal(loaded,3);assert.equal(api.search('old.bdv').length,0);assert.equal(api.search('Synthetic text').length,4);
 for(const name of ['a.pdf','b.pdf'])assert.equal(await readFile(join(source,name),'utf8'),name);
});
