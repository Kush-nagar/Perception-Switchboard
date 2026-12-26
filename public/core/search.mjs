// The Director: one bounded search with a goal, a budget of proposals and an engine that scores them.
// Optimist and Pessimist are this same code with two goals. Runs in the browser and in Node, without any model of its own.
//
//   const run=await direct({src,width,masks,goal:'Welcoming',budget:8,engine:rulesEngine()});
//   run.best.recipe, run.reached, run.trace
//
// An engine is {kind:'rules'|'viewer'|'panel', viewers:[ids], margin, score({recipe,pixels,signal})}. score answers
//   {score, calls, viewers:[{viewer,mean,reason,place_visible}]}   or throws, with `calls` on the error if some were spent.
// A score does not count when a viewer answers place_visible false: such an edit is refused, and such an original ends the run.
// It is never told the goal.
import {clamp,round} from './math.mjs';
import {axes,neutral,toRecipe} from './recipe.mjs';
import {createGuard,names,placeName} from './guard.mjs';
import {render} from './render.mjs';
import {averages,rate} from './rules.mjs';

/** sense: which way the invitingness score should move. start: the hand-written look of the first proposal. It is never part of a score. */
export const goals={
  Welcoming:{sense:1,wish:'more inviting',start:{light:35,heat:55,color:12,contrast:-15}},
  Eerie:{sense:-1,wish:'less inviting',start:{light:-42,heat:-64,color:-38,contrast:32}}
};
/** The rules baseline as an engine. sound: 1 or -1 for the label a person gave the track, 0 for silence. It gets no human ratings. */
export const rulesEngine=({sound=0}={})=>({
  kind:'rules',viewers:['rules:baseline'],margin:.5,
  score({pixels}){
    const r=rate(pixels,sound,null);
    return {score:r.score,calls:0,viewers:[{viewer:'rules:baseline',mean:r.score,reason:'Average of all pixels: '+averages(r.x)+'.',place_visible:null}]};
  }
});

