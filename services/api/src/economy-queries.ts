import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { characters, inventories, items, ledgerAccounts, marketOrders,organizations,localCouncils, type Database, type Transaction } from '@aether/db';
import { WORLD_ID } from '@aether/shared';
import type { EconomyDto, MarketDto, MarketOrderDto } from '@aether/shared/economy';
import { DomainError } from '@aether/domain';

async function activeActor(db: Database | Transaction, playerId: string) {
  const [actor] = await db.select().from(characters).where(and(eq(characters.playerId, playerId), eq(characters.status, 'active'), eq(characters.worldId, WORLD_ID)));
  if (!actor) throw new DomainError('ACTIVE_CHARACTER_REQUIRED', 'Ekonomi için aktif bir karakter gerekiyor.', 403);
  return actor;
}
export async function getEconomy(db: Database, playerId: string): Promise<EconomyDto> {
  return db.transaction(async tx => {
    const actor = await activeActor(tx, playerId);
    const [wallet] = await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.characterId, actor.id));
    if (!wallet) throw new DomainError('ECONOMY_NOT_READY', 'Ekonomi kaydı eksik. Dünya seed işlemini çalıştırın.', 409);
    const rows = await tx.select({ stock: inventories, name: items.name }).from(inventories).innerJoin(items, eq(items.id, inventories.itemId)).where(and(eq(inventories.characterId, actor.id), eq(inventories.settlementId, actor.settlementId))).orderBy(asc(items.id));
    const history = await tx.execute<{ id: string; kind: string; delta: string; occurredAt: Date | string; counterparty: string | null }>(sql`
      SELECT t.id,t.kind,e.delta::text AS delta,t.created_at AS "occurredAt",COALESCE(c.name,s.name||' tedarik bütçesi',o.name||' ortak kasa',cs.name||' çalışma bütçesi',st.name||' kamu bütçesi') AS counterparty
      FROM ledger_entries e JOIN ledger_transactions t ON t.id=e.transaction_id
      LEFT JOIN ledger_entries other ON other.transaction_id=t.id AND other.id<>e.id
      LEFT JOIN ledger_accounts a ON a.id=other.account_id LEFT JOIN characters c ON c.id=a.character_id
      LEFT JOIN procurement_programs p ON p.account_id=a.id LEFT JOIN settlements s ON s.id=p.settlement_id
      LEFT JOIN organizations o ON o.id=a.organization_id
      LEFT JOIN local_councils cc ON cc.id=a.council_id LEFT JOIN settlements cs ON cs.id=cc.settlement_id
      LEFT JOIN states st ON st.id=a.state_id
      WHERE e.account_id=${wallet.id} ORDER BY t.created_at DESC,t.id DESC LIMIT 50`);
    return { characterId: actor.id, settlementId: actor.settlementId, balance: wallet.balance.toString(), currency: 'birim',
      inventory: rows.map(({ stock, name }) => ({ itemId: stock.itemId, name, quantity: stock.quantity.toString(), reserved: stock.reserved.toString(), available: (stock.quantity - stock.reserved).toString(),incoming:stock.incoming.toString() })),
      history: history.rows.map(row => ({ ...row, occurredAt: row.occurredAt instanceof Date ? row.occurredAt.toISOString() : new Date(row.occurredAt).toISOString() })),
    };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
export async function getMarket(db: Database, playerId: string): Promise<MarketDto> {
  return db.transaction(async tx => {
    const actor = await activeActor(tx, playerId);
    const selection = { order: marketOrders, sellerName: sql<string>`COALESCE(${organizations.name},${characters.name})`, isNpc: characters.isNpc, itemName: items.name };
    const open = await tx.select(selection).from(marketOrders).innerJoin(characters, eq(characters.id, marketOrders.sellerId)).innerJoin(items, eq(items.id, marketOrders.itemId)).leftJoin(organizations,eq(organizations.id,marketOrders.sellerOrganizationId)).where(and(eq(marketOrders.settlementId, actor.settlementId), eq(marketOrders.status, 'open'))).orderBy(asc(marketOrders.createdAt), asc(marketOrders.id)).limit(100);
    const mine = await tx.select(selection).from(marketOrders).innerJoin(characters, eq(characters.id, marketOrders.sellerId)).innerJoin(items, eq(items.id, marketOrders.itemId)).leftJoin(organizations,eq(organizations.id,marketOrders.sellerOrganizationId)).where(and(eq(marketOrders.sellerId, actor.id),isNull(marketOrders.sellerOrganizationId))).orderBy(desc(marketOrders.createdAt), desc(marketOrders.id)).limit(50);
    const dto = (row: typeof open[number]): MarketOrderDto => ({ id: row.order.id,sellerOrganizationId:row.order.sellerOrganizationId, sellerId: row.order.sellerId, sellerName: row.sellerName, isNpc: row.isNpc, itemId: row.order.itemId, itemName: row.itemName, quantity: row.order.quantity.toString(), unitPrice: row.order.unitPrice.toString(), totalPrice: (row.order.quantity * row.order.unitPrice).toString(), status: row.order.status, createdAt: row.order.createdAt.toISOString() });
    const [policy]=await tx.select().from(localCouncils).where(eq(localCouncils.settlementId,actor.settlementId));
    return { taxRateBps:policy?.taxRateBps??0,settlementId: actor.settlementId, orders: open.map(dto), myOrders: mine.map(dto) };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
export async function getRecipients(db: Database, playerId: string, query: string) {
  const actor = await activeActor(db, playerId);
  const rows = await db.select({ id: characters.id, name: characters.name, isNpc: characters.isNpc, settlementId: characters.settlementId }).from(characters).where(and(eq(characters.worldId, WORLD_ID), eq(characters.status, 'active'), ne(characters.id, actor.id), sql`(position(lower(translate(${query},'Iİ','ıi')) in lower(translate(${characters.name},'Iİ','ıi'))) > 0 OR ${characters.id}::text = ${query})`)).orderBy(asc(characters.name), asc(characters.id)).limit(30);
  return { characters: rows };
}
