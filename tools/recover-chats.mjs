// Offline, text-only export reader. Writes whole matching active branches to a NEW private file.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export function activeBranch(conversation){
 const graph=conversation.mapping||{},visited=new Set(),out=[];
 let key=conversation.current_node;
 while(key && Object.hasOwn(graph,key)&&!visited.has(key)){
  visited.add(key);
  const {message:m,parent}=graph[key];key=parent;
  if(!m||!['user','assistant'].includes(m.author?.role)||m.metadata?.is_visually_hidden_from_conversation||m.channel&&m.channel!=='final')continue;
  const c=m.content||{};
  if(!['text','multimodal_text'].includes(c.content_type))continue;
  const body=(c.parts||[]).filter(x=>typeof x==='string').join('\n');
  if(body.trim())out.push({role:m.author.role,text:body,time:m.create_time});
 }
 return out.reverse();
}
export function extract(data,query='perception switchboard'){
 if(!Array.isArray(data))throw Error('Expected an array from a conversations JSON export.');
 const norm=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
 if(!norm(query))throw Error('Supply a nonempty phrase.');
 return data.flatMap(c=>{
  const turns=activeBranch(c);
  if(!turns.length||![c.title||'',...turns.map(m=>m.text)].some(s=>norm(s).includes(norm(query))))return [];
  return [{title:c.title||'Untitled',turns}];
 });
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 const [, ,file,query,target='private/transcript.md']=process.argv;
 if(!file)throw Error('Pass a local conversations.json path and optional literal phrase and output path.');
 const matches=extract(JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')),query);
 if(matches.length){
  const docs=matches.map(c=>'## '+c.title+'\n\n'+c.turns.map(m=>'### '+m.role+(m.time?' · '+new Date(m.time*1000).toISOString():'')+'\n\n'+m.text).join('\n\n'));
  writeFileSync(target,'# Private conversation export\n\nVisible text on matching active branches only. May include unrelated personal material.\n\n'+docs.join('\n\n---\n\n'),{flag:'wx',mode:0o600});
 }
 console.log(matches.length+' matching threads. '+(matches.length?'Review privately before sharing.':'No file written.'));
}
