// The hosted study against a real Postgres on this computer: the store, who may do what, the packed site, and a rehearsal. All people are simulated.
import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {sha256} from '../contracts/index.mjs';
import {madeUpPairs,madeUpScores,withoutSound} from '../e2e/demo-study.mjs';
import {pack} from '../deploy/build.mjs';
import {main} from '../deploy/study.mjs';
import {buildLightSound} from '../server/study/design.mjs';
import {createStudyEngine} from '../server/study/engine.mjs';
import {buildPairs} from '../server/study/pairs.mjs';
import {encode} from '../server/study/png.mjs';
import {createPostgresStore} from '../server/study/postgres.mjs';
import {createSqliteStore} from '../server/study/sqlite.mjs';
import {keys,openPostgres,schema} from './postgres.mjs';
import {storeSuite} from './study-store-suite.mjs';

const guestFunctions=['ps_credits','ps_media','ps_open_study','ps_participant','ps_save_answer','ps_save_attention','ps_save_choice','ps_save_failed','ps_save_recognized','ps_seen','ps_start','ps_withdraw'];
/** @type {Awaited<ReturnType<typeof openPostgres>>} */
let pg;
let dir;
before(async()=>{
 dir=mkdtempSync(join(tmpdir(),'ps-hosted-'));
 pg=await openPostgres();
});
after(async()=>{
 await pg?.close();
 rmSync(dir,{recursive:true,force:true});
});
const operator=()=>createPostgresStore(pg.url,{key:keys.service_role});
/** @returns {any} loosely typed: these tests also send what the types forbid */
const guest=()=>createPostgresStore(pg.url,{key:keys.anon,guest:true});

storeSuite('postgres',()=>operator());

test('postgres: no rating or start is lost or doubled when everything arrives at once',async()=>{
 const store=operator(),id='sparallel',stimuli=['1','2'].map(x=>x.repeat(64));
 await store.createStudy({study:{id,status:'frozen',lists:[stimuli],stimuli,questions:['inviting'],seed:1,predictions_sha:null,frozen_at:null},stimuli:[],conditions:{},places:1,media:[]});
 assert.deepEqual(await store.claim(id,{code:'PARALLEL',handle:'e'.repeat(32),now:1,stale:0}),{list:0});
 const response={study:id,participant:'PARALLEL',list:0,position:0,stimulus:stimuli[0],answers:{inviting:5},audio_ok:true,ms:1};
 const saved=await Promise.all(Array.from({length:10},(_,i)=>store.saveAnswer({...response,answers:{inviting:i%2+5}},2)));
 assert.equal(saved.filter(x=>x==='created').length,1);
 assert.equal(saved.filter(x=>x==='same').length,4);
 assert.equal(saved.filter(x=>x==='conflict').length,5);
 assert.equal((await store.participant({code:'PARALLEL'})).answered,1);
 // A save, a start and a close at the same moment must all end.
 await Promise.all([store.saveAnswer({...response,position:1,stimulus:stimuli[1]},3),store.claim(id,{code:'PARALLEL2',handle:'f'.repeat(32),now:3,stale:0}),store.close(id)]);
});

