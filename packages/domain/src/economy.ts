import {company,companyStock} from './enterprise-context';
import {applyMarketLevy} from './civic-fiscal';
import { createHash, randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { organizations,characters, commandReceipts, inventories, inventoryMovements, inventoryOperations, items, ledgerAccounts, ledgerEntries, ledgerTransactions, marketOrders, playerProfiles, stockReservations, worlds,journeys, type Database, type Transaction } from '@aether/db';
import { WORLD_ID, worldClock } from '@aether/shared';
import { ISSUANCE_ACCOUNT_ID, ITEM_CATALOG, MAX_VALUE, moneyTransferInput, positiveUnits, sellOrderInput, stockTransferInput, type EconomicResult, type MoneyTransferInput, type SellOrderInput, type StockTransferInput } from '@aether/shared/economy';
import { DomainError, recordEvent } from './core';
export type Character = typeof characters.$inferSelect;
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical((value as Record<string, unknown>)[key])]));
  return value;
}
const requestHash = (value: unknown) => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');

export async function provisionEconomy(tx: Transaction, character: Pick<Character, 'id' | 'worldId' | 'settlementId'>) {
  // Explicit columns preserve column-level INSERT grants; balances always use DB defaults.
  await tx.execute(sql`INSERT INTO ledger_accounts (world_id,character_id) VALUES (${character.worldId},${character.id}) ON CONFLICT DO NOTHING`);
  await tx.execute(sql`INSERT INTO inventories (character_id,settlement_id,item_id) VALUES ${sql.join(ITEM_CATALOG.map(item => sql`(${character.id},${character.settlementId},${item.id})`), sql`, `)} ON CONFLICT DO NOTHING`);
}
export async function seedEconomy(tx: Transaction) {
  await tx.insert(items).values(ITEM_CATALOG).onConflictDoNothing();
  await tx.insert(ledgerAccounts).values({ id: ISSUANCE_ACCOUNT_ID, worldId: WORLD_ID, kind: 'issuance' }).onConflictDoNothing();
  const actors = await tx.select().from(characters).where(eq(characters.worldId, WORLD_ID));
  for (const actor of actors) await provisionEconomy(tx, actor);
}
export async function lockCharacters(tx: Transaction, ids: string[],options:{actor?:Character;allowTravelling?:boolean}={}) {
  const uniqueIds = [...new Set(ids)].sort();
  const rows = await tx.select().from(characters).where(inArray(characters.id, uniqueIds)).orderBy(asc(characters.id)).for('update');
  if (rows.length !== uniqueIds.length) throw new DomainError('CHARACTER_NOT_FOUND', 'Karakter bulunamadı.', 404);
  for (const row of rows) {
    if (row.worldId !== WORLD_ID) throw new DomainError('CHARACTER_NOT_FOUND', 'Karakter bulunamadı.', 404);
    if (row.status !== 'active') throw new DomainError('INACTIVE_CHARACTER', 'İşlemdeki karakterler aktif olmalı.', 409);
  }
  if(!options.allowTravelling){const [moving]=await tx.select({id:journeys.id}).from(journeys).where(and(inArray(journeys.characterId,uniqueIds),eq(journeys.status,'travelling'))).limit(1);if(moving)throw new DomainError('TRAVELLING','Bu işlem için yolculuğun tamamlanmasını bekle.',409);}
  if(options.actor){const fresh=rows.find(r=>r.id===options.actor!.id);if(fresh)Object.assign(options.actor,fresh);}
  return rows;
}
export async function economicCommand(db: Database, playerId: string, key: string, action: string, input: unknown, execute: (tx: Transaction, actor: Character) => Promise<EconomicResult>) {
  return db.transaction(async tx => {
    const [player] = await tx.select().from(playerProfiles).where(eq(playerProfiles.id, playerId)).for('update');
    if (!player) throw new DomainError('UNAUTHORIZED', 'Oturum bulunamadı.', 401);
    const hash = requestHash({ action, input });
    const [receipt] = await tx.select().from(commandReceipts).where(and(eq(commandReceipts.playerId, playerId), eq(commandReceipts.key, key)));
    if (receipt) {
      if (receipt.requestHash !== hash) throw new DomainError('IDEMPOTENCY_CONFLICT', 'İşlem anahtarı farklı bir istek için kullanılmış.', 409);
      return receipt.result;
    }
    const [actor] = await tx.select().from(characters).where(and(eq(characters.playerId, playerId), eq(characters.status, 'active'), eq(characters.worldId, WORLD_ID)));
    if (!actor) throw new DomainError('ACTIVE_CHARACTER_REQUIRED', 'Aktif bir karakter gerekiyor.', 403);
    const result = await execute(tx, actor);
    await tx.insert(commandReceipts).values({ playerId, key, requestHash: hash, result });
    return result;
  });
}
export async function privateEvent(tx: Transaction, actor: Character, type: string, title: string, operationId: string,now=new Date()) {
  const [world] = await tx.select().from(worlds).where(eq(worlds.id, actor.worldId));
  return recordEvent(tx, { worldId: actor.worldId, actorId: actor.id, type, title, visibility: 'private', gameSeconds: worldClock(world.realEpoch, now, world.speed).gameSeconds,occurredAt:now, idempotencyKey: `${type}:${operationId}`, payload: { operationId } });
}
function distinctActors(senderId: string, recipientId: string) {
  if (senderId === recipientId) throw new DomainError('SELF_TRANSFER', 'Kendine aktarım yapamazsın.');
}
function checkDestination(actor: Character, recipient: Character) {
  if (actor.settlementId !== recipient.settlementId) throw new DomainError('LOCAL_DELIVERY_ONLY', 'Ürün aktarımı için aynı yerleşimde olmalısınız.', 409);
}
export async function wallet(tx: Transaction, characterId: string) {
  const [account] = await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.characterId, characterId));
  if (!account) throw new DomainError('ECONOMY_NOT_READY', 'Ekonomi kaydı eksik. Dünya seed işlemini çalıştırın.', 409);
  return account;
}
export async function inventory(tx: Transaction, actor: Character, itemId: string) {
  const [row] = await tx.select().from(inventories).where(and(eq(inventories.characterId, actor.id), eq(inventories.settlementId, actor.settlementId), eq(inventories.itemId, itemId)));
  if (!row) throw new DomainError('ITEM_NOT_FOUND', 'Ürün bulunamadı.', 404);
  return row;
}
export async function postMoney(tx: Transaction, fromId: string, toId: string, amount: bigint, actorId: string, kind: 'transfer' | 'trade' | 'issuance' | 'procurement'|'organization'|'civic'|'state'|'construction', reference: string, metadata: unknown = {}) {
  // All participating character rows are already locked in canonical order.
  const accounts = await tx.select().from(ledgerAccounts).where(inArray(ledgerAccounts.id, [fromId, toId].sort())).orderBy(asc(ledgerAccounts.id));
  const from = accounts.find(a => a.id === fromId), to = accounts.find(a => a.id === toId);
  if (!from || !to || from.id === to.id || from.worldId !== to.worldId) throw new DomainError('INVALID_ACCOUNTS', 'Geçersiz hesaplar.');
  if (from.kind !== 'issuance' && from.balance < amount) throw new DomainError('INSUFFICIENT_FUNDS', 'Kullanılabilir bakiye yetersiz.', 409);
  if (to.balance + amount > MAX_VALUE || from.balance - amount < -MAX_VALUE) throw new DomainError('AMOUNT_LIMIT', 'Hesap tutarı sınırı aşıldı.', 409);
  const result = await tx.execute<{ id: string }>(sql`INSERT INTO ledger_transactions (world_id,actor_id,kind,reference,metadata) VALUES (${from.worldId},${actorId},${kind},${reference},${JSON.stringify(metadata)}::jsonb) RETURNING id`);
  const posting = result.rows[0];
  await tx.insert(ledgerEntries).values([{ transactionId: posting.id, accountId: from.id, delta: -amount }, { transactionId: posting.id, accountId: to.id, delta: amount }]);
  return posting;
}
export async function moveStock(tx: Transaction, operationId: string, actorId: string, kind: typeof inventoryOperations.$inferInsert.kind, movements: { inventoryId: string; delta: bigint; reservedDelta?: bigint; incomingDelta?:bigint }[],productionJobId:string|null=null,transportCargoId:string|null=null) {
  if(transportCargoId)await tx.execute(sql`INSERT INTO inventory_operations(id,actor_id,kind,transport_cargo_id) VALUES(${operationId},${actorId},${kind},${transportCargoId})`);
  else await tx.execute(sql`INSERT INTO inventory_operations (id,actor_id,kind,production_job_id) VALUES (${operationId},${actorId},${kind},${productionJobId})`);
  await tx.insert(inventoryMovements).values(movements.map(m => ({ ...m, operationId })));
}
export async function transferMoney(db: Database, playerId: string, raw: MoneyTransferInput, key: string) {
  const input = moneyTransferInput.parse(raw);
  return economicCommand(db, playerId, key, 'money.transfer', input, async (tx, actor) => {
    distinctActors(actor.id, input.recipientId);
    await lockCharacters(tx,[actor.id, input.recipientId],{actor});
    const from = await wallet(tx, actor.id), to = await wallet(tx, input.recipientId);
    const posting = await postMoney(tx, from.id, to.id, BigInt(input.amount), actor.id, 'transfer', `transfer:${playerId}:${key}`);
    await privateEvent(tx, actor, 'money.transferred', 'Para transferi kaydedildi.', posting.id);
    return { characterId: actor.id, transactionId: posting.id };
  });
}
export async function transferStock(db: Database, playerId: string, raw: StockTransferInput, key: string) {
  const input = stockTransferInput.parse(raw);
  return economicCommand(db, playerId, key, 'stock.transfer', input, async (tx, actor) => {
    distinctActors(actor.id, input.recipientId);
    const actors = await lockCharacters(tx,[actor.id, input.recipientId],{actor});
    const recipient = actors.find(a => a.id === input.recipientId)!;
    checkDestination(actor, recipient);
    const from = await inventory(tx, actor, input.itemId), to = await inventory(tx, recipient, input.itemId);
    const quantity = BigInt(input.quantity);
    if (from.quantity - from.reserved < quantity) throw new DomainError('INSUFFICIENT_STOCK', 'Kullanılabilir stok yetersiz.', 409);
    if (to.quantity + to.incoming + quantity > MAX_VALUE) throw new DomainError('AMOUNT_LIMIT', 'Stok miktarı sınırı aşıldı.', 409);
    const id = randomUUID();
    await moveStock(tx, id, actor.id, 'transfer', [{ inventoryId: from.id, delta: -quantity }, { inventoryId: to.id, delta: quantity }]);
    await privateEvent(tx, actor, 'stock.transferred', 'Yerel ürün transferi kaydedildi.', id);
    return { characterId: actor.id, transactionId: id };
  });
}
export async function createSellOrder(db: Database, playerId: string, raw: SellOrderInput, key: string) {
  const input = sellOrderInput.parse(raw);
  return economicCommand(db, playerId, key, 'market.create', input, (tx, actor) => createSellOrderAction(tx, actor, input));
}
export async function createSellOrderAction(tx: Transaction, actor: Character, input: SellOrderInput, now = new Date(),organizationId:string|null=null) {
  input=sellOrderInput.parse(input);
  await lockCharacters(tx,[actor.id],{actor});
  if(organizationId)await company(tx,organizationId,actor);
  const stock = await (organizationId?companyStock(tx,organizationId,input.itemId):inventory(tx, actor, input.itemId)), quantity = BigInt(input.quantity);
  if (stock.quantity - stock.reserved < quantity) throw new DomainError('INSUFFICIENT_STOCK', 'Satışa ayrılabilecek stok yetersiz.', 409);
  const [reservation] = await tx.insert(stockReservations).values({ inventoryId: stock.id, quantity }).returning();
  const [order] = await tx.insert(marketOrders).values({ sellerOrganizationId:organizationId,sellerId: actor.id, settlementId: actor.settlementId, itemId: input.itemId, quantity, unitPrice: BigInt(input.unitPrice), reservationId: reservation.id }).returning();
  await moveStock(tx, order.id, actor.id, 'hold', [{ inventoryId: stock.id, delta: 0n, reservedDelta: quantity }]);
  await privateEvent(tx, actor, 'market.created', 'Satış emri ve stok rezervasyonu kaydedildi.', order.id, now);
  return { characterId: actor.id, orderId: order.id };
}
export async function releaseOrder(tx: Transaction, actor: Character, order: typeof marketOrders.$inferSelect) {
  const [reservation] = await tx.select().from(stockReservations).where(eq(stockReservations.id, order.reservationId)).for('update');
  if (reservation.status !== 'held') throw new DomainError('ORDER_CLOSED', 'Satış emri artık açık değil.', 409);
  await tx.update(stockReservations).set({ status: 'released' }).where(eq(stockReservations.id, reservation.id));
  await tx.update(marketOrders).set({ status: 'cancelled' }).where(eq(marketOrders.id, order.id));
  const operationId = randomUUID();
  await tx.execute(sql`INSERT INTO inventory_operations(id,actor_id,kind,market_order_id) VALUES(${operationId},${actor.id},'release',${order.id})`);
  await tx.insert(inventoryMovements).values({operationId,inventoryId:reservation.inventoryId,delta:0n,reservedDelta:-reservation.quantity});
  await privateEvent(tx, actor, 'market.cancelled', 'Satış emri iptal edildi; stok serbest bırakıldı.', operationId);
}
export async function cancelSellOrder(db: Database, playerId: string, orderId: string, key: string) {
  return economicCommand(db, playerId, key, 'market.cancel', { orderId }, async (tx, actor) => {
    await lockCharacters(tx,[actor.id],{actor});
    const [order] = await tx.select().from(marketOrders).where(eq(marketOrders.id, orderId)).for('update');
    if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Satış emri bulunamadı.', 404);
    if(order.sellerOrganizationId)throw new DomainError('COMPANY_ORDER','Şirket emrini şirket ekranından yönet.',403);
    if (order.sellerId !== actor.id) throw new DomainError('FORBIDDEN', 'Yalnızca kendi satış emrini iptal edebilirsin.', 403);
    if (order.status !== 'open') throw new DomainError('ORDER_CLOSED', 'Satış emri artık açık değil.', 409);
    await releaseOrder(tx, actor, order);
    return { characterId: actor.id, orderId };
  });
}
export async function buySellOrder(db: Database, playerId: string, orderId: string, key: string) {
  return economicCommand(db, playerId, key, 'market.buy', { orderId }, (tx, actor) => buySellOrderAction(tx, actor, orderId, `trade:${playerId}:${key}`));
}
export async function buySellOrderAction(tx: Transaction, actor: Character, orderId: string, reference: string, now = new Date(),organizationId:string|null=null) {
  const [snapshot] = await tx.select().from(marketOrders).where(eq(marketOrders.id, orderId));
  if (!snapshot) throw new DomainError('ORDER_NOT_FOUND', 'Satış emri bulunamadı.', 404);
  distinctActors(actor.id, snapshot.sellerId);
  const actors = await lockCharacters(tx,snapshot.sellerOrganizationId?[actor.id]:[actor.id,snapshot.sellerId],{actor});
  for(const id of [...new Set([organizationId,snapshot.sellerOrganizationId].filter((id):id is string=>!!id))].sort())await tx.select().from(organizations).where(eq(organizations.id,id)).for('update');
  if(organizationId)await company(tx,organizationId,actor);
  if(snapshot.sellerOrganizationId){const [o]=await tx.select().from(organizations).where(eq(organizations.id,snapshot.sellerOrganizationId));if(!o||o.status!=='active')throw new DomainError('COMPANY_CLOSED','Satıcı şirket kapanmış.',409);if(organizationId===o.id)throw new DomainError('SELF_TRANSFER','Şirket kendi emrini satın alamaz.',409);}
  const seller = actors.find(a => a.id === snapshot.sellerId)!;
  if(!snapshot.sellerOrganizationId)checkDestination(actor, seller);
  const [order] = await tx.select().from(marketOrders).where(eq(marketOrders.id, orderId)).for('update');
  if (order.status !== 'open') throw new DomainError('ORDER_CLOSED', 'Satış emri artık açık değil.', 409);
  if (order.settlementId !== actor.settlementId) throw new DomainError('LOCAL_DELIVERY_ONLY', 'Bu satış emri başka bir yerleşimde.', 409);
  const [reservation] = await tx.select().from(stockReservations).where(eq(stockReservations.id, order.reservationId)).for('update');
  if (reservation.status !== 'held') throw new DomainError('ORDER_CLOSED', 'Satış emrinin rezervasyonu kapalı.', 409);
  const from = await (order.sellerOrganizationId?companyStock(tx,order.sellerOrganizationId,order.itemId):inventory(tx,seller,order.itemId)), to = await (organizationId?companyStock(tx,organizationId,order.itemId):inventory(tx,actor,order.itemId));
  if (from.quantity < order.quantity || from.reserved < order.quantity) throw new DomainError('INSUFFICIENT_STOCK', 'Satış rezervasyonu karşılanamadı.', 409);
  if (to.quantity + to.incoming + order.quantity > MAX_VALUE) throw new DomainError('AMOUNT_LIMIT', 'Stok miktarı sınırı aşıldı.', 409);
  const buyerWallet = organizationId?(await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.organizationId,organizationId)))[0]:await wallet(tx,actor.id),sellerWallet=order.sellerOrganizationId?(await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.organizationId,order.sellerOrganizationId)))[0]:await wallet(tx,seller.id);
  const posting = await postMoney(tx, buyerWallet.id, sellerWallet.id, order.quantity * order.unitPrice, actor.id, 'trade', reference, { orderId });
  await tx.update(stockReservations).set({ status: 'consumed' }).where(eq(stockReservations.id, reservation.id));
  await tx.update(marketOrders).set({ status: 'filled', buyerId: actor.id,buyerOrganizationId:organizationId, transactionId: posting.id }).where(eq(marketOrders.id, order.id));
  await moveStock(tx, posting.id, actor.id, 'trade', [{ inventoryId: from.id, delta: -order.quantity, reservedDelta: -order.quantity }, { inventoryId: to.id, delta: order.quantity }]);
  await applyMarketLevy(tx,actor.id,order);
  await privateEvent(tx, actor, 'market.filled', 'Pazar alışverişi tamamlandı.', posting.id, now);
  return { characterId: actor.id, orderId, transactionId: posting.id };
}
/** Called after the lifecycle service locks the character. No inheritance or automatic liquidation. */
export async function closeCharacterOrders(tx: Transaction, actor: Character) {
  const orders = await tx.select().from(marketOrders).where(and(eq(marketOrders.sellerId, actor.id),isNull(marketOrders.sellerOrganizationId), eq(marketOrders.status, 'open'))).orderBy(asc(marketOrders.id)).for('update');
  for (const order of orders) await releaseOrder(tx, actor, order);
}

