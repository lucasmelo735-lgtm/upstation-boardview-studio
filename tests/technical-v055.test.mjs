import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBoard } from '../formats.js';
import { comparisonTarget } from '../comparison.js';
import { closedOutlineLoops } from '../board-surface.js';
import { validateBackupRecords } from '../technical-store.js';
import { syntheticBoard } from './fixtures.mjs';

test('comparison targets only an exact and unique original reference, pad or NET',()=>{
 const board=parseBoard(syntheticBoard,'synthetic.bdv');
 assert.equal(comparisonTarget(board,'R1').kind,'part');
 assert.equal(comparisonTarget(board,'r1.1').kind,'pad');
 assert.equal(comparisonTarget(board,'VCC').kind,'net');
 assert.equal(comparisonTarget(board,'VC'),null);
 board.nets.set(999,'R1');assert.equal(comparisonTarget(board,'R1'),null);
});
test('only closed file outlines become PCB surfaces',()=>{
 const seg=(x,y,x2,y2)=>({x,y,x2,y2});
 const edges=[seg(0,0,1,0),seg(1,0,1,1),seg(1,1,0,1),seg(0,1,0,0)];
 assert.equal(closedOutlineLoops(edges).length,1);
 assert.equal(closedOutlineLoops(edges.slice(0,3)).length,0);
 assert.equal(closedOutlineLoops([...edges,seg(0,0,2,2)]).length,0);
});
test('portable backup rejects foreign keys, duplicate keys and mismatched board hashes',()=>{
 const hash='a'.repeat(64),key='upstation-notes:'+hash;
 const record={key,value:[{id:'one',kind:'components',target:'R1',text:'synthetic note'}]};
 const wrap=records=>({schema:'upstation-technical-backup/v1',records,attachments:[]});
 assert.equal(validateBackupRecords(wrap([record])).length,1);
 assert.throws(()=>validateBackupRecords(wrap([record,record])));
 assert.throws(()=>validateBackupRecords(wrap([{key:'arbitrary-key',value:1}])));
 assert.throws(()=>validateBackupRecords(wrap([{key:'upstation-knowledge:'+hash,value:[{version:1,kind:'start-sequence',title:'synthetic',board:{sha256:'b'.repeat(64)},entries:[]}]}])));
});
