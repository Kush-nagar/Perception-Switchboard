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
export function evaluate(src,g,sound,model){
  const pixels=grade(src,g),f=inspect(pixels),x=features(f,sound),p=rulesBaseline(x,model);
  const prior=avg([p.brightness,p.palette,p.cues]);
  return {g,x,p,clip:round(f.clip*100),score:round(p.learned===null?prior:.7*prior+.3*p.learned)};
}
