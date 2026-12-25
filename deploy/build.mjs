// Packs the public site for the host into dist/.vercel/output (Vercel's Build Output format): node deploy/build.mjs
// It copies only what deploy/index.mjs really imports, the contracts and the participant pages. Nothing else can go online.
import {cpSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
const root=fileURLToPath(new URL('../',import.meta.url));
/** @param {string} [out] is emptied first @returns {string[]} the packed files */
export function pack(out=join(root,'dist','.vercel','output')){
 const {metafile}=buildSync({absWorkingDir:root,entryPoints:['deploy/index.mjs'],bundle:true,platform:'node',format:'esm',write:false,metafile:true,outdir:'x'});
 const schemas=['recipe','stimulus','viewer-result','study','response','attention'].map(name=>`contracts/${name}.schema.json`);
 const files=[...Object.keys(metafile.inputs),...schemas,'public/study'],site=join(out,'functions','index.func');
 rmSync(out,{recursive:true,force:true});
 for(const file of files){
  mkdirSync(dirname(join(site,file)),{recursive:true});
  cpSync(join(root,file),join(site,file),{recursive:true});
 }
 writeFileSync(join(site,'.vc-config.json'),JSON.stringify({runtime:'nodejs24.x',handler:'deploy/index.mjs',launcherType:'Nodejs',shouldAddHelpers:false,maxDuration:30}));
 writeFileSync(join(out,'config.json'),JSON.stringify({version:3,routes:[{src:'/.*',dest:'/index'}]}));
 return files;
}
if(import.meta.main)console.log(pack().join('\n')+'\n\nPacked into dist/.vercel/output. Nothing was sent anywhere.');
