// Browser test of the Studio with Director v2. Every viewer here is made up by this file: nothing asks a model.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const members = [{ name: 'gemini', id: 'gemini:fake' }, { name: 'groq', id: 'groq:fake' }];
const hostile = 'Made-up: the street is dark. <img src=x onerror="window.pwned=1">';

/** Plays /api/viewers. score(route, body, count) answers one question.
 * @param {import('playwright-core').Page} page
 * @param {{list?:any[], refused?:any[], score?:(route:any, body:any, count?:number)=>any, start?:(route:any, count:number)=>any, stop?:(route:any)=>any}} [options] */
async function fakeViewers(page, { list = members, refused = [], score = answer(), start, stop } = {}) {
  const sent = { start: [], score: [], stop: [] };
  await page.route('**/api/viewers**', async (route) => {
    const path = new URL(route.request().url()).pathname.slice('/api/viewers'.length);
    if (!path) return route.fulfill({ json: { ready: list.length > 1, calls: 12, members: list, refused } });
    const body = route.request().postDataJSON();
    sent[path.slice(1)].push(body);
    if (path === '/score') return score(route, body, sent.score.length);
    if (path === '/stop') return stop ? stop(route) : route.fulfill({ json: { calls: 7 } });
    if (start) return start(route, sent.start.length);
    const ids = body.engine === 'panel' ? list.map((m) => m.id) : [list.find((m) => m.name === body.viewer).id];
    return route.fulfill({ json: { run: 'fake-run', viewers: ids, margin: 0.5, budget: Math.floor((12 / ids.length - 1) / body.directors), calls: 12 } });
  });
  return sent;
}
/** Warmer and brighter scores higher. */
function answer(ids = ['groq:fake'], reason = 'Made-up: the street is dark.') {
  return (route, { recipe }) => {
    const mean = Math.round((5 + recipe.global.heat / 50 + recipe.global.light / 200) * 100) / 100;
    return route.fulfill({ json: { score: mean, calls: ids.length, viewers: ids.map((viewer, i) => ({ viewer, mean, reason: i ? 'Second made-up reason.' : reason, place_visible: true })) } });
  };
}

async function open(page, url, status = 'Local SQLite') {
  await page.goto(url);
  await page.locator('#status', { hasText: status }).waitFor();
  await page.locator('#title', { hasText: 'After hours' }).waitFor();
  await page.waitForFunction(() => !document.getElementById('run').hasAttribute('disabled'));
}
const finished = (page) =>
  page.waitForFunction(() => document.getElementById('run').textContent !== 'Cancel' && !document.getElementById('saveTrace').hasAttribute('disabled'));
const duel = (page) => page.locator('[data-mode="duel"]').click();
const info = (page) => page.locator('#info').innerText();
const passes = (page, side) => page.locator('#log .side').nth(side).locator('details.pass');
const disabled = (page, selectors) => page.evaluate((list) => list.map((s) => /** @type {any} */ (document.querySelector(s)).disabled), selectors);
const locked = ['#condition', '#engine', '#budget', '#feedback', '[data-mode="solo"]', '#light', '#region-far-heat', '#reset', '#results', '[data-scene="coast"]', '#start'];

async function noOverflow(page, label) {
  const [wide, width] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  assert.ok(wide <= width, `${label}: scrolls sideways (${wide} > ${width})`);
}
/** Region sliders and global sliders show the recipe. */
async function assertSliders(page, recipe) {
  for (const [k, v] of Object.entries(recipe.global)) assert.equal(await page.locator('#' + k).inputValue(), String(v), k);
  for (const mask of ['near', 'far', 'lights']) {
    const region = recipe.regions.find((r) => r.mask === mask);
    for (const axis of ['light', 'heat'])
      assert.equal(await page.locator(`#region-${mask}-${axis}`).inputValue(), String(region?.[axis] ?? 0), `${mask} ${axis}`);
  }
}
async function runJSON(page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#saveTrace').click()]);
  return JSON.parse(readFileSync(await file.path(), 'utf8'));
}
async function tabTo(page, selector) {
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate((s) => document.activeElement.matches(s), selector)) {
      assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none', `${selector}: focus is visible`);
      return;
    }
  }
  assert.fail(`Tab never reached ${selector}`);
}

