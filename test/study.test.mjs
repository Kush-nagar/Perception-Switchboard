import {spawnSync} from 'node:child_process';
import http from 'node:http';
import {createServer} from 'node:net';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync,rmSync} from 'node:fs';
import {once} from 'node:events';
import {crc32,deflateSync} from 'node:zlib';
import {createApp,createStudyApp,start} from '../server.mjs';
import {createSessions} from '../server/study/sessions.mjs';
import {openStudyStore} from '../server/study/store.mjs';
import {buildLightSound} from '../server/study/design.mjs';
import {createStudyEngine,csv} from '../server/study/engine.mjs';
import {decode,encode} from '../server/study/png.mjs';
import {main} from '../tools/study.mjs';
import {main as scoreMain,readSet} from '../tools/score.mjs';
import {loadViewers} from '../server/viewers/index.mjs';
import {openStore} from '../server/viewers/store.mjs';
import {sha256,problems} from '../contracts/index.mjs';
import {credit} from '../library/ready.mjs';

const read=file=>JSON.parse(readFileSync(file,'utf8'));
const write=(file,data)=>writeFileSync(file,JSON.stringify(data));
function fixture(t,places=10){
 const data=mkdtempSync(join(tmpdir(),'study-')),db=join(data,'sessions.db'),library=join(data,'library');
 const connections=[],apps=[];
 t.after(async()=>{
  for(const app of apps)await app[Symbol.asyncDispose]();
  for(const db of connections)db.close();
  rmSync(data,{recursive:true,force:true});
 });
 for(const kind of ['scenes','tracks']){
  const dir=join(library,kind),items=[];
  mkdirSync(dir,{recursive:true});
  for(let i=0;i<(kind==='scenes'?12:6);i++){
   const id='simulated-private-'+kind+'-'+i,file=id+(kind==='scenes'?'.png':'.mp3');
   const bytes=kind==='scenes'?encode({width:1,height:1,rgba:[50+i*6,90,140,255]}):Buffer.from([255,251,144,i]);
   writeFileSync(join(dir,file),bytes);
   items.push({id,file,sha256:sha256(bytes),license:'CC BY 4.0, https://creativecommons.org/licenses/by/4.0',source:`"Made-up ${kind} ${i}.jpg" by Nobody ${i}, https://example.org/${kind}/${i} (cropped)`,approved_by:'made up',
    ...kind==='tracks'?{cue:i<3?'calm':'tense',seconds:15,lufs:-23}:{}});
  }
  write(join(dir,'manifest.json'),{version:1,items});
 }
 const bundle=buildLightSound({library,places,seed:48729365}),id=bundle.study.id;
 const predictions=bundle.stimuli.map(s=>({stimulus:s.id,viewer:'fake:made-up',question:'inviting',repeat:0,
  dist:[0,0,0,100,0,0,0,0,0,0],mean:4,sd:0,heard_audio:true,place_visible:true,prompt_version:'v1',reason:'simulated',ms:2,cached:false}));
 let time=100;
 function open(){
  const connection=new DatabaseSync(db),store=openStudyStore(connection);
  connections.push(connection);
  return {connection,store,engine:createStudyEngine(store,{library,now:()=>time})};
 }
 return {apps,data,db,library,bundle,id,predictions,open,advance:()=>time+=3600001};
}
async function setup(t,places){
 const f=fixture(t,places),o=f.open();
 await o.engine.create(f.bundle);
 await o.engine.importPredictions(f.predictions);
 await o.engine.freeze(f.id);
 return {...f,...o};
}
const answer=(code,id)=>({code,id,answers:{inviting:7,bright:3},audio_ok:true,ms:18100});
/** Passes the attention check if it is due. */
const pass=async(engine,code,next)=>{if(next.attention)await engine.attention({code,choice:2})};

test('PNG RGB round trip, five filters and library dimensions',()=>{
 const image={width:2,height:1,rgba:new Uint8ClampedArray([1,2,3,255,4,5,6,255])};
 assert.deepEqual(decode(encode(image)),image);
 assert.throws(()=>decode(Buffer.from('bad')),/PNG/);
 const {width,height}=decode(readFileSync('library/scenes/store.png'));
 assert.deepEqual([width,height],[1280,720]);
 const raw=Buffer.from([0,10,20,30,40,50,60, 1,10,20,30,30,30,30, 2,0,0,0,0,0,0,
  3,5,10,15,15,15,15, 4,0,0,0,0,0,0]);
 const base=encode(image),header=base.subarray(0,33);
 header.writeUInt32BE(5,20);
 header.writeUInt32BE(crc32(header.subarray(12,29)),29);
 const compressed=deflateSync(raw),chunk=Buffer.alloc(compressed.length+12);
 chunk.writeUInt32BE(compressed.length);
 chunk.write('IDAT',4);
 chunk.set(compressed,8);
 chunk.writeUInt32BE(crc32(chunk.subarray(4,-4)),chunk.length-4);
 const decoded=decode(Buffer.concat([header,chunk,base.subarray(-12)]));
 assert.deepEqual([...decoded.rgba],Array(5).fill([10,20,30,255,40,50,60,255]).flat());
});

