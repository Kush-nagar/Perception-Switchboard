// May a scene or track be used in a frozen study? Task T03 completes this; the study engine (T05) calls it.
/**
 * One entry of scenes/manifest.json or tracks/manifest.json. T03 and T05 both build on these names.
 * `file` is relative to the manifest. cue, seconds and lufs belong to tracks.
 * @typedef {{id:string, file:string, sha256:string, source:string, license:string, approved_by:string|null,
 *  placeholder?:boolean, cue?:'calm'|'tense', seconds?:number, lufs?:number}} LibraryItem
 */
/** Stub: only reads the `placeholder` flag. @param {LibraryItem|null|undefined} item */
export function isStudyReady(item){return !!item&&!item.placeholder}
