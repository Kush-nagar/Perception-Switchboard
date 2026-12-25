// Where a study is stored. The engine only knows this interface. Task T05 defines its methods and a shared test suite.
import {DatabaseSync} from 'node:sqlite';
import {createSqliteStore} from './sqlite.mjs';
import {createPostgresStore} from './postgres.mjs';
/** @typedef {{kind:'sqlite'|'postgres'}} StudyStore */
/** @param {DatabaseSync|string} target an open SQLite database, or a Postgres address @returns {StudyStore} */
export const openStudyStore=target=>target instanceof DatabaseSync?createSqliteStore(target):createPostgresStore(target);
