import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, integer, timestamp, bigint, boolean, jsonb, primaryKey, uniqueIndex, index, check, foreignKey, type AnyPgColumn } from 'drizzle-orm/pg-core';
import type { StartPath, Terrain } from '@aether/shared';
import type { EconomicResult } from '@aether/shared/economy';
import type { RecipeDefinition } from '@aether/shared/production';
import type {MapPoint} from '@aether/shared';

const time = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
export const worlds = pgTable('worlds', {
  id: uuid().primaryKey(), name: text().notNull(), seed: text().notNull(), seedVersion: text('seed_version').notNull(),
  realEpoch: time('real_epoch').notNull(), speed: integer().notNull().default(4),
}, t => [check('world_speed_positive', sql`${t.speed} > 0`)]);
export const provinces = pgTable('provinces', {
  id: uuid().primaryKey(), worldId: uuid('world_id').notNull().references(() => worlds.id), name: text().notNull(), terrain: text().$type<Terrain>().notNull(),
});
export const provinceEdges = pgTable('province_edges', {
  fromId: uuid('from_id').notNull().references(() => provinces.id), toId: uuid('to_id').notNull().references(() => provinces.id),
}, t => [primaryKey({ columns: [t.fromId, t.toId] }), check('edge_canonical', sql`${t.fromId} < ${t.toId}`)]);
export const states = pgTable('states', {
  id: uuid().primaryKey(), worldId: uuid('world_id').notNull().references(() => worlds.id), name: text().notNull(), kind: text().$type<'established' | 'city'>().notNull(),
  color: text().notNull(), government: text().notNull(), capitalId: uuid('capital_id').notNull().references(() => provinces.id),
}, t => [check('state_kind', sql`${t.kind} IN ('established', 'city')`)]);
export const stateTerritories = pgTable('state_territories', {
  id: uuid().primaryKey(), stateId: uuid('state_id').notNull().references(() => states.id), provinceId: uuid('province_id').notNull().references(() => provinces.id),
  relation: text().$type<'sovereignty' | 'control' | 'claim'>().notNull(), validFrom: time('valid_from').notNull(), validUntil: time('valid_until'),
}, t => [uniqueIndex('current_territory_per_relation').on(t.provinceId, t.relation).where(sql`${t.validUntil} IS NULL AND ${t.relation} <> 'claim'`), uniqueIndex('territory_claim_unique').on(t.provinceId, t.stateId, t.relation).where(sql`${t.validUntil} IS NULL`), check('territory_relation', sql`${t.relation} IN ('sovereignty','control','claim')`)]);
export const settlements = pgTable('settlements', {
  id: uuid().primaryKey(), provinceId: uuid('province_id').notNull().references(() => provinces.id), name: text().notNull(), kind: text().$type<'city' | 'town' | 'village'>().notNull(),
}, t => [check('settlement_kind', sql`${t.kind} IN ('city','town','village')`)]);
export const populationCohorts = pgTable('population_cohorts', {
  id: uuid().primaryKey(), provinceId: uuid('province_id').notNull().references(() => provinces.id), occupation: text().notNull(), population: integer().notNull(),
}, t => [check('population_nonnegative', sql`${t.population} >= 0`)]);
export const resourceDeposits = pgTable('resource_deposits', {
  id: uuid().primaryKey(), provinceId: uuid('province_id').notNull().references(() => provinces.id), resource: text().notNull(), capacity: bigint({ mode: 'bigint' }).notNull(),
}, t => [check('capacity_nonnegative', sql`${t.capacity} >= 0`)]);
export const playerProfiles = pgTable('player_profiles', {
  id: uuid().primaryKey().defaultRandom(), authSubject: text('auth_subject').notNull().unique(), name: text().notNull(), createdAt: time('created_at').notNull().defaultNow(),
});
export const localAccounts = pgTable('local_accounts', {
  playerId: uuid('player_id').primaryKey().references(() => playerProfiles.id), email: text().notNull().unique(), passwordHash: text('password_hash').notNull(),
});
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(), playerId: uuid('player_id').notNull().references(() => playerProfiles.id), csrfToken: text('csrf_token').notNull(), expiresAt: time('expires_at').notNull(),
}, t => [index('sessions_expiry_idx').on(t.expiresAt)]);
export const characters = pgTable('characters', {
  id: uuid().primaryKey().defaultRandom(), worldId: uuid('world_id').notNull().references(() => worlds.id), playerId: uuid('player_id').references(() => playerProfiles.id),
  isNpc: boolean('is_npc').notNull().default(false), name: text().notNull(), status: text().$type<'active' | 'retired' | 'dead'>().notNull().default('active'),
  settlementId: uuid('settlement_id').notNull().references(() => settlements.id), startPath: text('start_path').$type<StartPath>().notNull(), birthGameSeconds: bigint('birth_game_seconds', { mode: 'number' }).notNull(),
  homeSettlementId:uuid('home_settlement_id').notNull().default(sql`NULL`).references(()=>settlements.id),
  createdAt: time('created_at').notNull().defaultNow(),
}, t => [
  uniqueIndex('one_active_character_per_player').on(t.playerId).where(sql`${t.status} = 'active' AND ${t.playerId} IS NOT NULL`),
  check('character_actor_kind', sql`(${t.isNpc} AND ${t.playerId} IS NULL) OR (NOT ${t.isNpc} AND ${t.playerId} IS NOT NULL)`),
  check('character_status', sql`${t.status} IN ('active','retired','dead')`),
  check('character_start_path', sql`${t.startPath} IN ('citizen','independent','stateless')`),
]);
export const characterSkills = pgTable('character_skills', {
  characterId: uuid('character_id').notNull().references(() => characters.id), name: text().notNull(), level: integer().notNull().default(1),
}, t => [primaryKey({ columns: [t.characterId, t.name] }), check('skill_level_positive', sql`${t.level} >= 1`)]);
export const citizenships = pgTable('citizenships', {
  characterId: uuid('character_id').notNull().references(() => characters.id), stateId: uuid('state_id').notNull().references(() => states.id), grantedAt: time('granted_at').notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.characterId, t.stateId] }),uniqueIndex('one_citizenship_per_character').on(t.characterId)]);
