import {dropDisposableDatabase} from '../helpers/disposable-database';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { characters, connectDatabase, inventories, inventoryMovements, inventoryOperations, ledgerAccounts, ledgerEntries, ledgerTransactions, marketOrders, playerProfiles } from '@aether/db';
import { createCharacter, retireCharacter } from '@aether/domain';
import { grantDevelopmentResources } from '@aether/domain/economy';
import { ITEM_CATALOG, ISSUANCE_ACCOUNT_ID } from '@aether/shared/economy';
import { WORLD_ID } from '@aether/shared';
import { seedWorld } from '../../db/seeds/seed';
import { seedSettlements } from '../../db/seeds/content';
import { createApp } from '../../services/api/src/app';
import { issueSession } from '../../services/api/src/auth';
import { readConfig } from '../../services/api/src/config';
import { reconcileEconomy } from '../../packages/domain/src/reconcile';

const ownerUrl = new URL(process.env.DATABASE_URL_UNPOOLED!);
if (!['localhost','127.0.0.1'].includes(ownerUrl.hostname)) throw new Error('M2 tests require local disposable PostgreSQL.');
const name = `aether_test_${randomUUID().replaceAll('-','')}`;
const admin = connectDatabase(ownerUrl.toString()); ownerUrl.pathname = `/${name}`;
const owner = connectDatabase(ownerUrl.toString());
const runtimeUrl = new URL(process.env.DATABASE_URL!); runtimeUrl.pathname = `/${name}`;
const runtime = connectDatabase(runtimeUrl.toString());
const config = readConfig({ ...process.env, NODE_ENV: 'test', AUTH_MODE: 'local', DATABASE_URL: runtimeUrl.toString() });
const app = createApp(runtime.db, config);
const grain = ITEM_CATALOG[0].id;
type Actor = { playerId: string; id: string; cookie: string; csrf: string };
async function actor(options: { money?: string; grain?: string; funded?: boolean; location?: number } = {}): Promise<Actor> {
  const [profile] = await owner.db.insert(playerProfiles).values({ authSubject: `test:${randomUUID()}`, name: 'Ekonomi Testi' }).returning();
  const created = await createCharacter(runtime.db, profile.id, { name: 'Derya Yalın', startPath: 'stateless', settlementId: seedSettlements[options.location ?? 0].id }, randomUUID());
  const session = await issueSession(runtime.db, profile.id);
  if (options.funded !== false) await grantDevelopmentResources(owner.db, created.characterId, { amount: options.money ?? '1000', grain: options.grain ?? '10' });
  return { playerId: profile.id, id: created.characterId, cookie: `aether_session=${session.token}`, csrf: session.csrfToken };
}
const get = (path: string, a: Actor) => app.request(`/api/v1${path}`, { headers: { Cookie: a.cookie } });
const post = (path: string, a: Actor, body: unknown = {}, key = randomUUID(), extra: Record<string,string> = {}) => app.request(`/api/v1${path}`, { method: 'POST', headers: { Origin: config.WEB_ORIGIN, Cookie: a.cookie, 'X-CSRF-Token': a.csrf, 'Content-Type': 'application/json', 'Idempotency-Key': key, ...extra }, body: JSON.stringify(body) });
async function snapshot(a: Actor) { const r = await get('/economy', a); expect(r.status).toBe(200); return r.json(); }
async function offer(a: Actor, quantity = '3', price = '7') { const r = await post('/market/orders', a, { itemId: grain, quantity, unitPrice: price }); expect(r.status).toBe(201); return (await r.json()).orderId as string; }
async function stock(a: Actor) { return (await snapshot(a)).inventory.find((i: { itemId: string }) => i.itemId === grain); }
async function countPostings() { return (await owner.pool.query('SELECT count(*)::int AS n FROM ledger_transactions')).rows[0].n; }
beforeAll(async () => {
  await admin.pool.query(`CREATE DATABASE "${name}"`);
  await migrate(owner.db, { migrationsFolder: './db/migrations' });
  await owner.pool.query(readFileSync(new URL('../../db/runtime-grants.sql', import.meta.url), 'utf8'));
  await seedWorld(owner.db);
});
afterAll(async () => {
  await runtime.pool.end(); await owner.pool.end();
  if (!/^aether_test_[a-f0-9]{32}$/.test(name)) throw new Error('Unsafe cleanup target');
  await dropDisposableDatabase(admin.pool,name); await admin.pool.end();
});

