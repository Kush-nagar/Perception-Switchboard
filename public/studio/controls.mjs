// The Direction panel: which controls show, which engines there are, and how they reset.
import {$,all,el,fmt} from '../dom.mjs';
import {api,offline} from '../storage.mjs';
import {axes,neutral,toRecipe} from '../core/recipe.mjs';
import {placeName} from '../core/guard.mjs';
import {hasSound,labelFor,permitted,sceneList,state} from './state.mjs';
import {show} from './stage.mjs';
let regionKnobs=[];
const aiOptions=[];
export function clearRun(){
 state.run=[];state.engineId='manual';state.calls='';state.saved=null;$('toStory').hidden=$('edited').hidden=true;
 $('log').textContent='Run a director to see each proposal, what judged it and what changed.';
 $('saveTrace').disabled=true;
}
export function reset(){
 state.recipes=[toRecipe(neutral),toRecipe(neutral)];clearRun();show('A');sync();
}
/** A manual edit of B ends the run, but its story stays to be read and saved. */
export function edit(recipe){
 state.recipes[1]=recipe;
 if(state.saved){state.run=[];state.engineId='manual';$('edited').hidden=false}else clearRun();
 show(state.view==='split'?'split':'B');sync();
}
const regionValue=(recipe,mask,axis)=>recipe.regions.find(r=>r.mask===mask)?.[axis]??0;
/** A region with nothing to do leaves the recipe. */
function withRegion(recipe,mask,axis,v){
 const next={mask,light:regionValue(recipe,mask,'light'),heat:regionValue(recipe,mask,'heat'),[axis]:v};
 return {...recipe,regions:[...recipe.regions.filter(r=>r.mask!==mask),next].filter(r=>r.light||r.heat).sort((a,b)=>a.mask<b.mask?-1:1)};
}
/** Exposure and temperature for each mask of the scene. Built once per scene, so that a slider keeps its focus. */
export function buildRegions(failed=false){
 const box=$('regions');box.replaceChildren();regionKnobs=[];
 const masks=Object.keys(state.masks);
 if(!masks.length)el('p',(failed?'The masks of this scene did not load':'This scene has no masks')+', so only the whole picture can be edited.',box).className='fine';
 for(const mask of masks){
  const set=el('fieldset','',box),name=placeName(mask);
  el('legend',name[0].toUpperCase()+name.slice(1),set);
  const row=el('div','',set);
  for(const [axis,label] of [['light','Exposure'],['heat','Temperature']]){
   const cell=el('label',label+' ',row),out=el('output','0',cell),input=el('input','',cell);
   Object.assign(input,{type:'range',min:-100,max:100,value:0,id:'region-'+mask+'-'+axis});
   input.setAttribute('aria-label',label+' of '+name);
   input.oninput=()=>edit(withRegion(state.recipes[1],mask,axis,+input.value));
   regionKnobs.push({mask,axis,input,out});
  }
 }
}
/** Fills the engine menu. The rules baseline is always there; AI viewers only when the server says who may judge. */
export async function initEngines(){
 if(offline)return;
 try{state.viewers=await api('viewers')}catch{state.viewers=null;return}
 const {members,refused,ready}=state.viewers;
 for(const m of members)aiOptions.push(new Option('One AI viewer · '+m.id,'viewer:'+m.name));
 if(ready)aiOptions.push(new Option('Panel of AI viewers','panel'));
 for(const o of aiOptions)$('engine').add(o);
 for(const v of refused)el('li',v.id+': '+v.why,$('refusedList'));
}
function engineNote(imported,ai){
 const v=state.viewers;
 if(offline)return 'AI viewers need the local server.';
 if(v===null)return 'Could not ask the server about AI viewers, so the rules baseline is used.';
 if(v&&!v.members.length)return 'No AI viewer has passed the blindness suite on this computer yet, so the rules baseline is used.';
 if(v&&imported)return 'AI viewers judge library scenes only: an imported picture never leaves your browser.';
 return ai&&hasSound()?'AI viewers judge the silent picture. They never hear the tracks.':'';
}
export function sync(){
 const recipe=state.recipes[1],may=permitted();
 for(const k of axes){
  $(k).value=recipe.global[k];$(k+'Out').value=fmt(recipe.global[k]);$(k).disabled=!may.includes(k)||state.active;
 }
 for(const {mask,axis,input,out} of regionKnobs){
  const v=regionValue(recipe,mask,axis);
  input.value=v;out.value=fmt(v);input.disabled=!may.includes(axis)||state.active;
 }
 $('tracks').hidden=!hasSound();
 $('sliders').hidden=$('manual').hidden=$('pin').hidden=$('regions').hidden=$('directorBox').hidden=$('modes').hidden=!may.length;
 $('goalBox').hidden=state.mode==='duel'||!may.length;
 $('versus').hidden=state.mode!=='duel'||!may.length;
 $('run').textContent=!may.length?'Compare audio cues':state.mode==='duel'?'✧  Run both directors':'✧  Run director';
 const imported=!!sceneList[state.scene].imported;
 for(const o of aiOptions)o.disabled=imported;
 if(imported)$('engine').value='rules';
 const ai=$('engine').value!=='rules',note=engineNote(imported,ai);
 $('engineNote').textContent=note;$('engineNote').hidden=!note;
 $('refused').hidden=!state.viewers||state.viewers.members.length>0||!state.viewers.refused.length;
 $('budgetBox').hidden=ai;$('callsNote').hidden=!ai;
 $('callsNote').textContent=state.calls||'At most '+(state.viewers?.calls??12)+' calls';
 $('info').textContent=!may.length?'The two frames are identical. Only the soundtrack changes.':ai?'AI viewers judge a picture of each proposal.':'The rules baseline judges average color only. It does not see the scene.';
 for(const b of all('[data-view] span'))b.textContent=labelFor(b.parentElement.dataset.view==='A'?0:1);
}
