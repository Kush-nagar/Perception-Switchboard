// Runs the directors, shows each pass as it finishes, and stops them on Cancel.
import {$,all,tell} from '../dom.mjs';
import {api} from '../storage.mjs';
import {neutral,toRecipe} from '../core/recipe.mjs';
import {render} from '../core/render.mjs';
import {rate} from '../core/rules.mjs';
import {direct,rulesEngine} from '../core/search.mjs';
import {audio,condition,cues,hasSound,labelFor,permitted,state,tag,tracks} from './state.mjs';
import {display,show} from './stage.mjs';
import {clearRun,sync} from './controls.mjs';
import {cueStory,openStory} from './story.mjs';
let abort,viewerRun,stopped,held=[];
export function checkSound(){
 if(!hasSound())return true;
 if(!tracks.every(Boolean)){tell('Choose both audio files first.');return false}
 if(cues(0)===cues(1)){tell('Use different tracks for A and B.');return false}
 return true;
}
/** What the rules baseline makes of a side as it stands. Human ratings are no part of it. */
export function preview(i){
 const r=rate(render(state.small,state.recipes[i],state.smallMasks),tag(i),null);
 return {goal:labelFor(i),recipe:state.recipes[i],score:r.score,x:r.x,critics:r.p};
}
/** While a run is going, only Cancel works. Afterwards exactly what was enabled before is enabled again. */
function lock(on){
 if(on)held=all('#lab button,#lab input,#lab select,header button').filter(n=>!n.disabled&&n.id!=='run');
 for(const n of held)n.disabled=on;
}
/** Lets the browser draw and handle a click before the next pass. A hidden tab draws no frames. */
const paint=()=>new Promise(ok=>document.hidden?setTimeout(ok):requestAnimationFrame(()=>setTimeout(ok)));
function cancel(){
 if(abort.signal.aborted)return;
 abort.abort();
 // The question under way was already sent, so only the server knows what the run really cost.
 if(viewerRun)stopped=api('viewers/stop','POST',{run:viewerRun},AbortSignal.timeout(3000)).catch(()=>null);
}
/** The finished run for Run JSON. A later edit by hand must not change it. */
function keep(){
 state.saved={scene:state.scene,condition:condition(),engineId:state.engineId,run:state.run,tracks:[cues(0),cues(1)]};
 $('saveTrace').disabled=$('toStory').hidden=false;$('edited').hidden=true;
}
/** The Run button: starts the directors, or cancels them while they run. */
export async function execute(){
 if(state.active)return cancel();
 if(!state.raw||!checkSound())return;
 audio.pause();
 if(!permitted().length){
  state.run=[{...preview(0),goal:'Source'},{...preview(1),goal:'Audio B'}];state.engineId='rules baseline';
  show('split');cueStory(state.run);sync();keep();return;
 }
 const duel=state.mode==='duel',sides=(duel?[0,1]:[1]).map(i=>[i,duel?['Welcoming','Eerie'][i]:$('goal').value]);
 const choice=$('engine').value,ai=choice!=='rules',feedback=$('feedback').checked,label=ai?$('engine').selectedOptions[0].text:'rules baseline';
 const {signal}=abort=new AbortController();
 state.active=true;lock(true);$('run').textContent='Cancel';
 let outcome,calls='';
 const problems=[];
 stopped=null;
 try{
  /** @type {(i:number)=>any} */
  let engine=i=>rulesEngine({sound:tag(i)}),budget=+$('budget').value;
  if(ai){
   $('info').textContent='Asking the server to start the viewers…';
   const [kind,viewer]=choice.split(':');
   const start=await api('viewers/start','POST',{scene:state.scene,engine:kind,viewer,directors:sides.length},signal);
   viewerRun=start.run;budget=start.budget;
   calls=budget+' proposals'+(duel?' each':'')+', at most '+start.calls+' calls';
   const viewers={kind,viewers:start.viewers,margin:start.margin,score:({recipe,signal})=>api('viewers/score','POST',{run:start.run,recipe},signal)};
   engine=()=>viewers;
  }
  clearRun();state.run=[null,null];state.engineId=label;
  $('callsNote').textContent=state.calls=calls;
  for(const [i] of sides)state.recipes[i]=toRecipe(neutral);
  state.view=duel?'split':'B';display();
  const update=openStory(sides,feedback);
  const runs=await Promise.all(sides.map(([i,goal],n)=>direct({src:state.small,masks:state.smallMasks,goal,allowed:permitted(),budget,feedback,engine:engine(i),signal,
   progress:({run,pending})=>{
    state.run[i]=run;
    if(run.trace.length)state.recipes[i]=run.trace.at(-1).recipe;
    display();update[n](run);
    if(pending)$('info').textContent=problems.map(p=>p+' · ').join('')+goal+' · '+(run.source?'proposal '+(run.trace.length+1)+' of '+run.budget:'judging the original')+' · '+(ai?'waiting for the viewers':'scoring');
    return paint();
   }}).then(run=>{
    update[n](run);
    // The other director may go on for minutes, so a failure is told now.
    if(run.status==='incomplete'){
     problems.push('Incomplete: '+(duel?goal+': ':'')+run.problem);
     tell(problems.join(' '));$('info').textContent=problems.join(' ');
    }
    return run;
   })));
  if(stopped){
   const spent=(await stopped)?.calls;
   state.calls=spent===undefined?'The server did not say how many calls were sent. At most 12.':spent+' of at most 12 calls were sent';
  }
  sides.forEach(([i],n)=>{state.run[i]=runs[n];state.recipes[i]=runs[n].best?.recipe??toRecipe(neutral);update[n](runs[n])});
  show('split');
  outcome=problems.length?problems.join(' '):runs.some(r=>r.status==='cancelled')?'Cancelled. The finished passes stay.':'Finished. The story is below.';
 }catch(e){
  outcome=signal.aborted?'Cancelled before the first proposal.':e.message;
  abort.abort();tell(outcome);
 }finally{
  state.active=false;viewerRun=null;lock(false);sync();display();
  if(state.run.length)keep();
  $('info').textContent=outcome;
 }
}
