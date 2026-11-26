import { attachDatabasePool } from '@neon/functions';
import { connectDatabase } from '@aether/db';
import { createApp } from '../../services/api/src/app';
import { readConfig } from '../../services/api/src/config';
const config = readConfig();
if (config.AUTH_MODE !== 'neon') throw new Error('Neon entrypoint requires AUTH_MODE=neon');
const { db, pool } = connectDatabase(config.DATABASE_URL);
attachDatabasePool(pool);
export default createApp(db, config, { trustNeonEdge: true });
