// Asks viewers about a set of stimuli.
//
//   node tools/score.mjs --set <file> --viewers gemini,groq [--questions inviting] [--repeats 3] [--out <file>] [--dry-run] [--retry-failed]
//
// The set file: {"stimuli":[Stimulus, ...], "media":{"<render_sha or track_sha>":"path from the set file", ...}}
// render_sha and track_sha are the SHA-256 of the picture and sound files themselves.
// The out file is a JSON list of the ViewerResults of the viewers named in this run. A stopped run continues where it left off.
import {readFileSync,renameSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {problems} from '../contracts/index.mjs';
import {loadViewers} from '../server/viewers/index.mjs';
import {questions} from '../server/viewers/prompt.mjs';

/** Reads a set file and checks every stimulus. */
export function readSet(file){
 const set=JSON.parse(readFileSync(file,'utf8')),stimuli=set?.stimuli,media=set?.media??{};
 if(!Array.isArray(stimuli)||!stimuli.length)throw Error('The set file has no stimuli');
 for(const s of stimuli){const wrong=problems('stimulus',s);if(wrong.length)throw Error('Stimulus '+s?.id+': '+wrong.join('; '))}
 const load=sha=>{
  if(!Object.hasOwn(media,sha))throw Error('The set file names no media for '+sha);
  return readFileSync(resolve(dirname(file),media[sha]));
 };
 return {stimuli,load};
}
/** All repeats 0 first, so a stopped run has covered every stimulus. */
export const plan=(stimuli,asked,repeats)=>
 Array.from({length:repeats},(_,repeat)=>stimuli.flatMap(stimulus=>asked.map(question=>({stimulus,question,repeat})))).flat();

/** Days that this many calls take, today included. */
export const days=(viewer,open,today=viewer.left())=>(open&&today?1:0)+Math.ceil(Math.max(0,open-today)/viewer.per_day);
/** Distinct calls still to make and the days they take, today included. */
export function forecast(viewer,calls,retryFailed=false){
 const keys=new Map(calls.map(c=>[viewer.key(c),c]));
 const open=[...keys.values()].filter(c=>{const s=viewer.state(c);return !s||(retryFailed&&s==='failed')}).length;
 const today=viewer.left();
 return {results:calls.length,calls:open,done:keys.size-open,today,days:days(viewer,open,today)};
}

/** Runs one viewer over all calls. Stops at the budget, a missing key, or three provider errors in a row. */
export async function score(viewer,calls,load,{retryFailed=false,log=console.error}={}){
 const results=[],asked=new Set(); // stimuli can share a call; each is asked once per run
 let failed=0,missing=0,trouble=0,stopped='';
 for(const call of calls){
  const {stimulus}=call,at=viewer.key(call),state=viewer.state(call);
  const again=retryFailed&&state==='failed'&&!asked.has(at);
  // After a stop, stored answers are still collected.
  if(stopped&&(!state||again)){missing++;continue}
  if(!state||again)asked.add(at);
  try{
   results.push(await viewer.ask({...call,again,image:load(stimulus.render_sha),audio:viewer.hears&&stimulus.track_sha?load(stimulus.track_sha):null}));
   trouble=0;
  }catch(e){
   if(e.kind==='failed'){failed++;trouble=0;log(`${viewer.name}: no usable answer for ${stimulus.id.slice(0,8)} ${call.question} #${call.repeat}: ${e.message}`)}
   else if(e.kind){
    missing++;log(`${viewer.name}: ${e.message}`);
    if(e.kind!=='trouble'||++trouble===3)stopped=e.message;
   }else throw e;
  }
 }
 return {results,failed,missing,stopped};
}

export async function main(argv,{load:loader=loadViewers,viewers=undefined,log=console.log}={}){
 const {values:o}=parseArgs({args:argv,options:{set:{type:'string'},viewers:{type:'string'},questions:{type:'string',default:'inviting'},
  repeats:{type:'string',default:'3'},out:{type:'string'},'dry-run':{type:'boolean'},'retry-failed':{type:'boolean'}}});
 if(!o.set||!o.viewers)throw Error('Use: node tools/score.mjs --set <file> --viewers <names> [--questions inviting,bright] [--repeats 3] [--out <file>] [--dry-run] [--retry-failed]');
 viewers??=loader({patient:log});
 const names=[...new Set(o.viewers.split(','))],asked=[...new Set(o.questions.split(','))],repeats=Number(o.repeats),retryFailed=!!o['retry-failed'];
 for(const n of names)if(!Object.hasOwn(viewers,n))throw Error('Unknown viewer '+n+'. Configured: '+Object.keys(viewers).join(', '));
 for(const q of asked)if(!Object.hasOwn(questions,q))throw Error('Unknown question '+q+'. Known: '+Object.keys(questions).join(', '));
 if(!Number.isInteger(repeats)||repeats<1)throw Error('--repeats must be a whole number above 0');
 const {stimuli,load}=readSet(o.set),calls=plan(stimuli,asked,repeats);
 for(const n of names){
  const f=forecast(viewers[n],calls,retryFailed);
  log(`${n} (${viewers[n].id}): ${f.calls} calls to send, ${f.done} already stored, for ${f.results} results. ${f.days} ${f.days===1?'day':'days'} at ${viewers[n].per_day} a day, ${f.today} left today.`);
 }
 for(const own of Object.values(Object.groupBy(names,n=>viewers[n].budget))){
  if(own.length<2)continue;
  const v=viewers[own[0]],open=own.reduce((sum,n)=>sum+forecast(viewers[n],calls,retryFailed).calls,0),time=days(v,open);
  log(`${own.join(' and ')} share these ${v.per_day} calls a day: ${open} calls together, ${time} ${time===1?'day':'days'}.`);
 }
 if(o['dry-run'])return true;
 const done=await Promise.all(names.map(n=>score(viewers[n],calls,load,{retryFailed})));
 const out=o.out??o.set.replace(/\.json$/i,'')+'.predictions.json';
 writeFileSync(out+'.part',JSON.stringify(done.flatMap(d=>d.results),null,1)+'\n');
 renameSync(out+'.part',out);
 names.forEach((n,i)=>{
  const d=done[i];
  log(`${n}: ${d.results.length} results, ${d.failed} without a usable answer, ${d.missing} still open${d.stopped?'. Stopped: '+d.stopped:''}`);
 });
 log('Written to '+out);
 const complete=done.every(d=>!d.failed&&!d.missing);
 if(!complete)log('Not complete. Run the same command again later: stored answers are kept'+(done.some(d=>d.failed)?', and --retry-failed asks the unusable ones again.':'.'));
 return complete;
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 try{if(!await main(process.argv.slice(2)))process.exitCode=1}
 catch(e){console.error(e.message);process.exitCode=1}
}
