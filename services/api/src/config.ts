import { z } from 'zod';
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().url(), WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  AUTH_MODE: z.enum(['local', 'neon']).default('local'), API_PORT: z.coerce.number().int().min(1).max(65535).default(3001), API_HOST: z.string().default('127.0.0.1'),
  INTERNAL_SERVICE_SECRET: z.string().min(32), NEON_AUTH_BASE_URL: z.string().url().optional(), NEON_AUTH_JWKS_URL: z.string().url().optional(), AETHER_DATABASE_URL: z.string().url().optional(),
});
export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const config = envSchema.parse(env);
  if (config.NODE_ENV === 'production' && config.AUTH_MODE === 'local') throw new Error('Production requires AUTH_MODE=neon. Local auth is a development adapter.');
  if (config.AUTH_MODE === 'neon' && (!config.NEON_AUTH_BASE_URL?.startsWith('https://') || !config.NEON_AUTH_JWKS_URL?.startsWith('https://'))) throw new Error('Neon Auth requires HTTPS issuer and JWKS URLs.');
  if (config.NODE_ENV === 'production' && !config.WEB_ORIGIN.startsWith('https://')) throw new Error('Production WEB_ORIGIN must use HTTPS.');
  if (config.NODE_ENV === 'production' && !config.AETHER_DATABASE_URL) throw new Error('Production requires AETHER_DATABASE_URL for the least-privilege application role.');
  if (config.AETHER_DATABASE_URL) config.DATABASE_URL = config.AETHER_DATABASE_URL;
  return config;
}
export type Config = ReturnType<typeof readConfig>;
