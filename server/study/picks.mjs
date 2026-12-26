// A study of the edits that tools/scout.mjs picked, next to the unedited pictures of their scenes. For the second study and later:
// Study 1 is design.mjs and never reads picks. The reason of a pick goes into `conditions`, which only the export for the lab reads.
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {canonical,sha256} from '../../contracts/index.mjs';
import {isStudyReady} from '../../library/ready.mjs';
import {home,manifest,shuffle} from './design.mjs';

/** With fewer trials than this the lab drops a person. */
export function leastTrials(){
 const n=Number(/^min_trials\s*=\s*(\d+)/m.exec(readFileSync(new URL('../../lab/switchlab/exclusions.toml',import.meta.url),'utf8'))?.[1]);
 if(!n)throw Error('lab/switchlab/exclusions.toml names no min_trials');
 return n;
}
/**
 * The checks of lab/switchlab/scout.py, made before anyone has rated anything.
 * @param {any} picks @param {any[]} stimuli
 */
function check(picks,stimuli){
 const chosen=picks?.picks,pool=picks?.pool,sources=picks?.sources,byId=new Map(stimuli.map(s=>[s.id,s]));
 if(!Array.isArray(chosen)||!Array.isArray(pool)||!sources)throw Error('This is not a picks file of tools/scout.mjs');
 if(picks.set_sha!==sha256(canonical(stimuli)))throw Error('The picks were made from another set. Name theirs with --set.');
 const of=reason=>chosen.filter(p=>p.reason===reason).map(p=>p.stimulus),third=Math.floor(chosen.length/3),random=of('random');
 const drawn=shuffle(pool.map(c=>c.stimulus).sort(),picks.seed,'scout-random').slice(0,chosen.length-2*third);
 const scenes=[...new Set(chosen.map(p=>p.scene))].sort();
 if(!third||of('agreement').length!==third||of('disagreement').length!==third||new Set(chosen.map(p=>p.stimulus)).size!==chosen.length||
  canonical(random.sort())!==canonical(drawn.sort())||canonical(Object.keys(sources).sort())!==canonical(scenes)||
  chosen.some(p=>byId.get(p.stimulus)?.scene!==p.scene)||scenes.some(x=>byId.get(sources[x])?.scene!==x))
  throw Error('The picks file was changed after tools/scout.mjs wrote it. Pick again.');
 if([...chosen.map(p=>p.stimulus),...Object.values(sources)].some(id=>byId.get(id).track!==null))throw Error('Picks with sound are not supported yet. Use silent candidates.');
 return scenes;
}
/**
 * Everyone sees every scene once, as one of its picks or unedited.
 * @param {{picks:any, stimuli:any[], load:(sha:string)=>Uint8Array, library?:string|URL, seed?:number, places?:number}} options
 *  stimuli and load come from readSet of tools/score.mjs. places: people per list, 24 lists or more.
 */
export function buildPicks({picks,stimuli,load,library=home,seed=7,places=3}){
 const scenes=check(picks,stimuli),least=leastTrials(),items=manifest(library,'scenes');
 if(scenes.length<least)throw Error(`These picks cover ${scenes.length} scenes, so a person would rate only ${scenes.length} pictures. The exclusion rule drops everyone with fewer than ${least} trials. Pick more edits, or approve more scenes and score new candidates.`);
 const waiting=scenes.filter(x=>!isStudyReady(items.find(i=>i.id===x)));
 if(waiting.length)throw Error('Not ready for a study (incomplete, placeholder or not approved): '+waiting.join(', '));
 const byScene=scenes.map(x=>shuffle([picks.sources[x],...picks.picks.filter(p=>p.scene===x).map(p=>p.stimulus)],seed,'pick-list:'+x));
 // The engine would refuse it too, but only at the freeze, after the draft has been scored.
 const old=scenes.filter(x=>stimuli.some(s=>s.scene===x&&s.source_sha!==items.find(i=>i.id===x).sha256));
 if(old.length)throw Error('The library has a new picture since the candidates were made: '+old.join(', ')+'. Make and score new candidates.');
 // Enough lists to show every picture, and to show those of one scene about equally often.
 const lists=Array.from({length:Math.max(24,...byScene.map(own=>own.length))},(_,k)=>byScene.map(own=>own[k%own.length]));
 const shown=new Set(byScene.flat()),used=stimuli.filter(s=>shown.has(s.id));
 const reasons=new Map(picks.picks.map(p=>[p.stimulus,p.reason]));
 return {
  study:{id:'s'+randomBytes(6).toString('hex'),status:'draft',questions:[picks.question],seed,lists,stimuli:used.map(s=>s.id).sort(),predictions_sha:null,frozen_at:null},
  stimuli:used,places,
  conditions:Object.fromEntries(used.map(s=>[s.id,{light:null,sound:null,reason:reasons.get(s.id)??'unedited'}])),
  media:[...new Set(used.map(s=>s.render_sha))].map(sha=>({sha,type:'image/png',data:load(sha)}))
 };
}
