// Adds and checks scenes and tracks. Needs ffmpeg. Never downloads anything.
import {spawnSync} from 'node:child_process';
import {copyFileSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {sha256} from '../contracts/index.mjs';
import {credit,creditForm,gaps,isStudyReady,target} from '../library/ready.mjs';
/** @typedef {import('../library/ready.mjs').LibraryItem} LibraryItem */
/** @typedef {{source?:string,license?:string,id?:string,approvedBy?:string,cue?:string,start?:string|number,placeholder?:boolean}} Facts */
const home=fileURLToPath(new URL('../library/',import.meta.url));
const usage=`Usage:
  node tools/library.mjs add <image> --source "..." --license "..." [--approved-by NAME] [--id ID]
  node tools/library.mjs add <audio> --cue calm|tense --source "..." --license "..." [--approved-by NAME] [--id ID] [--start SECONDS]
  node tools/library.mjs placeholders   makes the placeholder tones that are missing
  node tools/library.mjs check
${creditForm}
A new item may replace a placeholder with the same id. To replace a real one, delete its manifest entry first.`;
// A playlist can point to the internet. ffmpeg refuses that by itself today; this makes it a rule of ours.
const local=['-protocol_whitelist','file'];
const pictures=/\.(png|jpe?g|webp|avif|heic|tiff?|bmp)$/i;

/** @param {string[]} args @returns {{out:Buffer,log:string}} */
function ffmpeg(args){
 const run=spawnSync('ffmpeg',['-hide_banner','-nostdin','-y',...args],{maxBuffer:2**28,windowsHide:true});
 if(/** @type {any} */(run.error)?.code==='ENOENT')throw Error('ffmpeg was not found. Install it (Windows: winget install ffmpeg, macOS: brew install ffmpeg, Linux: apt install ffmpeg), open a new terminal and try again.');
 if(run.error)throw run.error;
 const log=run.stderr.toString();
 if(run.status!==0)throw Error('ffmpeg could not process this file:\n'+log.trim().split(/\r?\n/).slice(-4).join('\n'));
 return {out:run.stdout,log};
}
/** Length, loudness and true peak of the sound after the given filters. @param {string[]} input @param {string} [filters] */
function listen(input,filters){
 const {out,log}=ffmpeg([...input,'-map','0:a:0','-af',(filters?filters+',':'')+'aformat=sample_rates=48000:channel_layouts=stereo,ebur128=peak=true:framelog=quiet','-f','s16le','-']);
 const read=name=>Number(log.slice(log.lastIndexOf('Summary:')).match(new RegExp(name+':\\s+(-?[\\d.]+)'))?.[1]??-Infinity);
 return {seconds:out.length/(48000*4),lufs:read('I'),peak:read('Peak')};
}
function makeScene(input,to){
 // iccdetect and out_* turn a phone's wide-gamut photo into sRGB. sidedata drops EXIF, which can hold the GPS position.
 const {log}=ffmpeg([...input,'-map','0:v:0','-vf',`iccdetect,showinfo,scale=${target.width}:${target.height}:force_original_aspect_ratio=increase:out_primaries=bt709:out_transfer=iec61966-2-1,crop=${target.width}:${target.height},sidedata=mode=delete,format=rgb24`,
  '-frames:v','1','-update','1','-map_metadata','-1',to]);
 const [,w,h]=log.match(/ s:(\d+)x(\d+) /)??[];
 if(!(+w>=target.width&&+h>=target.height))throw Error(`The image is ${w} x ${h}. It must be at least ${target.width} x ${target.height}, or it would be blown up.`);
 if(/side data - ICC/.test(log)&&/color_primaries:unknown/.test(log))throw Error('The image has a color profile that ffmpeg does not know. Export it as sRGB and try again.');
 return {};
}
function makeTrack(input,to,start){
 const {seconds,lufs}=target,fades=`atrim=start=${start}:duration=${seconds},asetpts=PTS-STARTPTS,afade=t=in:d=0.5,afade=t=out:st=${seconds-.5}:d=0.5`;
 const raw=listen(input,fades);
 if(raw.seconds<seconds-.01)throw Error(`Only ${raw.seconds.toFixed(1)} seconds of sound from second ${start}. A track needs ${seconds}.`);
 if(!(raw.lufs>-60))throw Error('This part of the track is silent or nearly silent.');
 // 320k, because the encoder plays 192k about 0.3 dB quieter.
 ffmpeg([...input,'-map','0:a:0','-af',`${fades},volume=${lufs-raw.lufs}dB`,'-ar','48000','-ac','2','-c:a','libmp3lame','-b:a','320k','-map_metadata','-1','-fflags','+bitexact','-flags:a','+bitexact',to]);
 const made=listen(['-i',to]);
 if(made.peak>-1)throw Error(`Matching the loudness would distort the loudest moments (peak ${made.peak} dB). Pick a more even part with --start.`);
 if(Math.abs(made.lufs-lufs)>.5)throw Error(`The result has ${made.lufs} LUFS instead of ${lufs}.`);
 return {seconds:Math.round(made.seconds*100)/100,lufs:made.lufs};
}
/** @returns {{version:number,items:any[]}} */
const manifest=(root,kind)=>JSON.parse(readFileSync(join(root,kind,'manifest.json'),'utf8'));

/** Converts one file, then writes it and its manifest entry. @param {string|string[]} from a file, or ffmpeg input options @param {Facts} facts @returns {LibraryItem} */
export function add(from,facts,root=home){
 const name=typeof from==='string'?basename(from):'';
 const kind=pictures.test(name)?'scenes':'tracks',input=typeof from==='string'?[...local,'-i',resolve(from)]:from;
 const id=facts.id??name.replace(/\.[^.]*$/,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 const start=Number(facts.start??0);
 if(!/^[a-z0-9][a-z0-9-]*$/.test(id))throw Error('Give an --id of small letters, digits and hyphens.');
 for(const k of ['source','license'])if(!facts[k]?.trim())throw Error(`--${k} is missing. Write down where the file comes from and what allows its use.`);
 if(kind==='tracks'&&!['calm','tense'].includes(facts.cue))throw Error('A track needs --cue calm or --cue tense.');
 if(kind==='scenes'&&(facts.cue!==undefined||facts.start!==undefined))throw Error('--cue and --start are for tracks.');
 if(!(start>=0&&start<Infinity))throw Error('--start must be a number of seconds.');
 const list=manifest(root,kind),at=list.items.findIndex(x=>x.id===id);
 if(at>=0&&!list.items[at].placeholder)throw Error(`"${id}" is already in the library. Choose another --id.`);
 const file=id+(kind==='scenes'?'.png':'.mp3');
 if(list.items.some((x,i)=>i!==at&&x.file===file))throw Error(`${file} belongs to another item. Choose another --id.`);
 const work=mkdtempSync(join(tmpdir(),'library-')),made=join(work,file);
 try{
  const measured=kind==='scenes'?makeScene(input,made):{cue:facts.cue,...makeTrack(input,made,start)};
  const item=/** @type {LibraryItem} */({id,file,sha256:sha256(readFileSync(made)),source:facts.source.trim(),license:facts.license.trim(),
   approved_by:facts.approvedBy?.trim()||null,...(facts.placeholder?{placeholder:true}:{}),...measured});
  if(at>=0)list.items[at]=item;else list.items.push(item);
  copyFileSync(made,join(root,kind,file));
  writeFileSync(join(root,kind,'manifest.json'),JSON.stringify(list,null,2)+'\n');
  return item;
 }finally{rmSync(work,{recursive:true,force:true})}
}

/** Every problem in words. An empty list means the library can be relied on. @returns {string[]} */
export function check(root=home){
 const out=[],heard=[];
 for(const kind of ['scenes','tracks']){
  const seen=new Set();
  for(const item of manifest(root,kind).items){
   const say=what=>out.push(`${kind}/${item.id}: ${what}`),missing=gaps(item);
   if(seen.has(item.id))say('the id is used twice');
   seen.add(item.id);
   if(missing.length)say('missing or invalid '+missing.join(', '));
   else if(isStudyReady(item)&&!credit(item))say('approved, but has no usable credit. '+creditForm);
   if(!/^[a-z0-9][a-z0-9-]*$/.test(item.id)||item.file!==item.id+(kind==='scenes'?'.png':'.mp3')){say('the file name must be the id plus .png or .mp3');continue}
   let data;
   try{data=readFileSync(join(root,kind,item.file))}catch{say('the file is missing');continue}
   if(sha256(data)!==item.sha256){say('the file has changed since it was added');continue}
   if(kind==='scenes'){
    // A PNG states its width and height in bytes 16 to 23.
    if(data.length<24||data.readUInt32BE(16)!==target.width||data.readUInt32BE(20)!==target.height)say(`not ${target.width} x ${target.height}`);
    continue;
   }
   try{
    const {seconds,lufs}=listen([...local,'-i',join(root,kind,item.file)]);
    heard.push({id:item.id,lufs});
    if(Math.abs(seconds-target.seconds)>.1||Math.abs(seconds-item.seconds)>.1)say(`lasts ${seconds.toFixed(2)} seconds, not ${target.seconds} as it should`);
    if(Math.abs(lufs-target.lufs)>1)say(`${lufs} LUFS is more than 1 LU away from the target ${target.lufs}`);
    if(Math.abs(lufs-item.lufs)>.5)say(`the manifest says ${item.lufs} LUFS, measured ${lufs}`);
   }catch(e){say('loudness not checked. '+e.message)}
  }
 }
 heard.sort((a,b)=>a.lufs-b.lufs);
 const low=heard[0],high=heard.at(-1);
 // Rounded, because 0.1 steps do not subtract exactly.
 if(low&&Math.round((high.lufs-low.lufs)*10)>10)out.push(`tracks: ${high.id} is ${(high.lufs-low.lufs).toFixed(1)} LU louder than ${low.id}. The limit is 1.`);
 return out;
}

/** Generated tones, so other tasks can work before real tracks arrive. @returns {string[]} the ids it made */
export function placeholders(root=home){
 const have=new Set(manifest(root,'tracks').items.map(x=>x.id)),made=[];
 for(const [cue,notes] of /** @type {[string,number[]][]} */([['calm',[196,220,262]],['tense',[98,110,123]]]))notes.forEach((hz,i)=>{
  const id=cue+'-'+(i+1);
  if(have.has(id))return;
  const tone=ratio=>`sin(2*PI*${hz*ratio}*t)`;
  // Calm: a major chord that swells slowly. Tense: two close semitones that pulse.
  const wave=cue==='calm'?`(${tone(1)}+${tone(1.25)}+${tone(1.5)})*(0.8+0.2*sin(2*PI*0.2*t))`:`(${tone(1)}+${tone(1.0595)}+${tone(2.1189)})*(0.6+0.4*sin(2*PI*4*t))`;
  add(['-f','lavfi','-i',`aevalsrc=0.1*${wave}:s=48000:d=${target.seconds}`],
   {id,cue,placeholder:true,source:'Generated by node tools/library.mjs placeholders',license:'Generated for this project, no third-party material'},root);
  made.push(id);
 });
 return made;
}

function main(){
 const {values:v,positionals:[command,file,...rest]}=parseArgs({allowPositionals:true,options:{id:{type:'string'},source:{type:'string'},
  license:{type:'string'},'approved-by':{type:'string'},cue:{type:'string'},start:{type:'string'}}});
 if(command==='add'&&file&&!rest.length){
  const item=add(file,{...v,approvedBy:v['approved-by']});
  console.log(`Added ${item.id}.`+(item.approved_by?'':' Nobody has approved it yet, so no study can use it. Fill in approved_by in the manifest.'));
 }else if(command==='placeholders'&&!file)console.log('Made: '+(placeholders().join(', ')||'nothing, all six ids are taken'));
 else if(command==='check'&&!file){
  const found=check();
  for(const p of found)console.error(p);
  const items=['scenes','tracks'].flatMap(kind=>manifest(home,kind).items),waiting=items.filter(x=>!isStudyReady(x));
  if(waiting.length)console.log('Not ready for a study (placeholder, incomplete or not approved): '+waiting.map(x=>x.id).join(', '));
  if(found.length)process.exitCode=1;else console.log(`Library is fine: ${items.length} items.`);
 }else{console.error(usage);process.exitCode=1}
}
if(import.meta.main)try{main()}catch(e){console.error(e.message);process.exitCode=1}
