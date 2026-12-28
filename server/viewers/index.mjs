// The AI viewers: one neutral question, a disk cache and a call budget. Keys stay on the server and are never logged.
//
//   const viewer=loadViewers().gemini;
//   await viewer.ask({stimulus,image,audio,question:'inviting',repeat:0})   // a ViewerResult
//
// config.json holds model names and caps. An adapter only ever gets {text,image,audio}, so it cannot leak anything else.
import {readFileSync} from 'node:fs';
import {setTimeout as pause} from 'node:timers/promises';
import {canonical,problems,sha256} from '../../contracts/index.mjs';
import {adapters} from './adapters.mjs';
import {cleanAudio,cleanImage} from './media.mjs';
import {promptText,promptVersion,questions,readAnswer} from './prompt.mjs';
import {openStore} from './store.mjs';

/**
 * Why there is no answer:
 * `failed` the model answered twice with something unusable. Recorded, not asked again.
 * `budget` the daily cap is reached or the provider says to come back much later, or it was still overloaded or silent after all waits. Nothing more is sent.
 * `setup`  a key is missing, or Ollama is not running.
 * `trouble` the provider or the network failed. Not recorded, so the next run asks again.
 */
export class ViewerError extends Error{
 /** @param {'failed'|'budget'|'setup'|'trouble'} kind @param {string} message */
 constructor(kind,message){super(message);this.kind=kind}
}

/** Minutes to wait before a patient viewer sends the same call again after an HTTP 503. */
const waits503=[1,2,5,10];
/** The same after a try that got no answer in time. */
const waitsTimeout=[2,2];

const readConfig=()=>JSON.parse(readFileSync(new URL('config.json',import.meta.url),'utf8')).viewers;
function check(name,v){
 const bad=why=>{throw Error('Viewer '+name+' in config.json: '+why)};
 if(!adapters[v.adapter])bad('unknown adapter '+v.adapter);
 if(typeof v.model!=='string'||!/^[^ ]+$/.test(v.model))bad('model name missing');
 if(/(^|[-/])latest$/.test(v.model))bad('"latest" does not say which model answers');
 for(const k of ['per_day','per_minute'])if(!Number.isInteger(v[k])||v[k]<1)bad(k+' must be a whole number above 0');
 if((v.reasoning||v.structured)&&v.adapter!=='openrouter')bad('only openrouter viewers take reasoning and structured from here');
 adapters[v.adapter].check?.(v,bad);
 new Intl.DateTimeFormat('en',{timeZone:v.day_zone??bad('day_zone missing')});
}

/**
 * The configured viewers by name. Nothing is opened or sent until the first question.
 * maxWait: the longest rate-limit pause to sit out, in ms.
 * patient: for long runs only. After an HTTP 503 the call is sent again after 1, 2, 5 and 10 minutes, and patient gets a line to print before each wait.
 * After a timeout it is sent again after 2 minutes, 3 tries in all. The provider may have worked on those tries, so each one counts like an answered call.
 * A try that ends in a 503 counts toward the limit per minute, not toward the daily cap or the allowance of a run.
 * @param {{config?:Record<string,any>, env?:Record<string,string|undefined>, request?:typeof fetch, store?:ReturnType<typeof openStore>,
 *  path?:string, sleep?:(ms:number)=>Promise<any>, now?:()=>number, maxWait?:number, patient?:((line:string)=>void)|null}} [options]
 * @returns {Record<string,Viewer>}
 */
export function loadViewers({config=readConfig(),env=process.env,request=fetch,store,path,sleep=pause,now=Date.now,maxWait=300000,patient=null}={}){
 const db=()=>store??=openStore(path);
 for(const name in config)check(name,config[name]);
 // One account behind them, so one budget. Different caps would leave open which one counts.
 for(const [name,v] of Object.entries(config))for(const [other,w] of Object.entries(config))
  if(adapters[v.adapter].shared&&v.adapter===w.adapter&&['per_day','per_minute','day_zone'].some(k=>v[k]!==w[k]))throw Error(`Viewers ${name} and ${other} in config.json share one budget, so their caps must be the same`);
 return Object.fromEntries(Object.entries(config).map(([name,v])=>[name,createViewer(name,v,{env,request,db,sleep,now,maxWait,patient})]));
}

/** Replaces the key in a text, also where JSON escapes spell it, at any depth. Only a text that hides the key comes back unescaped. */
function redact(text,secret){
 if(!secret)return String(text);
 const seen=String(text).replaceAll(secret,'[key]');
 let plain=seen,before;
 do{before=plain;plain=plain.replace(/\\+(?:u([0-9a-f]{4}))?/gi,(_,hex)=>hex?String.fromCharCode(parseInt(hex,16)):'\\')}while(plain!==before);
 return plain.includes(secret)?plain.replaceAll(secret,'[key]'):seen;
}