describe('M2 exact money, permissions and concurrent commands', () => {
  it('starts with zero owned funds and eight empty inventories; world seed never refills wallets', async () => {
    const a = await actor({ funded: false }); const before = await snapshot(a);
    expect(before.balance).toBe('0'); expect(before.inventory).toHaveLength(8); expect(before.inventory.every((i: { quantity: string }) => i.quantity === '0')).toBe(true);
    await seedWorld(owner.db); expect((await snapshot(a)).balance).toBe('0');
  });
  it('records explicit development issuance once with an equal negative system counter-entry', async () => {
    const a = await actor({ funded: false });
    const first = await grantDevelopmentResources(owner.db, a.id, { amount: '100', grain: '2' });
    const retry = await grantDevelopmentResources(owner.db, a.id, { amount: '100', grain: '2' });
    expect(retry.transactionId).toBe(first.transactionId); expect(retry.replayed).toBe(true); expect((await snapshot(a)).balance).toBe('100'); expect((await stock(a)).quantity).toBe('2');
    expect((await owner.pool.query('SELECT sum(delta)::text AS total FROM ledger_entries WHERE transaction_id=$1', [first.transactionId])).rows[0].total).toBe('0');
    expect((await owner.db.select().from(ledgerAccounts).where(eq(ledgerAccounts.id, ISSUANCE_ACCOUNT_ID)))[0].balance).toBeLessThan(0n);
  });
  it('moves amounts above 2^53 exactly as decimal strings', async () => {
    const a = await actor({ money: '9007199254740993' }), b = await actor({ funded: false });
    expect((await post('/economy/transfers', a, { recipientId: b.id, amount: '9007199254740992' })).status).toBe(201);
    expect((await snapshot(a)).balance).toBe('1'); expect((await snapshot(b)).balance).toBe('9007199254740992');
  });
  it('allows only three of ten parallel 30-unit payments from a 100-unit balance', async () => {
    const a = await actor({ money: '100' }), b = await actor({ funded: false });
    const results = await Promise.all(Array.from({ length: 10 }, () => post('/economy/transfers', a, { recipientId: b.id, amount: '30' })));
    expect(results.filter(r => r.status === 201)).toHaveLength(3); expect(results.filter(r => r.status === 409)).toHaveLength(7);
    expect((await snapshot(a)).balance).toBe('10'); expect((await snapshot(b)).balance).toBe('90');
  });
  it('handles opposing payments without deadlock or money creation', async () => {
    const a = await actor({ money: '100' }), b = await actor({ money: '100' });
    const results = await Promise.all([post('/economy/transfers', a, { recipientId: b.id, amount: '30' }), post('/economy/transfers', b, { recipientId: a.id, amount: '20' })]);
    expect(results.map(r => r.status)).toEqual([201,201]); expect((await snapshot(a)).balance).toBe('90'); expect((await snapshot(b)).balance).toBe('110');
  });
  it('replays the same concurrent command once and rejects a reused key with different content', async () => {
    const a = await actor({ money: '100' }), b = await actor({ funded: false }), key = randomUUID();
    const count = await countPostings();
    const responses = await Promise.all(Array.from({ length: 4 }, () => post('/economy/transfers', a, { recipientId: b.id, amount: '10' }, key)));
    const values = await Promise.all(responses.map(r => r.json())); expect(new Set(values.map(v => v.transactionId)).size).toBe(1); expect(await countPostings()).toBe(count + 1);
    expect((await post('/economy/transfers', a, { recipientId: b.id, amount: '11' }, key)).status).toBe(409);
  });
  it('rejects invalid or forged payloads without moving money', async () => {
    const a = await actor(), b = await actor({ funded: false }); const before = await countPostings();
    for (const amount of ['0','-1','01','1.5','abc','1e2','9223372036854775808', 1]) expect((await post('/economy/transfers', a, { recipientId: b.id, amount })).status).toBe(400);
    expect((await post('/economy/transfers', a, { recipientId: b.id, amount: '1', senderId: b.id })).status).toBe(400);
    expect((await post('/economy/transfers', a, { recipientId: a.id, amount: '1' })).status).toBe(400);
    expect((await post('/economy/transfers', a, { recipientId: b.id, amount: '1' }, randomUUID(), { 'X-CSRF-Token': '' })).status).toBe(403);
    expect((await post('/economy/transfers', a, { recipientId: b.id, amount: '1' }, randomUUID(), { Origin: 'https://evil.test' })).status).toBe(403);
    expect(await countPostings()).toBe(before);
  });
  it('requires authentication, scopes private balances to the account and hides economic events', async () => {
    const a = await actor({ money: '111' }), b = await actor({ money: '999' });
    expect((await app.request('/api/v1/economy')).status).toBe(401); expect((await app.request('/api/v1/market')).status).toBe(401);
    expect((await (await get(`/economy?characterId=${b.id}`, a)).json()).balance).toBe('111');
    const directory = await (await get('/economy/recipients?q=Derya', a)).json();
    expect(JSON.stringify(directory)).not.toMatch(/balance|playerId|email|authSubject/);
    await post('/economy/transfers', a, { recipientId: b.id, amount: '1' });
    const events = await (await app.request('/api/v1/events')).json(); expect(events.items.some((e: { type: string }) => e.type.startsWith('money.') || e.type.startsWith('development.'))).toBe(false);
  });
  it('finds a recipient by exact identity or Turkish case-insensitive name', async () => {
    const a=await actor(), b=await actor(); await owner.db.update(characters).set({ name:'Işık Yalın' }).where(eq(characters.id,b.id));
    const named=await (await get(`/economy/recipients?q=${encodeURIComponent('IŞIK')}`,a)).json(); expect(named.characters.some((c:{id:string})=>c.id===b.id)).toBe(true);
    const exact=await (await get(`/economy/recipients?q=${b.id}`,a)).json(); expect(exact.characters).toHaveLength(1); expect(exact.characters[0].id).toBe(b.id);
  });
});