test('40 simulated people complete balanced lists with reproducible orders',async t=>{
 const {engine,id,open,bundle}=await setup(t);
 assert.equal(bundle.stimuli.length,48);
 assert.equal(bundle.media.length,30);
 for(const s of bundle.stimuli)assert.deepEqual(problems('stimulus',s),[]);
 const reopened=open().engine,orders=new Set(),firsts=new Set();
 for(let i=0;i<40;i++){
  const {code,total,...rest}=await engine.claim(id);
  assert.deepEqual(rest,{sound:true,questions:['inviting','bright']});
  assert.equal(total,12);
  const seen=[];
  for(let j=0;j<total;j++){
   const next=await engine.next(code);
   assert.deepEqual(await reopened.next(' '+code.toLowerCase()+' '),next);
   seen.push(sha256((await engine.media(next.trial.id,'image')).data));
   await pass(engine,code,next);
   await engine.answer(answer(code,next.trial.id));
  }
  orders.add(seen.join());
  assert.equal((await engine.next(code)).trial,null);
 }
 assert.ok(orders.size>1);
 const result=await engine.export(id);
 for(const p of result.participants){
  assert.equal(p.status,'complete');
  const rows=result.responses.filter(r=>r.participant===p.code).map(r=>result.stimuli.find(s=>s.id===r.stimulus));
  assert.equal(new Set(rows.map(s=>s.scene)).size,12);
  firsts.add(p.questions[0]);
  for(const light of ['warm','cold'])for(const sound of ['calm','tense']){
   const group=rows.filter(s=>s.light===light&&s.sound===sound);
   assert.equal(group.length,3);
   assert.equal(new Set(group.map(s=>s.track)).size,3);
  }
 }
 assert.equal(firsts.size,2);
 for(let i=0;i<4;i++)assert.equal(result.participants.filter(p=>p.list===i).length,10);
 for(const s of result.stimuli)assert.equal(result.responses.filter(r=>r.stimulus===s.id).length,10);
});

test('two connections balance simultaneous claims, expire unfinished places and reuse withdrawals',async t=>{
 const {engine,id,open,advance}=await setup(t,2),other=open().engine;
 const people=await Promise.all(Array.from({length:8},(_,i)=>(i%2?engine:other).claim(id)));
 const {participants}=await engine.export(id);
 assert.deepEqual(participants.map(p=>p.list),[0,1,2,3,0,1,2,3]);
 await assert.rejects(other.claim(id),/full/);
 const {code}=people[0],body=answer(code,(await engine.next(code)).trial.id);
 await engine.answer(body);
 await engine.withdraw(people[1].code);
 await other.claim(id);
 advance();
 await other.claim(id);
 await assert.rejects(engine.next(code),/expired/);
 assert.equal(await engine.answer({...body,ms:1}),'same');
});

test('freeze aggregates readiness errors and seals the exact checked predictions',async t=>{
 const {open,id,bundle,library,predictions}=fixture(t),{engine,store}=open();
 await engine.create(bundle);
 await assert.rejects(engine.freeze(id),/Missing predictions/);
 await assert.rejects(engine.importPredictions([predictions[0],{...predictions[1],mean:10}]),/Entry 2/);
 assert.deepEqual((await store.getStudy(id)).predictions,[]);
 await engine.importPredictions(predictions.slice(1));
 await assert.rejects(engine.importPredictions([{...predictions[0],stimulus:'a'.repeat(64)}],id),/unknown stimulus/);
 const scenes=join(library,'scenes','manifest.json'),tracks=join(library,'tracks','manifest.json');
 const a=read(scenes),b=read(tracks);
 write(scenes,{items:a.items.map((x,i)=>i?x:{...x,approved_by:null})});
 write(tracks,{items:b.items.map((x,i)=>i?x:{...x,placeholder:true,sha256:'0'.repeat(64)})});
 await assert.rejects(engine.freeze(id),e=>['simulated-private-scenes-0 is not approved','simulated-private-tracks-0 is a placeholder','simulated-private-tracks-0 manifest hash mismatch',predictions[0].stimulus].every(x=>String(e).includes(x)));
 write(scenes,a);
 write(tracks,b);
 await engine.importPredictions([{...predictions[0],prompt_version:'v2'}]);
 await assert.rejects(engine.freeze(id),/mixes prompt/);
 await engine.importPredictions([predictions[0]],id);
 const swapped=b.items.map(x=>({...x,cue:x.cue==='calm'?'tense':'calm'}));
 write(tracks,{items:swapped});
 await assert.rejects(engine.freeze(id),/tracks-0 is now marked tense/);
 write(tracks,b);
 await assert.rejects(createStudyEngine(store).freeze(id),/not in the library/);
 assert.throws(()=>buildLightSound({scenes:['store','coast']}),/Not ready for a study.*store, coast/);
 await engine.freeze(id);
 const before=await store.getStudy(id);
 await assert.rejects(engine.freeze(id),/draft/);
 await assert.rejects(engine.importPredictions(predictions,id),/draft/);
 assert.equal(await store.setPredictions(id,[],before.predictions),false);
 assert.equal(await store.freeze(before.study,[],before.predictions),false);
 assert.deepEqual(await store.getStudy(id),before);
});

