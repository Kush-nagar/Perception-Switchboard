// From candidate edits to an error estimate. Every scene, prediction and rating here is SIMULATED. Nothing uses the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {sha256,spread} from '../contracts/index.mjs';
import {inspect} from '../public/core/features.mjs';
import {clipLimit} from '../public/core/guard.mjs';
import {createStudyEngine} from '../server/study/engine.mjs';
import {decode,encode} from '../server/study/png.mjs';
import {openStudyStore} from '../server/study/store.mjs';
import {main as candidates} from '../tools/candidates.mjs';
import {main as scout} from '../tools/scout.mjs';
import {readSet} from '../tools/score.mjs';
import {main as study} from '../tools/study.mjs';

const read=file=>JSON.parse(readFileSync(file,'utf8')),write=(file,x)=>writeFileSync(file,JSON.stringify(x));
/** Counts what a scoring run would send. Being asked is a failure. */
const idle=()=>({id:'fake:idle',per_day:18,key:c=>JSON.stringify([c.stimulus.render_sha,c.question,c.repeat]),state:()=>null,left:()=>18,ask(){throw Error('A live call')}});
function world(t,scenes=12){
 const data=mkdtempSync(join(tmpdir(),'scout-study-')),library=join(data,'library'),dir=join(library,'scenes'),lines=[];
 const open=[];
 t.after(()=>{for(const db of open)db.close();rmSync(data,{recursive:true,force:true})});
 mkdirSync(dir,{recursive:true});
 const items=Array.from({length:scenes+1},(_,i)=>{
  const id='simulated-scene-'+i,bytes=encode({width:8,height:1,rgba:Array.from({length:8},(_,x)=>[20+x*28+i,30+x*25,60+x*18,255]).flat()});
  writeFileSync(join(dir,id+'.png'),bytes);
  // The last one waits for approval.
  return {id,file:id+'.png',sha256:sha256(bytes),source:`"Made-up place ${i}" by Nobody, https://example.org/${i}`,license:'CC BY 4.0, https://creativecommons.org/licenses/by/4.0',approved_by:i<scenes?'made up':null};
 });
 write(join(dir,'manifest.json'),{version:1,items});
 mkdirSync(join(library,'tracks'));
 write(join(library,'tracks','manifest.json'),{version:1,items:[]});
 const options={data,library,viewers:{a:idle(),b:idle()},log:x=>lines.push(x)},set=join(data,'scout','set.json');
 return {data,library,lines,options,set,open,make:(...argv)=>candidates(['--viewers','a,b',...argv],options)};
}
const says=(viewer,s,mean)=>{
 const dist=Array(10).fill(0),low=Math.floor(mean),up=Math.round((mean-low)*100);
 dist[low-1]=100-up;if(up)dist[low]=up;
 return {stimulus:s.id,viewer,heard_audio:false,prompt_version:'v1',repeat:0,question:'inviting',dist,...spread(dist),place_visible:true,reason:'Simulated.',ms:1,cached:false};
};
/** Both like light, and they contradict each other about contrast. */
const guess=s=>['fake:a','fake:b'].map((v,i)=>says(v,s,5+s.recipe.global.light/40+(i?-1:1)*s.recipe.global.contrast/50));

