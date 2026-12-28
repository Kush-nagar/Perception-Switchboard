// A study made of DEMO material, for the browser test and for trying the participant pages:
//   node e2e/demo-study.mjs [silent|pairs]
// The 12 pictures are the photos and demo scenes of the library at half size, the sounds are the tracks of the library and the predictions are simulated.
// Everything lives in a temporary folder and is deleted at the end. It never opens data/, where real studies are.
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {sha256,stimulusId} from '../contracts/index.mjs';
import {createStudyApp} from '../server.mjs';
import {buildLightSound,home,manifest} from '../server/study/design.mjs';
import {createStudyEngine} from '../server/study/engine.mjs';
import {decode,encode} from '../server/study/png.mjs';
import {buildPairs,designs,stimuliOf} from '../server/study/pairs.mjs';
import {openStudyStore} from '../server/study/store.mjs';
import {toRecipe} from '../public/core/recipe.mjs';
import {render,rendererVersion} from '../public/core/render.mjs';

const width=640,height=360;
/** Twelve pictures with their credits: the photos of real places first, then the two demo scenes, then one cut-out to make twelve. */
function pictures(){
 const listed=manifest(home,'scenes'),demo=listed.filter(s=>['store','coast'].includes(s.id)),photos=listed.filter(s=>!demo.includes(s)).slice(0,10);
 const open=item=>decode(readFileSync(new URL('scenes/'+item.file,home)));
 const half=full=>{
  const rgba=new Uint8ClampedArray(width*height*4),row=full.width*4;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<4;c++){
   const from=y*2*row+x*8+c;
   rgba[(y*width+x)*4+c]=(full.rgba[from]+full.rgba[from+4]+full.rgba[from+row]+full.rgba[from+row+4])/4;
  }
  return encode({width,height,rgba});
 };
 const part=(full,left,top)=>{
  const rgba=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++){
   const from=((top+y)*full.width+left)*4;
   rgba.set(full.rgba.subarray(from,from+width*4),y*width*4);
  }
  return encode({width,height,rgba});
 };
 const whole=[...photos,...demo].map(item=>({item,data:half(open(item))}));
 const corners=[[0,0],[640,0],[0,360],[640,360]].flatMap(([left,top])=>demo.map(item=>({item,at:[left,top]})));
 const rest=corners.slice(0,Math.max(0,12-whole.length)).map(({item,at:[left,top]})=>({item,data:part(open(item),left,top)}));
 return [...whole.map(w=>({...w,part:false})),...rest.map(r=>({...r,part:true}))].slice(0,12);
}
/** Ten scenes, warm or cold, without sound and with one question, like a study made from the Scout's picks. @param {any} bundle */
export function withoutSound({study,stimuli,conditions,places,media}){
 const scenes=[...new Set(stimuli.map(s=>s.scene))].slice(0,10),made=new Map(),now=new Map();
 for(const s of stimuli)if(scenes.includes(s.scene)){
  const fields={...s,track:null,track_sha:null},id=stimulusId(fields);
  now.set(s.id,id);
  made.set(id,{fields:{...fields,id},condition:{...conditions[s.id],sound:null}});
 }
 const lists=study.lists.map(list=>list.filter(id=>now.has(id)).map(id=>now.get(id)));
 const kept=[...made.values()].map(m=>m.fields);
 return {study:{...study,questions:['inviting'],lists,stimuli:[...made.keys()]},stimuli:kept,places,
  conditions:Object.fromEntries([...made].map(([id,m])=>[id,m.condition])),media:media.filter(m=>kept.some(s=>s.render_sha===m.sha))};
}
/** Nine made-up edits of every scene in a library, or the four of design B: no Director made them. @param {string} library @param {'A'|'B'} [design] @returns {{pairs:any[],files:Map<string,Buffer>}} */
export function madeUpPairs(library,design='A'){
 const files=new Map(),pairs=[],viewers={rules:['rules:baseline'],viewer:['fake:one'],panel:['fake:one','fake:two']};
 for(const scene of manifest(library,'scenes')){
  const image=decode(readFileSync(join(library,'scenes',scene.file)));
  const make=(light,heat)=>{
   const recipe=toRecipe({light,heat,color:0,contrast:0}),data=encode({...image,rgba:render(image.rgba,recipe)}),render_sha=sha256(data);
   files.set(render_sha,data);
   const fields={scene:scene.id,source_sha:scene.sha256,recipe,track:null,track_sha:null,render_sha,renderer:rendererVersion};
   return {id:stimulusId(/** @type {any} */(fields)),...fields};
  };
  const source=make(0,0);
  for(const [i,budget] of [2,8,32].entries())for(const [k,optimizer] of Object.keys(viewers).entries()){
   if(!designs[design].budgets.includes(budget)||!designs[design].optimizers.includes(optimizer))continue;
   const fields={source,edit:make(10+i*15,15+k*20),budget,optimizer,viewers:viewers[optimizer]};
   pairs.push({id:stimulusId(/** @type {any} */(fields)),...fields});
  }
 }
 return {pairs,files};
}
/** Every score that a study of made-up pairs needs. They say nothing. @param {any[]} pairs */
export const madeUpScores=pairs=>['rules:baseline','fake:one','fake:two','fake:held-out'].flatMap(viewer=>stimuliOf(pairs).map(s=>({stimulus:s.id,viewer,question:'inviting',repeat:0,
 dist:[0,0,0,100,0,0,0,0,0,0],mean:4,sd:0,heard_audio:false,place_visible:true,prompt_version:'v1',reason:'simulated',ms:1,cached:false})));
