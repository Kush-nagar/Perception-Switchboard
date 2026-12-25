// Study 1: 12 scenes x (warm, cold) x (calm, tense) = 48 stimuli in four balanced lists.
import {randomInt} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sha256,stimulusId} from '../../contracts/index.mjs';
import {isStudyReady} from '../../library/ready.mjs';
import {toRecipe} from '../../public/core/recipe.mjs';
import {render,rendererVersion} from '../../public/core/render.mjs';
import {decode,encode} from './png.mjs';

// Welcoming and Eerie presets of build 0.1. Kushagra checks them by eye at G5.
export const warm={light:35,heat:55,color:12,contrast:-15};
export const cold={light:-42,heat:-64,color:-38,contrast:32};
export const home=new URL('../../library/',import.meta.url);
export const folder=root=>root instanceof URL?fileURLToPath(root):root;
export const manifest=(root,kind)=>JSON.parse(readFileSync(join(folder(root),kind,'manifest.json'),'utf8')).items;

/** @template T @param {T[]} items */
export function shuffle(items,seed,salt){
 const out=items.slice();
 for(let i=out.length-1;i>0;i--){
  const j=parseInt(sha256(`${seed}:${salt}:${i}`).slice(0,12),16)%(i+1);
  [out[i],out[j]]=[out[j],out[i]];
 }
 return out;
}
/** @param {{library?:string|URL,scenes?:string[],tracks?:string[],seed?:number,places?:number}} [options] */
export function buildLightSound({library=home,scenes,tracks,seed=7,places=10}={}){
 const media=new Map(),stimuli=[],conditions={},lists=[[],[],[],[]];
 function select(kind,ids){
  const items=manifest(library,kind);
  // Decided by Kushagra: scenes must be ready from the start, so the demo scenes store and coast stay out. Placeholder tracks may fill a draft.
  const usable=x=>kind==='tracks'||isStudyReady(x);
  const chosen=ids?ids.map(id=>items.find(x=>x.id===id)):items.filter(usable);
  if(chosen.includes(undefined))throw Error('Unknown item in '+kind);
  const waiting=chosen.filter(x=>!usable(x));
  if(waiting.length)throw Error('Not ready for a study (incomplete, placeholder or not approved): '+waiting.map(x=>x.id).join(', '));
  if(new Set(chosen.map(x=>x.id)).size!==chosen.length)throw Error('Repeated item in '+kind);
  return chosen;
 }
 const pictures=select('scenes',scenes),sounds=select('tracks',tracks);
 const calm=sounds.filter(x=>x.cue==='calm'),tense=sounds.filter(x=>x.cue==='tense');
 if(pictures.length!==12||sounds.length!==6||calm.length!==3||tense.length!==3)
  throw Error(`Need 12 approved scenes and 3 calm and 3 tense tracks. Found ${pictures.length} approved scenes, ${sounds.length} tracks (${calm.length} calm, ${tense.length} tense).`);
 function read(kind,item){
  const data=readFileSync(join(folder(library),kind,item.file));
  if(sha256(data)!==item.sha256)throw Error(item.id+' sha256 mismatch');
  return data;
 }
 for(const item of sounds)media.set(item.sha256,{sha:item.sha256,type:'audio/mpeg',data:read('tracks',item)});
 shuffle(pictures,seed,'scenes').forEach((scene,i)=>{
  const image=decode(read('scenes',scene)),ids=[];
  for(const [light,grade] of Object.entries({warm,cold})){
   const recipe=toRecipe(grade),data=encode({...image,rgba:render(image.rgba,recipe)});
   const render_sha=sha256(data);
   media.set(render_sha,{sha:render_sha,type:'image/png',data});
   for(const track of [calm[i%3],tense[i%3]]){
    const fields={scene:scene.id,source_sha:scene.sha256,recipe,track:track.id,track_sha:track.sha256,render_sha,renderer:rendererVersion};
    const id=stimulusId({id:null,...fields});
    stimuli.push({id,...fields});
    conditions[id]={light,sound:track.cue};
    ids.push(id);
   }
  }
  lists.forEach((list,k)=>list.push(ids[(i+k)%4]));
 });
 const alphabet='abcdefghijklmnopqrstuvwxyz0123456789';
 const id='s'+Array.from({length:11},()=>alphabet[randomInt(alphabet.length)]).join('');
 const study={id,status:'draft',questions:['inviting','bright'],seed,lists,stimuli:stimuli.map(x=>x.id),predictions_sha:null,frozen_at:null};
 return {study,stimuli,conditions,places,media:[...media.values()]};
}
