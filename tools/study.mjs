// Creates, freezes, closes and exports a study. Uses the same database file as the server.
import {DatabaseSync} from 'node:sqlite';
import {parseArgs} from 'node:util';
import {spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openStudyStore} from '../server/study/store.mjs';
import {createStudyEngine,csv} from '../server/study/engine.mjs';
import {buildLightSound} from '../server/study/design.mjs';

const usage=`Usage:
  node tools/study.mjs create --design light-sound [--scenes a,b,...] [--tracks a,b,...] [--seed N] [--places 15]
  node tools/study.mjs import-predictions <file> [--study ID]
  node tools/study.mjs freeze ID | close ID | export ID | list
  node tools/study.mjs count ID    usable people against the target of 40. Shows no ratings and no results.`;
/** Asks the lab, which owns the exclusion rules. The export goes through a pipe, so no file with ratings is written. */
function countPeople(text){
 const run=spawnSync('uv',['run','--quiet','python','-m','switchlab','count','-'],{input:text,encoding:'utf8',maxBuffer:1e8,cwd:fileURLToPath(new URL('../',import.meta.url))});
 if(run.error||run.status)throw Error('Could not count: '+(run.error?.message??run.stderr.trim()));
 return run.stdout.trim();
}
/** @param {string[]} argv */
export async function main(argv,{data=fileURLToPath(new URL('../data/',import.meta.url)),db=join(data,'sessions.db'),library=undefined,log=console.log,counter=countPeople}={}){
 const {values:v,positionals:[command,id,...rest]}=parseArgs({args:argv,allowPositionals:true,options:{
  design:{type:'string'},scenes:{type:'string'},tracks:{type:'string'},seed:{type:'string'},places:{type:'string'},study:{type:'string'}
 }});
 if(rest.length||!['create','import-predictions','freeze','close','list','export','count'].includes(command)||
  Boolean(id)===['create','list'].includes(command))throw Error(usage);
 mkdirSync(data,{recursive:true});
 const connection=new DatabaseSync(db);
 try{
  const engine=createStudyEngine(openStudyStore(connection),{library});
  if(command==='create'){
   if(v.design!=='light-sound')throw Error('Use --design light-sound');
   const bundle=buildLightSound({library,scenes:v.scenes?.split(','),tracks:v.tracks?.split(','),seed:Number(v.seed??7),places:Number(v.places??15)});
   const study=await engine.create(bundle),dir=join(data,'studies',study),file=join(dir,'set.json'),media={};
   mkdirSync(dir,{recursive:true});
   for(const m of bundle.media){
    writeFileSync(join(dir,m.sha),m.data);
    media[m.sha]=m.sha;
   }
   writeFileSync(file,JSON.stringify({stimuli:bundle.stimuli,media}));
   log(study);
   log('node tools/score.mjs --set "'+file+'" --viewers <names>');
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
