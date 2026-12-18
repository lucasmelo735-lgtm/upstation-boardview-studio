import {join,resolve,relative,isAbsolute} from 'node:path';
import {plateIdentity,identityPathFields,isPhysicalLayout,compatibleRevisions} from './plate-identity.mjs';
import {mergeArchiveOrigins} from './archive-provenance.mjs';
import {documentKind} from './catalog.mjs';
function segment(v){if(typeof v!=='string'||!v.trim()||/[<>:"/\\|?*\x00-\x1f]/.test(v)||/^\.{1,2}$/.test(v)||/[. ]$/.test(v)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(v))throw Error('Invalid folder segment');return v;}
export function planOrganization(entries,root){const proposed=[],unclassified=[],destinations=new Set();for(const e of entries){if(e.identity?.status!=='confirmed'||!e.identity.evidence?.length){unclassified.push(e.path);continue;}try{const i=e.identity,folder=join(resolve(root),...['manufacturer','boardCode','revision'].map(k=>segment(i[k]))),destination=join(folder,segment(e.name));const rel=relative(resolve(root),destination);if(rel.startsWith('..')||isAbsolute(rel))throw Error('Outside library');const key=destination.toLowerCase();if(destinations.has(key))throw Error('Destination conflict');destinations.add(key);proposed.push({source:e.path,destination,sha256:e.sha256,action:'copy-only',requiresApproval:true});}catch(error){unclassified.push({path:e.path,error:error.message});}}return {proposed,unclassified};}

export async function copyPlannedFile(item, root) {
  const { mkdir, open, realpath, unlink } = await import('node:fs/promises');
  const { createHash } = await import('node:crypto');
  const { dirname } = await import('node:path');
  const { pipeline } = await import('node:stream/promises');
  const { Transform } = await import('node:stream');
  const folder = dirname(item.destination);
  const subfolder = relative(root, folder);
  if (!subfolder || isAbsolute(subfolder) || subfolder.split(/[\\/]/).some(part => part === '..')) throw Error('Destino fora da biblioteca');
  let current = root;
  for (const part of subfolder.split(/[\\/]/)) {
    current = join(current, part);
    await mkdir(current).catch(error => { if (error.code !== 'EEXIST') throw error; });
    if (relative(current, await realpath(current)) !== '') throw Error('Destino redirecionado');
  }
  if(relative(item.source,await realpath(item.source))!=='')throw Error('Origem redirecionada');
  const source = await open(item.source, 'r');
  let destination;
  try {
    destination = await open(item.destination, 'wx');
    const hash = createHash('sha256');
    await pipeline(source.createReadStream(), new Transform({
      transform(bytes, _, callback) { hash.update(bytes); callback(null, bytes); },
    }), destination.createWriteStream());
    if (hash.digest('hex') !== item.sha256) throw Error('Origem alterada. Atualize o catálogo.');
  } catch (error) {
    if (destination) {
      await destination.close();
      await unlink(item.destination);
    }
    throw error;
  } finally {
    await source.close();
  }
}

 // Batch import uses confirmed identity and a canonical naming convention.
export function planBatchImport(entries, identity, root) {
  if(identity?.status!=='confirmed'||!Array.isArray(identity.evidence)||!identity.evidence.length||!identity.evidence.every(v=>typeof v==='string'&&v.trim()))throw Error('Confirme a identificação e evidência');
  let folder;
  if(isPhysicalLayout(identity.layout)||identity.family!==undefined){
    identity={...plateIdentity(identity),status:'confirmed',evidence:identity.evidence};
    folder=join(resolve(root),...identityPathFields(identity.layout).map(k=>segment(identity[k])));
  }else{
    // Legacy callers and manifests remain readable; new UI submits layout 3.
    if(!['Notebooks','Consoles','Outros'].includes(identity.category))throw Error('Categoria inválida');
    const models=[...new Set([...(Array.isArray(identity.models)?identity.models:[]),...(typeof identity.model==='string'?identity.model.split(/[;\n]/):[])].filter(v=>typeof v==='string').map(v=>v.trim()).filter(Boolean))];
    if(models.length>50||models.some(v=>v.length>500))throw Error('Modelos inválidos');
    identity={...identity,manufacturer:identity.manufacturer?.trim()||'Fabricante não informado',revision:identity.revision?.trim()||'Revisão não informada',models,model:models.join('; ')};
    folder=join(resolve(root),...['category','manufacturer','boardCode','revision'].map(k=>segment(identity[k])));
  }
  const seen=new Map(), names=new Set(), duplicates=[], proposed=[];
  for(const e of entries){
    if(!/^[a-f0-9]{64}$/.test(e.sha256)||!isAbsolute(e.path))throw Error('Origem inválida');

    const ext=e.name.match(/\.[a-z0-9]+$/i)?.[0].toLowerCase();
    if(!ext||!['schematic','boardview'].includes(e.kind)||documentKind(e.name)!==e.kind)throw Error('Formato inválido');
    const prior=seen.get(e.kind+':'+e.sha256);
    if(prior){if(isPhysicalLayout(identity.layout)&&!compatibleRevisions(prior.revision,e.confirmedRevision||identity.revision))throw Error('Revisões divergentes dos arquivos idênticos');duplicates.push(e.path);prior.sources=[...new Set([...prior.sources,e.path])];const origins=mergeArchiveOrigins(e.sha256,prior.archiveOrigins,e.archiveOrigins);if(origins.length)prior.archiveOrigins=origins;continue;}
    const base=e.kind==='schematic'?'Esquema':'Boardview';
    let name=base+ext,n=2;
    while(names.has(name.toLowerCase()))name=base+'-'+n+++ext;
    names.add(name.toLowerCase());
    const origins=mergeArchiveOrigins(e.sha256,e.archiveOrigins);
    const item={source:e.path,sources:[e.path],...(origins.length?{archiveOrigins:origins}:{}),destination:join(folder,name),sha256:e.sha256,kind:e.kind,...(isPhysicalLayout(identity.layout)?{revision:e.confirmedRevision||identity.revision}:{}),action:'copy-only',requiresApproval:true};proposed.push(item);seen.set(e.kind+':'+e.sha256,item);
  }
  return {folder,proposed,duplicates,identity};
}