/** @typedef {{left:number, used:number, why?:string}} Allowance */
/** @typedef {ReturnType<typeof createViewer>} Viewer */
function createViewer(name,config,{env,request,db,sleep,now,maxWait,patient}){
 const adapter=adapters[config.adapter],id=config.adapter+':'+config.model;
 // Calls and pauses are counted under this name.
 const budget=adapter.shared?config.adapter:id,reasoning=config.reasoning??null;
 let reasoned=/** @type {number|null} */(null);
 const limits={id:budget,per_day:config.per_day,per_minute:config.per_minute,day_zone:config.day_zone};
 const hears=!!config.audio;
 /** Everything a provider said goes through this before it is cut to length, stored or shown. JSON is parsed first: unescaping could break it. */
 const clean=text=>redact(text,adapter.key&&env[adapter.key]);
 const heard=stimulus=>hears&&stimulus.track_sha!==null;

 /** What makes two calls the same call. A viewer that is not sent the track has one answer for all tracks. */
 const key=({stimulus,question,repeat})=>sha256(canonical({render:stimulus.render_sha,track:heard(stimulus)?stimulus.track_sha:null,
  viewer:id,prompt:promptVersion,question,repeat,...(reasoning?{reasoning}:{})}));

 async function send(input,allowance){
  const spend=()=>{if(allowance&&allowance.left<1)throw new ViewerError('budget',allowance.why??'this run has used all its calls')};
  const secret=adapter.key?env[adapter.key]:'';
  if(adapter.key&&!secret)throw new ViewerError('setup',adapter.key+' is not set');
  const hide=text=>clean(text).slice(0,300);
  const capped=()=>new ViewerError('budget','the daily cap of '+config.per_day+' calls is reached');
  /** Waits before the same call is sent again. busy: how many tries ended this way. */
  const waitAgain=async(why,waits,busy,said='')=>{
   const tries=waits.length+1,minutes=waits[busy-1];
   if(!minutes)throw new ViewerError('budget',`${why} in all ${tries} tries${said&&' '+said}`);
   // No use in waiting for a try that may not be sent. book() below looks again after the wait.
   spend();
   if(db().left(limits,now())<1)throw capped();
   patient?.(`${name}: ${why}. Try ${busy+1} of ${tries} in ${minutes} ${minutes===1?'minute':'minutes'}.`);
   await sleep(minutes*60000);
  };
  for(let limited=0,busy=0,silent=0;;){
   spend();
   let booked=now();
   for(let wait;(wait=db().book(limits,booked))!==0;booked=now()){
    if(wait===null)throw capped();
    if(wait>maxWait)throw new ViewerError('budget','a limit asks us to wait another '+Math.ceil(wait/1000)+' s');
    await sleep(wait);
    spend();
   }
   if(allowance){allowance.left--;allowance.used++}
   const start=performance.now();
   let status=0,headers=new Headers(),body;
   try{
    if(adapter.answer)return {text:adapter.answer(input),ms:0,cut:false};
    const {url,headers:extra,body:payload}=adapter.request(config,input,secret);
    const response=await request(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(config.timeout_ms??120000),
     headers:{'Content-Type':'application/json',...extra},body:JSON.stringify(payload)});
    ({status,headers}=response);
    const text=await response.text();
    try{body=JSON.parse(text)}catch{body={error:{message:text}}}
   }catch(e){
    if(patient&&e?.name==='TimeoutError'){await waitAgain('no answer in time',waitsTimeout,++silent);continue}
    if(adapter.local&&e?.name!=='TimeoutError')throw new ViewerError('setup','no answer from '+adapter.local+'. Is it running?');
    throw new ViewerError('trouble',hide('no connection: '+(e?.cause?.code??e?.name)));
   }
   const ms=Math.round(performance.now()-start);
   // OpenRouter can report an error inside a 200 answer.
   const inside=body?.error??body?.choices?.[0]?.error;
   const code=status===200&&inside?Number(inside.code)||500:status;
   if(code===200)return {...readText(body),ms};
   const said=hide(inside?.message??(typeof inside==='string'?inside:''));
   if(code===503){
    db().refund(limits,booked);
    // A run that was stopped meanwhile gets nothing back.
    if(allowance&&!allowance.why){allowance.left++;allowance.used--}
   }
   if(code===503&&patient){await waitAgain('HTTP 503',waits503,++busy,said);continue}
   if(code!==429)throw new ViewerError('trouble','HTTP '+code+' '+said);
   const wait=toldWait(headers,body,now());
   db().pause(limits,wait,now());
   if(wait===Infinity||wait>maxWait||++limited>5)
    throw new ViewerError('budget','the provider limits us'+(Number.isFinite(wait)?' for '+Math.ceil(wait/1000)+' s':' for today')+': '+said);
   // book() above now waits until the pause is over.
  }
 }
 /** The model's text as it came, key included, once it is certain that the model we asked for gave it for free. */
 function readText(body){
  const {text,model,cost,cut=false,thought=null}=adapter.read(body);
  if(cost)throw new ViewerError('trouble','the provider reports a price. Stop and check the account');
  if(model&&!adapter.same(model,config.model))throw new ViewerError('trouble','another model answered: '+clean(model).slice(0,100));
  reasoned=thought;
  return {text,cut};
 }

 return {
  /** `budget`: viewers with the same one share their caps. `reasoning`: the setting sent with every request, null where the adapter fixes it. */
  name,id,hears,budget,reasoning,per_day:config.per_day,key,
  /** Reasoning tokens of the last answer, null if the provider did not say. Shows whether the setting works. */
  reasoned:()=>reasoned,
  /** Calls left today. For all viewers of its budget. */
  left:()=>db().left(limits,now()),
  /** 'done', 'failed' or null for a question that was not finished yet. */
  state(call){const row=db().get(key(call));return row?(row.failed?'failed':'done'):null},
  /**
   * Asks once, or returns the stored answer. Reads only the hashes and the id of the stimulus.
   * fresh: neither read nor write the cache. again: ask even if this call is recorded as failed. tries: requests before an unusable answer counts as failed.
   * allowance: {left,used} shared by all questions of one run. Every request counts, also a repeated one, but not one that ends in an HTTP 503. Setting left to 0 and why to the reason stops the run before its next request.
   * @param {{stimulus:any, image:Buffer, audio?:Buffer|null, question?:string, repeat?:number, fresh?:boolean, again?:boolean, tries?:number, allowance?:Allowance|null}} call
   */
  async ask({stimulus,image,audio=null,question='inviting',repeat=0,fresh=false,again=false,tries=2,allowance=null}){
   if(!Object.hasOwn(questions,question))throw Error('Unknown question '+question);
   if(!Number.isInteger(repeat)||repeat<0)throw Error('repeat must be 0 or more');
   const at=key({stimulus,question,repeat}),sound=heard(stimulus);
   const result=(answer,cached)=>{
    // The contract has no field for the reasoning setting. It stays in the cache, and in the scorecard.
    const {failed,reasoning:_,...fields}=answer;
    if(failed)throw new ViewerError('failed',failed);
    const r={stimulus:stimulus.id,viewer:id,heard_audio:sound,prompt_version:promptVersion,repeat,question,...fields,cached};
    const wrong=problems('viewer-result',r);
    if(wrong.length)throw Error('Not a ViewerResult: '+wrong.join('; '));
    return r;
   };
   const stored=fresh?null:db().get(at);
   if(stored&&!(again&&stored.failed))return result(stored,true);

   if(sha256(image)!==stimulus.render_sha)throw Error('The picture is not the one of stimulus '+stimulus.id);
   if(sound&&(!audio||sha256(audio)!==stimulus.track_sha))throw Error('The sound is not the one of stimulus '+stimulus.id);
   const input={text:promptText(question,sound),image:cleanImage(image),audio:sound?cleanAudio(audio):null};
   let answer;
   for(let n=1;n<=tries;n++){
    const {text,ms,cut}=await send(input,allowance);
    try{
     // Also when it can be read: the model was not finished.
     if(cut)throw Error('the token limit cut the answer off');
     answer={...readAnswer(text,clean),ms};break;
    }catch(e){answer={failed:e.message,text:clean(text??'').slice(0,2000)}}
   }
   if(!fresh)db().put(at,reasoning?{...answer,reasoning}:answer);
   return result(answer,false);
  }
 };
}

/** How long a 429 answer tells us to wait, in ms. Infinity: a daily limit. */
function toldWait(headers,body,now){
 const details=body?.error?.details??[];
 if(Array.isArray(details)&&details.some(d=>d?.violations?.some?.(x=>/PerDay/i.test(x?.quotaId??''))))return Infinity;
 const after=headers.get('retry-after');
 if(after)return Math.max(1000,/^[\d.]+$/.test(after)?after*1000:Date.parse(after)-now||60000);
 const delay=Array.isArray(details)&&details.find(d=>d?.retryDelay)?.retryDelay;
 if(delay)return Math.max(1000,parseFloat(delay)*1000||60000);
 const reset=Number(headers.get('x-ratelimit-reset')??body?.error?.metadata?.headers?.['X-RateLimit-Reset']);
 if(reset)return Math.max(1000,reset-now);
 return 60000;
}
