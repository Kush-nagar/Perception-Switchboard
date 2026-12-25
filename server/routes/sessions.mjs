// Practice sessions of build 0.1. They stay readable and never enter a study export.
import {isSessionId,validate} from '../study/sessions.mjs';
/** @param {import('../http.mjs').Context} context @returns {import('../http.mjs').Handler} */
export default ({model,sessions})=>async({method,url,send,json})=>{
 if(method==='GET'&&url==='/api/state')return send(200,{model,records:sessions.list()});
 if(method==='DELETE'&&url.startsWith('/api/sessions/')&&isSessionId(url.slice(14)))
  return send(200,{removed:sessions.remove(url.slice(14))});
 if(method!=='POST'||url!=='/api/sessions')return;
 const body=await json();
 if(!validate(body))return send(422,{error:'Invalid session or inconsistent condition'});
 const saved=sessions.save(body);
 if(saved==='conflict')return send(409,{error:'Session conflict'});
 return send(saved==='created'?201:200,{id:body.id});
};
