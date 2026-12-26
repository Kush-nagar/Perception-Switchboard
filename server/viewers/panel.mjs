// The viewer panel: only viewers whose own scorecard shows that they look at the scene.
//
//   const panel=createPanel(loadViewers());
//   panel.status()                                  // who is in, who is not and why
//   await panel.ask({stimulus,image,audio,question:'inviting'},{repeats:1})
import {spread} from '../../contracts/index.mjs';
import {noPlace} from '../../public/core/search.mjs';
import {ViewerError} from './index.mjs';
import {promptVersion} from './prompt.mjs';
import {beyondNoise,readCards,sameReasoning,suiteVersion} from './probes/index.mjs';

/** The viewer that checks the Director from outside. Its name in config.json. */
export const heldOutViewer='openrouter';

/** Who made the model behind an id. Two viewers from one maker do not count as two opinions. */
export function maker(id){
 const model=id.slice(id.indexOf(':')+1).toLowerCase();
 return /nvidia|nemotron/.test(model)?'nvidia':/gemini|gemma/.test(model)?'google':/qwen/.test(model)?'qwen':/llama/.test(model)?'meta':/mistral|pixtral/.test(model)?'mistral':model;
}
const average=lists=>lists[0].map((_,i)=>lists.reduce((s,l)=>s+l[i],0)/lists.length);
const round=x=>Math.round(x*100)/100;
/** What the Results page may know of a scorecard: did it pass, and the two picture probes. @param {any} card */
export function pictureScores(card){
 const of=id=>{const p=card.probes.find(p=>p.id===id);return p?{status:p.status,ratings:p.ratings}:null};
 return {started:card.started,status:card.status,simulated:card.simulated,blank:of('blank'),photo:of('photo')};
}
/** How many rating points the average person must move to turn one distribution into the other. Also sees a difference that equal means hide. */
export function distance(a,b){
 let gap=0,sum=0;
 for(let i=0;i<9;i++){gap+=(a[i]-b[i])/100;sum+=Math.abs(gap)}
 return round(sum);
}

/**
 * The held-out viewer is also taken out of `viewers` itself: the server hands that same record to its routes, which serve the Director.
 * So is every other viewer of its maker ("omni"). It is no member either: an edit made for one of them could fool the other in the same way, and the
 * held-out viewer would no longer check from outside. scores() still has it, because it is compared with people like the others.
 * Tools that need the held-out viewer load it on their own.
 * @param {Record<string,any>} viewers
 * @param {{heldOut?:string|null, cards?:()=>any[]}} [options] cards are read again every time, so a new scorecard counts at once
 */
