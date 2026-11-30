import { and, desc, eq, gt, isNull, lt, lte, or } from 'drizzle-orm';
import { characters, characterSkills, citizenships, domainEvents, npcProfiles, officeHolders, stateOffices, playerProfiles, populationCohorts, provinceEdges, provinces, resourceDeposits, settlements, states, stateTerritories, worlds, type Database } from '@aether/db';
import { WORLD_ID, worldClock, type CharacterDto, type EventDto, type MeDto, type ProvinceDetailDto, type WorldDto } from '@aether/shared';
import { DomainError } from '@aether/domain';

export async function getWorld(db: Database): Promise<WorldDto> {
  return db.transaction(async tx => {
    const [world] = await tx.select().from(worlds).where(eq(worlds.id, WORLD_ID));
    if (!world) throw new DomainError('WORLD_NOT_READY', 'Dünya hazırlanıyor.', 409);
    const regions = await tx.select().from(provinces).where(eq(provinces.worldId, WORLD_ID));
    const nations = await tx.select().from(states).where(eq(states.worldId, WORLD_ID));
    const territories = await tx.select().from(stateTerritories).where(isNull(stateTerritories.validUntil));
    const towns = await tx.select().from(settlements);
    const cohorts = await tx.select().from(populationCohorts);
    const now=new Date(),holders=await tx.select({stateId:stateOffices.stateId,name:characters.name,isNpc:characters.isNpc,termEndsAt:officeHolders.termEndsAt}).from(officeHolders).innerJoin(stateOffices,eq(stateOffices.id,officeHolders.officeId)).innerJoin(characters,eq(characters.id,officeHolders.characterId)).innerJoin(citizenships,and(eq(citizenships.characterId,characters.id),eq(citizenships.stateId,stateOffices.stateId))).where(and(isNull(officeHolders.endedAt),eq(characters.status,'active'),lte(officeHolders.startedAt,now),gt(officeHolders.termEndsAt,now)));
    const relation = (id: string, kind: string) => territories.find(t => t.provinceId === id && t.relation === kind)?.stateId ?? null;
    return {
      id: world.id, name: world.name, seedVersion: world.seedVersion, clock: worldClock(world.realEpoch, new Date(), world.speed),
      provinces: regions.map(p => ({ id: p.id, name: p.name, terrain: p.terrain, sovereignId: relation(p.id, 'sovereignty'), controllerId: relation(p.id, 'control'), population: cohorts.filter(c => c.provinceId === p.id).reduce((s, c) => s + c.population, 0) })),
      states: nations.map(s => {const h=holders.find(h=>h.stateId===s.id);return { id: s.id, name: s.name, kind: s.kind, color: s.color, government: s.government, capitalId: s.capitalId,representative:h?{name:h.name,isNpc:h.isNpc,termEndsAt:h.termEndsAt.toISOString()}:null };}),
      settlements: towns.filter(t => regions.some(p => p.id === t.provinceId)).map(t => ({ ...t, stateId: relation(t.provinceId, 'sovereignty') })),
    };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
export async function getProvince(db: Database, id: string): Promise<ProvinceDetailDto> {
  const world = await getWorld(db);
  const province = world.provinces.find(p => p.id === id);
  if (!province) throw new DomainError('PROVINCE_NOT_FOUND', 'Bölge bulunamadı.', 404);
  const edges = await db.select().from(provinceEdges).where(or(eq(provinceEdges.fromId, id), eq(provinceEdges.toId, id)));
  const claims = await db.select({ stateId: stateTerritories.stateId, name: states.name }).from(stateTerritories).innerJoin(states, eq(states.id, stateTerritories.stateId)).where(and(eq(stateTerritories.provinceId, id), eq(stateTerritories.relation, 'claim'), isNull(stateTerritories.validUntil)));
  const resources = await db.select({ resource: resourceDeposits.resource }).from(resourceDeposits).where(eq(resourceDeposits.provinceId, id));
  const npcs = await db.select({ id: characters.id, name: characters.name, role: npcProfiles.role }).from(characters).innerJoin(npcProfiles, eq(npcProfiles.characterId, characters.id)).innerJoin(settlements, eq(settlements.id, characters.settlementId)).where(and(eq(settlements.provinceId, id), eq(characters.isNpc, true)));
  const neighborIds = edges.map(e => e.fromId === id ? e.toId : e.fromId);
  return { ...province, neighbors: world.provinces.filter(p => neighborIds.includes(p.id)).map(p => ({ id: p.id, name: p.name })), claims, resources: resources.map(r => r.resource), settlements: world.settlements.filter(s => s.provinceId === id), npcs: npcs.map(n => ({ ...n, isNpc: true })) };
}
export async function getMe(db: Database, playerId: string): Promise<MeDto> {
  const [player] = await db.select({ id: playerProfiles.id, name: playerProfiles.name }).from(playerProfiles).where(eq(playerProfiles.id, playerId));
  const [character] = await db.select().from(characters).where(and(eq(characters.playerId, playerId), eq(characters.status, 'active')));
  if (!character) return { player, character: null };
  const skills = await db.select({ name: characterSkills.name, level: characterSkills.level }).from(characterSkills).where(eq(characterSkills.characterId, character.id));
  const [citizenship] = await db.select().from(citizenships).where(eq(citizenships.characterId, character.id));
  const dto: CharacterDto = { id: character.id, name: character.name, status: character.status, settlementId: character.settlementId,homeSettlementId:character.homeSettlementId, startPath: character.startPath, birthGameSeconds: character.birthGameSeconds, citizenshipId: citizenship?.stateId ?? null, skills };
  return { player, character: dto };
}
export async function getEvents(db: Database, cursor?: string, provinceId?: string) {
  const conditions = [eq(domainEvents.worldId, WORLD_ID), eq(domainEvents.visibility, 'public')];
  if (provinceId) conditions.push(eq(domainEvents.provinceId, provinceId));
  if (cursor) {
    const [anchor] = await db.select().from(domainEvents).where(and(eq(domainEvents.id, cursor), eq(domainEvents.visibility, 'public'), eq(domainEvents.worldId, WORLD_ID)));
    if (!anchor) throw new DomainError('INVALID_CURSOR', 'Geçersiz olay sayfası.');
    conditions.push(or(lt(domainEvents.occurredAt, anchor.occurredAt), and(eq(domainEvents.occurredAt, anchor.occurredAt), lt(domainEvents.id, anchor.id)))!);
  }
  const events = await db.select({ id: domainEvents.id, type: domainEvents.type, title: domainEvents.title, gameSeconds: domainEvents.gameSeconds, occurredAt: domainEvents.occurredAt, provinceId: domainEvents.provinceId, correctionEventId: domainEvents.correctionEventId }).from(domainEvents).where(and(...conditions)).orderBy(desc(domainEvents.occurredAt), desc(domainEvents.id)).limit(21);
  const items: EventDto[] = events.slice(0, 20).map(e => ({ ...e, occurredAt: e.occurredAt.toISOString() }));
  return { items, nextCursor: events.length > 20 ? items.at(-1)!.id : null };
}
