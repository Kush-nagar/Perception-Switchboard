import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {axes,neutral,legal} from '../public/core/recipe.mjs';
import {grade} from '../public/core/render.mjs';
import {evaluate} from '../public/core/rules.mjs';
import {fit,benchmark,summarize} from '../public/core/ratings.mjs';
import {direct,goals} from '../public/core/search.mjs';
import {createApp} from '../server.mjs';
import {infer} from '../server/routes/infer.mjs';
import {validate} from '../server/study/sessions.mjs';
const src=Uint8ClampedArray.from({length:1024},(_,i)=>i%4===3?255:32+(i*11)%155);
const make=(scene='store',condition='Visual mix')=>({
 id:randomUUID(),time:new Date().toISOString(),engine:'local',order:'AB',scene,condition,
 arms:[0,1].map(i=>({...evaluate(src,{...neutral,light:15*i},0,null),y:4+i*2,goal:'Manual',track:'silent'}))});
test('identity and only pointwise edits, including alpha',()=>{
 assert.deepEqual(grade(src,neutral),src);
 const other=src.slice();other[0]=0;const edit={...neutral,heat:50};
 assert.deepEqual(grade(other,edit).slice(4),grade(src,edit).slice(4));
 assert.throws(()=>grade(src,{...neutral,color:150}));
});
test('audio cues cannot alter pixels, image features or visual critics',()=>{
 const a=evaluate(src,neutral,1,null),b=evaluate(src,neutral,-1,null);
 assert.deepEqual(a.x.slice(0,5),b.x.slice(0,5));assert.equal(a.p.palette,b.p.palette);
 assert.equal(a.p.brightness,b.p.brightness);assert.ok(a.p.cues>b.p.cues);
 const r=make('store','Sound only');r.arms=[{...a,track:'lofi',goal:'A',y:7},{...b,track:'drone',goal:'B',y:3}];
 assert.ok(validate(r));r.arms[1].g={...neutral,light:1};assert.ok(!validate(r));
});
test('each mood honors channel locks and iteration ceiling',async()=>{
 for(const goal of Object.keys(goals)){
  const a=await direct({src,goal,allowed:['light']});
  assert.ok(a.trace.length<=3&&a.trace.length>0);
  assert.ok(legal(a.best.g));assert.equal(a.best.g.heat,0);assert.equal(a.best.g.color,0);assert.equal(a.best.g.contrast,0);
  assert.ok(a.best.clip<=6);
 }
});
test('rival goals, same immutable input, deterministic replay',async()=>{
 const initial=src.slice(),a=await direct({src,goal:'Welcoming'}),b=await direct({src,goal:'Eerie'});
 assert.ok(a.best.score>b.best.score);assert.deepEqual(a,await direct({src,goal:'Welcoming'}));assert.deepEqual(initial,src);
});
test('feedback is routed to director and withheld from vision critic',async()=>{
 const calls=[];
 await direct({src,goal:'Welcoming',frame:()=>'<still>',ask:async(role,image,brief)=>{
  calls.push({role,brief});
  if(role==='viewer'){assert.deepEqual(brief,{});return {score:2,reason:'dark'}}
  return {g:neutral,reason:'balanced'};
 }});
 assert.equal(calls.length,6);assert.equal(calls[2].brief.feedback.view.reason,'dark');
});
test('invalid structured responses cannot enter a run',async()=>{
 const body={role:'viewer',image:'AAAA',context:{}};
 await assert.rejects(()=>infer(body,'mock',async()=>Response.json({message:{content:'{"score":99,"reason":"bad"}'}})));
 const ok=await infer(body,'mock',async(url,options)=>{
  assert.match(url,/127.0.0.1/);assert.equal(JSON.parse(options.body).format.properties.score.maximum,10);
  return Response.json({message:{content:'{"score":4,"reason":"dim"}'}});
 });assert.equal(ok.score,4);
});
test('ridge stays off before 8 labels and holds out complete scenes',()=>{
 assert.equal(fit([]),null);
 const records=Array.from({length:4},()=>make());
 assert.equal(benchmark(records).n,0);records.push(make('coast'));
 const result=benchmark(records);assert.equal(result.n,2);assert.ok(result.mae.every(Number.isFinite));
});
test('opposing judgments survive a zero mean',()=>{
 const a=make(),b=make();b.arms.reverse();
 assert.deepEqual([summarize([a,b]).mean,summarize([a,b]).up,summarize([a,b]).down],[0,1,1]);
});
test('SQLite API integrity, validation, origin restriction and persistence after reopening',async t=>{
 const folder=mkdtempSync(join(tmpdir(),'ps-test-')),path=join(folder,'test.db');
 let app,base;
 async function start(){
  app=createApp(path,'');await new Promise(ok=>app.listen(0,'127.0.0.1',ok));base='http://127.0.0.1:'+app.address().port;
 }
 const stop=()=>new Promise(ok=>app.close(ok));
 t.after(async()=>{if(app?.listening)await stop();rmSync(folder,{recursive:true,force:true})});
 await start();
 const post=(data,path='/api/sessions')=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const state=async()=> (await (await fetch(base+'/api/state')).json()).records;
 for(const route of ['/','/style.css','/app.mjs','/core/render.mjs','/media/store.webp','/media/coast.webp'])assert.equal((await fetch(base+route)).status,200);
 assert.equal((await fetch(base+'/server.mjs')).status,404);
 assert.equal((await fetch(base+'/api/state',{headers:{Origin:'https://example.org'}})).status,403);
 const r=make();assert.equal((await post(r)).status,201);assert.equal((await post(r)).status,200);
 assert.equal((await post({...r,order:'BA'})).status,409);
 assert.equal((await post({...r,arms:[]})).status,422);
 assert.equal((await post({},'/api/infer')).status,503);
 await stop();await start();assert.deepEqual(await state(),[r]);
 assert.equal((await fetch(base+'/api/sessions/'+r.id,{method:'DELETE'})).status,200);
 assert.deepEqual(await state(),[]);
});
test('static controls referenced by code are present in the document',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8'),
  js=['app.mjs','dom.mjs','studio','results'].flatMap(f=>f.endsWith('.mjs')?[f]:readdirSync(new URL('../public/'+f,import.meta.url)).filter(n=>n.endsWith('.mjs')).map(n=>f+'/'+n))
   .map(f=>readFileSync(new URL('../public/'+f,import.meta.url),'utf8')).join('\n');
 assert.ok(js.includes("$('blind')"));
 for(const [,id] of js.matchAll(/\$\('([A-Za-z]+)'\)/g))assert.ok(html.includes('id="'+id+'"'),id);
});
/** @param {any} feedback */
const directorPrompt=async feedback=>{
 let prompt='';
 await infer({role:'director',image:'AAAA',context:{goal:'Welcoming',allowed:axes,center:neutral,feedback}},'mock',async(_url,options)=>{
  prompt=JSON.parse(options.body).messages[1].content;
  return Response.json({message:{content:JSON.stringify({g:neutral,reason:'lamp'})}});
 });
 return prompt;
};
test('director prompt mentions a previous critique only when there is one',async()=>{
 assert.doesNotMatch(await directorPrompt(null),/previous|critique|feedback/i);
 const later=await directorPrompt({view:{score:2,reason:'dark'}});
 assert.match(later,/Respond to the previous critique/);assert.match(later,/"feedback":\{"view":\{"score":2,"reason":"dark"/);
});
test('director prompt states which way heat goes',async()=>{
 assert.match(await directorPrompt(null),/heat is red vs blue \(positive is warmer, negative is cooler\)/);
});
