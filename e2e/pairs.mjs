// Browser test of the participant pages for a study of pairs (Study 2), on demo studies in temporary folders (e2e/demo-study.mjs).
// All answers here are simulated. The edits are made up and the predictions say nothing.
import assert from 'node:assert/strict';
import {problems,sha256} from '../contracts/index.mjs';
import {demoStudy} from './demo-study.mjs';

const total=18,question='Which place would you rather wait in?';
/** What the answers of the server, the requests and what a person sees must never contain. */
const secret=/budget|optimi[sz]er|rules|viewer|panel|(?<!cr)edit|source|score|fake|demo-|[a-f0-9]{64}/i;
/** The page files are the same for every study. They use "source", "panel", "rules" and "edit" in their ordinary senses. */
const inFiles=/budget|optimi[sz]er|viewer|score|fake|demo-|[a-f0-9]{64}/i;

/** Tells the test what the page shows, when, and whether it makes a sound output. Runs before the page's own script. */
function spy(){
 const note=(type,more={})=>/** @type {any} */(window).note({type,at:performance.now(),...more});
 const Real=window.AudioContext;
 window.AudioContext=class extends Real{constructor(){super();note('audio')}};
 new MutationObserver(records=>{
  const main=document.getElementById('study');
  if(records.some(r=>r.attributeName==='data-view'))note('view',{name:main.dataset.view,html:document.documentElement.outerHTML});
  // How many of the two pictures can be seen at the moment one is put into the page.
  if(records.some(r=>[...r.addedNodes].some(n=>n.nodeName==='IMG')))
   note('shown',{ready:[...main.querySelectorAll('.two img')].filter(i=>{const image=/** @type {HTMLImageElement} */(i);return image.complete&&image.naturalWidth>0}).length});
 }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-view']});
 addEventListener('submit',()=>note('submit'),true);
}

/** @param {{page:import('playwright-core').Page}} env */
export default async function pairs({page:studio}){
 const demo=await demoStudy({pairs:8}),closing=await demoStudy({pairs:8});
 const type=studio.context().browser().browserType();
 let browser;
 for(const channel of process.env.E2E_CHANNEL?[process.env.E2E_CHANNEL]:['chrome','msedge'])
  try{browser=await type.launch({channel,args:['--autoplay-policy=document-user-activation-required']});break}catch{}
 assert.ok(browser,'No installed browser could launch');

 /** A new person: own storage, own log of everything sent, received and shown. */
 async function person(study,options={}){
  const context=await browser.newContext(options),page=await context.newPage();
  const log=[],sent=[],issues=[],waiting=[],replies=[],served=new Map();
  await page.exposeFunction('note',entry=>log.push(entry));
  await page.addInitScript(spy);
  page.on('pageerror',e=>issues.push('page error: '+e.message));
  page.on('request',r=>{
   if(/^(blob|data):/.test(r.url()))return;
   if(!r.url().startsWith(study.origin+'/'))issues.push('outside request: '+r.url());
   sent.push({url:r.url(),body:r.postData()??''});
   const found=(r.url()+(r.postData()??'')).match(secret);
   if(found)issues.push(`A request to ${r.url()} reveals: ${found[0]}`);
  });
  page.on('response',r=>{
   if(/^(blob|data):/.test(r.url()))return;
   waiting.push((async()=>{
    const headers=JSON.stringify(await r.allHeaders()).match(secret);
    if(headers)issues.push(`Headers of ${r.url()} reveal: ${headers[0]}`);
    const side=r.url().match(/\/media\/([^/]+\/(left|right))$/);
    if(side)return served.set(side[1],sha256(await r.body()));
    if(/^image/.test(r.headers()['content-type']??''))return;
    const text=await r.text(),found=text.match(r.url().includes('/api/')?secret:inFiles);
    if(found)issues.push(`${r.url()} reveals: ${found[0]}`);
    if(r.url().endsWith('/api/study/next'))replies.push(JSON.parse(text));
   })().catch(()=>{}));
  });
  const view=name=>page.locator(`main[data-view="${name}"]`).waitFor({timeout:15000});
  const click=selector=>page.locator(selector).click();
  return {context,page,log,sent,replies,served,view,click,
   posts:action=>sent.filter(r=>r.url.endsWith('/api/study/'+action)).map(r=>JSON.parse(r.body)),
   code(){return this.posts('next')[0].code},
   text:()=>page.locator('main').innerText(),
   current:()=>page.locator('main').getAttribute('data-view'),
   pair:n=>page.locator('h1',{hasText:`Pair ${n} of ${total}`}).waitFor({timeout:15000}),
   /** A click on the picture itself chooses it. */
   async answer(side='left'){
    await page.locator('.two img').nth(side==='left'?0:1).click();
    await click('#next');
   },
   async consent(){
    await page.locator('#adult').check();
    await page.locator('#agree').check();
    await click('#begin');
   },
   async join(){
    await page.goto(study.link);
    await view('welcome');
    await this.consent();
    await view('practice');
    await this.answer('right');
    await view('start');
    await click('#go');
   },
   async narrow(label){
    const [inner,outer]=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);
    assert.ok(inner<=outer,`${label} scrolls sideways (${inner} > ${outer})`);
   },
   async clean(){
    await Promise.all(waiting);
    for(const entry of log)if(entry.type==='view'){
     const found=entry.html.match(secret);
     assert.equal(found,null,`The ${entry.name} view reveals: ${found?.[0]}`);
    }
    assert.ok(!log.some(e=>e.type==='audio'),'No sound output is made');
    assert.ok(!sent.some(r=>/\/(audio|image|attention|recognize|answer)$/.test(r.url)));
    assert.deepEqual(issues,[]);
    await context.close();
   }
  };
 }
 const exported=async(study,code)=>{
  const result=await study.engine.export(study.id);
  return {person:result.participants.find(p=>p.code===code),choices:result.choices.filter(c=>c.participant===code),
   failed:result.failed.filter(f=>f.participant===code).map(f=>f.position).sort((a,b)=>a-b)};
 };
 /** Waits for something the page does without showing it. */
 const until=async(check,label)=>{
  for(const end=Date.now()+15000;!await check();){
   assert.ok(Date.now()<end,'Timed out: '+label);
   await new Promise(done=>setTimeout(done,100));
  }
 };

 async function complete(){
  const p=await person(demo),sides=[];
  // One picture of the first pair comes late. The other one waits for it, and the time does not count it.
  await p.context.route('**/media/*-0/right',async route=>{
   await new Promise(done=>setTimeout(done,2500));
   await route.continue();
  });
  await p.page.goto(demo.link);
  await p.view('welcome');
  assert.equal(await p.page.title(),'Compare some places');
  const welcome=await p.text();
  assert.equal(await p.page.locator('h1').innerText(),'Compare some places');
  assert.ok(welcome.includes('You will see 18 pairs of pictures of places, side by side. Each time you choose the place where you would rather wait. It takes about four minutes.'),welcome);
  assert.ok(welcome.includes('We save a random code, your choices, how long each took, whether a picture failed to load, and when you were last active.'),welcome);
  await p.consent();
  await p.view('practice');
  const alike=await p.page.locator('.two img').evaluateAll(list=>list.map(i=>[/** @type {HTMLImageElement} */(i).src,getComputedStyle(i).filter]));
  assert.equal(alike[0][0],alike[1][0]);
  assert.notEqual(alike[0][1],alike[1][1],'The two practice pictures differ');
  const texts=[welcome,await p.text()];
  await p.answer('right');
  await p.view('start');
  texts.push(await p.text());
  assert.match(texts.at(-1),/Now come 18 pairs\./);
  for(const text of texts)assert.doesNotMatch(text,/sound|headphone|listen|\bcheck\b|last questions|rating|\blight|edit|changed/i);
  assert.equal(p.posts('choose').length,0,'The practice pair is not sent');
  await p.click('#go');
  for(let n=1;n<=total;n++){
   await p.pair(n);
   if(n===1||n===8)await p.page.waitForTimeout(300);
   assert.equal(await p.page.locator('legend').innerText(),question);
   assert.deepEqual(await p.page.locator('.two img').evaluateAll(list=>list.map(i=>/** @type {HTMLImageElement} */(i).alt)),['Left picture','Right picture']);
   sides.push(n%3?'left':'right');
   await p.answer(sides.at(-1));
   if(n!==7)continue;
   await p.pair(8);
   await p.page.reload();
   await p.view('resume');
   assert.match(await p.text(),/You have done 7 of 18 pairs\./);
   await p.click('#continue');
  }
  await p.view('thanks');
  assert.match(await p.text(),/Your choices are saved\./);
  await p.page.locator('#credits li').nth(7).waitFor();
  assert.deepEqual(await p.page.locator('#credits h3').allInnerTexts(),['Pictures'],'No music in a silent study');
  assert.match(await p.page.locator('#credits').innerText(),/After hours, part 1 by an AI image generator\. Made for this project/);
  await p.page.reload();
  await p.view('thanks');
  assert.equal(await p.page.title(),'Compare some places');

  const {person:record,choices,failed}=await exported(demo,p.code());
  assert.equal(record.status,'complete');
  assert.deepEqual(failed,[]);
  assert.deepEqual(choices.map(c=>c.position),Array.from({length:total},(_,i)=>i));
  assert.deepEqual(choices.map(c=>c.choice),sides);
  assert.equal(new Set(choices.map(c=>c.pair)).size,total,'18 different pairs');
  for(const body of p.posts('choose'))assert.deepEqual(Object.keys(body).sort(),['choice','code','id','ms']);

  // The times, against what the page showed and sent.
  let view,shown;
  const times=[];
  for(const e of p.log){
   if(e.type==='view')view=e.name;
   if(e.type==='shown'){assert.equal(e.ready,2,'Both pictures appear at once');shown=e.at}
   if(e.type==='submit'&&view==='pair')times.push(e.at-shown);
  }
  assert.equal(times.length,total);
  choices.forEach((c,i)=>assert.ok(Number.isInteger(c.ms)&&Math.abs(c.ms-times[i])<60,`Pair ${i+1}: ${c.ms} ms, but the pictures showed for ${times[i]} ms`));
  assert.ok(choices[0].ms>=300&&choices[0].ms<2000,`${choices[0].ms} ms counts from the moment both pictures are there`);
  assert.ok(choices[7].ms>=300,String(choices[7].ms));

  await p.clean();
  // Blindness of the replies, and which picture was where.
  for(const reply of p.replies){
   assert.deepEqual(Object.keys(reply).sort(),['done','pair','total','upcoming']);
   for(const view of [reply.pair,reply.upcoming])if(view){
    assert.deepEqual(Object.keys(view).sort(),['id','left','question','right']);
    assert.deepEqual(problems('pair-view',view),[]);
   }
  }
  assert.ok(p.replies.some(r=>r.pair===null));
  for(const c of choices){
   const {id}=p.replies.find(r=>r.pair&&r.done===c.position).pair,pair=demo.bundle.pairs.find(x=>x.id===c.pair);
   assert.equal(p.served.get(id+'/left'),pair[c.left].render_sha,`Pair ${c.position+1}: the export names the left picture`);
   assert.equal(p.served.get(id+'/right'),pair[c.left==='edit'?'source':'edit'].render_sha);
  }
  console.log('PASS 16. Pairs: 18 pairs with refreshes, the sides and times as shown, nothing about the pairs reaches the browser, no sound');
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
  const boxes=()=>p.page.locator('.two img').evaluateAll(list=>list.map(i=>{const {x,y,width,height}=i.getBoundingClientRect();return {x,y,width,height}}));
  const sides=[];
  /** Chooses with Space or the arrows, then Next or Enter. */
  const choose=async n=>{
   await p.narrow('pair');
   const [left,right]=await boxes();
   assert.equal(left.y,right.y,'The pictures are beside each other');
   assert.ok(left.x+left.width<=right.x,'The pictures do not overlap');
   assert.ok(left.width>=150&&right.width>=150,`${left.width} px wide`);
   assert.equal(await p.page.evaluate(()=>document.getAnimations().length),0,'Nothing moves');
   await press('input[name="choice"]','Space');
   if(n%2)await keys.press('ArrowRight');
   assert.deepEqual(await boxes(),[left,right],'Nothing jumps when a picture is chosen');
   sides.push(n%2?'right':'left');
   if(n%3)await keys.press('Enter');
   else await press('#next');
  };
  await p.page.goto(demo.link);
  await p.view('welcome');
  await p.narrow('welcome');
  await press('#adult','Space');
  await press('#agree','Space');
  await press('#begin');
  await p.view('practice');
  assert.equal(await p.page.locator('.turnhint').isVisible(),true);
  await choose(0);
  await p.view('start');
  await p.narrow('start');
  await press('#go');
  for(let n=1;n<=total;n++){
   await p.pair(n);
   await choose(n);
  }
  await p.view('thanks');
  await p.narrow('thanks');
  const {person:record,choices}=await exported(demo,p.code());
  assert.equal(record.status,'complete');
  assert.deepEqual(choices.map(c=>c.choice),sides.slice(1));
  await p.clean();
  console.log('PASS 17. Pairs: complete run by keyboard at 390 px with reduced motion, the pictures side by side and at least 150 px wide');
 }

 async function failures(){
  const p=await person(demo),broken='A picture did not load';
  const breaks=position=>p.context.route(`**/media/*-${position}/right`,route=>route.abort());
  const mends=position=>p.context.unroute(`**/media/*-${position}/right`);
  const noted=async positions=>until(async()=>String((await exported(demo,p.code())).failed)===String(positions),'failed pictures '+positions);
  const stays=async name=>{
   await p.page.locator('.error',{hasText:'That did not work'}).waitFor({timeout:15000});
   assert.equal(await p.current(),name,'Nobody goes on before the failure is saved');
  };
  await breaks(3);
  await p.join();
  for(let n=1;n<=2;n++){await p.pair(n);await p.answer()}
  await p.pair(3);
  // Pair 4 is loaded ahead and fails. That is noted only once it is due.
  await p.page.waitForTimeout(2000);
  assert.equal(p.posts('failed').length,0);
  await p.answer();
  await p.view('retry');
  assert.ok((await p.text()).includes(broken));
  await noted([3]);
  assert.equal((await exported(demo,p.code())).choices.length,3);
  await mends(3);
  await p.click('#retry');
  await p.pair(4);
  await p.answer();

  // Now the note itself does not get through at first.
  await breaks(6);
  await p.context.route('**/api/study/failed',route=>route.abort());
  for(let n=5;n<=6;n++){await p.pair(n);await p.answer()}
  await p.view('retry');
  await mends(6);
  const asked=p.posts('next').length;
  await p.click('#retry');
  await stays('retry');
  assert.equal(p.posts('next').length,asked);
  assert.deepEqual((await exported(demo,p.code())).failed,[3]);
  await p.context.unroute('**/api/study/failed');
  await p.click('#retry');
  await p.pair(7);
  await noted([3,6]);

  // And it is kept through a reload.
  await breaks(9);
  await p.context.route('**/api/study/failed',route=>route.abort());
  for(let n=7;n<=9;n++){await p.pair(n);await p.answer()}
  await p.view('retry');
  await mends(9);
  await p.page.reload();
  await p.view('resume');
  await p.click('#continue');
  await stays('resume');
  await p.context.unroute('**/api/study/failed');
  await p.click('#continue');
  await p.pair(10);
  await noted([3,6,9]);
  for(let n=10;n<=total;n++){await p.pair(n);await p.answer()}
  await p.view('thanks');
  const {person:record,choices}=await exported(demo,p.code());
  assert.equal(record.status,'complete');
  assert.equal(choices.length,total);
  await p.clean();
  console.log('PASS 18. Pairs: a picture that does not load is said and recorded, also after the connection was down or a reload, and nobody skips the pair');
 }

 async function leaves(){
  const p=await person(demo);
  await p.join();
  await p.pair(1);
  // A choice that did not get through is sent again as it was.
  await p.context.route('**/api/study/choose',route=>route.abort());
  await p.answer('right');
  await p.page.locator('.error',{hasText:'That did not work'}).waitFor();
  await p.context.unroute('**/api/study/choose');
  await p.page.waitForTimeout(300);
  await p.click('#next');
  await p.pair(2);
  const [first,again]=p.posts('choose');
  assert.deepEqual(again,first);
  await p.click('#leave');
  await p.view('left');
  assert.match(await p.text(),/Your answers so far are saved\./);
  await p.click('#continue');
  await p.pair(2);
  await p.answer();
  await p.pair(3);
  const code=p.code();
  assert.equal((await exported(demo,code)).choices.length,2);
  await p.click('#leave');
  await p.click('#delete');
  await p.click('#delete');
  await p.view('over');
  assert.match(await p.text(),/Your answers are deleted/);
  assert.equal((await exported(demo,code)).person,undefined);
  assert.deepEqual((await exported(demo,code)).choices,[]);
  await p.clean();
  console.log('PASS 19. Pairs: a choice is sent again unchanged, a person can stop, go on and delete everything');
 }

 async function closes(){
  const p=await person(closing);
  await p.join();
  for(let n=1;n<=3;n++){await p.pair(n);await p.answer()}
  await p.pair(4);
  await closing.engine.close(closing.id);
  await p.answer();
  await p.view('over');
  assert.match(await p.text(),/This study is closed/);
  assert.equal((await exported(closing,p.code())).choices.length,3);
  await p.clean();
  console.log('PASS 20. Pairs: a study that closes in the middle ends politely and keeps the choices');
 }

 try{
  const runs=await Promise.allSettled([complete(),keyboard(),failures(),leaves(),closes()]);
  const failed=runs.flatMap(r=>r.status==='rejected'?[r.reason]:[]);
  if(failed.length)throw failed.length===1?failed[0]:new AggregateError(failed,failed.map(e=>e.stack).join('\n'));
 }finally{
  await browser.close();
  await Promise.all([demo.close(),closing.close()]);
 }
}
