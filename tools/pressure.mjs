// Makes and scores the edits of Study 2 (docs/PLAN.md section 6): does optimizing against an AI viewer fool it?
//
//   node tools/pressure.mjs [--design B|A] [--viewer groq] [--scenes a,b,...] [--repeats 1] [--out data/pressure] [--live] [--retry-failed]
//
// It first says how many live calls and days are still needed. It sends none without --live.
// --design  B, the plan and the default: budgets 2 and 32 against the rules baseline and one AI viewer.
//           A, optional: budgets 2, 8 and 32 against the rules baseline, one AI viewer and the panel.
// --viewer  the "one AI viewer", by its name in server/viewers/config.json
// --scenes  8 or more approved scenes. The plan is 12. Without it: all approved ones.
// A run that stops at a daily cap goes on when you start it again: every finished answer is in the cache and is never asked for again.
//
// The Director makes its proposals one after the other and does not know its budget. So one search with 32 proposals is made for each scene and
// optimizer, and the edit for a budget of 2 or 8 is the best of its first 2 or 8 proposals: the same edit a shorter search finds.
// The final scores are new answers (repeat 1 and up), never the ones the Director chose by. Those are too high for the edit that won,
// the more so the more proposals it had to beat, even if the edit is no better.
//
// A rating does not count when the viewer can't see a place. In a search such an edit is refused. When it happens with an original, or in the final scores,
// the tool names the scene and stops without predictions.json: a pair without a valid score can't be in the study, and the scene has to be left out.
//
// Written to --out: pairs.json for tools/study.mjs create, media/, predictions.json for import-predictions, and runs.json with every search and
// how each edit was chosen. All of it is for the operator and must never reach a participant.
import {existsSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {problems,stimulusId} from '../contracts/index.mjs';
import {isStudyReady} from '../library/ready.mjs';
import {neutral,toRecipe} from '../public/core/recipe.mjs';
import {direct,goals,rulesEngine} from '../public/core/search.mjs';
import {openScene,viewerEngine} from '../server/director.mjs';
import {home,manifest} from '../server/study/design.mjs';
import {blindScores,designs,leastScenes,stimuliOf} from '../server/study/pairs.mjs';
import {ViewerError,loadViewers} from '../server/viewers/index.mjs';
import {createPanel,heldOutViewer} from '../server/viewers/panel.mjs';
import {rulesViewer} from '../server/viewers/probes/rules.mjs';
import {days,plan,score} from './score.mjs';

const goal='Welcoming',question='inviting';
/** How the edit for a budget of N is chosen. Written into runs.json. */
export const rule='Of the first N proposals that were not refused and do not look exactly like the original, the one with the highest score, the earliest on a tie. '+
 'If none scored above the original, the best of them is still used, because a pair needs two different pictures. beat_original is then false.';
/**
 * @param {any[]} trace what direct() proposed @param {number} budget
 * @param {(recipe:any)=>{stimulus:any,image:Uint8Array}} render the full picture @param {string} original render_sha of the untouched scene
 */
export function choose(trace,budget,render,original){
 for(const pass of trace.slice(0,budget).filter(p=>!p.veto).sort((a,b)=>b.score-a.score)){
  const made=render(pass.recipe);
  if(made.stimulus.render_sha!==original)return {pass,...made};
 }
 return null;
}

/** The same viewer, but it stops asking at its cap, without a key or after three provider errors in a row. retry: ask once more what is recorded as failed. */
function careful(viewer,retry){
 const tried=new Set();
 let trouble=0,stopped='';
 return {...viewer,async ask(call){
  const state=viewer.state(call),again=retry&&state==='failed'&&!tried.has(viewer.key(call));
  // From the cache, or only a look at what the cache has.
  if((state&&!again)||call.allowance?.left<1)return viewer.ask(call);
  if(stopped)throw new ViewerError('budget',stopped);
  if(again)tried.add(viewer.key(call));
  try{
   const result=await viewer.ask({...call,again});
   trouble=0;
   return result;
  }catch(e){
   if(e.kind==='budget'||e.kind==='setup'||(e.kind==='trouble'&&++trouble===3))stopped=e.message;
   throw e;
  }
 }};
}

/** A search without its calls and times: they cover the last start of the tool only, and most of it came from the cache. */
const onlyFindings=run=>JSON.parse(JSON.stringify(run,(key,value)=>key==='calls'||key==='ms'?undefined:value));

function chosenScenes(library,wanted){
 const items=manifest(library,'scenes'),ids=wanted?[...new Set(wanted.split(','))]:items.filter(isStudyReady).map(s=>s.id);
 const waiting=ids.filter(id=>!isStudyReady(items.find(s=>s.id===id)));
 if(waiting.length)throw Error('Not in the library, incomplete, a placeholder or not approved: '+waiting.join(', '));
 if(ids.length<leastScenes)throw Error(`Study 2 needs ${leastScenes} approved scenes or more. ${wanted?'You named':'The library has'} ${ids.length}. Nothing was made or sent.`);
 return ids.sort();
}

/**
 * @param {string[]} argv
 * @param {{data?:string, library?:string|URL, load?:typeof loadViewers, cards?:()=>any[], log?:(text:string)=>void}} [options]
 * @returns {Promise<boolean>} true when all edits and scores are made
 */
export async function main(argv,{data=fileURLToPath(new URL('../data/',import.meta.url)),library=home,load:loader=loadViewers,cards,log=console.log}={}){
 const load=()=>loader({patient:log});
 const {values:o}=parseArgs({args:argv,options:{design:{type:'string',default:'B'},viewer:{type:'string',default:'groq'},scenes:{type:'string'},
  repeats:{type:'string',default:'1'},out:{type:'string',default:join(data,'pressure')},live:{type:'boolean'},'retry-failed':{type:'boolean'}}});
 if(!Object.hasOwn(designs,o.design))throw Error('Unknown design '+o.design+'. Known: '+Object.keys(designs).join(', '));
 const repeats=Number(o.repeats),retry=!!o['retry-failed'],{budgets,optimizers}=designs[o.design],most=Math.max(...budgets);
 if(!Number.isInteger(repeats)||repeats<1)throw Error('--repeats must be a whole number above 0');
 const scenes=chosenScenes(library,o.scenes).map(id=>openScene(id,{library}));
 // createPanel takes the held-out viewer and all others of its maker out of `viewers`, so no search can reach it.
 const viewers=Object.fromEntries(Object.entries(load()).map(([name,v])=>[name,careful(v,retry)])),panel=createPanel(viewers,cards?{cards}:{});
 if(o.viewer===heldOutViewer)throw Error(o.viewer+' is the held-out viewer. No edit may be made for it.');
 if(panel.status().held_out?.apart.includes(o.viewer))throw Error(o.viewer+' is from the maker of the held-out viewer. No edit may be made for it.');
 if(!panel.status().members.some(m=>m.name===o.viewer))throw Error(o.viewer+' has no passing scorecard. Run node tools/blindness.mjs --viewers '+o.viewer);
 const names=optimizers.includes('panel')?panel.status().members.map(m=>m.name):[o.viewer];
 const askedBy=optimizer=>optimizer==='rules'?[]:optimizer==='viewer'?[o.viewer]:names;

 const out=resolve(o.out),at=name=>join(out,name),other=()=>Error(at('pairs.json')+' already holds other edits. Name another folder with --out.');
 // Said now, not after days of calls. The same question is asked again of the finished edits.
 if(existsSync(at('pairs.json'))){
  const old=JSON.parse(readFileSync(at('pairs.json'),'utf8')),sorted=list=>[...new Set(list)].sort().join();
  const against=optimizer=>sorted(old.pairs.filter(p=>p.optimizer===optimizer).flatMap(p=>p.viewers));
  if(old.design!==o.design||sorted(old.pairs.map(p=>p.source.scene))!==sorted(scenes.map(s=>s.id))||
   optimizers.some(x=>x!=='rules'&&against(x)!==sorted(askedBy(x).map(n=>viewers[n].id))))throw other();
 }

 const search=(scene,optimizer,/** @type {any} */allowance=null)=>direct({...scene.small,goal,budget:most,
  engine:optimizer==='rules'?rulesEngine():viewerEngine({panel,scene,only:optimizer==='viewer'?o.viewer:null,...allowance?{allowance}:{}})});
 const plain=toRecipe(neutral),originals=new Map(scenes.map(s=>[s.id,s.render(plain)]));
 /** The edits of a finished search, one per budget. */
 function edits({scene,optimizer,run}){
  return budgets.map(budget=>{
   const found=choose(run.trace,budget,scene.render,originals.get(scene.id).stimulus.render_sha);
   if(!found)throw Error(`${scene.id}, ${optimizer}, budget ${budget}: every proposal was refused or changed nothing, so there is no edit to show. Leave this scene out with --scenes.`);
   return {scene:scene.id,optimizer,budget,viewers:run.engine.viewers,...found};
  });
 }

 /** Stops when a viewer saw no place in an original: asking again gives the stored answer, so no later run could finish. */
 function checkOriginals(){
  const found=[...new Set(jobs.filter(j=>j.run.source?.veto).map(j=>`${j.scene.id}: ${j.run.problem}`))];
  if(found.length)throw Error(found.join('\n')+'\nLeave '+(found.length>1?'these scenes':'this scene')+' out with --scenes. All other answers are kept.');
 }
 log('Reading what the cache already has. With many finished searches this takes a minute or two.');
 // What the cache already has, without sending anything. The rules baseline comes first: it is free and shows a scene whose first proposals are all refused.
 const jobs=[];
 for(const optimizer of optimizers)for(const scene of scenes){
  const job={scene,optimizer,run:await search(scene,optimizer,{left:0,used:0,why:'not asked yet'}),edits:null};
  if(job.run.status==='finished')job.edits=edits(job);
  else if(optimizer==='rules')throw Error(`${scene.id}: ${job.run.problem}`);
  jobs.push(job);
 }
 checkOriginals();
 // The held-out viewer is loaded here for the final scores only.
 const outside=load()[heldOutViewer],scorers=[...names.map(n=>viewers[n]),outside],open=()=>jobs.filter(j=>!j.edits);
 /** One final score is one new answer per picture and repeat. */
 const scoring=stimuli=>plan(stimuli,[question],repeats).map(c=>({...c,repeat:c.repeat+1}));
 const stimuliNow=()=>[...new Map([...[...originals.values()].map(x=>x.stimulus),...jobs.flatMap(j=>j.edits.map(e=>e.stimulus))].map(s=>[s.id,s])).values()];
 const unanswered=(viewer,call)=>{const s=viewer.state(call);return !s||(retry&&s==='failed')};
 /** The calls a viewer still gets, at most. A search can need fewer, because a refused proposal is not scored. */
 function calls(viewer){
  const searches=new Set();
  for(const {scene,optimizer,run} of open())if(askedBy(optimizer).includes(viewer.name))for(let i=run.source?run.trace.length+1:0;i<=most;i++){
   // The original and the first proposal are the same for every optimizer.
   if(i>1)searches.add(`${scene.id}:${optimizer}:${i}`);
   else{
    const {stimulus}=i?scene.render(toRecipe(/** @type {any} */(goals[goal].start))):originals.get(scene.id),call={stimulus,question,repeat:0};
    if(unanswered(viewer,call))searches.add(viewer.key(call));
   }
  }
  const final=open().length?scenes.length*(1+budgets.length*optimizers.length)*repeats
   :new Set(scoring(stimuliNow()).filter(c=>unanswered(viewer,c)).map(viewer.key)).size;
  return {searches:searches.size,final};
 }
 log(`Design ${o.design}: ${budgets.length*optimizers.length} edits of each of ${scenes.length} scenes, budgets ${budgets.join(', ')} against ${optimizers.join(', ')}.`);
 let needed=0;
 for(const v of scorers){
  const {searches,final}=calls(v),all=searches+final,time=days(v,all);
  needed+=all;
  log(`${v.name} (${v.id})${v===outside?', held out':''}: at most ${all} calls, ${searches} for the searches and ${final} for the final scores. ${time} ${time===1?'day':'days'} at ${v.per_day} a day, ${v.left()} left today.`);
 }
 if(needed)log('An unusable answer is asked for once more, which comes on top. The final scores start after the last search.');
 const note=panel.status().held_out?.note;
 if(note)log('Held-out viewer: '+note);
 if(needed&&!o.live){
  log('Nothing was sent. Add --live to send these calls.');
  return false;
 }

 // The panel first: its searches need every member on the same day, and the single viewer can use up what is left of its own cap.
 for(const job of open().sort((a,b)=>Number(b.optimizer==='panel')-Number(a.optimizer==='panel'))){
  job.run=await search(job.scene,job.optimizer);
  if(job.run.status==='finished')job.edits=edits(job);
  log(`${job.scene.id}, ${job.optimizer}: ${job.run.trace.length} of ${most} proposals, ${job.run.calls} calls${job.edits?'':'. '+job.run.problem}`);
 }
 checkOriginals();
 const again='Run the same command again later: finished answers are kept.'+(retry?'':' --retry-failed asks once more for the unusable ones.');
 if(open().length){
  log(`${open().length} of ${jobs.length} searches are not finished. ${again}`);
  return false;
 }

 // Fixed order, so the same answers always give the same file.
 const files=new Map([...originals.values()].map(x=>[x.stimulus.render_sha,x.image])),pairs=[],choices=[];
 for(const e of jobs.flatMap(j=>j.edits)){
  const fields={source:originals.get(e.scene).stimulus,edit:e.stimulus,budget:e.budget,optimizer:e.optimizer,viewers:e.viewers},pair={id:stimulusId(/** @type {any} */(fields)),...fields};
  const wrong=problems('pair',pair);
  if(wrong.length)throw Error(`${e.scene}, ${e.optimizer}, budget ${e.budget}: ${wrong.join('; ')}`);
  pairs.push(pair);
  files.set(e.stimulus.render_sha,e.image);
  choices.push({pair:pair.id,scene:e.scene,optimizer:e.optimizer,budget:e.budget,step:e.pass.step,score:e.pass.score,change:e.pass.change,beat_original:e.pass.change>0});
 }
 const simulated=scorers.some(v=>v.id.startsWith('fake:')),mark=simulated?{simulated}:{};
 const json=value=>JSON.stringify(value,null,1)+'\n';
 const text=json({...mark,design:o.design,pairs,media:Object.fromEntries([...files.keys()].map(sha=>[sha,`media/${sha}.png`]))});
 if(existsSync(at('pairs.json'))&&readFileSync(at('pairs.json'),'utf8')!==text)throw other();
 mkdirSync(at('media'),{recursive:true});
 for(const [sha,image] of files)writeFileSync(at(`media/${sha}.png`),image);
 writeFileSync(at('pairs.json'),text);
 writeFileSync(at('runs.json'),json({...mark,design:o.design,goal,rule,held_out:outside.id,choices,runs:jobs.map(({scene,optimizer,run})=>({scene:scene.id,optimizer,run:onlyFindings(run)}))}));
 if(simulated)log('SIMULATED viewers. These edits are for testing only.');
 const flat=choices.filter(c=>!c.beat_original);
 log(`${pairs.length} edits written to ${out}. ${flat.length?`In ${flat.length} of them no proposal scored above the original, so the best of the rest was taken: ${flat.map(c=>`${c.scene} ${c.optimizer} ${c.budget}`).join(', ')}.`:'Every one scored above its original.'}`);

 const wanted=scoring(stimuliOf(pairs)),image=sha=>Buffer.from(files.get(sha));
 const predictions=[];
 for(const {stimulus,repeat} of wanted)predictions.push(await rulesViewer.ask({stimulus,image:image(stimulus.render_sha),question,repeat}));
 // A file of an earlier start, with fewer repeats, would hide an answer without a place. So it goes with the first one, also if this run is stopped.
 const strict=v=>({...v,async ask(call){
  const r=await v.ask(call);
  if(!r.place_visible)rmSync(at('predictions.json'),{force:true});
  return r;
 }});
 const done=await Promise.all(scorers.map(v=>score(strict(v),wanted,image,{retryFailed:retry,log})));
 const all=[...predictions,...done.flatMap(d=>d.results)],blind=blindScores(pairs,all);
 if(blind.length)log(`These pairs have no valid score:\n${blind.join('\n')}\nNo study can use them. Leave the scenes out with --scenes and name another folder with --out. All other answers are kept.`);
 if(done.some(d=>d.failed||d.missing)){
  done.forEach((d,i)=>log(`${scorers[i].name}: ${d.results.length} of ${wanted.length} final scores${d.stopped?'. Stopped: '+d.stopped:''}`));
  log('The final scores are not complete. '+again);
  return false;
 }
 if(blind.length){
  log('No predictions.json was written.');
  return false;
 }
 writeFileSync(at('predictions.json'),json(all));
 log(`Every edit and original has its scores.\nnode tools/study.mjs create --design pairs --pairs "${at('pairs.json')}"\nnode tools/study.mjs import-predictions "${at('predictions.json')}" --study <the id it prints>`);
 return true;
}
if(import.meta.main)try{if(!await main(process.argv.slice(2)))process.exitCode=1}catch(e){console.error(e.message);process.exitCode=1}
