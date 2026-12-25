// Two servers, both on 127.0.0.1 only: the Studio for the operator, and the study for participants.
// They have separate addresses because the Studio serves the library, and its manifest says which track is calm or tense.
//   node server.mjs         the Studio
//   node server.mjs study   the study
// One command never opens the other address. Never run the Studio on a computer while someone takes part on it.
import http from 'node:http';
import {connect} from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {readJson,sender} from './server/http.mjs';
import {createSessions} from './server/study/sessions.mjs';
import {openStudyStore} from './server/study/store.mjs';
import {createStudyEngine} from './server/study/engine.mjs';
import {loadViewers} from './server/viewers/index.mjs';
import {createPanel} from './server/viewers/panel.mjs';
import {folder} from './server/static.mjs';
import pages from './server/routes/pages.mjs';
import library from './server/routes/library.mjs';
import sessions from './server/routes/sessions.mjs';
import infer from './server/routes/infer.mjs';
import participant from './server/routes/participant.mjs';
import operator from './server/routes/operator.mjs';
import viewers from './server/routes/viewers.mjs';
import results from './server/routes/results.mjs';

function open(path){
 const db=new DatabaseSync(path);
 db.exec('PRAGMA journal_mode=WAL');
 return db;
}
/** The Studio. It answers neither the participant pages nor their routes. */
export function createApp(path=':memory:',model=process.env.PS_MODEL||''){
 const db=open(path);
 const loaded=loadViewers();
 const context={model,sessions:createSessions(db),study:createStudyEngine(openStudyStore(db)),viewers:loaded,panel:createPanel(loaded)};
 /** @type {import('./server/http.mjs').Handler} */
 const noStudy=({url,send})=>{if(url.startsWith('/study/'))return send(404,{error:'Unknown route'})};
 return serve(db,[noStudy,...[pages,library,sessions,infer,operator,viewers,results].map(group=>group(context))]);
}
/** What a participant can reach: public/study/ and the participant routes. A new route group is never added here by itself. @param {string} path the database file of the Studio */
export function createStudyApp(path){
 const db=open(path),context=/** @type {any} */({study:createStudyEngine(openStudyStore(db))});
 return serve(db,[folder(new URL('./public/study/',import.meta.url),'/study/'),participant(context)]);
}
/** @param {DatabaseSync} db closed with the server @param {import('./server/http.mjs').Handler[]} routes */
function serve(db,routes){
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
const answers=port=>new Promise(ok=>{
 const socket=connect(port,'127.0.0.1',()=>{socket.destroy();ok(true)}).on('error',()=>ok(false));
});
/** Opens one of the two addresses. @param {'studio'|'study'} mode @param {string} file @param {{port?:number,studyPort?:number,log?:(line:string)=>void}} [options] */
export async function start(mode,file,{port=4173,studyPort=port+1,log=console.log}={}){
 if(!['studio','study'].includes(mode))throw Error('Use: node server.mjs for the Studio, or node server.mjs study');
 const study=mode==='study',server=study?createStudyApp(file):createApp(file);
 server.listen(study?studyPort:port,'127.0.0.1');
 await once(server,'listening');
 const address='http://127.0.0.1:'+server.address().port;
 if(!study)log('Studio, for you only: '+address);
 else{
  log('Study, for participants: '+address+'/study/');
  log('Rule: never run the Studio on this computer while someone takes part on it. It shows which soundtrack is which.');
 }
 if(await answers(study?port:studyPort))log('WARNING: '+(study?`the Studio port ${port} is answering. Stop the Studio before anyone takes part here.`:`the study port ${studyPort} is answering. Stop the Studio if someone is taking part here.`));
 return server;
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 const dir=new URL('./data/',import.meta.url),port=Number(process.env.PORT||4173);
 mkdirSync(dir,{recursive:true});
 try{await start(/** @type {any} */(process.argv[2]??'studio'),fileURLToPath(new URL('sessions.db',dir)),{port,studyPort:Number(process.env.STUDY_PORT||port+1)})}
 catch(e){console.error(e.message);process.exit(1)}
}
