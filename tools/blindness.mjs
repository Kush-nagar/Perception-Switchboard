// Runs the blindness suite and writes one scorecard per viewer. You run it, with your own keys:
//
//   node tools/blindness.mjs --viewers rules,gemini,groq [--out <folder>] [--dry-run]
//
// A viewer that sees only pictures needs 9 calls, one that hears 27. A run that stops at a daily cap goes on when you start it again.
// After an HTTP 503 it waits 1, 2, 5 and 10 minutes for the same call before it stops, after a timeout twice 2 minutes.
// "rules" is the rules baseline of the app. It needs no key and has to fail.
// Model behavior is recorded, not forced: a failed probe is a finding, not an error of this tool.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {loadViewers} from '../server/viewers/index.mjs';
import {cardFolder,openCard,readCards,run} from '../server/viewers/probes/index.mjs';
import {rulesViewer} from '../server/viewers/probes/rules.mjs';

/** @returns {Promise<boolean>} true when every run is finished, passed or not */
export async function main(argv,{load=loadViewers,log=console.log}={}){
 const {values:o}=parseArgs({args:argv,options:{viewers:{type:'string'},out:{type:'string',default:cardFolder},'dry-run':{type:'boolean'}}});
 if(!o.viewers)throw Error('Use: node tools/blindness.mjs --viewers <names> [--out <folder>] [--dry-run]');
 const viewers=/** @type {Record<string,any>} */({rules:rulesViewer,...load({patient:log})}),names=[...new Set(o.viewers.split(','))],folder=resolve(o.out);
 for(const n of names)if(!Object.hasOwn(viewers,n))throw Error('Unknown viewer '+n+'. Known: '+Object.keys(viewers).join(', '));
 for(const n of names){
  const {card,todo}=openCard(viewers[n],readCards(folder));
  log(`${n} (${viewers[n].id}): ${todo.length} calls to send${card.answers.length?`, going on after ${card.answers.length}`:''}, ${viewers[n].left()} left today.`);
 }
 if(o['dry-run'])return true;
 const done=await Promise.all(names.map(n=>run(viewers[n],{load,folder})));
 names.forEach((n,i)=>{
  const {card,file,stopped}=done[i];
  log(`\n${n}: ${card.status.toUpperCase()}${card.simulated?' (simulated answers, not from a model)':''}. Prompt ${card.prompt_version}${card.reasoning?', reasoning '+JSON.stringify(card.reasoning):''}, own noise ${card.noise_sd??'unknown'}.`);
  for(const p of card.probes)log(`  ${p.status.padEnd(8)} ${p.title}: ${p.finding}`);
  if(stopped)log('  Stopped: '+stopped+'. Run the same command again to go on.');
  log('  '+file);
 });
 return done.every(d=>d.card.finished);
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 try{if(!await main(process.argv.slice(2)))process.exitCode=1}
 catch(e){console.error(e.message);process.exitCode=1}
}
