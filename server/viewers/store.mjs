// Finished answers and sent calls, in one SQLite file, so both survive a restart and two runs share one budget.
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
export const defaultPath=fileURLToPath(new URL('../../data/viewers.db',import.meta.url));
const dayIn=(zone,at)=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(at);

/** @typedef {{id:string, per_day:number, per_minute:number, day_zone:string}} Limits */
export function openStore(path=defaultPath){
 if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
 const db=new DatabaseSync(path);
 // clean_answers: rows of the older table "answers" could hold a key written with escapes, so they are never read.
 db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS clean_answers(key TEXT PRIMARY KEY, body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sent(viewer TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS pauses(viewer TEXT PRIMARY KEY, until INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS sent_by_day ON sent(viewer,day);`);
 const get=db.prepare('SELECT body FROM clean_answers WHERE key=?'),put=db.prepare('INSERT OR REPLACE INTO clean_answers VALUES(?,?)');
 const today=db.prepare('SELECT count(*) n FROM sent WHERE viewer=? AND day=?'),add=db.prepare('INSERT INTO sent VALUES(?,?,?)');
 // A row without a day counts for its minute only.
 const undated=db.prepare("UPDATE sent SET day='' WHERE rowid=(SELECT rowid FROM sent WHERE viewer=? AND at=? AND day<>'' LIMIT 1)");
 const paused=db.prepare('SELECT until FROM pauses WHERE viewer=? AND until>?'),setPause=db.prepare('INSERT INTO pauses VALUES(?,?) ON CONFLICT(viewer) DO UPDATE SET until=max(until,excluded.until)');
 const recent=db.prepare('SELECT at FROM sent WHERE viewer=? AND at>? ORDER BY at DESC LIMIT 1 OFFSET ?');
 const left=(/** @type {Limits} */v,now=Date.now())=>Math.max(0,v.per_day-Number(today.get(v.id,dayIn(v.day_zone,now)).n));
 return {
  get(key){const row=get.get(key);return row?JSON.parse(String(row.body)):null},
  put(key,body){put.run(key,JSON.stringify(body))},
  left,
  /** Remembers how long the provider told us to wait. Infinity: until its next day starts. A longer pause stays. @param {Limits} v @param {number} wait */
  pause(v,wait,now=Date.now()){
   let until=now+wait;
   if(wait===Infinity){const day=dayIn(v.day_zone,now);until=now;do until+=900000;while(dayIn(v.day_zone,until)===day)}
   setPause.run(v.id,Math.ceil(until));
  },
  /**
   * Books one call before it is sent. 0: go. A number: wait that many ms and ask again. null: the day is used up.
   * @param {Limits} v
   */
  book(v,now=Date.now()){
   db.exec('BEGIN IMMEDIATE');
   try{
    let wait=null;
    if(left(v,now)>0){
     const oldest=recent.get(v.id,now-60000,v.per_minute-1),told=paused.get(v.id,now);
     wait=Math.max(oldest?Math.max(1,Number(oldest.at)+60000-now):0,told?Number(told.until)-now:0);
     if(!wait)add.run(v.id,dayIn(v.day_zone,now),now);
    }
    db.exec('COMMIT');
    return wait;
   }catch(e){db.exec('ROLLBACK');throw e}
  },
  /** Gives a booked call back to its day. It still counts for its minute. @param {Limits} v @param {number} at the time it was booked with */
  refund(v,at){undated.run(v.id,at)},
  close(){db.close()}
 };
}
