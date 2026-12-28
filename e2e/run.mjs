// End-to-end Playwright checks against the local server.
// All generated viewer ratings in this script are simulated.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { createApp, createStudyApp } from '../server.mjs';
import participant from './participant.mjs';
import pairs from './pairs.mjs';
import hosted from './hosted.mjs';
import results from './results.mjs';
import director from './director.mjs';

const GOAL_NAMES = /\b(welcoming|eerie|nostalgic|lonely|energetic)\b/i;

function wavTone(freq, seconds = 0.5, sampleRate = 8000) {
  const samples = Math.floor(sampleRate * seconds);
  const dataSize = samples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples; i++) {
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / sampleRate) * 8000), 44 + i * 2);
  }
  return buf;
}

async function launchBrowser() {
  const channels = process.env.E2E_CHANNEL ? [process.env.E2E_CHANNEL] : ['chrome', 'msedge'];
  const errors = [];
  for (const channel of channels) {
    try {
      return await chromium.launch({
        channel,
        headless: true,
        args: ['--autoplay-policy=no-user-gesture-required'],
      });
    } catch (err) {
      errors.push(`${channel}: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
    }
  }
  console.error(`No installed browser could launch (${channels.join(', ')}).\n${errors.join('\n')}`);
  process.exit(1);
}

const fmt = (x) => (x > 0 ? `+${x}` : String(x));

async function getState(origin) {
  const res = await fetch(`${origin}/api/state`);
  assert.equal(res.status, 200, 'GET /api/state status');
  return res.json();
}

async function waitForStudioReady(page) {
  await page.waitForFunction(
    () =>
      document.getElementById('status')?.textContent === 'Local SQLite' &&
      document.getElementById('title')?.textContent === 'After hours' &&
      !document.getElementById('run')?.hasAttribute('disabled')
  );
}

async function runContrarian(page) {
  await page.locator('[data-mode="duel"]').click();
  await page.locator('#run').click();
  await runFinished(page);
}

const runFinished = (page) =>
  page.waitForFunction(
    () =>
      document.getElementById('run')?.textContent !== 'Cancel' &&
      !document.getElementById('saveTrace')?.hasAttribute('disabled')
  );

async function assertStudyHidesGoals(page, phase) {
  const text = await page.locator('#study').innerText();
  assert.equal(GOAL_NAMES.test(text), false, `Blind test dialog (${phase}) leaked a goal name: ${text}`);
}

async function assertNoOverflow(page, label, checkDialog = false) {
  const doc = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.ok(
    doc.scrollWidth <= doc.clientWidth,
    `${label}: document scrolls sideways (${doc.scrollWidth} > ${doc.clientWidth})`
  );
  if (checkDialog) {
    const dlg = await page.evaluate(() => {
      const el = document.getElementById('study');
      return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
    });
    assert.ok(
      dlg.scrollWidth <= dlg.clientWidth,
      `${label}: dialog scrolls sideways (${dlg.scrollWidth} > ${dlg.clientWidth})`
    );
  }
}

const browser = await launchBrowser();
const tmpDir = mkdtempSync(join(tmpdir(), 'ps-e2e-'));
const server = createApp(join(tmpDir, 'sessions.db'));
const study = createStudyApp(join(tmpDir, 'sessions.db'));
const issues = [];

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  study.listen(0, '127.0.0.1');
  await once(study, 'listening');
  const studyOrigin = `http://127.0.0.1:${study.address().port}`;

  const context = await browser.newContext();
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url === origin || url.startsWith(`${origin}/`) || url.startsWith(`${studyOrigin}/`) || url.startsWith('blob:') || url.startsWith('data:')) {
      return route.continue();
    }
    issues.push(`Blocked external request: ${url}`);
    return route.abort('blockedbyclient');
  });

  // Count the locked rating buttons at the moment each clip starts, so a short clip cannot end first.
  await context.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    const locked = (/** @type {any} */ (window).lockedAtPlay = []);
    HTMLMediaElement.prototype.play = function () {
      locked.push(document.querySelectorAll('#scale button:disabled').length);
      return play.call(this);
    };
  });

  const attach = (p) => {
    p.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') {
        issues.push(`console.${msg.type()}: ${msg.text()}`);
      }
    });
    p.on('pageerror', (err) => issues.push(`pageerror: ${err.message}`));
    p.on('requestfailed', (req) =>
      issues.push(`requestfailed: ${req.method()} ${req.url()} (${req.failure()?.errorText || 'unknown'})`)
    );
    p.on('response', (res) => {
      if (res.status() >= 400) issues.push(`http ${res.status()}: ${res.url()}`);
    });
  };
  context.on('page', attach);

  const page = await context.newPage();
  await page.goto(origin, { waitUntil: 'load' });
  await waitForStudioReady(page);
  // Headless browsers never request the tab icon, so a missing one would go unnoticed.
  const icon = await page.evaluate(
    () => document.querySelector('link[rel~="icon"]')?.href ?? new URL('/favicon.ico', location.href).href
  );
  assert.equal((await fetch(icon)).status, 200, `Tab icon is missing: ${icon}`);

  // 1. Contrarian run
  await runContrarian(page);
  const headings = await page.locator('#log h3').allTextContents();
  assert.deepEqual(headings, ['A · Optimist · Welcoming', 'B · Pessimist · Eerie']);
  assert.equal(await page.locator('[data-view="split"]').evaluate((el) => el.classList.contains('on')), true);
  assert.equal(await page.locator('#divider').isVisible(), true);
  assert.equal(await page.locator('#saveTrace').isEnabled(), true);
  console.log('PASS 1. Contrarian run: A Welcoming, B Eerie, split view on, Run JSON enabled');

  // 2. Full blind test on that run (simulated ratings: 3 then 8)
  await page.locator('#start').click();
  await page.locator('#begin').waitFor({ state: 'visible' });
  await assertStudyHidesGoals(page, 'consent');
  await page.locator('#begin').click();
  await page.locator('#step', { hasText: 'SCENE 1 / 2' }).waitFor({ state: 'visible' });
  await assertStudyHidesGoals(page, 'scene 1');
  await page.locator('#scale button').nth(2).click(); // simulated rating 3
  await page.locator('#advance').click();
  await page.locator('#step', { hasText: 'SCENE 2 / 2' }).waitFor({ state: 'visible' });
  await assertStudyHidesGoals(page, 'scene 2');
  assert.equal((await getState(origin)).records.length, 0, 'Nothing should be stored after first rating');
  await page.locator('#scale button').nth(7).click(); // simulated rating 8
  await page.locator('#advance').click();
  await page.locator('#thanks').waitFor({ state: 'visible' });
  await page.locator('#done').click();
  await page.locator('#study').waitFor({ state: 'hidden' });

  const stateAfterFirst = await getState(origin);
  assert.equal(stateAfterFirst.records.length, 1, 'Expected exactly one record');
  const firstRec = stateAfterFirst.records[0];
  assert.ok(['AB', 'BA'].includes(firstRec.order));
  const [expectedA, expectedB] = firstRec.order === 'AB' ? [3, 8] : [8, 3];
  assert.equal(firstRec.arms[0].y, expectedA, 'Arm A rating mismatch');
  assert.equal(firstRec.arms[1].y, expectedB, 'Arm B rating mismatch');
  console.log(`PASS 2. Full blind test: order ${firstRec.order}, A=${expectedA}, B=${expectedB}`);

  // 3. Reload keeps the result
  await page.reload({ waitUntil: 'load' });
  await waitForStudioReady(page);
  await page.locator('#count', { hasText: '1' }).waitFor({ state: 'visible' });
  await page.locator('#results').click();
  await page.locator('#report').waitFor({ state: 'visible' });
  const logCells = await page.locator('#stats section').nth(2).locator('tbody tr').first().locator('td').allTextContents();
  assert.equal(logCells[1], '1', 'Pair number');
  assert.equal(logCells[2], firstRec.order, 'Order');
  assert.equal(logCells[3], String(expectedA), 'Results A rating');
  assert.equal(logCells[4], String(expectedB), 'Results B rating');
  assert.equal(logCells[5], fmt(expectedB - expectedA), 'Results delta');
  assert.equal(logCells[6], `${firstRec.arms[0].score} / ${firstRec.arms[1].score}`, 'Predicted A / B');
  console.log('PASS 3. Reload keeps result: count is 1 and Results shows matching pair');

  // 4. Cancel saves nothing
  await page.locator('#studio').click();
  await page.locator('#lab').waitFor({ state: 'visible' });
  await runContrarian(page);
  await page.locator('#start').click();
  await page.locator('#begin').waitFor({ state: 'visible' });
  await page.locator('#begin').click();
  await page.locator('#step', { hasText: 'SCENE 1 / 2' }).waitFor({ state: 'visible' });
  await page.locator('#scale button').nth(4).click(); // simulated rating 5
  await page.locator('#advance').click();
  await page.locator('#step', { hasText: 'SCENE 2 / 2' }).waitFor({ state: 'visible' });
  await page.locator('#cancel').click();
  await page.locator('#study').waitFor({ state: 'hidden' });
  assert.equal((await getState(origin)).records.length, 1, 'Cancel must not save');
  await page.reload({ waitUntil: 'load' });
  await waitForStudioReady(page);
  await page.locator('#count', { hasText: '1' }).waitFor({ state: 'visible' });
  assert.equal((await getState(origin)).records.length, 1, 'Still one record after reload');
  console.log('PASS 4. Cancel saves nothing: still 1 record before and after reload');

  // 5. Sound only (simulated ratings: 4 then 9)
  await page.locator('#condition').selectOption('Sound only');
  await page.locator('#tracks').waitFor({ state: 'visible' });
  const fileInputs = page.locator('#slots input[type="file"]');
  await fileInputs.nth(0).setInputFiles({ name: 'tone-a.wav', mimeType: 'audio/wav', buffer: wavTone(440) });
  await page.waitForFunction(() => !document.getElementById('listen')?.hasAttribute('disabled'));
  await page.locator('[data-view="B"]').click();
  await fileInputs.nth(1).setInputFiles({ name: 'tone-b.wav', mimeType: 'audio/wav', buffer: wavTone(660) });
  await page.waitForFunction(() => !document.getElementById('listen')?.hasAttribute('disabled'));
  await page.locator('#tone0').selectOption('1');
  await page.locator('#tone1').selectOption('-1');
  await page.locator('#run').click();
  await runFinished(page);
  await page.locator('#start').click();
  await page.locator('#begin').waitFor({ state: 'visible' });
  await page.locator('#begin').click();

  const soundRatings = [4, 9];
  for (let i = 0; i < 2; i++) {
    await page.locator('#step', { hasText: `SCENE ${i + 1} / 2` }).waitFor({ state: 'visible' });
    const buttons = page.locator('#scale button');
    await page.locator('#scale button:not([disabled])').first().waitFor({ state: 'visible', timeout: 5000 });
    for (let j = 0; j < 10; j++) {
      assert.equal(await buttons.nth(j).isEnabled(), true, `Trial ${i + 1} button ${j + 1} should enable after audio`);
    }
    await buttons.nth(soundRatings[i] - 1).click();
    await page.locator('#advance').click();
  }
  assert.deepEqual(
    await page.evaluate(() => /** @type {any} */ (window).lockedAtPlay),
    [10, 10],
    'All rating buttons should be locked when each clip starts'
  );
  await page.locator('#thanks').waitFor({ state: 'visible' });
  await page.locator('#done').click();
  await page.locator('#study').waitFor({ state: 'hidden' });

  const stateAfterSound = await getState(origin);
  assert.equal(stateAfterSound.records.length, 2, 'Expected two records after Sound only');
  const soundRec = stateAfterSound.records[1];
  assert.equal(soundRec.condition, 'Sound only');
  assert.deepEqual(soundRec.arms[0].g, soundRec.arms[1].g, 'Sound only arms must share grade');
  const sha = (buf) => createHash('sha256').update(buf).digest('hex');
  assert.deepEqual(soundRec.arms.map((a) => a.track), [sha(wavTone(440)), sha(wavTone(660))], 'Track hashes per arm');
  const soundByArm = soundRec.order === 'AB' ? soundRatings : soundRatings.toReversed();
  assert.deepEqual(soundRec.arms.map((a) => a.y), soundByArm, 'Sound only ratings per arm');
  console.log('PASS 5. Sound only: ratings waited for clip end, condition matches, g identical, tracks and ratings on the right arms');

  // 6. 390 x 844 layout check
  await page.setViewportSize({ width: 390, height: 844 });
  await assertNoOverflow(page, 'Studio');
  await page.locator('#results').click();
  await page.locator('#report').waitFor({ state: 'visible' });
  await assertNoOverflow(page, 'Results');
  await page.locator('#studio').click();
  await page.locator('#lab').waitFor({ state: 'visible' });
  await page.locator('#start').click();
  await page.locator('#begin').waitFor({ state: 'visible' });
  await assertNoOverflow(page, 'Blind-test dialog (consent)', true);
  await page.locator('#begin').click();
  await page.locator('#trial').waitFor({ state: 'visible' });
  await assertNoOverflow(page, 'Blind-test dialog (trial)', true);
  await page.locator('#cancel').click();
  await page.locator('#study').waitFor({ state: 'hidden' });
  console.log('PASS 6. 390 px width: Studio, Results and blind-test dialog do not scroll sideways');

  // 7. Full frames of both scenes: a version 1 grade and its version 2 recipe give the build 0.1 pixels
  const golden = JSON.parse(readFileSync(new URL('../test/golden/renders.json', import.meta.url), 'utf8'));
  let compared = 0;
  for (const [scene, want] of Object.entries(golden.scenes)) {
    const got = await page.evaluate(
      async ({ scene, grades }) => {
        const load = (/** @type {string} */ path) => import(path);
        const { grade, render } = await load('/core/render.mjs');
        const { toRecipe } = await load('/core/recipe.mjs');
        const hex = async (data) =>
          [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((x) => x.toString(16).padStart(2, '0')).join('');
        const img = new Image();
        img.src = `/media/${scene}.webp`;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 1280;
        canvas.height = 720;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, 1280, 720);
        const src = ctx.getImageData(0, 0, 1280, 720).data;
        const sample = [];
        for (let y = 0; y < 720; y += 5)
          for (let x = 0; x < 1280; x += 5) sample.push(...src.subarray((y * 1280 + x) * 4, (y * 1280 + x) * 4 + 3));
        const hashes = {};
        for (const [name, g] of Object.entries(grades))
          hashes[name] = [await hex(grade(src, g)), await hex(render(src, toRecipe(g)))];
        return { source: await hex(src), hashes, sample: await hex(new Uint8Array(sample)) };
      },
      { scene, grades: golden.grades }
    );
    for (const [name, [v1, v2]] of Object.entries(got.hashes)) assert.equal(v2, v1, `${scene} ${name}: version 2 differs`);
    // The neutral grade changes nothing, so its golden hash is also the hash of the decoded photo.
    // Another browser version may decode or scale the photo differently. Then there is nothing to compare with.
    if (got.source !== want.full.neutral) {
      console.log(`NOTE ${scene}: this browser decodes the photo differently, so the full-frame hashes were not compared`);
      continue;
    }
    for (const [name, [v1]] of Object.entries(got.hashes)) assert.equal(v1, want.full[name], `${scene} ${name}: pixels changed`);
    const sample = gunzipSync(readFileSync(new URL(`../test/golden/${scene}.rgb.gz`, import.meta.url)));
    assert.equal(got.sample, createHash('sha256').update(sample).digest('hex'), `${scene}: sample is not from this scene`);
    compared++;
  }
  console.log(`PASS 7. Version 1 and 2 render the same pixels; ${compared} of 2 full frames compared with build 0.1`);

  // The photos of the library are in the Studio, with their credits, and a run works on them.
  const listed = JSON.parse(readFileSync(new URL('../library/scenes/manifest.json', import.meta.url), 'utf8')).items;
  await page.locator('#studio').click();
  await page.waitForFunction((n) => document.querySelectorAll('[data-scene]').length >= n, listed.length);
  const photo = listed.find((s) => !['store', 'coast'].includes(s.id));
  assert.equal(await page.locator(`[data-scene="${photo.id}"]`).getAttribute('title'), `${photo.source}. ${photo.license}`);
  await page.locator('#condition').selectOption('Visual mix');
  const shown = await page.locator('#title').innerText();
  await page.locator(`[data-scene="${photo.id}"]`).click();
  await page.waitForFunction((t) => document.getElementById('title').textContent !== t && !(/** @type {any} */ (document.getElementById('run')).disabled), shown);
  await runContrarian(page);
  await page.locator('[data-scene="store"]').click();
  await page.locator('#title', { hasText: 'After hours' }).waitFor();
  console.log(`PASS 21. Library: ${listed.length} scenes in the Studio, with credits, and a Contrarian run on ${photo.id}`);

  // 8. The portable file works without any server
  execFileSync(process.execPath, [fileURLToPath(new URL('../bundle.mjs', import.meta.url))]);
  const portable = await browser.newContext({ offline: true });
  const file = await portable.newPage();
  attach(file);
  const asked = [];
  file.on('request', (r) => asked.push(r.url()));
  await file.goto(pathToFileURL(fileURLToPath(new URL('../Perception-Switchboard.html', import.meta.url))).href);
  await file.locator('#status', { hasText: 'Browser storage' }).waitFor();
  await runContrarian(file);
  assert.match(await file.locator('#log').innerText(), /rules baseline/i, 'The rules engine is named rules baseline');
  await file.locator('#start').click();
  await file.locator('#begin').click();
  for (const n of [3, 8]) { // simulated ratings
    await file.locator('#scale button').nth(n - 1).click();
    await file.locator('#advance').click();
  }
  await file.locator('#done').click();
  await file.reload();
  await file.locator('#count', { hasText: '1' }).waitFor();
  assert.deepEqual(asked.filter((u) => !/^(file|data|blob):/.test(u)), [], 'The portable file asked for something');
  await portable.close();
  console.log('PASS 8. Portable file: Contrarian and a saved blind test without a server');

  const env = { page, origin };
  await participant({ page, origin: studyOrigin });
  await pairs({ page });
  await hosted({ page });
  await results(env);
  await director({ browser, ...env });

  assert.equal(issues.length, 0, `Browser/network issues detected:\n${issues.join('\n')}`);
} finally {
  await browser.close().catch(() => {});
  for (const s of [server, study]) {
    if (s.listening) await new Promise((resolve) => s.close(resolve));
  }
  rmSync(tmpDir, { recursive: true, force: true });
}
