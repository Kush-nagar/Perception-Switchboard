import test from 'node:test';
import assert from 'node:assert/strict';

/** @param {string} name @param {(t:any)=>import('../server/study/store.mjs').Awaitable<import('../server/study/store.mjs').StudyStore>} open */
export function storeSuite(name,open){
 test(name+' study lifecycle, expiry, retries and erasure',async t=>{
  const store=await open(t),id='sstoretest01',stimulus='a'.repeat(64);
  const study={id,status:'draft',lists:[[stimulus],[stimulus]],stimuli:[stimulus],questions:['inviting'],seed:1,predictions_sha:null,frozen_at:null};
  const bundle={study,stimuli:[{id:stimulus}],conditions:{},places:1,media:[]};
  const claim=(code,now=1)=>store.claim(id,{code,handle:code.padStart(32,'0'),now,stale:now-10});
  assert.equal(await store.createStudy(bundle),true);
  assert.equal(await store.createStudy(bundle),false);
  assert.equal(await claim('AAAAAA'),'closed');
  assert.equal(await store.setPredictions(id,[]),true);
  const frozen={...study,status:'frozen',predictions_sha:stimulus,frozen_at:new Date(0).toISOString()};
  assert.equal(await store.freeze(frozen,[]),true);
  assert.equal(await store.freeze(frozen,[]),false);
  assert.equal(await store.setPredictions(id,[]),false);
  assert.deepEqual(await claim('AAAAAA'),{list:0});
  assert.deepEqual(await claim('BBBBBB'),{list:1});
  assert.equal(await claim('CCCCCC'),'full');
  const response={study:id,participant:'AAAAAA',list:0,position:0,stimulus,answers:{inviting:5},audio_ok:true,ms:1};
  assert.equal(await store.saveAnswer({...response,position:1},2),'order');
  assert.equal(await store.saveAnswer(response,2),'created');
  assert.deepEqual(await claim('CCCCCC',20),{list:1});
  assert.equal((await store.participant({code:'BBBBBB'})).dropped,true);
  assert.equal((await store.participant({code:'AAAAAA'})).dropped,false);
  assert.equal(await store.withdraw('CCCCCC'),true);
  assert.deepEqual(await claim('DDDDDD',21),{list:1});
  assert.equal(await store.close(id),true);
  assert.equal(await store.saveAnswer({...response,ms:4},22),'same');
  assert.equal(await store.saveAnswer({...response,audio_ok:false},22),'conflict');
  assert.deepEqual((await store.results(id)).responses,[response]);
  assert.equal(await store.withdraw('AAAAAA'),true);
  assert.equal(await store.withdraw('BBBBBB'),true);
  assert.deepEqual((await store.results(id)).responses,[]);
 });
}
