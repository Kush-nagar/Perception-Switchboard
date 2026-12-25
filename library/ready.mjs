// May a scene or track be used in a frozen study? The study engine and tools/library.mjs both ask here.
/**
 * One entry of scenes/manifest.json or tracks/manifest.json.
 * `file` is relative to the manifest. cue, seconds and lufs belong to tracks.
 * @typedef {{id:string, file:string, sha256:string, source:string, license:string, approved_by:string|null,
 *  placeholder?:boolean, cue?:'calm'|'tense', seconds?:number, lufs?:number}} LibraryItem
 */
const text=v=>typeof v==='string'&&v.trim()!=='';
/** Fields an item lacks, in words. Approval is not one of them: an item may wait for it. @param {any} item @returns {string[]} */
export function gaps(item){
 const out=['id','file','source','license'].filter(k=>!text(item[k]));
 if(!/^[0-9a-f]{64}$/.test(item.sha256))out.push('sha256');
 if(/\.(mp3|wav)$/.test(item.file)||'cue' in item){
  if(!['calm','tense'].includes(item.cue))out.push('cue');
  out.push(...['seconds','lufs'].filter(k=>!Number.isFinite(item[k])));
 }
 return out;
}
/** Complete, approved by a person and not a placeholder. @param {LibraryItem|null|undefined} item */
export function isStudyReady(item){return !!item&&!item.placeholder&&text(item.approved_by)&&!gaps(item).length}
