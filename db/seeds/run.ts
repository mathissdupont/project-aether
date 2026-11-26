import 'dotenv/config';
import { connectDatabase } from '@aether/db';
import { seedWorld } from './seed';
if (!process.env.DATABASE_URL_UNPOOLED) throw new Error('DATABASE_URL_UNPOOLED is required for seeding.');
const { db, pool } = connectDatabase(process.env.DATABASE_URL_UNPOOLED);
try { await seedWorld(db); console.log('Dünya hazır: 36 bölge, 4 köklü devlet, 4 şehir devleti, 50 NPC.'); } finally { await pool.end(); }
