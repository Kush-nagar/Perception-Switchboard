// The Guard: code without a model. It never learns the goal. Reasons in words and detail checks: task T10.
import {inspect} from './features.mjs';
/** Highest clipped share, in percent, that an edit of this source may reach. */
export const clipLimit=src=>inspect(src).clip*100+6;
