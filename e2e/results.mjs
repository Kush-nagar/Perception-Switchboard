// Browser test of the results story, on its own page and in the Results tab. All ratings of people here are simulated.
// The page gets its answer from this file, so a report in the data folder of this computer changes nothing.
import assert from 'node:assert/strict';
import simulated from '../public/results/sample.mjs';
import {blindness,committed,readFolder} from '../server/routes/results.mjs';
import {loadViewers} from '../server/viewers/index.mjs';
import {createPanel} from '../server/viewers/panel.mjs';

// The committed results of the blindness suite are real. Everything else is simulated.
const sample={...simulated,viewers:blindness(createPanel(loadViewers({env:{}}),{cards:()=>[]}),readFolder(committed))};

/** @param {{page:import('playwright-core').Page, origin:string}} env */
export default async function results({page,origin}){
 const answer=await (await fetch(origin+'/api/results')).json();
 assert.ok(answer.report&&answer.viewers&&answer.blank,'GET /api/results');
 let body=structuredClone(sample);
 await page.route('**/api/results',r=>r.fulfill({json:body}));
 const open=async()=>{await page.goto(origin+'/results/');await page.locator('.story .part').last().waitFor()};
 const text=()=>page.locator('.story').innerText();

 await page.setViewportSize({width:1280,height:900});await open();
 const rules=sample.viewers.find(v=>v.role==='rules').card,of=id=>String(rules.probes.find(p=>p.id===id).ratings[0]);
 assert.deepEqual(await page.locator('.big').evaluateAll(l=>l.map(n=>n.firstChild.textContent)),[of('blank'),of('photo')]);
 assert.ok(await page.locator('.pair img').evaluateAll(l=>l.every(i=>/** @type {any} */(i).naturalWidth>0)),'Both pictures load');
 assert.equal(await page.locator('h1').count(),1);
 assert.equal(await page.getByRole('cell',{name:'Not run yet'}).count(),sample.viewers.filter(v=>!v.card&&!v.running&&v.role!=='held-out').length);
 const real=await page.locator('.real').innerText();
 assert.match(real,/^Real results\./);assert.equal(await page.locator('.real .simulated').count(),0);
 for(const v of sample.viewers.filter(v=>v.card)){
  const cells=await page.locator('.real > .scroll tbody tr').nth(sample.viewers.indexOf(v)).innerText();
  assert.ok(cells.includes(v.card.answers+' answers'),v.id);
  for(const x of v.card.probes.find(p=>p.id==='photo').ratings.toSorted().filter((_,i)=>i!==1))assert.ok(cells.includes(String(x)),`${v.id} shows ${x}`);
 }
 assert.equal(await page.locator('.real td',{hasText:'In progress'}).count(),sample.viewers.filter(v=>v.running).length);
 assert.match(real,/does not mean that it predicts how people rate a place/);
 const q=sample.report.questions.inviting,dots=await page.locator('.part > .viewers .dot').count();
 assert.equal(dots,2*2*q.ceiling.n_scenes,'One dot per scene, change and viewer');
 const moved=q.failure.actual.toFixed(2);
 assert.ok((await page.locator('.part .lead').last().innerText()).includes(moved),'The miss shows the number of the report');
 assert.match(await text(),/How it was chosen: the largest miss on “inviting” of all the AI viewers in the charts\. Sound does not count for a viewer that gets no sound\. The viewer that is kept aside never takes part/);
 assert.equal(await page.locator('.version').count(),4);
 const drawn=await page.locator('.version .dist').evaluateAll(l=>l.map(d=>[...d.querySelectorAll('i')].map(b=>b.getBoundingClientRect().height)));
 q.failure.stimuli.forEach((s,i)=>{
  const said=s.answers[0].dist.map((_,k)=>s.answers.reduce((sum,a)=>sum+a.dist[k],0)),most=Math.max(...said),tallest=Math.max(...drawn[i]);
  said.forEach((n,k)=>assert.ok(Math.abs(drawn[i][k]/tallest-n/most)<.02,`Version ${i+1}: the bar for rating ${k+1} does not match its number`));
 });
 // \b: "nano" is part of a model name.
 assert.doesNotMatch(await text(),/\bproves?\b|undefined|\bNaN\b|\bnull\b/i);
 console.log('PASS R1. Results page: scores, charts and the miss show the numbers of the report');

 for(const [width,height] of [[1280,900],[390,844]]){
  await page.setViewportSize({width,height});await open();
  await page.evaluate(()=>scrollTo(0,document.body.scrollHeight/2));
  const banner=page.locator('.simulated');
  assert.ok(await banner.evaluate(n=>{const b=n.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight}),`The banner stays in view at ${width} px`);
  assert.equal(await banner.locator('button,a,input').count(),0,'The banner has nothing to switch it off');
  // By keyboard only: every closed part can be reached and opened.
  const parts=await page.locator('.story details').count();
  await page.locator('.studio').focus();
  for(let i=0;i<120;i++){
   await page.keyboard.press('Tab');
   const at=await page.evaluate(()=>{
    const a=document.activeElement,b=a.getBoundingClientRect(),line=getComputedStyle(a).outlineStyle;
    return {summary:a.matches('.story summary')&&!a.parentElement.hasAttribute('open'),inside:!!a.closest('.story'),line,covered:b.height<400&&b.top<document.querySelector('.simulated').getBoundingClientRect().bottom};
   });
   if(!at.inside)break;
   assert.notEqual(at.line,'none','The focus is visible');
   assert.equal(at.covered,false,'The banner does not cover the focus');
   if(at.summary)await page.keyboard.press('Enter');
  }
  // And back up again, where the banner is in the way.
  await page.evaluate(()=>/** @type {any} */([...document.querySelectorAll('.story summary')].at(-1)).focus());
  for(let i=0;i<120;i++){
   await page.keyboard.press('Shift+Tab');
   const at=await page.evaluate(()=>{
    const a=document.activeElement;
    return {inside:!!a.closest('.story'),gap:a.getBoundingClientRect().top-document.querySelector('.simulated').getBoundingClientRect().bottom,tall:a.getBoundingClientRect().height>400};
   });
   if(!at.inside)break;
   assert.ok(at.tall||at.gap>=0,'The banner covers the focus on the way back');
  }
  assert.equal(await page.locator('.story details[open]').count(),parts,'All parts opened by keyboard');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),`No sideways scroll at ${width} px`);
 }
 console.log('PASS R2. Banner stays, everything opens by keyboard, no sideways scroll at 1280 and 390 px');

 // As after a real study. The numbers are still the simulated ones, only the labels say otherwise, and only inside this test.
 body=structuredClone(sample);
 body.report.made_up={people:false,viewers:false};
 for(const f of [body.report.questions.inviting.failure])f.stimuli[0].answers[0].reason='<img src=x onerror=alert(1)>';
 await open();
 assert.equal(await page.locator('.simulated').count(),0);
 assert.doesNotMatch(await page.locator('.size').first().innerText(),/made-up/);
 assert.equal(await page.locator('.story img[src="x"]').count(),0,'Text of a viewer is never read as HTML');
 // No viewer of the page has a miss on the main question: the other question has one to show.
 const first=/** @type {any} */(body.report.questions.inviting);
 first.failure=null;
 await open();
 assert.match(await text(),/No viewer in the charts has a miss to show on “inviting”, so this one is from “bright”[^]*the largest miss on “bright”/);assert.equal(await page.locator('.version').count(),4);
 // A study without viewers, without a miss, and a note.
 for(const k of Object.keys(body.report.questions)){
  const x=/** @type {any} */(body.report.questions[k]);
  x.failure=null;x.scores={};
 }
 /** @type {any[]} */(body.problems).push('Study x is still open.');
 await open();
 assert.match(await text(),/nothing to compare yet/);assert.match(await text(),/Study x is still open/);
 console.log('PASS R3. A real report has no banner; missing parts are said in words');

 body=structuredClone(sample);
 await page.setViewportSize({width:1280,height:900});
 await page.goto(origin);await page.locator('#status',{hasText:'Local SQLite'}).waitFor();
 await page.locator('#results').click();await page.locator('#stats .story .part').last().waitFor();
 assert.equal(await page.locator('h1:visible').count(),1);
 assert.ok(await page.locator('.pair img').last().evaluate(i=>/** @type {any} */(i).naturalWidth>0));
 await page.unroute('**/api/results');
 console.log('PASS R4. The Results tab of the Studio shows the same story');
}
