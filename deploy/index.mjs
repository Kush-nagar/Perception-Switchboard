// What the host starts. PS_STORE_URL is the address of the database project, PS_STORE_KEY its PUBLIC key, never the secret one.
import {createPostgresStore} from '../server/study/postgres.mjs';
import {createSite} from './site.mjs';
export default createSite(createPostgresStore(process.env.PS_STORE_URL,{guest:true}));
