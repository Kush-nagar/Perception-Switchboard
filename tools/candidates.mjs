// Writes the candidate edits that tools/scout.mjs picks from, and the unedited silent picture of every scene. Asks no viewer anything.
//
//   node tools/candidates.mjs [--edits 8] [--seed 7] [--out data/scout/set.json] [--viewers gemini,groq] [--questions inviting] [--repeats 3]
//
// Only approved scenes are used. The edits are drawn from the seed: the same seed, scenes and renderer give the same set.
// An edit that the Guard vetoes, or that looks like another one or like the unedited picture, is replaced by the next draw.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {sha256,stimulusId} from '../contracts/index.mjs';
import {isStudyReady} from '../library/ready.mjs';
import {inspect} from '../public/core/features.mjs';
import {clipLimit} from '../public/core/guard.mjs';
import {axes,neutral,toRecipe} from '../public/core/recipe.mjs';
import {render,rendererVersion} from '../public/core/render.mjs';
import {folder,home,manifest} from '../server/study/design.mjs';
import {leastTrials} from '../server/study/picks.mjs';
import {decode,encode} from '../server/study/png.mjs';
import {near} from './scout.mjs';
import {main as score} from './score.mjs';

/** Controls run from -80 to 80 in steps of 5, like the sliders a person would move. */
const draw=(seed,scene,i)=>Object.fromEntries(axes.map(k=>[k,parseInt(sha256(`${seed}:candidate:${scene}:${i}:${k}`).slice(0,12),16)%33*5-80]));

/**
 * ponytail: silent edits of the whole picture. Region light can join once the scenes have approved masks.
 * @param {{library?:string|URL, edits?:number, seed?:number}} [options]
 */
export function buildCandidates({library=home,edits=8,seed=7}={}){
 if(!Number.isInteger(edits)||edits<1)throw Error('--edits must be a whole number above 0');
 if(!Number.isInteger(seed)||seed<0)throw Error('--seed must be a whole number, 0 or more');
 const scenes=manifest(library,'scenes').filter(isStudyReady),stimuli=[],media=new Map();
 if(!scenes.length)throw Error('No approved scenes in the library. Add and approve scenes with tools/library.mjs first.');
 for(const scene of scenes){
  const file=readFileSync(join(folder(library),'scenes',scene.file));
  if(sha256(file)!==scene.sha256)throw Error(scene.id+' sha256 mismatch');
  const image=decode(file),limit=clipLimit(image.rgba),kept=[];
  function add(grade){
   const recipe=toRecipe(grade),rgba=render(image.rgba,recipe);
   if(kept.length&&inspect(rgba).clip*100>limit)return;
   const data=encode({...image,rgba}),render_sha=sha256(data);
   const fields={scene:scene.id,source_sha:scene.sha256,recipe,track:null,track_sha:null,render_sha,renderer:rendererVersion};
   const s={id:stimulusId({id:null,...fields}),...fields};
   if(kept.some(k=>near(k,s)))return;
   kept.push(s);
   media.set(render_sha,data);
  }
  add(neutral);
  for(let i=0;kept.length<=edits;i++){
   if(i===edits*50)throw Error(`${scene.id}: only ${kept.length-1} of ${edits} edits pass the Guard and differ enough. Lower --edits.`);
   add(draw(seed,scene.id,i));
  }
  stimuli.push(...kept);
 }
 return {scenes:scenes.length,stimuli,media};
}

/** @param {string[]} argv @param {{data?:string,library?:string|URL,viewers?:any,log?:(line:string)=>void}} [options] */
export async function main(argv,{data=fileURLToPath(new URL('../data/',import.meta.url)),library=home,viewers=undefined,log=console.log}={}){
 const {values:o}=parseArgs({args:argv,options:{edits:{type:'string',default:'8'},seed:{type:'string',default:'7'},out:{type:'string'},
  viewers:{type:'string',default:'gemini,groq'},questions:{type:'string',default:'inviting'},repeats:{type:'string',default:'3'}}});
 const {scenes,stimuli,media}=buildCandidates({library,edits:Number(o.edits),seed:Number(o.seed)});
 const out=o.out??join(data,'scout','set.json'),dir=join(dirname(out),'media');
 const text=JSON.stringify({stimuli,media:Object.fromEntries([...media.keys()].map(sha=>[sha,`media/${sha}.png`]))},null,1)+'\n';
 // Its predictions may have cost days of viewer calls.
 if(existsSync(out)&&readFileSync(out,'utf8')!==text)throw Error(out+' already holds another set. Name another file with --out.');
 mkdirSync(dir,{recursive:true});
 for(const [sha,png] of media)writeFileSync(join(dir,sha+'.png'),png);
 writeFileSync(out,text);
 log(`${stimuli.length-scenes} edits of ${scenes} approved scenes and the ${scenes} unedited pictures, all silent. Written to ${out}`);
 const least=leastTrials();
 if(scenes<least)log(`Warning: a study needs picks from at least ${least} scenes. Approve more scenes before you spend viewer calls on this set.`);
 log('Nothing was sent to a viewer. Scoring this set would need:');
 const asked=['--set',out,'--viewers',o.viewers,'--questions',o.questions,'--repeats',o.repeats];
 await score([...asked,'--dry-run'],{viewers,log});
 log(`node tools/score.mjs --set "${out}" --viewers ${o.viewers} --questions ${o.questions} --repeats ${o.repeats}`);
 return stimuli;
}
if(import.meta.main)try{await main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
