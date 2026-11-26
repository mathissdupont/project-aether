import { serve } from '@hono/node-server';
import { config as loadEnv } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { getConnInfo } from '@hono/node-server/conninfo';
import { Hono } from 'hono';
import { sql } from 'drizzle-orm';
import { connectDatabase } from '@aether/db';
import { runWorldCycle } from '@aether/simulation';
import { readConfig } from './config';
import { createApp, type ApiEnv } from './app';
loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });
const config = readConfig();
const { db, pool } = connectDatabase(config.DATABASE_URL);
const app = new Hono<ApiEnv>();
app.use('*', async (c, next) => { c.set('clientAddress', getConnInfo(c).remote.address ?? 'unknown'); await next(); });
app.route('/', createApp(db, config));
const server = serve({ fetch: app.fetch, port: config.API_PORT, hostname: config.API_HOST }, info => console.log(`Aether API: http://${config.API_HOST}:${info.port}`));
let cycleRunning=false;
const checkpoint = async () => {
  if(cycleRunning)return;
  cycleRunning=true;
  try {
    await runWorldCycle(db);
    await db.execute(sql`DELETE FROM auth_rate_limits WHERE window_start < now() - interval '1 day'`);
    await db.execute(sql`DELETE FROM sessions WHERE expires_at < now()`);
  } catch { console.error('World checkpoint failed; will retry next interval.'); }
  finally{cycleRunning=false;}
};
void checkpoint();
const interval = setInterval(() => void checkpoint(), 60000);
interval.unref();
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { clearInterval(interval); server.close(() => void pool.end()); });
