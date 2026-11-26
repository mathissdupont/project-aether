import 'dotenv/config';
import { connectDatabase } from '@aether/db';
import { runWorldCycle } from '@aether/simulation';
const url=process.env.AETHER_DATABASE_URL??process.env.DATABASE_URL;
if(!url)throw new Error('Runtime database URL required');
const {db,pool}=connectDatabase(url);
try{console.log(JSON.stringify(await runWorldCycle(db)));}finally{await pool.end();}
