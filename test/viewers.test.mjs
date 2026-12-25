// Every answer here is made up. Nothing in this file uses the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {crc32,deflateSync} from 'node:zlib';
import {problems,sha256,stimulusId} from '../contracts/index.mjs';
import {goals} from '../public/core/search.mjs';
import {neutral,toRecipe} from '../public/core/recipe.mjs';
import {loadViewers} from '../server/viewers/index.mjs';
import {cleanAudio,cleanImage} from '../server/viewers/media.mjs';
import {promptText,promptVersion,questions,readAnswer} from '../server/viewers/prompt.mjs';
import {openStore} from '../server/viewers/store.mjs';
import {beep,main as liveCheck} from '../tools/live-check.mjs';
import {main as scoreMain} from '../tools/score.mjs';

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
const real=['gemini','groq','openrouter','ollama'];
const file=JSON.parse(readFileSync(new URL('../server/viewers/config.json',import.meta.url),'utf8')).viewers;
/** The reply each provider documents, around a given text. */
const wrap=(url,text)=>url.includes('googleapis')?{candidates:[{content:{parts:[{text:'thinking',thought:true},{text}]}}],modelVersion:file.gemini.model}
 :url.includes('11434')?{model:file.ollama.model,message:{content:text}}
 :{model:url.includes('groq')?file.groq.model:file.openrouter.model,choices:[{message:{content:text}}],usage:{cost:0}};
/** Viewers over a scripted provider. Each step is a text, or a function that returns a Response or throws. The last one repeats. */
function setup(/** @type {any[]} */steps=[good],options={}){
 const calls=[],naps=[],clock={now:Date.UTC(2026,11,25,12)};
 const request=async(url,init)=>{
  calls.push({url,init});
  const step=steps[Math.min(calls.length,steps.length)-1];
  return typeof step==='function'?step(url):Response.json(wrap(url,step));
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
  assert.equal(r.heard_audio,name==='gemini'||name==='fake');assert.equal(r.cached,false);
  if(name!=='fake')assert.deepEqual([r.mean,r.sd,r.reason],[6,1.45,'Made-up answer.']);
 }
});
test('no request holds a goal, a file name, a track label, a recipe or another score',async()=>{
 const {viewers,calls}=setup();
 for(const name of real)for(const question of Object.keys(questions))for(const s of [stimulus,make(image,null)]){
  // An earlier answer exists by now, and extra fields are offered. None may travel.
  await viewers[name].ask(/** @type {any} */({...call,stimulus:s,question,goal:'welcoming',file:'secret-scene.png',scores:[8.48]}));
 }
 assert.equal(calls.length,real.length*2*2-3*2,'only the viewer that hears asks again for the silent version');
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
  assert.equal(media.length,url.includes('googleapis')&&text.includes('sound')?2:1);
  assert.ok(!url.includes('key-'),'a key never belongs in an address');
 }
 const heard=calls.filter(c=>c.init.body.includes('audio/wav'));
 assert.ok(heard.length===2&&heard.every(c=>c.url.includes('googleapis')),'sound goes only to the viewer that hears');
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
test('never a paid or a different model',async()=>{
 const load=(name,more)=>()=>setup([good],{config:{[name]:{...file[name],...more}}});
 assert.throws(load('openrouter',{model:'google/gemma-4-31b-it'}),/paid model/);
 assert.throws(load('gemini',{model:'gemini-flash-latest'}),/latest/);
 assert.throws(load('groq',{audio:true}),/audio must be false/);
 assert.throws(load('ollama',{model:'qwen3-vl:235b-cloud'}),/leave this computer/);
 assert.throws(load('groq',{per_day:0}),/per_day/);
 const reply=more=>()=>Response.json({...wrap('openrouter',good),...more});
 await assert.rejects(setup([reply({usage:{cost:.01}})]).viewers.openrouter.ask(call),/price/);
 await assert.rejects(setup([reply({model:'other/model'})]).viewers.openrouter.ask(call),/another model/);
 await assert.rejects(setup([()=>Response.json({...wrap('groq',good),model:file.groq.model+'-other'})]).viewers.groq.ask(call),/another model/);
 for(const model of ['google/gemma-4-31b-it','google/gemma-4-31b-it-20260402:free'])await setup([reply({model})]).viewers.openrouter.ask(call);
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
test('live check sends one request per model, also when limited',async()=>{
 const lines=[],{viewers,calls}=setup([good],{maxWait:0});
 assert.equal(await liveCheck([],{viewers,log:x=>lines.push(x)}),true);
 assert.equal(calls.length,4);assert.ok(lines.every(l=>l.startsWith('OK')));
 const limited=setup([()=>Response.json({},{status:429,headers:{'retry-after':'0'}})],{maxWait:0});
 assert.equal(await liveCheck(['groq'],{viewers:limited.viewers,log(){}}),false);assert.equal(limited.calls.length,1);
});
