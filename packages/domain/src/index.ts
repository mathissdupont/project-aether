import {prepareOrganizationRetirement} from './organizations';
import { createHash } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { characters, characterSkills, characterLifecycle, citizenships, commandReceipts, playerProfiles, provinces, settlements, states, stateTerritories, worlds, type Database } from '@aether/db';
import { WORLD_ID, worldClock, type CharacterInput } from '@aether/shared';
import { DomainError, recordEvent } from './core';
import { closeCharacterOrders, provisionEconomy } from './economy';
import { cancelCharacterProduction } from './production';
import {cancelCharacterTravel} from './travel';
export { DomainError, recordEvent } from './core';
export type Actor = { playerId: string; characterId: string | null; status: string | null };
export function authorize(actor: Actor, action: 'character.retire' | 'state.manage', resource: { ownerId?: string | null; stateId?: string }, context: { citizenStateIds?: string[]; grantedPermissions?: string[] } = {}) {
  if (!actor.characterId || actor.status !== 'active') throw new DomainError('ACTIVE_CHARACTER_REQUIRED', 'Aktif bir karakter gerekiyor.', 403);
  if (action === 'character.retire' && actor.playerId === resource.ownerId) return;
  if (action === 'state.manage' && resource.stateId && context.citizenStateIds?.includes(resource.stateId) && context.grantedPermissions?.includes(`state.manage:${resource.stateId}`)) return;
  throw new DomainError('FORBIDDEN', 'Bu işlem için yetkiniz yok.', 403);
}
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export async function createCharacter(db: Database, playerId: string, input: CharacterInput, key: string, now = new Date()) {
  return db.transaction(async tx => {
    // Serializes all commands on this account; the partial unique index is a second guard.
    const [player] = await tx.select().from(playerProfiles).where(eq(playerProfiles.id, playerId)).for('update');
    if (!player) throw new DomainError('UNAUTHORIZED', 'Oturum bulunamadı.', 401);
    const requestHash = hash({ action: 'character.create', input });
    const [receipt] = await tx.select().from(commandReceipts).where(and(eq(commandReceipts.playerId, playerId), eq(commandReceipts.key, key)));
    if (receipt) {
      if (receipt.requestHash !== requestHash) throw new DomainError('IDEMPOTENCY_CONFLICT', 'İşlem anahtarı farklı bir istek için kullanılmış.', 409);
      return receipt.result;
    }
    const [active] = await tx.select({ id: characters.id }).from(characters).where(and(eq(characters.playerId, playerId), eq(characters.status, 'active')));
    if (active) throw new DomainError('ACTIVE_CHARACTER_EXISTS', 'Zaten aktif bir karakterin var.', 409);
    const [settlement] = await tx.select().from(settlements).innerJoin(stateTerritories, and(eq(stateTerritories.provinceId, settlements.provinceId), eq(stateTerritories.relation, 'sovereignty'), isNull(stateTerritories.validUntil))).innerJoin(states, eq(states.id, stateTerritories.stateId)).where(eq(settlements.id, input.settlementId));
    const [locationRow] = await tx.select({ location: settlements }).from(settlements).innerJoin(provinces, eq(provinces.id, settlements.provinceId)).where(and(eq(settlements.id, input.settlementId), eq(provinces.worldId, WORLD_ID)));
    const location = locationRow?.location;
    if (!location) throw new DomainError('SETTLEMENT_NOT_FOUND', 'Yerleşim bulunamadı.', 404);
    const state = settlement?.states;
    if (input.startPath === 'citizen' && state?.kind !== 'established') throw new DomainError('INVALID_START', 'Vatandaş başlangıcı için köklü bir devlet yerleşimi seç.');
    if (input.startPath === 'independent' && state?.kind === 'established') throw new DomainError('INVALID_START', 'Bağımsız başlangıç için şehir devleti veya yerel topluluk seç.');
    const [world] = await tx.select().from(worlds).where(eq(worlds.id, WORLD_ID));
    if (!world) throw new DomainError('WORLD_NOT_READY', 'Dünya henüz hazırlanmadı.', 409);
    const gameSeconds = worldClock(world.realEpoch, now, world.speed).gameSeconds;
    const [character] = await tx.insert(characters).values({ worldId: WORLD_ID, playerId, name: input.name, settlementId: input.settlementId, startPath: input.startPath, birthGameSeconds: gameSeconds - 18 * 365 * 86400 }).returning();
    await provisionEconomy(tx, character);
    await tx.insert(characterSkills).values(['Tarım', 'Zanaat', 'Ticaret'].map(name => ({ characterId: character.id, name, level: 1 })));
    // Residency and citizenship remain separate. Stateless and independent receive no automatic citizenship.
    if (input.startPath === 'citizen' && state) await tx.insert(citizenships).values({ characterId: character.id, stateId: state.id });
    await tx.insert(characterLifecycle).values({ characterId: character.id, kind: 'created', gameSeconds, occurredAt: now });
    await recordEvent(tx, { worldId: WORLD_ID, actorId: character.id, provinceId: location.provinceId, type: 'character.created', title: `${character.name}, ${location.name} yerleşiminde dünyaya katıldı.`, gameSeconds, occurredAt: now, idempotencyKey: `character.created:${character.id}`, payload: { characterId: character.id } });
    const result = { characterId: character.id };
    await tx.insert(commandReceipts).values({ playerId, key, requestHash, result });
    return result;
  });
}
export async function retireCharacter(db: Database, playerId: string, characterId: string, key: string, now = new Date()) {
  return db.transaction(async tx => {
    await tx.select().from(playerProfiles).where(eq(playerProfiles.id, playerId)).for('update');
    const requestHash = hash({ action: 'character.retire', characterId });
    const [receipt] = await tx.select().from(commandReceipts).where(and(eq(commandReceipts.playerId, playerId), eq(commandReceipts.key, key)));
    if (receipt) {
      if (receipt.requestHash !== requestHash) throw new DomainError('IDEMPOTENCY_CONFLICT', 'İşlem anahtarı farklı bir istek için kullanılmış.', 409);
      return receipt.result;
    }
    const [character] = await tx.select().from(characters).where(eq(characters.id, characterId)).for('update');
    if (!character) throw new DomainError('CHARACTER_NOT_FOUND', 'Karakter bulunamadı.', 404);
    authorize({ playerId, characterId: character.id, status: character.status }, 'character.retire', { ownerId: character.playerId });
    await prepareOrganizationRetirement(tx,character);
    await cancelCharacterTravel(tx,character,now);
    await closeCharacterOrders(tx, character);
    await cancelCharacterProduction(tx,character,now);
    const [world] = await tx.select().from(worlds).where(eq(worlds.id, character.worldId));
    const gameSeconds = worldClock(world.realEpoch, now, world.speed).gameSeconds;
    await tx.update(characters).set({ status: 'retired' }).where(eq(characters.id, character.id));
    await tx.insert(characterLifecycle).values({ characterId, kind: 'retired', gameSeconds, occurredAt: now });
    await recordEvent(tx, { worldId: WORLD_ID, actorId: characterId, type: 'character.retired', title: `${character.name} emekliye ayrıldı.`, gameSeconds, occurredAt: now, idempotencyKey: `character.retired:${characterId}` });
    const result = { characterId };
    await tx.insert(commandReceipts).values({ playerId, key, requestHash, result });
    return result;
  });
}
/** Atomic shared limiter. No IP-only account bans; hashed identifiers expire automatically. */
export async function consumeRateLimit(db: Database, key: string, limit = 8, windowMs = 15 * 60 * 1000, now = new Date()) {
  const start = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const keyHash = createHash('sha256').update(key).digest('hex');
  const result = await db.execute<{ count: number }>(sql`
    INSERT INTO auth_rate_limits (key, window_start, count) VALUES (${keyHash}, ${start.toISOString()}, 1)
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN auth_rate_limits.window_start = EXCLUDED.window_start THEN auth_rate_limits.count + 1 ELSE 1 END,
      window_start = EXCLUDED.window_start
    RETURNING count`);
  if (result.rows[0].count > limit) throw new DomainError('RATE_LIMITED', 'Çok fazla deneme. Bir süre sonra tekrar dene.', 429);
}
