import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rename, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLibrary } from '../desktop/library.mjs';
import { syntheticBoard, syntheticPdf } from './fixtures.mjs';

test('SQLite indexes local documents and retains unavailable sources, verified copies and provenance', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'upstation-library-'));
  const source = join(dir, 'course');
  const output = join(dir, 'organized');
  const db = join(dir, 'catalog.sqlite');
  let sources = [];
  const options = {
    getSources: () => structuredClone(sources),
    saveSources: roots => { sources = roots; },
    loadPdf: async data => {
      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      return getDocument({
        data, isEvalSupported: false,
        standardFontDataUrl: join(import.meta.dirname, '../vendor/pdfjs/standard_fonts') + '/',
      }).promise;
    },
  };
  let api;
  try {
    await mkdir(source);
    await mkdir(output);
    const board = join(source, 'PS5 EDM-044 REV 1.bdv');
    await writeFile(board, syntheticBoard);
    await writeFile(join(source, 'schematic.pdf'), syntheticPdf());
    await writeFile(join(source, 'possible.rom'), 'synthetic');
    await writeFile(join(source, 'possible-copy.bin'), 'synthetic');
    api = openLibrary(db, options);
    await api.addSources([source], 'course');
    const first = await api.scan();
    assert.equal(first.added, 4);
    assert.equal(first.indexErrors, 0);
    assert.equal(first.duplicates, 1);
    assert.equal(api.search('binary').length, 2);
    const rows = api.search('VCC');
    assert.deepEqual(rows.map(row => row.matchKind).sort(), ['net', 'pdf-text']);
    const pcb = rows.find(row => row.matchKind === 'net');
    assert.equal(pcb.boardCode, 'EDM-044');
    assert.equal(pcb.revision, '1');
    assert.deepEqual(Buffer.from((await api.readDocument(pcb.id, null)).bytes), syntheticBoard);
    const identity = { status: 'confirmed', manufacturer: 'Synthetic', model: 'Test', boardCode: 'EDM-044', revision: '1', evidence: ['fixture'] };
    const plan = await api.planCopy(pcb.id, identity, output);
    assert.deepEqual(await readdir(output), []);
    const dest = await api.copyDocument(pcb.id, identity, output, plan);
    assert.deepEqual(await readFile(dest), syntheticBoard);
    assert.deepEqual(await readFile(board), syntheticBoard);
    await assert.rejects(api.copyDocument(pcb.id, identity, output, plan), { code: 'EEXIST' });
    const folder = join(output, 'Synthetic', 'EDM-044', '1');
    const json = (await readdir(folder)).find(name => name.endsWith('.json'));
    assert.equal(JSON.parse(await readFile(join(folder, json))).sources[0].sha256, pcb.sha256);
    await rename(source, source + '-temporarily-offline');
    assert.equal((await api.scan()).unavailable, 4);
    assert.equal((await api.scan()).removed, 0);
    api.close();
    api = openLibrary(db, options);
    assert.equal(api.search('EDM-044')[0].change, 'unavailable');
    await rename(source + '-temporarily-offline', source);
    await api.scan();
    await writeFile(board, Buffer.concat([syntheticBoard, Buffer.from('\r\n')]));
    await assert.rejects(api.readDocument(pcb.id, null), /alterado/);
    assert.equal((await api.scan()).modified, 1);
    assert.equal(api.search('EDM-044')[0].id, pcb.id);
  } finally {
    api?.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('technical JSON is independent of the index and scoped to the board hash', async () => {
  const { openRecords } = await import('../desktop/records.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'upstation-records-'));
  try {
    const records = openRecords(dir);
    const hash = 'a'.repeat(64);
    const value = { board: { sha256: hash }, measurements: [{ pointId: 'p0', value: '3.3' }] };
    await records.write(hash, 'measurements', JSON.stringify(value));
    assert.deepEqual(await openRecords(dir).read(hash, 'measurements'), value);
    assert.equal(await records.read(hash, 'mapping'), null);
    await assert.rejects(records.read('../workspace', 'mapping'), /inválido/);
    await assert.rejects(records.write('b'.repeat(64), 'measurements', JSON.stringify(value)), /inválido/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
