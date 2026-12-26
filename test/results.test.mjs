// The Results page: which report it shows, what leaves the server, and that the committed sample still matches the code.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sample from '../public/results/sample.mjs';
import route,{begun,committed,pickReport,readResults,showCard} from '../server/routes/results.mjs';
import {createPanel,heldOutViewer,pictureScores} from '../server/viewers/panel.mjs';
import {promptVersion} from '../server/viewers/prompt.mjs';
import {readCards,run,suiteVersion} from '../server/viewers/probes/index.mjs';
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
 assert.deepEqual(panelOf([card('gemini:g',{prompt_version:'old'})]).scores()[0],{id:'gemini:g',card:null,outdated:true,today:[]});
});
const save=(dir,...cards)=>{mkdirSync(dir,{recursive:true});cards.forEach((c,i)=>writeFileSync(join(dir,i+'.json'),JSON.stringify(c)));return dir};
const finished=(viewer,started,rating,more={})=>card(viewer,{started,finished:'later',simulated:false,answers:[{}],probes:[{id:'blank',title:'Blank',status:'pass',finding:'f',ratings:[rating]}],...more});
test('the committed scorecards: shown on a fresh clone, real and finished, and a newer finished one of this computer wins',t=>{
 const real=readCards(committed),dir=place(t),scores=join(dir,'scorecards'),groq=real.findLast(c=>c.viewer.startsWith('groq:'));
 for(const c of real){assert.equal(c.simulated,false);assert.ok(c.finished);
  // After a change of the questions or the probes: run the suite again and replace the file, so that no old result looks current.
  assert.equal(c.suite,suiteVersion);assert.equal(c.prompt_version,c.viewer==='rules:baseline'?'none':promptVersion);assert.ok(!c.viewer.startsWith(heldOutViewer+':')||/omni/.test(c.viewer),'none of the held-out viewer')}
 const panel={heldOut:'openrouter:h',scores:()=>[groq.viewer,begun[0]].map(id=>({id,card:null,outdated:false}))};
 const row=(id=groq.viewer)=>readResults(panel,dir).body.viewers.find(v=>v.id===id);
 assert.deepEqual(row().card,showCard(groq));assert.equal(row().card.answers,groq.answers.length);
 assert.deepEqual([row(begun[0]).card,row(begun[0]).running],[null,!real.some(c=>c.viewer===begun[0])]);
 const newer={...groq,started:'2099-01-01T00:00:00.000Z',noise_sd:9.87};
 save(scores,{...newer,finished:null,status:'failed'});assert.deepEqual(row().card,showCard(groq),'an unfinished run never replaces a finished one, also after a failed probe');
 save(scores,{...newer,simulated:true});assert.deepEqual(row().card,showCard(groq),'a simulated one never counts');
 save(scores,{...newer,started:'2000-01-01T00:00:00.000Z'});assert.deepEqual(row().card,showCard(groq),'an older one never counts');
 save(scores,newer);assert.equal(row().card.started,newer.started);
 assert.doesNotMatch(JSON.stringify(readResults(panel,dir).body.viewers),/9\.87|"dist"/,'only the probes leave the server');
 // An old finished run, alone and then beside a new unfinished one, as the real panel sees them.
 const none=place(t),old=finished('gemini:g','1',4,{prompt_version:'old'}),open=finished('gemini:g','2',4,{finished:null,status:'open'});
 const marks=(published,...cards)=>{save(scores,...cards);const v=readResults(panelOf(cards),dir,published).body.viewers.find(v=>v.id==='gemini:g');return [Boolean(v.card),v.running,v.outdated]};
 save(none,groq,real.find(c=>c.viewer==='rules:baseline'));
 assert.deepEqual(marks(none,old),[true,false,true]);assert.deepEqual(marks(none,old,open),[true,true,true],'the old result keeps its label while a new run is under way');
 assert.deepEqual(marks(none,finished('gemini:g','1',4),open),[true,true,false],'a repeat with the same questions');
 assert.deepEqual(marks(none,finished('gemini:g','3',4),open),[true,false,false],'a run given up before the result is not in progress');
 rmSync(join(scores,'1.json'));
 assert.deepEqual(marks(none,open),[false,true,false]);
 save(none,finished('gemini:g','3',5));assert.deepEqual(marks(none,old),[true,false,false],'a committed result is current');
 save(scores,finished(begun[0],'2099',4));assert.equal(row(begun[0]).card.probes[0].ratings[0],4);assert.equal(row(begun[0]).running,false);
 save(scores,finished('groq:x','2099',4,{viewer:begun[0],finished:null}));assert.equal(row(begun[0]).running,true);assert.doesNotMatch(JSON.stringify(row(begun[0])),/ratings/,'no partial scores');
});
test('nothing of the held-out viewer but its name reaches the browser',async t=>{
 const dir=place(t),published=place(t),out=ids[heldOutViewer],old=heldOutViewer+':older-model';
 const planted=card(out,{started:'planted-date',noise_sd:4.321,probes:['blank','photo'].map(id=>({id,status:'fail',finding:'planted-finding',ratings:[7.654]})),
  answers:[{result:{dist:[91,9],reason:'planted-reason'}}],finished:'planted-date',simulated:false});
 // In both folders, next to the results that may be shown, and once more for its older model.
 const rules=readCards(committed).find(c=>c.viewer==='rules:baseline');
 for(const at of [published,join(dir,'scorecards')])save(at,rules,finished('gemini:g','5',2.22),planted,{...planted,viewer:old});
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
 const ask=async panel=>{let reply;await route(/** @type {any} */({panel}),dir,published)({method:'GET',url:'/api/results',json:null,send:(_,data)=>{reply=data;return true}});return reply};
 const reply=await ask(panelOf([planted])),text=JSON.stringify(reply);
 assert.equal(reply.report.study.id,'s1');assert.ok(reply.report.questions.inviting.scores['gemini:g']);
 assert.deepEqual(reply.viewers.at(-1),{id:out,role:'held-out',card:null});
 assert.equal(reply.viewers.find(v=>v.id==='gemini:g').card.probes[0].ratings[0],2.22,'the others are shown');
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
test('omni comes from the provider of the held-out viewer, and is shown all the same',t=>{
 const dir=place(t),omni='openrouter:nvidia/omni',out='openrouter:nvidia/held',old='openrouter:nvidia/omni-older';
 const cards=[finished(omni,'1',3.33),finished(out,'1',7.654)];save(join(dir,'scorecards'),...cards);
 const s=summary();
 for(const q of /** @type {any[]} */(Object.values(s.questions)))for(const [id,n] of /** @type {[string,number][]} */([[omni,4.44],[out,8.765],[old,8.765]])){
  q.scores[id]=structuredClone(q.scores['gemini:g']);q.scores[id].shift.light.predicted=n;q.ceiling.error_on_half[id]={level:n,light:n,sound:n};
 }
 put(dir,s);
 const panel=createPanel(Object.fromEntries([['openrouter',out],['omni',omni]].map(([name,id])=>[name,{name,id,hears:false}])),{cards:()=>cards});
 const {body}=readResults(panel,dir,place(t));
 assert.deepEqual(body.viewers.slice(1).map(v=>[v.id,v.role,v.card?.probes[0].ratings[0]]),[[omni,'apart',3.33],[out,'held-out',undefined]]);
 const q=body.report.questions.inviting;
 assert.equal(q.scores[omni].shift.light.predicted,4.44);assert.equal(q.ceiling.error_on_half[omni].level,4.44);
 assert.doesNotMatch(JSON.stringify(body),/7\.654|8\.765|omni-older/);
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
test('the committed scorecard of the rules baseline is what it scores today',async t=>{
 const {card}=await run(rulesViewer,{load:null,folder:join(place(t),'cards')});
 assert.deepEqual(showCard({...card,started:null}),showCard({...readCards(committed).findLast(c=>c.viewer==='rules:baseline'),started:null}));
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
