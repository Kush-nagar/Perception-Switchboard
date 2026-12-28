// Browser test of the participant pages, on a demo study in a temporary folder (e2e/demo-study.mjs).
// All answers here are simulated. The sounds are short tones so that a run takes seconds.
import assert from 'node:assert/strict';
import {demoStudy} from './demo-study.mjs';

const seconds=1.2,total=12;
const questions={inviting:'How inviting does this place feel?',bright:'How bright does this place look?'};
/** What a page, its source or its requests must never contain. */
const secret=/calm|tense|warm|\bcold|eerie|welcoming|predict|condition|simulated|demo-|placeholder|\btrack|[a-f0-9]{64}/i;

function tone(frequency){
 const rate=8000,n=rate*seconds,b=Buffer.alloc(44+n*2);
 b.write('RIFF',0);b.writeUInt32LE(36+n*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
 b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*frequency*i/rate)*3000),44+i*2);
 return b;
}
/** Notes in the page when each sound starts and when questions open. Runs before the page's own script. */
function spy(){
 // The page picks the ear of its test sound by chance. Here it is always the left one.
 Math.random=()=>0;
 const log=/** @type {any} */(window).log={sounds:[],opened:[]};
 const start=AudioBufferSourceNode.prototype.start;
 AudioBufferSourceNode.prototype.start=function(...args){
  log.sounds.push({at:performance.now(),seconds:this.buffer.duration,view:document.getElementById('study').dataset.view,
   fields:document.querySelectorAll('fieldset').length,open:document.querySelectorAll('fieldset:not(:disabled)').length,
   picture:[...document.images].some(i=>i.complete&&i.naturalWidth>0)});
  return start.apply(this,args);
 };
 new MutationObserver(list=>{
  if(list.some(m=>m.target.nodeName==='FIELDSET'&&!(/** @type {any} */(m.target)).disabled))log.opened.push(performance.now());
 }).observe(document,{subtree:true,attributes:true,attributeFilter:['disabled']});
}
/** Same browser as run.mjs, but sound needs a click first, as for real people. Headless mode does not ask for one by itself. */
async function normalBrowser(page){
 const type=page.context().browser().browserType();
 for(const channel of process.env.E2E_CHANNEL?[process.env.E2E_CHANNEL]:['chrome','msedge'])
  try{return await type.launch({channel,args:['--autoplay-policy=document-user-activation-required']})}catch{}
 throw Error('No installed browser could launch');
}

