import test from 'node:test';
import assert from 'node:assert/strict';
import {isStudyReady} from '../library/ready.mjs';
test('a placeholder or a missing item is not ready for a study',()=>{
 const item={id:'store',file:'store.webp',sha256:'0'.repeat(64),source:'made up',license:'made up',approved_by:'made up'};
 assert.equal(isStudyReady(item),true);assert.equal(isStudyReady({...item,placeholder:false}),true);
 assert.equal(isStudyReady({...item,placeholder:true}),false);
 assert.equal(isStudyReady(undefined),false);assert.equal(isStudyReady(null),false);
});
