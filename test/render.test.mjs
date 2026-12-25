import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {grade,render} from '../public/core/render.mjs';
import {neutral,toRecipe} from '../public/core/recipe.mjs';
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
 assert.throws(()=>render(src,{...r,regions:[{mask:'windows',light:20,heat:0}]}),/T09/);
});
