// The preview canvas.
import {$,all} from '../dom.mjs';
import {render as apply} from '../core/render.mjs';
import {toRecipe} from '../core/recipe.mjs';
import {audio,hasSound,labelFor,state,tracks} from './state.mjs';
export const board=$('screen'), ctx=board.getContext('2d');
const buffers={};
export function drawPixels(canvas,pixels){
 canvas.getContext('2d').putImageData(new ImageData(pixels,canvas.width,canvas.height),0,0);
}
export function render(i){
 const key=JSON.stringify(state.grades[i]);
 if(buffers[i]?.key!==key)buffers[i]={key,img:new ImageData(apply(state.raw,toRecipe(state.grades[i])),board.width,board.height)};
 return buffers[i].img;
}
export function display(){
 if(!state.raw)return;
 const split=state.view==='split',pct=+$('wipe').value;
 $('wipe').hidden=$('divider').hidden=!split;$('divider').style.left=pct+'%';
 ctx.putImageData(render(state.view==='B'?1:0),0,0);
 if(split){const x=Math.round(board.width*pct/100);ctx.putImageData(render(1),0,0,x,0,board.width-x,board.height)}
 $('tag').textContent=split?'A  /  B':(state.view==='A'?'A · ':'B · ')+labelFor(state.view==='A'?0:1).toUpperCase();
 for(const b of all('[data-view]'))b.classList.toggle('on',b.dataset.view===state.view);
 $('listen').disabled=!hasSound()||!tracks[state.view==='B'?1:0];
 $('listen').textContent=audio.paused?(split?'▷ Play A':'▷ Play sound'):'Ⅱ Pause';
}
export function show(v){audio.pause();state.view=v;display()}
export function forget(){delete buffers[0];delete buffers[1]}
export function visionFrame(g){
 const c=document.createElement('canvas');c.width=256;c.height=144;drawPixels(c,apply(state.small,toRecipe(g)));return c.toDataURL('image/jpeg',.9).split(',')[1];
}
