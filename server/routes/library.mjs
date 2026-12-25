// Scenes, tracks, masks and manifests for the operator. The addresses contain names, so a participant must never get
// one: the participant routes hand out media under opaque ids, and a public server must leave this group out.
import {folder} from '../static.mjs';
export default ()=>folder(new URL('../../library/',import.meta.url),'/library/',['json','webp','png','jpg','wav','mp3']);
