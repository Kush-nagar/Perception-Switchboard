// Runs the directors and writes the notebook.
import {$,el,fmt,table,tell} from '../dom.mjs';
import {api} from '../storage.mjs';
import {axes} from '../core/recipe.mjs';
import {evaluate} from '../core/rules.mjs';
import {direct} from '../core/search.mjs';
import {audio,cues,hasSound,labelFor,permitted,state,tag,tracks} from './state.mjs';
import {show,visionFrame} from './stage.mjs';
import {sync} from './controls.mjs';
export function checkSound(){
 if(!hasSound())return true;
 if(!tracks.every(Boolean)){tell('Choose both audio files first.');return false}
 if(cues(0)===cues(1)){tell('Use different tracks for A and B.');return false}
 return true;
}
export function preview(i){
 const r=evaluate(state.small,state.grades[i],tag(i),state.training);
 return {goal:labelFor(i),best:r,trace:[]};
}
function notebook(){
 const box=$('log');box.replaceChildren();
 for(let i=0;i<2;i++){
  const {goal,best,trace}=state.run[i];
  el('h3',(i?'B':'A')+' · '+goal+'  /  predicted '+best.score+' out of 10',box);
  const rows=trace.length?trace:[best];
  table(box,['Pass','Rules baseline: light','Rules baseline: palette','Rules baseline: cues','Learned','Vision','Prediction','Vetoes'],
   rows.map(t=>[(t.step||'Base')+(best===t?' ✓':''),t.p.brightness,t.p.palette,t.p.cues,t.p.learned??'—',t.view?.score??'—',t.score,t.vetoed??0]));
  for(const t of trace){
   const d=el('details','',box);el('summary','Pass '+t.step+' · '+t.advice+' · '+t.clip+'% clipped',d);
   el('p',axes.map(k=>k+' '+fmt(t.g[k])).join('  /  ')+' · '+t.attempts+' proposals',d);
   if(t.draft)el('p','Vision director proposal · '+t.draft.reason,d);
   if(t.view)el('p','Blind visual critique · '+t.view.reason,d);
  }
 }
 el('p','All scores estimate invitingness. The rules baseline uses average color and track labels and does not see the scene. Only the blind test records human responses.',box);
 $('saveTrace').disabled=false;
}
export async function execute(){
 if(state.active||!state.raw||!checkSound())return;
 state.active=true;audio.pause();$('lab').inert=true;$('results').disabled=true;
 const ask=$('engine').value==='vision'&&permitted().length?(role,image,context)=>api('infer','POST',{role,image,context:role==='director'?{...context,brief:$('brief').value}:{} }):null;
 const plan=async (goal,i)=>direct({src:state.small,goal,allowed:permitted(),sound:tag(i),model:state.training,ask,frame:visionFrame,
  progress:n=>{$('info').textContent=goal+' · pass '+n+' of 3…'}});
 let error;
 try{
  const a=state.mode==='duel'&&permitted().length?await plan('Welcoming',0):{...preview(0),goal:axes.some(k=>state.grades[0][k])?'Fixed':'Source'};
  const b=permitted().length?await plan(state.mode==='duel'?'Eerie':$('goal').value,1):{...preview(1),goal:'Audio B'};
  state.run=[a,b];state.engineId=ask?$('engine').selectedOptions[0].text:'cue-search';
  if(ask)for(const side of state.run)if(side.trace.length)side.brief=$('brief').value;
  state.grades=[{...a.best.g},{...b.best.g}];show('split');notebook();
 }catch(e){error=e.message;tell(error)}
 finally{state.active=false;$('lab').inert=false;$('results').disabled=false;sync();if(error)$('info').textContent=error}
}
