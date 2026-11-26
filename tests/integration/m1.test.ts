import {dropDisposableDatabase} from '../helpers/disposable-database';
import 'dotenv/config';
import { randomUUID, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { eq, sql } from 'drizzle-orm';
import { connectDatabase, characters, domainEvents, localAccounts, sessions, stateTerritories, worldTicks } from '@aether/db';
import { consumeRateLimit } from '@aether/domain';
import { checkpointWorld } from '@aether/simulation';
import { WORLD_ID, type WorldDto } from '@aether/shared';
import { createApp } from '../../services/api/src/app';
import { readConfig } from '../../services/api/src/config';
import { seedWorld } from '../../db/seeds/seed';
import { seedSettlements, seedStates, stableId } from '../../db/seeds/content';
import map from '../../packages/shared/src/world-map.json';

const ownerUrl = new URL(process.env.DATABASE_URL_UNPOOLED ?? 'postgresql://invalid@localhost/invalid');
if (!['localhost','127.0.0.1'].includes(ownerUrl.hostname)) throw new Error('Integration tests only create a disposable LOCAL database.');
const dbName = `aether_test_${randomUUID().replaceAll('-', '')}`;
const admin = connectDatabase(ownerUrl.toString());
ownerUrl.pathname = `/${dbName}`;
const owner = connectDatabase(ownerUrl.toString());
const appUrl = new URL(process.env.DATABASE_URL!); appUrl.pathname = `/${dbName}`;
const runtime = connectDatabase(appUrl.toString());
const config = readConfig({ ...process.env, NODE_ENV: 'test', DATABASE_URL: appUrl.toString(), AUTH_MODE: 'local' });
const app = createApp(runtime.db, config);
let world: WorldDto;
type Account = { cookie: string; csrf: string; playerId: string; email: string; password: string };
const origin = config.WEB_ORIGIN;
function post(path: string, body: unknown, account?: Account, extra: Record<string,string> = {}) {
  return app.request(`/api/v1${path}`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...(account ? { Cookie: account.cookie, 'X-CSRF-Token': account.csrf } : {}), ...extra }, body: JSON.stringify(body) });
}
async function register(): Promise<Account> {
  const email = `${randomUUID()}@example.test`, password = 'aether test password 123';
  const response = await post('/auth/register', { email, password, name: 'Test Hesabı' });
  expect(response.status).toBe(201);
  const body = await response.json();
  return { email, password, cookie: response.headers.get('set-cookie')!.split(';')[0], csrf: body.csrfToken, playerId: body.player.id };
}
const commandKey = () => ({ 'Idempotency-Key': randomUUID() });
function input(path: 'citizen' | 'independent' | 'stateless' = 'citizen') {
  const settlement = world.settlements.find(s => path === 'citizen' ? world.states.some(n => n.id === s.stateId && n.kind === 'established') : path === 'independent' ? !s.stateId : true)!;
  return { name: 'Aren Gökçe', settlementId: settlement.id, startPath: path };
}
beforeAll(async () => {
  await admin.pool.query(`CREATE DATABASE "${dbName}"`);
  await migrate(owner.db, { migrationsFolder: './db/migrations' });
  await owner.pool.query(readFileSync(new URL('../../db/runtime-grants.sql', import.meta.url), 'utf8'));
  await seedWorld(owner.db);
  world = await (await app.request('/api/v1/world')).json();
});
afterAll(async () => {
  await runtime.pool.end(); await owner.pool.end();
  if (!/^aether_test_[a-f0-9]{32}$/.test(dbName)) throw new Error('Unsafe cleanup target');
  await dropDisposableDatabase(admin.pool,dbName);
  await admin.pool.end();
});
describe('real PostgreSQL world and persistence', () => {
  it('waits for closing connections before removing a disposable database without force',async()=>{
    const scratchName=`aether_test_${randomUUID().replaceAll('-','')}`,url=new URL(ownerUrl);url.pathname=`/${scratchName}`;
    await admin.pool.query(`CREATE DATABASE "${scratchName}"`);const scratch=connectDatabase(url.toString()),errors:string[]=[];
    scratch.pool.on('error',(error:Error&{code?:string})=>errors.push(error.code??'UNKNOWN'));
    await scratch.pool.query('SELECT 1');
    const closing=new Promise<void>((resolve,reject)=>setTimeout(()=>{scratch.pool.end().then(resolve,reject);},75));
    try{await dropDisposableDatabase(admin.pool,scratchName);await closing;expect(errors).toEqual([]);}finally{await closing;await dropDisposableDatabase(admin.pool,scratchName);}
  });
  it('migrates stale land routes to map v2 without changing world or character records',async()=>{
    const before=(await owner.pool.query('SELECT (SELECT count(*) FROM characters)::int characters,(SELECT count(*) FROM domain_events)::int events')).rows;
    const a=map.geography.landmasses[0].provinceIds[0],b=map.geography.landmasses[1].provinceIds[0],[from,to]=[a,b].sort();
    await owner.pool.query('INSERT INTO province_edges(from_id,to_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[from,to]);
    await owner.pool.query(readFileSync(new URL('../../db/migrations/0008_map_v2_geography.sql',import.meta.url),'utf8'));
    await seedWorld(owner.db);
    const actual=(await owner.pool.query('SELECT from_id,to_id FROM province_edges')).rows.map(r=>[r.from_id,r.to_id].join(':')).sort();
    expect(actual).toEqual(map.edges.map(e=>e.join(':')).sort());
    expect((await owner.pool.query('SELECT (SELECT count(*) FROM characters)::int characters,(SELECT count(*) FROM domain_events)::int events')).rows).toEqual(before);
  });
  it('returns a complete public snapshot with distinct control and sovereignty', () => { expect(world.provinces).toHaveLength(36); expect(world.states).toHaveLength(8); expect(world.settlements).toHaveLength(36); expect(world.clock.speed).toBe(4); expect(world.provinces.filter(p => p.sovereignId)).toHaveLength(24); expect(world.provinces.every(p => p.population > 0)).toBe(true); });
  it('is safe to seed twice and preserves modified world state', async () => {
    const before = await owner.pool.query('SELECT count(*)::int AS n FROM characters');
    const id = world.provinces[0].id;
    await owner.db.update(stateTerritories).set({ validUntil: new Date() }).where(eq(stateTerritories.provinceId, id));
    await seedWorld(owner.db);
    const after = await owner.pool.query('SELECT count(*)::int AS n FROM characters');
    expect(after.rows).toEqual(before.rows);
    expect((await owner.db.select().from(stateTerritories).where(eq(stateTerritories.provinceId, id))).every(t => t.validUntil !== null)).toBe(true);
    // Restore this test fixture through an explicit owner action, not by reseeding.
    await owner.db.update(stateTerritories).set({ validUntil: null }).where(eq(stateTerritories.provinceId, id));
    expect((await owner.pool.query('SELECT count(*)::int AS n FROM npc_profiles')).rows[0].n).toBe(50);
  });
  it('filters NPC goals, personal traits, resource capacities and auth data from all public endpoints', async () => {
    const province = await (await app.request(`/api/v1/provinces/${world.provinces[0].id}`)).json();
    const events = await (await app.request('/api/v1/events')).json();
    const data = JSON.stringify({ world, province, events });
    for (const secret of ['passwordHash','password_hash','authSubject','csrfToken','tokenHash','personality','nextDecisionAt','capacity','@example']) expect(data).not.toContain(secret);
    expect(province.npcs.every((n: { isNpc: boolean }) => n.isNpc === true)).toBe(true);
  });
  it('returns symmetric region adjacency', async () => {
    const a = await (await app.request(`/api/v1/provinces/${world.provinces[0].id}`)).json();
    const b = await (await app.request(`/api/v1/provinces/${a.neighbors[0].id}`)).json();
    expect(b.neighbors.some((n: { id: string }) => n.id === a.id)).toBe(true);
  });
  it('does not allow the runtime role to rewrite seed data or character ownership', async () => {
    await expect(runtime.db.execute(sql`UPDATE worlds SET speed = 100 WHERE id = ${WORLD_ID}`)).rejects.toThrow();
    await expect(runtime.db.execute(sql`UPDATE characters SET player_id = NULL WHERE is_npc = false`)).rejects.toThrow();
    await expect(runtime.db.execute(sql`CREATE TABLE unauthorized_table (id integer)`)).rejects.toThrow();
  });
  it('rejects malformed and nonexistent province IDs', async () => { expect((await app.request('/api/v1/provinces/not-a-uuid')).status).toBe(400); expect((await app.request(`/api/v1/provinces/${randomUUID()}`)).status).toBe(404); });
  it('checkpoints a tick once under parallel calls and survives a new connection', async () => {
    const time = new Date('2026-11-24T04:00:00Z');
    const results = await Promise.all(Array.from({ length: 8 }, () => checkpointWorld(runtime.db, time)));
    expect(results.filter(r => r.processed)).toHaveLength(1);
    const restarted = connectDatabase(appUrl.toString());
    try { expect((await checkpointWorld(restarted.db, time)).processed).toBe(false); } finally { await restarted.pool.end(); }
    expect((await owner.db.select().from(worldTicks))).toHaveLength(1);
  });
  it('runs 24 accelerated hours without duplicated checkpoints', async () => { const epoch = new Date('2026-11-25T00:00:00Z').getTime(); for (let i=0; i<96; i++) { const now = new Date(epoch + i*900000); expect((await checkpointWorld(runtime.db, now)).processed).toBe(true); expect((await checkpointWorld(runtime.db, now)).processed).toBe(false); } });
});
describe('authentication and request boundaries', () => {
  it('requires a session on all account commands and private queries', async () => { expect((await app.request('/api/v1/me')).status).toBe(401); expect((await app.request('/api/v1/me/history')).status).toBe(401); expect((await post('/characters', input(), undefined, commandKey())).status).toBe(401); });
  it('stores only salted password hashes and hashed opaque session tokens', async () => {
    const a = await register();
    const [account] = await owner.db.select().from(localAccounts).where(eq(localAccounts.playerId, a.playerId));
    const [session] = await owner.db.select().from(sessions).where(eq(sessions.playerId, a.playerId));
    expect(account.passwordHash).toMatch(/^scrypt:/); expect(account.passwordHash).not.toContain(a.password); expect(a.cookie).not.toContain(session.tokenHash); expect(session.tokenHash).toHaveLength(64);
    const me = await (await app.request('/api/v1/me', { headers: { Cookie: a.cookie } })).json(); expect(me.player.id).toBe(a.playerId); expect(me.character).toBeNull();
  });
  it('sets HttpOnly SameSite cookies and logs in with normalized email', async () => {
    const a = await register();
    const response = await post('/auth/login', { email: ` ${a.email.toUpperCase()} `, password: a.password });
    expect(response.status).toBe(200); expect(response.headers.get('set-cookie')).toContain('HttpOnly'); expect(response.headers.get('set-cookie')).toContain('SameSite=Lax');
    expect((await post('/auth/login', { email: a.email, password: 'wrong password long enough' })).status).toBe(401);
  });
  it('rejects duplicate account creation', async () => { const a = await register(); expect((await post('/auth/register', { email: a.email, password: a.password, name: 'Tekrar' })).status).toBe(409); });
  it('requires both matching Origin and CSRF token for mutations', async () => {
    const a = await register();
    expect((await post('/characters', input(), a, { ...commandKey(), Origin: 'https://evil.test' })).status).toBe(403);
    expect((await post('/characters', input(), a, { ...commandKey(), 'X-CSRF-Token': '' })).status).toBe(403);
    expect((await post('/auth/login', { email: a.email, password: a.password }, undefined, { Origin: '' })).status).toBe(403);
  });
  it('invalidates the server session on logout', async () => { const a = await register(); expect((await post('/auth/logout', {}, a)).status).toBe(200); expect((await app.request('/api/v1/me', { headers: { Cookie: a.cookie } })).status).toBe(401); });
  it('enforces an atomic rate limit across concurrent requests', async () => {
    const key = `test:${randomUUID()}`;
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => consumeRateLimit(runtime.db, key, 3)));
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(3);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(9);
  });
  it('rejects oversized bodies and markup', async () => { expect((await post('/auth/register', { email: 'x'.repeat(17000) })).status).toBe(413); const a = await register(); expect((await post('/characters', { ...input(), name: '<script>alert(1)</script>' }, a, commandKey())).status).toBe(400); });
  it('does not trust forged Neon headers on the local entrypoint', async () => { expect((await post('/internal/simulation/neon-trigger', { version: 1 }, undefined, { 'X-Neon-Trigger-Invocation-Id': 'forged' })).status).toBe(401); });
  it('requires a timestamped signed service request', async () => {
    expect((await post('/internal/simulation/run-due', {})).status).toBe(401);
    const timestamp = String(Date.now());
    const signature = createHmac('sha256', config.INTERNAL_SERVICE_SECRET).update(`${timestamp}\n{}`).digest('hex');
    expect((await post('/internal/simulation/run-due', {}, undefined, { 'X-Aether-Timestamp': timestamp, 'X-Aether-Signature': signature })).status).toBe(200);
    expect((await post('/internal/simulation/run-due', {}, undefined, { 'X-Aether-Timestamp': '1000000000000', 'X-Aether-Signature': signature })).status).toBe(401);
  });
});
describe('character transactions and history', () => {
  it('creates exactly one active character under concurrent requests', async () => {
    const a = await register();
    const results = await Promise.all(Array.from({ length: 5 }, () => post('/characters', input(), a, commandKey())));
    expect(results.filter(r => r.status === 201)).toHaveLength(1); expect(results.filter(r => r.status === 409)).toHaveLength(4);
    const rows = await owner.db.select().from(characters).where(eq(characters.playerId, a.playerId)); expect(rows).toHaveLength(1);
    const events = await owner.db.select().from(domainEvents).where(eq(domainEvents.actorId, rows[0].id)); expect(events).toHaveLength(1);
    const restarted = connectDatabase(appUrl.toString());
    try { const freshApp = createApp(restarted.db, config); const me = await (await freshApp.request('/api/v1/me', { headers: { Cookie: a.cookie } })).json(); expect(me.character.id).toBe(rows[0].id); expect(me.character.skills).toHaveLength(3); } finally { await restarted.pool.end(); }
  });
  it('retries an identical command without duplicating characters, events or outbox', async () => {
    const a = await register(), key = commandKey();
    const first = await post('/characters', input(), a, key); const replay = await post('/characters', input(), a, key);
    expect(first.status).toBe(201); expect(replay.status).toBe(201); expect(await replay.json()).toEqual(await first.json());
    expect((await post('/characters', { ...input(), name: 'Başka Bir Ad' }, a, key)).status).toBe(409);
    const count = await owner.pool.query('SELECT count(*)::int AS n FROM outbox_events o JOIN domain_events e ON e.id=o.event_id JOIN characters c ON c.id=e.actor_id WHERE c.player_id=$1', [a.playerId]); expect(count.rows[0].n).toBe(1);
  });
  it('rejects forged fields, invalid starting locations and missing operation keys', async () => {
    const a = await register();
    expect((await post('/characters', { ...input(), playerId: randomUUID(), balance: 999 }, a, commandKey())).status).toBe(400);
    expect((await post('/characters', { ...input(), settlementId: randomUUID() }, a, commandKey())).status).toBe(404);
    expect((await post('/characters', input(), a)).status).toBe(400);
    const free = world.settlements.find(s => !s.stateId)!;
    expect((await post('/characters', { ...input(), settlementId: free.id }, a, commandKey())).status).toBe(400);
  });
  it('rejects a settlement in a different world even with a valid UUID', async () => {
    const worldId = randomUUID(), provinceId = randomUUID(), settlementId = randomUUID();
    await owner.pool.query('INSERT INTO worlds (id,name,seed,seed_version,real_epoch,speed) VALUES ($1,$2,$3,$4,now(),4)', [worldId,'Test dünyası','test','test']);
    await owner.pool.query('INSERT INTO provinces (id,world_id,name,terrain) VALUES ($1,$2,$3,$4)', [provinceId, worldId,'Uzak bölge','ova']);
    await owner.pool.query('INSERT INTO settlements (id,province_id,name,kind) VALUES ($1,$2,$3,$4)', [settlementId,provinceId,'Uzak köy','village']);
    const a = await register();
    expect((await post('/characters', { ...input('stateless'), settlementId }, a, commandKey())).status).toBe(404);
    expect((await app.request(`/api/v1/provinces/${provinceId}`)).status).toBe(404);
  });
  it('gives equal initial skills and distinguishes citizenship from residency', async () => {
    const a = await register(); expect((await post('/characters', input('independent'), a, commandKey())).status).toBe(201);
    const me = await (await app.request('/api/v1/me', { headers: { Cookie: a.cookie } })).json(); expect(me.character.citizenshipId).toBeNull(); expect(me.character.skills.every((s: { level: number }) => s.level === 1)).toBe(true);
  });
  it('prevents another account retiring a character; keeps history and allows a successor', async () => {
    const a = await register(), b = await register();
    const created = await (await post('/characters', input('stateless'), a, commandKey())).json();
    expect((await post(`/characters/${created.characterId}/retire`, {}, b, commandKey())).status).toBe(403);
    const key = commandKey();
    expect((await post(`/characters/${created.characterId}/retire`, {}, a, key)).status).toBe(200);
    expect((await post(`/characters/${created.characterId}/retire`, {}, a, key)).status).toBe(200);
    expect((await post(`/characters/${created.characterId}/retire`, {}, a, commandKey())).status).toBe(403);
    expect((await post('/characters', input(), a, commandKey())).status).toBe(201);
    const history = await (await app.request('/api/v1/me/history', { headers: { Cookie: a.cookie } })).json(); expect(history.characters).toHaveLength(2); expect(history.characters.filter((c: { status: string }) => c.status === 'retired')).toHaveLength(1);
    const events = await owner.pool.query("SELECT count(*)::int AS n FROM domain_events WHERE actor_id=$1 AND type='character.retired'", [created.characterId]); expect(events.rows[0].n).toBe(1);
  });
  it('enforces the partial unique index outside the API', async () => {
    const a = await register();
    const created = await (await post('/characters', input(), a, commandKey())).json();
    const [c] = await owner.db.select().from(characters).where(eq(characters.id, created.characterId));
    await expect(owner.db.insert(characters).values({ ...c, id: randomUUID() })).rejects.toThrow();
  });
  it('blocks edits and deletion of verified history, even by the owner role', async () => {
    const id = stableId('event:world');
    await expect(runtime.db.update(domainEvents).set({ title: 'changed' }).where(eq(domainEvents.id, id))).rejects.toThrow();
    await expect(owner.db.update(domainEvents).set({ title: 'changed' }).where(eq(domainEvents.id, id))).rejects.toThrow();
    await expect(owner.db.delete(domainEvents).where(eq(domainEvents.id, id))).rejects.toThrow();
    await expect(owner.db.execute(sql`TRUNCATE domain_events CASCADE`)).rejects.toThrow();
    const [original] = await owner.db.select().from(domainEvents).where(eq(domainEvents.id, id)); expect(original.title).toContain('İlk Çağ');
    await owner.db.insert(domainEvents).values({ worldId: WORLD_ID, type: 'history.correction', title: 'Açıklama kaydı', gameSeconds: 0, correctionEventId: id, idempotencyKey: randomUUID() });
  });
  it('never returns private events and paginates without duplicates', async () => {
    await owner.db.insert(domainEvents).values(Array.from({ length: 25 }, (_, i) => ({ worldId: WORLD_ID, type: 'test.public', title: `Sayfalama kaydı ${i}`, gameSeconds: i, idempotencyKey: randomUUID() })));
    await owner.db.insert(domainEvents).values({ worldId: WORLD_ID, type: 'secret.order', title: 'SECRET_ARMY_ORDER', visibility: 'private', payload: { secret: true }, gameSeconds: 0, idempotencyKey: randomUUID() });
    const all: string[] = []; let cursor: string | null = null;
    do { const page = await (await app.request(`/api/v1/events${cursor ? `?cursor=${cursor}` : ''}`)).json(); expect(JSON.stringify(page)).not.toContain('SECRET_ARMY_ORDER'); all.push(...page.items.map((e: { id: string }) => e.id)); cursor = page.nextCursor; } while (cursor);
    expect(new Set(all).size).toBe(all.length); expect(all.length).toBeGreaterThan(20);
  });
  it('preserves seeded state capital foreign keys', () => { for (const s of seedStates) expect(seedSettlements.some(t => t.provinceId === s.capitalId)).toBe(true); });
});
