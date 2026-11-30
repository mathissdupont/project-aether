import {and,eq,sql} from 'drizzle-orm';
import {inventories,organizations,organizationMemberships,type Transaction} from '@aether/db';
import {ITEM_CATALOG} from '@aether/shared/economy';
import {DomainError} from './core';
import type {Character} from './economy';
export async function company(tx:Transaction,id:string,actor:Character,manage=true,local=true,lock=true){
  const query=tx.select().from(organizations).where(eq(organizations.id,id)),[o]=lock?await query.for('update'):await query;
  if(!o||o.worldId!==actor.worldId||o.kind!=='company')throw new DomainError('COMPANY_NOT_FOUND','Şirket bulunamadı.',404);
  if(o.status!=='active')throw new DomainError('COMPANY_CLOSED','Şirket kapalı.',409);
  const [m]=await tx.select().from(organizationMemberships).where(and(eq(organizationMemberships.organizationId,id),eq(organizationMemberships.characterId,actor.id),eq(organizationMemberships.status,'active')));
  if(!m||(manage&&!['owner','steward'].includes(m.role)))throw new DomainError('FORBIDDEN','Bu işlem için şirket yetkin yok.',403);
  if(local&&o.settlementId!==actor.settlementId)throw new DomainError('COMPANY_LOCAL_REQUIRED','Şirketin merkezinde bulunmalısın.',409);
  return {o,m};
}
export async function provisionCompany(tx:Transaction,organizationId:string,settlementId:string){
  await tx.execute(sql`INSERT INTO inventories(organization_id,settlement_id,item_id) VALUES ${sql.join(ITEM_CATALOG.map(i=>sql`(${organizationId},${settlementId},${i.id})`),sql`, `)} ON CONFLICT DO NOTHING`);
}
export async function companyStock(tx:Transaction,organizationId:string,itemId:string){
  const [i]=await tx.select().from(inventories).where(and(eq(inventories.organizationId,organizationId),eq(inventories.itemId,itemId)));if(!i)throw new DomainError('COMPANY_STOCK_NOT_READY','Şirket deposu hazırlanamadı.',409);return i;
}
