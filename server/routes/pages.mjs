// The pages and their scripts: everything in public/.
import {folder} from '../static.mjs';
export default ()=>folder(new URL('../../public/',import.meta.url),'/');
