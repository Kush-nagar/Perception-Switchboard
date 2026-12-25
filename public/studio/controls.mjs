// The Direction panel: which controls show, and how they reset.
import {$,all,fmt} from '../dom.mjs';
import {axes,neutral} from '../core/recipe.mjs';
import {hasSound,labelFor,permitted,state} from './state.mjs';
import {show} from './stage.mjs';
export function clearRun(){
 state.run=[];state.engineId='manual';$('log').textContent='Run a director to inspect scores and revisions. Manual edits replace the current run.';
 $('saveTrace').disabled=true;
}
export function reset(){
 state.grades=[{...neutral},{...neutral}];clearRun();show('A');sync();
}
export function sync(){
 for(const k of axes){
  $(k).value=state.grades[1][k];$(k+'Out').value=fmt(state.grades[1][k]);$(k).disabled=!permitted().includes(k)||state.active;
 }
 $('tracks').hidden=!hasSound();$('sliders').hidden=$('manual').hidden=$('pin').hidden=!permitted().length;
 $('goalBox').hidden=state.mode==='duel'||!permitted().length;
 $('versus').hidden=state.mode!=='duel'||!permitted().length;
 $('modes').hidden=!permitted().length;
 $('run').textContent=!permitted().length?'Compare audio cues':state.mode==='duel'?'✧  Run both directors':'✧  Run director';
 $('info').textContent=!permitted().length?'The two frames are identical. Only the soundtrack changes.':$('engine').value==='vision'?'Uses the local vision model. A run can take several minutes.':'Pixel-based search · '+(state.training?'ridge model fitted on '+state.records.length*2+' ratings':'rules baseline · learning starts at 8 ratings');
 $('engine').disabled=!permitted().length;
 $('briefBox').hidden=$('engine').disabled||$('engine').value!=='vision';
 for(const b of all('[data-view] span'))b.textContent=labelFor(b.parentElement.dataset.view==='A'?0:1);
}
