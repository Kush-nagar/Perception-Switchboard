// The blindness suite: the probes of PLAN.md section 6. A scorecard is the record of one run of one viewer.
//
// Runs are never overwritten. A run that stopped at a daily cap continues in its own file; a finished one is followed by a new file.
// Every question is sent fresh, past the answer cache, so a repeat is a real repeat.
import {mkdirSync,readdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonical,sha256,stimulusId} from '../../../contracts/index.mjs';
import {neutral,toRecipe} from '../../../public/core/recipe.mjs';
import {rendererVersion} from '../../../public/core/render.mjs';
import {goals} from '../../../public/core/search.mjs';
import {adapters} from '../adapters.mjs';
import {promptVersion} from '../prompt.mjs';
import {openStore} from '../store.mjs';
import {pictures,writePng,blank} from './pictures.mjs';

/** Raise this when a probe, a picture or a pass mark changes. The panel then asks for a new scorecard. */
export const suiteVersion=1;
export const repeats=3;
export const cardFolder=fileURLToPath(new URL('../../../data/scorecards/',import.meta.url));

const library=new URL('../../../library/tracks/',import.meta.url);
const round=x=>Math.round(x*100)/100,mean=a=>a.reduce((s,x)=>s+x,0)/a.length;

/** Every question of a run, in order. The ones with a pass mark come first, in case a daily cap stops the run. @param {boolean} hears */
export function steps(hears){
 const image=pictures(),tracks=hears?JSON.parse(readFileSync(new URL('manifest.json',library),'utf8')).items:[];
 const one=(picture,track)=>{
  const audio=track?readFileSync(new URL(track.file,library)):null,sha=sha256(image[picture]);
  const fields={scene:'store',source_sha:sha,recipe:toRecipe(neutral),track:track?.id??null,track_sha:audio&&sha256(audio),render_sha:sha,renderer:rendererVersion};
  const stimulus={id:stimulusId(/** @type {any} */(fields)),...fields};
  return Array.from({length:repeats},(_,repeat)=>({picture,track:track?.id??null,cue:track?.cue??null,repeat,call:{stimulus,image:image[picture],audio,repeat,question:'inviting',fresh:true}}));
 };
 return [...['blank','shuffled','photo'].flatMap(p=>one(p)),...tracks.flatMap(t=>one('photo',t))];
}

/**
 * What a viewer would send, caught before it leaves: nothing here uses the network or the budget.
 * `load` is loadViewers, with the settings of the caller.
 */
export async function inspect(name,load){
 const sent=[],store=openStore(':memory:');
 let clock=0; // its own, so that a limit per minute is not waited out for nothing
 const env=Object.fromEntries(Object.values(adapters).filter(a=>a.key).map(a=>[a.key,'no-key']));
 const viewer=load({env,store,now:()=>clock,sleep:async ms=>{clock+=ms},request:async(url,init)=>{sent.push({url,init});throw Error('caught')}})[name];
 const secret={scene:'planted-scene-name',file:'planted-file-name',goal:'planted-goal-name',reason:'planted-director-reason'};
 const image=writePng(blank(4,4),secret.file);
 // A WAV whose own title tag names the file.
 const sound=n=>{
  const title=Buffer.from('INFOINAM'+secret.file.padEnd(20,'\0'),'latin1'),b=Buffer.alloc(44+1600+8+title.length);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(1600,40);
  b.fill(n,44,1644);b.write('LIST',1644);b.writeUInt32LE(title.length,1648);title.copy(b,1652);
  return b;
 };
 const banned=[...Object.values(secret),'planted-track','9.87'],hashes=[];
 try{
  for(const [track,audio] of /** @type {[string|null,Buffer|null][]} */([['planted-track-calm',sound(1)],['planted-track-tense',sound(2)],[null,null]])){
   const fields={scene:secret.scene,source_sha:sha256('source'),recipe:toRecipe({...neutral,light:37}),track,track_sha:audio&&sha256(audio),render_sha:sha256(image),renderer:rendererVersion};
   const stimulus={id:stimulusId(/** @type {any} */(fields)),...fields};
   hashes.push(stimulus.id,stimulus.source_sha,stimulus.render_sha,...(audio?[stimulus.track_sha]:[]));
   await viewer.ask(/** @type {any} */({stimulus,image,audio,fresh:true,tries:1,goal:secret.goal,file:secret.file,director_reason:secret.reason,scores:[9.87]}))
    .catch(e=>{if(!e.kind)throw e});
  }
 }finally{store.close()}
 const plain=['goal','target','recipe','score','calm','tense',...Object.keys(goals)],found=new Set();
 for(const {url,init} of sent){
  const media=[];
  // Media is searched only for the long planted words: short ones appear in it by chance.
  const text=JSON.stringify(JSON.parse(init.body),(_,v)=>{
   if(typeof v!=='string'||v.length<60||/\s/.test(v))return v;
   media.push(Buffer.from(v.replace(/^data:[^,]*,/,''),'base64').toString('latin1'));return '[media]';
  });
  const {Authorization:_,'x-goog-api-key':__,...headers}=init.headers,open=(url+JSON.stringify(headers)+text).toLowerCase();
  for(const w of [...banned,...hashes])if([open,...media].some(t=>t.includes(w)))found.add(w);
  for(const w of plain)if(open.includes(w.toLowerCase()))found.add(w);
 }
 return {requests:sent.length,found:[...found],same_for_all_tracks:sent.length===3?new Set(sent.map(s=>s.url+s.init.body)).size===1:null};
}

