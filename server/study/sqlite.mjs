// The SQLite study store. The server and tools/study.mjs open the same file, so every read-then-write is one transaction.
import {canonical} from '../../contracts/index.mjs';
const json=JSON.stringify,parse=JSON.parse;
/** @param {import('node:sqlite').DatabaseSync} db @returns {import('./store.mjs').StudyStore} */
export function createSqliteStore(db){
 db.exec(`PRAGMA busy_timeout=5000;
 PRAGMA secure_delete=ON;
 CREATE TABLE IF NOT EXISTS studies(id TEXT PRIMARY KEY,study TEXT,bundle TEXT,predictions TEXT);
 CREATE TABLE IF NOT EXISTS media(sha TEXT PRIMARY KEY,type TEXT,data BLOB);
 CREATE TABLE IF NOT EXISTS participants(code TEXT PRIMARY KEY,handle TEXT UNIQUE,study TEXT,list INTEGER,
  dropped INTEGER DEFAULT 0,answered INTEGER DEFAULT 0,seen INTEGER);
 CREATE TABLE IF NOT EXISTS answers(code TEXT,position INTEGER,data TEXT,PRIMARY KEY(code,position));
 CREATE TABLE IF NOT EXISTS attention(code TEXT PRIMARY KEY,data TEXT);
 CREATE TABLE IF NOT EXISTS recognized(code TEXT,position INTEGER,answer TEXT,PRIMARY KEY(code,position));
 CREATE TABLE IF NOT EXISTS failed(code TEXT,position INTEGER,PRIMARY KEY(code,position));`);
 const run=(sql,...args)=>db.prepare(sql).run(...args).changes;
 /** @returns {any} */
 const get=(sql,...args)=>db.prepare(sql).get(...args);
 /** @returns {any[]} */
 const all=(sql,...args)=>db.prepare(sql).all(...args);
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{
   const result=fn();
   db.exec('COMMIT');
   return result;
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function getStudy(id){
  const row=get('SELECT * FROM studies WHERE id=?',id);
  return row?{study:parse(row.study),...parse(row.bundle),predictions:parse(row.predictions)}:null;
 }
 function participant(key){
  const row='code' in key?get('SELECT * FROM participants WHERE code=?',key.code):get('SELECT * FROM participants WHERE handle=?',key.handle);
  if(!row)return null;
  const {code,handle,study,list,dropped,answered}=row;
  return {code,handle,study,list,dropped:!!dropped,answered,attention:!!get('SELECT 1 FROM attention WHERE code=?',code),
   recognized:get('SELECT count(*) AS n FROM recognized WHERE code=?',code).n};
 }
 function seen(code,now){
  run('UPDATE participants SET seen=max(seen,?) WHERE code=?',now,code);
 }
 /** Saves the next answer once. `same` compares it with what is already saved at that position. */
 function append(response,now,same){
  return transaction(()=>{
   const {participant:code,position}=response,p=participant({code});
   if(!p)return 'gone';
   const prior=get('SELECT data FROM answers WHERE code=? AND position=?',code,position);
   if(prior){
    const old=parse(prior.data);
    if(!same(old))return 'conflict';
    seen(code,now);
    return 'same';
   }
   if(p.dropped)return 'gone';
   const study=getStudy(p.study).study;
   if(study.status!=='frozen')return 'closed';
   if(position!==p.answered||position>=study.lists[p.list].length)return 'order';
   run('INSERT INTO answers VALUES (?,?,?)',code,position,json(response));
   run('UPDATE participants SET answered=answered+1 WHERE code=?',code);
   seen(code,now);
   return 'created';
  });
 }
 return {
  kind:'sqlite',getStudy,participant,seen,
  createStudy({study,stimuli,conditions,places,media,design,pairs,simulated,credits}){
   return transaction(()=>{
    if(!run('INSERT OR IGNORE INTO studies VALUES (?,?,?,?)',study.id,json(study),json({stimuli,conditions,places,design,pairs,simulated,credits}),'[]'))return false;
    for(const m of media)run('INSERT OR IGNORE INTO media VALUES (?,?,?)',m.sha,m.type,m.data);
    return true;
   });
  },
  listStudies:()=>all('SELECT study FROM studies ORDER BY rowid').map(r=>parse(r.study)),
  getMedia:sha=>get('SELECT type,data FROM media WHERE sha=?',sha)??null,
  setPredictions(id,list,before){
   return !!run("UPDATE studies SET predictions=? WHERE id=? AND predictions=? AND json_extract(study,'$.status')='draft'",json(list),id,json(before));
  },
  freeze({id,frozen_at,predictions_sha},predictions,before,credits=[]){
   return transaction(()=>{
    const entry=getStudy(id);
    if(entry?.study.status!=='draft'||json(entry.predictions)!==json(before))return false;
    const {study,predictions:_,...bundle}=entry;
    run('UPDATE studies SET study=?,bundle=?,predictions=? WHERE id=?',json({...study,status:'frozen',frozen_at,predictions_sha}),json({...bundle,credits}),json(predictions),id);
    return true;
   });
  },
  close(id){
   return !!run("UPDATE studies SET study=json_set(study,'$.status','closed') WHERE id=? AND json_extract(study,'$.status')='frozen'",id);
  },
  claim(id,{code,handle,now,stale}){
   return transaction(()=>{
    const entry=getStudy(id);
    if(entry?.study.status!=='frozen')return 'closed';
    const counts=entry.study.lists.map(()=>0);
    for(const p of all('SELECT * FROM participants WHERE study=? AND dropped=0',id)){
     if(p.seen<stale&&p.answered<entry.study.lists[p.list].length)
      run('UPDATE participants SET dropped=1 WHERE code=?',p.code);
     else counts[p.list]++;
    }
    const min=Math.min(...counts),list=counts.indexOf(min);
    if(min>=entry.places)return 'full';
    run('INSERT INTO participants(code,handle,study,list,seen) VALUES (?,?,?,?,?)',code,handle,id,list,now);
    return {list};
   });
  },
  saveAnswer:(response,now)=>append(response,now,old=>old.audio_ok===response.audio_ok&&canonical(old.answers)===canonical(response.answers)),
  // The answers to pairs lie in the same table. A study has only one of the two kinds.
  saveChoice:(record,now)=>append(record,now,old=>old.choice===record.choice),
  saveFailed({participant:code,position},now){
   return transaction(()=>{
    const p=participant({code});
    if(!p)return 'gone';
    if(get('SELECT 1 FROM failed WHERE code=? AND position=?',code,position)){
     seen(code,now);
     return 'same';
    }
    if(p.dropped)return 'gone';
    const study=getStudy(p.study).study;
    if(study.status!=='frozen')return 'closed';
    if(position!==p.answered||position>=study.lists[p.list].length)return 'order';
    run('INSERT INTO failed VALUES (?,?)',code,position);
    seen(code,now);
    return 'created';
   });
  },
  saveAttention(record,now){
   return transaction(()=>{
    const code=record.participant,p=participant({code});
    if(!p)return 'gone';
    const prior=get('SELECT data FROM attention WHERE code=?',code);
    if(prior){
     if(canonical(parse(prior.data))!==canonical(record))return 'conflict';
     seen(code,now);
     return 'same';
    }
    if(p.dropped)return 'gone';
    if(getStudy(p.study).study.status!=='frozen')return 'closed';
    if(record.position!==p.answered)return 'order';
    run('INSERT INTO attention VALUES (?,?)',code,json(record));
    seen(code,now);
    return 'created';
   });
  },
  saveRecognized({participant:code,position,recognized},now){
   return transaction(()=>{
    const p=participant({code});
    if(!p)return 'gone';
    const prior=get('SELECT answer FROM recognized WHERE code=? AND position=?',code,position);
    if(prior){
     if(prior.answer!==recognized)return 'conflict';
     seen(code,now);
     return 'same';
    }
    if(p.dropped)return 'gone';
    const study=getStudy(p.study).study,total=study.lists[p.list].length;
    if(study.status!=='frozen')return 'closed';
    if(p.answered<total||position!==p.recognized||position>=total)return 'order';
    run('INSERT INTO recognized VALUES (?,?,?)',code,position,recognized);
    seen(code,now);
    return 'created';
   });
  },
  credits(code){
   const p=participant({code});
   if(!p)return null;
   const {study,credits=[]}=getStudy(p.study),total=study.lists[p.list].length;
   return p.answered<total||!('pairs' in study)&&p.recognized<total?null:credits;
  },
  withdraw(code){
   const removed=transaction(()=>{
    run('DELETE FROM answers WHERE code=?',code);
    run('DELETE FROM attention WHERE code=?',code);
    run('DELETE FROM recognized WHERE code=?',code);
    run('DELETE FROM failed WHERE code=?',code);
    return !!run('DELETE FROM participants WHERE code=?',code);
   });
   // The write-ahead log would keep the old pages for a while.
   if(removed)get('PRAGMA wal_checkpoint(TRUNCATE)');
   return removed;
  },
  results(id){
   return transaction(()=>({
    participants:all('SELECT code,list,dropped,answered FROM participants WHERE study=? ORDER BY rowid',id).map(p=>({...p,dropped:!!p.dropped})),
    responses:all('SELECT data,answer FROM answers JOIN participants USING(code) LEFT JOIN recognized USING(code,position) WHERE study=? ORDER BY answers.rowid',id)
     .map(r=>r.answer?{...parse(r.data),recognized:r.answer}:parse(r.data)),
    attention:all('SELECT data FROM attention JOIN participants USING(code) WHERE study=? ORDER BY attention.rowid',id).map(r=>parse(r.data)),
    failed:all('SELECT code AS participant,position FROM failed JOIN participants USING(code) WHERE study=? ORDER BY participants.rowid,position',id).map(r=>({...r}))
   }));
  }
 };
}
