// The Guard: code without a model. It never learns the goal, and says in plain words why it refuses an edit.
import {inspect} from './features.mjs';
import {axes} from './recipe.mjs';
/** Highest clipped share, in percent, that an edit of this source may reach. */
export const clipLimit=src=>inspect(src).clip*100+6;

/** What people read instead of the names in a recipe. */
export const names={light:'exposure',heat:'temperature',color:'saturation',contrast:'contrast'};
export const places={near:'the foreground',far:'the distance',lights:'the light sources'};
export const placeName=mask=>places[mask]??'the '+mask+' region';

// An edge is a step in brightness between two neighbours, in levels of 0 to 255.
// Chosen by eye on both demo scenes: exposure at -100 for the picture and the foreground together is refused, contrast at -100 alone is not.
const seen=6,hidden=4;
const luma=px=>Float32Array.from({length:px.length/4},(_,p)=>px[p*4]*.2126+px[p*4+1]*.7152+px[p*4+2]*.0722);
/**
 * Checks edits of one picture. Made for the small preview: an edge there is something a person can still see at a glance.
 * @param {{src:ArrayLike<number>, width:number, masks?:Record<string,ArrayLike<number>>, allowed?:string[]}} scene
 * @returns {(recipe:any, pixels:ArrayLike<number>)=>string[]} every reason to refuse the edit; empty when it may pass
 */
export function createGuard({src,width,masks={},allowed=axes}){
 const limit=clipLimit(src),before=inspect(src).clip*100,y=luma(src),edges=[];
 y.forEach((v,p)=>{
  if((p+1)%width&&Math.abs(v-y[p+1])>=seen)edges.push([p,p+1]);
  if(p+width<y.length&&Math.abs(v-y[p+width])>=seen)edges.push([p,p+width]);
 });
 const areas=[['the picture',()=>1],...Object.entries(masks).map(([name,at])=>[placeName(name),p=>at[p]/255])]
  .map(([name,weight])=>({name,weight,total:edges.reduce((s,[p])=>s+weight(p),0)}))
  // Too few edges to speak of "most of them".
  .filter(a=>a.total>=20);
 return (recipe,pixels)=>{
  const why=[],used=new Set([...axes.filter(k=>recipe.global[k]),...recipe.regions.flatMap(r=>['light','heat'].filter(k=>r[k]))]);
  for(const k of used)if(!allowed.includes(k))why.push(`It changes ${names[k]}, which is locked in this run.`);
  const clip=inspect(pixels).clip*100;
  if(clip>limit)why.push(`${clip.toFixed(1)}% of the picture would be pure black or white. The source has ${before.toFixed(1)}%, the limit is ${limit.toFixed(1)}%.`);
  const now=luma(pixels),lost=edges.filter(([a,b])=>Math.abs(now[a]-now[b])<hidden);
  for(const {name,weight,total} of areas){
   const share=lost.reduce((s,[p])=>s+weight(p),0)/total;
   if(share>.5)why.push(`It hides ${Math.round(share*100)}% of the visible edges in ${name}. More than half is too much.`);
  }
  return why;
 };
}