export function createPanel(viewers,{heldOut=heldOutViewer,cards=()=>readCards()}={}){
 if(heldOut!==null&&!Object.hasOwn(viewers,heldOut))throw Error('The held-out viewer '+heldOut+' is not in config.json');
 const out=heldOut===null?null:viewers[heldOut].id;
 // By id: a second entry for the same model would be a way around.
 const candidates=Object.values(viewers).filter(v=>v.id!==out),apart=candidates.filter(v=>out&&maker(v.id)===maker(out));
 for(const name of Object.keys(viewers))if(viewers[name].id===out||apart.includes(viewers[name]))delete viewers[name];

 /** The runs of one viewer. `current` are those with today's questions, `card` is the last finished one of them. */
 function runsOf(v,all){
  const mine=all.filter(c=>c.viewer===v.id),current=mine.filter(c=>c.prompt_version===promptVersion&&c.suite===suiteVersion&&c.hears===v.hears&&sameReasoning(c,v));
  return {mine,current,card:current.findLast(c=>c.status!=='open')};
 }
 function look(){
  const all=cards(),members=[],refused=[];
  for(const v of candidates.filter(v=>!apart.includes(v))){
   const {mine,current,card}=runsOf(v,all);
   // Every run stays visible, so nobody can repeat a probe until it passes and keep quiet about it.
   const entry={name:v.name,id:v.id,maker:maker(v.id),runs:mine.map(c=>({started:c.started,prompt_version:c.prompt_version,suite:c.suite,status:c.status}))};
   if(card?.status==='passed')members.push({...entry,noise_sd:card.noise_sd,viewer:v});
   else refused.push({...entry,why:card?'failed: '+card.probes.filter(p=>p.status==='fail').map(p=>p.id).join(', ')
    :current.length?'the blindness suite is not finished':mine.length?'no scorecard for prompt '+promptVersion+' and suite '+suiteVersion:'no scorecard'});
  }
  return {members,refused};
 }
 const makersOf=list=>new Set(list.map(m=>m.maker)).size;

 return {
  /** Its name only. */
  heldOut:out,
  /** The names of all others, those that only get scores included. */
  others:candidates.map(v=>v.id),
  status(){
   const {members,refused}=look();
   return {members:members.map(({viewer,...m})=>m),refused,ready:makersOf(members)>1,
    held_out:out&&{id:out,maker:maker(out),apart:apart.map(v=>v.name),
     note:apart.length?apart.map(v=>v.id).join(', ')+' is from the same maker, so it is in neither the Director nor the panel.':null}};
  },
  /**
   * For the Results page. Goes over the candidates only, so nothing of the held-out viewer is in it. card is null when the suite was not run with today's questions,
   * outdated says that there is an older run. apart: never in the Director or the panel. today: the real runs with today's questions, finished or not.
   */
  scores(){
   const all=cards();
   return candidates.map(v=>{const {mine,current,card}=runsOf(v,all),shown=card??current.at(-1);
    return {id:v.id,card:shown?pictureScores(shown):null,outdated:!shown&&mine.length>0,
     today:current.filter(c=>c.simulated===false).map(c=>({started:c.started,finished:Boolean(c.finished)})),...(apart.includes(v)?{apart:true}:{})};
   });
  },
  /**
   * Every viewer's own answers, then the combined distribution and how far they disagree.
   * combined is null, with the reason in `note`, when a member is missing, can't see a place in one of its answers, or all members come from one maker:
   * the average of a smaller panel would look like the real one.
   * @param {{stimulus:any, image:Buffer, audio?:Buffer|null, question?:string}} call
   * @param {{repeats?:number, only?:string|null, allowance?:import('./index.mjs').Allowance|null}} [options] more repeats lower each viewer's noise and cost that many calls.
   *  only: the name of one member; the others are not asked, and combined stays null. allowance: see viewers/index.mjs
   */
  async ask({stimulus,image,audio=null,question='inviting'},{repeats=1,only=null,allowance=null}={}){
   if(!Number.isInteger(repeats)||repeats<1)throw Error('repeats must be 1 or more');
   const members=look().members.filter(m=>only===null||m.name===only);
   if(!members.length&&only!==null)throw new ViewerError('setup',only+' has no passing scorecard. Run node tools/blindness.mjs');
   if(!members.length)throw new ViewerError('setup','no viewer has a passing scorecard. Run node tools/blindness.mjs');
   const viewers=await Promise.all(members.map(async m=>{
    const results=[];let problem=null;
    // One after the other, so the limits of a provider are kept in order.
    for(let repeat=0;repeat<repeats&&!problem;repeat++){
     try{results.push(await m.viewer.ask({stimulus,image,audio,question,repeat,allowance}))}
     catch(e){if(!e.kind)throw e;problem={kind:e.kind,message:e.message}}
    }
    const dist=results.length?average(results.map(r=>r.dist)):null;
    return {name:m.name,viewer:m.id,maker:m.maker,noise_sd:m.noise_sd,results,problem,place_visible:results.length?results.every(r=>r.place_visible):null,dist,...(dist?spread(dist):{mean:null,sd:null})};
   }));
   const missing=viewers.filter(v=>v.problem).map(v=>v.name);
   const lacking=[...missing.length?['no answer from '+missing.join(', ')]:[],...noPlace(viewers)];
   const note=lacking.length?lacking.join('; '):makersOf(members)<2?'all members come from one maker':null;
   if(note)return {stimulus:stimulus.id,question,viewers,combined:null,disagreement:null,note};
   const pairs=viewers.flatMap((a,i)=>viewers.slice(i+1).map(b=>{
    const points=round(Math.abs(a.mean-b.mean));
    return {between:[a.viewer,b.viewer],points,distance:distance(a.dist,b.dist),...beyondNoise(points,a.noise_sd,repeats,b.noise_sd,repeats)};
   }));
   // One vote per maker, however many of its models are in.
   const dist=average(Object.values(Object.groupBy(viewers,v=>v.maker)).map(own=>average(own.map(v=>v.dist))));
   return {stimulus:stimulus.id,question,viewers,combined:{dist,...spread(dist)},note,
    disagreement:{points:Math.max(...pairs.map(p=>p.points)),distance:Math.max(...pairs.map(p=>p.distance)),pairs}};
  }
 };
}
