// The study engine: predictions, freeze, places, trials, answers, export. Practice sessions of build 0.1 are never read here.
import {randomBytes,randomInt} from 'node:crypto';
import {attentionOutcome,canonical,problems,schemas,sha256,spread} from '../../contracts/index.mjs';
import {credit,creditForm,isStudyReady} from '../../library/ready.mjs';
import {HttpError} from '../http.mjs';
import {cleanAudio} from '../viewers/media.mjs';
import {home,manifest,shuffle} from './design.mjs';
import {designOf,designs,leftOf,pairView,scoreErrors,stimuliOf} from './pairs.mjs';

const staleTime=60*60*1000,alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// The attention check of docs/PLAN.md section 6. Pages show the instruction as it is, with the numbers 1 to 10.
const expected=2,instruction=`This is an attention check. Please choose ${expected}.`;
// Asked about every scene once all ratings are saved. Pages show it as it is.
const recognitionQuestion='Did you recognize this place from a film, show or game?',recognitionAnswers=schemas['response.schema.json'].properties.recognized.enum;
const code=()=>Array.from({length:12},()=>alphabet[randomInt(alphabet.length)]).join('').match(/.{4}/g).join('-');
/** @returns {never} */
function fail(status,message){throw new HttpError(status,message)}
const check=errors=>{if(errors.length)fail(422,errors.join('\n'))};
const unique=items=>[...new Set(items)];
const key=p=>canonical([p.stimulus,p.viewer,p.question,p.repeat]);
const compare=(a,b)=>a<b?-1:a>b?1:0;
const sorted=list=>list.slice().sort((a,b)=>compare(a.viewer,b.viewer)||compare(a.question,b.question)||compare(a.stimulus,b.stimulus)||a.repeat-b.repeat);
const hash=list=>sha256(canonical(sorted(list)));
/** A study of pairs (Study 2) instead of single scenes. */
const paired=study=>'pairs' in study;
const contract=study=>paired(study)?'pair-study':'study';
/** What viewers are asked. People see another question in a study of pairs. */
const asked=study=>paired(study)?['inviting']:study.questions;
const questions=(study,p)=>shuffle(study.questions,study.seed,p.code+':questions');
function order(study,p){
 const list=study.lists[p.list];
 // Lists of pairs already have the order in which a scene comes back as late as possible.
 if(paired(study))return list;
 return shuffle(list.map((_,i)=>i),study.seed,p.code).map(i=>list[i]);
}
/** How many scenes come before the attention check: never the first or the last thing a person sees. */
const checkAfter=(study,p)=>1+parseInt(sha256(`${study.seed}:${p.code}:attention`).slice(0,12),16)%(study.lists[p.list].length-1);
function trialId(id){
 const match=typeof id==='string'&&id.match(/^([a-f0-9]{32})-(0|[1-9]\d*)$/);
 if(!match)fail(404,'Unknown trial');
 return {handle:match[1],position:Number(match[2])};
}
/** What the last page says about each kind of material. It names what the study did to it, so it is as secret as the credits until then. */
const creditGroups={scenes:{heading:'Pictures',note:'All pictures were cropped and their light was changed. A changed picture keeps the license of its original.'},
 tracks:{heading:'Music',note:'All music was cut to a short part and fades in and out.'}};
/** The library items of a study, once each. @returns {any[]} */
const itemsOf=(stimuli,library,kind)=>{
 const names=unique(stimuli.map(s=>kind==='scenes'?s.scene:s.track).filter(Boolean));
 return names.length?manifest(library,kind).filter(x=>names.includes(x.id)):[];
};
/** The credits as the last page shows them, for the whole study and in an order drawn by the seed: by title, all calm tracks would come first today. */
const creditsOf=({study,stimuli},library)=>Object.entries(creditGroups).map(([kind,group])=>({...group,
 items:shuffle(itemsOf(stimuli,library,kind).map(credit).sort((a,b)=>compare(canonical(a),canonical(b))),study.seed,'credits:'+kind)})).filter(g=>g.items.length);