test('tool writes a score set and exports joined repeats, detecting tampering',async t=>{
 const {data,db,library,open}=fixture(t),logs=[];
 const run=(...args)=>main(args,{data,db,library,log:x=>logs.push(x)});
 await run('create','--design','light-sound','--places','2');
 const id=logs[0],dir=join(data,'studies',id),set=read(join(dir,'set.json'));
 assert.match(logs[1],/score.mjs/);
 for(const s of set.stimuli)for(const sha of [s.render_sha,s.track_sha])
  assert.equal(sha256(readFileSync(join(dir,set.media[sha]))),sha);
 const file=join(data,'scores.json');
 write(file,set.stimuli.flatMap(s=>[0,1].map(repeat=>({stimulus:s.id,viewer:'fake:made-up',question:'inviting',repeat,
  dist:repeat?[0,0,0,0,0,100,0,0,0,0]:[0,0,0,100,0,0,0,0,0,0],mean:repeat?6:4,sd:0,heard_audio:true,
  place_visible:true,prompt_version:'v1',reason:'simulated',ms:2,cached:false}))));
 await run('import-predictions',file,'--study',id);
 await run('freeze',id);
 assert.match(logs.join(),/Warning/);
 const {engine,connection}=open(),{code}=await engine.claim(id);
 await engine.answer(answer(code,(await engine.next(code)).trial.id));
 await run('close',id);
 await run('export',id);
 const base=join(data,'exports','ratings-'+id),result=read(base+'.json'),table=readFileSync(base+'.csv','utf8');
 assert.equal(table,csv(result));
 assert.equal(result.responses.length,1);
 assert.equal(table.trim().split('\r\n').length,3);
 assert.match(table,/inviting,\w+,7,true,18100,,5,1/);
 assert.match(table,/bright,\w+,3,true,18100,,,/);
 connection.exec("UPDATE studies SET predictions=json_set(predictions,'$[0].mean',9)");
 await assert.rejects(engine.export(id),/hash mismatch/);
});

