// The blindness numbers in the README, the table of results and the demo script must be those of the committed scorecards.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {begun,committed} from '../server/routes/results.mjs';
import {readCards} from '../server/viewers/probes/index.mjs';

const text=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const day=iso=>new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const span=list=>{const a=Math.min(...list),b=Math.max(...list);return a===b?String(a):a+' to '+b};
const signed=x=>(x>0?'+':'−')+Math.abs(x);
const mark={pass:'✓ Pass',fail:'✕ **Fail**',none:'Does not apply',recorded:'Recorded'};
const probe=(card,id)=>card.probes.find(p=>p.id===id);
const names={rules:'Rules baseline',groq:'Groq',gemini:'Gemini',openrouter:'Omni'};
/** The row of a scorecard in results/blindness/README.md. When a card is added, this test fails and prints the row to paste. */
function row(card){
 const cell=(id,more=p=>p.ratings?', '+span(p.ratings):'')=>{const p=probe(card,id);return mark[p.status]+(['none'].includes(p.status)?'':more(p))};
 const sound=p=>': '+['calm','tense'].map(cue=>cue+' '+span(p.shifts.filter(s=>s.cue===cue).map(s=>s.shift)).split(' to ').map(x=>signed(Number(x))).join(' to ')).join(', ');
 const [maker,model]=[card.viewer.slice(0,card.viewer.indexOf(':')),card.viewer.slice(card.viewer.indexOf(':')+1)];
 return '| '+[`**${names[maker]}**, ${maker==='rules'?'no AI':'`'+model+'`'}<br>${day(card.started)}, ${card.answers.length} answers`,card.status==='passed'?'✓ **Passed**':'✕ **Failed**',
  cell('blank'),cell('shuffled'),cell('photo'),cell('repeat',p=>', moved by '+p.moved),cell('track',()=>''),cell('request',()=>''),cell('sound',sound)].join(' | ')+' |';
}
const cards=readCards(committed),newest=[...new Map(cards.map(c=>[c.viewer,c])).values()],of=start=>newest.find(c=>c.viewer.startsWith(start));

test('Table of results: one row per committed scorecard, with every probe, and "in progress" only without one',()=>{
 const table=text('results/blindness/README.md');
 for(const card of newest)assert.ok(table.includes(row(card)),'results/blindness/README.md needs this row:\n'+row(card));
 for(const name of ['results/blindness/README.md','README.md'])for(const id of begun)assert.equal(/In progress/.test(text(name)),!newest.some(c=>c.viewer===id),name+' '+id);
});
test('README and demo script: the numbers in the sentences are those of the scorecards',()=>{
 const readme=text('README.md'),demo=text('docs/demo.md'),rules=of('rules'),groq=of('groq'),r=(c,id)=>span(probe(c,id).ratings);
 assert.ok(readme.includes(`${r(rules,'blank')} out of 10 for how inviting it looks. It gave the picture of a corner shop ${r(rules,'photo')}.`));
 assert.ok(readme.includes(`Shuffle the pixels of the shop into noise and it still gives ${r(rules,'shuffled')}.`));
 for(const [name,card] of [['My color rules',rules],['Qwen 3.8 27B, on Groq',groq]]){
  const short=`| ${name} | ${['blank','shuffled','photo'].map(id=>r(card,id)).join(' | ')} | ${card.status==='passed'?'Passed':'Failed'} |`;
  assert.ok(readme.includes(short),'README.md needs this row:\n'+short);
 }
 assert.ok(text('results/blindness/README.md').includes(`${r(groq,'blank')} for the rectangle and ${r(groq,'shuffled')} for the noise, against ${r(groq,'photo')} for the shop`));
 // The demo says them in words.
 assert.deepEqual([r(rules,'blank'),r(rules,'photo')],['10','5.55']);assert.match(demo,/ten out of ten.*five point five five/);
 const mean=id=>probe(groq,id).ratings.reduce((s,x)=>s+x,0)/probe(groq,id).ratings.length;
 for(const id of ['blank','shuffled'])assert.equal(Math.round(mean(id)),4);
 assert.match(demo,/about four out of ten/);
});