// Words in a viewer's reason that name something the Director can change. -1: the picture has little of it, 1: it has much.
// ponytail: a word list, not language understanding. A clause with a negation is skipped. Unknown words mean "no hint".
const hints=/** @type {[string,number,RegExp][]} */([
  ['light',-1,/\b(dark\w*|dim\w*|shadow\w*|gloom\w*|unlit|murky)\b/],['light',1,/\b(bright\w*|glow\w*|sunny|sunlit|well-lit|illuminat\w*)\b/],
  ['heat',-1,/\b(cold\w*|cool\w*|chilly|icy|blue|bluish|bleak)\b/],['heat',1,/\b(warm\w*|golden|orange|amber|co[sz]y)\b/],
  ['color',-1,/\b(gr[ae]y\w*|dull|washed|pale|faded|drab|muted)\b/],['color',1,/\b(colou?rful|vivid|vibrant|saturated)\b/],
  ['contrast',-1,/\b(flat|hazy|soft\w*)\b/],['contrast',1,/\b(harsh\w*|stark\w*)\b/]
]);
const spots={
  lights:/\b(lamps?|windows?|neon|signs?|lanterns?|headlights?|lights|streetlights?)\b/g,
  far:/\b(sky|sea|ocean|water|horizon|distance|distant|background|street|clouds?)\b/g,
  near:/\b(foreground|pavement|sidewalk|ground|path|grass|sand|front)\b/g
};
/** What a reason names: [{axis, level, word, mask}]. mask is null when it names no part of the picture. @param {string} reason */
export function readReason(reason){
  return String(reason).toLowerCase().split(/[,.;:]|\b(?:and|but|while|although|with)\b/).filter(c=>!/\b(not|no|never|without|lacks?|hardly|isn't|less)\b/.test(c))
    .flatMap(c=>hints.flatMap(([axis,level,word])=>{
      const hit=c.match(word);
      // "Warm windows above the dark pavement": each word belongs to the place nearest to it.
      const far=place=>Math.max(place.index-hit.index-hit[0].length,hit.index-place.index-place[0].length);
      const near=hit&&Object.entries(spots).flatMap(([mask,spot])=>[...c.matchAll(spot)].map(place=>({mask,gap:far(place)}))).sort((a,b)=>a.gap-b.gap)[0];
      return hit?[{axis,level,word:hit[0],mask:near?.mask??null}]:[];
    }));
}

/**
 * Why the ratings of a picture do not count: one line for each viewer that can't see a place in it. Empty: all count.
 * null is not a "no": the rules baseline can't tell. @param {{viewer:string, place_visible:boolean|null}[]} viewers @returns {string[]}
 */
export const noPlace=viewers=>viewers.filter(v=>v.place_visible===false).map(v=>`the viewer${viewers.length>1?' '+v.viewer:''} can't see a place`);

/** Numbers from 0 to 1 that depend on the seed only (mulberry32). */
function dice(seed){
  return ()=>{
    seed=seed+0x6d2b79f5|0;
    let t=Math.imul(seed^seed>>>15,1|seed);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
const signed=x=>x>0?'+'+x:String(x);

/**
 * Makes exactly `budget` proposals, one per pass, unless it is cancelled or a viewer fails. The finished passes are kept in both cases.
 * The goal is a comparison: more, or less, inviting than the source by at least the margin of the engine.
 * feedback false: the same number of proposals, but all of them are fixed before the first score. The best one is still picked by score.
 * @param {{src:Uint8ClampedArray, width?:number, masks?:Record<string,Uint8Array|Uint8ClampedArray>, goal:string, allowed?:string[], budget?:number, engine?:any,
 *  feedback?:boolean, seed?:number, signal?:AbortSignal, progress?:(now:{run:any,pending:any})=>any, now?:()=>number}} options
 *  src, width and masks are the small preview: it feeds the Guard and the rules engine.
 */
export async function direct({src,width=256,masks={},goal,allowed=axes,budget=8,engine=rulesEngine(),feedback=true,seed=7,signal,progress=()=>{},now=()=>performance.now()}){
  if(!Object.hasOwn(goals,goal))throw Error('Unknown goal');
  // One unlocked control has 200 values besides 0, and no proposal is made twice.
  if(!Number.isInteger(budget)||budget<1||budget>200)throw Error('budget must be a whole number from 1 to 200');
  if(!allowed.length||!allowed.every(k=>axes.includes(k)))throw Error('Nothing the Director may change');
  const {sense,wish,start}=goals[goal],guard=createGuard({src,width,masks,allowed});
  /** Which way a control should go for this goal, until the scores say otherwise. */
  const wanted=k=>k==='contrast'?-sense:sense;
  // Parts of the scene first, light sources before all: a local change says more than turning up the whole picture. A recipe holds three regions.
  const knobs=[...Object.keys(masks).sort((a,b)=>Number(b==='lights')-Number(a==='lights')).slice(0,3).flatMap(mask=>['light','heat'].map(axis=>({mask,axis}))),...axes.map(axis=>({mask:null,axis}))]
    .filter(k=>allowed.includes(k.axis)).map(k=>({...k,dir:wanted(k.axis),open:true}));
  const knob=(axis,mask)=>knobs.find(k=>k.axis===axis&&k.mask===mask)??knobs.find(k=>k.axis===axis&&!k.mask);
  const value=(r,k)=>k.mask?r.regions.find(x=>x.mask===k.mask)?.[k.axis]??0:r.global[k.axis];
  function set(r,k,v){
    v=clamp(Math.round(v),-100,100);
    if(!k.mask)return {...r,global:{...r.global,[k.axis]:v}};
    const old=r.regions.find(x=>x.mask===k.mask)??{mask:k.mask,light:0,heat:0},next={...old,[k.axis]:v};
    return {...r,regions:[...r.regions.filter(x=>x.mask!==k.mask),next].filter(x=>x.light||x.heat).sort((a,b)=>a.mask<b.mask?-1:1)};
  }
  const between=(a,b)=>knobs.reduce((r,k)=>set(r,k,(value(a,k)+value(b,k))/2),a);
  const changes=(a,b)=>knobs.filter(k=>value(a,k)!==value(b,k)).map(k=>({mask:k.mask,axis:k.axis,from:value(a,k),to:value(b,k)}));
  const called=k=>names[k.axis]+(k.mask?' of '+placeName(k.mask):' of the whole picture');

  const plain=toRecipe(neutral),look=toRecipe(/** @type {any} */(Object.fromEntries(axes.map(k=>[k,allowed.includes(k)?start[k]:0]))));
  const run={goal,wish,engine:{kind:engine.kind,viewers:engine.viewers,margin:engine.margin},feedback,budget,status:'running',problem:null,source:null,best:null,reached:false,trace:[],calls:0,ms:0};
  const began=now(),key=r=>JSON.stringify(r),used=new Set([key(plain)]),random=dice(seed);
  let base=null,last=null,step=24;

  /** A random recipe near another one that was not proposed yet. The range grows with every miss, so a run with one control finds the values that are left. */
  function vary(from,range){
    for(;;range++){
      const recipe=knobs.reduce((r,k)=>set(r,k,value(from,k)+(random()*2-1)*range),from);
      if(!used.has(key(recipe)))return recipe;
    }
  }
  /** @returns {{recipe:any, because:string, move?:any, retreat?:boolean}} */
  function propose(){
    if(!run.trace.length)return {recipe:look,because:'The first proposal is a hand-written starting look. No edit has been judged yet.'};
    if(!feedback){
      return {recipe:vary(look,40),because:'Feedback is off. This variation was fixed before any score came in.'};
    }
    const {move}=last,lead=[];
    if(last.veto){
      const recipe=between(base.recipe,last.recipe);
      if(!last.retreat&&!used.has(key(recipe)))return {recipe,move,retreat:true,because:'The last proposal was refused, so this one goes only half as far.'};
      if(move)move.open=false;
      lead.push(last.retreat?'Half of it was refused too, so that change is dropped.':'The last proposal was refused and is dropped.');
    }else if(last!==base){
      if(move)move.open=false;
      lead.push(`${last.score===base.score?'The last change moved nothing':'The last change went the wrong way'}, so it is undone.`);
    }
    // The Guard just refused more of it, or it hardly matters: another control gets its turn.
    if(last===base&&move&&(last.retreat||last.gain<.1))move.open=false;
    const push=(k,why)=>{
      const from=value(base.recipe,k),recipe=set(base.recipe,k,from+k.dir*step);
      if(used.has(key(recipe))){k.open=false;return null}
      return {recipe,move:k,because:[...lead,why(from,value(recipe,k))].join(' ')};
    };
    for(let turned=false;;turned=true){
      // First what stands in the way of the goal, then what already helps it. "It is warm" alone is no reason to go warmer, "warm lamps" are.
      const said=base.viewers.flatMap(v=>readReason(v.reason).map(h=>({...h,viewer:v.viewer})));
      for(const against of [true,false])for(const h of said)if((h.level!==wanted(h.axis))===against&&(against||h.mask)){
        const k=knob(h.axis,h.mask);
        if(!k?.open||k.dir!==wanted(k.axis))continue;
        const next=push(k,(a,b)=>`${h.viewer==='rules:baseline'?'The rules baseline':h.viewer} called ${h.mask&&k.mask?placeName(k.mask):'it'} "${h.word}", which ${against?'works against':'helps'} the goal: ${called(k)} goes from ${signed(a)} to ${signed(b)}.`);
        if(next)return next;
      }
      if(!turned&&last===base&&last.move?.open){
        const next=push(last.move,(a,b)=>`The last change helped by ${last.gain} points, so it goes on: ${called(last.move)} from ${signed(a)} to ${signed(b)}.`);
        if(next)return next;
      }
      for(const k of knobs)if(k.open){
        const next=push(k,(a,b)=>`This step does not come from a reason, ${called(k)} is simply next in line: from ${signed(a)} to ${signed(b)}.`);
        if(next)return next;
      }
      // Every control had its turn at this step size: finer steps, and the other way round.
      if(step>3){step/=2;lead.push('Every control was tried, so the steps get smaller and turn around.');for(const k of knobs){k.dir=-k.dir;k.open=true}}
      else{
        return {recipe:vary(base.recipe,10),because:'No single step is left to try. A small random variation of the best edit.'};
      }
    }
  }
  /** @returns {Promise<any>} null when the run has to stop. With veto, and without a score, when a viewer can't see a place */
  async function judge(recipe,pixels){
    try{
      const r=await engine.score({recipe,pixels,signal});
      run.calls+=r.calls;
      const veto=noPlace(r.viewers);
      return veto.length?{...r,score:null,veto}:r;
    }catch(e){
      run.calls+=e.calls??0;
      if(signal?.aborted)run.status='cancelled';
      else{run.status='incomplete';run.problem=e.message}
      return null;
    }
  }
  const stopped=()=>signal?.aborted?(run.status='cancelled',true):false;

  await progress({run,pending:plain});
  if(!stopped()){
    const at=now(),r=await judge(plain,src);
    if(r)base=run.source={recipe:plain,...r,ms:Math.round(now()-at)};
    // Nothing to compare an edit with.
    if(r?.veto){run.status='incomplete';run.problem='The original has no valid score: '+r.veto.join(', ')+'.'}
  }
  while(run.status==='running'&&run.trace.length<budget&&!stopped()){
    const at=now(),{recipe,because,move=null,retreat=false}=propose();
    used.add(key(recipe));
    await progress({run,pending:recipe});
    if(stopped())break;
    const pixels=render(src,recipe,masks);
    let veto=guard(recipe,pixels),r=null;
    if(!veto.length){
      r=await judge(recipe,pixels);
      if(!r)break;
      veto=r.veto??[];
    }
    const from=feedback?base:run.source,pass={step:run.trace.length+1,recipe,because,changed:changes(from.recipe,recipe),from:from===run.source?0:from.step,
      veto:veto.length?veto:null,score:veto.length?null:r.score,change:veto.length?null:round(r.score-run.source.score),gain:veto.length?null:round((r.score-base.score)*sense),
      viewers:r?.viewers??[],calls:r?.calls??0,ms:Math.round(now()-at)};
    run.trace.push(pass);
    last={...pass,move,retreat};
    if(!pass.veto&&pass.gain>0){base=last;run.best=pass}
    await progress({run,pending:null});
  }
  if(run.status==='running')run.status='finished';
  run.reached=!!run.best&&run.best.change*sense>=engine.margin;
  run.ms=Math.round(now()-began);
  return run;
}
