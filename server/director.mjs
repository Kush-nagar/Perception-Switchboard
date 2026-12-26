// What the Director needs outside the browser: a scene of the library with its masks, and AI viewers as an engine.
// Used by the Studio route and by command line tools. The viewers always come from a panel, so the held-out viewer cannot get in.
//
//   const scene=openScene('store'),panel=createPanel(loadViewers());
//   const run=await direct({...scene.small,goal:'Welcoming',budget:8,engine:viewerEngine({panel,scene})});
//   const {stimulus,image}=scene.render(run.best.recipe);
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {sha256,stimulusId} from '../contracts/index.mjs';
import {maskFrom,render,rendererVersion} from '../public/core/render.mjs';
import {noPlace} from '../public/core/search.mjs';
import {folder,home,manifest} from './study/design.mjs';
import {decode,encode} from './study/png.mjs';

/** Averages blocks of pixels. The browser scales its preview itself, so the last digits of a rules score can differ. */
function shrink({width,height,rgba},to){
 const w=Math.min(to,width),h=Math.max(1,Math.round(height*w/width)),out=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const x0=Math.floor(x*width/w),x1=Math.floor((x+1)*width/w),y0=Math.floor(y*height/h),y1=Math.floor((y+1)*height/h),sum=[0,0,0,0];
  for(let b=y0;b<y1;b++)for(let a=x0;a<x1;a++)for(let k=0;k<4;k++)sum[k]+=rgba[(b*width+a)*4+k];
  for(let k=0;k<4;k++)out[(y*w+x)*4+k]=sum[k]/((x1-x0)*(y1-y0));
 }
 return {width:w,height:h,rgba:out};
}

/** @param {string} id @param {{library?:string|URL}} [options] @returns a scene of the library, approved or not. Throws when a file has changed since it was listed. */
export function openScene(id,{library=home}={}){
 const item=manifest(library,'scenes').find(s=>s.id===id);
 if(!item)throw Error('No scene named '+id+' in the library');
 const read=(kind,{file,sha256:sha})=>{
  const data=readFileSync(join(folder(library),kind,file));
  if(sha256(data)!==sha)throw Error(file+' sha256 mismatch');
  return decode(data);
 };
 const picture=read('scenes',item),listed=(item.masks??[]).map(m=>[m.name,read('masks',m)]),tiny=shrink(picture,256);
 const masks=Object.fromEntries(listed.map(([name,image])=>[name,maskFrom(image.rgba)]));
 return {
  id,
  /** The preview for direct(): {src,width,masks}. */
  small:{src:tiny.rgba,width:tiny.width,masks:Object.fromEntries(listed.map(([name,image])=>[name,maskFrom(shrink(image,256).rgba)]))},
  /** The full silent picture as a Stimulus and its PNG. */
  render(recipe){
   const image=encode({...picture,rgba:render(picture.rgba,recipe,masks)});
   const fields={scene:id,source_sha:item.sha256,recipe,track:null,track_sha:null,render_sha:sha256(image),renderer:rendererVersion};
   return {stimulus:{id:stimulusId({id:null,...fields}),...fields},image};
  }
 };
}

const round=x=>Math.round(x*100)/100;
/**
 * The whole panel, or one of its members, as an engine for direct(). A picture that a viewer already saw costs no call.
 * @param {{panel:any, scene:ReturnType<typeof openScene>, only?:string|null, allowance?:import('./viewers/index.mjs').Allowance, repeats?:number}} options
 *  only: the name of one member. allowance: {left,used}, the most requests this run may send
 */
export function viewerEngine({panel,scene,only=null,allowance={left:Infinity,used:0},repeats=1}){
 const {members,ready}=panel.status(),mine=members.filter(m=>only===null||m.name===only);
 if(only===null?!ready:!mine.length)throw Error(only===null?'The panel needs passing scorecards from viewers of two different makers':only+' has no passing scorecard');
 // How far two scores of the same picture can lie apart by chance. Unknown noise: the 1 point that the blindness suite allows.
 const noise=mine.map(m=>m.noise_sd),margin=noise.includes(null)?1:Math.max(.5,round(1.96*Math.sqrt(2*noise.reduce((s,x)=>s+x*x,0)/repeats)/mine.length));
 return {
  kind:only===null?'panel':'viewer',viewers:mine.map(m=>m.id),margin,
  /** @param {{recipe:any}} proposal */
  async score({recipe}){
   const before=allowance.used,spent=()=>allowance.used-before;
   try{
    const r=await panel.ask({...scene.render(recipe),question:'inviting'},{repeats,only,allowance});
    const failed=r.viewers.find(v=>v.problem);
    if(failed)throw Error([failed.name+' gave no answer: '+failed.problem.message,...noPlace(r.viewers)].join('; '));
    // One "no" among the repeats is enough, and then its reason is the one to read.
    const viewers=r.viewers.map(v=>({viewer:v.viewer,mean:v.mean,sd:v.sd,reason:(v.results.find(x=>!x.place_visible)??v.results[0]).reason,place_visible:v.place_visible}));
    if(noPlace(viewers).length)return {score:null,calls:spent(),viewers};
    const total=only===null?r.combined:r.viewers[0];
    if(!total)throw Error(r.note);
    return {score:total.mean,calls:spent(),viewers};
   }catch(e){throw Object.assign(e,{calls:spent()})}
  }
 };
}
