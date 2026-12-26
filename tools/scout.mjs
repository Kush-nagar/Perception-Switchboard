// Picks the next edits to show people: a third where the viewers disagree most, a third where they agree on a large effect, a third at random.
//
//   node tools/scout.mjs --pick N [--set data/scout/set.json] [--predictions <file> ...] [--question inviting] [--seed 7] [--out data/scout/picks.json]
//
// The set file is the one tools/candidates.mjs writes and tools/score.mjs reads. It holds the candidate edits and, for every scene, the unedited silent picture they are compared with.
// The predictions are what tools/score.mjs wrote for it: <set>.predictions.json unless named. Ratings of people are refused.
// The picks are for the second study and later. Study 1 has a fixed design and never reads them.
// node tools/study.mjs create --design picks makes a draft study from them.
// The out file holds the reasons. It is for the operator and the lab (python -m switchlab scout) and must never reach a participant.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {canonical,problems,sha256} from '../contracts/index.mjs';
import {axes} from '../public/core/recipe.mjs';
import {shuffle} from '../server/study/design.mjs';
import {leastTrials} from '../server/study/picks.mjs';
import {loadViewers} from '../server/viewers/index.mjs';
import {createPanel,maker} from '../server/viewers/panel.mjs';
import {questions} from '../server/viewers/prompt.mjs';
import {readSet} from './score.mjs';

/** Two edits of one scene whose controls are all closer than this look alike. */
const apart=15;
/** Rating points that every viewer must predict, in the same direction, before an effect counts as large. */
const large=1;
const mean=list=>list.reduce((a,b)=>a+b,0)/list.length;
const round=x=>Math.round(x*100)/100;
const compare=(a,b)=>a<b?-1:a>b?1:0;

/** Every control of a recipe by name. A control that is not there counts as 0. */
function controls(recipe){
 const out=Object.fromEntries(axes.map(k=>[k,recipe.global[k]]));
 for(const r of recipe.regions)for(const k of ['light','heat'])out[r.mask+':'+k]=(out[r.mask+':'+k]??0)+r[k];
 return out;
}
export function near(a,b){
 if(a.scene!==b.scene||a.track_sha!==b.track_sha)return false;
 if(a.render_sha===b.render_sha)return true;
 const x=controls(a.recipe),y=controls(b.recipe);
 return Object.keys({...x,...y}).every(k=>Math.abs((x[k]??0)-(y[k]??0))<apart);
}
const unedited=s=>s.track===null&&Object.values(controls(s.recipe)).every(v=>v===0);

/** Refuses anything else, a person's rating above all. @param {any[]} list */
function onlyViewers(list,where=''){
 list.forEach((p,i)=>{
  const wrong=problems('viewer-result',p);
  if(wrong.length)throw Error(`${where}Entry ${i+1} is not a prediction of a viewer: ${wrong.join('; ')}`);
 });
}
/**
 * @param {{stimuli:any[], predictions:any[], n:number, seed?:number, question?:string}} input predictions of the viewers that may vote
 */
