import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { localAccounts, playerProfiles, sessions, type Database } from '@aether/db';
import { DomainError } from '@aether/domain';
import type { Config } from './config';

const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const deriveKey = (password: string, salt: string) => new Promise<Buffer>((resolve, reject) => {
  scryptCallback(password, salt, 64, scryptOptions, (error, key) => { if (error) reject(error); else resolve(key); });
});
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = await deriveKey(password, salt);
  return `scrypt:${salt}:${hash.toString('hex')}`;
}
export async function verifyPassword(password: string, encoded?: string) {
  const [, salt, stored] = (encoded ?? `scrypt:${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  const hash = await deriveKey(password, salt);
  const target = Buffer.from(stored, 'hex');
  return hash.length === target.length && timingSafeEqual(hash, target) && !!encoded;
}
export async function registerLocal(db: Database, input: { email: string; name: string; password: string }) {
  const passwordHash = await hashPassword(input.password);
  return db.transaction(async tx => {
    const [player] = await tx.insert(playerProfiles).values({ authSubject: `local:${randomUUID()}`, name: input.name }).returning();
    await tx.insert(localAccounts).values({ playerId: player.id, email: input.email, passwordHash });
    return player;
  });
}
export async function loginLocal(db: Database, input: { email: string; password: string }) {
  const [account] = await db.select().from(localAccounts).where(eq(localAccounts.email, input.email));
  if (!await verifyPassword(input.password, account?.passwordHash)) throw new DomainError('INVALID_CREDENTIALS', 'E-posta veya parola hatalı.', 401);
  const [player] = await db.select().from(playerProfiles).where(eq(playerProfiles.id, account.playerId));
  return player;
}
export async function issueSession(db: Database, playerId: string) {
  const token = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(32).toString('base64url');
  await db.insert(sessions).values({ tokenHash: tokenHash(token), playerId, csrfToken, expiresAt: new Date(Date.now() + 7 * 86400000) });
  return { token, csrfToken };
}
export async function verifyNeonIdentity(token: string, key: JWTVerifyGetKey, issuer: string) {
  const { payload } = await jwtVerify(token, key, { issuer, algorithms: ['EdDSA'], requiredClaims: ['sub', 'exp', 'iat'] });
  if (!payload.sub || payload.role === 'anonymous' || payload.is_anonymous === true) throw new Error('Authenticated subject required');
  return { subject: payload.sub, name: typeof payload.name === 'string' ? payload.name.slice(0, 60) : 'Gezgin' };
}
export function createAuthAdapter(db: Database, config: Config) {
  const jwks = config.AUTH_MODE === 'neon' ? createRemoteJWKSet(new URL(config.NEON_AUTH_JWKS_URL!)) : null;
  return async (authorization: string | undefined, cookieToken: string | undefined) => {
    if (config.AUTH_MODE === 'local') {
      if (!cookieToken) return null;
      const [session] = await db.select().from(sessions).where(and(eq(sessions.tokenHash, tokenHash(cookieToken)), gt(sessions.expiresAt, new Date())));
      if (!session) return null;
      return { playerId: session.playerId, csrfToken: session.csrfToken };
    }
    if (!authorization?.startsWith('Bearer ') || !jwks) return null;
    let subject: string;
    let name: string;
    try {
      const identity = await verifyNeonIdentity(authorization.slice(7), jwks, new URL(config.NEON_AUTH_BASE_URL!).origin);
      subject = identity.subject;
      name = identity.name;
    } catch { return null; }
    // Only a verified signed subject can provision a profile. Email never enters public DTOs.
    const [player] = await db.insert(playerProfiles).values({ authSubject: `neon:${subject}`, name }).onConflictDoUpdate({ target: playerProfiles.authSubject, set: { authSubject: `neon:${subject}` } }).returning();
    return { playerId: player.id, csrfToken: null };
  };
}