test('real HTTP keeps every trial blind, rejects invalid answers and erases withdrawals',async t=>{
 const {apps,db,id,connection,engine,bundle}=await setup(t,1);
 const practice={id:'a'.repeat(36),scene:'practice',time:'today',order:'AB',condition:'Light only',engine:'rules',
  arms:[0,1].map(light=>({g:{light,heat:0,contrast:0,color:0},track:'',goal:'Welcoming',y:5,score:5,x:[1,0,0,0,0,0,0]}))};
 createSessions(connection).save(practice);
 const app=createStudyApp(db),studio=createApp(db);
 for(const server of [app,studio]){
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  apps.push(server);
 }
 const origin='http://127.0.0.1:'+app.address().port,wire=[];
 async function ask(path,body,status=200,keys=['error']){
  const url=origin+path;
  const result=await new Promise((resolve,reject)=>http.request(url,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'}},r=>{
   const chunks=[];
   r.on('data',d=>chunks.push(d));
   r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,data:Buffer.concat(chunks)}));
  }).on('error',reject).end(JSON.stringify(body)));
  assert.equal(result.status,status,path);
  if(path.startsWith('/api/study/'))wire.push(url,JSON.stringify(result.headers),String(result.status),result.data.toString('latin1'));
  if(result.headers['content-type']!=='application/json')return result.data;
  const value=JSON.parse(result.data.toString());
  if(keys)assert.deepEqual(Object.keys(value),keys);
  return value;
 }
 const post=(path,body,status,keys)=>ask('/api/study/'+path,body,status,keys);
 const claim=()=>post('claim',{study:id},200,['code','total','sound','questions']);
 assert.deepEqual(await post('about',{study:id},200,['total','sound','questions']),{total:12,sound:true,questions:['inviting','bright']});
 await post('about',{study:'unknown'},404);
 const {code}=await claim(),other=await claim(),next=()=>post('next',{code},200,['done','total','attention','trial','upcoming','recognition']);
 await claim();
 await claim();
 await post('claim',{study:id},409);
 const first=await next(),body=answer(code,first.trial.id);
 await post('answer',{...body,code:other.code},404);
 await post('answer',answer(code,first.upcoming.id),409);
 await ask(first.trial.image.replace('-0/','-2/'),undefined,404);
 for(const bad of [null,[],{},1,{code:3},{code,id:3}])await post('answer',bad,400);
 for(const bad of [{answers:{inviting:4}},{answers:{inviting:11,bright:1}},{prediction:1},{stimulus:'x'},{ms:'1'},{answers:null}])
  await post('answer',{...body,...bad},422);
 await post('claim',{study:'unknown'},404);
 await post('next',{code:'unknown'},404);
 let checks=0;
 for(let i=0;i<12;i++){
  const state=await next();
  assert.equal(state.done,i);
  assert.equal(state.recognition,null);
  await post('recognize',{code,id:first.trial.id,recognized:'yes'},409);
  for(const trial of [state.trial,state.upcoming].filter(Boolean)){
   assert.deepEqual(Object.keys(trial),['id','image','audio','questions']);
   assert.deepEqual(trial.questions,first.trial.questions);
   await ask(trial.image);
   await ask(trial.audio);
  }
  if(state.attention){
   checks++;
   assert.ok(i>0);
   assert.deepEqual(state.attention,{instruction:'This is an attention check. Please choose 2.'});
   await post('answer',answer(code,state.trial.id),409);
   for(const bad of [{},{choice:0},{choice:11},{choice:null},{choice:'2'},{choice:2.5},{technical_error:false},{choice:2,technical_error:true},{choice:2,outcome:'passed'},{choice:2,expected:2}])
    await post('attention',{code,...bad},422);
   // A pass and a fail get the same reply.
   assert.deepEqual(await post('attention',{code,choice:7},200,['saved']),{saved:'created'});
   assert.deepEqual(await post('attention',{code,choice:7},200,['saved']),{saved:'same'});
   await post('attention',{code,choice:2},409);
   await post('attention',{code,technical_error:true},409);
   assert.equal((await next()).attention,null);
  }else if(!checks)await post('attention',{code,choice:2},409);
  await post('answer',answer(code,state.trial.id),200,['saved']);
 }
 assert.equal(checks,1);
 const rated=connection.prepare('SELECT rowid,* FROM answers WHERE code=? ORDER BY rowid').all(code);
 assert.equal(rated.length,12);
 for(const bad of [{code},{code,id:3,recognized:'yes'}])await post('recognize',bad,400);
 for(const bad of [{},{recognized:'maybe'},{recognized:true},{recognized:null},{recognized:'yes',answers:{inviting:1,bright:1}},{recognized:'yes',ms:1}])
  await post('recognize',{code,id:first.trial.id,...bad},422);
 await post('recognize',{code:other.code,id:first.trial.id,recognized:'yes'},404);
 await post('recognize',{code,id:first.upcoming.id,recognized:'yes'},409);
 for(let i=0;i<12;i++){
  // Asking again is what a refresh does: it goes on at the first scene without an answer.
  const state=await next();
  assert.deepEqual(state,await next());
  assert.equal(state.trial,null);
  assert.equal(state.upcoming,null);
  assert.equal(state.done,12);
  const id=first.trial.id.replace(/0$/,String(i)),recognized=['yes','no','not_sure'][i%3];
  assert.deepEqual(state.recognition,{id,image:'/api/study/media/'+id+'/image',question:'Did you recognize this place from a film, show or game?',done:i});
  await ask(state.recognition.image);
  assert.deepEqual(await post('recognize',{code,id,recognized},200,['saved']),{saved:'created'});
  assert.deepEqual(await post('recognize',{code,id,recognized},200,['saved']),{saved:'same'});
  await post('recognize',{code,id,recognized:recognized==='yes'?'no':'yes'},409);
 }
 assert.deepEqual(await next(),{done:12,total:12,attention:null,trial:null,upcoming:null,recognition:null});
 assert.deepEqual(connection.prepare('SELECT rowid,* FROM answers WHERE code=? ORDER BY rowid').all(code),rated,'no rating, time or order changed');
 await post('answer',{...body,ms:1},200,['saved']);
 await post('answer',{...body,audio_ok:false},409);
 connection.prepare('UPDATE participants SET seen=0 WHERE code=?').run(other.code);
 await claim();
 await post('next',{code:other.code},410);
 await post('withdraw',{code:other.code},200,['removed']);
 const forbidden=['expected','outcome','passed','failed','warm','cold','calm','tense','light-sound','Welcoming','Eerie','Nostalgic','Lonely','Energetic','recipe','light','heat','color','contrast','predict','fake:made-up','list','seed',String(bundle.study.seed),
  ...bundle.stimuli.flatMap(s=>[s.scene,s.track,s.id,s.source_sha,s.render_sha,s.track_sha])];
 const captured=wire.join('\n').toLowerCase();
 for(const word of forbidden)assert.ok(!captured.includes(word.toLowerCase()),word);
 const result=await engine.export(id);
 assert.equal(csv(result).trim().split('\r\n').length,25);
 assert.equal(result.responses.length,12);
 assert.deepEqual(result.responses.map(r=>r.recognized),Array.from({length:12},(_,i)=>['yes','no','not_sure'][i%3]));
 assert.ok(result.responses.every(r=>!problems('response',r).length));
 assert.match(csv(result),/,ms,recognized,/);
 assert.equal(csv(result).split(',18100,not_sure,').length,9);
 assert.ok(!JSON.stringify(result).includes('practice'));
 assert.deepEqual((await (await fetch('http://127.0.0.1:'+studio.address().port+'/api/state')).json()).records,[practice]);
 await engine.close(id);
 await post('next',{code},409);
 await post('withdraw',{code},200,['removed']);
 assert.equal((await engine.export(id)).responses.length,0);
 assert.deepEqual((await engine.export(id)).attention,[]);
 // Both servers and this test hold the file open. The write-ahead log must not keep the person either.
 for(const file of [db,db+'-wal'])assert.ok(!readFileSync(file).includes(code),file);
 for(const {name} of connection.prepare("SELECT name FROM sqlite_master WHERE type='table'").all())
  assert.ok(!JSON.stringify(connection.prepare('SELECT * FROM '+name).all()).includes(code));
});