export const citizenshipApplications=pgTable('citizenship_applications',{
  id:uuid().primaryKey().defaultRandom(),characterId:uuid('character_id').notNull().references(()=>characters.id),stateId:uuid('state_id').notNull().references(()=>states.id),settlementId:uuid('settlement_id').notNull().references(()=>settlements.id),
  status:text().$type<'pending'|'accepted'|'cancelled'|'ineligible'|'failed'>().notNull().default('pending'),startedAt:time('started_at').notNull(),dueAt:time('due_at').notNull(),nextAttemptAt:time('next_attempt_at').notNull(),attempts:integer().notNull().default(0),finishedAt:time('finished_at'),finishedInXid:bigint('finished_in_xid',{mode:'bigint'}),result:text(),
},t=>[uniqueIndex('one_pending_citizenship_application').on(t.characterId).where(sql`${t.status}='pending'`),index('citizenship_application_due').on(t.status,t.nextAttemptAt),check('citizenship_application_state',sql`${t.attempts} BETWEEN 0 AND 5 AND ${t.dueAt}>${t.startedAt} AND ${t.nextAttemptAt}>=${t.dueAt} AND ((${t.status}='pending' AND ${t.finishedAt} IS NULL AND ${t.finishedInXid} IS NULL) OR (${t.status} IN ('accepted','cancelled','ineligible','failed') AND ${t.finishedAt} IS NOT NULL AND ${t.finishedAt}>=${t.startedAt} AND ${t.finishedInXid} IS NOT NULL))`)]);
export const characterLifecycle = pgTable('character_lifecycle', {
  id: uuid().primaryKey().defaultRandom(), characterId: uuid('character_id').notNull().references(() => characters.id), kind: text().$type<'created' | 'retired' | 'died'>().notNull(),
  gameSeconds: bigint('game_seconds', { mode: 'number' }).notNull(), occurredAt: time('occurred_at').notNull().defaultNow(),
});
export const npcProfiles = pgTable('npc_profiles', {
  characterId: uuid('character_id').primaryKey().references(() => characters.id), role: text().notNull(), personality: jsonb().$type<{ ambition: number; caution: number }>().notNull(),
  goal: text().notNull(), nextDecisionAt: time('next_decision_at').notNull(),
  decisionSequence: integer('decision_sequence').notNull().default(0),
});
export const npcDecisions=pgTable('npc_decisions',{
  id:uuid().primaryKey().defaultRandom(),npcId:uuid('npc_id').notNull().references(()=>npcProfiles.characterId),
  sequence:integer().notNull(),tickIndex:bigint('tick_index',{mode:'number'}).notNull(),algorithmVersion:text('algorithm_version').notNull(),
  randomSeed:text('random_seed').notNull(),observationHash:text('observation_hash').notNull(),
  action:text().$type<'produce'|'sell'|'buy'|'wait'>().notNull(),outcome:text().$type<'applied'|'blocked'|'failed'|'idle'>().notNull(),
  reason:text().notNull(),input:jsonb().notNull(),result:jsonb().$type<EconomicResult|null>(),
  decidedAt:time('decided_at').notNull(),createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),
},t=>[uniqueIndex('npc_decision_sequence_unique').on(t.npcId,t.sequence),index('npc_decision_history_idx').on(t.npcId,t.decidedAt),
  check('npc_decision_sequence_positive',sql`${t.sequence}>0 AND ${t.tickIndex}>=0`),
  check('npc_decision_action',sql`${t.action} IN ('produce','sell','buy','wait')`),
  check('npc_decision_outcome',sql`${t.outcome} IN ('applied','blocked','failed','idle')`)]);
export const domainEvents = pgTable('domain_events', {
  id: uuid().primaryKey().defaultRandom(), worldId: uuid('world_id').notNull().references(() => worlds.id), type: text().notNull(), title: text().notNull(),
  actorId: uuid('actor_id').references(() => characters.id), provinceId: uuid('province_id').references(() => provinces.id),
  visibility: text().$type<'public' | 'private'>().notNull().default('public'), payload: jsonb().notNull().default({}),
  gameSeconds: bigint('game_seconds', { mode: 'number' }).notNull(), occurredAt: time('occurred_at').notNull().defaultNow(),
  correctionEventId: uuid('correction_event_id'), idempotencyKey: text('idempotency_key').notNull().unique(),
}, t => [index('events_world_time_idx').on(t.worldId, t.occurredAt, t.id), check('event_visibility', sql`${t.visibility} IN ('public','private')`)]);
export const outboxEvents = pgTable('outbox_events', {
  id: uuid().primaryKey().defaultRandom(), eventId: uuid('event_id').notNull().unique().references(() => domainEvents.id), createdAt: time('created_at').notNull().defaultNow(), deliveredAt: time('delivered_at'),
});
export const commandReceipts = pgTable('command_receipts', {
  playerId: uuid('player_id').notNull().references(() => playerProfiles.id), key: text().notNull(), requestHash: text('request_hash').notNull(), result: jsonb().$type<EconomicResult>().notNull(),
}, t => [primaryKey({ columns: [t.playerId, t.key] })]);
export const worldTicks = pgTable('world_ticks', {
  worldId: uuid('world_id').notNull().references(() => worlds.id), tickIndex: bigint('tick_index', { mode: 'number' }).notNull(), processedAt: time('processed_at').notNull().defaultNow(), algorithmVersion: text('algorithm_version').notNull(),
}, t => [primaryKey({ columns: [t.worldId, t.tickIndex] }), check('tick_nonnegative', sql`${t.tickIndex} >= 0`)]);
export const authRateLimits = pgTable('auth_rate_limits', {
  key: text().primaryKey(), windowStart: time('window_start').notNull(), count: integer().notNull(),
});

