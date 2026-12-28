// Choosing and importing a scene.
import {$,all,el,tell} from '../dom.mjs';
import {offline} from '../storage.mjs';
import {maskFrom} from '../core/render.mjs';
import {sceneList,state} from './state.mjs';
import {board,ctx,forget} from './stage.mjs';
import {buildRegions,reset} from './controls.mjs';
let loadId=0;
const picture=async url=>{const img=new Image();img.src=url;await img.decode();return img};
/** Names and addresses of the masks of a scene. The portable file carries them in the page. */
async function maskList(id){
 if(offline)return JSON.parse($('masks').textContent||'{}')[id]??[];
 const r=await fetch('/library/scenes/manifest.json');if(!r.ok)throw Error();
 const item=(await r.json()).items.find(s=>s.id===id);
 return (item?.masks??[]).map(m=>({name:m.name,url:'/library/masks/'+m.file}));
}
/** A button for a scene, in front of "Add scene". */
export function addScene(id,scene){
 sceneList[id]=scene;
 const b=el('button',scene.title),img=new Image();
 b.dataset.scene=id;img.alt='';img.src=scene.url;if(scene.credit)b.title=scene.credit;
 b.prepend(img);$('upload').before(b);
}
/** The photos of the library. The portable file has no library, so it keeps its two scenes. */
export async function addLibrary(){
 if(offline)return;
 try{
  const r=await fetch('/library/scenes/manifest.json');if(!r.ok)throw Error();
  for(const {id,file,source,license} of (await r.json()).items)if(!sceneList[id])
   addScene(id,{title:id.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(' '),url:'/library/scenes/'+file,credit:source+'. '+license});
  $('number').textContent=place(state.scene);
 }catch{tell('The photos of the library did not load. The two demo scenes still work.')}
}
const place=id=>{const ids=Object.keys(sceneList),two=n=>String(n).padStart(2,'0');return `SCENE ${two(ids.indexOf(id)+1)} / ${two(ids.length)}`};
/** Cover crop to the canvas, at full size and at preview size. A mask must go through exactly the same steps as its picture. */
function sample(to,img){
 const scale=Math.max(board.width/img.width,board.height/img.height),w=img.width*scale,h=img.height*scale;
 to.fillStyle='black';to.fillRect(0,0,board.width,board.height);to.drawImage(img,(board.width-w)/2,(board.height-h)/2,w,h);
 const mini=document.createElement('canvas');mini.width=256;mini.height=144;
 mini.getContext('2d').drawImage(to.canvas,0,0,256,144);
 return [to.getImageData(0,0,board.width,board.height).data,mini.getContext('2d').getImageData(0,0,256,144).data];
}
function blank(){const c=document.createElement('canvas');c.width=board.width;c.height=board.height;return c.getContext('2d')}
export async function loadScene(id){
 const token=++loadId;
 // No run may start on a scene that is about to be replaced.
 $('run').disabled=true;
 try{
  let img,masks=[],failed=false;
  try{img=await picture(sceneList[id].url)}catch{tell('Could not read that image. Try JPEG, PNG or WebP.');return}
  if(!sceneList[id].imported)try{
   masks=await Promise.all((await maskList(id)).slice(0,3).map(async m=>({name:m.name,img:await picture(m.url)})));
  }catch{failed=true}
  if(token!==loadId)return;
  state.scene=id;
  [state.raw,state.small]=sample(ctx,img);
  state.masks={};state.smallMasks={};
  for(const m of masks)[state.masks[m.name],state.smallMasks[m.name]]=sample(blank(),m.img).map(maskFrom);
  forget();
  $('number').textContent=place(id);
  $('title').textContent=sceneList[id].title;
  for(const b of all('[data-scene]'))b.classList.toggle('picked',b.dataset.scene===id);
  buildRegions(failed);reset();
  if(failed)tell('The masks of this scene did not load. Only the whole picture can be edited.');
 }finally{if(token===loadId)$('run').disabled=false}
}
