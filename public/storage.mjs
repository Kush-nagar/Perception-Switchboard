// Practice sessions: the local server, or browser storage in the portable file.
const offline=location.protocol==='file:', key='ps.v1';
export async function api(path,method='GET',body){
 const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const out=await r.json();if(!r.ok)throw Error(out.error);return out;
}
const keep=records=>localStorage.setItem(key,JSON.stringify(records));
/** @returns {Promise<{records:any[], model:string, label:string}>} */
export async function load(){
 if(offline)return {records:JSON.parse(localStorage.getItem(key)||'[]'),model:'',label:'Browser storage'};
 const {records,model}=await api('state');return {records,model,label:'Local SQLite'};
}
export async function save(session,records){
 if(offline)keep([...records,session]);else await api('sessions','POST',session);
}
/** @param {string} id @param {any[]} rest the sessions that stay */
export async function remove(id,rest){
 if(offline)keep(rest);else await api('sessions/'+id,'DELETE');
}
