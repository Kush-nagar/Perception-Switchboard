import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {createApp} from '../server.mjs';
test('static folders serve listed files only, and unbuilt route groups answer 404',async t=>{
 const app=createApp(':memory:','');app.listen(0,'127.0.0.1');await once(app,'listening');
 t.after(()=>app[Symbol.asyncDispose]());
 const port=app.address().port;
 // Raw requests: fetch would tidy up the ../ before sending.
 const ask=(path,options={},body='')=>new Promise((ok,no)=>http.request({port,host:'127.0.0.1',path,...options},r=>{
  let text='';r.on('data',d=>text+=d);r.on('end',()=>ok({status:r.statusCode,type:r.headers['content-type'],text}));
 }).on('error',no).end(body));
 assert.equal((await ask('/study/')).type,'text/html');
 assert.equal((await ask('/library/scenes/manifest.json')).status,200);
 for(const path of ['/library/ready.mjs','/library/masks/README.md','/../server.mjs','/library/../package.json','/%2e%2e/server.mjs','/contracts/index.mjs','/engine.mjs','/api/study','/constructor'])
  assert.equal((await ask(path)).status,404,path);
 const json={'Content-Type':'application/json'};
 assert.equal((await ask('/api/sessions',{method:'POST'},'{}')).status,415);
 assert.equal((await ask('/api/sessions',{method:'POST',headers:json},'{')).status,400);
 assert.equal((await ask('/api/nothing',{method:'POST',headers:json},'{}')).status,404);
});
