import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {zipFixture,rar4,rar5} from './archive-fixtures.mjs';
import {inspectZip,extractZipEntries} from '../archive-zip.js';
import {safeArchivePath,archiveFormat} from '../archive-utils.js';
import {createArchiveService,parse7ZipListing} from '../desktop/archives.mjs';
const doc=Buffer.from('synthetic document');
test('ZIP lists safe documents and extracts only selected, CRC checked',async()=>{
 const archive=inspectZip(zipFixture([
  {name:'board/a.bdv',bytes:doc,method:8},{name:'bad.pdf',bytes:doc,corrupt:true},
  {name:'../outside.pdf',bytes:doc},{name:'C:/unsafe.pdf',bytes:doc},{name:'link.bdv',bytes:doc,attrs:0xa0000000},
  {name:'program.exe',bytes:doc},{name:'locked.pdf',bytes:doc,flags:1}]));
 assert.equal(archive.skipped,4);assert.equal(archive.entries.length,3);
 assert.equal(archive.entries[2].disabled,'Protegido por senha');
 assert.deepEqual(Buffer.from((await extractZipEntries(archive,[0]))[0].bytes),doc);
 await assert.rejects(extractZipEntries(archive,[1]),/CRC/);
 await assert.rejects(extractZipEntries(archive,[6]),/indisponível/);
 await assert.rejects(extractZipEntries(archive,[0,0]),/inválida/);
});
test('ZIP rejects ambiguous names, invalid signatures and understated expansion',async()=>{
 assert.throws(()=>inspectZip(zipFixture([{name:'A.pdf',bytes:doc},{name:'a.PDF',bytes:doc}])),/duplicados/);
 assert.throws(()=>inspectZip(doc),/Assinatura/);
 await assert.rejects(extractZipEntries(inspectZip(zipFixture([{name:'a.bdv',bytes:doc,method:8,declaredSize:1}])),[0]),/Expansão/);
 for(const name of ['../../a.pdf','/a.pdf','C:/a.pdf','a/../b.pdf','NUL.pdf','@file.pdf','a?.pdf'])assert.equal(safeArchivePath(name),null);
 assert.equal(safeArchivePath('Sony\\PS5\\EDM-010.pdf'),'Sony/PS5/EDM-010.pdf');
 assert.equal(archiveFormat(rar4([]),'a.rar'),'Rar');
 assert.equal(archiveFormat(rar5([]),'a.rar'),'Rar5');
});
test('Native listing rejects ambiguity and total size, ignores paths and links',()=>{
 const field=(name,extra='',size=17)=>'Path = '+name+'\nSize = '+size+'\nAttributes = A\nEncrypted = -\nCRC = 12345678\n'+extra;
 const result=parse7ZipListing(field('a.bdv','Volume Index = ')+'\n\n'+field('../unsafe.pdf')+'\n\n'+field('b.pdf','Symbolic Link = elsewhere'));
 assert.equal(result.entries.length,1);assert.equal(result.skipped,2);
 assert.throws(()=>parse7ZipListing(field('a.pdf')+'\n'+field('A.PDF')),/duplicados|ambígua/);
 assert.throws(()=>parse7ZipListing(field('a.pdf','',600*1024*1024)),/512 MiB/);
});
test('Official decoder lists and extracts RAR4, RAR5 and compressed 7Z', {skip:!process.env.UPSTATION_TEST_7ZIP},async()=>{
 const executable=process.env.UPSTATION_TEST_7ZIP,dir=await mkdtemp(join(tmpdir(),'upstation-test-archive-'));
 const service=createArchiveService({executable});
 const entries=[{name:'a.bdv',bytes:doc},{name:'b.pdf',bytes:doc},{name:'ignored.exe',bytes:doc}];
 try{
  await writeFile(join(dir,'a.bdv'),doc);await writeFile(join(dir,'b.pdf'),doc);await writeFile(join(dir,'ignored.exe'),doc);
  execFileSync(executable,['a','-t7z','-mx=5','archive.7z','a.bdv','b.pdf','ignored.exe'],{cwd:dir,stdio:'ignore'});
  for(const [name,bytes] of [['fixture.rar',rar4(entries)],['fixture.rar',rar5(entries)],['archive.7z',await readFile(join(dir,'archive.7z'))]]){
   const result=await service.inspect(bytes,name);
   assert.equal(result.entries.length,2);assert.equal(result.skipped,1);
   const selected=result.entries.find(e=>e.name==='a.bdv');
   assert.deepEqual(Buffer.from((await service.read(result.id,selected.id)).bytes),doc);
   await assert.rejects(service.read(result.id,selected.id),/Seleção inválida/);
   await service.close(result.id);
   await assert.rejects(service.read(result.id,selected.id),/encerrada/);
  }
  await assert.rejects(service.inspect(rar5(entries).subarray(0,15),'bad.rar'),/recusou|inválid/);
 }finally{await service.close(null);await rm(dir,{recursive:true,force:true});}
});
