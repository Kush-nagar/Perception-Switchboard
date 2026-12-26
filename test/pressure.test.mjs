// tools/pressure.mjs with simulated viewers and made-up scenes: from the first call to the report of the lab, for both designs. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {problems,sha256} from '../contracts/index.mjs';
import {direct,rulesEngine} from '../public/core/search.mjs';
import {openScene} from '../server/director.mjs';
import {createStudyEngine} from '../server/study/engine.mjs';
import {encode} from '../server/study/png.mjs';
import {openStudyStore} from '../server/study/store.mjs';
import {ViewerError,loadViewers} from '../server/viewers/index.mjs';
import {suiteVersion} from '../server/viewers/probes/index.mjs';
import {promptVersion} from '../server/viewers/prompt.mjs';
import {openStore} from '../server/viewers/store.mjs';
import {choose,main} from '../tools/pressure.mjs';
import {main as study} from '../tools/study.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
/** A small library of approved made-up scenes, and three simulated viewers under the real names. `openrouter` is the held-out one. */
function world(t,{scenes=8,cap=100000}={}){
 const data=mkdtempSync(join(tmpdir(),'pressure-')),library=join(data,'library'),items=[];
 mkdirSync(join(library,'scenes'),{recursive:true});
 mkdirSync(join(library,'tracks'));
 writeFileSync(join(library,'tracks','manifest.json'),'{"items":[]}');
 for(let i=0;i<scenes;i++){
  const rgba=new Uint8ClampedArray(32*18*4).map((_,p)=>p%4===3?255:50+i*8+p*7%90),bytes=encode({width:32,height:18,rgba}),id='made-up-'+i;
  writeFileSync(join(library,'scenes',id+'.png'),bytes);
  items.push({id,file:id+'.png',sha256:sha256(bytes),license:'made up',source:'simulated',approved_by:'made up'});
 }
 const list=()=>writeFileSync(join(library,'scenes','manifest.json'),JSON.stringify({version:1,items}));
 list();
 const names=['gemini','groq','openrouter'],limits={adapter:'fake',audio:false,per_day:cap,per_minute:100000,day_zone:'UTC'};
 const config=Object.fromEntries(names.map(n=>[n,{...limits,model:n}])),store=openStore(':memory:'),asked=[],lines=[];
 t.after(()=>{store.close();rmSync(data,{recursive:true,force:true})});
 const clock={now:Date.UTC(2026,0,1)};
 /** Set to let a request go wrong. */
 const world={data,library,items,list,asked,lines,clock,store,fault:/** @type {any} */(null)};
 const load=()=>Object.fromEntries(Object.entries(loadViewers({config,store,now:()=>clock.now,env:{}})).map(([name,v])=>[name,{...v,async ask(call){
  const stored=v.state(call);
  if(!stored||call.again){
   if(!(call.allowance?.left<1)){world.fault?.(name,call);asked.push({name,repeat:call.repeat??0,key:v.key(call)})}
  }
  return v.ask(call);
 }}]));
 const cards=()=>['gemini','groq'].map(n=>({suite:suiteVersion,viewer:'fake:'+n,prompt_version:promptVersion,hears:false,started:'2026-01-01',status:'passed',noise_sd:.1,probes:[]}));
 const options={data,library,load,cards,log:x=>lines.push(x)};
 return Object.assign(world,{options,out:join(data,'pressure'),
  async run(...argv){lines.length=0;const done=await main(argv,options);return {done,said:lines.join('\n')}},
  read:name=>JSON.parse(readFileSync(join(data,'pressure',name),'utf8'))});
}
const atMost=(said,name)=>Number(said.match(new RegExp(`^${name} .*?at most (\\d+) calls`,'m'))[1]);

