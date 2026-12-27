import {matchesDisplayBranch,displayFolders,matchesDisplayQuery} from '../library-navigation.js';
import {quarantineDuplicate,restoreDuplicate,listQuarantine} from '../library/quarantine.mjs';
import {auditCollection} from '../library/acervo.mjs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';
import { readFile, realpath, stat, writeFile, mkdir, rename, readdir, open, rm } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, sep } from 'node:path';
import { mergeArchiveOrigins } from '../library/archive-provenance.mjs';
import { scanLibrary, documentKind } from '../library/catalog.mjs';
import { copyPlannedFile, planOrganization } from '../library/organize.mjs';
import { indexDocument } from '../library/index-content.mjs';
import { reconcileDuplicates,hashFile } from '../library/duplicates.mjs';
import { planBatchImport } from '../library/organize.mjs';
import { inspectBatch, executeBatch, validateDestinationManifest } from './batch-import.mjs';
import { readEquipment, readEquipmentMetadata, matchesDocument, sameEquipmentIdentity, writeCompatibleModels, readTechnicalRecords } from '../library/workspace.mjs';
import { parseBoard } from '../formats.js';
import { loadLinks,saveLinks,uuid } from '../library/virtual-equipment.mjs';
import { planTechnicalCopies } from '../library/organize-records.mjs';
import { mirrorTypes,mirrorPath,readMirror,readMirrorReceipts,planMirrorMigration } from '../library/mirror-migration.mjs';
import { samePlate,isPhysicalLayout,compatibleRevisions } from '../library/plate-identity.mjs';
import { loadExclusions,saveExclusions,isExcluded } from '../library/catalog-exclusions.mjs';
import { inspectZip,publicZipEntries,extractZipEntries } from '../archive-zip.js';
import { archiveLimit,nativeArchiveLimit,catalogArchiveLimit,validateArchiveSelection,archiveOutputLimit } from '../archive-utils.js';
import { createArchiveService } from './archives.mjs';
import { bulkReviewProposal } from '../library/bulk-review.mjs';
import { identityHints,summarizeIdentityHints } from './import-identity.mjs';
import { createStageAllocator } from '../library/staging.mjs';
import { openOrganizationQueue,sameApprovedDestinations,verifiedReuseOfApprovedPlan } from '../library/organization-queue.mjs';
import { schematicEvidence } from '../schematic-evidence.js';
import { enrichCandidate,projectCandidateGroups,documentFilter,matchCandidateGroup } from '../library/candidate-catalog.mjs';
import { catalogEquipmentKey,normalizeBoardQuery } from '../library/equipment-search.mjs';

const documentKinds = new Set(['schematic', 'boardview']);
export const maxDocumentBytes = 100 * 1024 * 1024;
const maxPdfReadBytes = 256 * 1024 * 1024;
const contains = (root, file) => {
  const rel = relative(root, file);
  return rel !== '' && !isAbsolute(rel) && !/^\.\.(?:[\\/]|$)/.test(rel);
};

function classify(entry) {
  const filename=entry.name.replace(/_/g,' ');
  const filenameCodes=identityHints({name:filename}).codes;
  const parentCodes=identityHints({name:dirname(entry.path).split(/[\\/]/).at(-1)}).codes;
  const codes=[...new Set([...filenameCodes,...parentCodes].map(c=>c.code))];
  const boardCode=codes.length===1?codes[0].replace(/^EDM(\d{3})$/,'EDM-$1'):undefined;
  const revision = filename.match(/\brev(?:ision)?[ ._-]*([A-Z0-9]+(?:\.\d+)*)/i)?.[1];
  const model = filename.match(/\b(?:PS[2345](?:[ _-](?:SLIM|FAT|PRO))?|Xbox[ _-](?:360|One|Series)(?:[ _-][SX])?|Switch(?:[ _-](?:OLED|Lite))?)\b/i)?.[0];
  return { ...entry, candidate:undefined, consolidatedSources:undefined,archiveOrigins:undefined,equipmentKey:undefined,layout:undefined,family:undefined,observations:undefined,category:undefined,manufacturer: undefined, boardCode, revision, model, identityStatus: 'unconfirmed' };
}

async function enrichIdentity(entry,cache){
  if(!documentKinds.has(entry.kind))return entry;
  try{
    const folder=dirname(entry.path);
    let metadata;
    // One manifest read per folder during a scan; errors are still handled as unconfirmed.
    if(cache){if(!cache.has(folder)){if(cache.size>=512)cache.delete(cache.keys().next().value);cache.set(folder,readEquipmentMetadata(folder).catch(()=>null));}metadata=await cache.get(folder);}
    else metadata=await readEquipmentMetadata(folder);
    const document=matchesDocument(metadata,entry);
    if(document){
      const {layout,family,category,boardCode,revision,manufacturer,model,observations}=metadata.identity;
      const confirmed={...entry,consolidatedSources:isPhysicalLayout(layout)?document.sources||[]:undefined,archiveOrigins:document.archiveOrigins,layout,family,category,boardCode,revision:isPhysicalLayout(layout)?document.revision||'':revision,manufacturer,model,observations,identityStatus:'confirmed'};
      return {...confirmed,equipmentKey:catalogEquipmentKey(confirmed,dirname(entry.path))};
    }
  }catch{}
  return entry;
}