export const productionRecipes=pgTable('production_recipes',{
  id:text().notNull(),version:integer().notNull(),definition:jsonb().$type<RecipeDefinition>().notNull(),
},t=>[primaryKey({columns:[t.id,t.version]}),check('recipe_version_positive',sql`${t.version}>0`)]);
export const productionSites=pgTable('production_sites',{
  workshopBuilt:boolean('workshop_built').notNull().default(false),
  id:uuid().primaryKey(),worldId:uuid('world_id').notNull().references(()=>worlds.id),settlementId:uuid('settlement_id').notNull().unique().references(()=>settlements.id),
  name:text().notNull(),capacity:integer().notNull().default(2),technology:text().notNull().default('early-civilization-v1'),
},t=>[check('production_site_capacity',sql`${t.capacity}>0 AND ${t.capacity}<=100`)]);
export const productionJobs=pgTable('production_jobs',{
  organizationId:uuid('organization_id').references(()=>organizations.id),
  id:uuid().primaryKey().defaultRandom(),characterId:uuid('character_id').notNull().references(()=>characters.id),siteId:uuid('site_id').notNull().references(()=>productionSites.id),
  recipeId:text('recipe_id').notNull(),recipeVersion:integer('recipe_version').notNull(),definition:jsonb().$type<RecipeDefinition>().notNull(),batches:integer().notNull(),
  status:text().$type<'running'|'completed'|'cancelled'|'failed'>().notNull().default('running'),
  startedAt:time('started_at').notNull(),dueAt:time('due_at').notNull(),finishedAt:time('finished_at'),nextAttemptAt:time('next_attempt_at').notNull(),
  attempts:integer().notNull().default(0),lastErrorCode:text('last_error_code'),resultOperationId:uuid('result_operation_id').unique().references(():AnyPgColumn=>inventoryOperations.id),
  createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),
},t=>[
  foreignKey({columns:[t.recipeId,t.recipeVersion],foreignColumns:[productionRecipes.id,productionRecipes.version]}),
  uniqueIndex('one_active_production_per_character').on(t.characterId).where(sql`${t.status}='running'`),index('production_due_idx').on(t.nextAttemptAt,t.id).where(sql`${t.status}='running'`),
  check('production_batches',sql`${t.batches}>=1 AND ${t.batches}<=100`),check('production_job_times',sql`${t.dueAt}>${t.startedAt} AND ${t.nextAttemptAt}>=${t.dueAt} AND (${t.finishedAt} IS NULL OR ${t.finishedAt}>=${t.startedAt})`),
  check('production_attempts',sql`${t.attempts}>=0 AND ${t.attempts}<=5`),
  check('production_job_status',sql`(${t.status}='running' AND ${t.finishedAt} IS NULL AND ${t.resultOperationId} IS NULL) OR (${t.status} IN ('completed','cancelled','failed') AND ${t.finishedAt} IS NOT NULL AND ${t.resultOperationId} IS NOT NULL)`),
]);
export const productionInputs=pgTable('production_inputs',{
  jobId:uuid('job_id').notNull().references(()=>productionJobs.id),reservationId:uuid('reservation_id').notNull().unique().references(():AnyPgColumn=>stockReservations.id),
},t=>[primaryKey({columns:[t.jobId,t.reservationId]})]);
export const productionOutputs=pgTable('production_outputs',{
  id:uuid().primaryKey().defaultRandom(),jobId:uuid('job_id').notNull().references(()=>productionJobs.id),inventoryId:uuid('inventory_id').notNull().references(():AnyPgColumn=>inventories.id),
  quantity:bigint({mode:'bigint'}).notNull(),status:text().$type<'held'|'consumed'|'released'>().notNull().default('held'),
},t=>[uniqueIndex('production_output_per_inventory').on(t.jobId,t.inventoryId),check('production_output_quantity',sql`${t.quantity}>0`),check('production_output_status',sql`${t.status} IN ('held','consumed','released')`)]);
export const productionSources=pgTable('production_sources',{
  id:uuid().primaryKey().defaultRandom(),jobId:uuid('job_id').notNull().unique().references(()=>productionJobs.id),resourceId:uuid('resource_id').notNull().references(()=>resourceDeposits.id),
  quantity:bigint({mode:'bigint'}).notNull(),status:text().$type<'held'|'consumed'|'released'>().notNull().default('held'),
},t=>[index('production_resource_usage_idx').on(t.resourceId,t.status),check('production_source_quantity',sql`${t.quantity}>0`),check('production_source_status',sql`${t.status} IN ('held','consumed','released')`)]);

