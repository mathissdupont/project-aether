import {eq} from 'drizzle-orm';
import {ledgerAccounts,localCouncils,procurementPrograms,type Transaction} from '@aether/db';
import {WORLD_ID} from '@aether/shared';
import {stableId} from './content';
export async function seedCivic(tx:Transaction){for(const p of await tx.select().from(procurementPrograms).where(eq(procurementPrograms.worldId,WORLD_ID))){
  const id=stableId(`m8-council:${p.settlementId}`);
  await tx.insert(localCouncils).values({id,worldId:WORLD_ID,settlementId:p.settlementId,contractorId:p.buyerId}).onConflictDoNothing();
  await tx.insert(ledgerAccounts).values({id:stableId(`m8-civic-wallet:${id}`),worldId:WORLD_ID,kind:'civic',councilId:id}).onConflictDoNothing();
}}
