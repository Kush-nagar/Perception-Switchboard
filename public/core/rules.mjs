// The rules baseline: hand-written scores from average color and a track label.
// It does not see the scene. It is the comparison the AI viewers have to beat.
import {avg,clamp,round} from './math.mjs';
import {features,inspect} from './features.mjs';
import {grade} from './render.mjs';
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const bound=x=>round(clamp(x,1,10));
export function rulesBaseline(x,model){
  // Explicit prior assumptions. The first two scores cannot observe the soundtrack.
  const brightness=bound(dot(x,[5.5,3,.85,.4,-.9,0,0]));
  const palette=bound(dot(x,[5.5,.85,3,.85,-.5,0,0]));
  const cues=bound(dot(x,[5.5,1.55,1.7,.35,-.65,1.9,.2]));
  const learned=model?bound(dot(x,model)):null;
  return {brightness,palette,cues,learned};
}
/** Scores finished pixels. */
export function rate(pixels,sound,model){
  const f=inspect(pixels),x=features(f,sound),p=rulesBaseline(x,model);
  const prior=avg([p.brightness,p.palette,p.cues]);
  return {x,p,clip:round(f.clip*100),score:round(p.learned===null?prior:.7*prior+.3*p.learned)};
}
export const evaluate=(src,g,sound,model)=>({g,...rate(grade(src,g),sound,model)});
/** What the baseline goes by, in words. It has no idea where anything is, or whether there is a place at all. */
export function averages(x){
  // The words in between must not read as a hint to the Director, see readReason in search.mjs.
  const say=(v,low,high,none)=>v<-.1?low:v>.1?high:none;
  return [say(x[1],'dark','bright','medium exposure'),say(x[2],'cold','warm','neutral in color'),say(x[3],'grey','colorful','medium saturation'),say(x[4],'flat','harsh','medium contrast')].join(', ');
}
