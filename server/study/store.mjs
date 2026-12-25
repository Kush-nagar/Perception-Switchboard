// Where a study is stored. The engine only knows this interface. test/study-store-suite.mjs checks any version of it.
import {DatabaseSync} from 'node:sqlite';
import {createSqliteStore} from './sqlite.mjs';
import {createPostgresStore} from './postgres.mjs';

/**
 * @template T
 * @typedef {T|Promise<T>} Awaitable
 */
/** @typedef {{study:any,stimuli:any[],conditions:Record<string,any>,places:number,predictions:any[]}} Stored */
/** @typedef {{code:string,handle:string,study:string,list:number,dropped:boolean,answered:number,attention:boolean}} Participant attention: the check has a result */
/**
 * @typedef {object} StudyStore
 * @property {'sqlite'|'postgres'} kind
 * @property {(bundle:Omit<Stored,'predictions'>&{media:any[]})=>Awaitable<boolean>} createStudy Insert once, false on duplicate.
 * @property {(id:string)=>Awaitable<Stored|null>} getStudy Read without media.
 * @property {()=>Awaitable<any[]>} listStudies Study headers only.
 * @property {(sha:string)=>Awaitable<{type:string,data:Uint8Array}|null>} getMedia Read by hash.
 * @property {(id:string,list:any[],before:any[])=>Awaitable<boolean>} setPredictions Replace a draft's predictions, only if they still are `before`.
 * @property {(study:any,predictions:any[],before:any[])=>Awaitable<boolean>} freeze Seal a draft with the checked predictions, only if the stored ones still are `before`.
 * @property {(id:string)=>Awaitable<boolean>} close Close a frozen study.
 * @property {(id:string,claim:{code:string,handle:string,now:number,stale:number})=>Awaitable<{list:number}|'full'|'closed'>} claim Expire unfinished places and assign the emptiest list.
 * @property {(key:{code:string}|{handle:string})=>Awaitable<Participant|null>} participant Look up either identifier.
 * @property {(code:string,now:number)=>Awaitable<void>} seen Refresh activity.
 * @property {(response:any,now:number)=>Awaitable<'created'|'same'|'conflict'|'order'|'closed'|'gone'>} saveAnswer Append once in order.
 * @property {(record:any,now:number)=>Awaitable<'created'|'same'|'conflict'|'order'|'closed'|'gone'>} saveAttention Save the attention check once, when exactly `position` scenes are answered.
 * @property {(code:string)=>Awaitable<boolean>} withdraw Erase a participant, their answers and their attention check at any stage.
 * @property {(id:string)=>Awaitable<{participants:Omit<Participant,'study'|'handle'|'attention'>[],responses:any[],attention:any[]}>} results Read a study's ratings and progress.
 */
/** @param {DatabaseSync|string} target an open SQLite database, or a Postgres address @returns {StudyStore} */
export const openStudyStore=target=>target instanceof DatabaseSync?createSqliteStore(target):createPostgresStore(target);