export const items = pgTable('items', { id: uuid().primaryKey(), code: text().notNull().unique(), name: text().notNull() });
export const organizations=pgTable('organizations',{
  id:uuid().primaryKey().defaultRandom(),worldId:uuid('world_id').notNull().references(()=>worlds.id),settlementId:uuid('settlement_id').notNull().references(()=>settlements.id),
  name:text().notNull(),nameKey:text('name_key').notNull(),kind:text().$type<'company'|'guild'|'association'>().notNull(),ownerId:uuid('owner_id').notNull().references(()=>characters.id),
  status:text().$type<'active'|'closed'>().notNull().default('active'),createdAt:time('created_at').notNull().defaultNow(),
},t=>[uniqueIndex('organization_world_name').on(t.worldId,t.nameKey),check('organization_kind',sql`${t.kind} IN ('company','guild','association')`),check('organization_status',sql`${t.status} IN ('active','closed')`),check('organization_name_length',sql`length(${t.name}) BETWEEN 3 AND 60`)]);
export const organizationMemberships=pgTable('organization_memberships',{
  id:uuid().primaryKey().defaultRandom(),organizationId:uuid('organization_id').notNull().references(()=>organizations.id),characterId:uuid('character_id').notNull().references(()=>characters.id),
  role:text().$type<'owner'|'steward'|'member'>().notNull(),status:text().$type<'active'|'left'|'removed'>().notNull().default('active'),joinedAt:time('joined_at').notNull().defaultNow(),endedAt:time('ended_at'),
},t=>[uniqueIndex('one_active_organization_membership').on(t.organizationId,t.characterId).where(sql`${t.status}='active'`),check('organization_member_role',sql`${t.role} IN ('owner','steward','member')`),check('organization_member_status',sql`(${t.status}='active' AND ${t.endedAt} IS NULL) OR (${t.status} IN ('left','removed') AND ${t.endedAt} IS NOT NULL)`)]);
export const organizationInvitations=pgTable('organization_invitations',{
  id:uuid().primaryKey().defaultRandom(),organizationId:uuid('organization_id').notNull().references(()=>organizations.id),characterId:uuid('character_id').notNull().references(()=>characters.id),invitedBy:uuid('invited_by').notNull().references(()=>characters.id),
  status:text().$type<'pending'|'accepted'|'declined'|'revoked'|'expired'>().notNull().default('pending'),createdAt:time('created_at').notNull().defaultNow(),expiresAt:time('expires_at').notNull(),
},t=>[uniqueIndex('one_pending_organization_invitation').on(t.organizationId,t.characterId).where(sql`${t.status}='pending'`),check('organization_invitation_status',sql`${t.status} IN ('pending','accepted','declined','revoked','expired')`),check('organization_invitation_expiry',sql`${t.expiresAt}>${t.createdAt}`)]);
export const organizationActions=pgTable('organization_actions',{
  id:uuid().primaryKey().defaultRandom(),organizationId:uuid('organization_id').notNull().references(()=>organizations.id),actorId:uuid('actor_id').notNull().references(()=>characters.id),subjectId:uuid('subject_id').references(()=>characters.id),type:text().notNull(),
  amount:bigint({mode:'bigint'}),transactionId:uuid('transaction_id').unique().references(():AnyPgColumn=>ledgerTransactions.id),createdAt:time('created_at').notNull().defaultNow(),createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),
},t=>[index('organization_action_history').on(t.organizationId,t.createdAt),check('organization_action_type',sql`${t.type} IN ('created','invited','accepted','declined','revoked','role','removed','left','transferred','deposit','payment','closed')`),check('organization_action_money',sql`(${t.type} IN ('deposit','payment') AND ${t.amount}>0 AND ${t.transactionId} IS NOT NULL AND ${t.subjectId} IS NOT NULL) OR (${t.type} NOT IN ('deposit','payment') AND ${t.amount} IS NULL AND ${t.transactionId} IS NULL)`)]);
export const localCouncils=pgTable('local_councils',{
  id:uuid().primaryKey(),worldId:uuid('world_id').notNull().references(()=>worlds.id),settlementId:uuid('settlement_id').notNull().unique().references(()=>settlements.id),contractorId:uuid('contractor_id').notNull().references(()=>characters.id),
  taxRateBps:integer('tax_rate_bps').notNull().default(0),revision:integer().notNull().default(0),
},t=>[check('civic_policy_bounds',sql`${t.taxRateBps} BETWEEN 0 AND 1000 AND ${t.taxRateBps}%100=0 AND ${t.revision}>=0`)]);
export const civicProposals=pgTable('civic_proposals',{
  id:uuid().primaryKey().defaultRandom(),councilId:uuid('council_id').notNull().references(()=>localCouncils.id),proposerId:uuid('proposer_id').notNull().references(()=>characters.id),kind:text().$type<'market-tax'|'workshop-expansion'|'workshop-building'>().notNull(),title:text().notNull(),
  rateBps:integer('rate_bps'),targetCapacity:integer('target_capacity'),cost:bigint({mode:'bigint'}).notNull().default(sql`0`),baseRevision:integer('base_revision').notNull(),eligibleCount:integer('eligible_count').notNull(),
  status:text().$type<'open'|'enacted'|'rejected'|'blocked'|'failed'>().notNull().default('open'),startedAt:time('started_at').notNull(),dueAt:time('due_at').notNull(),finishedAt:time('finished_at'),result:text(),
  nextAttemptAt:time('next_attempt_at').notNull(),attempts:integer().notNull().default(0),finishedInXid:bigint('finished_in_xid',{mode:'bigint'}),createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),
},t=>[uniqueIndex('one_open_local_proposal').on(t.councilId).where(sql`${t.status}='open'`),index('civic_due').on(t.nextAttemptAt).where(sql`${t.status}='open'`),check('civic_proposal_definition',sql`length(${t.title}) BETWEEN 8 AND 120 AND ${t.eligibleCount}>0 AND ${t.baseRevision}>=0 AND ((${t.kind}='market-tax' AND ${t.rateBps} BETWEEN 0 AND 1000 AND ${t.rateBps}%100=0 AND ${t.targetCapacity} IS NULL AND ${t.cost}=0) OR (${t.kind}='workshop-expansion' AND ${t.rateBps} IS NULL AND ${t.targetCapacity} IN (3,4) AND ${t.cost}=(${t.targetCapacity}-2)*80) OR (${t.kind}='workshop-building' AND ${t.rateBps} IS NULL AND ${t.targetCapacity} BETWEEN 4 AND 6 AND ${t.cost}=160))`),check('civic_proposal_state',sql`${t.attempts} BETWEEN 0 AND 5 AND ${t.dueAt}>${t.startedAt} AND ${t.nextAttemptAt}>=${t.dueAt} AND ((${t.status}='open' AND ${t.finishedAt} IS NULL AND ${t.finishedInXid} IS NULL) OR (${t.status} IN ('enacted','rejected','blocked','failed') AND ${t.finishedAt}>=${t.dueAt} AND ${t.finishedInXid} IS NOT NULL))`),check('civic_required_fields',sql`(${t.kind}<>'market-tax' OR ${t.rateBps} IS NOT NULL) AND (${t.kind} NOT IN ('workshop-expansion','workshop-building') OR ${t.targetCapacity} IS NOT NULL) AND (${t.status}='open' OR ${t.finishedAt} IS NOT NULL) AND (${t.status}<>'failed' OR ${t.attempts}=5)`)]);
export const civicElectors=pgTable('civic_electors',{
  proposalId:uuid('proposal_id').notNull().references(()=>civicProposals.id),characterId:uuid('character_id').notNull().references(()=>characters.id),playerId:uuid('player_id').references(()=>playerProfiles.id),
},t=>[primaryKey({columns:[t.proposalId,t.characterId]}),uniqueIndex('one_account_per_local_ballot').on(t.proposalId,t.playerId).where(sql`${t.playerId} IS NOT NULL`)]);
export const civicVotes=pgTable('civic_votes',{
  proposalId:uuid('proposal_id').notNull(),characterId:uuid('character_id').notNull(),choice:text().$type<'yes'|'no'|'abstain'>().notNull(),castAt:time('cast_at').notNull().defaultNow(),
},t=>[primaryKey({columns:[t.proposalId,t.characterId]}),foreignKey({columns:[t.proposalId,t.characterId],foreignColumns:[civicElectors.proposalId,civicElectors.characterId]}),check('civic_vote_choice',sql`${t.choice} IN ('yes','no','abstain')`)]);
export const civicCashMovements=pgTable('civic_cash_movements',{
  id:uuid().primaryKey(),councilId:uuid('council_id').notNull().references(()=>localCouncils.id),actorId:uuid('actor_id').notNull().references(()=>characters.id),kind:text().$type<'contribution'|'sales-tax'|'public-works'>().notNull(),amount:bigint({mode:'bigint'}).notNull(),
  transactionId:uuid('transaction_id').notNull().unique().references(():AnyPgColumn=>ledgerTransactions.id),orderId:uuid('order_id').unique().references(():AnyPgColumn=>marketOrders.id),proposalId:uuid('proposal_id').unique().references(()=>civicProposals.id),createdAt:time('created_at').notNull().defaultNow(),createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),
},t=>[check('civic_cash_kind',sql`${t.amount}>0 AND ((${t.kind}='contribution' AND ${t.orderId} IS NULL AND ${t.proposalId} IS NULL) OR (${t.kind}='sales-tax' AND ${t.orderId} IS NOT NULL AND ${t.proposalId} IS NULL) OR (${t.kind}='public-works' AND ${t.orderId} IS NULL AND ${t.proposalId} IS NOT NULL))`)]);
export const civicMarketLevies=pgTable('civic_market_levies',{
  orderId:uuid('order_id').primaryKey().references(():AnyPgColumn=>marketOrders.id),councilId:uuid('council_id').notNull().references(()=>localCouncils.id),rateBps:integer('rate_bps').notNull(),gross:bigint({mode:'bigint'}).notNull(),amount:bigint({mode:'bigint'}).notNull(),createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),
},t=>[check('civic_tax_calculation',sql`${t.rateBps} BETWEEN 0 AND 1000 AND ${t.rateBps}%100=0 AND ${t.gross}>0 AND ${t.amount}=floor(${t.gross}::numeric*${t.rateBps}/10000)`)]);
export const stateOffices=pgTable('state_offices',{
  id:uuid().primaryKey(),stateId:uuid('state_id').notNull().unique().references(()=>states.id),name:text().notNull(),
});
export const stateElections=pgTable('state_elections',{
  id:uuid().primaryKey().defaultRandom(),officeId:uuid('office_id').notNull().references(()=>stateOffices.id),initiatorId:uuid('initiator_id').notNull().references(()=>characters.id),
  status:text().$type<'nominating'|'voting'|'resolved'|'void'|'failed'>().notNull().default('nominating'),startedAt:time('started_at').notNull(),nominationEndsAt:time('nomination_ends_at').notNull(),votingEndsAt:time('voting_ends_at').notNull(),
  eligibleCount:integer('eligible_count').notNull(),nextAttemptAt:time('next_attempt_at').notNull(),attempts:integer().notNull().default(0),finishedAt:time('finished_at'),finishedInXid:bigint('finished_in_xid',{mode:'bigint'}),winnerId:uuid('winner_id').references(()=>characters.id),result:text(),createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),
},t=>[uniqueIndex('one_open_state_election').on(t.officeId).where(sql`${t.status} IN ('nominating','voting')`),index('election_due').on(t.nextAttemptAt).where(sql`${t.status} IN ('nominating','voting')`),check('state_election_times',sql`${t.nominationEndsAt}>${t.startedAt} AND ${t.votingEndsAt}>${t.nominationEndsAt} AND ${t.nextAttemptAt}>=${t.nominationEndsAt}`),check('state_election_status',sql`${t.eligibleCount}>0 AND ${t.attempts} BETWEEN 0 AND 5 AND ((${t.status} IN ('nominating','voting') AND ${t.finishedAt} IS NULL AND ${t.finishedInXid} IS NULL AND ${t.winnerId} IS NULL) OR (${t.status} IN ('resolved','void','failed') AND ${t.finishedAt} IS NOT NULL AND ${t.finishedAt}>=${t.nominationEndsAt} AND ${t.finishedInXid} IS NOT NULL AND ((${t.status}='resolved' AND ${t.winnerId} IS NOT NULL AND ${t.finishedAt}>=${t.votingEndsAt}) OR (${t.status}<>'resolved' AND ${t.winnerId} IS NULL))))`)]);
export const stateElectors=pgTable('state_electors',{
  electionId:uuid('election_id').notNull().references(()=>stateElections.id),characterId:uuid('character_id').notNull().references(()=>characters.id),playerId:uuid('player_id').references(()=>playerProfiles.id),
},t=>[primaryKey({columns:[t.electionId,t.characterId]}),uniqueIndex('one_account_per_state_election').on(t.electionId,t.playerId).where(sql`${t.playerId} IS NOT NULL`)]);
export const stateCandidates=pgTable('state_candidates',{
  electionId:uuid('election_id').notNull(),characterId:uuid('character_id').notNull(),priority:text().$type<'infrastructure'|'low-tax'|'balanced'>().notNull(),manifesto:text().notNull(),nominatedAt:time('nominated_at').notNull(),withdrawnAt:time('withdrawn_at'),
},t=>[primaryKey({columns:[t.electionId,t.characterId]}),foreignKey({columns:[t.electionId,t.characterId],foreignColumns:[stateElectors.electionId,stateElectors.characterId]}),check('candidate_platform',sql`${t.priority} IN ('infrastructure','low-tax','balanced') AND length(${t.manifesto}) BETWEEN 12 AND 400 AND (${t.withdrawnAt} IS NULL OR ${t.withdrawnAt}>=${t.nominatedAt})`)]);
export const stateVotes=pgTable('state_votes',{
  electionId:uuid('election_id').notNull(),characterId:uuid('character_id').notNull(),candidateId:uuid('candidate_id').notNull(),castAt:time('cast_at').notNull(),reason:text(),
},t=>[primaryKey({columns:[t.electionId,t.characterId]}),foreignKey({columns:[t.electionId,t.characterId],foreignColumns:[stateElectors.electionId,stateElectors.characterId]}),foreignKey({columns:[t.electionId,t.candidateId],foreignColumns:[stateCandidates.electionId,stateCandidates.characterId]})]);
export const campaignMeetings=pgTable('campaign_meetings',{
  id:uuid().primaryKey().defaultRandom(),electionId:uuid('election_id').notNull(),candidateId:uuid('candidate_id').notNull(),settlementId:uuid('settlement_id').notNull().references(()=>settlements.id),status:text().$type<'running'|'completed'|'cancelled'|'failed'>().notNull().default('running'),startedAt:time('started_at').notNull(),dueAt:time('due_at').notNull(),nextAttemptAt:time('next_attempt_at').notNull(),attempts:integer().notNull().default(0),finishedAt:time('finished_at'),finishedInXid:bigint('finished_in_xid',{mode:'bigint'}),result:text(),
},t=>[foreignKey({columns:[t.electionId,t.candidateId],foreignColumns:[stateCandidates.electionId,stateCandidates.characterId]}),uniqueIndex('one_meeting_per_candidate_settlement').on(t.electionId,t.candidateId,t.settlementId),uniqueIndex('one_running_campaign_meeting').on(t.candidateId).where(sql`${t.status}='running'`),index('campaign_meeting_due').on(t.status,t.nextAttemptAt),check('campaign_meeting_state',sql`${t.attempts} BETWEEN 0 AND 5 AND ${t.dueAt}>${t.startedAt} AND ${t.nextAttemptAt}>=${t.dueAt} AND ((${t.status}='running' AND ${t.finishedAt} IS NULL AND ${t.finishedInXid} IS NULL) OR (${t.status} IN ('completed','cancelled','failed') AND ${t.finishedAt} IS NOT NULL AND ${t.finishedAt}>=${t.startedAt} AND ${t.finishedInXid} IS NOT NULL))`)]);
export const campaignEndorsements=pgTable('campaign_endorsements',{
  id:uuid().primaryKey().defaultRandom(),electionId:uuid('election_id').notNull(),candidateId:uuid('candidate_id').notNull(),actorId:uuid('actor_id').notNull().references(()=>characters.id),organizationId:uuid('organization_id').references(()=>organizations.id),supporterIds:uuid('supporter_ids').array().notNull(),createdAt:time('created_at').notNull(),
},t=>[foreignKey({columns:[t.electionId,t.candidateId],foreignColumns:[stateCandidates.electionId,stateCandidates.characterId]}),foreignKey({columns:[t.electionId,t.actorId],foreignColumns:[stateElectors.electionId,stateElectors.characterId]}),uniqueIndex('one_personal_campaign_endorsement').on(t.electionId,t.actorId).where(sql`${t.organizationId} IS NULL`),uniqueIndex('one_organization_campaign_endorsement').on(t.electionId,t.organizationId).where(sql`${t.organizationId} IS NOT NULL`),check('campaign_supporter_count',sql`cardinality(${t.supporterIds}) BETWEEN 1 AND 2000`)]);
export const officeHolders=pgTable('office_holders',{
  id:uuid().primaryKey().defaultRandom(),officeId:uuid('office_id').notNull().references(()=>stateOffices.id),electionId:uuid('election_id').notNull().unique().references(()=>stateElections.id),characterId:uuid('character_id').notNull().references(()=>characters.id),
  startedAt:time('started_at').notNull(),termEndsAt:time('term_ends_at').notNull(),endedAt:time('ended_at'),createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),
},t=>[uniqueIndex('one_current_state_office_holder').on(t.officeId).where(sql`${t.endedAt} IS NULL`),check('mandate_times',sql`${t.termEndsAt}>${t.startedAt} AND (${t.endedAt} IS NULL OR ${t.endedAt}>=${t.startedAt})`)]);
export const stateCashMovements=pgTable('state_cash_movements',{
  id:uuid().primaryKey(),stateId:uuid('state_id').notNull().references(()=>states.id),actorId:uuid('actor_id').notNull().references(()=>characters.id),kind:text().$type<'contribution'|'grant'>().notNull(),amount:bigint({mode:'bigint'}).notNull(),transactionId:uuid('transaction_id').notNull().unique().references(():AnyPgColumn=>ledgerTransactions.id),councilId:uuid('council_id').references(()=>localCouncils.id),mandateId:uuid('mandate_id').references(()=>officeHolders.id),createdAt:time('created_at').notNull(),createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),
},t=>[check('state_cash_definition',sql`${t.amount}>0 AND ((${t.kind}='contribution' AND ${t.councilId} IS NULL AND ${t.mandateId} IS NULL) OR (${t.kind}='grant' AND ${t.councilId} IS NOT NULL AND ${t.mandateId} IS NOT NULL))`)]);
export const ledgerAccounts = pgTable('ledger_accounts', {
  projectId:uuid('project_id').unique().references(():AnyPgColumn=>constructionProjects.id),
  id: uuid().primaryKey().defaultRandom(), worldId: uuid('world_id').notNull().references(() => worlds.id), characterId: uuid('character_id').unique().references(() => characters.id),
  organizationId:uuid('organization_id').unique().references(()=>organizations.id),
  councilId:uuid('council_id').unique().references(()=>localCouncils.id),
  stateId:uuid('state_id').unique().references(()=>states.id),
  kind: text().$type<'character' | 'issuance' | 'procurement'|'organization'|'civic'|'state'|'construction'>().notNull().default('character'), balance: bigint({ mode: 'bigint' }).notNull().default(sql`0`),
}, t => [check('ledger_account_kind', sql`(((((${t.kind}='character' AND ${t.characterId} IS NOT NULL AND ${t.organizationId} IS NULL) OR (${t.kind} IN ('issuance','procurement') AND ${t.characterId} IS NULL AND ${t.organizationId} IS NULL) OR (${t.kind}='organization' AND ${t.characterId} IS NULL AND ${t.organizationId} IS NOT NULL)) AND ${t.councilId} IS NULL) OR (${t.kind}='civic' AND ${t.characterId} IS NULL AND ${t.organizationId} IS NULL AND ${t.councilId} IS NOT NULL)) AND ${t.stateId} IS NULL OR (${t.kind}='state' AND ${t.characterId} IS NULL AND ${t.organizationId} IS NULL AND ${t.councilId} IS NULL AND ${t.stateId} IS NOT NULL)) AND ${t.projectId} IS NULL OR (${t.kind}='construction' AND ${t.projectId} IS NOT NULL AND ${t.characterId} IS NULL AND ${t.organizationId} IS NULL AND ${t.councilId} IS NULL AND ${t.stateId} IS NULL)`), check('character_balance_nonnegative', sql`${t.kind} = 'issuance' OR ${t.balance} >= 0`)]);
export const ledgerTransactions = pgTable('ledger_transactions', {
  id: uuid().primaryKey().defaultRandom(), worldId: uuid('world_id').notNull().references(() => worlds.id), actorId: uuid('actor_id').notNull().references(() => characters.id),
  kind: text().$type<'transfer' | 'trade' | 'issuance' | 'procurement'|'organization'|'civic'|'state'|'construction'>().notNull(), reference: text().notNull().unique(), metadata: jsonb().notNull().default({}),
  createdInXid: bigint('created_in_xid', { mode: 'bigint' }).notNull().default(sql`txid_current()`), createdAt: time('created_at').notNull().defaultNow(),
}, t => [check('ledger_transaction_kind', sql`${t.kind} IN ('transfer','trade','issuance','procurement','organization','civic','state','construction')`)]);
export const ledgerEntries = pgTable('ledger_entries', {
  id: uuid().primaryKey().defaultRandom(), transactionId: uuid('transaction_id').notNull().references(() => ledgerTransactions.id), accountId: uuid('account_id').notNull().references(() => ledgerAccounts.id),
  delta: bigint({ mode: 'bigint' }).notNull(),
}, t => [uniqueIndex('one_entry_per_account_transaction').on(t.transactionId, t.accountId), index('ledger_account_history_idx').on(t.accountId, t.transactionId), check('ledger_delta_nonzero', sql`${t.delta} <> 0`)]);
export const procurementPrograms=pgTable('procurement_programs',{
  id:uuid().primaryKey(),worldId:uuid('world_id').notNull().references(()=>worlds.id),settlementId:uuid('settlement_id').notNull().unique().references(()=>settlements.id),
  buyerId:uuid('buyer_id').notNull().references(()=>characters.id),accountId:uuid('account_id').notNull().unique().references(()=>ledgerAccounts.id),
  initialBudget:bigint('initial_budget',{mode:'bigint'}).notNull(),version:text().notNull(),
},t=>[check('procurement_budget_positive',sql`${t.initialBudget}>0`)]);
export const procurementOrders=pgTable('procurement_orders',{
  id:uuid().primaryKey(),programId:uuid('program_id').notNull().references(()=>procurementPrograms.id),itemId:uuid('item_id').notNull().references(()=>items.id),
  unitPrice:bigint('unit_price',{mode:'bigint'}).notNull(),target:bigint({mode:'bigint'}).notNull(),delivered:bigint({mode:'bigint'}).notNull().default(sql`0`),
},t=>[uniqueIndex('procurement_program_item').on(t.programId,t.itemId),check('procurement_order_quantities',sql`${t.unitPrice}>0 AND ${t.target}>0 AND ${t.delivered}>=0 AND ${t.delivered}<=${t.target}`)]);
export const procurementDeliveries=pgTable('procurement_deliveries',{
  id:uuid().primaryKey().references(():AnyPgColumn=>inventoryOperations.id),orderId:uuid('order_id').notNull().references(()=>procurementOrders.id),sellerId:uuid('seller_id').notNull().references(()=>characters.id),
  quantity:bigint({mode:'bigint'}).notNull(),payment:bigint({mode:'bigint'}).notNull(),transactionId:uuid('transaction_id').notNull().unique().references(()=>ledgerTransactions.id),
  createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),createdAt:time('created_at').notNull().defaultNow(),
},t=>[check('procurement_delivery_positive',sql`${t.quantity}>0 AND ${t.quantity}<=20 AND ${t.payment}>0`),index('procurement_seller_history').on(t.sellerId,t.createdAt)]);
export const inventories = pgTable('inventories', {
  id: uuid().primaryKey().defaultRandom(), characterId: uuid('character_id').references(() => characters.id),organizationId:uuid('organization_id').references(()=>organizations.id), settlementId: uuid('settlement_id').notNull().references(() => settlements.id), itemId: uuid('item_id').notNull().references(() => items.id),
  quantity: bigint({ mode: 'bigint' }).notNull().default(sql`0`), reserved: bigint({ mode: 'bigint' }).notNull().default(sql`0`),
  incoming:bigint({mode:'bigint'}).notNull().default(sql`0`),
}, t => [uniqueIndex('inventory_owner_location_item').on(t.characterId, t.settlementId, t.itemId),uniqueIndex('inventory_organization_location_item').on(t.organizationId,t.settlementId,t.itemId),check('inventory_owner_kind',sql`num_nonnulls(${t.characterId},${t.organizationId})=1`),check('inventory_nonnegative', sql`${t.quantity} >= 0 AND ${t.reserved} >= 0 AND ${t.reserved} <= ${t.quantity}`),check('inventory_incoming_capacity',sql`${t.incoming}>=0 AND ${t.quantity}::numeric+${t.incoming}<=9223372036854775807`)]);
export const travelRoutes=pgTable('travel_routes',{
  id:uuid().primaryKey(),worldId:uuid('world_id').notNull().references(()=>worlds.id),fromId:uuid('from_id').notNull().references(()=>settlements.id),toId:uuid('to_id').notNull().references(()=>settlements.id),
  kind:text().$type<'land'|'sea'>().notNull(),durationGameSeconds:integer('duration_game_seconds').notNull(),version:integer().notNull().default(1),path:jsonb().$type<MapPoint[]>().notNull(),
},t=>[uniqueIndex('route_pair_version').on(t.fromId,t.toId,t.version),check('route_definition',sql`${t.fromId}<${t.toId} AND ${t.kind} IN ('land','sea') AND ${t.durationGameSeconds}>0 AND ${t.version}>0`)]);
export const journeys=pgTable('journeys',{
  id:uuid().primaryKey().defaultRandom(),characterId:uuid('character_id').notNull().references(()=>characters.id),routeId:uuid('route_id').notNull().references(()=>travelRoutes.id),
  fromId:uuid('from_id').notNull().references(()=>settlements.id),toId:uuid('to_id').notNull().references(()=>settlements.id),durationGameSeconds:integer('duration_game_seconds').notNull(),
  status:text().$type<'travelling'|'arrived'|'cancelled'|'failed'>().notNull().default('travelling'),startedAt:time('started_at').notNull(),dueAt:time('due_at').notNull(),nextAttemptAt:time('next_attempt_at').notNull(),finishedAt:time('finished_at'),
  attempts:integer().notNull().default(0),lastErrorCode:text('last_error_code'),createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),finishedInXid:bigint('finished_in_xid',{mode:'bigint'}),
},t=>[uniqueIndex('one_active_journey').on(t.characterId).where(sql`${t.status}='travelling'`),index('journey_due').on(t.nextAttemptAt,t.id).where(sql`${t.status}='travelling'`),
  check('journey_times',sql`${t.dueAt}>${t.startedAt} AND ${t.nextAttemptAt}>=${t.dueAt} AND (${t.finishedAt} IS NULL OR ${t.finishedAt}>=${t.startedAt})`),
  check('journey_attempts',sql`${t.attempts}>=0 AND ${t.attempts}<=5`),
  check('journey_status',sql`(${t.status}='travelling' AND ${t.finishedAt} IS NULL AND ${t.finishedInXid} IS NULL) OR (${t.status} IN ('arrived','cancelled','failed') AND ${t.finishedAt} IS NOT NULL AND ${t.finishedInXid} IS NOT NULL)`)]);
