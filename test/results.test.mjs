// The Results page: which report it shows, what leaves the server, and that the committed sample still matches the code.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sample from '../public/results/sample.mjs';
import route,{pickCards,pickReport,readResults} from '../server/routes/results.mjs';
import {run} from '../server/viewers/probes/index.mjs';
import {pictures} from '../server/viewers/probes/pictures.mjs';
import {rulesViewer} from '../server/viewers/probes/rules.mjs';

const status={members:[],refused:[{id:'gemini:g'},{id:'ollama:o'},{id:'fake:made-up'}],held_out:{id:'openrouter:h'}};
const place=t=>{const dir=mkdtempSync(join(tmpdir(),'ps-results-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir};
/** A summary.json as the lab writes it, made from the sample. All numbers are simulated. */
function summary({id='s1',simulated=false,state='closed',frozen='2026-02-01T00:00:00.000Z',viewer='gemini:g'}={}){
 const {made_up,...r}=structuredClone(sample.report);
 for(const q of /** @type {any[]} */(Object.values(r.questions))){
  q.scores=Object.fromEntries(Object.entries(q.scores).filter(([k])=>k!=='fake:sim-sees-only').map(([k,v])=>[k==='fake:sim-hears'?viewer:k,v]));
  q.pictures=q.failure.stimuli.map(s=>({stimulus:s.stimulus,n_ratings:10,refused:'fewer than 20 ratings'}));
  q.failure.viewer=viewer;
 }
 return {...r,simulated,study:{id,status:state,frozen_at:frozen},participants:['secret-person']};
}
const put=(dir,s)=>{mkdirSync(join(dir,'reports',s.study.id),{recursive:true});writeFileSync(join(dir,'reports',s.study.id,'summary.json'),JSON.stringify(s))};

test('without files: the simulated sample, the real rules baseline, and no number for a viewer that was not run',t=>{
 const {body}=readResults(status,place(t));
 assert.deepEqual(body.report,sample.report);
 assert.deepEqual(body.report.made_up,{people:true,viewers:true});
 assert.deepEqual(body.viewers.map(v=>[v.id,v.role,Boolean(v.card)]),[['rules:baseline','rules',true],['gemini:g','panel',false],['openrouter:h','held-out',false]]);
 assert.deepEqual(body.problems,[]);
});
test('the newest closed real report wins, an open study stays hidden, a broken file is named',t=>{
 const dir=place(t);
 put(dir,summary({id:'made',simulated:true,frozen:'2027-01-01T00:00:00.000Z'}));
 assert.equal(readResults(status,dir).body.report.study.id,'made');
 put(dir,summary({id:'open',state:'frozen',viewer:'fake:x',frozen:'2027-01-01T00:00:00.000Z'}));
 assert.equal(readResults(status,dir).body.report.study.id,'made','an open study is hidden, also with made-up viewers');
 put(dir,summary({id:'old'}));put(dir,summary({id:'new',frozen:'2026-03-01T00:00:00.000Z'}));
 mkdirSync(join(dir,'reports','bad'));writeFileSync(join(dir,'reports','bad','summary.json'),'{"study":');
 const {body}=readResults(status,dir);
 assert.equal(body.report.study.id,'new');
 assert.deepEqual(body.report.made_up,{people:false,viewers:false});
 assert.equal(body.problems.length,2);
 assert.match(body.problems.join(),/bad could not be read/);assert.match(body.problems.join(),/open is still open/);
 assert.doesNotMatch(JSON.stringify(body),/secret-person/);
});
test('a report without a clear "simulated: false" counts as simulated',()=>{
 const {simulated,...s}=summary();
 assert.equal(pickReport(s).made_up.people,true);
});
test('a scorecard replaces "not run yet"; an unfinished run does not hide a finished one',()=>{
 const card=(started,state)=>({viewer:'gemini:g',started,status:state,simulated:false,probes:[]});
 const of=cards=>pickCards(cards,status).find(v=>v.id==='gemini:g').card;
 assert.equal(of([card('1','failed'),card('2','open')]).started,'1');
 assert.equal(of([card('1','open')]).status,'open');
});
test('pictures and sounds: only those of the shown miss, and only while they are unchanged',async t=>{
 const dir=place(t),s=summary(),at=join(dir,'studies','s1');
 const png=pictures().blank,{sha256}=await import('../contracts/index.mjs'),sound=Buffer.from('RIFF simulated'),other=Buffer.from('not asked for');
 for(const x of s.questions.inviting.failure.stimuli)x.render_sha=sha256(png);
 mkdirSync(at,{recursive:true});put(dir,s);
 for(const b of [png,sound,other])writeFileSync(join(at,sha256(b)),b);
 writeFileSync(join(at,'set.json'),JSON.stringify({media:Object.fromEntries([png,sound,other].map(b=>[sha256(b),sha256(b)])),
  stimuli:s.questions.inviting.failure.stimuli.map(x=>({id:x.stimulus,track_sha:sha256(sound)}))}));
 const handler=route(/** @type {any} */({panel:{status:()=>status}}),dir);
 const get=async url=>{let out;await handler({method:'GET',url,json:null,send:(code,data,type)=>{out={code,data,type};return true}});return out};
 const shown=(await get('/api/results')).data.report.questions.inviting.failure.stimuli[0];
 assert.equal((await get(shown.image)).type,'image/png');assert.equal((await get(shown.audio)).type,'audio/wav');
 assert.equal((await get('/api/results/media/'+sha256(other))).code,404);
 assert.equal(await get('/api/results/media/../set.json'),undefined);
 writeFileSync(join(at,sha256(png)),'changed');
 assert.equal((await get(shown.image)).code,404);
 assert.equal((await get('/api/results')).data.report.questions.inviting.failure.stimuli[0].image,undefined);
});
test('the committed sample holds what the rules baseline scores today',async t=>{
 const {card}=await run(rulesViewer,{load:null,folder:join(place(t),'cards')}),now=pickCards([card],status)[0].card,then=sample.viewers.find(v=>v.role==='rules').card;
 assert.deepEqual(JSON.parse(JSON.stringify({...now,started:null})),{...then,started:null},'run node tools/results-sample.mjs again');
 assert.equal(sample.blank,'data:image/png;base64,'+pictures().blank.toString('base64'));
});
test('a report that the lab really writes can be shown',{skip:spawnSync('uv',['--version']).error?'uv is not installed':false},t=>{
 const dir=place(t),lab=(...args)=>{
  const r=spawnSync('uv',['run','--quiet','python','-m','switchlab',...args],{encoding:'utf8',cwd:fileURLToPath(new URL('../',import.meta.url))});
  assert.equal(r.status,0,r.stderr);
 };
 lab('simulate','--people','8','--out',join(dir,'simulated'));
 lab('report',join(dir,'simulated','export.json'),'--draws','500','--out',join(dir,'reports','sim-1'));
 const written=JSON.parse(readFileSync(join(dir,'reports','sim-1','summary.json'),'utf8')),{body:sent,media}=readResults(status,dir),body=JSON.parse(JSON.stringify(sent)),q=body.report.questions.inviting;
 assert.deepEqual(body.problems,[]);assert.equal(body.report.sample.people,8);
 assert.equal(q.scores['fake:sim-hears'].shift.sound.actual,written.questions.inviting.scores['fake:sim-hears'].shift.sound.actual);
 assert.ok(media(q.failure.stimuli[0].image.split('/').at(-1)));
 // The same shape as the sample, so the browser test of the sample also speaks for real files.
 const shape=x=>Array.isArray(x)?x.slice(0,1).map(shape):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,shape(x[k])])):typeof x==='number'||x===null?'number':typeof x;
 assert.deepEqual(shape({...body.report,questions:null}),shape({...sample.report,questions:null}));
 assert.deepEqual(shape(q.scores),shape(sample.report.questions.inviting.scores));
 assert.deepEqual(shape(q.ceiling),shape(sample.report.questions.inviting.ceiling));
});
