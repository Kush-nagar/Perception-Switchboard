// Practice sessions: the local server, or browser storage in the portable file.
export const offline=location.protocol==='file:';
const key='ps.v1';
/** A failed answer of a viewer says how many calls it spent: the error carries them on. */
export async function api(path,method='GET',body,signal){
 const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
 const out=await r.json();if(!r.ok)throw Object.assign(Error(out.error),{calls:out.calls});return out;
}
const keep=records=>localStorage.setItem(key,JSON.stringify(records));
/** @returns {Promise<{records:any[], label:string}>} */
export async function load(){
 if(offline)return {records:JSON.parse(localStorage.getItem(key)||'[]'),label:'Browser storage'};
 const {records}=await api('state');return {records,label:'Local SQLite'};
}
export async function save(session,records){
 if(offline)keep([...records,session]);else await api('sessions','POST',session);
}
/** @param {string} id @param {any[]} rest the sessions that stay */
export async function remove(id,rest){
 if(offline)keep(rest);else await api('sessions/'+id,'DELETE');
}
