// Practice sessions of build 0.1: checks and storage.
import {axes,legal} from '../../public/core/recipe.mjs';
const number=(x,lo,hi)=>Number.isFinite(x)&&x>=lo&&x<=hi;
const label=x=>typeof x==='string' && x.length<=100;
export const isSessionId=x=>typeof x==='string' && /^[a-f0-9-]{36}$/.test(x);
export function validate(r){
  if(!r||!isSessionId(r.id)||!label(r.time)||!label(r.scene)||!label(r.condition)||!label(r.engine)||
    !['AB','BA'].includes(r.order)||!Array.isArray(r.arms)||r.arms.length!==2)return false;
  if(!r.arms.every(a=>a&&legal(a.g)&&label(a.track)&&label(a.goal)&&
    Number.isInteger(a.y)&&number(a.y,1,10)&&number(a.score,1,10)&&Array.isArray(a.x)&&
    a.x.length===7&&a.x[0]===1&&a.x.every(v=>number(v,-8,8))&&number(a.x[5],-1,1)))return false;
  const [a,b]=r.arms;
  if(!['Sound only','Light only','Palette only','Visual mix','Combined'].includes(r.condition))return false;
  const allowed={'Sound only':[], 'Light only':['light'], 'Palette only':['heat','color']}[r.condition]??axes;
  if(axes.some(k=>!allowed.includes(k)&&a.g[k]!==b.g[k]))return false;
  const audio=['Sound only','Combined'].includes(r.condition);
  if(audio===(a.track===b.track))return false;
  return r.condition!=='Sound only'||a.x.slice(0,5).every((v,i)=>v===b.x[i]);
}
export function createSessions(db){
 db.exec('CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, data TEXT NOT NULL)');
 const all=db.prepare('SELECT data FROM sessions ORDER BY rowid');
 const put=db.prepare('INSERT OR IGNORE INTO sessions VALUES (?,?)');
 const get=db.prepare('SELECT data FROM sessions WHERE id=?');
 const del=db.prepare('DELETE FROM sessions WHERE id=?');
 return {
  list:()=>all.all().map(r=>JSON.parse(r.data)),
  remove:id=>del.run(id).changes,
  /** @returns {'created'|'same'|'conflict'} */
  save(session){
   const data=JSON.stringify(session);
   if(put.run(session.id,data).changes)return 'created';
   return get.get(session.id).data===data?'same':'conflict';
  }
 };
}
