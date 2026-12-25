// The same functions run in the browser, the API validator and node:test.
export const axes = ['light','heat','color','contrast'];
export const neutral = { light:0, heat:0, color:0, contrast:0 };
export const clamp = (x,lo,hi)=>Math.min(hi,Math.max(lo,x));
export const avg = a=>a.reduce((s,x)=>s+x,0)/a.length;
export const round = x=>Math.round(x*100)/100;
export const legal = g=>!!g && axes.every(k=>Number.isInteger(g[k]) && Math.abs(g[k])<=100)
  && Object.keys(g).length===4;

// Only pointwise changes are allowed. No pixel can be sampled from another location.
export function grade(src,g) {
  if (!legal(g)) throw new Error('Invalid grade');
  const dest = new Uint8ClampedArray(src);
  const exp = 2**(g.light/102), sat=1+g.color/100, contrast=1+g.contrast/180;
  const warm=g.heat*0.0037;
  for (let i=0;i<src.length;i+=4) {
    const y=src[i]*.2126+src[i+1]*.7152+src[i+2]*.0722;
    const base=(y*exp-96)*contrast+96, scale=sat*exp*contrast;
    dest[i]=(base+(src[i]-y)*scale)*(1+warm)+g.heat*.09;
    dest[i+1]=base+(src[i+1]-y)*scale;
    dest[i+2]=(base+(src[i+2]-y)*scale)*(1-warm)-g.heat*.09;
  }
  return dest;
}
export function inspect(src) {
  let sum=0,sq=0,w=0,s=0,clipped=0;
  for(let i=0;i<src.length;i+=4){
    const r=src[i],g=src[i+1],b=src[i+2],y=(.2126*r+.7152*g+.0722*b)/255;
    sum+=y; sq+=y*y; w+=(r-b)/255;
    s+=(Math.max(r,g,b)-Math.min(r,g,b))/255;
    if(y<.016||y>.984)clipped++;
  }
  const n=src.length/4;
  return {value:sum/n,warm:w/n,chroma:s/n,spread:Math.sqrt(Math.max(0,sq/n-(sum/n)**2)),clip:clipped/n};
}
export function features(f,sound){
  return [1, (f.value-.4)*3, f.warm*4, (f.chroma-.14)*4, (f.spread-.23)*5, sound, sound ? sound*f.warm*4 : 0];
}
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const bound=x=>round(clamp(x,1,10));
export function panel(x,model){
  // Explicit prior assumptions. The first two judges cannot observe the soundtrack.
  const brightness=bound(dot(x,[5.5,3,.85,.4,-.9,0,0]));
  const palette=bound(dot(x,[5.5,.85,3,.85,-.5,0,0]));
  const cues=bound(dot(x,[5.5,1.55,1.7,.35,-.65,1.9,.2]));
  const learned=model?bound(dot(x,model)):null;
  return {brightness,palette,cues,learned};
}
// Ridge about a neutral 5.5 intercept. Solve the tiny regularized system by pivoted elimination.
export function fit(rows,lambda=2){
  if(rows.length<8)return null;
  const n=7, a=Array.from({length:n},(_,i)=>Array.from({length:n+1},(_,j)=>Number(i===j)*lambda));
  for(const {x,y} of rows){
    for(let i=0;i<n;i++){
      for(let j=0;j<n;j++)a[i][j]+=x[i]*x[j];
      a[i][n]+=x[i]*(y-5.5);
    }
  }
  for(let k=0;k<n;k++){
    let p=k;
    for(let i=k+1;i<n;i++)if(Math.abs(a[i][k])>Math.abs(a[p][k]))p=i;
    [a[k],a[p]]=[a[p],a[k]];
    const d=a[k][k];a[k]=a[k].map(v=>v/d);
    for(let i=0;i<n;i++)if(i!==k){
      const q=a[i][k];a[i]=a[i].map((v,j)=>v-q*a[k][j]);
    }
  }
  return a.map((r,i)=>r[n]+(i===0?5.5:0));
}
export function examples(records){
  return records.flatMap(r=>r.arms.map(a=>({x:a.x,y:a.y,scene:r.scene,session:r.id})));
}
export function benchmark(records){
  const rows=examples(records), errors=[];
  for(const key of new Set(rows.map(r=>r.scene))){
    const train=rows.filter(r=>r.scene!==key), m=fit(train);
    if(!m)continue;
    const mean=avg(train.map(r=>r.y));
    for(const {x,y,scene} of rows)if(scene===key){
      const p=panel(x,m);
      errors.push([mean,(p.brightness+p.palette)/2,p.cues,p.learned].map(v=>Math.abs(v-y)));
    }
  }
  return {n:errors.length,mae:errors.length?errors[0].map((_,i)=>round(avg(errors.map(e=>e[i])))):[]};
}
export const goals={Welcoming:[8.6,1],Eerie:[2,-1],Nostalgic:[6.8,.75],Lonely:[3.3,-.65],Energetic:[6.6,.3]};
const looks={Welcoming:[35,55,12,-15],Eerie:[-42,-64,-38,32],Nostalgic:[12,55,-27,-32],Lonely:[-24,-43,-50,5],Energetic:[26,21,62,18]};
const recipe=(g,allowed)=>Object.fromEntries(axes.map(k=>[k,allowed.includes(k)?clamp(Math.round(g[k]),-100,100):0]));
export function evaluate(src,g,sound,model){
  const pixels=grade(src,g),f=inspect(pixels),x=features(f,sound),p=panel(x,model);
  const prior=avg([p.brightness,p.palette,p.cues]);
  return {g,x,p,clip:round(f.clip*100),score:round(p.learned===null?prior:.7*prior+.3*p.learned)};
}
// Bounded search: a director proposes, critics evaluate independent cues, a guard vetoes lost detail.
// An optional vision agent sees only the candidate image. Its critique feeds the next proposal.
/** @param {{src:Uint8ClampedArray, goal:string, allowed?:string[], sound?:number, model?:number[]|null, ask?:any, frame?:any, progress?:(pass:number)=>void}} options */
export async function direct({src,goal,allowed=axes,sound=0,model=null,ask=null,frame=null,progress=()=>{}}){
  if(!Object.hasOwn(goals,goal))throw Error('Unknown goal');
  const [target]=goals[goal], trace=[];
  const maxClip=inspect(src).clip*100+6;
  const style=recipe(Object.fromEntries(axes.map((k,i)=>[k,looks[goal][i]])),allowed);
  let best=null,last=null;
  for(let step=0;step<3;step++){
    progress(step+1);
    const center=best?.g||style, candidates=[center];
    const change=step===0?24:step===1?14:7;
    for(const k of allowed)for(const sign of [-1,1])candidates.push(recipe({...center,[k]:center[k]+sign*change},allowed));
    const delta=target-(best?.score??5.5);
    candidates.push(recipe({...center,light:center.light+delta*8,heat:center.heat+delta*6},allowed));
    if(!step)candidates.push(neutral,recipe(Object.fromEntries(axes.map(k=>[k,style[k]/2])),allowed));
    let draft=null;
    if(ask){
      draft=await ask('director',frame(center),{goal,allowed,center,feedback:last});
      candidates.push(recipe(draft.g,allowed));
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
export function summarize(records){
  const ds=records.map(r=>r.arms[1].y-r.arms[0].y);
  if(!ds.length)return null;
  return {n:ds.length,mean:round(avg(ds)),up:ds.filter(d=>d>0).length,down:ds.filter(d=>d<0).length,
    same:ds.filter(d=>d===0).length,mae:round(avg(records.flatMap(r=>r.arms.map(a=>Math.abs(a.y-a.score)))))};
}
