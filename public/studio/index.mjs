// Wires the Studio page.
import {$,all,el,fingerprint,saveFile,saveJSON,tell} from '../dom.mjs';
import {axes} from '../core/recipe.mjs';
import {audio,condition,cues,sceneList,state,tracks} from './state.mjs';
import {board,display,show} from './stage.mjs';
import {clearRun,reset,sync} from './controls.mjs';
import {loadScene} from './scenes.mjs';
import {execute} from './director.mjs';
import {ended,initBlindTest,playTrack} from './blind.mjs';
export function initStudio(){
 for(const [i,k] of axes.entries()){
  const l=el('label',['Exposure','Temperature','Saturation','Contrast'][i],$('sliders'));l.htmlFor=k;
  el('output','0',l).id=k+'Out';
  const s=el('input','',$('sliders'));Object.assign(s,{type:'range',min:-100,max:100,value:0,id:k});
  s.oninput=()=>{state.grades[1][k]=+s.value;clearRun();show(state.view==='split'?'split':'B');sync()};
 }
 for(let i=0;i<2;i++){
  const l=el('label','Track '+(i?'B':'A'),$('slots')),f=el('input','',l);f.type='file';f.accept='audio/*';
  const tone=el('select','',$('slots'));tone.id='tone'+i;tone.setAttribute('aria-label','Predicted cue '+(i?'B':'A'));
  // @ts-expect-error Option turns the number into a string.
  for(const [v,name] of [[0,'Unlabeled'],[1,'Expected inviting'],[-1,'Expected unsettling']])tone.add(new Option(name,v));
  tone.onchange=()=>{clearRun();display();sync()};
  f.onchange=async()=>{
    audio.pause();if(tracks[i])URL.revokeObjectURL(tracks[i].url);tracks[i]=null;clearRun();display();sync();
    const file=f.files[0];if(!file)return;
    if(file.size>25000000){tell('Choose a clip under 25 MB.');f.value='';return}
    const hash=await fingerprint(file);if(f.files[0]!==file)return;
    tracks[i]={url:URL.createObjectURL(file),hash};display();
  }
 }
 $('scenes').onclick=e=>{const b=e.target.closest('[data-scene]');if(b)loadScene(b.dataset.scene)};
 $('image').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15000000)return tell('Use JPEG, PNG or WebP under 15 MB.');
  const id=await fingerprint(file);
  if(!sceneList[id]){
   const title='Import '+(Object.keys(sceneList).length-1),url=URL.createObjectURL(file);
   sceneList[id]={title,url};const b=el('button',title);b.dataset.scene=id;
   const img=new Image();img.src=url;img.alt='';b.prepend(img);$('upload').before(b);
  }
  await loadScene(id);
 };
 $('upload').onclick=()=>$('image').click();
 $('guide').onclick=()=>$('help').showModal();$('closeHelp').onclick=()=>$('help').close();
 $('reset').onclick=reset;$('condition').onchange=reset;
 $('engine').onchange=$('goal').onchange=()=>{clearRun();sync();display()};
 $('brief').oninput=()=>{clearRun();sync();display()};
 $('pin').onclick=()=>{state.grades[0]={...state.grades[1]};clearRun();show('B');sync()};
 for(const b of all('[data-mode]'))b.onclick=()=>{state.mode=b.dataset.mode;for(const v of all('[data-mode]'))v.classList.toggle('on',v===b);reset()};
 for(const b of all('[data-view]'))b.onclick=()=>show(b.dataset.view);
 $('wipe').oninput=display;$('run').onclick=execute;
 $('listen').onclick=()=>audio.paused?playTrack(state.view==='B'?1:0).catch(()=>tell('Unsupported audio. Try WAV or MP3.')):audio.pause();
 audio.onplay=audio.onpause=display;audio.onended=ended;audio.ontimeupdate=()=>{if(audio.currentTime>=16){audio.pause();ended()}};
 $('export').onclick=()=>board.toBlob(b=>saveFile('switchboard-'+state.view+'.png',b,'image/png'));
 $('saveTrace').onclick=()=>saveJSON('director-run',{scene:state.scene,condition:condition(),engineId:state.engineId,run:state.run,tracks:[cues(0),cues(1)]});
 initBlindTest();
}
