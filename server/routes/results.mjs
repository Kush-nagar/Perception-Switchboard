// Gives the Results page the report files of the lab and the viewer scorecards. Task T13.
//
//   data/reports/<study>/summary.json   written by: python -m switchlab report
//
//   results/blindness/*.json            finished scorecards of real runs, committed, so that a fresh clone shows them
//   data/scorecards/*.json              the runs of this computer: a newer finished one wins
//
// The panel says which viewers have a row. Nothing of the held-out viewer leaves the server but its name: the Director runs in the same browser.
// Without a report it answers with the report in public/results/sample.mjs: simulated people and simulated viewers.
import {readFileSync,readdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sha256} from '../../contracts/index.mjs';
import sample from '../../public/results/sample.mjs';

const home=fileURLToPath(new URL('../../data/',import.meta.url));
export const committed=fileURLToPath(new URL('../../results/blindness/',import.meta.url));
/** Its run has started and is not finished yet, which a fresh clone cannot know. A finished scorecard replaces this by itself. */
export const begun=['gemini:gemini-helium'];
const only=(from,...keys)=>Object.fromEntries(keys.map(k=>[k,from[k]]));
const each=(from,change)=>Object.fromEntries(Object.entries(from).map(([k,v])=>[k,change(v)]));

/** The parts of a summary.json that the page shows. A list of what may pass, so nothing new in the file gets out by itself. @param {any} s @param {string} [heldOut] id of the viewer that is taken out @param {string[]} [others] ids that may be shown although they come from the same provider */
export function pickReport(s,heldOut,others=[]){
 // By provider, so that a report from before a change of its model is covered too.
 const secret=id=>Boolean(heldOut)&&id.split(':')[0]===heldOut.split(':')[0]&&(id===heldOut||!others.includes(id));
 // The lab writes the largest miss of each viewer, largest first. The page shows the first one of a viewer it may show.
 const pickMiss=q=>{
  const misses=q.failures.filter(f=>!secret(f.viewer)),f=misses[0];
  return f?{...only(f,'viewer','effect','scene','predicted','actual','n_people','n_ratings'),picked_from:misses.reduce((n,x)=>n+x.picked_from,0),
   stimuli:f.stimuli.map(x=>({...only(x,'stimulus','light','sound','track','render_sha','recipe','n_ratings'),
    people:only(q.pictures.find(p=>p.stimulus===x.stimulus)??{},'mean','interval','refused'),
    answers:x.answers.map(a=>only(a,'repeat','mean','sd','dist','reason','place_visible','heard_audio','prompt_version'))}))}:null;
 };
 const open=from=>Object.fromEntries(Object.entries(from).filter(([id])=>!secret(id)));
 return {
  // Anything but a clear "false" counts as made up.
  made_up:{people:s.simulated!==false,viewers:Object.values(s.questions).some(q=>Object.keys(q.scores).some(id=>id.startsWith('fake:')))},
  study:only(s.study,'id','status','frozen_at'),stamp:only(s.stamp,'data_sha256','commit','uncommitted_changes'),notes:s.notes,
  sample:only(s.sample,'people','people_joined','scenes','trials','people_excluded','trials_excluded'),
  effects:s.effects.map(e=>only(e,'question','effect','meaning','primary','estimate','interval','verdict','n_people','n_scenes','n_ratings')),
  questions:each(s.questions,q=>({
   scores:each(open(q.scores),v=>({...only(v,'kind','hears'),spread:v.spread&&only(v.spread,'ratio','interval'),
    shift:each(v.shift,x=>({...only(x,'predicted','actual'),by_scene:x.by_scene.map(p=>only(p,'scene','predicted','actual','n_ratings'))}))})),
   ceiling:{...only(q.ceiling,'half_size','n_people','n_scenes','n_ratings'),error_on_half:open(q.ceiling.error_on_half)},
   failure:pickMiss(q)
  }))
 };
}
/** What the page may know of a scorecard: every probe, but no single answer. @param {any} card */
export const showCard=card=>({...only(card,'started','status','simulated'),answers:card.answers.length,
 probes:card.probes.map(p=>only(p,'id','title','status','finding','ratings'))});
/** Every scorecard in a folder. No folder, no cards. @param {string} folder @returns {any[]} */
export function readFolder(folder){
 let names=[];
 try{names=readdirSync(folder)}catch(e){if(e.code!=='ENOENT')throw e}
 return names.filter(n=>n.endsWith('.json')).map(n=>JSON.parse(readFileSync(join(folder,n),'utf8')));
}
/**
 * `outdated`: the result shown, or every run if there is none, is from earlier questions. A committed one is `current`: a test sees to it.
 * `running`: a run with today's questions is newer than the result shown and not finished.
 * The newest finished scorecard of a viewer, or how far it is. The scores of an unfinished run stay on the server.
 * The page calls these results real, so a simulated scorecard never counts.
 * @param {{id:string, outdated?:boolean, today?:{started:string,finished:boolean}[], apart?:boolean}} viewer as the panel names it @param {any[]} cards
 */
export function stateOf({id,outdated=false,today=[],apart=false},cards){
 const done=cards.filter(c=>c.viewer===id&&c.finished&&c.simulated===false).sort((a,b)=>a.started<b.started?-1:1).at(-1);
 return {id,...(apart?{apart}:{}),card:done?showCard(done):null,running:today.some(r=>!r.finished&&(!done||r.started>done.started))||(!done&&begun.includes(id)),
  outdated:done?!done.current&&!today.some(r=>r.started===done.started):outdated};
}
/**
 * One row per viewer. The role "apart": compared with people like the others, but never in the Director or the panel. None of `scores` may be of the held-out viewer.
 * @param {any} rules @param {{id:string, card:any, apart?:boolean}[]} scores @param {string|undefined} heldOut
 */
