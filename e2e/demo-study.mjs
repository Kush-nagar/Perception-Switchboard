// A study made of DEMO material, for the browser test and for trying the participant pages:
//   node e2e/demo-study.mjs
// The 12 pictures are cut-outs of the two demo scenes, the sounds are the placeholder tracks and the predictions are simulated.
// Everything lives in a temporary folder and is deleted at the end. It never opens data/, where real studies are.
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {sha256} from '../contracts/index.mjs';
import {createStudyApp} from '../server.mjs';
import {buildLightSound,home,manifest} from '../server/study/design.mjs';
import {createStudyEngine} from '../server/study/engine.mjs';
import {decode,encode} from '../server/study/png.mjs';
import {openStudyStore} from '../server/study/store.mjs';

const width=640,height=360;
function pictures(){
 return ['store','coast'].flatMap(name=>{
  const full=decode(readFileSync(new URL(`scenes/${name}.png`,home)));
  return Array.from({length:6},(_,i)=>{
   const left=(i%3)*320,top=i<3?0:360,rgba=new Uint8ClampedArray(width*height*4);
   for(let y=0;y<height;y++){
    const from=((top+y)*full.width+left)*4;
    rgba.set(full.rgba.subarray(from,from+width*4),y*width*4);
   }
   return encode({width,height,rgba});
  });
 });
}
/** @param {{sounds?:Buffer[],places?:number,port?:number}} [options] sounds: six, the first three count as calm. Without them the placeholder tracks play. */
export async function demoStudy({sounds,places=15,port=0}={}){
 const dir=mkdtempSync(join(tmpdir(),'ps-demo-')),library=join(dir,'library'),file=join(dir,'demo.db');
 const add=(kind,ending,list,more=(/** @type {number} */_)=>({}))=>{
  mkdirSync(join(library,kind),{recursive:true});
  const items=list.map((data,i)=>{
   const id=`demo-${kind}-${i}`;
   writeFileSync(join(library,kind,id+ending),data);
   return {id,file:id+ending,sha256:sha256(data),source:'demo',license:'demo',approved_by:'nobody, demo only',...more(i)};
  });
  writeFileSync(join(library,kind,'manifest.json'),JSON.stringify({version:1,items}));
 };
 add('scenes','.png',pictures());
 const tracks=manifest(home,'tracks').toSorted((a,b)=>a.cue<b.cue?-1:a.cue>b.cue?1:0);
 add('tracks',sounds?'.wav':'.mp3',sounds??tracks.map(t=>readFileSync(new URL('tracks/'+t.file,home))),
  i=>({cue:i<3?'calm':'tense',seconds:15,lufs:-23}));
 const db=new DatabaseSync(file),engine=createStudyEngine(openStudyStore(db),{library});
 const bundle=buildLightSound({library,places}),id=await engine.create(bundle);
 await engine.importPredictions(bundle.stimuli.map(s=>({stimulus:s.id,viewer:'fake:simulated',question:'inviting',repeat:0,
  dist:[0,0,0,100,0,0,0,0,0,0],mean:4,sd:0,heard_audio:true,place_visible:true,prompt_version:'v1',reason:'simulated',ms:1,cached:false})),id);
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
 return {id,origin,link:`${origin}/study/#${id}`,engine,bundle,
  async close(){
   server.closeAllConnections();
   await new Promise(done=>server.close(done));
   stop();
  }};
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 try{
  const demo=await demoStudy({port:Number(process.env.STUDY_PORT||4174)});
  console.log('DEMO study with demo pictures, placeholder sounds and simulated predictions. Not a real study.');
  console.log('Open: '+demo.link);
  console.log('Stop with Ctrl+C. All answers given here are then deleted.');
  process.once('SIGINT',async()=>{await demo.close();process.exit()});
 }catch(e){console.error(e.message);process.exitCode=1}
}
