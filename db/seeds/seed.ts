import {provisionCompany} from '../../packages/domain/src/enterprise-context';
import {organizations} from '@aether/db';
import {seedPolitics} from './politics';
import {seedCivic} from './civic';
import { characterLifecycle, characters, characterSkills, citizenships, domainEvents, npcProfiles, outboxEvents, populationCohorts, provinceEdges, provinces, resourceDeposits, settlements, states, stateTerritories, worlds, type Database } from '@aether/db';
import { WORLD_ID } from '@aether/shared';
import map from '../../packages/shared/src/world-map.json';
import { REAL_EPOCH, SEED_VERSION, seedCohorts, seedNpcs, seedProvinces, seedResources, seedSettlements, seedStates, seedTerritories, stableId } from './content';
import { seedEconomy } from '../../packages/domain/src/economy';
import { seedProduction } from './production';
import { seedProcurement } from './procurement';
import { seedTravel } from './travel';
/** Insert-only, deterministic, transactional. Never resets clock, ownership or existing characters. */
export async function seedWorld(db: Database) {
  await db.transaction(async tx => {
    await tx.insert(worlds).values({ id: WORLD_ID, name: 'Aether', seed: 'aether-world-001', seedVersion: SEED_VERSION, realEpoch: REAL_EPOCH, speed: 4 }).onConflictDoNothing();
    await tx.insert(provinces).values(seedProvinces).onConflictDoNothing();
    await tx.insert(provinceEdges).values(map.edges.map(([fromId, toId]) => ({ fromId, toId }))).onConflictDoNothing();
    await tx.insert(states).values(seedStates).onConflictDoNothing();
    await tx.insert(stateTerritories).values(seedTerritories).onConflictDoNothing();
    await tx.insert(settlements).values(seedSettlements).onConflictDoNothing();
    await tx.insert(populationCohorts).values(seedCohorts).onConflictDoNothing();
    await tx.insert(resourceDeposits).values(seedResources.map(r=>({...r,capacity:BigInt(r.capacity)}))).onConflictDoNothing();
    await seedProduction(tx);
    await tx.insert(characters).values(seedNpcs.map(n => n.character)).onConflictDoNothing();
    await seedEconomy(tx);
    await tx.insert(npcProfiles).values(seedNpcs.map(n => n.profile)).onConflictDoNothing();
    await tx.insert(characterSkills).values(seedNpcs.flatMap(n => ['Tarım','Zanaat','Ticaret'].map(name => ({ characterId: n.character.id, name, level: 1 })))).onConflictDoNothing();
    const citizens = seedNpcs.filter(n => n.citizenshipId).map(n => ({ characterId: n.character.id, stateId: n.citizenshipId!, grantedAt: REAL_EPOCH }));
    await tx.insert(citizenships).values(citizens).onConflictDoNothing();
    await tx.insert(characterLifecycle).values(seedNpcs.map((n, i) => ({ id: stableId(`npc-lifecycle:${i}`), characterId: n.character.id, kind: 'created' as const, gameSeconds: 0, occurredAt: REAL_EPOCH }))).onConflictDoNothing();
    const events = [{ id: stableId('event:world'), worldId: WORLD_ID, type: 'world.founded', title: 'İlk Çağ başladı. Aether dünya kroniği açıldı.', gameSeconds: 0, occurredAt: REAL_EPOCH, idempotencyKey: 'seed:world:v1', payload: { seed: SEED_VERSION } }, ...seedStates.map(s => ({ id: stableId(`event:state:${s.id}`), worldId: WORLD_ID, type: 'state.recorded', title: `${s.name}, dünya kayıtlarına ${s.kind === 'city' ? 'bağımsız şehir devleti' : 'köklü devlet'} olarak geçti.`, provinceId: s.capitalId, gameSeconds: 0, occurredAt: REAL_EPOCH, idempotencyKey: `seed:state:${s.id}`, payload: { stateId: s.id } }))];
    await tx.insert(domainEvents).values(events).onConflictDoNothing();
    await tx.insert(outboxEvents).values(events.map(e => ({ id: stableId(`outbox:${e.id}`), eventId: e.id, createdAt: REAL_EPOCH }))).onConflictDoNothing();
    await seedProcurement(tx);
    await seedTravel(tx);
    await seedCivic(tx);
    await seedPolitics(tx);
    for(const o of await tx.select().from(organizations))if(o.kind==='company')await provisionCompany(tx,o.id,o.settlementId);
  });
}
