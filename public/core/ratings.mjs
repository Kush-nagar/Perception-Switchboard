// Statistics over the paired practice ratings of build 0.1, and the ridge model fitted on them.
import {avg,round} from './math.mjs';
import {axes} from './recipe.mjs';
import {rulesBaseline} from './rules.mjs';
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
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
      const p=rulesBaseline(x,m);
      errors.push([mean,(p.brightness+p.palette)/2,p.cues,p.learned].map(v=>Math.abs(v-y)));
    }
  }
  return {n:errors.length,mae:errors.length?errors[0].map((_,i)=>round(avg(errors.map(e=>e[i])))):[]};
}
const rules='rules:baseline',regions=a=>a.recipe?.regions??[];
/** Sessions with the same key showed the same two edits. Sessions saved before Director v2 have no recipe, so no regions. */
export const pairKey=r=>JSON.stringify([r.scene,r.condition,r.arms.map(a=>[a.g,regions(a),a.track])]);
/** Build 0.1 did not name the judge. Only sides that its local model ran have passes in their trace. */
const judgeOf=(r,a)=>(a.judged_by??[a.trace?.length&&r.engine!=='cue-search'?r.engine:rules]).join(', ');
/** The two predictions of a session, from one judge. When an AI viewer judged only one side, the other is null: a rules score does not compare with it. */
export function predictions(r){
  const judges=r.arms.map(a=>judgeOf(r,a)),same=judges[0]===judges[1];
  return r.arms.map((a,i)=>same||judges[i]!==rules?{score:a.score,judge:judges[i]}:null);
}
/** One row per rating. New columns go to the end. */
export function csvRows(records){
  return [['session','time','scene','condition','order','arm','goal','track_hash','cue_tag',...axes,'prediction','rating','judged_by','regions'],
    ...records.flatMap(r=>{
      const said=predictions(r);
      return r.arms.map((a,i)=>[r.id,r.time,r.scene,r.condition,r.order,i?'B':'A',a.goal,a.track,a.x[5],...axes.map(k=>a.g[k]),said[i]?.score??'',a.y,said[i]?.judge??'',JSON.stringify(regions(a))]);
    })];
}
/** mae: one entry per judge, never an average over several. */
export function summarize(records){
  const ds=records.map(r=>r.arms[1].y-r.arms[0].y);
  if(!ds.length)return null;
  const errors=Object.groupBy(records.flatMap(r=>predictions(r).flatMap((p,i)=>p?[{judge:p.judge,error:Math.abs(r.arms[i].y-p.score)}]:[])),e=>e.judge);
  return {n:ds.length,mean:round(avg(ds)),up:ds.filter(d=>d>0).length,down:ds.filter(d=>d<0).length,
    same:ds.filter(d=>d===0).length,mae:Object.entries(errors).map(([judge,list])=>({judge,mae:round(avg(list.map(e=>e.error)))}))};
}