export const travelCargo=pgTable('travel_cargo',{
  id:uuid().primaryKey().defaultRandom(),journeyId:uuid('journey_id').notNull().references(()=>journeys.id),sourceId:uuid('source_id').notNull().references(()=>inventories.id),destinationId:uuid('destination_id').notNull().references(()=>inventories.id),
  reservationId:uuid('reservation_id').notNull().unique().references(()=>stockReservations.id),quantity:bigint({mode:'bigint'}).notNull(),
  holdOperationId:uuid('hold_operation_id').notNull().unique().references(():AnyPgColumn=>inventoryOperations.id),finalOperationId:uuid('final_operation_id').unique().references(():AnyPgColumn=>inventoryOperations.id),
},t=>[uniqueIndex('journey_item_source').on(t.journeyId,t.sourceId),check('cargo_quantity',sql`${t.quantity}>0 AND ${t.quantity}<=20`)]);
export const inventoryOperations = pgTable('inventory_operations', {
  constructionProjectId:uuid('construction_project_id').references(():AnyPgColumn=>constructionProjects.id),
  marketOrderId:uuid('market_order_id').references(():AnyPgColumn=>marketOrders.id),
  id: uuid().primaryKey().defaultRandom(), actorId: uuid('actor_id').notNull().references(() => characters.id), kind: text().$type<'transfer' | 'trade' | 'hold' | 'release' | 'issuance' | 'production-hold' | 'production-complete' | 'production-cancel' | 'transport'|'construction-hold'|'construction-complete'|'construction-cancel'>().notNull(),
  transportCargoId:uuid('transport_cargo_id').unique().references(():AnyPgColumn=>travelCargo.id),
  productionJobId:uuid('production_job_id').references(():AnyPgColumn=>productionJobs.id),
  createdInXid: bigint('created_in_xid', { mode: 'bigint' }).notNull().default(sql`txid_current()`), createdAt: time('created_at').notNull().defaultNow(),
}, t => [check('inventory_operation_kind', sql`${t.kind} IN ('transfer','trade','hold','release','issuance','production-hold','production-complete','production-cancel','transport','construction-hold','construction-complete','construction-cancel')`),check('transport_operation_link',sql`(${t.kind}='transport')=(${t.transportCargoId} IS NOT NULL)`),check('construction_operation_link',sql`(${t.kind} LIKE 'construction-%')=(${t.constructionProjectId} IS NOT NULL)`),uniqueIndex('one_construction_operation_per_kind').on(t.constructionProjectId,t.kind).where(sql`${t.constructionProjectId} IS NOT NULL`),check('inventory_operation_job_link',sql`(${t.kind} LIKE 'production-%')=(${t.productionJobId} IS NOT NULL)`),uniqueIndex('one_production_operation_per_kind').on(t.productionJobId,t.kind).where(sql`${t.productionJobId} IS NOT NULL`)]);
export const inventoryMovements = pgTable('inventory_movements', {
  id: uuid().primaryKey().defaultRandom(), operationId: uuid('operation_id').notNull().references(() => inventoryOperations.id), inventoryId: uuid('inventory_id').notNull().references(() => inventories.id),
  delta: bigint({ mode: 'bigint' }).notNull(), reservedDelta: bigint('reserved_delta', { mode: 'bigint' }).notNull().default(sql`0`),
  incomingDelta:bigint('incoming_delta',{mode:'bigint'}).notNull().default(sql`0`),
}, t => [uniqueIndex('one_movement_per_inventory_operation').on(t.operationId, t.inventoryId), check('inventory_movement_nonzero', sql`${t.delta}<>0 OR ${t.reservedDelta}<>0 OR ${t.incomingDelta}<>0`)]);
export const stockReservations = pgTable('stock_reservations', {
  id: uuid().primaryKey().defaultRandom(), inventoryId: uuid('inventory_id').notNull().references(() => inventories.id), quantity: bigint({ mode: 'bigint' }).notNull(),
  status: text().$type<'held' | 'consumed' | 'released'>().notNull().default('held'),
}, t => [check('reservation_quantity_positive', sql`${t.quantity} > 0`), check('reservation_status', sql`${t.status} IN ('held','consumed','released')`)]);
export const marketOrders = pgTable('market_orders', {
  sellerOrganizationId:uuid('seller_organization_id').references(()=>organizations.id),buyerOrganizationId:uuid('buyer_organization_id').references(()=>organizations.id),
  id: uuid().primaryKey().defaultRandom(), sellerId: uuid('seller_id').notNull().references(() => characters.id), buyerId: uuid('buyer_id').references(() => characters.id), settlementId: uuid('settlement_id').notNull().references(() => settlements.id),
  itemId: uuid('item_id').notNull().references(() => items.id), quantity: bigint({ mode: 'bigint' }).notNull(), unitPrice: bigint('unit_price', { mode: 'bigint' }).notNull(),
  reservationId: uuid('reservation_id').notNull().unique().references(() => stockReservations.id), transactionId: uuid('transaction_id').unique().references(() => ledgerTransactions.id),
  status: text().$type<'open' | 'filled' | 'cancelled'>().notNull().default('open'), createdAt: time('created_at').notNull().defaultNow(),
}, t => [index('local_open_orders_idx').on(t.settlementId, t.status, t.createdAt), check('market_order_amounts', sql`${t.quantity} > 0 AND ${t.unitPrice} > 0 AND ${t.quantity}::numeric * ${t.unitPrice} <= 9223372036854775807`), check('market_order_state', sql`(${t.status} = 'open' AND ${t.buyerId} IS NULL AND ${t.transactionId} IS NULL) OR (${t.status} = 'cancelled' AND ${t.buyerId} IS NULL AND ${t.transactionId} IS NULL) OR (${t.status} = 'filled' AND ${t.buyerId} IS NOT NULL AND ${t.transactionId} IS NOT NULL)`)]);
export const constructionProjects=pgTable('construction_projects',{
  id:uuid().primaryKey().defaultRandom(),proposalId:uuid('proposal_id').notNull().unique().references(()=>civicProposals.id),councilId:uuid('council_id').notNull().references(()=>localCouncils.id),baseCapacity:integer('base_capacity').notNull(),targetCapacity:integer('target_capacity').notNull(),cost:bigint({mode:'bigint'}).notNull(),organizationId:uuid('organization_id').references(()=>organizations.id),workerId:uuid('worker_id').references(()=>characters.id),status:text().$type<'awaiting'|'running'|'completed'|'cancelled'|'failed'>().notNull().default('awaiting'),startedAt:time('started_at'),dueAt:time('due_at'),nextAttemptAt:time('next_attempt_at'),finishedAt:time('finished_at'),attempts:integer().notNull().default(0),finishedInXid:bigint('finished_in_xid',{mode:'bigint'}),startedInXid:bigint('started_in_xid',{mode:'bigint'}),createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),result:text(),
},t=>[uniqueIndex('one_unfinished_construction_per_council').on(t.councilId).where(sql`${t.status} IN ('awaiting','running')`),uniqueIndex('one_construction_worker').on(t.workerId).where(sql`${t.status}='running'`),index('construction_due').on(t.status,t.nextAttemptAt),check('construction_definition',sql`${t.baseCapacity} BETWEEN 2 AND 4 AND ${t.targetCapacity}=${t.baseCapacity}+2 AND ${t.cost}=160 AND ${t.attempts} BETWEEN 0 AND 5`),check('construction_state',sql`(${t.status}='awaiting' AND ${t.organizationId} IS NULL AND ${t.workerId} IS NULL AND ${t.startedAt} IS NULL AND ${t.finishedAt} IS NULL) OR (${t.status} IN ('running','completed','cancelled','failed') AND ${t.organizationId} IS NOT NULL AND ${t.workerId} IS NOT NULL AND ${t.startedAt} IS NOT NULL AND ${t.dueAt}>${t.startedAt} AND ${t.nextAttemptAt}>=${t.dueAt} AND ${t.startedInXid} IS NOT NULL AND ((${t.status}='running' AND ${t.finishedAt} IS NULL AND ${t.finishedInXid} IS NULL) OR (${t.status}<>'running' AND ${t.finishedAt} IS NOT NULL AND ${t.finishedAt}>=${t.startedAt} AND ${t.finishedInXid} IS NOT NULL)))`)]);
export const constructionMaterials=pgTable('construction_materials',{
  projectId:uuid('project_id').notNull().references(()=>constructionProjects.id),reservationId:uuid('reservation_id').notNull().unique().references(()=>stockReservations.id),
},t=>[primaryKey({columns:[t.projectId,t.reservationId]})]);
export const constructionPayments=pgTable('construction_payments',{
  id:uuid().primaryKey(),projectId:uuid('project_id').notNull().references(()=>constructionProjects.id),stage:text().$type<'fund'|'pay'|'refund'>().notNull(),actorId:uuid('actor_id').notNull().references(()=>characters.id),amount:bigint({mode:'bigint'}).notNull(),transactionId:uuid('transaction_id').notNull().unique().references(()=>ledgerTransactions.id),createdInXid:bigint('created_in_xid',{mode:'bigint'}).notNull().default(sql`txid_current()`),createdAt:time('created_at').notNull().defaultNow(),
},t=>[uniqueIndex('one_construction_payment_stage').on(t.projectId,t.stage),check('construction_payment_definition',sql`${t.stage} IN ('fund','pay','refund') AND ${t.amount}=160`)]);
