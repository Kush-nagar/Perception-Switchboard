// May a scene or track be used in a frozen study? The study engine and tools/library.mjs both ask here.
/**
 * One entry of scenes/manifest.json or tracks/manifest.json.
 * `file` is relative to the manifest. cue, seconds and lufs belong to tracks.
 * @typedef {{id:string, file:string, sha256:string, source:string, license:string, approved_by:string|null,
 *  placeholder?:boolean, cue?:'calm'|'tense', seconds?:number, lufs?:number}} LibraryItem
 */
/** What every scene and track is made to match. */
export const target={width:1280,height:720,seconds:15,lufs:-23};
const text=v=>typeof v==='string'&&v.trim()!=='';
/** Fields that are missing or invalid. `approved_by` may be null: the item then waits for approval. @param {any} item @returns {string[]} */
export function gaps(item){
 const out=['id','file','source','license'].filter(k=>!text(item[k]));
 if(!/^[0-9a-f]{64}$/.test(item.sha256))out.push('sha256');
 if(item.approved_by!==null&&!text(item.approved_by))out.push('approved_by');
 if(/\.(mp3|wav)$/.test(item.file)||'cue' in item){
  if(!['calm','tense'].includes(item.cue))out.push('cue');
  if(!(Math.abs(item.seconds-target.seconds)<=.1))out.push('seconds');
  if(!(Math.abs(item.lufs-target.lufs)<=1))out.push('lufs');
 }
 return out;
}
/** Complete, approved by a person and not a placeholder. @param {LibraryItem|null|undefined} item */
export function isStudyReady(item){return !!item&&!item.placeholder&&text(item.approved_by)&&!gaps(item).length}

/** @typedef {{title:string,author:string,link:string|null,license:string,terms:string|null}} Credit link: where the original is. terms: the text of the license */
/** What a credit is read from. Everything after the address is a note for us, like "(cropped)", and is left out. */
export const creditForm='The source must read: "Title" by Author, https://address. The license must read: Name, https://address. '+
 'Only the public domain needs no license address, and only material "Made for this project" needs no address at all.';
/** Whom to credit for an item, from its source and license. Null if that can't be told. @param {any} item @returns {Credit|null} */
export function credit(item){
 const from=text(item?.source)&&item.source.trim().match(/^"(.+)" by (.+?)(?:, (https:\/\/\S+))?(?: \([^()]*\))?$/);
 const under=text(item?.license)&&item.license.trim().match(/^([^,]+?)(?:, (https?:\/\/\S+))?$/);
 if(!from||!under)return null;
 const [,name,author,link=null]=from,[,license,terms=null]=under,own=/^made for this project$/i.test(license);
 // An address that is left in a name was not written in the form above.
 if(/https?:/.test(name+author+license)||!own&&!(link&&(terms||/^public domain$/i.test(license))))return null;
 return {title:name.replace(/\.(jpe?g|png|webp|tiff?|og[ga]|mp3|wav|flac)$/i,''),author,link,license,terms};
}
