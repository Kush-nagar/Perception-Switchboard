// Everything the Studio modules share. Change the fields of `state`; never copy them into module variables.
import {$} from '../dom.mjs';
import {axes,neutral,toRecipe} from '../core/recipe.mjs';
/** @type {any} viewers: the answer of GET /api/viewers, null when the question failed. calls: what start said about this run. saved: the last run for Run JSON, as long as its story is on the page. */
export const state={scene:'store',mode:'solo',view:'A',records:[],raw:null,small:null,masks:{},smallMasks:{},run:[],
 recipes:[toRecipe(neutral),toRecipe(neutral)],viewers:undefined,calls:'',saved:null,active:false,engineId:'manual'};
export const sceneList={store:{title:'After hours',url:document.querySelector('[data-scene="store"] img').src},
 coast:{title:'Last light',url:document.querySelector('[data-scene="coast"] img').src}};
export const tracks=[null,null], audio=new Audio();
export const condition=()=>$('condition').value, hasSound=()=>['Sound only','Combined'].includes(condition());
export const permitted=()=>({'Light only':['light'],'Palette only':['heat','color'],'Sound only':[]}[condition()]||axes);
export const tag=i=>hasSound()?Number($('tone'+i).value):0;
export const cues=i=>hasSound()?tracks[i]?.hash||'missing':'silent';
const edited=r=>r.regions.length>0||axes.some(k=>r.global[k]);
export function labelFor(i){return state.run[i]?.goal||(i||edited(state.recipes[0])?'Manual':'Source')}
export function refresh(){$('count').textContent=state.records.length}
