import { mkdir, readFile, rename, writeFile, unlink, readdir, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

const recordTypes = new Set(['measurements', 'mapping', 'diagnostic', 'notes', 'markers', 'injection', 'knowledge', 'repair-history','highlights','repair-cases','repair-session','favorites','technical','technical-activity']);
export function openRecords(userData) {
  const base = join(userData, 'records');
  const pending = new Map();

  function recordPath(hash, type) {
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash) || !recordTypes.has(type)) {
      throw Error('Registro técnico inválido');
    }
    return join(base, hash, type + '.json');
  }
  return {
    async read(hash, type) {
      const path = recordPath(hash, type);
      try {
        const value = JSON.parse(await readFile(path, 'utf8'));
        if (value.board?.sha256 !== hash) throw Error('Hash do registro técnico divergente');
        return value;
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
    async listRepairBoards() {
      let dirs;try{dirs=await readdir(base,{withFileTypes:true});}catch(e){if(e.code==='ENOENT')return [];throw e;}
      const hashes=[];
      for(const d of dirs)if(d.isDirectory()&&/^[a-f0-9]{64}$/.test(d.name)){
        try{if((await stat(recordPath(d.name,'repair-cases'))).isFile())hashes.push(d.name);}catch(e){if(e.code!=='ENOENT')throw e;}
      }
      return hashes;
    },
    async readRepairJournal(hash) {
      // Do not import missing mirrored records as a side effect of browsing history.
      const types=['repair-cases','technical-activity','technical','measurements'];
      const data={};for(const type of types){
        const path=recordPath(hash,type);
        try{const value=JSON.parse(await readFile(path,'utf8'));if(value.board?.sha256!==hash)throw Error('Hash do registro técnico divergente');data[type]=value;}
        catch(e){if(e.code!=='ENOENT')throw e;}
      }
      return data;
    },
    async listBackups(hash, type) {
      recordPath(hash, type);
      const slot = join(userData, 'record-backups', hash, type);
      const versions = [];
      for (let version = 1; version <= 5; version++) {
        try {
          const value = JSON.parse(await readFile(slot + '.' + version + '.json', 'utf8'));
          if (value.board?.sha256 !== hash) throw Error('Hash do backup divergente');
          versions.push({ version, value });
        } catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
      return versions;
    },
    async write(hash, type, value) {
      const path = recordPath(hash, type);
      if (typeof value !== 'string' || value.length > 16 * 1024 * 1024 || JSON.parse(value).board?.sha256 !== hash) {
        throw Error('Conteúdo do registro técnico inválido');
      }
      const task = (pending.get(path) ?? Promise.resolve()).catch(() => {}).then(async () => {
        await mkdir(join(base, hash), { recursive: true });
        const temporary = path + '.' + randomUUID() + '.tmp';
        await writeFile(temporary, value, { flag: 'wx', mode: 0o600 });
        try {
          let previous;
          try { previous = await readFile(path, 'utf8'); }
          catch (error) { if (error.code !== 'ENOENT') throw error; }
          if (previous === value) return;
          if (previous !== undefined) {
            const snapshot = JSON.parse(previous);
            if (snapshot.board?.sha256 !== hash) throw Error('Hash do registro anterior divergente');
            const backupDir = join(userData, 'record-backups', hash);
            await mkdir(backupDir, { recursive: true });
            const slot = join(backupDir, type);
            for (let i = 4; i >= 1; i--) {
              try { await rename(slot + '.' + i + '.json', slot + '.' + (i + 1) + '.json'); }
              catch (error) { if (error.code !== 'ENOENT') throw error; }
            }
            const backupTemp = slot + '.' + randomUUID() + '.tmp';
            try {
              await writeFile(backupTemp, previous, { flag: 'wx', mode: 0o600 });
              await rename(backupTemp, slot + '.1.json');
            } finally { await unlink(backupTemp).catch(() => {}); }
          }
          await rename(temporary, path);
        } finally { await unlink(temporary).catch(() => {}); }
      });
      pending.set(path, task);
      try { await task; }
      finally { if (pending.get(path) === task) pending.delete(path); }
    },
  };
}
