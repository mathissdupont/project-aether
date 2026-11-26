import { defineConfig } from '@neon/config/v1';
// Prepared only. Never run neon deploy without the owner's explicit deployment approval.
export default defineConfig({
  functions: { aether: { name: 'Project Aether API', source: './infra/neon/function.ts', env: {
    NODE_ENV: 'production', AUTH_MODE: 'neon', WEB_ORIGIN: { value: process.env.WEB_ORIGIN, required: true },
    INTERNAL_SERVICE_SECRET: { value: process.env.INTERNAL_SERVICE_SECRET, required: true },
    AETHER_DATABASE_URL: { value: process.env.AETHER_DATABASE_URL, required: true },
  } } },
  triggers: { worldclock: { type: 'schedule', function: 'aether', cron: '*/15 * * * *', functionPath: '/api/v1/internal/simulation/neon-trigger', enabled: false } },
});