test('passed, failed and missing checks reach both exports, and a technical error does not stop anyone',async t=>{
 const {engine,id,data,db,library}=await setup(t),places=new Set(),want=new Map();
 for(const [body,outcome,given] of /** @type {any[]} */([[{choice:2},'passed',2],[{choice:9},'failed',9],[{technical_error:true},'missing',null]]))for(let i=0;i<4;i++){
  const {code}=await engine.claim(id);
  for(let j=0;j<12;j++){
   const next=await engine.next(code);
   if(next.attention){places.add(j);await engine.attention({code,...body})}
   await engine.answer(answer(code,next.trial.id));
  }
  want.set(code,[outcome,given]);
 }
 assert.ok(places.size>1&&!places.has(0));
 const logs=[],given=[];
 const run=(...args)=>main(args,{data,db,library,log:x=>logs.push(x),counter:text=>{given.push(JSON.parse(text));return 'counted'}});
 await run('export',id);
 const base=join(data,'exports','ratings-'+id),result=read(base+'.json'),rows=readFileSync(base+'.csv','utf8').trim().split('\r\n').slice(1);
 assert.equal(result.attention.length,12);
 for(const a of result.attention){
  assert.deepEqual(problems('attention',a),[]);
  assert.deepEqual([a.outcome,a.answer],want.get(a.participant));
  const own=rows.filter(r=>r.split(',')[1]===a.participant);
  assert.equal(own.length,24);
  assert.ok(own.every(r=>r.split(',')[3]===a.outcome));
 }
 assert.ok(result.participants.every(p=>p.status==='complete'));
 assert.equal(result.responses.length,144,'the check is not a rating');
 // Counting writes no file and says only what the lab says.
 rmSync(join(data,'exports'),{recursive:true});
 logs.length=0;
 await run('count',id);
 assert.deepEqual(logs,['counted']);
 assert.deepEqual(given,[result]);
 assert.ok(!readdirSync(data).includes('exports'));
});

test('stopping during the recognition questions still counts as finished, and nobody reclaims the place',async t=>{
 const {engine,id,advance}=await setup(t,1),{code}=await engine.claim(id);
 for(let i=0;i<12;i++){
  const next=await engine.next(code);
  await pass(engine,code,next);
  await engine.answer(answer(code,next.trial.id));
 }
 await engine.recognize({code,id:(await engine.next(code)).recognition.id,recognized:'no'});
 advance();
 for(let i=0;i<3;i++)await engine.claim(id);
 await assert.rejects(engine.claim(id),/Study full/);
 assert.equal((await engine.next(code)).recognition.done,1);
 const {participants,responses}=await engine.export(id);
 assert.equal(participants.find(p=>p.code===code).status,'complete');
 assert.deepEqual(responses.map(r=>r.recognized),['no',...Array(11).fill(undefined)]);
});

