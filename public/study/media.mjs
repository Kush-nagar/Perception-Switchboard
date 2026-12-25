// Pictures and sounds: loading them before they are needed, and playing a sound once.
let output;
const loads=new Map();
const wait=ms=>new Promise(done=>setTimeout(done,ms));
/** @returns {AudioContext} */
function context(){
 if(!output){
  output=new AudioContext();
  // Some phones are otherwise silent while the ringer is switched off.
  const session=/** @type {any} */(navigator).audioSession;
  if(session)session.type='playback';
 }
 return output;
}
/** Wakes the sound output. A browser allows this only after a click. @returns {Promise<boolean>} whether sound can play now */
export async function wake(){
 const out=context();
 if(out.state!=='running')await Promise.race([out.resume().catch(()=>{}),wait(1000)]);
 return out.state==='running';
}

/** Asks for a file, with two quiet retries. @template T @param {string} url @param {(res:Response)=>Promise<T>} read */
async function get(url,read){
 for(let left=2;;left--){
  try{
   const res=await fetch(url,{signal:AbortSignal.timeout(30000)});
   if(!res.ok)throw Error('Not loaded');
   return await read(res);
  }catch(e){
   if(!left)throw e;
   await wait(500);
  }
 }
}
/** Each file is fetched once. A failed load is forgotten, so a later call tries again. @template T @param {string} url @param {()=>Promise<T>} make @returns {Promise<T>} */
function once(url,make){
 let load=loads.get(url);
 if(!load){
  load=make();
  loads.set(url,load);
  load.catch(()=>loads.delete(url));
 }
 return load;
}
/** @returns {Promise<HTMLImageElement>} decoded and ready to show */
export const picture=url=>once(url,async()=>{
 const image=new Image();
 image.alt='The place';
 image.src=URL.createObjectURL(await get(url,res=>res.blob()));
 try{await image.decode()}
 catch(e){URL.revokeObjectURL(image.src);throw e}
 return image;
});
/** @returns {Promise<AudioBuffer>} */
export const sound=url=>once(url,async()=>context().decodeAudioData(await get(url,res=>res.arrayBuffer())));
/** Forgets every file that is not listed. */
export function keep(urls){
 for(const [url,load] of loads)if(!urls.includes(url)){
  loads.delete(url);
  load.then(file=>{if(file instanceof HTMLImageElement)URL.revokeObjectURL(file.src)},()=>{});
 }
}

/**
 * Plays a sound once. `end` is told when it is over: true after the whole sound, false if it did not play properly.
 * @param {AudioBuffer} buffer @param {(whole:boolean)=>void} end
 * @returns {{t0:number,stop:()=>void}} when it started, and how to stop it without a word
 */
export function play(buffer,end){
 const out=context(),source=out.createBufferSource(),length=buffer.duration*1000;
 let timer,t0=0;
 const stop=()=>{
  clearTimeout(timer);
  out.removeEventListener('statechange',watch);
  source.onended=null;
  source.stop();
 };
 const finish=whole=>{stop();end(whole)};
 const watch=()=>{if(out.state!=='running')finish(false)};
 // The sound clock and the page clock differ a little. It is over only when both say so.
 const ended=()=>{
  const left=length-(performance.now()-t0);
  clearTimeout(timer);
  if(left>0)timer=setTimeout(ended,left);
  else finish(true);
 };
 source.buffer=buffer;
 source.connect(out.destination);
 source.onended=ended;
 out.addEventListener('statechange',watch);
 source.start();
 t0=performance.now();
 timer=setTimeout(()=>finish(false),length+2000);
 return {t0,stop};
}

// As loud as the sounds of the scenes, -23 LUFS: this root mean square level in each ear.
const level=.054;
/** Adds a soft chord to one channel. */
function chord(data,rate,notes,from,seconds){
 const start=Math.round(from*rate),length=Math.round(seconds*rate),fade=.05*rate,peak=level*Math.sqrt(2/notes.length);
 for(let i=0;i<length;i++){
  const edge=Math.min(1,i/fade,(length-i)/fade);
  data[start+i]=edge*peak*notes.reduce((sum,note)=>sum+Math.sin(2*Math.PI*note*i/rate),0);
 }
}
function silence(seconds){
 const out=context();
 return out.createBuffer(2,Math.round(seconds*out.sampleRate),out.sampleRate);
}
/** The headphone test: both ears, a short rest, then one ear only. @param {number} side 0 left, 1 right */
export function testSound(side){
 const buffer=silence(3.9),notes=[330,440,660];
 for(const ear of [0,1])chord(buffer.getChannelData(ear),buffer.sampleRate,notes,0,2);
 chord(buffer.getChannelData(side),buffer.sampleRate,notes,2.4,1.5);
 return buffer;
}
export function practiceSound(){
 const buffer=silence(6);
 for(const ear of [0,1])chord(buffer.getChannelData(ear),buffer.sampleRate,[196,294,392],0,6);
 return buffer;
}
