import {randomUUID} from 'node:crypto';
import {and,desc,eq,sql} from 'drizzle-orm';
import {characters,items,ledgerAccounts,procurementDeliveries,procurementOrders,procurementPrograms,type Database} from '@aether/db';
import {WORLD_ID} from '@aether/shared';
import {MAX_VALUE} from '@aether/shared/economy';
import {workDeliveryInput,type WorkDeliveryInput,type WorkDto} from '@aether/shared/work';
import {DomainError} from './core';
import {economicCommand,inventory,lockCharacters,moveStock,postMoney,privateEvent,wallet} from './economy';

export async function getWork(db:Database,playerId:string):Promise<WorkDto>{
  return db.transaction(async tx=>{
    const [actor]=await tx.select().from(characters).where(and(eq(characters.playerId,playerId),eq(characters.worldId,WORLD_ID),eq(characters.status,'active')));
    if(!actor)throw new DomainError('ACTIVE_CHARACTER_REQUIRED','Çalışmak için önce karakter oluştur.',403);
    const [program]=await tx.select({program:procurementPrograms,balance:ledgerAccounts.balance,buyerName:characters.name}).from(procurementPrograms).innerJoin(ledgerAccounts,eq(ledgerAccounts.id,procurementPrograms.accountId)).innerJoin(characters,eq(characters.id,procurementPrograms.buyerId)).where(and(eq(procurementPrograms.settlementId,actor.settlementId),eq(procurementPrograms.worldId,actor.worldId)));
    if(!program)throw new DomainError('WORK_NOT_READY','Bu yerleşimin alım siparişleri henüz hazırlanmadı.',409);
    const orders=await tx.select({order:procurementOrders,name:items.name}).from(procurementOrders).innerJoin(items,eq(items.id,procurementOrders.itemId)).where(eq(procurementOrders.programId,program.program.id)).orderBy(items.id);
    const history=await tx.select({delivery:procurementDeliveries,name:items.name}).from(procurementDeliveries).innerJoin(procurementOrders,eq(procurementOrders.id,procurementDeliveries.orderId)).innerJoin(items,eq(items.id,procurementOrders.itemId)).where(eq(procurementDeliveries.sellerId,actor.id)).orderBy(desc(procurementDeliveries.createdAt),desc(procurementDeliveries.id)).limit(10);
    return {characterId:actor.id,settlementId:actor.settlementId,buyerName:program.buyerName,initialBudget:program.program.initialBudget.toString(),remainingBudget:program.balance.toString(),
      orders:orders.map(({order:o,name})=>({id:o.id,itemId:o.itemId,itemName:name,unitPrice:o.unitPrice.toString(),target:o.target.toString(),delivered:o.delivered.toString(),remaining:(o.target-o.delivered).toString()})),
      deliveries:history.map(({delivery:d,name})=>({id:d.id,itemName:name,quantity:d.quantity.toString(),payment:d.payment.toString(),createdAt:d.createdAt.toISOString()}))};
  },{isolationLevel:'repeatable read',accessMode:'read only'});
}
export async function deliverWork(db:Database,playerId:string,orderId:string,raw:WorkDeliveryInput,key:string){
  const input=workDeliveryInput.parse(raw);
  return economicCommand(db,playerId,key,'work.deliver',{orderId,...input},async(tx,actor)=>{
    const [snapshot]=await tx.select({order:procurementOrders,program:procurementPrograms}).from(procurementOrders).innerJoin(procurementPrograms,eq(procurementPrograms.id,procurementOrders.programId)).where(eq(procurementOrders.id,orderId));
    if(!snapshot||snapshot.program.worldId!==actor.worldId||snapshot.program.settlementId!==actor.settlementId)throw new DomainError('LOCAL_WORK_ONLY','Yalnız bulunduğun yerleşimin siparişine teslimat yapabilirsin.',404);
    if(snapshot.program.buyerId===actor.id)throw new DomainError('SELF_TRANSFER','Kendine teslimat yapılamaz.');
    const actors=await lockCharacters(tx,[actor.id,snapshot.program.buyerId],{actor}),buyer=actors.find(c=>c.id===snapshot.program.buyerId)!;
    if(buyer.settlementId!==actor.settlementId)throw new DomainError('LOCAL_WORK_ONLY','Alım temsilcisi başka bir yerleşimde.',409);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${snapshot.program.id},68120405))`);
    const [program]=await tx.select().from(procurementPrograms).where(eq(procurementPrograms.id,snapshot.program.id));
    const [order]=await tx.select().from(procurementOrders).where(eq(procurementOrders.id,orderId)).for('update');
    const quantity=BigInt(input.quantity),payment=quantity*order.unitPrice;
    if(order.target-order.delivered<quantity)throw new DomainError('WORK_FILLED','Siparişte bu kadar açık talep kalmadı.',409);
    const [budget]=await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.id,program.accountId));
    if(budget.balance<payment)throw new DomainError('WORK_BUDGET_EXHAUSTED','Yerel alım bütçesi bu teslimat için yetersiz.',409);
    const from=await inventory(tx,actor,order.itemId),to=await inventory(tx,buyer,order.itemId),target=await wallet(tx,actor.id);
    if(from.quantity-from.reserved<quantity)throw new DomainError('INSUFFICIENT_STOCK','Önce gereken ürünü üret veya pazardan edin.',409);
    if(to.quantity+to.incoming+quantity>MAX_VALUE||target.balance+payment>MAX_VALUE)throw new DomainError('AMOUNT_LIMIT','Teslimat miktar sınırını aşıyor.',409);
    const deliveryId=randomUUID();
    const posting=await postMoney(tx,budget.id,target.id,payment,actor.id,'procurement',`procurement:${deliveryId}`,{deliveryId,orderId});
    await moveStock(tx,deliveryId,actor.id,'transfer',[{inventoryId:from.id,delta:-quantity},{inventoryId:to.id,delta:quantity}]);
    await tx.execute(sql`INSERT INTO procurement_deliveries(id,order_id,seller_id,quantity,payment,transaction_id) VALUES(${deliveryId},${orderId},${actor.id},${quantity},${payment},${posting.id})`);
    await tx.update(procurementOrders).set({delivered:order.delivered+quantity}).where(eq(procurementOrders.id,orderId));
    await privateEvent(tx,actor,'work.delivered',`${quantity} adet ürün teslim edildi; ${payment} birim ödeme alındı.`,deliveryId);
    return {characterId:actor.id,deliveryId,transactionId:posting.id};
  });
}
