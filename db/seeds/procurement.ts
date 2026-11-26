import {asc,eq} from 'drizzle-orm';
import {characters,ledgerAccounts,procurementOrders,procurementPrograms,resourceDeposits,settlements,worlds,type Transaction} from '@aether/db';
import {WORLD_ID,worldClock} from '@aether/shared';
import {ISSUANCE_ACCOUNT_ID,ITEM_CATALOG} from '@aether/shared/economy';
import {postMoney} from '@aether/domain/economy';
import {recordEvent} from '../../packages/domain/src/core';
import {stableId} from './content';

/** Explicit finite world bootstrap. No account/character reward, refill or periodic issuance. */
export async function seedProcurement(tx:Transaction){
  const [world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID)),now=new Date();
  const towns=await tx.select().from(settlements).orderBy(asc(settlements.id));
  const actors=await tx.select().from(characters).where(eq(characters.isNpc,true)).orderBy(asc(characters.id));
  for(const town of towns){
    const [exists]=await tx.select().from(procurementPrograms).where(eq(procurementPrograms.settlementId,town.id));if(exists)continue;
    const buyer=actors.find(c=>c.worldId===WORLD_ID&&c.settlementId===town.id&&c.status==='active');
    if(!buyer)throw new Error('Each procurement settlement requires an existing resident NPC');
    const deposits=await tx.select().from(resourceDeposits).where(eq(resourceDeposits.provinceId,town.provinceId));
    const materials=ITEM_CATALOG.slice(0,4).filter(item=>deposits.some(d=>d.resource===item.name&&d.capacity>0n));
    if(!materials.length)throw new Error('Procurement requires locally gatherable material');
    const programId=stableId(`m5-procurement:${town.id}`),accountId=stableId(`m5-budget:${town.id}`),initialBudget=BigInt(materials.length)*100n;
    await tx.insert(ledgerAccounts).values({id:accountId,worldId:WORLD_ID,kind:'procurement'});
    await tx.insert(procurementPrograms).values({id:programId,worldId:WORLD_ID,settlementId:town.id,buyerId:buyer.id,accountId,initialBudget,version:'local-procurement-v1'});
    await tx.insert(procurementOrders).values(materials.map(item=>({id:stableId(`m5-order:${town.id}:${item.id}`),programId,itemId:item.id,unitPrice:5n,target:20n})));
    const posting=await postMoney(tx,ISSUANCE_ACCOUNT_ID,accountId,initialBudget,buyer.id,'issuance',`procurement-capital:${programId}:v1`,{programId,policy:'local-procurement-v1'});
    await recordEvent(tx,{worldId:WORLD_ID,provinceId:town.provinceId,type:'procurement.funded',title:`${town.name} için ${initialBudget} birimlik tek seferlik yerel alım bütçesi ayrıldı.`,gameSeconds:worldClock(world.realEpoch,now,world.speed).gameSeconds,occurredAt:now,idempotencyKey:`procurement-funded:${programId}`,payload:{programId,transactionId:posting.id}});
  }
}
