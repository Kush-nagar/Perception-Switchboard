import {axes, neutral, grade, direct, evaluate, fit, examples, benchmark, summarize, round, avg} from './engine.mjs';
const $=id=>document.getElementById(id), all=q=>[...document.querySelectorAll(q)];
const offline=location.protocol==='file:', key='ps.v1', board=$('screen'), ctx=board.getContext('2d');
const sceneList={store:{title:'After hours',url:document.querySelector('[data-scene="store"] img').src},
 coast:{title:'Last light',url:document.querySelector('[data-scene="coast"] img').src}};
const buffers={}, tracks=[null,null], audio=new Audio();
let scene='store',mode='solo',view='A',records=[],raw,small,run=[],grades=[{...neutral},{...neutral}],
  selected=0,session,order,step,notice,training=null,active=false,loadId=0,engineId='local';
const condition=()=>$('condition').value, hasSound=()=>['Sound only','Combined'].includes(condition());
const permitted=()=>({'Light only':['light'],'Palette only':['heat','color'],'Sound only':[]}[condition()]||axes);
const tag=i=>hasSound()?Number($('tone'+i).value):0;
const cues=i=>hasSound()?tracks[i]?.hash||'missing':'silent';
const fmt=x=>x>0?'+'+x:String(x);
function el(kind,value,parent){
  const n=document.createElement(kind);n.textContent=value;if(parent)parent.append(n);return n;
}
function tell(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(notice);notice=setTimeout(()=>$('toast').hidden=true,4800)}
async function api(path,method='GET',body){
 const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const out=await r.json();if(!r.ok)throw Error(out.error);return out;
}
function saveFile(name,data,type){
 const url=URL.createObjectURL(new Blob([data],{type}));
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function saveJSON(name,data){saveFile(name+'.json',JSON.stringify(data,null,2),'application/json')}
function timestamp(){return new Date().toISOString()}
async function fingerprint(file){
 const b=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
 return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function table(root,heads,rows){
 const wrap=el('div','',root);wrap.className='scroll';const t=el('table','',wrap);
 const head=t.createTHead().insertRow();for(const h of heads)el('th',h,head);
 const body=t.createTBody();
 for(const row of rows){const tr=body.insertRow();for(const v of row){const c=tr.insertCell();if(v instanceof Node)c.append(v);else c.textContent=v}}
}
function refresh(){training=fit(examples(records));$('count').textContent=records.length}
function clearRun(){
 run=[];engineId='manual';$('log').textContent='Run a director to inspect scores and revisions. Manual edits replace the current run.';
 $('saveTrace').disabled=true;
}
function drawPixels(canvas,pixels){
 canvas.getContext('2d').putImageData(new ImageData(pixels,canvas.width,canvas.height),0,0);
}
function render(i){
 const key=JSON.stringify(grades[i]);
 if(buffers[i]?.key!==key)buffers[i]={key,img:new ImageData(grade(raw,grades[i]),board.width,board.height)};
 return buffers[i].img;
}
function display(){
 if(!raw)return;
 const split=view==='split',pct=+$('wipe').value;
 $('wipe').hidden=$('divider').hidden=!split;$('divider').style.left=pct+'%';
 ctx.putImageData(render(view==='B'?1:0),0,0);
 if(split){const x=Math.round(board.width*pct/100);ctx.putImageData(render(1),0,0,x,0,board.width-x,board.height)}
 $('tag').textContent=split?'A  /  B':(view==='A'?'A · ':'B · ')+labelFor(view==='A'?0:1).toUpperCase();
 for(const b of all('[data-view]'))b.classList.toggle('on',b.dataset.view===view);
 $('listen').disabled=!hasSound()||!tracks[view==='B'?1:0];
 $('listen').textContent=audio.paused?(split?'▷ Play A':'▷ Play sound'):'Ⅱ Pause';
}
function labelFor(i){return run[i]?.goal||(i||axes.some(k=>grades[0][k])?'Manual':'Source')}
function show(v){audio.pause();view=v;display()}
function reset(){
 grades=[{...neutral},{...neutral}];clearRun();show('A');sync();
}
function sync(){
 for(const k of axes){
  $(k).value=grades[1][k];$(k+'Out').value=fmt(grades[1][k]);$(k).disabled=!permitted().includes(k)||active;
 }
 $('tracks').hidden=!hasSound();$('sliders').hidden=$('manual').hidden=$('pin').hidden=!permitted().length;
 $('goalBox').hidden=mode==='duel'||!permitted().length;
 $('versus').hidden=mode!=='duel'||!permitted().length;
 $('modes').hidden=!permitted().length;
 $('run').textContent=!permitted().length?'Compare audio cues':mode==='duel'?'✧  Run both directors':'✧  Run director';
 $('info').textContent=!permitted().length?'The two frames are identical. Only the soundtrack changes.':$('engine').value==='vision'?'Uses the local vision model. A run can take several minutes.':'Pixel-based search · '+(training?'ridge model fitted on '+records.length*2+' ratings':'rule-based critics · learning starts at 8 ratings');
 $('engine').disabled=!permitted().length;
 $('briefBox').hidden=$('engine').disabled||$('engine').value!=='vision';
 for(const b of all('[data-view] span'))b.textContent=labelFor(b.parentElement.dataset.view==='A'?0:1);
}
async function loadScene(id){
 const token=++loadId,img=new Image();img.src=sceneList[id].url;
 try{await img.decode()}catch{tell('Could not read that image. Try JPEG, PNG or WebP.');return}
 if(token!==loadId)return;
 scene=id;
 const scale=Math.max(board.width/img.width,board.height/img.height),w=img.width*scale,h=img.height*scale;
 ctx.fillStyle='black';ctx.fillRect(0,0,board.width,board.height);ctx.drawImage(img,(board.width-w)/2,(board.height-h)/2,w,h);
 raw=ctx.getImageData(0,0,board.width,board.height).data;
 const mini=document.createElement('canvas');mini.width=256;mini.height=144;
 mini.getContext('2d').drawImage(board,0,0,256,144);
 small=mini.getContext('2d').getImageData(0,0,256,144).data;
 delete buffers[0];delete buffers[1];
 $('number').textContent='SCENE '+String(Object.keys(sceneList).indexOf(id)+1).padStart(2,'0')+' / '+String(Object.keys(sceneList).length).padStart(2,'0');
 $('title').textContent=sceneList[id].title;
 for(const b of all('[data-scene]'))b.classList.toggle('picked',b.dataset.scene===id);
 reset();
}
function visionFrame(g){
 const c=document.createElement('canvas');c.width=256;c.height=144;drawPixels(c,grade(small,g));return c.toDataURL('image/jpeg',.9).split(',')[1];
}
function checkSound(){
 if(!hasSound())return true;
 if(!tracks.every(Boolean)){tell('Choose both audio files first.');return false}
 if(cues(0)===cues(1)){tell('Use different tracks for A and B.');return false}
 return true;
}
function preview(i){
 const r=evaluate(small,grades[i],tag(i),training);
 return {goal:labelFor(i),best:r,trace:[]};
}
function notebook(){
 const box=$('log');box.replaceChildren();
 for(let i=0;i<2;i++){
  const {goal,best,trace}=run[i];
  el('h3',(i?'B':'A')+' · '+goal+'  /  predicted '+best.score+' out of 10',box);
  const rows=trace.length?trace:[best];
  table(box,['Pass','Light critic','Palette critic','Cue critic','Learned','Vision','Prediction','Vetoes'],
   rows.map(t=>[(t.step||'Base')+(best===t?' ✓':''),t.p.brightness,t.p.palette,t.p.cues,t.p.learned??'—',t.view?.score??'—',t.score,t.vetoed??0]));
  for(const t of trace){
   const d=el('details','',box);el('summary','Pass '+t.step+' · '+t.advice+' · '+t.clip+'% clipped',d);
   el('p',axes.map(k=>k+' '+fmt(t.g[k])).join('  /  ')+' · '+t.attempts+' proposals',d);
   if(t.draft)el('p','Vision director proposal · '+t.draft.reason,d);
   if(t.view)el('p','Blind visual critique · '+t.view.reason,d);
  }
 }
 el('p','All scores estimate invitingness. Critics use visible cues or track labels. Only the blind test records human responses.',box);
 $('saveTrace').disabled=false;
}
async function execute(){
 if(active||!raw||!checkSound())return;
 active=true;audio.pause();$('lab').inert=true;$('results').disabled=true;
 const ask=$('engine').value==='vision'&&permitted().length?(role,image,context)=>api('infer','POST',{role,image,context:role==='director'?{...context,brief:$('brief').value}:{} }):null;
 const plan=async (goal,i)=>direct({src:small,goal,allowed:permitted(),sound:tag(i),model:training,ask,frame:visionFrame,
  progress:n=>{$('info').textContent=goal+' · pass '+n+' of 3…'}});
 let error;
 try{
  const a=mode==='duel'&&permitted().length?await plan('Welcoming',0):{...preview(0),goal:axes.some(k=>grades[0][k])?'Fixed':'Source'};
  const b=permitted().length?await plan(mode==='duel'?'Eerie':$('goal').value,1):{...preview(1),goal:'Audio B'};
  run=[a,b];engineId=ask?$('engine').selectedOptions[0].text:'cue-search';
  if(ask)for(const side of run)if(side.trace.length)side.brief=$('brief').value;
  grades=[{...a.best.g},{...b.best.g}];show('split');notebook();
 }catch(e){error=e.message;tell(error)}
 finally{active=false;$('lab').inert=false;$('results').disabled=false;sync();if(error)$('info').textContent=error}
}
function beginStudy(){
 if(!raw||!checkSound())return;
 if(!hasSound()&&axes.every(k=>grades[0][k]===grades[1][k]))return tell('Make two different edits or run the director first.');
 audio.pause();order=crypto.getRandomValues(new Uint8Array(1))[0]%2?[0,1]:[1,0];
 session={id:crypto.randomUUID(),scene,condition:condition(),time:timestamp(),order:order[0]?'BA':'AB',engine:engineId,
  arms:[0,1].map(i=>{const a=run[i]||preview(i);return {g:{...a.best.g},track:cues(i),goal:a.goal,score:a.best.score,x:a.best.x,critics:a.best.p,trace:a.trace,brief:a.brief}})};
 $('step').textContent='BLIND TEST';$('consent').hidden=false;$('trial').hidden=$('thanks').hidden=true;
 $('audioNote').textContent=hasSound()?'Use headphones at a comfortable volume. Each clip starts automatically.':'Both scenes are silent.';
 $('warning').textContent='';$('study').showModal();
}
let playingTrial=false;
function stopTrial(){playingTrial=false;audio.pause();$('study').close();session=null;display()}
function playTrack(i){audio.src=tracks[i].url;audio.volume=.55;audio.currentTime=0;return audio.play()}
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
function ended(){
 if(!playingTrial)return;
 playingTrial=false;$('warning').textContent='';for(const b of all('#scale button'))b.disabled=false;
}
async function advance(){
 if(!selected||playingTrial)return;
 session.arms[order[step]].y=selected;
 if(!step){step=1;return trial()}
 $('advance').disabled=$('cancel').disabled=true;
 try{
  if(offline)localStorage.setItem(key,JSON.stringify([...records,session]));
  else await api('sessions','POST',session);
  records.push(session);refresh();sync();$('trial').hidden=true;
  $('step').textContent='COMPLETE';$('thanks').hidden=false;$('warning').textContent='';
 }catch(e){$('warning').textContent='Not saved. '+e.message;$('advance').disabled=false}
 finally{$('cancel').disabled=false}
}
function showReport(open){
 audio.pause();$('lab').hidden=open;$('report').hidden=!open;
 $('studio').classList.toggle('on',!open);$('results').classList.toggle('on',open);
 if(!open)return;
 const root=$('stats');root.replaceChildren();
 $('csv').disabled=$('json').disabled=!records.length;
 function box(title){const b=el('section','',root);b.className='box';el('h2',title,b);return b}
 if(!records.length){
  const b=box('No paired ratings yet');el('p','Run a director in Studio, then start a blind test. Predictions stay separate from viewer scores.',b);
  const go=el('button','Back to studio',b);go.onclick=()=>showReport(false);return;
 }
 const b=box('How did the audience split?');
 el('p','Each row groups identical scene, control and track pairs. Δ is B minus A. Sessions can include repeat viewers. MAE is the mean absolute gap between recorded predictions and ratings.',b);
 const groups=new Map();
 for(const r of records){const k=JSON.stringify([r.scene,r.condition,r.arms.map(a=>[a.g,a.track])]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)}
 const rows=[...groups.values()].map((group,i)=>{
  const s=summarize(group);return [i+1,sceneList[group[0].scene]?.title||group[0].scene.slice(0,8),group[0].condition,s.n,fmt(s.mean),s.down,s.same,s.up,s.mae];
 });
 table(b,['Pair','Scene','Change','Sessions','Mean Δ','A higher','Tie','B higher','MAE'],rows);
 const bench=benchmark(records),c=box('Unseen-scene evaluation');
 el('p','Train on other scenes, hold out an entire scene, then compute error in rating points. Lower is better. Only folds with at least eight training ratings count. The same person may appear in multiple folds.',c);
 if(bench.n)table(c,['Scored ratings','Train mean','Visual rules','Cue rules','Ridge'],[[bench.n,...bench.mae]]);
 else el('p','Collect four pairs on one scene and at least one on another to see the first eligible fold.',c);
 const d=box('Session log');
 table(d,['Date','Pair','Order','A','B','Δ','Predicted A / B',''],records.slice().reverse().map(r=>{
  const [a,b]=r.arms,del=el('button','Delete');del.onclick=async()=>{
   if(!confirm('Delete just this pair of ratings?'))return;
   const next=records.filter(x=>x.id!==r.id);
   try{if(offline)localStorage.setItem(key,JSON.stringify(next));else await api('sessions/'+r.id,'DELETE');
    records=next;refresh();clearRun();sync();showReport(true)}catch(e){tell(e.message)}
  };
  return [new Date(r.time).toLocaleString(),[...groups.values()].findIndex(g=>g.includes(r))+1,r.order,a.y,b.y,fmt(b.y-a.y),a.score+' / '+b.score,del];
 }));
}
function exportCsv(){
 const rows=[['session','time','scene','condition','order','arm','goal','track_hash','cue_tag',...axes,'prediction','rating']];
 for(const r of records)r.arms.forEach((a,i)=>rows.push([r.id,r.time,r.scene,r.condition,r.order,i?'B':'A',a.goal,a.track,a.x[5],...axes.map(k=>a.g[k]),a.score,a.y]));
 const cell=x=>'"'+(typeof x==='string'?x.replace(/^[=+@-]/,"'$&").replaceAll('"','""'):x)+'"';
 saveFile('ratings.csv',rows.map(row=>row.map(cell).join(',')).join('\r\n'),'text/csv');
}
async function init(){
 for(const [i,k] of axes.entries()){
  const l=el('label',['Exposure','Temperature','Saturation','Contrast'][i],$('sliders'));l.htmlFor=k;
  el('output','0',l).id=k+'Out';
  const s=el('input','',$('sliders'));Object.assign(s,{type:'range',min:-100,max:100,value:0,id:k});
  s.oninput=()=>{grades[1][k]=+s.value;clearRun();show(view==='split'?'split':'B');sync()};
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
 for(let i=1;i<=10;i++){
  const b=el('button',i,$('scale'));b.onclick=()=>{selected=i;for(const x of all('#scale button'))x.classList.toggle('on',x===b);$('advance').disabled=false};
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
 $('pin').onclick=()=>{grades[0]={...grades[1]};clearRun();show('B');sync()};
 for(const b of all('[data-mode]'))b.onclick=()=>{mode=b.dataset.mode;for(const v of all('[data-mode]'))v.classList.toggle('on',v===b);reset()};
 for(const b of all('[data-view]'))b.onclick=()=>show(b.dataset.view);
 $('wipe').oninput=display;$('run').onclick=execute;
 $('listen').onclick=()=>audio.paused?playTrack(view==='B'?1:0).catch(()=>tell('Unsupported audio. Try WAV or MP3.')):audio.pause();
 audio.onplay=audio.onpause=display;audio.onended=ended;audio.ontimeupdate=()=>{if(audio.currentTime>=16){audio.pause();ended()}};
 $('export').onclick=()=>board.toBlob(b=>saveFile('switchboard-'+view+'.png',b,'image/png'));
 $('saveTrace').onclick=()=>saveJSON('director-run',{scene,condition:condition(),engineId,run,tracks:[cues(0),cues(1)]});
 $('start').onclick=beginStudy;$('begin').onclick=()=>{step=0;trial()};
 $('advance').onclick=advance;$('done').onclick=$('cancel').onclick=stopTrial;
 $('study').oncancel=e=>{e.preventDefault();if(!$('cancel').disabled)stopTrial()};
 $('results').onclick=()=>showReport(true);$('studio').onclick=()=>showReport(false);
 $('csv').onclick=exportCsv;$('json').onclick=()=>saveJSON('sessions',{schema:1,records});
 try{
  if(offline){records=JSON.parse(localStorage.getItem(key)||'[]');$('status').textContent='Browser storage'}
  else{
   const state=await api('state');records=state.records;$('status').textContent='Local SQLite';
   if(state.model)$('engine').add(new Option('Vision · '+state.model,'vision'));
  }
 }catch{tell('Storage unavailable. Check browser settings or start the local server.')}
 refresh();await loadScene(scene);
}
init().catch(e=>tell(e.message));
