// Study 2 on the server: lists, blindness, both exports and the tool. All pictures, scores and people are simulated.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {problems,sha256,stimulusId} from '../contracts/index.mjs';
import {madeUpPairs,madeUpScores} from '../e2e/demo-study.mjs';
import {createStudyApp} from '../server.mjs';
import {createStudyEngine} from '../server/study/engine.mjs';
import {buildPairs,leftOf,repeatsText} from '../server/study/pairs.mjs';
import {encode} from '../server/study/png.mjs';
import {openStudyStore} from '../server/study/store.mjs';
import {main} from '../tools/study.mjs';
import {readSet} from '../tools/score.mjs';

/** A folder with a library of made-up scenes and a pairs file. */
function world(t,scenes=8){
 const data=mkdtempSync(join(tmpdir(),'pairs-')),library=join(data,'library'),items=[],closers=[];
 // What is open must be closed before the folder can go.
 t.after(async()=>{for(const close of closers)await close();rmSync(data,{recursive:true,force:true})});
 mkdirSync(join(library,'scenes'),{recursive:true});
 mkdirSync(join(library,'tracks'));
 writeFileSync(join(library,'tracks','manifest.json'),JSON.stringify({version:1,items:[]}));
 for(let i=0;i<scenes;i++){
  const id='private-scene-'+i,bytes=encode({width:1,height:1,rgba:new Uint8ClampedArray([60+i*7,90,140,255])});
  writeFileSync(join(library,'scenes',id+'.png'),bytes);
  items.push({id,file:id+'.png',sha256:sha256(bytes),license:'CC BY 4.0, https://creativecommons.org/licenses/by/4.0',source:`"Made-up place ${i}" by Nobody, https://example.org/${i}`,approved_by:'made up'});
 }
 const list=()=>writeFileSync(join(library,'scenes','manifest.json'),JSON.stringify({version:1,items}));
 list();
 const {pairs,files}=madeUpPairs(library),file=join(data,'pairs.json');
 mkdirSync(join(data,'made'));
 for(const [sha,bytes] of files)writeFileSync(join(data,'made',sha),bytes);
 const save=()=>writeFileSync(file,JSON.stringify({pairs,media:Object.fromEntries([...files.keys()].map(sha=>[sha,'made/'+sha])),simulated:true}));
 save();
 const build=(options={})=>buildPairs({pairs,load:sha=>files.get(sha),library,...options});
 return {data,closers,library,items,list,pairs,files,file,save,build};
}
/** A frozen study, its server and its export. */
async function running(t,options){
 const w=world(t),path=join(w.data,'sessions.db'),db=new DatabaseSync(path);
 let time=100;
 const engine=createStudyEngine(openStudyStore(db),{library:w.library,now:()=>time}),bundle=w.build(options),id=bundle.study.id;
 await engine.create(bundle);
 await engine.importPredictions(madeUpScores(w.pairs),id);
 await engine.freeze(id);
 const server=createStudyApp(path);
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 w.closers.push(async()=>{server.closeAllConnections();await new Promise(done=>server.close(done));db.close()});
 const origin='http://127.0.0.1:'+/** @type {any} */(server.address()).port;
 const post=async(action,body)=>{
  const res=await fetch(origin+'/api/study/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  return {status:res.status,data:await res.json(),headers:JSON.stringify([...res.headers])};
 };
 return {...w,engine,bundle,id,origin,post,db,advance:()=>time+=3600001};
}
const count=list=>Object.values(Object.groupBy(list,x=>x)).map(x=>x.length);

test('lists: 18 different pairs, balanced, and a scene returns as rarely and as late as it can',t=>{
 for(const n of [8,9,10,12]){
  const {build,pairs}=world(t,n),{study}=build(),byId=new Map(pairs.map(p=>[p.id,p]));
  assert.deepEqual(problems('pair-study',study),[]);
  assert.ok(study.lists.length>=72&&study.lists.length%n===0);
  for(const list of study.lists){
   const seen=list.map(id=>byId.get(id)),scenes=seen.map(p=>p.source.scene);
   assert.equal(new Set(list).size,18);
   assert.deepEqual(count(seen.map(p=>p.budget+p.optimizer)),Array(9).fill(2));
   assert.equal(new Set(scenes).size,n);
   assert.ok(count(scenes).every(x=>x===Math.floor(18/n)||x===Math.ceil(18/n)));
   scenes.forEach((s,i)=>assert.ok(!scenes.slice(i+1,i+n).includes(s),'other scenes come in between'));
   assert.equal(new Set(seen.map(p=>p.source.scene+p.optimizer)).size,18,'never the same optimizer again');
  }
  // The first people already see everything equally often, not only the full number of them.
  for(let k=0;k<study.lists.length;k+=n)assert.deepEqual(count(study.lists.slice(k,k+n).flat()),Array(9*n).fill(2));
  // Each budget and optimizer is seen early, late and in between.
  const places=Object.groupBy(study.lists.flatMap(list=>list.map((id,i)=>({i,cell:byId.get(id).budget+byId.get(id).optimizer}))),x=>x.cell);
  for(const [cell,seen] of Object.entries(places)){
   assert.ok(new Set(seen.map(x=>x.i)).size>=10,cell+' is tied to a few positions');
   assert.ok(Math.abs(seen.reduce((s,x)=>s+x.i,0)/seen.length-8.5)<3.5,cell+' is mostly early or late');
  }
  assert.notDeepEqual(study.lists[0].map(id=>byId.get(id).budget+byId.get(id).optimizer),study.lists[n].map(id=>byId.get(id).budget+byId.get(id).optimizer));
  assert.deepEqual(build().study.lists,study.lists,'the seed decides');
  assert.notDeepEqual(build({seed:8}).study.lists,study.lists);
 }
 assert.match(repeatsText(8,'A'),/sees 2 of the 8 scenes 3 times, the other 6 twice\. 7 other pairs/);
 assert.match(repeatsText(12,'A'),/6 of the 12 scenes twice, the other 6 once/);
 assert.match(repeatsText(9,'A'),/all 9 scenes twice/);
 assert.equal(repeatsText(20,'A'),'Each person sees 18 of the 20 scenes once, the other 2 never. Nobody sees two budgets of the same scene and optimizer.');
});

/** The versions of design B only. */
const few=pairs=>pairs.filter(p=>p.budget!==8&&p.optimizer!=='panel');
test('lists of design B: every version 4 or 5 times, and both budgets of a scene and optimizer only where 8 scenes force it',t=>{
 for(const n of [8,9,10,12,16,20]){
  const {build,pairs}=world(t,n),bundle=build({pairs:few(pairs)}),{study}=bundle,byId=new Map(pairs.map(p=>[p.id,p]));
  assert.equal(bundle.design,'B');
  assert.deepEqual(problems('pair-study',study),[]);
  assert.ok(study.lists.length>=72&&study.lists.length%(2*n)===0);
  for(const list of study.lists){
   const seen=list.map(id=>byId.get(id)),scenes=seen.map(p=>p.source.scene);
   assert.equal(new Set(list).size,18);
   assert.deepEqual(count(seen.map(p=>p.budget+p.optimizer)).sort(),[4,4,5,5]);
   assert.deepEqual(count(seen.map(p=>p.budget)),[9,9]);
   assert.deepEqual(count(seen.map(p=>p.optimizer)),[9,9]);
   assert.equal(new Set(scenes).size,Math.min(n,18));
   scenes.forEach((s,i)=>assert.ok(!scenes.slice(i+1,i+n).includes(s),'other scenes come in between'));
   assert.equal(18-new Set(seen.map(p=>p.source.scene+p.optimizer)).size,n===8?2:0);
  }
  for(let k=0;k<study.lists.length;k+=2*n)assert.deepEqual(count(study.lists.slice(k,k+2*n).flat()),Array(4*n).fill(9));
  // Also when only 24 people come, each version is chosen about equally often.
  assert.deepEqual(count(study.lists.slice(0,24).flat().map(id=>byId.get(id).budget+byId.get(id).optimizer)),Array(4).fill(108));
 }
 assert.match(repeatsText(8),/ 2 times a person sees both budgets of the same scene and optimizer/);
 assert.match(repeatsText(9),/Nobody sees two budgets/);
});
test('the size of the plan: 12 scenes, design B, 60 people of the 72 there is room for',async t=>{
 const w=world(t,12),db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 const pairs=few(w.pairs),byId=new Map(pairs.map(p=>[p.id,p])),bundle=w.build({pairs}),{lists}=bundle.study;
 const engine=createStudyEngine(openStudyStore(db),{library:w.library}),id=await engine.create(bundle);
 await engine.importPredictions(madeUpScores(pairs),id);
 await engine.freeze(id);
 for(let i=0;i<72;i++)await engine.claim(id);
 await assert.rejects(engine.claim(id),/Study full/);
 const people=(await engine.export(id)).participants.map(p=>lists[p.list]);
 assert.equal(new Set(people.map(String)).size,72,'nobody shares an order');
 for(const list of people){
  const seen=list.map(x=>byId.get(x));
  assert.equal(new Set(list).size,18);
  assert.equal(new Set(seen.map(p=>p.source.scene+p.optimizer)).size,18,'never both budgets of the same scene and optimizer');
  assert.deepEqual(count(seen.map(p=>p.source.scene)).sort(),[1,1,1,1,1,1,2,2,2,2,2,2]);
 }
 const versions=n=>count(people.slice(0,n).flat().map(x=>byId.get(x).budget+byId.get(x).optimizer)),each=n=>count(people.slice(0,n).flat());
 assert.deepEqual(versions(60),Array(4).fill(270));
 assert.ok(each(60).length===48&&Math.min(...each(60))>=20&&Math.max(...each(60))<=26,'about 22.5 choices per pair: '+each(60));
 assert.deepEqual(each(72),Array(48).fill(27));
 assert.equal(repeatsText(12),'Each person sees 6 of the 12 scenes twice, the other 6 once. 11 other pairs come before a scene returns, and its original is in the pair every time. Nobody sees two budgets of the same scene and optimizer.');
});
test('a mix of versions that is neither design is refused, by the builder and by the engine',async t=>{
 const w=world(t),{pairs}=w,b=few(pairs),db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 assert.throws(()=>w.build({pairs:pairs.filter(p=>p.budget!==8)}),/Design A needs one pair.*\n.*budget 8: 0/);
 assert.throws(()=>w.build({pairs:pairs.filter(p=>p.optimizer!=='panel')}),/Design A needs.*\n.*panel, budget 2: 0/);
 assert.throws(()=>w.build({pairs:b.slice(1)}),/Design B needs.*\nprivate-scene-0, rules, budget 2: 0/);
 assert.throws(()=>w.build({pairs:b,design:'A'}),/Design A needs/);
 assert.throws(()=>w.build({design:'B'}),/Design B has no panel at budget 2/);
 assert.throws(()=>w.build({design:'C'}),/Unknown design C/);
 const engine=createStudyEngine(openStudyStore(db),{library:w.library}),bundle=w.build({pairs:b});
 for(const design of ['A',undefined])await assert.rejects(engine.create({...bundle,design}),/do not fit the design/);
 const less=b.slice(1),ids=less.map(p=>p.id);
 await assert.rejects(engine.create({...bundle,pairs:less,study:{...bundle.study,pairs:ids,lists:[ids.slice(0,18)]}}),/do not fit the design/);
 assert.equal((await engine.export(await engine.create(bundle))).design,'B');
});

test('left and right are a fair draw for each person and pair',()=>{
 const draws=Array.from({length:4000},(_,i)=>leftOf(7,'CODE-'+(i>>4),'pair-'+i%16)==='edit');
 assert.ok(Math.abs(draws.filter(Boolean).length-2000)<160);
 for(let pair=0;pair<16;pair++)assert.ok(Math.abs(draws.filter((x,i)=>x&&i%16===pair).length-125)<40,'not fixed by the pair');
});

test('pairs that cannot give a balanced study are refused',t=>{
 const w=world(t),{pairs}=w,again=/** @type {any} */(changes=>{const p={...pairs[0],...changes};return {...p,id:stimulusId(p)}});
 assert.throws(()=>world(t,7).build(),/8 scenes or more\. These pairs cover 7/);
 assert.throws(()=>w.build({pairs:pairs.slice(1)}),/private-scene-0, rules, budget 2: 0/);
 assert.throws(()=>w.build({pairs:[...pairs,again({edit:pairs[4].edit})]}),/budget 2: 2/);
 assert.throws(()=>w.build({pairs:[{...pairs[0],budget:16},...pairs.slice(1)]}),/Pair 1: /);
 assert.throws(()=>w.build({pairs:[]}),/no pairs/);
 assert.throws(()=>w.build({pairs:undefined}),/no pairs/);
 assert.throws(()=>w.build({load:()=>Buffer.from('other')}),/not the one its pair names/);
 w.items[2].approved_by=null;
 w.list();
 assert.throws(()=>w.build(),/Not ready.*private-scene-2/);
 w.items[2].approved_by='made up';
 w.items[3].sha256='0'.repeat(64);
 w.list();
 assert.throws(()=>w.build(),/new picture.*private-scene-3/);
});

test('the freeze needs the scores of every viewer the edits were made for and of a held-out one',async t=>{
 const w=world(t),db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 const engine=createStudyEngine(openStudyStore(db),{library:w.library}),bundle=w.build(),id=await engine.create(bundle),scores=madeUpScores(w.pairs);
 const without=viewer=>scores.filter(p=>p.viewer!==viewer);
 await assert.rejects(engine.create(bundle),/already exists/);
 await assert.rejects(engine.create({...bundle,media:bundle.media.slice(1)}),/Missing media/);
 await assert.rejects(engine.create({...bundle,pairs:bundle.pairs.slice(1)}),/Pairs mismatch/);
 await assert.rejects(engine.importPredictions(scores),/Specify the study/);
 await assert.rejects(engine.importPredictions([{...scores[0],question:'bright'}],id),/unknown question/);
 await assert.rejects(engine.importPredictions([{...scores[0],stimulus:'0'.repeat(64)}],id),/unknown stimulus/);
 await assert.rejects(engine.freeze(id),/Missing predictions for inviting/);
 await engine.importPredictions(without('fake:held-out').filter(p=>p.viewer!=='fake:two').slice(1),id);
 await assert.rejects(engine.freeze(id),(/** @type {any} */e)=>/of fake:two/.test(e.message)&&/held-out/.test(e.message)&&/rules:baseline inviting repeat 0 is missing/.test(e.message));
 // Omni shares its maker with the held-out viewer and can't stand in for it.
 await engine.importPredictions(scores.map(p=>p.viewer==='fake:held-out'?{...p,viewer:'openrouter:nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'}:p),id);
 await assert.rejects(engine.freeze(id),/Missing predictions of the held-out viewer/);
 await engine.importPredictions(scores.map(p=>p.viewer==='fake:held-out'&&p.stimulus===w.pairs[0].edit.id?{...p,place_visible:false}:p),id);
 await assert.rejects(engine.freeze(id),/the viewer fake:held-out can't see a place in the edit/);
 await engine.importPredictions(scores,id);
 await assert.rejects(engine.claim(id),/Unknown study/);
 assert.equal((await engine.freeze(id)).length,5,'omni may be there as well');
 const {study}=await engine.export(id);
 assert.deepEqual(problems('pair-study',study),[]);
 await assert.rejects(engine.importPredictions(scores,id),/no longer a draft/);
});

test('over HTTP a browser gets the contract and nothing else, and every answer is checked',async t=>{
 const {post,origin,bundle,engine,id,pairs,files}=await running(t),wire=[];
 const ask=async(action,body)=>{const r=await post(action,body);assert.equal(r.status,200,JSON.stringify(r.data));wire.push(r.headers,JSON.stringify(r.data));return r.data};
 assert.deepEqual(await ask('about',{study:id}),{total:18,sound:false,pairs:true});
 const {code,...facts}=await ask('claim',{study:id});
 assert.deepEqual(facts,{total:18,sound:false,pairs:true});
 const handles=new Set(),shown=[];
 for(let i=0;i<18;i++){
  const next=await ask('next',{code});
  assert.deepEqual(Object.keys(next),['done','total','pair','upcoming']);
  assert.equal(next.done,i);
  for(const view of [next.pair,next.upcoming].filter(Boolean))assert.deepEqual(problems('pair-view',view),[]);
  assert.equal(next.upcoming===null,i===17);
  assert.deepEqual((await ask('next',{code})).pair,next.pair,'the same after a refresh');
  const sides={};
  for(const side of ['left','right']){
   const res=await fetch(origin+next.pair[side]);
   assert.equal(res.status,200);
   wire.push(JSON.stringify([...res.headers]));
   sides[side]=sha256(Buffer.from(await res.arrayBuffer()));
  }
  shown.push(sides);
  handles.add(next.pair.id.split('-')[0]);
  const good={code,id:next.pair.id,choice:i%3?'left':'right',ms:1000+i};
  if(i===4){
   for(const bad of [{choice:'both'},{choice:null},{ms:-1},{ms:1.5},{ms:'5'},{more:1},{left:'edit'}])assert.equal((await post('choose',{...good,...bad})).status,422,JSON.stringify(bad));
   assert.equal((await post('choose',{code,id:good.id,choice:'left'})).status,422);
   assert.equal((await post('choose',{...good,id:'x'})).status,404);
   assert.equal((await post('choose',{...good,id:'0'.repeat(32)+'-4'})).status,404);
   assert.equal((await post('choose',{...good,id:next.upcoming.id})).status,409);
   assert.equal((await post('choose',{...good,id:good.id.replace(/-4$/,'-18')})).status,409);
   assert.equal((await post('choose',{code,choice:'left',ms:1})).status,400);
   // What belongs to Study 1.
   assert.equal((await post('answer',{code,id:good.id,answers:{inviting:5},audio_ok:true,ms:1})).status,422);
   assert.equal((await post('attention',{code,choice:2})).status,422);
   assert.equal((await post('recognize',{code,id:good.id,recognized:'yes'})).status,422);
   for(const kind of ['image','audio'])assert.equal((await fetch(`${origin}/api/study/media/${good.id}/${kind}`)).status,404);
   assert.equal((await fetch(`${origin}/api/study/media/${good.id.replace(/-4$/,'-6')}/left`)).status,404,'not two pairs ahead');
   // A pair that did not load is noted once, and only when it is due.
   assert.equal((await ask('failed',{code,id:good.id})).saved,'created');
   assert.equal((await ask('failed',{code,id:good.id})).saved,'same');
   assert.equal((await post('failed',{code,id:next.upcoming.id})).status,409);
   assert.equal((await post('failed',{code,id:good.id,more:1})).status,422);
   assert.equal((await post('failed',{code,id:'0'.repeat(32)+'-4'})).status,404);
  }
  assert.equal((await ask('choose',good)).saved,'created');
  assert.equal((await ask('choose',{...good,ms:9})).saved,'same');
  assert.equal((await post('choose',{...good,choice:i%3?'right':'left'})).status,409);
 }
 const end=await ask('next',{code});
 assert.deepEqual(end,{done:18,total:18,pair:null,upcoming:null});
 assert.equal(handles.size,1);
 for(const word of [id,'budget','optimizer','rules','viewer','panel','"edit','source','fake','score','predict','private-scene','list','seed',...pairs.flatMap(p=>[p.id,p.source.id,p.edit.id]),...files.keys()])
  assert.ok(!wire.join('\n').includes(word),word);
 // The record names the side that was really shown there.
 const result=await engine.export(id);
 assert.equal(result.choices.length,18);
 result.choices.forEach((c,i)=>{
  const pair=pairs.find(p=>p.id===c.pair),other=c.left==='edit'?'source':'edit';
  assert.deepEqual(problems('choice',c),[]);
  assert.equal(c.pair,bundle.study.lists[c.list][i]);
  assert.deepEqual(shown[i],{left:pair[c.left].render_sha,right:pair[other].render_sha});
  assert.equal(c.ms,1000+i,'a second try changes nothing');
 });
 assert.deepEqual(result.failed,[{participant:code,position:4}]);
 assert.deepEqual(result.participants,[{code,list:0,answered:18,status:'complete'}]);
 assert.ok(result.stimuli.every(s=>s.predictions.length===4));
 assert.equal((await ask('withdraw',{code})).removed,true);
 const empty=await engine.export(id);
 assert.deepEqual([empty.participants,empty.choices,empty.failed],[[],[],[]]);
});

test('places, expiry and closing work as in Study 1',async t=>{
 const {engine,id,bundle,advance}=await running(t,{places:1}),people=[];
 assert.equal(bundle.study.lists.length,72);
 for(let i=0;i<72;i++)people.push((await engine.claim(id)).code);
 await assert.rejects(engine.claim(id),/Study full/);
 const [first,second]=people,due=async code=>(await engine.next(code)).pair;
 for(let pair;(pair=await due(first));)await engine.choose({code:first,id:pair.id,choice:'left',ms:1});
 const old=await due(second);
 advance();
 await engine.claim(id);
 await assert.rejects(engine.choose({code:second,id:old.id,choice:'left',ms:1}),/Place expired/);
 await assert.rejects(engine.failed({code:second,id:old.id}),/Place expired/);
 const late=(await engine.claim(id)).code,pair=await due(late);
 await engine.close(id);
 await assert.rejects(engine.choose({code:late,id:pair.id,choice:'left',ms:1}),/Study closed/);
 await assert.rejects(engine.failed({code:late,id:pair.id}),/Study closed/);
 const {participants}=await engine.export(id);
 assert.deepEqual(count(participants.map(p=>p.status)).sort((a,b)=>a-b),[1,2,71]);
});

test('the tool: create from a file, score set, freeze, count and export',async t=>{
 const w=world(t),lines=[],exported=[];
 const tool=async(...argv)=>{lines.length=0;await main(argv,{data:w.data,library:w.library,log:x=>lines.push(x),counter:text=>{exported.push(JSON.parse(text));return 'counted'}});return lines.join('\n')};
 await assert.rejects(tool('create','--design','pairs'),/ENOENT/);
 await assert.rejects(tool('create','--design','pairs','--pairs',w.file,'--scenes','x'),/do not belong/);
 await assert.rejects(tool('create','--design','light-sound','--pairs',w.file),/do not belong/);
 const said=await tool('create','--design','pairs','--pairs',w.file),id=said.match(/^s[a-f0-9]{12}$/m)[0];
 assert.match(said,/SIMULATED/);
 assert.match(said,/2 of the 8 scenes 3 times, the other 6 twice/);
 const {stimuli,load}=readSet(join(w.data,'studies',id,'set.json'));
 assert.equal(stimuli.length,80);
 for(const s of stimuli)assert.equal(sha256(load(s.render_sha)),s.render_sha);
 const scores=join(w.data,'scores.json');
 writeFileSync(scores,JSON.stringify(madeUpScores(w.pairs)));
 await tool('import-predictions',scores,'--study',id);
 assert.match(await tool('freeze',id),/simulated predictions/);
 const db=new DatabaseSync(join(w.data,'sessions.db')),engine=createStudyEngine(openStudyStore(db)),{code}=await engine.claim(id),{pair}=await engine.next(code);
 await engine.failed({code,id:pair.id});
 await engine.choose({code,id:pair.id,choice:'right',ms:5});
 db.close();
 assert.equal(await tool('count',id),'counted');
 assert.equal(exported[0].simulated,true,'the mark of the file stays with the study');
 assert.deepEqual(Object.keys(exported[0]),['simulated','study','design','places','pairs','stimuli','participants','choices','failed']);
 await tool('export',id);
 const [head,row,...rest]=readFileSync(join(w.data,'exports',`ratings-${id}.csv`),'utf8').trim().split('\r\n').map(x=>x.split(','));
 const get=name=>row[head.indexOf(name)];
 assert.equal(rest.length,0);
 assert.equal(get('picked'),get('left')==='edit'?'source':'edit');
 assert.equal(get('picture_failed'),'true');
 assert.equal(get('simulated'),'true');
 assert.ok(readdirSync(join(w.data,'exports')).includes(`ratings-${id}.json`));
});

test('the count of a pair study reaches the lab',{skip:spawnSync('uv',['--version']).error?'uv is not installed':false},async t=>{
 const w=world(t),lines=[],options={data:w.data,library:w.library,log:x=>lines.push(x)};
 await main(['create','--design','pairs','--pairs',w.file],options);
 const id=lines.join('\n').match(/^s[a-f0-9]{12}$/m)[0];
 lines.length=0;
 await main(['count',id],options);
 assert.match(lines.join('\n'),/Usable people: 0 of 60/);
 assert.match(lines.join('\n'),/SIMULATED DATA \(made-up material/);
});
