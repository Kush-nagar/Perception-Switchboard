import test from 'node:test';
import assert from 'node:assert/strict';
import {extract} from '../tools/recover-chats.mjs';
test('transcript utility preserves active visible conversation and ignores other threads and branches',()=>{
 const node=(role,body,parent=null)=>({parent,message:{author:{role},content:{content_type:'text',parts:[body]}}});
 const item={title:'Brainstorming',current_node:'d',mapping:{a:node('system','internal'),b:node('user','Perception  Switchboard','a'),c:node('assistant','abandoned','b'),d:node('assistant','visible','b')}};
 const out=extract([item,{...item,current_node:'a'}]);
 assert.equal(out.length,1);assert.deepEqual(out[0].turns.map(m=>m.text),['Perception  Switchboard','visible']);
});