export function openLibrary(database, { loadPdf, getSources, saveSources, getEvidenceRoot=()=>null, archiveExecutable=null }) {
  const db = new DatabaseSync(database);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY, path TEXT UNIQUE, data TEXT NOT NULL, indexed INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS content (
      document TEXT REFERENCES documents(id) ON DELETE CASCADE,
      kind TEXT, page INTEGER, text TEXT
    );
    CREATE INDEX IF NOT EXISTS content_document ON content(document);
  `);
  db.exec("CREATE TABLE IF NOT EXISTS audit_hashes(path TEXT, kind TEXT, stamp TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(path,kind))");
  const hashGet=db.prepare("SELECT hash FROM audit_hashes WHERE path=? AND kind=? AND stamp=?");
  const hashPut=db.prepare("INSERT INTO audit_hashes VALUES(?,?,?,?) ON CONFLICT(path,kind) DO UPDATE SET stamp=excluded.stamp,hash=excluded.hash");
  const auditCache={get:(path,kind,stamp)=>hashGet.get(path,kind,stamp)?.hash,put:(path,kind,stamp,hash)=>hashPut.run(path,kind,stamp,hash)};
  const listSources = () => getSources();
  // A verified inventory hash is cached separately from the published catalogue;
  // cancelled scans never reconcile removals. Resume can reuse even hashes computed
  // before the indexing phase or an application restart.
  const discardScanHash=db.prepare("DELETE FROM audit_hashes WHERE path=? AND kind='catalog-sha256'");
  const scanHashCache={get:(path,stamp)=>hashGet.get(path,'catalog-sha256',stamp)?.hash,put:(path,stamp,hash)=>hashPut.run(path,'catalog-sha256',stamp,hash)};
  let scanPaused=false,scanController=null,scanProgress={phase:'idle',processed:0,total:0};
  async function scanCheckpoint(signal){signal?.throwIfAborted();while(scanPaused){await new Promise(resolve=>setTimeout(resolve,100));signal?.throwIfAborted();}}
  let scanTask,auditTask,mutationTask,auditPaused=false,auditProgress={phase:'idle',processed:0};
  const all = db.prepare("SELECT * FROM documents WHERE json_extract(data,'$.source') IN (SELECT value FROM json_each(?))");
  const folderRows = db.prepare('SELECT * FROM documents WHERE path >= ? AND path < ?');
  const inFolder=folder=>folderRows.all(folder+sep,folder+String.fromCharCode(sep.charCodeAt(0)+1)).filter(row=>dirname(row.path)===folder);

  // Local provenance projection. Original paths are never changed, and an exact
  // source path/hash/kind is required before suppressing redundant review entries.
  db.exec(`CREATE TABLE IF NOT EXISTS consolidated_sources(
    target TEXT REFERENCES documents(id) ON DELETE CASCADE, source_path TEXT NOT NULL,
    sha256 TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(target,source_path));
    CREATE INDEX IF NOT EXISTS consolidated_source_lookup ON consolidated_sources(source_path,sha256,kind);
    CREATE INDEX IF NOT EXISTS documents_source_kind ON documents(json_extract(data,'$.source'),json_extract(data,'$.kind'));
    CREATE INDEX IF NOT EXISTS documents_equipment_key ON documents(json_extract(data,'$.equipmentKey'));
    CREATE TRIGGER IF NOT EXISTS consolidated_insert AFTER INSERT ON documents BEGIN
      INSERT OR IGNORE INTO consolidated_sources SELECT new.id,j.value,json_extract(new.data,'$.sha256'),json_extract(new.data,'$.kind')
        FROM json_each(new.data,'$.consolidatedSources') j WHERE j.type='text';
    END;
    CREATE TRIGGER IF NOT EXISTS consolidated_update AFTER UPDATE OF data ON documents BEGIN
      DELETE FROM consolidated_sources WHERE target=new.id;
      INSERT OR IGNORE INTO consolidated_sources SELECT new.id,j.value,json_extract(new.data,'$.sha256'),json_extract(new.data,'$.kind')
        FROM json_each(new.data,'$.consolidatedSources') j WHERE j.type='text';
    END;`);
  const get = db.prepare('SELECT * FROM documents WHERE id = ?');
  let candidateProjectionVersion=0;
  const upsertStatement = db.prepare('INSERT INTO documents VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, indexed=excluded.indexed');
  const removeStatement = db.prepare('DELETE FROM documents WHERE id = ?');
  const upsert={run:(...args)=>{candidateProjectionVersion++;return upsertStatement.run(...args);}};
  const remove={run:(...args)=>{candidateProjectionVersion++;return removeStatement.run(...args);}};

  const clearContent = db.prepare('DELETE FROM content WHERE document = ?');
  const insertContent = db.prepare('INSERT INTO content VALUES (?, ?, ?, ?)');

  const earlyPdfText=db.prepare("SELECT substr(text,1,32768) AS text FROM content WHERE document=? AND kind='pdf-text' AND page BETWEEN 1 AND 6 ORDER BY page LIMIT 6");
  const pdfSample=id=>earlyPdfText.all(id).map(r=>r.text).join(' ');
  async function addSources(paths, type) {
    if (!['personal', 'course', 'incoming'].includes(type)) throw Error('Tipo de fonte inválido');
    const normalized = await Promise.all(paths.map(path => realpath(path)));
    const roots = listSources();
    for (const path of normalized) {
      if (!roots.some(root => relative(root.path, path) === '')) roots.push({ id: randomUUID(), path, type });
    }
    await saveSources(roots);
    return roots;
  }

  // Archive inventory is separate from confirmed technical documents. No
  // decompression, copying or hashing of multi-TB archives during the catalog scan.
  db.exec(`CREATE TABLE IF NOT EXISTS archive_inventory(id TEXT UNIQUE NOT NULL,path TEXT PRIMARY KEY,source TEXT NOT NULL,data TEXT NOT NULL,scan_token TEXT NOT NULL,available INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS archive_source ON archive_inventory(source,available,path);`);
  const archiveUpsert=db.prepare("INSERT INTO archive_inventory VALUES(?,?,?,?,?,1) ON CONFLICT(path) DO UPDATE SET source=excluded.source,data=excluded.data,scan_token=excluded.scan_token,available=1");
  const archiveGet=db.prepare('SELECT * FROM archive_inventory WHERE id=?');
  const makeStage=createStageAllocator(database+'.staging');
  const archiveService=createArchiveService({executable:archiveExecutable,makeStage});
  const organizationQueue=openOrganizationQueue(database+'.organization.sqlite');
  let organizationController=null,analysisController=null;
  db.exec('CREATE TABLE IF NOT EXISTS archive_analysis(id TEXT PRIMARY KEY, stamp TEXT NOT NULL, result TEXT NOT NULL)');
  const analysisGet=db.prepare('SELECT result FROM archive_analysis WHERE id=? AND stamp=?');
  const analysisPut=db.prepare('INSERT INTO archive_analysis VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET stamp=excluded.stamp,result=excluded.result');
  const archiveStamp=entry=>JSON.stringify(['size','mtimeMs','ctimeMs','dev','ino'].map(k=>entry[k]));
  function destinationRoot(root){
    if(typeof root!=='string'||!listSources().some(s=>s.type==='personal'&&s.path===root))throw Error('Destino fora da biblioteca ativa');
    if(listSources().some(s=>s.type!=='personal'&&(s.path===root||contains(s.path,root)||contains(root,s.path))))throw Error('Destino sobrepõe uma fonte protegida');
    return root;
  }
  async function recoveredPlan(job){
    const plan=job.plan;let metadata;try{metadata=await readEquipmentMetadata(plan.folder);}catch(e){if(e.code==='ENOENT')return false;throw e;}
    if(!metadata||!sameEquipmentIdentity(metadata.identity,plan.identity)||plan.mirrorReceipts?.length)return false;
    for(const item of [...plan.proposed,...plan.existingDuplicates.map(d=>({...d,destination:d.existing}))]){
      const path=item.destination,doc=metadata.docs.get(path.split(/[\\/]/).pop().toLowerCase());
      if(!doc||doc.sha256!==item.sha256||doc.kind!==item.kind||!compatibleRevisions(doc.revision,item.revision))return false;
      if(job.kind==='archive'){
        if((item.archiveOrigins||[]).some(origin=>!(doc.archiveOrigins||[]).some(v=>JSON.stringify(v)===JSON.stringify(origin))))return false;
      }else if((item.sources||[item.source]).some(source=>!(doc.sources||[doc.source]).includes(source)))return false;
      try{if(relative(path,await realpath(path))!==''||await hashFile(path)!==item.sha256)return false;}catch{return false;}
    }
    for(const item of plan.technicalCopies||[])try{if(relative(item.destination,await realpath(item.destination))!==''||await hashFile(item.destination)!==item.sha256)return false;}catch{return false;}
    return true;
  }
  async function rebuild(force=false,signal) {
    scanProgress={phase:'inventory',processed:0,total:0};
    const activeIds=new Set(listSources().map(root=>root.id));
    const old = new Map(all.all(JSON.stringify([...activeIds])).map(row => [row.path, row]));
    const previous = [...old.values()].map(row => JSON.parse(row.data)).filter(entry=>activeIds.has(entry.source)&&documentKinds.has(entry.kind));
    const archiveScan=randomUUID();
    const report = await scanLibrary(listSources(), previous,{force,documentOnly:true,signal,hashCache:scanHashCache,onArchive:entry=>archiveUpsert.run(randomUUID(),entry.path,entry.source,JSON.stringify(entry),archiveScan),checkpoint:async()=>{await scanCheckpoint(signal);if(++scanProgress.processed%128===0)await new Promise(resolve=>setImmediate(resolve));}});
    const counts = { reused:report.reused, hashed:report.hashed, added: 0, modified: 0, removed: report.removed.length, unavailable: report.unavailable.length, duplicates: report.duplicates.length, errors: report.errors.length, indexErrors: 0 };
    scanProgress={phase:'indexing',processed:0,total:report.files.length};
    // Commit each completed document independently so an interrupted scan can reuse it.
    const metadataCache=new Map(),candidateCache=new Map();
    for (const file of report.files) {
      await scanCheckpoint(signal);
      if(!documentKinds.has(file.kind))continue;
      let entry = await enrichIdentity(classify(file),metadataCache);
      delete entry.indexError;
      const prior = old.get(file.path);
      const id = prior?.id ?? randomUUID();
      let indexed = file.change === 'unchanged' && prior?.indexed ? 1 : 0;
      let records;
      if (!indexed && documentKinds.has(file.kind)) {
        try {
          if (file.size > maxDocumentBytes) throw Error('Indexação de conteúdo limitada a 100 MB; abertura do PDF até 256 MB');
          records = await indexDocument(file, { parseBoard, loadPdf,signal,checkpoint:()=>scanCheckpoint(signal) });
          indexed = 1;
        } catch (error) {
          signal?.throwIfAborted();
          entry.indexError = error.message;
          counts.indexErrors++;
        }
      }
      entry=await enrichCandidate(entry,candidateCache);
      if(indexed&&entry.kind==='schematic'&&entry.identityStatus!=='confirmed'&&!entry.candidate&&!entry.boardCode){
        const sample=records?records.filter(r=>r.kind==='pdf-text'&&r.page<=6).map(r=>r.text.slice(0,32768)).join(' '):pdfSample(id);
        const codes=identityHints({text:sample}).codes;
        if(codes.length===1)entry.boardCode=codes[0].code; // unconfirmed search hint only
      }
      await scanCheckpoint(signal);
      if (file.change !== 'unchanged') counts[file.change]++;
      db.exec('BEGIN IMMEDIATE');
      try {
        upsert.run(id, entry.path, JSON.stringify(entry), indexed);
        discardScanHash.run(entry.path);
        if (records || !indexed) clearContent.run(id);
        for (const record of records ?? []) insertContent.run(id, record.kind, record.page ?? null, record.text);
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
      scanProgress.processed++;
      await new Promise(resolve=>setImmediate(resolve));
    }
    await scanCheckpoint(signal);
    db.exec('BEGIN IMMEDIATE');
    try {
      if(!report.errors.length)db.prepare('UPDATE archive_inventory SET available=0 WHERE source IN (SELECT value FROM json_each(?)) AND scan_token<>?').run(JSON.stringify([...activeIds]),archiveScan);
      for (const row of old.values())if(!documentKinds.has(JSON.parse(row.data).kind))remove.run(row.id);
      for (const file of report.removed) {const row=old.get(file.path);if(row)remove.run(row.id);discardScanHash.run(file.path);}
      for (const file of report.unavailable) {
        const row = old.get(file.path);
        if(!row)continue;
        upsert.run(row.id, row.path, JSON.stringify({...JSON.parse(row.data),...file}), row.indexed);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return { ...counts, duplicateGroups: report.duplicates, changes: [...report.files.filter(file => file.change !== 'unchanged'), ...report.removed, ...report.unavailable].slice(0, 300) };
  }

  async function registerImported(plan){
    const warnings=[];
    const items=[...plan.proposed,...plan.existingDuplicates.map(x=>({...x,destination:x.existing}))];
    const roots=listSources();
    const lookup=db.prepare('SELECT * FROM documents WHERE path=?');
    for(const item of items){
      try{
        const path=item.destination,canonical=await realpath(path);
        if(relative(path,canonical)!=='')throw Error('Destino redirecionado');
        const source=roots.filter(s=>s.type==='personal'&&contains(s.path,path)).sort((a,b)=>b.path.length-a.path.length)[0];
        if(!source)throw Error('Destino fora do catálogo');
        const info=await stat(path);
        if(!info.isFile()||await hashFile(path)!==item.sha256)throw Error('Arquivo alterado');
        const prior=lookup.get(path),id=prior?.id??randomUUID();
        const entry=await enrichIdentity(classify({path,source:source.id,name:path.split(/[\\/]/).pop(),kind:item.kind,size:info.size,mtimeMs:info.mtimeMs,ctimeMs:info.ctimeMs,dev:info.dev,ino:info.ino,sha256:item.sha256,change:prior?'unchanged':'added'}));
        let indexed=prior?.indexed&&JSON.parse(prior.data).sha256===item.sha256?1:0,records=[];
        try{if(!indexed){if(info.size>maxDocumentBytes)throw Error('Indexação de conteúdo limitada a 100 MB; abertura do PDF até 256 MB');records=await indexDocument(entry,{parseBoard,loadPdf});indexed=1;}}catch(e){entry.indexError=e.message;warnings.push(entry.name+': '+e.message);}
        db.exec('BEGIN IMMEDIATE');
        try{upsert.run(id,path,JSON.stringify(entry),indexed);if(records.length||!indexed||!prior?.indexed||JSON.parse(prior.data).sha256!==item.sha256){clearContent.run(id);for(const rec of records)insertContent.run(id,rec.kind,rec.page??null,rec.text);}db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }catch(e){warnings.push(item.destination+': '+e.message);}
    }
    for(const row of inFolder(plan.folder)){
      const data=JSON.parse(row.data);
      if(dirname(data.path)!==plan.folder||!documentKinds.has(data.kind))continue;
      upsert.run(row.id,row.path,JSON.stringify(await enrichIdentity(classify(data))),row.indexed);
    }
    return warnings;
  }

  db.exec("CREATE INDEX IF NOT EXISTS documents_sha256 ON documents(json_extract(data, '$.sha256'))");
  const byHash=db.prepare("SELECT id, data FROM documents WHERE json_extract(data, '$.sha256') = ? AND json_extract(data, '$.change') <> 'unavailable'");
  // FTS5 trigram gives literal substring searches for references such as +3VALW
  // and PDF text. It is a derived index only, and can be rebuilt from content.
  let fastSearch;
  const exclusionsPath=join(dirname(database),'catalog-exclusions.json');
  let exclusions;
  try{exclusions=loadExclusions(exclusionsPath);}catch(error){db.close();throw error;}
  db.exec('CREATE TABLE IF NOT EXISTS catalogue_exclusions(id TEXT PRIMARY KEY,scope TEXT NOT NULL,path TEXT NOT NULL,sha256 TEXT); CREATE INDEX IF NOT EXISTS catalogue_exclusions_lookup ON catalogue_exclusions(path,scope,sha256)');
  const exclusionInsert=db.prepare('INSERT INTO catalogue_exclusions VALUES(?,?,?,?)');
  function projectExclusions(){
    candidateProjectionVersion++;
    db.exec('BEGIN IMMEDIATE');
    try{db.exec('DELETE FROM catalogue_exclusions');for(const r of exclusions)exclusionInsert.run(r.id,r.scope,r.path,r.sha256);db.exec('COMMIT');}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  projectExclusions();
  async function replaceExclusions(next){await saveExclusions(exclusionsPath,next);exclusions=next;projectExclusions();}
  const visible=`NOT EXISTS(SELECT 1 FROM catalogue_exclusions e WHERE (e.scope='document' AND e.path=d.path AND e.sha256=json_extract(d.data,'$.sha256')) OR (e.scope='folder' AND e.path IN (substr(d.path,1,length(d.path)-length(json_extract(d.data,'$.name'))-1),substr(d.path,1,length(d.path)-length(json_extract(d.data,'$.name'))))))`;
  const activeFilter="json_extract(d.data, '$.source') IN (SELECT value FROM json_each(?)) AND json_extract(d.data, '$.kind') IN ('schematic','boardview') AND "+visible;
  // The ids are bound once as ?1 for these queries. Never suppress an unavailable
  // original or a layout-3 document, and never use a hash without exact provenance.
  const consolidated=`(coalesce(json_extract(d.data,'$.layout'),0)<3 AND json_extract(d.data,'$.change')<>'unavailable' AND EXISTS (
    SELECT 1 FROM consolidated_sources c JOIN documents target ON target.id=c.target
    WHERE c.source_path=d.path AND c.sha256=json_extract(d.data,'$.sha256') AND c.kind=json_extract(d.data,'$.kind')
      AND target.path<>d.path AND json_extract(target.data,'$.identityStatus')='confirmed'
      AND (coalesce(json_extract(d.data,'$.identityStatus'),'')<>'confirmed' OR (lower(json_extract(d.data,'$.manufacturer'))=lower(json_extract(target.data,'$.manufacturer')) AND replace(replace(replace(lower(json_extract(d.data,'$.boardCode')),'-',''),'_',''),' ','')=replace(replace(replace(lower(json_extract(target.data,'$.boardCode')),'-',''),'_',''),' ','') AND (coalesce(json_extract(d.data,'$.revision'),'')='' OR coalesce(json_extract(target.data,'$.revision'),'')='' OR lower(json_extract(d.data,'$.revision'))=lower(json_extract(target.data,'$.revision')))))
      AND json_extract(target.data,'$.layout') IN (2,3) AND coalesce(json_extract(d.data,'$.layout'),0)<json_extract(target.data,'$.layout') AND json_extract(target.data,'$.change')<>'unavailable'
      AND json_extract(target.data,'$.source') IN (SELECT value FROM json_each(?1))
  ))`;
  const metadataSearch=db.prepare(`
    SELECT d.id,d.data,NULL AS page,NULL AS match,NULL AS kind FROM documents d
    WHERE ${activeFilter} AND instr(lower(json_extract(d.data,'$.name') || ' ' || d.path || ' ' ||
      coalesce(json_extract(d.data,'$.model'),'') || ' ' || coalesce(json_extract(d.data,'$.manufacturer'),'') || ' ' || coalesce(json_extract(d.data,'$.family'),'') || ' ' || coalesce(json_extract(d.data,'$.observations'),'') || ' ' || coalesce(json_extract(d.data,'$.category'),'') || ' ' ||
      coalesce(json_extract(d.data,'$.boardCode'),'') || ' ' || coalesce(json_extract(d.data,'$.revision'),'') || ' ' ||
      json_extract(d.data,'$.kind')),?)>0 LIMIT ?`);
  const listActive=db.prepare(`SELECT d.id,d.data,NULL AS page,NULL AS match,NULL AS kind FROM documents d WHERE ${activeFilter} LIMIT 200`);
  const contentFields="d.id,d.data,c.page,substr(c.text,max(1,instr(lower(c.text),?)-36),130) AS match,c.kind";
  const slowSearch=db.prepare(`SELECT ${contentFields} FROM content c JOIN documents d ON c.document=d.id
    WHERE ${activeFilter} AND json_extract(d.data,'$.change') <> 'unavailable' AND instr(lower(c.text),?)>0 LIMIT ?`);
  try{
    const exists=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='content_fts'").get();
    db.exec('BEGIN IMMEDIATE');
    try{
      db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS content_fts USING fts5(text,content='content',content_rowid='rowid',tokenize='trigram');
        CREATE TRIGGER IF NOT EXISTS content_fts_ai AFTER INSERT ON content BEGIN
          INSERT INTO content_fts(rowid,text) VALUES(new.rowid,new.text);
        END;
        CREATE TRIGGER IF NOT EXISTS content_fts_ad AFTER DELETE ON content BEGIN
          INSERT INTO content_fts(content_fts,rowid,text) VALUES('delete',old.rowid,old.text);
        END;
        CREATE TRIGGER IF NOT EXISTS content_fts_au AFTER UPDATE ON content BEGIN
          INSERT INTO content_fts(content_fts,rowid,text) VALUES('delete',old.rowid,old.text);
          INSERT INTO content_fts(rowid,text) VALUES(new.rowid,new.text);
        END;`);
      if(!exists)db.exec("INSERT INTO content_fts(content_fts) VALUES('rebuild')");
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
    fastSearch=db.prepare(`SELECT ${contentFields} FROM content_fts JOIN content c ON c.rowid=content_fts.rowid JOIN documents d ON d.id=c.document
      WHERE ${activeFilter} AND json_extract(d.data,'$.change') <> 'unavailable' AND content_fts MATCH ? AND instr(lower(c.text),?)>0 LIMIT ?`);
  }catch(error){console.warn('FTS5 indisponível; busca literal preservada:',error.message);}
  // The JSON is authoritative; SQLite contains only a derived search projection.
  const linksPath=join(dirname(database),'equipment-links.json');
  let links=[],linkError=null;
  try{links=loadLinks(linksPath);}catch(e){linkError='Vínculos preservados, mas indisponíveis: '+e.message;}
  db.exec(`CREATE TABLE IF NOT EXISTS virtual_documents(id TEXT PRIMARY KEY,path TEXT NOT NULL,data TEXT NOT NULL);
    CREATE VIEW IF NOT EXISTS equipment_documents AS
    SELECT id,path,data FROM documents
    UNION ALL SELECT v.id,v.path,json_set(v.data,'$.change',CASE
      WHEN d.id IS NULL OR json_extract(d.data,'$.change')='unavailable'
        OR (json_extract(d.data,'$.identityStatus')='confirmed' AND json_extract(d.data,'$.equipmentKey') IS NOT json_extract(v.data,'$.equipmentKey'))
      THEN 'unavailable' ELSE 'unchanged' END)
    FROM virtual_documents v LEFT JOIN documents d ON d.path=v.path
      AND json_extract(d.data,'$.source')=json_extract(v.data,'$.source')
      AND json_extract(d.data,'$.sha256')=json_extract(v.data,'$.sha256')
      AND json_extract(d.data,'$.kind')=json_extract(v.data,'$.kind');`);
  const putLink=db.prepare('INSERT INTO virtual_documents VALUES(?,?,?)');
  function projectLinks(){
    db.exec('BEGIN IMMEDIATE');
    try{db.exec('DELETE FROM virtual_documents');for(const row of links)putLink.run(row.id,row.path,JSON.stringify(row));db.exec('COMMIT');}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
  projectLinks();
  async function replaceLinks(next){await saveLinks(linksPath,next);links=next;projectLinks();}
  function ensureLinks(){if(linkError)throw Error(linkError);}
  // Group by exact physical folder, including legacy manifests. Identity and
  // hashes alone never authorize a cross-folder workspace.
  const groupKey=`json_array('folder',substr(d.path,1,length(d.path)-length(json_extract(d.data,'$.name'))-1))`;
  const eligible=`${activeFilter} AND json_extract(d.data,'$.identityStatus')='confirmed' AND NOT ${consolidated}`;
  const normalCode=alias=>`replace(replace(replace(lower(coalesce(json_extract(${alias}.data,'$.boardCode'),'')),'-',''),'_',''),' ','')`;
  db.exec(`CREATE INDEX IF NOT EXISTS documents_normal_code ON documents(${normalCode('d').replace('d.data','data')}); CREATE INDEX IF NOT EXISTS virtual_path ON virtual_documents(path);`);
  const searchText=`lower(coalesce(json_extract(d.data,'$.boardCode'),'') || ' ' || coalesce(json_extract(d.data,'$.model'),'') || ' ' || coalesce(json_extract(d.data,'$.manufacturer'),'') || ' ' || coalesce(json_extract(d.data,'$.family'),'') || ' ' || coalesce(json_extract(d.data,'$.observations'),'') || ' ' || coalesce(json_extract(d.data,'$.category'),'') || ' ' || coalesce(json_extract(d.data,'$.revision'),'') || ' ' || coalesce(json_extract(d.data,'$.name'),'') || ' ' || d.path)`;
  const aliases=`CASE lower(coalesce(json_extract(d.data,'$.family'),'')) WHEN 'playstation 5' THEN ' ps5 ' WHEN 'playstation 4' THEN ' ps4 ' WHEN 'playstation 3' THEN ' ps3 ' WHEN 'playstation 2' THEN ' ps2 ' ELSE '' END`;
  const matchGroup=`(?='' OR instr(${searchText} || ${aliases},?)>0 OR (?<>'' AND instr(replace(replace(replace(lower(coalesce(json_extract(d.data,'$.boardCode'),'')),'-',''),'_',''),' ',''),?)>0))`;
  const hierarchyFields=['category','manufacturer','family'];
  const hierarchyExpr=hierarchyFields.map(k=>`coalesce(json_extract(d.data,'$.${k}'),'')`);
  // Exact fields and a compound expression index keep filtering in SQLite.
  // A hierarchy branch is a view, not new evidence of association.
  db.exec(`CREATE INDEX IF NOT EXISTS documents_hierarchy ON documents(json_extract(data,'$.identityStatus'),${hierarchyExpr.map(v=>v.replace('d.data','data')).join(',')})`);
  const branchClause=depth=>hierarchyExpr.slice(0,depth).map(field=>' AND '+field+'=?').join('');
  function validBranch(branch){
    if(!Array.isArray(branch)||branch.length>3||branch.some(v=>typeof v!=='string'||v.length>500))throw Error('Pasta de navegação inválida');
    return branch;
  }
  const hierarchyEligible=eligible+" AND coalesce(json_extract(d.data,'$.layout'),0)=3 AND json_extract(d.data,'$.change')<>'unavailable'";
  const browseQueries=hierarchyExpr.map((field,depth)=>{
    const sql=`SELECT ${field} AS name,count(DISTINCT ${groupKey}) AS count FROM documents d WHERE ${hierarchyEligible} AND ${matchGroup}${branchClause(depth)} GROUP BY name`;
    return {page:db.prepare(sql+' ORDER BY name COLLATE NOCASE,name LIMIT 50 OFFSET ?'),count:db.prepare('SELECT count(*) AS n FROM ('+sql+')')};
  });
  const groupQueries=Array.from({length:4},(_,depth)=>{
    const predicate=`${depth?hierarchyEligible:eligible} AND ${matchGroup} AND (? IS NULL OR ${groupKey} IN (SELECT value FROM json_each(?)))${branchClause(depth)}`;
    return {
      page:db.prepare(`SELECT * FROM (SELECT ${groupKey} AS key,min(json_extract(d.data,'$.boardCode')) AS code FROM documents d WHERE ${predicate} GROUP BY key) g ORDER BY coalesce((SELECT cast(j.key AS INTEGER) FROM json_each(?) j WHERE j.value=g.key),0),code COLLATE NOCASE,key LIMIT ? OFFSET ?`),
      count:db.prepare(`SELECT count(*) AS n FROM (SELECT ${groupKey} AS key FROM documents d WHERE ${predicate} GROUP BY key)`)
    };
  });
  const groupDocs=db.prepare(`SELECT d.id,d.data FROM documents d WHERE ${eligible} AND ${groupKey}=? ORDER BY d.path`);
  const eligibleByHash=db.prepare(`SELECT d.id,d.data FROM documents d WHERE ${eligible} AND json_extract(d.data,'$.sha256')=? AND json_extract(d.data,'$.change')<>'unavailable'`);
  const legacyFolders=db.prepare(`SELECT DISTINCT ${groupKey} AS key FROM documents d WHERE ${eligible} AND json_extract(d.data,'$.equipmentKey')=? LIMIT 2`);
  function resolveLegacyKey(ids,key){
    const matches=legacyFolders.all(ids,key);return matches.length===1?matches[0].key:null;
  }
  const candidateRows=db.prepare(`SELECT d.id,d.data FROM documents d WHERE (${activeFilter}) AND ((json_extract(d.data,'$.candidate') IS NOT NULL) OR (json_extract(d.data,'$.identityStatus')='confirmed' AND NOT ${consolidated})) ORDER BY d.path`);
  const hasCandidateRows=db.prepare(`SELECT 1 FROM documents d WHERE ${activeFilter} AND json_extract(d.data,'$.candidate') IS NOT NULL LIMIT 1`);
  let projectionCache=null;
  function combinedGroups(ids,query,branch,keys=null,filter='all',facets={},graphical=false){
    if(!projectionCache||projectionCache.ids!==ids||projectionCache.version!==candidateProjectionVersion){
      const groups=projectCandidateGroups(candidateRows.all(ids).map(row=>({...JSON.parse(row.data),id:row.id})));
      for(const g of groups){const old=g.documents.find(d=>d.identityStatus==='confirmed')?.equipmentKey;if(old&&old!==g.key&&resolveLegacyKey(ids,old)===g.key)g.legacyKey=old;}
      projectionCache={ids,version:candidateProjectionVersion,groups};
    }
    const groups=projectionCache.groups;
    const selected=groups.filter(g=>(matchCandidateGroup(g,query,branch,facets)||graphical&&matchCandidateGroup(g,'',branch,facets)&&matchesDisplayQuery(g,query))&&documentFilter(g,filter)&&(keys===null||keys.includes(g.key)||g.legacyKey&&keys.includes(g.legacyKey)||g.legacyKeys?.some(k=>keys.includes(k))));
    selected.sort((a,b)=>(keys?Math.max(0,keys.indexOf(a.key))-Math.max(0,keys.indexOf(b.key)):0)||String(a.boardCode).localeCompare(String(b.boardCode))||a.key.localeCompare(b.key));
    return selected;
  }
  async function catalogEntry(id) {
    const row = get.get(id);
    if (!row) throw Error('Documento fora do catálogo');
    const entry = JSON.parse(row.data);
    if(isExcluded(exclusions,entry.path,entry.sha256))throw Error('Documento removido do catálogo');
    if (entry.change === 'unavailable') throw Error('Documento indisponível para leitura');
    const source = listSources().find(root => root.id === entry.source);
    const canonical = await realpath(row.path);
    if (!source || !contains(source.path, canonical) || relative(row.path, canonical) !== '') throw Error('Origem do documento alterada');
    return entry;
  }
  async function readDocument(id, page) {
    const entry = await catalogEntry(id);
    if (!documentKinds.has(entry.kind)) throw Error('Formato não abre no visualizador');
    const canonical = entry.path;
    const info = await stat(canonical);
    const limit=entry.kind==='schematic'?maxPdfReadBytes:maxDocumentBytes;
    if (!info.isFile() || info.size > limit) throw Error('Documento inválido ou acima de '+(limit/1024/1024)+' MB');
    const bytes = await readFile(canonical);
    if (bytes.length > limit || createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw Error('Arquivo alterado. Atualize o catálogo.');
    return { bytes: Uint8Array.from(bytes), name: entry.name, kind: entry.kind, page,sha256:entry.sha256 };
  }
  function beginScan(force=false){
    if(scanTask)return scanTask;
    const controller=new AbortController();scanController=controller;
    scanTask=rebuild(force,controller.signal).catch(error=>{
      if(controller.signal.aborted)return {cancelled:true,...scanProgress};
      throw error;
    }).finally(()=>{scanTask=null;scanController=null;scanPaused=false;scanProgress={phase:'idle',processed:0,total:0};});
    return scanTask;
  }
  const monitor=setInterval(()=>{
    if(scanTask||auditTask||mutationTask||!listSources().length)return;
    void beginScan().catch(error=>console.error('Catalog monitor:',error.message));
  },1800000);
  monitor.unref();
  return {
    listSources, addSources, readDocument,
    async readSchematicEvidence(id,hash){
      const entry=await catalogEntry(id);
      if(entry.kind!=='schematic'||entry.sha256!==hash||await hashFile(entry.path)!==hash)throw Error('Esquema alterado; atualize o catálogo');
      const folder=entry.candidate?.folder||dirname(entry.path),result=[];
      const source=listSources().find(r=>r.id===entry.source);
      if(!source||!(folder===source.path||contains(source.path,folder))||relative(folder,await realpath(folder))!=='')return result;
      const folders=[folder],root=getEvidenceRoot(),code=normalizeBoardQuery(entry.candidate?.code||entry.boardCode).toUpperCase();
      // The technician explicitly selects the triage root. No path is resolved
      // from the untrusted sidecar; only a bounded alphanumeric code.
      if(root&&/^[A-Z0-9]{1,100}$/.test(code))try{if(relative(root,await realpath(root))===''){
        for(const path of [join(root,'Por_Codigo',code),join(root,code)])try{if(relative(path,await realpath(path))===''&&contains(root,path))folders.push(path);}catch{}
      }}catch{}
      for(const dir of folders)for(const name of ['Referencias_Tecnicas.json','Referencias_Esquema.json'])try{
        const path=join(dir,name);if(relative(path,await realpath(path))!==''||(await stat(path)).size>8*1024*1024)continue;
        result.push(...schematicEvidence(JSON.parse(await readFile(path,'utf8')),hash));
      }catch(e){if(e.code!=='ENOENT')console.warn('Ficha técnica de esquema:',e.message);}
      return [...new Map(result.map(x=>[JSON.stringify(x),x])).values()];
    },
    listExclusions(){return exclusions.filter(r=>listSources().some(root=>contains(root.path,r.path)||root.path===r.path));},
    async excludeCatalog(id,sha256,scope){
      if(scanTask||auditTask||mutationTask)throw Error('Aguarde a operação de biblioteca em andamento');
      if(!uuid.test(id)||!/^[a-f0-9]{64}$/.test(sha256)||!['document','folder'].includes(scope))throw Error('Seleção inválida');
      const entry=await catalogEntry(id);
      if(entry.sha256!==sha256||await hashFile(entry.path)!==sha256)throw Error('Documento alterado; atualize o catálogo');
      if(scope==='folder'&&!matchesDocument(await readEquipmentMetadata(dirname(entry.path)),entry))throw Error('Pasta de placa não confirmada');
      const record={id:randomUUID(),scope,path:scope==='folder'?dirname(entry.path):entry.path,sha256:scope==='document'?sha256:null};
      if(scanTask||auditTask||mutationTask)throw Error('Aguarde a operação de biblioteca em andamento');
      mutationTask=replaceExclusions([...exclusions,record]);
      try{await mutationTask;return true;}finally{mutationTask=null;}
    },
    async restoreCatalog(id){
      if(scanTask||auditTask||mutationTask)throw Error('Aguarde a operação de biblioteca em andamento');
      if(!this.listExclusions().some(r=>r.id===id))throw Error('Exclusão fora da biblioteca ativa');
      mutationTask=replaceExclusions(exclusions.filter(r=>r.id!==id));
      try{await mutationTask;return true;}finally{mutationTask=null;}
    },
    async linkEquipment(){
      ensureLinks();
      throw Error('Vínculos virtuais desativados. Organize os documentos na mesma pasta.');
    },
    async unlinkEquipment(id){
      ensureLinks();
      if(scanTask||auditTask||mutationTask)throw Error('Aguarde a operação de biblioteca em andamento');
      if(!links.some(r=>r.id===id&&listSources().some(source=>source.id===r.source)))throw Error('Vínculo não encontrado na biblioteca ativa');
      mutationTask=replaceLinks(links.filter(r=>r.id!==id));
      try{await mutationTask;return true;}finally{mutationTask=null;}
    },
    async readEquipment(id,selectedOnly=false){
      return readEquipment(await catalogEntry(id),{selectedOnly:selectedOnly===true,allowDocument:(path,sha)=>!isExcluded(exclusions,path,sha)});
    },
    async readMirroredRecord(hash,type){
      if(!/^[a-f0-9]{64}$/.test(hash)||!mirrorTypes.includes(type))throw Error('Registro inválido');
      const roots=listSources(),folders=new Map();
      for(const row of byHash.all(hash)){
        const entry=JSON.parse(row.data);
        if(entry.kind!=='boardview'||!roots.some(root=>root.id===entry.source&&root.type==='personal'))continue;
        try{const current=await catalogEntry(row.id);if(await hashFile(current.path)!==hash)continue;const folder=dirname(current.path),metadata=await readEquipmentMetadata(folder);if(matchesDocument(metadata,current))folders.set(folder,metadata);}catch{}
      }
      // A migrated origin is historical only when its bytes still match the
      // immutable receipt AND the unique canonical folder has board provenance.
      const canonical=[...folders].filter(([,m])=>m.identity.layout===3);
      let target=null,sources=new Set(),receipts=[],selected=null,serialized=null;
      if(canonical.length===1){
        const [folder,metadata]=canonical[0];
        try{
          target=folder;const record=await readMirror(mirrorPath(folder,hash,type),hash);
          selected=record.value;serialized=JSON.stringify(selected);
          sources=new Set([...metadata.docs.values()].filter(d=>d.kind==='boardview'&&d.sha256===hash).flatMap(d=>d.sources||[]).map(dirname));
          receipts=await readMirrorReceipts(folder,hash,type);
        }catch(e){if(e.code!=='ENOENT')throw e;target=null;}
      }
      for(const folder of folders.keys()){
        if(folder===target)continue;
        const path=mirrorPath(folder,hash,type);
        try{
          const {value,sha256}=await readMirror(path,hash);
          if(target&&sources.has(folder)&&receipts.some(v=>v.source===path&&v.sha256===sha256))continue;
          const current=JSON.stringify(value);
          if(serialized!==null&&serialized!==current)throw Error('Registros espelhados conflitantes; preserve e revise as versões.');
          if(serialized===null){selected=value;serialized=current;}
        }catch(e){if(e.code!=='ENOENT')throw e;}
      }
      return selected;
    },
    async mirrorRecord(hash,type,value){
      if(!/^[a-f0-9]{64}$/.test(hash)||!mirrorTypes.includes(type))throw Error('Registro inválido');
      if(typeof value!=='string'||value.length>16*1024*1024||JSON.parse(value).board?.sha256!==hash)throw Error('Conteúdo inválido');
      const roots=listSources(),folders=new Set(),organized=new Set(),canonicalFolders=new Set();
      for(const row of byHash.all(hash)){
        const entry=JSON.parse(row.data);
        if(entry.kind!=='boardview'||!roots.some(root=>root.id===entry.source&&root.type==='personal'))continue;
        try{const current=await catalogEntry(row.id);if(await hashFile(current.path)!==hash)continue;const metadata=await readEquipmentMetadata(dirname(current.path));if(matchesDocument(metadata,current)){folders.add(dirname(current.path));if(isPhysicalLayout(metadata.identity.layout))organized.add(dirname(current.path));if(metadata.identity.layout===3)canonicalFolders.add(dirname(current.path));}}catch{}
      }
      const candidates=canonicalFolders.size?canonicalFolders:organized.size?organized:folders;if(candidates.size!==1)return false;
      const folder=[...candidates][0],target=join(folder,'Registros_UPStation',hash);
      for(const dir of [folder,join(folder,'Registros_UPStation'),target]){
        if(dir!==folder)await mkdir(dir).catch(e=>{if(e.code!=='EEXIST')throw e;});
        if(relative(dir,await realpath(dir))!=='')throw Error('Destino redirecionado');
      }
      if(relative(target,await realpath(target))!=='')throw Error('Destino redirecionado');
      const path=join(target,type+'.json'),tmp=path+'.'+randomUUID()+'.tmp';
      await writeFile(tmp,value,{flag:'wx',mode:0o600});await rename(tmp,path);
      return true;
    },
    async addCompatibleModels(id,models){
      if(scanTask||auditTask||mutationTask)throw Error('Aguarde a operação de biblioteca em andamento');
      if(!Array.isArray(models)||models.length>50||models.some(v=>typeof v!=='string'||!v.trim()||v.length>500))throw Error('Modelos inválidos');
      const operation=(async()=>{
        const entry=await catalogEntry(id);
        if(!listSources().some(root=>root.id===entry.source&&root.type==='personal'))throw Error('Documento fora da biblioteca ativa');
        if(await hashFile(entry.path)!==entry.sha256)throw Error('Documento alterado');
        const folder=dirname(entry.path),metadata=await readEquipmentMetadata(folder);
        if(!matchesDocument(metadata,entry))throw Error('Confirme a identificação da placa primeiro');
        const merged=await writeCompatibleModels(folder,metadata,models);
        for(const row of inFolder(folder)){
          const data=JSON.parse(row.data);
          if(data.source!==entry.source||dirname(data.path)!==folder||!documentKinds.has(data.kind))continue;
          const updated=await enrichIdentity(classify(data));
          upsert.run(row.id,row.path,JSON.stringify(updated),row.indexed);
        }
        return merged;
      })();
      mutationTask=operation;try{return await operation;}finally{mutationTask=null;}
    },
    // Automatic recovery needs technical records, not the bytes of the board
    // already active in the renderer or the accompanying schematic.
    async readCandidateRecords(id,hash){
      if(typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))throw Error('SHA-256 inválido');
      const entry=await catalogEntry(id);
      if(entry.kind!=='boardview'||entry.sha256!==hash||await hashFile(entry.path)!==hash)throw Error('Boardview alterado');
      const current=await enrichCandidate(classify(entry));
      if(!current.candidate||current.candidate.folder!==entry.candidate?.folder)throw Error('Ficha candidata alterada; atualize o catálogo');
      const warnings=[],records=await readTechnicalRecords(current.candidate.folder,hash,warnings);
      return {sha256:hash,records,warnings};
    },
    async readEquipmentRecordsByHash(hash){
      if(typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))throw Error('SHA-256 inválido');
      const ids=JSON.stringify(listSources().map(root=>root.id));
      let match=null;
      for(const row of eligibleByHash.all(ids,hash)){
        const entry=JSON.parse(row.data);if(entry.kind!=='boardview')continue;
        try{
          const current=await catalogEntry(row.id),folder=dirname(current.path);
          const metadata=await readEquipmentMetadata(folder);
          if(!matchesDocument(metadata,current)||await hashFile(current.path)!==hash)continue;
          if(match)return null; // don't choose ambiguous physical folders
          match={folder,names:metadata.names};
        }catch(error){console.warn('Registro técnico:',error.message);}
      }
      if(!match)return null;
      const warnings=[],records=await readTechnicalRecords(match.folder,hash,warnings,match.names);
      return {sha256:hash,records,warnings};
    },
    async readEquipmentByHash(hash){
      if(!/^[a-f0-9]{64}$/.test(hash))throw Error('SHA-256 inválido');
      const roots=listSources(),matches=[];
      for(const row of eligibleByHash.all(JSON.stringify(roots.map(r=>r.id)),hash)){
        const entry=JSON.parse(row.data);
        if(!roots.some(root=>root.id===entry.source))continue;
        try{
          const current=await catalogEntry(row.id);
          if(await hashFile(current.path)!==hash)continue;
          const equipment=await readEquipment(current,{allowDocument:(path,sha)=>!isExcluded(exclusions,path,sha)});
          if(equipment)matches.push(equipment);
        }catch(error){console.warn('Registro técnico:',error.message);}
      }
      if(matches.length!==1)return null;
      return matches[0];
    },
    auditCollection(){
      if(auditTask)return auditTask;
      if(scanTask||mutationTask)throw Error('Aguarde a operação de biblioteca em andamento');
      auditPaused=false;auditProgress={phase:'inventory',processed:0};
      auditTask=auditCollection(listSources(),auditCache,async phase=>{
        while(auditPaused)await new Promise(resolve=>setTimeout(resolve,200));
        auditProgress={phase,processed:auditProgress.processed+1};
      }).finally(()=>{auditTask=null;auditPaused=false;auditProgress.phase='idle';});
      return auditTask;
    },
    auditStatus:()=>({...auditProgress,paused:auditPaused}),
    pauseAudit:paused=>{auditPaused=Boolean(paused)&&Boolean(auditTask);return auditPaused;},
    listQuarantine: () => listQuarantine(listSources()),
    async quarantineDuplicate(selection){
      if(scanTask||auditTask||mutationTask)throw Error('Aguarde a operação de biblioteca em andamento');
      mutationTask=quarantineDuplicate(selection,listSources());
      try{return await mutationTask;}finally{mutationTask=null;}
    },
    async restoreDuplicate(root,id){
      if(scanTask||auditTask||mutationTask)throw Error('Aguarde a operação de biblioteca em andamento');
      mutationTask=restoreDuplicate(root,id,listSources());
      try{return await mutationTask;}finally{mutationTask=null;}
    },
    inspectBatch: paths => inspectBatch(paths, loadPdf),
    async inspectCatalogBatch(selection){
      if(!Array.isArray(selection)||!selection.length||selection.length>50||selection.some(r=>typeof r?.id!=='string'||!uuid.test(r.id)||!/^[a-f0-9]{64}$/.test(r.sha256)))throw Error('Selecione até 50 arquivos do catálogo');
      const entries=[];
      for(const {id,sha256} of selection){
        const entry=await catalogEntry(id);
        if(!documentKinds.has(entry.kind)||entry.sha256!==sha256||await hashFile(entry.path)!==sha256)throw Error('Documento alterado; atualize o catálogo');
        const metadata=await readEquipmentMetadata(dirname(entry.path));
        const doc=matchesDocument(metadata,entry);
        entries.push({...entry,confirmed:doc?metadata.identity:null,confirmedRevision:doc?(isPhysicalLayout(metadata.identity.layout)?doc.revision:metadata.identity.revision):''});
      }
      const result=await inspectBatch(entries.map(e=>e.path),loadPdf);
      for(const entry of result.entries){
        const selected=entries.find(e=>e.path===entry.path);
        if(entry.sha256!==selected.sha256)throw Error('Documento alterado durante a análise');
        if(selected.confirmed){entry.confirmed=selected.confirmed;entry.confirmedRevision=selected.confirmedRevision;}
      }
      const confirmed=entries.find(e=>e.confirmed?.layout===3)?.confirmed||entries.find(e=>e.confirmed)?.confirmed;
      const priorLinks=entries.flatMap(e=>links.filter(l=>l.path===e.path&&l.sha256===e.sha256&&l.kind===e.kind&&l.source===e.source));
      if(!confirmed&&priorLinks.length&&new Set(priorLinks.map(l=>l.equipmentKey)).size===1){
        for(const k of ['manufacturer','family','boardCode','model','category','revision'])if(priorLinks[0][k])result[k]=priorLinks[0][k];
        result.warning=[result.warning,'Sugestão de vínculo antigo: confirme a identidade e a pasta física.'].filter(Boolean).join(' ');
      }
      if(confirmed){
        for(const k of ['manufacturer','family','boardCode','model','category','observations'])if(confirmed[k])result[k]=confirmed[k];
      }
      const revisions=[...new Set(entries.map(e=>e.confirmedRevision).filter(Boolean))];if(revisions.length===1)result.revision=revisions[0];
      return result;
    },
    async inspectCatalogDocument(id){
      const entry=await catalogEntry(id);
      if(!documentKinds.has(entry.kind)||await hashFile(entry.path)!==entry.sha256)throw Error('Documento alterado ou inválido');
      return this.inspectCatalogBatch([{id,sha256:entry.sha256}]);
    },
    isCatalogExcluded:(path,hash)=>isExcluded(exclusions,path,hash),
    async hasActiveHash(hash){
      if(!/^[a-f0-9]{64}$/.test(hash))return false;
      const roots=listSources();
      for(const row of byHash.all(hash)){
        const entry=JSON.parse(row.data);
        if(!roots.some(root=>root.id===entry.source&&root.type==='personal')||entry.change==='unavailable'||!documentKinds.has(entry.kind))continue;
        try{const current=await catalogEntry(row.id);if(await hashFile(current.path)===hash&&matchesDocument(await readEquipmentMetadata(dirname(current.path)),current))return true;}catch{}
      }
      return false;
    },
    async planBatch(entries, identity, directory, allowFolderCorrection=false) {
      const root = await realpath(directory);
      // Source manifests are authoritative even for documents imported via the
      // file picker, not just the catalog. Revalidate them in the preview/copy cycle.
      const verifiedEntries=[];
      for(const entry of entries){
        const metadata=await readEquipmentMetadata(dirname(entry.path)),doc=matchesDocument(metadata,entry);
        if(metadata?.docs.has(entry.name.toLowerCase())&&!doc)throw Error('Documento registrado com outro hash: '+entry.name+'. Atualize o catálogo.');
        if(entry.confirmed&&(!doc||!sameEquipmentIdentity(entry.confirmed,metadata.identity)))throw Error('Identificação da origem alterada: '+entry.name+'. Revise novamente.');
        verifiedEntries.push({...entry,archiveOrigins:doc?.archiveOrigins,confirmed:doc?metadata.identity:null,confirmedRevision:doc?(isPhysicalLayout(metadata.identity.layout)?doc.revision:metadata.identity.revision):entry.confirmedRevision||''});
      }
      entries=verifiedEntries;
      const plan = planBatchImport(entries, identity, root);
      await validateDestinationManifest(plan.folder,plan.identity);
      const migrationSources=[];
      const sourceFolders=[...new Set(entries.filter(e=>e.confirmed).map(e=>dirname(e.path)))].sort();
      let reorganizedFrom=null;
      if(plan.identity.layout===3){
        for(const folder of sourceFolders){
          if(relative(folder,plan.folder)==='')continue;
          const metadata=await readEquipmentMetadata(folder);
          if(!metadata)continue;
          const all=[...metadata.docs.values()],selected=entries.filter(e=>dirname(e.path)===folder);
          const complete=all.length&&all.every(d=>selected.some(e=>e.name.toLowerCase()===d.name.toLowerCase()&&e.sha256===d.sha256&&e.kind===d.kind)&&!isExcluded(exclusions,join(folder,d.name),d.sha256));
          if(complete)migrationSources.push(JSON.stringify(['folder',folder]));
          // A category/family correction is only allowed from the entire single
          // confirmed layout-3 folder after the technician explicitly requests correction.
          if(allowFolderCorrection===true&&complete&&sourceFolders.length===1&&selected.length===entries.length&&selected.every(e=>matchesDocument(metadata,e))&&metadata.identity.layout===3&&!samePlate(metadata.identity,plan.identity)){
            try{if((await readdir(plan.folder)).length)throw Error('O destino da reorganização já contém arquivos; revise manualmente');}
            catch(e){if(e.code!=='ENOENT')throw e;}
            reorganizedFrom=folder;
          }
        }
      }
      const known=value=>typeof value==='string'&&value.trim()&&!/^(?:desconhecid[oa]|não informad[oa]|sem fabricante|fabricante não informado|unknown|unspecified)$/i.test(value.trim());
      for(const entry of entries){
        const prior=entry.confirmed;
        if(prior?.layout===3&&!samePlate(prior,plan.identity)&&dirname(entry.path)!==reorganizedFrom||prior?.layout===2&&plan.identity.layout===2&&!samePlate(prior,plan.identity))throw Error('Arquivo já confirmado para outra placa: '+entry.name+' · '+[prior.category,prior.manufacturer,prior.family,prior.boardCode].filter(Boolean).join(' / ')+' → '+[plan.identity.category,plan.identity.manufacturer,plan.identity.family,plan.identity.boardCode].filter(Boolean).join(' / ')+'. Para corrigir, use Organizar pasta completa.');
        if(prior?.layout===2&&plan.identity.layout===3){
          // A legacy family may be refined (PlayStation -> PlayStation 5),
          // but never silently changed to an unrelated family.
          const old=prior.family.toLowerCase(),next=plan.identity.family.toLowerCase();
          if(next!==old&&!next.startsWith(old+' '))throw Error('Família legada confirmada divergente: '+entry.name);
        }
        if(prior&&prior.layout!==3&&isPhysicalLayout(plan.identity.layout)){
          if(known(prior.manufacturer)&&prior.manufacturer.trim().toLowerCase()!==plan.identity.manufacturer.toLowerCase()||known(prior.boardCode)&&normalizeBoardQuery(prior.boardCode)!==normalizeBoardQuery(plan.identity.boardCode))throw Error('Identificação legada confirmada divergente: '+entry.name+' · '+prior.manufacturer+' / '+prior.boardCode+' → '+plan.identity.manufacturer+' / '+plan.identity.boardCode);
        }
      }
      for(const entry of entries)if(entry.confirmedRevision&&!compatibleRevisions(entry.confirmedRevision,plan.identity.revision))throw Error('Revisão confirmada divergente: '+entry.name);
      if(listSources().some(source => source.type !== 'personal' && (source.path===root || contains(source.path,root) || contains(root,source.path))))throw Error('Destino sobrepõe uma fonte protegida');
      const candidates = [...new Set(entries.map(e=>e.sha256))].flatMap(hash=>byHash.all(hash).map(row=>JSON.parse(row.data)));
      const records=isPhysicalLayout(plan.identity.layout)?await planTechnicalCopies(entries,plan.folder):{technicalCopies:[],technicalWarnings:[]};
      const mirrors=plan.identity.layout===3?await planMirrorMigration(entries,plan.folder):{technicalCopies:[],technicalWarnings:[],mirrorReceipts:[]};
      return {...await reconcileDuplicates(plan,candidates,root,listSources()),technicalCopies:[...records.technicalCopies,...mirrors.technicalCopies],technicalWarnings:[...records.technicalWarnings,...mirrors.technicalWarnings],mirrorReceipts:mirrors.mirrorReceipts,migrationSources,reorganizedFrom,root};
    },
    async copyBatch(entries, identity, root, approved, allowFolderCorrection=false,allowVerifiedReuse=false) {
      if(scanTask||auditTask||mutationTask)throw Error('Aguarde a operação de biblioteca em andamento');
      const operation=(async()=>{
      const plan = await this.planBatch(entries,identity,root,allowFolderCorrection);
      if(JSON.stringify(plan)!==JSON.stringify(approved)&&!(allowVerifiedReuse&&verifiedReuseOfApprovedPlan(approved,plan)))throw Error('Plano alterado; confirme novamente');
      const result=await executeBatch(plan,root);
      await addSources([root],'personal');
      const indexWarnings=await registerImported(plan);
      const key=JSON.stringify(['folder',plan.folder]),ids=JSON.stringify(listSources().map(r=>r.id));
      const destinationRows=groupDocs.all(ids,key).map(row=>({...JSON.parse(row.data),id:row.id})).filter(d=>d.change!=='unavailable'&&d.identityStatus==='confirmed');
      const documents=destinationRows.map(({kind,sha256})=>({kind,sha256}));
      const verified=[...plan.proposed,...plan.existingDuplicates].every(d=>documents.some(v=>v.kind===d.kind&&v.sha256===d.sha256));
      const workspaceMigration=verified&&plan.migrationSources.length?{key,sources:plan.migrationSources,documents}:null;
      return {...result,indexWarnings,workspaceMigration,verifiedDestination:verified?{key,folder:plan.folder,identity:plan.identity,documents:destinationRows}:null,reorganizedFrom:plan.reorganizedFrom,existingDuplicates:plan.existingDuplicates,catalogDuplicates:plan.catalogDuplicates};
      })();
      mutationTask=operation;try{return await operation;}finally{mutationTask=null;}
    },
    async planCopy(id, identity, directory) {
      const entry = await catalogEntry(id);
      const root = await realpath(directory);
      if (listSources().some(source => relative(source.path, root) === '' || contains(source.path, root))) {
        throw Error('Selecione um destino fora das pastas de origem');
      }
      const { proposed, unclassified } = planOrganization([{ ...entry, identity }], root);
      if (!proposed.length) throw Error(unclassified[0]?.error || 'Identificação sem evidência');
      return { ...proposed[0], root };
    },
    async copyDocument(id, identity, root, approved) {
      const item = await this.planCopy(id, identity, root);
      if (item.source !== approved.source || item.destination !== approved.destination || item.sha256 !== approved.sha256) {
        throw Error('O plano mudou. Confirme novamente.');
      }
      const entry = await catalogEntry(id);
      await copyPlannedFile(item, item.root);
      const { manufacturer, model, boardCode, revision, evidence } = identity;
      const record = { manufacturer, model, boardCode, revision, evidence, sources: [{
        sha256: item.sha256, kind: entry.kind, path: item.source,
      }] };
      try {
        await writeFile(join(dirname(item.destination), 'board-' + randomUUID() + '.json'), JSON.stringify(record, null, 2), { flag: 'wx' });
      } catch (error) {
        throw Error('Cópia criada em ' + item.destination + '. Falha ao salvar identificação: ' + error.message);
      }
      return item.destination;
    },
    isBusy:()=>Boolean(scanTask||auditTask||mutationTask),
    scanStatus:()=>({...scanProgress,paused:scanPaused,cancelling:!!scanController?.signal.aborted}),
    pauseScan:paused=>{scanPaused=Boolean(paused)&&Boolean(scanTask)&&!scanController?.signal.aborted;return scanPaused;},
    cancelScan:()=>{if(!scanController)return false;scanPaused=false;scanController.abort();return true;},
    scan(force=false) {
      if(auditTask||mutationTask)throw Error('Aguarde a operação de biblioteca em andamento');
      return beginScan(force===true);
    },
    reviewQueue(offset=0,query='') {
      if(!Number.isSafeInteger(offset)||offset<0||typeof query!=='string'||query.length>240)throw Error('Consulta inválida');
      const q=query.trim().toLowerCase(),normal=normalizeBoardQuery(q),ids=JSON.stringify(listSources().map(root=>root.id));
      // Legacy physical manifests remain valid, but can be explicitly consolidated.
      // Reports only; never changes confirmations or associates by filename.
      const filter=activeFilter+" AND (coalesce(json_extract(d.data,'$.identityStatus'),'') <> 'confirmed' OR coalesce(json_extract(d.data,'$.layout'),0)<>3 OR d.indexed=0 OR json_extract(d.data,'$.change')='unavailable') AND NOT "+consolidated+" AND "+matchGroup;
      const args=[ids,q,q,normal,normal];
      const total=db.prepare("SELECT count(*) AS n FROM documents d WHERE "+filter).get(...args).n;
      const rows=db.prepare("SELECT d.id,d.data,d.indexed FROM documents d WHERE "+filter+" ORDER BY d.path LIMIT 100 OFFSET ?").all(...args,offset);
      return {total,rows:rows.map(row=>({...JSON.parse(row.data),id:row.id,indexed:!!row.indexed}))};
    },
    reviewCandidates(code,offset=0){
      if(typeof code!=='string'||code.length>100||!Number.isSafeInteger(offset)||offset<0)throw Error('Consulta inválida');
      const normalized=normalizeBoardQuery(code);
      if(!normalized)return {total:0,rows:[]};
      const ids=JSON.stringify(listSources().map(root=>root.id));
      const filter=activeFilter+" AND replace(replace(replace(lower(coalesce(json_extract(d.data,'$.boardCode'),'')),'-',''),'_',''),' ','')=? AND json_extract(d.data,'$.change')<>'unavailable' AND NOT "+consolidated;
      const total=db.prepare("SELECT count(*) AS n FROM documents d WHERE "+filter).get(ids,normalized).n;
      const rows=db.prepare("SELECT d.id,d.data,d.indexed FROM documents d WHERE "+filter+" ORDER BY d.path LIMIT 50 OFFSET ?").all(ids,normalized,offset);
      return {total,rows:rows.map(row=>({...JSON.parse(row.data),id:row.id,indexed:!!row.indexed}))};
    },
    listCatalogArchives(offset=0,query=''){
      if(!Number.isSafeInteger(offset)||offset<0||typeof query!=='string'||query.length>240)throw Error('Consulta inválida');
      const ids=JSON.stringify(listSources().map(s=>s.id)),q=query.toLowerCase().trim(),filter="source IN (SELECT value FROM json_each(?)) AND (?='' OR instr(lower(path),?)>0)";
      const total=db.prepare('SELECT count(*) AS n FROM archive_inventory WHERE '+filter).get(ids,q,q).n;
      const rows=db.prepare('SELECT id,data,available FROM archive_inventory WHERE '+filter+' ORDER BY available DESC,path LIMIT 50 OFFSET ?').all(ids,q,q,offset);
      return {total,rows:rows.map(r=>({...JSON.parse(r.data),id:r.id,available:!!r.available}))};
    },
    async inspectCatalogArchive(id,selection=null,consume=null,finish=null,options={}){
      if(this.isBusy())throw Error('Aguarde a operação da biblioteca em andamento');
      if(typeof id!=='string'||!uuid.test(id))throw Error('Compactado inválido');
      const row=archiveGet.get(id),entry=row&&JSON.parse(row.data);
      if(!row?.available||!listSources().some(s=>s.id===row.source&&contains(s.path,row.path)))throw Error('Compactado fora do catálogo ativo');
      const signal=options.signal;signal?.throwIfAborted();
       const abortNative=()=>void archiveService.close(null).catch(()=>{});signal?.addEventListener('abort',abortNative,{once:true});
       const operation=(async()=>{
       const result=await (async()=>{
       signal?.throwIfAborted();
       const unchanged=async()=>{const info=await stat(row.path);return info.isFile()&&relative(row.path,await realpath(row.path))===''&&['size','mtimeMs','ctimeMs','dev','ino'].every(k=>entry[k]===info[k]);};
       if(!await unchanged())throw Error('Compactado alterado; atualize o catálogo');
       const zip=extname(entry.name).toLowerCase()==='.zip';
       const large=entry.size>(zip?archiveLimit:nativeArchiveLimit);
       if(entry.size>catalogArchiveLimit)throw Error('Compactado acima do limite de listagem segura (4 GiB)');
       let bytes,archiveSha256,nativeResult;
       if(large){nativeResult=await archiveService.inspectFile(row.path,entry.name,entry);archiveSha256=nativeResult.archiveSha256;}else{
       const file=await open(row.path,'r');bytes=new Uint8Array(entry.size);
       try{
        const info=await file.stat();if(!info.isFile()||!['size','mtimeMs','ctimeMs','dev','ino'].every(k=>entry[k]===info[k]))throw Error('Compactado alterado durante a abertura');
        let offset=0;while(offset<bytes.length){signal?.throwIfAborted();const {bytesRead}=await file.read(bytes,offset,Math.min(4*1024*1024,bytes.length-offset),offset);if(!bytesRead)throw Error('Compactado incompleto');offset+=bytesRead;}
       }finally{await file.close();}
       if(!await unchanged())throw Error('Compactado alterado durante a leitura');
       archiveSha256=createHash('sha256').update(bytes).digest('hex');}
       signal?.throwIfAborted();
       const describe=async(d,entryPath)=>{
        const size=d.bytes.length,sha256=createHash('sha256').update(d.bytes).digest('hex');
        // PDF.js may transfer and detach the input ArrayBuffer during analysis.
        // Keep the verified byte length from before that transfer.
        if(consume)await consume(d,entryPath,sha256);
        let text='',warning='',refs=[];
        if(!consume&&extname(d.name).toLowerCase()==='.pdf'){
         if(d.bytes.length>100*1024*1024)warning='PDF acima do limite de análise de conteúdo';
         else try{
          const pdf=await loadPdf(d.bytes);
          try{for(let page=1;page<=Math.min(6,pdf.numPages);page++){signal?.throwIfAborted();const p=await pdf.getPage(page);try{const t=await p.getTextContent();text+=' '+t.items.map(i=>i.str||'').join(' ').slice(0,32768);}finally{p.cleanup?.();}}}
          finally{await pdf.destroy();}
         }catch{signal?.throwIfAborted();warning='Não foi possível ler o texto nativo do PDF';}
        }
        if(options.analyze&&documentKind(d.name)==='boardview'){
          try{const board=await parseBoard(d.bytes.buffer.slice(d.bytes.byteOffset,d.bytes.byteOffset+d.bytes.byteLength),d.name);refs=board.parts.slice(0,2000).map(p=>p.ref);}
          catch(e){warning='Boardview não indexável: '+e.message;}
         }
         signal?.throwIfAborted();
         return {name:d.name,entryPath,size,sha256,...(options.analyze?{analysis:{text,refs}}:{}),hints:identityHints({name:entryPath,text}),warning,provenance:{kind:'archive',archivePath:row.path,archiveSha256,entryPath,documentSha256:sha256}};
       };
       if(selection!==null&&(!selection||selection.archiveSha256!==archiveSha256||!Array.isArray(selection.ids)))throw Error('Seleção desatualizada; revise novamente o compactado');
       if(zip&&!large){const result=inspectZip(bytes);
        if(selection!==null){const docs=validateArchiveSelection(result.entries,selection.ids,archiveOutputLimit);const documents=[];for(const doc of docs){signal?.throwIfAborted();const [extracted]=await extractZipEntries(result,[doc.id],signal);documents.push(await describe(extracted,doc.path));}return {archiveSha256,documents,identityHints:summarizeIdentityHints(documents)};}
        return {archiveSha256,entries:publicZipEntries(result.entries),skipped:result.skipped};}
       try{const result=nativeResult||await archiveService.inspect(bytes,entry.name);
        if(selection!==null){const docs=validateArchiveSelection(result.entries,selection.ids,archiveOutputLimit),documents=[];
         for(const doc of docs){signal?.throwIfAborted();const d=await archiveService.read(result.id,doc.id);documents.push(await describe(d,doc.path));}
         return {archiveSha256,documents,identityHints:summarizeIdentityHints(documents)};}
        return {archiveSha256,entries:result.entries,skipped:result.skipped};}
       finally{await archiveService.close(null);}
       })();
       return finish?await finish(result):result;
      })();
      mutationTask=operation;try{return await operation;}finally{await archiveService.close(null);signal?.removeEventListener('abort',abortNative);mutationTask=null;}
    },
    // Preview only: logical source identifiers are never opened as file paths.
    // The main process supplies the exact verified selection, not renderer paths.
    async planArchiveBatch(id,verified,identity,directory){
      const root=await realpath(directory),row=archiveGet.get(id);
      if(!row?.available||!listSources().some(s=>s.id===row.source&&contains(s.path,row.path))||!listSources().some(s=>s.type==='personal'&&s.path===root))throw Error('Compactado ou destino fora da biblioteca ativa');
      if(identity?.layout!==3||!Array.isArray(verified?.documents)||!verified.documents.length||verified.documents.length>50)throw Error('Selecione até 50 documentos da mesma placa');
      const inputs=verified.documents.map(d=>{
        const origins=mergeArchiveOrigins(d.sha256,[d.provenance]);
        if(origins[0].archivePath!==row.path||origins[0].archiveSha256!==verified.archiveSha256||origins[0].entryPath!==d.entryPath)throw Error('Procedência divergente');
        const kind=documentKind(d.entryPath);
        if(!documentKinds.has(kind)||d.name!==d.entryPath.split('/').pop())throw Error('Documento inválido');
        return {path:join(row.path,d.entryPath),name:d.name,kind,sha256:d.sha256,archiveOrigins:origins};
      });
      if(new Set(inputs.map(e=>e.path)).size!==inputs.length)throw Error('Seleção duplicada');
      if(listSources().some(source=>source.type!=='personal'&&(source.path===root||contains(source.path,root)||contains(root,source.path))))throw Error('Destino sobrepõe fonte protegida');
      const plan=planBatchImport(inputs,identity,root);
      await validateDestinationManifest(plan.folder,plan.identity);
      const candidates=[...new Set(inputs.map(e=>e.sha256))].flatMap(hash=>byHash.all(hash).map(r=>JSON.parse(r.data)));
      // Do not silently create a second incompatible confirmed identity for
      // the very same bytes. Unconfirmed duplicates remain only a warning.
      for(const e of candidates){
        if(e.identityStatus==='confirmed'&&listSources().some(s=>s.id===e.source)&&e.layout===3&&(!samePlate(e,plan.identity)||!compatibleRevisions(e.revision,plan.identity.revision)))throw Error('SHA-256 já confirmado para outra identidade ou revisão: '+e.name);
      }
      return {...await reconcileDuplicates(plan,candidates,root,listSources()),root};
    },
    async copyArchiveBatch(id,selection,verified,identity,root,approved,signal,allowVerifiedReuse=false){
      let stage=null;const staged=new Map();
      try{
        return await this.inspectCatalogArchive(id,selection,async(d,entryPath,hash)=>{
          signal?.throwIfAborted();
           const prior=verified.documents.find(v=>v.entryPath===entryPath);
          if(!prior||prior.sha256!==hash||prior.size!==d.bytes.length)throw Error('Documento alterado; revise novamente');
          if(!stage)stage=await makeStage();
          const path=join(stage,String(staged.size)+extname(d.name).toLowerCase());
          await writeFile(path,d.bytes,{flag:'wx',mode:0o600});
          staged.set(join(prior.provenance.archivePath,entryPath),path);
        },async fresh=>{
          if(fresh.archiveSha256!==verified.archiveSha256||fresh.documents.length!==verified.documents.length)throw Error('Seleção alterada; revise novamente');
          const plan=await this.planArchiveBatch(id,fresh,identity,root);
          if(JSON.stringify(plan)!==JSON.stringify(approved)&&!(allowVerifiedReuse&&verifiedReuseOfApprovedPlan(approved,plan)))throw Error('Plano alterado; confirme novamente');
          const local=p=>{
            const source=staged.get(p.source),sources=p.sources.map(v=>staged.get(v));
            if(!source||sources.some(v=>!v))throw Error('Documento não verificado');
            return {...p,source,sources};
          };
          const execution={...plan,archiveStaging:true,proposed:plan.proposed.map(local),existingDuplicates:plan.existingDuplicates.map(local)};
          signal?.throwIfAborted();
           const result=await executeBatch(execution,root);
          const indexWarnings=await registerImported(execution);
          return {...result,indexWarnings,existingDuplicates:plan.existingDuplicates,catalogDuplicates:plan.catalogDuplicates};
        });
      }finally{if(stage)await rm(stage,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
    },
    // No copies during archive analysis. All technical entries must fit the
    // bounded verification budget; ambiguous or oversized archives remain manual.
    async archiveProposals(id,force=false){
      if(this.isBusy()||analysisController)throw Error('Aguarde a operação da biblioteca');
      if(typeof id!=='string'||!uuid.test(id))throw Error('Compactado inválido');
      const row=archiveGet.get(id),entry=row&&JSON.parse(row.data);
      if(!row?.available||!listSources().some(r=>r.id===row.source&&contains(r.path,row.path)))throw Error('Compactado fora do catálogo');
      const statNow=await stat(row.path);
      if(relative(row.path,await realpath(row.path))!==''||archiveStamp(statNow)!==archiveStamp(entry))throw Error('Compactado alterado; atualize catálogo');
      const stamp='v059-2:'+archiveStamp(entry),cache=!force&&analysisGet.get(id,stamp);
      if(cache){
        const cached=JSON.parse(cache.result);
        return this.refreshArchiveProposals(cached);
      }
      const controller=new AbortController();analysisController=controller;
      try{
        const listing=await this.inspectCatalogArchive(id,null,null,null,{signal:controller.signal});
        const entries=listing.entries,usable=entries.filter(e=>!e.disabled);
        const out={id,name:entry.name,path:row.path,archiveSha256:listing.archiveSha256,groups:[],unknown:0,warnings:[]};
        if(entries.length!==usable.length)out.warnings.push('Há entradas indisponíveis; revisão manual obrigatória.');
        if(!usable.length||usable.length>100||usable.reduce((n,e)=>n+e.size,0)>archiveOutputLimit||entries.length!==usable.length){
          out.unknown=entries.length;out.warnings.push('Seleção em massa indisponível; use revisão individual do compactado.');return out;
        }
        const selection={archiveSha256:listing.archiveSha256,ids:usable.map(e=>e.id)};
        const verified=await this.inspectCatalogArchive(id,selection,null,null,{analyze:true,signal:controller.signal});
        const rows=[],texts=new Map(),refs=new Map(),docs=new Map(),groups=new Map();
        for(const [i,d] of verified.documents.entries()){
          const code=d.hints.codes.length===1?d.hints.codes[0].code:null;
          const key=String(usable[i].id),{analysis,...clean}=d;
          const r={id:key,sha256:d.sha256,name:d.name,path:d.entryPath,kind:documentKind(d.name),size:d.size,indexed:!d.warning,indexError:d.warning};
          rows.push({...r,code});texts.set(key,analysis.text);refs.set(key,analysis.refs);docs.set(key,{...clean,id:usable[i].id});
          if(!code){out.unknown++;continue;}
          if(!groups.has(code))groups.set(code,[]);groups.get(code).push(r);
        }
        for(const [code,group] of groups){
          const proposal=bulkReviewProposal(code,group,{textFor:key=>texts.get(key)||'',refsFor:key=>refs.get(key)||[],hasConflictingHash:(row,key)=>rows.some(r=>r.code&&r.code!==key&&r.kind===row.kind&&r.sha256===row.sha256)});
          const documents=group.map(r=>docs.get(r.id));
          // Multi-code or unclassified technical entries could be alternative
          // revisions of a candidate. Never infer an association in that case.
          if(out.unknown&&proposal.status==='candidate'){proposal.status='review';proposal.reasons.push('Existem documentos sem código inequívoco no compactado; revise individualmente.');}
          out.groups.push({...proposal,documents,selection:{archiveSha256:listing.archiveSha256,ids:documents.map(d=>d.id)}});
        }
        controller.signal.throwIfAborted();analysisPut.run(id,stamp,JSON.stringify(out));
        return this.refreshArchiveProposals(out);
      }finally{analysisController=null;}
    },
    refreshArchiveProposals(out){
      const sourceIds=new Set(listSources().map(s=>s.id));
      for(const group of out.groups){
        if(group.status!=='candidate')continue;
        let consolidated=true,conflict=false;
        for(const d of group.documents){
          const matches=byHash.all(d.sha256).map(r=>JSON.parse(r.data)).filter(r=>sourceIds.has(r.source)&&r.kind===documentKind(d.name));
          if(matches.some(r=>r.boardCode&&normalizeBoardQuery(r.boardCode)!==normalizeBoardQuery(group.code)))conflict=true;
          if(!matches.some(r=>r.identityStatus==='confirmed'&&samePlate(r,group.identity)&&(r.archiveOrigins||[]).some(v=>v.archiveSha256===out.archiveSha256&&v.archivePath===out.path&&v.entryPath===d.entryPath&&v.documentSha256===d.sha256)))consolidated=false;
        }
        if(conflict){group.status='conflict';group.reasons.push('SHA-256 já relacionado a outro código no catálogo.');}
        else if(consolidated){group.status='consolidated';group.reasons.push('Estas entradas já foram consolidadas; nenhuma nova cópia necessária.');}
      }
      return out;
    },
    cancelArchiveAnalysis(){if(!analysisController)return false;analysisController.abort();return true;},
    async prepareArchiveQueue(selections,root){
      destinationRoot(root);
      if(!Array.isArray(selections)||!selections.length||selections.length>100)throw Error('Selecione até 100 propostas');
      const prepared=[],seen=new Set(),analyses=new Map(),hashCodes=new Map(),folders=new Map();
      for(const selected of selections){
        if(typeof selected?.id!=='string'||typeof selected?.code!=='string'||!Array.isArray(selected.documents))throw Error('Proposta inválida');
        const key=selected.id+':'+selected.code;if(seen.has(key))throw Error('Proposta repetida');seen.add(key);
        if(!analyses.has(selected.id))analyses.set(selected.id,await this.archiveProposals(selected.id));
        const result=analyses.get(selected.id),group=result.groups.find(g=>g.code===selected.code);
        if(!group||group.status!=='candidate'||!group.identity||group.documents.length>50)throw Error('Compactado precisa de revisão individual: '+selected.code);
        if(JSON.stringify(selected.documents)!==JSON.stringify(group.documents.map(({id,sha256})=>({id,sha256}))))throw Error('Proposta alterada; atualize a revisão');
        for(const doc of group.documents){const hashKey=documentKind(doc.name)+':'+doc.sha256,code=hashCodes.get(hashKey);if(code&&code!==group.code)throw Error('Mesmo SHA-256 em códigos diferentes na seleção');hashCodes.set(hashKey,group.code);}
        const identity={...group.identity,status:'confirmed',evidence:['Proposta de compactado revisada pelo técnico; código concordante e presente no texto nativo do PDF.']};
        const verified={archiveSha256:result.archiveSha256,documents:group.documents};
        const plan=await this.planArchiveBatch(result.id,verified,identity,root);
        if(folders.has(plan.folder)&&!sameApprovedDestinations(folders.get(plan.folder),plan))throw Error('Há variantes para a mesma pasta; consolide-as individualmente');
        folders.set(plan.folder,plan);
        prepared.push({kind:'archive',code:group.code,archiveId:result.id,selection:group.selection,verified,identity,plan});
      }
      return prepared;
    },
    // A queue stores the exact trusted, approved plan, not renderer-provided paths.
    enqueueOrganization(root,jobs){destinationRoot(root);return organizationQueue.enqueue(root,jobs);},
    organizationQueue(root,offset=0){destinationRoot(root);return organizationQueue.list(root,offset);},
    dismissOrganization(root,id){destinationRoot(root);return organizationQueue.dismiss(root,id);},
    cancelOrganization(){if(!organizationController)return false;organizationController.abort();return true;},
    async runOrganizationItem(root,id=null){
      destinationRoot(root);
      if(this.isBusy()||organizationController)throw Error('Aguarde a operação da biblioteca');
      const claimed=organizationQueue.claim(root,id);if(!claimed)return null;
      const controller=new AbortController();organizationController=controller;
      const job=claimed.job;
      try{
        let result;
        // Recovery after power loss *after* durable manifest creation. Partial
        // copies without matching manifest remain blocked for a new approval.
        if(await recoveredPlan(job)){
          const warnings=await registerImported(job.plan);
          result={folder:job.plan.folder,copied:[],duplicates:[],existingDuplicates:job.plan.existingDuplicates,indexWarnings:warnings,recovered:true};
        }else if(job.kind==='archive'){
          result=await this.copyArchiveBatch(job.archiveId,job.selection,job.verified,job.identity,root,job.plan,controller.signal,true);
        }else{
          controller.signal.throwIfAborted();
          // Revalidate active source selection, exclusions and exact bytes.
          for(const entry of job.entries){
            if(!listSources().some(s=>contains(s.path,entry.path))||isExcluded(exclusions,entry.path,entry.sha256)||relative(entry.path,await realpath(entry.path))!==''||await hashFile(entry.path)!==entry.sha256)throw Error('Origem ou exclusão alterada; revise novamente');
          }
          controller.signal.throwIfAborted();
          result=await this.copyBatch(job.entries,job.identity,root,job.plan,false,true);
        }
        return organizationQueue.finish(root,claimed.id,'done',{...result,existingDuplicates:result.existingDuplicates||[],duplicates:result.duplicates||[]});
      }catch(e){
        const cancelled=controller.signal.aborted;
        return organizationQueue.finish(root,claimed.id,cancelled?'pending':'blocked',null,e.message);
      }finally{organizationController=null;}
    },
    bulkProposals(offset=0,query=''){
      if(!Number.isSafeInteger(offset)||offset<0||typeof query!=='string'||query.length>240)throw Error('Consulta inválida');
      const ids=JSON.stringify(listSources().map(root=>root.id)),q=query.trim().toLowerCase(),normal=normalizeBoardQuery(q);
      const code=normalCode('d');
      const filter=activeFilter+" AND (coalesce(json_extract(d.data,'$.identityStatus'),'')<>'confirmed' OR coalesce(json_extract(d.data,'$.layout'),0)<>3) AND json_extract(d.data,'$.change')<>'unavailable' AND NOT "+consolidated+" AND "+matchGroup;
      const args=[ids,q,q,normal,normal];
      const eligibleCode="length("+code+") BETWEEN 1 AND 100";
      const total=db.prepare("SELECT count(DISTINCT "+code+") AS n FROM documents d WHERE "+filter+" AND "+eligibleCode).get(...args).n;
      const unknown=db.prepare("SELECT count(*) AS n FROM documents d WHERE "+filter+" AND NOT ("+eligibleCode+")").get(...args).n;
      const groups=db.prepare("SELECT DISTINCT "+code+" AS code FROM documents d WHERE "+filter+" AND "+eligibleCode+" ORDER BY code LIMIT 20 OFFSET ?").all(...args,offset);
      return {total,unknown,groups:groups.map(({code})=>this.bulkProposal(code))};
    },
    bulkProposal(code){
      if(typeof code!=='string'||!code.trim()||code.length>100)throw Error('Código inválido');
      const {rows,total}=this.reviewCandidates(code);
      const refs=db.prepare("SELECT text FROM content WHERE document=? AND kind='component' LIMIT 2000");
      const ids=JSON.stringify(listSources().map(s=>s.id));
      const conflictByHash=db.prepare(`SELECT 1 FROM documents d WHERE ${activeFilter}
       AND json_extract(d.data,'$.change')<>'unavailable' AND json_extract(d.data,'$.sha256')=? AND json_extract(d.data,'$.kind')=?
       AND ${normalCode('d')}<>'' AND ${normalCode('d')}<>? LIMIT 1`);
      return bulkReviewProposal(code,rows,{total,textFor:pdfSample,refsFor:id=>refs.all(id).map(r=>r.text),hasConflictingHash:(row,key)=>!!conflictByHash.get(ids,row.sha256,row.kind,key.toLowerCase())});
    },
    async prepareBulk(selections,root){
      if(this.isBusy())throw Error('Aguarde a operação da biblioteca em andamento');
      if(!Array.isArray(selections)||!selections.length||selections.length>50||new Set(selections.map(v=>String(v.code).toUpperCase())).size!==selections.length)throw Error('Selecione até 50 propostas distintas');
      const prepared=[];
      for(const {code,documents} of selections){
        const proposal=this.bulkProposal(code);
        if(proposal.status!=='candidate'||!proposal.identity)throw Error('Proposta precisa de revisão individual: '+code);
        const exact=proposal.documents.map(({id,sha256})=>({id,sha256}));
        if(!Array.isArray(documents)||documents.length!==exact.length||documents.some((d,i)=>d.id!==exact[i].id||d.sha256!==exact[i].sha256))throw Error('Proposta alterada; atualize a lista antes de confirmar: '+code);
        // The catalogue already parsed these exact bytes. Rehash and check
        // the authoritative manifest instead of parsing the full PDF twice.
        const entries=[];
        for(const {id,sha256} of exact){
          const row=get.get(id),entry=await catalogEntry(id);
          const info=await stat(entry.path);
          if(!row.indexed||entry.indexError||entry.sha256!==sha256||!info.isFile()||info.size!==entry.size||await hashFile(entry.path)!==sha256||relative(entry.path,await realpath(entry.path))!=='')throw Error('Proposta alterada; revise individualmente: '+code);
          const metadata=await readEquipmentMetadata(dirname(entry.path));
          if(metadata?.docs.has(entry.name.toLowerCase()))throw Error('Identificação anterior; revise individualmente: '+code);
          entries.push({path:entry.path,name:entry.name,kind:entry.kind,sha256,size:entry.size});
        }
        const identity={...proposal.identity,status:'confirmed',evidence:['Proposta de organização em massa revisada pelo técnico; código localizado no PDF e na identificação dos arquivos.']};
        const plan=await this.planBatch(entries,identity,root);
        prepared.push({kind:'files',code,selection:{code,documents:exact},entries,identity,plan});
      }
      return prepared;
    },
    browsePlateFolders(branch=[],offset=0,query='',documentType='all',graphical=false){
      const filter=validBranch(branch);
      if(!['all','boardview','schematic','both'].includes(documentType))throw Error('Filtro documental inválido');
      if(!Number.isSafeInteger(offset)||offset<0||typeof query!=='string'||query.length>240)throw Error('Consulta inválida');
      if(branch.length===3)return {total:0,folders:[]};
      const ids=JSON.stringify(listSources().map(root=>root.id)),q=query.trim().toLowerCase(),normal=normalizeBoardQuery(q);
      if(graphical===true){const folders=displayFolders(combinedGroups(ids,q,[],null,documentType,{},true),branch);return {total:folders.length,folders:folders.slice(offset,offset+50)};}
      if(hasCandidateRows.get(ids)||documentType!=='all'){
        const groups=combinedGroups(ids,q,branch,null,documentType),field=['category','manufacturer','family'][branch.length],counts=new Map();
        for(const group of groups){const names=new Set(group.documents.filter(d=>(d.candidate||d.layout===3)&&d.change!=='unavailable'&&branch.every((v,i)=>String(d[['category','manufacturer','family'][i]]||'')===v)).map(d=>d[field]||''));for(const name of names)counts.set(name,(counts.get(name)||0)+1);}
        const folders=[...counts].map(([name,count])=>({name,count})).sort((a,b)=>a.name.localeCompare(b.name));
        return {total:folders.length,folders:folders.slice(offset,offset+50)};
      }
      const args=[ids,q,q,normal,normal,...filter],statements=browseQueries[branch.length];
      return {total:statements.count.get(...args).n,folders:statements.page.all(...args,offset)};
    },
    async equipmentFolder(id,sha256){
      if(typeof id!=='string'||!uuid.test(id)||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))throw Error('Seleção inválida');
      const entry=await catalogEntry(id);
      const folder=dirname(entry.path);
      if(entry.candidate&&entry.sha256===sha256&&await hashFile(entry.path)===sha256){
        const candidate=await enrichCandidate(classify(entry));
        if(!candidate.candidate||candidate.candidate.folder!==entry.candidate.folder)throw Error('Ficha candidata alterada; atualize o catálogo');
        return candidate.candidate.folder;
      }
      if(entry.identityStatus!=='confirmed'||entry.sha256!==sha256||await hashFile(entry.path)!==sha256||!matchesDocument(await readEquipmentMetadata(folder),entry))throw Error('Pasta confirmada indisponível; atualize o catálogo');
      if(relative(folder,await realpath(folder))!==''||!(await stat(folder)).isDirectory())throw Error('Pasta alterada');
      return folder;
    },
    searchPlates(query,offset=0,keys=null,branch=[],documentType='all',facets={},graphical=false) {
      const q=query.trim().slice(0,240).toLowerCase(),normal=normalizeBoardQuery(q),ids=JSON.stringify(listSources().map(root=>root.id));
      if(keys!==null&&(!Array.isArray(keys)||keys.length>2000||keys.some(k=>typeof k!=='string'||k.length>2500)))throw Error('Filtro inválido');
      if(!['all','boardview','schematic','both'].includes(documentType))throw Error('Filtro documental inválido');
      validBranch(branch);
      if(!facets||typeof facets!=='object'||Array.isArray(facets)||Object.entries(facets).some(([k,v])=>!['category','manufacturer','model','revision'].includes(k)||typeof v!=='string'||v.length>120))throw Error('Filtros inválidos');
      if(graphical===true){const results=combinedGroups(ids,q,[],keys,documentType,facets,true).filter(g=>matchesDisplayBranch(g,branch));return {total:results.length,groups:results.slice(offset,offset+30),linkError};}
      if(hasCandidateRows.get(ids)||documentType!=='all'||Object.values(facets).some(Boolean)){
        const results=combinedGroups(ids,q,branch,keys,documentType,facets);
        return {total:results.length,groups:results.slice(offset,offset+30),linkError};
      }
      const filter=keys===null?null:JSON.stringify([...new Set(keys.map(k=>{try{if(JSON.parse(k)[0]==='folder')return k;}catch{}return resolveLegacyKey(ids,k)||k;}))]);
      const args=[ids,q,q,normal,normal,filter,filter,...validBranch(branch)],statements=groupQueries[branch.length],total=statements.count.get(...args).n;
      const groups=statements.page.all(...args,filter,30,offset).map(({key})=>{
        const documents=groupDocs.all(ids,key).map(row=>({...JSON.parse(row.data),id:row.id}));
        const first=documents[0],models=[...new Set(documents.flatMap(d=>(d.model||'').split(';').map(v=>v.trim()).filter(Boolean)))];
        const oldKey=first.equipmentKey,legacyKey=oldKey&&oldKey!==key&&resolveLegacyKey(ids,oldKey)===key?oldKey:null;
        return {key,legacyKey,folder:dirname(first.path),layout:first.layout,category:first.category,family:first.family,manufacturer:first.manufacturer,boardCode:first.boardCode,revision:isPhysicalLayout(first.layout)?'':first.revision,revisions:[...new Set(documents.map(d=>d.revision).filter(Boolean))],models,documents};
      });
      return {total,groups,linkError};
    },
    search(query) {
      const q = query.trim().slice(0, 240).toLowerCase();
      const ids=JSON.stringify(listSources().map(root=>root.id));
      let rows=q?metadataSearch.all(ids,q,200):listActive.all(ids);
      if(q&&rows.length<200){
        let matches,remaining=200-rows.length;
        // Quote everything, including FTS operators. Short queries use the literal fallback.
        if(fastSearch&&[...q].length>=3&&!q.includes('\0')){
          try{matches=fastSearch.all(q,ids,'"'+q.replaceAll('"','""')+'"',q,remaining);}catch{}
        }
        matches??=slowSearch.all(q,ids,q,remaining);
        rows=rows.concat(matches);
      }
      return rows.map(row=>({...JSON.parse(row.data),id:row.id,page:row.page,match:row.match,matchKind:row.kind}));
    },
    close: () => {clearInterval(monitor);organizationQueue.close();db.close();},
  };
}

