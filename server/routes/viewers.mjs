// Lets the Studio ask the viewer panel for scores. Never returns the held-out viewer: everything here comes from the panel, which does not have it.
//
//   GET  /api/viewers         who may score, and why the others may not
//   POST /api/viewers/start   {scene,engine:'viewer'|'panel',viewer?,directors:1|2}  ->  {run,viewers,margin,budget,calls}
//   POST /api/viewers/score   {run,recipe}  ->  {score,calls,viewers}
//   POST /api/viewers/stop    {run}  ->  {calls}, the one under way included
//
// The browser names a scene of the library and a recipe; the picture is made here. An imported picture never leaves the browser.
// No request carries the goal. One run at a time, and a run may send at most 12 requests, repeated ones included.
import {openScene,viewerEngine} from '../director.mjs';
import {HttpError} from '../http.mjs';
import {legalRecipe} from '../../public/core/recipe.mjs';
export const mostCalls=12;
/** @param {import('../http.mjs').Context} context @returns {import('../http.mjs').Handler} */
export default ({panel})=>{
 /** @type {{id:string, engine:any, allowance:{left:number,used:number,why?:string}, queue:Promise<any>}|null} */
 let run=null;
 const end=()=>{if(run){run.allowance.left=0;run.allowance.why='this run was stopped'}run=null};
 return async({method,url,send,json})=>{
  if(method==='GET'&&url==='/api/viewers'){
   const {members,refused,ready}=panel.status();
   return send(200,{ready,calls:mostCalls,members:members.map(({name,id})=>({name,id})),
    // The made-up viewer is for dry runs of the tools.
    refused:refused.filter(v=>!v.id.startsWith('fake:')).map(({name,id,why})=>({name,id,why}))});
  }
  if(method!=='POST'||!/^\/api\/viewers\/(start|score|stop)$/.test(url))return;
  const body=await json();
  if(url.endsWith('start')){
   const {scene:id,engine:kind,viewer=null,directors}=body??{};
   if(typeof id!=='string'||!['viewer','panel'].includes(kind)||(kind==='viewer')!==(typeof viewer==='string')||![1,2].includes(directors))throw new HttpError(400,'Invalid request');
   let scene,engine;
   const allowance={left:mostCalls,used:0};
   try{scene=openScene(id)}catch(e){throw new HttpError(422,e.message)}
   try{engine=viewerEngine({panel,scene,only:viewer,allowance})}catch(e){throw new HttpError(409,e.message)}
   // The source is judged once and shared by both directors.
   const budget=Math.floor((mostCalls/engine.viewers.length-1)/directors);
   if(budget<1)throw new HttpError(409,'Too many viewers for '+mostCalls+' calls');
   end();
   run={id:crypto.randomUUID(),engine,allowance,queue:Promise.resolve()};
   return send(200,{run:run.id,viewers:engine.viewers,margin:engine.margin,budget,calls:mostCalls});
  }
  if(!run||body?.run!==run.id)throw new HttpError(409,'This run has ended');
  if(url.endsWith('stop')){const {allowance}=run;end();return send(200,{calls:allowance.used})}
  if(!legalRecipe(body.recipe))throw new HttpError(400,'Invalid recipe');
  // One question after the other, so that two directors take turns and the source is not asked twice.
  const mine=run,answer=mine.queue.then(()=>mine.engine.score({recipe:body.recipe}));
  mine.queue=answer.catch(()=>{});
  try{return send(200,await answer)}
  catch(e){return send(502,{error:e.message,calls:e.calls??0})}
 };
};
