// Where a study is stored. The engine only knows this interface. test/study-store-suite.mjs checks any version of it.
import {DatabaseSync} from 'node:sqlite';
import {createSqliteStore} from './sqlite.mjs';
import {createPostgresStore} from './postgres.mjs';

/**
 * @template T
 * @typedef {T|Promise<T>} Awaitable
 */
/** @typedef {{study:any,stimuli:any[],conditions:Record<string,any>,places:number,predictions:any[],design?:string,pairs?:any[],simulated?:boolean,credits?:any[]}} Stored pairs: only in a study of pairs. Its `stimuli` are their sources and edits. design: A or B, see pairs.mjs. simulated: its edits are made up. credits: since the freeze, what the last page shows */
/** @typedef {{code:string,handle:string,study:string,list:number,dropped:boolean,answered:number,attention:boolean,recognized:number}} Participant attention: the check has a result. recognized: how many scenes have an answer to the recognition question */
/**
 * @typedef {object} StudyStore
 * @property {'sqlite'|'postgres'} kind
 * @property {(bundle:Omit<Stored,'predictions'>&{media:any[]})=>Awaitable<boolean>} createStudy Insert once, false on duplicate.
 * @property {(id:string)=>Awaitable<Stored|null>} getStudy Read without media.
 * @property {()=>Awaitable<any[]>} listStudies Study headers only.
 * @property {(sha:string)=>Awaitable<{type:string,data:Uint8Array}|null>} getMedia Read by hash.
 * @property {(id:string,list:any[],before:any[])=>Awaitable<boolean>} setPredictions Replace a draft's predictions, only if they still are `before`.
 * @property {(study:any,predictions:any[],before:any[],credits?:any[])=>Awaitable<boolean>} freeze Seal a draft with the checked predictions and the credits, only if the stored ones still are `before`.
 * @property {(id:string)=>Awaitable<boolean>} close Close a frozen study.
 * @property {(id:string,claim:{code:string,handle:string,now:number,stale:number})=>Awaitable<{list:number}|'full'|'closed'>} claim Expire unfinished places and assign the emptiest list.
 * @property {(key:{code:string}|{handle:string})=>Awaitable<Participant|null>} participant Look up either identifier.
 * @property {(code:string,now:number)=>Awaitable<void>} seen Refresh activity.
 * @property {(response:any,now:number)=>Awaitable<'created'|'same'|'conflict'|'order'|'closed'|'gone'>} saveAnswer Append once in order.
 * @property {(record:any,now:number)=>Awaitable<'created'|'same'|'conflict'|'order'|'closed'|'gone'>} saveAttention Save the attention check once, when exactly `position` scenes are answered.
 * @property {(record:{participant:string,position:number,recognized:string},now:number)=>Awaitable<'created'|'same'|'conflict'|'order'|'closed'|'gone'>} saveRecognized Save once, in order, and only when every scene of the list is rated. Never touches a rating.
 * @property {(record:any,now:number)=>Awaitable<'created'|'same'|'conflict'|'order'|'closed'|'gone'>} saveChoice The same as saveAnswer for a study of pairs.
 * @property {(record:{participant:string,position:number},now:number)=>Awaitable<'created'|'same'|'order'|'closed'|'gone'>} saveFailed Note once that the pair which is due could not be shown.
 * @property {(code:string)=>Awaitable<any[]|null>} credits The credits of this person's study, null until every scene is rated and has an answer to the recognition question, or every pair is answered.
 * @property {(code:string)=>Awaitable<boolean>} withdraw Erase a participant, their answers, their attention check, their failed pictures and their recognition answers at any stage.
 * @property {(id:string)=>Awaitable<{participants:Omit<Participant,'study'|'handle'|'attention'|'recognized'>[],responses:any[],attention:any[],failed:{participant:string,position:number}[]}>} results Read a study's ratings or choices (both are `responses`) and progress. A response has `recognized` only if that was answered.
 */
/** @param {DatabaseSync|string} target an open SQLite database, or a Postgres address @returns {StudyStore} */
export const openStudyStore=target=>target instanceof DatabaseSync?createSqliteStore(target):createPostgresStore(target);