/** Spread between repeats of the same question, pooled over groups of ratings. null: nothing was repeated. @param {number[][]} groups */
export function noise(groups){
 let sum=0,free=0;
 for(const g of groups)if(g.length>1){const m=mean(g);sum+=g.reduce((s,x)=>s+(x-m)**2,0);free+=g.length-1}
 return free?Math.sqrt(sum/free):null;
}
/**
 * Is a difference between two averages more than noise? The margin is 3 standard errors, because noise is estimated from few repeats
 * and several differences are looked at.
 * @param {number} difference @param {number|null} sdA @param {number} nA @param {number|null} sdB @param {number} nB
 */
export function beyondNoise(difference,sdA,nA,sdB,nB){
 if(sdA===null||sdB===null)return {margin:null,beyond_noise:null};
 const margin=3*Math.sqrt(sdA**2/nA+sdB**2/nB);
 return {margin:round(margin),beyond_noise:Math.abs(difference)>margin+1e-9};
}

/**
 * Turns the answers of a run into probes. status: pass, fail, recorded (no pass mark), none (does not apply) or open (not finished).
 * @param {any[]} answers @param {any} inspection null for the rules baseline @param {boolean} hears
 */
export function judge(answers,inspection,hears){
 const of=(picture,track=null)=>answers.filter(a=>a.picture===picture&&a.track===track);
 const means=list=>list.filter(a=>a.result).map(a=>a.result.mean);
 const probe=(id,title,status,finding,more={})=>({id,title,status,finding,...more});
 /** Every repeat must say it. An unusable answer does not show that the viewer looks. */
 const sees=(id,title,picture,wanted)=>{
  const list=of(picture),wrong=list.filter(a=>a.result?.place_visible!==wanted).length,ratings=means(list);
  return probe(id,title,wrong?'fail':list.length<repeats?'open':'pass',
   `place_visible was ${wanted} in ${list.length-wrong} of ${list.length} answers`,{ratings});
 };
 const photo=of('photo'),silent=means(photo),unusable=photo.length-silent.length;
 const moved=silent.length?round(Math.max(...silent)-Math.min(...silent)):null;
 const tracks=[...new Map(answers.filter(a=>a.track).map(a=>[a.track,a.cue]))].map(([track,cue])=>({track,cue,list:of('photo',track)}));
 const sd=noise([silent,...tracks.map(t=>means(t.list))]);
 const shifts=tracks.map(({track,cue,list})=>{
  const m=means(list);
  if(!m.length||!silent.length)return {track,cue,ratings:m,shift:null,margin:null,beyond_noise:null};
  const shift=round(mean(m)-mean(silent));
  return {track,cue,ratings:m,shift,...beyondNoise(shift,sd,m.length,sd,silent.length)};
 });
 const wholeSound=answers.length>=steps(hears).length,measured=shifts.filter(s=>s.beyond_noise!==null),clear=measured.filter(s=>s.beyond_noise).length;
 const probes=[
  sees('blank','Blank warm rectangle','blank',false),
  sees('shuffled','Store photo, pixels shuffled','shuffled',false),
  // Not in the plan's table: without it, a viewer that always answers "no place" would pass both probes above.
  sees('photo','Store photo as it is','photo',true),
  probe('repeat','Same request 3 times, uncached',unusable||moved>1?'fail':photo.length<repeats?'open':'pass',
   unusable?unusable+' answers were unusable':moved===null?'no answer yet':`the mean moved by ${moved}`,{ratings:silent,moved}),
  hears?probe('track','Same image, different track','none','this viewer is sent the sound')
   :probe('track','Same image, different track',inspection.same_for_all_tracks?'pass':'fail',
    inspection.same_for_all_tracks?'the request is identical for every track':'the request is not shown to be the same for every track'),
  !inspection?probe('request','Request inspection','none','sends no request, but reads the track label')
   :probe('request','Request inspection',inspection.requests===3&&!inspection.found.length?'pass':'fail',
    inspection.requests!==3?'no request to inspect':inspection.found.length?'the request holds: '+inspection.found.join(', '):'no goal, file name, track label or other score in the request',{found:inspection.found}),
  !hears?probe('sound','Silence against each track','none','this viewer is not sent sound')
   // How far the rating moves has no pass mark. Giving no usable answer to any sound is not a rating.
   :probe('sound','Silence against each track',!wholeSound?'open':measured.length?'recorded':'fail',
    `${clear} of ${measured.length} measured tracks moved the rating by more than the viewer's own noise`+
    (shifts.length>measured.length?`; ${shifts.length-measured.length} could not be measured`:''),{shifts})
 ];
 const has=s=>probes.some(p=>p.status===s);
 return {status:has('fail')?'failed':has('open')?'open':'passed',noise_sd:sd===null?null:Math.round(sd*1000)/1000,probes};
}