test('the count command reaches the lab',{skip:spawnSync('uv',['--version']).error?'uv is not installed':false},async t=>{
 const {engine,id,data,db}=await setup(t),{code}=await engine.claim(id),logs=[];
 await engine.answer(answer(code,(await engine.next(code)).trial.id));
 await main(['count',id],{data,db,log:x=>logs.push(x)});
 assert.match(logs.join(),/^Usable people: 0 of 40\r?\n[^]*did not finish \(or still taking part\): 1/);
});

test('only study-ready scenes enter the design, and two unapproved demo scenes stay out',t=>{
 const {library}=fixture(t),file=join(library,'scenes','manifest.json'),{items}=read(file);
 const demo=['store','coast'].map(id=>({...items[0],id,approved_by:null}));
 write(file,{version:1,items:[demo[0],...items,demo[1]]});
 const {stimuli}=buildLightSound({library});
 assert.deepEqual([...new Set(stimuli.map(s=>s.scene))].sort(),items.map(x=>x.id).sort());
 assert.throws(()=>buildLightSound({library,scenes:['store',...items.slice(1).map(x=>x.id)]}),/Not ready.*store/);
 write(file,{version:1,items:[...demo,...items.slice(1)]});
 assert.throws(()=>buildLightSound({library}),/Found 11 approved scenes/);
});

test('the set file works with the real scoring tool, and its output can be imported and frozen',async t=>{
 const {data,db,library}=fixture(t),logs=[],log=x=>logs.push(x);
 const run=(...args)=>main(args,{data,db,library,log});
 await run('create','--design','light-sound');
 const id=logs[0],set=join(data,'studies',id,'set.json'),{stimuli,load}=readSet(set);
 assert.equal(stimuli.length,48);
 for(const s of stimuli)for(const sha of [s.render_sha,s.track_sha])assert.equal(sha256(load(sha)),sha);
 const store=openStore(':memory:');
 t.after(()=>store.close());
 // Only the fake viewer, and any request would fail the test.
 const viewers=loadViewers({store,request:async()=>{throw Error('no network in tests')}});
 assert.equal(await scoreMain(['--set',set,'--viewers','fake','--repeats','2'],{viewers,log}),true);
 await run('import-predictions',join(data,'studies',id,'set.predictions.json'));
 await run('freeze',id);
 assert.match(logs.at(-1),/simulated/);
});

test('a half finished repeat cannot be frozen',async t=>{
 const {open,id,bundle,predictions}=fixture(t),{engine}=open();
 await engine.create(bundle);
 await engine.importPredictions([...predictions,{...predictions[0],repeat:1}]);
 await assert.rejects(engine.freeze(id),/repeat 1 is missing/);
 await engine.importPredictions(predictions.map(p=>({...p,repeat:1})));
 await engine.freeze(id);
});

test('no address freezes, closes or exports a study, and the list says nothing about its content',async t=>{
 const {apps,db,id,engine}=await setup(t),app=createApp(db),{code}=await engine.claim(id);
 app.listen(0,'127.0.0.1');
 await once(app,'listening');
 apps.push(app);
 const port=app.address().port,list='/api/operator/studies';
 const ask=(method,path,headers={})=>new Promise((ok,no)=>http.request({port,host:'127.0.0.1',method,path,headers},r=>{
  let text='';r.on('data',d=>text+=d);r.on('end',()=>ok({status:r.statusCode,text}));
 }).on('error',no).end());
 assert.deepEqual(JSON.parse((await ask('GET',list)).text),[{id,status:'frozen'}]);
 assert.equal((await ask('GET',list,{Host:'study.example:'+port})).status,403);
 assert.equal((await ask('GET',list,{Origin:'https://study.example'})).status,403);
 for(const method of ['GET','POST','DELETE'])for(const action of ['','/freeze','/close','/export','/export.json','/export.csv']){
  const {status,text}=await ask(method,list+'/'+id+action);
  assert.equal(status,404);
  assert.ok(!text.includes(code));
 }
 assert.equal((await engine.export(id)).study.status,'frozen');
});

