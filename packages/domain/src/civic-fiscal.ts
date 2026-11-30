import {randomUUID} from 'node:crypto';
import {eq,sql} from 'drizzle-orm';
import {ledgerAccounts,localCouncils,type Transaction} from '@aether/db';
import {salesTax} from '@aether/shared/civic';
import {postMoney} from './economy';
import {DomainError} from './core';
export async function civicCash(tx:Transaction,councilId:string,actorId:string,kind:'contribution'|'sales-tax'|'public-works',from:string,to:string,amount:bigint,orderId:string|null=null,proposalId:string|null=null){
  const id=randomUUID(),posting=await postMoney(tx,from,to,amount,actorId,'civic',`civic:${id}`,{councilId,kind});
  await tx.execute(sql`INSERT INTO civic_cash_movements(id,council_id,actor_id,kind,amount,transaction_id,order_id,proposal_id) VALUES(${id},${councilId},${actorId},${kind},${amount},${posting.id},${orderId},${proposalId})`);return posting.id;
}
export async function applyMarketLevy(tx:Transaction,actorId:string,order:{id:string;settlementId:string;sellerId:string;quantity:bigint;unitPrice:bigint;sellerOrganizationId?:string|null}){
  const [c]=await tx.select().from(localCouncils).where(eq(localCouncils.settlementId,order.settlementId)).for('update');if(!c)throw new DomainError('CIVIC_NOT_READY','Yerel meclis kurulumu eksik; dünya seed işlemi gerekiyor.',409);
  const gross=order.quantity*order.unitPrice,amount=salesTax(gross,c.taxRateBps);
  await tx.execute(sql`INSERT INTO civic_market_levies(order_id,council_id,rate_bps,gross,amount) VALUES(${order.id},${c.id},${c.taxRateBps},${gross},${amount})`);
  if(amount>0n){const [treasury]=await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.councilId,c.id)),[seller]=await tx.select().from(ledgerAccounts).where(order.sellerOrganizationId?eq(ledgerAccounts.organizationId,order.sellerOrganizationId):eq(ledgerAccounts.characterId,order.sellerId));await civicCash(tx,c.id,actorId,'sales-tax',seller.id,treasury.id,amount,order.id);}
}
