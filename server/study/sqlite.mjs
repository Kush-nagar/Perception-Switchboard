// The SQLite study store. Task T05.
/** @param {import('node:sqlite').DatabaseSync} db @returns {import('./store.mjs').StudyStore} */
export function createSqliteStore(db){return {kind:'sqlite'}}
