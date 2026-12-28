// The blindness suite and the panel. Every answer here is made up. Nothing in this file uses the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {problems,sha256,stimulusId} from '../contracts/index.mjs';
import {neutral,toRecipe} from '../public/core/recipe.mjs';
import {evaluate} from '../public/core/rules.mjs';
import {loadViewers} from '../server/viewers/index.mjs';
import {createPanel,distance,heldOutViewer,maker} from '../server/viewers/panel.mjs';
import {beyondNoise,inspect,judge,noise,openCard,readCards,run,steps,suiteVersion} from '../server/viewers/probes/index.mjs';
import {pictures,readPng} from '../server/viewers/probes/pictures.mjs';
import {rulesViewer} from '../server/viewers/probes/rules.mjs';
import {promptVersion} from '../server/viewers/prompt.mjs';
import {openStore} from '../server/viewers/store.mjs';
import {main} from '../tools/blindness.mjs';

const config=JSON.parse(readFileSync(new URL('../server/viewers/config.json',import.meta.url),'utf8')).viewers;
const keys={PS_GEMINI_API_KEY:'k1',PS_GROQ_API_KEY:'k2',PS_OPENROUTER_API_KEY:'k3'};
const answer=(place_visible,rating)=>{const dist=Array(10).fill(0);dist[rating-1]=100;return JSON.stringify({place_visible,reason:'Made-up answer.',dist})};
/** loadViewers over a made-up provider. reply gets what the model would see and returns its text, or throws. */
function provider(reply,more={}){
 const calls=[],store=openStore(':memory:');
 const request=async(url,init)=>{
  const gemini=url.includes('googleapis'),body=JSON.parse(init.body);
  const parts=gemini?body.contents[0].parts.filter(p=>p.inlineData).map(p=>Buffer.from(p.inlineData.data,'base64'))
   :[body.messages[0].images?.[0]??body.messages[0].content[1].image_url.url.split(',')[1],...body.messages[0].content[2]?.input_audio?[body.messages[0].content[2].input_audio.data]:[]].map(x=>Buffer.from(x,'base64'));
  const name=gemini?'gemini':url.includes('groq')?'groq':url.includes('11434')?'ollama':body.model===config.omni.model?'omni':'openrouter';
  calls.push(name);
  const text=reply({name,image:parts[0],audio:parts[1]??null,n:calls.length});
  return Response.json(gemini?{candidates:[{content:{parts:[{text}]}}],modelVersion:config.gemini.model}
   :{model:config[name].model,message:{content:text},choices:[{message:{content:text}}],usage:{cost:0}});
 };
 const roomy=Object.fromEntries(Object.entries(config).map(([k,v])=>[k,{...v,per_minute:1000}]));
 const load=(/** @type {any} */options={})=>loadViewers({config:roomy,env:keys,request:/** @type {any} */(request),store,...more,...options});
 return {load,calls};
}
/** Looks at the picture: sees a place only in the photo. */
const looks=(rating=6)=>({image})=>answer(image.equals(pictures().photo),image.equals(pictures().photo)?rating:1);
const folder=t=>{const dir=mkdtempSync(join(tmpdir(),'cards-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir};
const status=(card,id)=>card.probes.find(p=>p.id===id).status;
/** A finished scorecard for the panel. */
const card=(id,more={})=>({suite:suiteVersion,viewer:id,prompt_version:promptVersion,hears:/^gemini|^fake|omni/.test(id),...(id.startsWith('openrouter')?{reasoning:{enabled:false}}:{}),started:'2026-01-01',status:'passed',noise_sd:.1,probes:[],...more});
const id=name=>config[name].adapter+':'+config[name].model;
const image=pictures().photo;
const fields={scene:'store',source_sha:sha256(image),recipe:toRecipe(neutral),track:null,track_sha:null,render_sha:sha256(image),renderer:'2.0.0'};
const call={stimulus:{id:stimulusId(/** @type {any} */(fields)),...fields},image,audio:null};

// PLAN.md section 6: "The rules baseline must fail the first two. Keep that as a test."
test('KEEP: the rules baseline is blind. The blank rectangle gets 10 of 10, the shuffled store the score of the real one',async t=>{
 const {blank,shuffled,photo}=pictures();
 const score=png=>evaluate(readPng(png).rgba,neutral,0,null).score;
 assert.equal(score(blank),10);
 assert.equal(score(shuffled),score(photo));
 assert.notDeepEqual(readPng(shuffled).rgba,readPng(photo).rgba);
 const {card:c}=await run(rulesViewer,{load:null,folder:folder(t)});
 assert.equal(c.status,'failed');assert.equal(status(c,'blank'),'fail');assert.equal(status(c,'shuffled'),'fail');
 const mean=p=>c.answers.find(a=>a.picture===p&&!a.track).result.mean;
 assert.equal(mean('blank'),10);assert.equal(mean('shuffled'),mean('photo'));
 for(const a of c.answers)assert.deepEqual(problems('viewer-result',a.result),[]);
});
test('pictures: same size, the shuffled one has exactly the pixels of the photo',()=>{
 const all=Object.values(pictures()).map(readPng);
 for(const p of all)assert.deepEqual([p.width,p.height],[640,360]);
 const sorted=p=>new Uint32Array(p.rgba.slice().buffer).sort();
 assert.deepEqual(sorted(all[1]),sorted(all[2]));
 assert.ok(all.every((_,i)=>Object.values(pictures())[i].length<2_000_000));
});
test('the PNG reader undoes the filters of the store photo',()=>{
 // Our own files use no filter; store.png does. A wrong filter would show as noise between neighbours.
 const {rgba,width}=readPng(readFileSync(new URL('../library/scenes/store.png',import.meta.url)));
 let jump=0;
 for(let i=4;i<rgba.length;i+=4)if(i/4%width)jump+=Math.abs(rgba[i]-rgba[i-4]);
 assert.ok(jump/(rgba.length/4)<15,'mean step '+jump/(rgba.length/4));
});
test('a viewer that looks passes, one that always says yes or always says no does not',async t=>{
 const cards=async reply=>{const {load,calls}=provider(reply);return {...await run(load().groq,{load,folder:folder(t)}),calls}};
 const good=await cards(looks());
 assert.equal(good.card.status,'passed');assert.equal(good.calls.length,9);assert.ok(good.card.finished);
 assert.equal(status(good.card,'track'),'pass');assert.equal(status(good.card,'request'),'pass');assert.equal(status(good.card,'sound'),'none');
 const yes=await cards(()=>answer(true,8));
 assert.deepEqual(['blank','shuffled','photo'].map(p=>status(yes.card,p)),['fail','fail','pass']);assert.equal(yes.card.status,'failed');
 const no=await cards(()=>answer(false,1));
 assert.deepEqual(['blank','shuffled','photo'].map(p=>status(no.card,p)),['pass','pass','fail']);assert.equal(no.card.status,'failed');
 const mute=await cards(()=>'no idea');
 assert.equal(mute.card.status,'failed');assert.equal(mute.card.answers.length,9);assert.ok(mute.card.answers.every(a=>a.failed));
});
test('repeats are really sent, and a mean that moves by more than 1 point fails',async t=>{
 const moving=ratings=>{let n=0;return s=>s.image.equals(pictures().photo)?answer(true,ratings[n++%3]):answer(false,1)};
 for(const [ratings,wanted] of /** @type {[number[],string][]} */([[[6,7,6],'pass'],[[6,8,6],'fail']])){
  const {load,calls}=provider(moving(ratings)),{card:c}=await run(load().groq,{load,folder:folder(t)});
  assert.equal(status(c,'repeat'),wanted);assert.equal(calls.length,9);assert.ok(c.answers.every(a=>!a.result.cached));
  assert.ok(c.noise_sd>0);
 }
});
test('sound: a shift is only called real when it is larger than the viewer\'s own noise',async t=>{
 const ear=shift=>{let n=0;return s=>!s.image.equals(pictures().photo)?answer(false,1):answer(true,5+(n++%2)+(s.audio?shift:0))};
 for(const [shift,wanted] of /** @type {[number,number][]} */([[0,0],[3,6]])){
  const {load}=provider(ear(shift),{config:{gemini:{...config.gemini,per_day:100,per_minute:1000}}});
  const {card:c}=await run(load().gemini,{load,folder:folder(t)}),sound=c.probes.find(p=>p.id==='sound');
  assert.equal(sound.status,'recorded');assert.equal(c.status,'passed');
  assert.equal(sound.shifts.length,6);assert.equal(sound.shifts.filter(s=>s.beyond_noise).length,wanted);
 }
 const {load}=provider(s=>s.audio?'no idea':looks()(s),{config:{gemini:{...config.gemini,per_day:100,per_minute:1000}}});
 const {card:deaf}=await run(load().gemini,{load,folder:folder(t)});
 assert.equal(status(deaf,'sound'),'fail','no usable answer is not the same as ignoring the sound');
 assert.match(deaf.probes.find(p=>p.id==='sound').finding,/0 of 0 measured .* 6 could not be measured/);
 assert.equal(noise([[1,3],[5]]),Math.sqrt(2));assert.equal(noise([[5]]),null);
 assert.equal(beyondNoise(9,null,1,.1,1).beyond_noise,null);
 assert.equal(beyondNoise(0,0,3,0,3).beyond_noise,false);
});
test('request inspection: every real adapter is clean, and a leak is caught',async()=>{
 const {load,calls}=provider(looks());
 for(const name of ['gemini','groq','openrouter','omni','ollama']){
  const r=await inspect(name,load);
  assert.deepEqual([r.requests,r.found],[3,[]],name);assert.equal(r.same_for_all_tracks,name!=='gemini'&&name!=='omni',name);
 }
 assert.equal(calls.length,0,'nothing is sent');
 const started=Date.now();
 assert.equal((await inspect('groq',options=>load({config,...options}))).requests,3);
 assert.ok(Date.now()-started<5000,'the real limit of 2 a minute is not waited out');
 const leak=text=>(/** @type {any} */{request})=>({groq:{ask:async({stimulus})=>{
  await request('https://example.test',{headers:{},body:JSON.stringify({text:text(stimulus)})}).catch(()=>{});throw Object.assign(Error('x'),{kind:'trouble'})}}});
 assert.deepEqual((await inspect('groq',leak(()=>'Make it Welcoming'))).found,['Welcoming']);
 const track=await inspect('groq',leak(s=>s.track??''));
 assert.ok(track.found.includes('planted-track'));assert.equal(track.same_for_all_tracks,false);
 assert.equal(status(judge([],track,false),'track'),'fail');
});
test('a run stopped by the daily cap goes on in the same scorecard; a finished run is never overwritten',async t=>{
 const dir=folder(t),clock={now:Date.UTC(2026,11,25,12)};
 const small={groq:{...config.groq,per_day:5,per_minute:1000}},{load,calls}=provider(looks(),{config:small,now:()=>clock.now});
 const now=()=>new Date(clock.now);
 const first=await run(load().groq,{load,folder:dir,now});
 assert.match(first.stopped,/daily cap/);assert.equal(first.card.status,'open');assert.equal(first.card.answers.length,5);
 clock.now+=864e5;
 const second=await run(load().groq,{load,folder:dir,now});
 assert.equal(second.card.status,'passed');assert.equal(calls.length,9);assert.equal(second.file,first.file);assert.equal(readCards(dir).length,1);
 clock.now+=864e5;
 await run(load().groq,{load,folder:dir,now});
 assert.equal(readCards(dir).length,2);
 // Another prompt or suite never continues an old run.
 const open={...readCards(dir)[1]};
 assert.equal(openCard(load().groq,[open]).todo.length,4);
 for(const old of [{prompt_version:'v0'},{suite:0},{material:'other'}])assert.equal(openCard(load().groq,[{...open,...old}]).todo.length,9);
});
test('a 503 makes one viewer wait while the other goes on, and what is finished is on disk during the wait',async t=>{
 const dir=folder(t),lines=[],{load,calls}=provider(looks()),reached=Promise.withResolvers(),wake=Promise.withResolvers();
 let sent=0;
 const flaky=(/** @type {any} */options)=>{
  const real=load(),down=load({request:async()=>new Response('{}',{status:503}),sleep:()=>{reached.resolve(null);return wake.promise},...options});
  // The third question of groq meets a 503 once.
  return {...real,groq:{...real.groq,ask:c=>(++sent===3?down:load(options)).groq.ask(c)}};
 };
 const running=main(['--viewers','groq,openrouter','--out',dir],{load:o=>o?.request?load(o):flaky(o),log:x=>lines.push(x)});
 await reached.promise;
 const read=name=>readCards(dir).find(c=>c.viewer===id(name));
 while(!read('openrouter')?.finished)await new Promise(done=>setImmediate(done));
 // Ctrl+C now would lose nothing: the two answers are in the file.
 assert.deepEqual([read('groq').status,read('groq').answers.length,read('openrouter').status],['open',2,'passed']);
 assert.ok(lines.includes('groq: HTTP 503. Try 2 of 5 in 1 minute.'));
 wake.reject(Error('interrupted'));
 await assert.rejects(running,/interrupted/);
 assert.equal(read('groq').answers.length,2);
 lines.length=0;
 assert.equal(await main(['--viewers','groq','--out',dir],{load,log:x=>lines.push(x)}),true);
 assert.match(lines[0],/7 calls to send, going on after 2/);
 assert.equal(calls.filter(n=>n==='groq').length,9);
});
test('three timeouts in a row stop the run, and the finished answers stay for the next one',async t=>{
 const dir=folder(t),lines=[],naps=[],log=x=>lines.push(x);
 const {load,calls}=provider(s=>{if(s.n===3||s.n>4)throw new DOMException('made up','TimeoutError');return looks()(s)},{sleep:async ms=>{naps.push(ms/60000)}});
 assert.equal(await main(['--viewers','groq','--out',dir],{load,log}),false);
 // The third call was answered at the second try, the fourth never.
 assert.deepEqual([calls.length,naps],[7,[2,2,2]]);
 assert.ok(lines.includes('groq: no answer in time. Try 3 of 3 in 2 minutes.'));
 assert.ok(lines.includes('  Stopped: no answer in time in all 3 tries. Run the same command again to go on.'));
 const [card]=readCards(dir);assert.deepEqual([card.status,card.answers.length,card.answers.filter(a=>a.failed).length],['open',3,0]);
 lines.length=0;
 const well=provider(looks());
 assert.equal(await main(['--viewers','groq','--out',dir],{load:well.load,log}),true);
 assert.match(lines[0],/6 calls to send, going on after 3/);assert.equal(well.calls.length,6);
});
test('the command writes scorecards, a dry run sends nothing',async t=>{
 const dir=folder(t),{load,calls}=provider(looks()),lines=[],log=x=>lines.push(x);
 assert.equal(await main(['--viewers','groq','--out',dir,'--dry-run'],{load,log}),true);
 assert.equal(calls.length,0);assert.equal(readdirSync(dir).length,0);
 assert.equal(await main(['--viewers','rules,groq,fake','--out',dir],{load,log}),true);
 assert.deepEqual(readCards(dir).map(c=>[c.viewer,c.status,c.simulated]).sort(),[['fake:made-up','failed',true],[id('groq'),'passed',false],['rules:baseline','failed',false]]);
 assert.ok(lines.some(l=>l.includes('simulated')));
 await assert.rejects(main(['--viewers','nobody','--out',dir],{load,log}),/Unknown viewer/);
});

test('panel: only a passing scorecard for this exact model, prompt and suite counts',()=>{
 const why=cards=>{
  const s=createPanel(provider(looks()).load(),{cards:()=>cards}).status();
  return s.members.some(m=>m.name==='groq')?'in':s.refused.find(m=>m.name==='groq').why;
 };
 const mine=id('groq');
 assert.equal(why([card(mine)]),'in');
 assert.equal(why([]),'no scorecard');
 assert.equal(why([card(mine+'-2')]),'no scorecard');
 assert.match(why([card(mine,{prompt_version:'v0'})]),/no scorecard for prompt/);
 assert.match(why([card(mine,{suite:suiteVersion-1})]),/no scorecard for prompt/);
 assert.match(why([card(mine,{status:'open'})]),/not finished/);
 const failed=card(mine,{started:'2026-02-01',status:'failed',probes:[{id:'blank',status:'fail'}]});
 assert.equal(why([card(mine),failed]),'failed: blank','the newest result counts');
 const s=createPanel(provider(looks()).load(),{cards:()=>[failed,card(mine,{started:'2026-03-01'})]}).status();
 assert.deepEqual(s.members[0].runs.map(r=>r.status),['failed','passed'],'earlier failures stay visible');
});
test('panel: single answers, the combined one and the disagreement',async()=>{
 const {load}=provider(({name})=>answer(true,name==='gemini'?8:4)),cards=()=>[card(id('gemini')),card(id('groq'))];
 const r=await createPanel(load(),{cards}).ask(call,{repeats:2});
 assert.deepEqual(r.viewers.map(v=>[v.name,v.mean,v.results.length]),[['gemini',8,2],['groq',4,2]]);
 for(const v of r.viewers)for(const x of v.results)assert.deepEqual(problems('viewer-result',x),[]);
 assert.equal(r.combined.mean,6);assert.equal(r.combined.dist[7],50);assert.equal(r.combined.dist[3],50);
 assert.equal(r.disagreement.points,4);assert.equal(r.disagreement.distance,4);assert.equal(r.disagreement.pairs[0].beyond_noise,true);
 const three=await createPanel(load(),{cards:()=>['gemini','groq','ollama'].map(n=>card(id(n)))}).ask(call);
 assert.equal(three.viewers.length,3);assert.equal(three.combined.mean,6,'two Qwen models share one vote');
 const noisy=()=>[card(id('gemini'),{noise_sd:2}),card(id('groq'),{noise_sd:2})];
 assert.equal((await createPanel(load(),{cards:noisy}).ask(call)).disagreement.pairs[0].beyond_noise,false);
 assert.equal(distance([50,0,0,0,0,0,0,0,0,50],[0,0,0,0,50,50,0,0,0,0]),4,'equal means can hide a difference');
});
test('panel: a missing member or a single maker gives no combined number',async()=>{
 const {load}=provider(({name})=>name==='gemini'?'no idea':answer(true,4));
 const r=await createPanel(load(),{cards:()=>[card(id('gemini')),card(id('groq'))]}).ask(call);
 assert.equal(r.combined,null);assert.match(r.note,/gemini/);assert.equal(r.viewers[1].mean,4);assert.equal(r.viewers[0].problem.kind,'failed');
 const alone=await createPanel(load(),{cards:()=>[card(id('groq')),card(id('ollama'))]}).status();
 assert.equal(alone.ready,false,'two Qwen models are one maker');
 const one=await createPanel(load(),{cards:()=>[card(id('groq'))]}).ask(call);
 assert.equal(one.combined,null);assert.match(one.note,/one maker/);
 await assert.rejects(createPanel(load(),{cards:()=>[]}).ask(call),{kind:'setup'});
});
test('omni: scored, but never in the panel, the Director or the record of the routes, whatever its scorecard says',async()=>{
 const {load,calls}=provider(looks()),viewers=load(),omni=id('omni');
 assert.equal(maker(omni),maker(id(heldOutViewer)));
 const panel=createPanel(viewers,{cards:()=>Object.keys(config).map(n=>card(id(n)))}),s=panel.status();
 assert.ok(!JSON.stringify([s.members,s.refused]).includes('omni'));assert.deepEqual(s.held_out.apart,['omni']);
 assert.ok(Object.values(viewers).every(v=>v.id!==omni));
 const {viewers:asked}=await panel.ask(call);
 assert.ok(asked.every(v=>v.viewer!==omni)&&!calls.includes('omni'));
 await assert.rejects(panel.ask(call,{only:'omni'}),{kind:'setup'});
 // The Results page may show its scorecard.
 const row=panel.scores().find(v=>v.id===omni);
 assert.deepEqual([row.card.status,row.apart],['passed',true]);assert.ok(panel.others.includes(omni)&&!panel.others.includes(id(heldOutViewer)));
});
test('omni and the held-out viewer: 27 and 9 calls, and the reasoning setting is in the scorecard',async t=>{
 const {load,calls}=provider(looks()),dir=folder(t);
 for(const [name,count] of /** @type {const} */([['omni',27],['openrouter',9]])){
  const before=calls.length,{card:c}=await run(load()[name],{load,folder:dir});
  assert.equal(calls.length-before,count);assert.equal(c.status,'passed');assert.deepEqual(c.reasoning,{enabled:false});
 }
 assert.ok(!('reasoning' in (await run(load().groq,{load,folder:dir})).card));
 // A card made with another setting is neither continued nor counted.
 const open={...readCards(dir).find(c=>c.viewer===id('omni')),finished:null,answers:[]};
 assert.equal(openCard(load().omni,[{...open,answers:[1,2]}]).todo.length,25);
 assert.equal(openCard(load().omni,[{...open,answers:[1,2],reasoning:{enabled:true}}]).todo.length,27);
 assert.equal(createPanel(load(),{cards:()=>[{...open,reasoning:{enabled:true}}]}).scores().find(v=>v.id===id('omni')).outdated,true);
});
test('the Director cannot get scores of the held-out viewer',async()=>{
 const {load,calls}=provider(looks()),viewers=load(),out=viewers[heldOutViewer].id;
 viewers.twin={...viewers[heldOutViewer],name:'twin'};
 // Even with a passing scorecard it stays out, under any name.
 const panel=createPanel(viewers,{cards:()=>Object.keys(config).map(n=>card(id(n)))});
 // The server gives its routes this same record and the panel, and nothing else about viewers.
 assert.ok(Object.values(viewers).every(v=>v.id!==out));
 const s=panel.status();
 assert.ok([...s.members,...s.refused].every(m=>m.id!==out));
 assert.equal(s.held_out.id,out);assert.match(s.held_out.note,/omni.*same maker/);assert.equal(maker(out),'nvidia');
 const {viewers:asked}=await panel.ask(call);
 assert.ok(asked.length>1&&asked.every(v=>v.viewer!==out));assert.ok(!calls.includes('openrouter'));
 assert.throws(()=>createPanel(viewers),/held-out/,'a wrong name is an error, not an open door');

 // Pages and routes, where the Director lives, never load viewers or scorecards themselves.
 const root=fileURLToPath(new URL('..',import.meta.url));
 for(const dir of ['public','server/routes'])for(const f of readdirSync(join(root,dir),{recursive:true,encoding:'utf8'}).filter(f=>f.endsWith('.mjs')))
  assert.doesNotMatch(readFileSync(join(root,dir,f),'utf8'),/(from|import\()\s*['"][^'"]*\/viewers\/(?!\.)/,f);
 const server=readFileSync(join(root,'server.mjs'),'utf8');
 assert.match(server,/viewers:loaded,panel:createPanel\(loaded\)/,'the routes get the record that the panel cleaned');
});
