// The Postgres study store of the hosted study. It talks to the functions of deploy/schema.sql over HTTPS, the way Supabase
// offers them (POST /rest/v1/rpc/<function>), so no database driver is needed. All rules and locks are in that file.
import {HttpError} from '../http.mjs';

/** The Postgres role inside an old-style key, which is a signed JSON text. New keys (sb_...) have none and go into `apikey` only. */
function role(key){
 try{return JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString()).role}catch{return null}
}
/**
 * @param {string} address of the project, for example https://abc.supabase.co
 * @param {{key?:string,guest?:boolean}} [options] guest: the participant site. It starts people by invite only, holds only the public key
 *  and lets the database decide about time and limits. Without it: the operator with the secret key.
 * @returns {import('./store.mjs').StudyStore & {rpc:(name:string,args?:any)=>Promise<any>}}
 */
export function createPostgresStore(address,{key=process.env.PS_STORE_KEY,guest=false}={}){
 const url=new URL(address);
 if(url.protocol!=='https:'&&url.hostname!=='127.0.0.1')throw Error('The database address must start with https://');
 if(!key)throw Error('PS_STORE_KEY is missing');
 if(guest&&!key.startsWith('sb_publishable_')&&role(key)!=='anon')throw Error('The participant site takes only the public key, never the secret one');
 const headers={'Content-Type':'application/json',apikey:key,...role(key)?{Authorization:'Bearer '+key}:{}};
 async function rpc(name,args={}){
  const res=await fetch(new URL('/rest/v1/rpc/'+name,url),{method:'POST',headers,body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(guest?10000:60000)});
  const text=await res.text();
  if(res.ok)return text?JSON.parse(text):null;
  let code,message;
  try{({code,message}=JSON.parse(text))}catch{}
  throw Object.assign(Error(`Database: ${name} answered ${res.status} ${message??''}`),{code});
 }
 // ponytail: keeps every file it has read. Study 1 has about 30 files and 50 MB, a study of pairs 5 files per scene (design A: 10), so about 100 MB for 12 scenes. Set a limit if one site ever serves many studies.
 const files=new Map();
 async function getMedia(sha){
  if(files.has(sha))return files.get(sha);
  const found=await rpc('ps_media',{p_sha:sha}),file=found&&{type:found.type,data:Buffer.from(found.data,'base64')};
  if(file)files.set(sha,file);
  return file;
 }
 return {
  kind:'postgres',rpc,getMedia,
  async createStudy({study,stimuli,conditions,places,media,design,pairs,simulated,credits}){
   // One request per file: all of them together would be too large. A file without a study does no harm.
   for(const m of media)await rpc('ps_put_media',{p_sha:m.sha,p_type:m.type,p_data:Buffer.from(m.data).toString('base64')});
   return rpc('ps_create_study',{p_study:study,p_bundle:{stimuli,conditions,places,design,pairs,simulated,credits}});
  },
  getStudy:id=>guest?rpc('ps_open_study',{p_ref:id}):rpc('ps_get_study',{p_id:id}),
  listStudies:()=>rpc('ps_list_studies'),
  setPredictions:(id,list,before)=>rpc('ps_set_predictions',{p_id:id,p_list:list,p_before:before}),
  freeze:(study,predictions,before,credits=[])=>rpc('ps_freeze',{p_study:study,p_list:predictions,p_before:before,p_credits:credits}),
  close:id=>rpc('ps_close',{p_id:id}),
  async claim(id,{code,handle,now,stale}){
   if(!guest)return rpc('ps_claim',{p_id:id,p_code:code,p_handle:handle,p_now:now,p_stale:stale});
   const place=await rpc('ps_start',{p_token:id,p_code:code,p_handle:handle});
   // The page then asks the person to try again, and the same button does.
   if(place==='busy')throw new HttpError(503,'Too many people are starting. Try again later.');
   return place;
  },
  participant:key=>rpc('ps_participant','code' in key?{p_code:key.code}:{p_handle:key.handle}),
  seen:(code,now)=>rpc('ps_seen',{p_code:code,p_now:now}),
  saveAnswer:(response,now)=>rpc('ps_save_answer',{p_record:response,p_now:now}),
  saveChoice:(record,now)=>rpc('ps_save_choice',{p_record:record,p_now:now}),
  saveFailed:({participant,position},now)=>rpc('ps_save_failed',{p_code:participant,p_position:position,p_now:now}),
  saveAttention:(record,now)=>rpc('ps_save_attention',{p_record:record,p_now:now}),
  saveRecognized:({participant,position,recognized},now)=>rpc('ps_save_recognized',{p_code:participant,p_position:position,p_answer:recognized,p_now:now}),
  credits:code=>rpc('ps_credits',{p_code:code}),
  withdraw:code=>rpc('ps_withdraw',{p_code:code}),
  results:id=>rpc('ps_results',{p_id:id})
 };
}
