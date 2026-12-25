// The renderer: a global grade, then region light through masks.
import {legal,legalRecipe} from './recipe.mjs';
export const rendererVersion='2.0.0'; // part of every stimulus id

// Only pointwise changes are allowed. No pixel can be sampled from another location.
export const grade=(src,g)=>graded(src,g,new Uint8ClampedArray(src));
/** @template {Uint8ClampedArray|Float64Array} T @param {T} dest a copy of src @returns {T} */
function graded(src,g,dest) {
  if (!legal(g)) throw new Error('Invalid grade');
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

/** The mask in the pixels of a decoded mask PNG. @param {ArrayLike<number>} rgba */
export const maskFrom=rgba=>Uint8Array.from({length:rgba.length/4},(_,i)=>rgba[i*4]);

/**
 * Applies a version 2 recipe. Region light works like the global light and heat, scaled by the mask at the same pixel.
 * A recipe that names a mask the scene does not have is refused, never half rendered.
 * @param {ArrayLike<number>} src RGBA pixels
 * @param {any} recipe
 * @param {Record<string,Uint8Array|Uint8ClampedArray>} [masks] by name, one byte per pixel of src: 0 is untouched, 255 is full strength
 */
export function render(src,recipe,masks={}){
  if(!legalRecipe(recipe))throw new Error('Invalid recipe');
  if(!recipe.regions.length)return grade(src,recipe.global);
  const n=src.length/4;
  const regions=recipe.regions.map(({mask,light,heat})=>{
    if(!Object.hasOwn(masks,mask))throw new Error('This scene has no mask named '+mask);
    const at=masks[mask];
    if(at.BYTES_PER_ELEMENT!==1||at.length!==n)throw new Error('Mask '+mask+' does not fit the picture');
    return {at,heat:heat/255,gain:Float64Array.from({length:256},(_,m)=>2**(light*m/255/102))};
  });
  // Not rounded or clipped before the regions, so darkening a region brings back what the global grade would clip.
  const px=graded(src,recipe.global,Float64Array.from(src));
  for(const {at,heat,gain} of regions)for(let p=0,i=0;p<n;p++,i+=4){
    const m=at[p];
    if(!m)continue;
    const h=heat*m,e=gain[m];
    px[i]=px[i]*e*(1+h*.0037)+h*.09;
    px[i+1]*=e;
    px[i+2]=px[i+2]*e*(1-h*.0037)-h*.09;
  }
  return new Uint8ClampedArray(px);
}
