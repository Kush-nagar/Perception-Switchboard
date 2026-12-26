// The two-scene practice test of build 0.1. Participants of a real study use public/study/ instead.
import {$,all,el,tell} from '../dom.mjs';
import {save} from '../storage.mjs';
import {audio,condition,cues,hasSound,refresh,state,tracks} from './state.mjs';
import {display,render} from './stage.mjs';
import {sync} from './controls.mjs';
import {checkSound,preview} from './director.mjs';
let selected=0,session,order,step;
/** The predicted score of a side and who gave it. A viewer that saw no place in the original predicted nothing. In Solo, A has no run of its own, but the viewers of B did judge the original. Not so the rules: they also go by B's track label. */
function predicted(i,arm){
 const [own,other]=[i,1-i].map(n=>state.run[n]?.source?.veto?null:state.run[n]),same=other?.source&&other.engine.kind!=='rules'&&JSON.stringify(other.source.recipe)===JSON.stringify(arm.recipe);
 const judged=own?.source?[own,own.best??own.source]:same?[other,other.source]:null;
 return judged?{score:judged[1].score,judged_by:judged[0].engine.viewers}:{score:arm.score,judged_by:['rules:baseline']};
}
function beginStudy(){
 if(!state.raw||!checkSound())return;
 if(!hasSound()&&JSON.stringify(state.recipes[0])===JSON.stringify(state.recipes[1]))return tell('Make two different edits or run the director first.');
 audio.pause();order=crypto.getRandomValues(new Uint8Array(1))[0]%2?[0,1]:[1,0];
 session={id:crypto.randomUUID(),scene:state.scene,condition:condition(),time:new Date().toISOString(),order:order[0]?'BA':'AB',engine:state.engineId,
  // x and critics always come from the rules baseline; score is that of the engine that picked the edit.
  arms:[0,1].map(i=>{const arm=preview(i),{goal,recipe,x,critics}=arm;return {g:{...recipe.global},recipe,track:cues(i),goal,...predicted(i,arm),x,critics}})};
 $('step').textContent='BLIND TEST';$('consent').hidden=false;$('trial').hidden=$('thanks').hidden=true;
 $('audioNote').textContent=hasSound()?'Use headphones at a comfortable volume. Each clip starts automatically.':'Both scenes are silent.';
 $('warning').textContent='';$('study').showModal();
}
let playingTrial=false;
function stopTrial(){playingTrial=false;audio.pause();$('study').close();session=null;display()}
export function playTrack(i){audio.src=tracks[i].url;audio.volume=.55;audio.currentTime=0;return audio.play()}
function trial(){
 selected=0;const i=order[step];
 $('step').textContent='SCENE '+(step+1)+' / 2';$('advance').textContent=step?'Save both ratings':'Next scene →';
 $('consent').hidden=true;$('trial').hidden=false;$('advance').disabled=true;$('warning').textContent='';
 $('blind').getContext('2d').putImageData(render(i),0,0);
 for(const b of all('#scale button')){b.classList.remove('on');b.disabled=hasSound()}
 if(hasSound()){
  playingTrial=true;$('warning').textContent='Listen to the clip before rating.';
  playTrack(i).catch(()=>{$('warning').textContent='Playback failed. Exit and choose a supported file.'});
 }
}
export function ended(){
 if(!playingTrial)return;
 playingTrial=false;$('warning').textContent='';for(const b of all('#scale button'))b.disabled=false;
}
async function advance(){
 if(!selected||playingTrial)return;
 session.arms[order[step]].y=selected;
 if(!step){step=1;return trial()}
 $('advance').disabled=$('cancel').disabled=true;
 try{
  await save(session,state.records);
  state.records.push(session);refresh();sync();$('trial').hidden=true;
  $('step').textContent='COMPLETE';$('thanks').hidden=false;$('warning').textContent='';
 }catch(e){$('warning').textContent='Not saved. '+e.message;$('advance').disabled=false}
 finally{$('cancel').disabled=false}
}
export function initBlindTest(){
 for(let i=1;i<=10;i++){
  const b=el('button',i,$('scale'));b.onclick=()=>{selected=i;for(const x of all('#scale button'))x.classList.toggle('on',x===b);$('advance').disabled=false};
 }
 $('start').onclick=beginStudy;$('begin').onclick=()=>{step=0;trial()};
 $('advance').onclick=advance;$('done').onclick=$('cancel').onclick=stopTrial;
 $('study').oncancel=e=>{e.preventDefault();if(!$('cancel').disabled)stopTrial()};
}
