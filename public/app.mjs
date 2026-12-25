// Entry point of the operator page: Studio and Results.
import {$,tell} from './dom.mjs';
import {load} from './storage.mjs';
import {refresh,state} from './studio/state.mjs';
import {initStudio} from './studio/index.mjs';
import {loadScene} from './studio/scenes.mjs';
import {initResults} from './results/sessions.mjs';
async function init(){
 initStudio();initResults();
 try{
  const {records,model,label}=await load();state.records=records;$('status').textContent=label;
  if(model)$('engine').add(new Option('Vision · '+model,'vision'));
 }catch{tell('Storage unavailable. Check browser settings or start the local server.')}
 refresh();await loadScene(state.scene);
}
init().catch(e=>tell(e.message));
