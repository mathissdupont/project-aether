import { beforeAll, describe, expect, it } from 'vitest';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWTVerifyGetKey } from 'jose';
import { verifyNeonIdentity } from '../../services/api/src/auth';
let privateKey: CryptoKey;
let keySet: JWTVerifyGetKey;
const issuer = 'https://auth.aether.example';
beforeAll(async () => { const keys = await generateKeyPair('EdDSA'); privateKey = keys.privateKey; const jwk = await exportJWK(keys.publicKey); keySet = createLocalJWKSet({ keys: [{ ...jwk, kid: 'test' }] }); });
const token = (payload: Record<string, unknown> = {}, options: { issuer?: string; expired?: boolean; noSub?: boolean } = {}) => {
  let jwt = new SignJWT({ name: 'Aren', ...payload }).setProtectedHeader({ alg: 'EdDSA', kid: 'test' }).setIssuer(options.issuer ?? issuer).setIssuedAt().setExpirationTime(options.expired ? '1 second ago' : '15m');
  if (!options.noSub) jwt = jwt.setSubject('verified-player');
  return jwt.sign(privateKey);
};
describe('Neon signature and identity verification (local cryptographic contract)', () => {
  it('accepts a signed user JWT', async () => expect(await verifyNeonIdentity(await token(), keySet, issuer)).toEqual({ subject: 'verified-player', name: 'Aren' }));
  it('rejects an incorrect issuer', async () => { await expect(verifyNeonIdentity(await token({}, { issuer: 'https://evil.test' }), keySet, issuer)).rejects.toThrow(); });
  it('rejects expired tokens', async () => { await expect(verifyNeonIdentity(await token({}, { expired: true }), keySet, issuer)).rejects.toThrow(); });
  it('rejects an anonymous signed token', async () => { await expect(verifyNeonIdentity(await token({ role: 'anonymous' }), keySet, issuer)).rejects.toThrow(); });
  it('requires a subject', async () => { await expect(verifyNeonIdentity(await token({}, { noSub: true }), keySet, issuer)).rejects.toThrow(); });
  it('rejects unsigned arbitrary bearer tokens', async () => { await expect(verifyNeonIdentity('forged.token.payload', keySet, issuer)).rejects.toThrow(); });
  it('rejects a JWT signed by a different key', async () => { const other = await generateKeyPair('EdDSA'); const signed = await new SignJWT({}).setProtectedHeader({ alg: 'EdDSA', kid: 'test' }).setIssuer(issuer).setSubject('attacker').setIssuedAt().setExpirationTime('15m').sign(other.privateKey); await expect(verifyNeonIdentity(signed, keySet, issuer)).rejects.toThrow(); });
});
