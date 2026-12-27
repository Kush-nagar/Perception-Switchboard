// The study pages: welcome, sound check, practice, the scenes with one short check, the last questions, thank you.
// A study of pairs has the welcome, practice, the pairs (views in pair.mjs) and the thank you page.
// The server keeps the order and the answers. This page keeps only the code, in this browser.
import {keep,picture,play,practiceSound,sound,testSound,wake} from './media.mjs';
import {choosing,pairConsent,pairForm,practiceQuestion} from './pair.mjs';

const main=document.getElementById('study'),study=location.hash.slice(1),key='study:'+study;
const $=selector=>main.querySelector(selector);
// `turn` changes with every view, so that a late reply never replaces what the person sees by then.
let turn=0,halt=()=>{},total=12;
/** @typedef {{total:number,sound:boolean,questions?:string[],pairs?:boolean}} About what the server says about the study */
/** @type {About|null} */
let about=null;
/** `unsent`: a trial whose picture did not load, until the server has noted it. @type {({code:string,ready:boolean,finished:boolean,unsent?:string}&About)|null} */
let person=null;
/** A study without any sound: no sound check, no waiting, and the sound output stays untouched. */
const silent=()=>(person??about)?.sound===false;
/** A study of pairs: two pictures and a choice instead of scenes and ratings. */
const paired=()=>!!(person??about)?.pairs;
const given=()=>paired()?'choices':'ratings';
try{person=JSON.parse(localStorage.getItem(key))}catch{}
total=person?.total??total;
function remember(changes){
 person={...person,...changes};
 try{localStorage.setItem(key,JSON.stringify(person))}catch{}
}
function forget(){
 person=null;
 try{localStorage.removeItem(key)}catch{}
}

