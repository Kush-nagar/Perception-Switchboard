// Choosing and importing a scene.
import {$,all,el,fingerprint,tell} from '../dom.mjs';
import {sceneList,state} from './state.mjs';
import {board,ctx,forget} from './stage.mjs';
import {reset} from './controls.mjs';
let loadId=0;
export async function loadScene(id){
 const token=++loadId,img=new Image();img.src=sceneList[id].url;
 try{await img.decode()}catch{tell('Could not read that image. Try JPEG, PNG or WebP.');return}
 if(token!==loadId)return;
 state.scene=id;
 const scale=Math.max(board.width/img.width,board.height/img.height),w=img.width*scale,h=img.height*scale;
 ctx.fillStyle='black';ctx.fillRect(0,0,board.width,board.height);ctx.drawImage(img,(board.width-w)/2,(board.height-h)/2,w,h);
 state.raw=ctx.getImageData(0,0,board.width,board.height).data;
 const mini=document.createElement('canvas');mini.width=256;mini.height=144;
 mini.getContext('2d').drawImage(board,0,0,256,144);
 state.small=mini.getContext('2d').getImageData(0,0,256,144).data;
 forget();
 $('number').textContent='SCENE '+String(Object.keys(sceneList).indexOf(id)+1).padStart(2,'0')+' / '+String(Object.keys(sceneList).length).padStart(2,'0');
 $('title').textContent=sceneList[id].title;
 for(const b of all('[data-scene]'))b.classList.toggle('picked',b.dataset.scene===id);
 reset();
}
