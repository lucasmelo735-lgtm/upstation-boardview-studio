import {test} from 'node:test';
import assert from 'node:assert/strict';
import {proposeAssociation} from '../desktop/import-identity.mjs';
test('matching board code is only a candidate',()=>{
 const p=proposeAssociation({name:'LA-1234P_rev1.0.pdf'},{name:'LA1234P_rev1.0.cad'});
 assert.equal(p.status,'candidate');assert.equal(p.boardCode,'LA1234P');assert.equal(p.requiresConfirmation,true);
});
test('conflicting revisions require review',()=>{
 assert.equal(proposeAssociation({name:'EDM-044 rev1.pdf'},{name:'EDM-044 rev2.cad'}).status,'review');
});
test('unknown or ambiguous identity requires review',()=>{
 assert.equal(proposeAssociation({name:'unknown.pdf'},{name:'unknown.cad'}).status,'review');
 assert.equal(proposeAssociation({text:'EDM-044 EDM-033'},{name:'EDM-044.cad'}).status,'review');
});
