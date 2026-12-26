// Study 2: a scene next to one edit of it (docs/PLAN.md section 6). tools/pressure.mjs makes the edits, this file makes the study
// and says what a browser may see of a pair. Nothing here may tell a participant the budget, the optimizer or which side is the edit.
import {randomBytes} from 'node:crypto';
import {problems,schemas,sha256} from '../../contracts/index.mjs';
import {isStudyReady} from '../../library/ready.mjs';
import {home,manifest,shuffle} from './design.mjs';

const {budget:{enum:budgets},optimizer:{enum:optimizers}}=schemas['pair.schema.json'].properties;
/** The two designs of Study 2: which versions of a scene people see. B is the plan. A is optional: it asks about more versions, each less often, see docs/study-2-power/power.md. */
export const designs={A:{budgets,optimizers},B:{budgets:[2,32],optimizers:['rules','viewer']}};
/** The smallest design that has every version in these pairs. Whether it is complete is another question. @param {any[]} pairs @returns {'A'|'B'} */
export const designOf=pairs=>pairs.every(p=>designs.B.budgets.includes(p.budget)&&designs.B.optimizers.includes(p.optimizer))?'B':'A';
export const question=schemas['pair-view.schema.json'].properties.question.const;
/** Pairs per person. */
export const perPerson=schemas['pair-study.schema.json'].properties.lists.items.minItems;
/**
 * Places in a study: the plan's 60 usable people, and 12 more (one in six) because someone who finishes and is then left out keeps the place.
 * Who stops halfway frees theirs after an hour. There is at least one list per place, so nobody shares an order. With 12 scenes 72 is also
 * a whole number of double blocks (24 lists), so a full study shows every pair equally often.
 */
const people=72;
export const leastScenes=8;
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
/** One line for each pair with a picture in which a viewer can't see a place. Its rating does not count, so the pair has no score. */
export const blindScores=(pairs,predictions)=>{
 const no=predictions.filter(p=>!p.place_visible);
 return pairs.flatMap(p=>[...new Set(no.filter(x=>[p.source.id,p.edit.id].includes(x.stimulus)).map(x=>`${p.source.scene}, ${p.optimizer}, budget ${p.budget}: the viewer ${x.viewer} can't see a place in the ${x.stimulus===p.edit.id?'edit':'original'}`))]);
};
/** Shares its maker with the held-out viewer, so nothing uses it as the check from outside. */
const onlyScored=/nemotron.*omni/;
/** What the scores need besides being complete: those the edits were made for, one viewer that no edit was made for, and a place seen in every picture. */
export function scoreErrors(pairs,predictions){
 const used=new Set(pairs.flatMap(p=>p.viewers)),have=new Set(predictions.map(p=>p.viewer));
 return [...[...used].filter(v=>!have.has(v)).sort().map(v=>'Missing predictions of '+v+', which edits were made for'),
  ...[...have].some(v=>!used.has(v)&&!onlyScored.test(v))?[]:['Missing predictions of the held-out viewer: one that no edit was made for'],
  ...blindScores(pairs,predictions)];
}
/**
 * The lists, in the order people see them. They come in blocks of as many lists as there are scenes. List k shows scene (i+k) at position i,
 * so a scene comes back as rarely and as late as it can. Position i has one version (budget and optimizer) in the whole block, so a block shows
 * all pairs of a version equally often, and a list shows each version twice. Then each list is mixed in ways that keep all of this,
 * so that a budget is not always early or late.
 * Design B has 4 versions, and 18 is no multiple of 4: a list shows two of them 5 times and two 4 times. The next block has it the other way round,
 * and people get lists of the two in turns, so two blocks show every pair equally often.
 * @param {string[][]} table a row per scene, with a pair id for each version, budget by budget
 * @param {number} kinds how many optimizers a budget has
 */
