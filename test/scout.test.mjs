// Every prediction here is made up. Nothing in this file uses the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {problems,sha256,spread,stimulusId} from '../contracts/index.mjs';
import {createStudyApp} from '../server.mjs';
import {main,pick} from '../tools/scout.mjs';

const stim=(scene,global={},{track=null,regions=[]}={})=>{
 const recipe={version:2,global:{light:0,heat:0,color:0,contrast:0,...global},regions};
 const f={scene,source_sha:sha256(scene),recipe,track,track_sha:track&&sha256(track),render_sha:sha256(scene+JSON.stringify(recipe)),renderer:'2.0.0'};
 return {id:stimulusId(/** @type {any} */(f)),...f};
};
/** Everyone chooses one of the two ratings around the mean. */
const says=(viewer,s,mean,more={})=>{
 const dist=Array(10).fill(0),low=Math.floor(mean),up=Math.round((mean-low)*100);
 dist[low-1]=100-up;if(up)dist[low]=up;
 return {stimulus:s.id,viewer,heard_audio:false,prompt_version:'v1',repeat:0,question:'inviting',dist,...spread(dist),place_visible:true,reason:'Made up.',ms:1,cached:false,...more};
};
/** 3 scenes with 20 edits each. On light 80 and more both viewers predict +2, on light -80 they contradict each other, else they see almost nothing. */
function world(){
 const stimuli=[],kind=new Map();
 for(const scene of ['one','two','three']){
  const add=(g,k)=>{const s=stim(scene,g);stimuli.push(s);kind.set(s.id,k)};
  add({},'source');
  for(const heat of [-60,-20,20,60]){add({light:80,heat},'agree');add({light:-80,heat},'differ');for(const color of [-40,0,40])add({heat,color,contrast:50},'dull')}
 }
 const guess={source:[5,5],agree:[7,7.1],differ:[7,3],dull:[5.1,5.2]};
 const predictions=stimuli.flatMap(s=>['fake:a','fake:b'].map((v,i)=>says(v,s,guess[kind.get(s.id)][i])));
 return {stimuli,predictions,kind};
}

test('thirds: disagreement, confident agreement, and a random draw from the whole pool',()=>{
 const w=world();let extreme=0;
 for(let seed=0;seed<30;seed++){
  const r=pick({...w,n:9,seed}),of=reason=>r.picks.filter(p=>p.reason===reason).map(p=>w.kind.get(p.stimulus));
  assert.deepEqual(of('disagreement'),['differ','differ','differ']);
  assert.deepEqual(of('agreement'),['agree','agree','agree']);
  assert.equal(of('random').length,3);
  extreme+=of('random').filter(k=>k!=='dull').length;
  assert.equal(new Set(r.picks.map(p=>p.stimulus)).size,9);
  assert.deepEqual(r.picks,pick({...w,n:9,seed}).picks);
  assert.deepEqual(r.picks.map(p=>p.stimulus),r.picks.map(p=>p.stimulus).sort(),'the order gives no reason away');
  for(const p of r.picks)assert.equal(w.kind.get(r.sources[p.scene]),'source');
 }
 // 24 of the 60 candidates are not dull, so 36 of 90 draws. After the other two thirds had taken theirs it would be fewer.
 assert.ok(extreme>22&&extreme<50,String(extreme));
 assert.equal(pick({...w,n:11}).picks.filter(p=>p.reason==='random').length,5);
});

test('the random third does not depend on any prediction',()=>{
 const w=world(),random=r=>r.picks.filter(p=>p.reason==='random').map(p=>p.stimulus);
 const swapped=w.predictions.map(p=>({...p,viewer:p.viewer==='fake:a'?'fake:b':'fake:a',dist:p.dist.toReversed(),...spread(p.dist.toReversed())}));
 assert.deepEqual(random(pick({...w,n:9})),random(pick({...w,predictions:swapped,n:9})));
});

test('near-duplicates are left out, also of the unedited picture',()=>{
 const w=world(),region=light=>[{mask:'windows',light,heat:0}];
 const extra=[stim('one',{light:85,heat:-60}),stim('one',{light:5}),stim('one',{},{regions:region(10)}),stim('one',{},{regions:region(60)}),stim('one',{},{regions:region(70)})];
 const predictions=[...w.predictions,...extra.flatMap(s=>['fake:a','fake:b'].map(v=>says(v,s,5)))];
 const pool=pick({stimuli:[...w.stimuli,...extra],predictions,n:9}).pool.map(c=>c.stimulus);
 assert.equal(pool.length,61);
 const twin=w.stimuli.find(s=>s.scene==='one'&&s.recipe.global.light===80&&s.recipe.global.heat===-60);
 assert.equal([extra[0].id,twin.id].filter(id=>pool.includes(id)).length,1);
 assert.ok(!pool.includes(extra[1].id)&&!pool.includes(extra[2].id));
 assert.equal([extra[3].id,extra[4].id].filter(id=>pool.includes(id)).length,1);
});

