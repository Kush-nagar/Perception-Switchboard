import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {neutral} from '../public/core/recipe.mjs';
import {grade} from '../public/core/render.mjs';
import {evaluate} from '../public/core/rules.mjs';
import {fit,benchmark,csvRows,pairKey,predictions,summarize} from '../public/core/ratings.mjs';
import {createApp} from '../server.mjs';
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
test('practice sessions: region light makes another pair, and one judge gives both predictions',()=>{
 const recipe=(...regions)=>({version:2,global:{...neutral},regions}),lamps=recipe({mask:'lights',light:40,heat:0}),sky=recipe({mask:'far',light:40,heat:0});
 // Simulated. A is the original, B an edit; only the regions of B differ between sessions.
 const session=(edit,judges=[['rules:baseline'],['rules:baseline']])=>{const r=make();
  r.arms.forEach((a,i)=>Object.assign(a,{g:{...neutral},recipe:i?edit:recipe(),score:3+i*4,judged_by:judges[i]}));return r};
 assert.equal(pairKey(session(lamps)),pairKey(session(lamps)));assert.notEqual(pairKey(session(lamps)),pairKey(session(sky)));
 // Saved before Director v2: no recipe and no judge.
 const old=make();for(const a of old.arms){a.g={...neutral};a.score=5}
 assert.equal(pairKey(old),pairKey(session(recipe())));
 assert.deepEqual(predictions(old),[0,1].map(()=>({score:5,judge:'rules:baseline'})));
 const model=/** @type {any} */(make());model.engine='Local vision';model.arms[0].trace=[];model.arms[1].trace=[{}];
 assert.equal(predictions(model)[0],null);assert.equal(predictions(model)[1].judge,'Local vision');
 // Only B was judged by the viewer: the rules score of A is missing, not half of an average.
 const mixed=session(lamps,[['rules:baseline'],['groq:fake']]);
 assert.deepEqual(predictions(mixed),[null,{score:7,judge:'groq:fake'}]);
 assert.deepEqual(summarize([mixed,session(lamps)]).mae,[{judge:'groq:fake',mae:1},{judge:'rules:baseline',mae:1}]);
 const [head,a,b,,c]=csvRows([mixed,old]),at=(row,name)=>row[head.indexOf(name)];
 assert.deepEqual([at(a,'prediction'),at(a,'judged_by'),at(a,'regions')],['','','[]']);
 assert.deepEqual([at(b,'prediction'),at(b,'judged_by'),JSON.parse(at(b,'regions'))],[7,'groq:fake',lamps.regions]);
 assert.equal(at(c,'regions'),'[]');for(const row of [a,b,c])assert.equal(row.length,head.length);
});
test('SQLite API integrity, validation, origin restriction and persistence after reopening',async t=>{
 const folder=mkdtempSync(join(tmpdir(),'ps-test-')),path=join(folder,'test.db');
 let app,base;
 async function start(){
  app=createApp(path);await new Promise(ok=>app.listen(0,'127.0.0.1',ok));base='http://127.0.0.1:'+app.address().port;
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
