// Entry point of the operator page: Studio and Results.
import {$,tell} from './dom.mjs';
import {load} from './storage.mjs';
import {refresh,state} from './studio/state.mjs';
import {initStudio} from './studio/index.mjs';
import {initEngines} from './studio/controls.mjs';
import {loadScene} from './studio/scenes.mjs';
import {initResults} from './results/sessions.mjs';
async function init(){
 initStudio();initResults();
 try{
  const {records,label}=await load();state.records=records;$('status').textContent=label;
 }catch{tell('Storage unavailable. Check browser settings or start the local server.')}
 await initEngines();refresh();await loadScene(state.scene);
}
init().catch(e=>tell(e.message));
