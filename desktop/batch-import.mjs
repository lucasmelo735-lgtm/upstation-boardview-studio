import {realpath,stat,readFile,writeFile,readdir} from 'node:fs/promises';
import {basename,extname,dirname,relative,isAbsolute,join} from 'node:path';
import {createHash} from 'node:crypto';
import {identityHints,summarizeIdentityHints} from './import-identity.mjs';
import {planBatchImport,copyPlannedFile} from '../library/organize.mjs';
import {indexDocument} from '../library/index-content.mjs';
import {parseBoard} from '../formats.js';
import {hashFile} from '../library/duplicates.mjs';
import {isPhysicalLayout,compatibleRevisions} from '../library/plate-identity.mjs';
import {readEquipmentMetadata,writeCompatibleModels,sameEquipmentIdentity} from '../library/workspace.mjs';
import {mergeArchiveOrigins} from '../library/archive-provenance.mjs';
import {writeMirrorReceipt} from '../library/mirror-migration.mjs';
const extensions=new Set(['.cad','.brd','.pcb','.bv','.bvr','.bdv','.fz','.tvw','.cae','.gr','.f2b']);
export async function inspectBatch(paths,loadPdf){
 if(!Array.isArray(paths)||!paths.length||paths.length>50)throw Error('Selecione até 50 documentos do mesmo equipamento');
 const entries=[];
 for(const input of paths){
  const path=await realpath(input),name=basename(path),ext=extname(name).toLowerCase(),info=await stat(path);
  if(!info.isFile()||info.size>(ext==='.pdf'?256:100)*1024*1024||!(ext==='.pdf'||extensions.has(ext)))throw Error('Arquivo inválido: '+name);
  const kind=ext==='.pdf'?'schematic':'boardview',sha256=await hashFile(path);
  const entry={path,name,kind,sha256};
  let text='',warning='';
  try{if(info.size>100*1024*1024)throw Error('Conteúdo não indexado: PDF acima de 100 MiB');const records=await indexDocument(entry,{parseBoard,loadPdf});text=records.filter(x=>x.kind==='pdf-text').map(x=>x.text).join(' ').slice(0,2000000);}
  catch(e){warning=e.message;}
  entries.push({...entry,hints:identityHints({name,text}),warning});
 }
 return {entries,...summarizeIdentityHints(entries)};
}
// Check existing manifests during preview AND execution. Never change them to
// force a match. An incompatible folder must be reviewed or a new destination chosen.
export async function validateDestinationManifest(folder,identity){
 let names;
 try{names=await readdir(folder);}catch(e){if(e.code==='ENOENT')return null;throw e;}
 if(!names.some(n=>/^Identificacao(?:-complemento-[a-f0-9]{16})?\.json$/i.test(n)))return null;
 let metadata;
 try{metadata=await readEquipmentMetadata(folder);}catch(e){throw Error('Identificação da pasta de destino inválida: '+e.message+'. Confira a pasta no Explorador; nenhum arquivo foi alterado.');}
 if(!metadata)throw Error('Pasta de destino com complementos sem Identificacao.json. Revise a pasta antes de organizar.');
 if(!sameEquipmentIdentity(metadata.identity,identity)){
  const describe=i=>[i.category,i.manufacturer,i.family,i.boardCode,i.revision].filter(Boolean).join(' / ');
  throw Error('Conflito na pasta de destino. Encontrado: '+describe(metadata.identity)+'. Solicitado: '+describe(identity)+'. Escolha outra identificação/destino ou revise a pasta existente. Não será sobrescrito.');
 }
 return metadata;
}
export async function executeBatch(plan,root){
 const canonical=await realpath(root);
 if(relative(root,canonical)!=='')throw Error('Destino alterado');
 const manifest=join(plan.folder,'Identificacao.json');
 // Existing manifest must never be overwritten.
 const exists=async p=>{try{await stat(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}};
 for(const item of [...plan.proposed,...(plan.technicalCopies||[])])if(await exists(item.destination))throw Error('Destino já existe: '+item.destination);
 // A duplicate used to avoid copying must still be the exact destination
 // file at the moment we record its identity/provenance.
 for(const item of plan.existingDuplicates||[])if(relative(item.existing,await realpath(item.existing))!==''||dirname(item.existing)!==plan.folder||await hashFile(item.existing)!==item.sha256)throw Error('Duplicado no destino alterado; revise novamente');
 const metadata=await validateDestinationManifest(plan.folder,plan.identity);
 const prior=metadata?.primary,priorDocs=new Map(metadata?.docs),priorModels=new Set(metadata?.identity.models||[]);
 const collectModels=m=>{for(const v of [...(Array.isArray(m.models)?m.models:[]),...(typeof m.model==='string'?m.model.split(';'):[])])if(typeof v==='string'&&v.trim())priorModels.add(v.trim());};
 const previousCount=priorModels.size;collectModels(plan.identity);
 if(priorModels.size>50||[...priorModels].some(v=>v.length>500))throw Error('Modelos inválidos');
 const copied=[];
 try{
  const docs=[...plan.proposed,...(plan.existingDuplicates||[]).map(x=>({...x,destination:x.existing}))].map(x=>({name:basename(x.destination),kind:x.kind,sha256:x.sha256,source:x.source,sources:x.sources||[x.source],...(x.archiveOrigins?{archiveOrigins:x.archiveOrigins}:{}),...(isPhysicalLayout(plan.identity.layout)?{revision:x.revision??plan.identity.revision}: {})}));
  let added=0;
  // Revalidate every explicitly selected source, including repeated identical copies.
  for(const d of docs)for(const source of d.sources)if(relative(source,await realpath(source))!==''||await hashFile(source)!==d.sha256)throw Error('Origem alterada durante a organização');
  for(const d of docs){
   if(plan.archiveStaging){delete d.source;d.sources=[];}
   const prior=priorDocs.get(d.name.toLowerCase());
   if(prior&&(prior.sha256!==d.sha256||prior.kind!==d.kind||isPhysicalLayout(plan.identity.layout)&&!compatibleRevisions(prior.revision,d.revision)))throw Error('Documento existente incompatível; revise a identificação');
   if(!prior){priorDocs.set(d.name.toLowerCase(),d);added++;}
   else if(isPhysicalLayout(plan.identity.layout)){const sources=[...new Set([...(prior.sources||[]),prior.source,...d.sources].filter(Boolean))];const archiveOrigins=mergeArchiveOrigins(d.sha256,prior.archiveOrigins,d.archiveOrigins);if(sources.some(v=>!(prior.sources||[prior.source]).includes(v))||!prior.revision&&d.revision||archiveOrigins.length!==(prior.archiveOrigins||[]).length){priorDocs.set(d.name.toLowerCase(),{...prior,sources,revision:prior.revision||d.revision,...(archiveOrigins.length?{archiveOrigins}:{})});added++;}}
  }
  const newMetadata=isPhysicalLayout(plan.identity.layout)&&prior&&((plan.identity.observations&&!metadata.identity.observationList?.includes(plan.identity.observations))||(plan.identity.category&&!metadata.identity.categories?.includes(plan.identity.category)));
  let manifestWrite=null;
  if(added||newMetadata||prior&&!metadata.overridden&&priorModels.size>previousCount){
   const record={...prior,...plan.identity,evidence:[...new Set([...(prior?.evidence??[]),...plan.identity.evidence])],models:[...priorModels],model:[...priorModels].join('; '),documents:[...priorDocs.values()]};
   const serialized=JSON.stringify(record,null,2);
   if(Buffer.byteLength(serialized)>2*1024*1024)throw Error('Manifesto excederia 2 MiB; revise a quantidade de procedências');
   if(prior){
    // Preserve the original manifest; supplemental records are immutable.
    const suffix=createHash('sha256').update(JSON.stringify(record)).digest('hex').slice(0,16);
    manifestWrite={path:join(plan.folder,'Identificacao-complemento-'+suffix+'.json'),serialized};
   }else manifestWrite={path:manifest,serialized};
  }
  for(const item of plan.proposed){await copyPlannedFile(item,canonical);copied.push(item.destination);}
  if(manifestWrite)await writeFile(manifestWrite.path,manifestWrite.serialized,{flag:'wx'});
  for(const item of plan.technicalCopies||[])await copyPlannedFile(item,canonical);
  await writeMirrorReceipt(plan.folder,plan.mirrorReceipts);
  if(metadata?.overridden&&priorModels.size>previousCount)await writeCompatibleModels(plan.folder,metadata,[...priorModels]);
 }catch(e){throw Error(e.message+'; cópias concluídas: '+copied.join(', '));}
 return {folder:plan.folder,copied,duplicates:plan.duplicates,technicalCopied:(plan.technicalCopies||[]).map(x=>x.destination),technicalWarnings:plan.technicalWarnings||[]};
}

