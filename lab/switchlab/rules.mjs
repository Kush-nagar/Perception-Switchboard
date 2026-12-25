// Scores pictures with the rules baseline of the app itself, so the lab can't drift from it.
// Input: JSON lines {rgba: base64, sound: 1 calm, -1 tense}. Output: a JSON list of scores.
import {readFileSync} from 'node:fs';
import {neutral} from '../../public/core/recipe.mjs';
import {evaluate} from '../../public/core/rules.mjs';
const jobs=readFileSync(0,'utf8').trim().split('\n').map(line=>JSON.parse(line));
console.log(JSON.stringify(jobs.map(j=>evaluate(new Uint8ClampedArray(Buffer.from(j.rgba,'base64')),neutral,j.sound,null).score)));
