import 'dotenv/config';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { connectDatabase } from '@aether/db';
if (!process.env.DATABASE_URL_UNPOOLED) throw new Error('DATABASE_URL_UNPOOLED is required for migrations.');
const { db, pool } = connectDatabase(process.env.DATABASE_URL_UNPOOLED);
try { await migrate(db, { migrationsFolder: './db/migrations' }); console.log('Migration tamamlandı.'); } finally { await pool.end(); }