test('the participant address serves the study and nothing else, and the Studio does not serve the study',async t=>{
 const {apps,db,id,bundle}=await setup(t),study=createStudyApp(db),studio=createApp(db);
 for(const server of [study,studio]){
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  apps.push(server);
  assert.equal(server.address().address,'127.0.0.1');
 }
 const ports=[study,studio].map(s=>s.address().port),wire=[];
 // Raw requests: fetch would tidy up the ../ before sending.
 const ask=(port,method,path,body='',headers={})=>new Promise((ok,no)=>http.request({port,host:'127.0.0.1',method,path,headers:{'Content-Type':'application/json',...headers}},r=>{
  const chunks=[];r.on('data',d=>chunks.push(d));r.on('end',()=>{
   const text=Buffer.concat(chunks).toString('latin1');
   if(port===ports[0])wire.push(JSON.stringify(r.headers),text);
   ok({status:r.statusCode,text});
  });
 }).on('error',no).end(body));
 for(const path of ['/study/','/study/index.html','/study/study.mjs','/study/study.css'])assert.equal((await ask(ports[0],'GET',path)).status,200,path);
 // Everything the Studio can serve, taken from the folders themselves, plus its routes.
 const files=(dir,prefix)=>readdirSync(dir,{recursive:true,withFileTypes:true}).filter(e=>e.isFile())
  .map(e=>prefix+(e.parentPath+'/'+e.name).slice(dir.length).replaceAll('\\','/').replace(/^\/+/,''));
 const closed=[...files('public','/').filter(x=>!x.startsWith('/study/')),...files('library','/library/'),
  '/','/library/','/results/','/study/../library/tracks/manifest.json','/study/%2e%2e/library/tracks/manifest.json','/../library/tracks/manifest.json',
  '/api/state','/api/sessions','/api/sessions/'+'a'.repeat(36),'/api/viewers','/api/results','/api/operator/studies','/api/operator/studies/'+id+'/export.json'];
 assert.ok(closed.includes('/library/tracks/manifest.json')&&closed.includes('/library/tracks/tense-1.mp3')&&closed.includes('/index.html'));
 for(const path of closed)for(const method of ['GET','POST','DELETE']){
  const {status,text}=await ask(ports[0],method,path,method==='POST'?'{}':'');
  assert.equal(status,404,method+' '+path);
  assert.equal(text,'{"error":"Unknown route"}');
 }
 assert.equal((await ask(ports[0],'GET','/study/','',{Host:'127.0.0.1:'+ports[1]})).status,403);
 assert.equal((await ask(ports[0],'POST','/api/study/claim','{')).status,400);
 const person=JSON.parse((await ask(ports[0],'POST','/api/study/claim',JSON.stringify({study:id}))).text);
 assert.equal((await ask(ports[0],'POST','/api/study/next',JSON.stringify({code:person.code}))).status,200);
 const said=wire.join('\n').toLowerCase();
 for(const word of [':'+ports[1],':4173','studio','library','operator','warm','cold','calm','tense','light-sound',...bundle.stimuli.flatMap(s=>[s.scene,s.track])])
  assert.ok(!said.includes(word),word);
 for(const path of ['/study/','/study/index.html','/study/study.mjs'])assert.equal((await ask(ports[1],'GET',path)).status,404,path);
 for(const action of ['about','claim','next','answer','attention','recognize','withdraw'])assert.equal((await ask(ports[1],'POST','/api/study/'+action,JSON.stringify({study:id}))).status,404);
 assert.equal((await ask(ports[1],'GET','/library/tracks/manifest.json')).status,200);
});

test('each start command opens its own address only, and the study warns when the Studio is running',async t=>{
 const {apps,db}=await setup(t),free=[];
 for(let i=0;i<2;i++){free.push(createServer().listen(0,'127.0.0.1'));await once(free[i],'listening')}
 const [port,studyPort]=free.map(s=>/** @type {any} */(s.address()).port);
 for(const s of free){s.close();await once(s,'close')}
 const run=async mode=>{
  const lines=[],server=await start(mode,db,{port,studyPort,log:x=>lines.push(x)});
  apps.push(server);
  assert.equal(server.address().address,'127.0.0.1');
  return {server,lines};
 };
 const status=(p,path)=>fetch('http://127.0.0.1:'+p+path).then(r=>r.status,()=>'closed');
 const stop=async s=>{s.closeAllConnections();s.close();await once(s,'close');apps.splice(apps.indexOf(s),1)};
 const studio=await run('studio');
 assert.deepEqual(studio.lines,['Studio, for you only: http://127.0.0.1:'+port]);
 assert.deepEqual([await status(port,'/'),await status(studyPort,'/study/')],[200,'closed']);
 const both=await run('study');
 assert.match(both.lines[2],/WARNING.*Studio port/);
 await stop(both.server);await stop(studio.server);
 const study=await run('study');
 assert.equal(study.lines.length,2);
 assert.equal(study.lines[0],'Study, for participants: http://127.0.0.1:'+studyPort+'/study/');
 assert.match(study.lines[1],/^Rule: never run the Studio/);
 assert.deepEqual([await status(port,'/library/tracks/manifest.json'),await status(studyPort,'/study/')],['closed',200]);
 await assert.rejects(start(/** @type {any} */('studdy'),db),/Use:/);
});

