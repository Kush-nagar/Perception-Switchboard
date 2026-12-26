// Results of the practice sessions.
import {$,el,fmt,saveFile,saveJSON,table,tell} from '../dom.mjs';
import {remove} from '../storage.mjs';
import {benchmark,csvRows,pairKey,predictions,summarize} from '../core/ratings.mjs';
import {audio,refresh,sceneList,state} from '../studio/state.mjs';
import {clearRun,sync} from '../studio/controls.mjs';
import {who} from '../studio/story.mjs';
import {renderStory} from './story.mjs';
function showReport(open){
 audio.pause();$('lab').hidden=open;$('report').hidden=!open;
 $('studio').classList.toggle('on',!open);$('results').classList.toggle('on',open);
 if(!open)return;
 // Above the practice sessions of this computer.
 const root=$('stats');root.replaceChildren();renderStory(root);
 $('csv').disabled=$('json').disabled=!state.records.length;
 function box(title){const b=el('section','',root);b.className='box';el('h2',title,b);return b}
 if(!state.records.length){
  const b=box('No paired ratings yet');el('p','Run a director in Studio, then start a blind test. Predictions stay separate from viewer scores.',b);
  const go=el('button','Back to studio',b);go.onclick=()=>showReport(false);return;
 }
 const b=box('How did the audience split?');
 el('p','Each row groups identical scene, control and track pairs. Δ is B minus A. Sessions can include repeat viewers. MAE is the mean absolute gap between recorded predictions and ratings, separately for each judge.',b);
 const groups=new Map();
 for(const r of state.records){const k=pairKey(r);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)}
 const rows=[...groups.values()].map((group,i)=>{
  const s=summarize(group);return [i+1,sceneList[group[0].scene]?.title||group[0].scene.slice(0,8),group[0].condition,s.n,fmt(s.mean),s.down,s.same,s.up,s.mae.map(m=>m.mae+' ('+who(m.judge)+')').join(', ')];
 });
 table(b,['Pair','Scene','Change','Sessions','Mean Δ','A higher','Tie','B higher','MAE'],rows);
 const bench=benchmark(state.records),c=box('Unseen-scene evaluation');
 el('p','Train on other scenes, hold out an entire scene, then compute error in rating points. Lower is better. Only folds with at least eight training ratings count. The same person may appear in multiple folds.',c);
 if(bench.n)table(c,['Scored ratings','Train mean','Rules baseline, visual','Rules baseline, cues','Ridge'],[[bench.n,...bench.mae]]);
 else el('p','Collect four pairs on one scene and at least one on another to see the first eligible fold.',c);
 const d=box('Session log');
 el('p','Both predictions of a row come from the same judge. A dash means that this judge did not score that side.',d);
 table(d,['Date','Pair','Order','A','B','Δ','Predicted A / B','Judged by',''],state.records.slice().reverse().map(r=>{
  const [a,b]=r.arms,said=predictions(r),del=el('button','Delete');del.onclick=async()=>{
   if(!confirm('Delete just this pair of ratings?'))return;
   const next=state.records.filter(x=>x.id!==r.id);
   try{await remove(r.id,next);
    state.records=next;refresh();clearRun();sync();showReport(true)}catch(e){tell(e.message)}
  };
  return [new Date(r.time).toLocaleString(),[...groups.values()].findIndex(g=>g.includes(r))+1,r.order,a.y,b.y,fmt(b.y-a.y),said.map(p=>p?.score??'–').join(' / '),who(said.find(Boolean).judge),del];
 }));
}
function exportCsv(){
 const cell=x=>'"'+(typeof x==='string'?x.replace(/^[=+@-]/,"'$&").replaceAll('"','""'):x)+'"';
 saveFile('ratings.csv',csvRows(state.records).map(row=>row.map(cell).join(',')).join('\r\n'),'text/csv');
}
export function initResults(){
 $('results').onclick=()=>showReport(true);$('studio').onclick=()=>showReport(false);
 $('csv').onclick=exportCsv;$('json').onclick=()=>saveJSON('sessions',{schema:1,records:state.records});
}
