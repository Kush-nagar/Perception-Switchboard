// Choosing and importing a scene.
import {$,all,tell} from '../dom.mjs';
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
  $('number').textContent='SCENE '+String(Object.keys(sceneList).indexOf(id)+1).padStart(2,'0')+' / '+String(Object.keys(sceneList).length).padStart(2,'0');
  $('title').textContent=sceneList[id].title;
  for(const b of all('[data-scene]'))b.classList.toggle('picked',b.dataset.scene===id);
  buildRegions(failed);reset();
  if(failed)tell('The masks of this scene did not load. Only the whole picture can be edited.');
 }finally{if(token===loadId)$('run').disabled=false}
}
