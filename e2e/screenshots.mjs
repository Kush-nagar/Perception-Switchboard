// Makes the pictures in docs/images again, from the real app:
//
//   node e2e/screenshots.mjs
//
// Needs `npm ci` and an installed Chrome or Edge. No key, no network. It starts its own servers on free ports and stores nothing in data/.
// It stops instead of saving a picture of simulated data without its banner.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {createApp} from '../server.mjs';
import {demoStudy} from './demo-study.mjs';

const folder=fileURLToPath(new URL('../docs/images/',import.meta.url));
async function launch(){
 for(const channel of process.env.E2E_CHANNEL?[process.env.E2E_CHANNEL]:['chrome','msedge'])
  try{return await chromium.launch({channel,args:['--autoplay-policy=no-user-gesture-required']})}catch{}
 throw Error('No installed Chrome or Edge could be started');
}
const browser=await launch(),app=createApp(':memory:');
/** @type {Awaited<ReturnType<typeof demoStudy>>|undefined} */
let demo;
try{
 app.listen(0,'127.0.0.1');
 await once(app,'listening');
 const origin='http://127.0.0.1:'+(/** @type {any} */(app.address())).port;
 /** A fresh page: no profile, no history. */
 const open=async(url,width,height)=>{
  const page=await(await browser.newContext({viewport:{width,height},reducedMotion:'reduce'})).newPage();
  await page.goto(url);
  return page;
 };
 const save=async(page,name)=>{
  await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode().catch(()=>{}))));
  await page.screenshot({path:folder+name+'.jpg',type:'jpeg',quality:85});
  console.log('docs/images/'+name+'.jpg');
 };
 const studio=async()=>{
  const page=await open(origin,1280,960);
  await page.locator('#status',{hasText:'Local SQLite'}).waitFor();
  await page.locator('[data-mode="duel"]').click();
  assert.equal(await page.locator('#engine').inputValue(),'rules');
  assert.equal(await page.locator('#budget').inputValue(),'8');
  await page.locator('#run').click();
  await page.waitForFunction(()=>document.getElementById('run').textContent!=='Cancel'&&!document.getElementById('saveTrace').hasAttribute('disabled'));
  await page.locator('[data-view="split"]').click();
  await page.evaluate(()=>scrollTo(0,0));
  await save(page,'contrarian');
 };
 const results=async()=>{
  const page=await open(origin+'/results/',1280,930),banner=page.locator('.simulated');
  await banner.waitFor();
  const labeled=async()=>{
   assert.match(await banner.innerText(),/^Simulated data\. The charts hold no real people or AI answers yet\./,'The captions in README.md say that the charts are simulated');
   const box=await banner.boundingBox();
   assert.ok(box.y>=0&&box.y+box.height<=page.viewportSize().height,'The banner is not in the picture');
  };
  await labeled();
  await save(page,'results-rectangle');
  await page.setViewportSize({width:1280,height:800});
  await page.locator('h2',{hasText:'Predicted against actual change'}).evaluate(h=>scrollTo(0,h.getBoundingClientRect().top+scrollY-64));
  await labeled();
  await save(page,'results-charts-simulated');
 };
 const participant=async()=>{
  demo=await demoStudy();
  const page=await(await browser.newContext({viewport:{width:1000,height:900},reducedMotion:'reduce'})).newPage();
  // The page picks the ear of its test sound by chance. Here it is always the left one.
  await page.addInitScript(()=>{Math.random=()=>0});
  await page.goto(demo.link);
  const view=name=>page.locator(`main[data-view="${name}"]`).waitFor();
  const rate=()=>page.locator('fieldset:not(:disabled)').nth(1).waitFor();
  await page.locator('#adult').check({force:true});
  await page.locator('#agree').check({force:true});
  await page.locator('#begin').click();
  await view('sound');
  await page.locator('#play').click();
  await page.locator('main input[type=radio]').first().check({force:true});
  await page.locator('#next').click();
  await view('practice');
  await rate();
  for(const name of ['inviting','bright'])await page.locator(`input[name="${name}"][value="5"]`).check({force:true});
  await page.locator('#next').click();
  await view('start');
  await page.locator('#go').click();
  await view('scene');
  // The questions open when the 15 second sound has ended.
  await rate();
  await save(page,'participant');
 };
 await Promise.all([studio(),results(),participant()]);
}finally{
 await browser.close();
 app.closeAllConnections();
 app.close();
 await demo?.close();
}
