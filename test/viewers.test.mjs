// Every answer here is made up. Nothing in this file uses the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {promisify} from 'node:util';
import {crc32,deflateSync} from 'node:zlib';
import {problems,sha256,stimulusId} from '../contracts/index.mjs';
import {goals} from '../public/core/search.mjs';
import {neutral,toRecipe} from '../public/core/recipe.mjs';
import {loadViewers} from '../server/viewers/index.mjs';
import {cleanAudio,cleanImage} from '../server/viewers/media.mjs';
import {promptText,promptVersion,questions,readAnswer} from '../server/viewers/prompt.mjs';
import {openStore} from '../server/viewers/store.mjs';
import {beep,main as liveCheck} from '../tools/live-check.mjs';
import {main as scoreMain,score} from '../tools/score.mjs';

const chunk=(type,data)=>{
 const body=Buffer.concat([Buffer.from(type),data]),out=Buffer.alloc(body.length+8);
 out.writeUInt32BE(data.length);body.copy(out,4);out.writeUInt32BE(crc32(body),body.length+4);
 return out;
};
/** A 2 x 2 PNG whose own comment gives the experiment away. */
const png=(shade=200)=>{
 const head=Buffer.alloc(13);head.writeUInt32BE(2,0);head.writeUInt32BE(2,4);head[8]=8;head[9]=2;
 return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n','latin1'),chunk('IHDR',head),chunk('tEXt',Buffer.from('Title\0secret-scene welcoming eerie')),
  chunk('IDAT',deflateSync(Buffer.from([0,...Array(6).fill(shade),0,...Array(6).fill(shade)]))),chunk('IEND',Buffer.alloc(0))]);
};
/** A WAV with a title tag. */
const wav=()=>{
 const text=Buffer.from('INFOINAM\x0c\0\0\0tense-drone\0','latin1'),size=Buffer.alloc(4);size.writeUInt32LE(text.length);
 const b=Buffer.concat([beep(8000,1),Buffer.from('LIST'),size,text]);b.writeUInt32LE(b.length-8,4);
 return b;
};
const make=(image,audio,scene='secret-scene',track='tense-drone')=>{
 const f={scene,source_sha:'a'.repeat(64),recipe:toRecipe({...neutral,heat:73}),track:audio?track:null,track_sha:audio?sha256(audio):null,render_sha:sha256(image),renderer:'2.0.0'};
 return {id:stimulusId(/** @type {any} */(f)),...f};
};
const good=JSON.stringify({place_visible:true,reason:'Made-up answer.',dist:[0,0,5,10,20,30,20,10,5,0]});
const keys={PS_GEMINI_API_KEY:'key-gem-123',PS_GROQ_API_KEY:'key-groq-123',PS_OPENROUTER_API_KEY:'key-or-123'};
const real=['gemini','groq','openrouter','omni','ollama'],hearing=['gemini','omni','fake'];
const file=JSON.parse(readFileSync(new URL('../server/viewers/config.json',import.meta.url),'utf8')).viewers;
/** The reply each provider documents, around a given text. */
const wrap=(url,text,model=file.openrouter.model)=>url.includes('googleapis')?{candidates:[{content:{parts:[{text:'thinking',thought:true},{text}]}}],modelVersion:file.gemini.model}
 :url.includes('11434')?{model:file.ollama.model,message:{content:text}}
 :{model:url.includes('groq')?file.groq.model:model,choices:[{message:{content:text}}],usage:{cost:0}};
/** Viewers over a scripted provider. Each step is a text, or a function that returns a Response or throws. The last one repeats. */
function setup(/** @type {any[]} */steps=[good],options={}){
 const calls=[],naps=[],clock={now:Date.UTC(2026,11,25,12)};
 const request=async(url,init)=>{
  calls.push({url,init});
  const step=steps[Math.min(calls.length,steps.length)-1];
  return typeof step==='function'?step(url):Response.json(wrap(url,step,JSON.parse(init.body).model));
 };
 const store=options.store??openStore(':memory:');
 const viewers=loadViewers({env:keys,request:/** @type {any} */(request),store,now:()=>clock.now,sleep:async ms=>{naps.push(ms);clock.now+=ms},...options});
 return {viewers,calls,naps,clock,store};
}
const image=png(),audio=wav(),stimulus=make(image,audio),call={stimulus,image,audio};

