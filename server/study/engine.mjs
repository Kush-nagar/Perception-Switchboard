// The study engine: lists, freeze, places, answers, export. Task T05.
import {isStudyReady} from '../../library/ready.mjs';
/** @param {import('./store.mjs').StudyStore} store */
export function createStudyEngine(store){return {store,isStudyReady}}