/** @param {{page:import('playwright-core').Page, origin:string}} env */
export default async function participant({page:studio,origin}){
 const demo=await demoStudy({sounds:[300,350,400,450,500,550].map(tone)}),closing=await demoStudy({sounds:[310,360,410,460,510,560].map(tone)}),quiet=await demoStudy({silent:true});
 const browser=await normalBrowser(studio);
 /** A new person: own storage, own log of everything sent and received. */
 async function person(study,options={}){
  const context=await browser.newContext(options),page=await context.newPage();
  const sent=[],issues=[],waiting=[];
  await page.addInitScript(spy);
  page.on('pageerror',e=>issues.push('page error: '+e.message));
  page.on('request',r=>{
   if(!/^(blob|data):/.test(r.url())&&!r.url().startsWith(study.origin+'/'))issues.push('outside request: '+r.url());
   sent.push({url:r.url(),body:r.postData()??''});
   assert.doesNotMatch(r.url()+(r.postData()??''),secret,'A request reveals something');
  });
  page.on('response',r=>{
   if(/^(blob|data):/.test(r.url())||/image|audio/.test(r.headers()['content-type']??''))return;
   waiting.push(r.text().then(text=>{if(secret.test(text))issues.push(`${r.url()} reveals: ${text.match(secret)[0]}`)},()=>{}));
  });
  const view=name=>page.locator(`main[data-view="${name}"]`).waitFor({timeout:15000});
  const next=page.locator('#next');
  const pick=(name,value)=>page.locator(`input[name="${name}"][value="${value}"]`).check({force:true});
  return {context,page,sent,view,next,pick,
   posts:action=>sent.filter(r=>r.url.endsWith('/api/study/'+action)).map(r=>JSON.parse(r.body)),
   sounds:()=>page.evaluate(()=>(/** @type {any} */(window)).log.sounds),
   current:()=>page.locator('main').getAttribute('data-view'),
   async open(){await page.goto(study.link);await view('welcome')},
   /** Consent, sound check and practice. */
   async prepare(){
    await this.open();
    await page.locator('#adult').check({force:true});
    await page.locator('#agree').check({force:true});
    await page.locator('#begin').click();
    await view('sound');
    await page.locator('#play').click();
    await this.side();
    await view('practice');
    await this.rate(5,5);
    await view('start');
    await page.locator('#go').click();
   },
   /** The test sound ends on the left here, see spy(). First a wrong answer, then the right one. */
   async side(){
    const radios=page.locator('main input[type=radio]');
    await radios.nth(1).check({force:true});
    await next.click();
    await page.locator('.error',{hasText:'That was not it'}).waitFor();
    assert.equal(await next.isEnabled(),false,'The sound comes again before the next try');
    await page.locator('#play').click();
    await radios.nth(0).check({force:true});
    await next.click();
   },
   async rate(inviting,bright){
    await page.locator('fieldset:not(:disabled)').nth(1).waitFor({timeout:15000});
    await pick('inviting',inviting);
    await pick('bright',bright);
    await next.click();
   },
   scene:n=>page.locator('h1',{hasText:`Scene ${n} of ${total}`}).waitFor({timeout:15000}),
   async check(number){
    await page.locator('main input[type=radio]').nth(number-1).check({force:true});
    await next.click();
   },
   /** Rates scenes until `stop` says so. Returns the order of the questions as seen. */
   async rateUntil(stop,checkAnswer=2){
    const seen=[];
    for(;;){
     await page.locator('main[data-view="scene"],main[data-view="check"],main[data-view="recognize"]').waitFor({timeout:15000});
     const now=await this.current();
     if(now==='recognize')return seen;
     if(now==='check'){
      assert.match(await page.locator('main').innerText(),/This is an attention check\. Please choose 2\./);
      assert.equal(await page.locator('main input[type=radio]').count(),10);
      await this.check(checkAnswer);
      await page.locator('main[data-view="scene"]').waitFor();
      continue;
     }
     const n=Number((await page.locator('h1').innerText()).match(/\d+/)[0]);
     if(stop(n))return seen;
     const text=await page.locator('main').innerText();
     for(const q of Object.values(questions))assert.ok(text.includes(q),'Question as written: '+q);
     seen.push(text.indexOf(questions.inviting)<text.indexOf(questions.bright)?'inviting':'bright');
     await this.rate(1+n%10,1+(n*3)%10);
     await page.waitForFunction(n=>!document.querySelector('h1').textContent.startsWith(`Scene ${n} of`)||document.getElementById('study').dataset.view!=='scene',n);
    }
   },
   async recognize(count){
    for(let i=0;i<count;i++){
     await view('recognize');
     const picture=await page.locator('main img').getAttribute('src');
     await page.locator('main input[type=radio]').nth(i%3).check({force:true});
     await next.click();
     await page.waitForFunction(old=>document.querySelector('main img')?.getAttribute('src')!==old,picture);
    }
   },
   async narrow(label){
    const [inner,outer]=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);
    assert.ok(inner<=outer,`${label} scrolls sideways (${inner} > ${outer})`);
   },
   async clean(){
    await Promise.all(waiting);
    assert.deepEqual(issues,[]);
    await context.close();
   }
  };
 }
 const rowsOf=async(study,code)=>{
  const result=await study.engine.export(study.id);
  return {rows:result.responses.filter(r=>r.participant===code),check:result.attention.find(a=>a.participant===code),
   person:result.participants.find(p=>p.code===code)};
 };

 async function complete(){
  const p=await person(demo);
  await p.open();
  // The text of Study 1, word for word.
  const welcome=await p.page.locator('main').innerText();
  assert.ok(welcome.includes('You will see 12 pictures of places and hear a sound with each. Then you say how the place feels and looks to you. It takes about six minutes. You need headphones.'),welcome);
  assert.ok(welcome.includes('how long each answer took, whether the sound played, and when you were last active.'),welcome);
  await p.prepare();
  await p.scene(1);
  assert.equal(p.posts('answer').length,0,'The practice scene is not sent');
  const orders=await p.rateUntil(n=>n===5);
  // Refresh in the middle of scene 5, while its sound plays.
  const before=await p.sounds();
  await p.page.reload();
  await p.view('resume');
  assert.deepEqual(await p.sounds(),[],'Nothing plays before a click');
  assert.match(await p.page.locator('.code').innerText(),new RegExp(p.posts('answer')[0].code),'The code can be written down before someone else starts');
  await p.page.locator('#continue').click();
  await p.page.locator('main[data-view="scene"],main[data-view="check"]').waitFor();
  if(await p.current()==='check')await p.check(2);
  await p.scene(5);
  orders.push(...await p.rateUntil(()=>false));
  assert.equal(orders.length,total);
  assert.equal(new Set(orders).size,1,'The question order stays the same within a person');
  const after=await p.sounds();
  const opened=await p.page.evaluate(()=>(/** @type {any} */(window)).log.opened);
  for(const s of [...before,...after].filter(s=>['practice','scene'].includes(s.view))){
   assert.equal(s.fields,2);
   assert.equal(s.open,0,'Questions are locked when the sound starts');
   assert.equal(s.picture,true,'The picture is there when the sound starts');
  }
  const scenes=after.filter(s=>s.view==='scene');
  assert.equal(scenes.length,8,'Scenes 5 to 12 play once each');
  for(const s of scenes){
   const open=opened.find(at=>at>=s.at);
   assert.ok(open-s.at>=seconds*1000,`Questions opened after ${open-s.at} ms, before the sound ended`);
  }
  const code=p.posts('answer')[0].code;
  assert.match(await p.page.locator('.code').first().innerText(),new RegExp(code),'The code is visible during the last questions');
  assert.match(await p.page.locator('main').innerText(),/Did you recognize this place from a film, show or game\?/);
  // Refresh halfway through the last questions.
  await p.recognize(6);
  await p.page.reload();
  await p.view('recognize');
  assert.match(await p.page.locator('main').innerText(),/7 of 12/);
  const early=await p.page.evaluate(async code=>{const r=await fetch('/api/study/credits',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});return r.status},code);
  assert.equal(early,409,'No credits before the last question is answered');
  assert.equal(await p.page.locator('#credits').count(),0);
  await p.recognize(6);
  await p.view('thanks');
  const credits=p.page.locator('#credits');
  await credits.locator('li').nth(17).waitFor();
  assert.deepEqual(await credits.locator('h3').allInnerTexts(),['Pictures','Music']);
  assert.match(await credits.innerText(),/After hours, detail by an AI image generator\. Made for this project[^]*Test tone 1 by/);
  assert.deepEqual(await p.sounds(),[],'No sound plays with the last questions');
  assert.match(await p.page.locator('.code').first().innerText(),new RegExp(code));
  await p.page.reload();
  await p.view('thanks');
  const {rows,check,person:record}=await rowsOf(demo,code);
  assert.equal(rows.length,total);
  assert.equal(record.status,'complete');
  assert.equal(record.questions[0],orders[0],'The page keeps the order of the server');
  assert.equal(check.outcome,'passed');
  rows.forEach((r,i)=>{
   assert.deepEqual(r.answers,{inviting:1+(i+1)%10,bright:1+((i+1)*3)%10});
   assert.equal(r.audio_ok,true);
   assert.ok(r.ms>=seconds*1000&&r.ms<30000,`Scene ${i+1}: ${r.ms} ms is not counted from the start of the sound`);
   assert.equal(r.recognized,['yes','no','not_sure'][i%6%3]);
  });
  for(const body of p.posts('answer'))assert.deepEqual(Object.keys(body).sort(),['answers','audio_ok','code','id','ms']);
  // The code deletes everything.
  await p.page.locator('#delete').click();
  await p.page.locator('#delete').click();
  await p.page.waitForFunction(()=>!document.querySelector('#delete'));
  assert.equal((await rowsOf(demo,code)).person,undefined);
  await p.clean();
  console.log(`PASS 9. Participant: complete run, refresh in scene 5 and in the last questions, ratings locked until the sound ends, ms at least ${seconds*1000}`);
 }

 async function failures(){
  const p=await person(demo);
  await p.context.route('**/audio',route=>route.abort());
  await p.context.route('**/api/study/attention',route=>JSON.parse(route.request().postData()).choice?route.abort():route.continue());
  await p.prepare();
  await p.scene(1);
  await p.page.locator('#state',{hasText:/did not play/}).waitFor({timeout:15000});
  await p.rate(3,4);
  // The check may come before scene 2.
  await p.page.waitForFunction(()=>document.getElementById('study').dataset.view==='check'||document.querySelector('h1').textContent.startsWith('Scene 2 of'));
  await p.context.unroute('**/audio');
  // Scene 2 may already have been fetched and refused, so only later scenes must sound again.
  let checkSeen=false;
  for(let n=2;!checkSeen;){
   await p.page.locator('main[data-view="scene"],main[data-view="check"]').waitFor();
   if(await p.current()==='check'){checkSeen=true;await p.check(2);break}
   await p.rate(3,4);
   n++;
   await p.page.waitForFunction(n=>document.getElementById('study').dataset.view==='check'||document.querySelector('h1').textContent.startsWith(`Scene ${n} of`),n);
  }
  await p.view('scene');
  assert.equal(p.posts('attention').at(-1).technical_error,true);
  await p.rateUntil(()=>false);
  // A picture that cannot be shown ends the last questions, not the study.
  await p.recognize(2);
  await p.context.route('**/image',route=>route.abort());
  const asked=p.page.waitForResponse('**/api/study/credits');
  await p.page.reload();
  await p.view('thanks');
  // Not everything was answered, so there is nothing to see, and nothing is said about it.
  assert.equal((await asked).status(),409);
  assert.equal(await p.page.locator('#credits').isVisible(),false);
  const {rows,check,person:record}=await rowsOf(demo,p.posts('answer')[0].code);
  assert.equal(record.status,'complete');
  assert.equal(rows[0].audio_ok,false,'A playback failure is recorded');
  assert.equal(rows.at(-1).audio_ok,true);
  assert.equal(rows.filter(r=>r.recognized).length,2);
  assert.equal(check.outcome,'missing');
  assert.equal(check.answer,null);
  await p.clean();
  console.log('PASS 10. Participant: failed sound, failed attention check and failed picture are survived and recorded');
 }

 async function keyboard(){
  const p=await person(demo,{viewport:{width:390,height:844},reducedMotion:'reduce'}),keys=p.page.keyboard;
  /** Tabs to an element. */
  const reach=async selector=>{
   for(let i=0;i<40;i++){
    if(await p.page.evaluate(q=>document.activeElement?.matches(q),selector))return;
    await keys.press('Tab');
   }
   assert.fail('Cannot reach '+selector+' with Tab');
  };
  const press=async(selector,key='Enter')=>{await reach(selector);await keys.press(key)};
  await p.open();
  await p.narrow('welcome');
  await press('#adult','Space');
  await press('#agree','Space');
  await press('#begin');
  await p.view('sound');
  await p.narrow('sound');
  await press('#play');
  await press('input[type=radio]','Space');
  await p.page.locator('#next:not(:disabled)').waitFor();
  await press('#next');
  const rate=async(opened=async()=>{})=>{
   await p.page.locator('fieldset:not(:disabled)').nth(1).waitFor({timeout:15000});
   await opened();
   for(const name of await p.page.locator('fieldset').evaluateAll(list=>list.map(f=>f.querySelector('input').name))){
    await press(`input[name="${name}"]`,'Space');
    await keys.press('ArrowRight');
    await keys.press('ArrowRight');
   }
   await press('#next');
  };
  await p.view('practice');
  await p.narrow('practice');
  await rate();
  await p.view('start');
  await press('#go');
  for(let n=1;n<=total;){
   await p.page.locator('main[data-view="scene"],main[data-view="check"]').waitFor();
   await p.narrow('scene');
   if(await p.current()==='check'){
    await press('main input[type=radio]','Space');
    await keys.press('ArrowRight');
    await press('#next');
    await p.view('scene');
    continue;
   }
   await p.scene(n);
   const running=await p.page.evaluate(()=>document.getAnimations().length);
   assert.equal(running,0,'Nothing moves with reduced motion');
   const box=()=>p.page.locator('fieldset').first().boundingBox(),locked=await box();
   await rate(async()=>assert.deepEqual(await box(),locked,'Nothing jumps when the questions open'));
   n++;
   await p.page.waitForFunction(n=>document.getElementById('study').dataset.view!=='scene'||document.querySelector('h1').textContent.startsWith(`Scene ${n} of`),n);
  }
  for(let i=1;i<=total;i++){
   await p.page.locator('main',{hasText:`${i} of ${total}`}).waitFor();
   await p.narrow('recognize');
   await press('main input[type=radio]','Space');
   await press('#next');
  }
  await p.view('thanks');
  await p.narrow('thanks');
  const {rows,check}=await rowsOf(demo,p.posts('answer')[0].code);
  for(const r of rows)assert.deepEqual(r.answers,{inviting:3,bright:3});
  assert.equal(rows.length,total);
  assert.equal(check.outcome,'passed');
  await p.clean();
  console.log('PASS 11. Participant: complete run by keyboard at 390 px with reduced motion');
 }

 async function leaves(){
  const p=await person(demo);
  await p.prepare();
  await p.scene(1);
  let release;
  const held=new Promise(done=>release=done);
  await p.context.route('**/api/study/answer',async route=>{await held;await route.continue()});
  await p.rate(6,6);
  await p.page.locator('#leave').click();
  await p.view('left');
  const reply=p.page.waitForResponse('**/api/study/answer');
  release();
  await reply;
  await p.page.waitForTimeout(500);
  assert.equal(await p.current(),'left','A late reply does not bring the scenes back');
  assert.equal((await p.sounds()).filter(s=>s.view==='scene').length,1,'No sound starts after leaving');
  await p.page.locator('#continue').click();
  await p.page.locator('main[data-view="scene"],main[data-view="check"]').waitFor();
  assert.equal((await rowsOf(demo,p.posts('answer')[0].code)).rows.length,1);
  await p.clean();
  console.log('PASS 13. Participant: leaving while an answer is being sent stays left, and the answer is kept');
 }

 async function withoutSound(){
  const total=10,p=await person(quiet),main=p.page.locator('main'),texts=[];
  const read=async()=>texts.push(await main.innerText());
  // Neither a sound output nor a sound file is ever asked for.
  await p.page.addInitScript(()=>{
   const Real=AudioContext;
   /** @type {any} */(window).outputs=0;
   window.AudioContext=class extends Real{constructor(){super();/** @type {any} */(window).outputs++}};
  });
  const outputs=()=>p.page.evaluate(()=>(/** @type {any} */(window)).outputs);
  await p.open();
  await read();
  assert.match(texts[0],/You will see 10 pictures of places\. For each one you say how the place feels to you\. It takes about four minutes\.\n/);
  await p.page.locator('#adult').check({force:true});
  await p.page.locator('#agree').check({force:true});
  await p.page.locator('#begin').click();
  // No sound check in between.
  await p.page.locator('main:not([data-view="welcome"])').waitFor();
  const rate=async value=>{
   // Far below the 15 seconds that a missing sound would take.
   await p.page.locator('fieldset:not(:disabled)').waitFor({timeout:3000});
   await read();
   assert.equal(await p.page.locator('fieldset').count(),1,'Only the question of this study');
   await p.page.waitForTimeout(300);
   await p.pick('inviting',value);
   await p.next.click();
  };
  assert.equal(await p.current(),'practice');
  // Also after a refresh, when the page knows the study only from this browser.
  await p.context.route('**/api/study/next',route=>route.abort());
  await p.page.reload();
  await p.view('resume');
  await p.context.unroute('**/api/study/next');
  await p.page.locator('#continue').click();
  await p.view('practice');
  await rate(5);
  await p.view('start');
  await read();
  assert.match(texts.at(-1),/Now come 10 scenes\./);
  await p.page.locator('#go').click();
  let checks=0;
  for(let n=1;n<=total;){
   await p.page.locator('main[data-view="check"]').or(p.page.locator('h1',{hasText:`Scene ${n} of ${total}`})).waitFor();
   if(await p.current()==='check'){
    checks++;
    await read();
    await p.check(2);
    await p.view('scene');
    continue;
   }
   await rate(n);
   n++;
  }
  assert.equal(checks,1);
  await p.view('recognize');
  await read();
  await p.recognize(total);
  await p.view('thanks');
  await p.page.locator('#credits li').nth(9).waitFor();
  await read();
  for(const text of texts)assert.doesNotMatch(text,/sound|headphone|listen|hear|volume|silent/i);
  assert.equal(await outputs(),0);
  assert.ok(!p.sent.some(r=>r.url.endsWith('/audio')));
  const {rows,check,person:record}=await rowsOf(quiet,p.posts('answer')[0].code);
  assert.equal(record.status,'complete');
  assert.equal(check.outcome,'passed');
  assert.deepEqual(rows.map(r=>r.answers),Array.from({length:total},(_,i)=>({inviting:i+1})));
  for(const r of rows)assert.ok(r.audio_ok&&r.ms>=300&&r.ms<15000&&r.recognized,`${r.ms} ms counts from the picture`);
  await p.clean();
  console.log('PASS 14. Participant: complete run of a silent study with 10 scenes: no word about sound, no sound check, ratings open with the picture');
 }

 async function closes(){
  const p=await person(closing),late=await person(closing);
  await p.prepare();
  await late.prepare();
  await late.scene(1);
  await p.rateUntil(()=>false,7);
  await p.recognize(1);
  await closing.engine.close(closing.id);
  await p.page.locator('main input[type=radio]').first().check({force:true});
  await p.next.click();
  await p.view('thanks');
  assert.equal((await rowsOf(closing,p.posts('answer')[0].code)).check.outcome,'failed');
  assert.doesNotMatch(await p.page.locator('main').innerText(),/attention|wrong|fail/i,'Nobody is told about the check');
  await late.rate(5,5);
  await late.view('over');
  const third=await person(closing);
  await third.open();
  await third.page.locator('#adult').check({force:true});
  await third.page.locator('#agree').check({force:true});
  await third.page.locator('#begin').click();
  await third.view('over');
  for(const x of [p,late,third])await x.clean();
  console.log('PASS 12. Participant: a study that closes ends politely, before and after the last rating');
 }

 async function noLink(){
  const context=await browser.newContext(),page=await context.newPage();
  await page.goto(origin+'/study/');
  assert.equal(await page.locator('h1').innerText(),'This study is not open yet.');
  await context.close();
  // Before the page knows the study it promises nothing.
  const p=await person(demo);
  await p.context.route('**/api/study/about',route=>route.abort());
  await p.page.goto(demo.link);
  await p.view('retry');
  await p.context.unroute('**/api/study/about');
  await p.page.locator('#retry').click();
  await p.view('welcome');
  await p.clean();
  // A link that does not work any more still lets people delete their answers.
  const {code}=await demo.engine.claim(demo.id),gone=await person(demo);
  await gone.page.goto(demo.origin+'/study/#unknown');
  await gone.view('over');
  await gone.page.locator('summary').click();
  await gone.page.locator('#oldcode').fill(code);
  await gone.page.locator('#delete-old').click();
  await gone.page.locator('#olddone',{hasText:'Your answers are deleted.'}).waitFor();
  assert.equal((await rowsOf(demo,code)).person,undefined);
  // Someone whose place was deleted elsewhere, while the next request fails too.
  await gone.context.route('**/api/study/about',route=>route.abort());
  await gone.page.evaluate(([key,code])=>localStorage.setItem(key,JSON.stringify({code,ready:true,finished:false})),['study:'+demo.id,code]);
  await gone.page.goto('about:blank');
  await gone.page.goto(demo.link);
  await gone.view('retry');
  await gone.context.unroute('**/api/study/about');
  await gone.page.locator('#retry').click();
  await gone.view('welcome');
  await gone.clean();
  console.log('PASS 15. Participant: a failed first request can be tried again, and a dead link still deletes answers');
 }
 try{
  const runs=await Promise.allSettled([complete(),failures(),keyboard(),leaves(),closes(),withoutSound(),noLink()]);
  const failed=runs.flatMap(r=>r.status==='rejected'?[r.reason]:[]);
  if(failed.length)throw failed.length===1?failed[0]:new AggregateError(failed,failed.map(e=>e.stack).join('\n'));
 }finally{
  await browser.close();
  await Promise.all([demo.close(),closing.close(),quiet.close()]);
 }
}
