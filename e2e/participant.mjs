// Browser test of the participant pages. Task T08 replaces the body.
import assert from 'node:assert/strict';
/** @param {{page:import('playwright-core').Page, origin:string}} env */
export default async function participant({page,origin}){
  const res=await page.goto(origin+'/study/');
  assert.equal(res.status(),200);
  assert.equal(await page.locator('h1').innerText(),'This study is not open yet.');
  console.log('PASS 9. Participant page: placeholder loads');
}
