// A real Postgres in a temporary folder, with a small stand-in for the web interface of the host (PostgREST).
// The stand-in does what matters here: it logs in as `authenticator`, takes the role of the key, and calls one function in one transaction.
import http from 'node:http';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
// @ts-ignore pg comes with embedded-postgres and has no types here
import pg from 'pg';

export const keys={anon:'sb_publishable_test',service_role:'sb_secret_test'};
export const schema=()=>readFileSync(new URL('../deploy/schema.sql',import.meta.url),'utf8');
async function freePort(){
 const server=createServer().listen(0,'127.0.0.1');
 await once(server,'listening');
 const {port}=/** @type {any} */(server.address());
 server.close();
 await once(server,'close');
 return port;
}
export async function openPostgres(){
 const dir=mkdtempSync(join(tmpdir(),'ps-pg-')),port=await freePort(),lines=[];
 const note=line=>lines.push(String(line));
 const server=new EmbeddedPostgres({databaseDir:join(dir,'db'),port,user:'postgres',password:'test',persistent:true,initdbFlags:['--encoding=UTF8','--no-sync'],
  postgresFlags:['-c','fsync=off','-c','listen_addresses=127.0.0.1'],onLog:note,onError:note});
 const stop=async()=>{
  await server.stop();
  rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});
 };
 const at=user=>({host:'127.0.0.1',port,user,password:'test',database:'postgres'});
 const owner=new pg.Client(at('postgres'));
 owner.on('error',()=>{});
 try{
  await server.initialise();
  await server.start();
  await owner.connect();
  // The roles of Supabase, and its habit of opening everything new in `public` to them.
  await owner.query(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
   create role authenticator login noinherit password 'test'; grant anon,authenticated,service_role to authenticator;
   grant usage on schema public to anon,authenticated,service_role;
   alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
   alter default privileges in schema public grant all on tables to anon,authenticated,service_role;`);
  await owner.query(schema());
 }catch(e){
  // A server left running would keep the test run from ending.
  await owner.end().catch(()=>{});
  await stop();
  throw Error('Postgres did not start: '+(e?.message??'')+'\n'+lines.join(''));
 }
 const pool=new pg.Pool({...at('authenticator'),max:10});
 pool.on('error',()=>{});
 /** @param {string} role @param {(client:any)=>Promise<any>} run */
 async function as(role,run){
  const client=await pool.connect();
  try{
   await client.query('begin');
   await client.query("select set_config('role',$1,true)",[role]);
   const result=await run(client);
   await client.query('commit');
   return result;
  }catch(e){await client.query('rollback');throw e}
  finally{client.release()}
 }
 const web=http.createServer(async(req,res)=>{
  const chunks=[];
  for await(const chunk of req)chunks.push(chunk);
  const reply=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(body===undefined?'':JSON.stringify(body))};
  const role=Object.keys(keys).find(r=>keys[r]===req.headers.apikey),name=req.url.match(/^\/rest\/v1\/rpc\/(ps_\w+)$/)?.[1];
  if(!role||!name||req.headers.authorization)return reply(role?404:401,{message:'Refused by the stand-in'});
  try{
   const args=Object.entries(JSON.parse(Buffer.concat(chunks).toString()));
   const values=args.map(([,v])=>v!==null&&typeof v==='object'?JSON.stringify(v):v);
   const rows=await as(role,client=>client.query(`select to_jsonb(public.${name}(${args.map(([k],i)=>`${k.replace(/\W/g,'')}=>$${i+1}`).join(',')})) as r`,values));
   reply(200,rows.rows[0].r);
  }catch(e){reply(e.code==='42501'?401:400,{code:e.code,message:e.message})}
 });
 web.listen(0,'127.0.0.1');
 await once(web,'listening');
 return {owner,as,url:'http://127.0.0.1:'+/** @type {any} */(web.address()).port,
  /** Back to an empty project. */
  async reset(){await owner.query('drop schema study cascade');await owner.query(schema())},
  async close(){
   web.closeAllConnections();
   await new Promise(done=>web.close(done));
   await pool.end();
   await owner.end();
   await stop();
  }};
}
