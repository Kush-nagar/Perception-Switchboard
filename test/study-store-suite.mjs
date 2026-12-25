// Shared tests for any StudyStore. Call storeSuite(name, open) from a *.test.mjs file.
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
  assert.equal(await store.setPredictions(id,[1],[]),true);
  assert.equal(await store.setPredictions(id,[2],[]),false,'someone else changed them first');
  const frozen={...study,status:'frozen',predictions_sha:stimulus,frozen_at:new Date(0).toISOString()};
  assert.equal(await store.freeze(frozen,[1],[]),false);
  assert.equal(await store.freeze(frozen,[1],[1]),true);
  assert.equal(await store.freeze(frozen,[1],[1]),false);
  assert.equal(await store.setPredictions(id,[],[1]),false);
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
 test(name+' keeps lists balanced under parallel claims, keeps media bytes and refuses late answers',async t=>{
  const store=await open(t),id='sstoretest02',stimulus='b'.repeat(64),sha='c'.repeat(64),data=Buffer.from([0,1,254,255]);
  const study={id,status:'draft',lists:[[stimulus],[stimulus],[stimulus]],stimuli:[stimulus],questions:['inviting'],seed:1,predictions_sha:null,frozen_at:null};
  await store.createStudy({study,stimuli:[{id:stimulus}],conditions:{},places:4,media:[{sha,type:'image/png',data}]});
  const media=await store.getMedia(sha);
  assert.equal(media.type,'image/png');
  assert.deepEqual(Buffer.from(media.data),data);
  assert.equal(await store.getMedia(stimulus),null);
  assert.ok((await store.listStudies()).some(s=>s.id===id));
  await store.freeze({...study,status:'frozen',predictions_sha:stimulus,frozen_at:new Date(0).toISOString()},[],[]);
  const claim=(i,now=1)=>store.claim(id,{code:'PERSON'+i,handle:String(i).padStart(32,'d'),now,stale:now-10});
  const places=await Promise.all(Array.from({length:15},(_,i)=>claim(i)));
  assert.equal(places.filter(p=>p==='full').length,3);
  const {participants}=await store.results(id);
  for(const list of [0,1,2])assert.equal(participants.filter(p=>p.list===list).length,4);
  const [active,gone]=participants.map(p=>p.code);
  await store.seen(active,20);
  await claim(20,25);
  assert.equal((await store.participant({code:active})).dropped,false);
  assert.equal((await store.participant({code:gone})).dropped,true);
  const response={study:id,participant:active,list:participants[0].list,position:0,stimulus,answers:{inviting:5},audio_ok:true,ms:1};
  assert.equal(await store.saveAnswer({...response,participant:gone},26),'gone');
  assert.equal(await store.saveAnswer({...response,participant:'NOBODY'},26),'gone');
  await store.close(id);
  assert.equal(await store.saveAnswer(response,27),'closed');
  assert.equal(await claim(21,27),'closed');
 });
}