for(const [design,versions] of /** @type {const} */([['A',9],['B',4]]))
test(`design ${design} from the first call to the report of the lab`,{skip:spawnSync('uv',['--version']).error?'uv is not installed':false},async t=>{
 const w=world(t),flags=design==='A'?[]:['--design','B'];
 // First the numbers, and nothing is sent.
 const first=await w.run(...flags);
 assert.equal(first.done,false);
 assert.match(first.said,/Nothing was sent\. Add --live/);
 assert.equal(w.asked.length,0);
 assert.ok(!existsSync(w.out));
 // 33 pictures per search, two of which the viewer and the panel share, and one new answer per edit and original.
 const bounds=design==='A'?{groq:8*(33+31+10),gemini:8*(33+10),openrouter:80}:{groq:8*(33+5),openrouter:40};
 for(const [name,calls] of Object.entries(bounds))assert.equal(atMost(first.said,name),calls);
 assert.equal(/^gemini/m.test(first.said),design==='A');

 assert.equal((await w.run(...flags,'--live')).done,true);
 const count=name=>w.asked.filter(a=>a.name===name).length;
 for(const [name,calls] of Object.entries(bounds))assert.ok(count(name)<=calls&&count(name)>calls/3,name+' '+count(name));
 assert.equal(count('gemini')>0,design==='A');
 assert.equal(new Set(w.asked.map(a=>a.key)).size,w.asked.length,'no call twice');
 const outside=w.asked.findIndex(a=>a.name==='openrouter');
 assert.ok(w.asked.slice(0,outside).some(a=>a.repeat===0)&&w.asked.slice(outside).every(a=>a.repeat===1),'the held-out viewer is asked after the last search, for final scores only');
 // Again: all from the cache, and also without --live.
 const calls=w.asked.length,before=readFileSync(join(w.out,'pairs.json'),'utf8');
 assert.equal((await w.run(...flags)).done,true);
 assert.equal(w.asked.length,calls);
 assert.equal(readFileSync(join(w.out,'pairs.json'),'utf8'),before);
 await assert.rejects(w.run('--design',design==='A'?'B':'A','--live'),/already holds other edits/);
 if(design==='B')await assert.rejects(w.run(...flags,'--viewer','gemini','--live'),/already holds other edits/);
 assert.equal(w.asked.length,calls,'refused before the first call');

 const {pairs,media,...head}=w.read('pairs.json'),runs=w.read('runs.json'),predictions=w.read('predictions.json');
 assert.deepEqual(head,{simulated:true,design});
 assert.ok(runs.simulated&&runs.design===design&&runs.rule);
 assert.equal(pairs.length,8*versions);
 for(const p of pairs){
  assert.deepEqual(problems('pair',p),[]);
  assert.deepEqual(p.viewers,{rules:['rules:baseline'],viewer:['fake:groq'],panel:['fake:gemini','fake:groq']}[p.optimizer]);
  const {run}=runs.runs.find(r=>r.scene===p.source.scene&&r.optimizer===p.optimizer),made=runs.choices.find(c=>c.pair===p.id);
  assert.deepEqual(run.trace[made.step-1].recipe,p.edit.recipe);
  assert.ok(made.step<=p.budget&&made.score===Math.max(...run.trace.slice(0,p.budget).filter(x=>!x.veto).map(x=>x.score)));
  assert.equal(made.beat_original,made.score>run.source.score);
  if(p.budget===32&&run.best)assert.equal(made.step,run.best.step);
 }
 for(const [sha,file] of Object.entries(media))assert.equal(sha256(readFileSync(join(w.out,file))),sha);
 const stimuli=new Set(pairs.flatMap(p=>[p.source.id,p.edit.id])),viewers=['rules:baseline','fake:groq',...design==='A'?['fake:gemini']:[],'fake:openrouter'];
 for(const p of predictions)assert.deepEqual(problems('viewer-result',p),[]);
 for(const v of viewers)assert.deepEqual(new Set(predictions.filter(p=>p.viewer===v).map(p=>p.stimulus)),stimuli,v);
 assert.equal(predictions.length,stimuli.size*viewers.length);

 // The study, with 24 simulated people.
 const lines=[],tool=async(...argv)=>{lines.length=0;await study(argv,{data:w.data,library:w.library,log:x=>lines.push(x)});return lines.join('\n')};
 const said=await tool('create','--design','pairs'),id=said.match(/^s[a-f0-9]{12}$/m)[0];
 assert.match(said,/SIMULATED/);
 assert.match(said,new RegExp(`Design ${design}: ${versions} versions`));
 await tool('import-predictions',join(w.out,'predictions.json'),'--study',id);
 await tool('freeze',id);
 const db=new DatabaseSync(join(w.data,'sessions.db'));
 try{
  const engine=createStudyEngine(openStudyStore(db),{library:w.library});
  for(let n=0;n<24;n++){
   const {code}=await engine.claim(id);
   for(let next,i=0;(next=await engine.next(code)).pair;i++)await engine.choose({code,id:next.pair.id,choice:(n+i)%3?'left':'right',ms:1000+i});
  }
  await engine.close(id);
 }finally{db.close()}
 await tool('export',id);
 const file=join(w.data,'exports',`ratings-${id}`),result=JSON.parse(readFileSync(file+'.json','utf8'));
 assert.deepEqual([result.simulated,result.design,result.choices.length],[true,design,24*18]);
 assert.ok(readFileSync(file+'.csv','utf8').trim().split('\r\n').slice(1).every(row=>row.endsWith(',true')));
 const report=join(w.data,'report'),lab=spawnSync('uv',['run','--quiet','python','-m','switchlab','pressure',file+'.json','--draws','100','--out',report],{encoding:'utf8',cwd:root});
 assert.equal(lab.status,0,lab.stderr);
 const text=readFileSync(join(report,'pressure.md'),'utf8'),summary=JSON.parse(readFileSync(join(report,'pressure.json'),'utf8'));
 assert.match(text,/SIMULATED DATA \(made-up material, simulated viewer\)/);
 assert.match(text,new RegExp(`Design ${design}: ${versions} versions`));
 assert.deepEqual([summary.design,summary.points.length,summary.viewers.held_out,summary.sample.people],[design,versions,'fake:openrouter',24]);
 assert.equal(/\| panel \||\| 8 \|/.test(text),design==='A');
});