function arrange(table,kinds,seed){
 const n=table.length,versions=table[0].length,lists=[];
 // Of two uneven versions one is of each optimizer and one of each budget: 0 and 3, or 1 and 2.
 const extra=versions===4?[[0,3],[1,2]]:[[]];
 for(let block=0;lists.length<people;){
  const pair=extra.map(more=>oneBlock(block++,more));
  for(let k=0;k<n;k++)lists.push(...pair.map(b=>b[k]));
 }
 return lists;
 function oneBlock(block,more){
  const cells=Array.from({length:perPerson},(_,i)=>i<perPerson-more.length?i%versions:more[i-perPerson+more.length]),lists=[];
  const rows=shuffle(table,seed,`pairs:${block}:scenes`);
  // A scene comes back with another optimizer while there is one: small and large budgets often end in nearly the same edit. The same pair never comes back.
  const fits=order=>Array.from({length:n},(_,turn)=>order.filter((_,i)=>i%n===turn))
   .every(own=>new Set(own).size===own.length&&new Set(own.map(c=>c%kinds)).size===Math.min(own.length,kinds));
  let order;
  for(let i=0;!order||!fits(order);i++)order=shuffle(cells,seed,`pairs:${block}:cells:${i}`);
  for(let k=0;k<n;k++){
   const mix=(items,what)=>shuffle(items,seed,`pairs:${block}:${k}:${what}`),turns=Array.from({length:n},(_,i)=>i),more=perPerson%n;
   // Scenes that come once more than the others stay in front, so every scene still returns after n pairs.
   const first=[...mix(turns.slice(0,more),'front'),...mix(turns.slice(more),'rest')];
   const visits=turns.map(turn=>mix(order.flatMap((cell,i)=>i%n===turn?[cell]:[]),'visits:'+turn));
   lists.push(order.map((_,i)=>rows[(first[i%n]+k)%n][visits[first[i%n]][Math.floor(i/n)]]));
  }
  return lists;
 }
}
/** How often one person sees the same scene, in words. @param {number} scenes @param {keyof typeof designs} [design] */
export function repeatsText(scenes,design='B'){
 const least=Math.floor(perPerson/scenes),more=perPerson%scenes,times=n=>n===0?'never':n===1?'once':n===2?'twice':n+' times';
 const text=more?`${more} of the ${scenes} scenes ${times(least+1)}, the other ${scenes-more} ${times(least)}`:`all ${scenes} scenes ${times(least)}`;
 // Every scene has one place per optimizer. What does not fit comes back with the same optimizer and another budget.
 const both=Math.max(0,perPerson-scenes*designs[design].optimizers.length);
 return `Each person sees ${text}.`+(scenes<perPerson?` ${scenes-1} other pairs come before a scene returns, and its original is in the pair every time.`:'')+
  (both?` ${both} times a person sees both budgets of the same scene and optimizer, because ${perPerson} pairs from ${scenes} scenes leave no other way.`:' Nobody sees two budgets of the same scene and optimizer.');
}
/**
 * @param {{pairs:any, load:(sha:string)=>Uint8Array, design?:string, library?:string|URL, seed?:number, places?:number, simulated?:boolean}} options
 *  design: A or B. Without it the versions in the pairs decide. places: people per list. simulated: the edits are made up, which every export then says
 */
export function buildPairs({pairs,load,design,library=home,seed=7,places=1,simulated=false}){
 if(!Array.isArray(pairs)||!pairs.length)throw Error('The pairs file has no pairs');
 pairs.forEach((p,i)=>{const wrong=problems('pair',p);if(wrong.length)throw Error(`Pair ${i+1}: ${wrong.join('; ')}`)});
 design??=designOf(pairs);
 if(!Object.hasOwn(designs,design))throw Error('Unknown design '+design+'. Known: '+Object.keys(designs).join(', '));
 const {budgets,optimizers}=designs[design],strange=pairs.filter(p=>!budgets.includes(p.budget)||!optimizers.includes(p.optimizer));
 if(strange.length)throw Error(`Design ${design} has no ${strange[0].optimizer} at budget ${strange[0].budget}`);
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
 if(wrong.length)throw Error(`Design ${design} needs one pair for every scene, optimizer and budget. Found:\n`+wrong.join('\n'));
 const media=[...new Set(stimuliOf(pairs).map(s=>s.render_sha))].map(sha=>{
  const data=load(sha);
  if(sha256(data)!==sha)throw Error('A picture is not the one its pair names: '+sha);
  return {sha,type:'image/png',data};
 });
 return {
  study:{id:'s'+randomBytes(6).toString('hex'),status:'draft',pairs:pairs.map(p=>p.id).sort(compare),lists:arrange(table,optimizers.length,seed),predictions_sha:null,seed,frozen_at:null},
  design,pairs,stimuli:stimuliOf(pairs),conditions:{},places,media,...simulated?{simulated:true}:{}
 };
}
