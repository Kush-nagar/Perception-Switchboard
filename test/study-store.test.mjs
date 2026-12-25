import {DatabaseSync} from 'node:sqlite';
import {openStudyStore} from '../server/study/store.mjs';
import {storeSuite} from './study-store-suite.mjs';
storeSuite('SQLite',t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 return openStudyStore(db);
});
