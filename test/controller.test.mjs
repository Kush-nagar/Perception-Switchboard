// Simulated browser objects exercise our controller without networking, playback or a display.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setImmediate as tick} from 'node:timers/promises';
test('portable controller runs a duel, collects two answers and exports an audio-only pair to storage',async()=>{
 const markup=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const byId=new Map(),storage=new Map(),controls={};
 class UI {
  constructor(){this.children=[];this.style={};this.dataset={};this.classList={toggle(){},remove(){},add(){}};this.width=1280;this.height=720}
  set id(v){byId.set(v,this)}
  append(...nodes){this.children.push(...nodes);for(const n of nodes)n.parentElement=this}
  replaceChildren(){this.children=[]}
  insertRow(){return new UI()}insertCell(){return new UI()}
  createTHead(){return new UI()}createTBody(){return new UI()}
  setAttribute(){}add(){}showModal(){this.open=true}close(){this.open=false}
  async decode(){}
  getContext(){return {putImageData(){},fillRect(){},drawImage(){},getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(97)})}}
 }
 for(const [,id] of markup.matchAll(/\bid="([^"]+)"/g))new UI().id=id;
 const get=id=>byId.get(id);
 for(const [key,values] of Object.entries({mode:['solo','duel'],view:['A','split','B'],scene:['store','coast']})){
  controls['[data-'+key+']']=values.map(v=>{const b=new UI();b.dataset[key]=v;return b});
 }
 Object.assign(globalThis,{Node:UI,Image:UI,Option:UI,ImageData:class {constructor(data){this.data=data}},
  location:{protocol:'file:'},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  Audio:class{constructor(){globalThis.player=this;this.paused=true}pause(){}async play(){}},
  document:{getElementById:get,createElement:()=>new UI(),querySelector:()=>({src:'image'}),
   querySelectorAll:s=>s==='#scale button'?get('scale').children:controls[s]||[]}});
 get('condition').value='Visual mix';get('goal').value='Welcoming';get('engine').value='local';get('wipe').value=50;
 await import('../public/app.mjs');await tick();
 assert.equal(get('title').textContent,'After hours',get('toast').textContent);
 controls['[data-mode]'][1].onclick();await get('run').onclick();
 assert.equal(get('saveTrace').disabled,false);assert.equal(get('divider').hidden,false);
 get('start').onclick();get('begin').onclick();get('scale').children[2].onclick();await get('advance').onclick();
 assert.equal(storage.size,0);
 get('scale').children[7].onclick();await get('advance').onclick();get('done').onclick();
 const data=()=>JSON.parse(storage.get('ps.v1'));
 assert.deepEqual(data()[0].arms.map(a=>a.goal),['Welcoming','Eerie']);
 assert.deepEqual(data()[0].arms.map(a=>a.y).sort(),[3,8]);
 get('results').onclick();assert.equal(get('report').hidden,false);get('studio').onclick();
 get('condition').value='Sound only';get('condition').onchange();
 for(let i=0;i<2;i++){
  const input=get('slots').children[i*2].children[0];input.files=[new Blob(['fixture-'+i])];
  await input.onchange();get('tone'+i).value=i?'-1':'1';
 }
 await get('run').onclick();get('start').onclick();get('begin').onclick();
 for(let i=0;i<2;i++){
  assert.equal(get('scale').children[i].disabled,true);player.onended();
  assert.equal(get('scale').children[i].disabled,false);get('scale').children[i].onclick();await get('advance').onclick();
 }
 const [a,b]=data()[1].arms;assert.deepEqual(a.g,b.g);assert.notEqual(a.track,b.track);
 assert.equal(a.critics.palette,b.critics.palette);assert.notEqual(a.critics.cues,b.critics.cues);
 get('done').onclick();get('start').onclick();get('cancel').onclick();assert.equal(data().length,2);
});