/** Explicit local developer allocation only; no HTTP route, no runtime issuance privilege. */
export async function grantDevelopmentResources(db: Database, characterId: string, input: { amount: string; grain: string }) {
  positiveUnits.parse(input.amount); positiveUnits.parse(input.grain);
  return db.transaction(async tx => {
    const [snapshot] = await tx.select().from(characters).where(eq(characters.id, characterId));
    if (!snapshot) throw new DomainError('CHARACTER_NOT_FOUND', 'Karakter bulunamadı.', 404);
    if (snapshot.playerId) await tx.select().from(playerProfiles).where(eq(playerProfiles.id, snapshot.playerId)).for('update');
    const reference = `dev-allocation:${snapshot.playerId ?? snapshot.id}`;
    const [existing] = await tx.select().from(ledgerTransactions).where(eq(ledgerTransactions.reference, reference));
    if (existing) {
      if (existing.actorId !== characterId || requestHash(existing.metadata) !== requestHash(input)) throw new DomainError('ALLOCATION_EXISTS', 'Bu hesap için geliştirme tahsisi zaten yapılmış.', 409);
      return { transactionId: existing.id, replayed: true };
    }
    const [actor] = await lockCharacters(tx, [characterId]);
    const targetWallet = await wallet(tx, actor.id), stock = await inventory(tx, actor, ITEM_CATALOG[0].id);
    const quantity = BigInt(input.grain);
    if (stock.quantity + stock.incoming + quantity > MAX_VALUE) throw new DomainError('AMOUNT_LIMIT', 'Stok sınırı aşıldı.', 409);
    const posting = await postMoney(tx, ISSUANCE_ACCOUNT_ID, targetWallet.id, BigInt(input.amount), actor.id, 'issuance', reference, input);
    await moveStock(tx, posting.id, actor.id, 'issuance', [{ inventoryId: stock.id, delta: quantity }]);
    await privateEvent(tx, actor, 'development.allocated', 'Yerel geliştirme tahsisi kaydedildi.', posting.id);
    return { transactionId: posting.id, replayed: false };
  });
}
