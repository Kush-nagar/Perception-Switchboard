// The renderer. Region light with masks: task T09.
import {legal,legalRecipe} from './recipe.mjs';
export const rendererVersion='2.0.0'; // part of every stimulus id

// Only pointwise changes are allowed. No pixel can be sampled from another location.
export function grade(src,g) {
  if (!legal(g)) throw new Error('Invalid grade');
  const dest = new Uint8ClampedArray(src);
  const exp = 2**(g.light/102), sat=1+g.color/100, contrast=1+g.contrast/180;
  const warm=g.heat*0.0037;
  for (let i=0;i<src.length;i+=4) {
    const y=src[i]*.2126+src[i+1]*.7152+src[i+2]*.0722;
    const base=(y*exp-96)*contrast+96, scale=sat*exp*contrast;
    dest[i]=(base+(src[i]-y)*scale)*(1+warm)+g.heat*.09;
    dest[i+1]=base+(src[i+1]-y)*scale;
    dest[i+2]=(base+(src[i+2]-y)*scale)*(1-warm)-g.heat*.09;
  }
  return dest;
}

/** Applies a version 2 recipe. */
export function render(src,recipe){
  if(!legalRecipe(recipe))throw new Error('Invalid recipe');
  // Refuse rather than render a recipe without the light it asks for.
  if(recipe.regions.length)throw new Error('Region light is not built yet (task T09)');
  return grade(src,recipe.global);
}
