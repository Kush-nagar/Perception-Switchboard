// The Director, the Guard and the scores the Studio gets. All viewers here are made up and nothing uses the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createGuard} from '../public/core/guard.mjs';
import {axes,legalRecipe,neutral,toRecipe} from '../public/core/recipe.mjs';
import {render} from '../public/core/render.mjs';
import {averages} from '../public/core/rules.mjs';
import {direct,goals,readReason,rulesEngine} from '../public/core/search.mjs';
import {problems} from '../contracts/index.mjs';
import {openScene,viewerEngine} from '../server/director.mjs';
import {sender} from '../server/http.mjs';
import route,{mostCalls} from '../server/routes/viewers.mjs';
import {ViewerError,loadViewers} from '../server/viewers/index.mjs';
import {createPanel} from '../server/viewers/panel.mjs';
import {suiteVersion} from '../server/viewers/probes/index.mjs';
import {promptVersion} from '../server/viewers/prompt.mjs';
import {openStore} from '../server/viewers/store.mjs';

const store=openScene('store'),coast=openScene('coast');
/** A made-up viewer engine. rate gets the recipe and returns the score, or throws. */
function made(rate,reason=(/** @type {any} */_)=>'A place.'){
 const seen=[];
 return {seen,kind:'viewer',viewers:['made:up'],margin:.5,async score(call){
  seen.push(call);
  return {score:rate(call.recipe,seen.length),calls:1,viewers:[{viewer:'made:up',mean:5,reason:reason(call.recipe),place_visible:true}]};
 }};
}
const sum=r=>r.global.light+r.global.heat+r.regions.reduce((s,x)=>s+x.light+x.heat,0);