test('credits: only after the last answer, for the whole study, and fixed by the freeze',async t=>{
 const f=fixture(t),{engine}=f.open(),files=['scenes','tracks'].map(kind=>join(f.library,kind,'manifest.json')),[scenes,tracks]=files.map(read);
 const items=[...scenes.items,...tracks.items];
 Object.assign(scenes.items[0],{license:'Public domain'});
 Object.assign(scenes.items[1],{license:'CC0, https://creativecommons.org/publicdomain/zero/1.0/'});
 write(files[0],scenes);
 await engine.create(f.bundle);
 await engine.importPredictions(f.predictions);
 write(files[1],{items:tracks.items.map((x,i)=>i?x:{...x,license:'CC BY 4.0'})});
 await assert.rejects(engine.freeze(f.id),/^Error: simulated-private-tracks-0 has no usable credit\. The source must read/);
 write(files[1],tracks);
 await engine.freeze(f.id);
 // Later changes of the library do not matter.
 for(const [i,list] of [scenes,tracks].entries())write(files[i],{items:list.items.map(x=>({...x,source:'"Other" by Other, https://example.org/other'}))});

 const app=createStudyApp(f.db);
 app.listen(0,'127.0.0.1');
 await once(app,'listening');
 f.apps.push(app);
 const origin='http://127.0.0.1:'+/** @type {any} */(app.address()).port,wire=[];
 const post=async(action,body)=>{
  const res=await fetch(origin+'/api/study/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),text=await res.text();
  if(action!=='credits'||res.status!==200)wire.push(text+JSON.stringify([...res.headers]));
  return {status:res.status,data:JSON.parse(text)};
 };
 const refused=async code=>assert.deepEqual(await post('credits',{code}),{status:409,data:{error:'Not finished'}});
 await post('about',{study:f.id});
 const {code}=(await post('claim',{study:f.id})).data,other=(await post('claim',{study:f.id})).data.code;
 for(let next;(next=(await post('next',{code})).data).trial||next.recognition;){
  await refused(code);
  if(next.attention)await post('attention',{code,choice:2});
  if(next.trial){
   for(const url of [next.trial.image,next.trial.audio])wire.push(JSON.stringify([...(await fetch(origin+url)).headers]));
   await post('answer',answer(code,next.trial.id));
  }else await post('recognize',{code,id:next.recognition.id,recognized:'no'});
 }
 const {status,data}=await post('credits',{code});
 assert.equal(status,200);
 await refused(other);
 assert.equal((await post('credits',{code:'NOBODY'})).status,404);
 for(const body of [{},{code,more:1},{code:1},{study:f.id}])assert.equal((await post('credits',body)).status,400);

 assert.deepEqual(data.map(g=>[g.heading,g.items.length]),[['Pictures',12],['Music',6]]);
 assert.match(data[0].note,/cropped and their light was changed/);
 assert.match(data[1].note,/cut .* fades/);
 const shown=data.flatMap(g=>g.items),text=JSON.stringify(data);
 for(const item of items){
  const [,title,author,link]=item.source.match(/^"(.+)\.jpg" by (.+), (https\S+) /),[license,terms=null]=item.license.split(', ');
  assert.deepEqual(shown.filter(x=>x.link===link),[{title,author,link,license,terms}]);
  for(const word of [item.id,item.file,item.sha256])assert.ok(!text.includes(word),word);
 }
 assert.doesNotMatch(text,/calm|tense|warm|\bcold|simulated-private/);
 for(const word of ['Made-up','Nobody ','example.org','creativecommons','cropped','Credit'])assert.ok(!wire.join('\n').includes(word),word);
 // Everybody gets the same list, and closing the study does not take it away.
 await engine.close(f.id);
 assert.deepEqual((await post('credits',{code})).data,data);
 await refused(other);
 await post('withdraw',{code});
 assert.equal((await post('credits',{code})).status,404);
});

test('the pages hold no credit, place or film before the server gives one',()=>{
 const pages=readdirSync('public/study').filter(x=>/\.(mjs|html|css|md)$/.test(x)).map(x=>readFileSync('public/study/'+x,'utf8')).join('\n');
 const words=['scenes','tracks'].flatMap(kind=>read(`library/${kind}/manifest.json`).items).filter(x=>x.approved_by).flatMap(x=>[x.id,credit(x).title,credit(x).author]);
 const films=[...readFileSync('library/CREDITS.md','utf8').matchAll(/^\| \S+\.png \| ([^|:]+)/gm)].map(m=>m[1].trim());
 assert.ok(words.length>=45&&films.length>=9);
 for(const word of [...words,...films,'wikimedia','creativecommons','cropped'])assert.ok(!pages.includes(word),word);
});