test('every adapter returns a ViewerResult that keeps the contract',async()=>{
 const {viewers}=setup();
 for(const name of [...real,'fake']){
  const r=await viewers[name].ask(call);
  assert.deepEqual(problems('viewer-result',r),[],name);
  assert.equal(r.viewer,file[name].adapter+':'+file[name].model);
  assert.equal(r.heard_audio,hearing.includes(name));assert.equal(r.cached,false);
  if(name!=='fake')assert.deepEqual([r.mean,r.sd,r.reason],[6,1.45,'Made-up answer.']);
 }
});
test('no request holds a goal, a file name, a track label, a recipe or another score',async()=>{
 const {viewers,calls}=setup();
 for(const name of real)for(const question of Object.keys(questions))for(const s of [stimulus,make(image,null)]){
  // An earlier answer exists by now, and extra fields are offered. None may travel.
  await viewers[name].ask(/** @type {any} */({...call,stimulus:s,question,goal:'welcoming',file:'secret-scene.png',scores:[8.48]}));
 }
 assert.equal(calls.length,real.length*2*2-3*2,'only the viewers that hear ask again for the silent version');
 const banned=[...Object.keys(goals),'secret-scene','tense','calm','drone','.png','.wav','.webp','recipe','goal','target','8.48','1.45','made-up answer','mean','score',
  '73',stimulus.id,stimulus.render_sha,stimulus.track_sha,stimulus.source_sha];
 for(const {url,init} of calls){
  const body=JSON.parse(init.body),media=[];
  // Pull the media out, so that base64 letters cannot match by chance, and look inside them separately.
  const text=JSON.stringify(body,(k,v)=>{
   if(typeof v!=='string'||v.length<60||/\s/.test(v))return v;
   media.push(Buffer.from(v.replace(/^data:[^,]*,/,''),'base64').toString('latin1'));return '[media]';
  });
  const {Authorization:_,'x-goog-api-key':__,...headers}=init.headers;
  for(const part of [url,JSON.stringify(headers),text,...media])for(const word of banned)
   assert.ok(!part.toLowerCase().includes(word.toLowerCase()),`${new URL(url).host} was sent "${word}"`);
  assert.equal(media.length,(url.includes('googleapis')||body.model===file.omni.model)&&text.includes('sound')?2:1);
  assert.ok(!url.includes('key-'),'a key never belongs in an address');
 }
 const heard=calls.filter(c=>/audio\/wav|input_audio/.test(c.init.body));
 assert.deepEqual(heard.map(c=>JSON.parse(c.init.body).model??'gemini'),['gemini','gemini',file.omni.model,file.omni.model],'sound goes only to the viewers that hear');
});
test('the requests of gemini and groq are pinned: their scorecards and open runs depend on them',async()=>{
 const {viewers,calls}=setup();
 for(const name of ['gemini','groq'])for(const s of [stimulus,make(image,null)])for(const question of Object.keys(questions))await viewers[name].ask({...call,stimulus:s,question,fresh:true});
 const pin=host=>sha256(calls.filter(c=>c.url.includes(host)).map(c=>c.url+c.init.body).join('\n')).slice(0,16);
 assert.deepEqual([pin('googleapis'),pin('groq')],['dbfa752bc645445b','53a9220e5189ef1e'],'another request is another viewer: give the prompt a new version');
 // What a stored answer is found by.
 assert.deepEqual(['gemini','groq'].map(name=>viewers[name].key({stimulus,question:'inviting',repeat:0}).slice(0,16)),['691b89772a828cc5','cd116c81e46b6cc9']);
});
test('the prompt text is pinned to its version',()=>{
 const text=Object.keys(questions).flatMap(q=>[promptText(q,false),promptText(q,true)]).join('\n');
 assert.equal(promptVersion+' '+sha256(text).slice(0,16),'v1 9e8621424a73f623','changed wording needs a new promptVersion');
});
test('answers: near sums are scaled, others are refused, and the model never supplies the mean',()=>{
 const a=(dist,more={})=>readAnswer(JSON.stringify({place_visible:false,reason:'x',dist,mean:9,...more}));
 const near=a([0,0,5,10,20,30,20,10,5,4]);
 assert.ok(Math.abs(near.dist.reduce((s,x)=>s+x,0)-100)<1e-9);assert.notEqual(near.mean,9);assert.equal(near.place_visible,false);
 assert.equal(a([95,0,0,0,0,0,0,0,0,0]).dist[0],100);
 assert.throws(()=>a([0,0,5,10,20,30,20,10,5,6]),/sums to 106/);assert.throws(()=>a([0,0,5,10,20,30,20,9,0,0]),/sums to 94/);
 assert.throws(()=>a([50,50]),/10 counts/);assert.throws(()=>a([-5,5,100,0,0,0,0,0,0,0]),/10 counts/);
 assert.throws(()=>a([10,10,10,10,10,10,10,10,10,10],{place_visible:'yes'}),/place_visible/);
 assert.throws(()=>readAnswer(undefined),/not JSON/);assert.throws(()=>readAnswer('null'),/not JSON/);
 assert.equal(readAnswer('```json\n'+good+'\n```').mean,6);
});
test('an unusable answer is retried once, then recorded as failed and not asked again',async()=>{
 const once=setup(['no idea',good]);
 assert.equal((await once.viewers.groq.ask(call)).mean,6);assert.equal(once.calls.length,2);
 const never=setup(['no idea']);
 await assert.rejects(never.viewers.groq.ask(call),{kind:'failed'});
 await assert.rejects(never.viewers.groq.ask(call),{kind:'failed'});
 assert.equal(never.calls.length,2);assert.equal(never.viewers.groq.state({...call,question:'inviting',repeat:0}),'failed');
 await assert.rejects(never.viewers.groq.ask({...call,again:true}),{kind:'failed'});assert.equal(never.calls.length,4);
});
test('the cache key: picture, sound only if sent, question and repeat',async()=>{
 const {viewers:{groq,gemini},calls}=setup(),silent=make(image,null);
 await groq.ask(call);
 const same=await groq.ask({...call,stimulus:silent});
 assert.deepEqual([same.cached,same.stimulus,calls.length],[true,silent.id,1]);
 await groq.ask({...call,repeat:1});await groq.ask({...call,question:'bright'});
 const other=png(90);await groq.ask({...call,stimulus:make(other,audio),image:other});
 assert.equal(calls.length,4);
 await gemini.ask(call);await gemini.ask({...call,stimulus:silent});await gemini.ask(call);
 assert.equal(calls.length,6);
 await groq.ask({...call,fresh:true});assert.equal(calls.length,7);
});
test('a picture or sound that is not the one of the stimulus is never sent',async()=>{
 const {viewers,calls}=setup();
 await assert.rejects(viewers.groq.ask({...call,image:png(1)}),/not the one/);
 await assert.rejects(viewers.gemini.ask({...call,audio:null}),/not the one/);
 assert.equal(calls.length,0);
});
test('a call over the daily cap is refused before it is sent, and the next day starts anew',async()=>{
 const config={groq:{...file.groq,per_day:2,per_minute:9}},{viewers,calls,clock}=setup([good],{config});
 await viewers.groq.ask(call);await viewers.groq.ask({...call,repeat:1});
 await assert.rejects(viewers.groq.ask({...call,repeat:2}),{kind:'budget'});
 assert.equal(calls.length,2);assert.equal((await viewers.groq.ask(call)).cached,true);
 clock.now+=86400000;await viewers.groq.ask({...call,repeat:2});assert.equal(calls.length,3);
});
test('the per-minute cap waits instead of sending',async()=>{
 const {viewers,naps,clock}=setup();
 await viewers.groq.ask(call);clock.now+=10000;await viewers.groq.ask({...call,repeat:1});
 assert.deepEqual(naps,[]);await viewers.groq.ask({...call,repeat:2});assert.deepEqual(naps,[50000]);
});
test('a rate limit waits as told, and a daily one stops',async()=>{
 const limit=(headers,error={})=>()=>Response.json({error:{code:429,message:'slow down',...error}},{status:429,headers});
 const told=async(step,name='groq')=>{const s=setup([step,good]);await s.viewers[name].ask(call);assert.equal(s.calls.length,2);return s.naps[0]};
 assert.equal(await told(limit({'retry-after':'7'})),7000);
 assert.equal(await told(limit({},{details:[{retryDelay:'12.5s'}]}),'gemini'),12500);
 assert.equal(await told(limit({'x-ratelimit-reset':String(Date.UTC(2026,11,25,12)+9000)}),'openrouter'),9000);
 assert.equal(await told(limit({})),60000);
 for(const step of [limit({'retry-after':'3600'}),limit({},{details:[{violations:[{quotaId:'GenerateRequestsPerDayPerProjectPerModel-FreeTier'}]},{retryDelay:'1s'}]})]){
  const s=setup([step]);await assert.rejects(s.viewers.gemini.ask(call),{kind:'budget'});assert.equal(s.calls.length,1);
 }
 // A new start remembers the pause. A daily one ends when the provider's day does: midnight in California is 08:00 UTC.
 const long=setup([limit({'retry-after':'3600'}),good]);
 await assert.rejects(long.viewers.groq.ask(call),{kind:'budget'});
 const again=setup([good],{store:long.store});await assert.rejects(again.viewers.groq.ask(call),{kind:'budget'});assert.equal(again.calls.length,0);
 again.clock.now+=3600000;await again.viewers.groq.ask(call);assert.equal(again.calls.length,1);
 const day=setup([limit({},{details:[{violations:[{quotaId:'PerDay'}]}]}),good]);await assert.rejects(day.viewers.gemini.ask(call),{kind:'budget'});
 day.clock.now+=19*3600000;await assert.rejects(day.viewers.gemini.ask(call),{kind:'budget'});assert.equal(day.calls.length,1);
 day.clock.now+=1.5*3600000;await day.viewers.gemini.ask(call);assert.equal(day.calls.length,2);
 const always=setup([limit({'retry-after':'1'})]);
 await assert.rejects(always.viewers.gemini.ask(call),{kind:'budget'});assert.equal(always.calls.length,6);
});
test('after a 503 a patient viewer sends the same call again after 1, 2, 5 and 10 minutes, then stops',async()=>{
 const down=()=>new Response('{"error":{"message":"overloaded"}}',{status:503}),inside=()=>Response.json({error:{code:503,message:'overloaded'}});
 const run=(steps,more={})=>{const lines=[];return {lines,...setup(steps,{patient:x=>lines.push(x),...more})}};
 const once=run([down,good]);
 assert.equal((await once.viewers.groq.ask(call)).mean,6);
 assert.deepEqual(once.naps,[60000]);assert.deepEqual(once.lines,['groq: HTTP 503. Try 2 of 5 in 1 minute.']);
 for(const [name,step] of /** @type {const} */([['gemini',down],['groq',down],['openrouter',inside]])){
  const s=run([step]);
  await assert.rejects(s.viewers[name].ask(call),{kind:'budget',message:/^HTTP 503 in all 5 tries overloaded$/});
  assert.deepEqual(s.naps,[1,2,5,10].map(m=>m*60000));assert.equal(s.lines.length,4);assert.match(s.lines[3],/Try 5 of 5 in 10 minutes/);
  assert.equal(new Set(s.calls.map(c=>c.url+c.init.body)).size,1,'the same model and the same question every time');
  assert.equal(s.calls.length,5);assert.equal(s.viewers[name].left(),file[name].per_day,'a 503 costs nothing of the day');
  assert.equal(s.viewers[name].state(call),null,'not recorded, so the next run asks again');
 }
 // One call left today and one in the run: enough for four 503s and the answer, which uses up both.
 const last=run([down,down,inside,down,good],{config:{groq:{...file.groq,per_day:1}}}),allowance={left:1,used:0};
 assert.equal((await last.viewers.groq.ask({...call,allowance})).mean,6);
 assert.deepEqual([last.calls.length,last.viewers.groq.left(),allowance],[5,0,{left:0,used:1}]);
 // If the provider counts those tries itself, its 429 ends the run as always. The 429 counts.
 for(const refused of [()=>Response.json({},{status:429,headers:{'retry-after':'3600'}}),
  ()=>Response.json({error:{message:'quota',details:[{violations:[{quotaId:'GenerateRequestsPerDayPerProjectPerModel-FreeTier'}]}]}},{status:429})]){
  const s=run([down,refused,good]),some={left:5,used:0};
  await assert.rejects(s.viewers.gemini.ask({...call,allowance:some}),{kind:'budget',message:/the provider limits us/});
  await assert.rejects(s.viewers.gemini.ask({...call,allowance:some}),{kind:'budget',message:/a limit asks us to wait/});
  assert.deepEqual([s.calls.length,s.naps,s.viewers.gemini.left(),some],[2,[60000],file.gemini.per_day-1,{left:4,used:1}]);
 }
 // It still counts for its minute, also without the waiting.
 const fast=setup([down,down,good],{config:{groq:{...file.groq,per_day:5,per_minute:2}}});
 for(let i=0;i<2;i++)await assert.rejects(fast.viewers.groq.ask(call),{kind:'trouble'});
 assert.deepEqual([fast.viewers.groq.left(),fast.naps],[5,[]]);
 await fast.viewers.groq.ask(call);assert.deepEqual([fast.viewers.groq.left(),fast.naps],[4,[60000]]);
 // A run that was stopped while the call was out stays stopped.
 const stopped=/** @type {any} */({left:3,used:0}),halted=run([()=>{stopped.left=0;stopped.why='this run was stopped';return down()},good]);
 await assert.rejects(halted.viewers.groq.ask({...call,allowance:stopped}),{kind:'budget',message:/run was stopped/});
 assert.deepEqual([halted.calls.length,stopped.left],[1,0]);
 // Another run uses up the cap while this one waits.
 const store=openStore(':memory:'),config={groq:{...file.groq,per_day:1}},other=setup([good],{store,config});
 const shared=run([down],{store,config,sleep:()=>other.viewers.groq.ask(call)});
 await assert.rejects(shared.viewers.groq.ask({...call,repeat:1}),{kind:'budget',message:/daily cap of 1/});assert.equal(shared.calls.length,1);
 // Everything else fails at once, and so does a 503 where somebody is waiting for the answer.
 const broken=run([()=>new Response('{}',{status:500})]);await assert.rejects(broken.viewers.groq.ask(call),{kind:'trouble'});assert.deepEqual([broken.calls.length,broken.lines],[1,[]]);
 const quick=setup([down]);await assert.rejects(quick.viewers.groq.ask(call),{kind:'trouble'});assert.deepEqual([quick.calls.length,quick.naps],[1,[]]);
});
test('after a timeout a patient viewer sends the same call again after 2 minutes, 3 tries in all, and each one counts',async()=>{
 const late=()=>{throw new DOMException('made up','TimeoutError')},down=()=>new Response('{}',{status:503});
 // The answer starts, but never ends.
 const stuck=()=>new Response(new ReadableStream({pull(c){c.error(new DOMException('made up','TimeoutError'))}}));
 const run=(steps,more={})=>{const lines=[];return {lines,...setup(steps,{patient:x=>lines.push(x),...more})}},two=2*60000;
 for(const name of real){
  const s=run([late,stuck,good]),allowance={left:9,used:0};
  const slow=run([late]),some={left:9,used:0};
  await assert.rejects(slow.viewers[name].ask({...call,allowance:some}),{kind:'budget',message:'no answer in time in all 3 tries'});
  assert.deepEqual([slow.calls.length,slow.naps,some],[3,[two,two],{left:6,used:3}],name);
  assert.deepEqual(slow.lines,[2,3].map(n=>`${name}: no answer in time. Try ${n} of 3 in 2 minutes.`));
  assert.equal(new Set(slow.calls.map(c=>c.url+c.init.body)).size,1,'the same question every time');
  assert.equal(slow.viewers[name].left(),file[name].per_day-3);assert.equal(slow.viewers[name].state(call),null,'not recorded, so the next run asks again');
  assert.equal((await s.viewers[name].ask({...call,allowance})).mean,6);
  assert.deepEqual([s.calls.length,s.naps,allowance,s.viewers[name].left()],[3,[two,two],{left:6,used:3},file[name].per_day-3]);
 }
 // The two kinds of trouble have their own number of tries, and only the timeouts count.
 const both=run([late,down,late,down,good]);
 await both.viewers.groq.ask(call);assert.deepEqual([both.naps.map(ms=>ms/60000),both.viewers.groq.left()],[[2,1,2,2],file.groq.per_day-3]);
 // No wait for a try that the day or the run no longer allows.
 const day=run([late],{config:{groq:{...file.groq,per_day:2}}});
 await assert.rejects(day.viewers.groq.ask(call),{kind:'budget',message:/daily cap of 2/});assert.deepEqual([day.calls.length,day.naps],[2,[two]]);
 const own=run([late]);
 await assert.rejects(own.viewers.groq.ask({...call,allowance:{left:1,used:0}}),{kind:'budget',message:/used all its calls/});assert.deepEqual([own.calls.length,own.naps],[1,[]]);
 // Where somebody is waiting for the answer, and for any other network error, one try is all.
 const quick=setup([late]);await assert.rejects(quick.viewers.groq.ask(call),{kind:'trouble',message:/TimeoutError/});assert.deepEqual([quick.calls.length,quick.naps],[1,[]]);
 const cut=run([()=>{throw TypeError('fetch failed')}]);await assert.rejects(cut.viewers.groq.ask(call),{kind:'trouble'});assert.deepEqual([cut.calls.length,cut.lines],[1,[]]);
});
test('tools/score.mjs switches the waiting after a 503 on',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'score-503-')),set=join(dir,'set.json'),lines=[];
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 writeFileSync(join(dir,'a.png'),image);writeFileSync(join(dir,'a.wav'),audio);
 writeFileSync(set,JSON.stringify({stimuli:[stimulus],media:{[stimulus.render_sha]:'a.png',[stimulus.track_sha]:'a.wav'}}));
 /** @type {any} */let s;
 const load=options=>(s=setup([()=>new Response('{}',{status:503}),good],options)).viewers;
 assert.equal(await scoreMain(['--set',set,'--viewers','groq','--repeats','1'],{load,log:x=>lines.push(x)}),true);
 assert.deepEqual(s.naps,[60000]);assert.ok(lines.includes('groq: HTTP 503. Try 2 of 5 in 1 minute.'));
});
test('openrouter: what the two viewers send, and that only omni gets the sound',async()=>{
 const {viewers,calls}=setup();
 await viewers.openrouter.ask(call);await viewers.omni.ask(call);
 const [held,omni]=calls.map(c=>JSON.parse(c.init.body)),kinds=b=>b.messages[0].content.map(p=>p.type);
 assert.deepEqual([held.model,omni.model],['nvidia/nemotron-3.5-super-vl:free','nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free']);
 assert.deepEqual([kinds(held),kinds(omni)],[['text','image_url'],['text','image_url','input_audio']]);
 assert.deepEqual(omni.messages[0].content[2].input_audio,{data:cleanAudio(audio).data.toString('base64'),format:'wav'},'plain base64, not a data address');
 const mp3=Buffer.from([0xff,0xfb,0x90,0,1,2,3]);
 await viewers.omni.ask({stimulus:make(image,mp3),image,audio:mp3});
 assert.equal(JSON.parse(calls[2].init.body).messages[0].content[2].input_audio.format,'mp3');
 // Omni can't be held to a schema. The other one can, and is checked by us all the same.
 assert.equal(held.response_format.type,'json_schema');assert.ok(!('response_format' in omni));
 for(const b of [held,omni])assert.deepEqual([b.reasoning,b.max_tokens,b.provider],[{enabled:false},2000,{max_price:{prompt:0,completion:0},require_parameters:true}]);
 const odd=setup([JSON.stringify({place_visible:true,reason:'x',dist:[1,2]})]);
 for(const name of ['openrouter','omni'])await assert.rejects(odd.viewers[name].ask(call),{kind:'failed',message:/10 counts/});
});
test('openrouter: one daily cap and one limit per minute for both viewers, also after a restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ps-shared-')),stores=[],config={openrouter:{...file.openrouter,per_day:5,per_minute:3},omni:{...file.omni,per_day:5,per_minute:3}};
 const open=(/** @type {any[]} */steps=[good],more={})=>{const store=openStore(join(dir,'v.db'));stores.push(store);return setup(steps,{config,store,...more})};
 try{
  assert.deepEqual([file.openrouter,file.omni].map(v=>[v.per_day,v.per_minute,v.day_zone]),[[200,10,'UTC'],[200,10,'UTC']]);
  const one=open();
  await one.viewers.openrouter.ask(call);await one.viewers.omni.ask(call);await one.viewers.openrouter.ask({...call,repeat:1});
  assert.deepEqual([one.viewers.openrouter.left(),one.viewers.omni.left(),one.naps],[2,2,[]]);
  await one.viewers.omni.ask({...call,repeat:1});assert.deepEqual(one.naps,[60000],'the fourth call of a minute waits');
  // A new start. A 503 leaves the last call of the day, the answer uses it up, and both are done.
  const two=open([()=>new Response('{}',{status:503}),good],{patient(){}});
  await two.viewers.openrouter.ask({...call,repeat:2});
  await assert.rejects(two.viewers.omni.ask({...call,repeat:2}),{kind:'budget',message:/daily cap of 5/});assert.equal(two.calls.length,2);
  two.clock.now+=86400000;
  await two.viewers.omni.ask({...call,repeat:2});assert.equal(two.viewers.openrouter.left(),4);
  // A pause told to one holds for the other. Groq has its own budget.
  const limited=setup([()=>Response.json({},{status:429,headers:{'retry-after':'3600'}}),good]);
  await assert.rejects(limited.viewers.omni.ask(call),{kind:'budget'});await assert.rejects(limited.viewers.openrouter.ask(call),{kind:'budget'});
  assert.equal(limited.calls.length,1);await limited.viewers.groq.ask(call);
 }finally{for(const s of stores)s.close();rmSync(dir,{recursive:true})}
 assert.throws(()=>setup([good],{config:{openrouter:file.openrouter,omni:{...file.omni,per_day:100}}}),/share one budget/);
});
test('the reasoning setting is stored with every answer, and another setting is another question',async()=>{
 const {viewers,store,calls}=setup(),at=viewers.omni.key({stimulus,question:'inviting',repeat:0});
 const r=await viewers.omni.ask(call);
 assert.deepEqual(store.get(at).reasoning,{enabled:false});assert.deepEqual(problems('viewer-result',r),[]);assert.ok(!('reasoning' in r));
 assert.equal((await viewers.omni.ask(call)).cached,true);assert.equal(calls.length,1);
 const short=setup([good],{store,config:{omni:{...file.omni,reasoning:{max_tokens:200}}}});
 assert.equal((await short.viewers.omni.ask(call)).cached,false);assert.deepEqual(JSON.parse(short.calls[0].init.body).reasoning,{max_tokens:200});
 await viewers.groq.ask(call);assert.ok(!('reasoning' in store.get(viewers.groq.key({stimulus,question:'inviting',repeat:0}))));
 assert.throws(()=>setup([good],{config:{groq:{...file.groq,reasoning:{enabled:true}}}}),/only openrouter/);
 assert.throws(()=>setup([good],{config:{omni:{...file.omni,reasoning:undefined}}}),/reasoning is missing/);
});
test('an answer that the token limit cut off is an error, also when it can be read',async()=>{
 const cut={gemini:()=>({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:good}]}}]}),ollama:()=>({message:{content:good},done_reason:'length'})};
 for(const name of real){
  const s=setup([()=>Response.json(cut[name]?.()??{choices:[{finish_reason:'length',message:{content:good}}]})]);
  await assert.rejects(s.viewers[name].ask(call),{kind:'failed',message:/token limit/});assert.equal(s.calls.length,2,name);
  assert.equal(s.viewers[name].state({...call,question:'inviting',repeat:0}),'failed');
 }
});
test('never a paid or a different model',async()=>{
 const load=(name,more)=>()=>setup([good],{config:{[name]:{...file[name],...more}}});
 for(const [name,model] of [['openrouter','nvidia/nemotron-3.5-super-vl'],['openrouter','nvidia/nemotron-3.5-super-vl:nitro'],['omni','nvidia/nemotron-3-nano-omni-30b-a3b-reasoning']])assert.throws(load(name,{model}),/paid model/);
 assert.throws(load('openrouter',{audio:true}),/does not hear/);
 assert.throws(load('gemini',{model:'gemini-flash-latest'}),/latest/);
 assert.throws(load('groq',{audio:true}),/audio must be false/);
 assert.throws(load('ollama',{model:'qwen3-vl:235b-cloud'}),/leave this computer/);
 assert.throws(load('groq',{per_day:0}),/per_day/);
 const reply=more=>()=>Response.json({...wrap('openrouter',good),...more});
 await assert.rejects(setup([reply({usage:{cost:.01}})]).viewers.openrouter.ask(call),/price/);
 await assert.rejects(setup([reply({model:'other/model'})]).viewers.openrouter.ask(call),/another model/);
 await assert.rejects(setup([()=>Response.json({...wrap('groq',good),model:file.groq.model+'-other'})]).viewers.groq.ask(call),/another model/);
 for(const model of ['nvidia/nemotron-3.5-super-vl','nvidia/nemotron-3.5-super-vl-20261015','nvidia/nemotron-3.5-super-vl-20261015:free'])await setup([reply({model})]).viewers.openrouter.ask(call);
 const {viewers,calls}=setup();await viewers.openrouter.ask(call);
 const body=JSON.parse(calls[0].init.body);
 assert.equal(body.model,file.openrouter.model);assert.ok(!('models' in body)&&!('route' in body));assert.deepEqual(body.provider.max_price,{prompt:0,completion:0});
});
test('provider trouble is not recorded, and keys stay out of messages',async()=>{
 const steps=[()=>Response.json({error:{message:'bad key key-or-123'}},{status:401}),()=>Response.json({error:{code:502,message:'upstream'}}),
  ()=>Response.json({choices:[{finish_reason:'error',error:{code:502,message:'upstream'}}]}),()=>{throw TypeError('fetch failed')},()=>new Response('<html>',{status:503}),good];
 const {viewers,calls}=setup(steps);
 for(let i=0;i<5;i++)await assert.rejects(viewers.openrouter.ask(call),(/** @type {any} */e)=>e.kind==='trouble'&&!e.message.includes('key-or'));
 assert.equal((await viewers.openrouter.ask(call)).cached,false);assert.equal(calls.length,6);
 const echo=setup([good.replace('Made-up answer.','key-groq-123')]);assert.equal((await echo.viewers.groq.ask(call)).reason,'[key]');
 const none=setup([good],{env:{}});
 await assert.rejects(none.viewers.groq.ask(call),{kind:'setup',message:'PS_GROQ_API_KEY is not set'});
 assert.equal(none.calls.length,0);assert.equal(none.viewers.groq.left(),60);
 await assert.rejects(setup([()=>{throw TypeError('fetch failed')}]).viewers.ollama.ask(call),{kind:'setup'});
 assert.ok(!JSON.stringify(viewers).includes('key-'));
});
test('a key written with JSON escapes stays out of the cache, the log, errors and results',async()=>{
 const key=keys.PS_GROQ_API_KEY,slip='key-groq-\\u003123',all='\\u'+[...key].map(c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('\\u');
 const says=reason=>good.replace('Made-up answer.',reason);
 const raw=(json,status=200)=>()=>new Response(json,{status});
 const outer=JSON.stringify(wrap('groq',says('KEY')));
 const clean=(/** @type {any[]} */...seen)=>{
  // Undo every level of escaping before looking.
  let text=seen.map(x=>x instanceof Error?x.message:typeof x==='string'?x:JSON.stringify(x)).join('\n');
  for(let i=0;i<5;i++)text=text.replace(/\\+u([0-9a-f]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16))).replace(/\\+/g,'\\');
  assert.ok(!text.includes(key),text);
 };
 const row=s=>s.store.get(s.viewers.groq.key({stimulus,question:'inviting',repeat:0}));
 // In the reply around the answer, in the answer itself, and escaped twice.
 for(const step of [raw(outer.replace('KEY',slip)),raw(outer.replace('KEY',all)),says(slip),says(all),says(slip.replace('\\','\\\\')),says(slip.replace('\\','\\u005c')),
  says('x'.repeat(990)+' '+slip)]){
  const s=setup([step]),r=await s.viewers.groq.ask(call);
  assert.match(r.reason,/\[key/);assert.ok(!r.reason.includes('key-'));clean(r,row(s));
 }
 // Unusable answers are stored as they came.
 for(const text of ['no idea '+slip,'{"reason":"'+all,'{"reason":"key-groq-\\u005cu003123"}','{"reason":"key-groq-\\u005c\\u0075003123"}']){
  const s=setup([text]);await assert.rejects(s.viewers.groq.ask(call),e=>{clean(e);return true});
  assert.match(row(s).text,/\[key\]/);clean(row(s));
 }
 // Other escapes in the same answer survive.
 assert.equal((await setup([says('The \\u0022warm\\u0022 light '+slip)]).viewers.groq.ask(call)).reason,'The "warm" light [key]');
 // Answers from before this rule are not read, whatever the key is now.
 const dir=mkdtempSync(join(tmpdir(),'ps-old-')),path=join(dir,'v.db'),old=new DatabaseSync(path);
 old.exec('CREATE TABLE answers(key TEXT PRIMARY KEY, body TEXT NOT NULL)');
 const none=setup([good],{env:{},store:openStore(path)});
 try{
  old.prepare('INSERT INTO answers VALUES(?,?)').run(none.viewers.groq.key({stimulus,question:'inviting',repeat:0}),JSON.stringify({...readAnswer(says(slip)),ms:1}));
  await assert.rejects(none.viewers.groq.ask(call),{kind:'setup'});
 }finally{old.close();none.store.close();rmSync(dir,{recursive:true})}
 // Gemini answers come in parts, which are joined.
 const split=setup([()=>Response.json({candidates:[{content:{parts:says('key-gem-|123').split('|').map(text=>({text}))}}]})]);
 assert.equal((await split.viewers.gemini.ask(call)).reason,'[key]');
 // Errors: as JSON, as broken JSON, and as the name of another model. They also reach the log of the score tool.
 for(const step of [raw(`{"error":{"message":"bad ${slip}"}}`,401),raw(`{"error":"bad ${all}`,401),raw(outer.replace(file.groq.model,slip))]){
  const s=setup([step]),lines=[];
  await assert.rejects(s.viewers.groq.ask(call),(/** @type {any} */e)=>{assert.match(e.message,/\[key\]/);clean(e);return true});
  await score(s.viewers.groq,[{stimulus,question:'inviting',repeat:0}],()=>image,{log:x=>lines.push(x)});
  assert.equal(lines.length,1);clean(...lines);assert.equal(row(s),null);
 }
});
test('a shorter pause never replaces a longer one that is still running',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ps-pause-')),path=join(dir,'v.db'),v={id:'a:b',per_day:9,per_minute:9,day_zone:'UTC'},now=Date.UTC(2026,11,25,12);
 const one=openStore(path),two=openStore(path);
 try{
  one.pause(v,3600000,now);two.pause(v,1000,now+1000);
  assert.equal(one.book(v,now+2000),3598000);
  two.pause(v,7200000,now);assert.equal(one.book(v,now),7200000,'a longer one does replace it');
  one.pause(v,Infinity,now);two.pause(v,1000,now);assert.equal(one.book(v,now),12*3600000);
  two.pause(v,5000,now+12*3600000);assert.equal(one.book(v,now+12*3600000),5000,'an ended pause does not count');
  // Two processes write at the same time, each from its longest pause to its shortest.
  const code=`const {openStore}=await import(process.argv[1]);const s=openStore(process.argv[2]),v=JSON.parse(process.argv[3]);
   for(let i=300;i>0;i--)s.pause(v,i*1000+Number(process.argv[5]),Number(process.argv[4]));s.close()`;
  const w={...v,id:'c:d'},run=extra=>promisify(execFile)(process.execPath,['--input-type=module','-e',code,new URL('../server/viewers/store.mjs',import.meta.url).href,path,JSON.stringify(w),String(now),String(extra)]);
  await Promise.all([run(0),run(500)]);
  assert.equal(one.book(w,now),300500);
 }finally{one.close();two.close();rmSync(dir,{recursive:true})}
});
test('the real gemini caps: retries count, the 19th request of a day is never sent, and the next day continues',async()=>{
 assert.deepEqual([file.gemini.per_day,file.gemini.per_minute],[18,4]);
 const dir=mkdtempSync(join(tmpdir(),'ps-cap-')),stores=[],times=[],lines=[],log=x=>lines.push(x);
 try{
  const media={},stimuli=[];
  for(let i=0;i<20;i++){
   const picture=png(i+1),s=make(picture,null);stimuli.push(s);writeFileSync(join(dir,i+'.png'),picture);media[s.render_sha]=i+'.png';
  }
  const set=join(dir,'set.json');writeFileSync(set,JSON.stringify({stimuli,media}));
  const out=()=>JSON.parse(readFileSync(join(dir,'set.predictions.json'),'utf8'));
  const slow=()=>Response.json({error:{code:429,message:'slow down'}},{status:429,headers:{'retry-after':'1'}});
  // The same command each time, on a store reopened from disk, with the viewers of config.json as they are.
  const run=async(steps,at)=>{
   const store=openStore(join(dir,'v.db'));stores.push(store);
   const s=setup(steps.map(step=>url=>{times.push(s.clock.now);return typeof step==='function'?step():Response.json(wrap(url,step))}),{store});
   s.clock.now=at;
   const complete=await scoreMain(['--set',set,'--viewers','gemini','--repeats','1'],{viewers:s.viewers,log});
   return {...s,complete,sent:s.calls.map(c=>JSON.parse(c.init.body).contents[0].parts[0].inlineData.data)};
  };
  const picture=s=>cleanImage(readFileSync(join(dir,media[s.render_sha]))).data.toString('base64');
  const noon=Date.UTC(2026,11,25,20);
  // Request 2 is unusable, 5 is told to slow down, and 18 is unusable with no request left to ask again.
  const first=await run([good,'no idea',good,good,slow,...Array(12).fill(good),'no idea'],noon);
  assert.equal(first.complete,false);assert.equal(first.calls.length,18);assert.equal(first.viewers.gemini.left(),0);
  assert.deepEqual(out().map(r=>r.stimulus),stimuli.slice(0,15).map(s=>s.id));
  assert.match(lines.at(-3),/^gemini: 15 results, 0 without a usable answer, 5 still open\. Stopped: the daily cap of 18 calls is reached/);
  // Already tomorrow in UTC, but still the same day for the provider.
  const late=await run([good],Date.UTC(2026,11,26,7,59));
  assert.equal(late.complete,false);assert.equal(late.calls.length,0);assert.equal(out().length,15);
  const next=await run([good],Date.UTC(2026,11,26,8));
  assert.equal(next.complete,true);assert.deepEqual(next.sent,stimuli.slice(15).map(picture),'only what was open, each once');
  assert.deepEqual(out().map(r=>[r.stimulus,r.cached]),stimuli.map((s,i)=>[s.id,i<15]));
  assert.equal(times.length,23);
  for(let i=4;i<times.length;i++)assert.ok(times[i]-times[i-4]>=60000,'5 requests within a minute');
 }finally{for(const s of stores)s.close();rmSync(dir,{recursive:true})}
});
test('media: titles are removed, the content stays, other formats are refused',()=>{
 assert.ok(image.includes('welcoming')&&!cleanImage(image).data.includes('welcoming'));
 assert.ok(audio.includes('tense-drone'));assert.deepEqual(cleanAudio(audio).data,beep(8000,1));
 const webp=readFileSync(new URL('../public/media/store.webp',import.meta.url));
 assert.equal(cleanImage(webp).type,'image/webp');assert.ok(cleanImage(cleanImage(webp).data).data.length>webp.length*.9);
 const frames=Buffer.from([0xff,0xfb,0x90,0,1,2,3]),tag=Buffer.from('TAG'+'tense'.padEnd(125),'latin1');
 const id3=Buffer.concat([Buffer.from([0x49,0x44,0x33,4,0,0,0,0,0,5]),Buffer.from('tense')]);
 assert.deepEqual(cleanAudio(Buffer.concat([id3,frames,tag])).data,frames);
 assert.throws(()=>cleanImage(Buffer.from([0xff,0xd8,0xff])),/PNG or WebP/);assert.throws(()=>cleanAudio(Buffer.from('OggS')),/WAV or MP3/);
 assert.throws(()=>cleanImage(image.subarray(0,60)),/cut off/);
});
test('tools: dry run counts, a stopped batch continues, finished calls are never repeated',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ps-viewers-')),stores=[];
 try{
  const media={},stimuli=[];
  for(const shade of [10,120])for(const sound of [audio,beep(8000,1)]){
   const picture=png(shade),s=make(picture,sound);stimuli.push(s);
   for(const [sha,b,name] of /** @type {[string,Buffer,string][]} */([[s.render_sha,picture,shade+'.png'],[s.track_sha,sound,sound.length+'.wav']])){writeFileSync(join(dir,name),b);media[sha]=name}
  }
  const set=join(dir,'set.json');writeFileSync(set,JSON.stringify({stimuli,media}));
  const out=()=>JSON.parse(readFileSync(join(dir,'set.predictions.json'),'utf8'));
  // The store is reopened from disk each time, as after a restart.
  const config={groq:{...file.groq,per_day:4,per_minute:9}},lines=[],log=x=>lines.push(x);
  const open=(steps=[good],day=0)=>{
   const store=openStore(join(dir,'v.db'));stores.push(store);
   const s=setup(steps,{store,config});s.clock.now+=day*86400000;return s;
  };
  const args=['--set',set,'--viewers','groq'];
  const dry=open();assert.equal(await scoreMain([...args,'--dry-run'],{viewers:dry.viewers,log}),true);
  assert.equal(dry.calls.length,0);assert.match(lines[0],/6 calls to send, 0 already stored, for 12 results\. 2 days/);
  const first=open();assert.equal(await scoreMain(args,{viewers:first.viewers,log}),false);
  assert.equal(first.calls.length,4);assert.equal(out().length,8);
  const second=open([good],1);assert.equal(await scoreMain(args,{viewers:second.viewers,log}),true);
  assert.equal(second.calls.length,2);assert.equal(out().length,12);
  for(const r of out())assert.deepEqual(problems('viewer-result',r),[]);
  const third=open([good],1);assert.equal(await scoreMain(args,{viewers:third.viewers,log}),true);assert.equal(third.calls.length,0);
  // Two stimuli share one picture and one question: two requests when it fails, and two more per later run with --retry-failed.
  const bad=setup(['no idea'],{config});
  for(const total of [4,8]){
   bad.clock.now+=86400000;await scoreMain([...args,'--repeats','1','--retry-failed'],{viewers:bad.viewers,log});assert.equal(bad.calls.length,total);
  }
  await assert.rejects(scoreMain(['--set',set,'--viewers','nobody'],{viewers:third.viewers,log}),/Unknown viewer/);
 }finally{for(const s of stores)s.close();rmSync(dir,{recursive:true})}
});
test('tools/score.mjs says how long two viewers with one budget take together',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'score-both-')),set=join(dir,'set.json'),lines=[],stimuli=[],media={};
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 // As large as Study 1: 24 pictures with 2 sounds each.
 for(let i=0;i<24;i++)for(const [n,sound] of [audio,beep(8000,1)].entries()){
  const picture=png(i),s=make(picture,sound);stimuli.push(s);media[s.render_sha]=i+'.png';media[s.track_sha]=n+'.wav';
 }
 writeFileSync(set,JSON.stringify({stimuli,media}));
 const {viewers,calls}=setup();
 await scoreMain(['--set',set,'--viewers','openrouter,omni,groq','--dry-run'],{viewers,log:x=>lines.push(x)});
 assert.match(lines[0],/^openrouter .*: 72 calls/);assert.match(lines[1],/^omni .*: 144 calls/);
 assert.deepEqual([lines[3],lines.length,calls.length],['openrouter and omni share these 200 calls a day: 216 calls together, 2 days.',4,0]);
});
test('live check sends one request per model, also when limited',async()=>{
 const lines=[],{viewers,calls}=setup([good],{maxWait:0});
 assert.equal(await liveCheck([],{viewers,log:x=>lines.push(x)}),true);
 assert.equal(calls.length,5);assert.ok(lines.every(l=>l.startsWith('OK')));
 // NVIDIA takes no WebP. The line says whether the reasoning setting worked.
 for(const {url,init} of calls)assert.equal(init.body.includes('image/webp'),!url.includes('openrouter')&&!url.includes('11434'),url);
 assert.equal(lines.filter(l=>/Reasoning \{"enabled":false\}, tokens spent on it: not reported/.test(l)).length,2);
 const thinks=setup([()=>Response.json({...wrap('openrouter',good,file.omni.model),usage:{cost:0,completion_tokens_details:{reasoning_tokens:12}}})],{maxWait:0}),said=[];
 await liveCheck(['omni'],{viewers:thinks.viewers,log:x=>said.push(x)});assert.match(said[0],/spent on it: 12\./);
 const long=setup([()=>Response.json({choices:[{finish_reason:'length',message:{content:null}}],usage:{completion_tokens_details:{reasoning_tokens:2000}}})],{maxWait:0});
 await liveCheck(['omni'],{viewers:long.viewers,log:x=>said.push(x)});assert.match(said[1],/^FAIL.*token limit.*spent on it: 2000\./);
 const limited=setup([()=>Response.json({},{status:429,headers:{'retry-after':'0'}})],{maxWait:0});
 assert.equal(await liveCheck(['groq'],{viewers:limited.viewers,log(){}}),false);assert.equal(limited.calls.length,1);
 const down=setup([()=>new Response('{}',{status:503})],{maxWait:0});
 assert.equal(await liveCheck(['groq'],{viewers:down.viewers,log(){}}),false);assert.deepEqual([down.calls.length,down.naps],[1,[]]);
});