test('candidates: repeatable, approved scenes only, past the Guard, and no call is made',async t=>{
 const w=world(t),made=await w.make(),{stimuli,load}=readSet(w.set),text=readFileSync(w.set,'utf8');
 assert.equal(made.length,12*9);
 assert.equal(new Set(stimuli.map(s=>s.scene)).size,12);
 for(const s of stimuli){
  const source=stimuli.find(x=>x.scene===s.scene),limit=clipLimit(decode(readFileSync(join(w.library,'scenes',s.scene+'.png'))).rgba);
  assert.ok(Object.values(source.recipe.global).every(v=>v===0)&&s.track===null);
  assert.ok(s===source||inspect(decode(load(s.render_sha)).rgba).clip*100<=limit);
  assert.equal(sha256(load(s.render_sha)),s.render_sha);
 }
 // 108 pictures, 3 repeats, two viewers of 18 calls a day.
 assert.equal(w.lines.filter(l=>/^[ab] .*: 324 calls to send, .* 18 days/.test(l)).length,2,w.lines.join('\n'));
 await w.make('--questions','inviting,bright');
 assert.equal(w.lines.filter(l=>/^[ab] .*: 648 calls to send/.test(l)).length,2);
 assert.equal(readFileSync(w.set,'utf8'),text);
 await assert.rejects(w.make('--seed','8'),/already holds another set/);
 await w.make('--seed','8','--out',join(w.data,'other.json'));
 assert.notEqual(readFileSync(join(w.data,'other.json'),'utf8'),text);
 await assert.rejects(w.make('--edits','0'),/--edits/);
 await assert.rejects(world(t,0).make(),/No approved scenes/);
});

test('a predictions file with a rating of a person is refused, also next to viewers that are left out',async t=>{
 const w=world(t),stimuli=await w.make();
 const rating={study:'s',participant:'made-up',list:0,position:0,stimulus:stimuli[1].id,answers:{inviting:6},audio_ok:true,ms:16000};
 const real=stimuli.flatMap(guess).map(p=>({...p,viewer:p.viewer==='fake:a'?'groq:qwen/x':'gemini:gemini-x'}));
 for(const list of [[...stimuli.flatMap(guess),rating],[...real,rating],[rating]]){
  write(w.set.replace('.json','.predictions.json'),list);
  await assert.rejects(scout(['--pick','24'],{...w.options,members:()=>['groq:qwen/x','gemini:gemini-x']}),/predictions\.json: Entry \d+ is not a prediction of a viewer/);
 }
});

test('picks that cannot give a valid study are refused',async t=>{
 const w=world(t,9),stimuli=await w.make('--edits','12'),picks=join(w.data,'scout','picks.json');
 assert.ok(w.lines.some(l=>/^Warning: a study needs picks from at least 10 scenes/.test(l)));
 write(w.set.replace('.json','.predictions.json'),stimuli.flatMap(guess));
 await scout(['--pick','30'],w.options);
 const create=(...argv)=>study(['create','--design','picks',...argv],w.options);
 await assert.rejects(create(),/cover 9 scenes.*fewer than 10 trials/);
 const good=read(picks),bad=join(w.data,'bad.json');
 const swap=good.picks.map(p=>({...p,reason:p.reason==='random'?'agreement':p.reason==='agreement'?'random':p.reason}));
 for(const [change,error] of /** @type {[any,RegExp][]} */([[{picks:swap},/was changed/],[{seed:8},/was changed/],[{set_sha:'0'},/another set/],[{picks:null},/not a picks file/]])){
  write(bad,{...good,...change});
  await assert.rejects(create('--picks',bad),error);
 }
 await assert.rejects(create('--tracks','x'),/do not belong/);
 await assert.rejects(study(['create','--design','light-sound','--picks',picks],w.options),/do not belong/);
});

