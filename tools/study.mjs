// Creates, freezes, closes and exports a study. Uses the same database file as the server.
import {DatabaseSync} from 'node:sqlite';
import {parseArgs} from 'node:util';
import {spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openStudyStore} from '../server/study/store.mjs';
import {createStudyEngine,csv} from '../server/study/engine.mjs';
import {buildLightSound} from '../server/study/design.mjs';
import {buildPairs,designs,repeatsText} from '../server/study/pairs.mjs';
import {buildPicks} from '../server/study/picks.mjs';
import {readSet} from './score.mjs';

const usage=`Usage:
  node tools/study.mjs create --design light-sound [--scenes a,b,...] [--tracks a,b,...] [--seed N] [--places 15]
  node tools/study.mjs create --design picks [--picks data/scout/picks.json] [--set data/scout/set.json] [--seed N] [--places 3]
                           a later study from the picks of tools/scout.mjs. Never Study 1.
  node tools/study.mjs create --design pairs [--pairs data/pressure/pairs.json] [--seed N] [--places 1]
                           Study 2: a scene next to its edit. Places are per list. With 12 scenes there are 72 lists,
                           so 72 places for the 60 usable people of the plan. The file is the one tools/pressure.mjs writes:
                           {"design":"B" or "A","pairs":[Pair, ...],"media":{"<render_sha>":"path from the file"}}
  node tools/study.mjs import-predictions <file> [--study ID]
  node tools/study.mjs freeze ID | close ID | export ID | list
  node tools/study.mjs count ID    usable people against the target. Shows no ratings and no results.`;
/** Asks the lab, which owns the exclusion rules. The export goes through a pipe, so no file with ratings is written. */
function countPeople(text){
 const run=spawnSync('uv',['run','--quiet','python','-m','switchlab','count','-'],{input:text,encoding:'utf8',maxBuffer:1e8,cwd:fileURLToPath(new URL('../',import.meta.url))});
 if(run.error||run.status)throw Error('Could not count: '+(run.error?.message??run.stderr.trim()));
 return run.stdout.trim();
}
/** @param {string[]} argv */
export async function main(argv,{data=fileURLToPath(new URL('../data/',import.meta.url)),db=join(data,'sessions.db'),library=undefined,log=console.log,counter=countPeople}={}){
 const {values:v,positionals:[command,id,...rest]}=parseArgs({args:argv,allowPositionals:true,options:{
  design:{type:'string'},scenes:{type:'string'},tracks:{type:'string'},seed:{type:'string'},places:{type:'string'},study:{type:'string'},
  picks:{type:'string'},set:{type:'string'},pairs:{type:'string'}
 }});
 if(rest.length||!['create','import-predictions','freeze','close','list','export','count'].includes(command)||
  Boolean(id)===['create','list'].includes(command))throw Error(usage);
 /** @param {typeof v} o */
 function picked(o){
  const picks=JSON.parse(readFileSync(o.picks??join(data,'scout','picks.json'),'utf8'));
  const bundle=buildPicks({picks,...readSet(o.set??join(data,'scout','set.json')),library,seed:Number(o.seed??7),places:Number(o.places??3)});
  if(picks.simulated)log('SIMULATED predictions chose these picks. This draft is for testing only.');
  return bundle;
 }
 /** @param {typeof v} o */
 function paired(o){
  const file=o.pairs??join(data,'pressure','pairs.json'),{design,pairs,media,simulated}=JSON.parse(readFileSync(file,'utf8'));
  const load=sha=>{
   if(!Object.hasOwn(media??{},sha))throw Error('The pairs file names no media for '+sha);
   return readFileSync(resolve(dirname(file),media[sha]));
  };
  const bundle=buildPairs({design,pairs,load,library,seed:Number(o.seed??7),places:Number(o.places??1),simulated:!!simulated});
  if(simulated)log('SIMULATED edits. This draft is for testing only.');
  return bundle;
 }
 mkdirSync(data,{recursive:true});
 const connection=new DatabaseSync(db);
 try{
  const engine=createStudyEngine(openStudyStore(connection),{library});
  if(command==='create'){
   const own={'light-sound':['scenes','tracks'],picks:['picks','set'],pairs:['pairs']},scout=v.design==='picks';
   if(!Object.hasOwn(own,v.design??''))throw Error('Use --design light-sound, --design picks or --design pairs');
   const other=Object.entries(own).flatMap(([design,options])=>design===v.design?[]:options);
   if(other.some(k=>v[k]!==undefined))throw Error(`--${other.join(' and --')} do not belong to --design ${v.design}`);
   const bundle=scout?picked(v):v.design==='pairs'?paired(v):buildLightSound({library,scenes:v.scenes?.split(','),tracks:v.tracks?.split(','),seed:Number(v.seed??7),places:Number(v.places??15)});
   const study=await engine.create(bundle),dir=join(data,'studies',study),file=join(dir,'set.json'),media={};
   mkdirSync(dir,{recursive:true});
   for(const m of bundle.media){
    writeFileSync(join(dir,m.sha),m.data);
    media[m.sha]=m.sha;
   }
   writeFileSync(file,JSON.stringify({stimuli:bundle.stimuli,media}));
   log(study);
   if(scout)log('A draft from the picks of the Scout, for a study after Study 1. Study 1 keeps its own design. The reason of each pick stays on the server.');
   if(v.design==='pairs'){
    const {design}=/** @type {any} */(bundle),{budgets,optimizers}=designs[design];
    log(`Design ${design}: ${budgets.length*optimizers.length} versions of every scene, budgets ${budgets.join(', ')} against ${optimizers.join(', ')}.`);
    log(repeatsText(new Set(bundle.stimuli.map(s=>s.scene)).size,design));
    log(`${bundle.study.lists.length} lists of ${bundle.study.lists[0].length} pairs, places for ${bundle.study.lists.length*bundle.places} people.`);
    log('Before the freeze it needs scores from every viewer the edits were made for and from the held-out viewer. Import them with --study '+study+'. tools/pressure.mjs writes them as predictions.json.');
   }
   log('node tools/score.mjs --set "'+file+'" --viewers <names>'+(scout?' --questions '+bundle.study.questions.join(','):''));
  }else if(command==='import-predictions'){
   log(await engine.importPredictions(JSON.parse(readFileSync(id,'utf8')),v.study));
  }else if(command==='freeze'){
   const viewers=await engine.freeze(id);
   log('Frozen viewers: '+viewers.join(', '));
   if(viewers.some(x=>x.startsWith('fake:')))log('Warning: simulated predictions from a fake viewer');
  }else if(command==='close'){
   await engine.close(id);
   log('Closed '+id);
  }else if(command==='list'){
   for(const s of await engine.list())log(s.id+' '+s.status);
  }else if(command==='count'){
   log(counter(JSON.stringify(await engine.export(id))));
  }else{
   const result=await engine.export(id),dir=join(data,'exports'),base=join(dir,'ratings-'+id);
   mkdirSync(dir,{recursive:true});
   writeFileSync(base+'.csv',csv(result));
   writeFileSync(base+'.json',JSON.stringify(result,null,2));
   log(base+'.csv and .json hold participant data');
  }
 }finally{connection.close()}
}
if(import.meta.main)try{await main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