for(const scene of [store,coast])for(const goal of Object.keys(goals))for(const feedback of [true,false])test(`rules engine: ${scene.id}, ${goal}, feedback ${feedback}: exactly 2, 8 and 32 proposals`,async()=>{
 const best=[];
 for(const budget of [2,8,32]){
  const run=await direct({...scene.small,goal,budget,feedback});
  assert.equal(run.status,'finished');assert.equal(run.trace.length,budget);assert.equal(run.calls,0);
  assert.equal(new Set(run.trace.map(t=>JSON.stringify(t.recipe))).size,budget,'no proposal twice');
  for(const t of run.trace){
   assert.ok(legalRecipe(t.recipe));assert.ok(t.because.length>10);assert.equal(t.veto===null,t.score!==null);assert.ok(Number.isInteger(t.ms));
   if(!t.veto)assert.equal(t.change,Math.round((t.score-run.source.score)*100)/100);
  }
  const allowed=run.trace.filter(t=>!t.veto).map(t=>t.change*goals[goal].sense),top=Math.max(0,...allowed);
  assert.equal(run.best?run.best.change*goals[goal].sense:0,top,'the best is the best score, whatever the hand-written look was');
  assert.equal(run.reached,top>=.5);
  best.push(top);
 }
 assert.ok(best[0]<=best[1]&&best[1]<=best[2]&&best[2]>1);
});
test('the same run twice is the same, and the source is not touched',async()=>{
 const before=store.small.src.slice(),go=()=>direct({...store.small,goal:'Eerie',budget:8,now:()=>0});
 assert.deepEqual(await go(),await go());assert.deepEqual(store.small.src,before);
});
test('without feedback no score changes a proposal; with feedback it does',async()=>{
 const go=(feedback,rate)=>direct({...store.small,goal:'Welcoming',feedback,engine:made(rate)}).then(r=>r.trace.map(t=>t.recipe));
 const up=r=>5+sum(r)/200,down=r=>5-sum(r)/200;
 assert.deepEqual(await go(false,up),await go(false,down));
 const [a,b]=[await go(true,up),await go(true,down)];
 assert.deepEqual(a[0],b[0],'nothing to learn from before the first pass');assert.notDeepEqual(a,b);
});
test('the first proposal claims no critique; later ones quote what the viewer said',async()=>{
 const run=await direct({...store.small,goal:'Welcoming',budget:3,engine:made(r=>5+sum(r)/200,()=>'Cozy, but the street is dark.')});
 assert.match(run.trace[0].because,/No edit has been judged yet/);
 assert.match(run.trace[1].because,/made:up called the distance "dark", which works against the goal: exposure of the distance goes from 0 to \+24/);
 assert.deepEqual(run.trace[1].changed,[{mask:'far',axis:'light',from:0,to:24}]);
 const eerie=await direct({...store.small,goal:'Eerie',budget:3,engine:made(r=>5+sum(r)/200,()=>'Warm windows.')});
 assert.match(eerie.trace.map(t=>t.because).join(),/called the light sources "warm", which works against the goal: temperature of the light sources goes from 0 to -24/);
});
test('reasons: the place in the same clause counts, a negation does not',()=>{
 assert.deepEqual(readReason('The windows glow, but the pavement looks cold').map(h=>[h.axis,h.level,h.mask]),[['light',1,'lights'],['heat',-1,'near']]);
 assert.deepEqual(readReason('Warm light glows from the windows onto the dark pavement').map(h=>[h.word,h.mask]),[['dark','near'],['glows','lights'],['warm','lights']]);
 assert.deepEqual(readReason(averages([1,0,0,0,0])),[],'an average picture gives no hint');
 assert.deepEqual(readReason('It is not dark and there is no warm light'),[]);
 assert.deepEqual(readReason('Shelves full of food'),[]);
});
test('a change that hurts is undone',async()=>{
 const run=await direct({...store.small,goal:'Welcoming',budget:6,engine:made(r=>r.regions.length?3:6-Object.values(r.global).filter(v=>!v).length/4)});
 assert.equal(run.best.step,1);assert.match(run.trace[2].because,/wrong way, so it is undone/);assert.equal(run.trace[2].from,1);
});
test('the goal is a comparison with the source: no score is out of reach, and nothing better is said plainly',async()=>{
 const high=await direct({...store.small,goal:'Eerie',budget:4,engine:made(r=>9+sum(r)/200)});
 assert.ok(high.reached&&high.best.score>5,'less inviting than a source of 9, though far from 2');
 const same=await direct({...store.small,goal:'Welcoming',budget:4,engine:made(()=>7)});
 assert.equal(same.best,null);assert.equal(same.reached,false);assert.equal(same.trace.length,4);
 const small=await direct({...store.small,goal:'Welcoming',budget:4,engine:made((_,n)=>7+n/10)});
 assert.ok(small.best&&!small.reached,'better, but within the margin');
});
test('locks hold in every pass, for the picture and its regions',async()=>{
 for(const allowed of [['light'],['heat','color']])for(const feedback of [true,false]){
  const run=await direct({...coast.small,goal:'Eerie',allowed,budget:32,feedback});
  for(const {recipe:r} of run.trace){
   for(const k of axes)if(!allowed.includes(k))assert.equal(r.global[k],0);
   for(const x of r.regions)assert.ok((allowed.includes('light')||!x.light)&&(allowed.includes('heat')||!x.heat));
  }
 }
});
test('a scene without masks gets global proposals only',async()=>{
 const {src,width}=store.small,run=await direct({src,width,goal:'Welcoming',budget:32,engine:made(r=>5+sum(r)/200,()=>'The lamps are dark.')});
 assert.ok(run.trace.every(t=>!t.recipe.regions.length));assert.match(run.trace[1].because,/called it "dark"/);
});
test('one control and no masks: every proposal still differs, and the run ends',async()=>{
 for(const goal of Object.keys(goals))for(const feedback of [true,false])for(const budget of [32,200]){
  const {src,width}=store.small,run=await direct({src,width,goal,allowed:['light'],budget,feedback});
  assert.equal(new Set(run.trace.map(t=>t.recipe.global.light)).size,budget);
 }
 await assert.rejects(direct({...store.small,goal:'Eerie',budget:201}),/1 to 200/);
});
test('a step back after a turnaround is not called going on',async()=>{
 for(const scene of [store,coast])for(const goal of Object.keys(goals))for(const allowed of [axes,['light']]){
  const {trace}=await direct({...scene.small,goal,allowed,budget:60});
  for(const t of trace)assert.ok(!/turn around.*goes on/.test(t.because),t.because);
 }
});
test('cancel in the middle keeps the finished passes, also while a viewer is still answering',async()=>{
 const stop=new AbortController();
 const run=await direct({...store.small,goal:'Welcoming',signal:stop.signal,progress:({run})=>{if(run.trace.length===3)stop.abort()}});
 assert.equal(run.status,'cancelled');assert.equal(run.trace.length,3);assert.ok(run.best);
 const late=new AbortController(),engine=made(r=>5+sum(r)/200),score=engine.score.bind(engine);
 engine.score=async call=>{if(engine.seen.length===2){late.abort();call.signal.throwIfAborted()}return score(call)};
 const cut=await direct({...store.small,goal:'Welcoming',engine,signal:late.signal});
 assert.deepEqual([cut.status,cut.trace.length,cut.problem],['cancelled',1,null]);
});
test('a viewer that fails leaves an incomplete run with its finished passes',async()=>{
 for(const at of [1,4]){
  const run=await direct({...store.small,goal:'Welcoming',engine:made((r,n)=>{if(n===at)throw Object.assign(Error('no connection'),{calls:2});return 5+sum(r)/200})});
  assert.deepEqual([run.status,run.problem,run.trace.length,run.calls],['incomplete','no connection',Math.max(0,at-2),at-1+2]);
  assert.equal(!!run.best,at>1);
 }
});
test('an edit in which a viewer finds no place is refused, however well it scores',async()=>{
 const engine=made(()=>5),plain=engine.score.bind(engine);
 engine.score=async call=>{const r=await plain(call),blind=sum(call.recipe)>0;return {...r,score:blind?10:5,viewers:[{...r.viewers[0],place_visible:!blind}]}};
 const run=await direct({...store.small,goal:'Welcoming',budget:4,engine});
 assert.equal(run.best,null);assert.equal(run.reached,false);
 const {veto,score,change,gain,viewers}=run.trace[0];
 assert.deepEqual({veto,score,change,gain},{veto:["the viewer can't see a place"],score:null,change:null,gain:null});assert.equal(viewers[0].place_visible,false);
});
test('a viewer that finds no place in the original ends the run before any proposal, with the reason and the calls spent',async()=>{
 const engine=made(()=>5),plain=engine.score.bind(engine);
 engine.score=async call=>{const r=await plain(call);return {...r,viewers:[{...r.viewers[0],place_visible:engine.seen.length>1}]}};
 const run=await direct({...store.small,goal:'Welcoming',budget:4,engine});
 assert.deepEqual([run.status,run.problem,run.trace.length,run.calls,run.best,run.reached],['incomplete',"The original has no valid score: the viewer can't see a place.",0,1,null,false]);
 assert.deepEqual([run.source.score,run.source.veto,run.source.viewers[0].place_visible],[null,["the viewer can't see a place"],false]);
});
test('Guard: reasons in plain words for locks, clipping and hidden detail, and it never learns the goal',()=>{
 for(const {small} of [store,coast]){
  const guard=createGuard(small),why=recipe=>guard(recipe,render(small.src,recipe,small.masks)).join(' '),r=(g,regions=[])=>({...toRecipe({...neutral,...g}),regions});
  assert.equal(why(r({})),'');assert.equal(why(r(goals.Welcoming.start)),'');assert.equal(why(r({contrast:-60})),'');
  assert.match(why(r({light:100,contrast:100})),/[\d.]+% of the picture would be pure black or white\. The source has [\d.]+%, the limit is [\d.]+%\./);
  assert.match(createGuard({...small,allowed:['light']})(r({heat:5}),small.src).join(),/changes temperature, which is locked/);
 }
 assert.doesNotMatch(createGuard.toString(),/goal|sense/);
});
test('Guard: hiding most edges of one region is refused although the whole picture keeps most of its own',()=>{
 // Left fifth: a fine soft pattern. The rest: a strong one.
 const width=100,src=new Uint8ClampedArray(width*50*4).fill(255),soft=new Uint8Array(width*50);
 for(let p=0;p<width*50;p++){const left=p%width<20,v=120+(p%2?1:-1)*(left?5:40);src.set([v,v,v],p*4);if(left)soft[p]=255}
 const masks={near:soft},guard=createGuard({src,width,masks});
 const dim=light=>{const r={...toRecipe(neutral),regions:[{mask:'near',light,heat:0}]};return guard(r,render(src,r,masks))};
 assert.deepEqual(dim(-40),[]);
 assert.match(dim(-100).concat(guard(toRecipe({...neutral,light:-100}),render(src,{...toRecipe({...neutral,light:-100}),regions:[{mask:'near',light:-100,heat:0}]},masks))).join(' '),/hides \d+% of the visible edges in the foreground\. More than half/);
});