test('a viewer that did not hear a track has no vote on it, and one maker is one vote',()=>{
 const w=world(),sound=stim('one',{},{track:'made-up-track'});
 const deaf=[...w.predictions,says('fake:a',sound,9,{heard_audio:true}),says('fake:b',sound,5)];
 const at=(predictions,id)=>pick({stimuli:[...w.stimuli,sound],predictions,n:9}).pool.find(c=>c.stimulus===id);
 assert.deepEqual([at(deaf,sound.id).effect,at(deaf,sound.id).disagreement],[null,null]);
 const both=[...w.predictions,says('fake:a',sound,9,{heard_audio:true}),says('fake:b',sound,5,{heard_audio:true})];
 assert.equal(at(both,sound.id).disagreement,4);
 // Two models of one maker that contradict each other are one opinion: 7 and 3 make 5.
 const s=w.stimuli.find(x=>w.kind.get(x.id)==='differ');
 const family=w.predictions.map(p=>({...p,viewer:p.viewer==='fake:a'?'fake:nvidia/nemotron-x':'fake:nvidia/omni-y'})),third=w.stimuli.map(x=>says('fake:c',x,w.kind.get(x.id)==='agree'?7:5));
 assert.equal(pick({stimuli:w.stimuli,predictions:[...family,...third],n:3,seed:1}).pool.find(c=>c.stimulus===s.id).disagreement,0);
 assert.throws(()=>pick({stimuli:w.stimuli,predictions:family,n:3}),/at least two makers/);
});

test('a rating of a viewer that can\'t see a place is never used',()=>{
 const w=world(),at=(predictions,id)=>pick({stimuli:w.stimuli,predictions,n:3,seed:1}).pool.find(c=>c.stimulus===id);
 const [s,other]=w.stimuli.filter(x=>x.scene==='one'&&w.kind.get(x.id)==='differ'),source=w.stimuli.find(x=>x.scene==='one'&&w.kind.get(x.id)==='source');
 const blind=(viewer,id)=>w.predictions.map(p=>p.viewer===viewer&&p.stimulus===id?{...p,place_visible:false}:p);
 assert.equal(at(w.predictions,s.id).disagreement,4);
 // In the edit: no vote on this edit. In the unedited picture: no vote on any edit of the scene.
 assert.deepEqual([at(blind('fake:a',s.id),s.id).effect,at(blind('fake:a',s.id),s.id).disagreement,at(blind('fake:a',s.id),other.id).disagreement],[null,null,4]);
 assert.deepEqual([s,other].map(x=>at(blind('fake:b',source.id),x.id).disagreement),[null,null]);
 // One "no" in several repeats is enough.
 const twice=w.predictions.flatMap(p=>[p,{...p,repeat:1,place_visible:!(p.viewer==='fake:a'&&p.stimulus===s.id)}]);
 assert.deepEqual([at(twice,s.id).effect,at(twice,other.id).disagreement],[null,4]);
 // Two others still disagree without it, and it never counts as a reason to pick.
 const third=w.stimuli.map(x=>says('fake:c',x,{source:5,agree:7,differ:6,dull:5}[w.kind.get(x.id)]));
 assert.equal(at([...blind('fake:a',s.id),...third],s.id).disagreement,3);
 const none=pick({stimuli:w.stimuli,predictions:w.predictions.map(p=>({...p,place_visible:p.stimulus!==source.id})),n:6});
 assert.ok(none.picks.filter(p=>p.reason!=='random').every(p=>p.scene!=='one'));
});

