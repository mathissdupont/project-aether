import { describe, expect, it } from 'vitest';
import { authorize } from '@aether/domain';
import { characterInput, credentialsInput } from '@aether/shared';
import { hashPassword, verifyPassword } from '../../services/api/src/auth';
import { readConfig } from '../../services/api/src/config';
describe('authorization', () => {
  const actor = { playerId: 'owner', characterId: 'character', status: 'active' };
  it('allows only the owner to retire', () => expect(() => authorize(actor, 'character.retire', { ownerId: 'owner' })).not.toThrow());
  it('rejects another account', () => expect(() => authorize(actor, 'character.retire', { ownerId: 'victim' })).toThrow('yetkiniz'));
  it('rejects inactive characters', () => expect(() => authorize({ ...actor, status: 'retired' }, 'character.retire', { ownerId: 'owner' })).toThrow('Aktif'));
  it('rejects a non-citizen even with a grant', () => expect(() => authorize(actor, 'state.manage', { stateId: 'state' }, { grantedPermissions: ['state.manage:state'] })).toThrow());
  it('citizenship alone confers no administrative powers', () => expect(() => authorize(actor, 'state.manage', { stateId: 'state' }, { citizenStateIds: ['state'] })).toThrow());
  it('requires the contextual grant for the same state', () => expect(() => authorize(actor, 'state.manage', { stateId: 'state' }, { citizenStateIds: ['state'], grantedPermissions: ['state.manage:other'] })).toThrow());
  it('accepts a matching citizen and contextual grant', () => expect(() => authorize(actor, 'state.manage', { stateId: 'state' }, { citizenStateIds: ['state'], grantedPermissions: ['state.manage:state'] })).not.toThrow());
});
describe('input boundaries', () => {
  const input = { name: 'Çağrı Gökçe', settlementId: '00000000-0000-4000-8000-000000000001', startPath: 'citizen' };
  it('accepts Turkish names', () => expect(characterInput.safeParse(input).success).toBe(true));
  it('rejects client-supplied account, money, role and status fields', () => expect(characterInput.safeParse({ ...input, playerId: 'victim', status: 'active', balance: 999999, role: 'king' }).success).toBe(false));
  it('rejects markup in names', () => expect(characterInput.safeParse({ ...input, name: '<script>alert(1)</script>' }).success).toBe(false));
  it('requires sufficiently long passwords', () => expect(credentialsInput.safeParse({ email: 'a@b.com', password: 'short' }).success).toBe(false));
  it('normalizes account emails', () => expect(credentialsInput.parse({ email: ' USER@EXAMPLE.COM ', password: 'long enough password' }).email).toBe('user@example.com'));
});
describe('local password hashing', () => {
  it('salts independently and verifies with constant-time comparison', async () => { const a = await hashPassword('a very strong password'); const b = await hashPassword('a very strong password'); expect(a).not.toBe(b); expect(a).not.toContain('strong'); expect(await verifyPassword('a very strong password', a)).toBe(true); expect(await verifyPassword('wrong password', a)).toBe(false); expect(await verifyPassword('a very strong password')).toBe(false); });
});
describe('configuration fails closed', () => {
  const env = { DATABASE_URL: 'postgresql://a:b@localhost/aether', INTERNAL_SERVICE_SECRET: 'x'.repeat(32) };
  it('disallows development authentication in production', () => expect(() => readConfig({ ...env, NODE_ENV: 'production' })).toThrow('AUTH_MODE=neon'));
  it('requires HTTPS Neon issuer and JWKS', () => expect(() => readConfig({ ...env, AUTH_MODE: 'neon', NEON_AUTH_BASE_URL: 'http://example.com' })).toThrow('HTTPS'));
});
