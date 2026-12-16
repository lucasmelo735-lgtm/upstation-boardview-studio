import {join,resolve,relative,isAbsolute} from 'node:path';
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
