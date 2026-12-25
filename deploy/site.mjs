// The public side of the hosted study: the participant pages and the participant routes, and nothing else.
// deploy/build.mjs packs this file with exactly the files it needs.
import {readJson,sender} from '../server/http.mjs';
import participant from '../server/routes/participant.mjs';
import {folder} from '../server/static.mjs';
import {createStudyEngine} from '../server/study/engine.mjs';

/** @param {import('../server/study/store.mjs').StudyStore} store the guest store @returns {(req:import('node:http').IncomingMessage,res:import('node:http').ServerResponse)=>Promise<void>} */
export function createSite(store){
 const routes=[folder(new URL('../public/study/',import.meta.url),'/study/'),participant(/** @type {any} */({study:createStudyEngine(store)}))];
 return async(req,res)=>{
  const send=sender(res);
  res.setHeader('X-Robots-Tag','noindex');
  res.setHeader('Referrer-Policy','no-referrer');
  try{
   const origin=req.headers.origin;
   if(origin&&origin!=='https://'+req.headers.host&&origin!=='http://'+req.headers.host)return void send(403,{error:'Not allowed'});
   // Some message apps add "?something" to a link.
   const call={method:req.method,url:req.url.split('?')[0],send,json:limit=>readJson(req,limit)};
   for(const route of routes)if(await route(call))return;
   send(404,{error:'Unknown route'});
  }catch(e){
   const status=e.status??(e instanceof SyntaxError?400:500);
   if(status===500)console.error(e.message);
   send(status,{error:e.status?e.message:'Could not process request'});
  }
 };
}
