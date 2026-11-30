import {eq} from 'drizzle-orm';
import {ledgerAccounts,stateOffices,states,type Transaction} from '@aether/db';
import {WORLD_ID} from '@aether/shared';
import {stableId} from './content';
export async function seedPolitics(tx:Transaction){
  for(const state of await tx.select().from(states).where(eq(states.worldId,WORLD_ID))){
    await tx.insert(stateOffices).values({id:stableId(`m9-office:${state.id}`),stateId:state.id,name:'Halk temsilcisi'}).onConflictDoNothing();
    await tx.insert(ledgerAccounts).values({id:stableId(`m9-state-wallet:${state.id}`),worldId:WORLD_ID,stateId:state.id,kind:'state'}).onConflictDoNothing();
  }
}
