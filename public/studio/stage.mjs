// The preview canvas.
import {$,all} from '../dom.mjs';
import {render as apply} from '../core/render.mjs';
import {audio,hasSound,labelFor,state,tracks} from './state.mjs';
// Read back once per scene, and imports load more than one.
export const board=$('screen'), ctx=board.getContext('2d',{willReadFrequently:true});
const buffers={};
export function drawPixels(canvas,pixels){
 canvas.getContext('2d').putImageData(new ImageData(pixels,canvas.width,canvas.height),0,0);
}
export function render(i){
 const key=JSON.stringify(state.recipes[i]);
 if(buffers[i]?.key!==key)buffers[i]={key,img:new ImageData(apply(state.raw,state.recipes[i],state.masks),board.width,board.height)};
 return buffers[i].img;
}
/** A finished run without a better proposal shows the source, and the tag must not suggest an edit. */
const kept=i=>state.run[i]?.trace&&!state.run[i].best&&state.run[i].status!=='running'?' · ORIGINAL':'';
export function display(){
 if(!state.raw)return;
 const split=state.view==='split',pct=+$('wipe').value,side=state.view==='A'?0:1;
 $('wipe').hidden=$('divider').hidden=!split;$('divider').style.left=pct+'%';
 ctx.putImageData(render(state.view==='B'?1:0),0,0);
 if(split){const x=Math.round(board.width*pct/100);ctx.putImageData(render(1),0,0,x,0,board.width-x,board.height)}
 $('tag').textContent=split?'A  /  B':state.view+' · '+labelFor(side).toUpperCase()+kept(side);
 for(const b of all('[data-view]'))b.classList.toggle('on',b.dataset.view===state.view);
 $('listen').disabled=state.active||!hasSound()||!tracks[state.view==='B'?1:0];
 $('listen').textContent=audio.paused?(split?'▷ Play A':'▷ Play sound'):'Ⅱ Pause';
}
export function show(v){audio.pause();state.view=v;display()}
export function forget(){delete buffers[0];delete buffers[1]}
