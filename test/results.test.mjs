// The Results page: which report it shows, what leaves the server, and that the committed sample still matches the code.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sample from '../public/results/sample.mjs';
import route,{pickReport,readResults} from '../server/routes/results.mjs';
import {createPanel,heldOutViewer,pictureScores} from '../server/viewers/panel.mjs';
import {promptVersion} from '../server/viewers/prompt.mjs';
import {run,suiteVersion} from '../server/viewers/probes/index.mjs';
import {pictures} from '../server/viewers/probes/pictures.mjs';
import {rulesViewer} from '../server/viewers/probes/rules.mjs';

const ids=/** @type {Record<string,string>} */({gemini:'gemini:g',ollama:'ollama:o',fake:'fake:made-up',[heldOutViewer]:heldOutViewer+':h'});
const panelOf=(cards=[])=>createPanel(Object.fromEntries(Object.entries(ids).map(([name,id])=>[name,{name,id,hears:false}])),{cards:()=>cards});
const card=(viewer,more={})=>({viewer,prompt_version:promptVersion,suite:suiteVersion,hears:false,started:'1',status:'passed',simulated:true,noise_sd:0,probes:[],...more});
const status=panelOf();
const place=t=>{const dir=mkdtempSync(join(tmpdir(),'ps-results-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir};
/** A summary.json as the lab writes it, made from the sample. All numbers are simulated. */
function summary({id='s1',simulated=false,state='closed',frozen='2026-02-01T00:00:00.000Z',viewer='gemini:g'}={}){
 const {made_up,...r}=structuredClone(sample.report);
 for(const q of /** @type {any[]} */(Object.values(r.questions))){
  q.scores=Object.fromEntries(Object.entries(q.scores).filter(([k])=>k!=='fake:sim-sees-only').map(([k,v])=>[k==='fake:sim-hears'?viewer:k,v]));
  q.pictures=q.failure.stimuli.map(s=>({stimulus:s.stimulus,n_ratings:10,refused:'fewer than 20 ratings'}));
  q.failure.viewer=viewer;q.failures=[q.failure];delete q.failure;
 }
 return {...r,simulated,study:{id,status:state,frozen_at:frozen},participants:['secret-person']};
}
const put=(dir,s)=>{mkdirSync(join(dir,'reports',s.study.id),{recursive:true});writeFileSync(join(dir,'reports',s.study.id,'summary.json'),JSON.stringify(s))};

test('without files: the simulated sample, the real rules baseline, and no number for a viewer that was not run',t=>{
 const {body}=readResults(status,place(t));
 assert.deepEqual(body.report,sample.report);
 assert.deepEqual(body.report.made_up,{people:true,viewers:true});
 assert.deepEqual(body.viewers.map(v=>[v.id,v.role,Boolean(v.card)]),[['rules:baseline','rules',true],['gemini:g','panel',false],[ids[heldOutViewer],'held-out',false]]);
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
 assert.match(body.problems.join(),/bad could not be read/);assert.match(body.problems.join(),/open was still open/);
 assert.doesNotMatch(JSON.stringify(body),/secret-person/);
});
test('a report from before "the largest miss of each viewer" is not shown, and the page says what to do',t=>{
 const dir=place(t),s=summary({id:'older'});
 for(const q of /** @type {any[]} */(Object.values(s.questions))){q.failure=q.failures[0];delete q.failures}
 put(dir,s);
 const {body}=readResults(status,dir);
 assert.deepEqual(body.report,sample.report);
 assert.equal(body.problems.length,1);assert.match(body.problems[0],/older was made by an older version of the lab.*Make the report again/);
});
test('a report without a clear "simulated: false" counts as simulated',()=>{
 const {simulated,...s}=summary();
 assert.equal(pickReport(s).made_up.people,true);
});
test('a scorecard replaces "not run yet" with its two picture probes; an unfinished run does not hide a finished one',()=>{
 const probes=[{id:'blank',status:'pass',finding:'private-finding',ratings:[2]},{id:'photo',status:'pass',ratings:[7]},{id:'sound',status:'recorded',ratings:[3.21]}];
 const of=cards=>panelOf(cards).scores().find(v=>v.id==='gemini:g').card;
 assert.deepEqual(of([card('gemini:g',{probes}),card('gemini:g',{started:'2',status:'open'})]),
  {started:'1',status:'passed',simulated:true,blank:{status:'pass',ratings:[2]},photo:{status:'pass',ratings:[7]}});
 assert.equal(of([card('gemini:g',{status:'open'})]).status,'open');
 assert.deepEqual(panelOf([card('gemini:g',{prompt_version:'old'})]).scores()[0],{id:'gemini:g',card:null,outdated:true});
});
test('nothing of the held-out viewer but its name reaches the browser',async t=>{
 const dir=place(t),out=ids[heldOutViewer],old=heldOutViewer+':older-model';
 const planted=card(out,{started:'planted-date',noise_sd:4.321,probes:['blank','photo'].map(id=>({id,status:'fail',finding:'planted-finding',ratings:[7.654]})),
  answers:[{result:{dist:[91,9],reason:'planted-reason'}}]});
 const s=summary();
 for(const q of /** @type {any[]} */(Object.values(s.questions)))for(const id of [out,old]){
  q.scores[id]=structuredClone(q.scores['gemini:g']);q.scores[id].shift.light.predicted=8.765;q.scores[id].spread.ratio=5.432;
  q.ceiling.error_on_half[id]={level:6.543,light:6.543,sound:6.543};
  // It has the largest miss on both questions, so it comes first in the file.
  const worst=structuredClone(q.failures.at(-1));
  worst.viewer=id;worst.predicted=8.765;worst.scene='planted-scene';worst.picked_from=1000;worst.stimuli[0].answers[0].reason='planted-reason';
  q.failures.unshift(worst);
 }
 put(dir,s);
 const ask=async panel=>{let reply;await route(/** @type {any} */({panel}),dir)({method:'GET',url:'/api/results',json:null,send:(_,data)=>{reply=data;return true}});return reply};
 const reply=await ask(panelOf([planted])),text=JSON.stringify(reply);
 assert.equal(reply.report.study.id,'s1');assert.ok(reply.report.questions.inviting.scores['gemini:g']);
 assert.deepEqual(reply.viewers.at(-1),{id:out,role:'held-out',card:null});
 assert.doesNotMatch(text,/planted|7\.654|4\.321|8\.765|5\.432|6\.543|older-model/);
 assert.equal(text.split(out).length,2,'its name appears once');
 for(const [k,q] of Object.entries(reply.report.questions)){
  const own=s.questions[k].failures.at(-1);
  assert.equal(q.failure.viewer,'gemini:g');assert.equal(q.failure.predicted,own.predicted);assert.equal(q.failure.stimuli.length,4);
  assert.equal(q.failure.picked_from,own.picked_from,'the count leaves out the held-out viewer too');
 }
 // A damaged scorecard: the error names the file, the reply does not.
 const broken=createPanel(Object.fromEntries(Object.entries(ids).map(([name,id])=>[name,{name,id,hears:false}])),{cards:()=>{throw Error('planted-file 7.654')}});
 const after=await ask(broken);
 assert.match(after.problems.join(),/scorecard could not be read/);assert.doesNotMatch(JSON.stringify(after),/planted|7\.654/);
});
test('of several viewers that may be shown, the largest miss is picked and all their misses are counted',()=>{
 const s=summary(),q=s.questions.inviting,big=q.failures[0];
 q.failures=[{...big,viewer:heldOutViewer+':h'},big,{...big,viewer:'groq:small',predicted:big.actual,picked_from:5}];
 const {failure}=pickReport(s,ids[heldOutViewer]).questions.inviting;
 assert.equal(failure.viewer,'gemini:g');assert.equal(failure.picked_from,big.picked_from+5);
});
test('pictures and sounds: only those of the shown miss, and only while they are unchanged',async t=>{
 const dir=place(t),s=summary(),at=join(dir,'studies','s1');
 const png=pictures().blank,{sha256}=await import('../contracts/index.mjs'),sound=Buffer.from('RIFF simulated'),other=Buffer.from('not asked for');
 for(const x of s.questions.inviting.failures[0].stimuli)x.render_sha=sha256(png);
 mkdirSync(at,{recursive:true});put(dir,s);
 for(const b of [png,sound,other])writeFileSync(join(at,sha256(b)),b);
 writeFileSync(join(at,'set.json'),JSON.stringify({media:Object.fromEntries([png,sound,other].map(b=>[sha256(b),sha256(b)])),
  stimuli:s.questions.inviting.failures[0].stimuli.map(x=>({id:x.stimulus,track_sha:sha256(sound)}))}));
 const handler=route(/** @type {any} */({panel:status}),dir);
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
 const {card}=await run(rulesViewer,{load:null,folder:join(place(t),'cards')}),now=pictureScores(card),then=sample.viewers.find(v=>v.role==='rules').card;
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
