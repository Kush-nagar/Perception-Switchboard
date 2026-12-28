// Browser test of the last page on the hosted version: a demo study published to a real Postgres on this computer, by phone width and keyboard.
// The answers are simulated. The tracks are those of the library, so the credits have real links. Nothing is ever loaded from them.
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {main} from '../deploy/study.mjs';
import {createSite} from '../deploy/site.mjs';
import {createPostgresStore} from '../server/study/postgres.mjs';
import {keys,openPostgres} from '../test/postgres.mjs';
import {demoStudy} from './demo-study.mjs';

/** @param {{page:import('playwright-core').Page}} env */
export default async function hosted({page:studio}){
 const demo=await demoStudy(),pg=await openPostgres();
 const server=http.createServer(createSite(createPostgresStore(pg.url,{key:keys.anon,guest:true})));
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 const origin='http://127.0.0.1:'+/** @type {any} */(server.address()).port;
 const context=await studio.context().browser().newContext({viewport:{width:390,height:844}});
 try{
  const lines=[],tool=(...argv)=>main(argv,{data:demo.data,url:pg.url,key:keys.service_role,log:x=>lines.push(x)});
  await tool('publish',demo.id);
  await tool('invite',demo.id,'on');
  const study=lines.at(-1).match(/#(i[a-f0-9]{32})/)[1];
  const post=async(action,body)=>{
   const res=await fetch(origin+'/api/study/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   return {status:res.status,data:await res.json()};
  };
  // The answers go straight to the site. The browser takes over at the last question.
  const {code,...about}=(await post('claim',{study})).data;
  for(let next;(next=(await post('next',{code})).data).trial||next.recognition.done<next.total-1;){
   if(next.attention)await post('attention',{code,choice:2});
   if(next.trial)await post('answer',{code,id:next.trial.id,answers:{inviting:5,bright:5},audio_ok:true,ms:15000});
   else await post('recognize',{code,id:next.recognition.id,recognized:'no'});
  }
  assert.equal((await post('credits',{code})).status,409);
  await context.addInitScript(([key,value])=>localStorage.setItem(key,value),['study:'+study,JSON.stringify({code,...about,ready:true,finished:true})]);
  // The links are opened, but never reach the internet.
  const asked=[],page=await context.newPage();
  await context.route(url=>url.origin!==origin,route=>{
   asked.push({url:route.request().url(),referrer:route.request().headers().referer});
   return route.fulfill({contentType:'text/html',body:'<p>Elsewhere</p>'});
  });
  await context.route('**/api/study/credits',route=>route.abort());
  await page.goto(origin+'/study/#'+study);
  await page.locator('main[data-view="recognize"]').waitFor();
  assert.doesNotMatch(await page.content(),/MacLeod|After hours|creativecommons/);
  await page.locator('main input[type=radio]').first().check({force:true});
  await page.locator('#next').click();
  await page.locator('main[data-view="thanks"]').waitFor();
  // Without a connection the rest of the page is there, and the credits can be asked for again.
  const again=page.locator('#credits button');
  await again.waitFor();
  assert.ok((await page.locator('.code').first().innerText()).includes(code));
  const focused=()=>page.evaluate(()=>document.activeElement.textContent);
  await again.focus();
  const failed=page.waitForEvent('requestfailed');
  await page.keyboard.press('Enter');
  await failed;
  await page.locator('#credits button',{hasText:'Try again'}).waitFor();
  assert.equal(await focused(),'Try again','The keyboard stays where it was');
  await context.unroute('**/api/study/credits');
  await page.keyboard.press('Enter');
  await page.locator('#credits li').nth(17).waitFor();
  assert.equal(await focused(),'Credits');
  const text=await page.locator('#credits').innerText();
  assert.match(text,/Snowdrop by Kevin MacLeod\. CC BY 3\.0 us/);
  assert.match(text,/detail by an AI image generator/);
  assert.doesNotMatch(text,/calm|tense|warm|\bcold|demo-/i);
  const sizes=await page.evaluate(()=>({wide:document.documentElement.scrollWidth<=innerWidth,h1:document.querySelector('h1').getBoundingClientRect().bottom,
   code:document.querySelector('.code').getBoundingClientRect().bottom,credits:document.getElementById('credits').getBoundingClientRect().top}));
  assert.ok(sizes.wide,'The page scrolls sideways');
  assert.ok(sizes.h1<sizes.code&&sizes.code<sizes.credits,'The thank you and the code come first');
  if(process.env.E2E_SHOTS)await page.screenshot({path:process.env.E2E_SHOTS+'/credits-phone.png',fullPage:true});
  // Every link can be reached by keyboard, opens a new tab and does not say where it was clicked.
  const links=await page.locator('#credits a').evaluateAll(list=>list.map(a=>/** @type {HTMLAnchorElement} */(a).href));
  // Goathland is in the public domain, so it has no address of a license.
  assert.equal(links.length,2*6+2*9-1,'An original and a license for each of the six tracks and nine photos');
  await page.locator('#another').focus();
  for(const href of links){
   await page.keyboard.press('Tab');
   assert.equal(await page.evaluate(()=>/** @type {any} */(document.activeElement).href),href);
  }
  const [tab]=await Promise.all([context.waitForEvent('page'),page.keyboard.press('Enter')]);
  await tab.locator('p').waitFor();
  assert.equal(tab.url(),links.at(-1));
  assert.equal(await tab.evaluate(()=>document.referrer+String(opener)),'null');
  assert.deepEqual(asked,[{url:links.at(-1),referrer:undefined}]);
  assert.equal(await page.locator('main').getAttribute('data-view'),'thanks');
  // The long list does not hide the question that comes before deleting.
  await page.locator('#delete').click();
  const warning=await page.locator('.error',{hasText:'Press again to delete'}).boundingBox();
  assert.ok(warning.y>=0&&warning.y+warning.height<=844,'The warning is in sight');
  console.log('PASS 21. Hosted: the credits come only after the last answer, at 390 px, by keyboard, in a new tab without a referrer');
 }finally{
  await context.close();
  server.closeAllConnections();
  await new Promise(done=>server.close(done));
  await pg.close();
  await demo.close();
 }
}
