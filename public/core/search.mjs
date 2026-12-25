// The Director: a bounded search. Goals by comparison, budget and engines: task T10.
import {avg,clamp,round} from './math.mjs';
import {axes,neutral} from './recipe.mjs';
import {clipLimit} from './guard.mjs';
import {evaluate} from './rules.mjs';
export const goals={Welcoming:[8.6,1],Eerie:[2,-1],Nostalgic:[6.8,.75],Lonely:[3.3,-.65],Energetic:[6.6,.3]};
const looks={Welcoming:[35,55,12,-15],Eerie:[-42,-64,-38,32],Nostalgic:[12,55,-27,-32],Lonely:[-24,-43,-50,5],Energetic:[26,21,62,18]};
const within=(g,allowed)=>Object.fromEntries(axes.map(k=>[k,allowed.includes(k)?clamp(Math.round(g[k]),-100,100):0]));
// Bounded search: a director proposes, the rules baseline scores each proposal, a guard vetoes lost detail.
// An optional vision agent sees only the candidate image. Its critique feeds the next proposal.
/** @param {{src:Uint8ClampedArray, goal:string, allowed?:string[], sound?:number, model?:number[]|null, ask?:any, frame?:any, progress?:(pass:number)=>void}} options */
export async function direct({src,goal,allowed=axes,sound=0,model=null,ask=null,frame=null,progress=()=>{}}){
  if(!Object.hasOwn(goals,goal))throw Error('Unknown goal');
  const [target]=goals[goal], trace=[];
  const maxClip=clipLimit(src);
  const style=within(Object.fromEntries(axes.map((k,i)=>[k,looks[goal][i]])),allowed);
  let best=null,last=null;
  for(let step=0;step<3;step++){
    progress(step+1);
    const center=best?.g||style, candidates=[center];
    const change=step===0?24:step===1?14:7;
    for(const k of allowed)for(const sign of [-1,1])candidates.push(within({...center,[k]:center[k]+sign*change},allowed));
    const delta=target-(best?.score??5.5);
    candidates.push(within({...center,light:center.light+delta*8,heat:center.heat+delta*6},allowed));
    if(!step)candidates.push(neutral,within(Object.fromEntries(axes.map(k=>[k,style[k]/2])),allowed));
    let draft=null;
    if(ask){
      draft=await ask('director',frame(center),{goal,allowed,center,feedback:last});
      candidates.push(within(draft.g,allowed));
    }
    const ranked=candidates.map(g=>{
      const r=evaluate(src,g,sound,model);
      const fidelity=avg(axes.map(k=>Math.abs(g[k]-style[k])))/100;
      return {...r,loss:Math.abs(target-r.score)+1.4*fidelity+.03*r.clip};
    }).filter(r=>r.clip<=maxClip).sort((a,b)=>a.loss-b.loss);
    const choice=ranked[0];
    if(!choice)break;
    const view=ask?await ask('viewer',frame(choice.g),{}):null;
    const score=view?round((choice.score+view.score)/2):choice.score;
    const loss=round(choice.loss-Math.abs(target-choice.score)+Math.abs(target-score));
    const advice=score<target-.25?'Raise perceived warmth or exposure':score>target+.25?'Reduce perceived warmth or exposure':'Close to target. Preserve detail';
    last={...choice,loss,score,step:step+1,advice,view,draft,vetoed:candidates.length-ranked.length,attempts:candidates.length};
    trace.push(last);
    if(!best||best.loss>loss)best=last;
    if(Math.abs(score-target)<.15)break;
  }
  return {goal,target,best,trace};
}