/** @param {{browser:import('playwright-core').Browser, page:import('playwright-core').Page, origin:string}} env */
export default async function director({ browser, page, origin }) {
  await page.setViewportSize({ width: 1440, height: 900 });

  // a. Rules, no key
  await fakeViewers(page, { list: [], refused: [{ name: 'gemini', id: 'gemini:fake', why: 'no scorecard' }] });
  await open(page, origin);
  assert.match(await page.locator('#engineNote').innerText(), /No AI viewer has passed the blindness suite on this computer yet, so the rules baseline is used/);
  await page.locator('#refused summary').click();
  assert.match(await page.locator('#refused').innerText(), /gemini:fake: no scorecard/);
  assert.equal(await page.locator('#regions fieldset').count(), 3, 'three masks of the store');
  await duel(page);
  await page.locator('#run').click();
  await finished(page);
  assert.deepEqual(await page.locator('#log h3').allTextContents(), ['A · Optimist · Welcoming', 'B · Pessimist · Eerie']);
  const json = await runJSON(page);
  assert.deepEqual(json.run.map((r) => [r.goal, r.status, r.trace.length]), [['Welcoming', 'finished', 8], ['Eerie', 'finished', 8]]);
  for (const side of [0, 1]) {
    assert.equal(await passes(page, side).count(), 8);
    assert.deepEqual(await passes(page, side).evaluateAll((l) => l.map((d) => /** @type {any} */ (d).open)), [true, false, false, false, false, false, false, false], 'newest open');
    assert.match(await passes(page, side).first().locator('summary').innerText(), /^\s*Pass 8 · /);
    const text = await page.locator('#log .side').nth(side).innerText();
    assert.match(text, /Judged by: rules baseline, does not see the scene · 0 calls/);
    assert.match(text, /The original · \d/);
    assert.equal(await page.locator('#log .side').nth(side).locator('.pass.best').count(), json.run[side].best ? 1 : 0);
    assert.doesNotMatch(await page.locator('#log .side').nth(side).textContent(), /undefined|NaN|\[object/);
  }
  assert.equal(await page.locator('#log canvas[role="img"][aria-label]').count(), 18, 'a picture per proposal and of the original');
  await assertSliders(page, json.run[1].best?.recipe ?? { global: { light: 0, heat: 0, color: 0, contrast: 0 }, regions: [] });
  assert.ok(json.run.some((r) => r.best?.recipe.regions.length), 'a region was edited');
  assert.match(await info(page), /^Finished/);
  // A slider moved by hand ends the run, but its story stays, and Run JSON still gives the run.
  await page.locator('#toStory').click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'story');
  await page.locator('#region-lights-light').press('ArrowRight');
  assert.equal(await page.locator('#edited').isVisible(), true);
  assert.equal(await passes(page, 0).count(), 8);
  assert.deepEqual(await runJSON(page), json);
  console.log('PASS D1. Contrarian on rules: two stories, 8 passes each, newest open, sliders filled from the recipe');

  // f. 390 px with that story, every pass open
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page, 'Story');
  await page.locator('#log details').evaluateAll((l) => l.forEach((d) => (/** @type {any} */ (d).open = true)));
  await noOverflow(page, 'Story with all passes open');
  const [a, b] = await page.locator('#log .side').evaluateAll((l) => l.map((s) => s.getBoundingClientRect().toJSON()));
  assert.ok(b.top >= a.bottom, 'the stories stack');
  await page.setViewportSize({ width: 1440, height: 900 });
  const [c, d] = await page.locator('#log .side').evaluateAll((l) => l.map((s) => s.getBoundingClientRect().toJSON()));
  assert.ok(Math.abs(c.top - d.top) < 2 && d.left > c.right, 'side by side on a wide screen');
  console.log('PASS D6. 390 px: no sideways scroll, stories stacked; side by side at 1440 px');

  // e. Keyboard only
  await open(page, origin);
  await tabTo(page, '[data-mode="duel"]');
  await page.keyboard.press('Enter');
  await tabTo(page, '#budget');
  await page.keyboard.press('3');
  assert.equal(await page.locator('#budget').inputValue(), '32');
  await tabTo(page, '#run');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.locator('#info', { hasText: 'Cancelled' }).waitFor();
  assert.ok((await passes(page, 0).count()) < 32);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'run', 'focus stays on the button');
  await page.keyboard.press('Enter');
  await finished(page);
  assert.equal(await passes(page, 0).count(), 32);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'run');
  await tabTo(page, '#log details.pass:nth-child(2) > summary');
  await page.keyboard.press('Enter');
  assert.equal(await passes(page, 0).nth(1).evaluate((n) => /** @type {any} */ (n).open), true);
  console.log('PASS D5. Keyboard only: start, cancel, start again, open an older pass');

  // d. Panel with made-up answers
  await page.unroute('**/api/viewers**');
  const panel = await fakeViewers(page, { score: answer(['gemini:fake', 'groq:fake'], hostile) });
  await open(page, origin);
  await page.locator('#engine').selectOption('panel');
  assert.equal(await page.locator('#budget').isVisible(), false);
  assert.equal(await page.locator('#callsNote').innerText(), 'At most 12 calls');
  await duel(page);
  await page.locator('#run').click();
  await finished(page);
  assert.equal(await page.locator('#callsNote').innerText(), '2 proposals each, at most 12 calls');
  assert.deepEqual(panel.start, [{ scene: 'store', engine: 'panel', directors: 2 }], 'the start request carries no goal');
  assert.doesNotMatch(JSON.stringify(panel.score), /welcoming|eerie|goal/i);
  for (const side of [0, 1]) {
    const newest = await passes(page, side).first().innerText();
    assert.ok(newest.includes('“' + hostile + '”'), newest);
    assert.ok(newest.includes('“Second made-up reason.”'), newest);
    assert.match(await page.locator('#log .side').nth(side).innerText(), /Judged by: panel of AI viewers: gemini:fake, groq:fake/);
  }
  assert.equal(await page.locator('#log img').count(), 0, 'Text of a viewer is never read as HTML');
  assert.equal(await page.evaluate(() => /** @type {any} */ (window).pwned), undefined);
  // Solo with a viewer, then the practice test: both predictions come from that viewer. Simulated ratings 3 and 8.
  await page.locator('[data-mode="solo"]').click();
  await page.locator('#engine').selectOption('viewer:groq');
  await page.locator('#run').click();
  await finished(page);
  const { run: solo } = await runJSON(page);
  let saved;
  await page.route('**/api/sessions', (route) => { saved = route.request().postDataJSON(); return route.fulfill({ status: 201, json: { id: saved.id } }); });
  const practice = async () => {
    await page.locator('#start').click();
    await page.locator('#begin').click();
    for (const n of [3, 8]) {
      await page.locator('#scale button').nth(n - 1).click();
      await page.locator('#advance').click();
    }
    await page.locator('#done').click();
  };
  const newest = () => page.locator('#stats section', { has: page.locator('h2', { hasText: 'Session log' }) }).locator('tbody tr').first().locator('td').allTextContents();
  await practice();
  assert.deepEqual(saved.arms.map((x) => x.score), [solo[1].source.score, solo[1].best.score]);
  assert.deepEqual(saved.arms.map((x) => x.judged_by), [solo[1].engine.viewers, solo[1].engine.viewers]);
  await page.locator('#results').click();
  assert.deepEqual((await newest()).slice(6, 8), [`${solo[1].source.score} / ${solo[1].best.score}`, 'groq:fake']);
  // An edit set as A was never shown to the viewer of the next run: its prediction is missing, not one of the rules baseline.
  await page.locator('#studio').click();
  await page.locator('#pin').click();
  await page.locator('#goal').selectOption('Eerie');
  await page.locator('#run').click();
  await finished(page);
  const eerie = (await runJSON(page)).run[1];
  await practice();
  await page.locator('#results').click();
  assert.deepEqual((await newest()).slice(6, 8), [`– / ${eerie.best.score}`, 'groq:fake']);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.locator('#csv').click()]);
  const lines = readFileSync(await csv.path(), 'utf8').split('\r\n');
  assert.match(lines[0], /"judged_by","regions"$/);
  assert.ok(lines.at(-1).endsWith(`"groq:fake","${JSON.stringify(eerie.best.recipe.regions).replaceAll('"', '""')}"`), lines.at(-1));
  await page.locator('#studio').click();
  await page.unroute('**/api/sessions');
  await page.locator('#goal').selectOption('Welcoming');
  await duel(page);
  console.log('PASS D4. Panel: both reasons as text, no goal in any request; a practice test saves who predicted');

  // g. An imported picture
  await page.locator('#image').setInputFiles(fileURLToPath(new URL('../public/media/coast.webp', import.meta.url)));
  await page.locator('#title', { hasText: 'Import 1' }).waitFor();
  assert.equal(await page.locator('#engine').inputValue(), 'rules');
  assert.deepEqual(await page.locator('#engine option').evaluateAll((l) => l.map((o) => /** @type {any} */ (o).disabled)), [false, true, true, true]);
  assert.match(await page.locator('#engineNote').innerText(), /library scenes only/);
  assert.match(await page.locator('#regions').innerText(), /This scene has no masks, so only the whole picture can be edited\./);
  assert.equal(await page.locator('#regions input').count(), 0);
  await page.locator('#run').click();
  await finished(page);
  assert.ok((await runJSON(page)).run.every((r) => r.trace.length === 8 && r.trace.every((t) => !t.recipe.regions.length)));
  await page.unroute('**/api/viewers**');
  console.log('PASS D7. Imported picture: global controls only, AI viewers disabled');

  // b and c. These pages fail requests on purpose, so they have their own context without the console checks.
  const context = await browser.newContext();
  const errors = [];
  const fresh = async () => {
    const p = await context.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    return p;
  };

  // b. Cancel while a viewer never answers
  let p = await fresh();
  const plain = answer();
  const silent = await fakeViewers(p, { score: (route, body, n) => (n > 6 ? undefined : plain(route, body)) });
  await open(p, origin);
  await p.locator('#engine').selectOption('viewer:groq');
  await duel(p);
  await p.locator('#run').click();
  // Six answers, then both directors wait. A refused proposal costs no call, so their pass numbers can differ.
  while (silent.score.length < 8) await p.waitForTimeout(50);
  const done = [await passes(p, 0).count(), await passes(p, 1).count()];
  assert.ok(done[0] >= 1 && done[1] >= 1);
  assert.match(await info(p), /^(Welcoming|Eerie) · proposal \d of 5 · waiting for the viewers$/);
  assert.deepEqual(await disabled(p, [...locked, '#run']), [...locked.map(() => true), false]);
  // Pressed twice: the second press must not ask again and lose the count.
  await p.locator('#run').evaluate((/** @type {any} */ n) => { n.click(); n.click(); });
  await finished(p);
  assert.match(await info(p), /^Cancelled/);
  assert.deepEqual(silent.stop, [{ run: 'fake-run' }]);
  assert.equal(await p.locator('#callsNote').innerText(), '7 of at most 12 calls were sent');
  assert.match(await p.locator('#log .side').first().innerText(), /· \d calls? answered, not counting any still under way at Cancel ·/);
  for (const side of [0, 1]) {
    assert.equal(await passes(p, side).count(), done[side]);
    assert.equal(await p.locator('#log .side').nth(side).locator('.problem').innerText(), `Cancelled: ${done[side]} of 5 proposals finished.`);
  }
  assert.deepEqual(await disabled(p, locked), locked.map(() => false));
  await p.locator('#engine').selectOption('rules');
  await p.locator('#run').click();
  await finished(p);
  assert.match(await info(p), /^Finished/);
  console.log('PASS D2. Cancel: finished passes stay, marked cancelled, Studio usable again');

  // c. A viewer that fails on its third answer, and a start that is refused or never answers
  p = await fresh();
  const failOn = (at) => (route, body, n) =>
    n === at ? route.fulfill({ status: 502, json: { error: 'groq gave no answer: made-up failure', calls: 2 } }) : plain(route, body);
  let score = failOn(3);
  await fakeViewers(p, {
    score: (...args) => score(...args),
    start: (route, n) =>
      n === 1 ? route.fulfill({ status: 409, json: { error: 'Made-up refusal' } })
      : n === 2 ? undefined
      : route.fulfill({ json: { run: 'fake-run', viewers: ['groq:fake'], margin: 0.5, budget: 4, calls: 12 } })
  });
  await open(p, origin);
  await p.locator('#engine').selectOption('viewer:groq');
  await p.locator('#run').click();
  await p.locator('#info', { hasText: 'Made-up refusal' }).waitFor();
  assert.deepEqual(await disabled(p, ['#run', '#engine', '#condition']), [false, false, false]);
  await p.locator('#run').click();
  await p.locator('#run', { hasText: 'Cancel' }).waitFor();
  await p.locator('#run').click();
  await p.locator('#info', { hasText: 'Cancelled before the first proposal.' }).waitFor();
  assert.deepEqual(await disabled(p, ['#run', '#engine', '#condition']), [false, false, false]);
  await p.locator('#run').click();
  await finished(p);
  assert.deepEqual(await p.locator('#log h3').allTextContents(), ['Welcoming']);
  assert.match(await p.locator('#log .problem').innerText(), /^Incomplete: 1 of 4 proposals finished\. groq gave no answer: made-up failure$/);
  assert.match(await p.locator('#toast').innerText(), /made-up failure/);
  assert.equal(await passes(p, 0).count(), 1);
  assert.match(await p.locator('#log .side').innerText(), /· 4 calls/);

  await duel(p);
  let asked = 0;
  score = (route, body) => failOn(5)(route, body, ++asked);
  await p.locator('#run').click();
  await finished(p);
  const mixed = (await runJSON(p)).run;
  assert.deepEqual(mixed.map((r) => r.status).sort(), ['finished', 'incomplete']);
  assert.equal(await p.locator('#log .problem:visible').count(), 1);
  assert.ok(mixed.every((r) => r.trace.length >= 1));

  // One director fails while the other still waits: told at once. Then Cancel, and the server does not say what was spent.
  p = await fresh();
  await fakeViewers(p, { score: (route, body, n) => (n > 3 ? undefined : failOn(3)(route, body, n)), stop: (route) => route.fulfill({ status: 500, json: { error: 'Made-up' } }) });
  await open(p, origin);
  await p.locator('#engine').selectOption('viewer:groq');
  await duel(p);
  await p.locator('#run').click();
  await p.locator('#toast', { hasText: /^Incomplete: (Welcoming|Eerie): groq gave no answer: made-up failure$/ }).waitFor();
  assert.match(await info(p), /^Incomplete: (Welcoming|Eerie): groq gave no answer/);
  assert.equal(await p.locator('#log .problem:visible').count(), 1);
  assert.equal(await p.locator('#run').innerText(), 'Cancel', 'the other director still runs');
  await p.locator('#run').click();
  await finished(p);
  assert.equal(await p.locator('#callsNote').innerText(), 'The server did not say how many calls were sent. At most 12.');

  // A viewer that finds no place: first in an edit that scores 9, then in the original.
  for (const at of [2, 1]) {
    p = await fresh();
    await fakeViewers(p, { score: (route, body, n) => route.fulfill({ json: { score: n === at ? null : 5, calls: 1,
      viewers: [{ viewer: 'groq:fake', mean: n === at ? 9 : 5, reason: 'Made-up reason.', place_visible: n !== at }] } }) });
    await open(p, origin);
    await p.locator('#engine').selectOption('viewer:groq');
    await p.locator('#run').click();
    await finished(p);
    const story = await p.locator('#log .side').textContent(), [blind] = (await runJSON(p)).run.filter(Boolean);
    assert.match(story, /groq:fake · 9\.0, not counted · “Made-up reason\.”/);
    assert.doesNotMatch(story, /undefined|NaN|null/);
    if (at === 2) {
      const first = await passes(p, 0).last().textContent();
      assert.match(first, /Pass 1 · Refused: no place visible/);
      assert.match(first, /the viewer can't see a place/);
      assert.deepEqual([blind.trace[0].veto, blind.trace[0].score, blind.best], [["the viewer can't see a place"], null, null]);
    } else {
      assert.match(story, /No edit was made: the viewer can't see a place in the original\./);
      assert.match(story, /Incomplete: 0 of 11 proposals finished\. The original has no valid score: the viewer can't see a place\./);
      assert.match(story, /The original · ✕ no valid score/);
      assert.deepEqual([blind.trace.length, blind.calls, blind.source.veto], [0, 1, ["the viewer can't see a place"]]);
    }
  }

  // Masks that do not load are not the same as a scene without masks.
  p = await fresh();
  await p.route('**/library/masks/**', (route) => route.abort());
  await open(p, origin);
  assert.match(await p.locator('#regions').innerText(), /^The masks of this scene did not load, so only the whole picture can be edited\.$/);
  await context.close();
  assert.deepEqual(errors, []);
  console.log('PASS D3. A failing viewer leaves an incomplete story with its passes; a refused or silent start is survivable; an early failure, missing masks and a viewer that sees no place are told');

  // h. The portable file, built by the caller
  const portable = await browser.newContext({ offline: true });
  const file = await portable.newPage();
  const requests = [];
  file.on('request', (r) => requests.push(r.url()));
  file.on('pageerror', (e) => errors.push(e.message));
  file.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await open(file, pathToFileURL(fileURLToPath(new URL('../Perception-Switchboard.html', import.meta.url))).href, 'Browser storage');
  assert.match(await file.locator('#engineNote').innerText(), /AI viewers need the local server/);
  assert.equal(await file.locator('#regions fieldset').count(), 3);
  await duel(file);
  await file.locator('#run').click();
  await finished(file);
  const offline = (await runJSON(file)).run;
  await assertSliders(file, offline[1].best.recipe);
  assert.ok(offline.some((r) => r.best?.recipe.regions.length));
  assert.deepEqual(requests.filter((u) => !/^(file|data|blob):/.test(u)), []);
  await portable.close();
  assert.deepEqual(errors, []);
  console.log('PASS D8. Portable file: region controls, no server, no request');
}