test('the public role may call twelve functions and touch nothing else',async()=>{
 const {rows}=await pg.owner.query(`select r.name as role, p.proname from pg_proc p cross join (values('anon'),('authenticated')) r(name)
  where (p.pronamespace='study'::regnamespace or p.proname like 'ps\\_%') and has_function_privilege(r.name,p.oid,'execute') order by 2`);
 assert.deepEqual(rows,guestFunctions.map(proname=>({role:'anon',proname})));
 const open=await pg.owner.query(`select r.name, c.relname from pg_class c cross join (values('anon'),('authenticated'),('service_role')) r(name)
  where c.relnamespace='study'::regnamespace and c.relkind='r' and (has_table_privilege(r.name,c.oid,'select,insert,update,delete,truncate') or not c.relrowsecurity)`);
 assert.deepEqual(open.rows,[]);
 // Every open function runs with the rights of the owner, so none may trust the caller's search path.
 const loose=await pg.owner.query(`select proname from pg_proc where (pronamespace='study'::regnamespace or proname like 'ps\\_%')
  and not coalesce(proconfig::text like '%search_path=%',false)`);
 assert.deepEqual(loose.rows,[]);
 const {rows:tables}=await pg.owner.query("select relname from pg_class where relnamespace='study'::regnamespace and relkind='r'");
 assert.equal(tables.length,9);
 for(const {relname} of tables)for(const sql of [`select * from study.${relname}`,`delete from study.${relname}`])
  await assert.rejects(pg.as('anon',c=>c.query(sql)),{code:'42501'},sql);
 // Every operator function of the store, called with the public key.
 const store=guest(),study={id:'x'};
 for(const call of [()=>store.listStudies(),()=>store.results('x'),()=>store.close('x'),()=>store.setPredictions('x',[],[]),()=>store.freeze(study,[],[]),
  ()=>store.createStudy({study,stimuli:[],conditions:{},places:1,media:[]}),()=>store.createStudy({study,stimuli:[],conditions:{},places:1,media:[{sha:'x',type:'x',data:Buffer.from('x')}]}),
  ()=>store.rpc('ps_get_study',{p_id:'x'}),()=>store.rpc('ps_claim',{p_id:'x',p_code:'x',p_handle:'x',p_now:1,p_stale:1}),
  ()=>store.rpc('ps_dump',{p_id:'x'}),()=>store.rpc('ps_load',{p_dump:{}}),()=>store.rpc('ps_invite',{p_study:'x'})])await assert.rejects(call,{code:'42501'},String(call));
 // Running the file a second time changes nothing.
 await pg.owner.query(schema());
 assert.ok((await operator().listStudies()).length);
});

test('keys: the site refuses a secret key and an open connection',()=>{
 const old=role=>['x',Buffer.from(JSON.stringify({role})).toString('base64url'),'x'].join('.');
 for(const key of ['sb_secret_x',' sb_secret_x',old('service_role'),old('authenticated')])assert.throws(()=>createPostgresStore('https://a.example',{key,guest:true}),/never the secret/);
 createPostgresStore('https://a.example',{key:old('anon'),guest:true});
 assert.throws(()=>createPostgresStore('http://a.example',{key:'x'}),/https/);
 assert.throws(()=>createPostgresStore('https://a.example',{key:''}),/missing/);
});