describe('M2 reservations, local market and lifecycle', () => {
  it('moves only available goods between characters in the same settlement', async () => {
    const a = await actor({ grain: '10' }), b = await actor({ funded: false });
    expect((await post('/economy/stock-transfers', a, { recipientId: b.id, itemId: grain, quantity: '4' })).status).toBe(201);
    expect((await stock(a)).quantity).toBe('6'); expect((await stock(b)).quantity).toBe('4');
    const remote = await actor({ location: 1 });
    expect((await post('/economy/stock-transfers', a, { recipientId: remote.id, itemId: grain, quantity: '1' })).status).toBe(409);
  });
  it('reserves stock without reducing ownership and prevents double-selling or giving it away', async () => {
    const a = await actor({ grain: '5' }), b = await actor({ funded: false }); await offer(a, '5');
    expect(await stock(a)).toMatchObject({ quantity: '5', reserved: '5', available: '0' });
    expect((await post('/market/orders', a, { itemId: grain, quantity: '1', unitPrice: '1' })).status).toBe(409);
    expect((await post('/economy/stock-transfers', a, { recipientId: b.id, itemId: grain, quantity: '1' })).status).toBe(409);
  });
  it('atomically transfers both payment and reserved goods on purchase', async () => {
    const seller = await actor({ money: '100', grain: '5' }), buyer = await actor({ money: '100', grain: '1' }); const id = await offer(seller, '3', '7');
    const response = await post(`/market/orders/${id}/buy`, buyer); expect(response.status).toBe(200);
    expect((await snapshot(seller)).balance).toBe('121'); expect((await snapshot(buyer)).balance).toBe('79');
    expect(await stock(seller)).toMatchObject({ quantity: '2', reserved: '0' }); expect((await stock(buyer)).quantity).toBe('4');
    expect((await owner.db.select().from(marketOrders).where(eq(marketOrders.id, id)))[0].status).toBe('filled');
  });
  it('sells the final item once when two different buyers compete', async () => {
    const seller = await actor({ grain: '1', money: '1' }), a = await actor({ grain: '1', money: '100' }), b = await actor({ grain: '1', money: '100' }); const id = await offer(seller, '1', '20');
    const responses = await Promise.all([post(`/market/orders/${id}/buy`, a), post(`/market/orders/${id}/buy`, b)]);
    expect(responses.map(r => r.status).sort()).toEqual([200,409]); expect((await snapshot(seller)).balance).toBe('21'); expect((await stock(seller)).quantity).toBe('0');
    expect(BigInt((await stock(a)).quantity) + BigInt((await stock(b)).quantity)).toBe(3n);
  });
  it('leaves the complete order open after an insufficient-funds purchase', async () => {
    const seller = await actor({ grain: '3' }), buyer = await actor({ money: '1' }); const id = await offer(seller, '3', '10'); const count = await countPostings();
    expect((await post(`/market/orders/${id}/buy`, buyer)).status).toBe(409); expect(await countPostings()).toBe(count); expect((await stock(seller)).reserved).toBe('3');
    expect((await owner.db.select().from(marketOrders).where(eq(marketOrders.id,id)))[0].status).toBe('open');
  });
  it('releases exactly once on cancellation, rejects an outsider and safely replays a purchase', async () => {
    const seller = await actor(), buyer = await actor(), id = await offer(seller);
    expect((await post(`/market/orders/${id}/cancel`, buyer)).status).toBe(403);
    const key = randomUUID(); expect((await post(`/market/orders/${id}/cancel`, seller, {}, key)).status).toBe(200); expect((await post(`/market/orders/${id}/cancel`, seller, {}, key)).status).toBe(200);
    expect((await stock(seller)).reserved).toBe('0');
    const newId = await offer(seller); const buyKey = randomUUID(); const first = await post(`/market/orders/${newId}/buy`, buyer, {}, buyKey), repeat = await post(`/market/orders/${newId}/buy`, buyer, {}, buyKey);
    expect(first.status).toBe(200); expect(await repeat.json()).toEqual(await first.json());
  });
  it('resolves cancel versus purchase to one final state without losing assets', async () => {
    const seller = await actor({ money: '100', grain: '1' }), buyer = await actor({ money: '100', grain: '1' }), id = await offer(seller, '1', '10');
    const responses = await Promise.all([post(`/market/orders/${id}/cancel`, seller), post(`/market/orders/${id}/buy`, buyer)]);
    expect(responses.map(r => r.status).sort()).toEqual([200,409]); expect((await stock(seller)).reserved).toBe('0');
    expect(BigInt((await snapshot(seller)).balance) + BigInt((await snapshot(buyer)).balance)).toBe(200n);
    expect(BigInt((await stock(seller)).quantity) + BigInt((await stock(buyer)).quantity)).toBe(2n);
  });
  it('does not permit self-purchase, remote delivery, partial or forged acceptance', async () => {
    const seller = await actor(), remote = await actor({ location: 1 }), buyer = await actor(), id = await offer(seller);
    expect((await post(`/market/orders/${id}/buy`, seller)).status).toBe(400);
    expect((await post(`/market/orders/${id}/buy`, remote)).status).toBe(409);
    expect((await post(`/market/orders/${id}/buy`, buyer, { quantity: '1' })).status).toBe(400);
  });
  it('cancels reservations at retirement, retains old property and gives the successor no inheritance or repeat grant', async () => {
    const a = await actor({ money: '100', grain: '10' }), id = await offer(a, '4');
    await retireCharacter(runtime.db, a.playerId, a.id, randomUUID());
    const oldStock = await owner.db.select().from(inventories).where(and(eq(inventories.characterId,a.id),eq(inventories.itemId,grain)));
    expect(oldStock[0].reserved).toBe(0n); expect(oldStock[0].quantity).toBe(10n); expect((await owner.db.select().from(marketOrders).where(eq(marketOrders.id,id)))[0].status).toBe('cancelled');
    const created = await createCharacter(runtime.db,a.playerId,{ name:'Yeni Karakter',settlementId:seedSettlements[0].id,startPath:'stateless' },randomUUID());
    const successor = { ...a,id:created.characterId }; expect((await snapshot(successor)).balance).toBe('0'); expect((await stock(successor)).quantity).toBe('0');
    await expect(grantDevelopmentResources(owner.db,created.characterId,{ amount:'100',grain:'10' })).rejects.toThrow('zaten');
  });
  it('rolls back a payment already posted when stock delivery fails later in the same transaction', async () => {
    const seller = await actor({ money: '100', grain: '3' }), buyer = await actor({ money: '100', grain: '1' }), id = await offer(seller,'2','10'); const before = await countPostings();
    await owner.pool.query(`ALTER TABLE inventories ADD CONSTRAINT test_delivery_failure CHECK (character_id <> '${buyer.id}'::uuid OR quantity <= 1)`);
    const log = vi.spyOn(console,'error').mockImplementation(() => {});
    try { expect((await post(`/market/orders/${id}/buy`,buyer)).status).toBe(500); } finally { log.mockRestore(); await owner.pool.query('ALTER TABLE inventories DROP CONSTRAINT test_delivery_failure'); }
    expect(await countPostings()).toBe(before); expect((await snapshot(seller)).balance).toBe('100'); expect((await snapshot(buyer)).balance).toBe('100'); expect((await stock(seller)).reserved).toBe('2'); expect((await stock(buyer)).quantity).toBe('1');
  });
});