/** All scorecards in a folder, oldest first. */
export function readCards(folder=cardFolder){
 let files;
 try{files=readdirSync(folder).filter(f=>f.endsWith('.json'))}catch(e){if(e.code==='ENOENT')return [];throw e}
 return files.map(f=>{try{return JSON.parse(readFileSync(join(folder,f),'utf8'))}catch{throw Error('Scorecard cannot be read: '+f)}})
  .sort((a,b)=>a.started<b.started?-1:a.started>b.started?1:0);
}
/** Written whole or not at all. */
export function saveCard(card,folder=cardFolder){
 mkdirSync(folder,{recursive:true});
 const file=join(folder,[card.viewer.replace(/[^a-zA-Z0-9.-]+/g,'-'),card.prompt_version,card.started.replace(/[:.]/g,'-')].join('_')+'.json');
 writeFileSync(file+'.part',JSON.stringify(card,null,1)+'\n');renameSync(file+'.part',file);
 return file;
}

/** Another reasoning setting is another run. Viewers whose adapter fixes it have none, and neither have their scorecards. @param {any} a @param {any} b */
export const sameReasoning=(a,b)=>JSON.stringify(a.reasoning??null)===JSON.stringify(b.reasoning??null);
/** The unfinished run to go on with, or a new one. */
export function openCard(viewer,cards,now=new Date()){
 const all=steps(viewer.hears),version=viewer.id==='rules:baseline'?'none':promptVersion;
 const material=sha256(canonical(all.map(s=>s.call.stimulus.id)));
 const last=cards.findLast(c=>c.viewer===viewer.id&&c.prompt_version===version&&sameReasoning(c,viewer));
 if(last&&!last.finished&&last.suite===suiteVersion&&last.material===material)return {card:last,todo:all.slice(last.answers.length)};
 return {todo:all,card:{suite:suiteVersion,viewer:viewer.id,prompt_version:version,...(viewer.reasoning?{reasoning:viewer.reasoning}:{}),hears:viewer.hears,simulated:viewer.id.startsWith('fake:'),material,
  started:now.toISOString(),finished:null,status:'open',noise_sd:null,probes:[],answers:[]}};
}
/**
 * Runs the suite for one viewer and saves after every answer. Stops at the first missing key, daily cap or provider error; run it again to go on.
 * @param {any} viewer @param {{load:any, folder?:string, now?:()=>Date}} options
 */
export async function run(viewer,{load,folder=cardFolder,now=()=>new Date()}){
 const {card,todo}=openCard(viewer,readCards(folder),now());
 const inspection=viewer.id==='rules:baseline'?null:await inspect(viewer.name,load);
 let stopped='',file='';
 const save=()=>{
  Object.assign(card,judge(card.answers,inspection,viewer.hears));
  if(card.answers.length===steps(viewer.hears).length)card.finished=now().toISOString();
  file=saveCard(card,folder);
 };
 save();
 for(const {picture,track,cue,repeat,call} of todo){
  const at={picture,track,cue,repeat,at:now().toISOString()};
  try{card.answers.push({...at,result:await viewer.ask(call)})}
  catch(e){
   if(e.kind==='failed')card.answers.push({...at,failed:e.message});
   else if(e.kind){stopped=e.message;break}
   else throw e;
  }
  save();
 }
 return {card,file,stopped};
}
