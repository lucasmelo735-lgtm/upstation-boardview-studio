import { parentPort, workerData } from 'node:worker_threads';
import { join } from 'node:path';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { openLibrary } from './library.mjs';

const config = join(workerData, 'sources.json');
let sources = [];
try {
  sources = JSON.parse(await readFile(config, 'utf8'));
  if (!Array.isArray(sources)) throw Error('Configuração de fontes inválida');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
let saving = Promise.resolve();
const api = openLibrary(join(workerData, 'catalog.sqlite'), {
  getSources: () => structuredClone(sources),
  saveSources(roots) {
    saving = saving.catch(() => {}).then(async () => {
      await writeFile(config + '.tmp', JSON.stringify(roots, null, 2), { mode: 0o600 });
      await rename(config + '.tmp', config);
      sources = roots;
    });
    return saving;
  },
  async loadPdf(data) {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const asset = folder => join(import.meta.dirname, '..', 'vendor', 'pdfjs', folder) + '/';
    const task = getDocument({
      data, isEvalSupported: false, enableXfa: false, useSystemFonts: false,
      cMapUrl: asset('cmaps'), cMapPacked: true, standardFontDataUrl: asset('standard_fonts'),
    });
    try { return await task.promise; }
    catch (error) { await task.destroy(); throw error; }
  },
});

parentPort.on('message', async ({ id, method, args }) => {
  try {
    const result = await api[method](...args);
    parentPort.postMessage({ id, result }, result?.bytes ? [result.bytes.buffer] : []);
  } catch (error) {
    parentPort.postMessage({ id, error: error.message });
  }
});
