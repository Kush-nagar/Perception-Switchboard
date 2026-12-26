// Study 2: a scene next to one edit of it (docs/PLAN.md section 6). tools/pressure.mjs makes the edits, this file makes the study
// and says what a browser may see of a pair. Nothing here may tell a participant the budget, the optimizer or which side is the edit.
import {randomBytes} from 'node:crypto';
import {problems,schemas,sha256} from '../../contracts/index.mjs';
import {isStudyReady} from '../../library/ready.mjs';
import {home,manifest,shuffle} from './design.mjs';

const {budget:{enum:budgets},optimizer:{enum:optimizers}}=schemas['pair.schema.json'].properties;
export const question=schemas['pair-view.schema.json'].properties.question.const;
/** Pairs per person. */
export const perPerson=schemas['pair-study.schema.json'].properties.lists.items.minItems;
/** The plan's number of people. There are at least this many lists, so that hardly anyone shares an order. */
const people=24,leastScenes=8;
const compare=(a,b)=>a<b?-1:a>b?1:0;
/** Every source and edit once. @param {any[]} pairs @returns {any[]} */
export const stimuliOf=pairs=>[...new Map(pairs.flatMap(p=>[p.source,p.edit]).map(s=>[s.id,s])).values()];
/** What the left picture is. Settled by chance for each person and pair, and the same after a refresh. */
export const leftOf=(seed,code,pair)=>shuffle(['source','edit'],seed,`${code}:left:${pair}`)[0];
/** @returns {{id:string,question:string,left:string,right:string}} */
export function pairView(id){
 const path='/api/study/media/'+id;
 return {id,question,left:path+'/left',right:path+'/right'};
}
/** What the scores need besides being complete: those the edits were made for, and one viewer that no edit was made for. */
export function scoreErrors(pairs,predictions){
 const used=new Set(pairs.flatMap(p=>p.viewers)),have=new Set(predictions.map(p=>p.viewer));
 return [...[...used].filter(v=>!have.has(v)).sort().map(v=>'Missing predictions of '+v+', which edits were made for'),
  ...[...have].some(v=>!used.has(v))?[]:['Missing predictions of the held-out viewer: one that no edit was made for']];
}
/**
 * The lists, in the order people see them. They come in blocks of as many lists as there are scenes. List k shows scene (i+k) at position i,
 * so a scene comes back as rarely and as late as it can. Position i has one budget and optimizer in the whole block, so a block shows every
 * pair equally often, and a list shows each budget and optimizer together twice. Then each list is mixed in ways that keep all of this,
 * so that a budget is not always early or late.
 * @param {string[][]} table a row per scene, with a pair id for each budget and optimizer
 */
function arrange(table,seed){
 const n=table.length,cells=Array.from({length:perPerson},(_,i)=>i%9),lists=[];
 for(let block=0;lists.length<people;block++){
  const rows=shuffle(table,seed,`pairs:${block}:scenes`);
  let order;
  // A scene never comes back with the same optimizer: small and large budgets often end in nearly the same edit.
  for(let i=0;!order||order.some((c,a)=>order.some((d,b)=>b>a&&(b-a)%n===0&&c%3===d%3));i++)order=shuffle(cells,seed,`pairs:${block}:cells:${i}`);
  for(let k=0;k<n;k++){
   const mix=(items,what)=>shuffle(items,seed,`pairs:${block}:${k}:${what}`),turns=Array.from({length:n},(_,i)=>i),more=perPerson%n;
   // Scenes that come once more than the others stay in front, so every scene still returns after n pairs.
   const first=[...mix(turns.slice(0,more),'front'),...mix(turns.slice(more),'rest')];
   const visits=turns.map(turn=>mix(order.flatMap((cell,i)=>i%n===turn?[cell]:[]),'visits:'+turn));
   lists.push(order.map((_,i)=>rows[(first[i%n]+k)%n][visits[first[i%n]][Math.floor(i/n)]]));
  }
 }
 return lists;
}
/** How often one person sees the same scene, in words. @param {number} scenes */
export function repeatsText(scenes){
 const least=Math.floor(perPerson/scenes),more=perPerson%scenes,times=n=>n===0?'never':n===1?'once':n===2?'twice':n+' times';
 const text=more?`${more} of the ${scenes} scenes ${times(least+1)}, the other ${scenes-more} ${times(least)}`:`all ${scenes} scenes ${times(least)}`;
 return `Each person sees ${text}.`+(scenes<perPerson?` ${scenes-1} other pairs come before a scene returns, and its original is in the pair every time.`:'');
}
/**
 * @param {{pairs:any, load:(sha:string)=>Uint8Array, library?:string|URL, seed?:number, places?:number, simulated?:boolean}} options
 *  places: people per list. simulated: the edits are made up, which every export then says
 */
export function buildPairs({pairs,load,library=home,seed=7,places=2,simulated=false}){
 if(!Array.isArray(pairs)||!pairs.length)throw Error('The pairs file has no pairs');
 pairs.forEach((p,i)=>{const wrong=problems('pair',p);if(wrong.length)throw Error(`Pair ${i+1}: ${wrong.join('; ')}`)});
 const scenes=[...new Set(pairs.map(p=>p.source.scene))].sort(compare),items=manifest(library,'scenes');
 if(scenes.length<leastScenes)throw Error(`A pair study needs ${leastScenes} scenes or more. These pairs cover ${scenes.length}.`);
 const waiting=scenes.filter(x=>!isStudyReady(items.find(i=>i.id===x)));
 if(waiting.length)throw Error('Not ready for a study (incomplete, placeholder or not approved): '+waiting.join(', '));
 const old=scenes.filter(x=>pairs.some(p=>p.source.scene===x&&p.source.source_sha!==items.find(i=>i.id===x).sha256));
 if(old.length)throw Error('The library has a new picture since the edits were made: '+old.join(', ')+'. Make the edits again.');
 const mixed=scenes.filter(x=>new Set(pairs.filter(p=>p.source.scene===x).map(p=>p.source.id)).size>1);
 if(mixed.length)throw Error('Not all pairs of a scene have the same original: '+mixed.join(', '));
 // Leaving a pair out would show some budgets less often than others, and would hide the runs that found nothing.
 const wrong=[];
 const table=scenes.map(scene=>budgets.flatMap(budget=>optimizers.map(optimizer=>{
  const found=pairs.filter(p=>p.source.scene===scene&&p.budget===budget&&p.optimizer===optimizer);
  if(found.length!==1)wrong.push(`${scene}, ${optimizer}, budget ${budget}: ${found.length}`);
  return found[0]?.id;
 })));
 if(wrong.length)throw Error('Expected one pair for every scene, optimizer and budget. Found:\n'+wrong.join('\n'));
 const media=[...new Set(stimuliOf(pairs).map(s=>s.render_sha))].map(sha=>{
  const data=load(sha);
  if(sha256(data)!==sha)throw Error('A picture is not the one its pair names: '+sha);
  return {sha,type:'image/png',data};
 });
 return {
  study:{id:'s'+randomBytes(6).toString('hex'),status:'draft',pairs:pairs.map(p=>p.id).sort(compare),lists:arrange(table,seed),predictions_sha:null,seed,frozen_at:null},
  pairs,stimuli:stimuliOf(pairs),conditions:{},places,media,...simulated?{simulated:true}:{}
 };
}