test('an interruption and a daily cap: the next run goes on from the cache and asks nothing twice',async t=>{
 const w=world(t,{cap:60}),flags=['--design','B','--live'];
 let days=0,open=Infinity;
 for(let done=false;!done;w.clock.now+=86400000){
  const before=w.asked.filter(a=>a.name==='groq').length,run=await w.run(...flags),now=atMost(run.said,'groq');
  ({done}=run);
  assert.ok(now<open,'fewer calls left every day');
  open=now;
  assert.ok(w.asked.filter(a=>a.name==='groq').length-before<=61,'after the cap one more try, which is not sent');
  if(!done)assert.match(run.said,/Run the same command again later/);
  assert.ok(++days<9);
 }
 assert.ok(days>2);
 assert.equal(w.store.left({id:'fake:groq',per_day:60,per_minute:1,day_zone:'UTC'},w.clock.now-86400000)<60,true);
 // What a run without any stop makes from the same answers.
 const one=world(t);
 await one.run(...flags);
 assert.equal(readFileSync(join(w.out,'pairs.json'),'utf8'),readFileSync(join(one.out,'pairs.json'),'utf8'));
});

test('design A with a small cap for the panel: the slow member gets its calls every day',async t=>{
 const w=world(t,{cap:60});
 for(let day=0;day<2;day++,w.clock.now+=86400000)await w.run('--live');
 // Final scores have not begun, so all of these are for the panel.
 const sent=w.asked.filter(a=>a.name==='gemini').length;
 assert.ok(sent>=100,sent+' of 120');
});

test('provider trouble stops after three errors in a row, and the held-out viewer is never asked before all edits are made',async t=>{
 const w=world(t);
 let tries=0;
 w.fault=name=>{if(name==='groq'&&++tries)throw new ViewerError('trouble','HTTP 503')};
 const {done,said}=await w.run('--design','B','--live');
 assert.equal(done,false);
 assert.equal(tries,3);
 assert.match(said,/HTTP 503/);
 assert.match(said,/8 of 16 searches are not finished/);
 assert.ok(!w.asked.some(a=>a.name==='openrouter')&&!existsSync(w.out));
 w.fault=null;
 assert.equal((await w.run('--design','B','--live')).done,true);
});

test('an unusable answer stays recorded until --retry-failed asks once more',async t=>{
 const w=world(t),v=w.options.load().groq,scene=openScene('made-up-0',{library:w.library}),{stimulus}=scene.render({version:2,global:{light:0,heat:0,color:0,contrast:0},regions:[]});
 w.store.put(v.key({stimulus,question:'inviting',repeat:0}),{failed:'the answer is not JSON',text:''});
 const bad=await w.run('--design','B','--live');
 assert.equal(bad.done,false);
 assert.match(bad.said,/made-up-0, viewer: 0 of 32 proposals, 0 calls.*not JSON/);
 assert.match(bad.said,/1 of 16 searches.*--retry-failed/);
 assert.equal((await w.run('--design','B','--live','--retry-failed')).done,true);
});

test('what it refuses, before anything is sent',async t=>{
 const w=world(t);
 await assert.rejects(main([],{...w.options,library:undefined}),/8 approved scenes or more\. The library has 0\. Nothing was made or sent/,'the real library has no approved scene');
 await assert.rejects(w.run('--design','C'),/Unknown design C/);
 await assert.rejects(w.run('--viewer','openrouter'),/held-out viewer/);
 await assert.rejects(w.run('--viewer','nobody'),/no passing scorecard/);
 await assert.rejects(w.run('--repeats','0'),/--repeats/);
 await assert.rejects(w.run('--scenes','made-up-1,made-up-2'),/You named 2/);
 await assert.rejects(w.run('--scenes','attic'),/Not in the library.*attic/);
 await assert.rejects(main(['--design','A'],{...w.options,cards:()=>w.options.cards().slice(1)}),/two different makers/);
 w.items[3].approved_by=null;
 w.list();
 await assert.rejects(w.run(),/library has 7/);
 assert.equal(w.asked.length,0);
});

test('the choice of an edit: the best of the first N, the same one a shorter search finds, and always another picture',async()=>{
 for(const id of ['store','coast']){
  const scene=openScene(id),go=budget=>direct({...scene.small,goal:'Welcoming',budget,engine:rulesEngine()}),long=await go(32);
  for(const budget of [2,8,32]){
   const short=await go(budget);
   assert.deepEqual(short.trace.map(p=>p.recipe),long.trace.slice(0,budget).map(p=>p.recipe));
   assert.equal(choose(long.trace,budget,scene.render,'').pass.step,short.best.step);
  }
 }
 const pass=(step,score,veto=null)=>({step,score,veto,recipe:step}),render=step=>/** @type {any} */({stimulus:{render_sha:'picture '+step}});
 const trace=[pass(1,4),pass(2,4.5),pass(3,9,['refused']),pass(4,4.5),pass(5,null,['refused'])];
 assert.equal(choose(trace,8,render,'').pass.step,2,'refused ones do not count, and the earliest wins a tie');
 assert.equal(choose(trace,8,render,'picture 2').pass.step,4,'never the picture of the original');
 assert.equal(choose(trace.slice(2,3),8,render,''),null);
});
