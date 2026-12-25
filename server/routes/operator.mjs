// Local operator only, without a login: whoever sits at this computer can also open the database file.
// A public server must leave this file out. The participant routes work without it. Creating studies and importing predictions stay in the command line tool.
import {csv} from '../study/engine.mjs';
/** @param {import('../http.mjs').Context} context @returns {import('../http.mjs').Handler} */
export default ({study})=>async({method,url,send})=>{
 if(method==='GET'&&url==='/api/operator/studies')return send(200,await study.list());
 const match=url.match(/^\/api\/operator\/studies\/([a-zA-Z0-9-]+)\/(freeze|close|export\.json|export\.csv)$/);
 if(!match)return;
 const [,id,action]=match;
 if(method==='POST'&&action==='freeze')return send(200,{viewers:await study.freeze(id)});
 if(method==='POST'&&action==='close'){
  await study.close(id);
  return send(200,{closed:true});
 }
 if(method==='GET'&&action==='export.json')return send(200,await study.export(id));
 if(method==='GET'&&action==='export.csv')return send(200,csv(await study.export(id)),'text/csv');
};