/** A frozen study on this computer, made of simulated material, and the operator tool pointed at the test database. */
async function frozen(places,change=(x,_library)=>x){
 const data=mkdtempSync(join(dir,'data-')),library=join(data,'library');
 for(const kind of ['scenes','tracks']){
  const items=[];
  mkdirSync(join(library,kind),{recursive:true});
  for(let i=0;i<(kind==='scenes'?12:6);i++){
   const id='simulated-private-'+kind+'-'+i,file=id+(kind==='scenes'?'.png':'.mp3');
   const bytes=kind==='scenes'?encode({width:1,height:1,rgba:[50+i*6,90,140,255]}):Buffer.from([255,251,144,i]);
   writeFileSync(join(library,kind,file),bytes);
   items.push({id,file,sha256:sha256(bytes),license:'CC BY 4.0, https://creativecommons.org/licenses/by/4.0',source:`"Made-up ${kind} ${i}.jpg" by Nobody ${i}, https://example.org/${kind}/${i} (cropped)`,approved_by:'made up',...kind==='tracks'?{cue:i<3?'calm':'tense',seconds:15,lufs:-23}:{}});
  }
  writeFileSync(join(library,kind,'manifest.json'),JSON.stringify({version:1,items}));
 }
 const bundle=change(buildLightSound({library,places,seed:48729365}),library),id=bundle.study.id,db=new DatabaseSync(join(data,'sessions.db'));
 const engine=createStudyEngine(createSqliteStore(db),{library});
 await engine.create(bundle);
 await engine.importPredictions(bundle.pairs?madeUpScores(bundle.pairs):bundle.stimuli.map(s=>({stimulus:s.id,viewer:'fake:made-up',question:'inviting',repeat:0,
  dist:[0,0,0,100,0,0,0,0,0,0],mean:4,sd:0,heard_audio:true,place_visible:true,prompt_version:'v1',reason:'simulated',ms:2,cached:false})),id);
 await engine.freeze(id);
 db.close();
 const lines=[];
 const tool=async(...argv)=>{
  lines.length=0;
  await main(argv,{data,url:pg.url,key:keys.service_role,publicKey:keys.anon,log:x=>lines.push(x),counter:text=>'people: '+JSON.parse(text).participants.length});
  return lines.join('\n');
 };
 return {id,bundle,data,tool,lines};
}
/** The packed files, started the way the host starts them. */
async function site(t){
 const out=mkdtempSync(join(dir,'site-')),files=pack(out),home=join(out,'functions','index.func');
 const {handler}=JSON.parse(readFileSync(join(home,'.vc-config.json'),'utf8'));
 Object.assign(process.env,{PS_STORE_URL:pg.url,PS_STORE_KEY:keys.anon});
 const {default:answer}=await import(pathToFileURL(join(home,handler)).href);
 delete process.env.PS_STORE_KEY;
 const server=http.createServer(answer);
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>{server.closeAllConnections();server.close()});
 return {origin:'http://127.0.0.1:'+/** @type {any} */(server.address()).port,files,home};
}
const post=async(origin,action,body,headers={})=>{
 const res=await fetch(origin+'/api/study/'+action,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 return {status:res.status,data:await res.json()};
};
const tokenOf=text=>text.match(/#(i[a-f0-9]{32})/)[1];

test('the packed site has the participant pages and routes, and nothing of the operator',async t=>{
 const {id,bundle,tool}=await frozen(2),{origin,files,home}=await site(t);
 const token=tokenOf(await tool('publish',id));
 // Only these server files can go online. A new one must be added here on purpose.
 assert.deepEqual(files.filter(f=>!f.startsWith('contracts/')).sort(),['deploy/index.mjs','deploy/site.mjs','library/ready.mjs','public/core/recipe.mjs','public/core/render.mjs','public/study',
  'server/http.mjs','server/routes/participant.mjs','server/static.mjs','server/study/design.mjs','server/study/engine.mjs','server/study/pairs.mjs','server/study/png.mjs','server/study/postgres.mjs','server/viewers/media.mjs']);
 const packed=readdirSync(home,{recursive:true}).map(String);
 assert.ok(!packed.some(f=>/manifest|tracks|scenes|\.db|\.env|operator|sqlite/.test(f)));
 // Every address of the Studio, read from its own route files, and every address of the server's folders.
 const studio=readdirSync('server/routes').filter(f=>f!=='participant.mjs').flatMap(f=>[...readFileSync('server/routes/'+f,'utf8').matchAll(/'(\/api\/[^']+)'/g)].map(m=>m[1]));
 assert.ok(studio.includes('/api/operator/studies')&&studio.length>=5,studio.join());
 const others=['/','/index.html','/app.mjs','/study','/studio/index.mjs','/results/','/library/tracks/manifest.json','/library/scenes/manifest.json','/deploy/index.mjs','/deploy/schema.sql','/server/study/engine.mjs',
  '/contracts/study.schema.json','/.vc-config.json','/.env','/data/sessions.db','/study/../deploy/index.mjs','/study/%2e%2e/deploy/index.mjs','/study/..%2fdeploy/index.mjs',
  '/api/study/export','/api/study/results','/api/study/list','/api/study/freeze','/api/study/create','/api/study/close','/api/study/importPredictions','/rest/v1/rpc/ps_results'];
 for(const path of [...studio,...others])for(const method of ['GET','POST','PUT','DELETE']){
  // Not fetch: it would tidy up the dots first.
  const status=await new Promise((done,fail)=>http.request(origin,{path,method,headers:{'Content-Type':'application/json'}},r=>{r.resume();done(r.statusCode)}).on('error',fail).end(/^P/.test(method)?'{}':undefined));
  assert.equal(status,404,method+' '+path);
 }
 for(const action of ['about','claim','next','answer','attention','recognize','choose','failed','credits','withdraw'])assert.equal((await fetch(origin+'/api/study/'+action)).status,404);
 const page=await fetch(origin+'/study/?from=chat');
 assert.equal(page.status,200);
 assert.match(page.headers.get('content-security-policy'),/default-src 'self'/);
 assert.match(await page.text(),/id="study"/);
 // The invite: off, on, and never the study's own id.
 for(const action of ['about','claim'])assert.equal((await post(origin,action,{study:token})).status,404);
 assert.match(await tool('invite',id,'on','--site','https://study.example'),/ON.*https:\/\/study\.example\/study\/#i/);
 assert.equal((await post(origin,'claim',{study:id})).status,409);
 assert.equal((await post(origin,'claim',{study:token},{Origin:'https://evil.example'})).status,403);
 const wire=[],ask=async(action,body)=>{const r=await post(origin,action,body);wire.push(JSON.stringify(r));assert.equal(r.status,200,JSON.stringify(r));return r.data};
 assert.deepEqual(await ask('about',{study:token}),{total:12,sound:true,questions:['inviting','bright']});
 const {code}=await ask('claim',{study:token}),next=await ask('next',{code});
 for(const url of [next.trial.image,next.trial.audio]){
  const res=await fetch(origin+url);
  assert.equal(res.status,200);
  wire.push(JSON.stringify([...res.headers]));
 }
 for(const word of [id,token,'warm','cold','calm','tense','fake','predict','condition','list','seed','simulated',...bundle.stimuli.flatMap(s=>[s.id,s.scene,s.track,s.render_sha,s.track_sha])])
  assert.ok(!wire.join('\n').includes(word),word);
 // What the public key itself can read has no condition, prediction, scene or track name either.
 const seen=JSON.stringify(await guest().getStudy(token));
 for(const word of ['fake','calm','tense','warm','simulated-private','recipe',bundle.stimuli[0].source_sha,'credit','Made-up','example.org'])assert.ok(!seen.includes(word),word);
 assert.deepEqual(await post(origin,'credits',{code}),{status:409,data:{error:'Not finished'}});
 assert.equal(await guest().credits(code),null,'the public key gets no more than the site');
 // Nor did the operator tool send any of it to the host.
 const stored=JSON.stringify(await operator().getStudy(id));
 for(const word of ['fake','calm','tense','warm','simulated-private','recipe'])assert.ok(!stored.includes(word),word);
 await assert.rejects(tool('check',id,'--site','http://127.0.0.1:1'),/checks failed/);
 assert.match(await tool('check',id,'--site',origin),/ON/);
 // Switched off, nobody new starts, and people who started go on.
 await tool('invite',id,'off');
 assert.equal((await post(origin,'claim',{study:token})).status,404);
 assert.equal((await post(origin,'next',{code})).status,200);
 await assert.rejects(tool('check',id,'--site',origin),/1 checks failed/);
 await tool('invite',id,'on','--per-hour','2');
 assert.equal((await post(origin,'claim',{study:token})).status,200);
 const fresh=tokenOf(await tool('invite',id,'new'));
 assert.notEqual(fresh,token);
 assert.equal((await post(origin,'claim',{study:token})).status,404,'the old link is dead');
 // Erasing yourself does not give back a start.
 await ask('withdraw',{code});
 const busy=await post(origin,'claim',{study:fresh});
 assert.equal(busy.status,503);
 assert.match(busy.data.error,/Try again later/);
});

test('a silent study says so on the host too',async t=>{
 const {id,tool}=await frozen(1,withoutSound),{origin}=await site(t),token=tokenOf(await tool('publish',id)),facts={total:10,sound:false,questions:['inviting']};
 await tool('invite',id,'on');
 assert.deepEqual((await post(origin,'about',{study:token})).data,facts);
 const {code,...rest}=(await post(origin,'claim',{study:token})).data;
 assert.deepEqual(rest,facts);
 const {data}=await post(origin,'next',{code});
 assert.equal(data.trial.audio,null);
 assert.equal(data.upcoming.audio,null);
});

/** A study of pairs from the same made-up library. */
const ofPairs=places=>frozen(places,(_,library)=>{
 const {pairs,files}=madeUpPairs(library);
 const bundle=buildPairs({pairs,load:sha=>files.get(sha),library,places,seed:48729365});
 // The first 24 lists are balanced by themselves and enough here.
 return /** @type {any} */({...bundle,study:{...bundle.study,lists:bundle.study.lists.slice(0,24)}});
});

test('pairs: the public key learns no budget, optimizer, score or scene, and can only add valid choices',async()=>{
 const {id,bundle,tool}=await ofPairs(1),token=tokenOf(await tool('publish',id)),store=guest();
 for(const stored of [await store.getStudy(token),await operator().getStudy(id)]){
  assert.equal(stored?.pairs.length??0,stored?108:0);
  for(const word of ['budget','optimizer','viewers','rules','panel','fake','simulated-private','recipe','source_sha'])assert.ok(!JSON.stringify(stored).includes(word),word);
 }
 await tool('invite',id,'on');
 assert.deepEqual(Object.keys((await store.getStudy(token)).pairs[0]).sort(),['edit','id','source']);
 const code='ABCD-EFGH-JK77',{list}=await store.claim(token,{code,handle:'7'.repeat(32),now:1,stale:1}),[first,second]=bundle.study.lists[list];
 const good={study:id,participant:code,list,position:0,pair:first,left:'edit',choice:'left',ms:900};
 for(const bad of [{pair:second},{pair:'f'.repeat(64)},{pair:null},{pair:[first]},{left:'both'},{left:null},{choice:'edit'},{choice:null},{ms:-1},{ms:1.5},{ms:null},{list:list+1},{study:'other'},{study:null},
  {position:null},{position:-1},{more:1},{answers:{inviting:5}}])await assert.rejects(store.saveChoice({...good,...bad},1),/Invalid answer/,JSON.stringify(bad));
 // Nothing of Study 1 fits in.
 await assert.rejects(store.saveAnswer({study:id,participant:code,list,position:0,stimulus:first,answers:{},audio_ok:true,ms:1},1),/Invalid answer/);
 await assert.rejects(store.saveAttention({study:id,participant:code,position:0,expected:2,answer:2,outcome:'passed'},1),/Invalid answer/);
 await assert.rejects(store.saveRecognized({participant:code,position:0,recognized:'yes'},1),/Invalid answer/);
 for(const position of [1,-1,null])assert.equal(await store.saveFailed({participant:code,position},1),'order');
 assert.equal(await store.saveFailed({participant:code,position:0},1),'created');
 assert.equal(await store.saveChoice(good,1),'created');
 await assert.rejects(store.saveChoice({...good,position:1},1),/Invalid answer/,'the same pair twice');
 assert.equal((await operator().results(id)).responses.length,1);
 // And nothing of a study of pairs fits into Study 1.
 const one=await frozen(1),other=tokenOf(await one.tool('publish',one.id));
 await one.tool('invite',one.id,'on');
 const place=await store.claim(other,{code:'ABCD-EFGH-JK78',handle:'8'.repeat(32),now:1,stale:1});
 await assert.rejects(store.saveChoice({...good,study:one.id,participant:'ABCD-EFGH-JK78',list:place.list,pair:one.bundle.study.lists[place.list][0]},1),/Invalid answer/);
 await assert.rejects(store.saveFailed({participant:'ABCD-EFGH-JK78',position:0},1),/Invalid answer/);
 assert.ok(!('pairs' in await store.getStudy(other)));
});

test('pairs: 24 simulated people on the packed site, export, backup and restore',async t=>{
 const {id,bundle,data,tool}=await ofPairs(1),{origin}=await site(t),token=tokenOf(await tool('publish',id,'--per-hour','100')),given=new Map();
 await tool('invite',id,'on');
 assert.match(await tool('check',id,'--site',origin),/ON/);
 async function person(n){
  const ask=async(action,body)=>{const r=await post(origin,action,body);assert.equal(r.status,200,action+' '+JSON.stringify(r.data));return r.data};
  const {code}=await ask('claim',{study:token}),mine=[];
  for(let next;(next=await ask('next',{code})).pair;){
   if(next.done===17)assert.equal((await post(origin,'credits',{code})).status,409);
   await Promise.all(['left','right'].map(async side=>assert.equal((await fetch(origin+next.pair[side])).status,200)));
   if(next.done===n%18)await ask('failed',{code,id:next.pair.id});
   const body={code,id:next.pair.id,choice:(n+next.done)%2?'left':'right',ms:1000+n},replies=await Promise.all([ask('choose',body),ask('choose',body)]);
   assert.deepEqual(replies.map(r=>r.saved).sort(),['created','same']);
   mine.push(body.choice);
  }
  given.set(code,mine);
  const credits=await ask('credits',{code});
  assert.deepEqual(credits.map(g=>[g.heading,g.items.length]),[['Pictures',12]],'no music in a silent study');
  assert.doesNotMatch(JSON.stringify(credits),/budget|rules|panel|simulated-private/);
 }
 await Promise.all(Array.from({length:24},(_,n)=>person(n)));
 assert.deepEqual((await post(origin,'claim',{study:token})).data,{error:'Study full'});
 await tool('export',id);
 const file=join(data,'exports',`ratings-${id}.json`),result=JSON.parse(readFileSync(file,'utf8'));
 assert.equal(result.choices.length,24*18);
 assert.equal(result.failed.length,24);
 for(const [code,mine] of given)assert.deepEqual(result.choices.filter(c=>c.participant===code).sort((a,b)=>a.position-b.position).map(c=>c.choice),mine);
 for(const p of bundle.pairs)assert.equal(result.choices.filter(c=>c.pair===p.id).length,4,'every pair equally often');
 assert.ok(result.pairs.every(p=>p.budget&&p.optimizer&&p.source.scene)&&result.stimuli.every(s=>s.predictions.length===4),'added from this computer');
 const backup=(await tool('backup',id)).split('\n')[0];
 await pg.reset();
 await tool('publish',id);
 assert.match(await tool('restore',id,backup),/Restored 24 people/);
 await tool('export',id);
 assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),result);
 const [code]=given.keys();
 assert.equal((await post(origin,'withdraw',{code})).status,200);
 assert.ok(!JSON.stringify(await operator().rpc('ps_dump',{p_id:id})).includes(code));
});

test('a backup from before there were studies of pairs can still be restored',async()=>{
 const {id,tool,data}=await frozen(1),token=tokenOf(await tool('publish',id));
 await tool('invite',id,'on');
 await guest().claim(token,{code:'ABCD-EFGH-JK79',handle:'9'.repeat(32),now:1,stale:1});
 const {failed,...dump}=await operator().rpc('ps_dump',{p_id:id}),file=join(data,'old.json');
 assert.deepEqual(failed,[]);
 writeFileSync(file,JSON.stringify(dump));
 await pg.reset();
 await tool('publish',id);
 assert.match(await tool('restore',id,file),/Restored 1 people/);
});

test('someone with the public key can only add valid answers to a place they hold',async()=>{
 const {id,bundle,tool}=await frozen(3),token=tokenOf(await tool('publish',id)),store=guest();
 await tool('invite',id,'on');
 const code='ABCD-EFGH-JK23',claim={code,handle:'a'.repeat(32),now:9e15,stale:9e15};
 await assert.rejects(store.claim(token,{...claim,code:'x'}),/Invalid start/);
 const {list}=await store.claim(token,claim),[first,second]=bundle.study.lists[list];
 // A made-up time neither keeps a place for ever nor takes someone else's.
 await store.seen(code,9e15);
 assert.equal((await store.claim(token,{...claim,code:'ABCD-EFGH-JK24',handle:'b'.repeat(32)})).list,1);
 const {rows}=await pg.owner.query('select seen::float8 as seen,dropped from study.participants where code=$1',[code]);
 assert.equal(rows[0].dropped,false);
 assert.ok(Math.abs(rows[0].seen-Date.now())<60000);
 const good={study:id,participant:code,list,position:0,stimulus:first,answers:{inviting:5,bright:5},audio_ok:true,ms:20000};
 for(const bad of [{answers:{inviting:11,bright:1}},{answers:{inviting:5}},{answers:{inviting:5,bright:5,more:1}},{answers:{inviting:'5',bright:5}},{answers:{inviting:5.5,bright:5}},{answers:null},{list:list+1},{study:'other'},{study:null},{stimulus:null},
  {stimulus:'f'.repeat(64)},{stimulus:[first]},{audio_ok:'yes'},{audio_ok:null},{ms:-1},{ms:null},{recognized:'yes'},{position:null},{position:-1}])
  await assert.rejects(store.saveAnswer({...good,...bad},1),/Invalid answer/,JSON.stringify(bad));
 assert.equal(await store.saveAnswer(good,1),'created');
 await assert.rejects(store.saveAnswer({...good,position:1},1),/Invalid answer/,'the same scene twice');
 const check={study:id,participant:code,position:1,expected:2,answer:3,outcome:'failed'};
 for(const bad of [{outcome:'passed'},{answer:99},{expected:null},{outcome:null},{study:'other'},{more:'x'.repeat(1000)}])await assert.rejects(store.saveAttention({...check,...bad},1),/Invalid answer/,JSON.stringify(bad));
 assert.equal(await store.saveAttention(check,1),'created');
 assert.equal(await store.saveAnswer({...good,position:1,stimulus:second},1),'created');
 assert.equal(await store.saveRecognized({participant:code,position:0,recognized:'yes'},1),'order');
 assert.equal((await operator().results(id)).responses.length,2);
 // Without an attention check nobody can finish, which would stop the count for the whole study.
 const lazy='ABCD-EFGH-JK24',scenes=bundle.study.lists[1],saved=[];
 for(const [position,stimulus] of scenes.entries())saved.push(await store.saveAnswer({...good,participant:lazy,list:1,position,stimulus},1));
 assert.deepEqual(saved,[...Array(11).fill('created'),'order']);
});

test('rehearsal: 40 simulated people at once, balanced lists, every answer kept, backup and restore',async t=>{
 const {id,bundle,data,tool}=await frozen(10),{origin}=await site(t),token=tokenOf(await tool('publish',id,'--per-hour','40'));
 await tool('invite',id,'on');
 const given=new Map(),checks=new Map(),known=new Map(),began=Date.now();
 async function person(n){
  const ask=async(action,body)=>{const r=await post(origin,action,body);assert.equal(r.status,200,action+' '+JSON.stringify(r.data));return r.data};
  const {code,total}=await ask('claim',{study:token}),mine=[];
  for(;;){
   const next=await ask('next',{code});
   if(next.attention){
    const choice=n%8?2:7;
    checks.set(code,n%8?'passed':'failed');
    await ask('attention',{code,choice});
   }
   if(!next.trial)break;
   await Promise.all([next.trial.image,next.trial.audio].map(async url=>assert.equal((await fetch(origin+url)).status,200)));
   const answers={inviting:1+(n+next.done)%10,bright:1+(n*3+next.done)%10},body={code,id:next.trial.id,answers,audio_ok:n%5>0,ms:15000+n};
   // Now and then the reply gets lost and the page sends the same answer again, even at the same moment.
   const replies=await Promise.all(Array.from({length:(n+next.done)%4?1:2},()=>ask('answer',body)));
   assert.equal(replies.filter(r=>r.saved==='created').length,1);
   mine.push(answers);
  }
  assert.equal(mine.length,total);
  given.set(code,mine);
  const words=['yes','no','not_sure'],said=[];
  for(let next;(next=(await ask('next',{code})).recognition)&&said.length<n%13;){
   said.push(words[(n+said.length)%3]);
   await ask('recognize',{code,id:next.id,recognized:said.at(-1)});
  }
  known.set(code,said);
  // Only who answered every last question has finished everything.
  const credits=await post(origin,'credits',{code});
  assert.equal(credits.status,said.length===total?200:409);
  if(said.length===total)assert.deepEqual(credits.data.map(g=>[g.heading,g.items.length]),[['Pictures',12],['Music',6]]);
 }
 await Promise.all(Array.from({length:40},(_,n)=>person(n)));
 t.diagnostic(`40 people, ${given.size*12} ratings in ${Date.now()-began} ms`);
 assert.equal((await post(origin,'claim',{study:token})).status,503);
 await tool('invite',id,'--per-hour','100');
 assert.deepEqual((await post(origin,'claim',{study:token})).data,{error:'Study full'});
 await tool('export',id);
 const file=join(data,'exports',`ratings-${id}.json`),result=JSON.parse(readFileSync(file,'utf8'));
 for(let list=0;list<4;list++)assert.equal(result.participants.filter(p=>p.list===list).length,10);
 assert.equal(result.responses.length,480);
 assert.equal(result.attention.length,40);
 for(const {code,status} of result.participants){
  assert.equal(status,'complete');
  const rows=result.responses.filter(r=>r.participant===code).sort((a,b)=>a.position-b.position);
  assert.deepEqual(rows.map(r=>r.answers),given.get(code));
  assert.deepEqual(rows.map(r=>r.recognized).filter(Boolean),known.get(code));
  assert.equal(result.attention.find(a=>a.participant===code).outcome,checks.get(code));
 }
 for(const s of result.stimuli)assert.equal(result.responses.filter(r=>r.stimulus===s.id).length,10);
 // The conditions and predictions were added here, from this computer.
 assert.ok(result.stimuli.every(s=>s.sound&&s.light&&s.scene&&s.predictions.length===1));
 assert.equal(await tool('count',id),'people: 40');

 // Backup, a lost database, restore.
 const backup=(await tool('backup',id)).split('\n')[0];
 assert.ok(existsSync(backup));
 await assert.rejects(tool('restore',id,backup),/already has participants/);
 await pg.reset();
 await assert.rejects(tool('restore',id,backup),/Publish the study first/);
 await tool('publish',id);
 assert.match(await tool('restore',id,backup),/Restored 40 people/);
 await tool('export',id);
 assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),result);
 assert.equal(tokenOf(await tool('invite',id)),token,'the same link still works');
 const [code]=given.keys();
 assert.equal((await post(origin,'withdraw',{code})).status,200);
 assert.ok(!JSON.stringify(await operator().rpc('ps_dump',{p_id:id})).includes(code));
 // The older backup and the export still hold that person, and the next backup says so.
 const second=await tool('backup',id);
 assert.equal(second.match(/WARNING/g).length,3);
 assert.ok(second.includes('WARNING: '+backup+' holds 1 people'));
 // The next free place is on the list that lost someone, and the restored database goes on counting.
 assert.equal((await post(origin,'claim',{study:token})).status,200);
 await tool('close',id);
 assert.equal((await post(origin,'claim',{study:token})).data.error,'Study closed');
 // The last backup can be restored after the study is closed here too.
 const last=(await tool('backup',id)).split('\n')[0],here=new DatabaseSync(join(data,'sessions.db'));
 createSqliteStore(here).close(id);
 here.close();
 await pg.reset();
 await tool('publish',id);
 assert.match(await tool('restore',id,last),/Restored 40 people/);
 assert.equal((await post(origin,'claim',{study:token})).data.error,'Study closed');
});
