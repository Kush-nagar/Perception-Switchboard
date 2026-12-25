import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {grade,maskFrom,render} from '../public/core/render.mjs';
import {neutral,toRecipe} from '../public/core/recipe.mjs';
import {decode} from '../server/study/png.mjs';
const golden=JSON.parse(readFileSync(new URL('golden/renders.json',import.meta.url),'utf8'));
const sha=data=>createHash('sha256').update(data).digest('hex');
// Node cannot decode WebP. golden/*.rgb.gz holds every fifth pixel of every fifth row, as Chrome decodes the scene.
// npm run e2e checks that sample and the same hashes for the full frame.
function sample(scene){
 const rgb=gunzipSync(readFileSync(new URL('golden/'+scene+'.rgb.gz',import.meta.url)));
 const px=new Uint8ClampedArray(rgb.length/3*4).fill(255);
 for(let i=0;i<rgb.length/3;i++)px.set(rgb.subarray(i*3,i*3+3),i*4);
 return px;
}
for(const [scene,want] of Object.entries(golden.scenes))test('version 1 grade and version 2 recipe render the build 0.1 pixels: '+scene,()=>{
 assert.equal(sha(readFileSync(new URL('../public/media/'+scene+'.webp',import.meta.url))),want.file_sha,'scene file changed');
 const src=sample(scene);assert.equal(src.length,256*144*4);
 for(const [name,g] of Object.entries(golden.grades)){
  assert.equal(sha(grade(src,g)),want.sample[name],name+' as version 1');
  assert.equal(sha(render(src,toRecipe(g))),want.sample[name],name+' as version 2');
 }
});
test('a recipe that cannot be honored is refused, never half rendered',()=>{
 const src=new Uint8ClampedArray(4),r=toRecipe(neutral);
 assert.throws(()=>toRecipe({...neutral,light:101}));assert.throws(()=>render(src,{...r,version:1}),/Invalid recipe/);
 const region={mask:'windows',light:20,heat:0},ask={...r,regions:[region]};
 assert.throws(()=>render(src,ask),/no mask named windows/);assert.throws(()=>render(src,{...r,regions:[{...region,mask:'constructor'}]},{}),/no mask/);
 assert.throws(()=>render(src,ask,{windows:new Uint8Array(2)}),/does not fit/);
 assert.throws(()=>render(src,ask,{windows:/** @type {any} */(new Float32Array(1))}),/does not fit/);
 assert.throws(()=>render(src,{...r,regions:Array(4).fill(region)},{windows:new Uint8Array(1)}),/Invalid recipe/);
});
const {neutral:_,...grades}=golden.grades;
// Every value from 0 to 255 in each mask, laid out differently.
const gradient=(n,step)=>Uint8Array.from({length:n},(_,i)=>i*step%256);
const three=[{mask:'a',light:60,heat:45},{mask:'b',light:-35,heat:-80},{mask:'c',light:20,heat:10}];
test('region light: one changed input pixel changes exactly that output pixel, and so does one changed mask value',()=>{
 const src=new Uint8ClampedArray(64*36*4).fill(255),n=src.length/4;
 for(let p=0;p<n;p++)src.set([40+p%90,50+p%70,60+p%50],p*4);
 const masks={a:gradient(n,1),b:gradient(n,7),c:gradient(n,31)};
 const changed=(x,y)=>[...Array(n).keys()].filter(p=>[0,1,2,3].some(k=>x[p*4+k]!==y[p*4+k]));
 for(const g of [neutral,...Object.values(grades).filter(g=>Math.abs(g.light)<100)]){
  const recipe={...toRecipe(g),regions:three},before=render(src,recipe,masks);
  for(const p of [0,63,64,1000,n-1]){
   const other=src.slice();other.set([170,20,150],p*4);
   assert.deepEqual(changed(before,render(other,recipe,masks)),[p]);
   const a=masks.a.slice();a[p]=(a[p]+128)%256;
   assert.deepEqual(changed(before,render(src,recipe,{...masks,a})),[p]);
  }
 }
});
test('region light: an empty mask or a region of zeros changes nothing, a full mask is the global light and heat',()=>{
 const src=sample('store'),n=src.length/4,edit={light:40,heat:-30},on=(mask,more=edit)=>[{mask,...more}];
 const masks={none:new Uint8Array(n),all:new Uint8Array(n).fill(255)};
 for(const g of Object.values(golden.grades)){
  const r=toRecipe(g),plain=render(src,r);
  assert.deepEqual(render(src,{...r,regions:on('none')},masks),plain);
  assert.deepEqual(render(src,{...r,regions:on('all',{light:0,heat:0})},masks),plain);
 }
 const full=render(src,{...toRecipe(neutral),regions:on('all')},masks),global=grade(src,{...neutral,...edit});
 assert.ok(full.every((x,i)=>Math.abs(x-global[i])<=1));
});
test('the masks of the library belong to their scene, are unchanged, and near is exactly the rest of far',()=>{
 const library=new URL('../library/',import.meta.url),read=path=>readFileSync(new URL(path,library));
 const items=JSON.parse(read('scenes/manifest.json').toString()).items;
 for(const id of ['store','coast'])assert.deepEqual(items.find(x=>x.id===id).masks.map(m=>m.name),['near','far','lights']);
 for(const scene of items){
  const {width,height}=decode(read('scenes/'+scene.file)),masks={};
  for(const {name,file,sha256} of scene.masks??[]){
   assert.equal(file,scene.id+'-'+name+'.png');assert.equal(sha(read('masks/'+file)),sha256,file+' has changed');
   const png=decode(read('masks/'+file));assert.deepEqual([png.width,png.height],[width,height],file);
   masks[name]=maskFrom(png.rgba);
   if(!['store','coast'].includes(scene.id))continue;
   const soft=masks[name].filter(x=>x>8&&x<247).length;
   assert.ok(masks[name].some(x=>x>150)&&masks[name].some(x=>x<50)&&soft>1000,file+' is empty, full or hard-edged');
  }
  if(masks.near)assert.ok(masks.near.every((x,i)=>x+masks.far[i]===255));
 }
});