/** @returns {Promise<{status:number,data?:any}>} status 0: no connection, or a reply that cannot be read */
async function post(action,body){
 try{
  const res=await fetch('/api/study/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  return {status:res.status,data:await res.json()};
 }catch{return {status:0}}
}
const lost=reply=>!reply.status||reply.status>=500;
/** One request at a time. `send` answers false if the connection failed: then the same button tries again. */
async function sending(button,send){
 const label=button.textContent,mine=turn;
 button.disabled=true;
 button.textContent='One moment…';
 $('.error').textContent='';
 const ok=await send();
 if(mine!==turn)return;
 button.disabled=false;
 button.textContent=label;
 if(ok===false)$('.error').textContent='That did not work. Please check your connection and try again.';
}

/** Shows one view in place of the last one and wires the buttons that several views share. */
function view(name,html,{leave=true}={}){
 halt();
 halt=()=>{};
 turn++;
 main.dataset.view=name;
 if(paired())document.title='Compare some places';
 main.innerHTML=html+'<p class="error" role="alert"></p>'+(leave?'<footer><button type="button" class="link" id="leave">Stop for now</button></footer>':'');
 for(const element of main.querySelectorAll('.code'))element.textContent=person?.code??'';
 if($('#leave'))$('#leave').onclick=left;
 if($('#continue'))$('#continue').onclick=event=>sending(event.currentTarget,()=>person.ready?proceed():prepare());
 if($('#another'))$('#another').onclick=event=>sending(event.currentTarget,welcome);
 if($('#old'))$('#old').onsubmit=event=>{
  event.preventDefault();
  $('#olddone').textContent='';
  sending($('#delete-old'),async()=>{
   const reply=await post('withdraw',{code:$('#oldcode').value.trim()});
   if(lost(reply))return false;
   $('#olddone').textContent=reply.status===200?'Your answers are deleted.':'We do not know this code. Please check it.';
  });
 };
 const remove=$('#delete');
 // Asks once more inside the page. The second click of a double click does not count.
 if(remove)remove.onclick=event=>{
  if(event.detail>1)return;
  if(!remove.dataset.sure){
   remove.dataset.sure='yes';
   remove.textContent='Yes, delete my answers';
   $('.error').textContent='Press again to delete all your answers. This cannot be undone.';
   return;
  }
  sending(remove,async()=>{
   const reply=await post('withdraw',{code:person.code});
   // 404: they are gone already.
   if(reply.status!==200&&reply.status!==404)return false;
   forget();
   over('deleted');
  });
 };
 scrollTo(0,0);
 $('h1').tabIndex=-1;
 $('h1').focus({preventScroll:true});
}
const another='<p><button type="button" class="link" id="another">Someone else will take part on this computer</button></p>';
const choices=(name,list)=>list.map(([value,text])=>`<label><input type="radio" name="${name}" value="${value}" required> ${text}</label>`).join('');
const numbers=name=>'<div class="scale">'+Array.from({length:10},(_,i)=>
 `<label><input type="radio" name="${name}" value="${i+1}" required><span>${i+1}</span></label>`).join('')+'</div>';

const old=`<details><summary>Already took part? Delete your answers</summary>
<form id="old"><label for="oldcode">Your code</label>
<div class="row"><input id="oldcode" autocomplete="off" autocapitalize="characters" spellcheck="false" required><button id="delete-old">Delete my answers</button></div>
<p id="olddone" role="status"></p></form></details>`;
const words=['zero','one','two','three','four','five','six','seven','eight','nine','ten'];
/** An estimate, not measured: one minute, and for each scene 25 seconds with its sound, or 10 without and 5 for each question. */
const minutes=({total,sound,questions=[]})=>Math.ceil(1+total*(sound?25:10+5*questions.length)/60);
const verbs=({questions})=>[['inviting','feels'],['bright','looks']].filter(([q])=>questions.includes(q)).map(([,verb])=>verb).join(' and ');
// DRAFT consent text. Not approved yet.
const consent=study=>{
 const time=words[minutes(study)]??minutes(study);
 const {title,intro,saved}=study.pairs?pairConsent(study.total,time):{title:'Rate some places',
  intro:`You will see ${study.total} pictures of places${study.sound?' and hear a sound with each':''}. ${study.sound?'Then':'For each one'} you say how the place ${verbs(study)} to you. It takes about ${time} minutes.${study.sound?' You need headphones.':''}`,
  saved:`a random code, your ratings, your answers to one short check and to a few last questions, how long each answer took,${study.sound?' whether the sound played,':''} and when you were last active`};
 return `<h1>${title}</h1>
<p>${intro}</p>
<h2>Before you agree</h2>
<ul>
<li>Taking part is your choice. You can stop at any time.</li>
<li>We save ${saved}.</li>
<li>We do not ask for your name or your email address.</li>
<li>Some details are explained only after the study, because knowing them now could change your answers.</li>
<li>If you stop early, the answers you gave stay saved. Press "Stop for now" to see your code. With the code you can delete them.</li>
<li>This browser keeps your code, so you can go on after a reload.</li>
<li>If you have questions, ask the person who invited you.</li>
<li>If you are under 18, please do not take part.</li>
</ul>
<form id="join">
<label class="check"><input type="checkbox" id="adult" required> I am 18 or older.</label>
<label class="check"><input type="checkbox" id="agree" required> I have read this and I agree to take part.</label>
<button class="primary" id="begin">Begin</button>
</form>
${old}`;
};
/** Forgets who was here and shows the first page. Answers false if the connection failed. */
async function welcome(){
 const mine=turn;
 if(!about){
  const reply=await post('about',{study});
  if(mine!==turn)return;
  if(lost(reply))return false;
  forget();
  if(reply.status!==200)return over('unknown');
  about=reply.data;
 }
 forget();
 view('welcome',consent(about),{leave:false});
 $('#join').onsubmit=event=>{
  event.preventDefault();
  sending($('#begin'),async()=>{
   const reply=await post('claim',{study});
   if(lost(reply))return false;
   if(reply.status!==200)return over(reply.status===404?'unknown':reply.data.error==='Study full'?'full':'closed');
   total=reply.data.total;
   remember({...reply.data,ready:false,finished:false});
   return prepare();
  });
 };
}
/** What comes before the first scene. */
const prepare=()=>paired()?pairPractice():silent()?practice():soundCheck();

function soundCheck(){
 let side=Math.random()<.5?0:1,wrong=0;
 view('sound',`<h1>Check your sound</h1>
<p>Put on your headphones. Press the button and set the volume so the sound is clear and comfortable. Then keep the volume the same until the end.</p>
<button type="button" id="play">Play the test sound</button>
<form><fieldset class="choices"><legend>At the end, the sound was only on one side. Which one?</legend>${choices('side',[['left','Left'],['right','Right'],['unsure','Both or not sure']])}</fieldset>
<div class="row"><button class="primary" id="next" disabled>Next</button><button type="button" id="anyway" hidden>Go on anyway</button></div></form>`);
 $('#play').onclick=async()=>{
  const mine=turn,running=await wake();
  if(mine!==turn)return;
  const failed=()=>{$('.error').textContent='The sound did not play. Please press the button again.'};
  halt();
  if(!running)return failed();
  $('.error').textContent='';
  halt=play(testSound(side),whole=>{
   if(!whole)return failed();
   $('#next').disabled=false;
  }).stop;
 };
 $('form').onsubmit=event=>{
  event.preventDefault();
  if($('form').elements.side.value===['left','right'][side])return sending($('#next'),practice);
  halt();
  side=Math.random()<.5?0:1;
  $('form').reset();
  $('#next').disabled=true;
  $('.error').textContent='That was not it. Check that your headphones are on the right way round and that both sides work. Then play the sound again.';
  if(++wrong>1)$('#anyway').hidden=false;
 };
 $('#anyway').onclick=event=>sending(event.currentTarget,practice);
}

const questions={inviting:['How inviting does this place feel?','not at all inviting','extremely inviting'],
 bright:['How bright does this place look?','very dark','very bright']};
/**
 * A picture, its sound once, then the questions. In a silent study the questions are open at once. The time counts from the picture.
 * @param {string} name @param {string} top
 * @param {{image:HTMLImageElement,buffer:AudioBuffer|false|null,order:string[]}} scene buffer: null for no sound, false for a sound that cannot play
 * @param {(body:{answers:any,audio_ok:boolean,ms:number})=>any} done
 */
function trial(name,top,{image,buffer,order},done){
 view(name,`${top}<div class="picture"></div><p id="state" role="status"></p><form>${order.map(q=>
  `<fieldset disabled aria-describedby="ends-${q}"><legend>${questions[q][0]}</legend>${numbers(q)}
<p class="ends" id="ends-${q}"><span>1: ${questions[q][1]}</span><span>10: ${questions[q][2]}</span></p></fieldset>`).join('')}
<button class="primary" id="next" disabled>Next</button></form>`);
 const form=$('form'),button=$('#next'),state=$('#state'),sets=main.querySelectorAll('fieldset');
 let audio_ok=true,t0,body;
 const open=(text='The questions are open.')=>{
  for(const set of sets)set.disabled=false;
  button.disabled=false;
  state.textContent=text;
 };
 const failed=()=>{
  audio_ok=false;
  open('The sound did not play properly. That is not your fault. Please answer for the picture alone.');
 };
 form.onsubmit=event=>{
  event.preventDefault();
  if(button.disabled)return;
  // Taken once: trying again sends the same answer.
  body??={answers:Object.fromEntries(order.map(q=>[q,Number(form.elements[q].value)])),audio_ok,ms:Math.round(performance.now()-t0)};
  for(const set of sets)set.disabled=true;
  sending(button,()=>done(body));
 };
 $('.picture').append(image);
 // The picture and the sound start in this same task.
 if(buffer){
  state.textContent='Listen until the sound ends. Then the questions open.';
  const playing=play(buffer,whole=>whole?open():failed());
  t0=playing.t0;
  halt=playing.stop;
 }else{
  t0=performance.now();
  if(silent())return open('Look at the place. Then answer.');
  if(buffer===false)return failed();
  state.textContent='Look at the place. The questions open soon.';
  const timer=setTimeout(()=>open(),15010);
  halt=()=>clearTimeout(timer);
 }
}

async function practice(){
 const mine=turn,image=await picture('practice.webp').catch(()=>null),running=!silent()&&await wake();
 if(mine!==turn)return;
 if(!image)return retry(practice);
 trial('practice','<h1>Practice</h1><p>This is practice. Nothing here is saved.</p>',
  {image,buffer:running&&practiceSound(),order:person.questions??['inviting','bright']},start);
}

async function pairPractice(){
 const mine=turn,images=await picture('practice.webp').then(async image=>{
  // The same picture twice, the second one made a little different.
  const other=/** @type {HTMLImageElement} */(image.cloneNode());
  await other.decode();
  other.className='changed';
  return [image,other];
 }).catch(()=>null);
 if(mine!==turn)return;
 if(!images)return retry(pairPractice);
 view('practice',`<h1>Practice</h1><p>This is practice. Nothing here is saved.</p>${pairForm}`);
 choosing($('form'),images,practiceQuestion,start);
}

function start(){
 view('start',`<h1>Ready?</h1><p>Now come ${total} ${paired()?'pairs':'scenes'}.</p>
<ul>${silent()?'':'<li>Each sound plays once.</li>'}<li>There are no right or wrong answers.</li>${paired()?'':'<li>There is one short check on the way.</li>'}</ul>
<button class="primary" id="go">Start</button>`);
 $('#go').onclick=event=>{
  remember({ready:true});
  sending(event.currentTarget,proceed);
 };
}

/** Asks where the person is and shows that, unless they moved on since `mine`. Answers false if the connection failed. */
async function proceed(mine=turn){
 if(mine!==turn)return;
 if(!await report())return false;
 if(mine!==turn)return;
 const reply=await post('next',{code:person.code});
 if(mine===turn)return follow(reply);
}
function follow(reply){
 if(lost(reply))return false;
 if(reply.status===200)return show(reply.data);
 if(reply.status===404)return welcome();
 if(reply.status===410)over('expired');
 else if(person.finished)thanks();
 else over('closed');
}
function show(next){
 const {done,attention,trial:now,upcoming,recognition}=next;
 total=next.total;
 if(done===total)remember({finished:true});
 // A study of pairs: `pair` is null once all are answered.
 if('pair' in next){
  keep([next.pair?.left,next.pair?.right,upcoming?.left,upcoming?.right]);
  return next.pair?twoPictures(next):thanks();
 }
 keep([now?.image,now?.audio,upcoming?.image,upcoming?.audio,recognition?.image]);
 if(attention)return check(next);
 if(now)return scene(next);
 if(recognition)return recognize(recognition);
 thanks();
}
/** Loads ahead. A failure here shows when the file is needed. */
function preload(next){
 if(!next)return;
 picture(next.image).catch(()=>{});
 if(next.audio)sound(next.audio).catch(()=>{});
}

async function scene({done,trial:{id,image:url,audio,questions:order},upcoming}){
 const mine=turn,[image,loaded]=await Promise.all([picture(url).catch(()=>null),
  audio?sound(audio).catch(()=>/** @type {false} */(false)):null]);
 const running=!silent()&&await wake();
 if(mine!==turn)return;
 if(!image)return retry();
 trial('scene',`<h1>Scene ${done+1} of ${total}</h1>`,{image,buffer:loaded&&!running?false:loaded,order},async body=>{
  const mine=turn,reply=await post('answer',{code:person.code,id,...body});
  if(mine!==turn)return;
  if(lost(reply))return false;
  // Finished once the ratings are saved, even if the study closes right after.
  if(reply.status===200&&done+1===total)remember({finished:true});
  return proceed();
 });
 preload(upcoming);
}

/** A choice between two pictures. Neither is shown before both are ready. */
async function twoPictures({done,pair:{id,question,left,right},upcoming}){
 const mine=turn,images=await Promise.all([picture(left),picture(right)]).catch(()=>null);
 if(mine!==turn)return;
 if(!images)return unloaded(id);
 view('pair',`<h1>Pair ${done+1} of ${total}</h1>${pairForm}`);
 choosing($('form'),images,question,made=>sending($('#next'),async()=>{
  const mine=turn,reply=await post('choose',{code:person.code,id,...made});
  if(mine!==turn)return;
  if(lost(reply))return false;
  if(reply.status===200&&done+1===total)remember({finished:true});
  return proceed();
 }));
 // Loaded ahead. A failure here shows, and is noted, when the pair is due.
 if(upcoming)for(const url of [upcoming.left,upcoming.right])picture(url).catch(()=>{});
}
/** A picture of the pair that is due did not load. The server has to note that before the page goes on, see proceed(). */
function unloaded(id){
 // Kept in this browser, so that it is not lost without a connection or in a reload.
 remember({unsent:id});
 view('retry',`<h1>A picture did not load</h1><p>Please check your connection. Then try again.<br>Your code: <strong class="code"></strong></p>
<button class="primary" id="retry">Try again</button>`);
 $('#retry').onclick=event=>sending(event.currentTarget,proceed);
 report();
}
/** Sends the note about a picture that did not load, if one is waiting. Answers false while it is not saved. */
async function report(){
 const id=person?.unsent;
 if(!id)return true;
 const {status}=await post('failed',{code:person.code,id});
 // With 404, 409 or 410 the server will never take it, and `next` says what happened.
 if(![200,404,409,410].includes(status))return false;
 if(person?.unsent===id)remember({unsent:null});
 return true;
}

function check({attention,trial:coming}){
 let body;
 const send=async()=>{
  const mine=turn;
  let reply=await post('attention',body);
  if(mine!==turn)return;
  if(lost(reply)&&!body.technical_error){
   body={code:person.code,technical_error:true};
   reply=await post('attention',body);
  }
  return lost(reply)?false:proceed(mine);
 };
 preload(coming);
 try{
  if(!attention.instruction)throw Error('No instruction');
  view('check',`<h1>A short check</h1><form><fieldset><legend></legend>${numbers('choice')}</fieldset><button class="primary" id="next">Next</button></form>`);
  $('legend').textContent=attention.instruction;
  $('form').onsubmit=event=>{
   event.preventDefault();
   body??={code:person.code,choice:Number($('form').elements.choice.value)};
   $('fieldset').disabled=true;
   sending($('#next'),send);
  };
 }catch{
  body={code:person.code,technical_error:true};
  view('check','<h1>A short check</h1><button class="primary" id="next">Go on</button>');
  $('#next').onclick=event=>sending(event.currentTarget,send);
  sending($('#next'),send);
 }
}

async function recognize({id,image:url,question,done}){
 const mine=turn,image=await picture(url).catch(()=>null);
 if(mine!==turn)return;
 if(!image)return thanks();
 view('recognize',`<h1>Last questions: ${done+1} of ${total}</h1>
<p>All your ratings are saved. These last questions are quick.<br>Your code: <strong class="code"></strong></p>
<div class="picture"></div><form><fieldset class="choices"><legend></legend>${choices('recognized',[['yes','Yes'],['no','No'],['not_sure','Not sure']])}</fieldset>
<div class="row"><button class="primary" id="next">Next</button><button type="button" id="finish" hidden>Finish now</button></div></form>`);
 $('.picture').append(image);
 $('legend').textContent=question;
 let body;
 $('form').onsubmit=event=>{
  event.preventDefault();
  body??={code:person.code,id,recognized:$('form').elements.recognized.value};
  $('fieldset').disabled=true;
  sending($('#next'),async()=>{
   const mine=turn,ok=lost(await post('recognize',body))?false:await proceed(mine);
   if(ok===false&&$('#finish'))$('#finish').hidden=false;
   return ok;
  });
 };
 $('#finish').onclick=thanks;
}

function thanks(){
 remember({finished:true});
 view('thanks',`<h1>Thank you</h1><p>Your ${given()} are saved. You can close this page.</p>
<p>Your code: <strong class="code"></strong></p>
<button type="button" id="copy">Copy code</button> <span id="copied" role="status"></span>
<p>With this code your answers can be deleted later. Keep it if you may want that. To delete them, open the study link again, or give the code to the person who invited you.</p>
<p>If you would like to know more about the study, ask the person who invited you.</p>
<button type="button" id="delete">Delete my answers</button>${another}`,{leave:false});
 // Below the line for messages, so that a long list does not push that out of sight.
 main.insertAdjacentHTML('beforeend','<section id="credits" hidden></section>');
 credits();
 $('#copy').onclick=async()=>{
  try{
   await navigator.clipboard.writeText(person.code);
   $('#copied').textContent='Copied.';
  }catch{$('#copied').textContent='Please write the code down.'}
 };
}

/** Whom to thank for the material. The server says it only to someone who has finished, so nothing of it is in this file. */
async function credits(again=false){
 const mine=turn,reply=await post('credits',{code:person.code}),place=$('#credits');
 if(mine!==turn)return;
 const add=(parent,tag,text='',more={})=>parent.appendChild(Object.assign(document.createElement(tag),{textContent:text},more));
 const link=(parent,text,href)=>href?add(parent,'a',text,{href,target:'_blank',rel:'noopener noreferrer'}):parent.append(text);
 place.replaceChildren();
 if(lost(reply)){
  add(place,'p','The credits did not load. ');
  const button=add(place,'button','Try again',{type:'button',onclick(){
   // Not disabled: that would take the focus away.
   button.onclick=null;
   button.textContent='One moment…';
   credits(true);
  }});
 }else if(reply.status===200&&reply.data.length){
  add(place,'h2','Credits',{tabIndex:-1});
  for(const {heading,note,items} of reply.data){
   add(place,'h3',heading);
   add(place,'p',note);
   const list=add(place,'ul');
   for(const {title,author,link:original,license,terms} of items){
    const line=add(list,'li');
    link(line,title,original);
    line.append(' by '+author+'. ');
    link(line,license,terms);
   }
  }
 }
 place.hidden=!place.hasChildNodes();
 // The pressed button is gone. The keyboard goes on from what took its place.
 if(again)place.querySelector(/** @type {any} */('button,h2'))?.focus({preventScroll:true});
}

function resume(done){
 view('resume',`<h1>Welcome back</h1><p>${person.finished?`All your ${given()} are saved.`:done===undefined?'':`You have done ${done} of ${total} ${paired()?'pairs':'scenes'}.`}</p>
<p>Your code: <strong class="code"></strong><br>With it your answers can be deleted. If someone else takes part on this computer now, write it down first.</p>
<button class="primary" id="continue">Go on</button>${another}`);
}

function left(){
 view('left',`<h1>You stopped</h1><p>Your code: <strong class="code"></strong></p>
<p>${person.finished?`All your ${given()} are saved.`:'Your answers so far are saved. You can go on now, or later in this browser. If you are away for more than an hour, your place may go to someone else.'}</p>
<div class="row"><button class="primary" id="continue">Go on</button><button type="button" id="delete">Delete my answers</button></div>`,{leave:false});
}

function retry(again=proceed){
 view('retry',`<h1>The picture did not load</h1><p>Please check your connection.<br>Your code: <strong class="code"></strong></p>
<button class="primary" id="retry">Try again</button>`);
 $('#retry').onclick=event=>sending(event.currentTarget,again);
}

const endings={closed:['This study is closed','It does not take answers any more. Thank you for your interest.'],
 full:['All places are taken','There is no free place now. Thank you for your interest.'],
 expired:['Your place has run out','You were away for a long time, so your place was given to someone else.'],
 unknown:['This study is not open','Please check that you used the whole link you were given.'],
 deleted:['Your answers are deleted','Nothing you answered is kept. You can close this page.']};
function over(ending){
 const [title,text]=endings[ending];
 view('over',`<h1>${title}</h1><p>${text}</p>${person?'<p>Your code: <strong class="code"></strong></p><button type="button" id="delete">Delete my answers</button>':''}${ending==='unknown'&&!person?old:''}${another}`,{leave:false});
}

async function open(){
 if(!study)return view('over','<h1>This study is not open yet.</h1><p>Please use the link you were given.</p>',{leave:false});
 /** @param {any} shown */
 const first=async shown=>{
  if(await shown!==false)return;
  view('retry','<h1>The page did not load</h1><p>Please check your connection.</p><button class="primary" id="retry">Try again</button>',{leave:false});
  $('#retry').onclick=event=>sending(event.currentTarget,welcome);
 };
 if(!person?.code)return first(welcome());
 const reply=await post('next',{code:person.code});
 if(lost(reply))return resume();
 // A finished person goes straight on. Everyone else clicks first, so that sound may play.
 if(reply.status!==200||reply.data.done===reply.data.total)return first(follow(reply));
 total=reply.data.total;
 resume(reply.data.done);
}
addEventListener('hashchange',()=>location.reload());
// Sound may only start after a click. Waking the output inside the click itself works in every browser.
main.addEventListener('click',event=>{if(event.target.closest('button')&&!silent())wake()});
open();
