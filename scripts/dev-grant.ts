import 'dotenv/config';
import { parseArgs } from 'node:util';
import { connectDatabase } from '@aether/db';
import { grantDevelopmentResources } from '../packages/domain/src/economy';
const { values } = parseArgs({ options: { character: { type: 'string' }, money: { type: 'string' }, grain: { type: 'string' } } });
const url = process.env.DATABASE_URL_UNPOOLED;
if (process.env.NODE_ENV === 'production' || process.env.AUTH_MODE !== 'local' || !url || !['localhost','127.0.0.1'].includes(new URL(url).hostname)) throw new Error('Geliştirme tahsisi yalnız yerel geliştirme veritabanında çalışır.');
if (!values.character || !values.money || !values.grain) throw new Error('Kullanım: npm run dev:grant -- --character=<uuid> --money=1000 --grain=20');
const { db, pool } = connectDatabase(url);
try { const result = await grantDevelopmentResources(db, values.character, { amount: values.money, grain: values.grain }); console.log(result.replayed ? 'Önceki tahsis bulundu; tekrar para/ürün verilmedi.' : 'Geliştirme tahsisi dengeli defter ve stok günlüğüne kaydedildi.'); } finally { await pool.end(); }
