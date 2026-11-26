import 'dotenv/config';
import { connectDatabase } from '@aether/db';
import { reconcileEconomy } from '../packages/domain/src/reconcile';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
const { db, pool } = connectDatabase(process.env.DATABASE_URL);
try { const report = await reconcileEconomy(db); console.log(JSON.stringify(report)); if (Object.values(report).some(n => n !== 0)) process.exitCode = 1; } finally { await pool.end(); }