test('ratings of people, gaps and wrong input are refused',()=>{
 const w=world(),n=9;
 const rating={study:'s',participant:'made-up',list:0,position:0,stimulus:w.stimuli[1].id,answers:{inviting:6},audio_ok:true,ms:16000};
 assert.throws(()=>pick({...w,predictions:[...w.predictions,rating],n}),/not a prediction of a viewer/);
 assert.throws(()=>pick({...w,predictions:[...w.predictions.slice(1),{...w.predictions[0],human_mean:4}],n}),/not a prediction of a viewer/);
 assert.throws(()=>pick({...w,predictions:w.predictions.slice(1),n}),/no answer for 1 of 63/);
 assert.throws(()=>pick({...w,predictions:[...w.predictions,w.predictions[0]],n}),/twice/);
 assert.throws(()=>pick({...w,predictions:[...w.predictions,{...w.predictions[0],repeat:1,prompt_version:'v2'}],n}),/mixes prompt versions/);
 assert.throws(()=>pick({...w,predictions:[...w.predictions,{...w.predictions[0],repeat:1}],n}),/more repeats for some/);
 assert.throws(()=>pick({...w,stimuli:w.stimuli.slice(1),n}),/No unedited silent picture.*one/);
 assert.throws(()=>pick({...w,n:2}),/at least 3/);
 assert.throws(()=>pick({...w,n:9,seed:-1}),/--seed/);
 // Never filled up with something that does not fit the reason.
 assert.throws(()=>pick({...w,n:45}),/Only \d+ candidates for "(dis)?agreement", 15 needed/);
});

test('the command: panel members only, no second draw into the same file, simulated data is labelled',async t=>{
 const data=mkdtempSync(join(tmpdir(),'scout-')),w=world(),lines=[],set=join(data,'set.json'),file=join(data,'set.predictions.json');
 t.after(()=>rmSync(data,{recursive:true,force:true}));
 const write=list=>writeFileSync(file,JSON.stringify(list)),run=(argv,members=[])=>main(['--set',set,...argv],{data,members:()=>members,log:x=>lines.push(x)});
 writeFileSync(set,JSON.stringify({stimuli:w.stimuli}));write(w.predictions);
 const made=await run(['--pick','9']),out=join(data,'scout','picks.json');
 assert.ok(made.simulated&&lines.some(l=>l.startsWith('SIMULATED')));
 assert.ok(lines.some(l=>/^Warning: these picks cover [123] scenes.*fewer than 10 trials/.test(l)));
 assert.deepEqual(JSON.parse(readFileSync(out,'utf8')).picks,made.picks);
 await run(['--pick','9']);
 await assert.rejects(run(['--pick','9','--seed','8']),/already holds other picks/);
 const real=w.predictions.map(p=>({...p,viewer:p.viewer==='fake:a'?'groq:qwen/x':'gemini:gemini-x'})),outside=real.filter(p=>p.viewer[0]==='g').map(p=>({...p,viewer:'openrouter:nvidia/nemotron-x'}));
 write([...real,...outside.slice(0,63)].filter((p,i,all)=>all.findIndex(q=>q.viewer===p.viewer&&q.stimulus===p.stimulus)===i));
 const next=await run(['--pick','9','--out',join(data,'real.json')],['groq:qwen/x','gemini:gemini-x']);
 assert.deepEqual([next.viewers,next.simulated],[['gemini:gemini-x','groq:qwen/x'],false]);
 assert.ok(lines.some(l=>l==='Left out, not a member of the panel: openrouter:nvidia/nemotron-x'));
 await assert.rejects(run(['--pick','9','--out',join(data,'none.json')]),/at least two makers/);
 write([...real,...w.predictions]);
 await assert.rejects(run(['--pick','9'],['groq:qwen/x']),/mixed/);
});

test('a reason can neither travel with a study nor be fetched from the participant address',async()=>{
 const w=world(),s=w.stimuli[1];
 assert.deepEqual(problems('stimulus',s),[]);
 assert.notDeepEqual(problems('stimulus',/** @type {any} */({...s,reason:'agreement'})),[]);
 const study={id:'made-up',status:'draft',questions:['inviting'],seed:1,lists:[[s.id]],stimuli:[s.id],predictions_sha:null,frozen_at:null};
 assert.deepEqual(problems('study',study),[]);
 assert.notDeepEqual(problems('study',{...study,picks:[{stimulus:s.id,reason:'agreement'}]}),[]);
 const app=createStudyApp(':memory:');
 try{
  app.listen(0,'127.0.0.1');await once(app,'listening');
  for(const path of ['/data/scout/picks.json','/study/data/scout/picks.json','/scout/picks.json','/api/study/picks','/tools/scout.mjs'])
   assert.equal((await fetch(`http://127.0.0.1:${app.address().port}${path}`)).status,404,path);
 }finally{await app[Symbol.asyncDispose]()}
});
