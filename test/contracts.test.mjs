import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {names,problems,schemas,spread,stimulusId} from '../contracts/index.mjs';
import {legalRecipe} from '../public/core/recipe.mjs';
const folder=new URL('../contracts/fixtures/',import.meta.url);
const read=file=>JSON.parse(readFileSync(new URL(file,folder),'utf8'));
const files=readdirSync(folder);
for(const name of names)test('contract '+name+': one valid and two invalid fixtures',()=>{
 const own=files.filter(f=>f.startsWith(name+'.')),bad=own.filter(f=>f.startsWith(name+'.invalid-'));
 assert.equal(own.length,3);assert.equal(bad.length,2);
 assert.deepEqual(problems(name,read(name+'.valid.json')),[]);
 for(const f of bad)assert.equal(problems(name,read(f)).length,1,f+' should break exactly one rule');
});
test('rules that a schema cannot express',()=>{
 const v=read('viewer-result.valid.json'),s=read('stimulus.valid.json'),y=read('study.valid.json');
 assert.deepEqual(spread(v.dist),{mean:v.mean,sd:v.sd});
 assert.match(problems('viewer-result',{...v,dist:[0,0,5,10,20,30,20,10,4,0]})[0],/sum to 100/);
 assert.match(problems('viewer-result',{...v,mean:7})[0],/does not follow/);
 assert.match(problems('stimulus',{...s,scene:'coast'})[0],/id does not match/);
 assert.match(problems('study',{...y,lists:[['0'.repeat(64)]]})[0],/unknown stimulus/);
 const a=read('attention.valid.json');
 for(const [answer,right] of [[2,'passed'],[7,'failed'],[null,'missing']])for(const outcome of ['passed','failed','missing'])
  assert.deepEqual(problems('attention',{...a,answer,outcome}),outcome===right?[]:['outcome does not follow from answer']);
 const r=read('response.valid.json'),{recognized,...unanswered}=r;
 for(const ok of [unanswered,...['yes','no','not_sure'].map(recognized=>({...r,recognized}))])assert.deepEqual(problems('response',ok),[]);
 for(const bad of ['maybe',true,null])assert.equal(problems('response',{...r,recognized:bad}).length,1);
 for(const junk of [null,5,'x',[],{}])for(const name of names)assert.ok(problems(name,junk).length);
});
test('what holds for a pair of pictures and its view',()=>{
 const p=read('pair.valid.json'),v=read('pair-view.valid.json'),y=read('pair-study.valid.json');
 const seal=x=>({...x,id:stimulusId(x)}),pair=change=>problems('pair',seal({...p,...change}));
 assert.deepEqual(problems('pair',{...p,budget:2}),['id does not match the fields']);
 assert.deepEqual(pair({edit:{...p.edit,scene:'coast'}}),['id does not match the fields']);
 assert.deepEqual(pair({edit:seal({...p.edit,scene:'coast'})}),['source and edit are not the same scene']);
 assert.deepEqual(pair({edit:seal({...p.edit,render_sha:p.source.render_sha})}),['source and edit are the same picture']);
 assert.equal(pair({source:p.edit,edit:p.source}).length,1,'the source must be untouched');
 const one=p.viewers.slice(0,1);
 for(const [optimizer,viewers,wrong] of [['panel',p.viewers,0],['panel',one,1],['viewer',one,0],['viewer',p.viewers,1],['rules',['rules:baseline'],0],['rules',[],1],['rules',one,1],['viewer',['rules:baseline'],1],['panel',[...one,'rules:baseline'],1]])
  assert.equal(pair({optimizer,viewers}).length,wrong,optimizer+' '+viewers.length);
 // The whole list of what reaches a browser. Anything else a pair or a choice holds is refused.
 assert.deepEqual(Object.keys(schemas['pair-view.schema.json'].properties),['id','question','left','right']);
 for(const [k,x] of Object.entries({...p,...read('choice.valid.json'),score:8,scene:'store'}))if(!(k in v))assert.equal(problems('pair-view',{...v,[k]:x}).length,1,k);
 assert.ok(problems('pair-view',{...v,id:p.id}).length);
 assert.deepEqual(problems('pair-view',{...v,left:v.right,right:v.left}),['an address does not match its trial and side']);
 assert.deepEqual(problems('pair-study',{...y,pairs:y.pairs.slice(1)}),['lists name an unknown pair']);
});
test('a schema keyword the checker does not know is an error, not a pass',()=>{
 schemas['made-up.schema.json']={oneOf:[]};
 try{assert.throws(()=>problems('made-up',{}),/Unsupported/)}finally{delete schemas['made-up.schema.json']}
});
test('the browser check of a recipe agrees with the schema',()=>{
 const ok=read('recipe.valid.json'),region=ok.regions[0];
 for(const r of [ok,read('recipe.invalid-out-of-range.json'),read('recipe.invalid-four-regions.json'),{...ok,regions:[]},{...ok,version:1},{...ok,extra:1},
  {...ok,regions:[{...region,mask:'../x'}]},{...ok,regions:[{...region,mask:5}]},{...ok,regions:[{...region,mask:'a'.repeat(65)}]},{...ok,regions:[{...region,color:1}]},{...ok,regions:[null]},
  {...ok,global:{...ok.global,light:1.5}},{...ok,global:null},null])
  assert.equal(legalRecipe(r),!problems('recipe',r).length,JSON.stringify(r));
});
