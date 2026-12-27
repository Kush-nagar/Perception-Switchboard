// The operator's side of the hosted study. Runs on your own computer with the SECRET key. deploy/README.md has the order of steps.
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {createStudyEngine,csv} from '../server/study/engine.mjs';
import {createPostgresStore} from '../server/study/postgres.mjs';
import {createSqliteStore} from '../server/study/sqlite.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const usage=`Usage (PS_STORE_URL and PS_STORE_KEY, the secret key, must be set):
  node deploy/study.mjs publish ID [--per-hour 30]   copy a frozen study to the host. The invite starts switched off.
  node deploy/study.mjs invite ID [on|off|new] [--per-hour N] [--site https://...]   new: another link, the old one stops working
  node deploy/study.mjs check ID --site https://...   before sending invitations. Also needs PS_PUBLIC_KEY.
  node deploy/study.mjs count ID    usable people against the target. Shows no ratings and no results.
  node deploy/study.mjs backup ID | restore ID FILE
  node deploy/study.mjs export ID | close ID`;
const token=()=>'i'+randomBytes(16).toString('hex');
/** Same question to the lab as in tools/study.mjs. No file with ratings is written. */
function countPeople(text){
 const run=spawnSync('uv',['run','--quiet','python','-m','switchlab','count','-'],{input:text,encoding:'utf8',maxBuffer:1e8,cwd:root});
 if(run.error||run.status)throw Error('Could not count: '+(run.error?.message??run.stderr.trim()));
 return run.stdout.trim();
}
/** @param {string[]} argv */
export async function main(argv,{data=join(root,'data'),url=process.env.PS_STORE_URL,key=process.env.PS_STORE_KEY,publicKey=process.env.PS_PUBLIC_KEY,log=console.log,counter=countPeople}={}){
 const {values:v,positionals:[command,id,extra,...rest]}=parseArgs({args:argv,allowPositionals:true,options:{'per-hour':{type:'string'},site:{type:'string'}}});
 const wanted={publish:[undefined],invite:[undefined,'on','off','new'],check:[undefined],count:[undefined],backup:[undefined],restore:[extra||'missing'],export:[undefined],close:[undefined]}[command];
 if(!id||rest.length||!wanted?.includes(extra)||(command==='check'&&!v.site))throw Error(usage);
 const hourly=v['per-hour']===undefined?undefined:Number(v['per-hour']);
 if(hourly!==undefined&&!(Number.isInteger(hourly)&&hourly>0))throw Error('--per-hour must be a whole number above 0');
 if(!url||!key)throw Error(usage);
 const remote=createPostgresStore(url,{key});
 const say=invite=>log(`Invite ${invite.open?'ON':'OFF'}, at most ${invite.hourly} starts an hour: ${v.site?new URL('/study/#'+invite.token,v.site).href:'<site>/study/#'+invite.token}`);
 async function invite(){
  const found=await remote.rpc('ps_invite',{p_study:id});
  if(!found)throw Error('This study is not published');
  return found;
 }
 if(command==='invite'){
  await invite();
  return say(await remote.rpc('ps_invite',{p_study:id,p_hourly:hourly??null,p_open:extra==='on'?true:extra==='off'?false:null,p_token:extra==='new'?token():null}));
 }
 if(command==='close'){
  if(!await remote.close(id))throw Error('The hosted study must be open');
  return log('Closed on the host. Close it here too: node tools/study.mjs close '+id);
 }
 if(command==='backup'){
  const dump=await remote.rpc('ps_dump',{p_id:id});
  if(!dump)throw Error('This study is not published');
  const dir=join(data,'backups'),file=join(dir,`${id}-${new Date().toISOString().replace(/\D/g,'').slice(0,17)}.json`);
  mkdirSync(dir,{recursive:true});
  writeFileSync(file,JSON.stringify(dump),{flag:'wx'});
  log(`${file}\n${dump.participants.length} people, ${dump.answers.length} ratings. Holds participant data.`);
  // People erase themselves on the site. This is how the operator hears that older files still hold them.
  const here=new Set(dump.participants.map(p=>p.code)),exports=join(data,'exports');
  for(const old of [...readdirSync(dir).filter(f=>f.startsWith(id+'-')).map(f=>join(dir,f)),...['.csv','.json'].map(end=>join(exports,'ratings-'+id+end)).filter(f=>existsSync(f))]){
   const gone=new Set((readFileSync(old,'utf8').match(/\b[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}\b/g)??[]).filter(code=>!here.has(code)));
   if(gone.size)log(`WARNING: ${old} holds ${gone.size} people who are not on the host any more. If they withdrew, delete this file.`);
  }
  return;
 }
 if(command==='restore'){
  const dump=JSON.parse(readFileSync(extra,'utf8'));
  if(dump.id!==id)throw Error('That backup belongs to another study');
  return log(`Restored ${await remote.rpc('ps_load',{p_dump:dump})} people. WARNING: anyone who withdrew after this backup is back. Erase them again.`);
 }
 if(command==='check')return check();
 // The rest needs the study on this computer: conditions and predictions never leave it.
 const db=new DatabaseSync(join(data,'sessions.db'));
 try{
  const local=createSqliteStore(db),entry=await local.getStudy(id);
  if(!entry)throw Error('This study is not on this computer');
  const joined={...local,results:remote.results};
  if(command==='publish'){
   if(entry.study.status==='draft')throw Error('Freeze the study first');
   // Also checks the hash of the predictions.
   await createStudyEngine(local).export(id);
   const shas=[...new Set(entry.stimuli.flatMap(s=>[s.render_sha,s.track_sha]).filter(Boolean))],media=[];
   for(const sha of shas){
    const file=await local.getMedia(sha);
    if(!file)throw Error('A picture or sound is missing');
    media.push({sha,...file});
   }
   const stimuli=entry.stimuli.map(s=>({id:s.id,render_sha:s.render_sha,track_sha:s.track_sha,track:s.track&&'yes'}));
   // The credits hold titles and places. The database gives them only to people who have finished, see ps_credits.
   // Of a pair the host learns only which picture is the edit.
   const pairs=entry.pairs?.map(p=>({id:p.id,source:{id:p.source.id},edit:{id:p.edit.id}}));
   if(!await remote.createStudy({study:entry.study,stimuli,pairs,conditions:{},places:entry.places,credits:entry.credits,media}))log('Was already published.');
   // Again after an interrupted run: only a missing invite is made.
   const old=await remote.rpc('ps_invite',{p_study:id});
   return say(old??await remote.rpc('ps_invite',{p_study:id,p_token:token(),p_hourly:hourly??30,p_open:false}));
  }
  const result=await createStudyEngine(joined).export(id);
  if(command==='count')return log(counter(JSON.stringify(result)));
  const dir=join(data,'exports'),base=join(dir,'ratings-'+id);
  mkdirSync(dir,{recursive:true});
  writeFileSync(base+'.csv',csv(result));
  writeFileSync(base+'.json',JSON.stringify(result,null,2));
  log(base+'.csv and .json hold participant data');
 }finally{db.close()}

 async function check(){
  if(!publicKey)throw Error('PS_PUBLIC_KEY is missing');
  const bad=[],guest=createPostgresStore(url,{key:publicKey,guest:true});
  const test=async(name,run)=>{
   let ok=false,why='';
   try{ok=await run()}catch(e){why=' ('+e.message+')'}
   log((ok?'ok    ':'WRONG ')+name+(ok?'':why));
   if(!ok)bad.push(name);
  };
  const refused=promise=>promise.then(()=>false,e=>{if(e.code!=='42501')throw e;return true});
  const site=(path,options={})=>fetch(new URL(path,v.site),{redirect:'manual',signal:AbortSignal.timeout(15000),...options});
  const found=/** @type {any} */({});
  await test('The database is awake and has the study, open for answers',async()=>{
   found.study=await remote.getStudy(id);
   return found.study?.study.status==='frozen';
  });
  await test('The invite is on',async()=>(found.invite=await invite()).open);
  await test('There are free places',async()=>{
   const {participants}=await remote.results(id);
   return participants.filter(p=>!p.dropped).length<found.study.places*found.study.study.lists.length;
  });
  await test('Every picture and sound is there',async()=>{
   for(const sha of new Set(found.study.stimuli.flatMap(s=>[s.render_sha,s.track_sha]).filter(Boolean)))if(!await guest.getMedia(sha))return false;
   return true;
  });
  await test('The public key cannot read results',()=>refused(guest.results(id)));
  await test('The public key cannot list studies',()=>refused(guest.listStudies()));
  await test('The public key cannot read or change the invite',()=>refused(guest.rpc('ps_invite',{p_study:id})));
  await test('The public key cannot copy participants',()=>refused(guest.rpc('ps_dump',{p_id:id})));
  await test('The site shows the participant pages',async()=>{
   const res=await site('/study/');
   return res.status===200&&(await res.text()).includes('id="study"');
  });
  // An unknown code is a question to the database, so this proves the site reaches it, without starting a person.
  await test('The site reaches the database',async()=>{
   const res=await site('/api/study/next',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:'NOBODY'})});
   return res.status===404&&(await res.json()).error==='Unknown code';
  });
  // Nobody can start with the id of the study. A site on another database would not even know it.
  await test('The site uses the same study',async()=>(await site('/api/study/claim',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({study:id})})).status===409);
  for(const path of ['/','/api/state','/api/operator/studies','/library/tracks/manifest.json'])
   await test('The site refuses '+path,async()=>(await site(path)).status===404);
  if(bad.length)throw Error(bad.length+' checks failed. Do not send invitations yet.');
  say(found.invite);
 }
}
if(import.meta.main)try{await main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
