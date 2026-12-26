// The story of a run: per director a verdict and its passes, newest first. It is built up pass by pass,
// so that what a reader opened or closed stays that way. Reasons come from models: textContent only.
import {$,el,fmt} from '../dom.mjs';
import {toRecipe,neutral} from '../core/recipe.mjs';
import {render} from '../core/render.mjs';
import {names,placeName} from '../core/guard.mjs';
import {goals,noPlace} from '../core/search.mjs';
import {state} from './state.mjs';
import {drawPixels} from './stage.mjs';

const points=x=>x.toFixed(2).replace(/0$/,'');
const time=ms=>ms<1000?ms+' ms':(ms/1000).toFixed(1)+' s';
const calls=n=>n+(n===1?' call':' calls');
export const who=id=>id==='rules:baseline'?'rules baseline':id;
const judge=({kind,viewers})=>kind==='rules'?'rules baseline, does not see the scene':(kind==='panel'?'panel of AI viewers: ':'one AI viewer: ')+viewers.join(', ');
const changeText=({mask,axis,from,to})=>names[axis][0].toUpperCase()+names[axis].slice(1)+' of '+(mask?placeName(mask):'the whole picture')+' '+fmt(from)+' → '+fmt(to);
function line(text,parent,kind=''){const p=el('p',text,parent);p.className=kind;return p}
function list(items,parent){const ul=el('ul','',parent);for(const item of items)el('li',item,ul)}

/** What a run achieved, compared with the source. */
function verdict(run){
 const running=run.status==='running';
 if(!run.source)return running?'Judging the original…':'The original was not judged, so there is no score.';
 if(run.source.veto)return 'No edit was made: '+run.source.veto.join(', ')+' in the original.';
 if(!run.trace.length)return running?'Working…':'No proposal was finished.';
 const {best}=run,{sense}=goals[run.goal],word=sense>0?'more inviting':'less inviting';
 const step=best&&points(run.source.score)+' → '+points(best.score);
 const said=!best?'No proposal beat the original.'
  :best.change*sense>=run.engine.margin?'Scored '+word+' than the original: '+step
  :`Scored a little ${word}, but within the margin of ${run.engine.margin}: ${step}`;
 return running?'So far: '+said:said;
}
function picture(recipe,label,parent){
 const c=el('canvas','',parent);c.width=256;c.height=144;
 c.setAttribute('role','img');c.setAttribute('aria-label',label);
 drawPixels(c,render(state.small,recipe,state.smallMasks));
}
function opinions(viewers,parent){
 for(const v of viewers)line(who(v.viewer)+' · '+points(v.mean)+(v.place_visible===false?', not counted':'')+' · “'+v.reason+'”',parent,'said');
}
/** The Guard refuses before any viewer is asked. */
const refusedBy=t=>noPlace(t.viewers).length?'Refused: no place visible':'Refused by the Guard';
function passView(run,t){
 const d=el('details','');d.open=true;
 const summary=el('summary','',d);
 // A click is also what Enter and Space send: from then on the reader decides.
 summary.onclick=()=>{d.dataset.touched='1'};
 picture(t.recipe,'Picture of proposal '+t.step,summary);
 const words=el('span','',summary),head=el('span','',words);
 el('small',t.step===1?'Starting look':t.changed.length===1?changeText(t.changed[0]):t.changed.length+' controls changed',words);
 line(t.because,d);
 line(t.changed.length?'Changed from '+(t.from?'pass '+t.from:'the original')+':':'Nothing changed from '+(t.from?'pass '+t.from:'the original')+'.',d,'fine');
 list(t.changed.map(changeText),d);
 if(t.veto){
  const box=el('div','',d);box.className='refused';
  el('b','✕ '+refusedBy(t),box);
  list(t.veto,box);
 }else line('Score '+points(t.score)+' · '+(t.change>0?'+':'')+points(t.change)+' against the original',d,'score');
 opinions(t.viewers,d);
 line(calls(t.calls)+' · '+time(t.ms),d,'fine');
 return {d,update(){
  const best=run.best===t;
  head.textContent='Pass '+t.step+' · '+(t.veto?refusedBy(t):points(t.score)+(best?' · best':''));
  d.className=best?'pass best':'pass';
 }};
}
/** @returns {(run:any)=>void} brings one column up to date */
function column(parent,title){
 const s=el('section','',parent);s.className='side';
 el('h3',title,s);
 const said=line('',s,'verdict'),meta=line('',s,'fine'),problem=line('',s,'problem'),passes=el('div','',s),source=el('div','',s),shown=[];
 return run=>{
  said.textContent=verdict(run);
  meta.textContent='Judged by: '+judge(run.engine)+' · '+calls(run.calls)+(run.status==='cancelled'&&run.engine.kind!=='rules'?' answered, not counting any still under way at Cancel':'')+(run.status==='running'?'':' · '+time(run.ms));
  const done=run.trace.length+' of '+run.budget+' proposals finished.';
  problem.textContent=run.status==='cancelled'?'Cancelled: '+done:run.status==='incomplete'?'Incomplete: '+done+' '+run.problem:'';
  problem.hidden=!problem.textContent;
  if(run.source&&!source.className){
   source.className='source';
   picture(toRecipe(neutral),'The original picture',source);
   el('b','The original · '+(run.source.veto?'✕ no valid score':points(run.source.score)),source);
   opinions(run.source.viewers,source);
  }
  while(shown.length<run.trace.length){
   const last=shown.at(-1);
   if(last&&!last.d.dataset.touched)last.d.open=false;
   shown.push(passView(run,run.trace[shown.length]));
   passes.prepend(shown.at(-1).d);
  }
  for(const p of shown)p.update();
 };
}
/** An empty story. sides: [index,goal] for each director. @returns one update function per side */
export function openStory(sides,feedback){
 const box=$('log');box.replaceChildren();
 if(!feedback)line('Feedback was off: every proposal was fixed before the first score. The best one was still picked by score.',box,'note');
 line('Newest pass first. The original is at the end.',box,'fine');
 const grid=el('div','',box),duel=sides.length>1;grid.className=duel?'stories duel':'stories';
 return sides.map(([i,goal])=>column(grid,duel?(i?'B · Pessimist · ':'A · Optimist · ')+goal:goal));
}
/** Sound only: the pictures are identical, so there is no director, only two track labels. */
export function cueStory(sides){
 const box=$('log');box.replaceChildren();
 sides.forEach((s,i)=>{
  el('h3',(i?'B':'A')+' · '+s.goal,box);
  line('Score '+points(s.score)+' from the rules baseline, does not see the scene. It goes by the label you gave the track.',box);
 });
}