export function pick({stimuli,predictions,n,seed=7,question='inviting'}){
 if(!Number.isInteger(n)||n<3)throw Error('--pick must be a whole number of at least 3');
 if(!Number.isInteger(seed)||seed<0)throw Error('--seed must be a whole number, 0 or more');
 const byId=new Map(stimuli.map(s=>[s.id,s]));
 if(byId.size!==stimuli.length)throw Error('The set holds a stimulus twice');
 const sources={};
 for(const s of stimuli.filter(unedited)){
  if(sources[s.scene])throw Error('Scene '+s.scene+' has two unedited silent pictures');
  sources[s.scene]=s.id;
 }
 const bare=[...new Set(stimuli.map(s=>s.scene))].filter(x=>!sources[x]);
 if(bare.length)throw Error('No unedited silent picture to compare with for: '+bare.join(', '));

 // viewer -> stimulus -> its answers
 const said=new Map(),seen=new Set(),versions={};
 onlyViewers(predictions);
 predictions.forEach(p=>{
  if(p.question!==question||!byId.has(p.stimulus))return;
  const key=canonical([p.viewer,p.stimulus,p.repeat]);
  if(seen.has(key))throw Error('The predictions hold an answer twice: '+key);
  seen.add(key);
  if((versions[p.viewer]??=p.prompt_version)!==p.prompt_version)throw Error(p.viewer+' mixes prompt versions');
  const own=said.get(p.viewer)??new Map();
  said.set(p.viewer,own.set(p.stimulus,[...own.get(p.stimulus)??[],p]));
 });
 const viewers=[...said.keys()].sort();
 if(new Set(viewers.map(maker)).size<2)throw Error(`Need predictions for "${question}" from viewers of at least two makers. Found: ${viewers.join(', ')||'none'}`);
 // A candidate without an answer can't just be dropped: the random third would no longer stand for all candidates.
 for(const v of viewers){
  const open=stimuli.filter(s=>!said.get(v).has(s.id)).length;
  if(open)throw Error(`${v} has no answer for ${open} of ${stimuli.length} stimuli. Finish the scoring first.`);
  // An average of fewer answers wobbles more, which would look like disagreement.
  const repeats=new Set([...said.get(v).values()].map(own=>own.map(p=>p.repeat).sort((a,b)=>a-b).join()));
  if(repeats.size>1)throw Error(v+' has more repeats for some stimuli than for others. Finish the scoring first.');
 }

 // Which of two look-alikes stays is chance, never a prediction.
 const kept=[];
 for(const id of shuffle([...byId.keys()].sort(),seed,'scout-alike')){
  const s=byId.get(id);
  if(id!==sources[s.scene]&&!near(s,byId.get(sources[s.scene]))&&!kept.some(k=>near(s,k)))kept.push(s);
 }
 const level=(v,id)=>mean(said.get(v).get(id).map(p=>p.mean));
 const pool=kept.sort((a,b)=>compare(a.id,b.id)).map(s=>{
  // A viewer that was not sent the track has no opinion on a sound. One that can't see a place, here or in the unedited picture, has none at all:
  // one "no" in any repeat is enough. One vote per maker, however many of its models answered.
  const voters=viewers.filter(v=>(s.track===null||said.get(v).get(s.id).every(p=>p.heard_audio))&&[s.id,sources[s.scene]].every(id=>said.get(v).get(id).every(p=>p.place_visible)));
  const votes=Object.values(Object.groupBy(voters,maker)).map(own=>mean(own.map(v=>level(v,s.id)-level(v,sources[s.scene]))));
  if(votes.length<2)return {stimulus:s.id,scene:s.scene,effect:null,disagreement:null,sure:0};
  const low=Math.min(...votes),high=Math.max(...votes);
  // sure: the smallest effect that any maker predicts, 0 if they don't even agree on the direction.
  return {stimulus:s.id,scene:s.scene,effect:mean(votes),disagreement:high-low,sure:Math.max(low,-high,0)};
 });

 const third=Math.floor(n/3),picks=[],taken=new Set();
 function take(reason,count,list){
  if(list.length<count)throw Error(`Only ${list.length} candidates for "${reason}", ${count} needed. Lower --pick or add candidates.`);
  for(const c of list.slice(0,count)){taken.add(c.stimulus);picks.push({stimulus:c.stimulus,scene:c.scene,reason})}
 }
 // First, and from the whole pool: drawn from what the other two leave over, it would stand for the dull rest only.
 const at=new Map(pool.map(c=>[c.stimulus,c]));
 take('random',n-2*third,shuffle([...at.keys()],seed,'scout-random').map(id=>at.get(id)));
 const free=()=>pool.filter(c=>c.disagreement!==null&&!taken.has(c.stimulus));
 take('disagreement',third,free().filter(c=>c.disagreement>0).sort((a,b)=>b.disagreement-a.disagreement||compare(a.stimulus,b.stimulus)));
 const spreads=pool.flatMap(c=>c.disagreement??[]).sort((a,b)=>a-b),typical=spreads[Math.floor((spreads.length-1)/2)];
 take('agreement',third,free().filter(c=>c.disagreement<=typical&&c.sure>=large).sort((a,b)=>b.sure-a.sure||compare(a.stimulus,b.stimulus)));
 // By id, so that even the order gives no reason away.
 picks.sort((a,b)=>compare(a.stimulus,b.stimulus));
 return {version:1,question,seed,viewers,simulated:viewers.some(v=>v.startsWith('fake:')),
  candidates:stimuli.length-Object.keys(sources).length,
  // People must rate the unedited picture too, or nobody knows how far the edit moved them.
  sources:Object.fromEntries([...new Set(picks.map(p=>p.scene))].sort().map(scene=>[scene,sources[scene]])),
  picks,pool:pool.map(({sure,...c})=>c.effect===null?c:{...c,effect:round(c.effect),disagreement:round(c.disagreement)})};
}

