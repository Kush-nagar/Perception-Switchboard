// Sends one real request per configured model. You run it, with your own keys:
//
//   node tools/live-check.mjs [names, for example gemini,groq]
//
// The names are those in server/viewers/config.json: openrouter is the held-out viewer, omni the second one on OpenRouter.
// It shows the store photo, plus a generated beep to viewers that hear. Nothing is cached; each request counts toward the daily cap.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sha256,stimulusId} from '../contracts/index.mjs';
import {neutral,toRecipe} from '../public/core/recipe.mjs';
import {rendererVersion} from '../public/core/render.mjs';
import {loadViewers} from '../server/viewers/index.mjs';
import {pictures} from '../server/viewers/probes/pictures.mjs';

/** Two seconds of a quiet 440 Hz tone as WAV. */
export function beep(rate=16000,seconds=2){
 const n=rate*seconds,b=Buffer.alloc(44+n*2);
 b.write('RIFF');b.writeUInt32LE(36+n*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
 b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*440*i/rate)*6000),44+i*2);
 return b;
}
/** @returns {Promise<boolean>} true when at least one model was asked and every asked one answered */
export async function main(argv,{viewers=undefined,log=console.log}={}){
 // One request each: a rate limit is reported, not waited out.
 viewers??=loadViewers({maxWait:0});
 const names=argv.length?argv.join(',').split(','):Object.keys(viewers).filter(n=>n!=='fake');
 for(const n of names)if(!Object.hasOwn(viewers,n))throw Error('Unknown viewer '+n+'. Configured: '+Object.keys(viewers).join(', '));
 const webp=readFileSync(new URL('../public/media/store.webp',import.meta.url)),audio=beep();
 let ok=0,bad=0;
 const thinking=v=>v.reasoning?` Reasoning ${JSON.stringify(v.reasoning)}, tokens spent on it: ${v.reasoned()??'not reported'}.`:'';
 for(const n of names){
  // NVIDIA lists PNG and JPEG only.
  const v=viewers[n],image=v.budget==='openrouter'?pictures().photo:webp;
  const fields={scene:'store',source_sha:sha256(image),recipe:toRecipe(neutral),track:'beep',track_sha:sha256(audio),render_sha:sha256(image),renderer:rendererVersion};
  const stimulus={id:stimulusId(/** @type {any} */(fields)),...fields};
  try{
   const r=await v.ask({stimulus,image,audio,fresh:true,tries:1});ok++;
   log(`OK    ${n} (${v.id}) in ${r.ms} ms. Place visible: ${r.place_visible}. Heard sound: ${r.heard_audio}. Mean ${r.mean}, spread ${r.sd}. "${r.reason}"`+thinking(v));
  }catch(e){
   if(!e.kind)throw e;
   if(e.kind==='setup')log(`SKIP  ${n} (${v.id}): ${e.message}`);
   else{bad++;log(`FAIL  ${n} (${v.id}): ${e.message}${e.kind==='failed'?'.'+thinking(v):''}`)}
  }
 }
 return ok>0&&!bad;
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 try{if(!await main(process.argv.slice(2)))process.exitCode=1}
 catch(e){console.error(e.message);process.exitCode=1}
}