function readiness(entry,library){
 const {study,stimuli,conditions,predictions}=entry,errors=[];
 if(study.status!=='draft')errors.push('Study is no longer a draft');
 for(const kind of ['scenes','tracks']){
  let items;
  try{items=manifest(library,kind)}catch{errors.push('Cannot read '+kind+' manifest');continue}
  for(const s of stimuli){
   const name=kind==='scenes'?s.scene:s.track;
   if(!name)continue;
   const item=items.find(x=>x.id===name);
   if(!isStudyReady(item))errors.push(name+(!item?' is not in the library':item.placeholder?' is a placeholder':!item.approved_by?' is not approved':' is incomplete'));
   else if(!credit(item))errors.push(name+' has no usable credit. '+creditForm);
   if(item?.sha256!==(kind==='scenes'?s.source_sha:s.track_sha))errors.push(name+' manifest hash mismatch');
   if(kind==='tracks'&&item&&item.cue!==conditions[s.id].sound)errors.push(name+' is now marked '+item.cue+'. Create the study again.');
  }
 }
 if(!predictions.some(p=>p.question===asked(study)[0]))errors.push('Missing predictions for '+asked(study)[0]);
 if(paired(study))errors.push(...scoreErrors(entry.pairs,predictions));
 const ids=study.stimuli??stimuli.map(s=>s.id);
 for(const viewer of unique(predictions.map(p=>p.viewer))){
  const rows=predictions.filter(p=>p.viewer===viewer);
  if(unique(rows.map(p=>p.prompt_version)).length>1)errors.push(viewer+' mixes prompt versions');
  for(const q of unique(rows.map(p=>p.question))){
   // A half finished repeat would give some stimuli a different average than others.
   for(const repeat of unique(rows.filter(p=>p.question===q).map(p=>p.repeat))){
    const have=new Set(rows.filter(p=>p.question===q&&p.repeat===repeat).map(p=>p.stimulus)),missing=ids.filter(id=>!have.has(id));
    if(missing.length)errors.push(`${viewer} ${q} repeat ${repeat} is missing stimuli: ${missing.join(', ')}`);
   }
  }
 }
 return unique(errors);
}
const statusOf=(study,{list,dropped,answered})=>dropped?'dropped':answered===study.lists[list].length?'complete':'started';
/** All that the pages may know about a study before its first scene. Every list is equally long. */
const facts=({study,stimuli})=>paired(study)?{total:study.lists[0].length,sound:false,pairs:true}:({total:study.lists[0].length,sound:stimuli.some(s=>s.track),questions:study.questions});
/** @param {import('./store.mjs').StudyStore} store @param {{library?:URL|string,now?:()=>number}} [options] */
export function createStudyEngine(store,{library=home,now=Date.now}={}){
 async function get(id){
  const entry=await store.getStudy(id);
  if(!entry)fail(404,'Unknown study');
  return entry;
 }
 /** A draft does not exist for participants. */
 async function visible(id){
  const entry=await store.getStudy(id);
  if(!entry||entry.study.status==='draft')fail(404,'Unknown study');
  return entry;
 }
 async function person(value){
  const p=await store.participant({code:value.trim().toUpperCase()});
  if(!p)fail(404,'Unknown code');
  return p;
 }
 function active(p,study){
  if(p.dropped)fail(410,'Place expired');
  if(study.status!=='frozen')fail(409,'Study closed');
 }
 /** Turns what the store said about an answer into a reply. */
 function told(saved,p){
  if(saved==='gone')fail(p.dropped?410:404,p.dropped?'Place expired':'Unknown code');
  if(saved==='closed')fail(409,'Study closed');
  if(saved==='order')fail(409,'Wrong order');
  if(saved==='conflict')fail(409,'Conflicting answer');
  return saved;
 }
 /** The place of a pair in this person's list. */
 async function pairOf(p,id){
  const {handle,position}=trialId(id),{study}=await get(p.study);
  if(handle!==p.handle)fail(404,'Unknown trial');
  if(!paired(study))fail(422,'Invalid answer');
  return {position,study};
 }
 async function createPairs({study,design,pairs,places,media,simulated}){
  check(problems('pair-study',study));
  if(!Array.isArray(pairs)||!Array.isArray(media))fail(422,'Expected pairs and media lists');
  check(pairs.flatMap(p=>problems('pair',p)));
  const errors=[],stimuli=stimuliOf(pairs);
  if(study.status!=='draft'||!study.lists.length)errors.push('Expected a draft with lists');
  if(!Number.isInteger(places)||places<1)errors.push('Places must be a positive integer');
  if(pairs.length!==study.pairs.length||study.pairs.some(id=>!pairs.some(p=>p.id===id)))errors.push('Pairs mismatch');
  const {budgets,optimizers}=designs[designOf(pairs)],versions=new Set(pairs.map(p=>canonical([p.source.scene,p.optimizer,p.budget])));
  if(design!==designOf(pairs)||versions.size!==pairs.length||pairs.length!==unique(pairs.map(p=>p.source.scene)).length*budgets.length*optimizers.length)
   errors.push('The pairs do not fit the design');
  for(const m of media)if(!(m?.data instanceof Uint8Array)||sha256(m.data)!==m.sha)errors.push('Media hash mismatch');
  for(const s of stimuli)if(!media.some(m=>m.sha===s.render_sha))errors.push('Missing media');
  check(errors);
  if(!await store.createStudy({study,design,pairs,stimuli,conditions:{},places,media,simulated:simulated?true:undefined}))fail(409,'Study already exists');
  return study.id;
 }
 return {
  list:async()=>await store.listStudies(),
  async create(bundle){
   if(bundle.pairs)return createPairs(bundle);
   const {study,stimuli,conditions,places,media}=bundle;
   check(problems('study',study));
   if(!Array.isArray(stimuli)||!Array.isArray(media))fail(422,'Expected stimuli and media lists');
   const errors=stimuli.flatMap(s=>problems('stimulus',s));
   if(study.status!=='draft'||!study.lists.length||study.lists.some(l=>l.length<2))errors.push('Expected a draft with at least two trials per list');
   if(!Number.isInteger(places)||places<1)errors.push('Places must be a positive integer');
   if(stimuli.length!==study.stimuli.length||study.stimuli.some(id=>!stimuli.some(s=>s?.id===id)))errors.push('Stimuli mismatch');
   for(const m of media)if(!(m?.data instanceof Uint8Array)||sha256(m.data)!==m.sha)errors.push('Media hash mismatch');
   for(const s of stimuli){
    if(!conditions?.[s?.id]||!Object.hasOwn(conditions,s.id))errors.push('Missing condition');
    for(const sha of [s?.render_sha,s?.track_sha])if(sha&&!media.some(m=>m.sha===sha))errors.push('Missing media');
   }
   check(errors);
   if(!await store.createStudy(bundle))fail(409,'Study already exists');
   return study.id;
  },
  async importPredictions(list,id){
   if(!Array.isArray(list)||!list.length)fail(422,'Expected a list of predictions');
   check(list.flatMap((p,i)=>problems('viewer-result',p).map(error=>`Entry ${i+1}: ${error}`)));
   if(id===undefined){
    const matches=(await store.listStudies()).filter(s=>s.status==='draft'&&list.every(p=>s.stimuli?.includes(p.stimulus)));
    if(matches.length!==1)fail(422,'Expected one matching draft. Specify the study.');
    id=matches[0].id;
   }
   const {study,stimuli,predictions}=await get(id),ids=study.stimuli??stimuli.map(s=>s.id);
   if(study.status!=='draft')fail(409,'Study is no longer a draft');
   const errors=[],merged=new Map();
   for(const p of predictions)merged.set(key(p),p);
   list.forEach((p,i)=>{
    if(!ids.includes(p.stimulus))errors.push(`Entry ${i+1}: unknown stimulus`);
    if(!asked(study).includes(p.question))errors.push(`Entry ${i+1}: unknown question`);
    merged.set(key(p),p);
   });
   check(errors);
   if(!await store.setPredictions(id,[...merged.values()],predictions))fail(409,'The study was changed at the same moment. Try again.');
   return id;
  },
  async freeze(id){
   const entry=await get(id);
   check(readiness(entry,library));
   const predictions=sorted(entry.predictions);
   const study={...entry.study,status:'frozen',predictions_sha:hash(predictions),frozen_at:new Date(now()).toISOString()};
   check(problems(contract(study),study));
   if(!await store.freeze(study,predictions,entry.predictions,creditsOf(entry,library)))fail(409,'The study was changed at the same moment. Try again.');
   return unique(predictions.map(p=>p.viewer));
  },
  async close(id){
   if(!await store.close(id))fail(409,'Study must be frozen');
  },
  /** For the welcome page, before anyone has agreed to anything. */
  async about(id){
   return facts(await visible(id));
  },
  async claim(id){
   const entry=await visible(id);
   const time=now(),value=code();
   const result=await store.claim(id,{code:value,handle:randomBytes(16).toString('hex'),now:time,stale:time-staleTime});
   if(result==='closed')fail(409,'Study closed');
   if(result==='full')fail(409,'Study full');
   return {code:value,...facts(entry)};
  },
  async next(value){
   const p=await person(value),{study,stimuli}=await get(p.study);
   active(p,study);
   await store.seen(p.code,now());
   const ids=order(study,p);
   if(paired(study)){
    const pair=position=>position<ids.length?pairView(p.handle+'-'+position):null;
    return {done:p.answered,total:ids.length,pair:pair(p.answered),upcoming:pair(p.answered+1)};
   }
   function trial(position){
    if(position>=ids.length)return null;
    const id=p.handle+'-'+position,path='/api/study/media/'+id;
    const s=stimuli.find(x=>x.id===ids[position]);
    return {id,image:path+'/image',audio:s.track?path+'/audio':null,questions:questions(study,p)};
   }
   // When the check is due it comes before `trial`, which the page can load meanwhile.
   const attention=!p.attention&&p.answered===checkAfter(study,p)?{instruction}:null;
   // Only after the last rating: the same scenes in the same order, picture only.
   const again=p.answered===ids.length?trial(p.recognized):null;
   const recognition=again&&{id:again.id,image:again.image,question:recognitionQuestion,done:p.recognized};
   return {done:p.answered,total:ids.length,attention,trial:trial(p.answered),upcoming:trial(p.answered+1),recognition};
  },
  async media(id,kind){
   const {handle,position}=trialId(id),p=await store.participant({handle});
   if(!p||position>p.answered+1)fail(404,'Unknown trial');
   const {study,stimuli,pairs}=await get(p.study);
   active(p,study);
   const shown=order(study,p)[position];
   let sha;
   if(paired(study)){
    const pair=pairs.find(x=>x.id===shown),left=pair&&leftOf(study.seed,p.code,shown);
    const which=kind==='left'?left:kind==='right'&&left?(left==='edit'?'source':'edit'):null;
    sha=which&&stimuli.find(x=>x.id===pair[which].id)?.render_sha;
   }else{
    const s=stimuli.find(x=>x.id===shown);
    sha=kind==='image'?s?.render_sha:kind==='audio'?s?.track_sha:null;
   }
   const media=sha&&await store.getMedia(sha);
   if(!media)fail(404,'Media unavailable');
   // The library tool removes titles from tracks. This makes sure of it.
   return kind==='audio'?{...media,data:cleanAudio(Buffer.from(media.data)).data}:media;
  },
  async answer(body){
   if(!body||typeof body.id!=='string'||typeof body.code!=='string'||Object.keys(body).some(k=>!['code','id','answers','audio_ok','ms'].includes(k)))fail(422,'Invalid answer');
   const p=await person(body.code),{handle,position}=trialId(body.id);
   if(handle!==p.handle)fail(404,'Unknown trial');
   const {study}=await get(p.study);
   if(paired(study))fail(422,'Invalid answer');
   const {answers,audio_ok,ms}=body,stimulus=order(study,p)[position];
   if(!stimulus)fail(409,'Wrong order');
   const response={participant:p.code,study:p.study,list:p.list,position,stimulus,answers,audio_ok,ms};
   if(problems('response',response).length||Object.keys(answers).length!==study.questions.length||!study.questions.every(q=>Object.hasOwn(answers,q)))fail(422,'Invalid answer');
   // Nobody can finish without a check result. A saved one only goes away with the person, so this needs no transaction.
   if(position>=checkAfter(study,p)&&!p.attention)fail(409,'Wrong order');
   return told(await store.saveAnswer(response,now()),p);
  },
  /** The attention check: {code,choice} or, if the page could not show it or take an answer, {code,technical_error:true}. */
  async attention(body){
   if(!body||typeof body.code!=='string'||Object.keys(body).length!==2||!(Object.hasOwn(body,'choice')?Number.isInteger(body.choice):body.technical_error===true))fail(422,'Invalid answer');
   const p=await person(body.code),{study}=await get(p.study),answer=body.choice??null;
   if(paired(study))fail(422,'Invalid answer');
   const record={study:p.study,participant:p.code,position:checkAfter(study,p),expected,answer,outcome:attentionOutcome(answer,expected)};
   if(problems('attention',record).length)fail(422,'Invalid answer');
   return told(await store.saveAttention(record,now()),p);
  },
  /** The recognition question: {code,id,recognized}. Never changes a rating. */
  async recognize(body){
   if(!body||typeof body.id!=='string'||typeof body.code!=='string'||Object.keys(body).length!==3||!recognitionAnswers.includes(body.recognized))fail(422,'Invalid answer');
   const p=await person(body.code),{handle,position}=trialId(body.id);
   if(handle!==p.handle)fail(404,'Unknown trial');
   if(paired((await get(p.study)).study))fail(422,'Invalid answer');
   return told(await store.saveRecognized({participant:p.code,position,recognized:body.recognized},now()),p);
  },
  /** One answered pair: {code,id,choice,ms}. */
  async choose(body){
   if(!body||typeof body.id!=='string'||typeof body.code!=='string'||Object.keys(body).length!==4)fail(422,'Invalid answer');
   const p=await person(body.code),{position,study}=await pairOf(p,body.id),pair=order(study,p)[position];
   if(!pair)fail(409,'Wrong order');
   const record={study:p.study,participant:p.code,list:p.list,position,pair,left:leftOf(study.seed,p.code,pair),choice:body.choice,ms:body.ms};
   if(problems('choice',record).length)fail(422,'Invalid answer');
   return told(await store.saveChoice(record,now()),p);
  },
  /** The page could not show the pair that is due: {code,id}. Noted once. The person can try again, but not skip it. */
  async failed(body){
   if(!body||typeof body.id!=='string'||typeof body.code!=='string'||Object.keys(body).length!==2)fail(422,'Invalid answer');
   const p=await person(body.code),{position}=await pairOf(p,body.id);
   return told(await store.saveFailed({participant:p.code,position},now()),p);
  },
  /** Whom to credit for the pictures and the music. Only for a person who has finished, and also after the study is closed. */
  async credits(value){
   const p=await person(value),found=await store.credits(p.code);
   if(!found)fail(409,'Not finished');
   return found;
  },
  async withdraw(value){
   if(!await store.withdraw(value.trim().toUpperCase()))fail(404,'Unknown code');
   return true;
  },
  /** @returns {Promise<any>} */
  async export(id){
   const {study,design,places,stimuli,conditions,predictions,pairs,simulated}=await get(id);
   if(study.status!=='draft'&&hash(predictions)!==study.predictions_sha)fail(409,'Prediction hash mismatch');
   const {participants,responses,attention,failed}=await store.results(id);
   if(paired(study))return {...simulated?{simulated}:{},study,design,places,pairs,stimuli:stimuli.map(s=>({...s,predictions:predictions.filter(p=>p.stimulus===s.id)})),
    participants:participants.map(({code,list,dropped,answered})=>({code,list,answered,status:statusOf(study,{list,dropped,answered})})),choices:responses,failed};
   return {study,places,stimuli:stimuli.map(s=>({...s,...conditions[s.id],predictions:predictions.filter(p=>p.stimulus===s.id)})),
    participants:participants.map(({code,list,dropped,answered})=>({code,list,answered,questions:questions(study,{code}),
     status:statusOf(study,{list,dropped,answered})})),responses,attention};
  }
 };
}
const table=rows=>rows.map(row=>row.map(value=>{
  const field=String(value??'');
  return /[",\r\n]/.test(field)?'"'+field.replaceAll('"','""')+'"':field;
 }).join(',')).join('\r\n')+'\r\n';
/** One row per answered pair. The scores are only in the JSON export. */
function pairCsv({study,pairs,participants,choices,failed,simulated=false}){
 return table([['study','participant','status','list','position','pair','scene','optimizer','budget','left','choice','picked','ms','picture_failed','simulated'],
  ...choices.map(c=>{
   const pair=pairs.find(p=>p.id===c.pair),right=c.left==='edit'?'source':'edit';
   return [study.id,c.participant,participants.find(p=>p.code===c.participant).status,c.list,c.position,c.pair,pair.source.scene,pair.optimizer,pair.budget,c.left,c.choice,
    c.choice==='left'?c.left:right,c.ms,failed.some(f=>f.participant===c.participant&&f.position===c.position),simulated];
  })]);
}
/** @param {any} result what `export` returns */
export function csv(result){
 if(paired(result.study))return pairCsv(result);
 const {study,stimuli,participants,responses,attention}=result;
 const viewers=unique(stimuli.flatMap(s=>s.predictions.map(p=>p.viewer))).sort();
 const rows=[['study','participant','status','attention_check','list','position','stimulus','scene','light','sound','track','question','first_question','rating','audio_ok','ms','recognized',
  ...viewers.flatMap(v=>[v+' mean',v+' sd'])]];
 for(const r of responses){
  const person=participants.find(p=>p.code===r.participant),s=stimuli.find(x=>x.id===r.stimulus);
  const check=attention.find(a=>a.participant===r.participant)?.outcome;
  for(const q of person.questions){
   const row=[study.id,r.participant,person.status,check,r.list,r.position,s.id,s.scene,s.light,s.sound,s.track,q,person.questions[0],r.answers[q],r.audio_ok,r.ms,r.recognized];
   for(const v of viewers){
    const repeats=s.predictions.filter(p=>p.viewer===v&&p.question===q);
    if(!repeats.length)row.push('','');
    else{
     const {mean,sd}=spread(repeats[0].dist.map((_,i)=>repeats.reduce((sum,p)=>sum+p.dist[i],0)/repeats.length));
     row.push(mean,sd);
    }
   }
   rows.push(row);
  }
 }
 return table(rows);
}
