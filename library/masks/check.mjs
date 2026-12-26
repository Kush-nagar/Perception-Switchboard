// Writes before and after pictures of every scene with masks, for a check by eye: no halos, no visible mask edges.
// node library/masks/check.mjs, then open data/region-light/index.html
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {maskFrom,render} from '../../public/core/render.mjs';
import {neutral,toRecipe} from '../../public/core/recipe.mjs';
import {decode,encode} from '../../server/study/png.mjs';
const library=new URL('../',import.meta.url),out=new URL('../../data/region-light/',import.meta.url);
const region=(mask,light,heat)=>({mask,light,heat});
/** @type {[string,any[],any?][]} */
const edits=[
 ['Far street or sky: brighter and warmer',[region('far',40,50)]],
 ['Far street or sky: darker and colder',[region('far',-60,-50)]],
 ['Near: darker and colder',[region('near',-50,-40)]],
 ['Light sources: brighter and warmer',[region('lights',35,60)]],
 ['Light sources: dimmed',[region('lights',-70,-40)]],
 ['Cold grade, then warm light sources and a dark distance',[region('lights',60,90),region('far',-40,-20)],{light:-42,heat:-64,color:-38,contrast:32}],
 ['Stress test: far at both limits',[region('far',100,100)]],
 ['Stress test: near at its lower limits',[region('near',-100,-100)]]
];
mkdirSync(out,{recursive:true});
const save=(name,image)=>{writeFileSync(new URL(name,out),encode(image));return name};
let body='';
for(const scene of JSON.parse(readFileSync(new URL('scenes/manifest.json',library),'utf8')).items){
 if(!scene.masks?.length)continue;
 const source=decode(readFileSync(new URL('scenes/'+scene.file,library))),masks={};
 const before=save(scene.id+'.png',source);
 body+=`<h2>${scene.id}</h2><div class="masks">`;
 for(const {name,file} of scene.masks){
  const mask=decode(readFileSync(new URL('masks/'+file,library)));
  masks[name]=maskFrom(mask.rgba);
  body+=`<figure><img src="${save(file,mask)}" alt=""><figcaption>Mask: ${name}</figcaption></figure>`;
 }
 body+='</div>';
 edits.forEach(([title,regions,global=neutral],i)=>{
  const after=save(`${scene.id}-edit-${i+1}.png`,{...source,rgba:render(source.rgba,{...toRecipe(global),regions},masks)});
  body+=`<h3>${title}</h3><p>${JSON.stringify({global,regions})}</p><div class="pair"><figure><img src="${before}" alt=""><figcaption>Before</figcaption></figure><figure><img src="${after}" alt=""><figcaption>After</figcaption></figure></div>`;
 });
}
writeFileSync(new URL('index.html',out),`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Region light check</title>
<style>body{margin:24px;background:#1b1b1b;color:#ddd;font:15px/1.5 system-ui}figure{margin:0}img{width:100%;display:block}.pair,.masks{display:grid;gap:12px;grid-template-columns:1fr 1fr}.masks{grid-template-columns:repeat(3,1fr)}p{color:#999;font:12px monospace;overflow-wrap:anywhere}h2{margin-top:48px}</style>
<h1>Region light: before and after</h1>${body}</html>`);
console.log('Open '+fileURLToPath(new URL('index.html',out)));
