import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { connectDatabase } from '@aether/db';
const password = process.env.APP_DB_PASSWORD;
if (!password || !/^[a-f0-9]{48}$/.test(password)) throw new Error('APP_DB_PASSWORD must be a generated 48-character hex value. Run setup:local.');
const url = process.env.DATABASE_URL_UNPOOLED;
if (!url || !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) throw new Error('db:roles is local-only. Configure Neon roles manually as documented.');
const { pool } = connectDatabase(url);
try {
  const existing = await pool.query("SELECT 1 FROM pg_roles WHERE rolname = 'aether_app'");
  // Password is restricted to hex above, never accepts user-controlled SQL fragments.
  if (!existing.rowCount) await pool.query(`CREATE ROLE aether_app LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`);
  await pool.query('GRANT CONNECT ON DATABASE aether TO aether_app');
  await pool.query(readFileSync(new URL('./runtime-grants.sql', import.meta.url), 'utf8'));
  console.log('Yerel uygulama rolü hazır; olay ve yaşam döngüsü kayıtları yalnızca eklenebilir.');
} finally { await pool.end(); }