/** Only panel members vote. The held-out viewer never does, or it could no longer check the others from outside. */
function voters(predictions,members){
 const ids=[...new Set(predictions.map(p=>p.viewer))],fake=ids.filter(v=>v.startsWith('fake:'));
 if(fake.length&&fake.length<ids.length)throw Error('Simulated and real predictions are mixed');
 const allowed=fake.length?ids:members();
 return {allowed,left:ids.filter(v=>!allowed.includes(v))};
}
const panelIds=()=>createPanel(loadViewers()).status().members.map(m=>m.id);

/** @param {string[]} argv */
export async function main(argv,{data=fileURLToPath(new URL('../data/',import.meta.url)),members=panelIds,log=console.log}={}){
 const {values:o}=parseArgs({args:argv,options:{pick:{type:'string'},set:{type:'string'},predictions:{type:'string',multiple:true},
  question:{type:'string',default:'inviting'},seed:{type:'string',default:'7'},out:{type:'string'}}});
 if(!o.pick)throw Error('Use: node tools/scout.mjs --pick N [--set <file>] [--predictions <file> ...] [--question inviting] [--seed 7] [--out <file>]');
 if(!Object.hasOwn(questions,o.question))throw Error('Unknown question '+o.question+'. Known: '+Object.keys(questions).join(', '));
 const set=o.set??join(data,'scout','set.json'),files=o.predictions??[set.replace(/\.json$/i,'')+'.predictions.json'];
 const {stimuli}=readSet(set);
 const predictions=files.flatMap(f=>{
  const list=JSON.parse(readFileSync(f,'utf8'));
  if(!Array.isArray(list))throw Error(f+' is not a list of predictions');
  // Before the panel filter below, which would drop a rating of a person without a word.
  onlyViewers(list,f+': ');
  return list;
 });
 const {allowed,left}=voters(predictions,members);
 for(const v of left)log('Left out, not a member of the panel: '+v);
 const used=predictions.filter(p=>allowed.includes(p.viewer));
 const made=pick({stimuli,predictions:used,n:Number(o.pick),seed:Number(o.seed),question:o.question});
 const out=o.out??join(data,'scout','picks.json');
 const text=JSON.stringify({...made,set_sha:sha256(canonical(stimuli)),predictions_sha:sha256(canonical(used))},null,1)+'\n';
 // The random third counts only if nobody draws again until they like it.
 if(existsSync(out)&&readFileSync(out,'utf8')!==text)throw Error(out+' already holds other picks. Name another file with --out.');
 mkdirSync(dirname(out),{recursive:true});
 writeFileSync(out,text);
 if(made.simulated)log('SIMULATED predictions. These picks are for testing only.');
 const count=r=>made.picks.filter(p=>p.reason===r).length;
 log(`${made.picks.length} picks from ${made.pool.length} candidates (${made.candidates-made.pool.length} near-duplicates left out): `+
  `${count('disagreement')} for disagreement, ${count('agreement')} for confident agreement, ${count('random')} at random.`);
 const deaf=made.pool.filter(c=>c.disagreement===null).length;
 if(deaf)log(`${deaf} candidates could only be picked at random: viewers of fewer than two makers saw a place and heard the track, if there is one.`);
 const scenes=Object.keys(made.sources).length,least=leastTrials();
 if(scenes<least)log(`Warning: these picks cover ${scenes} scenes. A person sees each scene once, and lab/switchlab/exclusions.toml drops everyone with fewer than ${least} trials. Pick more, or freeze other rules with that study.`);
 log(`Show them with the ${scenes} unedited pictures of the same scenes, from the second study on. Written to ${out}`);
 log('The file says why each one was picked. Never show it to participants.');
 log(`node tools/study.mjs create --design picks --picks "${out}" --set "${set}"`);
 return made;
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url))try{await main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