export function viewerRows(rules,scores,heldOut){
 return [{id:'rules:baseline',role:'rules',card:rules},
  // The made-up viewer is for tests and the local one is optional, so nobody misses them.
  ...scores.filter(v=>!v.id.startsWith('fake:')&&(v.card||!v.id.startsWith('ollama:'))).map(({apart,...v})=>({...v,role:apart?'apart':'panel'})),
  ...(heldOut?[{id:heldOut,role:'held-out',card:null}]:[])];
}
/** Where the pictures and sounds of a study are: hash to file, and the sound of each stimulus. */
function mediaOf(folder,study){
 for(const at of ['studies/'+study,'simulated']){
  try{
   const file=join(folder,at,'set.json'),set=JSON.parse(readFileSync(file,'utf8'));
   return {files:new Map(Object.entries(set.media).map(([sha,name])=>[sha,join(dirname(file),name)])),
    sounds:new Map(set.stimuli.map(s=>[s.id,s.track_sha]))};
  }catch{/* not there: the page says that there is nothing to show */}
 }
 return {files:new Map(),sounds:new Map()};
}
/** The file, only if it still is the one that was in the study. */
function load(media,sha){
 try{const data=readFileSync(media.files.get(sha));return sha256(data)===sha?data:null}catch{return null}
}
/** The report to show: the newest real one, else the newest simulated one, else the sample. */
function newest(folder,heldOut,others){
 const found=[],problems=[];
 let names=[];
 try{names=readdirSync(join(folder,'reports'),{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name)}catch(e){if(e.code!=='ENOENT')throw e}
 for(const name of names){
  let report;
  try{
   const file=JSON.parse(readFileSync(join(folder,'reports',name,'summary.json'),'utf8'));
   if(Object.values(file.questions).some(q=>!('failures' in q))){problems.push('The report '+name+' was made by an older version of the lab, which did not write the largest miss of each viewer. Make the report again to show it.');continue}
   report=pickReport(file,heldOut,others);
  }
  catch(e){if(e.code!=='ENOENT')problems.push('The report '+name+' could not be read, so it is not shown.');continue}
  // Nobody looks at the main result while people can still take part.
  if(!report.made_up.people&&report.study.status!=='closed')problems.push('Study '+report.study.id+' was still open when its report was made. Close it, then export it and make the report again.');
  else found.push(report);
 }
 const time=r=>r.study.frozen_at??'';
 const made=r=>Number(r.made_up.people)*2+Number(r.made_up.viewers);
 found.sort((a,b)=>made(a)-made(b)||(time(a)<time(b)?1:-1));
 return {report:found[0]??null,problems};
}
/** The rows of the blindness suite. Only viewers that the panel names are looked up, and the panel never names the held-out one. @param {{scores:()=>any[], heldOut:string|null}} panel @param {any[]} cards */
export const blindness=(panel,cards)=>viewerRows(stateOf({id:'rules:baseline'},cards).card,panel.scores().map(v=>stateOf(v,cards)),panel.heldOut??undefined);
/** Everything the page needs. @param {{scores:()=>any[], heldOut:string|null, others?:string[]}} panel @param {string} [folder] @param {string} [published] */
export function readResults(panel,folder=home,published=committed){
 const heldOut=panel.heldOut??undefined,{report,problems}=newest(folder,heldOut,panel.others);
 const real=readFolder(published).map(c=>({...c,current:true}));
 let rows;
 // The message of the error names a file, which can be one of the held-out viewer.
 try{rows=blindness(panel,[...real,...readFolder(join(folder,'scorecards'))])}
 catch{
  problems.push('A scorecard could not be read, so no scores of AI viewers are shown.');
  rows=viewerRows(stateOf({id:'rules:baseline'},real).card,[],heldOut);
 }
 const shown=report??structuredClone(sample.report),wanted=new Map();
 if(report){
  const media=mediaOf(folder,report.study.id);
  for(const q of Object.values(report.questions))for(const s of q.failure?.stimuli??[]){
   for(const [kind,sha] of [['image',s.render_sha],['audio',media.sounds.get(s.stimulus)]]){
    if(!sha||!media.files.has(sha)||!load(media,sha))continue;
    wanted.set(sha,media);s[kind]='/api/results/media/'+sha;
   }
  }
 }
 return {body:{report:shown,viewers:rows,blank:sample.blank,problems},media:sha=>wanted.has(sha)?load(wanted.get(sha),sha):null};
}
const typeOf=b=>b.toString('latin1',1,4)==='PNG'?'image/png':b.toString('latin1',0,4)==='RIFF'?'audio/wav':'audio/mpeg';
/** @param {import('../http.mjs').Context} context @returns {import('../http.mjs').Handler} */
export default ({panel},folder=home,published=committed)=>async({method,url,send})=>{
 if(method!=='GET'||!/^\/api\/results(\/media\/[0-9a-f]{64})?$/.test(url))return;
 const {body,media}=readResults(panel,folder,published);
 if(url==='/api/results')return send(200,body);
 const data=media(url.split('/').at(-1));
 return data?send(200,data,typeOf(data)):send(404,{error:'No such picture or sound'});
};