// From here on: the panel, with made-up answers behind real viewer code.
const config={
 gemini:{adapter:'gemini',model:'gemini-helium',audio:true,per_day:1000,per_minute:1000,day_zone:'UTC'},
 groq:{adapter:'groq',model:'qwen/qwen3.8-27b',audio:false,per_day:1000,per_minute:1000,day_zone:'UTC'},
 openrouter:{adapter:'openrouter',model:'nvidia/nemotron-3.5-super-vl:free',audio:false,reasoning:{enabled:false},per_day:1000,per_minute:1000,day_zone:'UTC'},
 omni:{adapter:'openrouter',model:'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',audio:true,reasoning:{enabled:false},per_day:1000,per_minute:1000,day_zone:'UTC'}
};
const passed=(name,more={})=>({suite:suiteVersion,viewer:config[name].adapter+':'+config[name].model,prompt_version:promptVersion,hears:config[name].audio,started:'2026-01-01',status:'passed',noise_sd:.1,probes:[],...more});
function panelOf(reply=(/** @type {any} */_)=>/** @type {any} */({}),cards=[passed('gemini'),passed('groq'),passed('openrouter'),passed('omni')]){
 const sent=[];
 let clock=Date.UTC(2026,0,1); // its own, so that nothing really waits
 const request=async(url,init)=>{
  const name=url.includes('googleapis')?'gemini':url.includes('groq')?'groq':'openrouter';
  sent.push({name,body:init.body});
  const own=await reply({name,n:sent.length});
  if(own instanceof Response)return own;
  const dist=Array(10).fill(0);dist[4+sent.length%3]=100;
  const text=own.text??JSON.stringify({dist,place_visible:true,reason:'Made-up answer: the street is dark.'});
  return Response.json(name==='gemini'?{candidates:[{content:{parts:[{text}]}}],modelVersion:config.gemini.model}:{model:config[name].model,choices:[{message:{content:text}}]});
 };
 const viewers=loadViewers({config,env:{PS_GEMINI_API_KEY:'a',PS_GROQ_API_KEY:'b',PS_OPENROUTER_API_KEY:'c'},request:/** @type {any} */(request),store:openStore(':memory:'),now:()=>clock,sleep:async ms=>{clock+=ms}});
 return {panel:createPanel(viewers,{cards:()=>cards}),sent};
}
test('Node: panel and single viewer as engines, with the edit as a valid Stimulus',async()=>{
 const {panel,sent}=panelOf();
 const run=await direct({...store.small,goal:'Welcoming',budget:4,engine:viewerEngine({panel,scene:store})});
 assert.equal(run.status,'finished');assert.deepEqual(run.engine.viewers,['gemini:gemini-helium','groq:qwen/qwen3.8-27b']);
 assert.equal(run.calls,sent.length);assert.equal(sent.length,2*(1+run.trace.filter(t=>!t.veto).length));
 assert.equal(run.trace[0].viewers.length,2);
 assert.deepEqual(problems('stimulus',store.render(run.trace[0].recipe).stimulus),[]);
 const again=await direct({...store.small,goal:'Welcoming',budget:4,engine:viewerEngine({panel,scene:store,only:'groq'})});
 assert.equal(again.source.calls,0,'an answer in the cache costs nothing');assert.deepEqual(again.engine.viewers,['groq:qwen/qwen3.8-27b']);
 for(const only of ['openrouter','omni'])assert.throws(()=>viewerEngine({panel,scene:store,only}),/no passing scorecard/,'the held-out viewer and omni have none here, whatever their cards say');
 assert.throws(()=>viewerEngine({panel:panelOf(undefined,[passed('groq')]).panel,scene:store}),/two different makers/);
 assert.equal(viewerEngine({panel:panelOf(undefined,[passed('groq',{noise_sd:null})]).panel,scene:store,only:'groq'}).margin,1);
});
test('one viewer of the panel, or one of several repeats, finds no place: no combined score, and the edit is refused by name',async()=>{
 const text=(place_visible,rating)=>{const dist=Array(10).fill(0);dist[rating-1]=100;return {text:JSON.stringify({place_visible,reason:place_visible?'Made-up: a street.':'Made-up: only noise.',dist})}};
 const groq='groq:qwen/qwen3.8-27b',ask=(panel,options)=>panel.ask({...store.render(toRecipe(neutral)),question:'inviting'},options);
 // The panel itself: gemini sees a place, groq does not.
 const one=await ask(panelOf(({name})=>text(name!=='groq',9)).panel);
 assert.deepEqual([one.combined,one.disagreement,one.note],[null,null,`the viewer ${groq} can't see a place`]);
 const both=await ask(panelOf(({name})=>name==='groq'?text(false,9):{text:'no idea'}).panel);
 assert.equal(both.note,`no answer from gemini; the viewer ${groq} can't see a place`);
 await assert.rejects(viewerEngine({panel:panelOf(({name})=>name==='groq'?text(false,9):{text:'no idea'}).panel,scene:store}).score({recipe:toRecipe(neutral)}),
  (/** @type {any} */e)=>/^gemini gave no answer: /.test(e.message)&&e.message.endsWith(`; the viewer ${groq} can't see a place`));
 // As an engine: two calls for the original, then groq finds no place in the edits, which score 10.
 const {panel}=panelOf(({name,n})=>text(n<3||name!=='groq',n<3?5:10)),run=await direct({...store.small,goal:'Welcoming',budget:2,engine:viewerEngine({panel,scene:store})});
 assert.deepEqual([run.status,run.best,run.source.score],['finished',null,5]);
 const pass=run.trace[0];assert.deepEqual([pass.veto,pass.score,pass.calls],[[`the viewer ${groq} can't see a place`],null,2]);
 // One "no" in three repeats, the second one, and its reason is shown.
 let n=0;
 const alone=panelOf(()=>text(++n!==2,8)).panel,engine=viewerEngine({panel:alone,scene:store,only:'groq',repeats:3}),said=await engine.score({recipe:toRecipe(neutral)});
 assert.deepEqual([said.score,said.calls,said.viewers[0].place_visible,said.viewers[0].reason],[null,3,false,'Made-up: only noise.']);
 const stopped=await direct({...store.small,goal:'Welcoming',budget:2,engine});
 assert.deepEqual([stopped.trace.length,stopped.source.veto],[0,["the viewer can't see a place"]]);
});
/** Calls the route without a socket. */
function studio(panel){
 const handle=route(/** @type {any} */({panel}));
 return async(path,body)=>{
  let out;
  const send=sender({writeHead:status=>{out={status}},end:text=>{out.data=JSON.parse(text)}});
  try{await handle({method:body===undefined?'GET':'POST',url:'/api/viewers'+path,send,json:async()=>body})}
  catch(e){if(!e.status)throw e;out={status:e.status,data:{error:e.message}}}
  return out;
 };
}
/** Both directors of a Contrarian run, as the Studio does it. */
async function contrarian(call,start){
 const {data}=await call('/start',start);
 const engine={kind:start.engine,viewers:data.viewers,margin:data.margin,async score({recipe}){
  const r=await call('/score',{run:data.run,recipe});
  if(r.status!==200)throw Object.assign(Error(r.data.error),{calls:r.data.calls});
  return r.data;
 }};
 return Promise.all(['Welcoming','Eerie'].map(goal=>direct({...store.small,goal,budget:data.budget,engine})));
}
test('route: a Contrarian run stays within 12 calls, tells no goal and never asks the held-out viewer',async()=>{
 for(const start of [{scene:'store',engine:'panel',directors:2},{scene:'store',engine:'viewer',viewer:'groq',directors:2}]){
  const {panel,sent}=panelOf(),call=studio(panel),runs=await contrarian(call,start);
  assert.deepEqual(runs.map(r=>r.status),['finished','finished']);assert.equal(runs[0].trace.length,start.engine==='panel'?2:5);
  assert.ok(sent.length<=mostCalls&&sent.length>4);assert.equal(runs[0].calls+runs[1].calls,sent.length);
  assert.ok(sent.every(s=>s.name!=='openrouter'&&!/welcoming|eerie|recipe|store/i.test(s.body.replace(/[A-Za-z0-9+/=]{200,}/g,''))));
 }
 const seen=await studio(panelOf().panel)('');
 assert.equal(seen.data.ready,true);assert.doesNotMatch(JSON.stringify(seen.data),/nemotron|omni|openrouter|held/,'the engine menu is made from this');
});
test('route: repeated requests count, so a bad day ends the run at 12 instead of going over',async()=>{
 for(const reply of [({n})=>n>2?{text:'no idea'}:{},({n})=>n%4?new Response('{}',{status:429,headers:{'retry-after':'1'}}):{}]){
  const {panel,sent}=panelOf(reply),runs=await contrarian(studio(panel),{scene:'store',engine:'panel',directors:2});
  assert.ok(sent.length<=mostCalls,sent.length+' requests');assert.ok(runs.some(r=>r.status==='incomplete'));assert.ok(runs.every(r=>r.status!=='incomplete'||r.problem));
  assert.equal(runs[0].calls+runs[1].calls,sent.length);
 }
});
test('route: stop ends the run before its next request; a new run ends the old one',async()=>{
 const {promise,resolve}=Promise.withResolvers(),{panel,sent}=panelOf(()=>promise),call=studio(panel);
 const {data}=await call('/start',{scene:'store',engine:'viewer',viewer:'groq',directors:1});assert.equal(data.budget,11);
 const recipe=toRecipe(neutral),first=call('/score',{run:data.run,recipe}),second=call('/score',{run:data.run,recipe:toRecipe({...neutral,light:9})});
 while(!sent.length)await new Promise(ok=>setImmediate(ok));
 assert.deepEqual(await call('/stop',{run:data.run}),{status:200,data:{calls:1}});resolve({});
 assert.equal((await first).status,200);
 const cut=await second;assert.equal(cut.status,502);assert.match(cut.data.error,/this run was stopped/);assert.equal(sent.length,1);
 assert.equal((await call('/score',{run:data.run,recipe})).status,409);
 const a=await call('/start',{scene:'store',engine:'viewer',viewer:'groq',directors:1});await call('/start',{scene:'coast',engine:'panel',directors:1});
 assert.equal((await call('/score',{run:a.data.run,recipe})).status,409);
});
test('route: refuses what it does not know, and says why nobody can score',async()=>{
 const call=studio(panelOf(undefined,[]).panel),{data}=await call('');
 assert.deepEqual([data.ready,data.members],[false,[]]);assert.doesNotMatch(JSON.stringify(data),/nemotron|openrouter/);
 assert.equal((await studio(panelOf().panel)('/start',{scene:'store',engine:'viewer',viewer:'omni',directors:1})).status,409);assert.deepEqual(data.refused.map(v=>v.why),['no scorecard','no scorecard']);
 const ok={scene:'store',engine:'viewer',viewer:'groq',directors:1};
 assert.equal((await call('/start',ok)).status,409);
 for(const [bad,status] of /** @type {[any,number][]} */([[{...ok,scene:'attic'},422],[{...ok,viewer:undefined},400],[{...ok,engine:'rules'},400],[{...ok,directors:3},400],[null,400]]))assert.equal((await call('/start',bad)).status,status);
 assert.equal((await call('/score',{run:'x',recipe:{}})).status,409);
 const live=studio(panelOf().panel),{data:run}=await live('/start',ok);
 assert.equal((await live('/score',{run:run.run,recipe:{version:2}})).status,400);
 await assert.rejects(panelOf().panel.ask({...store.render(toRecipe(neutral))},{only:'openrouter'}),ViewerError);
});
