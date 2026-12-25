// The local operator server. It listens on 127.0.0.1 only.
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {readJson,sender} from './server/http.mjs';
import {createSessions} from './server/study/sessions.mjs';
import {openStudyStore} from './server/study/store.mjs';
import {createStudyEngine} from './server/study/engine.mjs';
import {loadViewers} from './server/viewers/index.mjs';
import {createPanel} from './server/viewers/panel.mjs';
import pages from './server/routes/pages.mjs';
import library from './server/routes/library.mjs';
import sessions from './server/routes/sessions.mjs';
import infer from './server/routes/infer.mjs';
import participant from './server/routes/participant.mjs';
import operator from './server/routes/operator.mjs';
import viewers from './server/routes/viewers.mjs';
import results from './server/routes/results.mjs';

export function createApp(path=':memory:',model=process.env.PS_MODEL||''){
 const db=new DatabaseSync(path);
 db.exec('PRAGMA journal_mode=WAL');
 const loaded=loadViewers();
 const context={model,sessions:createSessions(db),study:createStudyEngine(openStudyStore(db)),viewers:loaded,panel:createPanel(loaded)};
 const routes=[pages,library,sessions,infer,participant,operator,viewers,results].map(group=>group(context));
 const server=http.createServer(async(req,res)=>{
   const send=sender(res);
   try {
    const host=req.headers.host,port=server.address().port;
    if(!['localhost:'+port,'127.0.0.1:'+port].includes(host)||
     (req.headers.origin&&req.headers.origin!=='http://'+host))return send(403,{error:'Local access only'});
    const call={method:req.method,url:req.url,send,json:limit=>readJson(req,limit)};
    for(const route of routes)if(await route(call))return;
    send(404,{error:'Unknown route'});
   }catch(e){send(e.status??(e instanceof SyntaxError?400:500),{error:e.status?e.message:'Could not process request'})}
 });
 server.on('close',()=>db.close());
 return server;
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 const dir=new URL('./data/',import.meta.url);
 mkdirSync(dir,{recursive:true});
 const port=Number(process.env.PORT||4173);
 createApp(fileURLToPath(new URL('sessions.db',dir))).listen(port,'127.0.0.1',()=>console.log('Perception Switchboard • http://127.0.0.1:'+port));
}
