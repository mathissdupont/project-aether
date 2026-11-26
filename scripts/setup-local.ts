import { randomBytes } from 'node:crypto';
import { writeFileSync, existsSync } from 'node:fs';
if (existsSync('.env')) throw new Error('.env zaten var; üzerine yazılmadı.');
const owner = randomBytes(24).toString('hex');
const app = randomBytes(24).toString('hex');
writeFileSync('.env', `API_HOST=127.0.0.1\nAPI_PORT=3001\nWEB_ORIGIN=http://localhost:5173\nAUTH_MODE=local\nPOSTGRES_USER=aether_owner\nPOSTGRES_PASSWORD=${owner}\nPOSTGRES_DB=aether\nAPP_DB_PASSWORD=${app}\nDATABASE_URL=postgresql://aether_app:${app}@localhost:54329/aether\nDATABASE_URL_UNPOOLED=postgresql://aether_owner:${owner}@localhost:54329/aether\nINTERNAL_SERVICE_SECRET=${randomBytes(32).toString('hex')}\n`, { flag: 'wx', mode: 0o600 });
console.log('.env oluşturuldu. Sonraki adımlar: npm run db:up, db:migrate, db:roles, db:seed.');
