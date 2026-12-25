// The rules baseline in the shape of a viewer, so that it goes through the same suite. It is no AI and never joins the panel.
import {problems,spread} from '../../../contracts/index.mjs';
import {neutral} from '../../../public/core/recipe.mjs';
import {evaluate} from '../../../public/core/rules.mjs';
import {readPng} from './pictures.mjs';

export const rulesViewer={
 name:'rules',id:'rules:baseline',hears:true,per_day:Infinity,left:()=>Infinity,
 /** It "hears" by reading the track label, which no AI viewer is ever sent. */
 async ask({stimulus,image,question='inviting',repeat=0}){
  const cue=!stimulus.track?0:stimulus.track.startsWith('calm')?1:-1;
  const {score}=evaluate(readPng(image).rgba,neutral,cue,null);
  // One number, not a distribution: split over the two ratings around it, so that the mean is the score.
  const dist=Array(10).fill(0),low=Math.min(9,Math.floor(score)),up=Math.round((score-low)*100);
  dist[low-1]=100-up;dist[low]=up;
  const r={stimulus:stimulus.id,viewer:this.id,heard_audio:stimulus.track_sha!==null,prompt_version:'none',repeat,question,dist,...spread(dist),
   // It has no way to say that there is no place, and rates every picture as one.
   place_visible:true,reason:'Average brightness, warmth, color and contrast, plus the track label. It cannot tell whether a place is there.',ms:0,cached:false};
  const wrong=problems('viewer-result',r);
  if(wrong.length)throw Error(wrong.join('; '));
  return r;
 }
};