/** @param {{silent?:boolean,pairs?:number,sounds?:Buffer[],places?:number,port?:number}} [options] pairs: a study of pairs from that many scenes. sounds: six, the first three count as calm. Without them the tracks of the library play. The result has `data`, the folder for deploy/study.mjs. */
export async function demoStudy({silent=false,pairs=0,sounds,places=15,port=0}={}){
 const dir=mkdtempSync(join(tmpdir(),'ps-demo-')),library=join(dir,'library'),file=join(dir,'sessions.db');
 const add=(kind,ending,list,more=(/** @type {number} */_)=>({}))=>{
  mkdirSync(join(library,kind),{recursive:true});
  const items=list.map((data,i)=>{
   const id=`demo-${kind}-${i}`;
   writeFileSync(join(library,kind,id+ending),data);
   return {id,file:id+ending,sha256:sha256(data),license:'Made for this project',approved_by:'nobody, demo only',...more(i)};
  });
  writeFileSync(join(library,kind,'manifest.json'),JSON.stringify({version:1,items}));
 };
 const shown=pictures().slice(0,pairs||12);
 add('scenes','.png',shown.map(p=>p.data),i=>{
  const {item:{id,source,license},part}=shown[i];
  return ['store','coast'].includes(id)?{source:`"${id==='store'?'After hours':'Last light'}${part?', detail':''}" by an AI image generator`}:{source,license};
 });
 const tracks=manifest(home,'tracks').toSorted((a,b)=>a.cue<b.cue?-1:a.cue>b.cue?1:0);
 add('tracks',sounds?'.wav':'.mp3',sounds??tracks.map(t=>readFileSync(new URL('tracks/'+t.file,home))),
  i=>({cue:i<3?'calm':'tense',seconds:15,lufs:-23,...sounds?{source:`"Test tone ${i+1}" by the browser test of this project`}:{source:tracks[i].source,license:tracks[i].license}}));
 const db=new DatabaseSync(file),engine=createStudyEngine(openStudyStore(db),{library});
 /** @type {any} */
 let bundle;
 if(pairs){
  const made=madeUpPairs(library,'B');
  bundle=buildPairs({pairs:made.pairs,load:sha=>made.files.get(sha),library,places,simulated:true});
 }else{
  const full=buildLightSound({library,places});
  bundle=silent?withoutSound(full):full;
 }
 const id=await engine.create(bundle);
 await engine.importPredictions(pairs?madeUpScores(bundle.pairs):bundle.stimuli.map(s=>({stimulus:s.id,viewer:'fake:simulated',question:'inviting',repeat:0,
  dist:[0,0,0,100,0,0,0,0,0,0],mean:4,sd:0,heard_audio:!silent,place_visible:true,prompt_version:'v1',reason:'simulated',ms:1,cached:false})),id);
 await engine.freeze(id);
 const server=createStudyApp(file);
 server.listen(port,'127.0.0.1');
 const stop=()=>{db.close();rmSync(dir,{recursive:true,force:true})};
 try{await once(server,'listening')}
 catch(e){
  // Closing also releases the server's own connection to the file.
  await new Promise(done=>server.close(done));
  stop();
  throw e;
 }
 const origin='http://127.0.0.1:'+server.address().port;
 return {id,data:dir,origin,link:`${origin}/study/#${id}`,engine,bundle,
  async close(){
   server.closeAllConnections();
   await new Promise(done=>server.close(done));
   stop();
  }};
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 try{
  const kind=process.argv[2],demo=await demoStudy({silent:kind==='silent',pairs:kind==='pairs'?12:0,port:Number(process.env.STUDY_PORT||4174)});
  console.log('DEMO study with demo pictures, '+(kind==='pairs'?'made-up edits':kind==='silent'?'no sounds':'the tracks of the library')+' and simulated predictions. Not a real study.');
  console.log('Open: '+demo.link);
  console.log('Stop with Ctrl+C. All answers given here are then deleted.');
  process.once('SIGINT',async()=>{await demo.close();process.exit()});
 }catch(e){console.error(e.message);process.exitCode=1}
}
