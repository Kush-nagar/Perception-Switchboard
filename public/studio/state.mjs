// Everything the Studio modules share. Change the fields of `state`; never copy them into module variables.
import {$} from '../dom.mjs';
import {axes,neutral} from '../core/recipe.mjs';
import {examples,fit} from '../core/ratings.mjs';
/** @type {any} */
export const state={scene:'store',mode:'solo',view:'A',records:[],raw:null,small:null,run:[],
 grades:[{...neutral},{...neutral}],training:null,active:false,engineId:'local'};
export const sceneList={store:{title:'After hours',url:document.querySelector('[data-scene="store"] img').src},
 coast:{title:'Last light',url:document.querySelector('[data-scene="coast"] img').src}};
export const tracks=[null,null], audio=new Audio();
export const condition=()=>$('condition').value, hasSound=()=>['Sound only','Combined'].includes(condition());
export const permitted=()=>({'Light only':['light'],'Palette only':['heat','color'],'Sound only':[]}[condition()]||axes);
export const tag=i=>hasSound()?Number($('tone'+i).value):0;
export const cues=i=>hasSound()?tracks[i]?.hash||'missing':'silent';
export function labelFor(i){return state.run[i]?.goal||(i||axes.some(k=>state.grades[0][k])?'Manual':'Source')}
export function refresh(){state.training=fit(examples(state.records));$('count').textContent=state.records.length}