test('the whole chain: candidates, picks, draft, simulated answers, error estimate from the random third only',
{skip:spawnSync('uv',['--version']).error?'uv is not installed':false},async t=>{
 const w=world(t),stimuli=await w.make('--edits','12'),file=join(w.data,'scout','picks.json');
 write(w.set.replace('.json','.predictions.json'),stimuli.flatMap(guess));
 const picks=await scout(['--pick','30'],w.options);
 w.lines.length=0;
 await study(['create','--design','picks'],w.options);
 const id=w.lines.find(l=>/^s[0-9a-f]{12}$/.test(l));
 assert.ok(w.lines.some(l=>l.startsWith('SIMULATED'))&&w.lines.some(l=>/after Study 1/.test(l)));
 assert.ok(w.lines.at(-1).endsWith(' --questions inviting'));
 // A scene that got another picture meanwhile.
 const manifest=join(w.library,'scenes','manifest.json'),before=readFileSync(manifest,'utf8'),scene=Object.keys(picks.sources)[0];
 write(manifest,{version:1,items:read(manifest).items.map(x=>x.id===scene?{...x,sha256:sha256('new')}:x)});
 await assert.rejects(study(['create','--design','picks'],w.options),/new picture since/);
 writeFileSync(manifest,before);

 const db=new DatabaseSync(join(w.data,'sessions.db'));
 w.open.push(db);
 const store=openStudyStore(db),engine=createStudyEngine(store,{library:w.library}),draft=await store.getStudy(id);
 const reasons=new Map(picks.picks.map(p=>[p.stimulus,p.reason]));
 assert.equal(draft.study.status,'draft');
 assert.equal(draft.stimuli.length,30+Object.keys(picks.sources).length);
 for(const s of draft.stimuli)assert.equal(draft.conditions[s.id].reason,reasons.get(s.id)??'unedited');
 for(const list of draft.study.lists)assert.equal(new Set(list.map(x=>draft.stimuli.find(s=>s.id===x).scene)).size,Object.keys(picks.sources).length);
 assert.deepEqual(new Set(draft.study.lists.flat()),new Set(draft.study.stimuli));

 // The set file of the study is scored like any other. Its answers are already known here.
 const shown=readSet(join(w.data,'studies',id,'set.json')).stimuli;
 write(join(w.data,'known.json'),shown.flatMap(guess));
 await study(['import-predictions',join(w.data,'known.json'),'--study',id],w.options);
 await study(['freeze',id],w.options);

 // What the pages say comes from here: neither the design nor that there were picks.
 assert.deepEqual(await engine.about(id),{total:Object.keys(picks.sources).length,sound:false,questions:['inviting']});
 // Simulated people agree with viewer a, except that the targeted picks repel them.
 const people=new Map(shown.map(s=>[s.id,['agreement','disagreement'].includes(reasons.get(s.id))?1:Math.round(guess(s)[0].mean)]));
 const lists=draft.study.lists;
 for(let i=0;i<lists.length;i++){
  const {code}=await engine.claim(id);
  for(;;){
   const state=await engine.next(code);
   // Nothing a browser gets names a reason, a scene or a stimulus.
   assert.doesNotMatch(JSON.stringify(state),/reason|agreement|random"|unedited|simulated-scene|[0-9a-f]{64}/);
   if(!state.trial)break;
   assert.deepEqual(Object.keys(state.trial).sort(),['audio','id','image','questions']);
   if(state.attention)await engine.attention({code,choice:2});
   const sha=sha256((await engine.media(state.trial.id,'image')).data);
   const s=shown.find(x=>x.render_sha===sha);
   await engine.answer({code,id:state.trial.id,answers:{inviting:people.get(s.id)},audio_ok:true,ms:16000});
  }
 }
 w.lines.length=0;
 await study(['count',id],w.options);
 // 24 people, all usable. Counts only: neither a reason nor a result.
 assert.match(w.lines.join('\n'),/^Usable people: 24 of 40\r?\n  list 0: 1 of about 1\.67\r?\n/);
 assert.doesNotMatch(w.lines.join('\n'),/agreement|random|unedited|rating|mean/i);
 await study(['export',id],w.options);
 const run=spawnSync('uv',['run','--quiet','python','-m','switchlab','scout',file,join(w.data,'exports','ratings-'+id+'.json'),'--draws','100'],{encoding:'utf8'});
 assert.equal(run.status,0,run.stderr);
 assert.match(run.stdout,/^SIMULATED DATA/);
 const a=run.stdout.slice(run.stdout.indexOf('fake:a'),run.stdout.indexOf('fake:b')),off=name=>Number(a.split('\n').find(l=>l.includes(name)).match(/level off by ([\d.]+)/)[1]);
 assert.ok(off('IN GENERAL')<=.5,a);
 assert.ok(off('TARGETED (agreement)')>1.5&&off('TARGETED (disagreement)')>1.5,a);
 assert.match(a.split('\n').find(l=>l.includes('IN GENERAL')),/from the random picks only.*\[10 picks/);
});