describe('database journal invariants and reconciliation', () => {
  it('denies runtime edits to cached money/stock and nonzero opening balances', async () => {
    const a = await actor();
    await expect(runtime.db.execute(sql`UPDATE ledger_accounts SET balance=999 WHERE character_id=${a.id}`)).rejects.toThrow();
    await expect(runtime.db.execute(sql`UPDATE inventories SET quantity=999 WHERE character_id=${a.id}`)).rejects.toThrow();
    await expect(runtime.db.insert(ledgerAccounts).values({ worldId:WORLD_ID,characterId:randomUUID(),balance:100n })).rejects.toThrow();
  });
  it('rejects unbalanced and empty postings at COMMIT and rolls back the cache', async () => {
    const a = await actor({ funded:false }); const [wallet] = await owner.db.select().from(ledgerAccounts).where(eq(ledgerAccounts.characterId,a.id));
    await expect(owner.db.transaction(async tx => { const [posting] = await tx.insert(ledgerTransactions).values({ worldId:WORLD_ID,actorId:a.id,kind:'transfer',reference:randomUUID() }).returning(); await tx.insert(ledgerEntries).values({ transactionId:posting.id,accountId:wallet.id,delta:10n }); })).rejects.toThrow();
    expect((await snapshot(a)).balance).toBe('0');
    await expect(owner.db.insert(ledgerTransactions).values({ worldId:WORLD_ID,actorId:a.id,kind:'transfer',reference:randomUUID() })).rejects.toThrow();
  });
  it('rejects runtime issuance even when a proposed journal would balance', async () => {
    const a = await actor({ funded:false }); const [wallet] = await owner.db.select().from(ledgerAccounts).where(eq(ledgerAccounts.characterId,a.id));
    await expect(runtime.db.transaction(async tx => { const postingId=randomUUID(); await tx.execute(sql`INSERT INTO ledger_transactions (id,world_id,actor_id,kind,reference) VALUES (${postingId},${WORLD_ID},${a.id},'transfer',${randomUUID()})`); await tx.insert(ledgerEntries).values([{ transactionId:postingId,accountId:ISSUANCE_ACCOUNT_ID,delta:-10n },{ transactionId:postingId,accountId:wallet.id,delta:10n }]); })).rejects.toThrow();
    expect((await snapshot(a)).balance).toBe('0');
  });
  it('rejects a balanced journal that would make a normal account negative', async () => {
    const a=await actor({money:'10'}), b=await actor({funded:false});
    const [from]=await owner.db.select().from(ledgerAccounts).where(eq(ledgerAccounts.characterId,a.id)); const [to]=await owner.db.select().from(ledgerAccounts).where(eq(ledgerAccounts.characterId,b.id));
    await expect(owner.db.transaction(async tx=>{ const [posting]=await tx.insert(ledgerTransactions).values({worldId:WORLD_ID,actorId:a.id,kind:'transfer',reference:randomUUID()}).returning(); await tx.insert(ledgerEntries).values([{transactionId:posting.id,accountId:from.id,delta:-11n},{transactionId:posting.id,accountId:to.id,delta:11n}]); })).rejects.toThrow();
    expect((await snapshot(a)).balance).toBe('10'); expect((await snapshot(b)).balance).toBe('0');
  });
  it('denies direct runtime goods issuance and an order cancellation without reservation release', async () => {
    const a=await actor(), [inv]=await owner.db.select().from(inventories).where(and(eq(inventories.characterId,a.id),eq(inventories.itemId,grain)));
    await expect(runtime.db.transaction(async tx=>{const id=randomUUID();await tx.execute(sql`INSERT INTO inventory_operations (id,actor_id,kind) VALUES (${id},${a.id},'issuance')`);await tx.insert(inventoryMovements).values({operationId:id,inventoryId:inv.id,delta:1n});})).rejects.toThrow();
    const orderId=await offer(a); await expect(owner.db.update(marketOrders).set({status:'cancelled'}).where(eq(marketOrders.id,orderId))).rejects.toThrow();
    expect((await owner.db.select().from(marketOrders).where(eq(marketOrders.id,orderId)))[0].status).toBe('open');
  });
  it('prevents late additions and changes to committed journal records', async () => {
    const a = await actor(), b = await actor(); const response=await (await post('/economy/transfers',a,{ recipientId:b.id,amount:'10' })).json();
    const [wallet]=await owner.db.select().from(ledgerAccounts).where(eq(ledgerAccounts.characterId,a.id));
    await expect(owner.db.insert(ledgerEntries).values({ transactionId:response.transactionId,accountId:wallet.id,delta:1n })).rejects.toThrow();
    await expect(owner.db.execute(sql`UPDATE ledger_entries SET delta=99 WHERE transaction_id=${response.transactionId}`)).rejects.toThrow();
    await expect(owner.db.execute(sql`DELETE FROM ledger_transactions WHERE id=${response.transactionId}`)).rejects.toThrow();
    await expect(owner.db.execute(sql`UPDATE inventory_movements SET delta=99`)).rejects.toThrow();
  });
  it('rejects an unbalanced goods operation and an unbacked stock hold', async () => {
    const a=await actor(), [inv]=await owner.db.select().from(inventories).where(and(eq(inventories.characterId,a.id),eq(inventories.itemId,grain)));
    await expect(owner.db.transaction(async tx => { const [op]=await tx.insert(inventoryOperations).values({ actorId:a.id,kind:'transfer' }).returning(); await tx.insert(inventoryMovements).values({ operationId:op.id,inventoryId:inv.id,delta:1n }); })).rejects.toThrow();
    await expect(owner.db.transaction(async tx => { const [op]=await tx.insert(inventoryOperations).values({ actorId:a.id,kind:'hold' }).returning(); await tx.insert(inventoryMovements).values({ operationId:op.id,inventoryId:inv.id,delta:0n,reservedDelta:1n }); })).rejects.toThrow();
    expect((await stock(a)).reserved).toBe('0');
  });
  it('reconciles all committed wallets, postings, stock and reservations after concurrency and failures', async () => {
    expect(await reconcileEconomy(runtime.db)).toEqual({ balanceMismatches:0,unbalancedPostings:0,inventoryMismatches:0,reservationMismatches:0 });
    const restarted=connectDatabase(runtimeUrl.toString()); try { expect(await reconcileEconomy(restarted.db)).toEqual(await reconcileEconomy(runtime.db)); } finally { await restarted.pool.end(); }
  });
  it('refuses physical downgrade after M5 world capital is funded, preserving M1 characters and financial history', async () => {
    const before=await owner.pool.query('SELECT count(*)::int AS n FROM characters');
    const client=await owner.pool.connect();try{await expect(client.query(readFileSync(new URL('../../db/rollback/m5_work.down.sql',import.meta.url),'utf8'))).rejects.toThrow('Procurement capital/history exists');}finally{await client.query('ROLLBACK');client.release();}
    expect((await owner.pool.query('SELECT count(*)::int AS n FROM characters')).rows).toEqual(before.rows);
    expect((await owner.pool.query("SELECT to_regclass('public.worlds') IS NOT NULL AS preserved")).rows[0].preserved).toBe(true);
    expect((await owner.pool.query("SELECT to_regclass('public.ledger_accounts') IS NOT NULL AS preserved")).rows[0].preserved).toBe(true);
  });
});
